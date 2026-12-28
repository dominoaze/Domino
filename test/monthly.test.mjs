import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../src/index.js';
import {monthlyCron} from '../src/monthly.js';
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync('test/league.sql','utf8'));
 db.exec("INSERT INTO telegram_config(id,chat_id,chat_title) VALUES(1,'-123','Test');");
 for(const name of ['Azər','Sabir','Həsən','Adil'])db.prepare('INSERT INTO players(name) VALUES(?)').run(name);
 for(const [day,c] of [['2025-12-31',0],['2026-01-01',0],['2026-12-31 23:59:59',0],['2026-12-31',1],['2027-01-01',0]])
  db.prepare('INSERT INTO matches(w1,w2,l1,l2,result,played_at,cancelled) VALUES(1,2,3,4,2,?,?)').run(day,c);
 const DB={prepare(sql){let st=db.prepare(sql),args=[];return {bind(...a){args=a;return this},first:()=>st.get(...args),run:()=>({meta:st.run(...args)}),all:()=>({results:st.all(...args)})}},batch:q=>q.map(x=>x.all())};
 return day=>worker.scheduled({cron:monthlyCron,scheduledTime:Date.parse(day+'Z')},{DB,TELEGRAM_BOT_TOKEN:'mock'});
}
test('Baku year end sends one XLSX only, excluding next year and cancelled rows',async t=>{
 const run=fixture(),calls=[];
 t.mock.method(globalThis,'fetch',async (url,{body})=>{calls.push([url,body]);return Response.json({ok:true,result:{message_id:7}})});
 await run('2026-12-30T20:00');assert.equal(calls.length,0);
 await run('2026-12-31T20:00');await run('2026-12-31T20:15');
 assert.equal(calls.length,1);
 const [url,form]=calls[0];assert.ok(url.endsWith('/sendDocument'));
 assert.equal(form.get('chat_id'),'-123');assert.equal(form.get('document').name,'Domino_2026_12.xlsx');
 assert.match(form.get('caption'),/1 oyun .* 2 oyun/);
 const xml=await form.get('document').text();assert.match(xml,/23:59:59/);assert.doesNotMatch(xml,/2027-01|2025-12|chat_id/);
 assert.match(xml,/1019/);assert.match(xml,/Azər \+ Sabir/);
});
test('leap month and retry on explicit Telegram rejection',async t=>{
 const run=fixture();let n=0;
 t.mock.method(globalThis,'fetch',async()=>Response.json(++n===1?{ok:false}:{ok:true,result:{message_id:1}}));
 await run('2028-02-28T20:00');assert.equal(n,0);
 await assert.rejects(run('2028-02-29T20:00'));await run('2028-02-29T20:15');assert.equal(n,2);
});
test('uncertain response does not send a second copy',async t=>{
 const run=fixture();let n=0;
 t.mock.method(globalThis,'fetch',async()=>{n++;throw Error()});
 await assert.rejects(run('2027-02-28T20:00'));await run('2027-02-28T20:15');assert.equal(n,1);
});
