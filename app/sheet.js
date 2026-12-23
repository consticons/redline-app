// Draws a graph as a P&ID, without building the plant. For the corrected version
// of a drawing, and for single machines that differ from the printed one.
import { TYPES } from '../src/scene/types.js';
import { drawFrame, drawSymbols, drawPipes, drawArrows, drawInst, drawNotes } from '../src/scene/sheet.js';
import { SHEET } from '../src/plants/index.js';
import { nearest } from './edit.js';

const tagBox = (e) => { const T = TYPES[e.type], [dx, dy, al] = typeof T.tag2 === 'function' ? T.tag2(e.o) : T.tag2, w = e.tag.length * 10.5 + 6; return [e.p2[0] + dx - (al === 'center' ? w / 2 : al === 'right' ? w - 3 : 3), e.p2[1] + dy - 10, w, 20]; };

const level = (path, p) => { const s = path.slice(1).map((b, i) => [path[i], b]).sort((a, b) => nearest(a, p).d - nearest(b, p).d)[0]; return Math.abs(s[0][1] - s[1][1]) < 0.01 ? 0 : 1; };
const machine = (e) => ({ tag: e.tag, type: TYPES[e.type] ? e.type : 'generic', p2: [e.x, e.y], o: e.options || {}, fix: e.standby });
function model(g) {
  const path = Object.fromEntries(g.lines.map((l) => [l.id, l.path]));
  return {
    name: g.name || '', drawing: g.drawing || 'IMPORT-100', notes: [], eq: g.equipment.map(machine),
    pipes: g.lines.map((l) => ({ id: l.id, main: l.main, fix: l.standby, p2: l.path, start2: l.from.label, end2: l.to.label })),
    valves: (g.valves || []).filter((v) => path[v.line]).map((v) => ({ tag: v.tag, p2: [v.x, v.y], t: v.kind === 'control' ? 'ctrl' : 'hand', dir2: level(path[v.line], [v.x, v.y]), fix: v.standby })),
    inst: (g.instruments || []).map((i) => [i.letters, i.number, i.x, i.y, i.tx, i.ty]),
  };
}
const ink = (canvas, width) => {
  canvas.width = width; canvas.height = (width * SHEET.h) / SHEET.w;
  const c = canvas.getContext('2d'); c.scale(width / SHEET.w, width / SHEET.w); c.strokeStyle = c.fillStyle = '#000'; c.lineWidth = 2.5; c.lineJoin = 'round'; return c;
};
export const fonts = () => Promise.all([document.fonts.load('16px B612'), document.fonts.load('700 16px B612')]).catch(() => {});

export function drawSheet(canvas, graph, { width = 1600 } = {}) {
  const c = ink(canvas, width), m = model(graph);
  c.save(); c.fillStyle = '#fff'; c.fillRect(0, 0, SHEET.w, SHEET.h); c.restore();
  drawFrame(c, m); drawPipes(c, m, { main: '#000', aux: '#000' }); drawSymbols(c, m, { bg: '#fff' }); drawArrows(c, m); drawInst(c, m); drawNotes(c, m);
}
// Only the machines and valves that are not printed like this on the original.
export function drawChanges(canvas, graph, printed, { width = 1600 } = {}) {
  const c = ink(canvas, width), all = model(graph), old = model(printed), key = (x) => JSON.stringify([x.tag, x.type, x.t, x.p2, x.o]), had = new Set([...old.eq, ...old.valves].map(key));
  const eq = all.eq.filter((e) => !had.has(key(e))), valves = all.valves.filter((v) => !had.has(key(v)));
  c.save(); c.fillStyle = '#fff';
  for (const e of eq) {
    const [w, h] = TYPES[e.type].size2(e.o), o = old.eq.find((x) => Math.hypot(x.p2[0] - e.p2[0], x.p2[1] - e.p2[1]) < 30); // printed at the same place
    c.fillRect(e.p2[0] - w / 2 - 4, e.p2[1] - h / 2 - 4, w + 8, h + 8);
    if (o) { const [a, b] = TYPES[o.type].size2(o.o); c.fillRect(o.p2[0] - a / 2, o.p2[1] - b / 2, a, b); c.fillRect(...tagBox(o)); }
  }
  c.restore();
  c.save(); c.strokeStyle = c.fillStyle = '#0838d8'; drawSymbols(c, { ...all, eq, valves }, { bg: '#fff' }); c.restore();
}
export function sheetImage(graph) { const cv = document.createElement('canvas'); drawSheet(cv, graph, { width: 2400 }); return cv.toDataURL('image/png'); }
