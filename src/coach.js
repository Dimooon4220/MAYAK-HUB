import { hubCall } from './firebase.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv'}).format(new Date());
const shift=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const fmt=s=>s?new Intl.DateTimeFormat('uk-UA',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(s+'T12:00:00Z')):'—';
const kinds={training:'Тренування',bible:'Маяк Family',homework:'Домашнє завдання',competition:'Змагання',tournament:'Турнір',camp:'Табір',club:'Подія клубу / оголошення'};
const marks={attended:'Присутній',late:'Запізнився',absent:'Відсутній',excused:'Поважна причина'};
const tabs={home:'Головна',team:'Команда',calendar:'Календар',tasks:'Завдання',dues:'Внески',profile:'Профіль'};
let model=null, profile=null, preview=false, tab='home', groupId='', day='', month='', dueMonth='', modal=null, message='', busy=false;
let loadVersion=0, loadState='ready', loadError='';
const root=()=>document.querySelector('#coach-area');
const full=p=>[p.firstName,p.lastName].filter(Boolean).join(' ');
const group=()=>model?.groups.find(g=>g.id===groupId);
const members=()=>model?.members.filter(m=>m.groupId===groupId)||[];
const events=()=> (model?.events||[]).filter(e=>e.groupId===groupId && !e.cancelled).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
const mark=(e,uid)=>model.attendance.find(a=>a.eventId===e.id && a.uid===uid)?.status||'';
const sub=(e,uid)=>model.submissions.find(s=>s.eventId===e.id && s.uid===uid);
const btn=(a,l,id='',cls='player-link')=>'<button type="button" class="'+cls+'" data-coach-action="'+a+'" data-id="'+esc(id)+'">'+esc(l)+'</button>';
const input=(n,l,t='text',v='',attrs='required')=>'<label class="field">'+esc(l)+'<input name="'+n+'" type="'+t+'" value="'+esc(v)+'" '+attrs+'></label>';
const area=(n,l,v='',max=2000)=>'<label class="field">'+esc(l)+'<textarea name="'+n+'" maxlength="'+max+'">'+esc(v)+'</textarea></label>';
const options=(obj,value)=>Object.entries(obj).map(([k,l])=>'<option value="'+esc(k)+'" '+(k===value?'selected':'')+'>'+esc(l)+'</option>').join('');
function sample(){
  const d=today(),g='g1';
  return {groups:[{id:g,name:'Маяк Men',sport:'Флорбол',coachName:'Тестовий тренер'},{id:'g2',name:'Маяк U15',sport:'Флорбол'}],
    members:[{groupId:g,uid:'p1',firstName:'Данило',lastName:'Приклад'},{groupId:g,uid:'p2',firstName:'Марія',lastName:'Приклад'},{groupId:'g2',uid:'p3',firstName:'Олексій',lastName:'Приклад'}],
    events:[{id:'e1',groupId:g,kind:'training',title:'Тренування з флорболу',date:d,time:'18:50',location:'Ліцей №12'},
      {id:'e2',groupId:g,kind:'bible',title:'Маяк Family',date:shift(d,1),time:'17:30'},
      {id:'e3',groupId:g,kind:'homework',title:'Завдання до зустрічі',date:shift(d,2),time:'',description:'Прочитай уривок і напиши відповідь.'},
      {id:'e4',groupId:g,kind:'training',title:'Попереднє тренування',date:shift(d,-3),time:'18:50'}],
    attendance:[{eventId:'e4',uid:'p1',status:'attended',groupId:g},{eventId:'e4',uid:'p2',status:'absent',groupId:g}],
    submissions:[{eventId:'e3',uid:'p1',groupId:g,status:'submitted',answer:'Моя відповідь.'}],
    absences:[{eventId:'e1',uid:'p2',groupId:g,reason:'Не зможу прийти'}],records:[],awards:[],
    dues:[{groupId:g,uid:'p1',title:'Клубний внесок',due:d,status:'paid'},
      {groupId:g,uid:'p2',title:'Клубний внесок',due:d,status:'unpaid'}]};
}
function groupSelect(){
  return '<label class="field coach-group">Навчальна група<select data-coach-group>'+
    model.groups.map(g=>'<option value="'+esc(g.id)+'" '+(g.id===groupId?'selected':'')+'>'+esc(g.name)+'</option>').join('')+'</select></label>';
}
function eventRow(e){
  return '<article class="parent-row"><span class="parent-dot '+esc(e.kind)+'"></span><div><strong>'+esc(e.title)+'</strong><small>'+esc(kinds[e.kind])+' · '+esc(fmt(e.date))+' '+esc(e.time||'')+' · '+esc(e.location||'')+(e.cancelled?' · Скасовано':'')+'</small></div>'+
    (e.cancelled?btn('edit','Відновити',e.id):
    (e.kind==='homework'?btn('task','Роботи',e.id):btn('attendance','Відвідування',e.id))+btn('edit','Змінити',e.id))+'</article>';
}
function home(){
  const list=events(), past=list.filter(e=>e.kind==='training' && e.date<today()), roster=members();
  const total=past.length*roster.length, present=model.attendance.filter(a=>['attended','late'].includes(a.status)&&past.some(e=>e.id===a.eventId)).length;
  const pending=model.submissions.filter(s=>s.status==='submitted'&&list.some(e=>e.id===s.eventId));
  const absent=roster.filter(m=>past.slice(-3).length===3 && past.slice(-3).every(e=>['absent','excused'].includes(mark(e,m.uid))));
  return '<div class="coach-metrics">'+[['Гравців',roster.length],['Груп',model.groups.length],['Відвідування',total?Math.round(100*present/total)+'%':'—'],['На перевірці',pending.length]].map(([l,v])=>'<section class="player-panel"><small>'+l+'</small><h2>'+v+'</h2></section>').join('')+'</div>'+
    '<section class="player-panel"><h2>Швидкі дії</h2><div class="player-actions">'+btn('new','Нове тренування','training')+btn('new','Додати завдання','homework')+btn('new','Оголошення','club')+btn('new','Біблійна зустріч','bible')+btn('award','Нагородити')+'</div></section>'+
    '<section class="player-panel"><h2>Сьогодні</h2>'+(list.filter(e=>e.date===today()).map(eventRow).join('')||'<p class="player-empty">Подій немає.</p>')+'</section>'+
    '<section class="player-panel"><h2>Найближчі події</h2>'+ (list.filter(e=>e.date>today()).slice(0,5).map(eventRow).join('')||'<p class="player-empty">Подій немає.</p>')+'</section>'+
    '<section class="player-panel"><h2>Потребують уваги</h2><p>Робіт на перевірці · '+pending.length+'</p>'+btn('tab','Перевірити завдання','tasks')+
    '<p>Три останні тренування пропущено</p>'+ (absent.map(m=>btn('record',full(m),m.uid)).join(' ')||'<small>Таких записів немає.</small>')+'</section>'+
    '<section class="player-panel"><h2>Аналітика групи</h2>'+analytics()+'</section>'+
    '<section class="player-panel"><h2>Останні досягнення</h2>'+awards()+'</section>';
}
function analytics(){
  const list=events(), past=list.filter(e=>e.date<today()&&['training','bible'].includes(e.kind));
  const count=kind=>{const ev=past.filter(e=>e.kind===kind);const total=ev.length*members().length;
    const present=model.attendance.filter(a=>ev.some(e=>e.id===a.eventId)&&['attended','late'].includes(a.status)).length;
    return {total,present};};
  return [['training','Тренування'],['bible','Маяк Family']].map(([k,l])=>{
    const n=count(k),pct=n.total?Math.round(100*n.present/n.total):null;
    return '<div class="coach-chart-row"><strong>'+l+'</strong><span>'+(pct===null?'Немає даних':n.present+'/'+n.total+' · '+pct+'%')+'</span>'+
      '<div class="player-progress"><i style="width:'+(pct||0)+'%"></i></div></div>';
  }).join('')+'<p>Завдань виконано · '+model.submissions.filter(s=>s.status==='completed'&&list.some(e=>e.id===s.eventId)).length+
    ' · На перевірці · '+model.submissions.filter(s=>s.status==='submitted'&&list.some(e=>e.id===s.eventId)).length+'</p>';
}
function awards(){
  const list=model.awards.filter(a=>a.groupId===groupId), unique=[...new Map(list.map(a=>[a.playerUid+'|'+a.title+'|'+a.date,a])).values()];
  return unique.map(a=>'<article class="parent-row"><div><strong>'+esc(a.title)+'</strong><small>'+esc(full(members().find(m=>m.uid===a.playerUid)||{}))+' · '+esc(fmt(a.date))+'</small></div></article>').join('')||'<p class="player-empty">Досягнень поки немає.</p>';
}
function team(){
  const rows=members().map(m=>{
    const past=events().filter(e=>['training','bible'].includes(e.kind)&&e.date<today()), present=past.filter(e=>['attended','late'].includes(mark(e,m.uid))).length;
    return '<article class="parent-row"><span class="player-avatar coach-avatar">'+esc((m.firstName?.[0]||'')+(m.lastName?.[0]||''))+'</span><div><strong>'+esc(full(m))+'</strong><small>Відвідано '+present+'/'+past.length+'</small></div>'+btn('record','Картка',m.uid)+'</article>';
  }).join('');
  return '<section class="player-panel"><h2>Склад команди</h2>'+ (rows||'<p class="player-empty">Гравців ще немає.</p>')+btn('award','Додати досягнення')+'</section>';
}
function calendar(){
  const first=month+'-01', d=new Date(first+'T12:00:00Z'), offset=(d.getUTCDay()+6)%7, end=new Date(d);end.setUTCMonth(end.getUTCMonth()+1,0);
  let cells='<span></span>'.repeat(offset);
  for(let i=0;i<end.getUTCDate();i++){const s=shift(first,i);cells+=btn('day',String(i+1),s,'cal-day '+(s===day?'chosen ': '')+(s===today()?'today':'')) .replace('</button>',(events().some(e=>e.date===s)?'<i></i>':'')+'</button>');}
  return '<section class="player-panel"><div class="player-panel-title">'+btn('prev','‹')+'<h2>'+esc(new Intl.DateTimeFormat('uk-UA',{month:'long',year:'numeric',timeZone:'UTC'}).format(d))+'</h2>'+btn('next','›')+'</div>'+
    '<div class="calendar-grid">'+['Пн','Вт','Ср','Чт','Пт','Сб','Нд'].map(x=>'<small>'+x+'</small>').join('')+cells+'</div></section>'+
    '<section class="player-panel"><h2>'+esc(fmt(day))+'</h2>'+ (model.events.filter(e=>e.groupId===groupId&&e.date===day).map(eventRow).join('')||'<p class="player-empty">Подій немає.</p>')+btn('new','Додати подію','training')+'</section>';
}
function tasks(){
  const list=events().filter(e=>e.kind==='homework');
  const counts=new Map();
  for(const s of model.submissions)if(s.status==='submitted' && s.groupId===groupId)
    counts.set(s.eventId,(counts.get(s.eventId)||0)+1);
  const awaiting=e=>counts.get(e.id)||0;
  list.sort((a,b)=>awaiting(b)-awaiting(a));
  return '<section class="player-panel"><div class="player-panel-title"><h2>Завдання</h2>'+
    (preview?'':btn('retry','Оновити'))+'</div>'+btn('new','Створити завдання','homework','player-button')+
    (list.map(e=>'<article class="parent-row"><div><strong>'+esc(e.title)+'</strong><small>До '+esc(fmt(e.date))+' '+esc(e.time)+' · на перевірці '+awaiting(e)+'</small></div>'+
      btn('task',awaiting(e)?'Перевірити роботи':'Переглянути',e.id)+btn('edit','Змінити',e.id)+'</article>').join('')||'<p class="player-empty">Завдань немає.</p>')+'</section>';
}
function dues(){
  const list=(model.dues||[]).filter(d=>d.groupId===groupId && (!dueMonth||d.due?.startsWith(dueMonth)));
  const roster=members(), paid=roster.filter(m=>{const rows=list.filter(d=>d.uid===m.uid);return rows.length&&rows.every(d=>d.status==='paid');}).length;
  const unpaid=roster.filter(m=>list.some(d=>d.uid===m.uid&&d.status!=='paid')).length;
  return '<section class="player-panel"><h2>Журнал внесків</h2><label class="field coach-group">Місяць оплати<input type="month" data-coach-due-month value="'+esc(dueMonth)+'"></label>'+
    '<div class="player-actions">'+btn('all-months','Усі місяці')+'</div>'+
    '<div class="coach-metrics">'+[['Оплачено',paid],['Є неоплачені',unpaid],['Без нарахувань',roster.filter(m=>!list.some(d=>d.uid===m.uid)).length]].map(([l,n])=>'<div class="player-panel"><small>'+l+'</small><h2>'+n+'</h2></div>').join('')+'</div>'+
    roster.map(m=>{
      const rows=list.filter(d=>d.uid===m.uid);
      return '<article class="parent-row"><div><strong>'+esc(full(m))+'</strong>'+
        (rows.map(d=>'<small>'+esc(d.title)+' · до '+esc(fmt(d.due))+'</small>').join('')||'<small>Немає нарахувань за період</small>')+'</div>'+
        '<div>'+rows.map(d=>'<p class="player-badge '+(d.status==='paid'?'completed':'')+'">'+(d.status==='paid'?'Оплачено':'Очікує оплати')+'</p>').join('')+'</div></article>';
    }).join('')+'<small>Статус оплати підтверджує адміністратор. Квитанції тренеру недоступні.</small></section>';
}
function profileView(){return '<section class="player-panel"><h2>Профіль тренера</h2><p>'+esc(full(profile))+'</p><p>'+esc(profile.email||'')+'</p><p>'+esc(profile.phone||'')+'</p><h3>Призначені групи</h3>'+model.groups.map(g=>'<p>'+esc(g.name)+' · '+esc(g.sport)+'</p>').join('')+'</section>';}
function dialog(){
  if(!modal) return '';
  const e=model.events.find(x=>x.id===modal.id), m=members().find(x=>x.uid===modal.id);
  let html='';
  if(modal.type==='edit'||modal.type==='new'){
    const val=modal.type==='edit'?e:{kind:modal.id||'training',date:day||today(),time:'',title:''};
    if(!val) return '';
    const homework=val.kind==='homework';
    html='<h2>'+(modal.type==='edit'?'Редагувати подію':homework?'Нове завдання':'Нова подія')+'</h2>'+
      (homework?'<p>Для групи «'+esc(group().name)+'». Гравці зможуть написати відповідь або підтвердити виконання вправи.</p>':'')+'<form data-coach-form="event">'+
      '<label class="field">Тип<select name="kind">'+options(kinds,val.kind)+'</select></label>'+input('title','Назва','text',val.title,'required maxlength="100"')+
      input('date',homework?'Здати до':'Дата','date',val.date)+input('time','Час','time',val.time,'')+input('location','Місце','text',val.location,'maxlength="200"')+
      area('description','Опис / завдання',val.description)+input('link','Посилання на матеріали','url',val.link,'maxlength="1000" placeholder="https://"')+
      (modal.type==='new'?'<label class="field">Повторення<select name="repeat"><option value="1">Одноразово</option><option value="4">Щотижня, 4 рази</option><option value="8">Щотижня, 8 разів</option><option value="12">Щотижня, 12 разів</option></select></label>':'')+
      '<button class="player-button">Зберегти</button></form>'+(modal.type==='edit'?btn('cancel',e.cancelled?'Відновити подію':'Скасувати подію',e.id):'');
  } else if(modal.type==='attendance' && e){
    html='<h2>Відвідування</h2><p>'+esc(e.title)+' · '+esc(fmt(e.date))+'</p>'+btn('all-present','Усі присутні',e.id)+
      members().map(p=>'<form class="coach-inline" data-coach-form="mark" data-uid="'+esc(p.uid)+'" data-event="'+esc(e.id)+'"><strong>'+esc(full(p))+'</strong>'+
        '<select name="status" required><option value="">Не позначено</option>'+options(marks,mark(e,p.uid))+'</select><button class="player-link">Зберегти</button>'+
        (model.absences.find(a=>a.eventId===e.id&&a.uid===p.uid)?'<small>Повідомлення про відсутність отримано</small>':'')+'</form>').join('');
  } else if(modal.type==='task' && e) {
    const pending=p=>sub(e,p.uid)?.status==='submitted';
    const roster=members().sort((a,b)=>Number(pending(b))-Number(pending(a)));
    html='<h2>'+esc(e.title)+'</h2><p class="task-text">'+esc(e.description)+'</p>'+
      (/^https:\/\/[^\s]+$/.test(e.link||'')?'<a href="'+esc(e.link)+'" target="_blank" rel="noopener noreferrer">Матеріали</a>':'')+
      (roster.length?'':'<p>У цій групі ще немає гравців.</p>')+roster.map(p=>{
      const s=sub(e,p.uid);
      return '<article class="parent-row"><div><strong>'+esc(full(p))+'</strong><small>'+esc(({submitted:'На перевірці',completed:'Виконано',needs_revision:'На доопрацюванні',in_progress:'У роботі'})[s?.status]||'Не надіслано')+'</small>'+
        (s && s.status!=='in_progress'?'<p class="task-text">'+esc(s.answer)+'</p>':'')+(s?.comment?'<small class="task-text">Коментар тренера · '+esc(s.comment)+'</small>':'')+'</div></article>'+
        (s?.status==='submitted'?'<form data-coach-form="review" data-uid="'+esc(p.uid)+'" data-event="'+esc(e.id)+'"><label class="field">Коментар гравцю<textarea name="comment" maxlength="2000" required></textarea></label><label class="field">Рішення<select name="status">'+options({completed:'Зарахувати',needs_revision:'Повернути на доопрацювання'},'completed')+'</select></label><button class="player-button">Надіслати гравцю</button></form>':'');
    }).join('');
  } else if(modal.type==='record' && m) {
    const r=model.records.find(x=>x.groupId===groupId&&x.uid===m.uid)||{};
    const history=events().filter(e=>mark(e,m.uid)||sub(e,m.uid)).slice(-10).reverse();
    html='<h2>'+esc(full(m))+'</h2><p>Приватні записи бачить тренер групи та адміністратор.</p><form data-coach-form="record">'+
      area('goals','Цілі',r.goals,1500)+area('results','Результати',r.results,1500)+area('notes','Приватні нотатки',r.notes,3000)+'<button class="player-button">Зберегти записи</button></form>'+btn('award','Додати досягнення',m.uid);
    html+='<h3>Останні записи</h3>'+history.map(e=>'<p>'+esc(e.title)+' · '+esc(fmt(e.date))+' · '+
      esc(marks[mark(e,m.uid)]||sub(e,m.uid)?.status||'')+'</p>').join('');
  } else if(modal.type==='award') {
    html='<h2>Нове досягнення</h2><form data-coach-form="award"><label class="field">Гравець<select name="uid" required><option value="">Оберіть гравця</option>'+
      members().map(m=>'<option value="'+esc(m.uid)+'" '+(m.uid===modal.id?'selected':'')+'>'+esc(full(m))+'</option>').join('')+'</select></label>'+
      input('title','Назва','text','','required maxlength="100"')+input('date','Дата','date',today())+area('description','Опис', '',500)+'<button class="player-button">Зберегти досягнення</button></form>';
  }
  return '<dialog open class="player-dialog coach-dialog"><div class="player-panel-title"><small>Кабінет тренера</small>'+btn('close','Закрити')+'</div>'+html+
    (message?'<p role="status" class="player-error">'+esc(message)+'</p>':'')+'</dialog>';
}
function content(){
  if(loadState==='loading')return '<section class="player-panel" role="status">Завантажуємо дані команди…</section>';
  const retry=btn('retry','Спробувати ще раз');
  if(loadState==='failed')return '<section class="player-panel"><h2>Не вдалося завантажити групи</h2><p role="alert">'+esc(loadError)+'</p>'+retry+'</section>';
  if(!model.groups.length)return '<section class="player-panel"><h2>Групи не призначено</h2><p>Адміністратор клубу має призначити вам групу.</p>'+btn('retry','Оновити')+'</section>';
  if(loadState==='partial'){
    const warning='<section class="player-panel"><h2>Доступні лише склад команди та профіль</h2><p role="alert">'+esc(loadError)+'</p>'+retry+'</section>';
    const roster=group().players.map(p=>'<p>'+esc(full(p))+'</p>').join('')||'<p class="player-empty">Гравців ще немає.</p>';
    return groupSelect()+warning+(tab==='profile'?profileView():['home','team'].includes(tab)?'<section class="player-panel"><h2>Склад команди</h2>'+roster+'</section>':'');
  }
  return groupSelect()+({home,team,calendar,tasks,dues,profile:profileView}[tab])()+dialog();
}
function draw(){
  const el=root();if(!el||!model||!profile)return;
  el.innerHTML=(preview?'<div class="player-preview-note">Демонстраційний кабінет · зміни до перезавантаження. <a href="./">До входу</a></div>':'')+
    '<section class="player-identity"><div class="player-avatar">'+esc((profile.firstName?.[0]||'')+(profile.lastName?.[0]||''))+'</div><div><small>Кабінет тренера</small><h1>'+esc(full(profile))+'</h1><p>Керування командою</p></div></section>'+
    '<nav class="player-nav" aria-label="Розділи тренера">'+Object.entries(tabs).map(([k,l])=>btn('tab',l,k,tab===k?'active':'')).join('')+'</nav>'+
    (message&&!modal?'<div class="player-error" role="status">'+esc(message)+'</div>':'')+
    content();
}
export async function hydrateCoach(p,demo=false){
  loadVersion++;loadState='ready';loadError='';
  profile=p;preview=demo;tab='home';day=today();month=day.slice(0,7);dueMonth=month;modal=null;message='';
  if(demo && new URLSearchParams(location.search).get('coach-section')==='dues') tab='dues';
  model=demo?sample():{groups:[]};
  groupId=model.groups[0]?.id||'';
  if(demo)draw();else await reload();
}
async function reload(){
  const version=++loadVersion;
  loadState='loading';loadError='';draw();
  let next, state='ready', error='';
  try{next=await hubCall('activityLoad');}
  catch(e){
    if(version!==loadVersion)return;
    // The roster has its own permissions. Never infer attendance or dues from missing activity data.
    error=e.message;
    try{
      next=await hubCall('hubMyGroups');
      if(!next.groups?.length || !next.groups.every(g=>Array.isArray(g.players)))throw e;
      state='partial';
    }catch{next={groups:[]};state='failed';}
  }
  if(version!==loadVersion)return;
  model=next;loadState=state;loadError=error;
  if(state!=='ready')modal=null;
  if(!model.groups.some(g=>g.id===groupId))groupId=model.groups[0]?.id||'';
  draw();
}
export function clearCoach(){loadVersion++;model=null;profile=null;modal=null;}
async function call(method,data){
  if(!preview)return hubCall(method,data);
  const key=()=>Math.random().toString(36).slice(2);
  if(method==='activitySaveEvent'){
    const old=model.events.find(e=>e.id===data.id);if(old)Object.assign(old,data);else model.events.push({...data,id:key()});
  } else if(method==='activityAttend'){
    const old=model.attendance.find(a=>a.eventId===data.eventId&&a.uid===data.uid);
    if(old)Object.assign(old,data);else model.attendance.push({...data,groupId});
  } else if(method==='activityReview'){
    const old=model.submissions.find(a=>a.eventId===data.eventId&&a.uid===data.uid);if(old)Object.assign(old,data);
  } else if(method==='activitySaveRecord'){
    const old=model.records.find(a=>a.groupId===groupId&&a.uid===data.uid);if(old)Object.assign(old,data);else model.records.push(data);
  } else if(method==='activityAward')model.awards.push({...data,playerUid:data.uid});
}
export function installCoachHandlers(app){
  app.addEventListener('change',ev=>{
    if(ev.target.matches('[data-coach-group]')){groupId=ev.target.value;modal=null;message='';draw();}
    if(ev.target.matches('[data-coach-due-month]')){dueMonth=ev.target.value;draw();}
  });
  app.addEventListener('click',async ev=>{
    const b=ev.target.closest('[data-coach-action]');if(!b||!profile||busy)return;
    const a=b.dataset.coachAction,id=b.dataset.id;message='';
    if(a==='retry'&&loadState!=='loading')return reload();
    if(loadState!=='ready'&&a!=='tab')return;
    if(a==='tab'){
      tab=id;modal=null;
      if(tab==='tasks'&&!preview&&loadState!=='loading')return reload();
    }
    else if(a==='all-months')dueMonth='';
    else if(a==='day')day=id;
    else if(a==='prev'||a==='next'){const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+(a==='next'?1:-1));month=d.toISOString().slice(0,7);day=month+'-01';}
    else if(a==='close')modal=null;
    else if(['new','edit','attendance','task','record','award'].includes(a))modal={type:a,id};
    else if(a==='all-present'||a==='cancel'){
      busy=true;
      try{
        if(a==='all-present')for(const m of members())await call('activityAttend',{eventId:id,uid:m.uid,status:'attended'});
        else {const e=model.events.find(x=>x.id===id);await call('activitySaveEvent',{...e,cancelled:!e.cancelled});}
        modal=null;if(!preview)await reload();message='Збережено.';
      }catch(e){message=e.message;if(!preview)await reload();}finally{busy=false;}
    }
    draw();
  });
  app.addEventListener('submit',async ev=>{
    const f=ev.target;if(!f.matches('[data-coach-form]'))return;
    ev.preventDefault();if(busy)return;busy=true;message='';
    const data=Object.fromEntries(new FormData(f)), type=f.dataset.coachForm, submit=f.querySelector('button');submit.disabled=true;
    try{
      if(type==='event'){
        const repeats=Number(data.repeat||1);let saved=0;
        try{for(let i=0;i<repeats;i++){await call('activitySaveEvent',{...data,groupId,date:shift(data.date,i*7),...(modal.type==='edit'?{id:modal.id}: {})});saved++;}}
        catch(e){if(saved)throw Error('Збережено '+saved+' подій. Решту не створено. '+e.message);throw e;}
      } else if(type==='mark')await call('activityAttend',{groupId,eventId:f.dataset.event,uid:f.dataset.uid,...data});
      else if(type==='review')await call('activityReview',{eventId:f.dataset.event,uid:f.dataset.uid,...data});
      else if(type==='record')await call('activitySaveRecord',{groupId,uid:modal.id,...data});
      else if(type==='award')await call('activityAward',{groupId,...data});
      if(type!=='mark'&&type!=='review')modal=null;
      if(!preview)await reload();message='Збережено.';
      if(type==='mark'||type==='review')modal=null;
    }catch(e){message=e.message;if(!preview)await reload();}
    finally{busy=false;draw();submit.disabled=false;}
  });
}
