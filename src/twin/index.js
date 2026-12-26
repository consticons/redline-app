// The plant in 3D. Knows nothing about screens, results or files:
//
//   const twin = new Twin(element)                   fills the element
//   await twin.show(plant, places, { pictures })     places: from prepare() in prepare.js
//   twin.states({ id: 'stopped' })                   runs, reduced, stopped, failed. Red spreads through the pipes
//   twin.focus(id) / twin.home()                     moves the camera
//   twin.fold(1)                                     1 = flat as the drawing, 0 = the plant
//   twin.guesses(true)                               marks every machine whose size is estimated
//   twin.hide(ids)                                   parts that are not there yet
//   twin.inset({ right: 360 })                       what panels cover, in pixels
//   twin.on('pick' | 'hover' | 'view', fn)           pick and hover give an id or null
//   twin.at(id)                                      where it is on screen, { x, y, seen }
//   twin.close()
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { shared, materials, ground, contact, paint, sheet as paperOf, full, NIGHT, WIDE, ROWS } from './look.js';
import { atlas, drawSheet } from './paper.js';
import { mesh } from './mesh.js';
import { kindOf } from './network.js';

const CALM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches;
const HOME = { az: -32, pol: 57 }, LENS = 26, SPREAD = 2.6; // degrees, and the seconds a change may take to run through the plant
const RED = { failed: 1, stopped: 1, reduced: 0.35 }, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t);

export class Twin {
  constructor(host, { quality } = {}) {
    this.host = host; this.canvas = document.createElement('canvas'); this.canvas.className = 'twin'; this.canvas.setAttribute('role', 'img'); this.canvas.setAttribute('aria-label', 'The plant in 3D'); Object.assign(this.canvas.style, { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', touchAction: 'none' });
    this.tags = document.createElement('div'); this.tags.className = 'twin-tags'; this.tags.setAttribute('aria-hidden', 'true'); Object.assign(this.tags.style, { position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }); host.append(this.canvas, this.tags);
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' })); r.autoClear = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(LENS, 1, 1, 2000); this.night = new THREE.Color(NIGHT); this.white = new THREE.Color('#fff'); this.back = this.night.clone();
    const pm = new THREE.PMREMGenerator(r); this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    this.key = new THREE.DirectionalLight('#ffffff', 2.35); this.key.castShadow = true; this.key.shadow.mapSize.set(4096, 4096); this.key.shadow.bias = -0.0006; this.rim = new THREE.DirectionalLight('#5f86ff', 2.4); this.scene.add(this.key, this.key.target, this.rim, this.rim.target, new THREE.HemisphereLight('#c8d5ff', '#0c1a4c', 0.85));
    this.u = shared(); this.solid = materials(this.u, this.env, false); this.pipe = materials(this.u, this.env, true); this.ground = ground(this.u); this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.ground.material); this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; this.scene.add(this.floor);
    this.model = new THREE.Group(); this.scene.add(this.model); this.glowing();
    const c = (this.controls = new OrbitControls(this.cam, this.canvas)); Object.assign(c, { enableDamping: !CALM, dampingFactor: 0.12, rotateSpeed: 0.6, zoomSpeed: 0.9, zoomToCursor: true, maxPolarAngle: 1.5, screenSpacePanning: false }); c.addEventListener('start', () => { this.flight = null; this.touched = true; });
    this.heard = { pick: [], hover: [], view: [] }; this.insets = { left: 0, right: 0, top: 0, bottom: 0 }; this.folded = this.foldTo = 0; this.guessTo = 0; this.time = 0; this.quality = quality ?? 2; this.fixed = quality !== undefined; this.pace = 0; this.frames = 0; this.watch();
    this.sizes = new ResizeObserver(() => this.resize()); this.sizes.observe(host); this.resize(); this.last = performance.now(); this.loop = this.loop.bind(this); this.raf = requestAnimationFrame(this.loop);
  }
  on(name, fn) { this.heard[name].push(fn); return () => { this.heard[name] = this.heard[name].filter((f) => f !== fn); }; }
  say(name, value) { for (const f of this.heard[name]) f(value); }
  glowing() {
    const lin = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }; this.g0 = new THREE.WebGLRenderTarget(4, 4, lin); this.g1 = new THREE.WebGLRenderTarget(4, 4, { ...lin, depthBuffer: false }); this.g2 = new THREE.WebGLRenderTarget(4, 4, { ...lin, depthBuffer: false }); this.eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.blur = full({ t: { value: null }, d: { value: new THREE.Vector2() } }, 'varying vec2 u; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=vec3(0.); float w=0.; for(int i=-7;i<=7;i++){ float g=exp(-float(i*i)/20.); c+=texture2D(t,u+d*float(i)).rgb*g; w+=g; } gl_FragColor=vec4(c/w,1.); }');
    this.bloom = full({ t: { value: null }, k: { value: 0.7 } }, 'varying vec2 u; uniform sampler2D t; uniform float k; void main(){ gl_FragColor=vec4(pow(texture2D(t,u).rgb*k,vec3(.65))*.7,1.); }', { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor });
  }

  // --- a plant comes and goes ---------------------------------------------------
  async show(plant, places, { pictures } = {}) {
    this.empty(); this.plant = plant; this.places = places; const m = (this.data = places.mesh || mesh(plant, places)), n = m.elements.length;
    this.ids = new Map(m.elements.map((e, i) => [e?.id, i])); this.ids.delete(undefined); this.ids.delete(null); this.byItem = new Map(plant.items.map((i) => [i.id, i]));
    this.state = new Float32Array(WIDE * Math.ceil(n / WIDE) * ROWS * 4); this.texture = new THREE.DataTexture(this.state, WIDE, Math.ceil(n / WIDE) * ROWS, THREE.RGBAFormat, THREE.FloatType); this.u.uState.value = this.texture;
    this.now = m.elements.map((e) => e && { red: 0, to: 0, at: 0, from: 0, flow: 1, dim: 0, pick: 0, shown: 1 }); this.clock = 0; this.moving = false; this.what = {};
    m.elements.forEach((e, i) => { if (!e) return; this.put(i, 1, [...e.at, ...e.to]); this.put(i, 2, e.kind === 'pipe' ? [e.len, 0, 1e6, 1] : [e.kind === 'steel' ? -1 : e.shrink, e.guess, 0, 0]); this.put(i, 0, [0, 0, 0, 1]); });
    const geometry = (p) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.normal, 4, true)); g.setAttribute('aInfo', new THREE.BufferAttribute(p.info, 4)); g.setAttribute('aId', new THREE.BufferAttribute(p.id, 1)); if (p.more) { g.setAttribute('aMore', new THREE.BufferAttribute(p.more, 2)); g.setAttribute('aSheet', new THREE.BufferAttribute(p.sheet, 2)); } g.setIndex(new THREE.BufferAttribute(p.index, 1)); g.computeBoundingSphere(); return g; };
    this.meshes = [...m.parts.map((p) => [p, this.solid]), ...(m.pipes.index.length ? [[m.pipes, this.pipe]] : [])].map(([p, look]) => { const o = new THREE.Mesh(geometry(p), look.lit); o.look = look; o.small = !!p.small; o.castShadow = !p.small; o.receiveShadow = true; o.customDepthMaterial = look.depth; o.frustumCulled = look === this.solid; this.model.add(o); return o; });
    const { min, max } = places.bounds, mid = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2], reach = Math.hypot(max[0] - min[0], max[2] - min[2]) / 2 + 6; this.mid = mid; this.reach = reach;
    this.u.uLeft.value = min[0]; this.u.uSpan.value = Math.max(1, max[0] - min[0]); this.floor.scale.set(reach * 8, reach * 8, 1); this.floor.position.set(mid[0], 0, mid[1]); this.ground.uniforms.uMid.value.set(...mid); this.ground.uniforms.uReach.value = Math.max(28, reach * 1.7);
    this.light(min, max); this.words(plant, places); await this.sheets(plant, m.sheets, pictures);
    this.controls.minDistance = 4; this.controls.maxDistance = reach * 9; this.home(true); this.renderer.shadowMap.needsUpdate = true; this.redraw();
  }
  empty() {
    for (const o of this.meshes || []) o.geometry.dispose(); for (const o of this.extra || []) { o.geometry.dispose(); o.material.uniforms?.map?.value?.dispose(); o.material.dispose(); } this.texture?.dispose(); this.model.clear(); this.meshes = []; this.extra = []; this.paperM = []; this.tags.replaceChildren(); this.pool = new Map(); this.plant = null; this.picked = this.hovered = null; this.hidden = new Set(); this.flight = null; this.fading = [];
  }
  put(i, row, v) { const o = (Math.floor(i / WIDE) * ROWS + row) * WIDE * 4 + (i % WIDE) * 4; for (let k = 0; k < 4; k++) this.state[o + k] = v[k]; }
  light(min, max) { // the sun reaches exactly around the plant, that keeps its shadows sharp
    const [x, z] = this.mid, R = this.reach, dir = new THREE.Vector3(-0.42, 0.78, 0.47).normalize(), s = this.key.shadow.camera; this.key.target.position.set(x, 0, z); this.key.position.copy(dir).multiplyScalar(R * 2 + max[1]).add(this.key.target.position); this.rim.target.position.set(x, 0, z); this.rim.position.set(x + 20, 9, z - 22);
    this.key.updateMatrixWorld(); this.key.target.updateMatrixWorld(); s.position.copy(this.key.position); s.lookAt(this.key.target.position); s.updateMatrixWorld(); const inv = s.matrixWorldInverse, v = new THREE.Vector3(); let a = [9e9, 9e9], b = [-9e9, -9e9];
    for (let i = 0; i < 8; i++) { v.set(i & 1 ? max[0] : min[0], i & 2 ? max[1] : 0, i & 4 ? max[2] : min[2]).applyMatrix4(inv); a = [Math.min(a[0], v.x), Math.min(a[1], v.y)]; b = [Math.max(b[0], v.x), Math.max(b[1], v.y)]; }
    Object.assign(s, { left: a[0] - 3, right: b[0] + 3, bottom: a[1] - 3, top: b[1] + 3, near: 1, far: R * 4 + max[1] * 2 }); s.updateProjectionMatrix(); this.key.shadow.normalBias = ((b[0] - a[0]) / 4096) * 1.4;
  }
  // Names on the ground in front of every machine, names of the sheets, shadows under the machines.
  words(plant, places) {
    const list = [], add = (text, x, z, high, soft, more) => { if (text) list.push({ text: String(text).slice(0, 60), x, z, high, soft, px: high > 1 ? 64 : 44, ...more }); }, m = this.data.elements;
    for (const [id, L] of Object.entries(places.items)) { const i = this.byItem.get(id); if (!L.size || !i) continue; const z = L.at[2] + L.foot.l / 2 + 0.45, h = clamp(L.foot.w * 0.2, 0.34, 0.8); add(i.tag || i.name || 'No tag', L.at[0], z + h / 2, h, 0.95, { weight: 700, most: L.foot.w + 1.6 }); add(L.text, L.at[0], z + h * 1.1 + h * 0.3, h * 0.55, 0.62, { most: L.foot.w + 1.8 }); }
    const sheets = new Map(plant.sheets.map((s) => [s.id, s])), big = clamp(this.reach * 0.022, 0.9, 3.2);
    if (places.zones.length > 1 || plant.sheets.length > 1) for (const z of places.zones) { const s = sheets.get(z.sheet); add([z.area, s?.title, s?.number].filter(Boolean).join('  ·  '), z.x0, z.z1 + big * 0.9, big, 0.8, { left: true, weight: 700 }); }
    for (const [id, L] of Object.entries(places.items)) { const i = this.byItem.get(id); if (!L.end || !i?.label || kindOf(i) !== 'connector') continue; if (Math.abs(L.at[0] - places.bounds.min[0]) < 1 || Math.abs(L.at[0] - places.bounds.max[0]) < 1) this.signs = (this.signs || []).concat(id); }
    if (list.length) {
      const { canvas, spots } = atlas(list, Math.min(4096, this.renderer.capabilities.maxTextureSize)), t = new THREE.CanvasTexture(canvas), n = list.length, pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), soft = new Float32Array(n * 4), index = [];
      list.forEach((w, i) => { const s = spots[i]; let h = w.high, wide = h * s.ratio; if (w.most && wide > w.most) { h *= w.most / wide; wide = w.most; } const x0 = w.left ? w.x : w.x - wide / 2, z0 = w.z - h / 2; pos.set([x0, 0.02, z0, x0 + wide, 0.02, z0, x0 + wide, 0.02, z0 + h, x0, 0.02, z0 + h], i * 12); uv.set([s.u0, s.v1, s.u1, s.v1, s.u1, s.v0, s.u0, s.v0], i * 8); soft.fill(w.soft, i * 4, i * 4 + 4); index.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2); });
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aSoft', new THREE.BufferAttribute(soft, 1)); g.setIndex(index); this.extraMesh(g, paint(t), 3);
    }
    const spots = m.filter((e) => e?.kind === 'machine'), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]); g.setAttribute('aRect', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap((e) => [e.at[0], e.at[1], (e.box[3] - e.box[0]) / 2, (e.box[5] - e.box[2]) / 2])), 4)); g.instanceCount = spots.length; this.extraMesh(g, contact(), 2);
  }
  extraMesh(g, material, order) { const o = new THREE.Mesh(g, material); o.frustumCulled = false; o.renderOrder = order; this.model.add(o); this.extra.push(o); return o; }
  async sheets(plant, places, pictures) {
    const most = Math.min(this.renderer.capabilities.maxTextureSize, plant.sheets.length > 4 ? 2048 : 4096); let i = 0;
    for (const s of plant.sheets) {
      const p = places[s.id], given = pictures instanceof Map ? pictures.get(s.id) : pictures?.[s.id]; if (!p) continue;
      const g = new THREE.PlaneGeometry(p.w, p.h); g.rotateX(-Math.PI / 2); g.translate(p.x + p.w / 2, 0.03 + i++ * 0.0001, p.z + p.h / 2); const o = this.extraMesh(g, paperOf(null), 4); o.visible = false; this.paperM.push(o);
      o.fill = async () => { o.fill = null; let source; try { source = given ? await createImageBitmap(given, { imageOrientation: 'flipY' }) : drawSheet(plant, s, Math.min(most, 3200)); } catch { source = drawSheet(plant, s, Math.min(most, 3200)); } if (!this.paperM.includes(o)) return; const t = new THREE.CanvasTexture(source); t.flipY = !('close' in source); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; o.material.uniforms.map.value = t; this.redraw(); }; // only when somebody folds the plant
    }
  }

  // --- what the plant does ------------------------------------------------------
  // Parts that are not named run. Pipes need not be named: one between two parts that stand still stands still.
  states(map = {}) {
    if (!this.plant) return; const now = this.now, m = this.data.elements, get = (id) => map[id] || 'runs', still = (id) => /^(stopped|failed)$/.test(get(id));
    const want = new Map(); for (const [id, i] of this.ids) want.set(i, map[id] ? RED[map[id]] || 0 : 0);
    const quiet = new Map(this.plant.items.map((i) => [i.id, still(i.id)])), end = (id) => /^(connector|junction|fitting)/.test(kindOf(this.byItem.get(id))) && map[id] === undefined;
    const ends = new Map(); for (const p of this.plant.pipes) for (const E of [p.from.item, p.to.item]) (ends.get(E) || ends.set(E, []).get(E)).push(p);
    const pipeStill = new Map(this.plant.pipes.filter((p) => map[p.id]).map((p) => [p.id, still(p.id)]));
    for (let changed = true, n = 0; changed && n < 400; n++) { // through valves and branches nobody named
      changed = false; for (const p of this.plant.pipes) { if (pipeStill.has(p.id)) continue; const [a, b] = [p.from.item, p.to.item]; if ((quiet.get(a) && (quiet.get(b) || end(b))) || (quiet.get(b) && end(a))) { pipeStill.set(p.id, true); changed = true; } }
      for (const [id, list] of ends) if (!quiet.get(id) && end(id) && list.every((p) => pipeStill.get(p.id))) { quiet.set(id, true); changed = true; }
    }
    for (const p of this.plant.pipes) if (this.ids.has(p.id) && !map[p.id]) want.set(this.ids.get(p.id), pipeStill.get(p.id) ? 1 : 0);

    // The change starts where a part failed or started again and runs along the pipes.
    const changes = [...want].filter(([i, r]) => Math.abs(r - now[i].to) > 0.01).map(([i]) => i), changing = new Set(changes); if (!changes.length) { this.what = map; return; }
    const cause = (id) => this.what[id] === 'failed' !== (map[id] === 'failed'), time = new Map(), side = new Map(), heap = []; const seeds = changes.filter((i) => m[i].kind !== 'pipe' && cause(m[i].id));
    for (const i of seeds.length ? seeds : changes.filter((i) => m[i].kind !== 'pipe').slice(0, 1)) heap.push([0, m[i].id]);
    while (heap.length) {
      heap.sort((a, b) => a[0] - b[0]); const [t, id] = heap.shift(); if (time.has(id)) continue; time.set(id, t);
      for (const p of ends.get(id) || []) { const i = this.ids.get(p.id); if (i === undefined || !changing.has(i)) continue; const first = p.from.item === id, L = m[i].len; if (!side.has(i)) side.set(i, { t, from: first ? 0 : 1 }); heap.push([t + L, first ? p.to.item : p.from.item]); }
    }
    const far = Math.max(1, ...time.values()), speed = Math.max(9, far / SPREAD); let last = 0; this.speed = speed;
    for (const i of changes) {
      const e = m[i], s = now[i], red = want.get(i); s.old = s.red; s.to = red;
      if (e.kind === 'pipe') { const w = side.get(i); s.at = this.clock + (w ? w.t : far) / speed; s.from = w ? w.from : 0; } else s.at = this.clock + (time.get(e.id) ?? far) / speed;
      last = Math.max(last, s.at + (e.len || 0) / speed);
    }
    this.until = last + 0.6; this.moving = true; this.what = map; if (CALM) this.clock = this.until;
  }
  hide(ids) { this.hidden = new Set(ids); for (const [id, i] of this.ids) this.now[i].shown = this.hidden.has(id) ? 0 : 1; this.moving = true; this.until = Math.max(this.until || 0, this.clock + 0.1); this.renderer.shadowMap.needsUpdate = true; }
  dim(ids) { const list = ids && new Set(ids); for (const [id, i] of this.ids) this.now[i].dim = list && !list.has(id) ? 1 : 0; this.moving = true; this.until = Math.max(this.until || 0, this.clock + 0.1); } // everything but these steps back
  step(dt) {
    this.clock += dt; const m = this.data.elements;
    for (let i = 1; i < m.length; i++) {
      const s = this.now[i], e = m[i]; const near = e.id && (e.id === this.picked ? 1 : e.id === this.hovered ? 0.7 : 0) || 0; s.pick += (near - s.pick) * Math.min(1, dt * 14);
      if (e.kind === 'pipe') { const reach = (this.clock - s.at) * this.speed; if (s.to !== s.red) { if (reach > e.len + 2) s.red = s.to; } const run = s.to !== s.red; this.put(i, 0, [s.to, s.dim, s.pick, s.shown]); this.put(i, 2, [e.len, s.from, run ? Math.max(0, reach) : 1e6, s.to > 0.9 ? 0 : 1]); }
      else { if (this.clock > s.at && s.red !== s.to) s.red = s.to; s.show = (s.show ?? 0) + (s.red - (s.show ?? 0)) * Math.min(1, dt * 9); if (Math.abs(s.red - s.show) < 0.004) s.show = s.red; this.put(i, 0, [s.show, s.dim, s.pick, s.shown]); }
    }
    this.texture.needsUpdate = true;
    if (this.clock > (this.until || 0) && this.now.every((s, i) => !s || Math.abs(s.pick - ((m[i].id === this.picked && 1) || (m[i].id === this.hovered && 0.7) || 0)) < 0.01)) this.moving = false;
  }

  // --- looking around -------------------------------------------------------------
  inset(sides) { Object.assign(this.insets, sides); this.resize(); if (!this.touched) this.home(true); }
  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; const dpr = Math.min(devicePixelRatio || 1, [1, 1.25, 2][this.quality]), changed = this.w !== w || this.h !== h; this.w = w; this.h = h; this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    const [W, H] = [Math.ceil((w * dpr) / 4), Math.ceil((h * dpr) / 4)]; this.g0.setSize(W, H); this.g1.setSize(W, H); this.g2.setSize(W, H); this.dpr = dpr; const { left, right, top, bottom } = this.insets; this.cam.aspect = w / h; this.cam.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h); this.cam.updateProjectionMatrix(); this.u.uPixel.value = (Math.tan((LENS * Math.PI) / 360) / h) * 1.05; // half of about two pixels
    if (changed && this.plant && !this.touched) this.home(true); this.redraw();
  }
  // The camera place from which a box, or a list of points, just fits into the free part of the view.
  frame(lo, hi, az, pol, exact) {
    const a = (az * Math.PI) / 180, p = Math.max(0.001, (pol * Math.PI) / 180), dir = [Math.sin(p) * Math.sin(a), Math.cos(p), Math.sin(p) * Math.cos(a)], right = [Math.cos(a), 0, -Math.sin(a)], up = [-Math.cos(p) * Math.sin(a), Math.sin(p), -Math.cos(p) * Math.cos(a)], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const { left, right: rr, top, bottom } = this.insets, tan = Math.tan((LENS * Math.PI) / 360), ty = tan * clamp((this.h - top - bottom) / this.h, 0.2, 1) * 0.92, tx = tan * (this.w / this.h) * clamp((this.w - left - rr) / this.w, 0.2, 1) * 0.94;
    const corners = (a, b) => Array.from({ length: 8 }, (_, i) => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]), pts = exact || corners(lo, hi), q = pts.map((v) => [dot(v, right), dot(v, up), dot(v, dir)]); let cx = 0, cy = 0, d = 0;
    for (let n = 0; n < 6; n++) { // left, right, top and bottom touch the frame at the same distance
      const need = q.map(([x, y, z]) => [z + Math.abs(x - cx) / tx, z + Math.abs(y - cy) / ty]); d = Math.max(...need.flat());
      const side = (k, t) => { const s = q.map((v) => v[k] / ((d - v[2]) * t)), a = Math.min(...q.map((v) => (v[k] - (k ? cy : cx)) / ((d - v[2]) * t))), b = Math.max(...q.map((v) => (v[k] - (k ? cy : cx)) / ((d - v[2]) * t))); return s.length ? (a + b) / 2 : 0; };
      const mid = d - q.reduce((s, v) => s + v[2], 0) / q.length; cx += side(0, tx) * mid * tx; cy += side(1, ty) * mid * ty;
    }
    const eye = [0, 1, 2].map((k) => right[k] * cx + up[k] * cy + dir[k] * d), away = Math.max(2, (eye[1] - Math.min(2, hi[1] * 0.3)) / Math.max(0.05, dir[1])); return { eye, target: eye.map((v, k) => v - dir[k] * away) };
  }
  fly(to, now) { const c = this.controls; if (now || CALM) { this.cam.position.set(...to.eye); c.target.set(...to.target); this.flight = null; c.update(); this.redraw(); return; } this.flight = { t: 0, from: { eye: this.cam.position.toArray(), target: c.target.toArray() }, to }; }
  home(now) {
    if (!this.places) return; this.touched = false; const { min, max } = this.places.bounds;
    if (this.foldTo > 0.5) { const s = Object.values(this.data.sheets), lo = [Math.min(...s.map((p) => p.x)), 0, Math.min(...s.map((p) => p.z))], hi = [Math.max(...s.map((p) => p.x + p.w)), 0.1, Math.max(...s.map((p) => p.z + p.h))]; this.fly(this.frame(lo, hi, 0, 0.1), now); return; }
    const pts = this.data.elements.flatMap((e) => (e?.kind === 'machine' ? [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [e.box[i & 1 ? 3 : 0], i & 2 ? e.box[4] : 0, e.box[i & 4 ? 5 : 2] + (i & 4 && !(i & 2) ? 1.5 : 0)]) : e?.kind === 'pipe' ? e.path : [])); // not the bounds: a plant is rarely a full rectangle
    this.fly(this.frame([min[0], 0, min[2]], max, HOME.az, HOME.pol, pts.length ? pts : null), now);
  }
  focus(id) {
    const i = this.ids?.get(id); if (i === undefined) { this.pick(null); return; } this.pick(id); const e = this.data.elements[i]; if (!e.box) return; this.touched = true;
    if (this.foldTo > 0.5) { const [x, z] = e.kind === 'pipe' ? e.at : e.to, r = this.reach * 0.25; this.fly(this.frame([x - r, 0, z - r * 0.6], [x + r, 0.1, z + r * 0.6], 0, 0.1)); return; }
    const pad = clamp((e.box[4] - e.box[1]) * 0.4, 3, 9), off = this.cam.position.clone().sub(this.controls.target), az = (Math.atan2(off.x, off.z) * 180) / Math.PI, pol = clamp((Math.acos(clamp(off.y / off.length(), -1, 1)) * 180) / Math.PI, 40, 68); this.fly(this.frame([e.box[0] - pad, 0, e.box[2] - pad], [e.box[3] + pad, e.box[4] + 1, e.box[5] + pad], az, pol));
  }
  pick(id) { this.picked = id ?? null; this.moving = true; }
  fold(v, now) { v = clamp(v, 0, 1); const turn = v > 0.5 !== this.foldTo > 0.5; this.foldTo = v; if (now || CALM) this.folded = v; if (v > 0) for (const o of this.paperM || []) o.fill?.(); if (turn && this.plant) this.home(now); this.redraw(); }
  guesses(on) { this.guessTo = on ? 1 : 0; if (CALM) this.u.uGuess.value = this.guessTo; this.redraw(); }
  zoom(f) { const t = this.controls.target, p = this.cam.position; p.sub(t).multiplyScalar(1 / f).clampLength(this.controls.minDistance, this.controls.maxDistance).add(t); this.touched = true; this.redraw(); }

  watch() {
    let from = null; const c = this.canvas, spot = (e) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    c.addEventListener('pointerdown', (e) => { from = e.isPrimary ? [e.clientX, e.clientY, performance.now()] : null; });
    c.addEventListener('pointerup', (e) => { if (!from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 6 || e.button) return; from = null; this.say('pick', this.hit(...spot(e))); });
    c.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.buttons) return; this.look = spot(e); }); c.addEventListener('pointerleave', () => { this.look = null; this.hover(null); });
    c.addEventListener('dblclick', (e) => { const id = this.hit(...spot(e)); if (id) this.focus(id); });
    c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); c.addEventListener('webglcontextrestored', () => { this.lost = false; this.renderer.shadowMap.needsUpdate = true; this.redraw(); });
  }
  hover(id) { if (id === this.hovered) return; this.hovered = id; this.canvas.style.cursor = id ? 'pointer' : ''; this.moving = true; this.say('hover', id); }
  // Machines and valves before pipes, near ones before far ones.
  hit(x, y) {
    if (!this.plant || (this.folded > 0.02 && this.folded < 0.98)) return null; const ray = (this.ray ??= new THREE.Raycaster()), v = new THREE.Vector3(), box = (this.boxy ??= new THREE.Box3()); ray.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), this.cam); let best = null, least = Infinity;
    if (this.folded > 0.5) { const g = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v); if (!g) return null; for (const e of this.data.elements) if (e?.id && e.kind !== 'pipe' && this.now[this.ids.get(e.id)].shown) { const s = this.data.sheets[e.sheet], b = this.byItem.get(e.id).box, d = Math.hypot(g.x - e.to[0], g.z - e.to[1]), w = b && s ? [b[2] * s.k / 2, b[3] * s.k / 2] : [0.6, 0.6]; if (Math.abs(g.x - e.to[0]) < w[0] + 0.3 && Math.abs(g.z - e.to[1]) < w[1] + 0.3 && d < least) { least = d; best = e.id; } } return best; }
    for (const e of this.data.elements) {
      if (!e?.id || !e.box || !this.now[this.ids.get(e.id)].shown) continue; const b = e.box, grow = e.kind === 'machine' ? 0 : 0.06; box.min.set(b[0] - grow, b[1] - grow, b[2] - grow); box.max.set(b[3] + grow, b[4] + grow, b[5] + grow); if (!ray.ray.intersectBox(box, v)) continue;
      if (e.kind !== 'pipe') { const d = v.distanceTo(ray.ray.origin) - (e.kind === 'machine' ? 0 : 0.5); if (d < least) { least = d; best = e.id; } continue; }
      const a = new THREE.Vector3(), c = new THREE.Vector3(), on = new THREE.Vector3(); for (let i = 1; i < e.path.length; i++) { a.set(...e.path[i - 1]); c.set(...e.path[i]); const gap = Math.sqrt(ray.ray.distanceSqToSegment(a, c, on)), d = on.distanceTo(ray.ray.origin); if (gap < Math.max(e.radius, d * this.u.uPixel.value * 4) && d - 0.2 < least) { least = d; best = e.id; } }
    }
    return best;
  }
  at(id, high = 1) { const i = this.ids?.get(id), e = i && this.data.elements[i]; if (!e?.box) return null; const wide = clamp((e.at[0] - this.u.uLeft.value) / this.u.uSpan.value, 0, 1), t = ease(clamp(this.folded * 1.5 - wide * 0.5, 0, 1)), b = e.box, v = new THREE.Vector3((b[0] + b[3]) / 2, b[1] + (b[4] - b[1]) * high, (b[2] + b[5]) / 2); if (e.kind !== 'pipe') v.lerp(new THREE.Vector3(e.to[0], 0, e.to[1]), t); const d = v.distanceTo(this.cam.position); v.project(this.cam); return { x: (v.x / 2 + 0.5) * this.w, y: (0.5 - v.y / 2) * this.h, seen: Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1, away: d }; }

  // A few names on screen, never on top of each other: what is picked and what failed first, then the big machines.
  names() {
    if (!this.plant || !this.w) return; const m = this.data.elements, { left, right, top, bottom } = this.insets, used = [], list = [], seen = new Set();
    for (let i = 1; i < m.length; i++) { const e = m[i], s = this.now[i]; if (e.kind !== 'machine' && e.id !== this.picked && e.id !== this.hovered && this.what[e.id] !== 'failed') continue; if (!s.shown || !e.id) continue; const item = this.byItem.get(e.id), text = item ? item.tag || item.name : null; if (!text) continue; const size = e.box[4] - e.box[1] + (e.box[3] - e.box[0]); list.push({ e, text, bad: s.to > 0.9 && s.red > 0.9, must: e.id === this.picked || e.id === this.hovered || this.what[e.id] === 'failed', rank: (e.id === this.picked ? 1e6 : e.id === this.hovered ? 1e5 : this.what[e.id] === 'failed' ? 1e4 : s.red > 0.9 ? 500 : 0) + size + (this.pool.has(e.id) ? 3 : 0) }); }
    list.sort((a, b) => b.rank - a.rank); const most = this.folded > 0.5 ? 0 : Math.round(clamp((this.w - left - right) / 60, 5, 26));
    for (const t of list) {
      if (used.length >= most && !t.must) break; const p = this.at(t.e.id); if (!p?.seen) continue; const w = t.text.length * 7.6 + 16, x = p.x - w / 2, y = p.y - 34; if (x < left + 4 || x + w > this.w - right - 4 || y < top + 4 || y + 22 > this.h - bottom - 4) continue;
      if (!t.must && used.some((u) => x < u.x + u.w + 14 && x + w + 14 > u.x && y < u.y + 34 && y + 34 > u.y)) continue; used.push({ x, y, w }); seen.add(t.e.id);
      let d = this.pool.get(t.e.id); if (!d) { d = document.createElement('div'); d.className = 'twin-tag'; d.textContent = t.text; this.tags.append(d); this.pool.set(t.e.id, d); } d.classList.toggle('bad', t.bad); d.classList.toggle('picked', t.e.id === this.picked); d.style.transform = `translate(${p.x.toFixed(1)}px,${(p.y - 12).toFixed(1)}px) translate(-50%,-100%)`;
    }
    for (const [id, d] of this.pool) if (!seen.has(id)) { d.remove(); this.pool.delete(id); }
  }

  // --- drawing --------------------------------------------------------------------
  redraw() { this.dirty = 3; }
  loop(now) {
    this.raf = requestAnimationFrame(this.loop); const gap = now - this.last; this.last = now; if (this.lost || !this.plant || !this.w || document.hidden) return; this.render(Math.min(0.1, gap / 1000)); this.adapt(gap);
  }
  adapt(gap) { // a slow computer gets a simpler picture instead of a slow one
    if (this.fixed || gap > 400 || ++this.frames < 30) return; this.pace = this.pace * 0.95 + gap * 0.05; if (this.pace > 34 && this.frames > 80 && this.quality > 0) { this.quality--; this.frames = 0; this.pace = 0; this.renderer.shadowMap.enabled = true; this.resize(); }
  }
  render(dt) {
    const r = this.renderer, u = this.u, c = this.controls; this.time += CALM ? 0 : dt; u.uTime.value = this.time;
    if (this.look && !this.flight) { this.hover(this.hit(...this.look)); this.look = null; }
    if (this.folded !== this.foldTo) { const v = this.foldTo - this.folded; this.folded += clamp(v, -dt * 0.75, dt * 0.75); this.redraw(); r.shadowMap.needsUpdate = true; }
    if (Math.abs(u.uGuess.value - this.guessTo) > 0.001) { u.uGuess.value += clamp(this.guessTo - u.uGuess.value, -dt * 4, dt * 4); this.redraw(); }
    if (this.flight) { const f = this.flight; f.t = Math.min(1, f.t + dt / 0.9); const k = ease(f.t), mix = (a, b) => a.map((v, i) => v + (b[i] - v) * k); this.cam.position.set(...mix(f.from.eye, f.to.eye)); c.target.set(...mix(f.from.target, f.to.target)); this.cam.lookAt(c.target); if (f.t >= 1) { this.flight = null; c.update(); } this.redraw(); } else if (c.update()) this.redraw();
    if (this.moving || this.fresh !== this.data) { this.fresh = this.data; this.step(dt); this.redraw(); }
    if (CALM && !this.dirty) return; if (this.dirty) this.dirty--;
    const fold = this.folded, paper = ease(clamp((fold - 0.35) / 0.5, 0, 1)), show = ease(clamp((fold - 0.75) / 0.25, 0, 1)); u.uFold.value = fold; u.uPaper.value = paper; this.back.copy(this.night).lerp(this.white, paper);
    const d = this.cam.position.distanceTo(c.target); this.cam.near = clamp(d * 0.02, 0.2, 5); this.cam.far = d + this.reach * 10; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    for (const o of this.extra) { const v = o.material.uniforms; if (v.uHide) v.uHide.value = clamp(fold * 3, 0, 1); if (v.uShow) { v.uShow.value = v.map.value ? show : 0; o.visible = v.uShow.value > 0.001; } }
    const eye = this.cam.position; for (const o of this.meshes) { if (o.look === this.solid) { o.frustumCulled = fold === 0; const s = o.geometry.boundingSphere; o.visible = !o.small || (fold < 0.05 && eye.distanceTo(s.center) - s.radius < 0.02 / u.uPixel.value); }
      else o.visible = paper < 0.99 || Object.keys(this.what).length > 0; } // flat and nothing failed: the drawing shows its own lines
    if (this.quality > 0 && paper < 1) this.shine(); r.setRenderTarget(null); r.setClearColor(this.back, 1); r.clear(); this.scene.background = null; r.render(this.scene, this.cam);
    if (this.quality > 0 && paper < 1) { this.bloom.m.uniforms.t.value = this.g2.texture; this.bloom.m.uniforms.k.value = 0.7 * (1 - paper); r.render(this.bloom, this.eye); }
    this.names(); if (this.dirty) this.say('view');
  }
  shine() {
    const r = this.renderer, hide = [this.floor, ...this.extra], was = hide.map((o) => o.visible), update = r.shadowMap.needsUpdate; hide.forEach((o) => { o.visible = false; }); for (const o of this.meshes) { o.material = o.look.shine; if (o.small && o.visible) { o.visible = false; o.back = true; } } r.shadowMap.needsUpdate = false;
    r.setRenderTarget(this.g0); r.setClearColor(0, 1); r.clear(); r.render(this.scene, this.cam); r.shadowMap.needsUpdate = update; for (const o of this.meshes) { o.material = o.look.lit; if (o.back) { o.visible = true; o.back = false; } } hide.forEach((o, i) => { o.visible = was[i]; });
    let from = this.g0; const q = this.blur.m.uniforms; for (const w of [1, 2.2]) { q.t.value = from.texture; q.d.value.set(w / this.g1.width, 0); r.setRenderTarget(this.g1); r.render(this.blur, this.eye); q.t.value = this.g1.texture; q.d.value.set(0, w / this.g1.height); r.setRenderTarget(this.g2); r.render(this.blur, this.eye); from = this.g2; }
  }
  info() { return { ...this.renderer.info.render, quality: this.quality }; }
  close() { cancelAnimationFrame(this.raf); this.sizes.disconnect(); this.controls.dispose(); this.empty(); for (const m of [this.solid, this.pipe]) for (const x of Object.values(m)) x.dispose(); this.ground.material.dispose(); this.floor.geometry.dispose(); this.env.dispose(); for (const t of [this.g0, this.g1, this.g2]) t.dispose(); this.renderer.dispose(); this.canvas.remove(); this.tags.remove(); }
}
