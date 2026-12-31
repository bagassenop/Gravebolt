import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import heroUrl from "../assets/hero.glb";
import knightUrl from "../assets/knight.glb";
import barbarianUrl from "../assets/barbarian.glb";
import wizardUrl from "../assets/wizard.glb";
import thiefUrl from "../assets/thief.glb";
import minionUrl from "../assets/minion.glb";
import rogueUrl from "../assets/bone_rogue.glb";
import warriorUrl from "../assets/bone_warrior.glb";
import mageUrl from "../assets/bone_mage.glb";
import propsUrl from "../assets/props.glb";
import texRogue from "../assets/rogue.png";
import texSkeleton from "../assets/skeleton.png";
import texDungeon from "../assets/dungeon.png";
import texKnight from "../assets/knight.png";
import texMage from "../assets/mage.png";
import texBarbarian from "../assets/barbarian.png";

export type HeroBody = "hero" | "knight" | "barbarian" | "wizard" | "thief";
export type Body = HeroBody | "minion" | "rogue" | "warrior" | "mage";

export interface Assets {
  bodies: Record<Body, THREE.Object3D>;
  heroClips: Map<string, THREE.AnimationClip>;
  boneClips: Map<string, THREE.AnimationClip>;
  /** A prop as one geometry plus material, ready for a Mesh or an InstancedMesh. */
  prop(name: string): { geo: THREE.BufferGeometry; mat: THREE.Material };
}

/** Works for normal URLs and for the data: URLs of the single-file build. */
async function bytes(url: string): Promise<ArrayBuffer> {
  if (!url.startsWith("data:")) return (await fetch(url)).arrayBuffer();
  const raw = atob(url.slice(url.indexOf(",") + 1));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}

export async function loadAssets(onProgress: (done: number, total: number) => void): Promise<Assets> {
  const loader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  let done = 0;
  const total = 16;
  const tick = <T,>(p: Promise<T>) => p.then((v) => (onProgress(++done, total), v));
  const glb = (url: string) => tick(bytes(url).then((b) => loader.parseAsync(b, "")));
  const tex = (url: string) => tick(texLoader.loadAsync(url).then((t) => {
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }));

  const [[hero, minion, rogue, warrior, mage, props, knight, barbarian, wizard, thief], [tR, tS, tD, tK, tM, tB]] = await Promise.all([
    Promise.all([heroUrl, minionUrl, rogueUrl, warriorUrl, mageUrl, propsUrl, knightUrl, barbarianUrl, wizardUrl, thiefUrl].map(glb)) as Promise<GLTF[]>,
    Promise.all([texRogue, texSkeleton, texDungeon, texKnight, texMage, texBarbarian].map(tex)),
  ]) as [GLTF[], THREE.Texture[]];

  const lit = (map: THREE.Texture | undefined) => new THREE.MeshLambertMaterial({ map });
  const mats: Record<string, THREE.Material> = {
    rogue_texture: lit(tR), skeleton_texture: lit(tS), dungeon_texture: lit(tD),
    knight_texture: lit(tK), mage_texture: lit(tM), barbarian_texture: lit(tB),
    Glow: new THREE.MeshBasicMaterial({ color: 0xffd23e }),
  };
  const matFor = (m: THREE.Material | THREE.Material[]) =>
    mats[(Array.isArray(m) ? m[0]! : m).name] ?? mats.dungeon_texture!;

  const bodies = {
    // Heroes come holding everything at once. Weapons are put in their hands by Character instead.
    hero: prepareBody(hero!.scene, matFor, ["Knife_Offhand", "1H_Crossbow", "2H_Crossbow", "Knife", "Throwable"]),
    thief: prepareBody(thief!.scene, matFor, ["Knife_Offhand", "1H_Crossbow", "2H_Crossbow", "Knife", "Throwable"]),
    knight: prepareBody(knight!.scene, matFor, ["1H_Sword_Offhand", "Badge_Shield", "Rectangle_Shield", "Round_Shield", "Spike_Shield", "1H_Sword", "2H_Sword"]),
    barbarian: prepareBody(barbarian!.scene, matFor, ["1H_Axe_Offhand", "Barbarian_Round_Shield", "1H_Axe", "2H_Axe", "Mug"]),
    wizard: prepareBody(wizard!.scene, matFor, ["Spellbook", "Spellbook_open", "1H_Wand", "2H_Staff"]),
    minion: prepareBody(minion!.scene, matFor),
    rogue: prepareBody(rogue!.scene, matFor),
    warrior: prepareBody(warrior!.scene, matFor),
    mage: prepareBody(mage!.scene, matFor),
  };

  const cache = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material }>();
  props!.scene.updateMatrixWorld(true);
  return {
    bodies,
    heroClips: new Map(hero!.animations.map((c) => [c.name, c])),
    boneClips: new Map(minion!.animations.map((c) => [c.name, c])),
    prop(name) {
      let hit = cache.get(name);
      if (hit) return hit;
      const node = props!.scene.getObjectByName(name);
      if (!node) throw new Error(`No prop called ${name}`);
      const geos: THREE.BufferGeometry[] = [];
      let mat: THREE.Material = mats.dungeon_texture!;
      node.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        geos.push(m.geometry.clone().applyMatrix4(m.matrixWorld));
        mat = matFor(m.material);
      });
      hit = { geo: geos.length > 1 ? mergeGeometries(geos)! : geos[0]!, mat };
      cache.set(name, hit);
      return hit;
    },
  };
}

/**
 * KayKit characters arrive as ten or so skinned pieces on one skeleton.
 * Merging the pieces that share a material takes a crowd from hundreds of
 * draw calls down to a few dozen.
 */
function prepareBody(
  scene: THREE.Object3D,
  matFor: (m: THREE.Material | THREE.Material[]) => THREE.Material,
  hide: string[] = [],
) {
  const groups = new Map<THREE.Material, THREE.SkinnedMesh[]>();
  const drop: THREE.Object3D[] = [];
  const hidden = new Set(hide.map((n) => THREE.PropertyBinding.sanitizeNodeName(n)));
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    if (hidden.has(m.name)) { drop.push(m); return; }
    const mat = matFor(m.material);
    m.castShadow = true;
    if (m.isSkinnedMesh) groups.set(mat, [...(groups.get(mat) ?? []), m]);
    else m.material = mat;
  });
  for (const o of drop) o.removeFromParent();
  for (const [mat, parts] of groups) {
    const first = parts[0]!;
    const merged = new THREE.SkinnedMesh(mergeGeometries(parts.map((p) => p.geometry))!, mat);
    merged.name = `merged_${mat.uuid}`;
    merged.castShadow = mat.type !== "MeshBasicMaterial";
    merged.frustumCulled = false;
    first.parent!.add(merged);
    merged.bind(first.skeleton, first.bindMatrix);
    for (const p of parts) p.removeFromParent();
  }
  return scene;
}
