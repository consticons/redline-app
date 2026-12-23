// How well was a drawing read? Compares a reading with the known answer.
// node app/score.mjs cooling my-reading.json
import fs from 'fs';
import { compare } from './compare.mjs';
const [id, file] = process.argv.slice(2), read = (f) => JSON.parse(fs.readFileSync(f));
const { machines, kinds, connections, valves, score } = compare(read(`fixtures/${id}/graph.json`), read(file));
for (const { name, found, of, missing, invented } of [machines, kinds, connections]) {
  console.log(`${name}: ${found} of ${of} found, ${invented.length} invented`); if (missing.length) console.log('   missing ', missing.join(', ')); if (invented.length) console.log('   invented', invented.join(', '));
}
console.log(`Control valves: ${valves.read} read, ${valves.of} on the drawing`);
console.log(`Score ${score} of 100`);
