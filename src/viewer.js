// A 3D view with everything a visitor can do in it: turn, zoom, move, full view.
import { Stage } from './scene/stage.js'; import { clamp } from './story.js'; import { Tags } from './tags.js';
export const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, COMPACT = matchMedia('(max-width:960px),(max-aspect-ratio:9/10)');
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1500 }) : setTimeout(r, 200)));
const LEVELS = [];
export class Viewer {
  constructor(host, { canTurn, onTap, onHover, onReset, onFull, solo = false } = {}) {
    this.host = host; this.canvas = $('canvas.view', host); this.stage = new Stage(this.canvas); this.tags = new Tags($('.tags', host), this.stage); this.user = { az: 0, pol: 0, zoom: 1, x: 0, z: 0 }; this.goal = { ...this.user }; this.canTurn = canTurn; this.visible = false; this.full = false; this.busy = 0; this.touched = false; this.n = 0; this.slow = 0; this.last = performance.now(); if (LEVELS.length) this.stage.quality = Math.min(...LEVELS);
    const cv = this.canvas, g = this.goal, st = this.stage, ptr = new Map(); let moved = 0, pinch = 0; cv.style.transition = 'opacity .18s';
    cv.addEventListener('pointerdown', (e) => { this.touched = true; if (!canTurn()) return; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; cv.setPointerCapture(e.pointerId); cv.classList.add('drag'); });
    cv.addEventListener('pointermove', (e) => { const a = ptr.get(e.pointerId); if (!a) { if (onHover && e.pointerType === 'mouse') { const t = onHover(e.offsetX, e.offsetY); cv.classList.toggle('hit', !!t); } return; } const dx = e.clientX - a[0], dy = e.clientY - a[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (ptr.size === 2) { const [q, r] = [...ptr.values()], d = Math.hypot(q[0] - r[0], q[1] - r[1]); if (pinch) g.zoom = clamp(g.zoom * (d / pinch), 0.6, 5); pinch = d; return; }
      if (e.buttons === 2 || e.shiftKey) { const k = (st.s.cam.dist * 0.43) / st.h, w = (st.s.cam.az * Math.PI) / 180; g.x = clamp(g.x - (dx * Math.cos(w) + dy * Math.sin(w) * 1.2) * k, -14, 14); g.z = clamp(g.z - (-dx * Math.sin(w) + dy * Math.cos(w) * 1.2) * k, -9, 9); return; }
      g.az -= dx * 0.28; if (e.pointerType !== 'touch' || this.full || solo) g.pol = clamp(g.pol - dy * 0.2, -56, 26); });
    const up = (e) => { if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); pinch = 0; cv.classList.remove('drag'); if (moved < 6 && e.type === 'pointerup') onTap?.(e.offsetX, e.offsetY); }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('contextmenu', (e) => canTurn() && e.preventDefault());
    cv.addEventListener('wheel', (e) => { if (!canTurn() || !(this.full || solo || e.ctrlKey || e.metaKey)) return; e.preventDefault(); g.zoom = clamp(g.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.008 : 0.0016)), 0.6, 5); }, { passive: false });
    const T = $('.tools', host), z = (k) => () => { this.touched = true; g.zoom = clamp(g.zoom * k, 0.6, 5); }; $('.zi', T).onclick = z(1.35); $('.zo', T).onclick = z(1 / 1.35); $('.zr', T).onclick = () => { this.home(); onReset?.(); };
    this.fsb = $('.fs', T); this.hint = $('.hint', T); this.fsb.onclick = () => this.setFull(!this.full); addEventListener('keydown', (e) => e.key === 'Escape' && this.full && this.setFull(false)); this.onFull = onFull;
    this.dpr = Math.min(devicePixelRatio || 1, 2); this.size(); new ResizeObserver(() => this.size()).observe(host); new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.ratio = e.intersectionRatio; }, { threshold: [0, 0.02, 0.25, 0.5, 0.75, 1] }).observe(host);
  }
  home(now) { Object.assign(this.goal, { az: 0, pol: 0, zoom: 1, x: 0, z: 0 }); if (now) Object.assign(this.user, this.goal); }
  size() { const s = this.stage, h = this.host; if (!h.clientWidth) return; s.resize(h.clientWidth, h.clientHeight, s.quality === 2 ? this.dpr : s.quality === 1 ? Math.min(this.dpr, 1.25) : Math.min(this.dpr, 1)); }
  setFull(v) { this.touched = true; if (v) this.onFull?.(); this.full = v; document.documentElement.classList.toggle('explore', v); this.host.classList.toggle('full', v); this.fsb.textContent = v ? 'Close' : 'Full view'; this.fsb.setAttribute('aria-pressed', String(v)); this.canvas.style.touchAction = v ? 'none' : ''; this.hint.textContent = v ? 'Scroll to zoom, right-drag to move' : 'Drag to turn'; if (!v) this.home(); }
  // change the plant behind a short dip
  async swap(pl, done, dip = true) { const id = ++this.busy, s = this.stage; if (s.b?.pl === pl) { this.busy = 0; done?.(); return; } if (dip) this.canvas.style.opacity = 0; const c = s.load(pl); if (dip) await new Promise((r) => setTimeout(r, calm ? 0 : 150)); const b = await c; if (id !== this.busy) return; s.use(b); this.home(true); done?.(); this.canvas.style.opacity = 1; this.busy = 0; }
  // returns seconds since the last frame and eases the visitor's camera
  tick(now) { const raw = now - this.last; this.last = now; const dt = Math.min(0.2, raw / 1000), s = this.stage; if (this.n++ > 20 && raw < 400) { this.slow = this.slow * 0.96 + raw * 0.04; if (this.slow > 36 && s.quality > 0 && this.n > 90) { s.quality--; LEVELS.push(s.quality); this.n = 0; this.slow = 0; this.size(); } } for (const k in this.user) this.user[k] += (this.goal[k] - this.user[k]) * (1 - Math.exp(-dt * 9)); return dt; }
  // camera for this frame: the scene's own view plus the visitor's
  aim(c, w, sway) { const u = this.user; c.az += u.az * w + sway; c.pol = clamp(c.pol + u.pol * w, 0, 87); c.dist /= 1 + (u.zoom - 1) * w; c.t[0] += u.x * w; c.t[2] += u.z * w; if (this.full) { c.sx = c.sy = 0; } return c; }
}
