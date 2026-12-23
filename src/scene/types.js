// Equipment catalogue. Each type knows how to build itself in 3D, how to draw
// its P&ID symbol, and where its nozzles sit in both worlds.
// n3: [x, y, z, direction]   n2: [dx, dy] relative to the symbol centre
const P = Math.PI;
const drum = (c, w, h) => { const k = Math.min(w, h) * 0.32; c.beginPath(); c.moveTo(-w / 2, -h / 2 + k); c.quadraticCurveTo(0, -h / 2 - k, w / 2, -h / 2 + k); c.lineTo(w / 2, h / 2 - k); c.quadraticCurveTo(0, h / 2 + k, -w / 2, h / 2 - k); c.closePath(); };
const poly = (c, ...p) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };

export const TYPES = {
  tower: {
    label: 'Cooling tower', mtbf: 9,
    n3: () => ({ hot: [0, 3.05, 1.72, 'z'], cold: [0.9, 0.92, 1.9, 'z'] }), n2: () => ({ hot: [30, 66], cold: [-30, 66] }), size2: () => [124, 150],
    build(g) {
      g.box('base', 0, 0.2, 0, 4.1, 0.4, 3.7); g.box('body', 0, 2.9, 0, 3.7, 1.5, 3.3);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box('body', sx * 1.77, 1.3, sz * 1.57, 0.16, 2, 0.16);
      for (let i = 0; i < 9; i++) { const y = 0.6 + i * 0.18; for (const s of [-1, 1]) { g.box('body', 0, y, s * 1.62, 3.4, 0.09, 0.2); g.box('body', s * 1.82, y, 0, 0.2, 0.09, 3); } }
      g.box('dark', 0, 1.3, 0, 2.9, 1.7, 2.5); for (let i = 0; i < 7; i++) if (i !== 3) g.box('base', -1.5 + i * 0.5, 2.9, 1.67, 0.05, 1.3, 0.05);
      g.box('body', 0, 3.7, 0, 3.85, 0.12, 3.45); g.cy('body', 0, 4.18, 0, 1.24, 0.85, 64, 1.4); g.cy('dark', 0, 4.585, 0, 1.3, 0.05, 64); g.tor('body', 0, 4.61, 0, 1.36, 0.06, 'y', 64);
      g.spinning([0, 4.64, 0], [0, 1, 0], () => { g.cy('body', 0, 4.68, 0, 0.2, 0.2, 24); for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * P; g.box('body', Math.cos(a) * 0.7, 4.66, -Math.sin(a) * 0.7, 1.05, 0.035, 0.26, a); } });
      g.ladder(-1.25, 1.95, 0.4, 4.7); g.rail(-1.88, -1.68, 1.88, -1.68, 3.76); g.rail(-1.88, -1.68, -1.88, 1.68, 3.76); g.rail(1.88, -1.68, 1.88, 1.68, 3.76); g.rail(-0.9, 1.68, 1.88, 1.68, 3.76);
      g.nozzle(0, 3.05, 1.76, 'z', 0.18); g.nozzle(0.9, 0.92, 1.94, 'z', 0.18, 0.35);
    },
    sym(c) { poly(c, [-60, 66], [-60, -26], [-30, -66], [30, -66], [60, -26], [60, 66], [-60, 66]); c.save(); c.lineWidth *= 0.6; c.setLineDash([9, 7]); for (let i = 0; i < 4; i++) poly(c, [-48, -11 + i * 18], [48, -11 + i * 18]); c.restore(); poly(c, [0, -66], [0, -84]); c.beginPath(); c.moveTo(-30, -84); c.quadraticCurveTo(-15, -96, 0, -84); c.quadraticCurveTo(15, -72, 30, -84); c.stroke(); },
    tag2: [72, 4, 'left'],
  },
  pump: {
    label: 'Centrifugal pump', mtbf: 4,
    n3: () => ({ in: [-0.9, 0.92, 0, '-x'], out: [-0.35, 1.64, 0, 'y'] }), n2: (o) => ({ in: [o.flip ? 29 : -29, 0], out: [0, -29] }), size2: () => [62, 62],
    build(g) {
      g.box('base', 0.45, 0.14, 0, 2.5, 0.28, 1.05); g.cx('body', -0.35, 0.92, 0, 0.5, 0.36, 48); g.tor('body', -0.35, 0.92, 0, 0.42, 0.17, 'x', 48, 16);
      g.cx('body', 0.22, 0.92, 0, 0.3, 0.22); g.cx('body', 1.02, 0.92, 0, 0.43, 1.15, 48);
      for (let i = 0; i < 18; i++) { const a = (i / 18) * 2 * P; if (Math.sin(a) > 0.93) continue; const cy = 0.92 + Math.sin(a) * 0.46, cz = Math.cos(a) * 0.46; g.add('body', new (g.Box)(1.0, 0.1, 0.03, 2, 1, 1), g.mat(1.02, cy, cz, -a + P / 2, 0, 0)); }
      g.cx('dark', 1.66, 0.92, 0, 0.41, 0.14, 40); g.box('body', 1.0, 1.44, 0, 0.5, 0.24, 0.4); g.box('steel', 0.95, 0.38, 0, 0.9, 0.24, 0.52); g.box('steel', -0.35, 0.36, 0, 0.36, 0.2, 0.5);
      g.spinning([0.05, 0.92, 0], [1, 0, 0], () => { g.cx('steel', 0.04, 0.92, 0, 0.13, 0.42, 20); g.box('dark', 0.0, 0.92, 0, 0.12, 0.34, 0.09); g.box('dark', 0.08, 0.92, 0, 0.12, 0.09, 0.34); });
      g.cx('steel', -0.7, 0.92, 0, 0.21, 0.34, 28); g.cx('steel', -0.86, 0.92, 0, 0.32, 0.07, 28); g.cy('steel', -0.35, 1.47, 0, 0.19, 0.28, 24); g.cy('steel', -0.35, 1.6, 0, 0.31, 0.07, 28);
    },
    sym(c, o) { c.beginPath(); c.arc(0, 0, 29, 0, 7); c.stroke(); const s = o.flip ? -1 : 1; poly(c, [-20 * s, 21], [0, -29], [20 * s, 21]); },
    tag2: [0, 50, 'center'],
  },
  chiller: {
    label: 'Chiller', mtbf: 6,
    n3: () => ({ cwi: [-2.24, 0.92, -0.48, '-x'], cwo: [2.24, 0.92, -0.48, 'x'], cho: [-2.24, 0.92, 0.48, '-x'], chi: [2.24, 0.92, 0.48, 'x'] }), n2: () => ({ cwi: [5, -52], cwo: [-45, -52], cho: [5, 52], chi: [75, 30] }), size2: () => [154, 108],
    build(g) {
      for (const s of [-1.5, 1.5]) g.box('base', s, 0.22, 0, 0.3, 0.44, 1.95); for (const k of [-0.48, 0.48]) { g.cx('body', 0, 0.92, k, 0.5, 3.9, 56); for (const s of [-1, 1]) { g.cx('steel', s * 1.95, 0.92, k, 0.6, 0.09, 48); g.cx('body', s * 2.08, 0.92, k, 0.45, 0.2, 48); g.nozzle(s * 2.28, 0.92, k, s < 0 ? '-x' : 'x', 0.17, 0.12); } }
      g.cx('body', -0.35, 1.95, -0.12, 0.43, 1.6, 48); g.dome('body', -1.15, 1.95, -0.12, 0.43, 0.4, '-x'); g.cx('dark', 0.6, 1.95, -0.12, 0.35, 0.34); g.cx('body', 1.03, 1.95, -0.12, 0.4, 0.52); g.dome('body', 1.29, 1.95, -0.12, 0.4, 0.4, 'x');
      g.cy('steel', -0.8, 1.5, -0.3, 0.15, 0.5, 20); g.cy('steel', 0.3, 1.5, 0.2, 0.15, 0.5, 20); for (const x of [-1.2, -0.2, 0.9]) g.tor('steel', x, 0.92, 0.48, 0.505, 0.02, 'x', 48, 6);
      g.box('body', 0.25, 1.72, 0.9, 1.05, 1.16, 0.22); g.box('dark', 0.25, 1.95, 1.015, 0.74, 0.44, 0.02); g.box('led', 0.15, 2.04, 1.03, 0.4, 0.045, 0.01); g.box('led', 0.05, 1.93, 1.03, 0.2, 0.03, 0.01); g.box('led', 0.2, 1.85, 1.03, 0.5, 0.03, 0.01);
    },
    sym(c) { for (const y of [-30, 30]) { c.beginPath(); c.roundRect(-75, y - 22, 150, 44, 22); c.stroke(); c.save(); c.lineWidth *= 0.7; poly(c, [-60, y], [-26, y], [-16, y - 12], [4, y + 12], [14, y], [60, y]); c.restore(); } },
    tag2: [-84, 36, 'right'],
  },
  tank: {
    label: 'Tank', mtbf: 60, vessel: true,
    n3: ({ R = 1.5, h = 4, fy = 0.92, ly = 1.5, ry = 1.5, gy }) => ({ front: [0, fy, R + 0.12, 'z'], left: [-R - 0.12, ly, 0, '-x'], right: [R + 0.12, ry, 0, 'x'], top: [0, 0.95 + h + R * 0.36 + 0.2, 0, 'y'], gas: [R + 0.12, gy ?? 0.95 + h * 0.8, 0, 'x'] }),
    n2: ({ w2 = 80, h2 = 180 }) => ({ top: [0, -h2 / 2], bot: [0, h2 / 2], botL: [-w2 / 4, h2 / 2 - 2], botR: [w2 / 4, h2 / 2 - 2], left: [-w2 / 2, 60], left2: [-w2 / 2, 20], gas: [w2 / 2, -40], right: [w2 / 2, 40] }), size2: ({ w2 = 80, h2 = 180 }) => [w2 + 4, h2 + 6],
    build(g, { R = 1.5, h = 4, use = [], fy = 0.92, ly = 1.5, ry = 1.5, gy, psv, rail = true }) {
      for (let i = 0; i < 4; i++) { const a = P / 4 + (i * P) / 2; g.box('steel', Math.cos(a) * R * 0.8, 0.48, Math.sin(a) * R * 0.8, 0.16, 0.96, 0.16); g.box('base', Math.cos(a) * R * 0.8, 0.04, Math.sin(a) * R * 0.8, 0.4, 0.08, 0.4); }
      g.dome('body', 0, 0.96, 0, R, 0.34, '-y'); g.cy('body', 0, 0.95 + h / 2, 0, R, h, 72); g.dome('body', 0, 0.94 + h, 0, R, 0.36); for (const k of [0.02, 0.34, 0.66, 0.98]) g.cy('steel', 0, 0.95 + h * k, 0, R * 1.012, 0.05, 72);
      g.cy('steel', 0, 0.95 + h + R * 0.36 + 0.02, 0, 0.18, 0.3, 24); g.cy('steel', 0, 0.95 + h + R * 0.36 + 0.16, 0, 0.29, 0.07, 28);
      if (R > 1) { g.cz('steel', R * 0.42, 1.9, R * 0.9, 0.34, 0.3, 32); g.cz('body', R * 0.42, 1.9, R * 0.9 + 0.17, 0.29, 0.06, 32); }
      if (rail && R > 0.8) g.ringRail(0, 0, R * 0.93, 0.95 + h + 0.12); g.ladder(-R - 0.14, 0, 0.1, 0.95 + h + (R > 0.8 ? 1.1 : 0.2), 'x');
      if (use.includes('front')) g.nozzle(0, fy, R + 0.14, 'z', 0.17, 0.5); if (use.includes('left')) g.nozzle(-R - 0.14, ly, 0, '-x', 0.15, 0.4); if (use.includes('right')) g.nozzle(R + 0.14, ry, 0, 'x', 0.16, 0.4); if (use.includes('gas')) g.nozzle(R + 0.14, gy ?? 0.95 + h * 0.8, 0, 'x', 0.13, 0.4);
      if (psv) { const y = 0.95 + h + R * 0.3; g.cy('steel', R * 0.45, y + 0.2, 0, 0.07, 0.5, 16); g.cy('main', R * 0.45, y + 0.6, 0, 0.12, 0.42, 20); g.cx('steel', R * 0.45 + 0.2, y + 0.42, 0, 0.08, 0.3, 16); }
    },
    sym(c, { w2 = 80, h2 = 180 }) { drum(c, w2, h2); c.stroke(); c.save(); c.lineWidth *= 0.6; const k = Math.min(w2, h2) * 0.32; poly(c, [-w2 / 2, -h2 / 2 + k], [w2 / 2, -h2 / 2 + k]); poly(c, [-w2 / 2, h2 / 2 - k], [w2 / 2, h2 / 2 - k]); c.restore(); },
    tag2: ({ w2 = 80 }) => [-w2 / 2 - 10, -4, 'right'],
  },
  hx: {
    label: 'Plate heat exchanger', mtbf: 14,
    n3: () => ({ hi: [-1.14, 1.9, 0.24, '-x'], ho: [-1.14, 0.92, 0.24, '-x'], co: [1.04, 1.9, -0.24, 'x'], ci: [1.04, 0.92, -0.24, 'x'] }), n2: () => ({ hi: [-60, -35], ho: [-60, 35], co: [60, -35], ci: [60, 35] }), size2: () => [124, 114],
    build(g) {
      g.box('base', 0, 0.12, 0, 2.5, 0.24, 1.25); g.box('body', -0.85, 1.35, 0, 0.14, 2.24, 1.08); g.box('body', 0.75, 1.35, 0, 0.14, 2.24, 1.08); for (let i = 0; i < 21; i++) g.box(i % 2 ? 'steel' : 'main', -0.75 + i * 0.071, 1.32, 0, 0.045, 1.9 - (i % 2) * 0.05, 0.88);
      for (const y of [2.4, 0.34]) g.cx('steel', -0.05, y, 0, 0.05, 1.8, 12); for (const s of [-0.5, 0.5]) for (let i = 0; i < 5; i++) { g.cx('steel', -0.05, 0.5 + i * 0.42, s, 0.032, 1.9, 10); g.cx('dark', 0.88, 0.5 + i * 0.42, s, 0.055, 0.1, 6); g.cx('dark', -0.98, 0.5 + i * 0.42, s, 0.055, 0.1, 6); }
      for (const y of [0.92, 1.9]) { g.nozzle(-1.16, y, 0.24, '-x', 0.15, 0.24); g.nozzle(1.06, y, -0.24, 'x', 0.15, 0.24); }
    },
    sym(c) { c.strokeRect(-60, -55, 120, 110); c.save(); c.lineWidth *= 0.6; for (let i = 1; i < 8; i++) poly(c, [-60 + i * 15, -55], [-60 + i * 15, 55]); c.restore(); }, tag2: [0, -69, 'center'],
  },
  racks: {
    label: 'Server hall', mtbf: 0,
    n3: ({ n = 6 }) => ({ in: [n * 0.9 - 0.2, 3.6, -1.9, 'x'], out: [-1.0, 3.9, 1.5, '-x'] }), n2: () => ({ in: [-90, -60], out: [30, -95] }), size2: () => [184, 194],
    build(g, { n = 6 }) {
      g.box('base', (n - 1) * 0.45, 0.1, 0, n * 0.9 + 0.5, 0.2, 2.5);
      for (let i = 0; i < n; i++) { const X = i * 0.9; g.box('body', X, 1.45, 0, 0.84, 2.5, 1.7); g.box('dark', X, 1.45, 0.855, 0.72, 2.34, 0.02); for (let k = 0; k < 13; k++) { g.box('base', X, 0.45 + k * 0.165, 0.868, 0.62, 0.1, 0.015); g.box('led', X - 0.2 + (((k * 7 + i * 3) % 5) * 0.09), 0.45 + k * 0.165, 0.885, 0.09, 0.03, 0.01); }
        g.cy('main', X - 0.18, 3.14, -0.7, 0.055, 0.86, 14); g.cz('main', X - 0.18, 3.56, -1.28, 0.055, 1.2, 14); g.cy('aux', X + 0.18, 3.28, 0.6, 0.055, 1.12, 14); g.cz('aux', X + 0.18, 3.85, 1.03, 0.055, 0.9, 14); }
      g.cx('main', (n * 0.9 - 0.8) / 2, 3.6, -1.9, 0.15, n * 0.9 - 0.2, 24); g.cx('aux', (n * 0.9 - 1.4) / 2, 3.9, 1.5, 0.15, n * 0.9 - 0.1, 24); g.nozzle(n * 0.9 - 0.18, 3.6, -1.9, 'x', 0.16, 0.1); g.nozzle(-1.02, 3.9, 1.5, '-x', 0.16, 0.1);
      for (const x of [0, n * 0.9 - 0.9]) { g.box('steel', x, 1.75, -1.9, 0.08, 3.4, 0.08); g.box('steel', x, 1.9, 1.5, 0.08, 3.7, 0.08); }
    },
    sym(c) { for (let i = 0; i < 4; i++) { c.strokeRect(-90 + i * 46, -95, 40, 190); c.save(); c.lineWidth *= 0.6; for (let k = 0; k < 8; k++) poly(c, [-83 + i * 46, -77 + k * 21], [-57 + i * 46, -77 + k * 21]); c.restore(); } }, tag2: [0, 122, 'center'],
  },
  reactor: {
    label: 'Bioreactor', mtbf: 10, vessel: true,
    n3: ({ R = 1.9 }) => ({ feed: [-R - 0.14, 4.6, 0, '-x'], dose: [-R * 0.866 - 0.14, 5.0, -R * 0.5, '-x'], air: [0, 1.75, R + 0.14, 'z'], ji: [R + 0.2, 2.2, 0, 'x'], jo: [R + 0.2, 4.4, 0, 'x'], drain: [0, 1.75, -R - 0.14, '-z'], vent: [0.9, 7.0, 0, 'y'] }),
    n2: () => ({ feed: [-75, -90], dose: [-75, -130], air: [-30, 146], drain: [30, 146], ji: [75, 60], jo: [75, -60], vent: [40, -136] }), size2: () => [156, 330],
    build(g, { R = 1.9, psv }) {
      const h = 4.5, b = 1.5; for (let i = 0; i < 4; i++) { const a = P / 4 + (i * P) / 2; g.box('steel', Math.cos(a) * R * 0.86, 0.85, Math.sin(a) * R * 0.86, 0.2, 1.7, 0.2); g.box('base', Math.cos(a) * R * 0.86, 0.05, Math.sin(a) * R * 0.86, 0.5, 0.1, 0.5); }
      g.dome('body', 0, b, 0, R, 0.42, '-y'); g.cy('body', 0, b + h / 2, 0, R, h, 96); g.dome('body', 0, b + h, 0, R, 0.36); g.cy('body', 0, b + 1.55, 0, R + 0.09, 2.7, 96); for (const y of [b + 0.2, b + 2.9]) g.tor('steel', 0, y, 0, R + 0.06, 0.05, 'y', 80, 8); g.cy('steel', 0, b + h, 0, R + 0.1, 0.14, 80); for (let i = 0; i < 28; i++) { const a = (i / 28) * 2 * P; g.cy('dark', Math.cos(a) * (R + 0.04), b + h + 0.1, Math.sin(a) * (R + 0.04), 0.035, 0.12, 8); }
      const t = b + h + R * 0.36; g.cy('steel', 0, t + 0.1, 0, 0.36, 0.4, 32); g.cy('body', 0, t + 0.5, 0, 0.3, 0.5, 32); g.cy('steel', 0, t + 0.78, 0, 0.42, 0.08, 32); g.cy('main', 0, t + 1.35, 0, 0.36, 1.05, 40); for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * P; g.box('main', Math.cos(a) * 0.38, t + 1.35, -Math.sin(a) * 0.38, 0.08, 0.9, 0.025, a); } g.cy('dark', 0, t + 1.94, 0, 0.34, 0.14, 36);
      g.spinning([0, t + 0.5, 0], [0, 1, 0], () => { g.box('dark', 0, t + 0.86, 0, 0.7, 0.06, 0.1); });
      g.cz('steel', 0, 3.5, R + 0.06, 0.34, 0.16, 36); g.cz('dark', 0, 3.5, R + 0.15, 0.25, 0.02, 32); g.cz('led', 0, 3.5, R + 0.155, 0.2, 0.02, 32);
      // platform
      const py = 4.75, pr = R + 1.0; g.add('steel', new (g.Ring)(R + 0.16, pr, 64, 2), g.mat(0, py, 0, -P / 2)); g.add('steel', new (g.Ring)(R + 0.16, pr, 64, 2), g.mat(0, py - 0.08, 0, P / 2)); g.tor('steel', 0, py - 0.05, 0, pr, 0.05, 'y', 72, 6); g.ringRail(0, 0, pr - 0.05, py); for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * P + 0.5; g.box('steel', Math.cos(a) * (pr - 0.25), py / 2, Math.sin(a) * (pr - 0.25), 0.12, py, 0.12); } g.ladder(Math.cos(0.9) * (pr + 0.1), Math.sin(0.9) * (pr + 0.1), 0, py + 1.0);
      g.nozzle(-R - 0.16, 4.6, 0, '-x', 0.12, 0.3); g.nozzle(-R * 0.866 - 0.16, 5.0, -R * 0.5, '-x', 0.08, 0.3); g.nozzle(0, 1.75, R + 0.16, 'z', 0.12, 0.3); g.nozzle(0, 1.75, -R - 0.16, '-z', 0.15, 0.3); g.nozzle(R + 0.22, 2.2, 0, 'x', 0.14, 0.3); g.nozzle(R + 0.22, 4.4, 0, 'x', 0.14, 0.3); g.nozzle(0.9, 7.02, 0, 'y', 0.1, 0.6);
      if (psv) { g.cy('steel', -0.9, 6.75, 0.3, 0.07, 0.6, 16); g.cy('main', -0.9, 7.2, 0.3, 0.12, 0.42, 20); }
    },
    sym(c) { drum(c, 150, 300); c.stroke(); c.save(); c.lineWidth *= 0.7; poly(c, [-86, -40], [-86, 110], [86, 110], [86, -40]); poly(c, [0, -160], [0, 80]); c.strokeRect(-20, -200, 40, 40); for (const y of [80, 10]) { poly(c, [-38, y - 9], [0, y], [38, y - 9]); poly(c, [-38, y + 9], [0, y], [38, y + 9]); } c.setLineDash([10, 7]); poly(c, [-75, -62], [75, -62]); c.restore(); }, tag2: [-90, 140, 'right'],
  },
  compressor: {
    label: 'Compressor', mtbf: 1.8,
    n3: () => ({ in: [-1.74, 1.2, 0, '-x'], out: [1.74, 1.2, 0, 'x'] }), n2: () => ({ in: [-35, 0], out: [35, 0] }), size2: () => [74, 74],
    build(g) {
      g.box('base', 0, 0.15, 0, 3.3, 0.3, 1.8); for (const x of [-1.55, 1.55]) for (const z of [-0.8, 0.8]) g.box('steel', x, 1.25, z, 0.1, 1.95, 0.1); for (const z of [-0.8, 0.8]) g.box('steel', 0, 2.25, z, 3.2, 0.1, 0.1); for (const x of [-1.55, 1.55]) g.box('steel', x, 2.25, 0, 0.1, 0.1, 1.7);
      g.cx('body', 0.75, 1.0, 0.1, 0.46, 1.1, 48); for (let i = 0; i < 9; i++) g.tor('body', 0.33 + i * 0.105, 1.0, 0.1, 0.47, 0.03, 'x', 48, 6); g.cx('dark', 1.33, 1.0, 0.1, 0.42, 0.1, 40); g.box('body', 0.75, 1.52, 0.1, 0.5, 0.2, 0.45);
      g.spinning([0.08, 1.0, 0.1], [1, 0, 0], () => { g.cx('steel', 0.08, 1.0, 0.1, 0.26, 0.18, 28); for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * P; g.cx('dark', -0.03, 1.0 + Math.cos(a) * 0.17, 0.1 + Math.sin(a) * 0.17, 0.035, 0.08, 8); } });
      g.box('body', -0.5, 1.0, 0.1, 0.7, 0.86, 0.86); g.cx('steel', -0.98, 1.05, 0.1, 0.33, 0.26, 36); g.cx('body', -0.5, 1.5, 0.1, 0.24, 0.8, 32); g.cy('body', -1.1, 1.2, -0.45, 0.28, 1.6, 36); g.dome('body', -1.1, 2.0, -0.45, 0.28, 0.4); g.box('steel', -0.5, 0.42, 0.1, 0.9, 0.3, 0.8); g.box('steel', 0.75, 0.42, 0.1, 0.9, 0.3, 0.7);
      g.box('body', 1.2, 1.5, -0.72, 0.6, 1.1, 0.2); g.box('dark', 1.2, 1.7, -0.6, 0.42, 0.3, 0.02); g.box('led', 1.15, 1.74, -0.59, 0.24, 0.03, 0.01);
      g.cx('steel', -1.45, 1.2, 0, 0.13, 0.62, 24); g.cx('steel', 1.4, 1.2, 0, 0.13, 0.7, 24); g.nozzle(-1.76, 1.2, 0, '-x', 0.13, 0.1); g.nozzle(1.76, 1.2, 0, 'x', 0.13, 0.1);
    },
    sym(c) { c.beginPath(); c.arc(0, 0, 35, 0, 7); c.stroke(); poly(c, [-24, -25], [33, -11]); poly(c, [-24, 25], [33, 11]); }, tag2: [0, 58, 'center'],
  },
  filter: {
    label: 'Sterile filter', mtbf: 5,
    n3: () => ({ in: [-0.5, 1.2, 0, '-x'], out: [0.5, 2.3, 0, 'x'] }), n2: () => ({ in: [-30, 0], out: [30, 0] }), size2: () => [64, 84],
    build(g) { g.box('base', 0, 0.06, 0, 0.9, 0.12, 0.9); for (let i = 0; i < 3; i++) { const a = (i / 3) * 2 * P + 0.5; g.box('steel', Math.cos(a) * 0.26, 0.48, Math.sin(a) * 0.26, 0.07, 0.9, 0.07); } g.dome('body', 0, 0.96, 0, 0.34, 0.4, '-y'); g.cy('body', 0, 1.72, 0, 0.34, 1.54, 40); g.dome('body', 0, 2.48, 0, 0.34, 0.5); g.cy('steel', 0, 1.02, 0, 0.42, 0.1, 40); g.cy('steel', 0, 1.42, 0, 0.42, 0.09, 40); for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * P; g.cy('dark', Math.cos(a) * 0.38, 1.49, Math.sin(a) * 0.38, 0.025, 0.1, 6); } g.cy('steel', 0, 2.75, 0, 0.05, 0.25, 12); g.cz('body', 0, 2.95, 0.04, 0.13, 0.06, 28); g.cz('dark', 0, 2.95, 0.075, 0.1, 0.01, 24); g.nozzle(-0.52, 1.2, 0, '-x', 0.11, 0.25); g.nozzle(0.52, 2.3, 0, 'x', 0.11, 0.25); },
    sym(c) { c.strokeRect(-30, -40, 60, 80); c.save(); c.setLineDash([6, 5]); poly(c, [0, -40], [0, 40]); c.restore(); }, tag2: [0, 62, 'center'],
  },
  centrifuge: {
    label: 'Centrifuge', mtbf: 2.5,
    n3: () => ({ in: [0, 2.7, 0, 'y'], out: [1.0, 1.1, 0, 'x'] }), n2: () => ({ in: [0, -45], out: [45, 0] }), size2: () => [94, 94],
    build(g) { g.box('base', 0, 0.15, 0, 2.0, 0.3, 1.8); g.box('body', 0, 0.75, 0, 1.2, 0.9, 1.1); g.cy('body', 0, 1.5, 0, 0.78, 0.7, 64); g.cy('steel', 0, 1.86, 0, 0.84, 0.08, 64); g.cy('body', 0, 2.1, 0, 0.72, 0.42, 64, 0.34); g.cy('steel', 0, 2.45, 0, 0.14, 0.4, 24); g.cy('steel', 0, 2.62, 0, 0.23, 0.07, 28); for (let i = 0; i < 10; i++) { const a = (i / 10) * 2 * P; g.box('dark', Math.cos(a) * 0.86, 1.8, -Math.sin(a) * 0.86, 0.1, 0.2, 0.08, a); } g.cz('main', 0.0, 0.85, 1.0, 0.3, 0.8, 36); g.cz('dark', 0, 0.85, 1.42, 0.28, 0.08, 32); g.nozzle(1.02, 1.1, 0, 'x', 0.12, 0.5); },
    sym(c) { c.beginPath(); c.arc(0, 0, 45, 0, 7); c.stroke(); poly(c, [-26, 22], [0, -24], [26, 22], [-26, 22]); poly(c, [0, -24], [0, 22]); }, tag2: [0, 70, 'center'],
  },
  column: {
    label: 'Distillation column', mtbf: 45, vessel: true,
    n3: ({ R = 1 }) => ({ feed: [-R - 0.14, 6.4, 0, '-x'], vap: [0, 12.75, 0, 'y'], reflux: [R + 0.14, 10.2, 0, 'x'], boil: [-R - 0.14, 3.2, 0, '-x'], bot: [0, 1.9, R + 0.14, 'z'] }), n2: () => ({ feed: [-40, -20], vap: [0, -300], reflux: [40, -220], boil: [-40, 180], bot: [0, 300] }), size2: () => [84, 604],
    build(g, { R = 1, psv }) {
      g.cy('base', 0, 0.1, 0, R + 0.45, 0.2, 64); g.cy('body', 0, 0.75, 0, R + 0.1, 1.3, 64); g.cy('body', 0, 6.7, 0, R, 10.6, 72); g.dome('body', 0, 11.99, 0, R, 0.42); g.cy('steel', 0, 1.42, 0, R + 0.14, 0.08, 64); for (let i = 0; i < 9; i++) g.cy('steel', 0, 2.2 + i * 1.15, 0, R * 1.012, 0.045, 72);
      for (const [y, a0] of [[5.0, 0], [8.4, 0], [11.4, 0]]) { g.add('steel', new (g.Ring)(R + 0.03, R + 0.95, 56, 2), g.mat(0, y, 0, -P / 2)); g.add('steel', new (g.Ring)(R + 0.03, R + 0.95, 56, 2), g.mat(0, y - 0.08, 0, P / 2)); g.tor('steel', 0, y - 0.04, 0, R + 0.95, 0.05, 'y', 64, 6); g.ringRail(0, 0, R + 0.9, y); for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * P + 0.3; g.add('steel', new (g.Box)(0.95, 0.06, 0.06), g.mat(Math.cos(a) * (R + 0.45), y - 0.3, Math.sin(a) * (R + 0.45), 0, -a, 0.55)); } }
      g.ladder(0.55, R + 0.55, 0.2, 5.9); g.ladder(-0.55, R + 0.55, 5, 9.3); g.ladder(0.55, R + 0.55, 8.4, 12.3); for (const y of [5.9, 9.3]) { g.cz('steel', 0, y, R + 0.05, 0.36, 0.3, 36); g.cz('body', 0, y, R + 0.22, 0.31, 0.06, 36); }
      g.cy('steel', 0, 12.5, 0, 0.2, 0.4, 24); g.cy('steel', 0, 12.7, 0, 0.33, 0.07, 28); g.nozzle(-R - 0.16, 6.4, 0, '-x', 0.14, 0.3); g.nozzle(R + 0.16, 10.2, 0, 'x', 0.12, 0.3); g.nozzle(-R - 0.16, 3.2, 0, '-x', 0.2, 0.3); g.nozzle(0, 1.9, R + 0.16, 'z', 0.17, 0.3);
      if (psv) { g.cy('steel', 0.5, 12.5, 0.2, 0.07, 0.7, 16); g.cy('main', 0.5, 13.0, 0.2, 0.12, 0.42, 20); }
    },
    sym(c) { drum(c, 80, 600); c.stroke(); c.save(); c.lineWidth *= 0.7; for (let i = 0; i < 12; i++) { const y = -200 + i * 36; poly(c, [i % 2 ? -40 : -24, y], [i % 2 ? 24 : 40, y]); } c.restore(); }, tag2: [50, 262, 'left'],
  },
  stx: {
    label: 'Shell and tube exchanger', mtbf: 12,
    n3: ({ y = 0 }) => ({ st: [1.0, y + 1.78, 0, 'y'], sb: [-1.0, y + 0.9, 0.72, 'z'], ti: [-2.42, y + 1.15, 0, '-x'], to: [-2.42, y + 0.62, 0, '-x'] }), n2: ({ flip }) => ({ st: [flip ? 36 : -36, 0], sb: [flip ? -36 : 36, 0], ti: [0, 36], to: [0, -36] }), size2: () => [76, 76],
    build(g, { y = 0 }) { for (const x of [-1.1, 1.2]) { g.box('steel', x, y + 0.24, 0, 0.22, 0.46, 0.9); g.box('base', x, y + 0.04, 0, 0.4, 0.08, 1.2); } g.cx('body', 0.1, y + 0.9, 0, 0.6, 3.6, 64); g.dome('body', 1.9, y + 0.9, 0, 0.6, 0.42, 'x'); g.cx('steel', -1.72, y + 0.9, 0, 0.72, 0.14, 56); g.cx('body', -2.0, y + 0.9, 0, 0.6, 0.44, 56); g.cx('steel', -2.24, y + 0.9, 0, 0.7, 0.08, 56); for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * P; g.cx('dark', -1.62, y + 0.9 + Math.cos(a) * 0.66, Math.sin(a) * 0.66, 0.035, 0.12, 6); } for (const x of [-0.9, 0.1, 1.1]) g.tor('steel', x, y + 0.9, 0, 0.605, 0.025, 'x', 56, 6); g.nozzle(1.0, y + 1.8, 0, 'y', 0.2, 0.36); g.nozzle(-1.0, y + 0.9, 0.74, 'z', 0.15, 0.26); g.nozzle(-2.44, y + 1.15, 0, '-x', 0.12, 0.2); g.nozzle(-2.44, y + 0.62, 0, '-x', 0.12, 0.2); },
    sym(c) { c.beginPath(); c.arc(0, 0, 36, 0, 7); c.stroke(); poly(c, [0, 36], [0, 20], [-16, 8], [16, -8], [0, -20], [0, -36]); }, tag2: [44, 34, 'left'],
  },
  hdrum: {
    label: 'Reflux drum', mtbf: 50, vessel: true,
    n3: ({ y = 0 }) => ({ top: [-1.0, y + 2.02, 0, 'y'], bot: [1.0, y + 0.12, 0, '-y'] }), n2: () => ({ top: [0, -32], bot: [0, 32] }), size2: () => [166, 68],
    build(g, { y = 0, psv }) { for (const x of [-1.0, 1.0]) g.box('steel', x === 1 ? 1.35 : x, y + 0.24, 0, 0.18, 0.5, 1.0); g.cx('body', 0, y + 1.05, 0, 0.75, 3.0, 64); g.dome('body', 1.5, y + 1.05, 0, 0.75, 0.42, 'x'); g.dome('body', -1.5, y + 1.05, 0, 0.75, 0.42, '-x'); for (const x of [-1.5, 0, 1.5]) g.tor('steel', x, y + 1.05, 0, 0.755, 0.025, 'x', 64, 6); g.nozzle(-1.0, y + 2.04, 0, 'y', 0.14, 0.26); g.nozzle(1.0, y + 0.1, 0, '-y', 0.14, 0.26); if (psv) { g.cy('steel', 0.5, y + 1.95, 0, 0.07, 0.4, 16); g.cy('main', 0.5, y + 2.3, 0, 0.12, 0.4, 20); } },
    sym(c) { c.save(); c.rotate(P / 2); drum(c, 64, 160); c.stroke(); c.restore(); c.save(); c.lineWidth *= 0.7; c.setLineDash([10, 7]); poly(c, [-74, 4], [74, 4]); c.restore(); }, tag2: [92, 6, 'left'],
  },
  stack: {
    label: 'Electrolyser stack', mtbf: 7,
    n3: () => ({ power: [-2.42, 1.3, 0, '-x'], h2: [2.42, 1.9, -0.35, 'x'], o2: [2.42, 1.9, 0.35, 'x'], lye: [2.42, 0.72, 0, 'x'] }), n2: () => ({ power: [-80, 0], h2: [80, -24], o2: [80, 0], lye: [80, 24] }), size2: () => [164, 74],
    build(g) { for (const x of [-1.8, 1.8]) { g.box('steel', x, 0.3, 0, 0.3, 0.5, 1.4); g.box('base', x, 0.04, 0, 0.6, 0.08, 1.7); } for (const z of [-0.6, 0.6]) g.box('steel', 0, 0.5, z, 4.2, 0.14, 0.14); for (const x of [-2.1, 2.1]) g.cx('body', x, 1.35, 0, 0.98, 0.24, 72); for (let i = 0; i < 38; i++) { const x = -1.92 + i * 0.1035; g.cx(i % 2 ? 'steel' : i % 6 === 0 ? 'main' : 'body', x, 1.35, 0, i % 2 ? 0.86 : 0.9, 0.07, 56); } for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * P + P / 8; g.cx('steel', 0, 1.35 + Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0.035, 4.5, 10); for (const s of [-1, 1]) g.cx('dark', s * 2.26, 1.35 + Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0.08, 0.08, 6); } g.nozzle(2.44, 1.9, -0.35, 'x', 0.12, 0.3); g.nozzle(2.44, 1.9, 0.35, 'x', 0.12, 0.3); g.nozzle(2.44, 0.72, 0, 'x', 0.14, 0.3); g.box('dark', -2.3, 1.3, 0, 0.2, 0.34, 0.34); },
    sym(c) { c.strokeRect(-80, -35, 160, 70); c.save(); c.lineWidth *= 0.6; for (let i = 1; i < 15; i++) poly(c, [-80 + i * 10.7, -35], [-80 + i * 10.7, 35]); c.restore(); }, tag2: [0, 58, 'center'],
  },
  transformer: {
    label: 'Transformer and rectifier', mtbf: 35,
    n3: () => ({ out: [1.62, 1.3, 0, 'x'] }), n2: () => ({ out: [50, 0] }), size2: () => [104, 104],
    build(g) { g.box('base', 0, 0.12, 0, 3.2, 0.24, 2.6); g.box('body', -0.2, 1.3, 0, 2.0, 2.0, 1.3); for (const s of [-1, 1]) for (let i = 0; i < 12; i++) g.box('body', -1.05 + i * 0.155, 1.2, s * 0.92, 0.05, 1.7, 0.5); g.cx('body', -0.2, 2.75, -0.2, 0.26, 1.7, 36); for (const x of [-0.8, 0.4]) g.box('steel', x, 2.45, -0.2, 0.08, 0.4, 0.3); for (let i = 0; i < 3; i++) { const x = -0.8 + i * 0.6; for (let k = 0; k < 5; k++) g.cy('steel', x, 2.38 + k * 0.1, 0.35, 0.12 - k * 0.012, 0.06, 20); g.cy('dark', x, 2.95, 0.35, 0.03, 0.2, 10); } g.box('body', 1.2, 1.25, 0, 0.7, 2.0, 1.7); g.box('dark', 1.2, 1.7, 0.86, 0.5, 0.36, 0.02); g.box('led', 1.12, 1.76, 0.875, 0.26, 0.04, 0.01); g.box('dark', 1.58, 1.3, 0, 0.1, 0.34, 0.34); },
    sym(c) { c.strokeRect(-50, -50, 100, 100); c.beginPath(); c.arc(-13, 0, 20, 0, 7); c.stroke(); c.beginPath(); c.arc(13, 0, 20, 0, 7); c.stroke(); }, tag2: [0, 74, 'center'],
  },
  demin: {
    label: 'Water treatment', mtbf: 6,
    n3: () => ({ out: [1.82, 0.92, 0, 'x'] }), n2: () => ({ out: [55, 0] }), size2: () => [114, 104],
    build(g) { g.box('base', 0, 0.12, 0, 3.5, 0.24, 2.2); for (const x of [-1.65, 1.65]) for (const z of [-1.0, 1.0]) g.box('steel', x, 1.45, z, 0.1, 2.5, 0.1); for (const z of [-1, 1]) g.box('steel', 0, 2.7, z, 3.4, 0.1, 0.1); for (const x of [-1.65, 1.65]) g.box('steel', x, 2.7, 0, 0.1, 0.1, 2); for (const x of [-1.1, -0.3]) { g.cy('main', x, 1.35, -0.4, 0.34, 1.7, 40); g.dome('main', x, 2.2, -0.4, 0.34, 0.6); g.dome('main', x, 0.5, -0.4, 0.34, 0.5, '-y'); g.cy('steel', x, 2.45, -0.4, 0.06, 0.2, 12); } for (let i = 0; i < 4; i++) g.cx('body', 0.7, 0.7 + i * 0.42, -0.4, 0.15, 1.6, 28); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) g.cx('steel', 0.7 + s * 0.82, 0.7 + i * 0.42, -0.4, 0.18, 0.08, 28); g.box('body', -0.9, 1.25, 0.8, 1.0, 1.7, 0.3); g.box('dark', -0.9, 1.7, 0.96, 0.7, 0.4, 0.02); g.box('led', -1.0, 1.78, 0.975, 0.4, 0.04, 0.01); g.cx('steel', 1.2, 0.92, 0.0, 0.12, 1.1, 24); g.nozzle(1.84, 0.92, 0, 'x', 0.13, 0.2); },
    sym(c) { c.strokeRect(-55, -50, 110, 100); c.save(); c.lineWidth *= 0.7; for (const x of [-26, 26]) { c.beginPath(); c.roundRect(x - 17, -34, 34, 68, 14); c.stroke(); } c.restore(); }, tag2: [0, 74, 'center'],
  },
  dryer: {
    label: 'Gas dryer', mtbf: 8,
    n3: () => ({ in: [-1.2, 3.2, 0, '-x'], out: [1.2, 3.2, 0, 'x'] }), n2: () => ({ in: [-50, 0], out: [50, 0] }), size2: () => [104, 114],
    build(g) { g.box('base', 0, 0.12, 0, 2.6, 0.24, 1.4); for (const x of [-0.6, 0.6]) { g.cy('steel', x, 0.5, 0, 0.36, 0.55, 36); g.cy('body', x, 1.75, 0, 0.45, 2.0, 48); g.dome('body', x, 2.75, 0, 0.45, 0.45); g.cy('steel', x, 3.05, 0, 0.09, 0.3, 16); for (const y of [0.8, 2.72]) g.cy('steel', x, y, 0, 0.47, 0.05, 48); } g.cx('steel', 0, 3.2, 0, 0.11, 2.2, 24); g.box('body', 0, 1.5, 0.62, 0.5, 0.8, 0.16); g.box('led', 0, 1.7, 0.705, 0.28, 0.04, 0.01); g.nozzle(-1.22, 3.2, 0, '-x', 0.12, 0.1); g.nozzle(1.22, 3.2, 0, 'x', 0.12, 0.1); },
    sym(c) { c.strokeRect(-50, -55, 100, 110); c.save(); c.lineWidth *= 0.7; for (const x of [-22, 22]) { c.beginPath(); c.roundRect(x - 14, -40, 28, 80, 12); c.stroke(); } c.restore(); }, tag2: [0, 78, 'center'],
  },
  bullets: {
    label: 'Hydrogen storage', mtbf: 60, vessel: true,
    n3: () => ({ in: [0, 1.2, 2.62, 'z'] }), n2: () => ({ in: [-80, 0] }), size2: () => [166, 156],
    build(g, { psv }) { for (const z of [-1.7, 0, 1.7]) { for (const x of [-1.7, 1.7]) { g.box('steel', x, 0.45, z, 0.26, 0.9, 1.1); g.box('base', x, 0.05, z, 0.5, 0.1, 1.5); } g.cx('body', 0, 1.5, z, 0.72, 4.8, 64); g.dome('body', 2.4, 1.5, z, 0.72, 0.6, 'x'); g.dome('body', -2.4, 1.5, z, 0.72, 0.6, '-x'); for (const x of [-1.7, 0, 1.7]) g.tor('steel', x, 1.5, z, 0.73, 0.03, 'x', 64, 6); g.cy('steel', 0.9, 2.3, z, 0.07, 0.3, 14); g.cy('main', 0.9, 2.55, z, psv ? 0.12 : 0.07, 0.3, 18); } g.cz('steel', 0, 2.5, 0, 0.08, 3.6, 18); for (const z of [-1.7, 0, 1.7]) g.cy('steel', 0, 2.36, z, 0.08, 0.3, 14); g.cy('steel', 0, 1.8, 2.45, 0.1, 1.3, 18); g.cz('steel', 0, 2.5, 2.15, 0.08, 0.7, 18); g.cz('steel', 0, 1.2, 2.5, 0.1, 0.2, 18); g.nozzle(0, 1.2, 2.64, 'z', 0.12, 0.1); },
    sym(c) { for (const y of [-50, 0, 50]) { c.beginPath(); c.roundRect(-80, y - 19, 160, 38, 19); c.stroke(); } }, tag2: [0, 102, 'center'],
  },
  generic: { // a symbol nobody recognised yet
    label: 'Unknown machine', mtbf: 8,
    n3: () => ({ left: [-1.3, 1.2, 0, '-x'], right: [1.3, 1.2, 0, 'x'], top: [0, 2.5, 0, 'y'] }), n2: () => ({ left: [-50, 0], right: [50, 0], top: [0, -40] }), size2: () => [104, 84],
    build(g) { g.box('base', 0, 0.12, 0, 2.6, 0.24, 1.9); g.box('body', 0, 1.24, 0, 2.2, 2.0, 1.5); for (const x of [-1.02, 1.02]) for (const z of [-0.68, 0.68]) g.box('steel', x, 1.24, z, 0.16, 2.04, 0.16); g.nozzle(-1.3, 1.2, 0, '-x', 0.14, 0.2); g.nozzle(1.3, 1.2, 0, 'x', 0.14, 0.2); g.nozzle(0, 2.5, 0, 'y', 0.14, 0.26); },
    sym(c) { c.strokeRect(-50, -40, 100, 80); c.beginPath(); c.arc(0, -9, 11, Math.PI, Math.PI * 2.4); c.quadraticCurveTo(0, 6, 0, 12); c.stroke(); c.beginPath(); c.arc(0, 21, 2, 0, 7); c.fill(); }, tag2: [0, 58, 'center'],
  },
  frame: {
    label: 'Structure', mtbf: 0, n3: () => ({}), n2: () => ({}),
    build(g, { w = 5.6, d = 4.2, floors = [3.7, 7.2] }) { const T = floors.at(-1); for (const x of [-w / 2, 0, w / 2]) for (const z of [-d / 2, d / 2]) { g.box('steel', x, T / 2, z, 0.2, T, 0.06); g.box('steel', x - 0.09, T / 2, z, 0.03, T, 0.22); g.box('steel', x + 0.09, T / 2, z, 0.03, T, 0.22); g.box('base', x, 0.1, z, 0.6, 0.2, 0.6); }
      for (const y of floors) { g.box('steel', 0, y - 0.02, 0, w + 0.3, 0.05, d + 0.3); for (const z of [-d / 2, d / 2]) g.box('steel', 0, y - 0.16, z, w + 0.2, 0.22, 0.12); for (const x of [-w / 2, 0, w / 2]) g.box('steel', x, y - 0.16, 0, 0.12, 0.22, d); g.rail(-w / 2, -d / 2, w / 2, -d / 2, y); g.rail(w / 2, -d / 2, w / 2, d / 2, y); g.rail(0.2, d / 2, w / 2, d / 2, y); }
      g.ladder(w / 2 + 0.2, 0.8, 0, T + 1, 'x'); for (let i = 0; i < floors.length; i++) { const y0 = i ? floors[i - 1] : 0.2, y1 = floors[i] - 0.25, L = Math.hypot(w / 2, y1 - y0), a = Math.atan2(y1 - y0, w / 2); for (const s of [-1, 1]) g.add('steel', new (g.Box)(L, 0.07, 0.07, 4), g.mat(w / 4, (y0 + y1) / 2, -d / 2, 0, 0, s * a)); } },
  },
  posts: { // under the pipes of plants that were built from a drawing, see supports() in app/adapter.js
    label: 'Pipe supports', mtbf: 0, n3: () => ({}), n2: () => ({}),
    build(g, { posts = [] }) {
      for (const { x, z, top, arms } of posts) {
        g.box('base', x, 0.05, z, 0.42, 0.1, 0.42); g.box('steel', x, top / 2, z, 0.05, top, 0.15); for (const s of [-1, 1]) g.box('steel', x + s * 0.06, top / 2, z, 0.025, top, 0.17);
        for (const [k, off, y, r] of arms) { const a = Math.min(0, off) - r - 0.12, b = Math.max(0, off) + r + 0.12, m = (a + b) / 2, l = b - a; if (k) g.box('steel', x + m, y - 0.05, z, l, 0.1, 0.12); else g.box('steel', x, y - 0.05, z + m, 0.12, 0.1, l); }
      }
    },
  },
  rack: {
    label: 'Pipe rack', mtbf: 0, n3: () => ({}), n2: () => ({}),
    build(g, { len = 28, w = 2.9, levels = [3.3, 4.5], bays = 7 }) { const T = levels.at(-1) + 0.2; for (let i = 0; i <= bays; i++) { const x = -len / 2 + (len * i) / bays; for (const z of [-w / 2, w / 2]) { g.box('steel', x, T / 2, z, 0.2, T, 0.06); g.box('steel', x - 0.09, T / 2, z, 0.03, T, 0.22); g.box('steel', x + 0.09, T / 2, z, 0.03, T, 0.22); g.box('base', x, 0.1, z, 0.6, 0.2, 0.6); } for (const y of levels) g.box('steel', x, y, 0, 0.16, 0.2, w + 0.2); } for (const y of levels) for (const z of [-w / 2, w / 2]) g.box('steel', 0, y, z, len, 0.16, 0.1); },
  },
};
