import * as THREE from "three";
import type { Assets } from "./assets.ts";
import { DEPTHS } from "./foes.ts";

export const HALF_W = 16;
export const HALF_D = 12;

export interface Block { x: number; z: number; r: number }

/** Builds the crypt out of KayKit dungeon pieces, one InstancedMesh per piece. */
export function buildArena(assets: Assets, scene: THREE.Scene): { blocks: Block[]; kegSpots: [number, number][]; flicker(t: number): void; setDepth(i: number): void } {
  const spots = new Map<string, THREE.Matrix4[]>();
  const put = (name: string, x: number, z: number, turn = 0, y = 0, scale = 1) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
      new THREE.Vector3(scale, scale, scale),
    );
    spots.set(name, [...(spots.get(name) ?? []), m]);
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const Q = Math.PI / 2;

  // Floor: big slabs, with some broken up into small worn ones.
  for (let x = -HALF_W + 2; x < HALF_W; x += 4) for (let z = -HALF_D + 2; z < HALF_D; z += 4) {
    if (Math.abs(x) === 2 && Math.abs(z) === 2) { put("floor_tile_big_grate", x, z); continue; }
    if (rnd() < 0.55) { put("floor_tile_large", x, z, Q * Math.floor(rnd() * 4)); continue; }
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      const r = rnd();
      put(r < 0.5 ? "floor_tile_small" : r < 0.66 ? "floor_tile_small_broken_A" : r < 0.8 ? "floor_tile_small_broken_B"
        : r < 0.92 ? "floor_tile_small_weeds_A" : "floor_tile_small_weeds_B", x + dx, z + dz, Q * Math.floor(rnd() * 4));
    }
  }

  // Walls on three sides, a low rail on the near side so nothing hides the fight.
  const north = ["wall", "wall_archedwindow_gated", "wall_pillar", "wall_gated", "wall_gated", "wall_pillar", "wall_archedwindow_gated", "wall_cracked"];
  north.forEach((n, i) => put(n, -HALF_W + 2 + i * 4, -HALF_D - 0.5));
  // A second storey, so the title screen is not half empty. It never blocks the fight.
  for (let x = -HALF_W + 2; x < HALF_W; x += 4) put(Math.abs(x) % 8 === 2 ? "wall_archedwindow_gated" : "wall", x, -HALF_D - 0.5, 0, 4);
  const side = ["wall", "wall_pillar", "wall_cracked", "wall", "wall_pillar", "wall"];
  side.forEach((n, i) => {
    const z = -HALF_D + 2 + i * 4;
    put(n, -HALF_W - 0.5, z, Q);
    put(n, HALF_W + 0.5, z, -Q);
  });
  put("pillar", -HALF_W - 0.5, -HALF_D - 0.5); put("pillar", HALF_W + 0.5, -HALF_D - 0.5);
  for (let x = -HALF_W + 2; x < HALF_W; x += 4) put("barrier_column", x, HALF_D + 0.3);

  for (const x of [-10, 10]) put("banner_shield_red", x + (x < 0 ? -4 : 4), -HALF_D - 0.5);
  for (const x of [-6, 6]) put("banner_patternA_red", x, -HALF_D - 0.25);
  put("sword_shield", -HALF_W + 0.02, 0, Q, 2.3); put("sword_shield", HALF_W - 0.02, 0, -Q, 2.3);

  const blocks: Block[] = [];
  const solid = (name: string, x: number, z: number, r: number, turn = 0, scale = 1) => { put(name, x, z, turn, 0, scale); blocks.push({ x, z, r }); };
  for (const x of [-8, 8]) for (const z of [-5, 5]) solid("pillar_decorated", x, z, 0.8, 0, 0.68); // short, so they never hide the hero
  // Props against a wall are blocked from the wall outward. A blocker that stops
  // short of the wall leaves a pocket the hero can dash into and never leave.
  const against = (name: string, x: number, z: number, bx: number, bz: number, r: number, turn = 0) => { put(name, x, z, turn); blocks.push({ x: bx, z: bz, r }); };
  against("crates_stacked", -14.4, -10.4, -HALF_W, -HALF_D, 3.2, 0.3);
  against("barrel_large", -12, -10.9, -12, -HALF_D, 2);
  against("chest_gold", 12.4, -10.9, 12.4, -HALF_D, 2);
  against("coin_stack_large", 14.7, -10.8, HALF_W, -HALF_D, 2.6);
  against("barrel_small_stack", 14.7, 10.6, HALF_W, HALF_D, 2.7, 0.2);
  against("box_large", -14.8, 10.8, -HALF_W, HALF_D, 2.6, 0.25);
  put("candle_triple", -13, 11.2); put("candle_triple", 13, 11.3, 1.4); put("coin_stack_small", 11, -11.2);

  const flames: THREE.PointLight[] = [];
  const glow = new THREE.SpriteMaterial({ map: softDot(), color: 0xff9a3c, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 });
  const halos: THREE.Sprite[] = [];
  for (const [x, z, turn] of [[-10, -HALF_D, 0], [10, -HALF_D, 0], [-HALF_W, 5.9, Q], [HALF_W, 5.9, -Q], [0, -HALF_D, 0]] as const) {
    put("torch_mounted", x, z, turn, 2.3);
    const nx = Math.sin(turn), nz = Math.cos(turn);
    const l = new THREE.PointLight(0xff8a35, 38, 13, 1.7);
    l.position.set(x + nx * 1.1, 3.1, z + nz * 1.1);
    scene.add(l); flames.push(l);
    const s = new THREE.Sprite(glow);
    s.position.set(x + nx * 0.45, 3.05, z + nz * 0.45);
    s.scale.setScalar(2.2);
    scene.add(s); halos.push(s);
  }

  for (const [name, list] of spots) {
    const { geo, mat } = assets.prop(name);
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = true;
    mesh.castShadow = !name.startsWith("floor");
    scene.add(mesh);
  }

  // Each depth sets out its own furniture. Pieces keep clear of the kegs, the
  // middle, and where bosses rise, and leave room to walk between them.
  const layouts: [string, number, number, number, number, number][][] = [
    [],
    [["pillar", -4.6, 0.2, 0.8, 0, 0.68], ["pillar", 4.6, 0.2, 0.8, 0, 0.68]],
    [["barrel_large", -4.4, 3.4, 1, 0, 1], ["barrel_large", 4.4, -3.4, 1, 0.5, 1], ["trunk_large_A", 11.6, 6.6, 1, 0.6, 1]],
    [["box_stacked", -4.6, -2.8, 1.2, 0.3, 0.9], ["box_stacked", 4.6, 3.2, 1.2, 0.9, 0.9], ["pillar", -12, 6.4, 0.8, 0, 0.68], ["pillar", 12, -5.4, 0.8, 0, 0.68]],
    [["pillar", -4.8, -3, 0.8, 0, 0.68], ["pillar", 4.8, -3, 0.8, 0, 0.68], ["pillar", -4.8, 3.6, 0.8, 0, 0.68], ["pillar", 4.8, 3.6, 0.8, 0, 0.68]],
  ];
  const fixed = blocks.length;
  const furniture = layouts.map((list) => {
    const group = new THREE.Group();
    for (const [name, x, z, , turn, scale] of list) {
      const { geo, mat } = assets.prop(name);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, 0, z); mesh.rotation.y = turn; mesh.scale.setScalar(scale);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    group.visible = false;
    scene.add(group);
    return group;
  });

  return {
    blocks,
    setDepth(i) {
      blocks.length = fixed;
      for (const [, x, z, r] of layouts[i]!) blocks.push({ x, z, r });
      furniture.forEach((g, k) => { g.visible = k === i; });
      for (const l of flames) l.color.setHex(DEPTHS[i]!.torch);
      glow.color.setHex(DEPTHS[i]!.torch);
    },
    kegSpots: [[-3.5, -8], [3.5, 8], [12, 0.5], [-12, -0.5], [-2.5, 8.6], [4, -8.6]],
    flicker(t) {
      flames.forEach((l, i) => {
        const f = 0.86 + 0.1 * Math.sin(t * 9 + i * 2.1) + 0.06 * Math.sin(t * 23 + i * 5);
        l.intensity = 38 * f;
        halos[i]!.scale.setScalar(2.2 * f);
      });
    },
  };
}

let dot: THREE.Texture | null = null;
export function softDot() {
  if (dot) return dot;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return (dot = new THREE.CanvasTexture(c));
}
