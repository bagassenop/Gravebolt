import { useEffect, useRef, useSyncExternalStore } from "react";
import type { Game, View } from "../game/Game.ts";
import { DEPTHS, EVENTS, LAST_WAVE, bossesFor, FOES, depthOf, waveEvent } from "../game/foes.ts";
import { SLOTS, UPGRADES } from "../game/upgrades.ts";
import { WEAPONS } from "../game/weapons.ts";

const byId = new Map(UPGRADES.map((u) => [u.id, u]));
const SLOT_KEYS = ["Q", "R", "F"];

export function App({ game }: { game: Game }) {
  const view = useSyncExternalStore(game.subscribe, game.getView);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void game.start(canvas.current!, overlay.current!);
  }, [game]);

  const inRun = view.phase !== "loading" && view.phase !== "menu" && view.phase !== "armory";
  return (
    <main className={`stage is-${view.phase}`}>
      <canvas ref={canvas} className="world" aria-label="The crypt" />
      <canvas ref={overlay} className="overlay" aria-hidden />
      {inRun && view.hurts > 0 && <div key={view.hurts} className="ouch" />}
      {inRun && <Hud view={view} game={game} />}
      {view.phase === "playing" && <Herald key={view.wave} wave={view.wave} />}
      {view.phase === "loading" && <Loading view={view} />}
      {view.phase === "menu" && <Menu view={view} game={game} />}
      {view.phase === "armory" && <Armory view={view} game={game} />}
      {view.phase === "draft" && <Draft view={view} game={game} />}
      {view.phase === "paused" && <Paused view={view} game={game} />}
      {(view.phase === "dead" || view.phase === "won") && <End view={view} game={game} />}
    </main>
  );
}

function Loading({ view }: { view: View }) {
  return (
    <section className="loading">
      {view.error ? <p role="alert">{view.error}</p> : <>
        <p>Waking the dead</p>
        <div className="bar"><i style={{ width: `${view.progress * 100}%` }} /></div>
      </>}
    </section>
  );
}

function Menu({ view, game }: { view: View; game: Game }) {
  return (
    <section className="menu">
      <h1>Gravebolt</h1>
      <p className="lead">A hundred waves of skeletons, five depths down. Choose a weapon and pick up something nasty after every wave.</p>
      <div className="starts">
        {view.saved !== null && <button className="main" autoFocus onClick={() => game.continueRun()}>Continue after wave {view.saved}</button>}
        <button className={view.saved !== null ? "plain" : "main"} autoFocus={view.saved === null} onClick={() => game.toArmory()}>{view.saved !== null ? "Start over" : "Enter the crypt"}</button>
      </div>
      <dl className="keys">
        <div><dt>W A S D</dt><dd>Move</dd></div>
        <div><dt>Mouse</dt><dd>Aim, hold to attack</dd></div>
        <div><dt>Space</dt><dd>Dash through anything</dd></div>
        <div><dt>E or right click</dt><dd>Shove everything back</dd></div>
        <div><dt>Q, R and F</dt><dd>Your abilities</dd></div>
      </dl>
      {view.best > 0 && <p className="best">Best run: {view.best} {view.best === 1 ? "wave" : "waves"} cleared</p>}
      <p className="credit">Models by Kay Lousberg (KayKit)</p>
    </section>
  );
}

function Armory({ view, game }: { view: View; game: Game }) {
  return (
    <section className="armory">
      <h2>Choose your weapon</h2>
      <div className="racks">
        {WEAPONS.map((w) => (
          <button key={w.id} className={`rack ${view.weapon === w.id ? "on" : ""}`} autoFocus={view.weapon === w.id}
            onPointerEnter={() => game.preview(w.id)} onFocus={() => game.preview(w.id)} onClick={() => game.newRun(w.id)}>
            <img src={view.icons[w.icon]} alt="" />
            <h3>{w.name}</h3>
            <p>{w.text}</p>
            <dl>
              {(["power", "speed", "reach"] as const).map((k) => (
                <div key={k}><dt>{k[0]!.toUpperCase() + k.slice(1)}</dt><dd aria-label={`${w.bars[k]} of 5`}>{Array.from({ length: 5 }, (_, i) => <i key={i} className={i < w.bars[k] ? "on" : ""} />)}</dd></div>
              ))}
            </dl>
            <span className="gift">Starts with <b>{byId.get(w.gift)!.name}</b></span>
          </button>
        ))}
      </div>
      <button className="plain" onClick={() => game.toMenu()}>Back</button>
    </section>
  );
}

/** Says what is coming, for the first seconds of a wave. */
function Herald({ wave }: { wave: number }) {
  const event = waveEvent(wave), bosses = bossesFor(wave), arriving = wave <= 100 && wave % 20 === 1;
  if (!event && !bosses.length && !arriving) return null;
  return (
    <div className="herald" role="status">
      {arriving && <span>Depth {depthOf(wave) + 1}</span>}
      <strong>{arriving ? DEPTHS[depthOf(wave)]!.name : bosses.length ? bosses.map((b) => FOES[b].boss).join(" and ") : EVENTS[event!]}</strong>
    </div>
  );
}

function Hud({ view, game }: { view: View; game: Game }) {
  const event = waveEvent(view.wave);
  return (
    <div className="hud">
      <div className="hearts" role="img" aria-label={`${view.hp} of ${view.maxHp} hearts`}>
        {Array.from({ length: view.maxHp }, (_, i) => (
          <svg key={i} viewBox="0 0 32 30" className={i < view.hp ? "full" : ""}>
            <path d="M16 28 3 15.5C-1 11 1 3 8 3c4 0 6.5 2.5 8 5 1.5-2.5 4-5 8-5 7 0 9 8 5 12.5Z" />
          </svg>
        ))}
        {view.ward !== null && <span className={`warded ${view.ward ? "up" : ""}`}>{view.ward ? "Warded" : "Ward mending"}</span>}
      </div>
      <div className="wave" key={view.wave}>
        <strong>{view.boss !== null ? view.bossName : `Wave ${view.wave}`}</strong>
        {view.boss !== null
          ? <div className="bar boss"><i style={{ width: `${view.boss * 100}%` }} /></div>
          : <span>{view.phase === "playing" ? `${event ? `${EVENTS[event]}, ` : ""}${view.left} left` : ""}</span>}
      </div>
      <div className="corner">
        <span>{view.kills} felled</span>
        <button onClick={(e) => { game.toggleMute(); e.currentTarget.blur(); }}>{view.muted ? "Sound off" : "Sound on"}</button>
      </div>
      <div className="skills">
        <Skill label="Dash" hint="Space" ready={view.dash} />
        <Skill label="Shove" hint="E" ready={view.burst} />
        {Array.from({ length: SLOTS }, (_, i) => {
          const k = view.skills[i];
          return k
            ? <Skill key={i} label={byId.get(k.id)!.name} hint={SLOT_KEYS[i]!} ready={k.ready} icon={view.icons[byId.get(k.id)!.icon]} />
            : <div key={i} className="skill empty"><span>{SLOT_KEYS[i]}</span></div>;
        })}
      </div>
      <Owned view={view} />
    </div>
  );
}

function Skill({ label, hint, ready, icon }: { label: string; hint: string; ready: number; icon?: string }) {
  return (
    <div className={`skill ${ready >= 1 ? "ready" : ""} ${icon ? "pic" : ""}`} title={label}>
      {icon && <img src={icon} alt={label} />}
      <i style={{ height: `${(1 - ready) * 100}%` }} />
      {!icon && <b>{label}</b>}<span>{hint}</span>
    </div>
  );
}

function Owned({ view }: { view: View }) {
  return (
    <ul className="owned">
      {view.owned.filter(([id]) => !byId.get(id)!.ability).map(([id, n]) => (
        <li key={id} title={`${byId.get(id)!.name}: ${byId.get(id)!.text}`}>
          <img src={view.icons[byId.get(id)!.icon]} alt={byId.get(id)!.name} />{n > 1 && <b>{n}</b>}
        </li>
      ))}
    </ul>
  );
}

function Draft({ view, game }: { view: View; game: Game }) {
  const owned = new Map(view.owned);
  return (
    <section className="sheet draft">
      <h2>Take one</h2>
      <div className="cards">
        {view.choices.map((id, i) => {
          const u = byId.get(id)!, have = owned.get(id) ?? 0;
          return (
            <button key={id} className="card" onClick={() => game.pick(i)}>
              <kbd>{i + 1}</kbd>
              <img src={view.icons[u.icon]} alt="" />
              {u.ability && <em>{have ? "Ability, stronger" : `New ability on ${SLOT_KEYS[view.skills.length] ?? ""}`}</em>}
              {u.weapons && u.weapons.length < 3 && <em>{WEAPONS.filter((w) => u.weapons!.includes(w.id)).map((w) => w.name).join(" and ")}</em>}
              <h3>{u.name}</h3>
              <p>{u.text}</p>
              <span className="pips" aria-label={u.filler ? `You have ${have}` : `You have ${have} of ${u.max}`}>
                {u.filler ? `You have ${have}` : Array.from({ length: u.max }, (_, k) => <i key={k} className={k < have ? "on" : k === have ? "next" : ""} />)}
              </span>
            </button>
          );
        })}
      </div>
      <button className="plain" disabled={view.rerolls < 1} onClick={() => game.reroll()}>
        {view.rerolls > 0 ? `Look again (R), ${view.rerolls} left` : "No more second looks"}
      </button>
    </section>
  );
}

function Paused({ view, game }: { view: View; game: Game }) {
  return (
    <section className="sheet">
      <h2>Paused</h2>
      {view.owned.length > 0 && (
        <ul className="build">
          {view.owned.map(([id, n]) => (
            <li key={id}><img src={view.icons[byId.get(id)!.icon]} alt="" /><div><b>{byId.get(id)!.name}{n > 1 ? ` ×${n}` : ""}</b><span>{byId.get(id)!.text}</span></div></li>
          ))}
        </ul>
      )}
      <button className="main" autoFocus onClick={() => game.resume()}>Back to it</button>
      <button className="plain" onClick={() => game.toMenu()}>{view.wave > 1 ? `Leave (you can continue after wave ${view.wave - 1})` : "Leave this run"}</button>
    </section>
  );
}

function End({ view, game }: { view: View; game: Game }) {
  const won = view.phase === "won";
  return (
    <section className="sheet end">
      <h2>{won ? "The crypt is quiet" : "Buried"}</h2>
      <p>{won
        ? `All ${LAST_WAVE} waves down and ${view.kills} skeletons felled.`
        : `You fell on wave ${view.wave} with ${view.kills} skeletons felled.`}</p>
      {won && <button className="main" autoFocus onClick={() => game.keepGoing()}>Keep going</button>}
      <button className={won ? "plain" : "main"} autoFocus={!won} onClick={() => game.newRun()}>{won ? "Start a new run" : "Go again"}</button>
      <button className="plain" onClick={() => game.toArmory()}>Choose another weapon</button>
      <button className="plain" onClick={() => game.toMenu()}>Title screen</button>
    </section>
  );
}
