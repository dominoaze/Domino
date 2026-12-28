// Minimal OOXML workbook. Store strings as literal inline cells, never formulas.
const utf=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,x)=>{
  for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0);
  return x;
});
function zip(files){
  const parts=[],central=[];
  const u16=x=>[x&255,(x>>>8)&255],u32=x=>[...u16(x),...u16(x>>>16)];
  let offset=0,size=0;
  for(const [path,xml] of Object.entries(files)){
    const name=utf.encode(path),data=utf.encode(xml);
    let crc=-1;
    for(let i=0;i<data.length;i++)crc=(crc>>>8)^crcTable[(crc^data[i])&255];
    const common=[20,0,0,0,0,0,0,0,33,0,...u32(~crc),...u32(data.length),...u32(data.length),...u16(name.length),0,0];
    const header=Uint8Array.from([80,75,3,4,...common,...name]);
    const entry=Uint8Array.from([80,75,1,2,20,0,...common,...Array(10).fill(0),...u32(offset),...name]);
    parts.push(header,data);central.push(entry);size+=entry.length;offset+=header.length+data.length;
  }
  const count=u16(central.length);
  return new Blob([...parts,...central,Uint8Array.from([80,75,5,6,0,0,0,0,...count,...count,...u32(size),...u32(offset),0,0])],
    {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
const escape=s=>String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const ns='http://schemas.openxmlformats.org/';
const main=ns+'spreadsheetml/2006/main',rel=ns+'officeDocument/2006/relationships';
function workbook(sheets){
  const files={},links=[],types=[],tabs=[];
  const relationships=items=>'<Relationships xmlns="'+ns+'package/2006/relationships">'+items.join('')+'</Relationships>';
  const link=(id,type,path)=>`<Relationship Id="r${id}" Type="${rel}/${type}" Target="${path}"/>`;
  const type=(path,t)=>`<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${t}+xml"/>`;
  files['_rels/.rels']=relationships([link(1,'officeDocument','xl/workbook.xml')]);
  sheets.forEach(([name,widths,rows],i)=>{
    const id=i+1,path='worksheets/sheet'+id+'.xml';
    tabs.push(`<sheet name="${name}" sheetId="${id}" r:id="r${id}"/>`);
    links.push(link(id,'worksheet',path));types.push(type(path,'worksheet'));
    const cols=widths.map((w,j)=>`<col min="${j+1}" max="${j+1}" width="${w}" customWidth="1"/>`).join('');
    const data=rows.map((r,j)=>'<row r="'+(j+1)+'">'+r.map(x=>typeof x==='number'?'<c><v>'+x+'</v></c>':'<c t="inlineStr"><is><t>'+escape(x)+'</t></is></c>').join('')+'</row>').join('');
    files['xl/'+path]=`<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${data}</sheetData><autoFilter ref="A1:${String.fromCharCode(64+widths.length)}${rows.length}"/></worksheet>`;
  });
  files['xl/workbook.xml']=`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${tabs.join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels']=relationships(links);
  files['[Content_Types].xml']=`<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>${type('workbook.xml','sheet.main')}${types.join('')}</Types>`;
  return zip(files);
}
export function report(month,players,matches){
  const people=new Map(players.map(p=>[p.id,{name:p.name,g:0,w:0,pts:0,elo:1000}]));
  const pairs=new Map(),games=[['Oyun №','Tarix','Qalib 1','Qalib 2','Məğlub 1','Məğlub 2','Xal']];
  let count=0;
  for(const m of matches){
    if(m.played_at.startsWith(month))count++;
    const ids=[m.w1,m.w2,m.l1,m.l2],ps=ids.map(id=>people.get(id));
    const delta=20/(1+10**((ps[0].elo+ps[1].elo-ps[2].elo-ps[3].elo)/800));
    games.push([m.id,m.played_at,...ps.map(p=>p.name),m.result]);
    for(const i of [0,2]){
      const sign=i===0?1:-1,[a,b]=ids.slice(i,i+2).sort((x,y)=>x-y),key=a+','+b;
      if(!pairs.has(key))pairs.set(key,{name:people.get(a).name+' + '+people.get(b).name,g:0,w:0,pts:0});
      for(const p of [ps[i],ps[i+1],pairs.get(key)]){
        p.g++;if(i===0)p.w++;p.pts+=sign*m.result;
        if('elo' in p)p.elo+=sign*delta;
      }
    }
  }
  function stats(map,single){
    const rows=[[single?'Oyunçu':'Cüt','Oyun','Qələbə','Məğlubiyyət','Qələbə (%)','Xal',...(single?['Elo']:[])]];
    for(const p of [...map.values()].filter(p=>p.g).sort((a,b)=>b.pts-a.pts))
      rows.push([p.name,p.g,p.w,p.g-p.w,Math.round(1000*p.w/p.g)/10,p.pts,...(single?[Math.round(p.elo)]:[])]);
    return rows;
  }
  return {file:workbook([['Oyunçular',[22,11,12,17,16,10,10],stats(people,true)],['Cütlər',[36,11,12,17,16,10],stats(pairs,false)],['Oyunlar',[12,24,18,18,18,18,9],games]]),
    caption:'Domino Liqası · '+month+'\nAy ərzində '+count+' oyun · İlin əvvəlindən '+matches.length+' oyun'};
}
export const monthlyCron='0,15 20 28-31 * *';
export async function monthly(env,time){
  const date=new Date(time+4*3600000);
  if(date.getUTCDate()!==1)return;
  const until=date.toISOString().slice(0,10),month=new Date(Date.parse(until)-86400000).toISOString().slice(0,7);
  const db=env.DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS monthly_exports (month TEXT PRIMARY KEY, chat TEXT NOT NULL, status TEXT NOT NULL, message_id INTEGER)').run();
  if((await db.prepare('SELECT status FROM monthly_exports WHERE month=?').bind(month).first())?.status==='sent')return;
  const chat=(await db.prepare('SELECT chat_id FROM telegram_config WHERE id=1').first())?.chat_id;
  if(!env.TELEGRAM_BOT_TOKEN||!/^-[0-9]+$/.test(chat))throw Error('Monthly group unavailable');
  const [p,m]=await db.batch([db.prepare('SELECT id,name FROM players ORDER BY id'),
    db.prepare('SELECT id,played_at,w1,w2,l1,l2,result FROM matches WHERE cancelled=0 AND played_at>=? AND played_at<? ORDER BY played_at,id').bind(month.slice(0,4)+'-01-01',until)]);
  const {file,caption}=report(month,p.results,m.results);
  const form=new FormData();
  form.set('chat_id',chat);form.set('caption',caption);form.set('document',file,'Domino_'+month.replace('-','_')+'.xlsx');
  // Retry explicit rejections only. A lost acknowledgement may mean Telegram already delivered.
  const claim=await db.prepare("INSERT INTO monthly_exports(month,chat,status) VALUES(?,?,'sending') ON CONFLICT(month) DO UPDATE SET status='sending' WHERE status='failed' AND chat=excluded.chat").bind(month,chat).run();
  if(!claim.meta.changes)return;
  let result;
  try{
    const response=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN.trim()+'/sendDocument',{method:'POST',body:form,signal:AbortSignal.timeout(30000)});
    result=await response.json();
  }catch{throw Error('Monthly delivery unconfirmed')}
  if(result?.ok===false)await db.prepare("UPDATE monthly_exports SET status='failed' WHERE month=?").bind(month).run();
  if(!result?.ok||!result.result?.message_id)throw Error('Monthly delivery failed');
  await db.prepare("UPDATE monthly_exports SET status='sent',message_id=? WHERE month=?").bind(result.result.message_id,month).run();
}
