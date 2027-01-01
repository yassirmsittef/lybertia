# Les habitants du Monde (D67) : deux corps humains sculptés (Human Base Meshes 1.4.1, Blender Studio, CC0), mis debout, habillés et
# Après chaque fabrication : node outils/matieres/reparer-poids.mjs (les vêtements qui s'accrochaient à la main, D73).
# coiffés ici même, puis rangés dans un seul fichier léger.
#   blender -b human_base_meshes_bundle.blend -P habitants.py -- <fichier de sortie .bin> [<dossier des photos d'essai>]
# Le fichier : « PAYSCORPS1 », la taille de l'en-tête (uint32), l'en-tête (JSON : les pivots, les yeux, les morceaux), puis les
# sommets (20 octets : position int16 × 3, zone, poids ; normale int8 × 3, ombre ; deux os, quatre masques, bord, 0) et les indices.
# Zones : 0 le haut, 1 la peau, 2 le bas, 3 à 6 les cheveux (courts, longs, chignon, boucles), 7 les chaussures, 8 les yeux, 10 le liseré
# des IA, 11 la jupe de la robe, 12 le manteau, 16 la peau des jambes (sous la robe).
import bpy, bmesh, sys, math, json, struct
import numpy as np
from mathutils import Vector, Matrix, Quaternion, noise
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
args = sys.argv[sys.argv.index('--') + 1:]; sortie = args[0]; photos = args[1] if len(args) > 1 else None
OS = ['bassin', 'torse', 'tete', 'cuisse.G', 'tibia.G', 'pied.G', 'cuisse.D', 'tibia.D', 'pied.D', 'bras.G', 'avant.G', 'main.G', 'bras.D', 'avant.D', 'main.D']
sc = bpy.context.scene
def vl(l):
    l.exclude = False; l.hide_viewport = False
    for c in l.children: vl(c)
vl(bpy.context.view_layer.layer_collection)
def co(me): a = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', a); return a.reshape(-1, 3)
def poser(me, a): me.vertices.foreach_set('co', np.asarray(a, float).ravel()); me.update()
def normales(me): a = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('normal', a); return a.reshape(-1, 3)
def lisser(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def bruit(p, e): return np.array([noise.noise(Vector(q) * e) for q in p])
def actif(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def voisins(me):
    v = [[] for _ in me.vertices]
    for e in me.edges: a, b = e.vertices; v[a].append(b); v[b].append(a)
    return v
def adoucir(me, tours, force=.5, garder=None):
    P = co(me); E = np.zeros(len(me.edges) * 2, int); me.edges.foreach_get('vertices', E); E = E.reshape(-1, 2); n = np.zeros(len(P)); np.add.at(n, E[:, 0], 1); np.add.at(n, E[:, 1], 1); n = np.maximum(n, 1)[:, None]
    f = force if garder is None else (force * (1 - garder))[:, None]
    for _ in range(tours): s = np.zeros_like(P); np.add.at(s, E[:, 0], P[E[:, 1]]); np.add.at(s, E[:, 1], P[E[:, 0]]); P += (s / n - P) * f
    poser(me, P)
def ourler(o, tours=14):   # un bord net : les sommets du bord se rangent le long de leur couture, sans toucher au reste
    b = bmesh.new(); b.from_mesh(o.data); b.verts.ensure_lookup_table(); V = {v.index: [e.other_vert(v).index for e in v.link_edges if e.is_boundary] for v in b.verts if v.is_boundary}; P = co(o.data); b.free()
    for _ in range(tours):
        Q = P.copy()
        for i, l in V.items():
            if len(l) == 2: Q[i] = P[i] * .4 + (P[l[0]] + P[l[1]]) * .3
        P = Q
    poser(o.data, P)
def extraire(source, garder, nom):   # une copie des faces choisies (garder : un booléen par sommet), avec les groupes de sommets
    o = source.copy(); o.data = source.data.copy(); o.name = nom; sc.collection.objects.link(o); b = bmesh.new(); b.from_mesh(o.data); b.verts.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[f for f in b.faces if not all(garder[v.index] for v in f.verts)], context='FACES'); bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS'); b.to_mesh(o.data); b.free(); return o
def bord(me, portee):   # 0 au bord ouvert, 1 à « portee » du bord
    b = bmesh.new(); b.from_mesh(me); k = KDTree(len(b.verts)); n = 0
    for v in b.verts:
        if v.is_boundary: k.insert(v.co, n); n += 1
    k.balance(); r = np.array([min(1, k.find(v.co)[2] / portee) if n else 1 for v in b.verts]); b.free(); return r

def habitant(nom, taille, femme):
    src = bpy.data.objects[nom]; yeux = [bpy.data.objects[f'{nom}.eye.{c}'] for c in 'LR']; corps = src.copy(); corps.data = src.data.copy(); corps.modifiers.clear(); corps.parent = None; sc.collection.objects.link(corps)
    P = np.array([src.matrix_world @ v.co for v in src.data.vertices]); lo, hi = P.min(0), P.max(0); cx = (lo[0] + hi[0]) / 2; e = taille / (hi[2] - lo[2]); P = (P - [cx, 0, lo[2]]) * e; corps.matrix_world = Matrix(); poser(corps.data, P)
    OY = []
    for y in yeux: Q = np.array([y.matrix_world @ v.co for v in y.data.vertices]); Q = (Q - [cx, 0, lo[2]]) * e; OY.append((Q.mean(0), (Q.max(0) - Q.min(0)).max() / 2, Q, y.data))
    # ——— Les articulations : le milieu des membres, lu sur des tranches du corps ———
    def tranche(z, dehors, d=.012):
        s = P[(abs(P[:, 2] - z * taille) < d) & (P[:, 0] > .004)]; x = np.sort(s[:, 0]); g = np.diff(x); k = g.argmax(); c = x[k] + g[k] / 2; q = s[s[:, 0] > c] if dehors else s[s[:, 0] < c]; return np.array([(q[:, 0].min() + q[:, 0].max()) / 2, (q[:, 1].min() + q[:, 1].max()) / 2, z * taille])
    def jambe(z): s = P[(abs(P[:, 2] - z * taille) < .012) & (P[:, 0] > .004)]; return np.array([(s[:, 0].min() + s[:, 0].max()) / 2, (s[:, 1].min() + s[:, 1].max()) / 2, z * taille])
    coude = tranche(.645 if not femme else .64, True); poignet = tranche(.515, True); epaule = np.array([(.112 if not femme else .098) * taille, coude[1] * .3, .812 * taille]); hanche = np.array([.052 * taille, .0, .525 * taille]); genou, cheville = jambe(.275), jambe(.05); genou[1] -= .012
    J = {'epaule': epaule, 'coude': coude, 'poignet': poignet, 'hanche': hanche, 'genou': genou, 'cheville': cheville}; print('INFO', nom, {k: v.round(3).tolist() for k, v in J.items()})
    m = lambda v, s: Vector((v[0] * s, v[1], v[2])); arm = bpy.data.armatures.new('a'); A = bpy.data.objects.new('a', arm); sc.collection.objects.link(A); actif(A); bpy.ops.object.mode_set(mode='EDIT'); eb = arm.edit_bones
    def os_(n, a, b, p=None): x = eb.new(n); x.head = a; x.tail = b; x.parent = eb[p] if p else None
    os_('bassin', (0, .01, .53 * taille), (0, .01, .60 * taille)); os_('torse', (0, .01, .60 * taille), (0, .02, .83 * taille), 'bassin'); os_('tete', (0, .02, .845 * taille), (0, -.01, .99 * taille), 'torse')
    for c, s in (('G', -1), ('D', 1)):
        os_(f'cuisse.{c}', m(hanche, s), m(genou, s), 'bassin'); os_(f'tibia.{c}', m(genou, s), m(cheville, s), f'cuisse.{c}'); os_(f'pied.{c}', m(cheville, s), m(cheville + [.01, -.15, -.05 * taille], s), f'tibia.{c}')
        os_(f'bras.{c}', m(epaule, s), m(coude, s), 'torse'); os_(f'avant.{c}', m(coude, s), m(poignet, s), f'bras.{c}'); os_(f'main.{c}', m(poignet, s), m(poignet + (poignet - coude) * .55, s), f'avant.{c}')
    bpy.ops.object.mode_set(mode='OBJECT'); actif(corps); A.select_set(True); bpy.context.view_layer.objects.active = A; bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    segs = [(np.array(arm.bones[b].head_local), np.array(arm.bones[b].tail_local)) for b in OS]; D = np.stack([np.linalg.norm(P - (a + np.clip(((P - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)[:, None] * (b - a)), axis=1) for a, b in segs], 1); pres_ = D.min(1, keepdims=True); bon = D < pres_ * 2.1 + .03
    for c in 'GD':   # et jamais un bras pour la cuisse, ni l'inverse
        bra, jam = [OS.index(f'{x}.{c}') for x in ('bras', 'avant', 'main')], [OS.index(f'{x}.{c}') for x in ('cuisse', 'tibia', 'pied')] + [0]; dans_bras = D[:, bra].min(1) < D[:, jam].min(1); bon[np.ix_(~dans_bras & (P[:, 2] < .62 * taille), bra)] = False; bon[np.ix_(dans_bras & (P[:, 2] < .62 * taille), jam)] = False
    rang0 = {x.name: x for x in corps.vertex_groups}
    for k, b in enumerate(OS):
        mauvais = np.where(~bon[:, k])[0].tolist()
        if mauvais and b in rang0: rang0[b].remove(mauvais)
    # ——— Debout, les bras le long du corps, les jambes droites ———
    actif(A); bpy.ops.object.mode_set(mode='POSE')
    def viser(n, vers):
        bpy.context.view_layer.update(); b = A.pose.bones[n]; d = (b.tail - b.head).normalized(); q = d.rotation_difference(Vector(vers).normalized()); M = b.matrix.copy(); t = M.translation.copy(); b.matrix = Matrix.Translation(t) @ q.to_matrix().to_4x4() @ Matrix.Translation(-t) @ M; bpy.context.view_layer.update()
    for c, s in (('G', -1), ('D', 1)):
        viser(f'cuisse.{c}', (s * .03, 0, -1)); viser(f'tibia.{c}', (s * .012, .035, -1)); viser(f'pied.{c}', (s * .12, -1, -.36)); viser(f'bras.{c}', (s * (.135 if not femme else .115), .03, -1)); viser(f'avant.{c}', (s * .07, -.13, -1)); viser(f'main.{c}', (s * .0, -.14, -1))
    bpy.ops.object.mode_set(mode='OBJECT'); actif(corps); bpy.ops.object.modifier_apply(modifier=corps.modifiers[0].name); actif(A); bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.armature_apply(); bpy.ops.object.mode_set(mode='OBJECT')
    P = co(corps.data); bas = P[:, 2].min(); P[:, 2] -= bas; poser(corps.data, P); piv = {b.name: np.array(b.head_local) - [0, 0, bas] for b in arm.bones}; fin_main = {c: np.array(arm.bones[f'main.{c}'].tail_local) - [0, 0, bas] for c in 'GD'}
    oy = [(c - [0, 0, bas], r, Q - [0, 0, bas], d) for c, r, Q, d in OY]; corps.parent = None; corps.matrix_world = Matrix()
    g = {x.name: x.index for x in corps.vertex_groups}
    def poids(o):
        W = np.zeros((len(o.data.vertices), 15)); rang = {x.index: OS.index(x.name) for x in o.vertex_groups if x.name in OS}
        for v in o.data.vertices:
            for q in v.groups:
                if q.group in rang: W[v.index, rang[q.group]] += q.weight
        return W / np.maximum(W.sum(1, keepdims=True), 1e-6)
    W = poids(corps); N = normales(corps.data); z = P[:, 2] / taille; ax = abs(P[:, 0]); brasW = W[:, 9:15].sum(1); jambeW = W[:, 3:9].sum(1); piedW = W[:, 5] + W[:, 8]; mainW = W[:, 11] + W[:, 14]; teteW = W[:, 2]
    avant = lambda p: -p[:, 1]
    morceaux = []   # (objet, zone, masques)
    # La taille le long d'un membre (0 à l'articulation haute, 1 en bas), pour couper net une manche ou une jambe de pantalon.
    def le_long(p, a, b): d = b - a; return ((p - a) @ d) / (d @ d)
    c_poi = np.minimum(*[le_long(P, piv[f'avant.{c}'], piv[f'main.{c}']) + (0 if c == 'D' else 0) * 1 + np.where((P[:, 0] > 0) == (c == 'D'), 0, 9) for c in 'GD'])
    # ——— Les vêtements : la peau du corps, écartée, adoucie, plissée ———
    def tissu(nom_, garder, ecart, tours, plis, zone, forme=None, epais=.006):
        o = extraire(corps, garder, nom_); p = co(o.data); n = normales(o.data); e_ = ecart(p) if callable(ecart) else ecart; poser(o.data, p + n * np.asarray(e_).reshape(-1, 1) if np.ndim(e_) else p + n * e_); adoucir(o.data, tours, .5)
        arbre = BVHTree.FromPolygons([Vector(q) for q in P], [tuple(f.vertices) for f in corps.data.polygons]); p = co(o.data)
        if forme is not None: p = forme(p); poser(o.data, p); adoucir(o.data, 3, .4); p = co(o.data)
        for i, q in enumerate(p):   # jamais dans la peau
            h, hn, _, d = arbre.find_nearest(Vector(q)); s = (Vector(q) - h).dot(hn)
            if s < .0065: p[i] = h + hn * .0065
        poser(o.data, p); n = normales(o.data); p += n * plis(p, n).reshape(-1, 1); poser(o.data, p); adoucir(o.data, 1, .25); ourler(o)
        actif(o); s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = epais; s.offset = -1; s.use_rim_only = True; bpy.ops.object.modifier_apply(modifier='s'); morceaux.append((o, zone, None)); return o
    W2 = None
    def plis_haut(p, n):
        zz = p[:, 2] / taille; x = abs(p[:, 0]); bras = x > (.125 if not femme else .105) * taille; a = bruit(p * [1, 1, 3.2], 13) * .0045 + bruit(p * [1.5, 1.5, 1], 22) * .0022; taille_ = np.exp(-((zz - .60) / .05) ** 2); a += taille_ * np.sin(p[:, 2] * 210 + bruit(p, 9) * 5) * .0028; cd = np.exp(-((zz - .625) / .035) ** 2) * bras; a += cd * np.sin(p[:, 2] * 260 + bruit(p, 14) * 4 + p[:, 1] * 40) * .0032; return a
    def plis_bas(p, n):
        zz = p[:, 2] / taille; a = bruit(p * [1.6, 1.6, .8], 12) * .004; g_ = np.exp(-((zz - .28) / .04) ** 2); a += g_ * np.sin(p[:, 2] * 190 + bruit(p, 12) * 5) * .003 * (p[:, 1] > -.01); c_ = np.exp(-((zz - .07) / .035) ** 2); a += c_ * np.sin(p[:, 2] * 230 + p[:, 0] * 30 + bruit(p, 10) * 5) * .004; e_ = np.exp(-((zz - .50) / .03) ** 2); a += e_ * np.sin((p[:, 2] + abs(p[:, 0]) * .9) * 150 + bruit(p, 10) * 3) * .0025; return a
    cou = lambda p: np.where(p[:, 1] < 0, .835 + abs(p[:, 0]) * .12, .852) * taille
    garde_haut = (z > .480) & (P[:, 2] < cou(P)) & (teteW < .55) & ((brasW < .5) | (c_poi < .93)) & ~((jambeW > .5) & (z < .492))
    haut = tissu('haut', garde_haut & ((z > .490) | (brasW > .5)), lambda p: .011 + .010 * np.exp(-((p[:, 2] / taille - .56) / .05) ** 2), 10 if not femme else 8, plis_haut, 0)
    def droit(p):   # une jambe de pantalon : droite sous le genou
        for c, s in (('G', -1), ('D', 1)):
            q = (p[:, 0] * s > 0) & (p[:, 2] < piv[f'cuisse.{c}'][2] * .93); a, b = piv[f'cuisse.{c}'], piv[f'pied.{c}']; t = np.clip((a[2] - p[:, 2]) / (a[2] - b[2]), 0, 1)[:, None]; ce = a + (b - a) * t; d = p - ce; d[:, 2] = 0; r = np.linalg.norm(d, axis=1); mini = (.083 - .010 * t[:, 0] if not femme else .073 - .012 * t[:, 0]) * (taille / 1.78); k = np.maximum(1, mini / np.maximum(r, 1e-4)); k = 1 + (k - 1) * lisser(.25, .75, t[:, 0]); p[q] = (ce + d * k[:, None] + [0, 0, 0])[q] * [1, 1, 0] + p[q] * [0, 0, 1]
        return p
    bas_ = tissu('bas', (z < .612) & (z > .042) & (brasW < .3) & (piedW < .85), .010, 8, plis_bas, 2, droit)
    ic = lambda p: .565 * taille
    def ample(p): q = p[:, 2] < .60 * taille; f = 1 + .34 * lisser(.60, .30, p[:, 2] / taille); c = np.array([0, .005]); r = p.copy(); r[:, :2] = c + (p[:, :2] - c) * f[:, None]; return np.where((q & (abs(p[:, 0]) < .2 * taille))[:, None], r, p)
    # Le manteau : le haut, plus épais, et un pan jusqu'à mi-cuisse, en un seul tube autour des jambes.
    manteau = extraire(corps, garde_haut & (P[:, 2] < cou(P) + .012) & ((z > .572) | (brasW > .5)), 'manteau'); p = co(manteau.data); poser(manteau.data, p + normales(manteau.data) * .026); adoucir(manteau.data, 16, .5); p = co(manteau.data); n = normales(manteau.data); poser(manteau.data, p + n * (plis_haut(p, n) * 1.2).reshape(-1, 1) + n * .004); ourler(manteau)
    def pan(nom_, zone, haut_z, bas_z, rx0, ry0, rx1, ry1, plis, etages=22, tours=72, cy=.0, courbe=1.):
        V, F = [], []
        for k in range(etages + 1):
            t = k / etages; zz = (haut_z + (bas_z - haut_z) * t) * taille; u = t ** courbe
            for i in range(tours): a = i / tours * 2 * math.pi; f = plis(a, t); V.append(((rx0 + (rx1 - rx0) * u) * f * math.cos(a), cy + (ry0 + (ry1 - ry0) * u) * f * math.sin(a), zz + (math.sin(a * 5) * .004 * t)))
        for k in range(etages):
            for i in range(tours): j = (i + 1) % tours; F.append((k * tours + i, (k + 1) * tours + i, (k + 1) * tours + j, k * tours + j))
        me = bpy.data.meshes.new(nom_); me.from_pydata(V, [], F); o = bpy.data.objects.new(nom_, me); sc.collection.objects.link(o); me.update(); actif(o); s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .006; s.offset = -1; s.use_rim_only = True; bpy.ops.object.modifier_apply(modifier='s'); return o
    tail = P[(abs(z - .60) < .012) & (brasW < .4)]; rx, ry = (tail[:, 0].max() - tail[:, 0].min()) / 2, (tail[:, 1].max() - tail[:, 1].min()) / 2; cy = (tail[:, 1].max() + tail[:, 1].min()) / 2; hn = P[(abs(z - .50) < .012) & (brasW < .4)]; hx, hy = (hn[:, 0].max() - hn[:, 0].min()) / 2, (hn[:, 1].max() - hn[:, 1].min()) / 2
    ceinture = pan('pan-manteau-ceinture', 12, .632, .602, rx + .041, ry + .045, rx + .042, ry + .046, lambda a, t: 1 + .004 * math.sin(a * 9), 4, 64, cy, 1.)
    pm = pan('pan-manteau', 12, .622, .36, rx + .032, ry + .036, hx + .055, hy + .065, lambda a, t: 1 + .025 * t * math.sin(a * 6 + 1) + .012 * t * math.sin(a * 11), 16, 64, cy, .8)
    jupe = pan('jupe', 11, .618, .285, rx + .014, ry + .014, hx + .075, hy + .085, lambda a, t: 1 + (.060 * math.sin(a * 11 + .6) + .025 * math.sin(a * 23 + 2)) * t ** 1.2, 24, 132, cy, .72)
    # ——— Les chaussures : le pied, lissé, avec sa semelle ———
    for c, sg in (('G', -1), ('D', 1)):
        q = P[(P[:, 0] * sg > 0) & (z < .075)]; ys = np.linspace(q[:, 1].max(), q[:, 1].min(), 26); dem, hau, mil = [], [], []
        for y in ys: t_ = q[(abs(q[:, 1] - y) < .010) & (q[:, 2] < .055 * taille)]; dem.append((t_[:, 0].max() - t_[:, 0].min()) / 2 if len(t_) > 3 else .02); mil.append((t_[:, 0].max() + t_[:, 0].min()) / 2 if len(t_) > 3 else q[:, 0].mean()); u_ = q[abs(q[:, 1] - y) < .012]; hau.append(u_[:, 2].max() if len(u_) else .03)
        lis = lambda v: np.convolve(np.pad(v, 3, 'edge'), np.ones(7) / 7, 'valid'); dem, hau, mil = lis(dem) + .0075, np.minimum(lis(hau) + .010, .112 * taille / 1.78), lis(mil); V, F = [], []; m_ = 22; n_ = len(ys) + 4
        for k_ in range(n_):
            t = np.clip((k_ - 2) / (len(ys) - 1), 0, 1); fin_ = {0: 0., 1: .72, n_ - 2: .70, n_ - 1: 0.}.get(k_, 1.); y = np.interp(t, np.linspace(0, 1, len(ys)), ys) + {0: .016, 1: .012, n_ - 2: -.013, n_ - 1: -.018}.get(k_, 0); w_, h_, x_ = (np.interp(t, np.linspace(0, 1, len(ys)), v) for v in (dem, hau, mil)); leve = .010 * lisser(.72, 1., np.array(t))
            for i in range(m_):
                g_ = i / m_ * 2 * math.pi; cx_, sz_ = math.cos(g_), math.sin(g_); ex_ = np.sign(cx_) * abs(cx_) ** .62; zz = h_ * (abs(sz_) ** .80) * fin_ if sz_ > 0 else 0.; V.append((x_ + ex_ * w_ * max(fin_, .02) * (1.06 if zz < .022 else 1 - .10 * (zz / h_)), y, max(zz, 0) + (leve if zz > 0 or True else 0)))
        for k_ in range(n_ - 1):
            for i in range(m_): j = (i + 1) % m_; F.append((k_ * m_ + i, k_ * m_ + j, (k_ + 1) * m_ + j, (k_ + 1) * m_ + i) if sg > 0 or True else 0)
        me = bpy.data.meshes.new('chaussure'); me.from_pydata([tuple(map(float, v)) for v in V], [], F); me.update(); o = bpy.data.objects.new('chaussure' + c, me); sc.collection.objects.link(o); actif(o); x = o.modifiers.new('s', 'SUBSURF'); x.levels = 1; bpy.ops.object.modifier_apply(modifier='s'); bb = bmesh.new(); bb.from_mesh(o.data); bmesh.ops.recalc_face_normals(bb, faces=bb.faces); bb.to_mesh(o.data); bb.free(); morceaux.append((o, 7, None))
    # ——— La peau qui se voit : tête, cou, mains ; et les jambes, pour la robe ———
    tete = extraire(corps, (P[:, 2] > cou(P) - .12) & (brasW < .80) & (z > .74), 'tete'); mains = extraire(corps, (c_poi > .58) & (brasW > .5), 'mains'); jambes = extraire(corps, (z < .42) & (z > .03) & (brasW < .3), 'jambes')
    p = co(tete.data); n = normales(tete.data); poser(tete.data, p - n * (.010 * lisser(.012, .045, cou(p) - p[:, 2]))[:, None])   # sous le col, la peau rentre un peu : elle ne dépasse pas de l'encolure
    ce, re = (oy[0][0] + oy[1][0]) / 2, oy[0][1]; ex = abs(oy[0][0][0]); bouche = np.array([0, 0, ce[2] - .0385 * taille]); nez_z = ce[2] - .022 * taille
    def masque_tete(o):
        p = co(o.data); dev = lisser(ce[1] + .045, ce[1] - .005, p[:, 1]); x, h = abs(p[:, 0]), p[:, 2]; M = np.zeros((len(p), 4)); k = taille / 1.78
        lev = np.clip(1.25 - np.sqrt((x / (.0265 * k)) ** 2 + ((h - bouche[2]) / (.0115 * k - .004 * k * np.clip(x / .026, 0, 1) ** 2)) ** 2), 0, .5) * 2; M[:, 0] = np.clip(lev, 0, 1) * dev
        arc = ce[2] + (.0165 + .0035 * np.sin(np.clip((x - ex + .02) / .045, 0, 1) * math.pi)) * k; so = np.clip(1.5 - abs(h - arc) / ((.0042 if not femme else .0031) * k * (1.1 - .55 * np.clip((x - ex) / .026, -1, 1))), 0, 1) * lisser(.009, .014, x) * (1 - lisser(ex + .019 * k, ex + .027 * k, x)); cil = np.clip(1.55 - (np.linalg.norm(p - np.where(p[:, :1] > 0, 1, -1) * [1, 0, 0] * ex - [0, ce[1], ce[2]], axis=1) / re - 1.02) / .10, 0, 1) * .75; M[:, 1] = np.maximum(so, cil * (x > .006)) * dev
        jo = np.exp(-(((x - ex * 1.12) / (.021 * k)) ** 2 + ((h - nez_z) / (.016 * k)) ** 2)); nz = np.exp(-((x / (.013 * k)) ** 2 + ((h - nez_z) / (.012 * k)) ** 2)); ore = lisser(.066 * k, .074 * k, x) * np.exp(-((h - nez_z) / (.03 * k)) ** 2); M[:, 2] = np.clip(jo * .75 + nz * .85 + ore * .8, 0, 1)
        M[:, 3] = 0 if femme else lisser(nez_z - .004, nez_z - .02 * k, h) * lisser(ce[1] + .075 * k, ce[1] + .035 * k, p[:, 1]) * lisser(bouche[2] - .068 * k, bouche[2] - .045 * k, h) * (1 - M[:, 0]); return M
    morceaux.append((tete, 1, masque_tete(tete))); morceaux.append((mains, 1, None)); morceaux.append((jambes, 16, None))
    for (c, r, Q, d), s in zip(oy, 'LR'):
        me = bpy.data.meshes.new('oeil'); me.from_pydata([tuple(q) for q in Q], [], [tuple(f.vertices) for f in d.polygons]); o = bpy.data.objects.new('oeil' + s, me); sc.collection.objects.link(o); actif(o); x = o.modifiers.new('d', 'DECIMATE'); x.ratio = .42; bpy.ops.object.modifier_apply(modifier='d'); p = co(o.data); M = np.zeros((len(p), 4)); M[:, 0] = .5 + (p[:, 0] - c[0]) / (2.2 * r); M[:, 1] = .5 + (p[:, 2] - c[2]) / (2.2 * r); M[:, 2] = p[:, 1] < c[1]; morceaux.append((o, 8, M))
    # ——— Les cheveux ———
    tp = P[(teteW > .5) & (z > .86)]; ht, cr = P[:, 2].max(), np.array([0, (tp[:, 1].min() + tp[:, 1].max()) / 2 + .012, P[:, 2].max() - .095 * taille / 1.78]); k = taille / 1.78
    def ligne(p):   # la hauteur où commence la chevelure, tout autour du crâne
        a = np.arctan2(abs(p[:, 0]), -(p[:, 1] - cr[1])); front = ce[2] + .071 * k; tempe = ce[2] + .022 * k; oreille = ce[2] - .012 * k; nuque = ce[2] - .062 * k; return np.interp(a, [0, .55, .95, 1.35, 1.62, 1.95, 2.5, 3.15], [front + .004, front - .002, tempe + .012, tempe - .012, oreille + .012, oreille - .022, nuque, nuque - .006])
    sur = (P[:, 2] > ligne(P) - .012) & (z > .86) & (teteW > .5); N_ = N
    oreilles = (ax > .070 * k) & (P[:, 2] < ce[2] + .018 * k) & (P[:, 2] > ce[2] - .055 * k) & (P[:, 1] < cr[1] + .014 * k) & (P[:, 1] > cr[1] - .045)
    def calotte(nom_, zone, epais, plis, tours=6):
        sous = BVHTree.FromPolygons([Vector(q) for q in P], [tuple(f.vertices) for f in corps.data.polygons]); o = extraire(corps, sur & ~oreilles, nom_); p = co(o.data); n = normales(o.data); d = p - cr; d /= np.linalg.norm(d, axis=1, keepdims=True); b = lisser(0, .052 if zone == 3 else .032, p[:, 2] - ligne(p) + .012); ep = epais(p, d) * (.12 + .88 * b) + .0015; p = p + (n * .4 + d * .6) * ep[:, None]; poser(o.data, p); adoucir(o.data, tours, .5, 1 - b); p = co(o.data); d = p - cr; d /= np.linalg.norm(d, axis=1, keepdims=True); p += d * (plis(p, d) * b)[:, None]
        for i_, q in enumerate(p):   # jamais sous la peau : on y voyait le crâne
            h, hn, _, _ = sous.find_nearest(Vector(q)); m_ = .0012 + .0035 * float(b[i_]); e_ = (Vector(q) - h).dot(hn)
            if e_ < m_: p[i_] = np.array(h + hn * m_)
        poser(o.data, p); M = np.zeros((len(p), 4)); M[:, 0] = lisser(-.010, .030, p[:, 2] - ligne(p) + .004); morceaux.append((o, zone, M)); return o
    meche = lambda p, d: np.sin(np.arctan2(d[:, 0], -d[:, 1]) * 34 + bruit(p, 30) * 5) * .0022 + bruit(p, 38) * .004
    calotte('courte', 3, lambda p, d: .0028 + .013 * lisser(.25, .95, d[:, 2]) + .005 * lisser(.01, -.06, p[:, 1] - cr[1]) * lisser(.45, .9, d[:, 2]), lambda p, d: meche(p, d) * (.35 + 1.6 * lisser(.3, .9, d[:, 2])))
    calotte('longue', 4, lambda p, d: .014 + .010 * np.clip(d[:, 2], 0, 1), meche); calotte('chignon', 5, lambda p, d: .006 + .004 * np.clip(d[:, 2], 0, 1), lambda p, d: np.sin(np.arctan2(d[:, 0], d[:, 2]) * 40) * .0009)
    calotte('boucles', 6, lambda p, d: .020 + .012 * np.clip(d[:, 2], 0, 1), lambda p, d: bruit(p, 42) * .016 + bruit(p + 3, 80) * .009, 4)
    # Les mèches : des milliers de rubans fins, plantés dans le crâne, couchés dans le sens où poussent les cheveux. De près seulement.
    crane = BVHTree.FromPolygons([Vector(q) for q in P], [tuple(f.vertices) for f in corps.data.polygons]); pl = [tuple(f.vertices) for f in corps.data.polygons if all(sur[v] and not oreilles[v] and P[v, 2] > ligne(P[v:v + 1])[0] for v in f.vertices)]
    aire = np.array([np.linalg.norm(np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]])) for f in pl]); epi = np.array([.012 * k, cr[1] + .045 * k, ht])
    def meches(nom_, zone, n, long, large, gonfle, graine, boucle=0., raide=.5, seg=4):
        g = np.random.default_rng(graine); V, F, T = [], [], []
        for q in g.choice(len(pl), n, p=aire / aire.sum()):
            f = pl[q]; a, b = sorted(g.random(2)); r = P[f[0]] * a + P[f[1]] * (b - a) + P[f[2]] * (1 - b); nn = N_[f[0]] * a + N_[f[1]] * (b - a) + N_[f[2]] * (1 - b); nn /= np.linalg.norm(nn); sens = r - epi; sens[2] *= .6; sens += g.normal(0, .016, 3); sens -= nn * sens.dot(nn); sens /= np.linalg.norm(sens) + 1e-6
            l = long(r, nn) * g.uniform(.72, 1.2); bo = min(1, max(0, (r[2] - ligne(r[None])[0]) / (.03 * k))); l *= .45 + .55 * bo; d = nn * gonfle + sens; d /= np.linalg.norm(d); p = r - nn * .001; w = large * g.uniform(.7, 1.25); base = len(V); ph = g.uniform(0, 6.28)
            for j in range(seg + 1):
                t = j / seg; h, hn, _, _ = crane.find_nearest(Vector(p)); hn = np.array(hn); tr = np.cross(hn, d); tr /= np.linalg.norm(tr) + 1e-6; c = p + (hn * math.sin(ph + t * 9) + tr * math.cos(ph + t * 9)) * boucle * min(1, t * 3); e = w * (1 - .75 * t ** 1.6); V += [tuple(c - tr * e), tuple(c + tr * e)]; T += [t, t]
                if j < seg:
                    s_ = (p - np.array(h)).dot(hn); d = d * raide + (sens - hn * (.30 if s_ > .012 * k else -.05) + np.array([0, 0, -.35])) * (1 - raide); d /= np.linalg.norm(d); p = p + d * l / seg; h2, n2, _, _ = crane.find_nearest(Vector(p)); n2 = np.array(n2); ec = (p - np.array(h2)).dot(n2); p = p + n2 * max(0, .004 - ec)
            F += [(base + j * 2, base + j * 2 + 1, base + j * 2 + 3, base + j * 2 + 2) for j in range(seg)]
        me = bpy.data.meshes.new(nom_); me.from_pydata([tuple(map(float, v)) for v in V], [], F); me.update(); o = bpy.data.objects.new(nom_, me); sc.collection.objects.link(o); M = np.zeros((len(V), 4)); M[:, 0] = 1; M[:, 3] = np.array(T) * .97; morceaux.append((o, zone, M)); return o
    dessus = lambda r: lisser(ce[2] + .02 * k, ht - .02 * k, np.array(r[2]))
    meches('meches-courte', 3, 1500, lambda r, n_: (.016 + .036 * dessus(r)) * k, .0031 * k, .55, 3, seg=3); meches('meches-longue', 4, 760, lambda r, n_: (.10 + .05 * dessus(r)) * k, .0030 * k, .22, 4, seg=5, raide=.6); meches('meches-chignon', 5, 460, lambda r, n_: .022 * k, .0016 * k, .12, 5, raide=.7, seg=3); meches('meches-boucles', 6, 1000, lambda r, n_: (.045 + .02 * dessus(r)) * k, .0026 * k, 1.1, 6, boucle=.0075 * k, raide=.75, seg=5)
    def nappe(nom_, zone, etages, tours, f):   # une nappe de cheveux : f(angle −1…1, descente 0…1) → point
        V = [f(-1 + 2 * i / tours, j / etages) for j in range(etages + 1) for i in range(tours + 1)]; F = [(j * (tours + 1) + i, j * (tours + 1) + i + 1, (j + 1) * (tours + 1) + i + 1, (j + 1) * (tours + 1) + i) for j in range(etages) for i in range(tours)]; me = bpy.data.meshes.new(nom_); me.from_pydata(V, [], F); me.update(); o = bpy.data.objects.new(nom_, me); sc.collection.objects.link(o); M = np.zeros((len(V), 4)); M[:, 0] = [1 if j < etages else 1 for j in range(etages + 1) for i in range(tours + 1)]; M[:, 3] = [j / etages for j in range(etages + 1) for i in range(tours + 1)]; morceaux.append((o, zone, M)); return o
    RA = np.array([.088, .105]) * k; longueur = .33 * k
    for couche in (0, 1):
        def tombe(u, t, couche=couche):
            a = math.pi + u * (1.72 - .12 * couche); s = math.sin(a), -math.cos(a); ec = 1 + .05 * t + .10 * math.sin(t * 2.6) + .035 * math.sin(a * 17 + couche * 2 + t * 2) * (.3 + t) - .06 * couche; h0 = ce[2] + .03 * k - .02 * abs(u) * k; lon = longueur * (1 - .16 * abs(u) ** 2 - .10 * couche + .04 * math.sin(a * 9 + couche)); x, y = s[0] * RA[0] * ec * (1 + .16 * t * abs(u)), cr[1] + -s[1] * RA[1] * -ec
            y = cr[1] - (-math.cos(a)) * -RA[1] * ec if False else cr[1] - math.cos(a) * RA[1] * ec; y += .030 * lisser(.25, 1, np.array(t)) * (1 if math.cos(a) < 0 else -.3); return (x, y, h0 - lon * t)
        nappe(f'nappe{couche}', 4, 18, 72, tombe)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=26, ring_count=18, radius=1); o = bpy.context.object; p = co(o.data); d = p.copy(); r = .043 * k * (1 + .06 * np.sin(np.arctan2(d[:, 0], d[:, 2]) * 7 + d[:, 1] * 6)); p = np.array([0, cr[1] + .115 * k, cr[2] + .045 * k]) + d * r[:, None] * [1.05, .85, 1]; poser(o.data, p); M = np.zeros((len(p), 4)); M[:, 0] = 1; morceaux.append((o, 5, M))
    # Le liseré de lumière des IA : un tour de cou fin.
    V, F = [], []; nc = P[(abs(P[:, 2] - .862 * taille) < .008) & (brasW < .3)]; cc = np.array([0, (nc[:, 1].min() + nc[:, 1].max()) / 2]); rr = np.array([(nc[:, 0].max() - nc[:, 0].min()) / 2, (nc[:, 1].max() - nc[:, 1].min()) / 2]) + .006
    for i in range(48):
        a = i / 48 * 6.28318
        for j in range(6): b = j / 6 * 6.28318; V.append((math.cos(a) * (rr[0] + .0032 * math.cos(b)), cc[1] + math.sin(a) * (rr[1] + .0032 * math.cos(b)), .858 * taille + .012 * math.sin(a) + .0032 * math.sin(b)))
    for i in range(48):
        for j in range(6): F.append((i * 6 + j, ((i + 1) % 48) * 6 + j, ((i + 1) % 48) * 6 + (j + 1) % 6, i * 6 + (j + 1) % 6))
    me = bpy.data.meshes.new('lisere'); me.from_pydata(V, [], F); me.update(); o = bpy.data.objects.new('lisere', me); sc.collection.objects.link(o); morceaux.append((o, 10, None))
    morceaux.append((manteau, 12, None)); morceaux.append((pm, 12, None)); morceaux.append((ceinture, 12, None)); morceaux.append((jupe, 11, None))
    # ——— Ranger ———
    arbre = KDTree(len(P)); [arbre.insert(v, i) for i, v in enumerate(P)]; arbre.balance(); occ = BVHTree.FromPolygons([Vector(q) for q in P], [tuple(f.vertices) for f in corps.data.polygons]); rays = [Vector((math.cos(i * 2.39996) * math.sqrt(1 - h * h), math.sin(i * 2.39996) * math.sqrt(1 - h * h), h)) for i, h in ((i, (i + .5) / 20) for i in range(20))]
    habits = BVHTree.FromPolygons([Vector(v.co) for v in haut.data.vertices], [tuple(f.vertices) for f in haut.data.polygons]); lots = []
    def poids_de(o, zone, p):
        if o.name.startswith(('pan-manteau', 'jupe')):   # un pan suit le bassin, et un peu les cuisses
            w = np.zeros((len(p), 15)); t = lisser(.56, .36, p[:, 2] / taille) * (.62 if zone == 12 else .55); c = lisser(-.07, .07, p[:, 0]); w[:, 0] = 1 - t; w[:, 3] = t * (1 - c); w[:, 6] = t * c; return w
        if zone == 7: w = np.zeros((len(p), 15)); w[:, 5] = p[:, 0] < 0; w[:, 8] = p[:, 0] >= 0; return w
        if zone in (3, 5, 6, 8): w = np.zeros((len(p), 15)); w[:, 2] = 1; return w
        if zone == 4: w = np.zeros((len(p), 15)); t = lisser(.90, .83, p[:, 2] / taille); w[:, 2] = 1 - t * .8; w[:, 1] = t * .8; return w
        if zone == 10: w = np.zeros((len(p), 15)); w[:, 1] = .6; w[:, 2] = .4; return w
        return np.array([W[[i for _, i, _ in arbre.find_n(q, 3)]].mean(0) for q in p])
    def ranger(o, zone, M, ratio):
        x = o.copy(); x.data = o.data.copy(); sc.collection.objects.link(x); ref = co(o.data)
        if ratio < 1: actif(x); d = x.modifiers.new('d', 'DECIMATE'); d.ratio = ratio; bpy.ops.object.modifier_apply(modifier='d')
        actif(x); t = x.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t'); x.data.update(); p, n = co(x.data), normales(x.data); w = poids_de(x, zone, p); i = np.argsort(-w, 1)[:, :2]; a, b = w[np.arange(len(p)), i[:, 0]], w[np.arange(len(p)), i[:, 1]]; a = a / np.maximum(a + b, 1e-6)
        if M is not None and ratio < 1: kd = KDTree(len(ref)); [kd.insert(v, q) for q, v in enumerate(ref)]; kd.balance(); M = M[[kd.find(q)[1] for q in p]]
        ao = np.ones(len(p))
        for q in range(len(p)):
            nn = Vector(n[q]); s, tot = 0., 0.
            if nn.length < .1: continue
            rot = Vector((0, 0, 1)).rotation_difference(nn); dep = Vector(p[q]) + nn * .004
            for r_ in rays:
                dd = rot @ r_; h = occ.ray_cast(dep, dd, .35)[3]
                if h is None and zone in (1, 2, 16, 11): h = habits.ray_cast(dep, dd, .35)[3]
                tot += r_.z; s += r_.z * (1 if h is None else min(1, h / .35) ** .7)
            ao[q] = s / tot
        bo = bord(x.data, .02) if zone in (0, 2, 11, 12) else np.ones(len(p)); F = np.zeros(len(x.data.polygons) * 3, int); x.data.polygons.foreach_get('vertices', F); bpy.data.objects.remove(x); return p, n, zone, i, a, ao, (M if M is not None else np.zeros((len(p), 4))), bo, F
    for niveau, ratio in (('pres', 1.), ('loin', .13)):
        lot = [ranger(o, zo, M, ratio * (.55 if zo in (11, 12) and ratio == 1 and o.name.startswith(('pan', 'jupe')) else 1)) for o, zo, M in morceaux if ratio == 1 or not o.name.startswith('meches')]; lots.append((niveau, lot)); print('INFO', nom, niveau, 'sommets', sum(len(x[0]) for x in lot), 'triangles', sum(len(x[8]) for x in lot) // 3)
    return {'taille': taille, 'pivots': [[round(float(v), 4) for v in (piv[n][0], piv[n][2], -piv[n][1])] for n in OS], 'oeil': [round(float(ex), 4), round(float(ce[2]), 4), round(float(-ce[1]), 4), round(float(re), 4)]}, lots

octets, entete = bytearray(), {'version': 1, 'source': 'Human Base Meshes 1.4.1, Blender Studio, CC0', 'echelle': 2.4, 'pas': 20, 'corps': []}
for nom, taille, femme in (('GEO-body_male_realistic', 1.80, False), ('GEO-body_female_realistic', 1.69, True)):
    info, lots = habitant(nom, taille, femme)
    for niveau, lot in lots:
        base, V, I = 0, bytearray(), []
        for p, n, zone, i, a, ao, M, bo, F in lot:
            q = np.clip(np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1) / 2.4 * 32767, -32767, 32767).round().astype('<i2'); nn = np.clip(np.stack([n[:, 0], n[:, 2], -n[:, 1]], 1) * 127, -127, 127).round().astype('i1'); u = lambda x: np.clip(np.asarray(x) * 255, 0, 255).round().astype('u1')
            r = np.zeros(len(p), dtype=[('p', '<i2', 3), ('z', 'u1'), ('w', 'u1'), ('n', 'i1', 3), ('ao', 'u1'), ('o', 'u1', 2), ('m', 'u1', 4), ('b', 'u1'), ('x', 'u1')]); r['p'], r['z'], r['w'], r['n'], r['ao'], r['o'], r['m'], r['b'] = q, zone, u(a), nn, u(ao), i, u(M), u(bo); V += r.tobytes(); I.append(F + base); base += len(p)
        I = np.concatenate(I).astype('<u2' if base < 65536 else '<u4')
        while len(octets) % 4: octets += b'\0'
        info[niveau] = {'sommets': [len(octets), base], 'indices': [len(octets) + len(V), len(I), I.dtype.itemsize]}; octets += V + I.tobytes()
    entete['corps'].append(info)
tete = json.dumps(entete, separators=(',', ':')).encode(); tete += b' ' * (-(14 + len(tete)) % 4); open(sortie, 'wb').write(b'PAYSCORPS1' + struct.pack('<I', len(tete)) + tete + octets); print('INFO écrit', len(octets) + len(tete) + 14, 'octets')
