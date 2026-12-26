// Addresses live behind the "#", so a reload works in any folder on any host.
const ROUTES = [
  ['start', /^\/?$/],
  ['drawings', /^\/drawings$/],
  ['check', /^\/check\/([^/]+)(?:\/([^/]+))?$/, 'id', 'tag'], // tag: the part to start with
  ['plant', /^\/plant\/([^/]+)$/, 'id'],
  ['twin', /^\/3d\/([^/]+)$/, 'id'],
  // only while Supabase is connected
  ['signIn', /^\/sign-in$/], ['signUp', /^\/sign-up$/], ['forgot', /^\/forgot$/], ['newPassword', /^\/new-password$/], ['account', /^\/account$/],
];

export function match(hash) {
  const path = hash.replace(/^#/, '');
  for (const [name, re, ...keys] of ROUTES) {
    const m = path.match(re);
    if (!m) continue;
    try { return { name, params: Object.fromEntries(keys.map((k, i) => [k, m[i + 1] && decodeURIComponent(m[i + 1])])) }; } catch { return null; }
  }
  return null;
}
export const checkLink = (id, tag) => `#/check/${encodeURIComponent(id)}${tag ? `/${encodeURIComponent(tag)}` : ''}`;
export const twinLink = (id) => `#/3d/${encodeURIComponent(id)}`;
export const plantLink = (id) => `#/plant/${encodeURIComponent(id)}`;
