// Store snapshots separately from gameplay. Never include access secrets.
export const tables=['players','matches','audit_log','ai_cache','match_recaps','telegram_config'];
export const locked=(now=Date.now())=>now>=Date.parse('2027-01-01T00:00:00+04:00');

export async function snapshot(env,reason='daily'){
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
  const key='domino/'+at+'-'+crypto.randomUUID()+'.json';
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
  await env.DB.prepare('INSERT OR REPLACE INTO backup_status VALUES(1,?,?,?)').bind(at,env.BACKUPS?'R2':'D1',key).run();
  return data;
}
