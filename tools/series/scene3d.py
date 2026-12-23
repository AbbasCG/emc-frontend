"""مشاهد ثلاثية الأبعاد (جسم الحلقة).
python scene3d.py calendar|wall|team|one|ac|product|actor|location START END OUTDIR [WxH] [spp]     LIT=رقم اليوم
لمشهد جديد: أضف sc_اسم() تبني الأجسام وترجع f(t) تحركها، حيث t بالثواني (15 إطاراً/ث).
أوجه عليها نص عربي: ولّد الصورة بـ label.mjs ثم imgmat()."""
import sys,math,os,random
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from studio import *
TEX=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../series/assets/tex')
def imgmat(name,f,rough=.7):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree; t=n.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(os.path.join(TEX,f)); b=n.nodes['Principled BSDF']; n.links.new(t.outputs['Color'],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough; return m
def box(name,sx,sy,sz,m,bev=.02,face=None):
    """أصل الصندوق في منتصف قاعدته"""
    bpy.ops.mesh.primitive_cube_add(size=1); o=bpy.context.object; o.name=name
    for v in o.data.vertices: v.co=Vector((v.co.x*sx,v.co.y*sy,(v.co.z+.5)*sz))
    o.data.materials.append(m); b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=3
    if face:
        bpy.ops.mesh.primitive_plane_add(size=1,rotation=(math.radians(90),0,0)); f=bpy.context.object; f.scale=(sx-bev*2.4,sz-bev*2.4,1); f.location=(0,-sy/2-.001,sz/2); f.data.materials.append(face); f.parent=o
    return o
def ease(t): t=max(0,min(1,t)); return 1-(1-t)**3
def drop(t,h=1.6,b=.09):
    """سقوط بارتداد: t بالثواني من لحظة البدء → ارتفاع"""
    T=.27
    if t<0: return h+2
    if t<T: return h*(1-(t/T)**2)
    u=(t-T)/.2
    return b*4*u*(1-u) if u<1 else 0
def stage(floor='0E4F57'):
    s=setup(spp=SPP); s.cycles.max_bounces=4; s.render.resolution_x,s.render.resolution_y=W,H; studio(lit=LIT)
    bpy.ops.mesh.primitive_plane_add(size=9,location=(0,-1,.55)); bpy.context.object.data.materials.append(mat('table',floor,.38,coat=.25))
    aim(area('key',(1.7,-2.4,3.2),(0,0,0),.7,95,'FFE9CF'),(0,-.4,.9)); aim(area('rim',(-2.1,.9,1.9),(0,0,0),.6,60,'7FE3EE'),(0,-.4,1))
    return s
TZ=.55
def sc_calendar():
    stage(); camera((0,-4.0,1.42),(0,-.4,1.16),62,3.6,2.8)
    base=mat('cal','F3F0E6',.6); red=mat('red','FF5A36',.5); g=mat('gem',SAFFRON,.28,emit=.35,coat=.6)
    c=box('cal',.86,.13,1.02,base,.03,imgmat('p','cal.png')); c.location=(0,-.1,TZ)
    r=box('bar',.86,.17,.13,red,.03); r.parent=c; r.location=(0,0,.95)
    gem=prism('gem',rhomb(.30),.22,g,(0,0,0),.035,5)
    def f(t):
        z=drop(t-.95,2.2,.12); gem.location=(0,-.62,TZ+.30+z); gem.rotation_euler=(0,0,math.radians(18*math.sin(t*1.3)))
        k=max(0,t-1.2); a=min(90,(k/.42)**2*90); 
        if k>.42: a=90-7*math.exp(-(k-.42)*9)*abs(math.sin((k-.42)*16))
        c.rotation_euler=(math.radians(-a),0,math.radians(-7+4*t))
    return f
def sc_wall():
    stage(); camera((0,-4.6,1.55),(0,-.3,1.25),58,4.2,3.2); m=mat('stone','D8452A',.55); bl=[]
    for i in range(4):
        b=box(f'b{i}',1.16,.42,.335,m,.03,imgmat(f'w{i}',f'w{i}.png',.6)); bl.append(b)
    def f(t):
        for i,b in enumerate(bl):
            b.location=((.05,-.04,.03,-.02)[i],-.3,TZ+i*.34+drop(t-.1-i*.62,2.2,.05)); b.rotation_euler=(0,0,math.radians((-4,3,-2,5)[i]))
    return f
def sc_team():
    stage(); camera((0,-4.2,1.6),(0,-.35,1.12),58,3.8,2.8)
    al=mat('al','C9D3D2',.32,metal=.7); scr=imgmat('scr','screen.png',.4); nb=scr.node_tree.nodes['Principled BSDF']; tx=[n for n in scr.node_tree.nodes if n.type=='TEX_IMAGE'][0]; scr.node_tree.links.new(tx.outputs['Color'],nb.inputs['Emission Color']); nb.inputs['Emission Strength'].default_value=.9
    b=box('base',1.1,.74,.045,al,.018); b.location=(0,-.45,TZ); lid=box('lid',1.1,.035,.72,al,.016,scr); lid.location=(0,-.09,TZ+.045)
    kb=box('kb',.94,.36,.006,mat('kb','123B41',.6),.002); kb.location=(0,-.38,TZ+.045)
    g=mat('gem',SAFFRON,.28,emit=.45,coat=.6); G=[prism(f'g{i}',rhomb(.092),.08,g,(0,0,0),.016,4) for i in range(5)]
    def f(t):
        o=ease((t-.05)/.6); lid.rotation_euler=(math.radians(88-100*o),0,0)
        for i,x in enumerate(G):
            u=ease((t-.65-i*.13)/.5); a=math.radians(162-(i*36)); R=.5
            tx_,tz_=math.cos(a)*R,math.sin(a)*R*.75+1.38+.02*math.sin(t*4+i)
            x.location=(tx_*u,-.25-.12*u,(1-u)*.95+u*(tz_)); x.scale=(max(.001,u),)*3; x.rotation_euler=(0,0,(1-u)*4+.25*math.sin(t*2+i))
    return f
def sc_one():
    """الصفر يصير واحد: تسع نقاط تتراكم ثم تلتحم خطاً"""
    stage(); camera((0,-4.6,1.72),(0,-.3,1.62),52,4.2,3.2)
    g=mat('gem',SAFFRON,.28,emit=.4,coat=.6); ch=mat('chalk',CHALK,.45,emit=.12); r=.118; n=8
    G=[prism(f'g{i}',rhomb(r),.13,g,(0,0,0),.016,4) for i in range(n)]; z0=TZ+r
    one=prism('one',stroke(.15,.98),.2,ch,(0,0,0),.03,5); zero=prism('zero',rhomb(.24),.2,g,(0,0,0),.03,5)
    def f(t):
        T=1.75; done=t>=T
        for i,x in enumerate(G):
            x.location=(.14,-.35,z0+i*2*r+drop(t-.05-i*.17,1.6,.03)); x.scale=(.0001,)*3 if done else (1,1,1)
        u=ease((t-T)/.35); p=1+.12*math.exp(-(t-T)*9)*math.cos((t-T)*22) if done else 0
        one.location=(.2,-.35,TZ+.98); one.scale=(p*u if done else .0001,1 if done else .0001,(.9+.1*u) if done else .0001)
        zero.location=(-.32,-.35,TZ+.24+drop(t-T-.12,1.5,.07)); zero.scale=(1,1,1) if t>T+.12 else (.0001,)*3
    return f
def sc_ac():
    """مكيّف شغّال والشباك مفتوح: البرودة تخرج. حلقة مغلقة كل ٤٥ إطاراً"""
    stage(); camera((0,-4.6,1.5),(0,-.2,1.3),58,4.3,3.2)
    w=mat('w','F3F0E6',.7); wh=mat('wh','FFFFFF',.35,coat=.4); dk=mat('dk','06242A',.5); fr=mat('fr','12616B',.45); hot=mat('hot','FF5A36',.6,emit=1.5); cy=mat('cy',SKY,.3,emit=.8,coat=.5); on=mat('on2',SAFFRON,.3,emit=1.4); gl=mat('gl','BFE9EC',.15,coat=1)
    def b(x,y,z,sx,sy,sz,m,bev=.012): o=box('x',sx,sy,sz,m,bev); o.location=(x,y,z); return o
    y=.05; x0,x1,z0,z1=.12,.52,.98,1.62   # فتحة الشباك
    b((-.66+x0)/2,y,TZ,x0+.66,.08,1.42,w); b((x1+.66)/2,y,TZ,.66-x1,.08,1.42,w); b((x0+x1)/2,y,TZ,x1-x0,.08,z0-TZ,w); b((x0+x1)/2,y,z1,x1-x0,.08,TZ+1.42-z1,w)
    b(0,-.3,TZ,1.32,.62,.03,mat('fl','C98F4E',.6)); b(.32,.32,z0-.1,.75,.02,.9,hot,0)
    for q in (z0-.02,z1-.02): b(.32,y-.03,q,.48,.08,.04,fr)
    for q in (x0-.01,x1+.01): b(q,y-.03,z0,.04,.08,z1-z0,fr)
    pv=bpy.data.objects.new('pv',None); bpy.context.collection.objects.link(pv); pv.location=(x1,y-.08,z0)
    for a in ((-.2,0,.4,.05),(-.2,.59,.4,.05),(-.02,0,.045,.64),(-.38,0,.045,.64)): o=b(a[0],0,a[1],a[2],.03,a[3],fr,.006); o.parent=pv
    o=b(-.2,0,.04,.34,.008,.56,gl,0); o.parent=pv
    b(-.33,-.07,1.52,.54,.17,.2,wh,.03); b(-.33,-.158,1.545,.44,.01,.03,dk,.002); l=prism('l',rhomb(.018),.01,on,(-.12,-.155,1.66),.002)
    n=26; P=[prism(f'p{i}',rhomb(.03+.012*(i%3)),.03,cy,(0,0,0),.006,3) for i in range(n)]; K=[Vector(v) for v in ((-.33,-.2,1.53),(-.42,-.62,.72),(.28,-.75,1.0),(.33,.3,1.42))]
    def f(t):
        c=t/3; pv.rotation_euler=(0,0,math.radians(68+7*math.sin(2*math.pi*c)))
        for i,x in enumerate(P):
            u=(c+i/n)%1; j=((i*37)%11-5)/5; v=K[0]*(1-u)**3+K[1]*3*u*(1-u)**2+K[2]*3*u*u*(1-u)+K[3]*u**3; k=1-abs(2*u-1)**6
            x.location=v+Vector((.16*j*(1-u)+.05*j,.03*math.sin(i),.07*j*math.sin(math.pi*u))); x.scale=(max(.001,k),)*3; x.rotation_euler=(0,0,2*math.pi*c+i)
    return f
def rrect(w,h,r,n=10): return [(cx+r*math.cos(a),cz+r*math.sin(a)) for cx,cz,a0 in((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)) for a in[math.radians(a0+90*k/n) for k in range(n+1)]]
def decal(pts,w,h,m,y):
    """وجه مطبوع بأي شكل"""
    me=bpy.data.meshes.new('dc'); me.from_pydata([(x,y,z) for x,z in pts],[],[tuple(range(len(pts)))]); u=me.uv_layers.new()
    for l in me.loops: v=me.vertices[l.vertex_index].co; u.data[l.index].uv=(v.x/w+.5,v.z/h+.5)
    o=bpy.data.objects.new('dc',me); bpy.context.collection.objects.link(o); o.data.materials.append(m); return o
def sc_product():
    """الصفر وبجانبه منتج الموسم واقفاً مكان الواحد. FACE=صورة وجه المنتج (نسبة ٣٠:١١٨)، SIDE=لون حافته"""
    stage(); camera((0,-4.2,1.5),(0,-.3,1.3),58,3.8,3)
    w,h=.36,1.416; P=rrect(w,h,.093); c=prism('card',P,.045,mat('cd',os.environ.get('SIDE','E05A10'),.5),(0,0,0),.008,3); d=decal(P,w,h,imgmat('ct',os.environ['FACE'],.45),-.0465); d.scale=(.985,1,.996); d.parent=c
    g=prism('zero',rhomb(.27),.2,mat('gem',SAFFRON,.28,emit=.4,coat=.6),(0,0,0),.035,5)
    def f(t):
        g.location=(-.36,-.38,TZ+.27+drop(t-.05,1.5,.08)); g.rotation_euler=(0,0,math.radians(10*math.sin(t*1.4)))
        u=t-.75; c.location=(.2,-.36,TZ+h/2+drop(u,1.9,.06)); k=math.exp(-max(0,u-.27)*5)*math.sin(max(0,u-.27)*15) if u>.27 else 0
        c.rotation_euler=(math.radians(-3),math.radians(4*k),math.radians(-16+13*ease(u/1.6)+3*math.sin(t*1.2)))
    return f
def sc_actor():
    s=setup(spp=SPP,transparent=True); s.render.resolution_x,s.render.resolution_y=W,H; camera((0,-3.1,1.34),(0,0,1.215),84)
    m=mat('body','D9D4C6',.7); aim(area('k',(1.5,-2.2,2.5),(0,0,0),.8,75,'FFE8CC'),(0,0,1.45)); aim(area('r',(-1.5,1.0,2.0),(0,0,0),.5,85,'5FD8E6'),(0,0,1.4)); aim(area('r2',(1.7,1.1,1.9),(0,0,0),.4,45,'FFB84A'),(0,0,1.4)); aim(area('f',(-1.6,-2.4,1.3),(0,0,0),1.6,16,'9FD9DF'),(0,0,1.3))
    mb=bpy.data.metaballs.new('mb'); mb.resolution=.02; mb.render_resolution=.02; mb.threshold=.6; ob=bpy.data.objects.new('mb',mb); bpy.context.collection.objects.link(ob); mb.materials.append(m)
    def ell(c,r,q=None):
        e=mb.elements.new(type='ELLIPSOID'); k=1.62; e.co=c; e.radius=1; e.size_x,e.size_y,e.size_z=[v*k for v in r]; e.stiffness=2
        if q: e.rotation=q
    def limb(a,b,r0,r1,n=7):
        a,b=Vector(a),Vector(b)
        for i in range(n+1):
            t=i/n; e=mb.elements.new(type='BALL'); e.co=a.lerp(b,t); e.radius=(r0+(r1-r0)*t)*1.75; e.stiffness=2
    def f(t):
        from mathutils import Euler
        mb.elements.clear(); w=2*math.pi*t/2.0; yaw=.17*math.sin(w); nod=.05*math.sin(2*w+.6); q=Euler((nod,.04*math.sin(w+1),yaw)).to_quaternion(); P=Vector((.008*math.sin(w),0,1.425))
        h=lambda v:P+q@Vector(v)
        ell(h((0,.012,.215)),(.094,.112,.112),q); ell(h((0,-.012,.13)),(.078,.088,.095),q); ell(h((0,-.05,.07)),(.046,.045,.045),q); limb((0,.02,1.36),h((0,.02,.07)),.062,.056,5)
        limb((-.06,.02,1.375),(-.20,.02,1.31),.058,.074,5); limb((.06,.02,1.375),(.20,.02,1.31),.058,.074,5)
        ell((0,.02,1.19),(.205,.118,.19)); ell((0,.02,.95),(.182,.118,.26)); ell((0,.02,.62),(.19,.13,.3))
        g=.5+.5*math.sin(w); g2=.5+.5*math.sin(w+2.1)
        el=(.305,-.05,1.0); hd=(.17-.05*g,-.36,1.0+.15*g); limb((.225,.02,1.29),el,.066,.054,14); limb(el,hd,.050,.036,14); ell((hd[0]-.012,hd[1]-.045,hd[2]+.03),(.036,.05,.05))
        er=(-.305,-.05,.99); hr=(-.16+.03*g2,-.34,.95+.08*g2); limb((-.225,.02,1.29),er,.066,.054,14); limb(er,hr,.050,.036,14); ell((hr[0]+.012,hr[1]-.045,hr[2]+.025),(.036,.05,.046))
    return f
def sc_location():
    """مخطط التصوير: كرسي، جوال، نافذة. منظور علوي مائل"""
    s=setup(spp=SPP); s.render.resolution_x,s.render.resolution_y=W,H; s.world.node_tree.nodes['Background'].inputs[1].default_value=.55
    wl=mat('wl','CFC8B8',.8); fl=mat('fl','8C7A62',.7); wd=mat('wd','5B4634',.6); bk=mat('bk','16181A',.35); bd=mat('bd','D9D4C6',.7); g=mat('gem',SAFFRON,.4,emit=.3); sky=mat('sky','DDF1F5',.5,emit=2.2)
    def b(x,y,z,sx,sy,sz,m,bev=.01): o=box('x',sx,sy,sz,m,bev); o.location=(-x,y,z); return o
    b(0,0,-.1,4.4,4.2,.1,fl); b(0,2.05,0,4.4,.1,2.5,wl); b(-2.15,0,0,.1,4.2,.35,wl); b(-2.15,1.6,.35,.1,1.0,2.15,wl); b(-2.15,-1.75,.35,.1,.7,2.15,wl); b(-2.15,-.15,2.2,.1,2.498,.3,wl); b(-2.22,-.15,.35,.02,2.6,1.85,sky)
    # فوضى الغرفة العادية: رف وكتب ونبتة
    b(1.2,1.85,.9,1.1,.28,.05,wd); [b(.8+i*.09,1.85,.95,.07,.2,.22+.05*(i%3),mat('k',c,.7),.004) for i,c in enumerate(['A8432F','D9D4C6','3C6E75','8A8F55','2C2C2C'])]; b(-1.5,1.7,0,.34,.34,.4,wd,.04)
    # كرسي بلا ظهر + شخص
    bpy.ops.mesh.primitive_cylinder_add(radius=.2,depth=.06,location=(0,.35,.47)); bpy.context.object.data.materials.append(wd)
    for q in range(4): a=math.radians(45+90*q); b(.14*math.cos(a),.35+.14*math.sin(a),0,.035,.035,.45,wd,.004)
    mb=bpy.data.metaballs.new('mb'); mb.resolution=.03; mb.render_resolution=.03; mb.threshold=.6; ob=bpy.data.objects.new('mb',mb); bpy.context.collection.objects.link(ob); mb.materials.append(bd)
    def ell(c,r): e=mb.elements.new(type='ELLIPSOID'); e.co=c; e.radius=1; e.size_x,e.size_y,e.size_z=[v*1.62 for v in r]
    def limb(a,c,r0,r1,n=10):
        a,c=Vector(a),Vector(c)
        for i in range(n+1): e=mb.elements.new(type='BALL'); e.co=a.lerp(c,i/n); e.radius=(r0+(r1-r0)*i/n)*1.75
    y=.35; ell((0,y,1.29),(.092,.108,.13)); limb((0,y,1.05),(0,y,1.2),.06,.055,4); ell((0,y,.88),(.19,.115,.2)); ell((0,y,.66),(.18,.13,.16)); limb((-.18,y,1.0),(.18,y,1.0),.07,.07,6)
    for q in(-1,1): limb((.21*q,y,.99),(.29*q,y-.08,.76),.062,.05); limb((.29*q,y-.08,.76),(.13*q,y-.33,.78),.048,.04); limb((.1*q,y-.02,.56),(.14*q,y-.44,.54),.085,.066); limb((.14*q,y-.44,.54),(.15*q,y-.42,.06),.064,.045); ell((.15*q,y-.5,.04),(.05,.11,.04))
    # جوال على ترايبود بمستوى العين
    yy=-1.15; b(0,yy,1.18,.085,.014,.17,bk,.01); b(0,yy+.009,1.33,.02,.006,.012,g,.002)
    for q in range(3): 
        a=math.radians(90+120*q); bpy.ops.mesh.primitive_cylinder_add(radius=.012,depth=1.24); o=bpy.context.object; o.data.materials.append(bk); p0=Vector((0,yy,1.18)); p1=Vector((.36*math.cos(a),yy+.36*math.sin(a),0)); o.location=(p0+p1)/2; o.rotation_euler=(p1-p0).to_track_quat('Z','Y').to_euler()
    # علامات المسافة على الأرض
    for i in range(7): x=prism('m',rhomb(.045),.006,g,(0,-.98+i*.17,.012),.002); x.rotation_euler=(math.radians(-90),0,0)
    aim(area('win',(2.05,-.15,1.4),(0,0,0),1.6,120,'EAF7FF',sy=2.0),(0,.2,1.0)); aim(area('top',(-2.4,-2.6,3.6),(0,0,0),2.5,60,'FFF1DD'),(0,.3,.8))
    camera((-3.3,-4.3,3.5),(.1,.15,.78),52)
    return lambda t:None
if __name__=='__main__':
    sc,a,b,out=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]; W,H=map(int,(sys.argv[5] if len(sys.argv)>5 else '720x1280').split('x')); SPP=int(sys.argv[6]) if len(sys.argv)>6 else 16; LIT=int(os.environ.get('LIT','1'))
    step=int(os.environ.get('STEP','1')); f=globals()['sc_'+sc](); os.makedirs(out,exist_ok=True)
    for i in range(a,b,step):
        f(i/15); bpy.context.view_layer.update(); bpy.context.scene.render.filepath=os.path.abspath(f'{out}/{i:04d}.png'); bpy.ops.render.render(write_still=True)
