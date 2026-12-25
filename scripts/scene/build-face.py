"""Puts the scanned ICT-FaceKit head on the mannequin body and writes public/scene/mannequin.glb.

ICT-FaceKit Light is MIT, (c) 2020 USC Institute for Creative Technologies.
Needs numpy, for example the Python inside Blender:
  python build-face.py <ICT-FaceKit folder> <body.glb from build-mannequin.py> <out.glb>
"""
import json, os, struct, sys
import numpy as np

I = os.path.join(sys.argv[1], 'FaceXModel', '')
SRC, OUT = sys.argv[2], sys.argv[3]

def obj(p,full=False):
    v=[];vt=[];f=[];fm=[];m=''
    for l in open(p):
        if l.startswith('v '): v.append([float(x) for x in l.split()[1:4]])
        elif full and l.startswith('vt '): vt.append([float(x) for x in l.split()[1:3]])
        elif full and l.startswith('usemtl'): m=l.split()[1]
        elif full and l.startswith('f '):
            f.append([tuple(int(y)-1 for y in x.split('/')[:2]) for x in l.split()[1:]]); fm.append(m)
    return np.array(v),np.array(vt),f,fm
n,vt,f,fm=obj(I+'generic_neutral_mesh.obj',True)
names=[x[:-4] for x in sorted(os.listdir(I)) if x.endswith('.obj') and not x.startswith(('identity','generic'))]
D=np.stack([obj(I+x+'.obj')[0]-n for x in names]).astype(np.float32)
c={'fm':fm}
SC=.0093; OFF=np.array([0,1.5594,.1155])-SC*np.array([0,3.6158,8.4411])
def shape(a,b=None): return D[names.index(a)] + (D[names.index(b)] if b else 0)
order=['browDownLeft','browDownRight','browInnerUp','browOuterUpLeft','browOuterUpRight','cheekPuff','cheekSquintLeft','cheekSquintRight','eyeBlinkLeft','eyeBlinkRight','eyeLookDownLeft','eyeLookDownRight','eyeLookInLeft','eyeLookInRight','eyeLookOutLeft','eyeLookOutRight','eyeLookUpLeft','eyeLookUpRight','eyeSquintLeft','eyeSquintRight','eyeWideLeft','eyeWideRight','jawForward','jawLeft','jawOpen','jawRight','mouthClose','mouthDimpleLeft','mouthDimpleRight','mouthFrownLeft','mouthFrownRight','mouthFunnel','mouthLeft','mouthLowerDownLeft','mouthLowerDownRight','mouthPressLeft','mouthPressRight','mouthPucker','mouthRight','mouthRollLower','mouthRollUpper','mouthShrugLower','mouthShrugUpper','mouthSmileLeft','mouthSmileRight','mouthStretchLeft','mouthStretchRight','mouthUpperUpLeft','mouthUpperUpRight','noseSneerLeft','noseSneerRight','tongueOut']
# The tongue is one mesh with the gums: it is what lies away from the teeth.
gi=np.arange(14062,17039); tt=n[17039:21451]
dist=np.array([np.sqrt(((tt-n[a])**2).sum(1).min()) for a in gi])
tw=np.clip((dist-.45)/.6,0,1)*np.clip((2.4-np.abs(n[gi][:,0]))/.5,0,1)*np.clip((n[gi][:,1]+4.6)/.6,0,1)*np.clip((-1.7-n[gi][:,1])/.5,0,1)
# Its edge lies close to the teeth, so the weight spreads from the middle to the sides at the same depth.
gz=n[gi][:,2]; gy=n[gi][:,1]; near=(np.abs(n[gi][:,0])<1.9)&(gy>-4.4)&(dist>.18)
for i in np.nonzero(near&(gz>5))[0]:
    k=(np.abs(gz-gz[i])<.5)&(np.abs(gy-gy[i])<.35)&(tw>.9)
    if k.any(): tw[i]=max(tw[i],.96)
# A tongue that comes out leaves the shade of the mouth, so it keeps more light than the gums.
tongue=np.zeros(len(n)); tongue[gi]=tw*.9
# Some scanned shapes are shy at full strength. Presets and sliders expect a clear pose.
GAIN={'mouthFrown':1.9,'browDown':1.35,'eyeSquint':1.5,'mouthPress':1.3,'eyeLookUp':1.35,'mouthStretch':.9,'noseSneer':.9,'mouthSmile':1.12,'mouthPucker':1.35,'cheekSquint':1.3}
morph=[]
for nm in order:
    if nm=='tongueOut':
        d=np.zeros_like(n); z=n[gi][:,2]; t=np.clip((z-3.)/(z.max()-1.2-3.),0,1)*tw
        ym=(n[gi][:,1]*tw).sum()/tw.sum()
# Over the lower lip, then down in front of it. A flat one would be seen edge-on from the front.
        d[gi,2]=3.9*t**1.2; over=np.maximum(z+d[gi,2]-10.7,0); d[gi,1]=.95*t-.52*over**1.25+(n[gi][:,1]-ym)*.3*t
        d[gi,2]-=.22*over**1.3; d[gi,0]=-n[gi][:,0]*t*(.3-1.15*np.clip(over/2.4,0,1)**2)
    elif nm in('browInnerUp','cheekPuff'): d=shape(nm+'_L',nm+'_R')
    elif nm.endswith('Left') and nm[:-4]+'_L' in names: d=shape(nm[:-4]+'_L')
    elif nm.endswith('Right') and nm[:-5]+'_R' in names: d=shape(nm[:-5]+'_R')
    else: d=shape(nm)
    d=d*GAIN.get(nm.replace('Left','').replace('Right',''),1); d=d*SC; d[np.abs(d).max(1)<4e-5]=0; morph.append(d.astype(np.float32))
P=n*SC+OFF
B=open(SRC,'rb').read(); jl=struct.unpack('<I',B[12:16])[0]; G=json.loads(B[20:20+jl]); BN=B[28+jl:]
CT={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def acc(i):
    a=G['accessors'][i]; v=G['bufferViews'][a['bufferView']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); cc=NC[a['type']]
    return np.frombuffer(BN,CT[a['componentType']],a['count']*cc,o).reshape(-1,cc)
# Neck: every point below the collar edge moves inside the garment.
for p in G['meshes'][0]['primitives']:
    if G['materials'][p['material']]['name']=='suit': suit=acc(p['attributes']['POSITION'])
def polar(q): zc=.012+(q[:,1]-1.44)*.35; return np.arctan2(q[:,0],q[:,2]-zc),np.hypot(q[:,0],q[:,2]-zc),zc
col=suit[(suit[:,1]>1.385)&(np.abs(suit[:,0])<.09)]; ct,cr,_=polar(col); col=col[cr<.095]; ct,cr,_=polar(col)
def ang(a,b): return np.abs((a-b+np.pi)%(2*np.pi)-np.pi)
top=np.array([col[ang(ct,t)<.25][:,1].max() for t in np.linspace(-np.pi,np.pi,73)])
sel=np.nonzero((np.arange(len(n))<11248)&(P[:,1]<1.50))[0]; th,rr,zc=polar(P[sel]); ytop=np.interp(th,np.linspace(-np.pi,np.pi,73),top)
for i,t,r,z0,yt in zip(sel,th,rr,zc,ytop):
    y=P[i,1]; w=np.clip((yt+.016-y)/.016,0,1); w=w*w*(3-2*w)
    if w==0: continue
    d=np.hypot(ang(ct,t)*.05,col[:,1]-min(y,yt)); k=np.argsort(d)[:5]; g=1/(d[k]+.002); lim=(cr[k]*g).sum()/g.sum()-.007
    if r>lim: q=1-w*(1-lim/r); P[i,0]*=q; P[i,2]=z0+(P[i,2]-z0)*q
nb=[set() for _ in range(11248)]
for q in f[:11144]:
    v=[a for a,_ in q]
    for a,b in zip(v,v[1:]+v[:1]): nb[a].add(b); nb[b].add(a)
soft=[i for i in range(11248) if nb[i] and P[i,1]<1.462 and not(P[i,2]>.075 and P[i,1]>1.452)]
for _ in range(14):
    Q=P.copy()
    for i in soft: Q[i]=P[i]*.4+.6*P[list(nb[i])].mean(0)
    P=Q
groups={'skin':('M_Face','M_BackHead'),'gums':('M_GumsTongue',),'teeth':('M_Teeth',),'sclera':('M_ScleraLeft','M_ScleraRight'),'wet':('M_LacrimalFluid',),'occlusion':('M_EyeOcclusion',),'lashes':('M_EyeLashes',)}
N=np.zeros_like(P);
for q in f:
    p=P[[a for a,_ in q]]; nn=np.zeros(3)
    for i in range(1,len(q)-1): nn+=np.cross(p[i]-p[0],p[i+1]-p[0])
    for a,_ in q: N[a]+=nn
N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
bv=[];ac=[];buf=bytearray()
def view(b,target=None):
    while len(buf)%4: buf.append(0)
    v={'buffer':0,'byteOffset':len(buf),'byteLength':len(b)}
    if target: v['target']=target
    buf.extend(b); bv.append(v); return len(bv)-1
def add(a,ty,norm=False,target=34962):
    ct={'float32':5126,'uint16':5123,'uint32':5125,'uint8':5121}[a.dtype.name]
    x={'bufferView':view(a.tobytes(),target),'componentType':ct,'count':len(a),'type':ty}
    if norm: x['normalized']=True
    if ty=='VEC3': x['min']=a.min(0).tolist(); x['max']=a.max(0).tolist()
    ac.append(x); return len(ac)-1
def sparse(d):
    idx=np.nonzero(np.abs(d).max(1)>0)[0]; x={'componentType':5126,'count':len(d),'type':'VEC3','min':d.min(0).tolist(),'max':d.max(0).tolist()}
    if len(idx): x['sparse']={'count':len(idx),'indices':{'bufferView':view(idx.astype(np.uint16).tobytes()),'componentType':5123},'values':{'bufferView':view(d[idx].astype('<f4').tobytes())}}
    ac.append(x); return len(ac)-1
mats=[]
def mat(name,col,rough): mats.append({'name':name,'pbrMetallicRoughness':{'baseColorFactor':col,'roughnessFactor':rough,'metallicFactor':0}}); return len(mats)-1
joints=[G['nodes'][j]['name'] for j in G['skins'][0]['joints']]; J=joints.index
def closed_collar(x):
    # The garment was cut for a wider neck. Its edge leans onto the scanned one, so no tip stands out.
    x=x.copy(); th,r,z0=polar(x); near=np.nonzero((x[:,1]>1.40)&(np.abs(x[:,0])<.1)&(r<.105))[0]
    face=P[:11248][(P[:11248,1]>1.40)&(P[:11248,1]<1.53)]; ft,fr,_=polar(face)
    for i in near:
        yt=np.interp(th[i],np.linspace(-np.pi,np.pi,73),top); w=np.clip((x[i,1]-(yt-.03))/.03,0,1); w=w*w*(3-2*w)
        if w==0: continue
        d=np.hypot(ang(ft,th[i])*.05,face[:,1]-x[i,1]); k=np.argsort(d)[:5]; g=1/(d[k]+.002); want=(fr[k]*g).sum()/g.sum()+.0012
        if want<r[i]: q=1-w*(1-want/r[i]); x[i,0]*=q; x[i,2]=z0[i]+(x[i,2]-z0[i])*q
    return x.astype(np.float32)
prims=[]
for p in G['meshes'][0]['primitives']:
    nm=G['materials'][p['material']]['name']
    if nm not in('skin','suit'): continue
    A=p['attributes']; x=acc(A['POSITION']); idx=acc(p['indices']).reshape(-1,3).astype(int)
    if nm=='suit': x=closed_collar(x)
    if nm=='skin': idx=idx[(x[idx][:,:,1]<1.3).all(1)]
    u,inv=np.unique(idx,return_inverse=True)
    prims.append({'attributes':{'POSITION':add(x[u].copy(),'VEC3'),'NORMAL':add(acc(A['NORMAL'])[u].copy(),'VEC3'),'JOINTS_0':add(acc(A['JOINTS_0'])[u].copy(),'VEC4'),'WEIGHTS_0':add(acc(A['WEIGHTS_0'])[u].copy(),'VEC4',A['WEIGHTS_0'] and acc(A['WEIGHTS_0']).dtype!=np.float32)},'indices':add(inv.reshape(-1).astype(np.uint16),'SCALAR',target=34963),'material':mat('hands' if nm=='skin' else 'suit',[.72,.5,.4,1] if nm=='skin' else [.16,.18,.22,1],.6 if nm=='skin' else .8)})
def jaw_line(q):
    # The jaw hangs lower than the throat behind it, so height counts from a line that rises towards the chin.
    return q[:,1]+np.maximum(q[:,2]-.075,0)
def weights(y):
    h=np.clip((y-1.445)/.05,0,1); h=h*h*(3-2*h); sp=np.clip((1.425-y)/.04,0,1)*.6
    return np.stack([h,(1-h)*(1-sp),(1-h)*sp,0*h],1).astype(np.float32)
def neck_weights(vi):
    # Next to the garment the neck bends exactly as the garment does, so the two never cut into each other. The jaw stays with the head.
    W=np.zeros((len(vi),len(joints)),np.float32); W[:,[J('head'),J('neck_01'),J('spine_03')]]=weights(jaw_line(P[vi]))[:,:3]
    A=next(p['attributes'] for p in G['meshes'][0]['primitives'] if G['materials'][p['material']]['name']=='suit')
    sj=acc(A['JOINTS_0']).astype(int); sw=acc(A['WEIGHTS_0']); sw=sw/sw.sum(1,keepdims=True); near=np.nonzero(suit[:,1]>1.36)[0]
    jaw=jaw_line(P[vi]); th,_,_=polar(P[vi]); yt=np.interp(th,np.linspace(-np.pi,np.pi,73),top)
    for i,(a,y) in enumerate(zip(vi,yt)):
        b=np.clip((y+.035-P[a,1])/.035,0,1); b=b*b*(3-2*b)
        if b==0: continue
        d=np.linalg.norm(suit[near]-P[a],axis=1); k=np.argsort(d)[:4]; b*=np.clip((.026-d[k[0]])/.014,0,1)*np.clip((1.478-jaw[i])/.02,0,1); g=1/(d[k]+.002); g/=g.sum(); own=np.zeros(len(joints),np.float32)
        for q,share in zip(near[k],g): np.add.at(own,sj[q],sw[q]*share)
        W[i]=W[i]*(1-b)+own*b
    best=np.argsort(-W,1)[:,:4]; w4=np.take_along_axis(W,best,1); return best.astype(np.uint8),(w4/w4.sum(1,keepdims=True)).astype(np.float32)
head=[]
for gname,ms in groups.items():
    key={};idx=[]
    for q,fm in zip(f,c['fm']):
        if fm not in ms: continue
        if gname=='skin' and max(P[a][1] for a,_ in q)<1.40: continue
        t=[key.setdefault(vq,len(key)) for vq in q]
        for i in range(1,len(t)-1): idx+= [t[0],t[i],t[i+1]]
    vi=np.array([a for a,_ in key]); uv=vt[[t for _,t in key]].copy()
    if gname=='skin': uv[:,0]=np.where(uv[:,0]>1,(uv[:,0]-1)*.5+.5,uv[:,0]*.5)
    else: uv[:,0]%=1
    if gname!='lashes': uv[:,1]=1-uv[:,1]
    JN,W=np.tile(np.array([[J('head'),J('neck_01'),J('spine_03'),0]],np.uint8),(len(vi),1)),np.tile(np.array([[1,0,0,0]],np.float32),(len(vi),1))
    if gname=='skin': JN,W=neck_weights(vi)
    at={'POSITION':add(P[vi].astype(np.float32),'VEC3'),'NORMAL':add(N[vi].astype(np.float32),'VEC3'),'TEXCOORD_0':add(uv.astype(np.float32),'VEC2'),'JOINTS_0':add(JN,'VEC4'),'WEIGHTS_0':add(W,'VEC4'),'_VID':add(vi.astype(np.uint16).reshape(-1,1),'SCALAR')}
    if gname=='occlusion':
        lid=P[:9409][np.hypot(n[:9409,0].__abs__()-3.2,n[:9409,1]-3.6)<2.4]; dd=np.array([np.sqrt(((lid-P[i])**2).sum(1).min()) for i in vi])
        up=P[vi][:,1]>1.5594; al=np.clip(1-dd/.0042,0,1)**1.5*np.where(up,.62,.38); at['COLOR_0']=add(np.stack([al*0+.10,al*0+.035,al*0+.025,al],1).astype(np.float32),'VEC4')
    if gname in('teeth','gums'):
        dz=np.clip((P[vi][:,2]-.098)/(.128-.098),0,1); sh=.16+.84*dz**1.3; ed=np.clip((np.abs(P[vi][:,0])-.014)/.014,0,1); sh=sh*(1-.45*ed); sh=np.maximum(sh,tongue[vi]*np.clip((P[vi][:,2]-.085)/.03,.35,1)); at['COLOR_0']=add(np.stack([sh,sh*.93,sh*.9,sh*0+1],1).astype(np.float32),'VEC4')
    if gname=='lashes':
        lo=n[vi][:,1]<3.45; ones=np.ones(len(vi)); at['COLOR_0']=add(np.stack([ones,ones,ones,np.where(lo,.2,.88)],1).astype(np.float32),'VEC4')
    head.append({'attributes':at,'indices':add(np.array(idx,np.uint16),'SCALAR',target=34963),'material':mat(gname,[1,1,1,1],.5),'targets':[{'POSITION':sparse(d[vi])} for d in morph]})
    print(gname,len(vi),len(idx)//3,P[vi].min(0).round(3),P[vi].max(0).round(3))
sk=dict(G['skins'][0]); sk['inverseBindMatrices']=add(acc(sk['inverseBindMatrices']).copy().astype(np.float32),'MAT4',target=None)
nodes=G['nodes']; bi=next(i for i,x in enumerate(nodes) if 'mesh' in x); nodes[bi]['name']='body'
nodes.append({'name':'face','mesh':1,'skin':0}); pi=next(i for i,x in enumerate(nodes) if bi in x.get('children',[])); nodes[pi]['children'].append(len(nodes)-1)
while len(buf)%4: buf.append(0)
O={'asset':{'version':'2.0','generator':'unplatform-ai build-face.py'},'scene':0,'scenes':G['scenes'],'nodes':nodes,'skins':[sk],'materials':mats,'meshes':[{'name':'body','primitives':prims},{'name':'face','primitives':head,'extras':{'targetNames':order},'weights':[0]*len(order)}],'accessors':ac,'bufferViews':bv,'buffers':[{'byteLength':len(buf)}]}
j=json.dumps(O,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
open(OUT,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(buf))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
print('bytes',28+len(j)+len(buf))
