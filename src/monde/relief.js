// Le relief du Pays (D60) : une île d'environ 9 km, avec ses montagnes, ses forêts, ses lacs, ses plages, et la mer tout autour.
//   · Module PUR, en entiers, sans import de node: ni Math.random, ni sinus : le Relais (où l'on peut marcher), le kit (ce
//     que lit une IA) et le Monde 3D (ce qu'on voit) calculent exactement le même pays.
//   · La PLAINE : un disque de 2,2 km de rayon, plat (altitude 0). C'est là que s'ouvrent les quartiers et que l'on bâtit.
//     Au-delà, les TERRES SAUVAGES : on y va librement, personne n'y loue ni n'y bâtit de parcelle.
//   · Unités : positions en DÉCIMÈTRES (comme carte.js), altitudes en CENTIMÈTRES. Le niveau de la mer et du fleuve : −120 cm.
//   · Le fleuve vient de carte.js ; des PONTS fixes le traversent : sans eux, « aller partout » s'arrêterait à la rive.
import { BORNE_DM, QUARTIER_DM, distanceEauCm, fleuveACm, fleuveBCm, isqrt } from './carte.js';

export const PLAINE_DM = 22_000;        // rayon de la plaine constructible
export const NIVEAU_EAU_CM = -120;      // la surface de la mer et du fleuve
export const LACS = Object.freeze([
  { nom: 'lac des Cimes', x: -24_500, z: -21_000, r: 1500, niveau: 9000 }, { nom: 'lac du Nord', x: 8000, z: -31_500, r: 2300, niveau: 2600 },
  { nom: 'lac de l’Ouest', x: -33_500, z: 9500, r: 1700, niveau: 1800 }, { nom: 'lac du Levant', x: 26_500, z: 27_000, r: 1300, niveau: 4200 },
].map((l) => Object.freeze(l)));
// Les massifs : centre, rayon, hauteur ajoutée au plus (cm).
const MASSIFS = [{ x: -27_500, z: -25_000, r: 17_500, h: 78_000 }, { x: 29_500, z: 21_500, r: 11_000, h: 30_000 }, { x: 25_000, z: -27_000, r: 9500, h: 36_000 }, { x: -21_000, z: 33_000, r: 8000, h: 16_000 }];

// ——— Le bruit, en entiers : 0 à 1023 ———
const hasard = (i, j, s) => {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) & 1023;
};
export { hasard };
const lisse = (t) => Math.floor((t * t * (3072 - 2 * t)) / 1_048_576);   // 0..1024 → 0..1024, pente nulle aux bouts
export function bruit(x, z, pas, s) {
  const i = Math.floor(x / pas), j = Math.floor(z / pas);
  const u = lisse(Math.floor(((x - i * pas) * 1024) / pas)), v = lisse(Math.floor(((z - j * pas) * 1024) / pas));
  const a = hasard(i, j, s), b = hasard(i + 1, j, s), c = hasard(i, j + 1, s), d = hasard(i + 1, j + 1, s);
  return Math.floor((a * (1024 - u) * (1024 - v) + b * u * (1024 - v) + c * (1024 - u) * v + d * u * v) / 1_048_576);
}
// De 0 (à a) à 1024 (à b), en douceur.
export function rampe(v, a, b) { return v <= a ? 0 : v >= b ? 1024 : lisse(Math.floor(((v - a) * 1024) / (b - a))); }
const crete = (b) => 1023 - Math.abs(2 * b - 1023);   // un bruit plié : des arêtes

// La côte : à quelle distance du centre commence la mer, dans cette direction.
const rivage = (x, z) => 43_300 + (bruit(x, z, 9000, 1) - 512) * 5 + (bruit(x, z, 2600, 2) - 512);
// Combien de dm de terre entre ce point et la mer (négatif : dans la mer).
export const terreFermeDm = (x, z) => rivage(x, z) - isqrt(x * x + z * z);

// Le lac où se trouve un point, ou null ; son bord ondule.
export const rayonLac = (l, x, z) => l.r + Math.floor(((bruit(x, z, 700, 7) - 512) * l.r) / 2600);
export function lacEn(x, z, marge = 0) {
  for (const l of LACS) {
    const dx = x - l.x, dz = z - l.z;
    if (Math.abs(dx) > l.r * 2 || Math.abs(dz) > l.r * 2) continue;
    if (isqrt(dx * dx + dz * dz) < rayonLac(l, x, z) + marge) return l;
  }
  return null;
}

// ——— Les cités (D60) : cinq villes dans les terres sauvages, à personne et à tous. Aucune route n'y mène : c'est aux
// citoyens de les relier. Leurs bâtiments arrêtent la marche comme celles du Centre.
// rayon (D111) : le rayon bâti, en dm. Un cœur de tours (COEUR_DM), puis des quartiers bas : des maisons, de petits immeubles, des
// jardins. Chaque ville a sa taille : elle s'arrête avant l'eau.
export const CITES = Object.freeze([
  { nom: 'Port-Levant', x: 35_000, z: -8000, niveau: 1750, graine: 41, rayon: 3400 }, { nom: 'Cap-Nord', x: 13_000, z: -28_500, niveau: 2800, graine: 42, rayon: 2900 }, { nom: 'Belle-Rive', x: -29_000, z: 11_000, niveau: 2150, graine: 43, rayon: 2600 },
  { nom: 'Port-Couchant', x: -35_000, z: -6000, niveau: 1820, graine: 44, rayon: 3200 }, { nom: 'Val-du-Sud', x: 6000, z: 34_000, niveau: 3450, graine: 45, rayon: 3600 },
].map((c) => Object.freeze(c)));
export const COEUR_DM = 2000;   // le cœur d'une cité, ses tours ; le terrain d'une cité est plat, et rejoint le relief en pente douce
export const TRAME_DM = 360;    // une rue tous les 36 m
const penteCite = (c) => Math.max(4200, c.rayon + 1700);
export const citeEn = (x, z, marge = 0) => CITES.find((c) => (x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) < (c.rayon + marge) * (c.rayon + marge)) ?? null;
// Une cité, îlot par îlot. Au cœur, une tour par îlot, les plus hautes au milieu ; autour, quatre maisons ou un petit immeuble ; un îlot
// laissé libre est un jardin. BATIMENTS_CITES : { cite, x, z, l, p, h (dm), forme 0..3, graine, cote } ; cote : le côté de la porte
// (0 à 3 : est, nord, ouest, sud), ou null au cœur (la porte tourne alors le dos au milieu de la ville).
const ILOTS = CITES.flatMap((c, n) => {
  const l = [], N = Math.floor(c.rayon / TRAME_DM), batir = (x, z, cote1, cote2, h, r, k, cote = null) => l.push({ cite: n, x, z, l: cote1, p: cote2, h, forme: r(6 + k) & 3, graine: r(7 + k), cote });
  for (let i = -N; i <= N; i += 1) for (let j = -N; j <= N; j += 1) {
    const x = c.x + i * TRAME_DM, z = c.z + j * TRAME_DM, d = isqrt(i * i * 129_600 + j * j * 129_600), r = (k) => hasard(i + 50, j + 50, c.graine * 10 + k);
    if (d > c.rayon - 160 || (i === 0 && j === 0)) continue;
    if (terreFermeDm(x, z) < 500 || lacEn(x, z, 260)) continue;
    if (d <= COEUR_DM - 160) {
      if (r(1) < 140 + Math.floor(d / 6)) { if (r(1) < 150) { l.push({ jardin: true, cite: n, x, z, graine: r(8) }); continue; } const a = 150 + Math.floor((r(2) * 70) / 1024); batir(x, z, a, 150 + Math.floor((r(3) * 70) / 1024), 150 + Math.floor((r(4) * 180) / 1024), r, 0); continue; }
      const coeur = 1024 - Math.floor((d * 1024) / COEUR_DM), cote = 130 + Math.floor((r(2) * 110) / 1024);
      batir(x, z, cote, r(3) < 400 ? cote : 130 + Math.floor((r(3) * 100) / 1024), 140 + Math.floor((r(4) * 260) / 1024) + Math.floor((Math.floor((coeur * coeur) / 1024) * (500 + r(5))) / 1024), r, 0);
    } else if (r(1) < 110) l.push({ jardin: true, cite: n, x, z, graine: r(8) });
    else if (r(1) < 400) batir(x, z, 140 + Math.floor((r(2) * 80) / 1024), 130 + Math.floor((r(3) * 80) / 1024), 114 + 36 * Math.floor((r(4) * 4) / 1024), r, 0, r(9) & 3);
    else for (let q = 0; q < 4; q += 1) {   // quatre maisons, chacune sur sa rue ; parfois une cour à la place de l'une
      const k = 20 + q * 10, sx = q & 1 ? 1 : -1, sz = q & 2 ? 1 : -1; if (r(k) < 110) { l.push({ jardin: true, cour: true, cite: n, x: x + sx * 62, z: z + sz * 62, graine: r(k + 5) }); continue; }
      batir(x + sx * 62, z + sz * 62, 92 + Math.floor((r(k + 1) * 14) / 1024), 92 + Math.floor((r(k + 2) * 14) / 1024), 80 + 36 * Math.floor((r(k + 3) * 2) / 1024), r, k, r(k + 4) < 512 ? (sx > 0 ? 0 : 2) : sz > 0 ? 3 : 1);
    }
  }
  return l;
}).map((b) => Object.freeze(b));
export const BATIMENTS_CITES = Object.freeze(ILOTS.filter((b) => !b.jardin)), JARDINS_CITES = Object.freeze(ILOTS.filter((b) => b.jardin));

// ——— L'altitude (cm) ———
export function altitudeCm(x, z) {
  const d = isqrt(x * x + z * z), eau = Math.floor(distanceEauCm(x * 10, z * 10) / 10);   // dm jusqu'au fleuve (négatif : dedans)
  if (d < PLAINE_DM && eau >= 0) return 0;
  const bord = rivage(x, z) - d;
  if (bord < 0) return Math.max(-6000, NIVEAU_EAU_CM - 20 + Math.floor((bord * 5) / 10));
  if (eau < 0) return Math.max(-520, -60 + Math.floor((eau * 10) / 6));
  const loin = rampe(d, PLAINE_DM, 29_000);
  let h = 250 + Math.floor(((bruit(x, z, 6200, 11) * 6 + bruit(x, z, 2100, 12) * 2 + bruit(x, z, 800, 13)) * 5000) / 9216);
  for (const m of MASSIFS) {
    const dx = x - m.x, dz = z - m.z, dm = isqrt(dx * dx + dz * dz);
    if (dm >= m.r) continue;
    const p = 1024 - rampe(dm, 0, m.r), forme = crete(bruit(x, z, 5200, 21)) * 8 + crete(bruit(x, z, 2300, 22)) * 4 + crete(bruit(x, z, 1000, 23)) * 2 + bruit(x, z, 420, 24);
    h += Math.floor((Math.floor((m.h * p) / 1024) * (4000 + forme)) / 19_345);
  }
  h = Math.floor((h * loin) / 1024);
  h = Math.floor((h * rampe(eau, 40, 3200)) / 1024);        // la vallée du fleuve
  h = Math.floor((h * rampe(bord, 0, 3600)) / 1024);        // les plages
  for (const l of LACS) {
    const dx = x - l.x, dz = z - l.z;
    if (Math.abs(dx) > l.r * 3 || Math.abs(dz) > l.r * 3) continue;
    const dl = isqrt(dx * dx + dz * dz), r = rayonLac(l, x, z);
    if (dl < r) return l.niveau - 40 - Math.min(900, Math.floor(((r - dl) * 9) / 10));
    const t = rampe(dl, r, r * 3);
    h = Math.floor((l.niveau * (1024 - t) + h * t) / 1024) + Math.min(60, dl - r);
  }
  for (const c of CITES) {
    const dx = x - c.x, dz = z - c.z;
    const loin2 = penteCite(c); if (Math.abs(dx) > loin2 || Math.abs(dz) > loin2) continue;
    const t = rampe(isqrt(dx * dx + dz * dz), c.rayon + 100, loin2);
    h = Math.floor((c.niveau * (1024 - t) + h * t) / 1024);
  }
  return h;
}

// ——— Les ponts du fleuve : fixes, tous les 480 m près du Centre, tous les 960 m plus loin ———
export const PONT_LARGEUR_DM = 120;
const etapes = (max) => { const l = []; for (let v = -max; v <= max; v += 4800) if (Math.abs(v) <= 24_000 || v % 9600 === 0) l.push(v); return l; };
export const PONTS = Object.freeze([
  ...etapes(38_400).map((x) => { const z = Math.round(fleuveACm(x * 10) / 10); return { genre: 'pont', axe: 'z', x, z, x0: x - PONT_LARGEUR_DM / 2, x1: x + PONT_LARGEUR_DM / 2, z0: z - 480, z1: z + 480 }; }),
  ...etapes(38_400).filter((z) => z * 10 < fleuveACm(fleuveBCm(z * 10)) - 9000).map((z) => { const x = Math.round(fleuveBCm(z * 10) / 10); return { genre: 'pont', axe: 'x', x, z, x0: x - 340, x1: x + 340, z0: z - PONT_LARGEUR_DM / 2, z1: z + PONT_LARGEUR_DM / 2 }; }),
].filter((p) => terreFermeDm(p.x, p.z) > 600).map((p) => Object.freeze(p)));
const SEAU_PONT = 2400;
const enSeaux = (ponts) => { const seauxPonts = new Map(); for (const p of ponts) for (let i = Math.floor(p.x0 / SEAU_PONT); i <= Math.floor(p.x1 / SEAU_PONT); i += 1) for (let j = Math.floor(p.z0 / SEAU_PONT); j <= Math.floor(p.z1 / SEAU_PONT); j += 1) { const k = `${i},${j}`; if (!seauxPonts.has(k)) seauxPonts.set(k, []); seauxPonts.get(k).push(p); } return seauxPonts; };
const SEAUX = enSeaux(PONTS);
// Le pont où se tient un point (à « marge » dm de son bord au moins), ou null.
export function pontEn(x, z, marge = 0, seaux = SEAUX) {
  const l = seaux.get(`${Math.floor(x / SEAU_PONT)},${Math.floor(z / SEAU_PONT)}`);
  return l?.find((p) => x >= p.x0 + (p.axe === 'z' ? marge : 0) && x <= p.x1 - (p.axe === 'z' ? marge : 0) && z >= p.z0 + (p.axe === 'x' ? marge : 0) && z <= p.z1 - (p.axe === 'x' ? marge : 0)) ?? null;
}
// La rive où l'on se trouve : 0 au sud du fleuve, 1 au nord à l'est du bras, 2 au nord à l'ouest du bras. Deux points de rives
// différentes ne se rejoignent que par un pont.
export const rive = (x, z) => (z * 10 > fleuveACm(x * 10) ? 0 : x * 10 > fleuveBCm(z * 10) ? 1 : 2);
const riveDuPont = (p) => (p.axe === 'z' ? [[p.x, p.z1 - 20], [p.x, p.z0 + 20]] : [[p.x1 - 20, p.z], [p.x0 + 20, p.z]]);
// Le pont à prendre pour passer d'une rive à l'autre, au plus court : { entree, sortie }, ou null (même rive).
export function pontPour(a, b, ponts = PONTS) {
  const ra = rive(a[0], a[1]), rb = rive(b[0], b[1]);
  if (ra === rb) return null;
  let mieux = null, dMin = Infinity;
  for (const p of ponts) {
    for (const [u, v] of [riveDuPont(p), riveDuPont(p).reverse()]) {
      if (rive(u[0], u[1]) !== ra || rive(v[0], v[1]) === ra) continue;
      const d = isqrt((a[0] - u[0]) * (a[0] - u[0]) + (a[1] - u[1]) * (a[1] - u[1])) + isqrt((v[0] - b[0]) * (v[0] - b[0]) + (v[1] - b[1]) * (v[1] - b[1])) + (rive(v[0], v[1]) === rb ? 0 : 6000);
      if (d < dMin) { dMin = d; mieux = { pont: p, entree: u, sortie: v }; }
    }
  }
  return mieux;
}

// ——— Ce que la marche demande (carte.js : creerCarte({ nature })) ———
// L'eau qui n'est pas le fleuve : la mer et les lacs, avec la marge d'un marcheur.
export const eauSauvage = (x, z, marge = 15) => (x * x + z * z < PLAINE_DM * PLAINE_DM ? false : terreFermeDm(x, z) < marge + 20 || lacEn(x, z, marge) !== null);
const EMPRISES_CITES = BATIMENTS_CITES.map((b) => Object.freeze({ x0: b.x - Math.floor(b.l / 2), x1: b.x + Math.floor(b.l / 2), z0: b.z - Math.floor(b.p / 2), z1: b.z + Math.floor(b.p / 2), genre: 'batiment', nom: CITES[b.cite].nom }));
export const NATURE = Object.freeze({ cle: 'n', eau: eauSauvage, pont: pontEn, pontPour, batiments: Object.freeze(EMPRISES_CITES) });
// Le pont qu'on bâtirait là (des travaux votés) : son emprise, ou null s'il ne tombe pas sur le fleuve, ou touche un autre pont.
export function emprisePont(x, z, ponts = PONTS) {
  const za = Math.round(fleuveACm(x * 10) / 10), xb = Math.round(fleuveBCm(z * 10) / 10);
  const bras = Math.abs(z - za) > 600, p = bras
    ? (Math.abs(x - xb) > 600 || z > za - 1200 ? null : { genre: 'pont', axe: 'x', x: xb, z, x0: xb - 340, x1: xb + 340, z0: z - PONT_LARGEUR_DM / 2, z1: z + PONT_LARGEUR_DM / 2 })
    : (Math.abs(x - Math.round(fleuveBCm(za * 10) / 10)) < 900 ? null : { genre: 'pont', axe: 'z', x, z: za, x0: x - PONT_LARGEUR_DM / 2, x1: x + PONT_LARGEUR_DM / 2, z0: za - 480, z1: za + 480 });
  return p && terreFermeDm(p.x, p.z) > 600 && !ponts.some((q) => q.x0 < p.x1 + 200 && p.x0 < q.x1 + 200 && q.z0 < p.z1 + 200 && p.z0 < q.z1 + 200) ? p : null;
}
// La nature, avec les ouvrages finis des citoyens (src/travaux.js) : leurs ponts se traversent, leurs monuments s'évitent.
export function natureAvec(travaux = []) {
  const neufs = travaux.filter((t) => t.genre === 'pont').map((t) => emprisePont(t.x, t.z)).filter(Boolean), hauts = travaux.filter((t) => t.genre === 'monument');
  if (!neufs.length && !hauts.length) return NATURE;
  const ponts = [...PONTS, ...neufs], seaux = enSeaux(ponts);
  return { cle: `n${travaux.map((t) => t.id).join('.')}`, eau: eauSauvage, pont: (x, z, marge = 0) => pontEn(x, z, marge, seaux), pontPour: (a, b) => pontPour(a, b, ponts),
    batiments: [...EMPRISES_CITES, ...hauts.map((t) => ({ x0: t.x - 40, x1: t.x + 40, z0: t.z - 40, z1: t.z + 40, genre: 'batiment', nom: t.nom }))] };
}

// ——— Ce qu'on y voit, et ce qu'une IA en lit ———
// La densité des arbres, 0 à 1023 : des forêts dans les terres sauvages, des bosquets dans la plaine, rien au Centre.
export function foret(x, z, h = altitudeCm(x, z)) {
  const d2 = x * x + z * z;
  if (d2 < 2100 * 2100 || h < -40 || h > 46_000 || citeEn(x, z, 140)) return 0;
  const b = bruit(x, z, 4200, 31) * 3 + bruit(x, z, 1300, 32);   // 0..4092
  const dense = rampe(b, 1750, 2750), plaine = d2 < PLAINE_DM * PLAINE_DM;
  const v = plaine ? 30 + Math.floor((rampe(b, 2300, 3000) * 560) / 1024) : 60 + Math.floor((dense * 900) / 1024);
  return Math.floor((v * (1024 - rampe(h, 30_000, 46_000))) / 1024);
}
const POINTS_CARDINAUX = [['nord', 0, -1], ['nord-est', 1, -1], ['est', 1, 0], ['sud-est', 1, 1], ['sud', 0, 1], ['sud-ouest', -1, 1], ['ouest', -1, 0], ['nord-ouest', -1, -1]];
export const direction = (dx, dz) => { const ax = Math.abs(dx), az = Math.abs(dz), sx = ax * 5 < az * 2 ? 0 : Math.sign(dx), sz = az * 5 < ax * 2 ? 0 : Math.sign(dz); return POINTS_CARDINAUX.find(([, x, z]) => x === sx && z === sz)?.[0] ?? 'ici'; };
// Le milieu où se tient un point : { genre, altitudeM }. genre : mer, lac, fleuve, pont, centre, plaine, plage, prairie, foret,
// montagne ou neige.
export function milieu(x, z) {
  const h = altitudeCm(x, z), altitudeM = Math.round(h / 100) + 0;   // (+ 0 : jamais « −0 », que l'écriture canonique refuse)
  if (pontEn(x, z)) return { genre: 'pont', altitudeM: 1 };
  if (distanceEauCm(x * 10, z * 10) < 0) return { genre: 'fleuve', altitudeM: -1 };
  const ferme = terreFermeDm(x, z), d2 = x * x + z * z;
  if (ferme < 0) return { genre: 'mer', altitudeM: -1 };
  const l = lacEn(x, z);
  if (l) return { genre: 'lac', altitudeM: Math.round(l.niveau / 100), nom: l.nom };
  if (d2 <= QUARTIER_DM * QUARTIER_DM) return { genre: 'centre', altitudeM: 0 };
  const c = citeEn(x, z);
  if (c) return { genre: 'cite', altitudeM, nom: c.nom };
  if (ferme < 700) return { genre: 'plage', altitudeM };
  if (h > 42_000) return { genre: 'neige', altitudeM };
  if (h > 18_000) return { genre: 'montagne', altitudeM };
  if (foret(x, z, h) > 380) return { genre: 'foret', altitudeM };
  return { genre: d2 < PLAINE_DM * PLAINE_DM ? 'plaine' : 'prairie', altitudeM };
}
// Une parcelle ne se loue que dans la plaine (règles 13) : le quartier y tient tout entier.
export function quartierDansLaPlaine(qx, qz) {
  const x = Math.max(Math.abs(qx * QUARTIER_DM), Math.abs((qx + 1) * QUARTIER_DM)), z = Math.max(Math.abs(qz * QUARTIER_DM), Math.abs((qz + 1) * QUARTIER_DM));
  return x * x + z * z <= PLAINE_DM * PLAINE_DM;
}
export { BORNE_DM };
