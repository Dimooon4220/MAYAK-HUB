import { cp, mkdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
await mkdir(dist, { recursive: true });
await cp(path.join(root, 'public'), dist, { recursive: true });
await cp(path.join(root, 'src'), path.join(dist, 'src'), { recursive: true });
let config = path.join(root, 'public', 'firebase-config.local.js');
try { await access(config); } catch { config = path.join(root, 'public', 'firebase-config.js'); }
await cp(config, path.join(dist, 'firebase-config.local.js'));
console.log('Статична збірка: ' + dist);
