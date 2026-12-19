export const allowedRoles = ['coach', 'player', 'parent'];
export function isAdult(birthDate, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate || '')) return false;
  const date = new Date(birthDate + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== birthDate || date > now) return false;
  // Kyiv calendar date determines the birthday.
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map(p => [p.type, p.value]));
  const year = Number(parts.year) - Number(birthDate.slice(0, 4));
  return year > 18 || (year === 18 && parts.month + parts.day >= birthDate.slice(5, 7) + birthDate.slice(8, 10));
}
export function canApproveAlone(user, now = new Date()) {
  return user?.status === 'pending' && (user.requestedRole === 'coach' ||
    (user.requestedRole === 'player' && isAdult(user.birthDate, now)));
}
export function validLink(parent, player, confirmed) {
  return confirmed === true && parent?.requestedRole === 'parent' && player?.requestedRole === 'player'
    && ['pending', 'approved'].includes(parent.status) && ['pending', 'approved'].includes(player.status)
    && parent.consent === true && player.consent === true;
}
export function publicSummary(uid, user) {
  return { uid, firstName: user.firstName || '', lastName: user.lastName || '', requestedRole: user.requestedRole || '',
    status: user.status || 'pending', birthDate: user.birthDate || '', groupName: user.groupName || '',
    email: user.email || '', childName: user.childName || '' };
}
