// Made-up plants of any size in the plant format, for tests and measurements.
// Every train: tank, two pumps, exchanger, column with condenser, drum and reflux pump,
// reboiler, compressor, product tank, with valves, branches and links to the next sheet.
export function trains(count, { perSheet = 4, sizes = true } = {}) {
  const plant = { format: 'redline', version: 2, id: `trains-${count}`, name: `${count} trains`, sources: [], sheets: [], items: [], lines: [], pipes: [], signals: [], links: [], groups: [], doubts: [] };
  let n = 0, line = 0, last = null; const by = { '*': { by: 'drawing', sure: 1 } }, W = 1684, H = 1190;
  for (let t = 0; t < count; t++) {
    const sheet = `s-${Math.floor(t / perSheet) + 1}`, fresh = !plant.sheets.some((s) => s.id === sheet), rows = Math.min(perSheet, 4), y0 = (t % perSheet) * (H / rows), k = (x, y) => [Math.round(60 + x * (W - 120)), Math.round(y0 + y * (H / rows))];
    if (fresh) plant.sheets.push({ id: sheet, number: `PID-${100 + plant.sheets.length}`, title: ['Feed and separation', 'Purification', 'Finishing', 'Recovery'][plant.sheets.length % 4], size: [W, H] });
    const add = (type, tag, x, y, kind = 'equipment', more = {}) => { const i = { id: `i-${++n}`, kind, type, ...(tag ? { tag: `${tag}-${t + 1}01` } : {}), sheet, at: k(x, y), origin: by, ...more }; plant.items.push(i); return i; };
    const pipe = (a, b, dn, l, more = {}) => { const A = a.item || a, B = b.item || b, p = { id: `p-${++n}`, line: l, from: { item: A.id, ...(a.port ? { port: a.port } : {}) }, to: { item: B.id, ...(b.port ? { port: b.port } : {}) }, sheet, path: [A.at, [B.at[0], A.at[1]], B.at], ...more }; plant.pipes.push(p); return p; };
    const newLine = (dn, phase = 'liquid') => { const l = { id: `l-${++line}`, number: `P-${line}`, props: { phase, ...(sizes ? { dn } : {}) }, origin: by }; plant.lines.push(l); return l.id; };
    const T = (item, port) => ({ item, port });
    const tank = add('tank', 'T', 0.05, 0.5), pa = add('pump', 'P', 0.17, 0.45), pb = add('pump', 'P', 0.17, 0.75), e = add('exchanger', 'E', 0.3, 0.45), c = add('column', 'C', 0.43, 0.5), cond = add('exchanger', 'EC', 0.55, 0.15), drum = add('drum', 'D', 0.66, 0.25), reb = add('exchanger', 'ER', 0.52, 0.8), pr = add('pump', 'PR', 0.74, 0.45), comp = add('compressor', 'K', 0.66, 0.8), prod = add('tank', 'TK', 0.93, 0.55);
    pb.tag += 'B'; pa.tag += 'A'; tank.props = { diameter: 3.2, height: 5 };
    const j = (x, y) => add('junction', null, x, y, 'junction'), v = (type, x, y) => add(type, null, x, y, 'valve'), end = (type, label, x, y) => add(type, null, x, y, 'connector', { label });
    let l = newLine(150); const j1 = j(0.11, 0.5), v1 = v('valve-gate', 0.13, 0.45); pipe(T(tank, 'out'), j1, 150, l); pipe(j1, v1, 150, l); pipe(v1, T(pa, 'in'), 150, l); const v2 = v('valve-gate', 0.13, 0.75); pipe(j1, v2, 150, l); pipe(v2, T(pb, 'in'), 150, l);
    l = newLine(100); const c1 = v('valve-check', 0.2, 0.4), c2 = v('valve-check', 0.2, 0.7), j2 = j(0.23, 0.45), fv = v('valve-globe', 0.26, 0.45); fv.tag = `FV-${t + 1}01`; pipe(T(pa, 'out'), c1, 100, l); pipe(c1, j2, 100, l); pipe(T(pb, 'out'), c2, 100, l); pipe(c2, j2, 100, l); pipe(j2, fv, 100, l); pipe(fv, T(e, 'in1'), 100, l);
    pipe(T(e, 'out1'), T(c, 'in'), 100, newLine(100)); pipe(T(c, 'top'), T(cond, 'in2'), 250, newLine(250, 'gas')); pipe(T(cond, 'out2'), T(drum, 'in'), 100, newLine(100));
    l = newLine(80); pipe(T(drum, 'out'), T(pr, 'in'), 100, newLine(100)); const j3 = j(0.8, 0.4); pipe(T(pr, 'out'), j3, 80, l); pipe(j3, T(c, 'reflux'), 80, newLine(80)); const v3 = v('valve-globe', 0.86, 0.5); pipe(j3, v3, 80, l); pipe(v3, T(prod, 'in'), 80, l);
    pipe(T(c, 'bottom'), T(reb, 'in2'), 150, newLine(150)); pipe(T(reb, 'out2'), T(c, 'boil'), 250, newLine(250, 'gas')); pipe(T(drum, 'vent'), T(comp, 'in'), 80, newLine(80, 'gas')); pipe(T(comp, 'out'), end('connector-delivery', 'Fuel gas', 0.99, 0.8), 80, newLine(80, 'gas'));
    const sv = v('valve-relief', 0.43, 0.05); sv.tag = `SV-${t + 1}01`; pipe(T(c, 'vent'), sv, 50, (l = newLine(50, 'gas'))); pipe(sv, end('connector-waste', undefined, 0.43, 0.01), 50, l);
    for (const [x, m] of [[0.31, e], [0.55, cond]]) { pipe(end('connector-supply', 'Cooling water', x, 0.99), T(m, m === cond ? 'in1' : 'in2'), 100, newLine(100)); pipe(T(m, m === cond ? 'out1' : 'out2'), end('connector-waste', 'Cooling water return', x + 0.02, 0.99), 100, newLine(100)); }
    if (last) { const a = add('connector-sheet', null, 0.99, 0.5, 'connector', { label: 'From before', sheet: last.sheet, at: [W - 20, last.at[1]] }), b = end('connector-sheet', 'From before', 0.005, 0.45), l2 = newLine(100); pipe(T(last, 'out'), a, 100, l2, { sheet: last.sheet }); pipe(b, T(tank, 'in'), 100, l2); plant.links.push({ id: `k-${++n}`, from: a.id, to: b.id }); }
    last = prod;
  }
  return plant;
}
