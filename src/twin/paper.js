// Pictures made with a canvas: words for the ground, and a plain drawing of a sheet for
// plants whose original picture is not at hand.
import { formOf } from './sizes.js';
import { kindOf } from './network.js';
const INK = '#0b1730', FONT = '"B612", "B612 Mono", system-ui, sans-serif';

// words: [{ text, px, weight }] -> { canvas, spots: [{ u0, v0, u1, v1, ratio }] }
export function atlas(words, most = 4096) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); let scale = 1;
  for (;;) {
    let x = 4, y = 4, row = 0; const spots = []; c.width = most;
    for (const w of words) { const px = Math.max(8, w.px * scale); g.font = `${w.weight || 400} ${px}px ${FONT}`; const wide = Math.min(most - 8, Math.ceil(g.measureText(w.text).width) + 8), high = Math.ceil(px * 1.3); if (x + wide > most - 4) { x = 4; y += row + 4; row = 0; } spots.push({ x, y, wide, high, px, w }); x += wide + 4; row = Math.max(row, high); }
    const need = y + row + 4; if (need > most && scale > 0.25) { scale *= 0.8; continue; }
    c.height = Math.min(most, 2 ** Math.ceil(Math.log2(need))); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    for (const s of spots) { g.font = `${s.w.weight || 400} ${s.px}px ${FONT}`; g.fillText(s.w.text, s.x + 4, s.y + s.px, s.wide - 8); }
    return { canvas: c, spots: spots.map((s) => ({ u0: s.x / most, v0: 1 - (s.y + s.high) / c.height, u1: (s.x + s.wide) / most, v1: 1 - s.y / c.height, ratio: s.wide / s.high })) };
  }
}

export function drawSheet(plant, sheet, wide) {
  const c = document.createElement('canvas'), k = wide / sheet.size[0], g = c.getContext('2d'); c.width = wide; c.height = Math.round(sheet.size[1] * k); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.scale(k, k);
  const here = (o) => o.sheet === sheet.id, unit = sheet.size[0] / 1600; g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 1.6 * unit; g.lineJoin = 'round';
  for (const p of plant.pipes.filter(here)) if (p.path?.length > 1) { g.beginPath(); p.path.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke(); }
  for (const i of plant.items.filter(here)) {
    if (!i.at) continue; const kind = kindOf(i), [x, y] = i.at, size = 26 * unit, [bx, by, bw, bh] = i.box || [x - size, y - size, size * 2, size * 2]; g.beginPath();
    if (kind === 'equipment') { const form = formOf(i.type).form; if (i.type.startsWith('pump')) g.arc(x, y, Math.min(bw, bh) / 2, 0, 7); else g.roundRect(bx, by, bw, bh, form === 'block' ? 0 : Math.min(bw, bh) * 0.3); }
    else if (kind === 'valve') { const s = 9 * unit; g.moveTo(x - s, y - s * 0.6); g.lineTo(x + s, y + s * 0.6); g.lineTo(x + s, y - s * 0.6); g.lineTo(x - s, y + s * 0.6); g.closePath(); }
    else if (kind === 'instrument') g.arc(x, y, 12 * unit, 0, 7); else continue;
    g.fillStyle = '#fff'; g.fill(); g.stroke(); g.fillStyle = INK;
    if (i.tag && kind !== 'instrument') { g.font = `${(kind === 'equipment' ? 15 : 10) * unit}px ${FONT}`; g.textAlign = 'center'; g.fillText(i.tag, x, kind === 'equipment' ? by + bh + 17 * unit : y + 20 * unit); }
  }
  return c;
}
