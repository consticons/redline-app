// Addresses live behind the "#", so a reload works in any folder on any host.
const ROUTES = [
  ['start', /^\/?$/],
  ['drawings', /^\/drawings$/],
  ['check', /^\/check\/([^/]+)$/, 'id'],
  ['plant', /^\/plant\/([^/]+)$/, 'id'],
];

export function match(hash) {
  const path = hash.replace(/^#/, '');
  for (const [name, re, ...keys] of ROUTES) {
    const m = path.match(re);
    if (!m) continue;
    try { return { name, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) }; } catch { return null; }
  }
  return null;
}
export const checkLink = (id) => `#/check/${encodeURIComponent(id)}`;
export const plantLink = (id) => `#/plant/${encodeURIComponent(id)}`;
