import * as THREE from "three";
import { loadAssets, type Assets } from "./assets.ts";
import { buildArena, softDot, HALF_D, HALF_W, type Block } from "./arena.ts";
import { Character, Hero } from "./character.ts";
import {
  AFFIXES, DEPTHS, FOES, LAST_WAVE, blowOf, crowdLimit, depthOf, eliteChance, hpScale, isBossWave, orbSpeed, spawnGap, speedScale,
  waveEvent, waveFoes, windupScale, type Affix, type FoeKind, type FoeType,
} from "./foes.ts";
import { Fx } from "./fx.ts";
import { Input, KeyboardMouse, type Actions } from "./input.ts";
import { Sfx } from "./audio.ts";
import { UPGRADES, abilitiesOf, draft, statsFor, upgradeById, type Stats } from "./upgrades.ts";
import { WEAPONS, weaponById, type Missile, type Weapon, type WeaponId } from "./weapons.ts";

export type Phase = "loading" | "menu" | "armory" | "playing" | "draft" | "paused" | "dead" | "won";

/** What React sees. Replaced, never mutated, and only when something visible changed. */
export interface View {
  phase: Phase; progress: number; error: string | null;
  wave: number; left: number; hp: number; maxHp: number;
  /** 0 just used, 1 ready. */
  dash: number; burst: number;
  kills: number; hurts: number; best: number; muted: boolean; rerolls: number;
  boss: number | null; bossName: string;
  weapon: WeaponId;
  /** Abilities on Q, R and F. `ready` runs from 0 to 1. */
  skills: { id: string; ready: number }[];
  /** Grave Ward is up. null when you do not have it. */
  ward: boolean | null;
  /** The last wave cleared in a run you can go back to. */
  saved: number | null;
  choices: string[]; owned: [string, number][];
  icons: Record<string, string>;
}

interface Foe {
  kind: FoeKind; type: FoeType; char: Character; affix: Affix | null;
  x: number; z: number; vx: number; vz: number; hp: number; max: number;
  state: "rise" | "chase" | "windup" | "lunge" | "channel" | "rest" | "dying";
  t: number; flash: number; burn: number; burnTick: number; slow: number; dagger: number; frozen: number;
  /** Hits taken from hexes, for Deepening Hex. */
  marks: number;
  /** Multipliers on speed and on attack warnings. */
  pace: number; wind: number;
  /** Lunges still to come, summons used, and the clock and angle of a spiral. */
  combo: number; casts: number; tick: number; spin: number;
  side: number; attack: "swing" | "cast" | "lunge" | "slam" | "ring" | "summon" | "shoot" | "explode" | "blink" | "strikes" | "spiral" | "fan";
  tx: number; tz: number; size: number; cancel: (() => void) | null; face: number; alive: boolean; shown: number;
}
interface Bolt {
  kind: Missile; x: number; z: number; vx: number; vz: number; life: number; pierce: number; bounce: number; hit: Set<Foe>; dmg: number;
  scale: number; splash: number; seek: number;
  /** Axes only: on the way home, and seconds left to spin at the far end. */
  back: boolean; hover: number; tick: number;
}
interface Orb { x: number; z: number; vx: number; vz: number; life: number }
interface Blast { t: number; x: number; z: number; r: number; dmg: number; hurtsHero: boolean; color?: number; blow?: number; shake?: number }
/** Ground that hurts skeletons standing on it. */
interface Zone { kind: "hail" | "fire"; x: number; z: number; r: number; t: number; tick: number; every: number; dmg: number }
interface Turret { mesh: THREE.Mesh; x: number; z: number; t: number; fire: number; dmg: number }
interface Keg { mesh: THREE.Mesh; x: number; z: number; live: boolean }
interface Potion { mesh: THREE.Mesh; x: number; z: number; t: number }
/** A run between waves, as kept in localStorage. */
interface Saved {
  weapon: WeaponId; wave: number; hp: number; kills: number; hurts: number; rerolls: number; revived: number;
  owned: [string, number][]; choices: string[];
}

const BOLT_MAX = 300, ORB_MAX = 320, HERO_R = 0.5, BURST_COOLDOWN = 10, BURST_R = 5.2, KEG_R = 0.85, SAVE = "gravebolt.run";
const SWING_REACH = 3.2, SWING_ARC = 2.5;
/** How close a missile must pass to hit, and the colour of its trail. */
const MISSILES: Record<Missile, { r: number; trail: number }> = {
  arrow: { r: 0.32, trail: 0xffe0ae }, knife: { r: 0.34, trail: 0xdfe6f0 }, axe: { r: 0.6, trail: 0xffc890 },
  fire: { r: 0.4, trail: 0xff7a24 }, hex: { r: 0.36, trail: 0xc070ff }, crescent: { r: 1.1, trail: 0xbfe8ff },
};
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const turnTo = (from: number, to: number, k: number, dt: number) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + d * (1 - Math.exp(-k * dt));
};

export class Game {
  readonly input = new Input();
  readonly sfx = new Sfx();
  view: View = {
    phase: "loading", progress: 0, error: null, wave: 0, left: 0, hp: 5, maxHp: 5, dash: 1, burst: 1, kills: 0, hurts: 0,
    best: 0, muted: false, rerolls: 2, boss: null, bossName: "", choices: [], owned: [], icons: {},
    weapon: "crossbow", skills: [], ward: null, saved: null,
  };
  private listeners = new Set<() => void>();

  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
  private camPos = new THREE.Vector3(3.2, 2.6, 7.6);
  private camLook = new THREE.Vector3(1.6, 1.5, 0);
  private sky = new THREE.HemisphereLight(0xb9c4dc, 0x6a5240, 1.7);
  private sun!: THREE.DirectionalLight;
  private lantern = new THREE.PointLight(0xffc98a, 16, 11, 1.4);
  private assets!: Assets;
  private fx!: Fx;
  private arena!: ReturnType<typeof buildArena>;
  private overlay!: CanvasRenderingContext2D;
  private canvas!: HTMLCanvasElement;
  private raf = 0;
  private last = 0;
  private time = 0;
  private slowmo = 0;
  private hitstop = 0;
  private off = new AbortController();
  private cast: Character[] = [];

  private hero!: Hero;
  private heroes = new Map<WeaponId, Hero>();
  private weapon: Weapon = WEAPONS[0]!;
  private px = 0; private pz = 0; private face = 0; private aimX = 0; private aimZ = 1; private spotX = 0; private spotZ = 0;
  private hp = 5; private safe = 0; private fireT = 0; private shots = 0;
  private dashT = 0; private dashing = 0; private dashX = 0; private dashZ = 0;
  private burstT = 0; private kills = 0; private hurts = 0; private leechCount = 0; private daggerAngle = 0;
  private owned = new Map<string, number>();
  private stats: Stats = statsFor(this.owned, this.weapon);
  /** Seconds until each ability is back, by id. */
  private skillT = new Map<string, number>();
  private wardUp = false; private wardT = 0; private revived = 0;
  /** Seconds left of Bone Ward, Red Mist and Stopped Clock. */
  private shieldT = 0; private rageT = 0; private clockT = 0;
  private rerolls = 2;

  private event: ReturnType<typeof waveEvent> = null; private rockT = 0;
  private wave = 0; private queue: FoeKind[] = []; private spawnT = 0; private clearT = -1;
  private foes: Foe[] = [];
  private pool = new Map<FoeKind, Character[]>();
  private bolts: Bolt[] = []; private orbs: Orb[] = []; private blasts: Blast[] = [];
  private kegs: Keg[] = []; private potions: Potion[] = [];
  private zones: Zone[] = []; private turrets: Turret[] = [];
  private boltMeshes!: Record<Missile, THREE.InstancedMesh>; private orbMesh!: THREE.InstancedMesh; private orbGlow!: THREE.Points;
  private daggers: THREE.Mesh[] = [];

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getView = () => this.view;
  private set(patch: Partial<View>) {
    let changed = false;
    for (const k in patch) if (patch[k as keyof View] !== this.view[k as keyof View]) { changed = true; break; }
    if (!changed) return;
    this.view = { ...this.view, ...patch };
    for (const fn of this.listeners) fn();
  }

  // ---------------------------------------------------------------- set-up

  async start(canvas: HTMLCanvasElement, overlay: HTMLCanvasElement) {
    this.canvas = canvas;
    this.overlay = overlay.getContext("2d")!;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    } catch {
      this.set({ error: "This game needs WebGL, and your browser has it turned off." });
      return;
    }
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.scene.background = new THREE.Color(0x100e10);
    this.scene.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xffe6c4, 2.1);
    this.sun.position.set(-9, 20, 9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -20, right: 20, top: 17, bottom: -17, near: 1, far: 50 });
    this.scene.add(this.sun, this.lantern);

    let best = 0, muted = false;
    try { best = Number(localStorage.getItem("gravebolt.best")) || 0; muted = localStorage.getItem("gravebolt.muted") === "1"; } catch {}
    this.sfx.setMuted(muted);
    this.set({ best, muted, saved: this.readSave()?.wave ?? null });

    try {
      this.assets = await loadAssets((d, t) => this.set({ progress: d / t }));
    } catch (e) {
      console.error(e);
      this.set({ error: "The models did not load. Reload the page to try again." });
      return;
    }
    if (this.off.signal.aborted) return;
    this.fx = new Fx(this.scene);
    this.arena = buildArena(this.assets, this.scene);
    this.buildPools();
    this.wield("crossbow");
    this.input.add(new KeyboardMouse(canvas));

    const opt = { signal: this.off.signal };
    const watch = new ResizeObserver(() => this.resize());
    watch.observe(canvas.parentElement!);
    this.off.signal.addEventListener("abort", () => watch.disconnect());
    this.resize();
    window.addEventListener("keydown", (e) => this.key(e), opt);
    window.addEventListener("blur", () => this.pause(true), opt);
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.pause(true); }, opt);

    this.set({ icons: this.drawIcons() });
    this.toMenu();
    this.last = performance.now();
    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame);
      const dt = Math.min(0.04, (now - this.last) / 1000);
      this.last = now;
      this.tick(dt);
      this.draw();
    };
    this.raf = requestAnimationFrame(frame);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.off.abort();
    this.renderer?.dispose();
  }

  private buildPools() {
    // Missiles fly along +Z. The models stand up along Y.
    const flying = (name: string, x: number, y: number, z: number, flip = 1) => {
      const { geo: source, mat } = this.assets.prop(name);
      const geo = source.clone();
      geo.computeBoundingBox();
      const size = geo.boundingBox!.getSize(new THREE.Vector3());
      if (size.y > size.z) geo.rotateX((Math.PI / 2) * flip);
      geo.center().scale(x, y, z);
      return new THREE.InstancedMesh(geo, mat, BOLT_MAX);
    };
    const orb = (color: number, r: number) => new THREE.InstancedMesh(new THREE.IcosahedronGeometry(r, 1), new THREE.MeshBasicMaterial({ color, toneMapped: false }), BOLT_MAX);
    this.boltMeshes = {
      arrow: flying("arrow", 1.7, 1.7, 1.35), knife: flying("dagger", 1.2, 1.2, 1.2), axe: flying("axe_1handed", 1.35, 1.35, 1.35),
      fire: orb(0xff8a2a, 0.34), hex: orb(0xc67aff, 0.2),
      crescent: new THREE.InstancedMesh(new THREE.RingGeometry(0.75, 1.15, 24, 1, -1.1, 2.2).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2).translate(0, 0, -0.8),
        new THREE.MeshBasicMaterial({ color: 0xc8ecff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }), BOLT_MAX),
    };
    this.orbMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.31, 1), new THREE.MeshBasicMaterial({ color: 0xe8185a, toneMapped: false }), ORB_MAX);
    const glowGeo = new THREE.BufferGeometry();
    glowGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ORB_MAX * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.orbGlow = new THREE.Points(glowGeo, new THREE.PointsMaterial({ map: softDot(), color: 0xff2f6d, size: 2.1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    for (const m of [...Object.values(this.boltMeshes), this.orbMesh, this.orbGlow]) { m.frustumCulled = false; this.scene.add(m); }
    const dagger = this.assets.prop("dagger");
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(dagger.geo, dagger.mat);
      m.castShadow = true; m.visible = false; m.scale.setScalar(1.25);
      this.scene.add(m); this.daggers.push(m);
    }
    const keg = this.assets.prop("keg");
    for (const [x, z] of this.arena.kegSpots) {
      const mesh = new THREE.Mesh(keg.geo, keg.mat);
      mesh.position.set(x, 0, z); mesh.scale.setScalar(0.72); mesh.rotation.y = x;
      mesh.castShadow = mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.kegs.push({ mesh, x, z, live: true });
    }
  }

  /** The cards show the real models, photographed once at load. */
  private drawIcons() {
    const icons: Record<string, string> = {};
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(192, 192, false);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.2;
    const scene = new THREE.Scene();
    const key = new THREE.DirectionalLight(0xfff0dc, 3.4);
    key.position.set(-3, 5, 5);
    scene.add(new THREE.HemisphereLight(0xdfe6f5, 0x7a5a44, 1.8), key);
    const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    for (const name of new Set([...UPGRADES, ...WEAPONS].map((u) => u.icon))) {
      const { geo, mat } = this.assets.prop(name);
      const mesh = new THREE.Mesh(geo, mat);
      const turn = new THREE.Group();
      geo.computeBoundingBox();
      const box = geo.boundingBox!, c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      mesh.position.copy(c).negate();
      turn.add(mesh);
      if (size.z > size.y * 1.6) turn.rotation.set(0.75, -0.75, 0.2); // lying flat: tip it toward the camera
      else if (size.y > Math.max(size.x, size.z) * 1.5) turn.rotation.set(0.15, -0.4, -0.7); // long and thin: lay it diagonally
      else turn.rotation.set(0.28, -0.5, 0);
      scene.add(turn);
      const rad = size.length() / 2;
      cam.position.set(0, 0, (rad / Math.sin(THREE.MathUtils.degToRad(14))) * 0.86);
      cam.lookAt(0, 0, 0);
      r.render(scene, cam);
      icons[name] = r.domElement.toDataURL("image/png");
      turn.removeFromParent();
    }
    r.dispose();
    r.forceContextLoss();
    return icons;
  }

  private resize() {
    const box = this.canvas.parentElement!;
    const w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const o = this.overlay.canvas;
    o.width = w * dpr; o.height = h * dpr;
    this.overlay.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---------------------------------------------------------------- phases

  private key(e: KeyboardEvent) {
    const p = this.view.phase;
    if (e.code === "KeyM") this.toggleMute();
    else if (e.code === "Escape" || e.code === "KeyP") { if (p === "playing") this.pause(); else if (p === "paused") this.resume(); }
    else if (p === "draft") {
      const n = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
      if (n >= 0) this.pick(n); else if (e.code === "KeyR") this.reroll();
    }
  }
  toggleMute() {
    const muted = !this.view.muted;
    this.sfx.setMuted(muted);
    if (!muted) this.sfx.unlock();
    try { localStorage.setItem("gravebolt.muted", muted ? "1" : "0"); } catch {}
    this.set({ muted });
  }
  /** `auto` is a lost window, which should not pause during the menu or a draft. */
  pause(auto = false) { if (this.view.phase === "playing" && !(auto && this.keepRunning)) this.set({ phase: "paused" }); }
  resume() { if (this.view.phase === "paused") this.set({ phase: "playing" }); }
  /** Set by tests that drive the game without focus. */
  keepRunning = false;

  private clearField() {
    for (const f of this.foes) this.retire(f);
    this.foes = [];
    this.bolts = []; this.orbs = []; this.blasts = []; this.queue = [];
    this.zones = [];
    for (const t of this.turrets) t.mesh.removeFromParent();
    this.turrets = [];
    for (const p of this.potions) p.mesh.removeFromParent();
    this.potions = [];
    for (const k of this.kegs) { k.live = true; k.mesh.visible = true; }
    for (const c of this.cast) c.root.removeFromParent();
    this.cast = [];
    this.fx.clear();
    this.slowmo = this.hitstop = 0;
  }

  toMenu() {
    this.clearField();
    this.owned.clear();
    this.refreshStats();
    this.wave = 0; this.event = null;
    this.light();
    this.px = 0; this.pz = 0; this.face = 0.12;
    this.hero.glow(0, 0);
    this.hero.play("Idle");
    // The crowd behind the hero on the title screen.
    for (const [kind, x, z, turn] of [["minion", -2.6, -3.2, 0.5], ["warrior", 2.5, -4.4, -0.2], ["mage", 5.2, -3, -0.7], ["rogue", -0.3, -5.4, 0.1], ["minion", 7.4, -5.2, -0.8]] as const) {
      const c = new Character(this.assets, FOES[kind].body, FOES[kind].held);
      c.tint(FOES[kind].tint);
      c.root.position.set(x, 0, z); c.root.rotation.y = turn; c.root.scale.setScalar(FOES[kind].scale);
      c.play("Idle_Combat").time = Math.random() * 3;
      this.scene.add(c.root); this.cast.push(c);
    }
    for (const d of this.daggers) d.visible = false;
    this.set({ phase: "menu", boss: null, saved: this.readSave()?.wave ?? null });
  }

  /** The weapon picker. The hero stands beside it and shows off whatever you point at. */
  toArmory() { if (this.view.phase !== "menu") this.toMenu(); this.sfx.unlock(); this.preview(this.weapon.id); this.set({ phase: "armory" }); }
  preview(id: WeaponId) {
    if (id === this.view.weapon && this.view.phase === "armory") return;
    this.wield(id);
    this.hero.play("Cheer", { loop: false, fade: 0 });
  }
  private wield(id: WeaponId) {
    this.weapon = weaponById(id)!;
    this.hero?.root.removeFromParent();
    let hero = this.heroes.get(id);
    if (!hero) this.heroes.set(id, (hero = new Hero(this.assets, this.weapon)));
    this.hero = hero;
    this.scene.add(hero.root);
    this.hero.glow(0, 0);
    this.refreshStats();
    this.set({ weapon: id });
  }

  /** Colours for the depth you are in, dimmed when the lights are out. */
  private light() {
    const depth = depthOf(this.wave), d = DEPTHS[depth]!, dim = this.event === "dark" ? 0.13 : 1;
    this.arena.setDepth(depth);
    this.sky.color.setHex(d.sky); this.sky.intensity = 1.7 * dim;
    this.sun.color.setHex(d.sun); this.sun.intensity = 2.1 * dim;
    this.lantern.intensity = dim < 1 ? 34 : 16;
    (this.scene.background as THREE.Color).setHex(d.back);
  }

  // Runs are saved between waves, because a hundred of them is a long sitting.
  private save(choices: string[]) {
    const run: Saved = {
      weapon: this.weapon.id, wave: this.wave, hp: this.hp, kills: this.kills, hurts: this.hurts, rerolls: this.rerolls, revived: this.revived,
      owned: [...this.owned], choices,
    };
    try { localStorage.setItem(SAVE, JSON.stringify(run)); } catch {}
  }
  private readSave(): Saved | null {
    try {
      const run = JSON.parse(localStorage.getItem(SAVE) ?? "null") as Saved | null;
      const known = (id: string) => !!upgradeById(id);
      if (!run || !weaponById(run.weapon) || !(run.wave >= 1) || !(run.hp >= 1)) return null;
      if (!run.owned.every(([id, n]) => known(id) && n > 0) || !run.choices.length || !run.choices.every(known)) return null;
      return run;
    } catch { return null; }
  }
  private dropSave() { try { localStorage.removeItem(SAVE); } catch {} }
  continueRun() {
    const run = this.readSave();
    if (!run) { this.set({ saved: null }); return; }
    this.newRun(run.weapon, run);
  }

  newRun(id: WeaponId = this.weapon.id, from?: Saved) {
    this.sfx.unlock();
    this.clearField();
    this.owned.clear();
    this.wield(id);
    for (const [k, n] of from?.owned ?? [[this.weapon.gift, 1] as const]) this.owned.set(k, n);
    this.refreshStats();
    this.px = 0; this.pz = 2; this.hp = Math.min(this.stats.maxHp, from?.hp ?? this.stats.maxHp);
    this.kills = from?.kills ?? 0; this.hurts = from?.hurts ?? 0; this.leechCount = this.shots = 0;
    this.safe = this.fireT = this.dashT = this.dashing = this.burstT = 0;
    this.shieldT = this.rageT = this.clockT = this.wardT = 0;
    this.wardUp = this.stats.ward > 0;
    this.skillT.clear();
    this.revived = from?.revived ?? 0;
    this.rerolls = from?.rerolls ?? 2; this.wave = from?.wave ?? 0;
    this.hero.walk(0, 0, 0, 1, 6, 0.016);
    if (!from) { this.dropSave(); this.nextWave(); return; }
    this.event = null;
    this.light();
    this.set({ phase: "draft", wave: this.wave, choices: from.choices, rerolls: this.rerolls });
    this.sync();
  }

  private nextWave() {
    this.wave++;
    this.event = waveEvent(this.wave);
    this.light();
    this.queue = waveFoes(this.wave);
    this.spawnT = 0.9; this.clearT = -1; this.rockT = 2.5;
    for (const k of this.kegs) if (!k.live && Math.hypot(k.x - this.px, k.z - this.pz) > 2) {
      k.live = true; k.mesh.visible = true;
      this.fx.burst(k.x, 0.4, k.z, 0x8a5a3c, 5, 2);
    }
    this.sfx.play(isBossWave(this.wave) ? "roar" : "wave");
    this.set({ phase: "playing", wave: this.wave, choices: [] });
    this.sync();
  }

  private openDraft() {
    const choices = draft(this.owned, this.weapon.id, this.stats.cards, this.wave === 1).map((u) => u.id);
    this.save(choices);
    this.set({ phase: "draft", choices, rerolls: this.rerolls });
  }
  pick(i: number) {
    const id = this.view.choices[i];
    if (this.view.phase !== "draft" || !id) return;
    this.owned.set(id, (this.owned.get(id) ?? 0) + 1);
    this.refreshStats();
    if (id === "hearts") this.hp += 2;
    if (id === "gward") this.wardUp = true;
    this.hp = Math.min(this.stats.maxHp, this.hp);
    this.sfx.play("pick");
    this.nextWave();
  }
  reroll() {
    if (this.view.phase !== "draft" || this.rerolls < 1) return;
    this.rerolls--;
    this.openDraft();
  }
  keepGoing() { if (this.view.phase === "won") this.openDraft(); }
  private refreshStats() {
    this.stats = statsFor(this.owned, this.weapon);
    this.set({ owned: [...this.owned], maxHp: this.stats.maxHp });
  }
  private end(phase: "dead" | "won") {
    const reached = phase === "won" ? this.wave : this.wave - 1;
    if (reached > this.view.best) {
      this.set({ best: reached });
      try { localStorage.setItem("gravebolt.best", String(reached)); } catch {}
    }
    this.dropSave();
    this.sfx.play(phase === "won" ? "win" : "lose");
    this.set({ phase, boss: null });
  }

  private sync() {
    const boss = this.foes.filter((f) => f.type.boss && f.alive);
    const skills = abilitiesOf(this.owned).map((id) => ({ id, ready: Math.round((1 - Math.max(0, this.skillT.get(id) ?? 0) / this.cooldown(id)) * 36) / 36 }));
    const old = this.view.skills;
    this.set({
      hp: this.hp, kills: this.kills, hurts: this.hurts,
      left: this.queue.length + this.foes.filter((f) => f.alive).length,
      dash: Math.round((1 - Math.max(0, this.dashT) / this.stats.dashCooldown) * 24) / 24,
      burst: Math.round((1 - Math.max(0, this.burstT) / (BURST_COOLDOWN * this.stats.shoveCooldown)) * 36) / 36,
      boss: boss.length ? Math.round((boss.reduce((n, b) => n + Math.max(0, b.hp), 0) / boss.reduce((n, b) => n + b.max, 0)) * 100) / 100 : null,
      bossName: boss.map((b) => b.type.boss).join(" and "),
      ward: this.stats.ward ? this.wardUp : null,
      skills: old.length === skills.length && skills.every((k, i) => k.id === old[i]!.id && k.ready === old[i]!.ready) ? old : skills,
    });
  }

  // ---------------------------------------------------------------- frame

  /** Moves the whole game on by `real` seconds. Draws nothing, so tests can fast-forward. */
  tick(real: number) {
    const phase = this.view.phase;
    if (phase === "loading" || phase === "paused") return;
    this.time += real;
    let dt = real;
    if (this.hitstop > 0) { this.hitstop -= real; dt *= 0.06; }
    if (this.slowmo > 0) { this.slowmo -= real; dt *= 0.3; }
    this.arena.flicker(this.time);

    let foeDt = dt;
    const act = this.input.read(); // read every frame, so taps made in menus do not pile up
    if (phase === "playing") {
      foeDt = this.clockT > 0 ? dt * 0.25 : dt;
      this.moveHero(act, dt);
      this.spawn(foeDt);
      this.moveFoes(foeDt);
      this.moveBolts(dt);
      this.moveOrbs(foeDt);
      this.runBlasts(dt, foeDt);
      this.runZones(dt);
      this.runTurrets(dt);
      this.runPickups(dt);
      this.spinDaggers(dt);
      this.checkClear(dt);
      if (this.view.phase === "playing") this.sync();
    } else {
      for (const f of this.foes) f.char.mixer.update(dt);
      for (const c of this.cast) c.mixer.update(dt);
    }
    this.hero.root.position.set(this.px, 0, this.pz);
    this.hero.root.rotation.y = this.face;
    this.hero.mixer.update(dt);
    this.lantern.position.set(this.px, 3, this.pz + 0.8);
    this.fx.update(dt, foeDt);
    this.moveCamera(real);
  }

  private moveCamera(dt: number) {
    const armory = this.view.phase === "armory", menu = armory || this.view.phase === "menu";
    // A narrow window pulls the camera back a little, then has it follow the hero more closely.
    const narrow = THREE.MathUtils.clamp(1.5 / this.camera.aspect, 1, 1.35);
    const follow = THREE.MathUtils.clamp(0.62 + (1.3 - this.camera.aspect) * 0.6, 0.62, 0.95);
    if (menu) { tmpV.set(-1.4 + Math.sin(this.time * 0.25) * 0.3, 2.1, 6.6 * Math.max(1, narrow * 0.9)); tmpV2.set(-1.5 * Math.min(1, this.camera.aspect / 1.4), 1.45, 0); if (armory && this.camera.aspect > 1.2) { tmpV.x += 3.1; tmpV2.x += 3.3; } }
    else {
      const x = this.px * follow, z = this.pz * 0.55;
      tmpV.set(x, 20 * narrow, z + 14.2 * narrow);
      tmpV2.set(x, 0, z - 0.6);
    }
    const k = menu ? 2.5 : 5;
    this.camPos.lerp(tmpV, 1 - Math.exp(-k * dt));
    this.camLook.lerp(tmpV2, 1 - Math.exp(-k * dt));
    const s = this.fx.shake ** 2 * 0.7;
    this.camera.position.set(this.camPos.x + Math.sin(this.time * 71) * s, this.camPos.y + Math.sin(this.time * 83) * s, this.camPos.z);
    this.camera.lookAt(this.camLook);
    this.camera.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- hero

  private moveHero(a: Actions, dt: number) {
    const s = this.stats;
    this.safe -= dt; this.fireT -= dt; this.dashT -= dt; this.burstT -= dt;
    this.shieldT -= dt; this.rageT -= dt; this.clockT -= dt;
    for (const [id, t] of this.skillT) if (t > 0) this.skillT.set(id, t - dt);
    if (s.ward && !this.wardUp && (this.wardT -= dt) <= 0) { this.wardUp = true; this.fx.shock(this.px, this.pz, 1.6, 0x8fd2ff); this.sfx.play("block"); }

    if (a.aim) {
      tmpV.set(a.aim.x, a.aim.y, 0.5).unproject(this.camera).sub(this.camera.position);
      const k = (0.9 - this.camera.position.y) / tmpV.y;
      const dx = this.camera.position.x + tmpV.x * k - this.px, dz = this.camera.position.z + tmpV.z * k - this.pz;
      const d = Math.hypot(dx, dz);
      if (k > 0) { this.spotX = this.px + dx; this.spotZ = this.pz + dz; }
      if (d > 0.4 && k > 0) { this.aimX = dx / d; this.aimZ = dz / d; }
    } else {
      const f = this.nearest(this.px, this.pz, 30);
      this.spotX = f?.x ?? this.px + this.aimX * 6; this.spotZ = f?.z ?? this.pz + this.aimZ * 6;
      if (f) { const d = Math.hypot(f.x - this.px, f.z - this.pz) || 1; this.aimX = (f.x - this.px) / d; this.aimZ = (f.z - this.pz) / d; }
    }

    const mx = a.moveX, mz = -a.moveY;
    if (a.dash && this.dashT <= 0 && this.dashing <= 0) {
      const len = Math.hypot(mx, mz);
      this.dashX = len ? mx / len : this.aimX; this.dashZ = len ? mz / len : this.aimZ;
      this.dashing = 0.2; this.dashT = s.dashCooldown; this.safe = Math.max(this.safe, 0.34);
      this.hero.play("Dodge_Forward", { loop: false, seconds: 0.26, fade: 0.04, restart: true });
      this.sfx.play("dash");
      this.fx.burst(this.px, 0.2, this.pz, 0xb9aa94, 8, 3);
      if (s.dashBlast) this.blasts.push({ t: 0.12, x: this.px, z: this.pz, r: (2.6 + s.dashBlast * 0.4) * s.size, dmg: this.might * (0.5 + 0.45 * s.dashBlast), hurtsHero: false });
    }
    if (a.burst && this.burstT <= 0) this.burst();
    a.skills.forEach((on, i) => { if (on) this.useAbility(i); });
    const pace = s.speed * (this.rageT > 0 ? 1.2 : 1);

    if (this.dashing > 0) {
      this.dashing -= dt;
      this.px += this.dashX * 23 * dt; this.pz += this.dashZ * 23 * dt;
      this.face = Math.atan2(this.dashX, this.dashZ);
    } else {
      this.px += mx * pace * dt; this.pz += mz * pace * dt;
      this.face = turnTo(this.face, Math.atan2(this.aimX, this.aimZ), 26, dt);
      this.hero.walk(mx, mz, this.aimX, this.aimZ, pace, dt);
      if (a.fire && this.fireT <= 0) this.attack();
    }
    [this.px, this.pz] = this.collide(this.px, this.pz, HERO_R, true);
    if (this.safe > 0 && this.dashing <= 0 && this.hurtFlash()) this.hero.glow(0xff4030, 0.55);
    else if (this.shieldT > 0) this.hero.glow(0x4a9aff, this.shieldT < 0.8 && Math.sin(this.time * 24) > 0 ? 0.05 : 0.3);
    else this.hero.glow(0xff2010, this.rageT > 0 ? 0.35 : 0);
  }
  private hurtFlash() { return this.safe > 0.34 && Math.sin(this.time * 34) > 0; }

  /** What a blow of ordinary size does at this depth. Everything that is not a weapon hit scales from it. */
  private get might() { return 20 * hpScale(this.wave) ** 0.85; }

  private attack() {
    const s = this.stats;
    this.fireT = s.interval / (this.rageT > 0 ? 1.6 : 1);
    this.shots++;
    const base = Math.atan2(this.aimX, this.aimZ);
    this.strike(base);
    if (Math.random() < s.echo) this.strike(base + (this.shots % 2 ? 0.2 : -0.2));
    this.hero.attack(this.fireT);
    if (s.storm && this.shots % 4 === 0) this.storm();
  }

  private strike(base: number) {
    const s = this.stats, w = this.weapon;
    if (!w.missile) { this.swing(base); return; }
    const gap = w.missile === "axe" ? 0.24 : 0.13;
    for (let i = 0; i < s.bolts; i++) {
      this.launch(w.missile, this.px + Math.sin(base) * 0.7, this.pz + Math.cos(base) * 0.7, base + (i - (s.bolts - 1) / 2) * gap, s.damage,
        { life: w.life * (w.missile === "axe" ? s.reach : 1), pierce: s.pierce, bounce: s.bounce, splash: s.splash, seek: s.seek, hover: s.hover * 0.45 });
    }
    if (s.siege && this.shots % 5 === 0) {
      this.launch("arrow", this.px, this.pz, base, s.damage * (2.25 + 0.75 * s.siege) / 0.85 ** (s.bolts - 1), { life: w.life, pierce: 99, scale: 2.4 });
      this.sfx.play("burst");
    }
    this.sfx.play(w.missile === "fire" ? "fire" : w.missile === "hex" ? "hex" : w.missile === "axe" ? "swing" : "shoot");
    this.fx.burst(this.px + this.aimX, 1, this.pz + this.aimZ, MISSILES[w.missile].trail, 2, 2, 0.08);
  }
  private launch(kind: Missile, x: number, z: number, angle: number, dmg: number, opt: Partial<Pick<Bolt, "life" | "pierce" | "bounce" | "splash" | "seek" | "hover" | "scale">> & { speed?: number } = {}) {
    if (this.bolts.length >= BOLT_MAX) return;
    const speed = opt.speed ?? this.stats.boltSpeed;
    this.bolts.push({
      kind, x, z, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed, dmg, hit: new Set(), back: false, tick: 0,
      life: opt.life ?? 1, pierce: opt.pierce ?? 0, bounce: opt.bounce ?? 0, splash: opt.splash ?? 0, seek: opt.seek ?? 0, hover: opt.hover ?? 0,
      scale: (opt.scale ?? 1) * this.stats.size,
    });
  }

  private swing(angle: number) {
    const s = this.stats, whirl = s.whirl > 0 && this.shots % 4 === 0;
    const reach = SWING_REACH * s.reach * Math.sqrt(s.size), arc = whirl ? Math.PI * 2 : SWING_ARC, dmg = s.damage * (whirl ? 1.2 + 0.3 * s.whirl : 1);
    const inside = (x: number, z: number, r: number) => {
      const dx = x - this.px, dz = z - this.pz, d = Math.hypot(dx, dz);
      if (d > reach + r) return false;
      const off = Math.atan2(dx, dz) - angle;
      return d < r + 0.8 || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < arc / 2 + r / d;
    };
    this.fx.slash(this.px, this.pz, angle, reach, arc, s.burn ? 0xff9a4a : s.slow ? 0x9fd8ff : 0xf4ead2);
    this.sfx.play("slash");
    for (const f of [...this.foes]) {
      if (!f.alive || !inside(f.x, f.z, f.type.radius)) continue;
      const d = Math.hypot(f.x - this.px, f.z - this.pz) || 1;
      this.hurtFoe(f, dmg, ((f.x - this.px) / d) * 7, ((f.z - this.pz) / d) * 7);
    }
    this.orbs = this.orbs.filter((o) => {
      if (!inside(o.x, o.z, 0.3)) return true;
      this.fx.burst(o.x, 1, o.z, 0xff5a8c, 3, 3, 0.1);
      return false;
    });
    // A sword reaches less far than the keg's own blast, so the fuse is long enough to step away.
    for (const k of this.kegs) if (inside(k.x, k.z, 0.6)) this.lightKeg(k, 0.8);
    if (s.crescent) this.launch("crescent", this.px, this.pz, angle, s.damage * (0.3 + 0.2 * s.crescent), { life: 0.55, pierce: 99, speed: 21 });
  }

  // ---------------------------------------------------------------- abilities

  private cooldown(id: string) { return (upgradeById(id)?.ability ?? 1) * this.stats.cooldown * 0.93 ** ((this.owned.get(id) ?? 1) - 1); }

  private useAbility(slot: number) {
    const id = abilitiesOf(this.owned)[slot];
    if (!id || (this.skillT.get(id) ?? 0) > 0) return;
    this.skillT.set(id, this.cooldown(id));
    const s = this.stats, n = this.owned.get(id)!, power = this.might * s.power;
    const sx = THREE.MathUtils.clamp(this.spotX, -HALF_W, HALF_W), sz = THREE.MathUtils.clamp(this.spotZ, -HALF_D, HALF_D);
    switch (id) {
      case "hail":
        this.addZone({ kind: "hail", x: sx, z: sz, r: 3.4 * s.size, t: 3, tick: 0, every: 0.25, dmg: power * (0.25 + 0.1 * n) }, 0xffd27a);
        this.sfx.play("shoot");
        break;
      case "meteor": {
        const r = (3 + 0.3 * n) * s.size;
        this.fx.area(sx, sz, r, 0xffb04a, 0.65);
        this.fx.streak(tmpV.set(sx - 5, 16, sz - 4), tmpV2.set(sx, 0.5, sz), 0xff7a24, 0.9, 0.65);
        this.blasts.push({ t: 0.65, x: sx, z: sz, r, dmg: power * (1.8 + 0.8 * n), hurtsHero: false, color: 0xff7a24, shake: 0.6 });
        this.sfx.play("fire");
        break;
      }
      case "nova": {
        const r = 6.2 * s.size;
        this.fx.shock(this.px, this.pz, r, 0x9fe4ff, 0.45);
        this.fx.boom(this.px, this.pz, r * 0.7, 0x8fd2ff, 0.1);
        this.sfx.play("freeze");
        for (const f of [...this.foes]) if (f.alive && Math.hypot(f.x - this.px, f.z - this.pz) < r + f.type.radius) {
          this.freeze(f, 1.5 + 0.5 * n);
          this.hurtFoe(f, power * (0.3 + 0.3 * n), 0, 0, "#a5e6ff");
        }
        break;
      }
      case "blades": {
        const count = 14 + 4 * n;
        for (let i = 0; i < count; i++) this.launch("knife", this.px, this.pz, (i / count) * Math.PI * 2, power * (0.45 + 0.2 * n), { life: 0.6, pierce: 2 + n, speed: 20 });
        this.sfx.play("slash");
        break;
      }
      case "ward": this.shieldT = 1.8 + 0.7 * n; this.fx.shock(this.px, this.pz, 2, 0x8fd2ff); this.sfx.play("block"); break;
      case "clock": this.clockT = 2.4 + 0.6 * n; this.fx.shock(this.px, this.pz, 16, 0xffe08a, 0.6); this.sfx.play("freeze"); break;
      case "rage": this.rageT = 4 + n; this.fx.shock(this.px, this.pz, 3, 0xff3a1e); this.sfx.play("roar"); break;
      case "turret": {
        const { geo, mat } = this.assets.prop("Skeleton_Crossbow");
        const mesh = new THREE.Mesh(geo, mat);
        const [x, z] = this.collide(this.px + this.aimX * 1.2, this.pz + this.aimZ * 1.2, 0.5, true);
        mesh.position.set(x, 0.8, z); mesh.scale.setScalar(1.6); mesh.castShadow = true;
        this.scene.add(mesh);
        this.turrets.push({ mesh, x, z, t: 9 + n, fire: 0.2, dmg: power * (0.35 + 0.15 * n) });
        this.fx.burst(x, 0.3, z, 0xb9aa94, 8, 3);
        this.sfx.play("block");
        break;
      }
      case "thunder": {
        const done = new Set<Foe>();
        for (let i = 0; i < 4 + 2 * n; i++) {
          const f = this.nearest(this.px, this.pz, 13, done);
          if (!f) break;
          done.add(f);
          this.fx.lightning(new THREE.Vector3(f.x, 11, f.z), new THREE.Vector3(f.x, 0.6, f.z));
          this.freeze(f, 0.7);
          this.hurtFoe(f, power * (0.9 + 0.35 * n), 0, 0, "#a5e6ff");
        }
        this.fx.shake = Math.min(1, this.fx.shake + 0.35);
        this.sfx.play("zap"); this.sfx.play("boom");
        break;
      }
    }
  }
  private freeze(f: Foe, seconds: number) {
    this.interrupt(f);
    f.frozen = Math.max(f.frozen, seconds * (f.type.boss ? 0.3 : 1));
  }
  private addZone(z: Zone, color: number) {
    if (this.zones.length >= 24) this.zones.shift();
    this.zones.push(z);
    this.fx.area(z.x, z.z, z.r, color, z.t);
  }
  private runZones(dt: number) {
    for (const z of this.zones) {
      z.t -= dt; z.tick -= dt;
      const a = Math.random() * 7, d = Math.sqrt(Math.random()) * z.r, x = z.x + Math.cos(a) * d, y = z.z + Math.sin(a) * d;
      if (z.kind === "hail") this.fx.streak(tmpV.set(x - 0.5, 5, y - 0.5), tmpV2.set(x, 0, y), 0xffe0ae, 0.1, 0.12);
      if (z.tick > 0) continue;
      z.tick = z.every;
      if (z.kind === "fire") this.fx.burst(x, 0.2, y, 0xff7a24, 3, 2, 0.16);
      for (const f of [...this.foes]) if (f.alive && Math.hypot(f.x - z.x, f.z - z.z) < z.r + f.type.radius * 0.5) this.hurtFoe(f, z.dmg, 0, 0, "#ffd08a", true);
    }
    this.zones = this.zones.filter((z) => z.t > 0);
  }
  private runTurrets(dt: number) {
    this.turrets = this.turrets.filter((t) => {
      t.t -= dt; t.fire -= dt;
      const f = this.nearest(t.x, t.z, 15);
      if (f) {
        const a = Math.atan2(f.x - t.x, f.z - t.z);
        t.mesh.rotation.y = a;
        if (t.fire <= 0) { t.fire = 0.35; this.launch("arrow", t.x, t.z, a, t.dmg, { life: 1, pierce: 1, speed: 26 }); this.sfx.play("shoot"); }
      }
      if (t.t > 0) return true;
      this.fx.burst(t.x, 0.8, t.z, 0x9a5b34, 10, 4);
      t.mesh.removeFromParent();
      return false;
    });
  }

  private storm() {
    let from = tmpV.set(this.px + this.aimX * 0.8, 1.2, this.pz + this.aimZ * 0.8).clone();
    const done = new Set<Foe>();
    for (let i = 0; i < 2 + this.stats.storm; i++) {
      const f = this.nearest(from.x, from.z, i ? 6 : 11, done);
      if (!f) break;
      done.add(f);
      const to = new THREE.Vector3(f.x, 1.1, f.z);
      this.fx.lightning(from, to);
      this.hurtFoe(f, this.stats.damage * (0.9 + 0.35 * this.stats.storm), 0, 0, "#a5e6ff");
      from = to;
    }
    if (done.size) this.sfx.play("zap");
  }

  /** The panic button: throws skeletons back and wipes nearby bolts out of the air. */
  private burst() {
    this.burstT = BURST_COOLDOWN * this.stats.shoveCooldown;
    const reach = BURST_R * this.stats.shoveSize;
    this.safe = Math.max(this.safe, 0.5);
    this.sfx.play("burst");
    this.fx.shock(this.px, this.pz, reach, 0xffe2a6, 0.4);
    this.fx.shock(this.px, this.pz, reach * 0.7, 0xffffff, 0.3);
    this.fx.shake = Math.min(1, this.fx.shake + 0.4);
    for (const f of [...this.foes]) {
      const dx = f.x - this.px, dz = f.z - this.pz, d = Math.hypot(dx, dz) || 1;
      if (!f.alive || d > reach + f.type.radius) continue;
      this.interrupt(f);
      this.hurtFoe(f, this.might * 0.7, (dx / d) * 17, (dz / d) * 17);
    }
    this.orbs = this.orbs.filter((o) => {
      if (Math.hypot(o.x - this.px, o.z - this.pz) > reach + 1) return true;
      this.fx.burst(o.x, 1, o.z, 0xff5a8c, 3, 3, 0.1);
      return false;
    });
  }

  private hurtHero(x: number, z: number, blow = 1) {
    const s = this.stats;
    if (this.safe > 0 || this.shieldT > 0 || this.view.phase !== "playing") return;
    if (this.wardUp) {
      this.wardUp = false; this.wardT = 49 - 9 * s.ward; this.safe = 0.9;
      this.sfx.play("block");
      this.fx.shock(this.px, this.pz, 2.2, 0x8fd2ff);
      this.fx.say(this.px, 2.6, this.pz, "Warded", "#8fd2ff", 24);
      return;
    }
    if (Math.random() < s.dodge) { this.safe = 0.45; this.fx.say(this.px, 2.6, this.pz, "Missed", "#cdbd9c", 24); return; }
    this.hp = Math.max(0, this.hp - blow); this.hurts++;
    this.safe = 0.95;
    if (s.thorns) this.blasts.push({ t: 0.05, x: this.px, z: this.pz, r: (3 + s.thorns * 0.6) * s.size, dmg: this.might * 1.5 * s.thorns, hurtsHero: false });
    this.sfx.play("hurt");
    this.fx.shake = 1; this.hitstop = 0.09;
    this.fx.burst(this.px, 1.2, this.pz, 0xc8322a, 14, 5);
    const d = Math.hypot(this.px - x, this.pz - z) || 1;
    [this.px, this.pz] = this.collide(this.px + ((this.px - x) / d) * 0.6, this.pz + ((this.pz - z) / d) * 0.6, HERO_R, true);
    if (this.hp > 0) return;
    if (this.revived < s.revives) {
      this.revived++;
      this.hp = Math.min(3, s.maxHp);
      this.burst();
      this.burstT = 0; this.safe = 2.5; this.slowmo = 0.6;
      this.fx.say(this.px, 3, this.pz, "Not yet", "#7be08a", 34);
      this.sfx.play("win");
      return;
    }
    this.sync();
    this.hero.glow(0, 0);
    this.hero.play("Death_A", { loop: false, fade: 0.08 });
    for (const f of this.foes) if (f.alive) { f.cancel?.(); f.char.play(f.type.boss ? "Taunt" : "Idle_Combat"); }
    this.slowmo = 0.9;
    this.end("dead");
  }

  private spinDaggers(dt: number) {
    const n = Math.min(this.daggers.length, this.stats.daggers);
    this.daggerAngle += dt * 3.4;
    this.daggers.forEach((d, i) => {
      d.visible = i < n;
      if (i >= n) return;
      const a = this.daggerAngle + (i / n) * Math.PI * 2;
      const x = this.px + Math.cos(a) * 2.35, z = this.pz + Math.sin(a) * 2.35;
      d.position.set(x, 0.95, z);
      d.rotation.set(Math.PI / 2, 0, a + Math.PI, "YXZ");
      for (const f of this.foes) {
        if (!f.alive || f.dagger > 0 || Math.hypot(f.x - x, f.z - z) > f.type.radius + 0.55) continue;
        f.dagger = 0.45;
        this.hurtFoe(f, this.might * 0.45, (f.x - this.px) * 1.6, (f.z - this.pz) * 1.6);
      }
    });
  }

  // ---------------------------------------------------------------- foes

  private spawn(dt: number) {
    this.rockfall(dt);
    this.spawnT -= dt;
    if (this.spawnT > 0 || !this.queue.length) return;
    const alive = this.foes.filter((f) => f.alive).length;
    if (alive >= crowdLimit(this.wave)) return;
    const group = Math.min(this.queue.length, 2 + Math.floor(Math.random() * 2 + Math.min(5, this.wave / 5)));
    for (let i = 0; i < group; i++) this.raise(this.queue.shift()!);
    this.spawnT = spawnGap(this.wave) * (this.event === "swarm" ? 0.7 : 1);
  }
  /** Loose stones in the ceiling, on the waves that have them. */
  private rockfall(dt: number) {
    if (this.event !== "rockfall" || this.clearT >= 0 || (this.rockT -= dt) > 0) return;
    this.rockT = Math.max(0.7, 2 - this.wave * 0.015);
    this.dropRock(this.px + (Math.random() - 0.5) * 7, this.pz + (Math.random() - 0.5) * 7, 2, 1.1);
  }
  /** Marks the floor, then hits it. Hurts everyone standing there. */
  private dropRock(x: number, z: number, r: number, delay: number, blow = 1) {
    x = THREE.MathUtils.clamp(x, -HALF_W + 1, HALF_W - 1); z = THREE.MathUtils.clamp(z, -HALF_D + 1, HALF_D - 1);
    this.fx.warn(x, z, r, delay);
    this.blasts.push({ t: delay, x, z, r, dmg: this.might * 0.6, hurtsHero: true, color: 0xc9a27a, blow, shake: 0.12 });
  }

  private raise(kind: FoeKind, nearX?: number, nearZ?: number) {
    const type = FOES[kind];
    let x = 0, z = 0;
    for (let i = 0; i < 24; i++) {
      x = nearX === undefined ? (Math.random() * 2 - 1) * (HALF_W - 2) : nearX + (Math.random() - 0.5) * 7;
      z = nearZ === undefined ? (Math.random() * 2 - 1) * (HALF_D - 2) : nearZ + (Math.random() - 0.5) * 7;
      if (type.boss) { x = this.foes.some((f) => f.type.boss && f.alive) ? 5 : 0; z = this.pz > 0 ? -7 : 7; }
      [x, z] = this.collide(x, z, type.radius, true);
      if (Math.hypot(x - this.px, z - this.pz) > (nearX === undefined ? 6 : 3)) break;
    }
    const char = this.pool.get(kind)?.pop() ?? new Character(this.assets, type.body, type.held);
    char.stopAll();
    const names = Object.keys(AFFIXES) as Affix[];
    const affix = !type.boss && nearX === undefined && Math.random() < eliteChance(this.wave) ? names[Math.floor(Math.random() * names.length)]! : null;
    const elite = affix && AFFIXES[affix];
    const size = type.scale * (elite ? 1.2 : 1);
    char.root.scale.setScalar(size);
    char.root.visible = true;
    this.scene.add(char.root);
    const hp = type.hp * hpScale(this.wave) * (elite ? elite.hp : 1) * (this.event === "swarm" ? 0.6 : 1);
    const face = Math.atan2(this.px - x, this.pz - z);
    const rise = type.boss ? 2 : 0.95;
    char.play("Spawn_Ground_Skeletons", { loop: false, seconds: rise, fade: 0, restart: true });
    char.root.position.set(x, 0, z); char.root.rotation.y = face;
    this.fx.burst(x, 0.2, z, 0x6d6258, 7, 3);
    this.foes.push({
      kind, type, char, affix, x, z, vx: 0, vz: 0, hp, max: hp, state: "rise", t: rise, flash: 0, burn: 0, burnTick: 0, slow: 0, dagger: 0, frozen: 0, marks: 0,
      pace: speedScale(this.wave) * (elite ? elite.speed : 1), wind: windupScale(this.wave) * (affix === "swift" ? 0.8 : 1), combo: 0, casts: 0, tick: 0, spin: 0,
      side: Math.random() < 0.5 ? -1 : 1, attack: "swing", tx: 0, tz: 0, size, cancel: null, face, alive: true, shown: 0,
    });
  }
  private retire(f: Foe) {
    f.cancel?.();
    f.char.root.removeFromParent();
    f.char.glow(0, 0); f.char.tint(0xffffff);
    this.pool.set(f.kind, [...(this.pool.get(f.kind) ?? []), f.char]);
  }

  private nearest(x: number, z: number, range: number, skip?: Set<Foe>) {
    let best: Foe | null = null, bd = range;
    for (const f of this.foes) {
      if (!f.alive || skip?.has(f)) continue;
      const d = Math.hypot(f.x - x, f.z - z);
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  private interrupt(f: Foe) {
    if (f.type.boss || f.affix === "stone" || (f.state !== "windup" && f.state !== "lunge")) return;
    f.cancel?.(); f.cancel = null;
    f.state = "rest"; f.t = 0.7;
    f.char.play("Idle_Combat", { fade: 0.1 });
  }

  private moveFoes(dt: number) {
    const last = !this.queue.length && this.foes.filter((f) => f.alive).length <= 3;
    for (let i = this.foes.length - 1; i >= 0; i--) {
      const f = this.foes[i]!, type = f.type;
      f.t -= dt; f.flash -= dt; f.slow -= dt; f.dagger -= dt; f.shown -= dt; f.frozen -= dt;
      f.char.mixer.update(dt * (!f.alive ? 1 : f.frozen > 0 ? 0 : f.slow > 0 ? 1 - this.stats.slow : 1));

      if (!f.alive) {
        f.char.glow(0, 0);
        if (f.t < 0.5) f.char.root.position.y = -(0.5 - f.t) * 1.4;
        if (f.t <= 0) { this.retire(f); this.foes.splice(i, 1); }
        continue;
      }
      if (f.burn > 0) {
        f.burn -= dt; f.burnTick -= dt;
        if (f.burnTick <= 0) {
          f.burnTick = 0.5;
          this.fx.burst(f.x, 1.3 * f.size, f.z, 0xff7a24, 3, 2, 0.13);
          this.hurtFoe(f, Math.max(1, (this.stats.damage * 0.5 + this.might * 0.35) * this.stats.burn), 0, 0, "#ff9a4a", true);
          if (!f.alive) continue;
        }
      }
      const pace = f.slow > 0 ? 1 - this.stats.slow : 1;
      const dx = this.px - f.x, dz = this.pz - f.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
      let mx = 0, mz = 0;

      if (f.frozen > 0 && f.state !== "rise") f.t += dt; // its clock stands still too
      else switch (f.state) {
        case "rise": if (f.t <= 0) { f.state = "chase"; f.t = 0; } break;
        case "chase": {
          if (f.kind === "mage" || f.kind === "archer" || f.kind === "necro" || f.kind === "lich") {
            // The last few come closer, so nobody has to hunt them round the room.
            const near = last ? 3 : f.kind === "archer" ? 8 : f.kind === "necro" ? 9 : 6.5;
            // With a pillar in the way it comes to find you, or a wave could end in a standoff.
            const blind = this.blocked(f);
            const want = blind ? 1 : d < near ? -1 : d > near + 3.5 ? 1 : 0;
            mx = nx * want + -nz * f.side * 0.55; mz = nz * want + nx * f.side * 0.55;
          } else if ((f.kind === "rogue" || f.kind === "twin" || f.kind === "wraith") && d < 5 && f.t > 0) {
            mx = -nz * f.side - nx * 0.4; mz = nx * f.side - nz * 0.4; // circles until its lunge is ready
          } else { mx = nx; mz = nz; }
          const l = Math.hypot(mx, mz) || 1;
          mx /= l; mz /= l;
          f.char.play(type.walk, { speed: type.walkSpeed * pace * f.pace });
          // The big ones stalk you between spells, and swing as soon as you are close.
          if (f.kind === "keeper" || f.kind === "king" ? d < type.reach || (d < 12 && f.t <= 0) : d < type.reach && f.t <= 0 && !(type.reach > 10 && f.kind !== "wraith" && this.blocked(f))) this.startAttack(f, d);
          break;
        }
        case "windup":
          if (f.attack === "swing" || f.attack === "cast" || (f.attack === "shoot" && f.t > 0.22)) f.face = turnTo(f.face, Math.atan2(dx, dz), f.attack === "shoot" ? 12 : 4, dt);
          if (f.attack === "shoot" || (f.attack === "lunge" && type.boss)) {
            const len = f.attack === "shoot" ? 16 : 7;
            this.fx.streak(tmpV.set(f.x, 0.9, f.z), tmpV2.set(f.x + Math.sin(f.face) * len, 0.9, f.z + Math.cos(f.face) * len), 0xff4a2e, f.t < 0.22 ? 0.12 : 0.05, 0.05);
          }
          if (f.t <= 0) this.landAttack(f, d, nx, nz);
          break;
        case "lunge": {
          const v = type.boss ? 20 : 15;
          f.vx = f.tx * v; f.vz = f.tz * v;
          if (d < type.radius + 0.7) this.hurtHero(f.x, f.z, this.blow(f));
          if (f.t > 0) break;
          f.vx *= 0.2; f.vz *= 0.2;
          if (f.combo-- > 0) { this.readyLunge(f, 0.34); break; }
          f.state = "rest"; f.t = type.boss ? 0.9 : 0.6; f.char.play("Idle_Combat", { fade: 0.2 });
          break;
        }
        case "channel":
          f.tick -= dt;
          if (f.tick <= 0) {
            const arms = f.hp / f.max < 0.5 ? 4 : 3;
            f.tick = 0.13; f.spin += 0.24 * f.side;
            for (let k = 0; k < arms; k++) this.orb(f.x, f.z, f.spin + (k / arms) * Math.PI * 2, 6.5);
          }
          if (f.t <= 0) { f.state = "rest"; f.t = 1; f.char.play("Idle_Combat", { fade: 0.3 }); }
          break;
        case "rest": if (f.t <= 0) { f.state = "chase"; f.t = type.boss ? (f.hp / f.max < 0.5 ? 1 : 1.7) : f.kind === "rogue" || f.kind === "wraith" || f.kind === "necro" ? type.rest * (0.6 + Math.random() * 0.6) : 0; f.side = Math.random() < 0.5 ? -1 : 1; } break;
      }

      // Keep the crowd from standing inside itself.
      let sx = 0, sz = 0;
      for (const o of this.foes) {
        if (o === f || !o.alive) continue;
        const ox = f.x - o.x, oz = f.z - o.z, gap = f.type.radius + o.type.radius + 0.25, od = Math.hypot(ox, oz);
        if (od < gap && od > 0.001) { const p = ((gap - od) / gap) * (o.type.weight / (o.type.weight + type.weight)); sx += (ox / od) * p; sz += (oz / od) * p; }
      }
      const v = type.speed * f.pace * pace;
      f.x += (mx * v + f.vx + sx * 9) * dt; f.z += (mz * v + f.vz + sz * 9) * dt;
      const drag = Math.exp(-(f.state === "lunge" ? 0 : 7) * dt);
      f.vx *= drag; f.vz *= drag;
      const bx = f.x, bz = f.z;
      [f.x, f.z] = this.collide(f.x, f.z, type.radius, !type.boss);
      // Slide around a pillar rather than walking into it forever.
      if (f.state === "chase" && (Math.abs(bx - f.x) + Math.abs(bz - f.z)) > 0.001) { f.x += -nz * f.side * v * 0.7 * dt; f.z += nx * f.side * v * 0.7 * dt; }
      if (f.frozen <= 0 && (f.state === "chase" || f.state === "rest")) f.face = turnTo(f.face, Math.atan2(dx, dz), 9, dt);

      f.char.root.position.set(f.x, 0, f.z);
      f.char.root.rotation.y = f.face;
      if (f.flash > 0) f.char.glow(0xffffff, 0.75);
      else if (f.state === "windup" && f.frozen <= 0) f.char.glow(0xff3a1e, 0.12 + 0.22 * Math.abs(Math.sin(this.time * 18)));
      else if (f.frozen > 0) f.char.glow(0x3a9aff, 0.45);
      else if (f.burn > 0 || !f.affix) f.char.glow(0xff5a10, f.burn > 0 ? 0.28 : 0);
      else f.char.glow(AFFIXES[f.affix].tint, 0.16 + 0.06 * Math.sin(this.time * 5));
      f.char.tint(f.slow > 0 || f.frozen > 0 ? 0x9fd0ff : f.affix ? AFFIXES[f.affix].tint : type.tint);
    }
  }

  /** Whether a pillar stands between a skeleton and the hero. */
  private blocked(f: Foe) {
    const dx = this.px - f.x, dz = this.pz - f.z, len = dx * dx + dz * dz || 1;
    return this.arena.blocks.some((k) => {
      const t = THREE.MathUtils.clamp(((k.x - f.x) * dx + (k.z - f.z) * dz) / len, 0, 1);
      return Math.hypot(f.x + dx * t - k.x, f.z + dz * t - k.z) < k.r + 0.1;
    });
  }

  private blow(f: Foe) { return blowOf(this.wave, !!f.type.boss, !!f.affix); }

  private startAttack(f: Foe, d: number) {
    f.state = "windup";
    f.t = f.type.windup * f.wind;
    f.tx = this.px; f.tz = this.pz;
    const c = f.char, crowd = this.foes.filter((o) => o.alive).length;
    const act = (clip: string, over = 1.6) => c.play(clip, { loop: false, seconds: f.t * over, restart: true });
    const slam = (reach: number, r: number) => { f.attack = "slam"; act("2H_Melee_Attack_Chop", 1.9); this.aimAhead(f, reach); f.cancel = this.fx.warn(f.tx, f.tz, r, f.t); };
    const summon = () => { f.attack = "summon"; act("Spellcast_Summon", 1.1); this.sfx.play("cast"); };
    const spell = (attack: Foe["attack"]) => { f.attack = attack; act("Spellcast_Shoot"); this.sfx.play("cast"); };
    const blink = (r: number) => {
      f.attack = "blink"; act("Taunt", 1);
      [f.tx, f.tz] = this.collide(this.px - this.aimX * 1.5, this.pz - this.aimZ * 1.5, f.type.radius, true);
      f.cancel = this.fx.warn(f.tx, f.tz, r, f.t);
    };
    switch (f.kind) {
      case "minion": case "guard": f.attack = "swing"; act(Math.random() < 0.5 ? "1H_Melee_Attack_Chop" : "1H_Melee_Attack_Slice_Diagonal", 2.2); break;
      case "warrior": slam(1.5, 2.1); break;
      case "rogue": this.readyLunge(f, f.t); break;
      case "mage": spell("cast"); break;
      case "archer": f.attack = "shoot"; act("2H_Ranged_Shoot", 1.5); break;
      case "bomber": f.attack = "explode"; act("Taunt", 1.2); f.cancel = this.fx.warn(f.x, f.z, 2.7, f.t); this.sfx.play("cast"); break;
      case "necro": if (f.casts < 4 && crowd < crowdLimit(this.wave)) summon(); else spell("cast"); break;
      case "wraith": blink(1.9); break;
      default: { // bosses
        const hurt = f.hp / f.max < 0.5, room = crowd < 7, r = Math.random();
        if (f.kind === "keeper") {
          f.t = hurt ? 0.72 : 0.9;
          if (d < 5.2 && r < 0.65) slam(3.2, 4.1);
          else if (room && r < 0.3) summon();
          else if (this.wave > 10 && r < 0.6) { f.combo = hurt ? 1 : 0; this.readyLunge(f, 0.7); }
          else spell("ring");
        } else if (f.kind === "lich") {
          if (d < 4) blink(0.1);
          else if (room && r < 0.2) summon();
          else if (r < 0.5) spell("strikes");
          else if (r < 0.8) spell("spiral");
          else spell("ring");
          // Unlike the others it steps away from you, not onto you.
          if (f.attack === "blink") { f.cancel?.(); f.cancel = null; f.tx = this.px > 0 ? -11 : 11; f.tz = this.pz > 0 ? -6 : 6; }
        } else if (f.kind === "twin") {
          if (r < 0.45) { f.combo = hurt ? 4 : 2; this.readyLunge(f, 0.55); }
          else if (r < 0.75) spell("fan");
          else { f.t = 0.7; blink(2.8); }
        } else {
          f.t = hurt ? 0.66 : 0.82;
          if (d < 6 && r < 0.6) slam(3.6, 4.8);
          else if (room && r < 0.18) summon();
          else if (r < 0.4) spell("strikes");
          else if (r < 0.65) spell("spiral");
          else { f.combo = hurt ? 3 : 1; this.readyLunge(f, 0.6); }
        }
      }
    }
  }
  private readyLunge(f: Foe, seconds: number) {
    f.state = "windup"; f.attack = "lunge"; f.t = seconds;
    f.char.play("Dualwield_Melee_Attack_Stab", { loop: false, seconds: seconds * 2.5, restart: true });
    f.face = Math.atan2(this.px - f.x, this.pz - f.z);
    f.tx = Math.sin(f.face); f.tz = Math.cos(f.face);
  }
  private aimAhead(f: Foe, reach: number) {
    f.face = Math.atan2(this.px - f.x, this.pz - f.z);
    f.tx = f.x + Math.sin(f.face) * reach; f.tz = f.z + Math.cos(f.face) * reach;
  }

  private landAttack(f: Foe, d: number, nx: number, nz: number) {
    f.cancel = null;
    f.state = "rest"; f.t = f.type.rest;
    const boss = !!f.type.boss, hurt = f.hp / f.max < 0.5, blow = this.blow(f);
    switch (f.attack) {
      case "swing": this.sfx.play("swing"); if (d < f.type.radius + 1.45) this.hurtHero(f.x, f.z, blow); f.t = f.kind === "guard" ? f.type.rest : 0.45; break;
      case "lunge": this.sfx.play("dash"); f.state = "lunge"; f.t = 0.36; break;
      case "slam": {
        const r = f.kind === "king" ? 4.8 : boss ? 4.1 : 2.1;
        this.fx.boom(f.tx, f.tz, r, 0xc9a27a);
        this.sfx.play("boom");
        if (Math.hypot(this.px - f.tx, this.pz - f.tz) < r + HERO_R * 0.4) this.hurtHero(f.tx, f.tz, blow);
        if (boss && (hurt || f.kind === "king")) this.ring(f.tx, f.tz, hurt ? 14 : 10, 6.2);
        break;
      }
      case "cast": {
        const n = this.wave >= 30 ? 5 : this.wave >= 6 ? 3 : 1, a = Math.atan2(nx, nz);
        for (let i = 0; i < n; i++) this.orb(f.x + nx * 0.8, f.z + nz * 0.8, a + (i - (n - 1) / 2) * 0.26, orbSpeed(this.wave));
        f.t = 0.5; f.side *= -1;
        this.after(f, f.type.rest);
        break;
      }
      case "shoot":
        this.orb(f.x + Math.sin(f.face) * 0.8, f.z + Math.cos(f.face) * 0.8, f.face, 20);
        this.sfx.play("shoot");
        this.after(f, f.type.rest);
        break;
      case "explode":
        this.blasts.push({ t: 0, x: f.x, z: f.z, r: 2.7, dmg: this.might * 1.2, hurtsHero: true });
        this.kill(f);
        return;
      case "blink": {
        this.fx.burst(f.x, 1, f.z, 0x6a5ac8, 12, 5);
        f.x = f.tx; f.z = f.tz;
        this.fx.burst(f.x, 1, f.z, 0x6a5ac8, 12, 5);
        this.sfx.play("dash");
        if (f.kind === "lich") { f.t = 0.2; break; }
        const r = f.kind === "twin" ? 2.8 : 1.9;
        this.fx.boom(f.x, f.z, r, 0x8a7be0, 0.12);
        if (Math.hypot(this.px - f.x, this.pz - f.z) < r + HERO_R * 0.4) this.hurtHero(f.x, f.z, blow);
        break;
      }
      case "strikes": {
        const n = (hurt ? 8 : 5) + Math.floor(this.wave / 25);
        for (let i = 0; i < n; i++) this.dropRock(this.px + (i && (Math.random() - 0.5) * 10), this.pz + (i && (Math.random() - 0.5) * 10), 2.1, 0.85 + i * 0.12);
        f.t = 1;
        break;
      }
      case "spiral": f.state = "channel"; f.t = hurt ? 3 : 2.3; f.tick = 0; f.spin = Math.random() * 6; f.char.play("Spellcast_Summon", { loop: false, seconds: f.t, restart: true }); return;
      case "fan": {
        const n = hurt ? 9 : 6;
        for (let i = 0; i < n; i++) this.orb(f.x, f.z, Math.atan2(nx, nz) + (i - (n - 1) / 2) * 0.17, 12);
        f.t = 0.6;
        break;
      }
      case "ring": this.ring(f.x, f.z, hurt ? 24 : 16, 7); if (this.wave > 20) this.ring(f.x, f.z, 12, 4.8); f.t = 0.8; break;
      case "summon": {
        f.casts++;
        const n = boss ? 3 + Math.min(5, Math.floor(this.wave / 10)) : 2 + Math.floor(this.wave / 40);
        for (let i = 0; i < n; i++) this.raise(i % 3 === 2 ? (this.wave >= 25 ? "bomber" : "rogue") : "minion", f.x, f.z);
        f.t = 0.7;
        break;
      }
    }
    if (f.state === "rest" && f.attack !== "slam") f.char.play("Idle_Combat", { fade: 0.35 });
  }
  private after(f: Foe, seconds: number) { f.t = Math.max(0.2, seconds * (0.75 + Math.random() * 0.5)); }
  private ring(x: number, z: number, n: number, speed: number) {
    const o = Math.random() * 6;
    for (let i = 0; i < n; i++) this.orb(x, z, o + (i / n) * Math.PI * 2, speed);
  }
  private orb(x: number, z: number, a: number, speed: number) {
    if (this.orbs.length < ORB_MAX) this.orbs.push({ x, z, vx: Math.sin(a) * speed, vz: Math.cos(a) * speed, life: 5 });
  }

  private hurtFoe(f: Foe, dmg: number, kx: number, kz: number, color = "#fff4dc", quiet = false) {
    if (!f.alive) return;
    const s = this.stats;
    if (f.slow > 0 || f.frozen > 0) dmg *= 1 + s.brittle;
    if (f.type.boss || f.affix) dmg *= 1 + s.giant;
    if (this.hp <= 2) dmg *= 1 + s.rage;
    if (s.close && !quiet && Math.hypot(f.x - this.px, f.z - this.pz) < 3.6) dmg *= 1 + s.close;
    let crit = false;
    if (!quiet && Math.random() < s.crit) { dmg *= s.critMul; crit = true; }
    kx *= s.knock; kz *= s.knock;
    if (f.kind === "guard" && f.frozen <= 0 && f.state === "chase" && (kx || kz)) {
      if ((kx * Math.sin(f.face) + kz * Math.cos(f.face)) / Math.hypot(kx, kz) < -0.35) {
        dmg *= 0.3; crit = false; color = "#9db4d8";
        this.sfx.play("block");
        this.fx.burst(f.x + Math.sin(f.face) * 0.8, 1.2, f.z + Math.cos(f.face) * 0.8, 0xcfe0ff, 3, 4, 0.09);
      }
    }
    f.hp -= dmg;
    f.flash = quiet ? 0 : 0.07; f.shown = 2.5;
    const weight = f.type.weight * (f.affix === "stone" ? 4 : f.affix ? 1.5 : 1);
    f.vx += kx / weight; f.vz += kz / weight;
    if (!quiet) {
      if (this.stats.burn) { if (f.burn <= 0) f.burnTick = 0.3; f.burn = 3; }
      if (this.stats.slow) f.slow = 2;
      if (this.stats.execute && !f.type.boss && f.hp > 0 && f.hp / f.max < this.stats.execute) { f.hp = 0; this.fx.say(f.x, 2.7, f.z, "Off!", "#ff8a6a", 24); }
    }
    this.fx.say(f.x, 2.1 * f.size, f.z, String(Math.max(1, Math.round(dmg))), crit ? "#ffcf3f" : color, crit ? 30 : quiet ? 15 : 20);
    if (!quiet) this.sfx.play(crit ? "crit" : "hit");
    if (f.hp <= 0) this.kill(f);
  }

  private kill(f: Foe) {
    f.alive = false; f.state = "dying"; f.t = 1.9;
    f.cancel?.(); f.cancel = null;
    this.kills++;
    f.char.play("Death_C_Skeletons", { loop: false, seconds: 1.1, fade: 0.05, restart: true });
    this.fx.burst(f.x, 1.1 * f.size, f.z, 0xe7dcc4, f.type.boss ? 60 : 9, f.type.boss ? 11 : 5);
    this.sfx.play("bones");
    if (f.kind === "warrior" || f.affix) this.hitstop = Math.max(this.hitstop, 0.05);
    if (f.type.boss) {
      this.hitstop = 0.12; this.slowmo = 1.4; this.fx.shake = 1; this.sfx.play("boom");
      this.orbs = [];
      this.blasts = this.blasts.filter((b) => !b.hurtsHero);
      this.dropPotion(f.x, f.z); this.dropPotion(f.x + 1.3, f.z);
    } else if (Math.random() < (f.affix ? 0.08 : 0.018) * this.stats.potions) this.dropPotion(f.x, f.z);
    if (f.affix === "volatile") this.dropRock(f.x, f.z, 3, 0.85);
    if (f.affix === "hexed") this.ring(f.x, f.z, 9, 5.5);
    if (this.stats.killBlast) this.blasts.push({ t: 0.13, x: f.x, z: f.z, r: (1.9 + this.stats.killBlast * 0.35) * this.stats.size, dmg: this.might * (0.25 + 0.13 * this.stats.killBlast), hurtsHero: false });
    if (this.stats.leech && ++this.leechCount >= 72 - 12 * this.stats.leech) { this.leechCount = 0; this.heal(1); }
  }
  private heal(n: number) {
    if (this.hp >= this.stats.maxHp) return;
    this.hp = Math.min(this.stats.maxHp, this.hp + n);
    this.fx.say(this.px, 2.6, this.pz, "+1", "#7be08a", 28);
    this.sfx.play("drink");
  }

  // ---------------------------------------------------------------- things that fly, burn or lie about

  private moveBolts(dt: number) {
    const s = this.stats;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]!, axe = b.kind === "axe", ox = b.x, oz = b.z;
      let gone = false, still = false;
      b.life -= dt;
      if (axe && !b.back && b.life <= 0) {
        if (b.hover > 0) {
          b.hover -= dt; still = true;
          if ((b.tick -= dt) <= 0) { b.tick = 0.22; b.hit.clear(); }
        } else { b.back = true; b.hit.clear(); }
      }
      if (b.back) {
        const dx = this.px - b.x, dz = this.pz - b.z, d = Math.hypot(dx, dz) || 1, v = s.boltSpeed * 1.15;
        b.vx = (dx / d) * v; b.vz = (dz / d) * v;
        gone = d < 0.9 || b.life < -5;
      } else if (b.seek) {
        const f = this.nearest(b.x + b.vx * 0.12, b.z + b.vz * 0.12, 5, b.hit);
        if (f) {
          const sp = Math.hypot(b.vx, b.vz), a = turnTo(Math.atan2(b.vx, b.vz), Math.atan2(f.x - b.x, f.z - b.z), b.seek, dt);
          b.vx = Math.sin(a) * sp; b.vz = Math.cos(a) * sp;
        }
      }
      if (!still) { b.x += b.vx * dt; b.z += b.vz * dt; }
      const { r, trail } = MISSILES[b.kind];
      if (!still && b.kind !== "crescent") {
        this.fx.streak(tmpV.set(ox - b.vx * 0.02, 1, oz - b.vz * 0.02), tmpV2.set(b.x, 1, b.z), s.burn ? 0xff8a35 : s.slow ? 0x8fd2ff : trail, (b.kind === "fire" ? 0.22 : 0.1) * b.scale, 0.13);
      }
      if (!axe && b.life <= 0) gone = true;
      let wall = Math.abs(b.x) > HALF_W || b.z < -HALF_D || b.z > HALF_D + 1;
      if (!wall && b.kind !== "crescent") for (const k of this.arena.blocks) if (Math.hypot(b.x - k.x, b.z - k.z) < k.r) { wall = true; break; }
      if (wall && axe) { if (!b.back) { b.back = true; b.hit.clear(); } } // glances off and heads home
      else if (wall) { if (!gone) this.fx.burst(b.x, 1, b.z, 0xc9b08a, 3, 3, 0.08); gone = true; }
      if (!gone) for (const k of this.kegs) if (k.live && Math.hypot(b.x - k.x, b.z - k.z) < KEG_R) { this.lightKeg(k); if (b.pierce < 50) gone = true; break; }
      let struck: Foe | null = null;
      if (!gone) for (const f of this.foes) {
        if (!f.alive || b.hit.has(f) || Math.hypot(b.x - f.x, b.z - f.z) > f.type.radius + r * b.scale) continue;
        b.hit.add(f);
        if (b.splash) { struck = f; gone = true; break; }
        const sp = Math.hypot(b.vx, b.vz) || 1;
        if (b.kind === "hex" && s.hexmark) f.marks = Math.min(10, f.marks + 1);
        this.hurtFoe(f, b.dmg * (1 + f.marks * s.hexmark), (b.vx / sp) * 5, (b.vz / sp) * 5);
        this.fx.burst(b.x, 1.1, b.z, 0xe7dcc4, 3, 3, 0.1);
        if (b.pierce-- > 0) { if (b.pierce > 50) continue; break; }
        const next = b.bounce-- > 0 ? this.nearest(b.x, b.z, 7.5, b.hit) : null;
        if (next) {
          const d = Math.hypot(next.x - b.x, next.z - b.z) || 1;
          b.vx = ((next.x - b.x) / d) * sp; b.vz = ((next.z - b.z) / d) * sp; b.life = 0.7; b.pierce = 0;
        } else gone = true;
        break;
      }
      if (!gone) continue;
      this.bolts.splice(i, 1);
      if (b.splash) this.explode(b, struck);
    }
  }
  /** Where a fireball ends. The one it touched takes the full hit, the rest a little less. */
  private explode(b: Bolt, struck: Foe | null) {
    const s = this.stats, r = b.splash * s.size;
    this.fx.boom(b.x, b.z, r, 0xff8a35, 0.04);
    this.sfx.play("fire");
    for (const f of [...this.foes]) {
      const dx = f.x - b.x, dz = f.z - b.z, d = Math.hypot(dx, dz) || 1;
      if (f.alive && d < r + f.type.radius) this.hurtFoe(f, b.dmg * (f === struck ? 1 : 0.8), (dx / d) * 4, (dz / d) * 4, "#ffd08a");
    }
    if (s.pyre) this.addZone({ kind: "fire", x: b.x, z: b.z, r: r * 0.85, t: 2, tick: 0.2, every: 0.4, dmg: s.damage * 0.16 * s.pyre }, 0xff5a1a);
  }

  private moveOrbs(dt: number) {
    this.orbs = this.orbs.filter((o) => {
      o.x += o.vx * dt; o.z += o.vz * dt; o.life -= dt;
      if (o.life <= 0 || Math.abs(o.x) > HALF_W || Math.abs(o.z) > HALF_D) return false;
      for (const k of this.arena.blocks) if (Math.hypot(o.x - k.x, o.z - k.z) < k.r) return false;
      if (Math.hypot(o.x - this.px, o.z - this.pz) < HERO_R + 0.2 && this.dashing <= 0) { this.hurtHero(o.x, o.z); return false; }
      return true;
    });
  }

  private lightKeg(k: Keg, fuse = 0.05) {
    if (!k.live) return;
    k.live = false; k.mesh.visible = false;
    this.fx.burst(k.x, 0.8, k.z, 0x9a5b34, 12, 6, 0.26);
    if (fuse > 0.1) this.fx.warn(k.x, k.z, 3.6 * 0.8, fuse);
    this.blasts.push({ t: fuse, x: k.x, z: k.z, r: 3.6, dmg: this.might * 2.4, hurtsHero: true });
  }

  private runBlasts(dt: number, foeDt: number) {
    for (const b of this.blasts) b.t -= b.hurtsHero ? foeDt : dt;
    const now = this.blasts.filter((b) => b.t <= 0);
    if (!now.length) return;
    this.blasts = this.blasts.filter((b) => b.t > 0);
    for (const b of now) {
      this.fx.boom(b.x, b.z, b.r, b.color ?? (b.hurtsHero ? 0xffa23a : 0x9fdc6a), b.shake);
      this.sfx.play("boom");
      for (const f of [...this.foes]) {
        const dx = f.x - b.x, dz = f.z - b.z, d = Math.hypot(dx, dz) || 1;
        if (f.alive && d < b.r + f.type.radius) this.hurtFoe(f, b.dmg, (dx / d) * 9, (dz / d) * 9, "#ffd08a");
      }
      for (const k of this.kegs) if (k.live && Math.hypot(k.x - b.x, k.z - b.z) < b.r + 0.4) this.lightKeg(k);
      if (b.hurtsHero && Math.hypot(this.px - b.x, this.pz - b.z) < b.r * (b.blow ? 1 : 0.8)) this.hurtHero(b.x, b.z, b.blow);
    }
  }

  private dropPotion(x: number, z: number) {
    const { geo, mat } = this.assets.prop("bottle_A_green");
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.setScalar(1.35); mesh.castShadow = true;
    [x, z] = this.collide(x, z, 0.8, true);
    this.scene.add(mesh);
    this.potions.push({ mesh, x, z, t: 0 });
  }
  private runPickups(dt: number) {
    this.potions = this.potions.filter((p) => {
      p.t += dt;
      p.mesh.position.set(p.x, 0.25 + Math.sin(p.t * 3) * 0.12, p.z);
      p.mesh.rotation.y = p.t * 2;
      if (this.hp >= this.stats.maxHp || Math.hypot(p.x - this.px, p.z - this.pz) > 1.2) return true;
      this.heal(1);
      p.mesh.removeFromParent();
      return false;
    });
  }

  private checkClear(dt: number) {
    if (this.view.phase !== "playing" || this.queue.length || this.foes.some((f) => f.alive)) return;
    if (this.clearT < 0) { this.clearT = isBossWave(this.wave) ? 2 : 1; this.orbs = []; this.blasts = this.blasts.filter((b) => !b.hurtsHero); if (isBossWave(this.wave)) this.rerolls++; return; }
    this.clearT -= dt;
    if (this.clearT > 0) return;
    this.sync();
    this.bolts = []; this.zones = [];
    if (this.wave === LAST_WAVE) { this.hero.play("Cheer"); this.face = 0; this.end("won"); }
    else {
      this.hero.walk(0, 0, this.aimX, this.aimZ, 6, 0.016);
      this.openDraft();
    }
  }

  private collide(x: number, z: number, r: number, kegs: boolean): [number, number] {
    const push = (b: Block) => {
      const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz), gap = b.r + r;
      if (d < gap) { const n = d || 1; x = b.x + ((dx || 0.01) / n) * gap; z = b.z + (dz / n) * gap; }
    };
    for (const b of this.arena.blocks) push(b);
    if (kegs) for (const k of this.kegs) if (k.live) push({ x: k.x, z: k.z, r: 0.62 });
    return [THREE.MathUtils.clamp(x, -HALF_W + r, HALF_W - r), THREE.MathUtils.clamp(z, -HALF_D + r, HALF_D - r)];
  }

  // ---------------------------------------------------------------- drawing

  draw() {
    if (this.view.phase === "loading") return;
    const counts = { arrow: 0, knife: 0, axe: 0, fire: 0, hex: 0, crescent: 0 };
    for (const b of this.bolts) {
      tmpQ.setFromAxisAngle(UP, b.kind === "axe" ? this.time * 22 : Math.atan2(b.vx, b.vz));
      this.boltMeshes[b.kind].setMatrixAt(counts[b.kind]++, tmpM.compose(tmpV.set(b.x, 1, b.z), tmpQ, tmpV2.setScalar(b.scale)));
    }
    for (const kind in counts) {
      const mesh = this.boltMeshes[kind as Missile];
      mesh.count = counts[kind as Missile];
      mesh.instanceMatrix.needsUpdate = true;
    }
    const glow = this.orbGlow.geometry.getAttribute("position") as THREE.BufferAttribute;
    this.orbMesh.count = this.orbs.length;
    this.orbs.forEach((o, i) => {
      this.orbMesh.setMatrixAt(i, tmpM.makeTranslation(o.x, 1, o.z));
      glow.setXYZ(i, o.x, 1, o.z);
    });
    this.orbMesh.instanceMatrix.needsUpdate = true;
    glow.needsUpdate = true;
    this.orbGlow.geometry.setDrawRange(0, this.orbs.length);
    this.renderer.render(this.scene, this.camera);
    this.drawOverlay();
  }

  /** Damage numbers and health bars, on a flat canvas over the 3D one. */
  private drawOverlay() {
    const g = this.overlay, w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    g.clearRect(0, 0, w, h);
    if (this.view.phase === "menu" || this.view.phase === "armory") return;
    const at = (x: number, y: number, z: number) => {
      tmpV.set(x, y, z).project(this.camera);
      return [(tmpV.x * 0.5 + 0.5) * w, (0.5 - tmpV.y * 0.5) * h] as const;
    };
    for (const f of this.foes) {
      if (!f.alive || f.type.boss || (f.shown <= 0 && !f.affix)) continue;
      const [x, y] = at(f.x, 2.75 * f.size, f.z), bw = (f.affix ? 52 : 38) * f.size;
      g.fillStyle = "#17110fcc"; g.fillRect(x - bw / 2 - 1.5, y - 1.5, bw + 3, 7);
      g.fillStyle = f.affix ? "#f0ae3c" : "#d8412f"; g.fillRect(x - bw / 2, y, bw * Math.max(0, f.hp / f.max), 4);
    }
    g.textAlign = "center"; g.lineJoin = "round"; g.strokeStyle = "#1a1210"; g.lineWidth = 4;
    for (const t of this.fx.floaters) {
      const [x, y] = at(t.x, t.y, t.z), f = t.life / t.max;
      g.globalAlpha = Math.min(1, f * 2.5);
      g.font = `700 ${t.size * (f > 0.85 ? 1 + (f - 0.85) * 3 : 1)}px Grenze, serif`;
      g.strokeText(t.text, x, y);
      g.fillStyle = t.color; g.fillText(t.text, x, y);
    }
    g.globalAlpha = 1;
  }
}
