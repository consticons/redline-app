// Puts the built app and a small starter into "Redline-Demo". Zipped, it runs on any Windows PC by double-click,
// without Node and without internet: npm run demo
import fs from 'fs'; import path from 'path';
const root = path.join(import.meta.dirname, '..'), to = path.join(root, 'Redline-Demo');
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(path.join(root, 'dist'), path.join(to, 'app'), { recursive: true });
fs.cpSync(path.join(root, 'demo'), to, { recursive: true });
fs.copyFileSync(path.join(root, 'tests/plans/steam.pdf'), path.join(to, 'Drawing to upload.pdf'));
console.log(`Ready: ${to}`);
