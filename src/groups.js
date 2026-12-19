import { hubCall } from './firebase.js';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const name = p => p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '';
let state = null, editing = null, message = '';
export function clearGroups() { state = null; editing = null; message = ''; }
const option = (id, label, selected) => `<option value="${esc(id)}" ${id === selected ? 'selected' : ''}>${esc(label)}</option>`;
const options = (items, selected = '', label = name, placeholder = 'Оберіть') =>
  option('', placeholder, selected) + items.map(i => option(i.id || i.uid, label(i), selected)).join('');
const lookup = (items, id) => items?.find(i => (i.id || i.uid) === id);
const locationName = id => lookup(state?.locations, id)?.name || 'Локацію не вказано';
const field = (key, label, value = '', max = 100, required = true) => `<label class="field"><span>${esc(label)}</span><input name="${key}" value="${esc(value)}" maxlength="${max}" ${required ? 'required' : ''}></label>`;
function groupCard(g, admin = false) {
  const loc = lookup(state?.locations, g.locationId);
  const coach = lookup(state?.coaches, g.coachUid);
  const members = admin ? (state.members || []).filter(m => m.groupId === g.id).map(m => lookup(state.players, m.uid)).filter(Boolean) : (g.players || []);
  return `<article class="hub-row group-card"><div class="panel-kicker"><span></span> ${esc(g.sport)}</div>
    <h3>${esc(g.name)}</h3><p>${esc(loc?.name || 'Локацію не вказано')}${loc?.address ? ' · ' + esc(loc.address) : ''}</p>
    ${coach || g.coachName ? `<small>Тренер · ${esc(coach ? name(coach) : g.coachName)}</small>` : ''}
    ${g.description ? `<p>${esc(g.description)}</p>` : ''}
    ${admin || g.players ? `<small>Гравці · ${members.length}</small><div class="member-list">${members.map(p => `<span class="member-chip"><i data-player-avatar="${esc(p.uid)}">${esc((p.firstName?.[0] || '') + (p.lastName?.[0] || ''))}</i>${esc(name(p))}</span>`).join('') || '<small>Поки немає гравців</small>'}</div>` : ''}
    ${admin ? `<button class="secondary" data-group-action="edit-group" data-id="${esc(g.id)}">Редагувати групу</button>` : ''}</article>`;
}
function adminView() {
  const location = editing?.type === 'location' ? lookup(state.locations, editing.id) : null;
  const group = editing?.type === 'group' ? lookup(state.groups, editing.id) : null;
  return `<section class="dash-card hub-section"><div class="panel-kicker"><span></span> УПРАВЛІННЯ КЛУБОМ</div>
    <h2>Локації</h2><div class="hub-list">${state.locations.map(l => `<article class="hub-row"><strong>${esc(l.name)}</strong><small>${esc(l.address)}</small>
    <button class="secondary" data-group-action="edit-location" data-id="${esc(l.id)}">Редагувати локацію</button></article>`).join('') || '<p>Додайте першу локацію.</p>'}</div>
    <form class="group-form" data-group-form="location"><h3>${location ? 'Редагувати локацію' : 'Нова локація'}</h3>
      ${field('name','Назва', location?.name)}${field('address','Адреса', location?.address, 200)}
      <button class="primary">Зберегти локацію</button>${location ? '<button type="button" class="secondary" data-group-action="cancel">Скасувати</button>' : ''}</form>
    </section>
    <section class="dash-card hub-section"><h2>Тренувальні групи</h2><div class="hub-list">${state.groups.map(g => groupCard(g, true)).join('') || '<p>Груп поки немає.</p>'}</div>
    <form class="group-form" data-group-form="group"><h3>${group ? 'Редагувати групу' : 'Нова група'}</h3>
      ${field('name','Назва групи', group?.name)}
      <label class="field"><span>Напрямок</span><select name="sport" required>${options(state.sports.map(s => ({ id: s, name: s })), group?.sport, p => p.name, 'Оберіть напрямок')}</select></label>
      <label class="field"><span>Локація</span><select name="locationId" required>${options(state.locations, group?.locationId, p => p.name, 'Оберіть локацію')}</select></label>
      <label class="field"><span>Відповідальний тренер</span><select name="coachUid">${options(state.coaches, group?.coachUid, name, 'Не призначено')}</select></label>
      ${field('description','Опис', group?.description, 500, false)}
      <button class="primary">Зберегти групу</button>${group ? '<button type="button" class="secondary" data-group-action="cancel">Скасувати</button>' : ''}</form>
    </section>
    <section class="dash-card hub-section"><h2>Учасники груп</h2>
    <form class="group-form" data-group-form="member">
      <label class="field"><span>Група</span><select name="groupId" required>${options(state.groups, '', g => g.name, 'Оберіть групу')}</select></label>
      <label class="field"><span>Гравець</span><select name="uid" required>${options(state.players, '', name, 'Оберіть гравця')}</select></label>
      <div class="hub-actions"><button class="secondary" name="operation" value="add">Додати</button><button class="secondary" name="operation" value="remove">Вилучити з групи</button></div>
    </form></section><div class="hub-message" role="status">${esc(message)}</div>`;
}
function memberView(profile) {
  if (profile.approvedRole === 'parent') return `<section class="dash-card hub-section"><h2>Групи моїх дітей</h2>
    ${(state.children || []).map(c => `<div class="hub-list"><strong>${esc(name(c))}</strong>${c.groups.map(g => groupCard(g)).join('') || '<p>Групу ще не призначено.</p>'}</div>`).join('') || '<p>Підтверджених дітей немає.</p>'}</section>`;
  return `<section class="dash-card hub-section"><h2>Мої групи</h2><div class="hub-list">
    ${(state.groups || []).map(g => groupCard(g)).join('') || '<p>Групу ще не призначено. Зверніться до адміністратора.</p>'}</div></section>`;
}
function draw(area, profile) {
  if (area.isConnected && state) {
    area.innerHTML = profile.approvedRole === 'super_admin' ? adminView() : memberView(profile);
    loadAvatars(area);
  }
}
function loadAvatars(area) {
  // Load private photos only as their rows enter the viewport.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      const el = entry.target;
      hubCall('hubPlayerAvatar', { uid: el.dataset.playerAvatar }).then(result => {
        if (!result.photo || !el.isConnected) return;
        const img = document.createElement('img'); img.alt = ''; img.src = result.photo;
        el.replaceChildren(img);
      }).catch(() => {});
    }
  });
  area.querySelectorAll('[data-player-avatar]').forEach(el => observer.observe(el));
}
export async function hydrateGroups(profile) {
  const area = document.querySelector('#groups-area');
  if (!area || profile?.status !== 'approved') return;
  area.innerHTML = '<p class="dash-card">Завантаження груп…</p>';
  try {
    const result = await hubCall(profile.approvedRole === 'super_admin' ? 'hubGroupAdminData' : 'hubMyGroups');
    if (!area.isConnected) return;
    state = result; draw(area, profile);
  } catch (error) {
    if (area.isConnected) area.innerHTML = `<section class="dash-card hub-section"><p>${esc(error.message)}</p><button class="secondary" data-group-action="retry">Повторити</button></section>`;
  }
}
export function installGroupHandlers(root, getProfile) {
  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-group-action]');
    if (!button) return;
    const action = button.dataset.groupAction, area = document.querySelector('#groups-area');
    if (action === 'retry') { await hydrateGroups(getProfile()); return; }
    editing = action === 'edit-group' ? { type: 'group', id: button.dataset.id } :
      action === 'edit-location' ? { type: 'location', id: button.dataset.id } : null;
    message = ''; draw(area, getProfile());
    if (editing) area.querySelector('[data-group-form="' + editing.type + '"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
  root.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.matches('[data-group-form]')) return;
    event.preventDefault();
    const kind = form.dataset.groupForm, data = Object.fromEntries(new FormData(form));
    const button = event.submitter;
    if (button) button.disabled = true;
    const area = document.querySelector('#groups-area');
    try {
      if (kind === 'member') await hubCall('hubSetMember', { ...data, add: button?.value === 'add' });
      else {
        if (editing?.type === kind) data.id = editing.id;
        await hubCall(kind === 'location' ? 'hubSaveLocation' : 'hubSaveGroup', data);
      }
      editing = null; message = 'Зміни збережено.';
      await hydrateGroups(getProfile());
    } catch (error) {
      message = error.message;
      const status = area.querySelector('.hub-message');
      if (status) status.textContent = message;
    } finally { if (button?.isConnected) button.disabled = false; }
  });
}
