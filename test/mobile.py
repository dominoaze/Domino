from playwright.sync_api import sync_playwright
from pathlib import Path
data=dict(resetLocked=True,players=[dict(id=i+1,name=n,archived=0) for i,n in enumerate(['Azər','Sabir','Niyazi','Yusif'])],matches=[dict(id=i+1,played_at='2027-01-01 12:00:00',w1=1,w2=2,l1=3,l2=4,result=4,cancelled=0) for i in range(7)])
with sync_playwright() as pw:
 import os
 b=pw.chromium.launch(executable_path=os.getenv('CHROME'))
 for width in [360,390,412]:
  p=b.new_page(viewport={'width':width,'height':830},is_mobile=True,has_touch=True)
  errors=[]
  sent=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  def route(r):
   url=r.request.url
   if url=='https://local.test/':return r.fulfill(content_type='text/html',body=Path('public/index.html').read_text())
   if url.endswith('/matches'):
    sent.append(r.request.post_data_json)
    return r.fulfill(status=412,json={'error':'Siyahı dəyişib'})
   if url.endswith('/state'):return r.fulfill(json=data)
   if url.endswith('/whoami'):return r.fulfill(json={'role':'admin'})
   if url.endswith('/insights'):return r.fulfill(json={'text':'Cütlərin son oyunlarına görə üstünlük Azər və Sabirdədir.'})
   r.abort()
  p.route('**/*',route)
  p.goto('https://local.test/')
  p.set_default_timeout(2200)
  print(width,errors,p.evaluate('document.documentElement.scrollWidth'),flush=True)
  p.select_option('#forecastPairA','1,2')
  p.select_option('#forecastPairB','3,4')
  p.tap('#pairBtn')
  p.wait_for_selector('.pair-ai')
  p.tap('#pairResult summary')
  assert p.locator('#pairResult li').count()==7
  assert p.evaluate('document.documentElement.scrollWidth')<=width
  assert p.locator('#pairBtn').bounding_box()['height']>=44
  assert p.locator('#resetData').is_hidden()
  p.select_option('#ss','2027-01')
  assert not p.inner_text('#pairResult') and not errors,errors
  p.select_option('#wp','1,2')
  p.select_option('#lp','3,4')
  p.select_option('#r','4')
  p.evaluate("document.getElementById('add').click();document.getElementById('add').click()")
  p.wait_for_function("document.getElementById('ferr').textContent.includes('Siyahı')")
  assert len(sent)==1 and sent[0]['lastId']==7 and sent[0]['r']==4
  p.close()
 b.close()
