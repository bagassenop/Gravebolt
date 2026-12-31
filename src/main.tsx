import { createRoot } from "react-dom/client";
import { Game } from "./game/Game.ts";
import { App } from "./ui/App.tsx";

const game = new Game();
// Handy in the console, and how a hand-tracking InputSource can plug in: gravebolt.input.add(...)
Object.assign(window, { gravebolt: game });
createRoot(document.getElementById("root")!).render(<App game={game} />);
