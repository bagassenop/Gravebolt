/**
 * Trims the KayKit packs down to what the game uses.
 * You only need this if you want to add more models or animations.
 *
 *   bun run assets <folder that holds the three cloned KayKit repos>
 *
 * It keeps the listed animations, drops the rest, and strips the embedded
 * textures (they are shared, so the game loads each one once as a PNG).
 */
import { Document, NodeIO, PropertyType, type Material } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, mergeDocuments, prune, resample, unpartition } from "@gltf-transform/functions";
import { Glob } from "bun";
import { basename, join } from "node:path";

const root = process.argv[2];
if (!root) throw new Error("Pass the folder that holds the KayKit repos");
const out = join(import.meta.dir, "../src/assets");
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

const files = new Map<string, string>();
for await (const f of new Glob("**/*.{glb,gltf,png}").scan({ cwd: root })) {
  files.set(basename(f).replace(/(\.gltf)?\.(glb|gltf)$/, ""), join(root, f));
}
const find = (n: string) => files.get(n) ?? (() => { throw new Error(`Missing ${n}`); })();

const HERO_CLIPS = ["Idle", "Running_A", "Running_Strafe_Left", "Running_Strafe_Right", "Walking_Backwards",
  "2H_Ranged_Aiming", "2H_Ranged_Shoot", "Dodge_Forward", "Death_A", "Cheer", "Spellcast_Raise",
  "2H_Melee_Attack_Slice", "2H_Melee_Attack_Spin", "1H_Melee_Attack_Slice_Horizontal", "Throw", "Spellcast_Shoot"];
const BONE_CLIPS = ["Idle_Combat", "Walking_D_Skeletons", "Running_C", "Walking_Backwards", "Spawn_Ground_Skeletons",
  "1H_Melee_Attack_Chop", "1H_Melee_Attack_Slice_Diagonal", "2H_Melee_Attack_Chop", "Dualwield_Melee_Attack_Stab",
  "Spellcast_Shoot", "Spellcast_Summon", "Death_C_Skeletons", "Taunt", "2H_Ranged_Shoot", "2H_Melee_Attack_Spin"];
const PROPS = ["floor_tile_large", "floor_tile_large_rocks", "floor_tile_small", "floor_tile_small_broken_A",
  "floor_tile_small_broken_B", "floor_tile_small_weeds_A", "floor_tile_small_weeds_B", "floor_tile_small_decorated",
  "floor_tile_big_grate", "wall", "wall_cracked", "wall_corner", "wall_archedwindow_gated", "wall_pillar", "wall_gated",
  "pillar_decorated", "pillar", "barrier_column", "torch_mounted", "candle_triple", "barrel_large", "barrel_small_stack",
  "keg", "box_large", "crates_stacked", "banner_patternA_red", "banner_shield_red", "chest_gold", "coin_stack_large",
  "coin_stack_small", "rubble_half", "sword_shield", "bottle_A_green", "bottle_A_brown", "torch_lit",
  "Skeleton_Blade", "Skeleton_Axe", "Skeleton_Shield_Large_A", "Skeleton_Staff", "Skeleton_Arrow", "Skeleton_Crossbow",
  "arrow", "arrow_bundle", "dagger", "smokebomb", "spellbook_open", "shield_spikes_color", "shield_badge_color",
  "crossbow_1handed", "crossbow_2handed", "axe_2handed", "staff", "wand", "mug_full", "quiver", "sword_2handed_color",
  "axe_1handed", "sword_1handed", "sword_2handed", "spellbook_closed", "mug_empty", "shield_round_color", "shield_round_barbarian",
  "shield_square_color", "Skeleton_Quiver", "Skeleton_Arrow_Broken", "Skeleton_Shield_Small_A", "Skeleton_Shield_Large_B",
  "candle_lit", "plate_food_A", "bottle_B_brown", "bottle_B_green", "bottle_C_brown", "bottle_C_green", "sword_shield_gold",
  "barrel_small", "box_small", "box_small_decorated", "key", "keyring", "torch", "keg_decorated", "coin", "trunk_small_A",
  "banner_shield_green", "rubble_large", "box_stacked", "table_medium_broken", "trunk_large_A"];

function stripTextures(doc: Document) {
  for (const m of doc.getRoot().listMaterials()) {
    const tex = m.getBaseColorTexture();
    if (tex) m.setName(tex.getName() || basename(tex.getURI(), ".png"));
    m.setBaseColorTexture(null).setNormalTexture(null).setEmissiveTexture(null).setMetallicRoughnessTexture(null);
  }
}
async function character(name: string, to: string, clips: string[]) {
  const doc = await io.read(find(name));
  for (const a of doc.getRoot().listAnimations()) if (!clips.includes(a.getName())) {
    // Channels and samplers keep their data alive unless they go too.
    for (const c of a.listChannels()) c.dispose();
    for (const x of a.listSamplers()) x.dispose();
    a.dispose();
  }
  stripTextures(doc);
  await doc.transform(resample({ tolerance: 1e-3 }), dedup({ propertyTypes: [PropertyType.ACCESSOR] }), prune({ keepLeaves: true, keepAttributes: true }));
  await io.write(join(out, `${to}.glb`), doc);
}
await character("Rogue_Hooded", "hero", HERO_CLIPS);
// The other heroes share the hooded rogue's rig, so they borrow its clips.
for (const [from, to] of [["Knight", "knight"], ["Barbarian", "barbarian"], ["Mage", "wizard"], ["Rogue", "thief"]] as const) await character(from, to, []);
await character("Skeleton_Minion", "minion", BONE_CLIPS); // carries the clips every skeleton shares
for (const n of ["Rogue", "Warrior", "Mage"]) await character(`Skeleton_${n}`, `bone_${n.toLowerCase()}`, []);

const all = new Document();
const scene = all.createScene("props");
for (const name of PROPS) {
  const doc = await io.read(find(name));
  stripTextures(doc);
  mergeDocuments(all, doc);
  const parent = all.createNode(name);
  for (const s of all.getRoot().listScenes()) if (s !== scene) {
    for (const c of s.listChildren()) parent.addChild(c);
    s.dispose();
  }
  scene.addChild(parent);
}
const seen = new Map<string, Material>();
for (const mesh of all.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
  const m = p.getMaterial(); if (!m) continue;
  if (!seen.has(m.getName())) seen.set(m.getName(), m);
  p.setMaterial(seen.get(m.getName())!);
}
await all.transform(prune({ keepLeaves: true, keepAttributes: true }), dedup({ propertyTypes: [PropertyType.ACCESSOR] }), unpartition());
await io.write(join(out, "props.glb"), all);
for (const t of ["rogue", "skeleton", "dungeon", "knight", "mage", "barbarian"]) {
  await Bun.write(join(out, `${t}.png`), Bun.file(find(`${t}_texture.png`)));
}
