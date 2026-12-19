import { hubCall } from './firebase.js';
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const labels = { coach: 'Тренер', player: 'Гравець', parent: 'Батько або мати', super_admin: 'Головний адміністратор' };
const statuses = { pending: 'Очікує підтвердження', approved: 'Підтверджено', rejected: 'Відхилено' };
let users = [], next = null;
export function clearRoleState() { users = []; next = null; }
export const roleLabel = role => labels[role] || 'Користувач';
export const statusLabel = status => statuses[status] || 'Очікує підтвердження';
function userName(u) { return escape(u.firstName + ' ' + u.lastName); }
function options(role) {
  return '<option value="">Оберіть профіль</option>' + users.filter(u => u.requestedRole === role && ['pending','approved'].includes(u.status))
    .map(u => `<option value="${escape(u.uid)}">${userName(u)} · ${escape(u.email)}${u.birthDate ? ' · ' + escape(u.birthDate) : ''}</option>`).join('');
}
function adminContent() {
  return `<section class="dash-card hub-section"><div class="panel-kicker"><span></span> АДМІНІСТРУВАННЯ</div>
    <h2>Профілі клубу</h2><p>Перевіряйте заявки та прив’язуйте законних представників до наявних профілів.</p>
    <div class="hub-list">${users.map(u => `<article class="hub-row"><div><strong>${userName(u)}</strong>
      <small>${escape(roleLabel(u.requestedRole))} · ${escape(statusLabel(u.status))} · ${escape(u.email)}</small>
      ${u.birthDate ? `<small>Дата народження: ${escape(u.birthDate)}</small>` : ''}
      ${u.childName ? `<small>Заявлена дитина: ${escape(u.childName)}</small>` : ''}</div>
      ${u.status === 'pending' ? `<form data-review="${escape(u.uid)}" class="review-form">
        <label class="consent"><input type="checkbox" name="verified" required> Дані перевірено</label>
        <div class="hub-actions">${u.requestedRole !== 'parent' ? '<button class="secondary" name="decision" value="approve">Підтвердити</button>' : ''}
        <button class="secondary" name="decision" value="reject">Відхилити</button></div></form>` : ''}
      ${u.status === 'pending' && u.requestedRole === 'parent' ? '<small>Для підтвердження прив’яжіть дитину нижче.</small>' : ''}
    </article>`).join('') || '<p>Профілів поки немає.</p>'}</div>
    ${next ? '<button class="secondary" data-hub-action="more">Завантажити ще</button>' : ''}
    <form id="link-form" class="link-form"><h3>Прив’язати дитину</h3>
      <label class="field"><span>Законний представник</span><select name="parentId" required>${options('parent')}</select></label>
      <label class="field"><span>Профіль гравця</span><select name="playerId" required>${options('player')}</select></label>
      <label class="consent"><input type="checkbox" name="verified" required> Я перевірив особу дитини, повноваження законного представника та його згоду.</label>
      <button class="primary" type="submit">Підтвердити прив’язку</button>
    </form><div class="hub-message" role="status"></div></section>`;
}
function childrenContent(children) {
  return `<section class="dash-card hub-section"><h2>Мої діти</h2><div class="hub-list">${children.map(c =>
    `<article class="hub-row"><strong>${userName(c)}</strong><small>${escape(c.groupName || 'Групу ще не призначено')}</small></article>`).join('') ||
    '<p>Підтверджених прив’язок поки немає. Зверніться до адміністратора клубу.</p>'}</div></section>`;
}
async function loadAdmin(area, append = false) {
  area.innerHTML = '<p class="dash-card">Завантаження профілів…</p>';
  try {
    const result = await hubCall('hubAdminList', append ? { cursor: next } : {});
    users = append ? [...users, ...result.users] : result.users; next = result.next;
    if (area.isConnected) area.innerHTML = adminContent();
  } catch (error) { if (area.isConnected) area.innerHTML = `<section class="dash-card"><p>${escape(error.message)}</p><button class="secondary" data-hub-action="retry">Повторити</button></section>`; }
}
export async function hydrateRoleArea(profile) {
  const area = document.querySelector('#role-area');
  if (!area || profile.status !== 'approved') return;
  if (profile.approvedRole === 'super_admin') { await loadAdmin(area); return; }
  if (profile.approvedRole === 'parent') {
    area.innerHTML = '<p class="dash-card">Завантаження прив’язок…</p>';
    try {
      const result = await hubCall('hubParentChildren');
      if (area.isConnected) area.innerHTML = childrenContent(result.children);
    } catch (error) {
      if (area.isConnected) area.innerHTML = `<section class="dash-card"><p>${escape(error.message)}</p><button class="secondary" data-hub-action="retry">Повторити</button></section>`;
    }
  }
}
export function installRoleHandlers(root, getProfile) {
  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-hub-action]');
    if (!button) return;
    const area = document.querySelector('#role-area');
    if (button.dataset.hubAction === 'more') await loadAdmin(area, true);
    else await hydrateRoleArea(getProfile());
  });
  root.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.matches('[data-review], #link-form')) return;
    event.preventDefault();
    const area = document.querySelector('#role-area'), message = area.querySelector('.hub-message');
    const data = new FormData(form);
    const button = event.submitter;
    if (button) button.disabled = true;
    try {
      if (form.dataset.review) {
        await hubCall('hubReview', { uid: form.dataset.review, action: button?.value, identityVerified: data.has('verified') });
      } else {
        await hubCall('hubLinkChild', { parentId: data.get('parentId'), playerId: data.get('playerId'), guardianVerified: data.has('verified') });
      }
      await loadAdmin(area);
      const updated = area.querySelector('.hub-message');
      if (updated) updated.textContent = 'Зміни збережено.';
    } catch (error) { if (message) message.textContent = error.message; }
    finally { if (button?.isConnected) button.disabled = false; }
  });
}
