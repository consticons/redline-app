// A page only for work on the 3D part: #trains=10 or #file=/path/to/plant.json
import '@fontsource/b612';
import { Twin } from '../index.js';
import { prepare } from '../prepare.js';
import { trains } from '../test/plants.mjs';
const q = new URLSearchParams(location.hash.slice(1)); let plant = q.get('file') ? await (await fetch(q.get('file'))).json() : trains(+(q.get('trains') || 3)); const t0 = performance.now(), places = await prepare(plant), t1 = performance.now();
const twin = new Twin(document.getElementById('v'), q.has('quality') ? { quality: +q.get('quality') } : {}); await twin.show(plant, places); twin.on('pick', (id) => twin.focus(id)); Object.assign(window, { twin, plant, places, times: { prepare: t1 - t0, show: performance.now() - t1 } });
