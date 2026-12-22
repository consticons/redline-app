// Small helper: a crisp 2D canvas that only draws while it is on screen.
export const C = { ink: '#0b1730', soft: '#4a5878', cob: '#0838d8', red: '#e0220f', pale: '#eef2ff', mid: '#9db0dc' };
export const F = (s, w = 500) => `${w} ${s}px "Mona Sans Variable",system-ui,sans-serif`; export const B = (s, w = 700) => `${w} ${s}px "B612",sans-serif`;
export function live(cv, draw, { still = false } = {}) { const c = cv.getContext('2d'); let w = 0, h = 0, on = false, t = 0, last = 0, raf = 0; const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const paint = () => { if (!w) return; const d = Math.min(devicePixelRatio || 1, 2); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); c.lineCap = 'butt'; c.lineJoin = 'round'; draw(c, w, h, t); };
  const tick = (n) => { raf = 0; if (!on) return; const dt = Math.min(0.05, (n - last) / 1000 || 0.016); last = n; if (!calm) t += dt; draw.dt = calm ? 1 : dt; paint(); if (!still) raf = requestAnimationFrame(tick); };
  new ResizeObserver(() => { w = cv.clientWidth; h = cv.clientHeight; const d = Math.min(devicePixelRatio || 1, 2); cv.width = Math.round(w * d); cv.height = Math.round(h * d); draw.dt = 0; paint(); }).observe(cv); new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }, { rootMargin: '80px' }).observe(cv); document.fonts.ready.then(() => { draw.dt = 0; paint(); }); return paint; }
export const text = (c, x, y, s, font, col = C.ink, al = 'left', base = 'alphabetic') => { c.font = font; c.fillStyle = col; c.textAlign = al; c.textBaseline = base; c.fillText(s, x, y); };
export const path = (c, pts) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); };
// a line with flow marks moving along it
export function flow(c, pts, { w = 7, col = C.cob, t = 0, v = 60, on = true } = {}) { c.save(); c.lineJoin = 'round'; c.strokeStyle = col; c.lineWidth = w; path(c, pts); c.stroke(); if (on) { c.strokeStyle = '#fff'; c.globalAlpha = 0.85; c.lineWidth = Math.max(1.5, w * 0.3); c.setLineDash([12, 34]); c.lineDashOffset = -t * v; path(c, pts); c.stroke(); } c.restore(); }
