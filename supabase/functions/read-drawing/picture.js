// What kind of file is it really, and how big is the picture in it? Only the
// content counts, never the name or the type the sender claims.
export const LARGEST = 5_000_000; // bytes
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// { type, width, height }, or null if it is neither PNG nor JPEG.
export function pictureOf(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (PNG.every((b, i) => bytes[i] === b)) {
    if (bytes.length < 45 || view.getUint32(12) !== 0x49484452) return null; // IHDR always comes first
    return sized('image/png', view.getUint32(16), view.getUint32(20));
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < bytes.length;) { // from one marker to the next, until the frame header
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) { i++; continue; } // padding
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return sized('image/jpeg', view.getUint16(i + 7), view.getUint16(i + 5));
    if (marker === 0xd9 || marker === 0xda) return null; // the picture starts and no size was given
    i += 2 + view.getUint16(i + 2);
  }
  return null;
}
const sized = (type, width, height) => (width && height ? { type, width, height } : null);

// Bigger pictures are scaled down by the API before the model sees them, and then
// its coordinates no longer fit. The app sends 2560 x 1440, exactly within the limits.
// https://platform.claude.com/docs/en/build-with-claude/vision-coordinates
export const fits = ({ width, height }) => {
  const w = Math.ceil(width / 28), h = Math.ceil(height / 28);
  return Math.min(width, height) >= 200 && Math.max(w, h) * 28 <= 2576 && w * h <= 4784;
};
