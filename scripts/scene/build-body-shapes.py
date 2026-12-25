"""Builds public/scene/body-shapes.bin: how fat and muscle move the body of mannequin.glb.

Shapes are MakeHuman targets (CC0). Needs Blender with the MPFB 2.0.18 extension, run after build-face.py:
  blender -b --python scripts/scene/build-body-shapes.py -- <mpfb/data/targets> <app folder>
Also writes src/core/scene/build-growth.ts, how much thicker each place gets.

File: per point 4 shapes (fat up, fat down, muscle up, muscle down) of 3 int16, 1 unit is 0.01 mm,
then 9 bytes with the share of every part. Points are in the order of the two body meshes and the skin of the head.
"""
import bpy, gzip, json, struct, sys
import numpy as np
from importlib import import_module

TARGETS, APP = sys.argv[-2], sys.argv[-1]
P = 'bl_ext.user_default.mpfb.services.'
Human = import_module(P + 'humanservice').HumanService
Target = import_module(P + 'targetservice').TargetService
PARTS = ['shoulders', 'arms', 'hands', 'chest', 'belly', 'hips', 'legs', 'neck', 'face']
SHAPES = ['fatUp', 'fatDown', 'muscleUp', 'muscleDown']

for o in list(bpy.data.objects): bpy.data.objects.remove(o)
body = Human.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=Target.get_default_macro_info_dict())
Target.bake_targets(body)
base = np.array([(v.co.x, v.co.z, -v.co.y) for v in body.data.vertices])

def raw(name):
    out = np.zeros((len(base), 3))
    for line in gzip.open(f'{TARGETS}/{name}.target.gz', 'rt'):
        if line.startswith('#') or not line.strip(): continue
        i, x, y, z = line.split(); out[int(i)] += (float(x) * .1, float(y) * .1, float(z) * .1)
    return out
def macro(name): return (raw(f'macrodetails/universal-male-young-{name}') + raw(f'macrodetails/universal-female-young-{name}')) / 2
def pair(name): return raw(name.replace('#', 'l-')) + raw(name.replace('#', 'r-'))
average = macro('averagemuscle-averageweight')
heavy, slim, strong, weak = [macro(n) - average for n in ('averagemuscle-maxweight', 'averagemuscle-minweight', 'maxmuscle-averageweight', 'minmuscle-averageweight')]
fat_limbs = pair('arms/#upperarm-fat-incr') + pair('arms/#lowerarm-fat-incr') + pair('legs/#upperleg-fat-incr') + pair('legs/#lowerleg-fat-incr')
strong_parts = sum(pair(n) for n in ('arms/#upperarm-muscle-incr', 'arms/#lowerarm-muscle-incr', 'arms/#upperarm-shoulder-muscle-incr', 'legs/#upperleg-muscle-incr', 'legs/#lowerleg-muscle-incr')) + raw('torso/torso-muscle-pectoral-incr') + raw('torso/torso-muscle-dorsi-incr') + raw('stomach/stomach-tone-incr')
thick, thin = pair('hands/#hand-fingers-diameter-incr'), pair('hands/#hand-fingers-diameter-decr')
fat_head = raw('head/head-fat-incr') * .8 + raw('neck/neck-double-incr') * .7 + raw('neck/measure-neck-circ-incr') * .5
shapes = [
    heavy * 2.9 + fat_limbs * .8 + raw('stomach/stomach-pregnant-incr') * .6 + raw('buttocks/buttocks-volume-incr') * .5 + thick * 1.2 + fat_head,
    slim * 2.0 + thin * .9 + raw('head/head-fat-decr') * .7 + raw('neck/measure-neck-circ-decr') * .3,
    strong * 1.6 + strong_parts * 1.35 + thick * .7 + raw('neck/measure-neck-circ-incr') * .8,
    weak * 1.2 + slim * .4 + thin * .5,
]

B = open(APP + '/public/scene/mannequin.glb', 'rb').read(); size = struct.unpack('<I', B[12:16])[0]
G = json.loads(B[20:20 + size]); BIN = B[28 + size:]
TYPES = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}; COUNT = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}
def read(i):
    a = G['accessors'][i]; v = G['bufferViews'][a['bufferView']]; n = COUNT[a['type']]
    return np.frombuffer(BIN, TYPES[a['componentType']], a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
joints = [G['nodes'][j]['name'] for j in G['skins'][0]['joints']]
prims = [p['attributes'] for p in G['meshes'][0]['primitives']]
place = np.concatenate([read(a['POSITION']) for a in prims]).astype(float)
normal = np.concatenate([read(a['NORMAL']) for a in prims]).astype(float)
bone = np.concatenate([read(a['JOINTS_0']) for a in prims]).astype(int)
weight = np.concatenate([read(a['WEIGHTS_0']) for a in prims]).astype(float)
W = np.zeros((len(place), len(joints)))
for c in range(4): np.add.at(W, (np.arange(len(place)), bone[:, c]), weight[:, c])
W /= W.sum(1, keepdims=True)
def w(*names): return sum(W[:, joints.index(n)] for n in names)
def soft(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
near = np.array([np.linalg.norm(base - q, axis=1).argmin() for q in place])
D = [s[near] for s in shapes]

REST = {'shoulder': (.17, 1.3201, .0193), 'elbow': None, 'hip': (.1015, .8656, .005)}
fingers = [n for n in joints if n.split('_')[0] in ('thumb', 'index', 'middle', 'ring', 'pinky')]
side = np.abs(place[:, 0]); x, y, z = side, place[:, 1], place[:, 2]
hands = w('hand_l', 'hand_r', *fingers); lower = w('lowerarm_l', 'lowerarm_r'); upper = w('upperarm_l', 'upperarm_r')
along = np.hypot(x - .17, y - 1.3201); deltoid = 1 - soft(along, .05, .16)
trunk = w('spine_01', 'spine_02', 'spine_03', 'pelvis', 'clavicle_l', 'clavicle_r', 'neck_01')
legs = w('thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r')
hip_leg = 1 - soft(.8656 - y, -.02, .13); out = soft(x, .1, .16) * soft(y, 1.2, 1.28)
high = soft(y, 1.08, 1.2); low = 1 - soft(y, .88 + .0 * z, 1.0); front = soft(z, .03, .09) * soft(y, .8, .87)
belly = (1 - high) * np.maximum(1 - low, front); hips = (1 - high) * (1 - np.maximum(1 - low, front))
mask = np.stack([upper * deltoid + trunk * high * out, lower + upper * (1 - deltoid), hands, trunk * high * (1 - out), trunk * belly + legs * hip_leg * front, trunk * hips + legs * hip_leg * (1 - front), legs * (1 - hip_leg)], 1)
mask /= mask.sum(1, keepdims=True)
throat = soft(y, 1.345, 1.40) * (1 - soft(x, .085, .15))
mask = np.concatenate([mask * (1 - throat)[:, None], throat[:, None], 0 * throat[:, None]], 1)

# The palm has no shape of its own, so it grows along its surface.
D[0] = D[0] + normal * (.0035 * hands)[:, None]; D[2] = D[2] + normal * (.0015 * hands)[:, None]; D[1] = D[1] - normal * (.0012 * hands)[:, None]

# The head is a scan with other points, so it takes the moves of the sculpted head around each of its points.
def smoothed(points, sigma=.011):
    skin = np.nonzero(base[:13380, 1] > 1.3)[0]; out = [np.zeros((len(points), 3)) for _ in shapes]
    for i, q in enumerate(points):
        d = np.linalg.norm(base[skin] - q, axis=1); k = np.argpartition(d, 24)[:24]; g = np.exp(-((d[k] - d[k].min()) / sigma) ** 2); g /= g.sum()
        for o, s in zip(out, shapes): o[i] = g @ s[skin[k]]
    return out
scan = next(p['attributes'] for m in G['meshes'] for p in m['primitives'] if G['materials'][p['material']]['name'] == 'skin')
head = read(scan['POSITION']).astype(float); hx, hy, hz = np.abs(head[:, 0]), head[:, 1], head[:, 2]
def away(center, near, far): return soft(np.linalg.norm(np.stack([hx, hy, hz], 1) - center, axis=1), near, far)
# Lids, lips and nostrils stay on the eyes and the teeth. The inside of the mouth stays too.
still = away((.0288, 1.5594, .1124), .017, .034) * away((0, 1.494, .135), .02, .04) * away((.014, 1.494, .13), .02, .036) * away((.008, 1.522, .14), .008, .024)
still *= 1 - (hz < .118) * (hx < .026) * (hy > 1.468) * (hy < 1.53) * (hz > .03)
nose_up = soft(hy + np.maximum(hz - .075, 0), 1.445, 1.495)
H = [d * (1 - nose_up + nose_up * still)[:, None] for d in smoothed(head)]
head_mask = np.zeros((len(head), len(PARTS))); head_mask[:, 7] = 1 - nose_up; head_mask[:, 8] = nose_up

# The collar moves with the neck under it, by the same smoothed amount, so the two never part.
collar = smoothed(place)
D = [d * (1 - throat)[:, None] + c * throat[:, None] for d, c in zip(D, collar)]
units = np.round(np.stack([np.concatenate([d, h]) for d, h in zip(D, H)], 1) * 1e5).astype('<i2'); shares = np.round(np.concatenate([mask, head_mask]) * 255).astype('u1')
open(APP + '/public/scene/body-shapes.bin', 'wb').write(units.tobytes() + shares.tobytes())

# How much thicker a place gets when a part is at full strength.
def grown(pick, way):
    rows = []
    for k, part in enumerate(PARTS):
        row = [round(float((((d * mask[:, k:k + 1]) * way).sum(1))[pick].mean()), 4) for d in D]
        if max(map(abs, row)) >= .0015: rows.append((part, row))
    return rows
def joint(name):
    i = next(i for i, n in enumerate(G['nodes']) if n.get('name') == name); chain = []
    parent = {c: i for i, n in enumerate(G['nodes']) for c in n.get('children', [])}
    while i is not None: chain.append(i); i = parent.get(i)
    m = np.eye(4)
    for i in reversed(chain):
        n = G['nodes'][i]; q = n.get('rotation', [0, 0, 0, 1]); a, b, c, d = q; t = np.eye(4)
        t[:3, :3] = np.array([[1-2*(b*b+c*c), 2*(a*b-c*d), 2*(a*c+b*d)], [2*(a*b+c*d), 1-2*(a*a+c*c), 2*(b*c-a*d)], [2*(a*c-b*d), 2*(b*c+a*d), 1-2*(a*a+b*b)]]) * np.array(n.get('scale', [1, 1, 1])); t[:3, 3] = n.get('translation', [0, 0, 0]); m = m @ t
    return m[:3, 3]
def limb(a, b, share, reach=.03):
    a, b = joint(a), joint(b); line = b - a; u = line / np.linalg.norm(line); at = a + line * share
    d = place - at; t = d @ u; r = d - t[:, None] * u; dist = np.linalg.norm(r, axis=1)
    pick = (np.abs(t) < reach) & (dist < .13) & (place[:, 0] > .02)
    return grown(pick, r / np.maximum(dist, 1e-6)[:, None])
torso = trunk + legs * hip_leg > .6
def trunk_way(yy, half, axis, sign):
    level = torso & (np.abs(y - yy) < half); v = place[:, 0] if axis == 0 else z
    edge = (v * sign)[level].max(); middle = np.abs(place[:, 0]) < .07 if axis == 2 else True
    pick = level & (v * sign > edge - .03) & middle; way = np.zeros(3); way[axis] = sign
    return grown(pick, way)
table = {}
for name, yy in (('hips', .89), ('waist', 1.04), ('chest', 1.22)):
    table[name + 'Side'] = trunk_way(yy, .06, 0, 1); table[name + 'Front'] = trunk_way(yy, .06, 2, 1); table[name + 'Back'] = trunk_way(yy, .06, 2, -1)
table |= {'shoulder': limb('upperarm_l', 'lowerarm_l', .08), 'elbow': limb('upperarm_l', 'lowerarm_l', .97), 'forearm': limb('lowerarm_l', 'hand_l', .45), 'wrist': limb('lowerarm_l', 'hand_l', .97), 'palm': limb('hand_l', 'middle_01_l', .6), 'fingers': limb('middle_01_l', 'middle_03_l', .6),
          'thighTop': limb('thigh_l', 'calf_l', .2), 'knee': limb('calf_l', 'foot_l', .03), 'ankle': limb('calf_l', 'foot_l', .95)}
# At full strength nothing may look inflated, so the numbers above were set by eye.
lines = ["import type { BuildPart } from './build-parts'", '', '/** Meters at full strength: more fat, less fat, more muscle, less muscle. */', 'type Growth = readonly [part: BuildPart, shapes: readonly [number, number, number, number]]', '',
         '/**', ' * How much thicker the body gets at each place. Measured on the mesh.', ' * Written by scripts/scene/build-body-shapes.py.', ' */', 'export const BUILD_GROWTH = {']
for name, rows in table.items():
    lines.append(f'  {name}: [')
    lines += [f"    ['{p}', [{', '.join(repr(v) for v in r)}]]," for p, r in rows]
    lines.append('  ],')
lines += ['} as const satisfies Record<string, readonly Growth[]>', '', 'export type BuildPlace = keyof typeof BUILD_GROWTH', '']
open(APP + '/src/core/scene/build-growth.ts', 'w').write('\n'.join(lines))
print('points', len(place), 'largest', [round(float(np.linalg.norm(d, axis=1).max()), 3) for d in D], 'head', len(head), [round(float(np.linalg.norm(d, axis=1).max()), 3) for d in H])
