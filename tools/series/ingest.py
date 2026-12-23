#!/usr/bin/env python3
"""استلام التصوير الخام: قصّ الصمت ← عزل الخلفية ← تفريغ الكلام ← كابشن متزامن من السكربت.
python ingest.py raw.mp4 series/episodes/002 --work .tmp/ep002 [--fps 30] [--height 1920] [--keep-pauses] [--no-matte]
يقرأ series/episodes/NNN/script.txt (سطر لكل جملة، *كلمة* للتمييز) ويكتب ingest.json."""
import argparse,json,os,re,subprocess,sys,difflib,time,numpy as np
W0=os.environ.get('SERIES_MODELS',os.path.expanduser('~/.cache/series-models'))
def sh(*c,**k): return subprocess.run(list(map(str,c)),check=True,**k)
def norm(w):
    w=re.sub(r'[\u064B-\u0652\u0640]','',w); w=re.sub('[إأآا]','ا',w).replace('ى','ي').replace('ة','ه').replace('ؤ','و').replace('ئ','ي'); return re.sub(r'[^\w]','',w.translate(str.maketrans('٠١٢٣٤٥٦٧٨٩','0123456789')))
def vad(a,sr,sil,maxd):
    import sherpa_onnx as so
    c=so.VadModelConfig(); c.silero_vad.model=f'{W0}/silero_vad.onnx'; c.silero_vad.min_silence_duration=sil; c.silero_vad.min_speech_duration=.12; c.silero_vad.max_speech_duration=maxd; c.sample_rate=sr
    v=so.VoiceActivityDetector(c,buffer_size_in_seconds=600); o=[]
    for i in range(0,len(a),512): v.accept_waveform(a[i:i+512])
    v.flush()
    while not v.empty(): s=v.front; o.append((s.start/sr,(s.start+len(s.samples))/sr)); v.pop()
    return o
def audio(p,sr=16000):
    r=subprocess.run(['ffmpeg','-v','error','-i',p,'-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True,check=True).stdout; return np.frombuffer(r,np.float32)
def asr(a,segs,sr=16000):
    import sherpa_onnx as so
    M=f'{W0}/sherpa-onnx-whisper-turbo/turbo-'; r=so.OfflineRecognizer.from_whisper(encoder=M+'encoder.int8.onnx',decoder=M+'decoder.int8.onnx',tokens=M+'tokens.txt',language='ar',task='transcribe',num_threads=4); ws=[]
    for s,e in segs:
        st=r.create_stream(); st.set_option('max_tokens_per_second','25'); st.accept_waveform(sr,a[int(s*sr):int(e*sr)]); r.decode_stream(st); w=st.result.text.split(); L=[len(x)+1.2 for x in w]; T=sum(L) or 1; t=s
        for x,l in zip(w,L): d=(e-s)*l/T; ws.append([round(t,3),round(t+d,3),x]); t+=d
    return ws
def align(words,script):
    """توقيت كلمات السكربت من كلمات التفريغ؛ النص المعروض دائماً من السكربت لا من التفريغ"""
    S=[(w,li) for li,l in enumerate(script) for w in l.split()]; a=[norm(w) for w,_ in S]; b=[norm(w[2]) for w in words]; t=[None]*len(S)
    sim=lambda x,y:1. if x==y else difflib.SequenceMatcher(None,x,y).ratio(); n,m=len(a),len(b); D=np.zeros((n+1,m+1)); K=np.zeros((n+1,m+1),int)
    for i in range(1,n+1):
        for j in range(1,m+1):
            q=sim(a[i-1],b[j-1]); c=(D[i-1,j-1]+(q if q>=.58 else -9),D[i-1,j],D[i,j-1]); K[i,j]=int(np.argmax(c)); D[i,j]=max(c)
    i,j=n,m
    while i and j:
        if K[i,j]==0: i-=1; j-=1; t[i]=(words[j][0],words[j][1])
        elif K[i,j]==1: i-=1
        else: j-=1
    hit=sum(x is not None for x in t); known=[i for i,x in enumerate(t) if x]; dur=words[-1][1]
    for i in range(len(t)):
        if t[i]: continue
        p=max([k for k in known if k<i],default=None); n=min([k for k in known if k>i],default=None); s=t[p][1] if p is not None else 0; e=t[n][0] if n is not None else dur; p0=p if p is not None else -1; n0=n if n is not None else len(t); st=(e-s)/max(1,n0-p0-1); t[i]=(s+st*(i-p0-1),s+st*(i-p0))
    return [(S[i][0],S[i][1],*t[i]) for i in range(len(S))],hit/max(1,len(S))
def captions(al,mx=4):
    out=[];cur=[]
    for i,x in enumerate(al):
        cur.append(x); nx=al[i+1] if i+1<len(al) else None
        if nx is None or len(cur)>=mx or nx[1]!=x[1] or re.search(r'[،.؟!…:]\W*$',x[0]) and len(cur)>=2 or nx[2]-x[3]>.35: out.append([round(cur[0][2],2),round(x[3],2),' '.join(c[0] for c in cur)]); cur=[]
    for i in range(len(out)-1):
        if out[i+1][0]-out[i][1]<.5: out[i][1]=out[i+1][0]
    return out
def matte(src,out,fps,H,model):
    import onnxruntime as ort; from PIL import Image; from concurrent.futures import ThreadPoolExecutor
    W=H*9//16; os.makedirs(out,exist_ok=True); p=subprocess.Popen(['ffmpeg','-v','error','-i',src,'-vf',f'fps={fps},scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=subprocess.PIPE)
    o=ort.SessionOptions(); o.log_severity_level=3; s=ort.InferenceSession(model,o,providers=['CPUExecutionProvider']); r=[np.zeros((1,1,1,1),np.float32)]*4; d=np.array([min(1,512/H)],np.float32); i=0
    def save(f,a,i): im=np.concatenate([f[0],np.clip((a[0]-.06)/.88,0,1)],0).transpose(1,2,0); Image.fromarray((im*255).astype(np.uint8),'RGBA').save(f'{out}/{i:05d}.webp',quality=92,method=0)
    with ThreadPoolExecutor(3) as ex:
        while len(b:=p.stdout.read(W*H*3))==W*H*3:
            x=np.frombuffer(b,np.uint8).reshape(H,W,3).astype(np.float32).transpose(2,0,1)[None]/255; f,a,*r=s.run(None,dict(src=x,r1i=r[0],r2i=r[1],r3i=r[2],r4i=r[3],downsample_ratio=d)); ex.submit(save,f,a,i); i+=1
    return i
def main():
    p=argparse.ArgumentParser(); p.add_argument('raw'); p.add_argument('ep'); p.add_argument('--work',required=True); p.add_argument('--fps',type=int,default=30); p.add_argument('--height',type=int,default=1920); p.add_argument('--keep-pauses',action='store_true'); p.add_argument('--no-matte',action='store_true'); a=p.parse_args(); os.makedirs(a.work,exist_ok=True); t0=time.time()
    clean=f'{a.work}/clean.mp4'; A=audio(a.raw); segs=vad(A,16000,.3,30)
    if not segs: sys.exit('لم أجد كلاماً في الملف: تأكد من الصوت')
    J=[]
    for s,e in segs:
        s,e=max(0,s-.10),min(len(A)/16000,e+.14)
        if J and s<=J[-1][1]+.05: J[-1][1]=e
        else: J.append([s,e])
    if a.keep_pauses: J=[[J[0][0],J[-1][1]]]
    ex='+'.join(f'between(t,{s:.3f},{e:.3f})' for s,e in J)
    sh('ffmpeg','-v','error','-y','-i',a.raw,'-vf',f"fps={a.fps},select='{ex}',setpts=N/{a.fps}/TB",'-af',f"aresample=48000,aselect='{ex}',asetpts=N/SR/TB,highpass=f=80,afftdn=nf=-28,acompressor=threshold=-20dB:ratio=3:attack=8:release=120,loudnorm=I=-16:TP=-1.5",'-ar','48000','-c:v','libx264','-crf','14','-preset','veryfast','-c:a','aac','-b:a','256k',clean)
    sh('ffmpeg','-v','error','-y','-i',clean,'-vn','-ac','1','-ar','48000',f'{a.work}/voice.wav'); B=audio(clean); words=asr(B,vad(B,16000,.12,5.5)); dur=len(B)/16000
    sp=f'{a.ep}/script.txt'; script=[l.strip() for l in open(sp,encoding='utf8') if l.strip() and not l.startswith('#')] if os.path.exists(sp) else [' '.join(w[2] for w in words)]
    al,cov=align(words,script); n=0
    if not a.no_matte: n=matte(clean,f'{a.work}/matte',a.fps,a.height,f'{W0}/rvm_mobilenetv3_fp32.onnx')
    json.dump(dict(duration=round(dur,3),raw_duration=round(len(A)/16000,2),cuts=len(J)-1,script_match=round(cov,3),matte=dict(dir=f'{a.work}/matte',fps=a.fps,count=n),captions=captions(al),words=words),open(f'{a.ep}/ingest.json','w'),ensure_ascii=False,indent=1)
    print(f'خام {len(A)/16000:.1f}ث ← نظيف {dur:.1f}ث | قصّات {len(J)-1} | تطابق السكربت {cov:.0%} | إطارات معزولة {n} | {time.time()-t0:.0f}ث')
if __name__=='__main__': main()
