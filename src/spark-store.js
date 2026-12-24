// Firestore REST adapter. Authorization is enforced by Firestore Security Rules.
const C = name => 'mayak_hub_' + name;
const roles = ['coach', 'player', 'parent'];
const sports = ['Флорбол','Доджбол','Панна-футбол','Регбі-5','Загальна фізична підготовка','Маяк Family'];
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const fail = message => { throw new Error(message); };
const id = value => validId(value) ? value : fail('Некоректний ідентифікатор.');
const clean = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
const encode = value => {
  if (typeof value === 'boolean') return { booleanValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  if (value === null) return { nullValue: null };
  return { stringValue: String(value) };
};
const decode = value => value?.arrayValue ? (value.arrayValue.values || []).map(decode) :
  value?.stringValue ?? value?.booleanValue ?? value?.integerValue ?? value?.timestampValue ?? null;
const unpack = doc => doc?.name ? { id: doc.name.split('/').at(-1), _updateTime: doc.updateTime,
  ...Object.fromEntries(Object.entries(doc.fields || {}).map(([k,v]) => [k, decode(v)])) } : null;
const fields = data => Object.fromEntries(Object.entries(data).map(([k,v]) => [k, encode(v)]));
const approved = (u, role) => u?.status === 'approved' && u.approvedRole === role;
const person = u => ({ uid:u.id, firstName:u.firstName, lastName:u.lastName });
const groupView = g => ({ id:g.id, name:g.name, sport:g.sport, description:g.description || '',
  locationId:g.locationId, coachUid:g.coachUid || '', coachName:g.coachName || '' });
const locationView = l => ({ id:l.id, name:l.name, address:l.address });
const userView = u => u && Object.fromEntries(['requestedRole','approvedRole','status','firstName','lastName','email','phone','birthDate','groupName','childName']
  .filter(k => typeof u[k] === 'string').map(k => [k,u[k]]));
function adult(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
  const d = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0,10) !== date) return false;
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Kyiv' }).format(new Date());
  return date <= (Number(today.slice(0,4)) - 18) + today.slice(4);
}
export function createSparkStore({ projectId, getToken, getSession }) {
  const root = 'projects/' + projectId + '/databases/(default)/documents';
  const url = 'https://firestore.googleapis.com/v1/' + root;
  const name = (collection, key) => root + '/' + C(collection) + '/' + id(key);
  async function request(path, body) {
    const token = await getToken();
    let r;
    try { r = await fetch(path, { method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization:'Bearer ' + token, ...(body === undefined ? {} : { 'Content-Type':'application/json' }) },
      ...(body === undefined ? {} : { body:JSON.stringify(body) }) }); }
    catch { fail('Немає зв’язку з Firestore.'); }
    const json = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = new Error(r.status === 403 ? 'Firestore заборонив доступ. Перевірте правила MAYAK HUB.' :
        r.status === 404 ? 'Документ не знайдено.' : 'Firestore не виконав запит.');
      e.status = r.status; e.code = json.error?.status; throw e;
    }
    return json;
  }
  async function get(collection, key, transaction) {
    const suffix = transaction ? '?transaction=' + encodeURIComponent(transaction) : '';
    try { return unpack(await request('https://firestore.googleapis.com/v1/' + name(collection,key) + suffix)); }
    catch (e) { if (e.status === 404) return null; throw e; }
  }
  async function query(collection, filters = [], transaction) {
    const conditions = filters.map(([field, op, value]) => ({ fieldFilter: {
      field:{ fieldPath:field }, op, value:encode(value) } }));
    const where = conditions.length === 1 ? conditions[0] : conditions.length ?
      { compositeFilter:{ op:'AND', filters:conditions } } : undefined;
    const result = await request(url + ':runQuery', { structuredQuery:{
      from:[{ collectionId:C(collection) }], ...(where ? { where } : {}) },
      ...(transaction ? { transaction } : {}) });
    return result.map(row => unpack(row.document)).filter(Boolean);
  }
  const put = (collection, key, data, previous = null) => ({
    update:{ name:name(collection,key), fields:fields(data) },
    currentDocument:previous?._updateTime ? { updateTime:previous._updateTime } : { exists:false }
  });
  const remove = (collection, key, previous) => ({
    delete:name(collection,key), currentDocument:{ updateTime:previous._updateTime }
  });
  async function transaction(work) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const writes = [], result = await work(undefined, writes);
        if (writes.length > 450) fail('Забагато змін за один раз.');
        await request(url + ':commit', { writes });
        return result;
      } catch (e) {
        if ((e.status === 409 || e.status === 412 || e.code === 'FAILED_PRECONDITION' || e.code === 'ABORTED') && attempt < 2) continue;
        throw e;
      }
    }
  }
  const actor = () => id(getSession()?.uid);
  async function verifiedEmail() {
    try {
      const payload = (await getToken()).split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
      return JSON.parse(atob(payload)).email_verified === true;
    } catch { return false; }
  }
  async function admin() {
    const uid = actor();
    if (!await verifiedEmail() || !await get('admins',uid)) fail('Доступ лише для адміністратора.');
    return uid;
  }
  function audit(writes, uid, action, targets) {
    writes.push(put('audit_logs',crypto.randomUUID(),{ actor:uid, action, targets, createdAt:new Date().toISOString() }));
  }
  const dueValue = (groupId,paymentId,p) => ({
    groupId,paymentId,uid:p.playerUid,title:p.title,due:p.due,status:p.status==='paid'?'paid':'unpaid'
  });
  async function syncPaymentDues(w,paymentId,p) {
    const [members,old]=await Promise.all([
      query('group_members',[['uid','EQUAL',p.playerUid]]),
      query('dues',[['paymentId','EQUAL',paymentId]])
    ]);
    const wanted=new Set(members.map(m=>m.groupId));
    for(const m of members) {
      const key=m.groupId+'_'+paymentId, previous=old.find(d=>d.id===key);
      const value=dueValue(m.groupId,paymentId,p);
      w.push(previous?update('dues',previous,value):put('dues',key,value));
    }
    for(const d of old) if(!wanted.has(d.groupId)) w.push(remove('dues',d.id,d));
  }
  const raw = u => Object.fromEntries(Object.entries(u).filter(([k]) => !['id','_updateTime'].includes(k)));
  const update = (collection, old, changes) => put(collection,old.id,{ ...raw(old), ...changes },old);
  async function groupAccess(writes, groupId, uid, previous, add) {
    const key = groupId + '_' + uid;
    if (add && !previous) writes.push(put('views',key,{ groupId, uid }));
    if (!add && previous) writes.push(remove('views',key,previous));
  }
  async function activityCall(method, data, uid) {
    const me = await get('users',uid);
    const isAdmin = await verifiedEmail() && Boolean(await get('admins',uid));
    const canManage = async groupId => {
      const g = await get('groups',id(groupId));
      if (!g || !(isAdmin || (approved(me,'coach') && g.coachUid === uid))) fail('Немає доступу до групи.');
      return g;
    };
    const ownPlayer = () => { if (!approved(me,'player')) fail('Потрібен підтверджений профіль гравця.'); };
    const kinds = ['training','bible','homework','competition','tournament','camp','club'];
    const date = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
      !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
    const now = () => new Date().toISOString();
    if (method === 'activityLoad') {
      let groups;
      if (isAdmin) groups = await query('groups');
      else if (approved(me,'coach')) groups = await query('groups',[['coachUid','EQUAL',uid]]);
      else {
        ownPlayer();
        const members = await query('group_members',[['uid','EQUAL',uid]]);
        groups = (await Promise.all([...new Set(members.map(m => m.groupId))].map(g => get('groups',g)))).filter(Boolean);
      }
      const managing = isAdmin || approved(me,'coach');
      const [events, attendance, submissions, absences] = await Promise.all([
        Promise.all(groups.map(g => query('events',[['groupId','EQUAL',g.id]]))),
        Promise.all(groups.map(g => query('attendance',[['groupId','EQUAL',g.id], ...(!managing ? [['uid','EQUAL',uid]] : [])]))),
        Promise.all(groups.map(g => query('submissions',[['groupId','EQUAL',g.id], ...(!managing ? [['uid','EQUAL',uid]] : [])]))),
        Promise.all(groups.map(g => query('absences',[['groupId','EQUAL',g.id], ...(!managing ? [['uid','EQUAL',uid]] : [])])))
      ]);
      const members = managing ? (await Promise.all(groups.map(g => query('group_members',[['groupId','EQUAL',g.id]])))).flat() : [];
      const [records, awards] = managing ? await Promise.all([
        Promise.all(groups.map(g=>query('coach_records',[['groupId','EQUAL',g.id]]))),
        Promise.all(groups.map(g=>query('achievements',[['groupId','EQUAL',g.id]])))
      ]) : [[],[await query('achievements',[['playerUid','EQUAL',uid]])]];
      const dues = managing ? (await Promise.all(groups.map(g=>query('dues',[['groupId','EQUAL',g.id]])))).flat() : [];
      const photo = !managing ? await get('photos',uid) : null;
      return { groups:groups.map(groupView), events:events.flat(), attendance:attendance.flat(),
        submissions:submissions.flat(), absences:absences.flat(), members, records:records.flat(), awards:awards.flat(), dues,
        managing, photo:photo?.image || null };
    }
    if (method === 'activitySaveRecord' || method === 'activityAward') {
      const groupId=id(data.groupId), playerId=id(data.uid);
      await canManage(groupId);
      const member=await get('group_members',groupId+'_'+playerId);
      if (!member) fail('Гравця немає в цій групі.');
      const now=new Date().toISOString();
      if(method==='activitySaveRecord') {
        for(const [key,max] of [['notes',3000],['goals',1500],['results',1500]])
          if(typeof data[key]!=='string' || data[key].length>max) fail('Перевірте довжину запису.');
        const key=groupId+'_'+playerId, old=await get('coach_records',key);
        const value={groupId,uid:playerId,notes:data.notes.trim(),goals:data.goals.trim(),results:data.results.trim(),updatedAt:now};
        await transaction(async(tx,w)=>w.push(old?update('coach_records',old,value):put('coach_records',key,value)));
      } else {
        if(!clean(data.title,100) || !date(data.date)) fail('Перевірте назву й дату.');
        const parents=member.parentUids?.length ? member.parentUids : [''];
        await transaction(async(tx,w)=>{
          for(const parentUid of parents) w.push(put('achievements',crypto.randomUUID(),{
            groupId,parentUid,playerUid:playerId,title:clean(data.title,100),date:data.date,description:clean(data.description,500)}));
        });
      }
      return {ok:true};
    }
    if (method === 'activitySavePhoto') {
      if (!approved(me,'player') && me?.requestedRole !== 'player') fail('Фото доступне гравцю.');
      const image = data.image;
      if (typeof image !== 'string' || image.length > 100000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image))
        fail('Фото завелике або має неправильний формат.');
      return transaction(async (tx,w) => {
        const old = await get('photos',uid,tx);
        w.push(old ? update('photos',old,{ image }) : put('photos',uid,{ image }));
        return { ok:true };
      });
    }
    if (method === 'activitySaveEvent') {
      const groupId = id(data.groupId); await canManage(groupId);
      if (!kinds.includes(data.kind) || !date(data.date) || !clean(data.title,100) ||
        (data.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)) ||
        (data.link && !/^https:\/\/[^\s]+$/.test(data.link))) fail('Перевірте назву, дату та посилання.');
      const value = { groupId, kind:data.kind, title:clean(data.title,100), date:data.date, time:clean(data.time,5),
        ...(typeof data.cancelled==='boolean'?{cancelled:data.cancelled}:{}),
        location:clean(data.location,200), description:clean(data.description,2000), link:clean(data.link,1000) };
      return transaction(async (tx,w) => {
        const key = data.id ? id(data.id) : crypto.randomUUID();
        const old = data.id ? await get('events',key,tx) : null;
        if (data.id && (!old || old.groupId !== groupId)) fail('Подію не знайдено.');
        w.push(old ? update('events',old,value) : put('events',key,{ ...value, createdAt:now() }));
        return { id:key };
      });
    }
    if (method === 'activitySubmit' || method === 'activityAbsent' || method === 'activityAttend' || method === 'activityReview') {
      const event = await get('events',id(data.eventId));
      if (!event) fail('Подію не знайдено.');
      const groupId = event.groupId;
      if (method === 'activityAttend' || method === 'activityReview') await canManage(groupId);
      else ownPlayer();
      const playerId = method === 'activityAttend' || method === 'activityReview' ? id(data.uid) : uid;
      const key = event.id + '_' + playerId;
      return transaction(async (tx,w) => {
        if (!await get('group_members',groupId+'_'+playerId,tx)) fail('Гравця немає у групі.');
        if (method === 'activityAttend') {
          if (!['training','bible','competition','tournament','camp','club'].includes(event.kind) ||
            !['attended','late','absent','excused'].includes(data.status)) fail('Перевірте відвідування.');
          const old = await get('attendance',key,tx), value = { groupId, eventId:event.id, uid:playerId, status:data.status, updatedAt:now() };
          w.push(old ? update('attendance',old,value) : put('attendance',key,value));
        } else if (method === 'activityAbsent') {
          if (event.kind !== 'training' || !clean(data.reason,500)) fail('Вкажіть причину відсутності.');
          const old = await get('absences',key,tx), value = { groupId, eventId:event.id, uid, reason:clean(data.reason,500), updatedAt:now() };
          w.push(old ? update('absences',old,value) : put('absences',key,value));
        } else if (method === 'activitySubmit') {
          if (event.cancelled) fail('Тренер скасував це завдання. Онови список завдань.');
          const old = await get('submissions',key,tx);
          if (old?.status==='submitted' || old?.status==='completed')
            fail('Роботу вже надіслано. Онови список завдань.');
          if (event.kind !== 'homework' || (old && !['in_progress','needs_revision'].includes(old.status)) ||
            !['in_progress','submitted'].includes(data.status) || (data.status === 'submitted' && !clean(data.answer,5000)))
            fail('Перевірте завдання та відповідь.');
          const value = { groupId, eventId:event.id, uid, status:data.status, answer:clean(data.answer,5000), updatedAt:now() };
          w.push(old ? update('submissions',old,value) : put('submissions',key,value));
        } else {
          const old = await get('submissions',key,tx);
          if (!old || old.status !== 'submitted' || !['completed','needs_revision'].includes(data.status) ||
            !clean(data.comment,2000)) fail('Вкажіть коментар до роботи.');
          w.push(update('submissions',old,{ status:data.status, comment:clean(data.comment,2000), updatedAt:now() }));
        }
        return { ok:true };
      });
    }
    fail('Невідома дія кабінету.');
  }
  async function parentCall(method, data, uid) {
    if (method.startsWith('parentAdmin')) {
      await admin();
      if (method === 'parentAdminLoad') {
        const [links,payments,achievements,bank]=await Promise.all([
          query('parent_child_links'),query('payments'),query('achievements'),get('club_settings','payments')]);
        return {links,payments,achievements,bank};
      }
      const now=new Date().toISOString();
      if (method === 'parentAdminSyncDues') {
        const payments=await query('payments');
        for(const p of payments) await transaction(async(tx,w)=>{await syncPaymentDues(w,p.id,p);});
        return {ok:true,count:payments.length};
      }
      if (method === 'parentAdminBank') {
        const iban=clean(data.iban,29).replace(/\s/g,'').toUpperCase();
        if (!/^UA\d{27}$/.test(iban) || !clean(data.name,100)) fail('Перевірте назву отримувача та IBAN.');
        const old=await get('club_settings','payments');
        const value={name:clean(data.name,100),iban,purpose:clean(data.purpose,200)};
        await transaction(async(tx,w)=>w.push(old?update('club_settings',old,value):put('club_settings','payments',value)));
        return {ok:true};
      }
      if (method === 'parentAdminReview') {
        const old=await get('payments',id(data.id));
        if(!old || old.status!=='review' || !['paid','rejected'].includes(data.status)) fail('Квитанція недоступна для перевірки.');
        await transaction(async(tx,w)=>{
          const value={...old,status:data.status,updatedAt:now};
          w.push(update('payments',old,{status:data.status,updatedAt:now}));
          await syncPaymentDues(w,old.id,value);
        });
        return {ok:true};
      }
      if (method === 'parentAdminPayment' || method === 'parentAdminAchievement') {
        const parentUid=id(data.parentUid), playerUid=id(data.playerUid);
        if (!await get('parent_child_links',parentUid+'_'+playerUid)) fail('Зв’язок із дитиною не знайдено.');
        const title=clean(data.title,100), date=clean(data.date,10);
        if(!title || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) ||
          new Date(date).toISOString().slice(0,10)!==date) fail('Перевірте назву й дату.');
        let value, collection;
        if(method==='parentAdminPayment') {
          const amount=clean(data.amount,20);
          if(!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount)<=0) fail('Перевірте суму.');
          collection='payments'; value={parentUid,playerUid,title,amount,due:date,status:'awaiting',updatedAt:now};
        } else {
          collection='achievements'; value={parentUid,playerUid,title,date,description:clean(data.description,500)};
        }
        const key=crypto.randomUUID();
        await transaction(async(tx,w)=>{
          w.push(put(collection,key,value));
          if(collection==='payments') await syncPaymentDues(w,key,value);
        });
        return {ok:true};
      }
      fail('Невідома дія.');
    }
    const me = await get('users',uid);
    if (!approved(me,'parent')) fail('Кабінет доступний підтвердженим батькам.');
    const links = await query('parent_child_links',[['parentUid','EQUAL',uid]]);
    const children = links.map(l => ({ uid:l.playerUid, firstName:l.firstName, lastName:l.lastName }));
    if (method === 'parentLoad') {
      const [members, payments, achievements, settings, locations] = await Promise.all([
        query('group_members',[['parentUids','ARRAY_CONTAINS',uid]]),
        query('payments',[['parentUid','EQUAL',uid]]),
        query('achievements',[['parentUid','EQUAL',uid]]), get('club_settings','payments'), query('locations')
      ]);
      const groups = (await Promise.all([...new Set(members.map(m=>m.groupId))].map(g=>get('groups',g)))).filter(Boolean);
      const events = (await Promise.all(groups.map(g=>query('events',[['groupId','EQUAL',g.id]])))).flat();
      const records = await Promise.all(members.filter(m=>children.some(c=>c.uid===m.uid)).map(async m => {
        const filters=[['groupId','EQUAL',m.groupId],['uid','EQUAL',m.uid]];
        const [attendance, submissions] = await Promise.all([query('attendance',filters),query('submissions',filters)]);
        return { uid:m.uid, attendance, submissions };
      }));
      const photos = await Promise.all(children.map(c=>get('photos',c.uid)));
      return { children:children.map((c,i)=>({ ...c, photo:photos[i]?.image || '',
        groups:groups.filter(g=>members.some(m=>m.uid===c.uid && m.groupId===g.id)).map(g=>({
          ...groupView(g), location:locations.find(l=>l.id===g.locationId)?.name || '',
          address:locations.find(l=>l.id===g.locationId)?.address || '' })),
        attendance:records.filter(r=>r.uid===c.uid).flatMap(r=>r.attendance),
        submissions:records.filter(r=>r.uid===c.uid).flatMap(r=>r.submissions) })),
        events, payments:payments.map(p=>({ ...p, receipt:undefined, hasReceipt:Boolean(p.receipt) })),
        achievements, bank:settings ? { name:settings.name, iban:settings.iban, purpose:settings.purpose } : null };
    }
    if (method === 'parentReceipt') {
      const payment = await get('payments',id(data.id));
      if (!payment || payment.parentUid !== uid || !['awaiting','rejected'].includes(payment.status) ||
        typeof data.image !== 'string' || data.image.length > 100000 ||
        !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data.image)) fail('Не вдалося додати квитанцію.');
      await transaction(async (tx,w) => {
        w.push(update('payments',payment,{ receipt:data.image, status:'review', updatedAt:new Date().toISOString() }));
      });
      return { ok:true };
    }
    fail('Невідома дія.');
  }
  async function call(method, data = {}) {
    const uid = actor();
    if (method.startsWith('activity')) return activityCall(method,data,uid);
    if (method.startsWith('parent')) return parentCall(method,data,uid);
    if (method === 'hubGetProfile') {
      const [u, a] = await Promise.all([get('users',uid),get('admins',uid)]);
      const profile = userView(u);
      return { profile:a && await verifiedEmail() ? { ...(profile || { firstName:'Адміністратор', lastName:'MAYAK HUB', email:getSession().email }),
        requestedRole:'super_admin', approvedRole:'super_admin', status:'approved' } : profile };
    }
    if (method === 'hubCreateProfile') {
      if (!roles.includes(data.requestedRole) || data.consent !== true) fail('Перевірте профіль.');
      const p = { requestedRole:data.requestedRole, status:'pending', firstName:clean(data.firstName,80),
        lastName:clean(data.lastName,80), email:getSession().email, phone:clean(data.phone || '',30),
        consent:true, createdAt:new Date().toISOString() };
      if (!p.firstName || !p.lastName || !p.email) fail('Вкажіть ім’я, прізвище та пошту.');
      if (p.requestedRole === 'player') { p.birthDate = clean(data.birthDate,10); p.groupName = clean(data.groupName,100); }
      if (p.requestedRole === 'parent') p.childName = clean(data.childName,160);
      if (['player','parent'].includes(p.requestedRole)) p.inviteCode = clean(data.inviteCode,100);
      await transaction(async (tx,w) => { if (await get('users',uid,tx)) fail('Профіль уже існує.'); w.push(put('users',uid,p)); });
      return { ok:true };
    }
    if (method === 'hubOwnAvatar' || method === 'hubPlayerAvatar') return { photo:null };
    if (method === 'hubUploadAvatar') fail('Фото вимкнено в безкоштовній версії.');
    if (method === 'hubParentChildren') {
      const links = await query('parent_child_links',[['parentUid','EQUAL',uid]]);
      return { children:links.map(l => ({ uid:l.playerUid, firstName:l.firstName, lastName:l.lastName, groupName:l.groupName || '' })) };
    }
    if (method === 'hubMyGroups') {
      const me = await get('users',uid);
      if (!approved(me,'coach') && !approved(me,'player') && !approved(me,'parent')) fail('Профіль ще не підтверджено.');
      let groups = [], children;
      const locations = await query('locations');
      if (approved(me,'coach')) {
        groups = await query('groups',[['coachUid','EQUAL',uid]]);
        groups = await Promise.all(groups.map(async g => ({ ...groupView(g),
          players:(await query('group_members',[['groupId','EQUAL',g.id]])).map(m => ({ uid:m.uid, firstName:m.firstName, lastName:m.lastName })) })));
      } else if (approved(me,'player') || approved(me,'parent')) {
        const members = await query('group_members',[[approved(me,'player') ? 'uid' : 'parentUids',
          approved(me,'player') ? 'EQUAL' : 'ARRAY_CONTAINS',uid]]);
        const ids = [...new Set(members.map(m => m.groupId))];
        groups = (await Promise.all(ids.map(g => get('groups',g)))).filter(Boolean).map(groupView);
        if (approved(me,'parent')) {
          const links = await query('parent_child_links',[['parentUid','EQUAL',uid]]);
          children = links.map(l => ({ uid:l.playerUid, firstName:l.firstName, lastName:l.lastName,
            groups:groups.filter(g => members.some(m => m.groupId === g.id && m.uid === l.playerUid)) }));
        }
      } else fail('Профіль не підтверджено.');
      return children ? { children, locations:locations.map(locationView) } : { groups, locations:locations.map(locationView) };
    }
    await admin();
    if (method === 'hubAdminList') {
      const users = await query('users');
      return { users:users.map(u => ({ uid:u.id, ...userView(u) })), next:null };
    }
    if (method === 'hubGroupAdminData') {
      const [locations,groups,users,members] = await Promise.all([query('locations'),query('groups'),query('users'),query('group_members')]);
      return { sports, locations:locations.map(locationView), groups:groups.map(groupView),
        coaches:users.filter(u => approved(u,'coach')).map(person), players:users.filter(u => approved(u,'player')).map(person),
        members:members.map(m => ({ groupId:m.groupId, uid:m.uid })) };
    }
    if (method === 'hubReview') return transaction(async (tx,w) => {
      const u = await get('users',id(data.uid),tx);
      if (!u || u.status !== 'pending' || data.identityVerified !== true || !['approve','reject'].includes(data.action)) fail('Перевірте заявку.');
      if (data.action === 'approve' && !(u.requestedRole === 'coach' || (u.requestedRole === 'player' && adult(u.birthDate))))
        fail('Потрібна прив’язка законного представника.');
      w.push(update('users',u,data.action === 'approve' ? { status:'approved', approvedRole:u.requestedRole } : { status:'rejected' }));
      audit(w,uid,data.action,[u.id]); return { ok:true };
    });
    if (method === 'hubLinkChild') return transaction(async (tx,w) => {
      const pId = id(data.parentId), cId = id(data.playerId);
      const [p,c,link] = await Promise.all([get('users',pId,tx),get('users',cId,tx),get('parent_child_links',pId+'_'+cId,tx)]);
      if (!p || !c || p.requestedRole !== 'parent' || c.requestedRole !== 'player' || data.guardianVerified !== true ||
        !['pending','approved'].includes(p.status) || !['pending','approved'].includes(c.status) || link) fail('Перевірте прив’язку.');
      const members = await query('group_members',[['uid','EQUAL',cId]],tx);
      const views = await Promise.all(members.map(m => get('views',m.groupId+'_'+pId,tx)));
      w.push(put('parent_child_links',pId+'_'+cId,{ parentUid:pId, playerUid:cId, firstName:c.firstName, lastName:c.lastName, groupName:c.groupName || '' }));
      if (p.status === 'pending') w.push(update('users',p,{ status:'approved', approvedRole:'parent' }));
      if (c.status === 'pending') w.push(update('users',c,{ status:'approved', approvedRole:'player' }));
      members.forEach((m,i) => {
        w.push(update('group_members',m,{ parentUids:[...new Set([...(m.parentUids || []),pId])] }));
        if (!views[i]) w.push(put('views',m.groupId+'_'+pId,{ groupId:m.groupId, uid:pId }));
      });
      audit(w,uid,'link_child',[pId,cId]); return { ok:true };
    });
    if (method === 'hubSaveLocation' || method === 'hubSaveGroup') return transaction(async (tx,w) => {
      const collection = method === 'hubSaveLocation' ? 'locations' : 'groups';
      const key = data.id ? id(data.id) : crypto.randomUUID(), old = await get(collection,key,tx);
      if (data.id && !old) fail('Запис не знайдено.');
      const value = { name:clean(data.name,100) };
      if (!value.name) fail('Вкажіть назву.');
      if (collection === 'locations') { value.address = clean(data.address,200); if (!value.address) fail('Вкажіть адресу.'); }
      else {
        value.sport = data.sport; value.locationId = id(data.locationId); value.coachUid = data.coachUid ? id(data.coachUid) : '';
        value.description = clean(data.description || '',500);
        const loc = await get('locations',value.locationId,tx), coach = value.coachUid ? await get('users',value.coachUid,tx) : null;
        value.coachName = coach ? [coach.firstName,coach.lastName].join(' ') : '';
        if (!sports.includes(value.sport) || !loc || (value.coachUid && !approved(coach,'coach'))) fail('Перевірте групу й тренера.');
      }
      w.push(old ? update(collection,old,value) : put(collection,key,value)); audit(w,uid,'save_'+collection,[key]); return { id:key };
    });
    if (method === 'hubSetMember') return transaction(async (tx,w) => {
      const groupId = id(data.groupId), playerId = id(data.uid), key = groupId+'_'+playerId;
      const [g,p,m] = await Promise.all([get('groups',groupId,tx),get('users',playerId,tx),get('group_members',key,tx)]);
      if (!g || !approved(p,'player') || typeof data.add !== 'boolean' || data.add === Boolean(m)) fail('Перевірте членство.');
      const links = await query('parent_child_links',[['playerUid','EQUAL',playerId]],tx);
      const parents = links.map(l => l.parentUid), viewers = [playerId,...parents];
      const views = await Promise.all(viewers.map(v => get('views',groupId+'_'+v,tx)));
      let others = [];
      if (!data.add) others = (await query('group_members',[['groupId','EQUAL',groupId]],tx)).filter(x => x.uid !== playerId);
      if (data.add) {
        w.push(put('group_members',key,{ groupId, uid:playerId, firstName:p.firstName, lastName:p.lastName, parentUids:parents }));
        viewers.forEach((v,i) => { if (!views[i]) w.push(put('views',groupId+'_'+v,{ groupId, uid:v })); });
        const payments=await query('payments',[['playerUid','EQUAL',playerId]],tx);
        for(const payment of payments) {
          const dueKey=groupId+'_'+payment.id, old=await get('dues',dueKey,tx);
          const value=dueValue(groupId,payment.id,payment);
          w.push(old?update('dues',old,value):put('dues',dueKey,value));
        }
      } else {
        w.push(remove('group_members',key,m));
        const dues=await query('dues',[['groupId','EQUAL',groupId],['uid','EQUAL',playerId]],tx);
        for(const due of dues) w.push(remove('dues',due.id,due));
        viewers.forEach((v,i) => {
          const retained = v !== playerId && others.some(x => (x.parentUids || []).includes(v));
          if (views[i] && !retained) w.push(remove('views',groupId+'_'+v,views[i]));
        });
      }
      audit(w,uid,data.add ? 'add_member' : 'remove_member',[groupId,playerId]); return { ok:true };
    });
    fail('Невідома дія.');
  }
  return { call };
}
