from playwright.sync_api import sync_playwright
from pathlib import Path
data=dict(resetLocked=True,players=[dict(id=i+1,name=n,archived=0) for i,n in enumerate(['Azər','Sabir','Niyazi','Yusif'])],matches=[dict(id=i+1,played_at='2027-01-01 12:00:00',w1=1,w2=2,l1=3,l2=4,result=4,cancelled=0) for i in range(7)])
data.update(season=2027,lastId=7,history=[dict(id=90,played_at='2026-03-01',w1=3,w2=4,l1=1,l2=2,result=3)])
with sync_playwright() as pw:
 import os
 b=pw.chromium.launch(executable_path=os.getenv('CHROME'))
 for width in [360,390,412]:
  p=b.new_page(viewport={'width':width,'height':830},is_mobile=True,has_touch=True)
  errors=[]
  sent=[]
  role='admin'
  photos={}
  p.on('pageerror',lambda e:errors.append(str(e)))
  def route(r):
   url=r.request.url
   if url=='https://local.test/':return r.fulfill(content_type='text/html',body=Path('public/index.html').read_text())
   if url.endswith('/question'):
    body=r.request.post_data_json
    return r.fulfill(json=dict(title='Qarşılaşmalar',scope='2027',source='Statistika',period='2027',context={'kind':'meeting','ids':[1,2,3,4]},lines=['2 oyun · Qələbə hesabı 1–1']*14,games=['#1','#2']))
   if url.endswith('/matches'):
    sent.append(r.request.post_data_json)
    return r.fulfill(status=412,json={'error':'Siyahı dəyişib'})
   if url.endswith('/state'):return r.fulfill(json=data)
   if url.endswith('/whoami'):return r.fulfill(json={'role':role})
   if url.endswith('/api/photos') and r.request.method=='GET':
    return r.fulfill(json={'photos':[{'id':k,'image':v} for k,v in photos.items() if v]})
   if url.endswith('/admin/photos'):
    if role!='admin':return r.fulfill(status=403,json={})
    if r.request.method=='POST':
     v=r.request.post_data_json
     photos[v['id']]=v['image']
    return r.fulfill(json={'photos':[{'id':k,'image':v} for k,v in photos.items() if v]})
   if url.endswith('/insights'):return r.fulfill(json={'text':'Cütlərin son oyunlarına görə üstünlük Azər və Sabirdədir.'})
   r.abort()
  p.route('**/*',route)
  p.goto('https://local.test/')
  p.set_default_timeout(2200)
  print(width,errors,p.evaluate('document.documentElement.scrollWidth'),flush=True)
  assert '2026' not in p.inner_text('#ss') and '2026' not in p.inner_text('#recent')
  assert '7 oyun' in p.inner_text('#sub')
  p.wait_for_selector('#wp')
  assert p.locator('#tabs button').count()==5
  assert p.locator('[data-page]:visible').count()==1
  assert p.locator('#lastResult').is_visible()
  p.fill('#cm','Qaralama')
  p.select_option('#wp','1,2')
  p.tap('#cups')
  assert p.locator('#hall').is_visible() and not p.locator('#seasonBar').is_visible()
  assert p.locator('#years time').all_text_contents()==list(map(str,range(2026,2009,-1)))
  assert p.locator('#years strong').all_text_contents()=='Sabir Azər Yusif Azər Niyazi Elnur Sabir Sabir Niyazi Niyazi Azər Azər Azər Həsən Niyazi Azər Adil'.split()
  assert p.evaluate('document.documentElement.scrollWidth')<=width
  for tab in ['ranking','player','pairs','history','game']:
   p.tap('[data-to="'+tab+'"]')
   assert p.locator('[data-page]:visible').count()==1
   assert p.locator('[data-page="'+tab+'"]').is_visible()
   assert p.evaluate('document.documentElement.scrollWidth')<=width
   p.tap('#aiOpen')
   assert p.locator('#askModal').is_visible()
   p.tap('#closeAI')
  assert p.input_value('#cm')=='Qaralama' and p.input_value('#wp')=='1,2'
  p.tap('[data-to=ranking]')
  assert p.locator('#lb td.points.plus').count()==2 and p.locator('#lb td.points.neg').count()==2
  assert p.locator('#lb td.points').first.evaluate("e=>getComputedStyle(e).fontWeight")=='800'
  assert p.locator('#lb th[data-k=pts]').inner_text().startswith('Xal')
  p.tap('#lb [data-p="1"]')
  assert p.locator('#pf').is_visible()
  p.tap('[data-to=history]')
  p.select_option('#histPlayer','1')
  assert p.locator('#recent article').count()==7
  p.fill('#histDate','2027-01-02')
  assert p.locator('#recent article').count()==0
  p.tap('#clearHistory')
  assert p.locator('#recent article').count()==7
  p.tap('#settingsOpen')
  assert p.locator('#adminCard').is_visible()
  assert p.locator('#photoPanel').is_visible()
  assert p.locator('#lb th').count()==7
  p.wait_for_function("!document.querySelector('#photoFile').disabled")
  p.set_input_files('#photoFile',dict(name='demo.png',mimeType='image/png',buffer=p.screenshot()))
  p.wait_for_selector('#photoPanel img')
  p.tap('#photoSave')
  p.wait_for_function("document.querySelector('#photoMsg').textContent.includes('Yadda saxlanıldı')")
  assert photos[1].startswith('data:image/jpeg;base64,')
  assert p.locator('#lb [data-p="1"] img').count()==1
  assert p.locator('#pf .profile-avatar img').count()==1
  assert p.locator('#years strong .leagueFace').count()==17
  assert p.locator('#years strong img').count()==6
  assert p.locator('#honors .leagueFace img').count()==1
  assert p.locator('#fm .won img').count()==1
  p.tap('#settingsOpen')
  assert p.locator('#recent').is_visible()
  p.tap('#aiOpen')
  p.tap('#askExamples button:first-child')
  p.tap('#askGo')
  p.wait_for_selector('#askAnswer strong')
  assert 'Qarşılaşmalar' in p.inner_text('#askAnswer')
  p.tap('#askAnswer > button:first-of-type')
  assert p.locator('#askAnswer > div').count()==14
  assert p.evaluate('document.documentElement.scrollWidth')<=width
  p.tap('#askAnswer summary')
  assert '#2' in p.inner_text('#askAnswer')
  p.tap('#closeAI')
  p.tap('[data-to=pairs]')
  p.select_option('#forecastPairA','1,2')
  p.select_option('#forecastPairB','3,4')
  assert p.locator('#duelPreview .leagueFace').count()==4
  assert p.locator('#duelPreview img').count()==1
  p.tap('#pairBtn')
  p.wait_for_selector('.pair-ai')
  assert sum(int(x.rstrip('%')) for x in p.locator('#duelPreview strong').all_text_contents())==100
  assert '2026' in p.inner_text('#pairResult') and '2027' in p.inner_text('#pairResult')
  p.tap('#pairResult summary')
  assert p.locator('#pairResult li').count()==8
  assert p.evaluate('document.documentElement.scrollWidth')<=width
  assert p.locator('#pairBtn').bounding_box()['height']>=44
  assert p.locator('#resetData').is_hidden()
  p.select_option('#ss','2027-01')
  assert not p.inner_text('#pairResult') and not errors,errors
  p.tap('[data-to=game]')
  p.select_option('#wp','1,2')
  p.select_option('#lp','3,4')
  assert p.locator('#fm .duoFaces .leagueFace').count()==4
  p.select_option('#r','4')
  p.evaluate("document.getElementById('add').click();document.getElementById('add').click()")
  p.wait_for_function("document.getElementById('ferr').textContent.includes('Siyahı')")
  assert len(sent)==1 and sent[0]['lastId']==7 and sent[0]['r']==4
  role='member'
  p.reload()
  p.wait_for_selector('#wp')
  p.tap('[data-to=ranking]')
  assert p.locator('#lb th').count()==7
  assert p.locator('#years strong .leagueFace').count()==17
  p.wait_for_selector('#lb [data-p="1"] img')
  p.tap('[data-to=game]')
  p.select_option('#wp','1,2')
  p.select_option('#lp','3,4')
  assert p.locator('#fm .duoFaces img').count()==1
  p.tap('[data-to=pairs]')
  p.select_option('#forecastPairA','1,2')
  p.select_option('#forecastPairB','3,4')
  assert p.locator('#duelPreview img').count()==1
  assert p.locator('#lb .draftAvatar').count()>0
  p.tap('#settingsOpen')
  assert p.locator('#photoPanel').is_hidden()
  role='admin'
  p.close()
 data['history']=[dict(m,played_at='2026-12-30') for m in data['matches']]
 data['matches']=[]
 p=b.new_page(viewport={'width':360,'height':800},is_mobile=True,has_touch=True)
 p.route('**/*',route)
 p.set_default_timeout(3000)
 p.goto('https://local.test/')
 p.wait_for_selector('#wp')
 assert '0 oyun' in p.inner_text('#sub') and '2026' not in p.inner_text('#app')
 assert p.locator('#lb tr').count()==1
 p.tap('[data-to=pairs]')
 p.select_option('#forecastPairA','1,2')
 p.select_option('#forecastPairB','3,4')
 p.tap('#pairBtn')
 p.wait_for_selector('.pair-ai')
 assert '2026' in p.inner_text('#pairResult') and '1000 / 1000' in p.inner_text('#pairResult')
 b.close()
