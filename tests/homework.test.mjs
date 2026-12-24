import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = (await readFile(new URL('../src/player.js', import.meta.url), 'utf8'))
  .replace("import { hubCall } from './firebase.js';", 'let hubCall; export function useStore(fn){ hubCall=fn; }');
const player = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const task = {id:'exercise',groupId:'g',title:'Ведення м’яча',kind:'homework',date:'2099-03-15'};
const profile = {firstName:'Гравець'};

function setup(t) {
  const original = globalThis.document;
  const handlers = {};
  const dialog = {showModal(){},addEventListener(){}};
  const panel = {querySelector: () => dialog};
  globalThis.document = {querySelector: () => panel};
  const db = {groups:[{id:'g',name:'Група'}],events:[task],submissions:[],absences:[],attendance:[]};
  const writes = [];
  player.useStore(async (method,payload) => {
    if(method==='activityLoad')return structuredClone(db);
    assert.equal(method,'activitySubmit');
    if(db.offline)throw Error('Немає зв’язку');
    writes.push(payload);
    db.submissions=[payload];
  });
  player.installPlayerHandlers({addEventListener(name,fn){handlers[name]=fn;}});
  t.after(()=>{
    player.clearPlayer();
    if(original===undefined)delete globalThis.document;
    else globalThis.document=original;
  });
  const click=(playerAction,id=task.id)=>handlers.click({target:{closest:()=>({dataset:{playerAction,id}})}});
  const feedback={}, button={textContent:'Надіслати тренеру'};
  const elements=Object.assign([button],{answer:{value:''},done:{checked:false}});
  const form={
    elements, dataset:{id:task.id,playerForm:'submit'},matches:()=>true,
    querySelector:s=>s==='.task-error'?feedback:button
  };
  const submit=(text,done=false)=>{
    elements.answer.value=text;
    elements.done.checked=done;
    return handlers.submit({target:form,preventDefault(){}});
  };
  return {panel,db,writes,feedback,button,click,submit};
}

test('the player can open a new group assignment before its deadline and confirm a practice exercise', async t=>{
  const {panel,db,writes,click,submit,feedback}=setup(t);
  db.events=[];
  await player.hydratePlayer(profile);
  db.events=[task,{...task,id:'old',title:'Скасовано',cancelled:true}];
  await click('nav','homework');
  assert.match(panel.innerHTML,/Ведення м’яча/);
  assert.doesNotMatch(panel.innerHTML,/Скасовано/);
  await click('nav','home');
  assert.match(panel.innerHTML,/Виконати/);
  await click('open');
  await submit('   ');
  assert.match(feedback.textContent,/Додай відповідь/);
  assert.equal(writes.length,0);
  await submit('',true);
  assert.deepEqual(writes,[{eventId:task.id,answer:'Вправу виконано.',status:'submitted'}]);
  assert.match(panel.innerHTML,/На перевірці/);
  await click('open');
  assert.doesNotMatch(panel.innerHTML,/data-player-form="submit"/);
  await submit('Повтор');
  assert.equal(writes.length,1);
});

test('failed sends preserve the draft in this session and never mark a task as submitted', async t=>{
  const {panel,db,writes,click,submit,feedback,button}=setup(t);
  await player.hydratePlayer(profile);
  await click('open');
  db.offline=true;
  await submit('Результат <1>');
  assert.equal(button.disabled,false);
  assert.match(feedback.textContent,/Немає зв’язку/);
  assert.equal(writes.length,0);
  await click('close');
  assert.match(panel.innerHTML,/Продовжити/);
  await click('open');
  assert.match(panel.innerHTML,/Результат &lt;1&gt;/);
  player.clearPlayer();
  await player.hydratePlayer({firstName:'Інший'});
  await click('open');
  assert.doesNotMatch(panel.innerHTML,/Результат &lt;1&gt;/);
});

test('review feedback supports resubmission and only accepted work counts towards progress',async t=>{
  const {panel,db,writes,click,submit}=setup(t);
  db.submissions=[{eventId:task.id,status:'needs_revision',answer:'Спроба',comment:'Повтори <ще раз>'}];
  await player.hydratePlayer(profile);
  assert.match(panel.innerHTML,/Доопрацювати/);
  assert.match(panel.innerHTML,/0\/1/);
  await click('open');
  assert.match(panel.innerHTML,/Повтори &lt;ще раз&gt;/);
  assert.match(panel.innerHTML,/Спроба<\/textarea>/);
  await submit('Три підходи');
  assert.equal(writes[0].answer,'Три підходи');
  await click('nav','home');
  assert.match(panel.innerHTML,/0\/1/);
  db.submissions[0].status='completed';
  await click('nav','homework');
  assert.match(panel.innerHTML,/Виконано/);
  await click('nav','home');
  assert.match(panel.innerHTML,/1\/1/);
});
