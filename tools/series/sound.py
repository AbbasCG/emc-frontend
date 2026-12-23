#!/usr/bin/env python3
"""صوت الحلقة: إيقاع دفّ + مؤثرات + (اختياري) صوتك مع خفض الموسيقى تحته.
python sound.py episode.json out.wav [--voice clean.wav]
الصوت كله مولّد حسابياً هنا، فلا حقوق موسيقى لأحد."""
import json,re,subprocess,sys,argparse,numpy as np
from scipy.signal import butter,sosfilt
from scipy.io import wavfile
SR=48000; rng=np.random.default_rng(1)
def bp(x,lo,hi): return sosfilt(butter(2,[lo,hi],'band',fs=SR,output='sos'),x)
def lp(x,f): return sosfilt(butter(2,f,'low',fs=SR,output='sos'),x)
def env(n,d): return np.exp(-np.arange(n)/SR/d)
def dum(v=1): n=int(.5*SR); f=62+58*env(n,.035); return v*(np.sin(2*np.pi*np.cumsum(f)/SR)*env(n,.13)+.10*bp(rng.standard_normal(n),200,900)*env(n,.02))
def tak(v=1): n=int(.14*SR); return v*(.55*bp(rng.standard_normal(n),1700,5200)*env(n,.022)+.18*np.sin(2*np.pi*410*np.arange(n)/SR)*env(n,.03))
def pluck(f,d=1.4,v=1):
    n=int(d*SR); p=int(SR/f); b=lp(rng.uniform(-1,1,p),3800); o=np.zeros(n)
    for i in range(0,n,p): m=min(p,n-i); o[i:i+m]=b[:m]; b=.994*(.5*b+.5*np.roll(b,1))
    return v*o*np.minimum(1,np.arange(n)/60)
def whoosh(d=.45): n=int(d*SR); e=np.sin(np.pi*np.arange(n)/n)**2; return .5*bp(rng.standard_normal(n),350,2600)*e
def impact(): 
    n=int(.9*SR); o=1.2*np.sin(2*np.pi*np.cumsum(44+70*env(n,.05))/SR)*env(n,.22)+.5*bp(rng.standard_normal(n),120,1400)*env(n,.05); return o
def tick(): n=int(.09*SR); return .5*np.sin(2*np.pi*1250*np.arange(n)/SR)*env(n,.014)+.15*bp(rng.standard_normal(n),2500,7000)*env(n,.008)
def logo(): a=np.zeros(int(2.2*SR)); x=pluck(146.8,1.6,.9); a[:len(x)]+=x; y=pluck(220,1.7,1); i=int(.26*SR); a[i:i+len(y)]+=y[:len(a)-i]; d=dum(.8); a[i:i+len(d)]+=d; return a
SFX=dict(whoosh=whoosh,impact=impact,tick=tick,logo=logo,stamp=lambda:dum(1.1),tak=lambda:tak(1.2))
def put(b,x,t,v=1):
    i=int(t*SR)
    if 0<=i<len(b): m=min(len(x),len(b)-i); b[i:i+m]+=v*x[:m]
def lufs(path):
    o=subprocess.run(['ffmpeg','-hide_banner','-i',path,'-af','ebur128=framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS',o)[-1])
def main():
    p=argparse.ArgumentParser(); p.add_argument('ep'); p.add_argument('out'); p.add_argument('--voice'); a=p.parse_args()
    E=json.load(open(a.ep)); N=int(E['duration']*SR); mus=np.zeros(N); fx=np.zeros(N); bpm=E.get('bpm',94); q=60/bpm/2
    breaks=E.get('music_breaks',[]); quiet=lambda t:any(x<=t<y for x,y in breaks)
    # مقسوم خفيف: دُم تك . تك دُم . تك .
    for k in range(int(E['duration']/q)+1):
        t=k*q; s=k%8
        if t<E.get('music_from',0) or quiet(t): continue
        if s in(0,4): put(mus,dum(),t,.55)
        if s in(1,3,6): put(mus,tak(),t,.16)
        if s==7 and (k//8)%2: put(mus,tak(),t,.10)
        if s==0: put(mus,pluck([73.4,73.4,87.3,65.4][(k//8)%4],1.9),t,.42)
        if s==5 and (k//8)%2: put(mus,pluck([146.8,130.8][(k//16)%2],1.1),t,.16)
    for t,name,*v in E.get('sfx',[]): put(fx,SFX[name](),t,v[0] if v else .6)
    mix=.55*mus+.8*fx
    if a.voice:
        r,v=wavfile.read(a.voice); v=v.astype(np.float64); v=v.mean(1) if v.ndim>1 else v
        if r!=SR: v=np.interp(np.arange(int(len(v)*SR/r))/SR,np.arange(len(v))/r,v)
        v=np.pad(v,(0,max(0,N-len(v))))[:N]; e=np.convolve(np.abs(v),np.ones(4800)/4800,'same'); g=.85/np.percentile(np.abs(v),99.8); duck=1-.62*np.clip(e*g/.06,0,1); mix=v*g+mix*duck
    mix=np.tanh(mix*1.05); mix/=max(1,np.abs(mix).max()/.93); f=int(.12*SR); mix[-f:]*=np.linspace(1,0,f)
    save=lambda m: wavfile.write(a.out,SR,(np.stack([m,m],1)*32767).astype(np.int16)); save(mix)
    if a.voice:   # مستوى المنصات: -14 LUFS
        for _ in range(2):
            mix=mix*10**((-14-lufs(a.out))/20); pk=np.abs(mix).max()
            if pk>.89: mix=np.where(np.abs(mix)>.7,np.sign(mix)*(.7+.19*np.tanh((np.abs(mix)-.7)/.19)),mix)
            save(mix)
    print(a.out,round(E['duration'],2),'s',round(lufs(a.out),1),'LUFS')
main()
