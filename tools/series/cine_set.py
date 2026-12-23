"""الديكور السينمائي لـ«صفر واحد»: جدار الصفر والواحد، أجنحة بخطوط ضوء دافئة، والشعار مضيء خارج التركيز.
python tools/series/cine_set.py A|B|C OUT.png [W H SPP]     A واسعة · B قريبة · C بلا شخص
الناتج خلفية فقط. التركيب على الشخص في cine_comp.py"""
import sys,os,math
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); MY=sys.argv[1:]; sys.argv=sys.argv[:1]
from studio import *
k,out=MY[:2]; Wd,Ht,spp=(list(map(int,MY[2:5]))+[1080,1920,28][len(MY[2:5]):])
s=setup(Wd,Ht,spp); s.cycles.max_bounces=6; bg=s.world.node_tree.nodes['Background']; bg.inputs[0].default_value=hexc('06242A'); bg.inputs[1].default_value=.12
W=mat('w','0E4F57',.5); D=mat('d','0A3940',.38,coat=.35); N=mat('n','06242A',.45,coat=.3); C=mat('c',CHALK,.5)
def plane(sz,loc,rot,m): bpy.ops.mesh.primitive_plane_add(size=sz,location=loc,rotation=[math.radians(r) for r in rot]); bpy.context.object.data.materials.append(m)
plane(30,(0,5.2,1.5),(90,0,0),W); plane(40,(0,0,0),(0,0,0),mat('fl','082E34',.16,coat=.6))
# الجدار الخلفي: أصفار وآحاد بارزة، والضوء يمسحه من الجنب
for i in range(-13,14):
    for j in range(0,16):
        x=i*.36; z=.1+j*.36+(.18 if i%2 else 0)
        if (i+j*2)%5==0: prism('s',stroke(.062,.25),.11,W,(x,5.2,z+.05),.01)
        else: prism('r',rhomb(.125),.09,W,(x,5.2,z),.01)
# أجنحة على شكل الواحد، متدرجة في العمق، وعلى حافة كل جناح خط ضوء رفيع
ST=mat('st','FFC27A',.4,emit=1.9)
F=((1.16,4.5,4.6,.16),(1.13,3.2,4.9,.17),(1.02,1.9,5.2,.17)) if k!='C' else ((1.75,4.3,4.6,.2),(1.85,3.0,4.9,.2),(1.95,1.7,5.2,.2))
for sx in (-1,1):
    for n,(x,y,h,w) in enumerate(F):
        P=[(-w,0),(w,0),(w,h-(.35 if sx>0 else 0)),(-w,h-(0 if sx>0 else .35))]; prism('wing',P,.22,D,(sx*x,y,0),.015,3)
        prism('slit',[(-.011,.0),(.011,.0),(.011,h-.5),(-.011,h-.5)],.02,ST,(sx*(x-w-.02),y-.02,0),0)
        a=area('sl',(sx*(x-w-.05),y+.12,1.7),(0,0,0),.06,(17,6,2)[n],'FFC27A',sy=3.0); a.rotation_euler=(math.radians(90),0,math.radians(180))
# الشعار كلوحة مضيئة: مسارات mark.svg كما هي، المعيّن على خط القاعدة وبينهما مسافة
u=(dict(A=.54,B=.40,C=1.75)[k])/68; ox,oy,oz=(dict(A=(-.50,4.6,2.42),B=(.40,4.6,1.99),C=(0,3.4,0)))[k]
T=lambda Q:[((x-43)*u,(82-y)*u) for x,y in Q]; dp=.07 if k!='C' else .24
prism('zero',T([(28,54),(42,68),(28,82),(14,68)]),dp,mat('gem',SAFFRON,.4,emit=.85 if k!='C' else .3,coat=.3),(ox,oy,oz),.008,3)
prism('one',T([(55,32),(72,15),(72,65),(55,82)]),dp,mat('onm',CHALK,.5,emit=.75 if k!='C' else .05),(ox,oy,oz),.006,3)
aim(area('gl',(ox-.05,oy-.5,oz+.2),(0,0,0),.4,3.5,'FFC27A'),(ox,5.2,oz+.2))
if k=='C': aim(area('ok',(.1,.8,3.6),(0,0,0),.7,60,'FFE6C4',spread=80),(0,3.5,.9))
# مسح جانبي دافئ، وتعبئة باردة خفيفة، ونور علوي ناعم
aim(area('rake',(3.4,4.3,3.9),(0,0,0),.5,430,'FFD9A6',sy=1.4),(-.8,5.2,1.6))
aim(area('cool',(-3.6,3.6,3.2),(0,0,0),1.2,170,'5FC6D2'),(.6,5.2,1.3))
aim(area('top',(0,3.2,5.2),(0,0,0),1.6,120,'FFF3E0'),(0,4.4,0))
cams=dict(A=((0,-3.6,1.42),(0,3.2,1.42),52,4.6,1.5),B=((.32,-2.6,1.50),(-.12,3.2,1.58),74,3.4,1.2),C=((-.25,-4.8,1.25),(0,3.2,1.40),44,8.2,2.8))
camera(*cams[k]); s.render.filepath=os.path.abspath(out); bpy.ops.render.render(write_still=True)
