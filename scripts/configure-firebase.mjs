import { writeFile } from 'node:fs/promises';
const apiKey = process.env.FIREBASE_WEB_API_KEY;
if (!apiKey) throw Error('Set FIREBASE_WEB_API_KEY first.');
const config = { apiKey, projectId: 'mayak-club-management', authDomain: 'mayak-club-management.firebaseapp.com', storageBucket: 'mayak-club-management.firebasestorage.app', functionsBase: '' };
await writeFile('public/firebase-config.local.js', 'export const firebaseConfig = ' + JSON.stringify(config, null, 2) + ';\n');
console.log('Firebase web configuration written locally.');
