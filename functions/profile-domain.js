import { allowedRoles } from './domain.js';
const text = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : null;
export function validateProfile(data, email, now = new Date()) {
  if (!data || !allowedRoles.includes(data.requestedRole) || data.consent !== true || typeof email !== 'string') return null;
  const firstName = text(data.firstName, 80), lastName = text(data.lastName, 80);
  const phone = text(data.phone ?? '', 30);
  if (!firstName || !lastName || phone === null) return null;
  if ((data.requestedRole !== 'player' || phone) && !/^\+?[\d\s()-]{9,20}$/.test(phone)) return null;
  const result = { requestedRole: data.requestedRole, status: 'pending', firstName, lastName, phone, email, consent: true };
  if (data.requestedRole === 'player') {
    const birth = text(data.birthDate, 10), date = new Date((birth || '') + 'T00:00:00Z');
    if (!birth || Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== birth ||
      date > now || date.getUTCFullYear() < 1900) return null;
    result.birthDate = birth;
    result.groupName = text(data.groupName, 100);
    if (!result.groupName) return null;
  }
  if (data.requestedRole === 'parent') {
    result.childName = text(data.childName, 160);
    if (!result.childName) return null;
  }
  if (['player','parent'].includes(data.requestedRole)) {
    result.inviteCode = text(data.inviteCode, 100);
    if (!result.inviteCode) return null;
  }
  return result;
}
export function profileView(data) {
  if (!data) return null;
  return Object.fromEntries(['requestedRole','approvedRole','status','firstName','lastName','email','phone',
    'birthDate','groupName','childName'].filter(k => typeof data[k] === 'string').map(k => [k, data[k]]));
}
export function imageMatches(bytes, type) {
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (type === 'image/webp') return bytes.length >= 12 && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP';
  return false;
}
