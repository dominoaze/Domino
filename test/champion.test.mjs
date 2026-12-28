import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {question} from '../src/questions.js';
const q='2027-ci ildə kim çempion olma ehtimalı var?';
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync('test/league.sql','utf8'));
 for(const name of ['Sabir','Azər','Natiq','Qonaq','Adil'])db.prepare('INSERT INTO players(name) VALUES(?)').run(name);
 db.exec('UPDATE players SET archived=1 WHERE id=5');
 const add=(year,id=1,cancelled=0)=>db.prepare('INSERT INTO matches(w1,w2,l1,l2,result,played_at,cancelled) VALUES(?,2,3,4,1,?,?)').run(id,year+'-01-01',cancelled);
 const env={DB:{prepare(sql){let args=[];return {bind(...a){args=a;return this},all(){return {results:db.prepare(sql).all(...args)}}}}}};
 const ask=(body={},season=2026)=>question(new Request('https://test/api/question',{method:'POST',body:JSON.stringify({q,period:'all',ai:false,...body})}),env,season);
 return {ask,add,env};
}
test('2027 forecast keeps all-history selector, excludes cancelled games, guests and archived players',async()=>{
 const {ask,add}=fixture();
 assert.match((await ask()).error,/20 oyun/);
 for(let i=0;i<40;i++)add(2026,i%2?1:5);
 add(2026,1,1);
 const r=await ask();
 assert.equal(r.period,'all');assert.equal(r.scope,'2026 · 40 oyun');
 assert.match(r.title,/2027/);assert.match(r.lines.join(' '),/sıfır xalla/);
 assert.doesNotMatch(JSON.stringify(r),/Adil|Qonaq —|sınaq/);
 assert.deepEqual(await ask(),r);
 assert.equal((await ask({},2027)).scope,r.scope);
 assert.doesNotMatch((await ask({q:'Cəmi neçə oyun olub?'})).scope,/sınaq/);
 add(2027);assert.equal((await ask({},2027)).scope,'2026 · 40 oyun / 2027 · 1 oyun');
 assert.ok((await ask({q:'2029 kim çempion olacaq?'})).error);
});
test('champion AI explains anonymous statistics only, with offline fallback',async t=>{
 const {ask,add,env}=fixture();
 for(let i=0;i<50;i++)add(2026);
 const fallback=await ask({ai:true});assert.match(fallback.lines.at(-1),/alınmadı/);
 env.ANTHROPIC_API_KEY='mock';env.AUTH_LIMITER={limit:()=>({success:true})};
 let sent;
 t.mock.method(globalThis,'fetch',async(url,o)=>{
  sent=JSON.parse(o.body).messages[0].content;
  return Response.json({content:[{type:'tool_use',name:'explain',input:{angle:'pace',summary:'P1 və P2 eyni xalı toplayıb.'}}]});
 });
 const r=await ask({ai:true});
 assert.doesNotMatch(sent,/Sabir|Azər|played_at|çempion/);
 assert.match(r.lines[0],/Sabir və Azər/);assert.equal(r.lines[1],fallback.lines[0]);
 assert.ok(!(await ask({ai:false})).lines[0].includes('AI'));
});
test('production page script parses and no trial labels remain',()=>{
 const html=readFileSync('public/index.html','utf8');
 new Function(html.split('<script>')[1].split('</script>')[0]);
 assert.doesNotMatch(html+readFileSync('src/index.js','utf8'),/sınaq/i);
});
