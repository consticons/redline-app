// Puts the built app and a small starter into "Redline-Demo". Zipped, it runs on any Windows PC by double-click,
// without Node and without internet: npm run demo
import fs from 'fs'; import path from 'path';
const root = path.join(import.meta.dirname, '..'), to = path.join(root, 'Redline-Demo');
try { fs.rmSync(to, { recursive: true, force: true }); } catch { console.error('Close the Redline window first, then try again.'); process.exit(1); }
fs.cpSync(path.join(root, 'dist'), path.join(to, 'app'), { recursive: true });
fs.cpSync(path.join(root, 'demo'), to, { recursive: true });
fs.copyFileSync(path.join(root, 'tests/plans/steam.pdf'), path.join(to, 'Drawing to upload.pdf'));
console.log(`Ready: ${to}`);
