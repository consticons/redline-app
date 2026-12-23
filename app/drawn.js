// Where a line or a valve is on a drawing that somebody brought along. In the plant
// it starts at a fixed nozzle, so its path can differ from the drawing. Once it was
// changed by hand, only the new place counts.
export const pathOn = (l) => (l.drawn?.now === String(l.path) ? l.drawn.path : l.path);
export const spotOn = (v) => (v.drawn?.now === `${v.x},${v.y}` ? v.drawn.at : [v.x, v.y]);
export const onDrawing = (g) => ({ ...g, lines: g.lines.map((l) => ({ ...l, path: pathOn(l) })), valves: g.valves.map((v) => { const [x, y] = spotOn(v); return { ...v, x, y }; }) });
