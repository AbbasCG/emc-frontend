"""استوديو «صفر واحد»: ديكور ثلاثي الأبعاد. الاستخدام: python studio.py --cam A --lit 1 --out plate.png [--wall 0B3C43]"""
import bpy, math, sys, argparse, os
from mathutils import Vector
def hexc(h,a=1):
    h=h.lstrip('#'); f=lambda v:(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4)
    return tuple(f(int(h[i:i+2],16)/255) for i in (0,2,4))+(a,)
SAFFRON='FFA60D'; SKY='6FE3EC'; CHALK='F3F0E6'
def mat(name,col,rough=.6,emit=0,metal=0,coat=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=hexc(col); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if coat: b.inputs['Coat Weight'].default_value=coat
    if emit: b.inputs['Emission Color'].default_value=hexc(col); b.inputs['Emission Strength'].default_value=emit
    return m
def prism(name,pts,depth,m,loc=(0,0,0),bevel=.012,seg=3):
    """pts في مستوى XZ، البروز باتجاه الكاميرا (-Y)"""
    me=bpy.data.meshes.new(name); n=len(pts)
    v=[(x,0,z) for x,z in pts]+[(x,-depth,z) for x,z in pts]
    f=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)]
    me.from_pydata(v,[],f); me.update(); o=bpy.data.objects.new(name,me); o.location=loc
    bpy.context.collection.objects.link(o); o.data.materials.append(m)
    bpy.context.view_layer.objects.active=o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(); bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(False)
    if bevel:
        b=o.modifiers.new('b','BEVEL'); b.width=bevel; b.segments=seg; b.limit_method='ANGLE'
    return o
def rhomb(s): return [(0,-s),(s,0),(0,s),(-s,0)]
def stroke(w,h): return [(-w,-h),(w,-h+2*w),(w,h),(-w,h-2*w)]
def area(name,loc,rot,size,power,col='FFFFFF',sy=None,spread=None):
    l=bpy.data.lights.new(name,'AREA'); l.energy=power; l.color=hexc(col)[:3]; l.size=size
    if sy: l.shape='RECTANGLE'; l.size_y=sy
    if spread: l.spread=math.radians(spread)
    o=bpy.data.objects.new(name,l); o.location=loc; o.rotation_euler=[math.radians(r) for r in rot]; bpy.context.collection.objects.link(o); return o
def aim(o,t): o.rotation_euler=(Vector(t)-o.location).to_track_quat('-Z','Y').to_euler()
def setup(w=1080,h=1920,spp=48,transparent=False):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene
    s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=spp; s.cycles.use_denoising=True; s.cycles.use_adaptive_sampling=True
    s.cycles.max_bounces=5; s.render.resolution_x=w; s.render.resolution_y=h; s.render.film_transparent=transparent
    s.view_settings.view_transform='Khronos PBR Neutral'; s.render.use_persistent_data=True
    s.world=bpy.data.worlds.new('w'); s.world.use_nodes=True; s.world.node_tree.nodes['Background'].inputs[0].default_value=hexc('17353B'); s.world.node_tree.nodes['Background'].inputs[1].default_value=.25
    return s
def camera(loc,target,lens,focus=None,f=2.8):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.sensor_fit='VERTICAL'; c.sensor_height=36
    o=bpy.data.objects.new('c',c); o.location=loc; bpy.context.collection.objects.link(o); aim(o,target); bpy.context.scene.camera=o
    if focus: c.dof.use_dof=True; c.dof.focus_distance=focus; c.dof.aperture_fstop=f
    return o
# signal: «الجدار يفكّر»، أصفار وآحاد من الجدار تضيء بالسماوي
def studio(wall='0E4F57',lit=1,total=9,nx=-.62,signal=False):
    W=mat('wall',wall,.55); SG=mat('sig',SKY,.4,emit=.85) if signal else W; pick=lambda i,j: SG if (i*5+j*3+i*j)%3==0 else W; T=mat('niche','06242A',.5)
    on=mat('on',SAFFRON,.4,emit=1.15); off=mat('off','14525B',.35,coat=.5)
    # جدار من ألواح: معيّن (٠) وخط (١) بالتناوب، مع فتحة العدّاد
    bpy.ops.mesh.primitive_plane_add(size=14,location=(0,2.2,1.5),rotation=(math.radians(90),0,0)); bpy.context.object.data.materials.append(W)
    step=.30; r=.105
    for i in range(-9,10):
        x=i*step
        if abs(x-nx)<.33: continue
        for j in range(-5,16):
            z=j*step+(.15 if i%2 else 0)
            if (i+j*2)%5==0:
                if (i*7+j)%3!=1: prism('s',stroke(.052,.21),.075,pick(i,j),(x,2.2,z+.05))
            else: prism('d',rhomb(r),.06,pick(i,j),(x,2.2,z))
    # عمود العدّاد = رقم ١
    zc=1.62; hh=.135; H=total*hh+.17
    prism('frame',stroke(.215,H+.12),.10,W,(nx,2.2,zc),.015); prism('back',stroke(.175,H+.055),.012,T,(nx,2.095,zc),0)
    for k in range(total):
        prism('lamp',rhomb(.118),.06,on if k<lit else off,(nx,2.085,zc-(total-1)*hh+k*2*hh),.018,4)
    bpy.ops.mesh.primitive_plane_add(size=14,location=(0,0,-.9)); bpy.context.object.data.materials.append(W)
    aim(area('rake',(2.6,1.35,3.6),(0,0,0),.5,190,'FFE3BF',sy=1.6),(0,2.2,1.5))
    aim(area('fill',(-3.2,-1.5,2.6),(0,0,0),2.4,38,'8FD6DE'),(0,2.2,1.2))
    aim(area('pool',(.5,.2,3.9),(0,0,0),.8,46,'FFF3E0'),(.3,2.2,1.75))
CAMS=dict(A=((0,-3.4,1.45),(0,2.2,1.55),50,2.9,2.0), B=((.35,-2.6,1.6),(-.05,2.2,1.72),74,2.3,1.6), C=((-.1,-4.4,1.35),(0,2.2,1.5),42,4.2,4), D=((1.5,-1.9,1.2),(-.35,2.2,1.65),50,4.6,2.2))
if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('--cam',default='A'); p.add_argument('--lit',type=int,default=1); p.add_argument('--total',type=int,default=9); p.add_argument('--wall',default='0E4F57'); p.add_argument('--signal',action='store_true'); p.add_argument('--out',required=True); p.add_argument('--spp',type=int,default=48); p.add_argument('--scale',type=int,default=100); a=p.parse_args()
    s=setup(spp=a.spp); s.render.resolution_percentage=a.scale; studio(a.wall,a.lit,a.total,signal=a.signal); l,t,f,d,n=CAMS[a.cam]; camera(l,t,f,d,n)
    s.render.filepath=os.path.abspath(a.out); bpy.ops.render.render(write_still=True)
