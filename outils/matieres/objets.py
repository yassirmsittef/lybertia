# Les objets du Monde (D69) : véhicules et mobilier, entièrement sculptés ici, par le calcul (aucun modèle importé).
#   blender -b --factory-startup -P outils/matieres/objets.py -- <fichier de sortie .bin> [<dossier des photos d'essai>] [<objet>]
# Le fichier : « PAYSOBJET1 », la taille de l'en-tête (uint32), l'en-tête (JSON), puis les sommets (12 octets : position int16 × 3,
# matière, 0 ; normale int8 × 3, ombre) et les indices (uint16, ou uint32 au-delà de 65 535 sommets). L'avant d'un véhicule regarde +z ; sa gauche est +x ; y monte.
import bpy, bmesh, sys, math, json, struct, os
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
A = sys.argv[sys.argv.index('--') + 1:]; SORTIE = A[0]; PHOTOS = A[1] if len(A) > 1 else None; SEUL = A[2] if len(A) > 2 else None
MAT = ['peinture', 'gomme', 'chrome', 'verre', 'phare', 'feu', 'cuir', 'plastique', 'bois', 'blanc', 'sombre', 'moyeu', 'ecran', 'clignotant', 'toile', 'fonte', 'lampe', 'pierre', 'plaque', 'rouge', 'feuille', 'teinte2', 'papier', 'alu', 'oeuvre', 'tapis', 'ecrit', 'feuille-vive']
M = {n: k for k, n in enumerate(MAT)}
COUL = dict(peinture=(.5, .03, .03), gomme=(.02, .02, .02), chrome=(.7, .7, .7), verre=(.1, .15, .18), phare=(1, 1, .9), feu=(.6, 0, 0), cuir=(.18, .1, .06), plastique=(.03, .03, .035), bois=(.35, .18, .08), blanc=(.85, .85, .83), sombre=(.01, .01, .01), moyeu=(.35, .36, .38), ecran=(.02, .05, .1), clignotant=(.9, .4, .05), toile=(.5, .45, .35), fonte=(.08, .09, .09), lampe=(1, .8, .5), pierre=(.5, .48, .44), plaque=(.9, .9, .9), rouge=(.6, .04, .03), feuille=(.1, .3, .05), teinte2=(.1, .2, .35), papier=(.8, .76, .68), alu=(.6, .61, .63), oeuvre=(.3, .4, .6), tapis=(.4, .2, .15), ecrit=(.9, .9, .9)); COUL['feuille-vive'] = (.1, .9, .2)
bpy.ops.wm.read_factory_settings(use_empty=True); SC = bpy.context.scene
for n in MAT:
    m = bpy.data.materials.new(n); m.diffuse_color = (*COUL[n], 1); m.use_nodes = True; b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*COUL[n], 1); b.inputs['Roughness'].default_value = {'peinture': .25, 'chrome': .12, 'verre': .05, 'moyeu': .3, 'alu': .35}.get(n, .6); b.inputs['Metallic'].default_value = 1 if n in ('chrome', 'moyeu', 'alu') else 0
    if n == 'verre': b.inputs['Alpha'].default_value = .35
    if n in ('phare', 'lampe', 'feu'): b.inputs['Emission Color'].default_value = (*COUL[n], 1); b.inputs['Emission Strength'].default_value = .6
# Ici : x (la gauche du véhicule), y (la hauteur), z (l'avant), comme dans le Monde. Blender reçoit (x, −z, y).
V = lambda p: Vector((p[0], -p[2], p[1]))
PIECES = {}; COURANT = [None]
def ranger(o, mesh):
    PIECES.setdefault(mesh, []).append(o); return o
def depuis(nom, verts, faces, mats, lisse=True, mesh=None):
    me = bpy.data.meshes.new(nom); me.from_pydata([V(v) for v in verts], [], faces)
    for n in MAT: me.materials.append(bpy.data.materials[n])
    for k, p in enumerate(me.polygons): p.material_index = M[mats if isinstance(mats, str) else mats[k]]; p.use_smooth = lisse
    o = bpy.data.objects.new(nom, me); SC.collection.objects.link(o); b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    return ranger(o, mesh or COURANT[0])
def actif(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def modif(o, genre, **k):
    m = o.modifiers.new(genre, genre)
    for a, b in k.items(): setattr(m, a, b)
    actif(o); bpy.ops.object.modifier_apply(modifier=m.name); return o
def subdiviser(o, n=2): return modif(o, 'SUBSURF', levels=n, render_levels=n)
def chanfrein(o, l=.01, n=2, angle=35): return modif(o, 'BEVEL', width=l, segments=n, limit_method='ANGLE', angle_limit=math.radians(angle), harden_normals=False)
def rot(ax, d): return Matrix.Rotation(math.radians(d), 3, ax)
def boite(c, t, mat, r=.012, seg=2, tourne=None, mesh=None, incline=None):   # incline : [haut en z, haut en x] décale le dessus
    v = []
    for y in (-.5, .5):
        for x, z in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)):
            p = Vector((x * t[0], y * t[1], z * t[2]))
            if incline and y > 0: p += Vector((incline[1] if len(incline) > 1 else 0, 0, incline[0]))
            v.append(p)
    if tourne is not None: v = [tourne @ p for p in v]
    o = depuis('boite', [p + Vector(c) for p in v], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], mat, mesh=mesh)
    if r: chanfrein(o, min(r, min(t) * .45), seg)
    return o
def coussin(c, t, mat, n=2, tourne=None, mesh=None, pli=.55):
    o = boite(c, t, mat, 0, tourne=tourne, mesh=mesh); me = o.data; b = bmesh.new(); b.from_mesh(me); cr = b.edges.layers.float.get('crease_edge') or b.edges.layers.float.new('crease_edge')
    for e in b.edges: e[cr] = pli
    b.to_mesh(me); b.free(); return subdiviser(o, n)
def tube(pts, r, mat, n=10, boucle=False, mesh=None, lisse=2, rs=None):   # un tube le long de points, courbé en douceur
    P = [Vector(p) for p in pts]
    if lisse and len(P) > 2:
        for _ in range(lisse):
            Q = []
            for i in range(len(P) if boucle else len(P) - 1):
                a, b = P[i], P[(i + 1) % len(P)]; Q += [a * .75 + b * .25, a * .25 + b * .75]
            P = Q if boucle else [P[0]] + Q + [P[-1]]
    v, f = [], []; L = len(P); up = None
    for i, p in enumerate(P):
        d = (P[(i + 1) % L] - P[i - 1] if boucle else P[min(i + 1, L - 1)] - P[max(i - 1, 0)]).normalized()
        if up is None: up = d.orthogonal().normalized()
        up = (up - d * up.dot(d)).normalized(); w = d.cross(up); k = i / max(1, L - 1); ri = r if rs is None else np.interp(k, np.linspace(0, 1, len(rs)), rs)
        v += [p + (up * math.cos(a) + w * math.sin(a)) * ri for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
    for i in range(L if boucle else L - 1):
        for j in range(n): a, b = i * n + j, i * n + (j + 1) % n; c, d = ((i + 1) % L) * n + j, ((i + 1) % L) * n + (j + 1) % n; f.append((a, b, d, c))
    if not boucle: f += [tuple(range(n)), tuple(range((L - 1) * n, L * n))]
    return depuis('tube', v, f, mat, mesh=mesh)
def tour(profil, mat, n=48, axe='x', c=(0, 0, 0), ferme=False, mesh=None, part=1):   # un profil [(rayon, position, matière?)] tourné autour d'un axe
    v, f, mm = [], [], []; K = len(profil); N = n if part == 1 else n + 1
    for i in range(N):
        a = 2 * math.pi * part * i / n
        for p in profil: q = (p[1], p[0] * math.cos(a), p[0] * math.sin(a)) if axe == 'x' else (p[0] * math.cos(a), p[1], p[0] * math.sin(a)) if axe == 'y' else (p[0] * math.cos(a), p[0] * math.sin(a), p[1]); v.append(Vector(q) + Vector(c))
    for i in range(n):
        for j in range(K if ferme else K - 1): a, b = i * K + j, i * K + (j + 1) % K; d, e = ((i + 1) % N) * K + j, ((i + 1) % N) * K + (j + 1) % K; f.append((a, b, e, d)); mm.append(profil[j][2] if len(profil[j]) > 2 else mat)
    return depuis('tour', v, f, mm, mesh=mesh)
def miroir(o):   # la même chose de l'autre côté (x → −x)
    q = o.copy(); q.data = o.data.copy(); SC.collection.objects.link(q); b = bmesh.new(); b.from_mesh(q.data)
    for v in b.verts: v.co.x = -v.co.x
    bmesh.ops.reverse_faces(b, faces=b.faces); b.to_mesh(q.data); b.free()
    for n, l in PIECES.items():
        if o in l: l.append(q); break
    return q
def deux(f, *a, **k): o = f(*a, **k); return o, miroir(o)
def decouper(o, coupes):   # des coupes planes nettes : [(point, normale)] dans les axes du Monde
    b = bmesh.new(); b.from_mesh(o.data)
    for p, n in coupes: bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=V(p), plane_no=V(n), dist=1e-6)
    b.to_mesh(o.data); b.free()
def peindre(o, regle):   # regle(x, y, z, nx, ny, nz, matière) → un nom de matière, ou None
    for p in o.data.polygons:
        c, n = p.center, p.normal; r = regle(c.x, c.z, -c.y, n.x, n.z, -n.y, MAT[p.material_index])
        if r: p.material_index = M[r]
def oter(o, regle):
    b = bmesh.new(); b.from_mesh(o.data); l = [f for f in b.faces if regle(*(lambda c: (c.x, c.z, -c.y))(f.calc_center_median()), MAT[f.material_index])]; bmesh.ops.delete(b, geom=l, context='FACES'); b.to_mesh(o.data); b.free()
def percer(o, outil, sens='DIFFERENCE'):
    m = o.modifiers.new('b', 'BOOLEAN'); m.operation = sens; m.solver = 'EXACT'; m.object = outil; actif(o); bpy.ops.object.modifier_apply(modifier='b')
    for l in PIECES.values():
        if outil in l: l.remove(outil)
    bpy.data.objects.remove(outil); return o
def nappe(stations, mat, cols=None, mesh=None, plis=(), n=3, plis_l=()):   # une cage : chaque station [z, (x, y)…] ; fermée par symétrie ; lissée
    K = len(stations[0]) - 1; v = [(p[0], p[1], s[0]) if len(p) == 2 else (p[0], p[1], s[0] + p[2]) for s in stations for p in s[1:]]; S = len(stations); f, mm = [], []
    for i in range(S - 1):
        for j in range(K - 1): f.append((i * K + j, i * K + j + 1, (i + 1) * K + j + 1, (i + 1) * K + j)); mm.append(cols(i, j) if cols else mat)
    f.append(tuple(range(K))); mm.append(cols(0, -1) if cols else mat); f.append(tuple(range((S - 1) * K, S * K))); mm.append(cols(S - 1, -1) if cols else mat)
    me = bpy.data.meshes.new('nappe'); me.from_pydata([V(p) for p in v], [], f)
    for q in MAT: me.materials.append(bpy.data.materials[q])
    for k, p in enumerate(me.polygons): p.material_index = M[mm[k]]; p.use_smooth = True
    o = bpy.data.objects.new('nappe', me); SC.collection.objects.link(o); ranger(o, mesh or COURANT[0])
    b = bmesh.new(); b.from_mesh(me); cr = b.edges.layers.float.get('crease_edge') or b.edges.layers.float.new('crease_edge'); b.verts.ensure_lookup_table()
    for e in b.edges:
        p, q = sorted(x.index for x in e.verts); jp, jq, ip, iq = p % K, q % K, p // K, q // K
        for j, fo in plis:
            if jp == jq == j: e[cr] = fo
        for i, fo in plis_l:
            if ip == iq == i: e[cr] = fo
    g = bmesh.ops.mirror(b, geom=b.verts[:] + b.edges[:] + b.faces[:], axis='X', merge_dist=1e-4); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-4)
    d = [x for x in b.faces if all(abs(y.co.x) < 1e-4 for y in x.verts)]; bmesh.ops.delete(b, geom=d, context='FACES'); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    return subdiviser(o, n) if n else o
FICHES = {}

# ——— La voiture : une compacte électrique de 4,25 m ———
def roue_auto():
    COURANT[0] = 'roue'; R = .335; L = .108
    p = [(.235, -L + .012), (.262, -L), (.30, -L - .006), (R - .022, -L + .004), (R - .004, -L + .022), (R, -L + .042)]
    for g in (-.048, -.016, .016, .048): p += [(R, g - .0105), (R - .009, g - .0085), (R - .009, g + .0085), (R, g + .0105)]
    p = p[:6] + sorted(p[6:], key=lambda q: q[1]) + [(a, -b) for a, b in reversed(p[:6])]
    tour(p, 'gomme', 64)
    for k in range(54):   # les lamelles de l'épaule
        for s in (-1, 1): a = 2 * math.pi * k / 54; boite((s * .078, math.cos(a) * (R - .001), math.sin(a) * (R - .001)), (.034, .006, .019), 'gomme', 0, tourne=rot('X', math.degrees(a)))
    tour([(.236, -.10), (.243, -.10), (.243, -.092), (.222, -.085), (.205, .0), (.222, .088), (.243, .094), (.243, .101), (.234, .101), (.228, .094), (.214, .082), (.205, .06)], 'moyeu', 64)   # la jante, côté ville en +x
    for k in range(5):
        a = 2 * math.pi * k / 5
        for s in (-1, 1):
            b = a + s * .16; e = a + s * .25; q = lambda r, t, x: (x, math.cos(t) * r, math.sin(t) * r)
            o = depuis('rayon', [q(.045, a + s * .02, .078), q(.045, a + s * .42, .078), q(.222, e - .055, .090), q(.222, e + .055, .090), q(.045, a + s * .02, .045), q(.045, a + s * .42, .045), q(.222, e - .04, .055), q(.222, e + .04, .055)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 2, 6, 4), (1, 5, 7, 3), (0, 4, 5, 1), (2, 3, 7, 6)], 'moyeu'); chanfrein(o, .004, 2, 20)
    tour([(0, .086), (.026, .086), (.031, .081), (.034, .07)], 'plastique', 32); tour([(.034, .078), (.062, .076), (.068, .05), (.06, .03)], 'moyeu', 40)
    for k in range(5): a = 2 * math.pi * (k + .5) / 5; tour([(0, .084), (.006, .084), (.007, .076)], 'chrome', 10, c=(0, math.cos(a) * .049, math.sin(a) * .049))
    tour([(.05, .03), (.15, .03), (.155, .026), (.155, .012), (.05, .012)], 'alu', 48); boite((.02, .11, .075), (.05, .10, .06), 'rouge', .012); tour([(.2, -.02), (0, -.02)], 'sombre', 32)
def voiture():
    roue_auto(); COURANT[0] = 'voiture'
    # Chaque station : le bas, le flanc, l'épaule, la vitre, le toit (la moitié gauche ; l'autre est son reflet).
    def st(z, w, bas, ep, v, top, t5=.955, fl=.50):   # v : [(x, y) bas de vitre, (x, y) haut de vitre, (x, y) toit]
        return [z, (0, bas), (w * .80, bas), (w * .955, bas + .07), (w * .995, fl), (w, fl + .14), (w * .985, ep - .05), (w * t5, ep), *v, (0, top)]
    S = [st(2.10, .60, .30, .60, [(.50, .635), (.36, .65), (.18, .655)], .657, .95, .44),
         st(2.06, .74, .24, .66, [(.60, .70), (.42, .715), (.2, .722)], .724, .95, .46),
         st(1.84, .845, .205, .735, [(.71, .785), (.5, .805), (.24, .815)], .818, .94),
         st(1.30, .893, .20, .835, [(.74, .892), (.52, .918), (.25, .930)], .934, .955),
         st(.98, .893, .20, .878, [(.755, .930), (.54, .966), (.26, .982)], .987, .955),
         st(.80, .893, .20, .895, [(.778, .955), (.60, 1.005), (.30, 1.030)], 1.036, .955),
         st(.30, .893, .20, .915, [(.812, .965), (.665, 1.30), (.36, 1.378)], 1.392, .955),
         st(-.10, .893, .20, .925, [(.818, .972), (.655, 1.395), (.38, 1.455)], 1.472, .955),
         st(-.62, .895, .20, .940, [(.820, .985), (.650, 1.395), (.38, 1.452)], 1.468, .955),
         st(-1.12, .898, .20, .965, [(.812, 1.010), (.640, 1.345), (.37, 1.402)], 1.418, .95),
         st(-1.52, .893, .21, .985, [(.785, 1.025), (.620, 1.270), (.36, 1.322)], 1.336, .945),
         st(-1.86, .868, .24, .985, [(.765, 1.015), (.64, 1.045), (.37, 1.075)], 1.085, .94),
         st(-2.06, .80, .29, .93, [(.69, .965), (.57, .978), (.32, .99)], .995, .94, .52),
         st(-2.12, .70, .34, .84, [(.58, .86), (.48, .868), (.28, .873)], .875, .95, .56)]
    o = nappe(S, 'peinture', plis=[(1, .5), (6, .22)], n=3)
    for z in (1.30, -1.28):   # les passages de roue
        for s in (-1, 1):
            c = tour([(0, 0), (.385, 0), (.385, .36), (0, .36)], 'sombre', 56, c=(s * .62 if s > 0 else -.98, .335, z)); percer(o, c)
    peindre(o, lambda x, y, z, nx, ny, nz, m: 'sombre' if m == 'sombre' or y < .215 else None)
    # Des coupes nettes, puis la matière de chaque morceau.
    lim = [((0, y, 0), (0, 1, 0)) for y in (.265, .30, .36, .455, .515, .565, .66, .72)] + [((s * x, 0, 0), (1, 0, 0)) for s in (-1, 1) for x in (.26, .47, .52, .60)] + [((0, 0, z), (0, 0, 1)) for z in (2.0, 1.72, -1.88, -1.99)]
    # les vitres : chaque bord est un plan (un point, une normale) ; on coupe, puis on peint du bon côté du même plan.
    PL = dict(bas=((0, .985, 0), (0, 1, 0)), haut1=((0, 1.36, -.1), (0, 1, .03)), haut2=((0, 1.335, -.9), (0, 1, -.13)), rupture=((0, 0, -.9), (0, 0, 1)), avantV=((0, 1.02, .44), (0, .86, .51)), arriereV=((0, 1.02, -1.34), (0, .55, -1)), m1=((0, 0, -.40), (0, 0, 1)), m2=((0, 0, -.47), (0, 0, 1)),
              pbBas=((0, 1.05, .74), (0, -.45, .9)), pbHaut=((0, 1.40, 0), (0, 1, 0)), luBas=((0, 1.085, 0), (0, 1, 0)), luHaut=((0, 1.30, 0), (0, 1, 0)), luZ=((0, 0, -1.40), (0, 0, 1)), avZ=((0, 0, -.12), (0, 0, 1)))
    lim += list(PL.values()) + [((s * q, 1.2, 0), (s, .42, 0)) for s in (-1, 1) for q in (.565, .60)]
    d = lambda n, y, z: sum(a * b for a, b in zip((PL[n][1][1], PL[n][1][2]), (y - PL[n][0][1], z - PL[n][0][2])))
    decouper(o, lim)
    def mat(x, y, z, nx, ny, nz, m):
        a = abs(x)
        if m != 'peinture': return None
        pli = a + .42 * (y - 1.2); e = 1e-4
        if y > .985 and pli > .60 and z < .75 and z > -1.75:
            if d('avantV', y, z) < e and d('arriereV', y, z) < e and (d('haut1', y, z) if z > -.9 else d('haut2', y, z)) < e: return 'sombre' if -.47 < z < -.40 else 'verre'
        if pli < .565 and z > -.12 and d('pbBas', y, z) < e and .985 < y < 1.40: return 'verre'
        if pli < .565 and z < -1.40 and 1.085 < y < 1.30: return 'verre'
        if .565 < pli < .60 and ((z > -.12 and d('pbBas', y, z) < e and .985 < y < 1.40) or (z < -1.40 and 1.085 < y < 1.30)): return 'sombre'
        if z > 1.72 and y < .30: return 'plastique'
        if z > 1.9 and .30 < y < .36 and a < .60 and nz > .3: return 'plastique'
        if z > 2.0 and .36 < y < .455 and a < .47 and nz > .5: return 'sombre'
        if y < .265: return 'plastique'
        if z < -1.99 and y < .455 and nz < -.2: return 'plastique'
        return None
    peindre(o, mat)
    # Les feux : des pièces à elles, posées sur la carrosserie.
    arbre = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get())
    def poser(pts, mat, sens, recul=.006, n=10, m=3):   # un quadrilatère (x, y) projeté sur la caisse le long de z
        g = []
        for i in range(n + 1):
            for j in range(m + 1):
                u, w = i / n, j / m; p = (Vector(pts[0]) * (1 - u) + Vector(pts[1]) * u) * (1 - w) + (Vector(pts[3]) * (1 - u) + Vector(pts[2]) * u) * w
                h = arbre.ray_cast(V((p.x, p.y, sens * 3)), V((0, 0, -sens))); q = h[0]; nn = h[1]; g.append((q.x + nn.x * recul, q.z + nn.z * recul, -q.y - nn.y * recul))
        f = [(i * (m + 1) + j, i * (m + 1) + j + 1, (i + 1) * (m + 1) + j + 1, (i + 1) * (m + 1) + j) for i in range(n) for j in range(m)]; return depuis('feu', g, f, mat)
    for s in (1,):
        for pts, mm, sens, r in (([(.40, .585), (.765, .605), (.755, .672), (.43, .640)], 'sombre', 1, .003), ([(.42, .592), (.75, .610), (.747, .622), (.42, .604)], 'phare', 1, .008), ([(.52, .614), (.60, .618), (.605, .645), (.53, .638)], 'phare', 1, .007), ([(.63, .620), (.71, .624), (.712, .655), (.64, .649)], 'phare', 1, .007),
                                 ([(.40, .80), (.80, .775), (.775, .865), (.42, .872)], 'sombre', -1, .003), ([(.0, .862), (.77, .852), (.765, .866), (.0, .876)], 'feu', -1, .008), ([(.46, .805), (.785, .785), (.782, .800), (.46, .820)], 'feu', -1, .008), ([(.46, .828), (.60, .822), (.60, .845), (.47, .850)], 'clignotant', -1, .007)): deux(poser, pts, mm, sens, r)
    poser([(-.26, .48), (.26, .48), (.26, .59), (-.26, .59)], 'plaque', -1, .010, 6, 2); poser([(-.06, .60), (.06, .60), (.06, .625), (-.06, .625)], 'chrome', 1, .008, 6, 2); poser([(-.45, .37), (.45, .37), (.45, .376), (-.45, .376)], 'chrome', 1, .006, 16, 1); poser([(-.45, .41), (.45, .41), (.45, .416), (-.45, .416)], 'chrome', 1, .006, 16, 1)
    # Le verre à part. L'envers de la tôle (la doublure) est peint en noir par le nuanceur.
    verre = o.copy(); verre.data = o.data.copy(); SC.collection.objects.link(verre); ranger(verre, 'voiture'); oter(verre, lambda x, y, z, m: m != 'verre'); oter(o, lambda x, y, z, m: m == 'verre')
    # L'intérieur : plancher, sièges, tableau de bord, volant.
    boite((0, .30, -.25), (1.5, .05, 2.5), 'sombre', .01); boite((0, .80, .62), (1.5, .16, .36), 'plastique', .06, 4, incline=(.04,)); boite((0, .905, .50), (.36, .15, .018), 'ecran', .008, tourne=rot('X', 12)); boite((0, .52, .02), (.22, .22, .95), 'plastique', .04, 3)
    for z, w in ((-.22, .50), (-1.02, .62)):
        for x in (.37, -.37): coussin((x, .50, z + .10), (w, .17, .54), 'cuir', 2); coussin((x, .82, z - .20), (w, .62, .15), 'cuir', 2, tourne=rot('X', -14)); coussin((x, 1.17, z - .295), (.25, .17, .10), 'cuir', 2, tourne=rot('X', -10))
    R = rot('X', -24); c = Vector((.37, .90, .36)); tube([c + R @ Vector((math.cos(a) * .182, math.sin(a) * .182, 0)) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)], .0155, 'cuir', 10, True, lisse=0)
    boite(c, (.12, .09, .035), 'plastique', .02, 3, tourne=R)
    for a in (0, 180, 270): d = R @ Vector((math.cos(math.radians(a)) * .1, math.sin(math.radians(a)) * .1, 0)); boite(c + d, (.17 if a != 270 else .05, .03 if a != 270 else .17, .014), 'plastique', .006, tourne=R)
    tube([c, c + Vector((0, -.08, .28))], .022, 'plastique', 10, lisse=0)
    # Rétroviseurs, poignées, essuie-glaces, antenne, bas de caisse, plaque, doublure des roues.
    def retro(): q = coussin((.985, 1.035, .50), (.185, .125, .115), 'peinture', 2, pli=.35); boite((.985, 1.033, .443), (.145, .088, .012), 'chrome', .012, 3); boite((.885, .99, .50), (.10, .03, .05), 'plastique', .01); return q
    for f in (retro,):
        av = len(PIECES['voiture']); f(); [miroir(x) for x in PIECES['voiture'][av:]]
    for z, y in ((-.30, .80), (-1.10, .825)): deux(boite, (.893, y, z), (.028, .028, .19), 'peinture', .012, 3)
    for x in (.16, -.42): tube([(x, 1.032, .80), (x + .25, 1.045, .765), (x + .48, 1.05, .745)], .006, 'plastique', 6)
    h = arbre.ray_cast(V((0, 3, -1.12)), V((0, -1, 0)))[0]; boite((0, h.z + .018, -1.12), (.035, .05, .13), 'peinture', .014, 3, incline=(-.04,))
    for z in (1.30, -1.28): deux(tour, [(.383, .64), (.383, .872)], 'plastique', 40, c=(0, .335, z)); deux(tour, [(0, .64), (.385, .64)], 'sombre', 40, c=(0, .335, z))
    FICHES['voiture'] = {'pieces': [['voiture', None]], 'roues': [[.765, .335, 1.30, 1, 1], [-.765, .335, 1.30, -1, 1], [.765, .335, -1.28, 1, 0], [-.765, .335, -1.28, -1, 0]], 'roue': 'roue', 'siege': [.37, -.20]}

# ——— Le vélo : un vrai cadre, trente-deux rayons, une chaîne ———
def velo():
    COURANT[0] = 'roue-velo'; R = .345
    tour([(R - .030 + .0165 * math.cos(a) + .0135, .0165 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)], 'gomme', 72, ferme=True); tour([(R - .031, -.0105), (R - .031, .0105), (R - .045, .012), (R - .058, .0), (R - .045, -.012)], 'alu', 72, ferme=True)
    tour([(0, -.05), (.012, -.05), (.012, -.034), (.028, -.032), (.028, -.028), (.014, -.026), (.014, .026), (.028, .028), (.028, .032), (.012, .034), (.012, .05), (0, .05)], 'chrome', 20)
    for k in range(32): a = 2 * math.pi * k / 32; s = 1 if k % 2 else -1; b = a + (.42 if k % 4 < 2 else -.42); tube([(s * .030, math.cos(b) * .026, math.sin(b) * .026), (s * .002, math.cos(a) * (R - .045), math.sin(a) * (R - .045))], .00115, 'chrome', 4, lisse=0)
    COURANT[0] = 'pedalier'
    tour([(.062, .0), (.094, .0), (.096, .003), (.062, .003)], 'chrome', 44, ferme=True, c=(.040, 0, 0))
    for k in range(44): a = 2 * math.pi * k / 44; boite((.0415, math.cos(a) * .097, math.sin(a) * .097), (.003, .007, .006), 'chrome', 0, tourne=rot('X', math.degrees(a)))
    for k in range(5): a = 2 * math.pi * k / 5; boite((.044, math.cos(a) * .04, math.sin(a) * .04), (.005, .07, .014), 'alu', .003, tourne=rot('X', math.degrees(a)))
    tube([(-.062, 0, 0), (.062, 0, 0)], .013, 'chrome', 14, lisse=0)
    for s in (1, -1): boite((s * .066, s * .085, 0), (.014, .19, .026), 'alu', .006, 3); tube([(s * .072, s * .17, 0), (s * .16, s * .17, 0)], .0055, 'chrome', 8, lisse=0); boite((s * .125, s * .17, 0), (.092, .018, .062), 'plastique', .006)
    COURANT[0] = 'velo'; bb = (0, .285, -.045); ar = (0, R, -.485); av = (0, R, .545); col = (0, .905, .335); colb = (0, .785, .378); selle = (0, .80, -.215)
    tube([bb, colb], .0205, 'peinture', 16, lisse=0); tube([selle, (0, .862, .350)], .0165, 'peinture', 16, lisse=0); tube([bb, (0, .845, -.232)], .0165, 'peinture', 16, lisse=0); tube([(0, .755, .389), (0, .925, .328)], .0215, 'peinture', 18, lisse=0)
    tube([(-.036, .285, -.045), (.036, .285, -.045)], .023, 'peinture', 18, lisse=0)
    for s in (1, -1):
        tube([(s * .02, .285, -.06), (s * .05, .31, -.26), (s * .062, R, -.485)], .0095, 'peinture', 10); tube([(s * .014, .80, -.222), (s * .045, .62, -.34), (s * .062, R, -.485)], .0085, 'peinture', 10); tube([(s * .030, .735, .398), (s * .052, .56, .455), (s * .056, R, .545)], .0125, 'peinture', 12, rs=[.0145, .0125, .0095])
        boite((s * .062, R, -.485), (.006, .04, .05), 'alu', .003); boite((s * .057, R, .545), (.007, .036, .03), 'alu', .003)
    tube([(-.034, .742, .396), (.034, .742, .396)], .017, 'peinture', 14, lisse=0); tube([(0, .91, .333), (0, .985, .306)], .014, 'alu', 14, lisse=0); tube([(0, .985, .306), (0, .99, .375)], .0165, 'alu', 14, lisse=0)
    tube([(-.31, 1.015, .290), (-.22, 1.02, .340), (-.08, .99, .375), (.08, .99, .375), (.22, 1.02, .340), (.31, 1.015, .290)], .0115, 'alu', 12); [tube([(s * .205, 1.0175, .346), (s * .325, 1.014, .280)], .0165, 'cuir', 12, lisse=0) for s in (1, -1)]
    for s in (1, -1): tube([(s * .19, 1.005, .352), (s * .23, .985, .385), (s * .29, .972, .352)], .0045, 'alu', 8); tube([(s * .18, 1.0, .36), (s * .10, .93, .46), (s * .02, .80, .43)], .0028, 'plastique', 6)
    tube([(0, .84, -.230), (0, .935, -.262)], .0135, 'alu', 14, lisse=0)
    o = nappe([[.155, (0, .955), (.014, .957), (.018, .972), (.010, .982), (0, .984)], [.06, (0, .950), (.018, .952), (.026, .972), (.016, .985), (0, .987)], [-.06, (0, .944), (.050, .948), (.066, .968), (.040, .985), (0, .985)], [-.125, (0, .948), (.066, .955), (.078, .974), (.046, .992), (0, .990)], [-.15, (0, .962), (.050, .966), (.060, .978), (.034, .988), (0, .988)]], 'cuir', n=2)
    for v in o.data.vertices: v.co.y += .270   # la selle, au-dessus de son tube
    for s in (1, -1): tube([(s * .02, .95, -.12), (s * .022, .935, -.25), (s * .03, .955, -.36)], .0035, 'chrome', 6)
    # la chaîne, les pignons, les garde-boue, la sonnette, les feux, le porte-bagages
    tour([(.016, 0), (.045, 0), (.045, .004), (.016, .004)], 'chrome', 24, ferme=True, c=(.039, R, -.485)); tube([(.042, .285 + .097, -.045), (.042, R + .046, -.485)], .0042, 'fonte', 6, lisse=0); tube([(.042, .285 - .097, -.045), (.042, R - .046, -.485)], .0042, 'fonte', 6, lisse=0)
    for zc, a0, a1 in ((.545, -25, 130), (-.485, 35, 215)):
        v, f = [], []; N = 30
        for i in range(N + 1):
            a = math.radians(a0 + (a1 - a0) * i / N); r = R + .016
            for x, d in ((-.026, -.010), (-.018, 0), (0, .004), (.018, 0), (.026, -.010)): v.append((x, R + math.sin(a) * (r + d), zc + math.cos(a) * (r + d)))
        for i in range(N):
            for j in range(4): f.append((i * 5 + j, i * 5 + j + 1, i * 5 + j + 6, i * 5 + j + 5))
        o = depuis('gb', v, f, 'chrome'); modif(o, 'SOLIDIFY', thickness=.0015)
    tour([(0, .030), (.022, .026), (.028, .012), (.028, 0), (0, 0)], 'chrome', 22, axe='y', c=(.10, 1.005, .365)); tour([(0, .0), (.030, .004), (.034, .02), (.026, .05), (0, .058)], 'chrome', 24, axe='z', c=(0, .80, .425)); tour([(0, .060), (.026, .058), (.030, .052)], 'phare', 24, axe='z', c=(0, .80, .425)); boite((0, .70, -.83), (.05, .028, .012), 'feu', .005)
    for x in (-.055, 0, .055): tube([(x, .705, -.30), (x, .715, -.55), (x, .712, -.80)], .0045, 'chrome', 8)
    tube([(-.055, .705, -.30), (.055, .705, -.30)], .0045, 'chrome', 8, lisse=0); tube([(-.055, .712, -.80), (.055, .712, -.80)], .0045, 'chrome', 8, lisse=0); [tube([(s * .055, .712, -.60), (s * .062, R, -.485)], .004, 'chrome', 8, lisse=0) for s in (1, -1)]
    FICHES['velo'] = {'pieces': [['velo', None]], 'roues': [[0, R, .545, 1, 0], [0, R, -.485, 1, 0]], 'roue': 'roue-velo', 'pedalier': ['pedalier', 0, .285, -.045], 'siege': [0, -.24]}

# ——— Le bateau : une vedette de 5,8 m, coque blanche, pont en teck, moteur hors-bord ———
def bateau():
    COURANT[0] = 'bateau'; S = []
    for z, w, quille, bouchain, plat in ((2.95, .05, .62, .80, 1.02), (2.80, .22, .36, .66, 1.00), (2.35, .55, .02, .42, .955), (1.6, .86, -.20, .20, .90), (.6, 1.03, -.28, .08, .86), (-.6, 1.08, -.28, .04, .84), (-1.8, 1.07, -.27, .04, .83), (-2.55, 1.03, -.25, .05, .83), (-2.60, 1.02, -.24, .06, .83)):
        S.append([z, (0, quille), (w * .55, quille + (bouchain - quille) * .62), (w * .90, bouchain), (w * .96, bouchain + .04), (w * .995, plat - .14), (w, plat - .02), (w * .985, plat), (w * .86, plat + .012), (0, plat + .02 + .03 * (z > 1.5))])
    o = nappe(S, 'blanc', plis=[(2, .85), (3, .7), (6, .6)], plis_l=[(7, .9), (8, 1)], n=3)
    c = boite((0, .95, -.85), (1.52, 1.12, 3.15), 'blanc', .14, 5); percer(o, c)   # le cockpit
    decouper(o, [((0, .70, 0), (0, 1, -.012)), ((0, .62, 0), (0, 1, -.012)), ((0, .415, 0), (0, 1, 0)), ((0, .10, 0), (0, 1, 0))]); peindre(o, lambda x, y, z, nx, ny, nz, m: 'teinte2' if abs(nx) > .3 and .62 + z * .012 < y < .70 + z * .012 and abs(x) > .05 + .5 * (z < 2) and (abs(x) > .78 or z > .75) else 'bois' if ny > .8 and .39 < y < .42 and abs(x) < .75 and -2.45 < z < .75 else None)
    peindre(o, lambda x, y, z, nx, ny, nz, m: 'rouge' if y < .10 else None)
    # le pont avant en teck : des lattes ; le liston ; le bastingage
    for k in range(-12, 13): x = k * .046; z1 = 2.55 - abs(x) * 1.15 - x * x * .6; boite((x, .955, (z1 + 1.02) / 2), (.042, .012, z1 - 1.02), 'bois', .002, 1)
    for s in (1, -1):
        L = [(s * a, b, c) for a, b, c in ((.06, 1.015, 2.97), (.24, .995, 2.80), (.565, .945, 2.35), (.875, .885, 1.6), (1.045, .845, .6), (1.095, .825, -.6), (1.085, .815, -1.8), (1.04, .815, -2.60))]; tube(L, .022, 'gomme', 10); H = [(s * .05, 1.34, 2.74), (s * .30, 1.32, 2.45), (s * .62, 1.26, 1.9), (s * .80, 1.20, 1.25), (s * .80, .90, 1.0)]; tube(H, .0135, 'chrome', 12)
        for a, b, c in ((.27, 1.315, 2.48), (.60, 1.265, 1.95), (.77, 1.215, 1.40)): tube([(s * a, b, c), (s * (a + .02), .93, c - .02)], .011, 'chrome', 10, lisse=0)
    tube([(-.05, 1.34, 2.74), (0, 1.345, 2.77), (.05, 1.34, 2.74)], .0135, 'chrome', 12)
    for z, x in ((2.35, 0), (-2.3, .93), (-2.3, -.93), (.2, .97), (.2, -.97)): tube([(x, .90 if abs(x) > .1 else .985, z - .09), (x, .925 if abs(x) > .1 else 1.01, z - .05), (x, .925 if abs(x) > .1 else 1.01, z + .05), (x, .90 if abs(x) > .1 else .985, z + .09)], .012, 'chrome', 10)
    # la console, le pare-brise, la barre, les cadrans
    boite((.38, .78, .33), (.66, .74, .42), 'blanc', .06, 4, incline=(.06,)); boite((-.40, .72, .40), (.62, .62, .40), 'blanc', .06, 4, incline=(.06,))
    g = []; N = 22
    for i in range(N + 1):
        a = math.radians(-84 + 168 * i / N); x = math.sin(a) * .80; z = .42 + math.cos(a) * .42; g += [(x, .93 - .02 * abs(x), z + .10), (x * .93, 1.27, z - .16)]
    depuis('pb', g, [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(N)], 'verre'); tube(g[1::2], .011, 'chrome', 8, lisse=0); tube(g[0::2], .013, 'chrome', 8, lisse=0)
    R = rot('X', -38); c = Vector((.38, 1.08, .08)); tube([c + R @ Vector((math.cos(a) * .17, math.sin(a) * .17, 0)) for a in np.linspace(0, 2 * math.pi, 26, endpoint=False)], .014, 'bois', 10, True, lisse=0); tour([(0, 0), (.035, 0), (.035, -.02)], 'chrome', 18, axe='z', c=c); [tube([c, c + R @ Vector((math.cos(a) * .165, math.sin(a) * .165, 0))], .007, 'chrome', 6, lisse=0) for a in (.5, 2.64, 4.71)]
    for x in (.24, .38, .52): tour([(0, .0), (.045, .0), (.05, -.006)], 'ecran', 22, axe='z', c=(x, 1.02, .17)); tour([(.046, .002), (.054, .002), (.054, -.01)], 'chrome', 22, axe='z', c=(x, 1.02, .17))
    boite((.70, .98, .06), (.04, .20, .04), 'chrome', .012, tourne=rot('X', 15))
    # les sièges, la banquette, la plage
    for x in (.38, -.38): coussin((x, .80, -.42), (.52, .15, .50), 'papier', 2); coussin((x, 1.06, -.66), (.52, .50, .13), 'papier', 2, tourne=rot('X', -9)); tour([(0, .42), (.15, .42), (.06, .46), (.045, .72)], 'chrome', 20, axe='y', c=(x, 0, -.42))
    boite((0, .58, -2.02), (1.46, .34, .56), 'blanc', .04, 3); [coussin((x, .81, -2.00), (.48, .14, .54), 'papier', 2) for x in (-.485, 0, .485)]; [coussin((x, 1.03, -2.29), (.48, .36, .12), 'papier', 2, tourne=rot('X', -12)) for x in (-.485, 0, .485)]
    # le moteur
    coussin((0, 1.10, -2.92), (.36, .50, .52), 'plastique', 3, pli=.25); boite((0, .955, -2.92), (.365, .025, .50), 'chrome', .008); boite((0, .55, -2.94), (.15, .72, .24), 'plastique', .05, 4); boite((0, .13, -2.95), (.05, .50, .26), 'plastique', .02, 3); tour([(0, .20), (.05, .15), (.062, 0), (.05, -.17), (.03, -.22)], 'plastique', 20, axe='z', c=(0, -.06, -2.95)); boite((0, .205, -3.0), (.26, .014, .36), 'plastique', .005); boite((0, .74, -2.69), (.26, .30, .14), 'alu', .02)
    COURANT[0] = 'helice'
    tour([(0, -.10), (.028, -.06), (.036, .04)], 'chrome', 16, axe='z')
    for k in range(3):
        v, f = [], []; N = 7
        for i in range(N + 1):
            r = .03 + .125 * i / N; l = .055 * math.sin(math.pi * min(.96, .25 + .72 * i / N)); pas = math.radians(58 - 26 * i / N)
            for s in (-1, 0, 1): q = rot('Z', 120 * k) @ (Vector((math.cos(0) * r, 0, 0)) + Vector((0, math.cos(pas) * l * s, math.sin(pas) * l * s))); v.append(q)
        for i in range(N):
            for j in range(2): f.append((i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3))
        modif(depuis('pale', v, f, 'chrome'), 'SOLIDIFY', thickness=.006)
    FICHES['bateau'] = {'pieces': [['bateau', None]], 'roues': [], 'helice': ['helice', 0, -.06, -3.19], 'siege': [.38, -.46]}

# ——— L'avion : un monomoteur léger, aile basse, verrière ———
def avion():
    COURANT[0] = 'avion'; S = []
    for z, w, yb, yt, e in ((2.72, .20, .86, 1.24, .5), (2.62, .33, .76, 1.34, .6), (2.15, .46, .66, 1.42, .62), (1.45, .54, .60, 1.46, .62), (.70, .57, .58, 1.47, .6), (-.4, .57, .58, 1.47, .6), (-1.2, .48, .66, 1.45, .55), (-2.3, .28, .88, 1.36, .5), (-3.25, .13, 1.06, 1.29, .5), (-3.62, .04, 1.14, 1.26, .5)):
        m = (yb + yt) / 2; S.append([z, (0, yb), (w * .62, yb + (m - yb) * .06), (w * .96, yb + (m - yb) * .45), (w, m), (w * .94, m + (yt - m) * .62), (w * .58, yt - (yt - m) * .07), (0, yt)])
    o = nappe(S, 'blanc', n=3); c = boite((0, 1.52, -.10), (.94, .86, 1.75), 'sombre', .16, 5); percer(o, c)
    decouper(o, [((0, 1.12, 0), (0, 1, .02)), ((0, 1.04, 0), (0, 1, .02)), ((0, 0, 2.18), (0, 0, 1)), ((0, .72, 0), (0, 1, 0)), ((0, 0, 1.30), (0, 0, 1)), ((0, 0, 1.31), (0, 0, 1))]); peindre(o, lambda x, y, z, nx, ny, nz, m: None if m != 'blanc' else 'peinture' if 1.04 - z * .02 < y < 1.12 - z * .02 and abs(nx) > .4 else 'peinture' if y < .72 and z < 2.18 else 'sombre' if 1.30 < z < 1.31 else None)
    tour([(0, 3.10), (.06, 3.07), (.13, 2.96), (.175, 2.80), (.18, 2.72)], 'peinture', 32, axe='z', c=(0, 1.05, 0)); [deux(boite, (.17, 1.14, 2.66), (.15, .11, .10), 'sombre', .03, 3) if False else None]; deux(boite, (.18, 1.17, 2.685), (.17, .085, .06), 'sombre', .025, 3); boite((0, .74, 2.60), (.26, .10, .12), 'sombre', .03, 3); [tube([(s * .24, .70, 1.95), (s * .26, .60, 1.85), (s * .26, .56, 1.70)], .022, 'fonte', 10) for s in (1, -1)]
    # les ailes : un vrai profil, effilé, un peu de dièdre
    def profil(c, e): q = np.linspace(0, math.pi, 13); x = (1 - np.cos(q)) / 2; t = 5 * e * (.2969 * np.sqrt(x) - .126 * x - .3516 * x ** 2 + .2843 * x ** 3 - .1015 * x ** 4); cam = .03 * 4 * x * (1 - x); return [(a * c, (b + d) * c) for a, b, d in zip(x[::-1], cam[::-1], t[::-1])] + [(a * c, (b - d) * c) for a, b, d in zip(x[1:-1], cam[1:-1], t[1:-1])]
    def aile(x0, y0, z0, env, c0, c1, e, di, mat, fl=.12, rec=0, N=10):
        v, f, mm = [], [], []
        for i in range(N + 1):
            u = i / N; b = env * (u if u < .9 else .9 + .1 * math.sin((u - .9) * 5 * math.pi)); c = (c0 + (c1 - c0) * u) * (1 if i < N else .72); P = profil(c, e)
            v += [(x0 + b, y0 + b * di + py, z0 - rec * u - px + c * .0) for px, py in P]
        K = len(P)
        for i in range(N):
            for j in range(K): f.append((i * K + j, i * K + (j + 1) % K, (i + 1) * K + (j + 1) % K, (i + 1) * K + j)); mm.append('peinture' if i >= N - 2 else mat)
        f.append(tuple(range(N * K, (N + 1) * K))); mm.append('peinture'); f.append(tuple(range(K))); mm.append(mat); return depuis('aile', v, f, mm)
    deux(aile, .42, .70, 1.02, 3.80, 1.52, 1.12, .13, .075, 'blanc', rec=.12); deux(aile, .03, 1.20, -2.78, 1.42, .86, .58, .09, 0, 'blanc', rec=.18)
    # la dérive
    v, f, mm = [], [], []; N = 8
    for i in range(N + 1):
        u = i / N; c = 1.12 - .56 * u; P = profil(c, .09); v += [(py - .03 * 4 * (px / c) * (1 - px / c) * c, 1.24 + 1.06 * u, -2.56 - .52 * u - px) for px, py in P]
    K = len(P)
    for i in range(N):
        for j in range(K): f.append((i * K + j, i * K + (j + 1) % K, (i + 1) * K + (j + 1) % K, (i + 1) * K + j)); mm.append('peinture' if i >= 5 else 'blanc')
    f.append(tuple(range(N * K, (N + 1) * K))); mm.append('peinture'); depuis('derive', v, f, mm)
    # la verrière : une bulle, ses arceaux
    g, f = [], []; N, Q = 18, 14; ver = lambda u, a: (math.sin(a) * .50 * (math.sin(math.pi * min(1, max(0, .06 + .90 * u))) ** .42), 1.395 + math.cos(a) * .50 * (math.sin(math.pi * min(1, max(0, .035 + .93 * u))) ** .62), .98 - 2.10 * u)
    for i in range(N + 1):
        for j in range(Q + 1): g.append(ver(i / N, math.radians(-92 + 184 * j / Q)))
    for i in range(N):
        for j in range(Q): f.append((i * (Q + 1) + j, i * (Q + 1) + j + 1, (i + 1) * (Q + 1) + j + 1, (i + 1) * (Q + 1) + j))
    depuis('verriere', g, f, 'verre')
    for u, r in ((.0, .016), (.36, .02), (.74, .018), (1, .014)): tube([ver(u, math.radians(a)) for a in np.linspace(-92, 92, 22)], r, 'blanc', 8, lisse=0)
    for s in (1, -1): tube([ver(u, s * math.radians(91)) for u in np.linspace(0, 1, 20)], .016, 'blanc', 8, lisse=0)
    # la cabine
    boite((0, 1.28, .62), (.88, .26, .22), 'plastique', .05, 4); [tour([(0, 0), (.042, 0), (.047, -.008)], 'ecran', 18, axe='z', c=(x, y, .50)) for x in (-.33, -.22, -.11, .11, .22, .33) for y in (1.33, 1.23)]; boite((0, 1.30, .505), (.15, .13, .012), 'ecran', .005)
    for x in (.24, -.24): coussin((x, 1.02, -.12), (.42, .13, .46), 'cuir', 2); coussin((x, 1.30, -.38), (.42, .56, .11), 'cuir', 2, tourne=rot('X', -10)); tube([(x, .90, .28), (x, 1.12, .24), (x, 1.22, .20)], .012, 'plastique', 10)
    # le train : trois roues carénées
    for x, z, yh in ((1.22, .32, .76), (-1.22, .32, .76), (0, 2.02, .74)):
        tour([(.055, -.055), (.12, -.062), (.165, -.048), (.18, -.018), (.18, .018), (.165, .048), (.12, .062), (.055, .055)], 'gomme', 36, c=(x, .18, z)); tour([(0, -.058), (.075, -.056), (.09, -.04)], 'alu', 24, c=(x, .18, z)); tour([(0, .058), (.075, .056), (.09, .04)], 'alu', 24, c=(x, .18, z))
        o = nappe([[.34, (0, .16), (.03, .17), (.045, .22), (.03, .27), (0, .28)], [.22, (0, .155), (.075, .16), (.10, .24), (.07, .35), (0, .37)], [.02, (0, .155), (.095, .16), (.118, .25), (.08, .385), (0, .41)], [-.22, (0, .16), (.07, .17), (.085, .24), (.05, .32), (0, .335)], [-.48, (0, .20), (.012, .205), (.016, .225), (.012, .245), (0, .25)]], 'peinture', n=2); percer(o, boite((0, .10, .0), (.15, .30, .40), 'sombre', .0)); 
        for w in o.data.vertices: w.co.x += x; w.co.y -= z
        tube([(x, .34, z), (x * .98, yh, z + (.02 if x else -.05))], .032, 'blanc', 12, lisse=0)
    deux(boite, (4.22, 1.02, .55), (.03, .03, .10), 'clignotant', .012, 3); boite((0, 2.33, -3.30), (.05, .05, .09), 'feu', .02, 3); tube([(0, 1.45, -1.45), (0, 1.72, -1.62)], .006, 'plastique', 6, lisse=0)
    COURANT[0] = 'pale'
    for s in (1, -1):
        v, f = [], []; N = 14
        for i in range(N + 1):
            r = .06 + .88 * i / N; l = .035 + .055 * math.sin(math.pi * min(1, .12 + .80 * i / N)); pas = math.radians(62 - 44 * (i / N) ** .7)
            for a in np.linspace(0, 2 * math.pi, 10, endpoint=False): v.append((s * (math.cos(pas) * math.cos(a) * l + math.sin(pas) * -math.sin(a) * .010), s * r, math.sin(pas) * math.cos(a) * l + math.cos(pas) * math.sin(a) * .010))
        for i in range(N):
            for j in range(10): f.append((i * 10 + j, i * 10 + (j + 1) % 10, (i + 1) * 10 + (j + 1) % 10, (i + 1) * 10 + j))
        f.append(tuple(range(N * 10, (N + 1) * 10))); depuis('pale', v, f, ['blanc' if k // 10 >= N - 2 and k < N * 10 else 'plastique' for k in range(len(f))])
    FICHES['avion'] = {'pieces': [['avion', None]], 'roues': [], 'helice': ['pale', 0, 1.05, 2.86], 'siege': [.24, -.16]}

FAIRE = {'voiture': voiture, 'velo': velo, 'bateau': bateau, 'avion': avion}
ICI = os.path.dirname(os.path.abspath(__file__))
for f_ in ('mobilier.py', 'vehicules.py', 'rue.py', 'interieur.py'):
    if os.path.exists(os.path.join(ICI, f_)): exec(compile(open(os.path.join(ICI, f_), encoding='utf8').read(), f_, 'exec'))
for n, f in FAIRE.items():
    if not SEUL or SEUL == n or n in SEUL.split(','): f(); print('INFO', n, flush=True)

# ——— Réunir, ombrer, ranger ———
def reunir(nom):
    l = PIECES[nom]; bpy.ops.object.select_all(action='DESELECT')
    for o in l: o.select_set(True)
    bpy.context.view_layer.objects.active = l[0]
    if len(l) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = nom; b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.triangulate(b, faces=b.faces); bmesh.ops.dissolve_degenerate(b, edges=b.edges, dist=1e-5); b.to_mesh(o.data); b.free()
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38)) if hasattr(bpy.ops.object, 'shade_smooth_by_angle') else None
    return o
def sommets(o, arbre):
    if o.modifiers: actif(o); [bpy.ops.object.modifier_apply(modifier=m.name) for m in list(o.modifiers)]
    me = o.data; me.calc_loop_triangles(); cles, pos, ind = {}, [], []; dirs = []
    for k in range(28): t = (k + .5) / 28; r = math.sqrt(t); a = k * 2.399963; dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - t)))
    nor = [Vector(c.vector) for c in me.corner_normals]
    for t in me.loop_triangles:
        for li in t.loops:
            l = me.loops[li]; n = nor[li]; c = (l.vertex_index, round(n.x * 40), round(n.y * 40), round(n.z * 40), t.material_index); i = cles.get(c)
            if i is None: i = cles[c] = len(pos); pos.append((me.vertices[l.vertex_index].co.copy(), n, t.material_index))
            ind.append(i)
    out = []
    for p, n, m in pos:
        s = 1.
        if arbre and MAT[m] != 'verre':
            u = n.orthogonal().normalized(); w = n.cross(u); q = p + n * .004; h = 0
            for d in dirs:
                x = arbre.ray_cast(q, (u * d[0] + w * d[1] + n * d[2]).normalized(), .7)
                if x[0] is not None: h += 1 - x[3] / .7 * .55
            s = 1 - .82 * h / len(dirs)
        out.append((p.x, p.z, -p.y, n.x, n.z, -n.y, m, max(0, min(1, s))))
    return out, ind
if PHOTOS:
    os.makedirs(PHOTOS, exist_ok=True)
FINESSES = {'grue': (1, 1, 1), 'echafaudage': (1, 1, 1), 'gardecorps': (1, 1, .55), 'lampadaire': (1, .4, .16), 'luminaire': (1, .5, .25), 'chaise': (1, .4, .16), 'entree': (1, .5, .25), 'banc': (1, .4, .16), 'velo': (1, .4, .2), 'roue-velo': (1, .5, .3), 'poubelle': (1, .4, .15), **{n: (1, 1, 1) for n in ('rampe', 'cloison', 'arceaux', 'battant')}, **{n: (1, .5, .25) for n in ('haie', 'plante-ficus', 'plante-palme', 'plante-haute', 'jardiniere-ronde', 'grappe', 'abribus', 'moto', 'scooter')}, **{n: (1, .4, .16) for n in ('velo-ville', 'vtt', 'terrasse', 'feu-tricolore', 'panneau-rue', 'lampadaire-moderne', 'lampadaire-globe', 'trottinette', 'lampe-pied', 'fauteuil-bureau', 'chaise-coque', 'porte-manteau', 'tabouret', 'banc-droit', 'banc-rond', 'banc-double')}, **{n: (.6, .1, .02) for n in ('citadine', 'suv', 'berline', 'sportive', 'fourgon', 'pickup')}}
def ecrire(noms, fiches, sortie):
    entete = {'matieres': MAT, 'pas': 12, 'mailles': {}, 'fiches': fiches}; corps = b''
    for nom in noms:
        o = reunir(nom); dg = bpy.context.evaluated_depsgraph_get(); sansverre = o.copy(); sansverre.data = o.data.copy(); SC.collection.objects.link(sansverre); oter(sansverre, lambda x, y, z, m: m == 'verre'); dg.update(); arbre = BVHTree.FromObject(sansverre, bpy.context.evaluated_depsgraph_get())
        niv = []
        for part in FINESSES.get(nom, (1, .16, .03)):
            if part == 1 and niv and FINESSES.get(nom, (0,))[0] == 1: niv.append(niv[0]); continue   # ce qui est fait de tiges se briserait : la même maille à toute distance
            q = o
            if part < 1: q = o.copy(); q.data = o.data.copy(); SC.collection.objects.link(q); modif(q, 'DECIMATE', ratio=max(part, min(1, 36 / max(1, len(q.data.polygons)))))
            s, ind = sommets(q, arbre); T = np.array([x[:8] for x in s]); e = float(np.abs(T[:, :3]).max()) * 1.0005
            verre = [ind[k:k + 3] for k in range(0, len(ind), 3) if MAT[s[ind[k]][6]] == 'verre']; plein = [ind[k:k + 3] for k in range(0, len(ind), 3) if MAT[s[ind[k]][6]] != 'verre']
            d0 = len(corps); corps += b''.join(struct.pack('<3hBBbbbB', *(int(round(v / e * 32767)) for v in x[:3]), int(x[6]), 0, *(int(max(-127, min(127, round(v * 127)))) for v in x[3:6]), int(x[7] * 255)) for x in s)
            corps += b'\0' * (-len(corps) % 4); i0 = len(corps); corps += np.array(plein + verre, dtype='<u4' if len(s) > 65535 else '<u2').tobytes(); corps += b'\0' * (-len(corps) % 4); niv.append({'s': [d0, len(s)], 'i': [i0, len(plein) * 3, len(verre) * 3], 'e': round(e, 6)})
            if q is not o: bpy.data.objects.remove(q)
        bpy.data.objects.remove(sansverre); entete['mailles'][nom] = niv; print('INFO', nom, [(n['s'][1], (n['i'][1] + n['i'][2]) // 3) for n in niv], flush=True)
    j = json.dumps(entete, separators=(',', ':'), ensure_ascii=False).encode(); j += b' ' * ((4 - (14 + len(j)) % 4) % 4); open(sortie, 'wb').write(b'PAYSOBJET1' + struct.pack('<I', len(j)) + j + corps); print('INFO fini', len(corps))
dedans = [n for n in PIECES if n in globals().get('FICHES_INTERIEUR', [])]; autos = [n for n in PIECES if n in ('roue-b', 'roue-c', 'roue-moto', 'roue-vtt', 'citadine', 'suv', 'berline', 'sportive', 'fourgon', 'pickup', 'lumineux', 'bus', 'moto', 'scooter', 'velo-ville', 'vtt', 'trottinette')]; dehors = [n for n in PIECES if n not in dedans and n not in autos]; BASE = {'voiture', 'velo', 'bateau', 'avion'}
if dehors: ecrire(dehors, {k: v for k, v in FICHES.items() if k in BASE}, SORTIE)
if autos: ecrire(autos, {k: v for k, v in FICHES.items() if k not in BASE}, os.path.join(os.path.dirname(os.path.abspath(SORTIE)), 'vehicules.bin'))
if dedans: ecrire(dedans, {}, os.path.join(os.path.dirname(os.path.abspath(SORTIE)), 'interieurs.bin'))

# ——— Les photos d'essai ———
if PHOTOS:
    for nom, f in FICHES.items():
        for x, y, z, m, _, *e_ in f.get('roues', []):
            q = bpy.data.objects[f['roue']].copy(); q.data = q.data.copy(); SC.collection.objects.link(q); q.name = f'{nom}.r'
            if m < 0: q.rotation_euler[2] = math.pi
            q.location = V((x, y, z)); q['de'] = nom; q.scale = [e_[0] if e_ else 1] * 3
        for k in ('helice', 'pedalier'):
            if k in f: q = bpy.data.objects[f[k][0]].copy(); SC.collection.objects.link(q); q.location = V(f[k][1:]); q['de'] = nom
    w = bpy.data.worlds.new('w'); SC.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .65, .8, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .8
    s = bpy.data.lights.new('s', 'SUN'); s.energy = 3.5; s.angle = .02; so = bpy.data.objects.new('s', s); so.rotation_euler = (.75, .2, .7); SC.collection.objects.link(so)
    bpy.ops.mesh.primitive_plane_add(size=200); sol = bpy.context.object; sm = bpy.data.materials.new('sol'); sm.use_nodes = True; sm.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.25, .25, .25, 1); sol.data.materials.append(sm)
    ca = bpy.data.cameras.new('c'); ca.lens = 50; co_ = bpy.data.objects.new('c', ca); SC.collection.objects.link(co_); SC.camera = co_; SC.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'; SC.render.resolution_x = 960; SC.render.resolution_y = 600
    for nom in [*FICHES, *[n for n in globals().get('FICHES_MOBILIER', []) if n in PIECES]]:
        mien = [o for o in SC.objects if o.type == 'MESH' and o is not sol and (o.name == nom or o.get('de') == nom)]
        for o in SC.objects:
            if o.type == 'MESH' and o is not sol: o.hide_render = o not in mien
        P = [o.matrix_world @ Vector(c) for o in mien for c in o.bound_box]; lo = [min(p[k] for p in P) for k in range(3)]; hi = [max(p[k] for p in P) for k in range(3)]; c = Vector([(a + b) / 2 for a, b in zip(lo, hi)]); r = (Vector(hi) - Vector(lo)).length
        for v, d in (('a', (.62, -.95, .36)), ('b', (-.75, .85, .42)), ('c', (1.1, -.02, .12))) if nom in FICHES else (('a', (.62, -.95, .42)),):
            d = Vector(d).normalized(); co_.location = c + d * r * 1.28; co_.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); SC.render.filepath = os.path.join(PHOTOS, f'{nom}-{v}.png'); bpy.ops.render.render(write_still=True)
