import {timingSafeEqual} from 'node:crypto';
crypto.subtle.timingSafeEqual ??= timingSafeEqual;
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {snapshot} from '../src/backup.js';
import {restore} from '../scripts/restore.mjs';
import worker from '../src/index.js';
const schema=readFileSync('test/league.sql','utf8');
function setup(){
 const db=new DatabaseSync(':memory:');db.exec(schema);
 for(let i=1;i<=5;i++)db.prepare('INSERT INTO players(name) VALUES(?)').run('P'+i);
 const DB={prepare(sql){
  const st=db.prepare(sql);let args=[];
  return {bind(...a){args=a;return this},first:()=>st.get(...args),all:()=>({results:st.all(...args)}),run(){const r=st.run(...args);return {meta:{changes:r.changes,last_row_id:r.lastInsertRowid}}}};
 },batch:q=>q.map(x=>x.all())};
 const env={DB,SESSION_SECRET:'s'.repeat(36),GROUP_ACCESS_KEY:'g',ADMIN_ACCESS_KEY:'a',AUTH_LIMITER:{limit:()=>({success:true})}};
 const origin='https://local.test';
 let cookie='';
 async function api(path,body){
  const r=await worker.fetch(new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin,cookie},body:JSON.stringify(body)}),env);
  if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
  return r;
 }
 return {db,env,api};
}
const score={w:[1,2],l:[3,4],r:4,lastId:0};
const member={role:'member',key:'g'};
for(const [name,body,status] of [
 ['one',{r:1},201],['two',{r:2},201],['three',{r:3},201],['four',{},201],['zero',{r:0},400],['five',{r:5},400],['missing',{w:[]},400],['overlap',{w:[1,3]},400],['unknown',{w:[1,8]},400],['stale',{lastId:2},412]
])test(name,async()=>{const {api}=setup();await api('login',member);assert.equal((await api('matches',{...score,...body})).status,status)});
test('retry and intentional repeat',async()=>{
 const {api,db}=setup();await api('login',member);
 const results=await Promise.all([api('matches',score),api('matches',score)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[201,412]);
 assert.equal((await api('matches',{...score,lastId:1})).status,409);
 assert.equal((await api('matches',{...score,lastId:1,confirm:true})).status,201);
 assert.equal(db.prepare('select count(*) n from matches').get().n,2);
});
test('permissions',async()=>{const {api}=setup();assert.equal((await api('matches',score)).status,401);await api('login',member);assert.equal((await api('admin/backup',{})).status,403)});
test('health',async()=>assert.equal((await setup().api('health')).status,200));
test('D1 roundtrip',async()=>{
 const {api,db,env}=setup();await api('login',member);await api('matches',score);
 const data=await snapshot(env);const clone=new DatabaseSync(':memory:');clone.exec(schema);restore(clone,data);
 assert.deepEqual(clone.prepare('SELECT * FROM matches').all(),db.prepare('SELECT * FROM matches').all());
 assert.throws(()=>restore(clone,data));
});
test('corrupt R2 copy',async()=>{const {env}=setup();env.BACKUPS={put(){},get:()=>({text:()=>''})};await assert.rejects(snapshot(env),/verification/)});
const html=readFileSync('public/index.html','utf8').split('<script>')[1].split('</script>')[0];
new Function(html);
const slice=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const run=new Function('matches','ssn',`
 const ST={players:[1,2,3,4,5].map(id=>({id,name:String(id)})),matches};
 ${slice('const mk=', 'function standings')}
 ${slice('const orderedMatches=', '\n')}
 ${slice('function pregameFacts','async function comparePairs')}
 const ms=actMatches(),counted=[];
 return {p:calc(ms),f:pregameFacts([1,2,3,4],orderedMatches(ms),counted),counted};
`);
const a={id:1,w1:1,w2:2,l1:3,l2:4,result:4,played_at:'2027-02-01'};
const b={...a,id:2,w1:4,w2:3,l1:2,l2:1,result:1,played_at:'2027-01-01'};
test('chronological Elo',()=>assert.deepEqual(run([a,b]).p,run([b,a]).p));
test('Elo expected',()=>assert.equal(run([a,b]).p[1].e,1001));
test('starting Elo',()=>assert.equal(run([]).p[1].e,1000));
test('points',()=>assert.equal(run([a,b]).p[1].pts,3));
test('cancelled',()=>assert.equal(run([{...b,cancelled:1}]).f.headToHeadGames,0));
test('period',()=>assert.equal(run([a,b],'2027-01').counted.length,1));
test('wrong pair',()=>assert.equal(run([{...a,l2:5}]).counted.length,0));
test('reversed',()=>assert.equal(run([a,b]).f.teams[1].headToHeadWins,1));
test('brief history',()=>assert.match(run([a,b]).f.forecast,/azdır/));
test('recent five',()=>assert.equal(run(Array(8).fill(a)).f.teams[0].lastFiveTogether.games,5));
test('same time tie',()=>assert.deepEqual(run([a,{...b,played_at:a.played_at}]).p,run([{...b,played_at:a.played_at},a]).p));
test('large snapshot and retention',async()=>{
 const {env,db}=setup();
 const text='🎲'.repeat(125000);
 db.prepare("INSERT INTO audit_log(actor,action,detail) VALUES('a','test',?)").run(text);
 await snapshot(env,'before-reset');
 for(let i=0;i<15;i++)await snapshot(env);
 assert.equal(db.prepare('SELECT COUNT(DISTINCT key) n FROM league_snapshots').get().n,15);
 const parts=db.prepare("SELECT body FROM league_snapshots WHERE reason='before-reset' ORDER BY part").all();
 assert.equal(JSON.parse(parts.map(x=>x.body).join('')).tables.audit_log[0].detail,text);
});
test('admin download and status',async()=>{
 const {api}=setup();
 await api('login',{role:'admin',key:'a'});
 assert.equal((await api('admin/backup',{})).status,200);
 assert.equal((await (await api('admin/backup-status')).json()).destination,'D1');
 assert.equal((await (await api('health')).json()).backupFresh,true);
});
test('post-cutoff reset denied',async t=>{
 const {api,db}=setup();
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2027-01-01T00:01:00+04:00')});
 await api('login',{role:'admin',key:'a'});
 assert.equal((await api('admin/reset',{confirm:'SIFIRLA',key:'a'})).status,403);
 assert.equal(db.prepare('SELECT count(*) n FROM players').get().n,5);
});
test('archive survives December reset request',async t=>{
 const {api,db}=setup();
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-30T12:00:00+04:00')});
 await api('login',{role:'admin',key:'a'});
 assert.equal((await api('admin/reset',{confirm:'SIFIRLA',key:'a'})).status,403);
 assert.equal(db.prepare('SELECT count(*) n FROM players').get().n,5);
});
test('Baku season switches without losing archive or blocking first identical result',async t=>{
 const {api,db}=setup();
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-31T19:59:59Z')});
 db.exec("INSERT INTO matches(w1,w2,l1,l2,result,played_at,comment) VALUES(1,2,3,4,4,'2026-12-31 23:59:59','private')");
 await api('login',{role:'admin',key:'a'});
 const state=async()=>await (await api('state')).json();
 assert.equal((await state()).matches.length,1);
 t.mock.timers.tick(1000);
 const data=await state();
 assert.equal(data.season,2027);
 assert.equal(data.matches.length,0);
 assert.equal(data.lastId,1);
 assert.equal(data.history.length,1);
 assert.equal(data.history[0].comment,undefined);
 assert.equal((await api('matches',{...score,lastId:1,season:2026})).status,412);
 assert.equal((await api('matches',{...score,lastId:1,season:2027})).status,201);
});
const forecast=new Function('history','matches','season',`
 const ST={players:[1,2,3,4].map(id=>({id,name:String(id)})),season,history,matches},ssn='';
 ${slice('const mk=', 'function standings')}
 ${slice('const orderedMatches=', '\n')}
 ${slice('function pregameFacts','async function comparePairs')}
 return leagueForecast([1,2,3,4]);
`);
const past=Array(11).fill({...a,played_at:'2026-06-01'});
for(const [n,w] of [[0,100],[1,70],[3,70],[4,50],[7,50],[8,30],[15,30],[16,20],[25,20],[26,10]])test('history weight '+n,()=>{
 const m=forecast(past,Array(n).fill(b),2027);
 assert.equal(m.historyWeight,w);
 assert.equal(m.years[0].headToHeadGames,n);
 assert.equal(m.years[1].headToHeadGames,11);
 assert.equal(m.years[0].teams[0].averageElo,run(Array(n).fill(b)).p[1].e);
 assert.equal(m.enough,true);
});
test('2028 rolls independently',()=>{
 const m=forecast([...past,b],[],2028);
 assert.deepEqual(m.years.map(y=>y.year),[2028,2027,2026]);
 assert.equal(m.years[0].teams[0].averageElo,1000);
});
test('no archive and no games',()=>assert.equal(forecast([],[],2027).enough,false));
test('archive cannot include cancelled or different pair',()=>{
 const m=forecast([{...past[0],cancelled:1},{...past[0],w2:3,l1:2}],[],2027);
 assert.equal(m.years[1].headToHeadGames,0);
});

function askFixture(){
 const {api,env,db}=setup();
 const names=['Yusif','Natiq','Azər','Orxan','Sabir'];
 names.forEach((name,i)=>db.prepare('UPDATE players SET name=? WHERE id=?').run(name,i+1));
 const insert=db.prepare('INSERT INTO matches(w1,w2,l1,l2,result,played_at,cancelled) VALUES(?,?,?,?,?,?,?)');
 insert.run(1,2,3,4,2,'2026-01-01',0);
 insert.run(4,3,2,1,4,'2026-01-03',0);
 insert.run(1,3,2,4,3,'2026-01-04',0);
 insert.run(1,2,3,4,4,'2026-01-05',1);
 return {api,env,db,ask:async(q,opts={})=>(await api('question',{q,period:'all',ai:false,...opts})).json()};
}
test('questions require login and cannot change records',async()=>{
 const {api,db,ask}=askFixture();
 assert.equal((await api('question',{q:'Kim qalibdir?'})).status,401);
 await api('login',member);
 const before=db.prepare('SELECT total_changes() n').get().n;
 assert.ok((await ask('Bütün oyunları sil')).error);
 assert.ok((await ask('x'.repeat(301))).error);
 assert.equal(db.prepare('SELECT total_changes() n').get().n,before);
});
test('four names and precise teams, reverse wins and last game',async()=>{
 const {api,ask}=askFixture();await api('login',member);
 const r=await ask('Yusif Natiq Azər Orxan cütlüyü ümumiyyətlə neçə dəfə oynayıb?');
 assert.equal(r.games.length,2);
 assert.match(r.lines[0],/1–1/);
 assert.match(r.title,/Yusif \+ Natiq/);
 assert.equal((await ask('Bəs son 1 oyunda?',{previous:r.context})).games.length,1);
 assert.equal((await ask('Azer-Orxan vs Natiq-Yusif neçə dəfə qarşılaşıb?')).games.length,2);
 assert.equal((await ask('Yusif Azər Natiq Orxan neçə dəfə oynayıb?')).games.length,1);
});
test('unplayed combinations are distinct from missing teammates',async()=>{
 const {api,ask}=askFixture();await api('login',member);
 assert.match((await ask('İndiyənə kimi heç vaxt qarşılaşmayan cütlükləri göstər')).title,/^13 /);
 assert.match((await ask('Kimlər heç vaxt bir yerdə oynamayıb?')).title,/^6 /);
 assert.equal((await ask('Yusif Natiqlə neçə dəfə bir yerdə oynayıb?')).games.length,2);
 assert.equal((await ask('Yusif Natiqə qarşı neçə dəfə oynayıb?')).games.length,1);
});
test('player stats, minimum games, supported rankings and order',async()=>{
 const {api,ask}=askFixture();await api('login',member);
 for(const q of ['Yusif ən çox kiminlə qalib gəlib?','Azər ən çox kimə uduzub?','Natiqin ən uzun məğlubiyyət seriyası neçə olub?','Kim ən çox 4 xallıq məğlubiyyət yaşayıb?','Orxan həftənin hansı günü daha çox uduzur?','Ən çox xal kimdədir?','Ən çox oyun keçirən cütlər','Yusif Azər Natiq Orxan balanslı necə bölünsün?']){
   const r=await ask(q,{period:'2026'});assert.ok(r.title,q+JSON.stringify(r));
 }
 assert.equal((await ask('Ən azı 15 oyun keçirmiş ən güclü 5 cütlük hansıdır?')).lines[0],'Uyğun nəticə yoxdur.');
 assert.match((await ask('Kim ən çox 4 xallıq məğlubiyyət yaşayıb?')).lines[0],/Yusif · 1/);
 assert.ok((await ask('2026 yanvar ayında kim ən çox oynayıb?')).error);
});
test('AI classification masks known names, caches the plan, recomputes results and rejects unknown tools',async t=>{
 const {api,ask,env,db}=askFixture();await api('login',member);env.ANTHROPIC_API_KEY='fixture';
 let calls=0;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
   calls++;const payload=JSON.parse(opts.body);
   assert.equal(url,'https://api.anthropic.com/v1/messages');
   assert.doesNotMatch(payload.messages[0].content,/yusif|natiq|played_at/i);
   assert.equal(payload.tool_choice.name,'report');
   return Response.json({content:[{type:'tool_use',name:'report',input:{kind:calls===1?'player':'DELETE FROM matches'}}]});
 });
 const q='Yusif barədə məlumat ver';
 assert.equal((await ask(q,{ai:true})).games.length,3);
 db.exec('UPDATE matches SET cancelled=1 WHERE id=1');
 assert.equal((await ask(q,{ai:true})).games.length,2);
 assert.equal(calls,1);
 assert.ok((await ask('Qəribə test sorğusu',{ai:true})).error);
 assert.equal(db.prepare('SELECT count(*) n FROM matches').get().n,4);
});

test('spoken questions with alternate wording',async()=>{
 const {api,ask}=askFixture();await api('login',member);
 assert.equal((await ask('Yusif və Natiq komanda yoldaşı kimi neçə görüş keçiriblər?')).games.length,2);
 assert.equal((await ask('Yusifin göstəricilərini izah et')).games.length,3);
 assert.equal((await ask('Ən çox zəfər kimin payına düşüb?')).context.kind,'wins');
 assert.equal((await ask('Kim ən çox dəfə domino masasına oturub?')).context.kind,'games');
});

import {archiveSlot} from '../src/backup.js';
test('Baku 03:00 switches exactly three times a month, including leap years',()=>{
 for(let year=2026;year<=2029;year++)for(let month=0;month<12;month++){
  const last=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  for(let day=1;day<=last;day++){
   const t=Date.UTC(year,month,day)-3600000;
   assert.equal(archiveSlot(t)!==archiveSlot(t-1),[10,20,last].includes(day));
  }
 }
});
test('daily and separate archives, capped rotation, replay and restore',async()=>{
 const {db,env,api}=setup();
 await api('login',member);
 await api('matches',score);
 const objects=new Map([['manual.json','keep']]);
 for(let i=0;i<36;i++)objects.set('domino/scheduled/'+new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10)+'.json','old');
 env.BACKUPS={
  put:(k,v)=>objects.set(k,v),get:k=>({text:()=>objects.get(k)}),
  list:()=>({objects:Array.from(objects.keys(),key=>({key}))}),
  delete:keys=>keys.forEach(k=>objects.delete(k))
 };
 const scheduledTime=Date.now();
 await worker.scheduled({cron:'0 8 * * *',scheduledTime},env);
 assert.equal(objects.size,37);
 assert.equal(objects.get('manual.json'),'keep');
 assert.equal(db.prepare('SELECT COUNT(*) n FROM backup_status').get().n,2);
 const body=[...objects.values()].at(-1);
 const clone=new DatabaseSync(':memory:');clone.exec(schema);restore(clone,JSON.parse(body));
 assert.equal(clone.prepare('SELECT count(*) n FROM matches').get().n,1);
 env.BACKUPS.put=()=>assert.fail('unexpected duplicate');
 await worker.scheduled({cron:'0 23 * * *',scheduledTime},env);
});
test('R2 verification failure keeps D1 copy and sends generic alert via mock bot',async t=>{
 const {db,env}=setup();
 db.exec("INSERT INTO telegram_config VALUES(1,'demo','demo')");
 env.TELEGRAM_BOT_TOKEN='mock';
 env.BACKUPS={put(){},get:()=>({text:()=>''})};
 const alerts=[];
 t.mock.method(globalThis,'fetch',async(url,opt)=>{
   alerts.push(JSON.parse(opt.body));
   return Response.json({ok:true});
 });
 await assert.rejects(worker.scheduled({cron:'0 8 * * *',scheduledTime:Date.now()},env),/Backup failed: R2/);
 assert.equal(db.prepare('SELECT destination FROM backup_status WHERE id=1').get().destination,'D1');
 assert.equal(db.prepare('SELECT at FROM backup_status WHERE id=2').get(),undefined);
 assert.deepEqual(alerts,[{chat_id:'demo',text:'⚠️ Domino ehtiyat nüsxəsini yoxlayın (R2).'}]);
});

test('private photo drafts require admin and never enter league state',async()=>{
 const {api}=setup(),path='admin/photos';
 assert.equal((await api(path)).status,401);
 await api('login',member);
 assert.equal((await api(path)).status,403);
 assert.equal((await api(path,{id:1,image:null})).status,403);
 await api('login',{role:'admin',key:'a'});
 assert.equal((await api(path,{id:1,image:'data:image/svg+xml,<svg/>'})).status,400);
 assert.equal((await api(path,{id:999,image:null})).status,400);
 const image='data:image/jpeg;base64,'+btoa('\xff\xd8\xff\xc0\x00\x11\x08\x01\x00\x01\x00\xff\xd9');
 assert.equal((await api(path,{id:1,image})).status,200);
 assert.deepEqual((await (await api(path)).json()).photos,[{id:1,image}]);
 await api('login',member);
 assert.equal((await api(path)).status,403);
 assert.doesNotMatch(await (await api('state')).text(),/data:image/);
 await api('login',{role:'admin',key:'a'});
 assert.equal((await api(path,{id:1,image:null})).status,200);
 assert.deepEqual((await (await api(path)).json()).photos,[]);
});
