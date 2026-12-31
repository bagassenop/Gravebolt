import * as THREE from "three";

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; life: number; max: number; spin: number }
interface Streak { a: THREE.Vector3; b: THREE.Vector3; w: number; life: number; max: number; color: THREE.Color }
interface Ring { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; from: number; to: number; life: number; max: number; alpha: number; busy: boolean; steady: boolean; foe: boolean }
interface Floater { x: number; y: number; z: number; text: string; color: string; size: number; life: number; max: number; dx: number }

const BITS = 500, STREAKS = 260;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), C = new THREE.Color();

/** Short-lived visuals. Everything is pooled, so a big chain reaction allocates almost nothing. */
export class Fx {
  shake = 0;
  private bits: Bit[] = [];
  private streaks: Streak[] = [];
  private rings: Ring[] = [];
  readonly floaters: Floater[] = [];
  private bitMesh: THREE.InstancedMesh;
  private streakMesh: THREE.InstancedMesh;
  private flash = new THREE.PointLight(0xffa550, 0, 14, 1.5);
  private ringGeo = new THREE.RingGeometry(0.86, 1, 56).rotateX(-Math.PI / 2);
  private discGeo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);

  constructor(private scene: THREE.Scene) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.bitMesh = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), BITS);
    this.streakMesh = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), STREAKS);
    for (const m of [this.bitMesh, this.streakMesh]) {
      m.frustumCulled = false;
      m.setColorAt(0, C.setHex(0xffffff));
      m.count = 0;
      scene.add(m);
    }
    scene.add(this.flash);
  }

  burst(x: number, y: number, z: number, color: number, n: number, power = 5, size = 0.16) {
    for (let i = 0; i < n; i++) {
      if (this.bits.length >= BITS) return;
      const a = Math.random() * Math.PI * 2, p = power * (0.35 + Math.random() * 0.65);
      const max = 0.45 + Math.random() * 0.45;
      this.bits.push({ x, y, z, vx: Math.cos(a) * p, vy: 2 + Math.random() * p, vz: Math.sin(a) * p, s: size * (0.5 + Math.random()), life: max, max, spin: Math.random() * 9 });
      this.bitMesh.setColorAt(this.bits.length - 1, C.setHex(color));
      (this.bits[this.bits.length - 1] as Bit & { c?: number }).c = color;
    }
  }
  streak(a: THREE.Vector3, b: THREE.Vector3, color: number, w = 0.08, life = 0.12) {
    if (this.streaks.length < STREAKS) this.streaks.push({ a: a.clone(), b: b.clone(), w, life, max: life, color: new THREE.Color(color) });
  }
  lightning(a: THREE.Vector3, b: THREE.Vector3) {
    let p = a.clone();
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const q = a.clone().lerp(b, i / steps);
      if (i < steps) q.add(V.set((Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.1));
      this.streak(p, q, 0x9fe4ff, 0.13, 0.2);
      p = q;
    }
  }
  private ring(geo: THREE.BufferGeometry, x: number, z: number, from: number, to: number, color: number, life: number, alpha: number) {
    let r = this.rings.find((k) => !k.busy);
    if (!r) {
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      this.scene.add(mesh);
      r = { mesh, from, to, life, max: life, alpha, busy: true, steady: false, foe: false };
      this.rings.push(r);
    }
    r.mesh.geometry = geo;
    r.mesh.material.color.setHex(color);
    r.mesh.position.set(x, 0.12 + Math.random() * 0.02, z);
    r.mesh.rotation.y = 0;
    r.mesh.visible = true;
    Object.assign(r, { from, to, life, max: life, alpha, busy: true, steady: life > 0.45, foe: false });
    return r;
  }
  shock(x: number, z: number, radius: number, color: number, life = 0.35) { this.ring(this.ringGeo, x, z, 0.3, radius, color, life, 0.9); }
  /** A warning on the floor that fills up over `life` seconds, then the blow lands. */
  warn(x: number, z: number, radius: number, life: number) {
    const edge = this.ring(this.ringGeo, x, z, radius, radius, 0xff4a2e, life, 0.75);
    const fill = this.ring(this.discGeo, x, z, 0.05, radius, 0xff4a2e, life, 0.34);
    edge.steady = fill.steady = edge.foe = fill.foe = true;
    return () => { edge.life = fill.life = 0; };
  }
  /** Ground that stays dangerous, or helpful, for `life` seconds. */
  area(x: number, z: number, radius: number, color: number, life: number) {
    const edge = this.ring(this.ringGeo, x, z, radius, radius, color, life, 0.6);
    const fill = this.ring(this.discGeo, x, z, radius, radius, color, life, 0.2);
    edge.steady = fill.steady = true;
  }
  private arcs = new Map<number, THREE.BufferGeometry>();
  /** The sweep of a blade, `arc` radians wide, centred on `angle`. */
  slash(x: number, z: number, angle: number, radius: number, arc: number, color: number) {
    const key = Math.round(arc * 20);
    let geo = this.arcs.get(key);
    if (!geo) this.arcs.set(key, (geo = new THREE.RingGeometry(0.38, 1, 40, 1, -arc / 2, arc).rotateX(-Math.PI / 2)));
    const r = this.ring(geo, x, z, radius * 0.75, radius, color, 0.2, 0.6);
    r.mesh.position.y = 0.9;
    r.mesh.rotation.y = angle - Math.PI / 2;
  }
  boom(x: number, z: number, radius: number, color = 0xffa23a, shake = 0.22) {
    this.ring(this.discGeo, x, z, radius * 0.4, radius, color, 0.2, 0.55);
    this.shock(x, z, radius * 1.1, color, 0.32);
    this.burst(x, 0.8, z, color, 14, 7, 0.2);
    this.burst(x, 0.8, z, 0x4a4039, 8, 5, 0.26);
    this.flash.color.setHex(color);
    this.flash.position.set(x, 2.2, z);
    this.flash.intensity = 130;
    this.shake = Math.min(1, this.shake + shake);
  }
  say(x: number, y: number, z: number, text: string, color: string, size = 20) {
    if (this.floaters.length > 60) this.floaters.shift();
    this.floaters.push({ x, y, z, text, color, size, life: 0.7, max: 0.7, dx: (Math.random() - 0.5) * 1.6 });
  }

  clear() {
    this.bits.length = this.streaks.length = this.floaters.length = 0;
    for (const r of this.rings) r.life = 0;
  }

  /** Warnings run on the skeletons' clock, which Stopped Clock slows down. */
  update(dt: number, foeDt = dt) {
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.flash.intensity = THREE.MathUtils.damp(this.flash.intensity, 0, 11, dt);

    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]!;
      b.life -= dt;
      if (b.life <= 0) { this.bits[i] = this.bits[this.bits.length - 1]!; this.bits.pop(); continue; }
      b.vy -= 20 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < 0.1) { b.y = 0.1; b.vy *= -0.4; b.vx *= 0.6; b.vz *= 0.6; }
    }
    this.bits.forEach((b, i) => {
      Q.setFromAxisAngle(V.set(0.6, 0.6, 0.52), b.spin + b.life * 9);
      M.compose(V.set(b.x, b.y, b.z), Q, S.setScalar(b.s * Math.min(1, (b.life / b.max) * 2)));
      this.bitMesh.setMatrixAt(i, M);
      this.bitMesh.setColorAt(i, C.setHex((b as Bit & { c: number }).c));
    });
    this.bitMesh.count = this.bits.length;
    this.bitMesh.instanceMatrix.needsUpdate = true;
    this.bitMesh.instanceColor!.needsUpdate = true;

    for (let i = this.streaks.length - 1; i >= 0; i--) if ((this.streaks[i]!.life -= dt) <= 0) this.streaks.splice(i, 1);
    this.streaks.forEach((s, i) => {
      const f = s.life / s.max;
      V.copy(s.b).sub(s.a);
      const len = V.length() || 0.001;
      Q.setFromUnitVectors(Z, V.divideScalar(len));
      M.compose(V.copy(s.a).lerp(s.b, 0.5), Q, S.set(s.w * f, s.w * f, len));
      this.streakMesh.setMatrixAt(i, M);
      this.streakMesh.setColorAt(i, C.copy(s.color).multiplyScalar(f));
    });
    this.streakMesh.count = this.streaks.length;
    this.streakMesh.instanceMatrix.needsUpdate = true;
    this.streakMesh.instanceColor!.needsUpdate = true;

    for (const r of this.rings) {
      if (!r.busy) continue;
      r.life -= r.foe ? foeDt : dt;
      if (r.life <= 0) { r.busy = false; r.mesh.visible = false; continue; }
      const f = 1 - r.life / r.max;
      r.mesh.scale.setScalar(r.from + (r.to - r.from) * (r.steady ? f : 1 - (1 - f) ** 3));
      r.mesh.material.opacity = r.steady ? r.alpha : r.alpha * (1 - f);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i]!;
      if ((f.life -= dt) <= 0) this.floaters.splice(i, 1);
      else { f.y += dt * 2.2; f.x += f.dx * dt; }
    }
  }
}
