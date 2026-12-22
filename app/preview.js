// The smallest possible app: drawing graph in, 3D plant with failures out.
// Not styled and not meant to stay. It shows how the parts are called.
import { Stage } from '../src/scene/stage.js';
import * as sim from '../src/engine/sim.js';
import { playFailure } from '../src/failure.js';
import { toPlant, lint } from './adapter.js';

const $ = (s) => document.querySelector(s), canvas = $('canvas'), stage = new Stage(canvas);
const graphs = import.meta.glob('../fixtures/*/graph.json', { import: 'default' });
let plant, down = null, cascade = null, T = 0, flat = 0, flatTo = 0, az = 0, pol = 0, zoom = 1, drag = null;

for (const f of Object.keys(graphs)) $('#s').add(new Option(f.split('/')[2], f));
$('#s').onchange = () => open($('#s').value);
$('#f').onclick = () => (flatTo = 1 - flatTo);

async function open(file) {
  const graph = await graphs[file](), errors = lint(graph).filter((x) => x.level === 'error');
  if (errors.length) { $('#m').textContent = errors.map((e) => `${e.where}: ${e.text}`).join(' '); return; }
  const { plant: p, report } = toPlant({ ...graph, id: 'import-' + graph.id }); // ids must be unique, the stage caches by id
  const built = await stage.load(p);
  plant = p; down = cascade = null;
  $('#m').textContent = report.length ? `Pipes that touch something: ${report.join(', ')}` : '';
  stage.use(built); list(); window.ready = graph.id;
}
function fail(tag) {
  down = down === tag ? null : tag; T = 0;
  cascade = down ? sim.cascade(plant, tag, sim.solve(plant, new Set([tag]))) : null; list();
}
function list() {
  $('#o').textContent = `${plant.outputName}: ${Math.round((down ? sim.solve(plant, new Set([down])).out : 1) * 100)}%`;
  $('#r').replaceChildren(...sim.rank(plant).slice(0, 7).map((r) => { const b = document.createElement('button'); b.append(`${r.tag} ${r.name}`, ` −${Math.round(r.lost * 100)}%`); b.className = r.tag === down ? 'on' : ''; b.onclick = () => fail(r.tag); return b; }));
}
canvas.onpointerdown = (e) => { drag = [e.clientX, e.clientY, 0]; canvas.setPointerCapture(e.pointerId); };
canvas.onpointermove = (e) => { if (!drag) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; az -= dx * 0.28; pol -= dy * 0.2; drag = [e.clientX, e.clientY, drag[2] + Math.abs(dx) + Math.abs(dy)]; };
canvas.onpointerup = (e) => { if (drag && drag[2] < 6 && flat < 0.5) { const t = stage.pick(e.offsetX, e.offsetY); if (t) fail(t); } drag = null; };
canvas.onwheel = (e) => { e.preventDefault(); zoom = Math.min(5, Math.max(0.6, zoom * Math.exp(-e.deltaY * 0.0016))); };

const size = () => stage.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2)); addEventListener('resize', size); size();
let last = performance.now();
(function frame(now = last) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; requestAnimationFrame(frame); if (!plant) return;
  flat += Math.sign(flatTo - flat) * Math.min(dt, Math.abs(flatTo - flat)); if (cascade) T += dt * 1.8;
  const v = plant.view, k = 1 - flat;
  Object.assign(stage.s, { split: flat > 0.3 ? 1 : 0, morph: k, scan: 2, trace: flat, cam: { az: (v.az + az) * k, pol: Math.min(87, Math.max(0, (v.pol + pol) * k)), dist: (v.dist * k + 62 * flat) / zoom, t: v.t.map((x) => x * k), sx: 0.08, sy: 0 } });
  playFailure(stage, cascade, T); stage.render(dt);
})();
open($('#s').value = '../fixtures/skid/graph.json');
