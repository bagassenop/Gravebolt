import type { Weapon, WeaponId } from "./weapons.ts";

export interface Stats {
  damage: number; interval: number; bolts: number; pierce: number; bounce: number;
  crit: number; critMul: number; boltSpeed: number; speed: number; maxHp: number; dashCooldown: number;
  burn: number; slow: number; killBlast: number; leech: number; daggers: number;
  dashBlast: number; storm: number; execute: number; seek: number;
  /** Radius a shot bursts in. 0 hits one skeleton at a time. */
  splash: number;
  /** Multiplies blast radius, shot size and ability area. */
  size: number;
  /** Multiplies how far a swing or a thrown axe goes. */
  reach: number;
  knock: number; echo: number; dodge: number; thorns: number; revives: number;
  /** Extra damage against slowed skeletons, against elites and bosses, and at two hearts or fewer. */
  brittle: number; giant: number; rage: number;
  /** Abilities: damage and cooldown multipliers. */
  power: number; cooldown: number;
  /** Copies of Grave Ward. */
  ward: number;
  shoveSize: number; shoveCooldown: number; potions: number; cards: number;
  crescent: number; whirl: number; hover: number; pyre: number; hexmark: number; close: number; siege: number;
}

export const BASE: Readonly<Stats> = {
  damage: 10, interval: 0.4, bolts: 1, pierce: 0, bounce: 0,
  crit: 0.05, critMul: 2, boltSpeed: 25, speed: 6.6, maxHp: 5, dashCooldown: 1.5,
  burn: 0, slow: 0, killBlast: 0, leech: 0, daggers: 0,
  dashBlast: 0, storm: 0, execute: 0, seek: 0,
  splash: 0, size: 1, reach: 1, knock: 1, echo: 0, dodge: 0, thorns: 0, revives: 0,
  brittle: 0, giant: 0, rage: 0, power: 1, cooldown: 1, ward: 0,
  shoveSize: 1, shoveCooldown: 1, potions: 1, cards: 3,
  crescent: 0, whirl: 0, hover: 0, pyre: 0, hexmark: 0, close: 0, siege: 0,
};

export interface Upgrade {
  id: string;
  name: string;
  /** Shown on the card. */
  text: string;
  max: number;
  /** The KayKit prop drawn on the card. */
  icon: string;
  /** Changes how you fight, so the first draft always holds one. */
  bold?: boolean;
  /** Only offered with these weapons. Left out means all of them. */
  weapons?: WeaponId[];
  /** An active ability on Q, R or F, with its cooldown in seconds. Copies past the first make it stronger. */
  ability?: number;
  /** Only offered once the proper cards run out. */
  filler?: boolean;
  /** Called once per copy owned. */
  apply?(s: Stats): void;
}

export const SLOTS = 3;
const THROWN: WeaponId[] = ["crossbow", "axes", "staff", "wand", "knives"];
const SINGLE: WeaponId[] = ["crossbow", "wand", "knives"];

/** To add an upgrade, add an entry. If it needs a new effect, add a stat and use it in Game.ts. */
export const UPGRADES: Upgrade[] = [
  // Active abilities. What each one does is in Game.useAbility().
  { id: "hail", name: "Hail of Arrows", text: "Arrows rain on the spot you aim at for 3 seconds.", max: 4, icon: "Skeleton_Quiver", ability: 12 },
  { id: "meteor", name: "Falling Vault", text: "Drops a burning slab of ceiling where you aim.", max: 4, icon: "rubble_large", ability: 10 },
  { id: "nova", name: "Cold Snap", text: "Freezes every skeleton near you solid.", max: 4, icon: "bottle_C_green", ability: 14 },
  { id: "blades", name: "Knife Storm", text: "Throws a full circle of knives.", max: 4, icon: "sword_shield", ability: 8 },
  { id: "ward", name: "Bone Ward", text: "Nothing can hurt you for a few seconds.", max: 4, icon: "Skeleton_Shield_Large_B", ability: 22 },
  { id: "clock", name: "Stopped Clock", text: "Skeletons and orbs crawl while you do not.", max: 4, icon: "coin", ability: 22 },
  { id: "turret", name: "Old Ballista", text: "Sets down a crossbow that shoots on its own.", max: 4, icon: "Skeleton_Crossbow", ability: 17 },
  { id: "thunder", name: "Thunderhead", text: "Strikes the nearest skeletons with lightning and stuns them.", max: 4, icon: "Skeleton_Staff", ability: 10 },
  { id: "rage", name: "Red Mist", text: "Attack 60% faster and run faster for a few seconds.", max: 4, icon: "banner_patternA_red", ability: 18 },

  // Attacks
  { id: "split", name: "Split Quiver", text: "One more missile each attack. Each one hits 15% softer.", max: 4, icon: "arrow_bundle", bold: true, weapons: THROWN,
    apply: (s) => { s.bolts += 1; s.damage *= 0.85; } },
  { id: "crank", name: "Quick Hands", text: "Attack 18% faster.", max: 5, icon: "crossbow_1handed",
    apply: (s) => { s.interval /= 1.18; } },
  { id: "heavy", name: "Heavy Heads", text: "Attacks deal 28% more damage.", max: 6, icon: "arrow",
    apply: (s) => { s.damage *= 1.28; } },
  { id: "pierce", name: "Siege Draw", text: "Missiles pass through one more skeleton and fly faster.", max: 3, icon: "crossbow_2handed", bold: true, weapons: SINGLE,
    apply: (s) => { s.pierce += 1; s.boltSpeed *= 1.12; } },
  { id: "bounce", name: "Ricochet", text: "After a hit, missiles leap to another skeleton nearby.", max: 3, icon: "shield_badge_color", bold: true, weapons: SINGLE,
    apply: (s) => { s.bounce += 1; } },
  { id: "seek", name: "Hungry Wand", text: "Missiles bend toward skeletons.", max: 2, icon: "wand", weapons: ["crossbow", "staff", "knives"],
    apply: (s) => { s.seek += 3.2; } },
  { id: "echo", name: "Echo", text: "12% chance to attack twice at once.", max: 4, icon: "mug_empty",
    apply: (s) => { s.echo += 0.12; } },
  { id: "size", name: "Oversized", text: "Missiles, blasts and abilities are 12% bigger.", max: 4, icon: "box_small_decorated",
    apply: (s) => { s.size *= 1.12; } },
  { id: "knock", name: "Ram's Head", text: "Hits push 40% harder and deal 10% more damage.", max: 3, icon: "barrel_large",
    apply: (s) => { s.knock += 0.4; s.damage *= 1.1; } },
  { id: "crit", name: "Old Bestiary", text: "10% more chance of a critical hit.", max: 5, icon: "spellbook_open",
    apply: (s) => { s.crit += 0.1; } },
  { id: "critdmg", name: "Cruel Edge", text: "Critical hits deal 40% more.", max: 4, icon: "Skeleton_Blade",
    apply: (s) => { s.critMul += 0.4; } },
  { id: "giant", name: "Trophy Wall", text: "25% more damage to elites and bosses.", max: 4, icon: "sword_shield_gold",
    apply: (s) => { s.giant += 0.25; } },
  { id: "axe", name: "Headsman", text: "Hits finish off anything under 10% health. Not bosses.", max: 2, icon: "axe_2handed",
    apply: (s) => { s.execute += 0.1; } },
  { id: "idol", name: "Cursed Idol", text: "45% more damage, and one heart fewer for good.", max: 2, icon: "Skeleton_Shield_Small_A",
    apply: (s) => { s.damage *= 1.45; s.maxHp -= 1; } },
  { id: "breath", name: "Last Breath", text: "40% more damage while you have two hearts or fewer.", max: 3, icon: "bottle_C_brown",
    apply: (s) => { s.rage += 0.4; } },

  // For one weapon each
  { id: "siege", name: "Siege Bolt", text: "Every fifth shot is a huge bolt that passes through everything for triple damage.", max: 3, icon: "Skeleton_Arrow", bold: true, weapons: ["crossbow"],
    apply: (s) => { s.siege += 1; } },
  { id: "crescent", name: "Pale Crescent", text: "Each swing also sends a cutting wave across the room.", max: 4, icon: "sword_2handed", bold: true, weapons: ["sword"],
    apply: (s) => { s.crescent += 1; } },
  { id: "whirl", name: "Full Circle", text: "Every fourth swing hits all around you for more damage.", max: 3, icon: "Skeleton_Axe", bold: true, weapons: ["sword"],
    apply: (s) => { s.whirl += 1; } },
  { id: "reach", name: "Long Arm", text: "Swings and thrown axes reach 14% further.", max: 4, icon: "sword_1handed", weapons: ["sword", "axes"],
    apply: (s) => { s.reach *= 1.14; } },
  { id: "hover", name: "Hang Time", text: "Axes spin in place at the far end, cutting all the while.", max: 3, icon: "axe_1handed", bold: true, weapons: ["axes"],
    apply: (s) => { s.hover += 1; } },
  { id: "fuel", name: "Lamp Oil", text: "Fireballs burst 20% wider and hit 10% harder.", max: 4, icon: "torch", weapons: ["staff"],
    apply: (s) => { s.splash *= 1.2; s.damage *= 1.1; } },
  { id: "pyre", name: "Burning Ground", text: "Fireballs leave the floor on fire for 2 seconds.", max: 3, icon: "keg_decorated", bold: true, weapons: ["staff"],
    apply: (s) => { s.pyre += 1; } },
  { id: "hexmark", name: "Deepening Hex", text: "Each hit makes the next one on that skeleton 5% stronger, up to ten times.", max: 3, icon: "banner_shield_green", bold: true, weapons: ["wand"],
    apply: (s) => { s.hexmark += 0.05; } },
  { id: "close", name: "Up Close", text: "30% more damage to skeletons within arm's reach.", max: 4, icon: "Skeleton_Arrow_Broken", bold: true, weapons: ["knives", "sword"],
    apply: (s) => { s.close += 0.3; } },

  // Effects
  { id: "burn", name: "Ember Oil", text: "Hits set skeletons alight for 3 seconds.", max: 4, icon: "torch_lit", bold: true,
    apply: (s) => { s.burn += 0.2; } },
  { id: "slow", name: "Cellar Frost", text: "Hits slow skeletons by 20% for 2 seconds.", max: 2, icon: "bottle_A_brown",
    apply: (s) => { s.slow += 0.2; } },
  { id: "brittle", name: "Brittle Bones", text: "Slowed or frozen skeletons take 20% more damage.", max: 3, icon: "bottle_B_green",
    apply: (s) => { s.brittle += 0.2; } },
  { id: "blast", name: "Grave Gas", text: "Skeletons explode when they fall. Yes, it chains.", max: 4, icon: "smokebomb", bold: true,
    apply: (s) => { s.killBlast += 1; } },
  { id: "daggers", name: "Circling Daggers", text: "Two daggers orbit you and cut what they touch.", max: 4, icon: "dagger", bold: true,
    apply: (s) => { s.daggers += 2; } },
  { id: "storm", name: "Storm Staff", text: "Every fourth attack arcs lightning through three skeletons.", max: 4, icon: "staff", bold: true,
    apply: (s) => { s.storm += 1; } },

  // Abilities
  { id: "focus", name: "Quiet Mind", text: "Abilities come back 12% sooner.", max: 4, icon: "candle_lit",
    apply: (s) => { s.cooldown *= 0.88; } },
  { id: "tome", name: "Black Grammar", text: "Abilities deal 25% more damage.", max: 5, icon: "spellbook_closed",
    apply: (s) => { s.power += 0.25; } },
  { id: "shoulder", name: "Heavy Shoulder", text: "Shove reaches 15% further and comes back 18% sooner.", max: 3, icon: "shield_square_color",
    apply: (s) => { s.shoveSize *= 1.15; s.shoveCooldown *= 0.82; } },

  // Staying alive
  { id: "hearts", name: "Iron Ribs", text: "One more heart, and heal two now.", max: 4, icon: "shield_spikes_color",
    apply: (s) => { s.maxHp += 1; } },
  { id: "leech", name: "Marrow Tithe", text: "Heal one heart every 60 kills. Each extra copy needs 12 fewer.", max: 3, icon: "plate_food_A",
    apply: (s) => { s.leech += 1; } },
  { id: "gward", name: "Grave Ward", text: "Blocks one hit, then takes 40 seconds to mend. Each extra copy takes 9 fewer.", max: 3, icon: "shield_round_color",
    apply: (s) => { s.ward += 1; } },
  { id: "cloak", name: "Smoke Cloak", text: "8% chance that a hit misses you.", max: 3, icon: "bottle_B_brown",
    apply: (s) => { s.dodge += 0.08; } },
  { id: "thorns", name: "Bramble Mail", text: "Getting hurt sets off a blast around you.", max: 2, icon: "shield_round_barbarian",
    apply: (s) => { s.thorns += 1; } },
  { id: "burial", name: "Second Burial", text: "The next time you would die, get up with three hearts.", max: 2, icon: "candle_triple",
    apply: (s) => { s.revives += 1; } },
  { id: "boots", name: "Light Pack", text: "Move 8% faster.", max: 3, icon: "quiver",
    apply: (s) => { s.speed *= 1.08; } },
  { id: "drink", name: "Stiff Drink", text: "Dash comes back 25% sooner.", max: 3, icon: "mug_full",
    apply: (s) => { s.dashCooldown *= 0.75; } },
  { id: "powder", name: "Powder Step", text: "Dashing leaves an explosion where you stood.", max: 3, icon: "keg",
    apply: (s) => { s.dashBlast += 1; } },
  { id: "potions", name: "Apothecary", text: "Skeletons drop 60% more potions.", max: 2, icon: "bottle_A_green",
    apply: (s) => { s.potions += 0.6; } },
  { id: "key", name: "Grave Robber", text: "Choose from four cards instead of three.", max: 1, icon: "key",
    apply: (s) => { s.cards += 1; } },

  // No limit, for the deepest runs
  { id: "whet", name: "Whetstone", text: "Attacks deal 7% more damage. No limit.", max: 999, icon: "box_small", filler: true,
    apply: (s) => { s.damage *= 1.07; } },
  { id: "grease", name: "Grease", text: "Attack 4% faster. No limit.", max: 999, icon: "barrel_small", filler: true,
    apply: (s) => { s.interval /= 1.04; } },
  { id: "rites", name: "Late Rites", text: "Abilities deal 12% more damage. No limit.", max: 999, icon: "trunk_small_A", filler: true,
    apply: (s) => { s.power += 0.12; } },
];
const byId = new Map(UPGRADES.map((u) => [u.id, u]));
export const upgradeById = (id: string) => byId.get(id);

/** Abilities owned, in the order they were learned. That order is Q, R, F. */
export const abilitiesOf = (owned: Map<string, number>) => [...owned.keys()].filter((id) => byId.get(id)?.ability).slice(0, SLOTS);

export function statsFor(owned: Map<string, number>, weapon: Weapon): Stats {
  const s: Stats = { ...BASE, ...weapon.base };
  for (const u of UPGRADES) for (let i = 0; i < (owned.get(u.id) ?? 0); i++) u.apply?.(s);
  s.maxHp = Math.max(1, s.maxHp);
  return s;
}

export function draft(owned: Map<string, number>, weapon: WeaponId, count: number, needBold: boolean): Upgrade[] {
  const full = abilitiesOf(owned).length >= SLOTS;
  const open = UPGRADES.filter((u) => (owned.get(u.id) ?? 0) < u.max && (!u.weapons || u.weapons.includes(weapon)) && !(u.ability && full && !owned.has(u.id)));
  const pool = open.filter((u) => !u.filler), spare = open.filter((u) => u.filler);
  const picks: Upgrade[] = [];
  while (picks.length < count) {
    if (!pool.length) pool.push(...spare.splice(0));
    if (!pool.length) break;
    // Upgrades you already hold turn up a little more often, so builds come together.
    // So do cards made for your weapon.
    const wants = needBold && picks.length === 0 ? pool.filter((u) => u.bold) : pool;
    const weight = (u: Upgrade) => (owned.has(u.id) ? 1.5 : 1) * (u.weapons && u.weapons.length < 3 ? 1.6 : 1);
    let r = Math.random() * wants.reduce((n, u) => n + weight(u), 0);
    const u = wants.find((x) => (r -= weight(x)) <= 0) ?? wants[wants.length - 1]!;
    picks.push(u);
    pool.splice(pool.indexOf(u), 1);
  }
  return picks.sort(() => Math.random() - 0.5);
}
