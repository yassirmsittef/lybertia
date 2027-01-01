// Ce qu'on peut faire avec les objets du Monde (D71). Module pur : quel objet, quel geste, et où l'on se met. Le Monde (monde.js) les joue ;
// le Relais (src/gestes.js) ne retient que la place prise et l'état d'un objet. Repère d'un objet : x en largeur, z devant lui.
const places = (xs, y, z = 0, tour = 0) => xs.map((x) => [x, y, z, tour]);
// [x, hauteur de l'assise, z, de combien on est tourné par rapport à l'objet]
export const SIEGES = Object.freeze({
  chaise: places([0], 0.46, -0.02), 'chaise-coque': places([0], 0.45, 0), 'fauteuil-bureau': places([0], 0.49, 0), fauteuil: places([0], 0.43, -0.02), tabouret: places([0], 0.76),
  canape: places([-0.66, 0, 0.66], 0.44, 0.04), 'canape-cuir': places([-0.76, 0, 0.76], 0.44, 0.04), banc: places([-0.58, 0, 0.58], 0.45), 'banc-droit': places([-0.55, 0, 0.55], 0.46), 'banc-pierre': places([-0.6, 0, 0.6], 0.47),
  'banc-double': [...places([-0.6, 0, 0.6], 0.46, 0.22), ...places([-0.6, 0, 0.6], 0.46, -0.22, Math.PI)], 'banc-rond': Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 4; return [Math.sin(a) * 1.1, 0.46, Math.cos(a) * 1.1, a]; }),
  abribus: places([-1.1, -0.45, 0.2], 0.485, -0.34), terrasse: [[0, 0.466, 0.77, Math.PI], [0, 0.466, -0.77, 0]],
});
export const COUCHES = Object.freeze({ lit: places([-0.42, 0.42], 0.60, 0) });
export const HANCHE = 0.075;   // des hanches à l'assise
export const CONDUITS = Object.freeze({ voiture: 'voiture', citadine: 'voiture', berline: 'voiture', suv: 'voiture', sportive: 'voiture', pickup: 'voiture', fourgon: 'voiture', taxi: 'voiture', moto: 'voiture', scooter: 'voiture', velo: 'velo', 'velo-ville': 'velo', vtt: 'velo' });
// objet → l'action (le mot affiché vient de monde.js). portee : à combien de mètres on l'atteint.
const ACTIONS = Object.freeze({
  'lampe-pied': 'lumiere', interrupteur: 'lumiere', television: 'ecran', bureau: 'ordinateur', etagere: 'lire', archives: 'lire', kiosque: 'lire', 'tableau-blanc': 'lire', cuisine: 'cafe', 'fontaine-eau': 'boire', fontaine: 'eau',
  'tapis-course': 'courir', 'boite-lettres': 'courrier', 'panneau-rue': 'carte', horodateur: 'carte', comptoir: 'accueil', serveur: 'ordinateur', tapis: 'danser', armoire: 'habits', 'porte-manteau': 'habits',
});
const LARGES = { kiosque: 2.9, fontaine: 4.2, comptoir: 2.8, cuisine: 2.3, voiture: 2.6, citadine: 2.5, berline: 2.7, suv: 2.7, sportive: 2.6, pickup: 2.8, fourgon: 3, taxi: 2.7, bureau: 1.9, archives: 1.7, etagere: 1.8, armoire: 1.7, 'banc-rond': 2.2, 'banc-double': 1.9, abribus: 2.6, canape: 2, 'canape-cuir': 2, lit: 2.3, terrasse: 1.9, tableau: 1.5, tapis: 1.1 };
export const actionDe = (objet) => (SIEGES[objet] ? 'asseoir' : COUCHES[objet] ? 'allonger' : CONDUITS[objet] ? 'conduire' : ACTIONS[objet] ?? null);
export const tous = () => [...new Set([...Object.keys(SIEGES), ...Object.keys(COUCHES), ...Object.keys(CONDUITS), ...Object.keys(ACTIONS)])];
// La place n d'un objet, dans le Monde : où, à quelle hauteur sont les hanches, et vers où l'on regarde.
export function placeDe(o, n = 0) {
  const l = SIEGES[o.objet] ?? COUCHES[o.objet], p = l?.[n]; if (!p) return null; const e = o.ech ?? 1, c = Math.cos(o.rot), s = Math.sin(o.rot), x = p[0] * e, z = p[2] * e;
  return { x: o.x + c * x + s * z, z: o.z - s * x + c * z, y: o.y + p[1] * e + (SIEGES[o.objet] ? HANCHE : 0.12), angle: o.rot + p[3], pose: SIEGES[o.objet] ? 'assis' : 'couche' };
}
export const placesDe = (o) => (SIEGES[o.objet] ?? COUCHES[o.objet] ?? []).map((_, n) => placeDe(o, n));
// Ce que l'on vise : l'objet utile le plus proche, devant soi. liste : des objets posés ; prise(place) : quelqu'un y est déjà.
export function viser(liste, { x, z, y, regard }, prise = () => false) {
  const dx = -Math.sin(regard), dz = -Math.cos(regard); let m = null, mieux = Infinity;
  for (const o of liste) {
    const action = actionDe(o.objet); if (!action || o.absent || Math.abs(o.x - x) > 5 || Math.abs(o.z - z) > 5 || o.y - y > 2.2 || y - o.y > 0.9) continue; const portee = LARGES[o.objet] ?? 1.55, l = Math.hypot(o.x - x, o.z - z); if (l > portee) continue;
    const devant = l < 0.35 ? 1 : ((o.x - x) * dx + (o.z - z) * dz) / l; if (devant < (action === 'danser' ? -2 : 0.35)) continue; let place = null;
    if (action === 'asseoir' || action === 'allonger') { let d2 = Infinity; for (const p of placesDe(o)) { const d = Math.hypot(p.x - x, p.z - z); if (d < d2 && !prise(p)) { d2 = d; place = p; } } if (!place) continue; }
    const note = l / portee + (1 - devant) * 0.9 + (action === 'danser' ? 1.2 : 0); if (note < mieux) { mieux = note; m = { o, action, place }; }
  }
  return m;
}
// Où le Monde met quelqu'un dont le Relais dit seulement « à cet étage » : un siège, toujours le même pour lui, sinon debout à un endroit libre.
export function placeParDefaut(decor, graine, pose, libre) {
  const l = decor.flatMap((o) => (pose === 'couche' ? COUCHES[o.objet] : SIEGES[o.objet]) ? placesDe(o) : []);
  if ((pose === 'assis' || pose === 'couche') && l.length) return l[graine % l.length];
  for (let k = 0; k < 40; k += 1) { const p = libre((graine + k * 7) % 97); if (p) return { ...p, pose: pose === 'assis' || pose === 'couche' ? 'debout' : pose }; } return null;   // sans siège libre, on reste debout : jamais assis dans le vide
}
// Où écrire les paroles à l'écran : chaque bulle au-dessus de celui qui parle ({ x, y } : sa pointe ; w, h : sa taille), sans en
// couvrir une autre ni sortir de l'écran ; pris : ce qui est déjà écrit là (les panneaux). La première servie ne bouge pas, les
// suivantes montent au-dessus d'elle ; null : plus de place. Rend, dans le même ordre, { x0, x1, y0, y1 }.
export function placerBulles(bulles, { largeur, hauteur, pris = [], marge = 6 }) {
  const poses = [...pris];
  return bulles.map(({ x, y, w, h }) => {
    const cx = Math.max(w / 2 + marge, Math.min(largeur - w / 2 - marge, x)); let bas = Math.min(y, hauteur - marge);
    for (let essai = 0; essai < 12; essai += 1) {
      const b = { x0: cx - w / 2, x1: cx + w / 2, y0: bas - h, y1: bas }; if (b.y0 < marge) return null;
      const gene = poses.find((p) => p.x0 < b.x1 + marge && b.x0 < p.x1 + marge && p.y0 < b.y1 + marge && b.y0 < p.y1 + marge); if (!gene) { poses.push(b); return b; }
      bas = gene.y0 - marge - 0.01;
    }
    return null;
  });
}
// Ce qui glisse (une porte) : de x vers sa cible, départ et arrivée en douceur, jamais au-delà. Un ressort amorti juste ce qu'il
// faut, résolu exactement : même course à 30 ou à 120 images par seconde. Rend [position, vitesse].
export function glisser(x, v, cible, dt, raideur = 8) {
  const y = x - cible, e = Math.exp(-raideur * dt), k = (v + raideur * y) * dt, X = (y + k) * e, V = (v - k * raideur) * e;
  return Math.abs(X) < 0.002 && Math.abs(V) < 0.02 ? [cible, 0] : [cible + X, V];
}
// La cabine d'un ascenseur : elle prend de la vitesse, freine avant l'étage, et se pose sans à-coup. Rend [hauteur, vitesse].
export function monterCabine(y, v, cible, dt, { acc = 2.5, max = 4.2 } = {}) {
  const pas = Math.max(1, Math.ceil(dt / 0.004)), h = dt / pas;
  for (let k = 0; k < pas; k += 1) { const d = cible - y, l = Math.abs(d); if (l < 0.003) return [cible, 0]; v = Math.min(Math.max(0, v) + acc * h, max, Math.sqrt(2 * acc * l), l * 5 + 0.01); y += Math.sign(d) * Math.min(l, v * h); }
  return [y, v];
}
// Le pied suit le sol : exactement sur une pente ; une marche (un saut du sol que la pente n'explique pas) se rattrape en douceur
// par l'œil : reste (m) est ce qu'il lui manque encore. avance : la distance faite à plat pendant l'image. Rend le nouveau reste.
export function rattraperMarche(reste, monte, avance, dt) {
  const saut = Math.abs(monte) > avance * 0.65 + 0.01 ? monte : 0;   // les pentes où l'on marche montent de 60 % au plus
  return Math.max(-0.6, Math.min(0.6, reste - saut)) * Math.exp(-dt * 12);
}

// ——— L'allure ———
// Des paliers, du plus léger au plus fin : { pixels, qualite }. On mesure par fenêtres d'une demi-seconde, et on descend tout de suite quand l'appareil
// peine (de plusieurs crans s'il peine beaucoup) ; on ne remonte qu'après six secondes d'aisance, et jamais vers un palier qui vient d'échouer.
// Un appareil qui se limite lui-même à 30 images par seconde (économie de batterie) n'est pas un appareil qui peine : descendre n'y change rien.
export function creerAllure(paliers, depart) {
  const a = { n: depart, cible: 16.7, ms: 0 }; let d = [], somme = 0, repos = 0.6, aise = 0, avant = null; const echecs = new Map(); let horloge = 0;
  // ms : la durée de la dernière image ; plein : les pixels qu'aurait l'image à sa pleine finesse. Rend vrai quand le palier change.
  a.mesurer = (ms, plein = Infinity) => {
    horloge += ms / 1000; if (repos > 0) { repos -= ms / 1000; return false; }
    d.push(ms); somme += ms; if (d.length < 6 || somme < 500) return false;
    const m = d.sort((x, y) => x - y)[d.length >> 1], n = a.n; a.ms = m; const duree = somme / 1000; d = []; somme = 0;
    if (avant && m > 30.5 && m < 36 && Math.abs(m - avant.ms) < 1.5) { a.cible = 33.4; echecs.clear(); } avant = null;
    if (m > a.cible * 1.4 && a.n > 0) {
      const pas = m > a.cible * 4 ? 3 : m > a.cible * 2.2 ? 2 : 1; echecs.set(n, horloge); let p = n;
      for (let k = 0; k < pas && p > 0; k += 1) { p -= 1; while (p > 0 && paliers[p].qualite === paliers[n].qualite && paliers[p].pixels >= plein) p -= 1; }   // un palier qui ne changerait rien à cette taille d'écran
      a.n = p; aise = 0; avant = { ms: m };
    } else if (m < a.cible * 1.08) { aise += duree; const h = echecs.get(n + 1); if (aise > 6 && n + 1 < paliers.length && paliers[n].pixels < plein && (h === undefined || horloge - h > 90)) { a.n = n + 1; aise = 0; } } else aise = 0;
    if (a.n !== n) { repos = 0.35; return true; } return false;
  };
  return a;
}
