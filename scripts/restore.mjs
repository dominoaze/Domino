import { DatabaseSync } from 'node:sqlite';
import {readFileSync,openSync,closeSync} from 'node:fs';
import {tables} from '../src/backup.js';
import {pathToFileURL} from 'node:url';
export function restore(db,data){
  if(data.version!==1||!['players','matches','audit_log'].every(t=>Array.isArray(data.tables[t])))throw Error('Incomplete backup');
  db.exec('BEGIN');
  try {
    for(const t of tables){
      if(!data.tables[t])continue;
      if(db.prepare('SELECT count(*) n FROM '+t).get().n)throw Error('Target must be empty');
      const columns=db.prepare('PRAGMA table_info('+t+')').all().map(x=>x.name);
      for(const row of data.tables[t]){
        const keys=Object.keys(row);
        if(!keys.every(k=>columns.includes(k)))throw Error('Schema mismatch');
        db.prepare('INSERT INTO '+t+' ('+keys.join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')').run(...Object.values(row));
      }
      if(db.prepare('SELECT count(*) n FROM '+t).get().n!==data.tables[t].length)throw Error('Row mismatch');
    }
    if(db.prepare('PRAGMA foreign_key_check').get()||db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Integrity check failed');
    db.exec('COMMIT');
  } catch(e){db.exec('ROLLBACK');throw e}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,out]=process.argv.slice(2);
  const data=JSON.parse(readFileSync(file));
  closeSync(openSync(out,'wx',0o600));
  const db=new DatabaseSync(out);
  db.exec(readFileSync(new URL('../test/league.sql',import.meta.url),'utf8'));
  restore(db,data);
  db.close();
  console.log('Verified',data.tables.matches.length,'games');
}
