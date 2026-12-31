import * as THREE from "three";
import { clone as cloneRig } from "three/addons/utils/SkeletonUtils.js";
import type { Assets, Body, HeroBody } from "./assets.ts";
import type { Weapon } from "./weapons.ts";

const HEROES: HeroBody[] = ["hero", "knight", "barbarian", "wizard", "thief"];

/** One animated KayKit character. Materials are cloned so each can flash alone. */
export class Character {
  readonly root = new THREE.Group();
  readonly mixer: THREE.AnimationMixer;
  private mats: THREE.MeshLambertMaterial[] = [];
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private rig: THREE.Object3D;

  constructor(assets: Assets, readonly body: Body, held: { right?: string; left?: string } = {}) {
    this.rig = cloneRig(assets.bodies[body]);
    this.root.add(this.rig);
    const own = new Map<THREE.Material, THREE.MeshLambertMaterial>();
    const mine = (m: THREE.Material) => {
      if (m.type !== "MeshLambertMaterial") return m;
      let c = own.get(m);
      if (!c) { c = (m as THREE.MeshLambertMaterial).clone(); own.set(m, c); this.mats.push(c); }
      return c;
    };
    for (const [slot, prop] of [["handslotr", held.right], ["handslotl", held.left]] as const) {
      if (!prop) continue;
      const { geo, mat } = assets.prop(prop);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      this.rig.getObjectByName(slot)?.add(mesh);
    }
    this.rig.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.material = mine(m.material as THREE.Material);
    });
    this.mixer = new THREE.AnimationMixer(this.rig);
    const clips = (HEROES as Body[]).includes(body) ? assets.heroClips : assets.boneClips;
    for (const [name, clip] of clips) this.actions.set(name, this.mixer.clipAction(clip));
  }

  bone(name: string) { return this.rig.getObjectByName(name); }

  /** Plays a clip over the whole body. `seconds` stretches it to an exact length. */
  play(name: string, opt: { loop?: boolean; speed?: number; seconds?: number; fade?: number; restart?: boolean } = {}) {
    const next = this.actions.get(name);
    if (!next) throw new Error(`No animation called ${name}`);
    const { loop = true, fade = 0.15 } = opt;
    if (next === this.current && !opt.restart) {
      next.timeScale = opt.speed ?? 1;
      return next;
    }
    const prev = this.current;
    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    next.clampWhenFinished = !loop;
    next.timeScale = opt.seconds ? next.getClip().duration / opt.seconds : opt.speed ?? 1;
    next.setEffectiveWeight(1).play();
    if (prev && prev !== next) { if (fade > 0) next.crossFadeFrom(prev, fade, false); else prev.stop(); }
    this.current = next;
    return next;
  }

  stopAll() { this.mixer.stopAllAction(); this.current = null; }

  glow(color: number, amount: number) {
    for (const m of this.mats) m.emissive.setHex(color).multiplyScalar(amount);
  }
  tint(color: number) { for (const m of this.mats) m.color.setHex(color); }
}

const UPPER = /^(spine|chest|head|upperarm|lowerarm|wrist|hand|elbow)/;
type Gait = "Idle" | "Running_A" | "Running_Strafe_Left" | "Running_Strafe_Right" | "Walking_Backwards";

/** The hero runs with the legs while the arms keep the weapon on target. */
export class Hero extends Character {
  private legs = new Map<Gait, THREE.AnimationAction>();
  private arms: THREE.AnimationAction;
  private gait: Gait = "Idle";
  private layered = false;

  constructor(assets: Assets, readonly weapon: Weapon) {
    super(assets, weapon.hero, weapon.held);
    const part = (name: string, upper: boolean) => {
      const src = assets.heroClips.get(name)!;
      return new THREE.AnimationClip(`${name}_${upper ? "arms" : "legs"}`, src.duration,
        src.tracks.filter((t) => UPPER.test(t.name) === upper));
    };
    for (const g of ["Idle", "Running_A", "Running_Strafe_Left", "Running_Strafe_Right", "Walking_Backwards"] as const) {
      this.legs.set(g, this.mixer.clipAction(part(g, false)));
    }
    this.arms = this.mixer.clipAction(part(weapon.clip, true));
    this.arms.setLoop(THREE.LoopOnce, 1);
    this.arms.clampWhenFinished = true;
  }

  private startLayers() {
    if (this.layered) return;
    this.stopAll();
    this.layered = true;
    for (const [g, a] of this.legs) a.reset().setEffectiveWeight(g === this.gait ? 1 : 0).play();
    this.arms.reset().setEffectiveWeight(1).play();
    this.arms.time = this.arms.getClip().duration;
  }
  override play(...args: Parameters<Character["play"]>) {
    if (this.layered) { this.stopAll(); this.layered = false; }
    return super.play(...args);
  }

  attack(seconds: number) {
    this.startLayers();
    this.arms.reset().play();
    this.arms.timeScale = this.arms.getClip().duration / Math.max(0.16, seconds);
  }

  /** Move direction (mx, mz) and facing (fx, fz), both on the ground plane. */
  walk(mx: number, mz: number, fx: number, fz: number, speed: number, dt: number) {
    this.startLayers();
    const forward = mx * fx + mz * fz;
    const left = mx * fz - mz * fx;
    let g: Gait = "Idle";
    if (mx || mz) {
      if (Math.abs(left) > Math.abs(forward) * 1.2) g = left > 0 ? "Running_Strafe_Left" : "Running_Strafe_Right";
      else g = forward > 0 ? "Running_A" : "Walking_Backwards";
    }
    this.gait = g;
    for (const [name, a] of this.legs) {
      const w = a.getEffectiveWeight();
      a.setEffectiveWeight(THREE.MathUtils.damp(w, name === g ? 1 : 0, 16, dt));
      a.timeScale = name === "Idle" ? 1 : (speed / 6.4) * (name === "Walking_Backwards" ? 1.7 : 1.05);
    }
  }
}
