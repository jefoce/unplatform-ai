"""Builds public/scene/mannequin.glb from MakeHuman CC0 data.

Needs Blender with the MPFB 2.0.18 extension and the Faceunits 01 pack:
  blender -b --python scripts/scene/build-mannequin.py -- <work dir>
<work dir>/dl/face/x holds the unzipped pack, <work dir>/char gets the file.
"""
import bpy, bmesh, sys, os, glob, time
from importlib import import_module
S=sys.argv[-1]; t0=time.time()
P='bl_ext.user_default.mpfb.services.'
H=import_module(P+'humanservice').HumanService; T=import_module(P+'targetservice').TargetService
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
info=T.get_default_macro_info_dict(); print('macro',info)
body=H.create_human(mask_helpers=False,detailed_helpers=True,extra_vertex_groups=True,feet_on_ground=True,scale=0.1,macro_detail_dict=info)
T.bake_targets(body)
arm=H.add_builtin_rig(body,'game_engine')
for f in sorted(glob.glob(S+'/dl/face/x/targets/faceunits/*.target')): T.load_target(body,f,weight=0.0,name=os.path.basename(f)[:-7])
names=[g.name for g in body.vertex_groups if g.name.startswith('helper') or g.name in('body',)]
print('groups',names)
gi={g.name:g.index for g in body.vertex_groups}
me=body.data
def verts(*gs):
    ids={gi[g] for g in gs if g in gi}; return {v.index for v in me.vertices if any(e.group in ids and e.weight>0 for e in v.groups)}
V_body={v.index for v in me.vertices if v.index<13380}; V_t=verts('helper-tights'); V_eye=verts('helper-l-eye','helper-r-eye'); V_teeth=verts('helper-upper-teeth','helper-lower-teeth'); V_tongue=verts('helper-tongue'); V_lash=verts('helper-l-eyelashes-1','helper-l-eyelashes-2','helper-r-eyelashes-1','helper-r-eyelashes-2')
from mathutils.kdtree import KDTree
kd=KDTree(len(V_t))
for i in V_t: kd.insert(me.vertices[i].co,i)
kd.balance()
# Skin near a collar or cuff edge stays, so no gap opens between garment and skin.
uses={}
for p in me.polygons:
    if set(p.vertices)<=V_t:
        for e in p.edge_keys: uses[e]=uses.get(e,0)+1
edge={i for e,n in uses.items() if n==1 for i in e}
ke=KDTree(len(edge))
for i in edge: ke.insert(me.vertices[i].co,i)
ke.balance()
covered={i for i in V_body if kd.find(me.vertices[i].co)[2]<0.035 and ke.find(me.vertices[i].co)[2]>0.03}
keep=(V_body)|V_t|V_eye|V_teeth|V_tongue
mats={}
for n,c,r in(('skin',(.72,.5,.4,1),.6),('suit',(.16,.18,.22,1),.8),('eye',(.92,.92,.92,1),.2),('teeth',(.9,.88,.82,1),.4),('tongue',(.6,.25,.25,1),.5),('iris',(.1,.07,.05,1),.2)):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=c; b.inputs['Roughness'].default_value=r; mats[n]=m
me.materials.clear()
for m in mats.values(): me.materials.append(m)
ix={n:i for i,n in enumerate(mats)}
for p in me.polygons:
    v=set(p.vertices); p.use_smooth=True
    p.material_index = ix['suit'] if v<=V_t else ix['eye'] if v<=V_eye else ix['teeth'] if v<=V_teeth else ix['tongue'] if v<=V_tongue else ix['skin']
bm=bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
front=min(me.vertices[i].co.y for i in V_eye)
for f in bm.faces:
    if f.material_index==ix['eye'] and f.calc_center_median().y<front+0.0016: f.material_index=ix['iris']
kill=[f for f in bm.faces if all(v.index in covered for v in f.verts)]
drop=[v for v in bm.verts if v.index not in keep]
ks=set(kill)
drop+=[v for v in bm.verts if v.index in keep and all(f in ks for f in v.link_faces)]
bmesh.ops.delete(bm,geom=drop,context='VERTS')
bm.to_mesh(me); bm.free()
body.name='mannequin'
bones={b.name for b in arm.data.bones}
for g in list(body.vertex_groups):
    if g.name not in bones: body.vertex_groups.remove(g)
nw=sum(1 for v in me.vertices if not v.groups)
print('verts',len(me.vertices),'faces',len(me.polygons),'unweighted',nw,'bones',sorted(bones),'shapekeys',len(me.shape_keys.key_blocks))
while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
print('height',max(v.co.z for v in me.vertices))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=S+'/char/mannequin.glb',export_format='GLB',use_selection=True,export_morph=True,export_morph_normal=False,export_try_sparse_sk=True,export_animations=False,export_skins=True,export_yup=True,export_texcoords=False)
print('SECONDS',time.time()-t0)
