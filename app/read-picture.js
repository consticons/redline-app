// Reads photos and scans of drawings through the Supabase Edge Function
// "read-drawing". It is switched off until an AI key is set there, see
// docs/SETUP_KI.md. Nothing is sent anywhere before that.
const env = import.meta.env ?? {}; // missing outside of Vite, in tests
const server = { url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_PUBLISHABLE_KEY };

// The picture as it is sent: the sheet of a drawing graph (16:9), as large as the
// model can see without scaling it down again. So positions fit without guessing.
const WIDTH = 2560, HEIGHT = 1440, LARGEST = 5_000_000;
const FILE_MAX = 40_000_000; // bytes of the original, it is only opened here
const WAIT = 420_000; // the function gives up earlier by itself

const TEXT = {
  off: 'Automatic reading of pictures and scans is not available yet. You can build the plant in the editor.',
  visitor: 'You have reached the limit of drawings for today. Please try again tomorrow.',
  day: 'All automatic readings for today are used up. Please try again tomorrow.',
  type: 'This file is not a picture that can be read. Please use PNG, JPEG or WebP.',
  large: 'This picture is too large. Please use one with less than 40 MB.',
  small: 'This picture is too small to read. Please use one that is at least 600 pixels wide.',
  nothing: 'No plant drawing was found in this picture.',
  parts: 'This drawing has too many parts. Redline can show at most 127 machines, lines and valves.',
  slow: 'Reading this drawing took too long. Please try a part of it.',
  net: 'There is no connection to the reading service. Please check your internet connection and try again.',
  failed: 'This drawing could not be read. Please try again.',
};
// message can be shown as it is, reason is one of the keys above.
export class ReadError extends Error {
  constructor(reason) { super(TEXT[reason] ?? TEXT.failed); this.name = 'ReadError'; this.reason = reason in TEXT ? reason : 'failed'; }
}

const address = ({ url }) => `${url.replace(/\/+$/, '')}/functions/v1/read-drawing`;

// Is automatic reading switched on? Never throws.
export async function canReadPictures(at = server) { try { return await ready(at); } catch { return false; } }
async function ready(at) {
  if (!at.url || !at.key) return false;
  try {
    const response = await fetch(address(at), { headers: { apikey: at.key }, signal: AbortSignal.timeout(8000) });
    if (response.ok) return (await response.json()).ready === true;
    if (response.status === 404) return false; // the function was never uploaded
  } catch { /* no answer, or none that makes sense */ }
  throw new ReadError('net');
}

// file: a File or Blob. Resolves to { graph, uncertain, picture }, throws a ReadError,
// or the reason of signal. picture is what was read, 16:9, to lie under the marks.
export async function readPicture(file, { signal, at = server } = {}) {
  if (!at.url || !at.key) throw new ReadError('off');
  const picture = await toSheet(file);
  signal?.throwIfAborted();
  let answer;
  try {
    if (!(await ready(at))) throw new ReadError('off');
    const response = await fetch(address(at), { method: 'POST', headers: { apikey: at.key, 'content-type': picture.type }, body: picture, signal: AbortSignal.any([AbortSignal.timeout(WAIT), ...(signal ? [signal] : [])]) });
    answer = await response.json();
  } catch (e) {
    signal?.throwIfAborted();
    if (e instanceof ReadError) throw e;
    throw new ReadError(e.name === 'TimeoutError' ? 'slow' : e instanceof SyntaxError ? 'failed' : 'net');
  }
  if (!answer?.graph) throw new ReadError(answer?.error);
  return { graph: answer.graph, uncertain: answer.uncertain ?? [], picture };
}

// Puts any picture the browser can open in the middle of a white sheet. This also
// drops everything a photo carries besides the picture, such as the place it was taken.
export async function toSheet(file) {
  if (file.size > FILE_MAX) throw new ReadError('large');
  let image; try { image = await createImageBitmap(file); } catch { throw new ReadError('type'); }
  try {
    if (Math.max(image.width, image.height) < 600) throw new ReadError('small');
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d'); canvas.width = WIDTH; canvas.height = HEIGHT;
    c.fillStyle = '#fff'; c.fillRect(0, 0, WIDTH, HEIGHT); c.imageSmoothingQuality = 'high';
    const k = Math.min(WIDTH / image.width, HEIGHT / image.height), w = image.width * k, h = image.height * k;
    c.drawImage(image, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
    const save = (type, quality) => new Promise((done) => canvas.toBlob(done, type, quality));
    for (const [type, quality] of [['image/png'], ['image/jpeg', 0.92], ['image/jpeg', 0.75]]) { const blob = await save(type, quality); if (blob && blob.size <= LARGEST) return blob; }
    throw new ReadError('large');
  } finally { image.close(); }
}
