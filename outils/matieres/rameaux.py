# Les rameaux du Monde (D67) : des feuilles photographiées (Poly Haven, CC0 : island_tree_01, fern_02, shrub_02) montées en
# rameaux, puis photographiées à plat par Blender : leur couleur et leur relief. Rend deux PNG de 2048 × 2048 (couleur avec sa
# transparence ; normales).  blender -b --factory-startup -P rameaux.py -- <dossier des modèles> <dossier de sortie>
import bpy, sys, math, random
import numpy as np
from mathutils import Vector, Matrix
base, dest = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; rnd = random.Random(11)
def importer(m):
    avant = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{base}/{m}/{m}_2k.gltf'); return [o for o in bpy.data.objects if o not in avant and o.type == 'MESH']
# ——— Les vraies feuilles de l'arbre, une par une : posées à plat, la tige à l'origine, la pointe vers +Y, longueur 1 ———
arbre = importer('island_tree_01')[0]; me = arbre.data; n = len(me.polygons)
mi = np.zeros(n, int); me.polygons.foreach_get('material_index', mi); lv = np.zeros(n * 3, int); me.polygons.foreach_get('vertices', lv); lv = lv.reshape(-1, 3)
co = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); uv = np.zeros(n * 6); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2)
tri = np.where(mi == 1)[0]; assert len(tri) % 24 == 0
mat = me.materials[1]; image = next(x.image for x in mat.node_tree.nodes if x.type == 'TEX_IMAGE' and 'diff' in x.image.name)
feuilles = []
for k in rnd.sample(range(len(tri) // 24), 400):
    t = tri[k * 24:k * 24 + 24]; s, inv = np.unique(lv[t].ravel(), return_inverse=True); P = co[s]; U = uv[t].reshape(-1, 2); V = np.zeros(len(s)); V[inv] = U[:, 1]
    if len(s) > 40: continue
    a, b = P[V.argmin()], P[V.argmax()]; y = b - a; L = np.linalg.norm(y)
    if L < 1e-4: continue
    y /= L; c = P - P.mean(0); w = np.linalg.svd(c)[2][2]; w -= y * w.dot(y); w /= np.linalg.norm(w); x = np.cross(y, w); Q = (P - a) @ np.stack([x, y, w], 1) / L
    if abs(Q[:, 0]).max() > 0.6: continue
    feuilles.append((Q, inv.reshape(-1, 3), U.reshape(-1, 3, 2)))
print('INFO feuilles', len(feuilles)); bpy.data.objects.remove(arbre)
def matiere(nom, img=None, couleur=None, normales=False):
    m = bpy.data.materials.new(nom); m.use_nodes = True; N = m.node_tree.nodes; K = m.node_tree.links; N.clear(); o = N.new('ShaderNodeOutputMaterial'); e = N.new('ShaderNodeEmission'); K.new(e.outputs[0], o.inputs[0])
    if normales: g = N.new('ShaderNodeNewGeometry'); v = N.new('ShaderNodeVectorMath'); v.operation = 'MULTIPLY_ADD'; v.inputs[1].default_value = (.5, .5, .5); v.inputs[2].default_value = (.5, .5, .5); K.new(g.outputs['Normal'], v.inputs[0]); K.new(v.outputs[0], e.inputs[0])
    elif img: i = N.new('ShaderNodeTexImage'); i.image = img; h = N.new('ShaderNodeHueSaturation'); a = N.new('ShaderNodeAttribute'); a.attribute_name = 'teinte'; K.new(i.outputs[0], h.inputs['Color']); K.new(a.outputs['Fac'], h.inputs['Value']); K.new(h.outputs[0], e.inputs[0])
    else: a = N.new('ShaderNodeAttribute'); a.attribute_name = 'teinte'; x = N.new('ShaderNodeVectorMath'); x.operation = 'SCALE'; x.inputs[0].default_value = couleur; K.new(a.outputs['Fac'], x.inputs['Scale']); K.new(x.outputs[0], e.inputs[0])
    if img and not normales:   # la photo des feuilles a un fond noir : il devient transparent
        s = N.new('ShaderNodeSeparateColor'); s.mode = 'HSV'; K.new(i.outputs[0], s.inputs[0]); g = N.new('ShaderNodeMath'); g.operation = 'GREATER_THAN'; g.inputs[1].default_value = .022; K.new(s.outputs[2], g.inputs[0]); t = N.new('ShaderNodeBsdfTransparent'); x = N.new('ShaderNodeMixShader'); K.new(g.outputs[0], x.inputs[0]); K.new(t.outputs[0], x.inputs[1]); K.new(e.outputs[0], x.inputs[2]); K.new(x.outputs[0], o.inputs[0])
    return m
M_FEUILLE, M_TIGE, M_AIGUILLE, M_NORMALE = matiere('f', image), matiere('t', couleur=(.16, .115, .07)), matiere('a', couleur=(.055, .115, .045)), matiere('n', normales=True)
class Forme:
    def __init__(s): s.v, s.f, s.u, s.t, s.m = [], [], [], [], []
    def ajouter(s, pts, faces, uvs, teinte, mat):
        b = len(s.v); s.v += [tuple(p) for p in pts]; s.t += [teinte] * len(pts)
        for k, f in enumerate(faces): s.f.append(tuple(b + i for i in f)); s.u += [tuple(x) for x in (uvs[k] if uvs is not None else [(0, 0)] * len(f))]; s.m.append(mat)
    def feuille(s, ou, dire, haut, l, teinte):
        Q, F, U = feuilles[rnd.randrange(len(feuilles))]; y = dire.normalized(); z = (haut - y * haut.dot(y)).normalized(); x = y.cross(z); R = np.array([x, y, z]); s.ajouter(Q @ R * l + np.array(ou), F, U, teinte, 0)
    def tige(s, pts, r0, r1, mat=1, teinte=1., c=5):
        A = []
        for k, p in enumerate(pts):
            d = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized(); a = d.orthogonal().normalized(); b = d.cross(a); r = r0 + (r1 - r0) * k / (len(pts) - 1)
            A += [p + (a * math.cos(i / c * 6.2832) + b * math.sin(i / c * 6.2832)) * r for i in range(c)]
        s.ajouter(A, [(k * c + i, k * c + (i + 1) % c, (k + 1) * c + (i + 1) % c, (k + 1) * c + i) for k in range(len(pts) - 1) for i in range(c)], None, teinte, mat)
    def objet(s):
        m = bpy.data.meshes.new('r'); m.from_pydata(s.v, [], s.f); m.uv_layers.new(); m.uv_layers[0].data.foreach_set('uv', np.array(s.u).ravel()); a = m.attributes.new('teinte', 'FLOAT', 'POINT'); a.data.foreach_set('value', np.array(s.t, float))
        for x in (M_FEUILLE, M_TIGE, M_AIGUILLE): m.materials.append(x)
        m.polygons.foreach_set('material_index', np.array(s.m)); m.polygons.foreach_set('use_smooth', np.ones(len(s.f), bool)); o = bpy.data.objects.new('r', m); sc.collection.objects.link(o); return o
Z = Vector((0, 0, 1))
def courbe(p, d, l, n, flou):
    pts = [p.copy()]; d = d.normalized()
    for _ in range(n): d = (d + Vector((rnd.uniform(-flou, flou), rnd.uniform(-flou, flou), rnd.uniform(-flou, flou) * .7))).normalized(); p = p + d * (l / n); pts.append(p.copy())
    return pts
def rameau(graine, n_cotes, long_f):   # un rameau feuillu, dans le carré [-0.5, 0.5] ; il part du bas
    global rnd; rnd = random.Random(graine); f = Forme(); tronc = courbe(Vector((0, -.5, 0)), Vector((0, 1, .05)), .78, 9, .13); f.tige(tronc, .0075, .003)
    brins = [(tronc[2:], .9)]
    for k in range(n_cotes):
        i = 1 + int(k / n_cotes * 7.8); c = 1 if k % 2 else -1; d = Vector((c * rnd.uniform(.7, 1.25), rnd.uniform(.35, 1.), rnd.uniform(-.5, .5))); l = rnd.uniform(.28, .46) * (1 - .05 * i); b = courbe(tronc[i], d, l, 8, .16); f.tige(b, .0042, .0014); brins.append((b[1:], 1.))
        for q in range(2, 7, 2 if k % 3 else 1):
            e = rnd.choice((-1, 1)); dd = (b[q + 1] - b[q - 1]).normalized(); s2 = courbe(b[q], dd + Vector((-dd.y, dd.x, 0)) * e * rnd.uniform(.6, 1.1) + Z * rnd.uniform(-.4, .4), l * rnd.uniform(.25, .42), 5, .14); f.tige(s2, .0022, .0008); brins.append((s2[1:], 1.))
    for b, dens in brins:
        for k, p in enumerate(b):
            d = (b[min(k + 1, len(b) - 1)] - b[max(k - 1, 0)]).normalized(); lat = Vector((-d.y, d.x, 0))
            for c in (-1, 1, rnd.choice((-1, 1))): f.feuille(p, d * rnd.uniform(.35, 1.0) + lat * c * rnd.uniform(.5, 1.) + Z * rnd.uniform(-.55, .55), Z + Vector((rnd.uniform(-.7, .7), rnd.uniform(-.7, .7), 0)), long_f * rnd.uniform(.72, 1.15), rnd.uniform(.72, 1.12))
        f.feuille(b[-1], d, Z, long_f, 1.05)
    return f
def conifere(graine):
    global rnd; rnd = random.Random(graine); f = Forme(); tronc = courbe(Vector((0, -.5, 0)), Vector((0, 1, 0)), .96, 14, .04); f.tige(tronc, .011, .003); brins = [(tronc, .05)]
    for k in range(22):
        i = min(13, 1 + int(k * .58)); c = 1 if k % 2 else -1; u = i / 14; l = .46 * (1 - u) ** .8 + .07; b = courbe(tronc[i], Vector((c * 1., .62, rnd.uniform(-.18, .18))), l, 7, .06); f.tige(b, .005, .0015); brins.append((b, .046))
        for q in range(2, 7):
            for e in (-1, 1): s = courbe(b[q], (b[min(q + 1, 7)] - b[q - 1]).normalized() + Vector((-.55 * e * c * .6, .65 * e, rnd.uniform(-.3, .3))), l * .30 * (1 - q * .09), 4, .08); f.tige(s, .0022, .001); brins.append((s, .04))
    for b, la in brins:
        for k in range(len(b) - 1):
            d = b[k + 1] - b[k]; L = d.length; d.normalize(); a = d.orthogonal().normalized(); e = d.cross(a)
            for q in range(max(3, int(L * 300))):
                t = rnd.random(); an = rnd.uniform(0, 6.2832); r = a * math.cos(an) + e * math.sin(an); p = b[k] + d * L * t; y = (d * .75 + r).normalized() * la * rnd.uniform(.7, 1.1); x = y.cross(Z + r * .3).normalized() * .0021
                f.ajouter([p - x, p + x, p + y * .7 + x * .8, p + y, p + y * .7 - x * .8], [(0, 1, 2, 3, 4)], None, rnd.uniform(.6, 1.35), 2)
    return f
def brins_herbe(graine, fleurs=0):
    global rnd; rnd = random.Random(graine); f = Forme()
    for k in range(120):
        p = Vector((rnd.gauss(0, .16), -.5, rnd.uniform(-.2, .2))); l = rnd.uniform(.35, .95); d = Vector((p.x * 1.6 + rnd.uniform(-.28, .28), 1, rnd.uniform(-.2, .2))); b = courbe(p, d, l, 6, .10); la = rnd.uniform(.004, .009); A = []
        for i, q in enumerate(b): q = q + Vector((p.x * .9, -.25, 0)) * (i / 6) ** 2 * .5; w = la * (1 - (i / 6) ** 2); A += [q + Vector((-w, 0, 0)), q + Vector((w, 0, .003))]
        f.ajouter(A, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(6)], None, rnd.uniform(.9, 2.3), 2)
    return f
# ——— Photographier à plat ———
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 1.04; oc = bpy.data.objects.new('c', cam); sc.collection.objects.link(oc); oc.location = (0, 0, 5); sc.camera = oc
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.cycles.transparent_max_bounces = 16; sc.render.film_transparent = True; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '8'
def photo(o, taille, chemin, normales=False):
    for x in bpy.data.objects:
        if x.type == 'MESH': x.hide_render = x is not o
    vl = sc.view_layers[0]; vl.material_override = M_NORMALE if normales else None; sc.view_settings.view_transform = 'Raw' if normales else 'Standard'
    sc.render.resolution_x = sc.render.resolution_y = taille; sc.render.filepath = chemin; bpy.ops.render.render(write_still=True); im = bpy.data.images.load(chemin, check_existing=False); a = np.zeros(taille * taille * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(taille, taille, 4)
def plante(modele, quel):   # une plante entière, de côté
    l = importer(modele); o = next(x for x in l if x.name.endswith(quel)); m = o.data.materials[0]; img = next(x.image for x in m.node_tree.nodes if x.type == 'TEX_IMAGE' and 'diff' in x.image.name); al = [x for x in m.node_tree.nodes if x.type == 'TEX_IMAGE']
    o.data.materials[0] = matiere(modele, img); a = o.data.attributes.new('teinte', 'FLOAT', 'POINT'); a.data.foreach_set('value', np.ones(len(o.data.vertices)))
    P = np.array([o.matrix_world @ v.co for v in o.data.vertices]); lo, hi = P.min(0), P.max(0); e = 1 / max(hi[0] - lo[0], hi[2] - lo[2], 1e-3); Q = np.stack([(P[:, 0] - (lo[0] + hi[0]) / 2) * e, (P[:, 2] - lo[2]) * e - .5, -(P[:, 1] - (lo[1] + hi[1]) / 2) * e], 1); o.matrix_world = Matrix(); o.parent = None; o.data.vertices.foreach_set('co', Q.ravel()); o.data.update(); return o
T = 2048; couleur, normale = np.zeros((T, T, 4), np.float32), np.zeros((T, T, 4), np.float32); normale[...] = (.5, .5, 1, 1)
# (colonne, rangée depuis le bas, taille) dans l'atlas ; le Monde lit le même plan (paysage.js, ATLAS)
for nom, o, x, y, t in [('feuillu-a', rameau(3, 15, .088).objet(), 0, 1024, 1024), ('feuillu-b', rameau(8, 18, .078).objet(), 1024, 1024, 1024), ('conifere', conifere(5).objet(), 0, 0, 1024), ('herbe', brins_herbe(4).objet(), 1024, 0, 512), ('herbe-b', brins_herbe(9).objet(), 1536, 0, 512), ('fougere', plante('fern_02', '_b'), 1024, 512, 512), ('buisson', plante('shrub_02', '_c'), 1536, 512, 512)]:
    c = photo(o, t, f'{dest}/{nom}.png'); q = photo(o, t, f'{dest}/{nom}-n.png', True)
    # Les bords : on étale la couleur dans le vide, sinon un liseré noir apparaît de loin.
    al = c[..., 3:4]; k = c[..., :3] * (al > .5); p = (al[..., 0] > .5).astype(np.float32)
    for pas in (1, 1, 2, 2, 4, 8, 16, 32, 64):
        s = np.zeros_like(k); w = np.zeros_like(p)
        for dx, dy in ((pas, 0), (-pas, 0), (0, pas), (0, -pas), (pas, pas), (-pas, -pas), (pas, -pas), (-pas, pas)): s += np.roll(k * p[..., None], (dy, dx), (0, 1)); w += np.roll(p, (dy, dx), (0, 1))
        v = (p == 0) & (w > 0); k[v] = s[v] / w[v][:, None]; p[v] = 1
    couleur[y:y + t, x:x + t, :3] = k; couleur[y:y + t, x:x + t, 3:] = al; m = al > .5; normale[y:y + t, x:x + t, :3] = np.where(m, q[..., :3], (.5, .5, 1)); print('INFO', nom, 'couvert', round(float(al.mean()), 3))
for nom, a in (('rameaux', couleur), ('rameaux-n', normale)):
    im = bpy.data.images.new(nom, T, T, alpha=True); im.alpha_mode = 'CHANNEL_PACKED'; im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(a.ravel()); im.filepath_raw = f'{dest}/{nom}.png'; im.file_format = 'PNG'; im.save()
