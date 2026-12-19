import { firebaseConfig as config } from '/firebase-config.local.js';
import { createSparkStore } from './spark-store.js';

const KEY = 'mayak-session-v1';
export const configured = Boolean(config.apiKey && config.projectId);
let session = null;
try { session = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch {}
function save(value) {
  session = value;
  if (value) sessionStorage.setItem(KEY, JSON.stringify(value));
  else sessionStorage.removeItem(KEY);
}
const messages = {
  EMAIL_EXISTS: 'Ця пошта вже зареєстрована. Увійдіть.',
  INVALID_LOGIN_CREDENTIALS: 'Неправильна пошта або пароль.',
  EMAIL_NOT_FOUND: 'Неправильна пошта або пароль.',
  INVALID_PASSWORD: 'Неправильна пошта або пароль.',
  USER_DISABLED: 'Обліковий запис вимкнено.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Забагато спроб. Спробуйте пізніше.',
  OPERATION_NOT_ALLOWED: 'Увімкніть вхід за поштою в Firebase Authentication.',
  PERMISSION_DENIED: 'Доступ заборонено. Перевірте правила Firestore.',
  CONFIGURATION_NOT_FOUND: 'Перевірте налаштування Firebase Authentication.',
  INVALID_REFRESH_TOKEN: 'Увійдіть знову.'
};
async function request(url, options = {}) {
  if (!configured) throw new Error('Firebase не налаштовано.');
  let response;
  try { response = await fetch(url, options); } catch { throw new Error('Немає зв’язку з Firebase. Перевірте інтернет.'); }
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = (json.error?.message || '').split(' : ')[0];
    const error = new Error(messages[code] || 'Firebase не виконав запит. Перевірте налаштування.');
    error.status = response.status;
    throw error;
  }
  return json;
}
function authCall(method, body) {
  return request('https://identitytoolkit.googleapis.com/v1/accounts:' + method + '?key=' + encodeURIComponent(config.apiKey), {
    method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body)
  });
}
function setAuth(data) {
  save({ uid:data.localId, email:data.email, token:data.idToken, refresh:data.refreshToken,
    expires:Date.now() + Number(data.expiresIn) * 1000 });
}
export async function signIn(email, password) {
  setAuth(await authCall('signInWithPassword', { email:email.toLowerCase(), password, returnSecureToken:true }));
  return session;
}
export async function signUp(email, password) {
  setAuth(await authCall('signUp', { email:email.toLowerCase(), password, returnSecureToken:true }));
  return session;
}
export function signOut() { save(null); }
export function currentSession() { return session; }
export async function resetPassword(email) { await authCall('sendOobCode', { requestType:'PASSWORD_RESET', email }); }
export async function sendVerification() {
  await authCall('sendOobCode', { requestType:'VERIFY_EMAIL', idToken:await token() });
}
async function token() {
  if (!session) throw new Error('Спочатку увійдіть.');
  if (session.expires > Date.now() + 60000) return session.token;
  const data = await request('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(config.apiKey), {
    method:'POST', headers:{ 'Content-Type':'application/x-www-form-urlencoded' },
    body:new URLSearchParams({ grant_type:'refresh_token', refresh_token:session.refresh })
  });
  save({ ...session, token:data.id_token, refresh:data.refresh_token, expires:Date.now() + Number(data.expires_in) * 1000 });
  return session.token;
}
export async function checkConnection() {
  if (!configured) return { auth:'unconfigured', firestore:'unconfigured' };
  async function probe(url, auth = false) {
    try {
      const response = await fetch(url, { signal:AbortSignal.timeout(12000) });
      if (auth) return response.ok ? 'reachable' : 'error';
      if ([401,403].includes(response.status)) return 'protected';
      return response.ok || response.status === 404 ? 'public' : 'error';
    } catch { return 'offline'; }
  }
  const [auth, firestore] = await Promise.all([
    probe('https://identitytoolkit.googleapis.com/v1/projects?key=' + encodeURIComponent(config.apiKey), true),
    probe('https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(config.projectId) +
      '/databases/(default)/documents/mayak_connection_probe/' + crypto.randomUUID())
  ]);
  return { auth, firestore };
}
const store = createSparkStore({ projectId:config.projectId, getToken:token, getSession:() => session });
export async function hubCall(name, data = {}) { return store.call(name, data); }
export async function getProfile() { return (await hubCall('hubGetProfile')).profile; }
export async function createProfile(profile) { await hubCall('hubCreateProfile', profile); }
export async function uploadAvatar() { throw new Error('Фото в цій версії вимкнено.'); }
export async function avatarUrl() { return null; }
