"""عجلة البرامج: تنزل من فوق، تدور حول رأس المتحدث، وتفتح على برنامج اليوم. خلفيتها شفافة فتركب على أي ديكور.
python wheel.py KEY OUT_DIR [--spp 10] [--frames 0,30,53]   KEY = found|client|phd|lesson|bts
الإطار 1080x653 (أعلى الريل)، ٣٠ إطاراً في الثانية، ٥٢ إطاراً. الوجوه من wheel_faces.mjs
--face N: يعيد رسم مستطيل اللوحة N فقط (بعد تغيير وجهها) مع ملف موضعها، نحو ثانية للإطار"""
import sys,os,math
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); A=sys.argv[1:]; sys.argv=sys.argv[:1]
from studio import *
KEYS=['mark','found','client','phd','lesson','bts']; T=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../series/assets/tex/wheel'); opt=lambda k,d: A[A.index('--'+k)+1] if '--'+k in A else d
key,out=A[0],A[1]; K=KEYS.index(key); N=52; os.makedirs(out,exist_ok=True)
s=setup(1080,1920,int(opt('spp',8)),True); s.cycles.max_bounces=2; s.render.threads_mode='FIXED'; s.render.threads=int(opt('threads',os.cpu_count())); s.render.use_border=True; s.render.use_crop_to_border=True; s.render.border_min_y=.66; s.render.border_max_y=1
s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'
W,H,SL=.19,.130,0; Q=[(-W-SL,-H),(W-SL,-H),(W+SL,H),(-W+SL,H)]
def face(i,v):
    m=bpy.data.materials.new(f'{i}{v}'); m.use_nodes=True; n=m.node_tree; t=n.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(os.path.abspath(f'{T}/{i}-{v}.png')); t.extension='CLIP'; b=n.nodes['Principled BSDF']
    n.links.new(t.outputs['Color'],b.inputs['Base Color']); n.links.new(t.outputs['Color'],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=.35; n.links.new(t.outputs['Alpha'],b.inputs['Alpha']); return m
body=mat('body','0B434B',.7); gold=mat('gold','FFB31A',.4,emit=.35); rim=mat('rim',CHALK,.4,emit=.15); D=.05; P=[]
for i in range(6):
    e=bpy.data.objects.new('p',None); bpy.context.collection.objects.link(e)
    a=prism('a',Q,D/2,body,(0,0,0),.008); a.parent=e; g=prism('b',[(-x,z) for x,z in Q],D/2,gold,(0,0,0),.008); g.parent=e; g.rotation_euler=(0,0,math.pi)
    for v,r in (('a',0),('b',math.pi)):
        me=bpy.data.meshes.new('f'); w,h=W*.94,H*.94; me.from_pydata([(-w,0,-h),(w,0,-h),(w,0,h),(-w,0,h)],[],[(0,1,2,3)]); u=me.uv_layers.new()
        for l,c in zip(me.loops,((0,0),(1,0),(1,1),(0,1))): u.data[l.index].uv=c
        o=bpy.data.objects.new('f',me); o.data.materials.append(face(i,v)); bpy.context.collection.objects.link(o); o.parent=e; y=-(D/2+.002); o.location=(0,y if v=='a' else -y,0); o.rotation_euler=(0,0,r)
    P.append(e)
R=.50; C=(0,.05); ZC=2.16
bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=.0075,major_segments=96,minor_segments=10); ring=bpy.context.object; ring.data.materials.append(rim); bpy.ops.object.shade_smooth()
aim(area('rake',(2.6,1.35,3.6),(0,0,0),.5,60,'FFE3BF',sy=1.6),(0,.2,2.0)); aim(area('fill',(-3.2,-1.5,2.6),(0,0,0),2.4,38,'8FD6DE'),(0,0,2)); aim(area('key',(.9,-3.0,3.3),(0,0,0),1.1,75,'FFF3E0'),(0,-.2,2.1))
camera((0,-3.4,1.45),(0,2.2,1.55),50)
io=lambda t:(lambda t:t*t*t*(t*(6*t-15)+10))(max(0,min(1,t))); back=lambda t:(lambda t:1+2.2*(t-1)**3+1.2*(t-1)**2)(max(0,min(1,t)))
turn=(K if K<=3 else K-6)*math.pi/3
fr=[int(x) for x in opt('frames',','.join(map(str,range(N)))).split(',')]
for f in fr:
    d=back(f/11); q=turn*io((f-8)/29); o=io((f-37)/13); z=ZC+(1-d)*1.05
    ring.location=(C[0],C[1],z+H+.012); ring.rotation_euler=(math.radians(0),0,q)
    for i,e in enumerate(P):
        a=-i*math.pi/3+q; x,y=C[0]+R*math.sin(a),C[1]-R*math.cos(a); sel=i==K; k=o if sel else 0
        e.location=(x,y-.10*k,z+.012*k); e.rotation_euler=(0,0,.62*math.sin(a)+math.pi*k); dp=.80+.20*(1+math.cos(a))/2; sc=(dp+.42*k) if sel else dp*(1-.10*o); e.scale=(sc,)*3
    if '--face' in A: # أعد رسم مستطيل لوحة واحدة فقط (بعد تغيير وجهها) ثم الصقه فوق الإطار القديم
        from bpy_extras.object_utils import world_to_camera_view as wc
        bpy.context.view_layer.update(); e=P[int(opt('face',0))]; c=[wc(s,s.camera,e.matrix_world@Vector((x,y,z))) for x in (-W,W) for y in (-.03,.03) for z in (-H,H)]; r=s.render
        u0,u1=min(v.x for v in c)*1080-8,max(v.x for v in c)*1080+8; v0,v1=max(.66*1920,min(v.y for v in c)*1920-8),min(1920,max(v.y for v in c)*1920+8)
        if v1-v0<4: continue
        u0,v0=max(0,int(u0)),int(v0); u1,v1=min(1080,int(u1)),int(v1); r.border_min_x,r.border_max_x,r.border_min_y,r.border_max_y=u0/1080,u1/1080,v0/1920,v1/1920; open(os.path.join(out,f'{f:04d}.txt'),'w').write(f'{u0} {1920-v1}')
    s.render.filepath=os.path.join(os.path.abspath(out),f'{f:04d}.png'); bpy.ops.render.render(write_still=True)
