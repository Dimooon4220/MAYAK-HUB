// Offline demonstration only. No network, authentication or real personal data.
export const configured = true;
export async function checkConnection() { return { auth:'offline', firestore:'offline' }; }
const KEY = 'mayak-offline-demo-v1';
const seed = () => ({
  current: '',
  users: [
    { uid:'admin', firstName:'Тестовий', lastName:'Адміністратор', requestedRole:'super_admin', approvedRole:'super_admin', status:'approved', email:'admin@example.test' },
    { uid:'coach', firstName:'Олексій', lastName:'Приклад', requestedRole:'coach', approvedRole:'coach', status:'approved', email:'coach@example.test' },
    { uid:'player', firstName:'Марко', lastName:'Приклад', requestedRole:'player', approvedRole:'player', status:'approved', email:'player@example.test', birthDate:'2012-05-10' },
    { uid:'player2', firstName:'Софія', lastName:'Приклад', requestedRole:'player', approvedRole:'player', status:'approved', email:'player2@example.test', birthDate:'2013-08-12' },
    { uid:'parent', firstName:'Олена', lastName:'Приклад', requestedRole:'parent', approvedRole:'parent', status:'approved', email:'parent@example.test' },
    { uid:'pending', firstName:'Новий', lastName:'Тренер', requestedRole:'coach', status:'pending', email:'new@example.test' }
  ],
  locations:[{ id:'loc1', name:'Тестовий спортивний зал', address:'Вінниця' }],
  groups:[{ id:'group1', name:'Юні флорболісти', sport:'Флорбол', description:'Демонстраційна група', locationId:'loc1', coachUid:'coach' }],
  members:[{ groupId:'group1', uid:'player' }, { groupId:'group1', uid:'player2' }],
  links:[{ parentUid:'parent', playerUid:'player' }, { parentUid:'parent', playerUid:'player2' }]
});
let memory;
function read() {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch {}
  return memory || (memory = seed());
}
function write(data) { memory = data; try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} }
const person = u => ({ uid:u.uid, firstName:u.firstName, lastName:u.lastName });
const find = (s, uid) => s.users.find(u => u.uid === uid);
const current = s => find(s, s.current);
const groupsFor = (s, uid) => s.groups.filter(g => s.members.some(m => m.uid === uid && m.groupId === g.id));
const publicGroup = (s, g) => {
  const { coachUid, ...rest } = g, coach = find(s, coachUid);
  return { ...rest, coachName: coach ? coach.firstName + ' ' + coach.lastName : '' };
};
const admin = s => { if (current(s)?.approvedRole !== 'super_admin') throw new Error('Оберіть кабінет адміністратора.'); };
const sports = ['Флорбол','Доджбол','Панна-футбол','Регбі-5','Загальна фізична підготовка','Маяк Family'];
window.mayakDemoRole = role => {
  const s = read();
  s.current = ({ admin:'admin', coach:'coach', player:'player', parent:'parent' })[role] || '';
  write(s); location.reload();
};
export const currentSession = () => { const u = current(read()); return u ? { uid:u.uid, email:u.email } : null; };
export function signOut() { const s = read(); s.current = ''; write(s); }
export async function signIn() { throw new Error('Оберіть тестовий кабінет у верхній панелі.'); }
export async function signUp() { throw new Error('Це автономний перегляд. Для реєстрації підключіть Firebase.'); }
export async function resetPassword() { throw new Error('У перегляді листи не надсилаються.'); }
export async function sendVerification() { throw new Error('У перегляді листи не надсилаються.'); }
export async function getProfile() { const u = current(read()); return u ? { ...u } : null; }
export async function createProfile() { throw new Error('Реєстрація потребує Firebase.'); }
export async function uploadAvatar() { throw new Error('Завантаження фото потребує Firebase.'); }
export async function avatarUrl() { return null; }
export async function hubCall(name, data = {}) {
  const s = read(), u = current(s);
  if (!u) throw new Error('Оберіть тестовий кабінет.');
  if (name === 'hubAdminList') { admin(s); return { users:s.users.filter(x => x.requestedRole !== 'super_admin'), next:null }; }
  if (name === 'hubReview') {
    admin(s); const target = find(s, data.uid);
    if (!target || target.status !== 'pending' || !data.identityVerified) throw new Error('Перевірте заявку.');
    if (data.action === 'approve') {
      if (target.requestedRole !== 'coach') throw new Error('Прив’яжіть законного представника.');
      target.status = 'approved'; target.approvedRole = target.requestedRole;
    } else target.status = 'rejected';
  } else if (name === 'hubLinkChild') {
    admin(s); const p = find(s, data.parentId), c = find(s, data.playerId);
    if (!data.guardianVerified || p?.requestedRole !== 'parent' || c?.requestedRole !== 'player') throw new Error('Перевірте прив’язку.');
    if (s.links.some(l => l.parentUid === p.uid && l.playerUid === c.uid)) throw new Error('Прив’язка вже існує.');
    s.links.push({ parentUid:p.uid, playerUid:c.uid }); p.status = c.status = 'approved'; p.approvedRole = 'parent'; c.approvedRole = 'player';
  } else if (name === 'hubParentChildren') {
    return { children:s.links.filter(l => l.parentUid === u.uid).map(l => find(s, l.playerUid)).filter(Boolean).map(person) };
  } else if (name === 'hubGroupAdminData') {
    admin(s); return { sports, locations:s.locations, groups:s.groups, members:s.members,
      coaches:s.users.filter(x => x.approvedRole === 'coach').map(person), players:s.users.filter(x => x.approvedRole === 'player').map(person) };
  } else if (name === 'hubSaveLocation' || name === 'hubSaveGroup') {
    admin(s); const list = name === 'hubSaveLocation' ? s.locations : s.groups;
    const existing = list.find(x => x.id === data.id);
    if (!data.name || (name === 'hubSaveLocation' ? !data.address : !s.locations.some(l => l.id === data.locationId) || !sports.includes(data.sport))) throw new Error('Заповніть обов’язкові поля.');
    if (existing) Object.assign(existing, data); else list.push({ ...data, id:crypto.randomUUID() });
  } else if (name === 'hubSetMember') {
    admin(s);
    if (!s.groups.some(g => g.id === data.groupId) || find(s, data.uid)?.approvedRole !== 'player') throw new Error('Оберіть групу й гравця.');
    const index = s.members.findIndex(m => m.groupId === data.groupId && m.uid === data.uid);
    if (data.add && index < 0) s.members.push({ groupId:data.groupId, uid:data.uid });
    else if (!data.add && index >= 0) s.members.splice(index, 1);
    else throw new Error('Членство вже має такий стан.');
  } else if (name === 'hubMyGroups') {
    const locations = s.locations;
    if (u.approvedRole === 'coach') return { locations, groups:s.groups.filter(g => g.coachUid === u.uid).map(g => ({
      ...publicGroup(s, g), players:s.members.filter(m => m.groupId === g.id).map(m => find(s, m.uid)).filter(Boolean).map(person)
    })) };
    if (u.approvedRole === 'player') return { locations, groups:groupsFor(s, u.uid).map(g => publicGroup(s, g)) };
    if (u.approvedRole === 'parent') return { locations, children:s.links.filter(l => l.parentUid === u.uid).map(l => ({
      ...person(find(s, l.playerUid)), groups:groupsFor(s, l.playerUid).map(g => publicGroup(s, g))
    })) };
    throw new Error('Немає доступу.');
  } else if (name === 'hubPlayerAvatar') return { photo:null };
  else throw new Error('Невідома дія.');
  write(s); return { ok:true };
}
