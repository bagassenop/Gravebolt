import type { Body, HeroBody } from "./assets.ts";

export type BossKind = "keeper" | "lich" | "twin" | "king";
export type FoeKind = "minion" | "rogue" | "warrior" | "mage" | "archer" | "bomber" | "guard" | "necro" | "wraith" | BossKind;
/** What makes an elite special. */
export type Affix = "swift" | "stone" | "volatile" | "hexed";

export interface FoeType {
  body: Exclude<Body, HeroBody>;
  held: { right?: string; left?: string };
  hp: number; speed: number; radius: number; scale: number;
  /** Starts an attack inside this distance. */
  reach: number;
  /** Seconds of warning before a blow lands. */
  windup: number;
  rest: number;
  walk: string; walkSpeed: number;
  /** How hard it is to push. */
  weight: number;
  tint: number;
  /** Shown over the health bar. Having one makes it a boss. */
  boss?: string;
}

export const FOES: Record<FoeKind, FoeType> = {
  minion: { body: "minion", held: { right: "Skeleton_Blade" }, hp: 22, speed: 3.7, radius: 0.55, scale: 1, reach: 1.7, windup: 0.38, rest: 0.6, walk: "Running_C", walkSpeed: 0.85, weight: 1, tint: 0xffffff },
  rogue: { body: "rogue", held: { right: "Skeleton_Blade", left: "Skeleton_Blade" }, hp: 19, speed: 5, radius: 0.55, scale: 0.96, reach: 6.2, windup: 0.46, rest: 1.3, walk: "Running_C", walkSpeed: 1.2, weight: 0.9, tint: 0xffffff },
  warrior: { body: "warrior", held: { right: "Skeleton_Axe" }, hp: 80, speed: 2.7, radius: 0.75, scale: 1.18, reach: 2.4, windup: 0.72, rest: 0.9, walk: "Walking_D_Skeletons", walkSpeed: 1.6, weight: 2.6, tint: 0xffffff },
  mage: { body: "mage", held: { right: "Skeleton_Staff" }, hp: 28, speed: 2.8, radius: 0.55, scale: 1, reach: 11, windup: 0.52, rest: 2, walk: "Walking_D_Skeletons", walkSpeed: 1.6, weight: 1, tint: 0xffffff },
  // Stands far off and draws a line at you before it shoots.
  archer: { body: "rogue", held: { right: "Skeleton_Crossbow" }, hp: 24, speed: 3, radius: 0.55, scale: 1, reach: 15, windup: 0.85, rest: 2, walk: "Walking_D_Skeletons", walkSpeed: 1.7, weight: 1, tint: 0xb8d68a },
  // Runs at you and goes off.
  bomber: { body: "minion", held: { right: "smokebomb", left: "smokebomb" }, hp: 18, speed: 5.4, radius: 0.55, scale: 0.92, reach: 2.2, windup: 0.62, rest: 1, walk: "Running_C", walkSpeed: 1.3, weight: 0.8, tint: 0xff8a5a },
  // Its shield stops most of what hits it from the front, except while it swings.
  guard: { body: "warrior", held: { right: "Skeleton_Blade", left: "Skeleton_Shield_Large_A" }, hp: 70, speed: 3, radius: 0.75, scale: 1.12, reach: 2.2, windup: 0.6, rest: 1.1, walk: "Walking_D_Skeletons", walkSpeed: 1.7, weight: 3, tint: 0x9db4d8 },
  // Raises more skeletons until you deal with it.
  necro: { body: "mage", held: { right: "Skeleton_Staff" }, hp: 60, speed: 2.6, radius: 0.6, scale: 1.12, reach: 14, windup: 1.2, rest: 4.5, walk: "Walking_D_Skeletons", walkSpeed: 1.5, weight: 1.4, tint: 0x86d99a },
  // Steps out of one shadow and into the one behind you.
  wraith: { body: "rogue", held: { right: "Skeleton_Blade", left: "Skeleton_Blade" }, hp: 40, speed: 3.6, radius: 0.55, scale: 1.05, reach: 13, windup: 0.75, rest: 1.8, walk: "Running_C", walkSpeed: 0.9, weight: 1, tint: 0x8a7be0 },

  keeper: { body: "warrior", held: { right: "Skeleton_Axe", left: "Skeleton_Shield_Large_A" }, hp: 560, speed: 3, radius: 1.45, scale: 2.2, reach: 4.4, windup: 1, rest: 1, walk: "Walking_D_Skeletons", walkSpeed: 1.2, weight: 40, tint: 0xffd0c0, boss: "The Gravekeeper" },
  lich: { body: "mage", held: { right: "Skeleton_Staff" }, hp: 470, speed: 3, radius: 1.25, scale: 2, reach: 14, windup: 0.8, rest: 1, walk: "Walking_D_Skeletons", walkSpeed: 1.2, weight: 40, tint: 0xa8c8ff, boss: "The Pale Archivist" },
  twin: { body: "rogue", held: { right: "Skeleton_Blade", left: "Skeleton_Blade" }, hp: 460, speed: 4.6, radius: 1.15, scale: 1.8, reach: 9, windup: 0.6, rest: 0.8, walk: "Running_C", walkSpeed: 0.8, weight: 40, tint: 0xd8a8e8, boss: "The Cutpurse Saint" },
  king: { body: "warrior", held: { right: "Skeleton_Axe", left: "Skeleton_Shield_Large_B" }, hp: 2600, speed: 3.2, radius: 1.7, scale: 2.7, reach: 5, windup: 0.9, rest: 0.8, walk: "Walking_D_Skeletons", walkSpeed: 1.1, weight: 80, tint: 0xffc24a, boss: "The King Below" },
};

export const AFFIXES: Record<Affix, { tint: number; hp: number; speed: number }> = {
  swift: { tint: 0xfff07a, hp: 2, speed: 1.4 },
  stone: { tint: 0x8f8f9a, hp: 4.2, speed: 0.9 },
  volatile: { tint: 0xff7a30, hp: 2.4, speed: 1.1 },
  hexed: { tint: 0xd070ff, hp: 2.4, speed: 1.05 },
};

export const LAST_WAVE = 100;
export const isBossWave = (w: number) => w % 5 === 0;

/** Twenty waves each. Colours are for the sky light, key light, torches and background. */
export const DEPTHS = [
  { name: "The Crypt", sky: 0xb9c4dc, sun: 0xffe6c4, torch: 0xff8a35, back: 0x100e10 },
  { name: "The Cold Ossuary", sky: 0x9cc8f0, sun: 0xcfe6ff, torch: 0x5ab8ff, back: 0x0a1016 },
  { name: "The Kilns", sky: 0xe0a080, sun: 0xffb27a, torch: 0xff4a1a, back: 0x180a06 },
  { name: "The Drowned Vault", sky: 0x90d8b8, sun: 0xc4f0d0, torch: 0x4aff9a, back: 0x07120e },
  { name: "The Throne Below", sky: 0xb498e0, sun: 0xe8c8ff, torch: 0xc050ff, back: 0x0e0814 },
];
export const depthOf = (w: number) => Math.min(DEPTHS.length - 1, Math.floor((Math.max(1, w) - 1) / 20));

export type WaveEvent = "swarm" | "rockfall" | "dark" | "champions";
export const EVENTS: Record<WaveEvent, string> = {
  swarm: "Swarm", rockfall: "The ceiling is coming down", dark: "Lights out", champions: "Champions only",
};
/** Every third wave from the sixth has a twist, unless a boss is due. */
export function waveEvent(w: number): WaveEvent | null {
  if (w < 6 || w % 3 !== 0 || isBossWave(w)) return null;
  return (["dark", "champions", "swarm", "rockfall"] as const)[Math.floor(w / 3) % 4]!;
}

/** The mix changes as you go down: how likely each kind is, from which wave. */
const MIX: [FoeKind, number, (w: number) => number][] = [
  ["minion", 1, (w) => Math.max(2.4, 10 - w * 0.2)],
  ["rogue", 2, (w) => Math.min(4, 1 + w * 0.2)],
  ["mage", 3, (w) => Math.min(2.4, 0.8 + w * 0.08)],
  ["warrior", 4, (w) => Math.min(2.6, 0.5 + w * 0.09)],
  ["bomber", 7, (w) => Math.min(2.2, 0.6 + w * 0.04)],
  ["archer", 9, (w) => Math.min(2, 0.5 + w * 0.04)],
  ["guard", 13, (w) => Math.min(2.2, 0.4 + w * 0.04)],
  ["necro", 17, () => 0.45],
  ["wraith", 23, (w) => Math.min(2, w * 0.03)],
];

export function bossesFor(w: number): BossKind[] {
  if (!isBossWave(w)) return [];
  const turn: BossKind[] = ["keeper", "lich", "twin"], n = w / 5 - 1;
  if (w % LAST_WAVE === 0) return ["king"];
  // From wave 40 they come in pairs, but only every second time.
  return w >= 40 && w % 10 === 0 ? [turn[n % 3]!, turn[(n + 1) % 3]!] : [turn[n % 3]!];
}

/** What a wave holds. Past the last wave it keeps growing, for endless runs. */
export function waveFoes(w: number): FoeKind[] {
  const event = waveEvent(w);
  let count = 9 + 30 * (1 - Math.exp(-w / 11)) + w * 0.12;
  if (isBossWave(w)) count *= 0.45;
  if (event === "swarm") count *= 1.6;
  if (event === "champions") count *= 0.4;
  const mix = MIX.filter(([k, from]) => w >= from && (event !== "swarm" || k === "minion" || k === "rogue" || k === "bomber"));
  const total = mix.reduce((n, [, , f]) => n + f(w), 0);
  const list: FoeKind[] = [];
  let necros = 0;
  for (let i = 0; i < Math.round(count); i++) {
    let r = Math.random() * total;
    const kind = (mix.find(([, , f]) => (r -= f(w)) <= 0) ?? mix[0]!)[0];
    list.push(kind === "necro" && ++necros > 3 ? "minion" : kind);
  }
  list.unshift(...bossesFor(w));
  return list;
}

/** The chance that a skeleton rises as an elite. */
export function eliteChance(w: number) {
  if (waveEvent(w) === "champions") return 1;
  return w < 7 ? 0 : Math.min(0.3, 0.04 + (w - 7) * 0.0045);
}

// ---- The difficulty dials. Change these first if the game is too hard or too soft.
/** Upgrades multiply each other, so past wave 25 health has to compound as well or the deep waves turn soft. */
export const hpScale = (w: number) => (1 + 0.2 * (w - 1) + 0.014 * (w - 1) ** 2) * 1.038 ** Math.max(0, w - 25);
export const speedScale = (w: number) => 1 + Math.min(0.32, w * 0.005);
/** Shortens the warning before every attack. */
export const windupScale = (w: number) => 1 - Math.min(0.3, w * 0.004);
export const orbSpeed = (w: number) => 8 + Math.min(4, w * 0.06);
export const crowdLimit = (w: number) => Math.min(38, 8 + w * 1.4);
export const spawnGap = (w: number) => Math.max(0.75, 2.2 - w * 0.09);
/** Hearts lost to a direct blow. Bosses hit for two from wave 40, elites from wave 60. */
export const blowOf = (w: number, boss: boolean, elite: boolean) => ((boss && w >= 40) || (elite && w >= 60) ? 2 : 1);
