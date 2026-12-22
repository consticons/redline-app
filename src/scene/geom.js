// Geometry collector. Every part is written into one big buffer with a role
// (material slot) and an equipment id, so a whole plant draws in two calls.
import * as THREE from 'three';

export const ROLES = ['body', 'base', 'steel', 'dark', 'main', 'aux', 'led', 'glass'];
const R = Object.fromEntries(ROLES.map((r, i) => [r, i]));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const E = new THREE.Euler(), Q = new THREE.Quaternion(), ONE = V(1, 1, 1);
export const mat = (x, y, z, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), Q.clone().setFromEuler(E.set(rx, ry, rz)), ONE);
const seg = (l, s = 0.55) => Math.max(1, Math.min(24, Math.round(Math.abs(l) / s)));

export class Geo {
  constructor() { this.pos = []; this.nor = []; this.role = []; this.eid = []; this.spin = []; this.id = 0; this.frame = new THREE.Matrix4(); this.spinner = null; }
  at(id, x, z, rot = 0, y = 0) { this.id = id; this.frame = mat(x, y, z, 0, (rot * Math.PI) / 180, 0); return this; }
  add(role, g, m) {
    if (g.index) g = g.toNonIndexed();
    const M = m ? new THREE.Matrix4().multiplyMatrices(this.frame, m) : this.frame;
    g.applyMatrix4(M);
    const p = g.attributes.position.array, n = g.attributes.normal.array, c = p.length / 3;
    for (let i = 0; i < p.length; i++) { this.pos.push(p[i]); this.nor.push(n[i]); }
    let s = [0, 0, 0, 0];
    if (this.spinner) { const v = V(...this.spinner.c).applyMatrix4(this.frame); const ax = V(...this.spinner.axis).transformDirection(this.frame); s = [v.x, v.y, v.z, Math.abs(ax.y) > 0.5 ? 1 : Math.abs(ax.x) > 0.5 ? 2 : 3]; }
    for (let i = 0; i < c; i++) { this.role.push(R[role]); this.eid.push(this.id); this.spin.push(s[0], s[1], s[2], s[3]); }
  }
  box(r, x, y, z, w, h, d, ry = 0) { this.add(r, new THREE.BoxGeometry(w, h, d, seg(w), seg(h), seg(d)), mat(x, y, z, 0, ry, 0)); }
  cy(r, x, y, z, R0, h, n = 40, R1) { this.add(r, new THREE.CylinderGeometry(R1 ?? R0, R0, h, n, seg(h)), mat(x, y, z)); }
  cx(r, x, y, z, R0, l, n = 40, R1) { this.add(r, new THREE.CylinderGeometry(R0, R1 ?? R0, l, n, seg(l)), mat(x, y, z, 0, 0, Math.PI / 2)); }
  cz(r, x, y, z, R0, l, n = 40) { this.add(r, new THREE.CylinderGeometry(R0, R0, l, n, seg(l)), mat(x, y, z, Math.PI / 2, 0, 0)); }
  tor(r, x, y, z, R0, t, axis = 'y', n = 48, k = 10) { this.add(r, new THREE.TorusGeometry(R0, t, k, n), axis === 'y' ? mat(x, y, z, Math.PI / 2) : axis === 'x' ? mat(x, y, z, 0, Math.PI / 2, 0) : mat(x, y, z)); }
  dome(r, x, y, z, R0, k = 0.36, dir = 'y') {
    const g = new THREE.SphereGeometry(R0, 48, 14, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, k, 1); g.computeVertexNormals();
    const o = { y: [0, 0, 0], '-y': [Math.PI, 0, 0], x: [0, 0, -Math.PI / 2], '-x': [0, 0, Math.PI / 2], z: [Math.PI / 2, 0, 0] }[dir];
    this.add(r, g, mat(x, y, z, ...o));
  }
  // round nozzle stub with a flange pair, pointing along an axis
  nozzle(x, y, z, d, R0 = 0.17, l = 0.2) {
    const s = d[0] === '-' ? -1 : 1, a = d[d.length - 1];
    const f = a === 'x' ? 'cx' : a === 'y' ? 'cy' : 'cz'; const o = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[a];
    const p = (t) => [x + o[0] * s * t, y + o[1] * s * t, z + o[2] * s * t];
    this[f]('steel', ...p(-l / 2), R0 * 1.02, l, 24); this[f]('steel', ...p(-0.04), R0 * 1.65, 0.07, 28);
  }
  spinning(c, axis, fn) { this.spinner = { c, axis }; fn(); this.spinner = null; }
  ladder(x, z, y0, y1, face = 'z') {
    for (const s of [-0.2, 0.2]) face === 'z' ? this.box('steel', x + s, (y0 + y1) / 2, z, 0.04, y1 - y0, 0.04) : this.box('steel', x, (y0 + y1) / 2, z + s, 0.04, y1 - y0, 0.04);
    for (let y = y0 + 0.15; y < y1; y += 0.3) face === 'z' ? this.box('steel', x, y, z, 0.4, 0.028, 0.028) : this.box('steel', x, y, z, 0.028, 0.028, 0.4);
  }
  rail(x0, z0, x1, z1, y) {
    const w = x1 - x0, d = z1 - z0, L = Math.hypot(w, d), n = Math.max(1, Math.round(L / 1.1)), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, al = Math.abs(w) > Math.abs(d);
    for (const h of [1.05, 0.55]) this.box('steel', cx, y + h, cz, al ? Math.abs(w) + 0.04 : 0.04, 0.04, al ? 0.04 : Math.abs(d) + 0.04);
    for (let i = 0; i <= n; i++) this.box('steel', x0 + (w * i) / n, y + 0.52, z0 + (d * i) / n, 0.04, 1.05, 0.04);
  }
  ringRail(x, z, r0, y) { for (const h of [1.05, 0.55]) this.tor('steel', x, y + h, z, r0, 0.022, 'y', 64, 6); for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832; this.box('steel', x + Math.cos(a) * r0, y + 0.52, z + Math.sin(a) * r0, 0.035, 1.05, 0.035); } }
}

Geo.prototype.Box = THREE.BoxGeometry; Geo.prototype.Ring = THREE.RingGeometry; Geo.prototype.mat = mat;
