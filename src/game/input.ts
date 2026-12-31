/**
 * Everything the player can do, with no mention of keys or buttons.
 * The game only ever reads this, so a new way to play is a new InputSource.
 */
export interface Actions {
  /** -1..1 on each axis. +x is right, +y is up the screen. */
  moveX: number;
  moveY: number;
  /** Where to aim, -1..1 across the canvas (+y up). null aims at the nearest skeleton. */
  aim: { x: number; y: number } | null;
  fire: boolean;
  dash: boolean;
  burst: boolean;
  /** The three ability slots: Q, R and F. */
  skills: [boolean, boolean, boolean];
}

export interface InputSource {
  /** Add to `out`. Called once per frame. */
  poll(out: Actions): void;
  dispose?(): void;
}

export class Input {
  private sources = new Set<InputSource>();
  add(source: InputSource) {
    this.sources.add(source);
    return () => { this.sources.delete(source); source.dispose?.(); };
  }
  read(): Actions {
    const out: Actions = { moveX: 0, moveY: 0, aim: null, fire: false, dash: false, burst: false, skills: [false, false, false] };
    for (const s of this.sources) s.poll(out);
    const len = Math.hypot(out.moveX, out.moveY);
    if (len > 1) { out.moveX /= len; out.moveY /= len; }
    return out;
  }
}

export class KeyboardMouse implements InputSource {
  private keys = new Set<string>();
  private tapped = new Set<string>();
  private mouse = { x: 0, y: 0.3 };
  private down = false;
  private off = new AbortController();

  constructor(canvas: HTMLElement) {
    const opt = { signal: this.off.signal };
    window.addEventListener("keydown", (e) => {
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
      if (!e.repeat) { this.keys.add(e.code); this.tapped.add(e.code); }
    }, opt);
    window.addEventListener("keyup", (e) => this.keys.delete(e.code), opt);
    window.addEventListener("blur", () => { this.keys.clear(); this.down = false; }, opt);
    window.addEventListener("pointermove", (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    }, opt);
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button === 0) this.down = true;
      if (e.button === 2) this.tapped.add("Mouse2");
    }, opt);
    window.addEventListener("pointerup", (e) => { if (e.button === 0) this.down = false; }, opt);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault(), opt);
  }

  poll(out: Actions) {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const t = (...codes: string[]) => codes.some((c) => this.tapped.has(c));
    out.moveX += k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft");
    out.moveY += k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown");
    out.aim = { ...this.mouse };
    out.fire ||= this.down;
    out.dash ||= t("Space", "ShiftLeft", "ShiftRight");
    out.burst ||= t("KeyE", "Mouse2");
    ["KeyQ", "KeyR", "KeyF"].forEach((c, i) => { out.skills[i] ||= t(c); });
    this.tapped.clear();
  }
  dispose() { this.off.abort(); }
}
