# Gravebolt

A roguelite arena: six weapons, a hundred waves of skeletons across five depths, and an upgrade or ability after every wave. Runs are saved between waves. Bun, TypeScript, React and three.js.

## Run it

```sh
bun install
bun dev          # dev server with hot reload
bun run build    # dist/ (static site) and dist-single/index.html (one file)
bun run typecheck
```

## Controls

| Input | Does |
| --- | --- |
| WASD or arrows | Move |
| Mouse | Aim, hold left button to attack |
| Space or Shift | Dash (you can't be hurt during it) |
| Q, R, F | Use your abilities, in the order you learned them |
| E or right click | Shove skeletons back and clear nearby orbs |
| 1 to 4 and R | Pick an upgrade, or reroll |
| Esc or P, M | Pause, mute |

## Where things are

- `src/game/Game.ts`: the loop, combat and waves. Runs outside React.
- `src/game/weapons.ts`: the weapons, who carries them and what they start with.
- `src/game/upgrades.ts`: every upgrade and ability, and the base stats. Add an entry to add a card. What an ability does is in `Game.useAbility()`.
- `src/game/foes.ts`: enemies, elites, bosses, wave contents and wave events. The difficulty dials are at the bottom: start with `hpScale`.
- `src/game/arena.ts`: the room layout.
- `src/game/input.ts`: the action layer (below).
- `src/ui/`: React menus, HUD and upgrade cards. They read `game.view` and never touch the loop.

## Adding hand gestures later

The game never looks at keys. It asks each `InputSource` what the player wants, so MediaPipe can be one more source beside the keyboard:

```ts
import type { InputSource } from "./game/input.ts";

export class HandInput implements InputSource {
  // Update these from your MediaPipe callback.
  palm = { x: 0, y: 0 };   // -1..1, +y up
  gesture: "open" | "fist" | "none" = "none";
  private before = "none";

  poll(out) {
    out.aim = this.palm;
    out.fire ||= this.gesture === "fist";
    out.burst ||= this.gesture === "open" && this.before !== "open";
    // out.skills[0], [1] and [2] are the three ability slots.
    this.before = this.gesture;
  }
}

game.input.add(new HandInput());
```

Leave `aim` as `null` and the game aims at the nearest skeleton.

## Art

Characters, weapons and dungeon pieces are by Kay Lousberg (KayKit: Adventurers, Skeletons, Dungeon Remastered), released under CC0. See `src/assets/KAYKIT-LICENSE.txt`. The files here are trimmed copies. To use more of the packs, clone the three repos from github.com/KayKit-Game-Assets into one folder, add names to the lists in `scripts/prepare-assets.ts`, and run `bun run assets <folder>`.
