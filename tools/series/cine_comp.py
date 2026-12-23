"""تركيب شخص معزول (PNG شفاف مربع) على الديكور السينمائي. لون وإضاءة فقط، لا تغيير في الملامح.
python tools/series/cine_comp.py BG.png PERSON.png OUT.jpg SCALE TOP_Y   مثال: A.png me.png out.jpg 1.0 560"""
import sys,numpy as np
from PIL import Image,ImageFilter,ImageChops
bg,fg,out,sc,cy=sys.argv[1],sys.argv[2],sys.argv[3],float(sys.argv[4]),int(sys.argv[5]); W,H=1080,1920
B=Image.open(bg).convert('RGB').resize((W,H),1); F=Image.open(fg); w=int(F.width*sc); F=F.resize((w,w),1); L=Image.new('RGBA',(W,H)); L.paste(F,((W-w)//2,cy),F)
b=np.asarray(B,np.float32)/255; f=np.asarray(L,np.float32)/255; a=f[...,3:]; c=f[...,:3]; bl=lambda x,r:np.asarray(Image.fromarray((np.clip(x,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)),np.float32)/255
# إضاءة سينما: مفتاح دافئ من يمين الصورة، والجهة الأخرى أغمق بدرجة، والأسفل ينزل في الظل
X=np.linspace(0,1,W)[None,:,None]; Y=np.linspace(0,1,H)[:,None,None]; k=.70+.30*np.clip((X-.30)/.42,0,1); k=k*(1-.42*np.clip((Y-.62)/.38,0,1)**1.3)
c=np.clip(c*k*np.array([1.0,.965,.92]),0,1); lum=c@np.array([.3,.59,.11])
a1=a[...,0]; wrap=(bl(1-a1,16)*a1)[...,None]; c=1-(1-c)*(1-np.clip(bl(b,26),0,1)*wrap*.9)
rim=np.clip(a1-bl(np.roll(a1,(8,-12),(0,1)),6),0,1)[...,None]; c=1-(1-c)*(1-rim*np.clip(lum[...,None]*1.3,0,.8)*np.array([1,.74,.42])*.7)
sh=bl(np.roll(a1,(20,-24),(0,1)),60)[...,None]; o=b*(1-.35*sh); o=o*(1-a)+c*a
# هالة خفيفة، ثم منحنى فيلم، ثم حبيبات
v=np.clip((Y-.80)/.14,0,1)**1.2; o=o*(1-v)+np.array([.016,.115,.13])*v; hi=np.clip(o-.62,0,1); o=1-(1-o)*(1-np.stack([bl(hi[...,i],22) for i in range(3)],-1)*.8); o=np.clip(o,0,1); o=o*o*(3-2*o)*.35+o*.65; g=o@np.array([.3,.59,.11]); g=g[...,None]
o=o+(1-g)**3*np.array([-.012,.004,.012])+g**2*np.array([.02,.006,-.016]); r=np.hypot((X-.5)/.75,(Y-.45)/.8); o=o*(1-.34*np.clip(r-.35,0,1)**1.4)
n=np.random.default_rng(1).normal(0,1,(H,W,1)); o=o+n*.012; Image.fromarray((np.clip(o,0,1)*255).astype(np.uint8)).save(out,quality=95,subsampling=0)
