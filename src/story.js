// Small maths helpers shared by the page and the film.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
export const lin = (a, b, x) => clamp((x - a) / (b - a));
export const mix = (a, b, t) => a + (b - a) * t;
