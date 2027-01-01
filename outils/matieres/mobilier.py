# Le mobilier du Monde (D69), lu par objets.py : la rue, les salles, les toits. Mêmes axes, mêmes matières.
def lampadaire():
    COURANT[0] = 'lampadaire'
    tour([(0, .0), (.17, 0), (.17, .03), (.12, .05), (.105, .10), (.10, .34), (.075, .40), (.062, .46), (.052, .60), (.044, 2.2), (.040, 3.6), (.034, 4.18)], 'fonte', 28, axe='y')
    for y, q in ((.46, .074), (.62, .060), (3.55, .050)): tour([(q - .02, y - .02), (q, y - .012), (q, y + .012), (q - .02, y + .02)], 'fonte', 28, axe='y')
    tube([(0, 4.10, 0), (0, 4.42, 0), (0, 4.62, .10), (0, 4.66, .30), (0, 4.62, .46)], .024, 'fonte', 12); tube([(0, 4.12, 0), (0, 4.30, .10), (0, 4.46, .16), (0, 4.60, .22)], .010, 'fonte', 8)
    tour([(0, .16), (.03, .15), (.04, .10), (.10, .07), (.20, .0), (.215, -.02), (.205, -.03)], 'fonte', 32, axe='y', c=(0, 4.50, .46)); tour([(.200, -.028), (.14, -.052), (0, -.066)], 'lampe', 32, axe='y', c=(0, 4.50, .46))
    boite((0, .82, .052), (.07, .16, .012), 'plaque', .004)
def banc():
    COURANT[0] = 'banc'
    for k in range(5): boite((0, .435 - .004 * k, -.19 + k * .092), (1.86, .034, .080), 'bois', .008, 2)
    for k in range(3): boite((0, .56 + k * .105, -.265 - k * .030), (1.86, .085, .030), 'bois', .008, 2, tourne=rot('X', -15))
    for x in (-.78, .78):
        tube([(x, .0, .20), (x, .22, .17), (x, .40, .19)], .019, 'fonte', 10); tube([(x, .0, -.30), (x, .22, -.21), (x, .41, -.22), (x, .62, -.285), (x, .84, -.345)], .019, 'fonte', 10); tube([(x, .40, .19), (x, .405, 0), (x, .41, -.22)], .019, 'fonte', 10, lisse=0)
        tube([(x, .41, .20), (x, .56, .22), (x, .645, .14), (x, .655, -.05), (x, .63, -.28)], .016, 'fonte', 10)
        for z in (.20, -.30): tour([(0, .012), (.035, .012), (.038, 0)], 'fonte', 16, axe='y', c=(x, 0, z))
def poubelle():
    COURANT[0] = 'poubelle'; tour([(0, .04), (.21, .04), (.22, .06), (.235, .78), (.245, .80), (.235, .82), (.20, .80), (.19, .10), (0, .10)], 'fonte', 36, axe='y')
    for k in range(18): a = 2 * math.pi * k / 18; boite((math.cos(a) * .238, .42, math.sin(a) * .238), (.030, .64, .014), 'bois', .004, 1, tourne=rot('Y', -math.degrees(a) + 90))
    tour([(.28, .93), (.27, .95), (.10, 1.0), (0, 1.005)], 'fonte', 36, axe='y'); [tube([(math.cos(a) * .22, .80, math.sin(a) * .22), (math.cos(a) * .24, .94, math.sin(a) * .24)], .010, 'fonte', 8, lisse=0) for a in (0, 2.09, 4.19)]
def jardiniere():
    COURANT[0] = 'jardiniere'; o = boite((0, .30, 0), (1.5, .60, 1.5), 'pierre', .03, 3); percer(o, boite((0, .62, 0), (1.26, .30, 1.26), 'sombre', 0)); boite((0, .48, 0), (1.26, .06, 1.26), 'sombre', 0); g = np.random.default_rng(5)
    for k in range(520):
        x, z = g.uniform(-.60, .60, 2); h = .35 + .42 * g.random() * (1 - .5 * max(abs(x), abs(z)) / .6); a = g.uniform(0, 6.28); t = g.uniform(.2, .9); l = g.uniform(.05, .10); c = Vector((x, .50, z)); e = c + Vector((math.cos(a) * h * t * .55, h * .9, math.sin(a) * h * t * .55)); w = Vector((-math.sin(a), 0, math.cos(a))) * l * .42; mi = c * .45 + e * .55 + Vector((0, .06, 0))
        depuis('f', [c, mi + w, e, mi - w], [(0, 1, 2, 3)], 'feuille', False)
def table():   # une table ronde et ses chaises : les salles de réunion
    COURANT[0] = 'table'; tour([(0, .74), (1.22, .74), (1.25, .735), (1.25, .712), (1.20, .70), (0, .70)], 'bois', 64, axe='y'); tour([(.0, .0), (.46, .0), (.46, .02), (.14, .05), (.09, .12), (.085, .60), (.22, .70)], 'fonte', 40, axe='y')
def chaise():
    COURANT[0] = 'chaise'; coussin((0, .455, 0), (.46, .055, .45), 'toile', 2, pli=.6); o = nappe([[.0, (0, 0), (.20, 0), (.225, .02), (.20, .03), (0, .03)], [.17, (0, 0), (.21, 0), (.235, .018), (.21, .028), (0, .028)], [.34, (0, .02), (.19, .02), (.21, .034), (.19, .046), (0, .046)]], 'bois', n=2)
    for v in o.data.vertices: x, y, z = v.co.x, v.co.z, -v.co.y; v.co = V((x, .60 + z, -.215 - y - .10 * z - .10 * x * x * -3))
    for s in (1, -1): tube([(s * .19, .44, .18), (s * .215, .0, .22)], .013, 'bois', 10, rs=[.016, .010], lisse=0); tube([(s * .19, .95, -.285), (s * .195, .70, -.235), (s * .19, .44, -.19), (s * .215, .0, -.25)], .013, 'bois', 10, rs=[.010, .014, .016, .010])
def canape():
    COURANT[0] = 'canape'; coussin((0, .26, 0), (2.02, .18, .86), 'toile', 3, pli=.7)
    for x in (-.49, .49): coussin((x, .41, .04), (.95, .17, .74), 'toile', 3, pli=.5); coussin((x, .65, -.31), (.93, .44, .18), 'toile', 3, tourne=rot('X', -12), pli=.45)
    for x in (-1.04, 1.04): coussin((x, .42, 0), (.14, .42, .86), 'toile', 3, pli=.6)
    for x in (-.9, .9): [tube([(x, .18, z), (x * 1.02, 0, z * 1.05)], .016, 'bois', 10, rs=[.02, .012], lisse=0) for z in (.34, -.34)]
def etagere():
    COURANT[0] = 'etagere'; g = np.random.default_rng(11); L, H, D = 2.4, 2.2, .34
    for x in (-L / 2, 0, L / 2): boite((x, H / 2, 0), (.035, H, D), 'bois', .004, 1)
    for k in range(6): boite((0, .03 + k * (H - .06) / 5, 0), (L, .032, D), 'bois', .003, 1)
    boite((0, H / 2, -D / 2 + .008), (L, H, .012), 'bois', 0)
    for k in range(5):
        for c in (-1, 1):
            x = c * L / 4 - L / 4 + .035; fin = c * L / 4 + L / 4 - .04
            while x < fin - .03:
                if g.random() < .07: x += g.uniform(.06, .2); continue
                w = g.uniform(.018, .046); h = g.uniform(.20, .34); d = g.uniform(.17, .24); boite((x + w / 2, .05 + k * (H - .06) / 5 + h / 2, .02), (w * .94, h, d), g.choice(['rouge', 'teinte2', 'papier', 'cuir', 'plastique', 'feuille', 'toile', 'papier']), .002, 1); x += w
def ecranmural():
    COURANT[0] = 'bureau'; boite((0, .735, 0), (1.8, .030, .80), 'bois', .005); [boite((x, .36, 0), (.04, .72, .72), 'fonte', .004) for x in (-.80, .80)]; boite((0, 1.10, -.16), (.82, .48, .025), 'plastique', .008); boite((0, 1.10, -.146), (.79, .45, .004), 'ecran', 0); boite((0, .84, -.18), (.05, .16, .03), 'alu', .006); boite((0, .757, -.16), (.28, .010, .20), 'alu', .004); boite((0, .758, .12), (.44, .014, .14), 'alu', .004); boite((.60, .78, .05), (.22, .05, .30), 'papier', .003)
def climatiseur():   # les machines des toits
    COURANT[0] = 'clim'; boite((0, .08, 0), (2.4, .10, 1.3), 'fonte', .01); boite((0, .70, 0), (2.3, 1.15, 1.2), 'alu', .03, 2)
    for x in (-.56, .56):
        tour([(.46, .0), (.46, .10), (.43, .10), (.43, .0)], 'fonte', 36, axe='y', c=(x, 1.275, 0)); tour([(0, .02), (.43, .02)], 'sombre', 36, axe='y', c=(x, 1.275, 0)); tour([(0, .07), (.09, .07), (.10, .04)], 'fonte', 20, axe='y', c=(x, 1.275, 0))
        for k in range(5): boite((x + math.cos(k * 1.257) * .24, 1.335, math.sin(k * 1.257) * .24), (.34, .012, .12), 'fonte', .003, 1, tourne=rot('Y', -72 * k) @ rot('X', 22))
        for q in (.14, .24, .34): tour([(q, .098), (q + .008, .104), (q + .016, .098)], 'fonte', 36, axe='y', c=(x, 1.275, 0))
    for z in (.605, -.605): [boite((0, .25 + k * .070, z), (2.1, .030, .03), 'fonte', .002, 1, tourne=rot('X', 25 if z > 0 else -25)) for k in range(12)]
    tube([(1.15, .45, .2), (1.45, .45, .2), (1.50, .40, .2), (1.50, .0, .2)], .05, 'alu', 12)
def edicule():   # la sortie de l'escalier sur le toit, sa porte, une antenne
    COURANT[0] = 'edicule'; boite((0, 1.3, 0), (2.8, 2.6, 2.2), 'pierre', .02); boite((0, 2.66, 0), (3.1, .12, 2.5), 'fonte', .02); boite((.5, 1.05, 1.11), (.95, 2.1, .06), 'fonte', .01); boite((.5, 1.45, 1.145), (.5, .7, .01), 'verre', 0); boite((.86, 1.05, 1.16), (.03, .18, .05), 'chrome', .008); boite((.5, 2.35, 1.18), (.25, .10, .14), 'lampe', .03)
    tube([(-1.0, 2.7, -.6), (-1.0, 5.6, -.6)], .03, 'alu', 10, rs=[.04, .015], lisse=0); [tube([(-1.0 - .5 * f, y, -.6), (-1.0 + .5 * f, y, -.6)], .010, 'alu', 8, lisse=0) for y, f in ((4.2, 1), (4.5, .85), (4.8, .7), (5.1, .55))]
def entree():   # l'entrée d'un immeuble : deux battants de verre, un auvent, deux bacs ; posée contre la façade, vers +z
    COURANT[0] = 'entree'
    for x in (-1.5, 1.5): boite((x, 1.35, 0), (.12, 2.7, .30), 'fonte', .01)
    boite((0, 2.66, 0), (3.12, .14, .30), 'fonte', .01); boite((0, .03, .25), (3.4, .06, .9), 'pierre', .01)
    boite((0, 2.60, .02), (2.9, .05, .10), 'fonte', .004)   # le rail ; les deux battants (interieur.py) coulissent dessus
    boite((0, 2.96, .95), (4.2, .12, 2.2), 'fonte', .02); boite((0, 2.895, .95), (3.9, .02, 1.95), 'blanc', .002); [tour([(0, -.004), (.07, 0), (.085, .012)], 'lampe', 20, axe='y', c=(x, 2.878, .95)) for x in (-1.2, 0, 1.2)]; [tube([(x, 3.02, 1.85), (x, 4.1, .05)], .014, 'alu', 8, lisse=0) for x in (-1.85, 1.85)]
def gardecorps():   # deux mètres de garde-corps
    COURANT[0] = 'gardecorps'; tube([(-1, 1.05, 0), (1, 1.05, 0)], .022, 'alu', 10, lisse=0); tube([(-1, .12, 0), (1, .12, 0)], .012, 'alu', 8, lisse=0); boite((-1, .53, 0), (.04, 1.06, .03), 'alu', .004); boite((0, .58, 0), (1.94, .84, .012), 'verre', 0)
def luminaire():   # la suspension des salles
    COURANT[0] = 'luminaire'; tube([(0, 0, 0), (0, 1.6, 0)], .006, 'plastique', 6, lisse=0); tour([(.03, .0), (.05, -.02), (.30, -.22), (.32, -.26), (.31, -.262), (.045, -.03)], 'fonte', 40, axe='y'); tour([(0, -.23), (.29, -.235)], 'lampe', 40, axe='y')
def ponton():
    COURANT[0] = 'mat'; tour([(0, 0), (.55, 0), (.55, .25), (.40, .30), (.16, .42), (.13, 1.2), (.07, 8.9), (0, 8.95)], 'alu', 24, axe='y')
def echafaudage():   # une travée de 2,5 m, deux étages : montants, lisses, planchers, croix
    COURANT[0] = 'echafaudage'
    for x in (-1.25, 1.25):
        for z in (-.45, .45): tube([(x, 0, z), (x, 4.0, z)], .024, 'alu', 8, lisse=0); tour([(0, .02), (.07, .02), (.075, 0)], 'fonte', 12, axe='y', c=(x, 0, z))
        for y in (1.95, 3.95): tube([(x, y, -.45), (x, y, .45)], .020, 'alu', 8, lisse=0)
    for y in (1.95, 2.45, 2.95, 3.95): tube([(-1.25, y, .45), (1.25, y, .45)], .018, 'alu', 8, lisse=0)
    for y in (.05, 2.0): tube([(-1.25, y, -.45), (1.25, y + 1.9, -.45)], .016, 'alu', 6, lisse=0)
    for k in range(4): [boite((0, y, -.34 + k * .225), (2.46, .035, .21), 'bois', .004, 1) for y in (2.0, 4.0)]
def grue():   # une grue à tour de 26 m, flèche de 20 m
    COURANT[0] = 'grue'; L = .55
    boite((0, .4, 0), (3.2, .8, 3.2), 'pierre', .05)
    for x in (-L, L): [tube([(x, .8, z), (x, 24.5, z)], .055, 'clignotant', 6, lisse=0) for z in (-L, L)]
    for k in range(20):
        y = .8 + k * 1.185; s = 1 if k % 2 else -1
        for a, b in (((-L, -L), (L, -L)), ((L, -L), (L, L)), ((L, L), (-L, L)), ((-L, L), (-L, -L))): tube([(a[0], y, a[1]), (b[0], y, b[1])], .026, 'clignotant', 5, lisse=0); p, q = (a, b) if s > 0 else (b, a); tube([(p[0], y, p[1]), (q[0], y + 1.185, q[1])], .022, 'clignotant', 5, lisse=0)
    boite((.2, 24.9, .95), (1.1, 1.7, 1.1), 'blanc', .06, 3); boite((.2, 25.1, 1.51), (.9, .9, .02), 'verre', 0); boite((0, 24.7, 0), (1.6, .4, 1.6), 'fonte', .04)
    for z0, z1, n in ((1.0, 20.0, 16), (-1.0, -7.0, 5)):
        for x, y in ((-.5, 25.3), (.5, 25.3), (0, 26.3)): tube([(x, y, z0), (x, y if z1 < 0 else y - .0, z1)], .042, 'clignotant', 6, lisse=0)
        for k in range(n):
            a, b = z0 + (z1 - z0) * k / n, z0 + (z1 - z0) * (k + 1) / n
            for x in (-.5, .5): tube([(x, 25.3, a), (0, 26.3, (a + b) / 2)], .020, 'clignotant', 5, lisse=0); tube([(0, 26.3, (a + b) / 2), (x, 25.3, b)], .020, 'clignotant', 5, lisse=0)
            tube([(-.5, 25.3, a), (.5, 25.3, b)], .018, 'clignotant', 5, lisse=0)
    tube([(0, 25, 0), (0, 29.5, 0)], .08, 'clignotant', 6, lisse=0); tube([(0, 29.5, 0), (0, 26.3, 13)], .020, 'fonte', 5, lisse=0); tube([(0, 29.5, 0), (0, 26.3, -6.6)], .020, 'fonte', 5, lisse=0)
    [boite((0, 24.7, -5.4 - k * .75), (1.1, 1.5, .62), 'pierre', .04) for k in range(2)]; boite((0, 25.05, 12.5), (.9, .25, .9), 'fonte', .04); [tube([(x, 25, 12.5), (x, 9.0, 12.5)], .012, 'fonte', 4, lisse=0) for x in (-.12, .12)]; boite((0, 8.7, 12.5), (.4, .6, .3), 'clignotant', .05); tube([(0, 8.4, 12.5), (.12, 8.1, 12.5), (0, 7.95, 12.5), (-.12, 8.05, 12.5)], .04, 'fonte', 8)
for n_, f_ in dict(echafaudage=echafaudage, grue=grue, lampadaire=lampadaire, banc=banc, poubelle=poubelle, jardiniere=jardiniere, table=table, chaise=chaise, canape=canape, etagere=etagere, bureau=ecranmural, clim=climatiseur, edicule=edicule, entree=entree, gardecorps=gardecorps, luminaire=luminaire).items():
    FAIRE[n_] = f_; FICHES_MOBILIER = globals().setdefault('FICHES_MOBILIER', []); FICHES_MOBILIER.append(n_)
