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
