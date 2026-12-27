// What a text on a drawing is: the tag of a machine or valve, a line number, a pipe
// size, the name of a nozzle, or plain words.
export const STEPS = [6, 8, 10, 15, 20, 25, 32, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1200, 1400, 1600, 1800, 2000];
const AREA = '(?:=?[A-Z]{0,3}\\d{1,4}[-.])?', CORE = `${AREA}[A-Z]{1,5}[-–_ ]?\\d{1,6}(?:\\.\\d{1,3})?(?:[-–/. ]?[A-H](?:/[A-H])*)?`;
const TAG = new RegExp(`^${CORE}$`), FIRST = new RegExp(`^(${CORE.replace('[-–_ ]?', '[-–_]?')})(?:\\s*[-–:,]\\s*|\\s+)(\\p{L}.*)$`, 'u'), LAST = new RegExp(`^(\\p{L}.*?)(?:\\s*[-–:,(]\\s*|\\s+)(${CORE.replace('[-–_ ]?', '[-–_]?')})\\)?$`, 'u');
const FORMULA = /^(?:N?H[2-4]|[NO]2|H2O|H2S|CO2|[NS]O[23]|CH4|C\dH\d+|CL2|HNO3|H\dSO4|H\dPO4)$/i, WAY = /^(from|to|von|vom|aus|nach|zu[mr]?)\s|\s(from|to|von|vom|aus|nach|zu[mr]?)$/i;
const DN = /\bDN\s*(\d{1,4})\b/i, INCH = /(?:^|[\s\-(])(\d{1,2}(?:[ -]\d\/\d)?|\d\/\d)\s*(?:"|″|”|''|in(?:ch)?\b)/i;
export const lettersIn = (s) => (s.match(/\p{L}/gu) ?? []).length;

export function sizeIn(s) {
  const d = DN.exec(s); if (d) return Number(d[1]) || null; const i = INCH.exec(s); if (!i) return null;
  const mm = i[1].split(/[ -]/).reduce((v, p) => v + (p.includes('/') ? Number(p.split('/')[0]) / Number(p.split('/')[1]) : Number(p)), 0) * 25.4; return mm > 0 ? STEPS.reduce((a, b) => (Math.abs(b - mm) < Math.abs(a - mm) ? b : a)) : null;
}
// "MNb 47123 75HB13 80", "LR005.19027-80-10H2200 FC 216", '6"-P-1001-A1A': fluid, number, size and pipe class in any order
function lineNumber(s) {
  const dn = sizeIn(s), bare = s.replace(DN, ' ').replace(INCH, ' '), parts = bare.split(/[\s\-–]+/).filter(Boolean); if (/[,;:=%°]/.test(s) || parts.some((p) => /^\p{L}{5,}$/u.test(p) || /^\p{Lu}\p{Ll}{3,}$/u.test(p))) return null;
  const numbered = parts.some((p) => /\d{3,}/.test(p) && !STEPS.includes(Number(p))) || parts.some((p) => /^[A-Z]{1,4}\d{2,}/.test(p)), lettered = parts.some((p) => /[A-Za-z]/.test(p));
  const plain = parts.filter((p) => /^\d+$/.test(p) && STEPS.includes(Number(p)) && Number(p) >= 10), size = dn ?? (plain.length ? Number(plain.find((p) => p !== parts.at(-1)) ?? plain[0]) : null);
  if (!size || !numbered || !lettered || parts.length < (dn ? 1 : 3)) return null;
  const spec = parts.find((p) => /^\d{1,3}[A-Z]{1,4}\d+\w*$/.test(p)) ?? (dn ? parts.slice(1).find((p) => /^[A-Z]\d+[A-Z]\w*$/.test(p)) : undefined), code = parts.map((p) => /^([A-Z][A-Za-z]{0,3})(?=\d|$)/.exec(p)?.[1]).find(Boolean);
  return { dn: size, spec, code };
}

// Texts, sorted. known: tags that a table on the sheet names.
export function sortWords(list, known = new Set()) {
  const texts = list.slice(), end = (t, k) => (t.turned ? [t.x, t.y - (k * t.w) / 2] : [t.x + (k * t.w) / 2, t.y]); // a number that was written in two pieces
  for (const t of list) if (/^[.–-]\w/.test(t.s.trim())) { const [x, y] = end(t, -1), i = texts.findIndex((o) => o !== t && !!o.turned === !!t.turned && /\w$/.test(o.s) && Math.abs(end(o, 1)[0] - x) < 0.5 * t.size && Math.abs(end(o, 1)[1] - y) < 0.5 * t.size); if (i < 0) continue; const o = texts[i], [a, b] = [end(o, -1), end(t, 1)]; texts[i] = { ...t, s: o.s.trim() + t.s.trim(), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, w: o.w + t.w }; texts.splice(texts.indexOf(t), 1); }
  return texts.map((t) => {
    const s = t.s.trim(), w = { ...t, s };
    if (known.has(s)) return { ...w, kind: 'tag', listed: true };
    if (/^N[- ]?\d{1,2}[A-Z]?$/.test(s)) return { ...w, kind: 'nozzle' };
    if (/^\d{1,4}$/.test(s)) return { ...w, kind: STEPS.includes(Number(s)) ? 'size' : 'number', dn: Number(s) };
    const two = /^(\d{1,4})\s*[/x]\s*(\d{1,4})$/.exec(s); if (two && STEPS.includes(Number(two[1])) && STEPS.includes(Number(two[2]))) return { ...w, kind: 'reducer', from: Number(two[1]), to: Number(two[2]) };
    const line = lineNumber(s); if (line) return { ...w, kind: 'line', ...line };
    const dn = sizeIn(s); if (dn) return { ...w, kind: 'size', dn, printed: true };
    if (TAG.test(s) && !FORMULA.test(s)) { const one = s.replace(/(\d)\s+(?=[A-H](?:\/[A-H])*$)/, '$1').replace(/^([A-Z]{1,5}) (?=\d)/, '$1-'); return { ...w, kind: 'tag', s: one, listed: known.has(one) }; } // "P 301 A" is P-301A
    const a = FIRST.exec(s), b = a ? null : LAST.exec(s), tag = a?.[1] ?? b?.[2], name = a?.[2] ?? b?.[1];
    if (tag && TAG.test(tag) && !FORMULA.test(tag) && !WAY.test(name) && lettersIn(name) > 2) return { ...w, kind: 'tag', s: tag, name: name.trim(), listed: known.has(tag) };
    return { ...w, kind: 'text' };
  });
}
export const isValveTag = (s) => /^(?:[\w=]+[-.])?(?:[FLPTHXQASKUZ]?[A-Z]?V|SV|PSV|PRV|RV|NRV|MOV|SDV|ESDV|BDV|AB|AH|AR|AK|AG|C|HA|KH|KL|SA)[- ]?\d/.test(s);

const FLUIDS = [['chilled-water', /chilled|\bchw[sr]?\b|kaltwasser/i], ['cooling-water', /cooling|\bcw[sr]?\b|kühlwasser|\bwk[ab]?\b/i], ['condensate', /condensate|kondensat(?!or)/i], ['steam', /steam|dampf\b|\b[hml]ps\b/i], ['instrument-air', /instrument air|steuerluft|instrumentenluft/i], ['compressed-air', /compressed air|druckluft|plant air/i], ['nitrogen', /nitrogen|stickstoff|\bn2\b/i], ['fuel', /fuel|natural gas|erdgas|brennstoff|heizöl/i], ['power', /\bpower\b|strom\b|\bkv\b/i], ['refrigerant', /refrigerant|kältemittel|\bsole\b|\bbrine\b|glycol|glykol/i], ['water', /water|wasser/i]];
export const utilityOf = (s) => FLUIDS.find(([, re]) => re.test(s ?? ''))?.[0] ?? null;
export const WASTE = /drain|vent\b|flare|sewer|waste|abwasser|abluft|abgas|entlüft|entleer|kanal|exhaust|atmosph|blow.?down|to safe|fackel|rücklauf|return/i;
