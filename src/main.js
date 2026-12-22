import { initChecks } from './sections/checks.js'; import { initDocs } from './sections/docs.js'; import { initHood } from './sections/hood.js';
import { initOpening } from './opening.js'; import { initLab } from './lab.js'; import { AT, BACK, DWELL, stepAt } from './steps.js'; import { calm, idle, $, $$ } from './viewer.js';
// every text over the split exists twice: dark on paper, white on night
const ink = $('#ink'), night = ink.cloneNode(true); night.id = 'night'; night.className = 'layer night'; night.setAttribute('aria-hidden', 'true'); ink.after(night);
const bar = $('#bar'), barN = bar.cloneNode(true); barN.id = 'barN'; barN.classList.add('night'); barN.setAttribute('aria-hidden', 'true'); $$('a,button', barN).forEach((e) => (e.tabIndex = -1)); bar.after(barN);
const menu = (v) => { const m = $('#menu'); m.hidden = v === undefined ? !m.hidden : !v; $$('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', String(!m.hidden))); };
document.addEventListener('click', (e) => { if (e.target.closest('[data-menu]')) menu(); else if (!e.target.closest('#menu')) menu(false); }); addEventListener('keydown', (e) => e.key === 'Escape' && menu(false));
{ const d = $('#player'), v = $('video', d); document.addEventListener('click', (e) => { if (e.target.closest('[data-film]')) { menu(false); d.showModal(); v.currentTime = 0; v.play().catch(() => {}); } }); $('#pclose').onclick = () => d.close(); d.addEventListener('close', () => v.pause()); v.addEventListener('ended', () => setTimeout(() => v.ended && d.open && !document.fullscreenElement && d.close(), 1200)); }
initChecks(); initDocs(); initHood();
start().catch((e) => { console.warn(e); $('#stage canvas').style.background = 'url(./og.jpg) center/cover'; $('#load').style.background = '#fffc'; $('#load').firstElementChild.textContent = 'This page needs WebGL 2 to show the plant.'; });

async function start() {
  await Promise.all([document.fonts.load('16px B612'), document.fonts.load('700 16px B612')]).catch(() => {}); await new Promise((r) => setTimeout(r, 30));
  const o = await initOpening(), labEl = $('#lab'), wipe = $('#wipe'); let lab = null, making = null; const makeLab = () => (making ??= initLab().then((l) => (lab = l))); const labTop = () => labEl.offsetTop, vh = () => o.host.clientHeight;

  // --- links jump behind a short wipe, never through the 3D part ----------
  const at = (h) => (h === '#top' ? 0 : h === '#how' ? AT[1] + 90 : h === '#lab' ? labTop() : $(h) ? $(h).getBoundingClientRect().top + scrollY : null); let jumping = false;
  async function jump(y) { if (y === null || jumping || Math.abs(y - scrollY) < 8) return; const low = labTop() + vh() * 0.6; if (scrollY > low && y > low) { scrollTo({ top: y, behavior: calm ? 'instant' : 'smooth' }); return; } jumping = true; const op = { duration: calm ? 1 : 280, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' }; wipe.style.visibility = 'visible'; await wipe.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], op).finished; if (y < o.end()) await o.show(stepAt(y, 0)); else await makeLab(); scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 60))); await wipe.animate([{ clipPath: 'inset(0 0 0 0%)' }, { clipPath: 'inset(0 0 0 100%)' }], op).finished; wipe.style.visibility = 'hidden'; wipe.getAnimations().forEach((a) => a.cancel()); jumping = false; }
  document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (!a) return; const y = at(a.hash); if (y === null) return; e.preventDefault(); for (const v of [o, lab]) if (v?.full) v.setFull(false); menu(false); jump(y); try { history.replaceState(null, '', a.hash); } catch {} });
  o.onPick = async (pl) => { await makeLab(); lab.choose(pl); jump(labTop()); };

  // --- the wheel in the opening --------------------------------------------
  // The picture is pinned here, so the page can count wheel clicks itself: the
  // same few for every mouse, one step at a time for anyone who spins hard, and
  // the last one glides over to the lab.
  let glide = null, quiet = 0, pos = 0, lastW = 0; const ease = (t) => 1 - (1 - t) ** 3; const go = (to) => { glide = { from: scrollY, to, t: performance.now() }; };
  addEventListener('wheel', (e) => { const T = performance.now(), gap = T - lastW; lastW = T; if (glide || T < quiet || (gap < 140 && T < quiet + 900)) { e.preventDefault(); return; } if (jumping || e.ctrlKey || calm || o.full || lab?.full) return; const a = o.end(), b = labTop(), raw = e.deltaMode === 1 ? e.deltaY * 34 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY, d = Math.abs(raw) > 45 ? Math.sign(raw) * 100 : raw, y = scrollY + d; if (!d) return;
    if (scrollY < a - 1 || (scrollY < a + 1 && d < 0)) { e.preventDefault(); if (Math.abs(pos - scrollY) > 1.5) pos = scrollY; const i = o.step, lock = performance.now() - o.since < DWELL; pos += d; if (d > 0) { if (i === 3 && !lock && pos >= a) { go(b); return; } pos = Math.min(pos, (lock ? AT[i + 1] : AT[i + 2]) ?? a, a) - (pos >= ((lock ? AT[i + 1] : AT[i + 2]) ?? a) ? 1 : 0); } else pos = Math.max(0, pos, lock ? AT[i] - BACK : i > 1 ? AT[i - 1] - BACK : 0); scrollTo({ top: pos, behavior: 'instant' }); return; }
    if (e.deltaY > 0 && scrollY < b - 4 && y > a) { e.preventDefault(); go(b); } else if (e.deltaY < 0 && y < b - 4 && scrollY > a - 4) { e.preventDefault(); go(a - 100); } }, { passive: false });

  if (location.hash.length > 1) { const y = at(location.hash); if (y) { if (y >= labTop() - 4) await makeLab(); else await o.show(stepAt(y, 0)); scrollTo({ top: y, behavior: 'instant' }); } } $('#load').classList.add('done');
  function frame(now) { requestAnimationFrame(frame); if (document.hidden) return;
    if (glide) { const t = Math.min(1, (now - glide.t) / 460); scrollTo({ top: glide.from + (glide.to - glide.from) * ease(t), behavior: 'instant' }); if (t >= 1) { glide = null; quiet = now + 160; } }
    const b = labEl.getBoundingClientRect(), s = o.host.getBoundingClientRect(); if (b.top < innerHeight * 2) makeLab(); // only the view that fills more of the window moves
    const os = Math.min(s.bottom, innerHeight) > 4, ls = b.top < innerHeight - 4 && b.bottom > 4, main = !ls || b.top > innerHeight * 0.5; if (os && (main || !lab?.drawn)) o.frame(now); if (lab && ls && (!main || !lab.drawn || !os)) { lab.frame(now); lab.drawn = true; } if (lab && !ls && b.top > innerHeight - 4 && !lab.drawn) { lab.frame(now); lab.drawn = true; }
    o.host.style.setProperty('--out', Math.max(0, Math.min(1, (s.bottom / innerHeight - 0.72) * 4)).toFixed(3)); barN.classList.toggle('veil', (b.top < 80 && b.top > -innerHeight && Math.abs(b.top) > 6) || (s.bottom < innerHeight - 6 && s.bottom > 0)); const inLab = b.top < 40 && b.bottom > 40, open = s.bottom > 40 && !inLab; bar.classList.toggle('solid', !inLab && !open); barN.style.clipPath = open ? `inset(0 0 0 ${o.cut}px)` : inLab ? `inset(0 0 0 ${lab?.cut || 0}px)` : 'inset(0 0 100% 0)'; }
  requestAnimationFrame(frame); await o.pre(); await idle(); await makeLab(); lab.pre();
}
