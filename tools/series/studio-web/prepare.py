#!/usr/bin/env python3
"""تجهيز لقطة الاستوديو قبل ingest.py: يحذف المحاولات المعادة ويثبّت 30 إطاراً.
python prepare.py take.mp4 take.marks.json out.mp4 [--keep-all] [--fps 30]
المحاولات المحذوفة من حقل drop في ملف العلامات. راجع القائمة المطبوعة قبل المونتاج. يحتاج ffmpeg فقط."""
import argparse,json,subprocess
p=argparse.ArgumentParser(); p.add_argument('raw'); p.add_argument('marks'); p.add_argument('out'); p.add_argument('--keep-all',action='store_true'); p.add_argument('--fps',type=int,default=30); a=p.parse_args()
m=json.load(open(a.marks,encoding='utf8'))
if m.get('format')!='sifr-wahid-marks': p.error('هذا ليس ملف علامات من الاستوديو')
drop=[] if a.keep_all else [(float(s),float(e)) for s,e in m['drop'] if e>s]
for r in m['retakes']: print(f"إعادة عند {r['t']:.1f}ث، سطر {r['line'] or '؟'}: "+(f"حُذف {r['drop'][0]:.1f}–{r['drop'][1]:.1f}ث" if r['drop'] and not a.keep_all else 'لم يُحذف شيء، اقطعه يدوياً'))
keep='*'.join(f'not(between(t,{s:.3f},{e:.3f}))' for s,e in drop) or '1'
subprocess.run(['ffmpeg','-v','error','-y','-i',a.raw,'-vf',f"fps={a.fps},select='{keep}',setpts=N/{a.fps}/TB",'-af',f"aresample=48000:async=1:first_pts=0,aselect='{keep}',asetpts=N/SR/TB",'-c:v','libx264','-crf','12','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-b:a','256k','-movflags','+faststart',a.out],check=True)
d=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',a.out],capture_output=True,text=True,check=True).stdout)
print(f'جاهز لـ ingest.py: {a.out} ({d:.1f}ث)')
