#!/usr/bin/env python3
"""موسيقى السلسلة: مؤلّفة هنا ومعزوفة بعينات آلات حقيقية (MuseScore General، رخصة MIT).
python music.py OUTDIR  → a.ogg دافئ، b.ogg ذكي، c.ogg فضول، والمؤثرات sfx/*.ogg
كل مقطع حلقة مغلقة، والمقاس BARS مازورة. sound.py يكررها على طول الحلقة."""
import os,sys,struct,subprocess,tempfile,warnings,numpy as np
warnings.filterwarnings('ignore')
from scipy.signal import butter,sosfilt,fftconvolve
from scipy.io import wavfile
SR=48000; SF=os.environ.get('SERIES_SF','/usr/share/sounds/sf3/MuseScore_General_Lite.sf3'); rng=np.random.default_rng(7); BARS=16
def flt(x,f,kind,o=2):
    pre=SR if len(x)>10*SR else 0   # الحلقات: سخّن المرشح بآخر ثانية حتى لا يُسمع اللحام
    return sosfilt(butter(o,f,kind,fs=SR,output='sos'),np.concatenate([x[len(x)-pre:],x]) if pre else x,axis=0)[pre:]
def vl(n):
    b=[n&127]; n>>=7
    while n: b.append(128|n&127); n>>=7
    return bytes(b[::-1])
def play(notes,prog,dur,bank=0,ch=0,gain=.6,cc=()):
    """notes: (ثانية، طول، نغمة، شدة) → ستيريو جاف"""
    ev=[(0,bytes([0xC0|ch,prog]))]+[(0,bytes([0xB0|ch,c,v])) for c,v in ((91,0),(93,0),*cc)]
    for t,d,k,v in notes: ev+=[(t,bytes([0x90|ch,int(k),int(max(1,min(127,v)))])),(t+d,bytes([0x80|ch,int(k),0]))]
    ev.sort(key=lambda e:(e[0],e[1][0]&0xF0==0x90)); T=960*2; b=b''; p=0
    for t,m in ev: k=round(t*T); b+=vl(k-p)+m; p=k
    b+=vl(max(0,round(dur*T)-p))+b'\xff\x2f\x00'; mid=b'MThd'+struct.pack('>IHHH',6,0,1,960)+b'MTrk'+struct.pack('>I',len(b))+b
    with tempfile.TemporaryDirectory() as D:
        open(D+'/m.mid','wb').write(mid); subprocess.run(['fluidsynth','-niq','-g',str(gain),'-r',str(SR),'-R','0','-C','0','-O','float','-T','wav','-F',D+'/o.wav',SF,D+'/m.mid'],check=True,capture_output=True)
        x=wavfile.read(D+'/o.wav')[1].astype(float)
    n=int(dur*SR); return np.pad(x,((0,max(0,n-len(x))),(0,0)))[:n]
def env(n,d): return np.exp(-np.arange(n)/SR/d)
def ir(d=1.6,lo=250,hi=5200): n=int(d*SR); return flt(flt(rng.standard_normal((n,2))*env(n,d/5)[:,None],hi,'low'),lo,'high')*.03
ROOM=ir()
def wet(x,k): p=2*SR if len(x)>10*SR else 0; z=np.concatenate([x[len(x)-p:],x]); return x+k*np.stack([fftconvolve(z[:,c],ROOM[:,c])[p:p+len(x)] for c in(0,1)],1)
def kick(): n=int(.34*SR); f=47+75*env(n,.028); return np.sin(2*np.pi*np.cumsum(f)/SR)*env(n,.11)*np.minimum(1,np.arange(n)/40)
def clap(): n=int(.22*SR); x=flt(rng.standard_normal(n),[900,3800],'band'); e=sum(np.where(np.arange(n)>=int(o*SR),np.exp(-np.maximum(0,np.arange(n)/SR-o)/s),0) for o,s in((0,.006),(.011,.006),(.022,.05))); return .5*x*e
def shk(v=1): n=int(.07*SR); return v*.3*flt(rng.standard_normal(n),6500,'high')*np.minimum(1,np.arange(n)/300)*env(n,.018)
def put(b,x,t,v=1,pan=0):
    i=int(t*SR); x=x if x.ndim==2 else np.stack([x*(1-max(0,pan)),x*(1+min(0,pan))],1)
    j=np.arange(i,i+len(x))%len(b); np.add.at(b,j,v*x)      # الذيل يلتف لأول الحلقة
def loop(notes,prog,L,tail=3,**k):
    x=play(notes,prog,L+tail,**k); y=x[:int(L*SR)].copy(); m=x[int(L*SR):]; y[:len(m)]+=m; return y
def duck(L,beats,depth=.45,r=.2): t=np.arange(int(L*SR))/SR; g=np.ones_like(t); [g.__isub__(depth*np.where(t>=b,np.exp(-np.maximum(0,t-b)/r),0)) for b in beats]; return np.clip(g,.2,1)[:,None]
def sub(notes,L):
    b=np.zeros((int(L*SR),2))
    for t,d,k in notes: n=int(d*SR); f=440*2**((k-69)/12); a=np.arange(n)/SR; e=np.minimum(1,a/.012)*np.minimum(1,(d-a)/.05); s=np.sin(2*np.pi*f*a); put(b,np.tanh(1.5*(s+.22*np.sin(4*np.pi*f*a)))*e,t,.5)
    return b
def level(x,t=-20): r=20*np.log10(np.sqrt((x**2).mean())+1e-9); return x*10**((t-r)/20)
h=lambda s=.012: rng.normal(0,s)
def warm():
    """دافئ: بيانو مكتوم، رودز، باص خشبي، إيقاع خفيف. دو ماجور 7 / لا مينور 9"""
    bpm=86; q=60/bpm; B=4*q; L=BARS*B; C=[(45,[60,64,67,71]),(41,[57,60,64,67]),(48,[55,60,64,71]),(43,[57,59,62,67])]; P=[];R=[];S=[];M=[]
    mel=[(0,76),(1.5,74),(2,71),(5,72),(5.5,71),(6,67),(8,71),(9.5,72),(10,74),(13,71),(14,69)]
    for b in range(BARS):
        r,c=C[b%4]; t=b*B
        for i,k in enumerate(c): R.append((t+i*.018,B*.95,k,46+4*(i==3)))
        for i,s in enumerate((0,1.5,2.5,3.5)): P.append((max(0,t+s*q+h()),q*1.4,c[(i*2+b)%4]+12*(i%2),50+rng.integers(-5,6)))
        S+=[(t,q*1.4,r-0),(t+2.5*q,q*.9,r)]
    for p in(0,8):
        for x,k in mel: M.append((max(0,(p*4+x+(16 if p else 0))*q%L+h()),q*1.3,k,58))
    pn=flt(loop(P+M,0,L),3200,'low'); rh=loop(R,4,L); bs=loop([(t,d,k,74) for t,d,k in S],32,L); D=np.zeros_like(pn); ks=[]
    for b in range(BARS):
        for s in(0,2.5): ks.append((b*4+s)*q); put(D,kick(),ks[-1],.75 if s==0 else .5)
        for s in(1,3): put(D,flt(clap(),2600,'low'),(b*4+s)*q,.55)
        for s in range(8): put(D,shk(),(b*4+s/2+(.08 if s%2 else 0))*q,.5 if s%2 else .28,.3)
    return wet(level(pn,-23),.5)+wet(level(rh,-25),.5)+level(bs+.0,-24)+level(D,-25),L
def smart():
    """ذكي: نبض إلكتروني نظيف. أربيج بنقر، وسادة دافئة، سَب عميق. ري مينور 9"""
    bpm=100; q=60/bpm; B=4*q; L=BARS*B; C=[(38,[62,65,69,72,76]),(34,[58,62,65,69,72]),(41,[60,65,67,69,72]),(36,[60,64,67,72,74])]; A=[];P=[];S=[];K=[];M=[]
    for b in range(BARS):
        r,c=C[(b//2)%4]; t=b*B; seq=[0,2,4,1,3,2,4,3]
        for s in range(16):
            if s%16 in(3,7,13) and b%2: continue
            A.append((t+s*q/4,q*.22,c[seq[s%8]]+(12 if s%8==6 else 0),44+(14 if s%4==0 else 0)+rng.integers(-4,5)))
        if b%2==0: P+=[(t,2*B*.98,k,52) for k in c[:4]]
        S+=[(t+x*q,q*d,r) for x,d in((0,1.3),(1.5,.45),(2.5,1.2))]
        if b%4==3: M+=[(t+x*q,q*.9,k,56) for x,k in((1,c[4]+12),(2,c[3]+12),(3,c[2]+12))]
    ar=loop(A,11,L)*.6+flt(loop(A,12,L),4200,'low')*.6; d=int(.75*q*SR); e=ar.copy()
    for i in(1,2,3): e+=np.roll(ar[:,::-1] if i%2 else ar,i*d,0)*.38**i
    pd=flt(loop(P,89,L,tail=4),2400,'low'); ep=loop(M,4,L); D=np.zeros_like(ar); ks=[]
    for b in range(BARS):
        for s in((0,2) if b%2==0 else(0,1.75,2.5)): ks.append((b*4+s)*q); put(D,kick(),ks[-1],.9)
        for s in(1,3): put(D,wet(np.pad(np.stack([clap()]*2,1),((0,int(.5*SR)),(0,0))),.8),(b*4+s)*q,.42)
        for s in range(16):
            if s%4!=0: put(D,shk(),(b*4+s/4)*q,.42 if s%4==2 else .16,.35 if s%2 else -.35)
    g=duck(L,ks); return wet(level(e,-24),.45)*(.5+.5*g)+wet(level(pd,-24),.4)*g+level(sub(S,L),-23)*g+wet(level(ep,-31),.9)+level(D,-24),L
def curious():
    """فضول: بيتزيكاتو وماريمبا وطقطقة أصابع. للحلقات المرحة. صول ماجور مع لمسة مينور"""
    bpm=104; q=60/bpm; B=4*q; L=BARS*B; C=[(43,[59,62,67]),(40,[59,64,67]),(36,[60,64,67]),(38,[60,62,66])]; Z=[];M=[];S=[]
    ph=[(0,74),(.75,71),(1.5,67),(2,69),(3,71),(4,67),(5.5,64),(6,67),(8,72),(8.75,71),(9.5,67),(10,69),(11,72),(12,69),(13.5,66),(14,62)]
    for b in range(BARS):
        r,c=C[b%4]; t=b*B; Z.append((t,q*.4,r,78)); Z.append((t+2*q,q*.4,r+7,66)); S+=[(t,q*.8,r-0)]
        for s in(1,1.5,3,3.5): Z+=[(t+s*q,q*.2,k,46+(8 if s in(1,3) else 0)) for k in c]
    for p in range(BARS//4):
        if p%2==0 or p==3: M+=[(max(0,(p*16+x)*q+h(.006)),q*.5,k,64) for x,k in ph]
    z=loop(Z,45,L); m=loop(M,12,L); D=np.zeros_like(z)
    for b in range(BARS):
        for s in(1,3): put(D,flt(clap(),1500,'high'),(b*4+s)*q,.7)
        for s in range(8): put(D,shk(),(b*4+s/2)*q,.4 if s%2 else .2,.3)
        put(D,kick(),b*B,.6)
    return wet(level(z,-22),.6)+wet(level(m,-24),.6)+level(sub(S,L),-28)+level(D,-27),L
def master(x,t=-18):
    x=flt(x,30,'high'); m=x.mean(1,keepdims=True); x=m+.62*(x-m)      # عرض معتدل، يبقى سليماً على سماعة الجوال
    x=x+1.1*flt(x,1700,'high')-.25*flt(x,85,'low')                  # وضوح على سماعة الجوال
    x=level(x,t); return np.tanh(x*1.1)/1.1
def save(p,x):
    with tempfile.TemporaryDirectory() as D: wavfile.write(D+'/m.wav',SR,(np.clip(x,-1,1)*32767).astype(np.int16)); subprocess.run(['ffmpeg','-v','error','-y','-i',D+'/m.wav','-c:a','libvorbis','-q:a','6',p],check=True)
def kit():
    """مؤثرات على نفس سلم الموسيقى الأساسي، حتى تبدو جزءاً منها"""
    K={f'n{i}':wet(play([(0,.5,k,72)],12,1.1)*.8+play([(0,.4,k+12,40)],11,1.1)*.5,.6) for i,k in enumerate((62,64,65,69,70,72,74,76,77))}
    n=int(1.5*SR); K['impact']=wet(np.stack([np.pad(np.sin(2*np.pi*np.cumsum(38+42*env(n,.07))/SR)*env(n,.3)+.10*flt(rng.standard_normal(n),700,'low')*env(n,.09),(0,0))]*2,1),1.0)
    n=int(.55*SR); w=rng.standard_normal(n); e=np.sin(np.pi*(np.arange(n)/n)**1.6)**2; K['whoosh']=np.stack([flt(w,[300,1800],'band')*e*np.linspace(1,.4,n),flt(w,[300,1800],'band')*e*np.linspace(.4,1,n)],1)*.8
    K['pop']=play([(0,.12,74,80)],12,.5); K['stamp']=np.stack([np.concatenate([kick(),np.zeros(int(.3*SR))])]*2,1)*.9+.5*play([(0,.2,50,90)],45,.34+.3)[:len(kick())+int(.3*SR)]
    K['logo']=wet(play([(0,.4,62,82),(.3,2,69,92),(.3,2,74,84),(.3,2,81,60)],0,2.8)*.7+play([(0,.3,62,80),(.3,1.5,69,90),(.3,1.5,74,84)],12,2.8)*.8+play([(.3,2,50,70),(.3,2,57,60)],89,2.8)*.5,1.0); i=int(.3*SR); K['logo'][i:i+len(kick())]+=kick()[:,None]*.45
    return {k:v/np.abs(v).max()*.8 for k,v in K.items()}
BEDS=dict(a=warm,b=smart,c=curious)
def job(n):
    if n=='kit':
        for k,v in kit().items(): save(f'{OUT}/sfx/{k}.ogg',v)
    else: x,L=BEDS[n](); save(f'{OUT}/{n}.ogg',master(x)); print(n,round(L,2),'s')
if __name__=='__main__':
    from multiprocessing import Pool
    OUT=sys.argv[1]; os.makedirs(OUT+'/sfx',exist_ok=True); W=sys.argv[2:] or ['a','b','c','kit']
    with Pool(2) as p: p.map(job,W,1)
