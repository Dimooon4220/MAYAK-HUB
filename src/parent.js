import { hubCall } from './firebase.js';
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv'}).format(new Date());
const asDate = s => new Date(s+'T12:00:00Z');
const shift = (s,n) => { const d=asDate(s); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
const fmt = (s,opts={day:'numeric',month:'long'}) => s ? new Intl.DateTimeFormat('uk-UA',{...opts,timeZone:'UTC'}).format(asDate(s)) : '—';
const name = c => [c?.firstName,c?.lastName].filter(Boolean).join(' ');
const kinds = {training:'Тренування',bible:'Маяк Family',homework:'Домашнє завдання',competition:'Змагання',tournament:'Турнір',camp:'Табір',club:'Подія клубу'};
const payStatus = {awaiting:'Очікує оплати',review:'На перевірці',paid:'Оплачено',rejected:'Квитанцію відхилено'};
let state=null, profile=null, demo=false, tab='home', childId='', period='month', selected='', month='', error='', dialog=null;
const root = () => document.querySelector('#parent-area');
const child = () => state?.children.find(c=>c.uid===childId);
const btn = (action,label,id='',cls='player-link') => '<button type="button" class="'+cls+'" data-parent-action="'+action+'" data-id="'+esc(id)+'">'+esc(label)+'</button>';
function sample() {
  const d=date(), g={id:'g1',name:'Маяк Men',coachName:'Тренер клубу',locationId:'l1'};
  return {children:[
    {uid:'c1',firstName:'Данило',lastName:'Приклад',groups:[g],attendance:[{eventId:'e1',status:'attended'},{eventId:'e2',status:'attended'}],submissions:[{eventId:'e3',status:'completed'}]},
    {uid:'c2',firstName:'Марія',lastName:'Приклад',groups:[g],attendance:[],submissions:[]}],
    events:[
      {id:'e1',groupId:'g1',kind:'training',title:'Флорбол',date:shift(d,-3),time:'18:50',location:'Ліцей №12'},
      {id:'e2',groupId:'g1',kind:'bible',title:'Маяк Family',date:shift(d,-2),time:'17:30',location:'Клуб Маяк'},
      {id:'e3',groupId:'g1',kind:'homework',title:'Завдання до зустрічі',date:shift(d,-1)},
      {id:'e4',groupId:'g1',kind:'training',title:'Тренування з флорболу',date:d,time:'18:50',location:'Ліцей №12'},
      {id:'e5',groupId:'g1',kind:'tournament',title:'Клубний турнір',date:shift(d,5),time:'12:00',location:'Спортзал'}],
    payments:[{id:'p1',playerUid:'c1',title:'Клубний внесок',amount:'500',due:d,status:'awaiting'}],
    achievements:[{id:'a1',playerUid:'c1',title:'Перше змагання',description:'Участь у клубному турнірі',date:shift(d,-7)}],bank:null};
}
function events() { const c=child(); return (state?.events || []).filter(e=>c?.groups.some(g=>g.id===e.groupId) && !e.cancelled).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||''))); }
function bounds() {
  const d=date(), dt=asDate(d);
  if(period==='week') {const start=shift(d,-((dt.getUTCDay()+6)%7));return [start,shift(start,6)];}
  if(period==='season') {const y=Number(d.slice(0,4))-(Number(d.slice(5,7))<9?1:0);return [y+'-09-01',(y+1)+'-08-31'];}
  const start=d.slice(0,7)+'-01'; dt.setUTCMonth(dt.getUTCMonth()+1,0); return [start,dt.toISOString().slice(0,10)];
}
function stats() {
  const c=child(), [start,end]=bounds(), d=date();
  const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
  const list=events().filter(e=>e.date>=start && e.date<=end);
  return ['training','bible','homework'].map(kind=>{
    const eligible=list.filter(e=>e.kind===kind);
    let done=0, planned=0, excused=0;
    for(const e of eligible) {
      const a=c.attendance.find(x=>x.eventId===e.id), s=c.submissions.find(x=>x.eventId===e.id);
      if(a?.status==='excused') {excused++;continue;}
      const complete=kind==='homework'?s?.status==='completed':['attended','late'].includes(a?.status);
      const past=e.date<d || (e.date===d && e.time && e.time<clock);
      if(past || complete) {planned++; if(complete) done++;}
    }
    return {kind,done,planned,excused,percent:planned?Math.round(done/planned*100):null};
  });
}
function childrenPicker() {
  return '<div class="parent-children">'+(state.children.map(c=>btn('child',name(c),c.uid,'parent-chip '+(c.uid===childId?'selected':''))).join('') || '<p>Немає прив’язаних дітей.</p>')+'</div>';
}
function overview() {
  const c=child(); if(!c) return '<section class="player-panel"><h2>Мої діти</h2><p>Зверніться до адміністратора клубу для підтвердження зв’язку з дитиною.</p></section>';
  const s=stats(), total=s.reduce((n,x)=>n+x.planned,0), done=s.reduce((n,x)=>n+x.done,0), percent=total?Math.round(done/total*100):null;
  const photo=/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(c.photo||'')?'<img src="'+esc(c.photo)+'" alt="">':esc((c.firstName?.[0]||'')+(c.lastName?.[0]||''));
  return '<section class="player-panel parent-profile"><div class="player-avatar">'+photo+'</div><div><small>Профіль дитини</small><h2>'+esc(name(c))+'</h2><p>'+esc(c.groups.map(g=>g.name).join(', ') || 'Групу ще не призначено')+'</p></div></section>'+
    '<section class="player-panel"><div class="player-panel-title"><h2>Активність дитини</h2></div><div class="parent-period">'+[['week','Тиждень'],['month','Місяць'],['season','Сезон']].map(([k,l])=>btn('period',l,k,'parent-chip '+(period===k?'selected':''))).join('')+'</div>'+
    '<div class="parent-stats"><div class="parent-ring" style="--progress:'+(percent||0)+'%"><span>'+(percent===null?'—':percent+'%')+'</span></div><div class="parent-stat-list">'+s.map(x=>'<div><strong>'+esc(kinds[x.kind])+'</strong><small>'+(x.percent===null?'Немає даних':x.done+'/'+x.planned+' · '+x.percent+'%')+(x.excused?' · поважні пропуски '+x.excused:'')+'</small></div>').join('')+'</div></div><small>Майбутні події не вважаються пропущеними.</small></section>'+
    '<section class="player-panel"><div class="player-panel-title"><h2>Календар</h2>'+btn('prev','‹')+btn('next','›')+'</div>'+calendar()+'</section>'+payments()+achievements();
}
function calendar() {
  const first=month+'-01', d=asDate(first), start=(d.getUTCDay()+6)%7;
  const end=asDate(first); end.setUTCMonth(end.getUTCMonth()+1,0);
  let cells='<span></span>'.repeat(start);
  for(let i=0;i<end.getUTCDate();i++){
    const key=shift(first,i), kindsOnDay=[...new Set(events().filter(e=>e.date===key).map(e=>e.kind))];
    cells+='<button type="button" class="cal-day '+(key===selected?'chosen ':'')+(key===date()?'today':'')+'" data-parent-action="day" data-id="'+key+'">'+(i+1)+'<span class="parent-dots">'+kindsOnDay.map(k=>'<i class="'+esc(k)+'"></i>').join('')+'</span></button>';
  }
  const items=events().filter(e=>e.date===selected);
  return '<h3>'+esc(fmt(first,{month:'long',year:'numeric'}))+'</h3><div class="calendar-grid">'+['Пн','Вт','Ср','Чт','Пт','Сб','Нд'].map(x=>'<small>'+x+'</small>').join('')+cells+'</div>'+
    '<h3>'+esc(fmt(selected))+'</h3>'+ (items.map(e=>'<article class="parent-row"><span class="parent-dot '+esc(e.kind)+'"></span><div><strong>'+esc(e.title)+'</strong><small>'+esc(kinds[e.kind])+(e.time?' · '+esc(e.time):'')+(e.location?' · '+esc(e.location):'')+'</small></div>'+btn('event','Деталі',e.id)+'</article>').join('') || '<p class="player-empty">На цей день подій немає.</p>');
}
function payments() {
  const bank=state.bank, items=state.payments.filter(p=>p.playerUid===childId);
  return '<section class="player-panel"><h2>Оплата</h2>'+(bank?'<p>'+esc(bank.name)+' · '+esc(bank.iban)+'</p>'+btn('copy','Копіювати IBAN'):'<p class="player-empty">Реквізити клубу ще не додано.</p>')+
    (items.map(p=>'<article class="parent-row"><div><strong>'+esc(p.title)+' · '+esc(p.amount)+' грн</strong><small>До '+esc(fmt(p.due))+' · '+esc(payStatus[p.status]||p.status)+'</small></div>'+
    (['awaiting','rejected'].includes(p.status)?'<label class="player-link">Додати квитанцію<input hidden type="file" accept="image/jpeg,image/png,image/webp" data-parent-receipt="'+esc(p.id)+'"></label>':'')+'</article>').join('') || '<p class="player-empty">Платежів поки немає.</p>')+'</section>';
}
function achievements() {
  const list=state.achievements.filter(a=>a.playerUid===childId);
  return '<section class="player-panel"><h2>Досягнення дитини</h2>'+(list.map(a=>'<article class="parent-row"><div><strong>'+esc(a.title)+'</strong><small>'+esc(a.description)+' · '+esc(fmt(a.date))+'</small></div></article>').join('') || '<p class="player-empty">Досягнень поки немає.</p>')+'</section>';
}
function content() {
  if(tab==='home') return childrenPicker()+overview();
  if(tab==='coaches') return childrenPicker()+'<section class="player-panel"><h2>Тренери та групи</h2>'+(child()?.groups.map(g=>'<article class="parent-row"><div><strong>'+esc(g.coachName||'Тренера не призначено')+'</strong><small>'+esc(g.name)+' · '+esc(g.sport||'')+'</small>'+(g.location?'<small>'+esc(g.location)+' · '+esc(g.address||'')+'</small>':'')+'</div></article>').join('')||'<p>Немає призначених тренерів.</p>')+'</section>';
  if(tab==='notifications') {
    const items=state.payments;
    return '<section class="player-panel"><h2>Сповіщення</h2>'+(items.map(p=>'<article class="parent-row"><div><strong>'+esc(p.title)+'</strong><small>'+esc(payStatus[p.status])+'</small></div></article>').join('') || '<p class="player-empty">Нових сповіщень немає.</p>')+
      events().filter(e=>e.date>=date()).slice(0,5).map(e=>'<article class="parent-row"><span class="parent-dot '+esc(e.kind)+'"></span><div><strong>'+esc(e.title)+'</strong><small>'+esc(fmt(e.date))+'</small></div>'+btn('event','Деталі',e.id)+'</article>').join('')+'</section>';
  }
  return '<section class="player-panel"><h2>Профіль</h2><p>'+esc(name(profile))+'</p><p>'+esc(profile.email||'')+'</p><p>'+esc(profile.phone||'')+'</p><h3>Мої діти</h3>'+childrenPicker()+'<p>Новий зв’язок підтверджує адміністратор клубу.</p></section>';
}
function draw() {
  const el=root(); if(!el || !state) return;
  const e=dialog && events().find(x=>x.id===dialog);
  el.innerHTML=(demo?'<div class="player-preview-note">Демонстраційний кабінет · тестові дані. <a href="./">До входу</a></div>':'')+
    '<section class="player-identity"><div><small>Кабінет батьків</small><h1>Вітаємо, '+esc(profile.firstName)+'!</h1><p>Розвиток ваших дітей у клубі</p></div></section>'+
    '<nav class="player-nav" aria-label="Розділи кабінету">'+[['home','Головна'],['coaches','Тренери'],['notifications','Сповіщення'],['profile','Профіль']].map(([k,l])=>btn('tab',l,k,'parent-tab '+(tab===k?'active':''))).join('')+'</nav>'+
    (error?'<div class="player-error" role="status">'+esc(error)+' '+btn('retry','Повторити')+'</div>':'')+content()+
    (e?'<dialog open class="player-dialog"><h2>'+esc(e.title)+'</h2><p>'+esc(kinds[e.kind])+' · '+esc(fmt(e.date))+' '+esc(e.time||'')+'</p><p>'+esc(e.location||'')+'</p><p>'+esc(e.description||'')+'</p>'+
      (/^https:\/\/[^\s]+$/.test(e.link||'')?'<a href="'+esc(e.link)+'" target="_blank" rel="noopener noreferrer">Матеріали</a>':'')+btn('close','Закрити')+'</dialog>':'');
}
export async function hydrateParent(p,preview=false) {
  profile=p; demo=preview; tab='home'; period='month'; selected=date(); month=selected.slice(0,7); dialog=null; error='';
  state=demo?sample():{children:[],events:[],payments:[],achievements:[],bank:null}; childId=state.children[0]?.uid||''; draw();
  if(!demo) await reload();
}
async function reload() {
  try {state=await hubCall('parentLoad'); if(!state.children.some(c=>c.uid===childId)) childId=state.children[0]?.uid||''; error='';}
  catch(e) {error='Не вдалося завантажити кабінет. '+e.message;} draw();
}
export function clearParent() {state=null;profile=null;dialog=null;}
export async function hydrateParentAdmin() {
  const el=document.querySelector('#parent-admin-area'); if(!el) return;
  el.innerHTML='<section class="dash-card">Завантаження оплат…</section>';
  try {
    const data=await hubCall('parentAdminLoad'); if(!el.isConnected) return;
    const links=data.links.map(l=>'<option value="'+esc(l.id)+'">'+esc(l.firstName+' '+l.lastName)+' · '+esc(l.parentUid.slice(0,8))+'</option>').join('');
    const select='<label class="field">Дитина та представник<select name="link" required><option value="">Оберіть зв’язок</option>'+links+'</select></label>';
    const input=(n,l,t='text',v='')=>'<label class="field">'+l+'<input name="'+n+'" type="'+t+'" value="'+esc(v)+'" required maxlength="100"></label>';
    el.innerHTML='<section class="dash-card hub-section"><h2>Оплати й досягнення дітей</h2>'+
      '<button type="button" class="secondary" data-sync-dues>Оновити журнал внесків для тренерів</button>'+
      '<form class="group-form" data-parent-admin="Bank"><h3>Реквізити клубу</h3>'+input('name','Отримувач','text',data.bank?.name)+input('iban','IBAN','text',data.bank?.iban)+input('purpose','Призначення платежу','text',data.bank?.purpose)+'<button class="secondary">Зберегти реквізити</button></form>'+
      '<form class="group-form" data-parent-admin="Payment"><h3>Створити платіж</h3>'+select+input('title','Назва')+input('amount','Сума, грн')+input('date','Термін','date')+'<button class="secondary">Створити платіж</button></form>'+
      '<h3>Перевірка квитанцій</h3>'+data.payments.filter(p=>p.status==='review').map(p=>'<article class="parent-row"><div><strong>'+esc(p.title)+' · '+esc(p.amount)+' грн</strong>'+
        (/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.receipt||'')?'<details><summary>Переглянути квитанцію</summary><img class="parent-receipt" src="'+esc(p.receipt)+'" alt="Квитанція"></details>':'')+'</div>'+
        '<button class="secondary" data-pay-review="paid" data-id="'+esc(p.id)+'">Підтвердити</button><button class="secondary" data-pay-review="rejected" data-id="'+esc(p.id)+'">Відхилити</button></article>').join('')+
      '<form class="group-form" data-parent-admin="Achievement"><h3>Додати досягнення</h3>'+select+input('title','Назва')+input('date','Дата','date')+input('description','Опис')+'<button class="secondary">Зберегти досягнення</button></form><div class="parent-admin-message" role="status"></div></section>';
    el._parentLinks=data.links;
  } catch(e) {if(el.isConnected) el.innerHTML='<section class="dash-card"><p>'+esc(e.message)+'</p></section>';}
}
async function imageData(file) {
  if(!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>5*1024*1024) throw Error('Оберіть зображення до 5 МБ.');
  const bmp=await createImageBitmap(file);
  try {
    const canvas=document.createElement('canvas'), scale=Math.min(1,900/Math.max(bmp.width,bmp.height));
    canvas.width=Math.max(1,Math.round(bmp.width*scale));canvas.height=Math.max(1,Math.round(bmp.height*scale));
    canvas.getContext('2d').drawImage(bmp,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/jpeg',.8);
    for(let q=.65;data.length>100000 && q>=.2;q-=.15) data=canvas.toDataURL('image/jpeg',q);
    if(data.length>100000) throw Error('Зображення завелике. Оберіть меншу квитанцію.');
    return data;
  } finally {bmp.close();}
}
export function installParentHandlers(app) {
  app.addEventListener('click',async ev=>{
    const sync=ev.target.closest('[data-sync-dues]');
    if(sync) {
      sync.disabled=true; const msg=document.querySelector('.parent-admin-message');
      try {
        const result=await hubCall('parentAdminSyncDues');
        if(msg) msg.textContent='Журнал оновлено. Платежів: '+result.count;
      } catch(e) {if(msg) msg.textContent=e.message;}
      finally {sync.disabled=false;}
      return;
    }
    const review=ev.target.closest('[data-pay-review]');
    if(review) {
      review.disabled=true;
      try {await hubCall('parentAdminReview',{id:review.dataset.id,status:review.dataset.payReview});await hydrateParentAdmin();}
      catch(e) {const msg=document.querySelector('.parent-admin-message');if(msg) msg.textContent=e.message;review.disabled=false;}
      return;
    }
    const b=ev.target.closest('[data-parent-action]'); if(!b || !profile) return;
    const a=b.dataset.parentAction, id=b.dataset.id;
    if(a==='tab') {tab=id;dialog=null;}
    if(a==='child') {childId=id;dialog=null;}
    if(a==='period') period=id;
    if(a==='day') selected=id;
    if(a==='prev'||a==='next') {const d=asDate(month+'-01');d.setUTCMonth(d.getUTCMonth()+(a==='next'?1:-1));month=d.toISOString().slice(0,7);selected=month+'-01';}
    if(a==='event') dialog=id;
    if(a==='close') dialog=null;
    if(a==='retry' && !demo) {await reload();return;}
    if(a==='copy') {try {await navigator.clipboard.writeText(state.bank.iban);error='';} catch {error='Не вдалося скопіювати. Виділіть IBAN вручну.';}}
    draw();
  });
  app.addEventListener('change',async ev=>{
    const el=ev.target; if(!el.matches('[data-parent-receipt]') || !el.files[0]) return;
    try {
      const image=await imageData(el.files[0]);
      if(demo) {const p=state.payments.find(p=>p.id===el.dataset.parentReceipt);if(p) p.status='review';}
      else {await hubCall('parentReceipt',{id:el.dataset.parentReceipt,image});await reload();}
      error='';
    } catch(e) {error=e.message;} draw();
  });
  app.addEventListener('submit',async ev=>{
    const form=ev.target; if(!form.matches('[data-parent-admin]')) return;
    ev.preventDefault();const el=document.querySelector('#parent-admin-area'), data=Object.fromEntries(new FormData(form));
    const link=el?._parentLinks?.find(l=>l.id===data.link), type=form.dataset.parentAdmin;
    const msg=el?.querySelector('.parent-admin-message'), button=form.querySelector('button');button.disabled=true;
    try {
      if(type!=='Bank' && !link) throw Error('Оберіть зв’язок із дитиною.');
      await hubCall('parentAdmin'+type,{...data,...(link?{parentUid:link.parentUid,playerUid:link.playerUid}:{})});
      await hydrateParentAdmin(); const updated=el.querySelector('.parent-admin-message'); if(updated) updated.textContent='Збережено.';
    } catch(e) {if(msg) msg.textContent=e.message;button.disabled=false;}
  });
}
