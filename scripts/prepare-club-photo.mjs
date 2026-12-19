import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const input = process.argv[2];
if (!input) throw Error('Pass the path to the original team photo.');
const bytes = await readFile(input);
const extension = bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP' ? 'webp'
  : bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'png'
  : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'jpg' : null;
if (!extension) throw Error('Expected a WebP, PNG or JPEG image.');
const name = 'team-photo.' + extension;
await writeFile(path.join('public', name), bytes);
await writeFile('public/club-media.js', `export const teamPhoto = '/${name}';\n`);
console.log('Team photo prepared: ' + name);
