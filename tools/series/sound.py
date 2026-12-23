#!/usr/bin/env python3
"""صوت الحلقة: موسيقى السلسلة + مؤثرات على سلمها + (اختياري) صوتك مع خفض الموسيقى تحته.
python sound.py episode.json out.wav [--voice clean.wav] [--bed a|b|c]
الموسيقى مؤلّفة في music.py: ‏a دافئ، ‏b ذكي (الأساس)، ‏c فضول. لا حقوق لأحد عليها.
music_from: لحظة دخول الإيقاع (مع الشعار). قبلها نفس الموسيقى مكتومة. music_breaks: صمت قبل القلبة."""
import json,os,re,subprocess,argparse,numpy as np
from scipy.signal import butter,sosfiltfilt
from scipy.ndimage import uniform_filter1d
from scipy.io import wavfile
SR=48000; M=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../series/assets/music')
ALIAS=dict(tick='pop',tak='pop')
def load(n): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f'{M}/{n}.ogg','-f','f32le','-ar',str(SR),'-ac','2','-'],capture_output=True,check=True).stdout,np.float32).reshape(-1,2).astype(float)
def lufs(path):
    o=subprocess.run(['ffmpeg','-hide_banner','-i',path,'-af','ebur128=framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS',o)[-1])
def main():
    p=argparse.ArgumentParser(); p.add_argument('ep'); p.add_argument('out'); p.add_argument('--voice'); p.add_argument('--bed'); a=p.parse_args()
    E=json.load(open(a.ep)); N=int(E['duration']*SR); t=np.arange(N)/SR; m0=E.get('music_from',0)
    b=load(a.bed or E.get('bed','b')); i=np.arange(N)-int(m0*SR); mus=b[i%len(b)]
    lo=sosfiltfilt(butter(2,420,'low',fs=SR,output='sos'),mus,axis=0); k=np.clip((t-m0)/.05+1,0,1)[:,None]; mus=mus*k+lo*.7*(1-k)*np.clip(t/.4,0,1)[:,None]
    g=np.ones(N)
    for x,y in E.get('music_breaks',[]): g[(t>=x)&(t<y)]=.10
    end=E['duration']; g*=np.clip((end-t)/1.1,0,1)**.7; mus*=uniform_filter1d(g,int(.09*SR))[:,None]
    fx=np.zeros((N+4*SR,2)); S={}
    for at,name,*v in E.get('sfx',[]):
        n=ALIAS.get(name,name); x=S.setdefault(n,load('sfx/'+n)); j=int(at*SR); fx[j:j+len(x)]+=x*(v[0] if v else .6)
    fx=fx[:N]; mix=.85*mus+.42*fx
    if a.voice:
        r,v=wavfile.read(a.voice); v=v.astype(float); v=v.mean(1) if v.ndim>1 else v
        if r!=SR: v=np.interp(np.arange(int(len(v)*SR/r))/SR,np.arange(len(v))/r,v)
        v=np.pad(v,(0,max(0,N-len(v))))[:N]; v*=.8/np.percentile(np.abs(v),99.8); e=uniform_filter1d(np.abs(v),int(.22*SR)); mix=v[:,None]+(.50*mus)*(1-.68*np.clip(e/.05,0,1))[:,None]+.30*fx
    f=int(.15*SR); mix[-f:]*=np.linspace(1,0,f)[:,None]; save=lambda x: wavfile.write(a.out,SR,(np.clip(x,-1,1)*32767).astype(np.int16)); mix/=max(1,np.abs(mix).max()/.9); save(mix)
    for _ in range(3):   # مستوى المنصات: -14 LUFS، والقمم تحت السقف
        mix=mix*10**((-14-lufs(a.out))/20); q=np.abs(mix); mix=np.where(q>.7,np.sign(mix)*(.7+.19*np.tanh((q-.7)/.19)),mix); save(mix)
    print(a.out,round(E['duration'],2),'s',round(lufs(a.out),1),'LUFS')
main()
