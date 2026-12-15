// Store snapshots separately from gameplay. Never include access secrets.
export const tables=['players','matches','audit_log','ai_cache','match_recaps','telegram_config'];

export async function snapshot(env,reason='daily',archiveKey=null){
  const schema=(await env.DB.prepare("SELECT name,sql FROM sqlite_master WHERE type='table'").all()).results;
  const names=tables.filter(t=>schema.some(s=>s.name===t));
  if(!['players','matches','audit_log'].every(t=>names.includes(t))) throw Error('Missing league tables');
  const rows=await env.DB.batch(names.map(name=>env.DB.prepare('SELECT * FROM '+name+' ORDER BY rowid')));
  const at=new Date().toISOString();
  const data={version:1,at,reason,tables:{}};
  names.forEach((name,i)=>{
    if(!Array.isArray(rows[i]?.results)||rows[i].success===false) throw Error('Incomplete snapshot');
    data.tables[name]=rows[i].results;
  });
  const key=archiveKey||'domino/'+at+'-'+crypto.randomUUID()+'.json';
  const body=JSON.stringify(data);
  if(env.BACKUPS){
    await env.BACKUPS.put(key,body);
    const copy=await env.BACKUPS.get(key);
    if(!copy||await copy.text()!==body) throw Error('R2 verification failed');
  } else {
    // Same-database fallback survives application resets only.
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS league_snapshots (key TEXT, reason TEXT, part INTEGER, body TEXT NOT NULL, PRIMARY KEY(key,part))').run();
    // Split on Unicode boundaries to keep individual D1 rows small.
    const pieces=body.match(/[\s\S]{1,120000}/gu);
    await env.DB.batch(pieces.map((part,i)=>env.DB.prepare('INSERT INTO league_snapshots VALUES(?,?,?,?)').bind(key,reason,i,part)));
    const rows=await env.DB.prepare('SELECT body FROM league_snapshots WHERE key=? ORDER BY part').bind(key).all();
    if(rows.results.map(r=>r.body).join('')!==body)throw Error('D1 verification failed');
    await env.DB.prepare("DELETE FROM league_snapshots WHERE key IN (SELECT DISTINCT key FROM league_snapshots WHERE reason='daily' ORDER BY key DESC LIMIT -1 OFFSET 14)").run();
  }
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS backup_status (id INTEGER PRIMARY KEY, at TEXT, destination TEXT, object_key TEXT)').run();
  await env.DB.prepare('INSERT OR REPLACE INTO backup_status VALUES(?,?,?,?)').bind(env.BACKUPS?2:1,at,env.BACKUPS?'R2':'D1',key).run();
  return data;
}

// At 03:00 Baku (23:00 UTC) a new slot starts on the 10th, 20th and month-end.
// A later run catches up after a missed trigger, using the actual capture time.
export function archiveSlot(time) {
  const d = new Date(time + 3600000);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth()+1, 0)).getUTCDate();
  const day = d.getUTCDate();
  d.setUTCDate(day===last ? last : day>=20 ? 20 : day>=10 ? 10 : 0);
  return d.toISOString().slice(0,10);
}

const prefix='domino/scheduled/';
export async function archive(env,time) {
  if(!env.BACKUPS) throw Error('Missing R2 binding');
  const slot=archiveSlot(time);
  const exists=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='backup_status'").first();
  const previous=exists && await env.DB.prepare('SELECT at FROM backup_status WHERE id=2').first();
  if(previous && archiveSlot(Date.parse(previous.at))>=slot) return;
  const date=new Date(time+4*3600000).toISOString().slice(0,10);
  await snapshot(env,'scheduled',prefix+date+'.json');
  const keys=[];
  let cursor;
  do {
    const page=await env.BACKUPS.list({prefix,cursor});
    for(const {key} of page.objects)
      if(/^domino\/scheduled\/\d{4}-\d{2}-\d{2}\.json$/.test(key)) keys.push(key);
    cursor=page.truncated?page.cursor:undefined;
  } while(cursor);
  const expired=keys.sort().slice(0,-36);
  if(expired.length) await env.BACKUPS.delete(expired);
}
