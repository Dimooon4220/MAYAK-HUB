import { hubCall } from './firebase.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const kinds = { training:'Тренування', bible:'Маяк Family', homework:'Домашнє завдання', competition:'Змагання', tournament:'Турнір', camp:'Табір', club:'Подія клубу' };
const statuses = { new:'Нове', in_progress:'У роботі', submitted:'На перевірці', completed:'Виконано', needs_revision:'На доопрацювання' };
const marks = { attended:'Відвідано', absent:'Пропущено', excused:'Поважна причина' };
const symbols = { training:'◉', bible:'✦', homework:'✓', competition:'★', tournament:'★', camp:'☀', club:'◆' };
const today = () => new Intl.DateTimeFormat('sv-SE',{ timeZone:'Europe/Kyiv' }).format(new Date());
const day = s => new Date(s + 'T12:00:00Z');
const iso = d => d.toISOString().slice(0,10);
const shift = (s,n) => { const d=day(s); d.setUTCDate(d.getUTCDate()+n); return iso(d); };
const pretty = s => s ? new Intl.DateTimeFormat('uk-UA',{ day:'numeric', month:'long', timeZone:'UTC' }).format(day(s)) : '—';
const monthLabel = s => new Intl.DateTimeFormat('uk-UA',{ month:'long', year:'numeric', timeZone:'UTC' }).format(day(s));
const sort = (a,b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''));
const safeLink = s => /^https:\/\/[^\s]+$/.test(s || '') ? s : '';
let model = null, player = null, section = 'home', selected = '', month = '', preview = false, error = '', modal = null;
const root = () => document.querySelector('#player-area');
const submission = e => model?.submissions.find(s => s.eventId === e.id);
const attendance = e => model?.attendance.find(s => s.eventId === e.id);
const absence = e => model?.absences.find(s => s.eventId === e.id);
const taskStatus = e => submission(e)?.status || 'new';
const group = id => model?.groups.find(g => g.id === id);
const events = () => [...(model?.events || [])].filter(e=>!e.cancelled).sort(sort);
const eventName = e => esc(e.title || kinds[e.kind] || 'Подія');
const badge = (label, cls='') => `<span class="player-badge ${esc(cls)}">${esc(label)}</span>`;
const button = (action,label,id='',cls='player-button') => `<button type="button" class="${cls}" data-player-action="${action}" data-id="${esc(id)}">${esc(label)}</button>`;
function demoData() {
  const d=today(), g='demo-group';
  return { groups:[{ id:g,name:'Маяк Men',coachName:'Тренер клубу' }], photo:null, attendance:[], absences:[],
    submissions:[], events:[
      { id:'demo-training', groupId:g, kind:'training', title:'Тренування з флорболу', date:d, time:'18:50', location:'Ліцей №12', description:'Візьми форму, ключку та воду.' },
      { id:'demo-bible', groupId:g, kind:'bible', title:'Маяк Family', date:d, time:'17:30', location:'Клуб Маяк', description:'Біблійна зустріч.' },
      { id:'demo-task', groupId:g, kind:'homework', title:'Домашнє завдання', date:d, time:'', description:'Запиши коротку відповідь на запитання тренера.' },
      { id:'demo-next', groupId:g, kind:'training', title:'Наступне тренування', date:shift(d,2), time:'18:50', location:'Ліцей №12' },
      { id:'demo-game', groupId:g, kind:'tournament', title:'Клубний турнір', date:shift(d,7), time:'12:00', location:'Вінниця' }
    ] };
}
function card(e) {
  return `<article class="player-event"><div class="player-event-icon ${esc(e.kind)}">${symbols[e.kind] || '◆'}</div>
    <div class="player-event-body"><small>${esc(kinds[e.kind] || 'Подія')} · ${esc(pretty(e.date))}${e.time ? ' · '+esc(e.time) : ''}</small>
    <strong>${eventName(e)}</strong>${e.location ? `<small>⌖ ${esc(e.location)}</small>` : ''}
    ${e.kind === 'homework' ? badge(statuses[taskStatus(e)],taskStatus(e)) : ''}</div>
    ${button('open','Відкрити',e.id,'player-link')}</article>`;
}
function empty(text) { return `<p class="player-empty">${esc(text)}</p>`; }
function metrics() {
  const all=events(), t=today();
  const training=model.attendance.filter(a => ['attended','late'].includes(a.status) && all.some(e=>e.id===a.eventId && e.kind==='training')).length;
  const bible=model.attendance.filter(a => ['attended','late'].includes(a.status) && all.some(e=>e.id===a.eventId && e.kind==='bible')).length;
  const homework=all.filter(e=>e.kind==='homework'), done=homework.filter(e=>taskStatus(e)==='completed').length;
  const past=all.filter(e=>['training','bible'].includes(e.kind) && e.date<t);
  const total=past.length+homework.length, achieved=done+past.filter(e=>['attended','late'].includes(attendance(e)?.status)).length;
  return { training,bible,done,homework:homework.length,progress:total ? Math.round(100*achieved/total) : 0 };
}
function home() {
  const m=metrics(), all=events(), todays=all.filter(e=>e.date===today()), next=all.find(e=>e.kind==='training' && e.date>=today());
  return `<div class="player-overview">
    <section class="player-panel progress-panel"><div class="player-panel-title"><div><small>Твій розвиток</small><h2>Прогрес у клубі</h2></div><b class="progress-number">${m.progress}%</b></div>
    <div class="player-progress" role="progressbar" aria-valuenow="${m.progress}" aria-valuemin="0" aria-valuemax="100"><i style="width:${m.progress}%"></i></div>
    <small>Відвідування минулих зустрічей і виконані домашні завдання.</small>
    <div class="player-stats"><div><b>${m.training}</b><span>Тренувань</span></div><div><b>${m.bible}</b><span>Біблійних уроків</span></div><div><b>${m.done}/${m.homework}</b><span>Домашніх завдань</span></div></div></section>
    <section class="player-panel"><small>Розклад</small><h2>Наступне тренування</h2>
    ${next ? `<div class="next-training"><b>${eventName(next)}</b><p>${esc(pretty(next.date))} · ${esc(next.time || 'Час уточнюється')}</p><p>${esc(next.location || group(next.groupId)?.name || '')}</p><small>Тренер · ${esc(group(next.groupId)?.coachName || 'Не вказано')}</small></div>
    <div class="player-actions">${button('open','Деталі',next.id)} ${button('absent',absence(next)?'Змінити повідомлення':'Повідомити про відсутність',next.id,'player-link')}</div>` : empty('Тренувань у розкладі поки немає.')}</section></div>
    <section class="player-panel"><div class="player-panel-title"><div><small>${esc(pretty(today()))}</small><h2>Сьогодні</h2></div>${button('calendar','Календар','','player-link')}</div>
    ${todays.map(card).join('') || empty('На сьогодні подій і завдань немає.')}</section>
    ${model.awards?.length ? `<section class="player-panel"><h2>Досягнення</h2>${[...new Map(model.awards.map(a=>[a.title+'|'+a.date,a])).values()].map(a=>`<article class="parent-row"><div><strong>${esc(a.title)}</strong><small>${esc(a.description)} · ${esc(pretty(a.date))}</small></div></article>`).join('')}</section>` : ''}`;
}
function calendar() {
  const first=month+'-01', start=(day(first).getUTCDay()+6)%7, nextDate=day(first);
  nextDate.setUTCMonth(nextDate.getUTCMonth()+1); const end=iso(nextDate);
  const count=Math.round((day(end)-day(first))/86400000), all=events();
  let cells='<span></span>'.repeat(start);
  for(let i=0;i<count;i++){
    const d=shift(first,i), has=all.some(e=>e.date===d);
    cells+=`<button type="button" data-player-action="day" data-id="${d}" class="cal-day ${d===selected?'chosen':''} ${d===today()?'today':''}" aria-pressed="${d===selected}">${i+1}${has?'<i></i>':''}</button>`;
  }
  return `<section class="player-panel"><div class="player-panel-title">${button('prev','‹','','player-link')}<h2>${esc(monthLabel(first))}</h2>${button('next','›','','player-link')}</div>
    <div class="calendar-grid">${['Пн','Вт','Ср','Чт','Пт','Сб','Нд'].map(d=>`<small>${d}</small>`).join('')}${cells}</div></section>
    <section class="player-panel"><h2>${esc(pretty(selected))}</h2>${all.filter(e=>e.date===selected).map(card).join('') || empty('На цей день подій немає.')}</section>`;
}
function homework() {
  const tasks=events().filter(e=>e.kind==='homework');
  return `<section class="player-panel"><h2>Домашні завдання</h2>${tasks.map(card).join('') || empty('Тренер ще не додав завдань.')}</section>`;
}
function notifications() {
  const items=events().filter(e=>e.date===today() || ['submitted','needs_revision','completed'].includes(taskStatus(e)));
  return `<section class="player-panel"><h2>Нагадування</h2>${items.map(card).join('') || empty('Нових нагадувань немає.')}</section>`;
}
function dialogHtml() {
  if (!modal) return '';
  const e=events().find(x=>x.id===modal.id);
  if (!e) return '';
  if (modal.type==='absent') return `<dialog class="player-dialog" open><h2>Повідомити про відсутність</h2><p>${eventName(e)} · ${esc(pretty(e.date))}</p>
    <form data-player-form="absent" data-id="${esc(e.id)}"><label class="field">Причина<textarea name="reason" required maxlength="500">${esc(absence(e)?.reason || '')}</textarea></label>
    <div class="player-actions"><button class="player-button" type="submit">Надіслати</button>${button('close','Скасувати','','player-link')}</div></form></dialog>`;
  const s=submission(e), link=safeLink(e.link);
  return `<dialog class="player-dialog" open><div class="player-panel-title"><small>${esc(kinds[e.kind])}</small>${button('close','Закрити','','player-link')}</div>
    <h2>${eventName(e)}</h2><p>${esc(pretty(e.date))}${e.time?' · '+esc(e.time):''} ${e.location?' · '+esc(e.location):''}</p>
    ${e.description ? `<p>${esc(e.description)}</p>` : ''}${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Відкрити матеріал</a>` : ''}
    ${e.kind==='training' ? button('absent','Повідомити про відсутність',e.id) : ''}
    ${e.kind==='homework' ? `<p>${badge(statuses[taskStatus(e)],taskStatus(e))}</p>
      ${s?.comment ? `<p>Коментар тренера · ${esc(s.comment)}</p>` : ''}
      ${['new','in_progress','needs_revision'].includes(taskStatus(e)) ? `<form data-player-form="submit" data-id="${esc(e.id)}">
      <label class="field">Твоя відповідь<textarea name="answer" maxlength="5000" required>${esc(s?.answer || '')}</textarea></label>
      <button type="submit" class="player-button">Надіслати на перевірку</button></form>` : `<p>${esc(s?.answer || '')}</p>`}` : ''}
    </dialog>`;
}
function draw() {
  const el=root(); if (!el || !player) return;
  const initials=esc((player.firstName?.[0] || '')+(player.lastName?.[0] || ''));
  const photo=model?.photo && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(model.photo) ? model.photo : '';
  const groups=(model?.groups || []).map(g=>g.name).join(', ') || player.groupName || 'Групу ще не призначено';
  el.innerHTML=`${preview ? '<div class="player-preview-note">Демонстраційний кабінет · зміни зберігаються лише до перезавантаження. <a href="./">До входу</a></div>' : ''}
    <section class="player-identity"><div class="player-avatar">${photo ? `<img src="${esc(photo)}" alt="Фото гравця">` : initials}</div>
    <div><small>Кабінет гравця</small><h1>${esc(player.firstName)} ${esc(player.lastName)}</h1><p>${esc(groups)}</p></div>
    <label class="player-photo-button">Змінити фото<input type="file" accept="image/jpeg,image/png,image/webp" data-player-photo hidden></label></section>
    <nav class="player-nav" aria-label="Розділи кабінету">${[['home','Головна'],['calendar','Календар'],['homework','Завдання'],['notifications','Сповіщення']].map(([k,l])=>
      `<button type="button" data-player-action="nav" data-id="${k}" class="${section===k?'active':''}" aria-current="${section===k?'page':'false'}">${l}</button>`).join('')}</nav>
    ${error ? `<div class="player-error" role="status">${esc(error)} ${button('retry','Повторити','','player-link')}</div>` : ''}
    ${({home,calendar,homework,notifications}[section] || home)()}${dialogHtml()}`;
}
export async function hydratePlayer(profile, demo=false) {
  player=profile; preview=demo; section='home'; selected=today(); month=selected.slice(0,7); error=''; modal=null;
  model=demo ? demoData() : { groups:[],events:[],attendance:[],submissions:[],absences:[],photo:null };
  draw();
  if (!demo) await reload();
}
async function reload() {
  try { model=await hubCall('activityLoad'); error=''; }
  catch(e) { error='Не вдалося завантажити дані кабінету. '+e.message; }
  draw();
}
export function clearPlayer() { player=null; model=null; modal=null; }
async function savePhoto(file) {
  if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>5*1024*1024) throw Error('Оберіть JPG, PNG або WebP до 5 МБ.');
  const bitmap=await createImageBitmap(file);
  try {
    const canvas=document.createElement('canvas'), scale=Math.min(1,384/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale)); canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    let image=canvas.toDataURL('image/jpeg',.8);
    for(let q=.65;image.length>100000 && q>=.2;q-=.15) image=canvas.toDataURL('image/jpeg',q);
    if(image.length>100000) throw Error('Фото завелике. Оберіть менше зображення.');
    if(!preview) await hubCall('activitySavePhoto',{image});
    model.photo=image;
  } finally { bitmap.close(); }
}
export function installPlayerHandlers(app) {
  app.addEventListener('click',async event=>{
    const b=event.target.closest('[data-player-action]'); if(!b || !player) return;
    const a=b.dataset.playerAction, id=b.dataset.id;
    if(a==='nav') { section=id; modal=null; }
    else if(a==='day') selected=id;
    else if(a==='prev' || a==='next') {
      const d=day(month+'-01'); d.setUTCMonth(d.getUTCMonth()+(a==='next'?1:-1)); month=iso(d).slice(0,7); selected=month+'-01';
    } else if(a==='open' || a==='absent') modal={ type:a,id };
    else if(a==='close') modal=null;
    else if(a==='retry') { if(!preview) await reload(); return; }
    draw();
  });
  app.addEventListener('change',async event=>{
    if(!event.target.matches('[data-player-photo]') || !event.target.files[0]) return;
    try { await savePhoto(event.target.files[0]); error=''; } catch(e) { error=e.message; } draw();
  });
  app.addEventListener('submit',async event=>{
    const form=event.target; if(!form.matches('[data-player-form]')) return;
    event.preventDefault(); const e=events().find(x=>x.id===form.dataset.id); if(!e) return;
    const data=Object.fromEntries(new FormData(form)), type=form.dataset.playerForm;
    const submit=form.querySelector('[type=submit]'); submit.disabled=true;
    try {
      if(!preview) await hubCall(type==='absent'?'activityAbsent':'activitySubmit',
        { eventId:e.id, ...data, ...(type==='submit'?{status:'submitted'}:{}) });
      if(preview) {
        const list=type==='absent'?model.absences:model.submissions;
        const old=list.find(x=>x.eventId===e.id); if(old) Object.assign(old,data,{status:'submitted'});
        else list.push({eventId:e.id,...data,...(type==='submit'?{status:'submitted'}:{})});
      } else await reload();
      modal=null; error=''; draw();
    } catch(err) { error=err.message; modal=null; draw(); } finally { submit.disabled=false; }
  });
}
