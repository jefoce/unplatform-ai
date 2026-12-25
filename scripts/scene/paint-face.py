"""Paints the skin, wrinkle, eye and lash textures of the mannequin into public/scene.

Everything is generated. Only the texture layout and landmarks come from ICT-FaceKit (MIT).
Needs numpy and ffmpeg:
  python paint-face.py <ICT-FaceKit folder> <out folder>
"""
import os, subprocess, sys, time
import numpy as np

I = os.path.join(sys.argv[1], 'FaceXModel', '')
OUT = sys.argv[2]; R = 2048; t0 = time.time(); rng = np.random.default_rng(7)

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
def save(a,name,q=2):
    h,w,k=a.shape; ext=name.split('.')[-1]; pf={3:'rgb24',4:'rgba'}[k]
    cmd=['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt',pf,'-s',f'{w}x{h}','-i','-']+(['-q:v',str(q),'-pix_fmt','yuvj444p'] if ext=='jpg' else [])+[OUT+'/'+name]
    subprocess.run(cmd,input=np.clip(a*255+.5,0,255).astype(np.uint8).tobytes(),check=True)
def raster(tile):
    pos=np.zeros((R,R,3),np.float32); hit=np.zeros((R,R),bool)
    for q,m in zip(f,fm):
        if m not in('M_Face','M_BackHead') or int(vt[q[0][1]][0]>1)!=tile: continue
        for i in range(1,len(q)-1):
            tr=[q[0],q[i],q[i+1]]; uv=np.array([[(vt[t][0]-tile)*R,(1-vt[t][1])*R] for _,t in tr]); p=n[[a for a,_ in tr]]
            lo=np.floor(uv.min(0)-1).astype(int).clip(0,R-1); hi=np.ceil(uv.max(0)+1).astype(int).clip(0,R-1)
            x,y=np.meshgrid(np.arange(lo[0],hi[0]+1)+.5,np.arange(lo[1],hi[1]+1)+.5)
            d=(uv[1,1]-uv[2,1])*(uv[0,0]-uv[2,0])+(uv[2,0]-uv[1,0])*(uv[0,1]-uv[2,1])
            if abs(d)<1e-9: continue
            a=((uv[1,1]-uv[2,1])*(x-uv[2,0])+(uv[2,0]-uv[1,0])*(y-uv[2,1]))/d; b=((uv[2,1]-uv[0,1])*(x-uv[2,0])+(uv[0,0]-uv[2,0])*(y-uv[2,1]))/d; g=1-a-b
            k=(a>-.08)&(b>-.08)&(g>-.08); ys,xs=y[k].astype(int),x[k].astype(int)
            pos[ys,xs]=a[k][:,None]*p[0]+b[k][:,None]*p[1]+g[k][:,None]*p[2]; hit[ys,xs]=True
    for _ in range(24): # bleed into the gaps
        for ax,s in((0,1),(0,-1),(1,1),(1,-1)):
            r=np.roll(pos,s,ax); h=np.roll(hit,s,ax); k=h&~hit; pos[k]=r[k]; hit|=k
    return pos,hit
H=rng.random((64,64,64)).astype(np.float32)
def noise(p,s):
    q=p*s+31.7; i=np.floor(q).astype(np.int32); u=(q-i); u=u*u*(3-2*u); o=0
    for dx in(0,1):
        for dy in(0,1):
            for dz in(0,1):
                w=(u[...,0] if dx else 1-u[...,0])*(u[...,1] if dy else 1-u[...,1])*(u[...,2] if dz else 1-u[...,2])
                o=o+w*H[(i[...,0]+dx)&63,(i[...,1]+dy)&63,(i[...,2]+dz)&63]
    return o*2-1
def fbm(p,s,k): return sum(noise(p,s*2**i)*.5**i for i in range(k))
def blob(p,at,r): return np.exp(-(((p-np.array(at,np.float32))/np.array(r,np.float32))**2).sum(-1))
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
LM=[1225,1888,1052,367,1719,1722,2199,1447,966,3661,4390,3927,3924,2608,3272,4088,3443,268,493,1914,2044,1401,3615,4240,4114,2734,2509,978,4527,4942,4857,1140,2075,1147,4269,3360,1507,1542,1537,1528,1518,1511,3742,3751,3756,3721,3725,3732,5708,5695,2081,0,4275,6200,6213,6346,6461,5518,5957,5841,5702,5711,5533,6216,6207,6470,5517,59]
L=n[LM]; v2t={}
for q,m in zip(f,fm):
    if m=='M_Face':
        for a,t in q: v2t[a]=vt[t]
U=np.array([[v2t[i][0]*R,(1-v2t[i][1])*R] for i in LM])
yy,xx=np.mgrid[0:R,0:R].astype(np.float32)+.5
def strokes(img,segs,w,soft=.8):
    for (x0,y0,x1,y1,bend,al) in segs:
        k=14; t=np.linspace(0,1,k); nx,ny=-(y1-y0),(x1-x0); X=x0+(x1-x0)*t+nx*bend*np.sin(np.pi*t); Y=y0+(y1-y0)*t+ny*bend*np.sin(np.pi*t)
        for i in range(k-1):
            a=int(max(0,min(X[i],X[i+1])-3));b=int(min(img.shape[1]-1,max(X[i],X[i+1])+4));c0=int(max(0,min(Y[i],Y[i+1])-3));d=int(min(img.shape[0]-1,max(Y[i],Y[i+1])+4))
            if b<=a or d<=c0: continue
            gx,gy=np.meshgrid(np.arange(a,b)+.5,np.arange(c0,d)+.5); vx,vy=X[i+1]-X[i],Y[i+1]-Y[i]; q=np.clip(((gx-X[i])*vx+(gy-Y[i])*vy)/(vx*vx+vy*vy+1e-6),0,1)
            ds=np.hypot(gx-X[i]-q*vx,gy-Y[i]-q*vy); ww=w*(1-.75*t[i]); v=al*np.clip((ww+soft-ds)/soft,0,1)
            img[c0:d,a:b]=np.maximum(img[c0:d,a:b],v)
col=[];det=[]
def poly(pts):
    ins=np.zeros((R,R),bool); m=len(pts); j=m-1
    for i in range(m):
        xi,yi=pts[i];xj,yj=pts[j]; k=((yi>yy)!=(yj>yy))&(xx<(xj-xi)*(yy-yi)/(yj-yi+1e-9)+xi); ins^=k; j=i
    return ins
def blur(a,r):
    for ax in(0,1):
        cs=np.cumsum(np.concatenate([np.repeat(np.take(a,[0],ax),r+1,ax),a,np.repeat(np.take(a,[-1],ax),r,ax)],ax),ax,dtype=np.float64)
        s=2*r+1; m=a.shape[ax]; a=((np.take(cs,range(s,s+m),ax)-np.take(cs,range(0,m),ax))/s).astype(np.float32)
    return a
def smoothpts(p,k=8):
    p=np.asarray(p); m=len(p); o=[]
    for i in range(m):
        a,b,cc,d=p[(i-1)%m],p[i],p[(i+1)%m],p[(i+2)%m]
        for t in np.linspace(0,1,k,endpoint=False): o.append(.5*((2*b)+(-a+cc)*t+(2*a-5*b+4*cc-d)*t*t+(-a+3*b-3*cc+d)*t**3))
    return np.array(o)
for tile in(0,1):
    P,hit=raster(tile); x,y,z=P[...,0],P[...,1],P[...,2]; ax=np.abs(x); S=np.stack([ax,y,z],-1)
    base=np.array([.795,.632,.553],np.float32)*np.ones((R,R,1),np.float32)
    big=fbm(P,.35,3); mid=fbm(P,1.3,3); fine=fbm(P,6,3)
    red=.55*blob(S,[4.6,-.2,8.8],[2.4,2.1,3])+.75*blob(S,[0,-.6,12.2],[1.5,1.2,1.6])+.5*blob(S,[1.3,-1.2,11],[.9,.8,1.2])+.45*blob(S,[0,-6.6,10.9],[1.8,1.3,1.6])+.55*ss(7.0,8.4,ax)*ss(-3.5,-1,y)*ss(6.5,4.5,y)+.25*blob(S,[2.6,4.9,10],[2.2,1.,2])
    lid=blob(S,[3.2,3.6,10],[2.3,.95,2.2]); bag=blob(S,[2.7,2.35,10.2],[1.7,.6,1.6])
    base*= (1+.030*big+.028*mid+.022*fine)[...,None]
    base+= (red*(.75+.35*mid))[...,None]*np.array([.030,-.075,-.062])+lid[...,None]*np.array([-.045,-.075,-.055])+bag[...,None]*np.array([-.07,-.075,-.035])
    base+= (blob(S,[0,9,10.8],[5,2.4,3])*.5)[...,None]*np.array([.018,.012,-.012])
    # freckles and small marks
    cell=noise(P,5.3)*noise(P+9.1,7.9); fr=ss(.33,.5,cell)*(.15+.6*blob(S,[2.6,.8,10.6],[3.2,1.8,3])); base-=fr[...,None]*np.array([.07,.10,.095])
    # shaved hair: hairline from forehead over the temples to the nape
    hair_y=np.where(z>3.2,9.1-1.15*ss(3.0,6.6,ax)-.055*np.clip(9.6-z,0,9)**1.75,0)+.35*noise(P,.9)
    side=ss(-1.1,2.0,(y-hair_y)+.5*noise(P,6))*ss(2.8,3.6,z)
    nape=ss(-5.6,-3.6,y+.5*noise(P,.8))*(1-ss(2.8,3.6,z))
    earring=np.sqrt(((S-np.array([7.6,1.2,1.6]))**2*np.array([.5,.42,.6])).sum(-1)); mask=np.clip(side+nape,0,1)*ss(1.75,2.5,earring)
    st=noise(P,23)*.65+noise(P+3.3,37)*.6; dots=ss(.02,.42,st); hair=mask*(.12+.34*mask+.42*dots)
    base=base*(1-hair[...,None])+hair[...,None]*np.array([.17,.125,.10])
    beard=ss(-1.6,-3.4,y)*ss(4,7.5,z)*ss(-8.6,-6.8,y)+.6*blob(S,[1.2,-2.3,11.2],[1.9,.55,1.6]); bd=np.clip(beard,0,1)*(.035+.10*ss(.3,.62,st)); base=base*(1-bd[...,None])+bd[...,None]*np.array([.28,.24,.24])
    pore=-ss(.18,.62,noise(P,7.5)*noise(P+5,8.7)*2.2); nose=blob(S,[0,-.2,11.8],[1.7,2.4,2]); cheek=blob(S,[3.4,-.5,9.8],[2.6,2.6,2.6])
    bump=.5+pore*(.09+.16*nose+.10*cheek)+.05*fbm(P,9,3)+.022*mid-.05*mask*dots
    rough=.60-.17*nose-.11*blob(S,[0,8,10.8],[4,2,3])-.05*blob(S,[0,-6.6,10.9],[1.8,1.2,1.6])+.04*fine+.12*mask
    thin=np.clip(ss(7.2,8.6,ax)*ss(-3.5,-1,y)*ss(6.5,4.5,y)+.55*nose*ss(-.2,-1.6,y),0,1)
    if tile==0:
        out=smoothpts(U[48:60]); lip=blur(poly(out).astype(np.float32),9); inner=blur(poly(smoothpts(U[60:68])).astype(np.float32),4)
        # The lips continue inside the mouth, where the texture has its opening.
        ang=np.arctan2(yy-U[62:67:4].mean(0)[1],xx-R/2); stri=np.sin(xx*.62+3*np.sin(yy*.05))*.5+.5; lipn=fbm(P,5,3)
        lc=np.array([.690,.445,.415])*(1+.07*lipn[...,None]-.06*(stri*lip)[...,None]); up=ss(U[62][1]+6,U[62][1]-30,yy)[...,None]; lc=lc*(1-.09*up)
        base=base*(1-.74*lip[...,None])+.74*lip[...,None]*lc; edge=np.abs(np.gradient(lip)[0])+np.abs(np.gradient(lip)[1])
        bump=bump*(1-lip)+lip*(.5+.10*(stri-.5)+.05*lipn); rough=rough*(1-lip)+lip*.40
        # nostrils and lid margins
        brow=np.zeros((R,R),np.float32); segs=[]
        for a,s in((range(17,22),1),(range(22,27),-1)):
            ln=np.array([U[i] for i in a]); ln=ln if s==1 else ln[::-1]  # outer end first
            d=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(ln,axis=0).T))]); d/=d[-1]
            for _ in range(430):
                t=rng.random()**.85; cx=np.interp(t,d,ln[:,0]); cy=np.interp(t,d,ln[:,1])
                th=15*min(1,(t+.10)/.42)*(1-.22*t); v=rng.uniform(-1,1); v=np.sign(v)*abs(v)**1.2
                px,py=cx+rng.normal(0,3),cy+15+v*th; inn=ss(.72,1,t); aa=np.radians(np.interp(t,[0,.35,.75,1],[14,24,48,78])+rng.normal(0,9)-v*16*(1-inn)); ln_=rng.uniform(30,50)*(.7+.3*min(1,t*3))
                segs.append((px,py,px-s*np.cos(aa)*ln_,py-np.sin(aa)*ln_*np.where(t<.3,.35,.8),rng.normal(0,.09)*s,rng.uniform(.3,.72)))
        strokes(brow,segs,1.25,1.1); soft=blur(brow,9); base*=(1-.24*soft)[...,None]; base=base*(1-.9*brow[...,None])+.9*brow[...,None]*np.array([.20,.145,.115]); bump+=.16*brow
        lidline=blur(sum((poly(smoothpts(U[i:i+6])).astype(np.float32) for i in(36,42))),7); base=base*(1-.5*lidline[...,None])+.5*lidline[...,None]*np.array([.62,.36,.33])
    else:
        # mouth and eye sockets sit in the free corners of the second tile
        sock=(y<-1)&(y>-7.5)&(ax<4.2)&(z>0)&(z<11);
        u=(xx/R); v=(yy/R); mouth=(u<.25)&(v<.29); eyes=(u>.72)&(v<.16)
        w=blur(mouth.astype(np.float32),2)[...,None]; base=base*(1-w)+w*np.array([.25,.085,.08])*(1+.06*mid[...,None]); rough=rough*(1-w[...,0])+w[...,0]*.35
        w=blur(eyes.astype(np.float32),2)[...,None]; base=base*(1-w)+w*np.array([.62,.36,.33]); bump=bump*(1-w[...,0])+.5*w[...,0]
    col.append(np.clip(base,0,1)); det.append(np.stack([bump,rough,thin],-1))
save(np.concatenate(col,1),'skin-color.jpg',3); save(np.concatenate(det,1),'skin-detail.jpg',3)
# Wrinkles: forehead, frown and bunny lines, crow's feet with the lower lid.
W=np.zeros((R,R,3),np.float32); P,_=raster(0)
def line(ch,pts,w,al):
    p=np.asarray(pts,float); d=np.concatenate([[0],np.cumsum(np.hypot(*np.diff(p,axis=0).T))]); t=np.linspace(0,d[-1],int(d[-1]/7)+2); X=np.interp(t,d,p[:,0]);Y=np.interp(t,d,p[:,1]); X=np.convolve(np.pad(X,6,'edge'),np.ones(13)/13,'valid');Y=np.convolve(np.pad(Y,6,'edge'),np.ones(13)/13,'valid')
    e=np.minimum(1,np.minimum(t,d[-1]-t)/(d[-1]*.28+1e-6))
    for i in range(len(t)-1):
        a,b,c0,q=int(max(0,min(X[i:i+2])-3*w)),int(min(R,max(X[i:i+2])+3*w+1)),int(max(0,min(Y[i:i+2])-3*w)),int(min(R,max(Y[i:i+2])+3*w+1)); gx,gy=np.meshgrid(np.arange(a,b)+.5,np.arange(c0,q)+.5)
        vx,vy=X[i+1]-X[i],Y[i+1]-Y[i]; k=np.clip(((gx-X[i])*vx+(gy-Y[i])*vy)/(vx*vx+vy*vy+1e-6),0,1); ds=np.hypot(gx-X[i]-k*vx,gy-Y[i]-k*vy); v=al*e[i]*np.exp(-(ds/w)**2); W[c0:q,a:b,ch]=np.maximum(W[c0:q,a:b,ch],v)
by=U[17:27,1].min(); cxm=R/2
for i,(dy,hw,al) in enumerate([(70,330,.75),(125,400,1),(185,420,.95),(243,380,.7),(296,300,.45)]):
    xs=np.linspace(-hw,hw,26); arch=-26*np.cos(xs/hw*np.pi)*.5+13; wob=np.cumsum(rng.normal(0,2.2,26)); wob-=np.linspace(wob[0],wob[-1],26); line(0,np.stack([cxm+xs,by-dy+arch+wob],1),7.5,al)
    for _ in range(3):
        q=rng.uniform(-hw,hw*.6); xs2=np.linspace(q,q+rng.uniform(60,140),8); line(0,np.stack([cxm+xs2,by-dy+rng.uniform(16,34)+rng.normal(0,1.5,8)],1),5,al*.45)
g=U[27];
for s in(-1,1):
    line(1,[(cxm+s*38,g[1]-150),(cxm+s*31,g[1]-95),(cxm+s*36,g[1]-35),(cxm+s*52,g[1]+5)],8,1); line(1,[(cxm+s*72,g[1]-125),(cxm+s*60,g[1]-80),(cxm+s*66,g[1]-45)],6,.5)
    for k in range(4): line(1,[(cxm+s*22,g[1]+30+k*24),(cxm+s*62,g[1]+22+k*26),(cxm+s*100,g[1]+48+k*32)],8,.42-.07*k)
line(1,[(cxm-60,g[1]+12),(cxm,g[1]+20),(cxm+60,g[1]+12)],6,.8)
for o,i,s in((U[36],0,-1),(U[45],0,1)):
    for a,l,al in((-34,105,.8),(-14,130,1),(6,135,1),(26,120,.9),(46,95,.6)):
        r=np.radians(a); st=30; line(2,[(o[0]+s*np.cos(r)*st,o[1]+np.sin(r)*st),(o[0]+s*np.cos(r*1.05)*l*.6,o[1]+np.sin(r*1.05)*l*.6+3),(o[0]+s*np.cos(r*1.2)*l,o[1]+np.sin(r*1.2)*l)],5.5,al)
    ic=U[39] if s==-1 else U[42]
    for k in range(3): line(2,[(ic[0]-s*4,ic[1]+22+k*15),((ic[0]+o[0])/2,max(ic[1],o[1])+44+k*20),(o[0]+s*8,o[1]+26+k*17)],5.5,.75-.18*k)
save(W[::2,::2],'skin-wrinkles.jpg',3)
# Mesh lines: every edge of the scan, drawn into the texture so it bends with the face.
def edges(tile):
    img=np.zeros((R,R),np.float32); seen=set()
    for q,m in zip(f,fm):
        if m not in('M_Face','M_BackHead') or int(vt[q[0][1]][0]>1)!=tile: continue
        for (_,a),(_,b) in zip(q,q[1:]+q[:1]):
            if (min(a,b),max(a,b)) in seen: continue
            seen.add((min(a,b),max(a,b))); x0,y0=(vt[a][0]-tile)*R,(1-vt[a][1])*R; x1,y1=(vt[b][0]-tile)*R,(1-vt[b][1])*R
            lo=[int(max(0,min(p)-2)) for p in((x0,x1),(y0,y1))]; hi=[int(min(R-1,max(p)+3)) for p in((x0,x1),(y0,y1))]
            if hi[0]<=lo[0] or hi[1]<=lo[1]: continue
            gx,gy=np.meshgrid(np.arange(lo[0],hi[0])+.5,np.arange(lo[1],hi[1])+.5); vx,vy=x1-x0,y1-y0
            k=np.clip(((gx-x0)*vx+(gy-y0)*vy)/(vx*vx+vy*vy+1e-6),0,1); d=np.hypot(gx-x0-k*vx,gy-y0-k*vy)
            img[lo[1]:hi[1],lo[0]:hi[0]]=np.maximum(img[lo[1]:hi[1],lo[0]:hi[0]],np.clip(1.7-d,0,1))
    return 1-.72*img
L2=np.concatenate([edges(0),edges(1)],1); L2[:int(R*.29),R:R+int(R*.25)]=1; save(np.repeat(L2[...,None],3,2),'skin-lines.jpg',4)
# Eye
E=1024; y2,x2=np.mgrid[0:E,0:E].astype(np.float32); u=(x2+.5)/E-.5; v=(y2+.5)/E-.5; r=np.hypot(u,v); a=np.arctan2(v,u); Q=np.stack([np.cos(a)*r*40,np.sin(a)*r*40,0*r],-1)
sc=np.array([.86,.835,.805])*(1+.02*fbm(Q,.4,3)[...,None]); sc=sc-(ss(.17,.42,r)[...,None])*np.array([.05,.16,.17])
vein=np.abs(fbm(Q+7,.35,4)); ve=(1-ss(0,.035,vein))*ss(.17,.34,r); sc-=.45*ve[...,None]*np.array([.05,.28,.27])
RI=.142; k=np.clip(r/RI,0,1); A=np.stack([np.cos(a)*9,np.sin(a)*9,k*1.6],-1); fib=fbm(A*1.6,1.2,4); fib2=noise(np.stack([np.cos(a)*30,np.sin(a)*30,k*1.2],-1),1)
ir=np.array([.30,.205,.125])*(1+.55*fib[...,None]+.28*fib2[...,None]); ir=ir*(1-ss(.36,.52,k)[...,None]*.0)+((1-ss(.40,.62,k+.05*fib))*ss(.30,.4,k))[...,None]*np.array([.13,.07,.02]); ir*=(1-.72*ss(.74,1,k))[...,None]; ir*=ss(.31,.36,k)[...,None]
m=ss(RI+.012,RI-.012,r)[...,None]; save(np.clip(sc*(1-m)+ir*m+(1-m)*0,0,1),'eye.jpg',2)
# The same eye in clay: no veins, a grey iris that still shows where it looks.
gs=np.array([.93,.93,.93])*np.ones((E,E,1)); gi=np.array([.40,.40,.40])*(1+.30*fib[...,None]); gi*=(1-.6*ss(.72,1,k))[...,None]; gi=gi*ss(.36,.43,k)[...,None]+.02
save(np.clip(gs*(1-m)+gi*m,0,1),'eye-clay.jpg',2)
# Lashes: many thin tapered hairs from root (v=0) to tip.
A=np.zeros((512,2048),np.float32); segs=[]
for x0 in np.arange(6,2040,21):
    x0+=rng.normal(0,3); c1=round(x0/48)*48; segs.append((x0,2,x0+(c1-x0)*.75+rng.normal(0,7),rng.uniform(330,500),rng.normal(0,.05),1))
strokes(A,segs,2.1,1.6); save(np.concatenate([np.repeat(A[...,None],3,2)],2),'lashes.jpg',3); print('s',time.time()-t0)
