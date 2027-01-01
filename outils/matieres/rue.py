# La rue, en plusieurs versions (D70), lue par objets.py. Les premières (mobilier.py) restent : celles-ci s'y ajoutent.
def feuillage(c, rx, ry, rz, n, taille, mat='feuille', graine=1, creux=.35, plat=.55):   # des feuilles posées dans un volume, tournées vers le dehors
    g = np.random.default_rng(graine); v, f = [], []
    for _ in range(n):
        d = g.normal(size=3); d /= np.linalg.norm(d); r = (creux + (1 - creux) * g.random()) ** .6; p = Vector((c[0] + d[0] * rx * r, c[1] + d[1] * ry * r, c[2] + d[2] * rz * r)); w = (Vector(d) + Vector(g.normal(size=3)) * .6 + Vector((0, .25, 0))).normalized(); u = w.orthogonal().normalized(); q = w.cross(u); a = g.uniform(0, 6.28); u, q = u * math.cos(a) + q * math.sin(a), q * math.cos(a) - u * math.sin(a); t = taille * g.uniform(.7, 1.3); k = len(v); v += [p - q * t * .5, p + u * t * plat * .5 + w * t * .08, p + q * t * .5, p - u * t * plat * .5 + w * t * .08]; f.append((k, k + 1, k + 2, k + 3))
    return depuis('feuillage', v, f, mat, False)
def banc_pierre(): COURANT[0] = 'banc-pierre'; boite((0, .41, 0), (2.0, .13, .50), 'pierre', .02, 3); [boite((x, .18, 0), (.28, .36, .40), 'pierre', .02, 2) for x in (-.72, .72)]
def banc_droit():   # acier plié et lames fines
    COURANT[0] = 'banc-droit'
    for k in range(9): boite((0, .445, -.20 + k * .052), (1.80, .028, .040), 'bois', .005, 1)
    for k in range(6): boite((0, .53 + k * .060, -.245 - k * .014), (1.80, .042, .024), 'bois', .005, 1, tourne=rot('X', -13))
    for x in (-.70, .70): boite((x, .21, 0), (.05, .42, .40), 'plastique', .006); boite((x, .42, -.01), (.05, .025, .48), 'plastique', .004); tube([(x, .42, -.23), (x, .86, -.335)], .016, 'plastique', 8, lisse=0); boite((x, .008, 0), (.12, .016, .46), 'plastique', .004)
def banc_rond():   # autour d'un arbre
    COURANT[0] = 'banc-rond'; N = 40
    for k in range(N): a = 2 * math.pi * k / N; boite((math.cos(a) * 1.10, .44, math.sin(a) * 1.10), (.58, .032, .155), 'bois', .006, 1, tourne=rot('Y', -math.degrees(a)))
    for q in (.84, 1.36): tour([(q - .02, .38), (q + .02, .38), (q + .02, .425), (q - .02, .425)], 'fonte', 64, axe='y', ferme=True)
    for k in range(8): a = 2 * math.pi * k / 8; [tube([(math.cos(a) * q, 0, math.sin(a) * q), (math.cos(a) * q, .40, math.sin(a) * q)], .02, 'fonte', 8, lisse=0) for q in (.84, 1.36)]
def banc_double():   # dos à dos
    COURANT[0] = 'banc-double'
    for s in (1, -1):
        for k in range(4): boite((0, .44, s * (.14 + k * .108)), (2.1, .034, .094), 'bois', .008, 2)
        for k in range(3): boite((0, .56 + k * .11, s * (.065 - k * .012)), (2.1, .09, .028), 'bois', .007, 2, tourne=rot('X', -s * 8))
    for x in (-.88, 0, .88): tube([(x, 0, .42), (x, .30, .30), (x, .41, .10), (x, .88, 0), (x, .41, -.10), (x, .30, -.30), (x, 0, -.42)], .022, 'fonte', 10); boite((x, .415, 0), (.04, .02, .92), 'fonte', .004)
def lampadaire_moderne(): COURANT[0] = 'lampadaire-moderne'; boite((0, .02, 0), (.30, .04, .30), 'plastique', .008); boite((0, 2.55, 0), (.11, 5.10, .11), 'plastique', .02, 3); boite((0, 5.06, .62), (.13, .07, 1.35), 'plastique', .02, 3); boite((0, 5.018, .78), (.09, .012, .90), 'lampe', .003); boite((0, .55, .058), (.07, .25, .01), 'alu', .004)
def lampadaire_globe():
    COURANT[0] = 'lampadaire-globe'; tour([(0, 0), (.20, 0), (.20, .05), (.13, .09), (.11, .30), (.14, .34), (.09, .42), (.055, .70), (.048, 2.4), (.07, 2.46), (.045, 2.52), (.038, 3.5), (.06, 3.56), (.05, 3.62), (0, 3.64)], 'fonte', 28, axe='y')
    for s in (1, -1): tube([(0, 3.30, 0), (s * .22, 3.26, 0), (s * .46, 3.36, 0), (s * .50, 3.56, 0)], .018, 'fonte', 10); tube([(0, 3.0, 0), (s * .16, 3.02, 0), (s * .20, 3.22, 0)], .011, 'fonte', 8); tour([(0, 3.54), (.07, 3.55), (.09, 3.60), (.06, 3.62)], 'fonte', 24, axe='y', c=(s * .50, 0, 0)); tour([(.06, 3.615), (.135, 3.68), (.165, 3.78), (.135, 3.89), (.06, 3.955), (0, 3.965)], 'lampe', 28, axe='y', c=(s * .50, 0, 0)); tour([(0, 4.03), (.02, 4.0), (.05, 3.955), (.055, 3.945)], 'fonte', 16, axe='y', c=(s * .50, 0, 0))
def poubelle_tri():
    COURANT[0] = 'poubelle-tri'
    for x, m in ((-.40, 'teinte2'), (0, 'feuille'), (.40, 'clignotant')): boite((x, .50, 0), (.38, .92, .42), 'plastique', .03, 3); boite((x, .98, 0), (.38, .08, .42), m, .02, 2); boite((x, .72, .212), (.26, .13, .012), 'sombre', .004); boite((x, .52, .213), (.20, .12, .006), m, .003)
    boite((0, .02, 0), (1.24, .04, .46), 'fonte', .005)
def jardiniere_ronde():
    COURANT[0] = 'jardiniere-ronde'; tour([(0, .02), (.44, .02), (.56, .12), (.62, .42), (.64, .50), (.60, .52), (.56, .48), (.54, .40), (0, .40)], 'pierre', 48, axe='y'); tour([(0, .43), (.55, .43)], 'sombre', 32, axe='y'); feuillage((0, .52, 0), .58, .26, .58, 620, .085, graine=3)
    g = np.random.default_rng(8)
    for k in range(150):
        a, r = g.uniform(0, 6.28), .56 * math.sqrt(g.random()); p = Vector((math.cos(a) * r, .60 + .16 * (1 - r) + g.uniform(-.02, .05), math.sin(a) * r)); m = ['rouge', 'blanc', 'clignotant'][k % 3]; t = g.uniform(.022, .036); v, f = [], []
        for q in range(5): b = 2 * math.pi * q / 5 + a; i = len(v); u = Vector((math.cos(b), .35, math.sin(b))); w = Vector((-math.sin(b), 0, math.cos(b))); v += [p, p + (u * .7 + w * .45) * t, p + u * t * 1.2, p + (u * .7 - w * .45) * t]; f.append((i, i + 1, i + 2, i + 3))
        depuis('fleur', v, f, m, False)
def haie():
    COURANT[0] = 'haie'; boite((0, .16, 0), (2.2, .32, .62), 'bois', .015, 2); boite((0, .33, 0), (2.1, .02, .52), 'sombre', 0); coussin((0, .70, 0), (1.86, .66, .40), 'feuille', 2, pli=.7)
    for k, x in enumerate((-.80, -.40, 0, .40, .80)): feuillage((x, .72, 0), .34, .42, .31, 640, .075, graine=20 + k, creux=.55)
def abribus():
    COURANT[0] = 'abribus'
    for x in (-1.9, 0, 1.9): boite((x, 1.25, -.62), (.08, 2.5, .08), 'plastique', .008)
    for x in (-1.9, 1.9): boite((x, 1.25, .40), (.06, 2.5, .06), 'plastique', .008); boite((x, 1.25, -.11), (.014, 2.1, .95), 'verre', 0)
    [boite((x, 1.25, -.62), (1.80, 2.1, .014), 'verre', 0) for x in (-.95, .95)]; boite((0, 2.54, -.08), (4.1, .09, 1.5), 'plastique', .02, 2); boite((0, 2.488, -.08), (3.4, .012, .12), 'lampe', 0); boite((0, 2.70, .64), (1.4, .22, .05), 'teinte2', .01)
    for k in range(5): boite((-.45, .47, -.50 + k * .075), (1.9, .03, .062), 'bois', .005, 1)
    [boite((x, .23, -.35), (.05, .46, .34), 'plastique', .005) for x in (-1.2, .3)]; boite((1.45, 1.30, -.56), (.80, 1.5, .03), 'papier', .004); boite((1.45, 1.30, -.585), (.88, 1.6, .02), 'plastique', .004); boite((2.25, 1.4, .55), (.05, 2.8, .05), 'plastique', .006); boite((2.25, 2.55, .55), (.42, .42, .03), 'teinte2', .02); boite((2.25, 1.55, .58), (.32, .50, .01), 'papier', 0)
def feu_tricolore():
    COURANT[0] = 'feu-tricolore'; tour([(0, 0), (.13, 0), (.13, .04), (.075, .10), (.062, .5), (.055, 3.3), (0, 3.32)], 'fonte', 20, axe='y')
    for y0, z, e in ((2.72, .14, 1), (2.72, -.14, 1)): s = 1 if z > 0 else -1; boite((0, y0, z), (.30, .92, .20), 'plastique', .03, 3); [tour([(0, .0), (.095, .0), (.10, -.01)], m, 24, axe='z', c=(0, y0 + y, z + s * .105)) if s > 0 else tour([(0, .0), (.095, .0), (.10, .01)], m, 24, axe='z', c=(0, y0 + y, z + s * .105)) for y, m in ((.29, 'feu'), (0, 'clignotant'), (-.29, 'feuille'))]; [tour([(.105, 0), (.112, s * .14), (.118, s * .14), (.112, 0)], 'plastique', 20, axe='z', part=.62, c=(0, y0 + y, z + s * .10)) for y in (.29, 0, -.29)]
    boite((.10, 1.15, 0), (.10, .20, .12), 'clignotant', .02, 2); boite((.16, 2.05, 0), (.14, .42, .18), 'plastique', .02); boite((.235, 2.15, 0), (.006, .12, .12), 'feu', 0); boite((.235, 1.96, 0), (.006, .12, .12), 'feuille', 0)
def panneau_rue(): COURANT[0] = 'panneau-rue'; tour([(0, 0), (.07, 0), (.07, .03), (.035, .06), (.030, 2.75), (.05, 2.78), (0, 2.84)], 'fonte', 16, axe='y'); boite((.38, 2.58, 0), (.72, .20, .022), 'teinte2', .004); boite((.38, 2.58, 0), (.64, .035, .026), 'blanc', 0); boite((0, 2.34, .38), (.022, .20, .72), 'teinte2', .004); boite((0, 2.34, .38), (.026, .035, .64), 'blanc', 0)
def boite_lettres(): COURANT[0] = 'boite-lettres'; boite((0, .62, 0), (.50, .88, .40), 'clignotant', .05, 4); boite((0, .10, 0), (.34, .20, .28), 'fonte', .01); boite((0, .92, .203), (.34, .035, .012), 'sombre', .003); boite((0, .62, .204), (.26, .20, .006), 'blanc', .003); tour([(0, .210), (.012, .210), (.014, .20)], 'chrome', 12, axe='z', c=(.17, .40, 0)); boite((0, .965, .215), (.42, .012, .05), 'clignotant', .004, tourne=rot('X', 18))
def bouche_incendie():
    COURANT[0] = 'bouche-incendie'; tour([(0, 0), (.16, 0), (.16, .04), (.10, .06), (.095, .48), (.125, .50), (.125, .54), (.10, .56), (.095, .66), (.06, .74), (.03, .76), (.03, .81), (0, .82)], 'rouge', 28, axe='y')
    for s in (1, -1): tour([(0, s * .19), (.055, s * .19), (.06, s * .165), (.045, s * .15), (.045, 0)], 'rouge', 20, c=(0, .42, 0))
    tour([(0, .20), (.07, .20), (.075, .17), (.058, .155), (.058, 0)], 'rouge', 20, axe='z', c=(0, .36, 0)); [tour([(0, .02), (.014, .02), (.014, 0)], 'fonte', 6, axe='y', c=(math.cos(a) * .112, .54, math.sin(a) * .112)) for a in np.linspace(0, 6.28, 8, endpoint=False)]
def arceaux(): COURANT[0] = 'arceaux'; [tube([(-.38, 0, z), (-.38, .62, z), (-.34, .78, z), (.34, .78, z), (.38, .62, z), (.38, 0, z)], .024, 'alu', 12) for z in (-.85, 0, .85)]; [boite((x, .008, 0), (.08, .016, 2.0), 'alu', .003) for x in (-.38, .38)]
def borne(): COURANT[0] = 'borne'; tour([(0, 0), (.085, 0), (.085, .78), (.10, .80), (.10, .84), (.06, .92), (0, .94)], 'fonte', 24, axe='y'); tour([(.0865, .66), (.0875, .66), (.0875, .72), (.0865, .72)], 'blanc', 24, axe='y', ferme=True)
def kiosque():
    COURANT[0] = 'kiosque'; N = 6
    for k in range(N):
        a = 2 * math.pi * (k + .5) / N; b = math.degrees(-a) + 90; c = Vector((math.cos(a) * 1.35, 0, math.sin(a) * 1.35)); r_ = rot('Y', b); ouv = k == 1
        boite(c + Vector((0, .50, 0)), (1.56, 1.0, .06), 'feuille', .006, tourne=r_)
        if not ouv: boite(c + Vector((0, 1.60, 0)), (1.40, 1.10, .02), 'papier', 0, tourne=r_); [boite(c + r_ @ Vector((-.50 + q * .25, 1.60, .035)), (.21, .9, .012), ['papier', 'rouge', 'teinte2', 'blanc', 'toile'][q], .002, tourne=r_) for q in range(5)]
        else: boite(c + r_ @ Vector((0, 1.02, .16)), (1.5, .05, .42), 'bois', .008, tourne=r_); [boite(c + r_ @ Vector((-.55 + q * .22, 1.08, .16 - .02 * (q % 2))), (.18, .06 + .02 * (q % 3), .26), ['papier', 'blanc', 'toile'][q % 3], .003, tourne=r_) for q in range(6)]
        e = 2 * math.pi * k / N; tube([(math.cos(e) * 1.55, 0, math.sin(e) * 1.55), (math.cos(e) * 1.55, 2.35, math.sin(e) * 1.55)], .045, 'feuille', 10, lisse=0)
    tour([(0, 2.22), (1.9, 2.26), (1.95, 2.34), (1.90, 2.42), (1.55, 2.56), (1.05, 2.95), (.55, 3.15), (.30, 3.22), (.30, 3.40), (.10, 3.55), (0, 3.75)], 'feuille', 48, axe='y'); tour([(0, 2.20), (.5, 2.20)], 'lampe', 24, axe='y')
def terrasse():   # un guéridon, deux chaises, un parasol
    COURANT[0] = 'terrasse'; tour([(0, .74), (.36, .74), (.37, .725), (.36, .71), (0, .71)], 'pierre', 40, axe='y'); tour([(.035, .71), (.03, .10), (.22, .03), (.24, 0)], 'fonte', 24, axe='y'); tube([(0, .74, 0), (0, 2.65, 0)], .022, 'alu', 12, lisse=0); P = 8; v, f = [(0, 2.62, 0)], []
    for k in range(P * 4):
        a = 2 * math.pi * k / (P * 4); d = .5 - .5 * math.cos(2 * math.pi * k / 4); v += [(math.cos(a) * .85 * (1 - .02 * d), 2.42 - .025 * d, math.sin(a) * .85 * (1 - .02 * d)), (math.cos(a) * 1.55 * (1 - .035 * d), 2.12 - .05 * d, math.sin(a) * 1.55 * (1 - .035 * d)), (math.cos(a) * 1.55 * (1 - .035 * d), 1.96 - .03 * d, math.sin(a) * 1.55 * (1 - .035 * d))]
    n_ = P * 4
    for k in range(n_): i, j = 1 + k * 3, 1 + ((k + 1) % n_) * 3; f += [(0, i, j), (i, i + 1, j + 1, j), (i + 1, i + 2, j + 2, j + 1)]
    modif(depuis('parasol', v, f, 'toile'), 'SOLIDIFY', thickness=.006); [tube([(0, 2.58, 0), (math.cos(a) * 1.5, 2.12, math.sin(a) * 1.5)], .008, 'bois', 6, lisse=0) for a in np.linspace(0, 2 * math.pi, P, endpoint=False)]
    for s in (1, -1):
        for x in (-.18, .18): tube([(x, 0, s * .98), (x, .45, s * .94), (x * 1.05, .84, s * 1.04)], .012, 'fonte', 8); tube([(x, 0, s * .60), (x, .44, s * .58)], .012, 'fonte', 8, lisse=0)
        boite((0, .455, s * .77), (.42, .022, .42), 'bois', .01, 2); [boite((0, .62 + k * .085, s * (.985 + .02 * k)), (.40, .05, .014), 'bois', .005, 1) for k in range(3)]
    tour([(0, .80), (.030, .80), (.034, .745), (0, .745)], 'blanc', 16, axe='y', c=(.15, 0, .10)); tour([(0, .80), (.030, .80), (.034, .745), (0, .745)], 'blanc', 16, axe='y', c=(-.12, 0, -.14))
def fontaine():
    COURANT[0] = 'fontaine'; tour([(0, .05), (2.85, .05), (2.85, .10), (2.55, .12), (2.55, .50), (2.62, .54), (2.62, .60), (2.30, .60), (2.28, .54), (2.28, .16), (0, .16)], 'pierre', 72, axe='y'); tour([(0, .43), (2.29, .43)], 'verre', 72, axe='y'); tour([(0, .18), (2.28, .18)], 'teinte2', 48, axe='y')
    tour([(.42, .16), (.42, .30), (.26, .42), (.20, .9), (.24, 1.2), (.34, 1.28), (1.10, 1.46), (1.18, 1.56), (1.12, 1.58), (.95, 1.50), (.22, 1.44), (.15, 1.75), (.17, 2.0), (.55, 2.12), (.60, 2.18), (.54, 2.19), (.10, 2.12), (.07, 2.35), (.10, 2.45), (0, 2.55)], 'pierre', 56, axe='y'); tour([(0, 1.535), (1.10, 1.545)], 'verre', 48, axe='y')
def horodateur(): COURANT[0] = 'horodateur'; boite((0, .78, 0), (.30, 1.56, .22), 'teinte2', .03, 3); boite((0, 1.38, .112), (.20, .12, .008), 'ecran', .003); boite((0, 1.14, .113), (.16, .10, .006), 'alu', .003); boite((0, .92, .113), (.12, .04, .01), 'sombre', .003); boite((0, 1.66, 0), (.34, .02, .30), 'plastique', .004, tourne=rot('X', 20)); boite((0, 1.60, 0), (.04, .10, .04), 'plastique', 0)
def rocher():   # un bloc, pour les prés et les rives
    COURANT[0] = 'rocher'; bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=1); o = bpy.context.object
    from mathutils import noise
    for v in o.data.vertices: p = v.co.copy(); d = p.normalized(); k = 1 + .30 * noise.noise(d * 1.3) + .14 * noise.noise(d * 3.1 + Vector((4, 0, 0))) + .06 * abs(noise.noise(d * 7)); v.co = Vector((d.x * k * .9, d.y * k * .7, max(-.35, d.z * k * .55)))
    for n in MAT: o.data.materials.append(bpy.data.materials[n])
    for p in o.data.polygons: p.material_index = M['pierre']; p.use_smooth = True
    ranger(o, 'rocher')
for n_, f_ in {'banc-pierre': banc_pierre, 'banc-droit': banc_droit, 'banc-rond': banc_rond, 'banc-double': banc_double, 'lampadaire-moderne': lampadaire_moderne, 'lampadaire-globe': lampadaire_globe, 'poubelle-tri': poubelle_tri, 'jardiniere-ronde': jardiniere_ronde, 'haie': haie, 'abribus': abribus, 'feu-tricolore': feu_tricolore, 'panneau-rue': panneau_rue, 'boite-lettres': boite_lettres, 'bouche-incendie': bouche_incendie, 'arceaux': arceaux, 'borne': borne, 'kiosque': kiosque, 'terrasse': terrasse, 'fontaine': fontaine, 'horodateur': horodateur, 'rocher': rocher}.items(): FAIRE[n_] = f_; FICHES_MOBILIER.append(n_)
