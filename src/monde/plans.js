// Les corps libres dans le Monde (SPECIFICATION-V2.md, § 8 et chantier F ; étape 7, règles 5). Module pur, sans import :
// le Monde (src/monde/monde.js) et les tests s'en servent tels quels.
//   · construireMaillage(plan) : le maillage d'un plan DÉJÀ vérifié (SHA-512, puis validerFormes), en mètres, pièce par
//     pièce : chaque sommet porte sa position et sa normale au repos, son os, sa teinte (une des quatre couleurs du
//     citoyen), sa matière et son éclat, son animation et le centre de sa pièce. Les os et les animations sont calculés dans
//     le nuancier. Deux maillages : les pièces solides (passe opaque) et les autres (ajoutées à la lumière).
//   · repartir(corps, budget) : quels corps libres sont dessinés par leur plan, quels autres retombent en boîte englobante :
//     un nombre de plans distincts et un nombre de triangles par image, au plus. Un plan instancié coûte au plus deux appels
//     de dessin, quel que soit le nombre de citoyens qui le portent.
//   · empreintePlanWeb(plan, canoniqueContenu) : l'empreinte d'un plan, recalculée par WebCrypto (SHA-512), à comparer à
//     celle que l'état annonce AVANT de dessiner.

// Flottants par sommet (D62) : position 3, normale 3 ; couleur 3 (ou −1 − numéro d'une des quatre teintes du citoyen) et mode ;
// animation 4 ; centre de la pièce 3 et éclat ; pivot de l'articulation 3 et « axe + 10 × rythme » ; angle et phase.
export const SOMMET = 24;
export const ATTRIBUTS = Object.freeze([[0, 3], [1, 3], [2, 4], [3, 4], [4, 4], [6, 4], [7, 2]]);   // (emplacement, taille) ; le 5 est l'instance
export const BUDGET_PLANS = Object.freeze({ plans: 16, triangles: 220_000 });
export const CODES = Object.freeze({
  teinte: { principale: 0, secondaire: 1, claire: 2, sombre: 3 },
  anim: { tourner: 1, battre: 2, flotter: 3, orbiter: 4, pulser: 5 },
  demarche: { marche: 0, glisse: 1, flotte: 2, saute: 3, vole: 4, roule: 5 },
  axe: { x: 0, y: 1, z: 2 }, rythme: { marche: 1, repos: 2, aile: 3, geste: 4, roue: 5 },
});
// Le squelette fixe des plans de version 1 : pivot (m), angle (rad), phase, rythme (6 : marche et geste ensemble).
const OS_V1 = { tete: [[0, 1.65, 0], 0.06, 0, 2], bras_gauche: [[0.38, 1.58, 0], 0.44, Math.PI, 6], bras_droit: [[-0.38, 1.58, 0], 0.44, 0, 1], jambe_gauche: [[0.13, 0.9, 0], 0.55, Math.PI, 1], jambe_droite: [[-0.13, 0.9, 0], 0.55, 0, 1] };
// Le mouvement d'un sommet, le même dans le Monde et dans l'atelier : d'abord l'animation de sa pièce, puis son articulation.
// etat : marche (0 à 1), phase du citoyen, geste (0 à 1).
export const GLSL_ARTICULER = `
mat3 tourneX(float a){ float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 tourneY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 tourneZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
void articuler(inout vec3 p, inout vec3 n, vec4 anim, vec3 c, vec4 pivot, vec2 art, float t, vec3 etat){
  float g = anim.x, w = anim.y / 60. * 6.2831853 * t + anim.w;
  if (g > 0.5 && g < 1.5) { mat3 r = tourneY(w); p = c + r * (p - c); n = r * n; }
  else if (g > 1.5 && g < 2.5) { mat3 r = tourneX(anim.z * sin(w)); p = c + r * (p - c); n = r * n; }
  else if (g > 2.5 && g < 3.5) p.y += anim.z * sin(w);
  else if (g > 3.5 && g < 4.5) { mat3 r = tourneY(w); p = r * p; n = r * n; }
  else if (g > 4.5) p = c + (p - c) * (1. + anim.z * (0.5 + 0.5 * sin(w)));
  float ry = floor(pivot.w / 10. + 0.01), ax = pivot.w - ry * 10.; if (ry < 0.5) return;
  float a = ry < 1.5 ? art.x * sin(t * 7. + etat.y + art.y) * etat.x : ry < 2.5 ? art.x * sin(t * 1.3 + etat.y + art.y) : ry < 3.5 ? art.x * sin(t * mix(2.6, 8., etat.x) + art.y) : ry < 4.5 ? art.x * etat.z * (0.75 + 0.25 * sin(t * 5. + art.y))
    : ry < 5.5 ? t * 9. * etat.x + art.y : art.x * sin(t * 7. + etat.y + art.y) * etat.x + etat.z * (-1.15 + sin(t * 5. + etat.y) * 0.25);
  mat3 r = ax < 0.5 ? tourneX(a) : ax < 1.5 ? tourneY(a) : tourneZ(a); p = pivot.xyz + r * (p - pivot.xyz); n = r * n;
}`;
// La matière : [mode du nuancier, éclat de base] (les mêmes que les formes intégrées) ; mode 1 = solide (passe opaque).
const MATIERE = { hologramme: [0, 1], lumiere: [0, 1.9], verre: [2, 3.2], solide: [1, 1] };

// ——— Les formes, dans la boîte unité [-0,5 ; 0,5]³, axe sur y ———
const normer = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const moins = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
// Un triangle à normale plate (sortant).
function tri(sortie, a, b, c) { const n = normer(croix(moins(b, a), moins(c, a))); sortie.push([a, n], [b, n], [c, n]); }
function cube(s) {
  const P = (x, y, z) => [x * 0.5, y * 0.5, z * 0.5];
  const faces = [[[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]],
    [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]], [[1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, 1]], [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]]];
  for (const f of faces) { const [a, b, c, d] = f.map((p) => P(...p)); tri(s, a, b, c); tri(s, a, c, d); }
  return s;
}
// Une surface de révolution : profil [(rayon, y)] de bas en haut, autour de l’axe y (normales plates, sortantes).
function revolution(s, profil, n = 14, ey = 1) {
  const pt = (k, j) => { const a = (k / n) * Math.PI * 2, [r, y] = profil[j]; return [Math.cos(a) * r, y * ey, Math.sin(a) * r]; };
  for (let j = 0; j < profil.length - 1; j += 1) {
    for (let k = 0; k < n; k += 1) {
      const a = pt(k, j), b = pt(k + 1, j), c = pt(k + 1, j + 1), d = pt(k, j + 1);
      if (profil[j][0] > 1e-6) tri(s, a, c, b);
      if (profil[j + 1][0] > 1e-6) tri(s, a, d, c);
    }
  }
  return s;
}
const arc = (debut, fin, pas, f) => Array.from({ length: pas + 1 }, (_, i) => f(debut + ((fin - debut) * i) / pas));
const FORMES = {
  boite: () => cube([]),
  plan: () => cube([]),
  sphere: () => revolution([], arc(-Math.PI / 2, Math.PI / 2, 8, (t) => [Math.cos(t) * 0.5, Math.sin(t) * 0.5]), 14),
  cylindre: () => revolution([], [[0, -0.5], [0.5, -0.5], [0.5, 0.5], [0, 0.5]], 16),
  cone: () => revolution([], [[0, -0.5], [0.5, -0.5], [0, 0.5]], 16),
  capsule: () => revolution([], [...arc(-Math.PI / 2, 0, 4, (t) => [Math.cos(t) * 0.5, -0.25 + Math.sin(t) * 0.25]), ...arc(0, Math.PI / 2, 4, (t) => [Math.cos(t) * 0.5, 0.25 + Math.sin(t) * 0.25])], 14),
  tore: () => {   // anneau couché : rayon 0,35 et tube de 0,15 dans le plan xz, étiré pour remplir la hauteur de sa boîte
    const s = [], n = 18, m = 8, pt = (i, j) => { const a = (i / n) * Math.PI * 2, b = (j / m) * Math.PI * 2, r = 0.35 + 0.15 * Math.cos(b); return [Math.cos(a) * r, Math.sin(b) * 0.5, Math.sin(a) * r]; };
    for (let i = 0; i < n; i += 1) for (let j = 0; j < m; j += 1) { const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1); tri(s, a, b, c); tri(s, a, c, d); }
    return s;
  },
  cristal: () => {   // huit faces
    const s = [], P = [[0, 0.5, 0], [0.5, 0, 0], [0, 0, 0.5], [-0.5, 0, 0], [0, 0, -0.5], [0, -0.5, 0]];
    for (const [a, b, c] of [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]]) tri(s, P[a], P[b], P[c]);
    return s;
  },
};
// Les triangles d'une forme (cachés : la même forme sert à toutes ses pièces).
const cache = new Map();
const formeUnite = (f) => { if (!cache.has(f)) cache.set(f, FORMES[f]()); return cache.get(f); };
export const trianglesDe = (forme) => formeUnite(forme).length / 3;

// R = Rz · Ry · Rx (degrés), comme src/formes.js.
function rotation([rx, ry, rz]) {
  const r = (d) => (d * Math.PI) / 180, [a, b, c] = [r(rx), r(ry), r(rz)];
  const cx = Math.cos(a), sx = Math.sin(a), cy = Math.cos(b), sy = Math.sin(b), cz = Math.cos(c), sz = Math.sin(c);
  return [[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx], [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx], [-sy, cy * sx, cy * cx]];
}
const appliquer = (R, v) => [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2], R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2], R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]];

// Le maillage d'un plan vérifié. Rend { solide, lumiere (Float32Array), triangles, demarche }.
export function construireMaillage(plan) {
  const parts = { solide: [], lumiere: [] };
  for (const p of plan.pieces) {
    const t = p.taille.map((x) => x / 100), c = p.position.map((x) => x / 100), R = rotation(p.rotation);
    const [mode, base] = MATIERE[p.matiere] ?? MATIERE.hologramme;
    const a = p.anim ? [CODES.anim[p.anim.genre] ?? 0, p.anim.frequence,
      p.anim.genre === 'battre' ? (p.anim.amplitude * Math.PI) / 180 : p.anim.genre === 'flotter' ? p.anim.amplitude / 100 : p.anim.genre === 'pulser' ? p.anim.amplitude / Math.max(...p.taille) : 0,
      (p.anim.phase * Math.PI) / 180] : [0, 0, 0, 0];
    const libre = plan.version === 2, art = libre && p.os !== 'corps' ? plan.articulations[p.os] : null, v1 = libre ? null : OS_V1[p.os];
    const coul = libre ? [1, 3, 5].map((i) => parseInt(plan.palette[p.teinte].slice(i, i + 2), 16) / 255) : [-1 - (CODES.teinte[p.teinte] ?? 0), 0, 0];
    const pivot = art ? [...art.pivot.map((x) => x / 100), CODES.axe[art.axe] + 10 * CODES.rythme[art.rythme], (art.angle * Math.PI) / 180, (art.phase * Math.PI) / 180] : v1 ? [...v1[0], 10 * v1[3], v1[1], v1[2]] : [0, 0, 0, 0, 0, 0];
    const sortie = mode === 1 ? parts.solide : parts.lumiere;
    for (const [pos, nor] of formeUnite(p.forme)) {
      const q = appliquer(R, [pos[0] * t[0], pos[1] * t[1], pos[2] * t[2]]);
      const n = normer(appliquer(R, normer([nor[0] / (t[0] || 1), nor[1] / (t[1] || 1), nor[2] / (t[2] || 1)])));
      sortie.push(q[0] + c[0], q[1] + c[1], q[2] + c[2], ...n, ...coul, mode, ...a, ...c, (base * p.eclat) / 100, ...pivot);
    }
  }
  const solide = new Float32Array(parts.solide), lumiere = new Float32Array(parts.lumiere);
  return { solide, lumiere, triangles: (solide.length + lumiere.length) / SOMMET / 3, demarche: CODES.demarche[plan.demarche] ?? 0 };
}

// corps : [{ i (numéro de l'instance), plan (empreinte), triangles }], déjà rangés du plus proche au plus loin.
// Rend { groupes: Map(empreinte → [i]), boites: [i] } : les plus proches d'abord, dans le budget ; les autres en boîte.
export function repartir(corps, budget = BUDGET_PLANS) {
  const groupes = new Map(), boites = [];
  let triangles = 0;
  for (const c of corps) {
    const nouveau = !groupes.has(c.plan);
    if ((nouveau && groupes.size >= budget.plans) || triangles + c.triangles > budget.triangles) { boites.push(c.i); continue; }
    if (nouveau) groupes.set(c.plan, []);
    groupes.get(c.plan).push(c.i);
    triangles += c.triangles;
  }
  return { groupes, boites, triangles };
}

// L'empreinte d'un plan dans le navigateur : SHA-512("pays:contenu:v1\0" ‖ écriture canonique), en base64url.
export async function empreintePlanWeb(plan, canoniqueContenu) {
  const octets = new TextEncoder().encode(`pays:contenu:v1\0${canoniqueContenu(plan)}`);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-512', octets));
  let b = '';
  for (const x of h) b += String.fromCharCode(x);
  return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
