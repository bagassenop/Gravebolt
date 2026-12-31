import type { HeroBody } from "./assets.ts";
import type { Stats } from "./upgrades.ts";

export type WeaponId = "crossbow" | "sword" | "axes" | "staff" | "wand" | "knives";
/** What a shot looks like in the air. */
export type Missile = "arrow" | "knife" | "axe" | "fire" | "hex" | "crescent";

export interface Weapon {
  id: WeaponId;
  name: string;
  /** Shown on the weapon card. */
  text: string;
  hero: HeroBody;
  held: { right?: string; left?: string };
  icon: string;
  /** Plays on the arms with every attack. */
  clip: string;
  /** null swings in an arc instead of throwing something. */
  missile: Missile | null;
  /** Seconds a shot flies for. */
  life: number;
  /** The ability you walk in with. Must be the id of an ability in upgrades.ts. */
  gift: string;
  /** Out of five, for the bars on the card. */
  bars: { power: number; speed: number; reach: number };
  /** What differs from BASE in upgrades.ts. */
  base: Partial<Stats>;
}

/** To add a weapon, add an entry. Upgrades can name the weapons they work with. */
export const WEAPONS: Weapon[] = [
  { id: "crossbow", name: "Crossbow", text: "Straight, quick and accurate from across the room.", hero: "hero", held: { right: "crossbow_2handed" }, icon: "crossbow_2handed",
    clip: "2H_Ranged_Shoot", missile: "arrow", life: 1.4, gift: "hail", bars: { power: 3, speed: 3, reach: 5 }, base: {} },
  { id: "sword", name: "Greatsword", text: "Cuts everything in front of you, orbs included. One extra heart.", hero: "knight", held: { right: "sword_2handed_color" }, icon: "sword_2handed_color",
    clip: "2H_Melee_Attack_Slice", missile: null, life: 0, gift: "ward", bars: { power: 5, speed: 2, reach: 1 }, base: { damage: 21, interval: 0.5, maxHp: 6, speed: 7 } },
  { id: "axes", name: "Returning Axe", text: "Passes through the whole crowd, then does it again on the way back.", hero: "barbarian", held: { right: "axe_1handed" }, icon: "axe_1handed",
    clip: "Throw", missile: "axe", life: 0.5, gift: "rage", bars: { power: 4, speed: 1, reach: 3 }, base: { damage: 14, interval: 0.72, boltSpeed: 19, pierce: 99 } },
  { id: "staff", name: "Ember Staff", text: "Slow fireballs that burst on the first thing they touch.", hero: "wizard", held: { right: "staff" }, icon: "staff",
    clip: "Spellcast_Shoot", missile: "fire", life: 1.5, gift: "meteor", bars: { power: 4, speed: 1, reach: 4 }, base: { damage: 15, interval: 0.72, boltSpeed: 17, splash: 2.1 } },
  { id: "wand", name: "Hex Wand", text: "A stream of small hexes that find their own way.", hero: "wizard", held: { right: "wand", left: "spellbook_open" }, icon: "wand",
    clip: "1H_Melee_Attack_Slice_Horizontal", missile: "hex", life: 1.3, gift: "thunder", bars: { power: 1, speed: 5, reach: 4 }, base: { damage: 6, interval: 0.25, boltSpeed: 18, seek: 6 } },
  { id: "knives", name: "Throwing Knives", text: "Three at a time, short range, sharp enough to crit often. You move faster.", hero: "thief", held: { right: "dagger", left: "dagger" }, icon: "dagger",
    clip: "Throw", missile: "knife", life: 0.36, gift: "blades", bars: { power: 3, speed: 4, reach: 2 }, base: { damage: 6.5, interval: 0.36, bolts: 3, boltSpeed: 24, crit: 0.15, speed: 7.2 } },
];
export const weaponById = (id: string) => WEAPONS.find((w) => w.id === id);
