import { configured, checkConnection, signIn, signUp, signOut, currentSession, resetPassword, sendVerification, getProfile, createProfile, uploadAvatar, avatarUrl } from './firebase.js';
import { validateRegistration, profileFromRegistration } from './validation.js';
import { roleLabel, statusLabel, hydrateRoleArea, installRoleHandlers, clearRoleState } from './roles.js';
import { hydrateGroups, installGroupHandlers, clearGroups } from './groups.js';
import { hydratePlayer, installPlayerHandlers, clearPlayer } from './player.js';
import { hydrateParent, installParentHandlers, clearParent, hydrateParentAdmin } from './parent.js';
import { hydrateCoach, installCoachHandlers, clearCoach } from './coach.js';
import { teamPhoto } from '/club-media.js';

const app = document.querySelector('#app');
const pages = document.documentElement.hasAttribute('data-pages');
const media = path => pages ? './public/' + path.replace(/^\//, '') : path;
const logo = media('/mayak-logo.webp');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const paths = {
  lighthouse: '<path d="M3 20h18M6 17l6-13 6 13H6Z"/><path d="m10 17 1-7h2l1 7"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  users: '<path d="M16 21v-2a6 6 0 0 0-12 0v2M17 5a4 4 0 0 1 0 8m4 8v-2a6 6 0 0 0-3-5"/> <circle cx="10" cy="8" r="4"/>',
  activity: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-5"/>',
  whistle: '<path d="M3 10h10l4-4 4 4-5 5a6 6 0 1 1-13-5Z"/><circle cx="9" cy="15" r="2"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="m12 3 3 6 6 2m-3 8-5-4-6 3m-4-8 6-1 3 6"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  logout: '<path d="M10 4H4v16h6m4-13 5 5-5 5m-5-5h10"/>'
};
const icon = (name, size = 20) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ''}</svg>`;
const roleInfo = {
  coach: ['Тренер', 'Керуй командою та допомагай гравцям розвиватися', 'whistle'],
  player: ['Гравець', 'Тренуйся, розвивайся та досягай нових цілей', 'ball'],
  parent: ['Батько або мати', 'Спостерігай за розвитком своєї дитини', 'users']
};
let mode = 'login', role = 'player', profile = null, busy = false, notice = '', draft = {}, photo = null, photoUrl = null;
const playerPreview = new URLSearchParams(location.search).get('player-preview') === '1';
const parentPreview = new URLSearchParams(location.search).get('parent-preview') === '1';
const coachPreview = new URLSearchParams(location.search).get('coach-preview') === '1';
const brand = `<div class="brand"><img src="${logo}" alt="Маяк Вінниця" width="52" height="52"><div><strong>MAYAK <span>HUB</span></strong><small>Маяк Вінниця</small></div></div>`;
const header = () => `<header class="topbar"><div class="top-inner">${brand}<div class="top-label"><i></i> Клубна платформа</div></div></header>`;
function hero() {
  return `<section class="hero">
    <div class="hero-copy"><div class="eyebrow"><span></span> MAYAK HUB / 01</div>
    <h1>Більше,<br>ніж <em>гра.</em></h1>
    <p>Єдиний простір клубу «Маяк Вінниця» для тренерів, гравців і батьків.</p></div>
    <div class="club-visual ${teamPhoto ? 'has-team-photo' : ''}"><img src="${esc(teamPhoto ? media(teamPhoto) : logo)}" alt="${teamPhoto ? 'Команда Маяк Вінниця' : 'Маяк Вінниця'}"></div>
    <div class="hero-foot"><span><b>01</b> / СПОРТИВНИЙ КЛУБ</span><span>ВІННИЦЯ <i>↗</i></span></div>
  </section>
  <div class="features">
    ${[['activity','Прогрес','Відстежуй активність'],['calendar','Розклад','Будь у курсі подій'],['shield','Кабінети','Доступ за ролями']].map(([i,t,d]) => `<div class="feature"><div class="feature-icon">${icon(i,22)}</div><strong>${t}</strong><small>${d}</small></div>`).join('')}
  </div>`;
}
function field(name, label, type = 'text', attrs = '', placeholder = '') {
  const value = type === 'password' || type === 'file' ? '' : esc(draft[name] || '');
  return `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${value}" placeholder="${esc(placeholder)}" ${attrs}><small class="field-error" data-error="${name}"></small></label>`;
}
function rolePicker() {
  return `<div class="role-picker" aria-label="Оберіть роль">${Object.entries(roleInfo).map(([key,[title,desc,i]]) =>
    `<button type="button" class="role-option ${role === key ? 'selected' : ''}" data-role="${key}" aria-pressed="${role === key}">${icon(i,19)}<span><b>${title}</b><small>${desc}</small></span><i></i></button>`).join('')}</div>`;
}
function registration(recovery = false) {
  return `${rolePicker()}
    <div class="field-grid">${field('firstName','Ім’я','text','required maxlength="80" autocomplete="given-name"','Ваше ім’я')}
    ${field('lastName','Прізвище','text','required maxlength="80" autocomplete="family-name"','Ваше прізвище')}</div>
    ${field('phone',role === 'player' ? 'Телефон (за бажанням)' : 'Номер телефону','tel','autocomplete="tel"','+380')}
    ${role === 'player' ? field('birthDate','Дата народження','date','required') + field('groupName','Тренувальна група','text','required maxlength="100"','Назва групи') : ''}
    ${role === 'parent' ? field('childName','Ім’я та прізвище дитини','text','required maxlength="160"','Ім’я та прізвище') : ''}
    ${role !== 'coach' ? field('inviteCode','Код запрошення','text','required maxlength="100" autocomplete="off"','Код від клубу') : ''}
    ${!recovery ? field('email','Електронна пошта','email','required autocomplete="email"','name@example.com') +
      field('password','Пароль','password','required minlength="8" autocomplete="new-password"','Щонайменше 8 символів') +
      field('confirmPassword','Підтвердження пароля','password','required autocomplete="new-password"','Повторіть пароль') : ''}
    <p class="config-note">Фото в безкоштовній версії вимкнено.</p>
    <label class="consent"><input type="checkbox" name="consent" ${draft.consent ? 'checked' : ''}><span>Погоджуюся на <button type="button" class="text-button" data-action="privacy">обробку персональних даних</button>${role === 'parent' ? ' та підтверджую повноваження законного представника' : ''}.</span></label>
    <small class="field-error" data-error="consent"></small>
    <button class="primary" type="submit">${recovery ? 'Завершити профіль' : 'Зареєструватися'} ${icon('arrow')}</button>`;
}
function authPanel() {
  const login = mode === 'login', reset = mode === 'reset', recover = mode === 'recover';
  return `<section class="auth-panel ${mode === 'register' || recover ? 'wide-form' : ''}">
    <div class="panel-head"><div class="panel-kicker"><span></span> ОСОБИСТИЙ КАБІНЕТ</div>
    <h2>${login ? 'З поверненням' : reset ? 'Відновлення пароля' : recover ? 'Завершення профілю' : 'Створити профіль'}</h2>
    <p>${login ? 'Увійдіть, щоб відкрити свій кабінет.' : reset ? 'Вкажіть пошту для отримання посилання.' : 'Оберіть роль і заповніть свої дані.'}</p></div>
    ${!reset && !recover ? `<div class="tabs"><button data-action="login" class="${login ? 'active' : ''}">Увійти</button><button data-action="register" class="${!login ? 'active' : ''}">Реєстрація</button></div>` : ''}
    ${!configured ? '<div class="config-note">Firebase не налаштовано. Додайте конфігурацію за інструкцією README.</div>' : ''}
    <form id="auth-form" novalidate>
      ${login ? field('email','Електронна пошта','email','required autocomplete="email"','name@example.com') +
        field('password','Пароль','password','required autocomplete="current-password"','Введіть пароль') +
        `<div class="forgot"><button type="button" class="text-button" data-action="reset">Забули пароль?</button></div>
        <button class="primary" type="submit">Увійти ${icon('arrow')}</button>` :
        reset ? field('email','Електронна пошта','email','required autocomplete="email"','name@example.com') +
          `<button class="primary" type="submit">Надіслати посилання ${icon('arrow')}</button>` : registration(recover)}
    </form>
    <div class="notice ${notice ? 'visible' : ''}" role="status">${esc(notice)}</div>
    ${reset ? '<button class="text-button back" data-action="login">← Повернутися до входу</button>' : ''}
    ${login && configured ? '<button type="button" class="text-button back" data-action="check-connection">Перевірити з’єднання з Firebase</button>' : ''}
    ${login ? '<a class="text-button back player-preview-link" href="?player-preview=1">Переглянути кабінет гравця</a>' : ''}
    ${login ? '<a class="text-button back player-preview-link" href="?parent-preview=1">Переглянути кабінет батьків</a>' : ''}
    ${login ? '<a class="text-button back player-preview-link" href="?coach-preview=1">Переглянути кабінет тренера</a>' : ''}
    <div class="secure">${icon('lock',15)} Захищений доступ до кабінету</div>
  </section>`;
}
function dashboard() {
  if (profile.approvedRole === 'coach' && profile.status === 'approved') {
    return `<main class="dashboard player-dashboard"><div class="player-top"><span>Особистий кабінет</span>
      <button class="text-button" data-action="logout">Вийти з облікового запису</button></div><div id="coach-area"></div></main>`;
  }
  if (profile.approvedRole === 'parent' && profile.status === 'approved') {
    return `<main class="dashboard player-dashboard"><div class="player-top"><span>Особистий кабінет</span>
      <button class="text-button" data-action="logout">Вийти з облікового запису</button></div><div id="parent-area"></div></main>`;
  }
  if (profile.approvedRole === 'player' && profile.status === 'approved') {
    return `<main class="dashboard player-dashboard"><div class="player-top"><span>Особистий кабінет</span>
      <button class="text-button" data-action="logout">Вийти з облікового запису</button></div><div id="player-area"></div></main>`;
  }
  const approved = profile.status === 'approved';
  const label = roleLabel(profile.approvedRole || profile.requestedRole);
  const next = {
    coach: 'Після підтвердження адміністратор зможе закріпити за вами тренувальні групи.',
    player: 'Клуб перевірить групу та код запрошення. Для неповнолітніх потрібне підтвердження законного представника.',
    parent: 'Клуб перевірить прив’язку до наявного профілю дитини.'
  }[profile.requestedRole] || 'Зверніться до адміністратора клубу.';
  return `<main class="dashboard"><div class="dash-heading"><div class="eyebrow"><span></span> ОСОБИСТИЙ КАБІНЕТ</div>
    <h1>Вітаємо, <em>${esc(profile.firstName)}.</em></h1><p>Ваш профіль MAYAK HUB</p></div>
    <div class="dash-grid"><section class="dash-card"><div class="avatar">${photoUrl ? `<img src="${esc(photoUrl)}" alt="">` : icon('user',36)}</div>
    <h2>${esc(profile.firstName)} ${esc(profile.lastName)}</h2><p>${esc(label)}</p><div class="status ${approved ? 'approved' : ''}">● ${esc(statusLabel(profile.status))}</div>
    <div class="details"><span>Електронна пошта</span><b>${esc(profile.email)}</b><span>Телефон</span><b>${esc(profile.phone || 'Не вказано')}</b></div></section>
    <section class="dash-card"><div class="feature-icon">${icon('shield',24)}</div><h2>${approved ? 'Ваш кабінет' : 'Підтвердження профілю'}</h2>
    <p>${approved ? 'Профіль підтверджено. Ви увійшли до MAYAK HUB.' : profile.status === 'rejected' ? 'Заявку відхилено. Зверніться до адміністратора клубу.' : 'Ваші дані збережено. ' + esc(next)}</p>
    <button class="secondary" data-action="refresh">Оновити статус</button>
    <button class="secondary" data-action="verify">Надіслати лист підтвердження пошти</button>
    <button class="secondary" data-action="logout">${icon('logout')} Вийти з облікового запису</button>
    <div class="hub-message" role="status"></div></section></div><div id="role-area"></div><div id="groups-area"></div><div id="parent-admin-area"></div></main>`;
}
function render() {
  app.innerHTML = header() + (profile ? dashboard() : `<main class="layout"><div class="visual-column">${hero()}</div>${authPanel()}</main>`) +
    `<footer class="footer"><span>© MAYAK HUB · Маяк Вінниця</span><button class="text-button" data-action="privacy">Конфіденційність</button></footer>`;
  if (profile?.approvedRole === 'coach' && profile.status === 'approved') void hydrateCoach(profile,coachPreview);
  else if (profile?.approvedRole === 'player' && profile.status === 'approved') void hydratePlayer(profile,playerPreview);
  else if (profile?.approvedRole === 'parent' && profile.status === 'approved') void hydrateParent(profile,parentPreview);
  else if (profile) { void hydrateRoleArea(profile); void hydrateGroups(profile); }
  if (profile?.approvedRole === 'super_admin') void hydrateParentAdmin();
}
function capture() {
  const form = document.querySelector('#auth-form');
  if (!form) return;
  const data = Object.fromEntries(new FormData(form));
  for (const [key,value] of Object.entries(data)) if (typeof value === 'string' && !['password','confirmPassword'].includes(key)) draft[key] = value;
  draft.consent = Boolean(form.elements.consent?.checked);
  if (form.elements.photo?.files?.[0]) photo = form.elements.photo.files[0];
}
function showErrors(errors) {
  document.querySelectorAll('[data-error]').forEach(el => { el.textContent = errors[el.dataset.error] || ''; });
}
function setNotice(message) {
  notice = message;
  const el = document.querySelector('.notice');
  if (el) { el.textContent = message; el.classList.add('visible'); }
}
function privacy() {
  const dialog = document.createElement('dialog');
  dialog.innerHTML = `<h2>Конфіденційність</h2><p>MAYAK HUB використовує дані профілю для входу та організації роботи клубу. Дані дітей мають бути доступні лише уповноваженим особам після перевірки прив’язки.</p><p>Для запитів щодо даних зверніться до адміністратора клубу.</p><button class="primary" type="button">Закрити</button>`;
  document.body.append(dialog); dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove()); dialog.showModal();
}
app.addEventListener('click', async event => {
  const roleButton = event.target.closest('[data-role]');
  if (roleButton) { capture(); role = roleButton.dataset.role; notice = ''; render(); return; }
  const button = event.target.closest('[data-action]');
  if (!button || busy) return;
  const action = button.dataset.action;
  if (action === 'privacy') { privacy(); return; }
  if (action === 'check-connection') {
    button.disabled = true;
    try {
      const result = await checkConnection();
      const auth = result.auth === 'reachable' ? 'Authentication відповідає' : 'Authentication недоступний';
      const db = { protected:'Firestore відповідає, анонімний доступ заборонено',
        public:'Firestore відповідає, перевірте публічний доступ', offline:'Firestore недоступний' }[result.firestore] || 'Перевірте Firestore';
      setNotice(auth + '. ' + db + '.');
    } finally { button.disabled = false; }
    return;
  }
  if (action === 'refresh' || action === 'verify') {
    button.disabled = true;
    try {
      if (action === 'refresh') { await loadProfile(); render(); }
      else { await sendVerification(); document.querySelector('.hub-message').textContent = 'Лист підтвердження надіслано.'; }
    } catch (error) { document.querySelector('.hub-message').textContent = error.message; }
    finally { button.disabled = false; }
    return;
  }
  if (action === 'logout') {
    if (playerPreview || parentPreview || coachPreview) { location.href=location.pathname; return; }
    signOut(); profile = null; clearRoleState(); clearGroups(); clearPlayer(); clearParent(); clearCoach(); if (photoUrl) URL.revokeObjectURL(photoUrl); photoUrl = null;
    mode = 'login'; draft = {}; photo = null; notice = ''; render(); return;
  }
  capture(); mode = action; notice = ''; draft = {}; photo = null; render();
});
installRoleHandlers(app, () => profile);
installGroupHandlers(app, () => profile);
installPlayerHandlers(app);
installParentHandlers(app);
installCoachHandlers(app);
async function loadProfile() {
  profile = await getProfile();
  if (!profile) { mode = 'recover'; return; }
  if (configured) { try { photoUrl = await avatarUrl(); } catch {} }
}
app.addEventListener('submit', async event => {
  if (event.target.id !== 'auth-form') return;
  event.preventDefault(); if (busy) return;
  const form = event.target, data = Object.fromEntries(new FormData(form));
  data.role = role; data.consent = Boolean(form.elements.consent?.checked);
  const errors = mode === 'register' ? validateRegistration(data) : {};
  if (mode === 'recover') {
    Object.assign(errors, validateRegistration({ ...data, email: currentSession()?.email, password: 'recovery-only', confirmPassword: 'recovery-only' }));
  }
  if (['login','reset'].includes(mode)) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email || '')) errors.email = 'Введіть коректну пошту.';
    if (mode === 'login' && !data.password) errors.password = 'Введіть пароль.';
  }
  const selected = form.elements.photo?.files?.[0] || photo;
  if (selected && (!['image/jpeg','image/png','image/webp'].includes(selected.type) || selected.size > 3145728)) errors.photo = 'Оберіть JPG, PNG або WebP до 3 МБ.';
  showErrors(errors); if (Object.keys(errors).length) return;
  busy = true; const submit = form.querySelector('[type=submit]'); const originalButton = submit.innerHTML;
  submit.disabled = true; submit.textContent = 'Зачекайте…';
  try {
    if (mode === 'reset') {
      await resetPassword(data.email.trim()); setNotice('Якщо обліковий запис існує, посилання надіслано на пошту.'); return;
    }
    if (mode === 'login') { await signIn(data.email.trim(), data.password); await loadProfile(); }
    else {
      if (mode === 'register') await signUp(data.email.trim(), data.password);
      data.email = currentSession().email;
      await createProfile(profileFromRegistration(data));
      await loadProfile();
      if (selected) {
        try { await uploadAvatar(selected); photoUrl = await avatarUrl(); }
        catch (error) { notice = 'Профіль створено. Фото не завантажено: ' + error.message; }
      }
    }
    draft = {}; photo = null; render();
    if (notice && profile) { const el = document.createElement('p'); el.className = 'config-note'; el.textContent = notice; document.querySelector('.dashboard').prepend(el); }
  } catch (error) {
    if (currentSession() && mode === 'register') {
      capture(); mode = 'recover'; render();
    }
    setNotice(error.message);
  } finally {
    busy = false; if (submit.isConnected) { submit.disabled = false; submit.innerHTML = originalButton; }
  }
});
if (playerPreview) profile={ firstName:'Тестовий',lastName:'Гравець',approvedRole:'player',status:'approved',groupName:'Маяк Men' };
if (parentPreview) profile={ firstName:'Олена',lastName:'Приклад',approvedRole:'parent',status:'approved' };
if (coachPreview) profile={ firstName:'Віталій',lastName:'Приклад',approvedRole:'coach',status:'approved' };
render();
if (!playerPreview && !parentPreview && !coachPreview && currentSession() && configured) {
  loadProfile().then(render).catch(error => { signOut(); setNotice(error.message); });
}
// The offline worker is scoped to the domain root on the standalone host only.
if (!pages && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
