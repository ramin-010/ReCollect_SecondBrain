import subprocess as s,re,sys,time
sys.stdout.reconfigure(encoding='utf-8')
import os,tempfile; D=os.path.join(tempfile.gettempdir(),'')  # pictures go to the temp folder; stops when a call is on or Kaaga QA is not in front
P='app.kaaga.phone.qa'
def sh(c):
    r=s.run(['adb','shell',c],capture_output=True,timeout=40)
    if b'no devices' in r.stderr or b'offline' in r.stderr or b'not found' in r.stderr and b'device' in r.stderr: sys.exit('PHONE LINK LOST')
    return r.stdout.decode('utf-8','replace')
def guard():
    o=sh('dumpsys telephony.registry | grep mCallState; dumpsys window | grep mCurrentFocus')
    if re.search('mCallState=[12]',o): sys.exit('CALL ON: stop')
    if P not in o: sys.exit('NOT IN FRONT: '+re.sub('/.*','',o.split('mCurrentFocus')[-1]))
def nodes():
    guard()
    x=sh('uiautomator dump /sdcard/kq.xml >/dev/null 2>&1; cat /sdcard/kq.xml; rm -f /sdcard/kq.xml'); r=[]
    for n in re.findall(r'<node [^>]*>',x):
        g=lambda k:(re.search(' '+k+'="([^"]*)"',n) or [0,''])[1]
        if g('package')!=P: continue
        b=list(map(int,re.findall(r'\d+',g('bounds'))))
        r.append(dict(id=g('resource-id'),t='***' if g('password')=='true' else g('text'),d=g('content-desc'),b=b,c=g('clickable')))
    return r
def find(k,ns=None):
    for n in ns or nodes():
        if n['b'][2]>n['b'][0] and (n['id']==k or n['t']==k or n['d']==k): return n
def ui():
    for n in nodes():
        if (n['t'] or n['d'] or n['id']) and n['b'][2]>0: print(n['b'],n['t'][:90],'|',n['d'][:50],'|',n['id'])
def shot(n):
    guard(); open(D+n+'.png','wb').write(s.run(['adb','exec-out','screencap','-p'],capture_output=True).stdout); print('shot',n)
def tap(k,hold=0):
    n=find(k)
    if not n: print('MISSING',k); return False
    x=(n['b'][0]+n['b'][2])//2;y=(n['b'][1]+n['b'][3])//2
    sh(f'input swipe {x} {y} {x} {y} {hold}' if hold else f'input tap {x} {y}'); print('tap',k); return True
def text(t): guard(); sh("input text '"+t.replace(' ','%s')+"'")
def swipe(a,b): guard(); sh(f'input swipe 540 {a} 540 {b} 350')
def key(k): guard(); sh(f'input keyevent {k}')
for a in sys.argv[1:]:
    k,_,v=a.partition(':')
    if k=='tap': tap(v)
    elif k=='hold': tap(v,900)
    elif k=='text': text(v)
    elif k=='shot': shot(v)
    elif k=='ui': ui()
    elif k=='sleep': time.sleep(float(v))
    elif k=='key': key(v)
    elif k=='up': swipe(1800,700)
    elif k=='down': swipe(700,1800)
    elif k=='link': sh(f'am start -a android.intent.action.VIEW -d "{v}" {P} >/dev/null')
