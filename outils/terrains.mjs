// Les tables de la carte (§ T1 et § T2 de SPECIFICATION-V2.md), écrites UNE fois en entiers.
//   · C'est le seul fichier qui a le droit d'utiliser Math.sin et Math.cos : leurs derniers bits peuvent changer d'un
//     moteur à l'autre. Il les arrondit en entiers, et ce sont ces entiers, rangés dans src/monde/carte.js, qui font foi.
//   · Le fleuve : la formule du Monde (src/monde/monde.js, fleuveA et fleuveB), échantillonnée tous les 8 m de −4,8 km à
//     +4,8 km, en centimètres. L'île : son centre, en centimètres.
//   · Les terrains du Centre (première couronne seulement) : 20 tours, 18 salles, 18 entreprises, 7 chantiers, placés
//     comme le Monde les plaçait (mêmes rayons, mêmes angles), en décimètres, avec leur porte tournée vers la place.
//
//   node outils/terrains.mjs            vérifie que les tables du fichier sont celles que la formule donne (exit 1 sinon)
//   node outils/terrains.mjs --ecrire   récrit le bloc des tables dans src/monde/carte.js (seulement pour une version neuve)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { langueCli, textes } from '../src/messages.js';

// D29 : l'outil parle la langue du système (PAYS_LANGUE, sinon LC_ALL, LC_MESSAGES, LANG ; rien de dit : le français).
const T = textes(langueCli());

const FICHIER = fileURLToPath(new URL('../src/monde/carte.js', import.meta.url));
const DEBUT = '// ——— DÉBUT DES TABLES (écrites par outils/terrains.mjs : ne pas modifier à la main) ———';
const FIN = '// ——— FIN DES TABLES ———';

// ——— La géographie de la version 1 : les formules du Monde, en mètres ———
const fleuveA = (x) => 262 + 45 * Math.sin(x * 0.006) + 16 * Math.sin(x * 0.017 + 1.3);
const fleuveB = (z) => -330 + 32 * Math.sin(z * 0.008 + 0.5);
const ILE = { x: 260, rx: 52, rz: 14 };
const DEBUT_M = -4800, PAS_M = 8, ECHANTILLONS = 1201;   // mêmes valeurs que FLEUVE_DEBUT_CM et FLEUVE_PAS_CM
const MARGE_DM = 15;                                      // même valeur que MARGE_DM de carte.js
const RECUL_PORTE_DM = MARGE_DM + 10;                     // la porte est à 2,5 m du mur : on s'y tient sans le toucher

// Une porte sur le côté tourné vers la place (l'axe dominant), et l'orientation de ce côté : 0 = vers −z (nord),
// 90 = vers +x (est), 180 = vers +z (sud), 270 = vers −x (ouest).
function porte(x, z, a, b) {
  if (Math.abs(x) >= Math.abs(z)) return x > 0 ? [x - a / 2 - RECUL_PORTE_DM, z, 270] : [x + a / 2 + RECUL_PORTE_DM, z, 90];
  return z > 0 ? [x, z - b / 2 - RECUL_PORTE_DM, 0] : [x, z + b / 2 + RECUL_PORTE_DM, 180];
}

export function genererTables() {
  const A = [], B = [];
  for (let k = 0; k < ECHANTILLONS; k += 1) { const v = DEBUT_M + k * PAS_M; A.push(Math.round(fleuveA(v) * 100)); B.push(Math.round(fleuveB(v) * 100)); }
  const ile = { x: ILE.x * 100, z: Math.round(fleuveA(ILE.x) * 100), rx: ILE.rx * 100, rz: ILE.rz * 100 };
  const terrains = [];
  const poser = (genre, angle, rayonM, cote) => {
    const x = Math.round(Math.cos(angle) * rayonM * 10), z = Math.round(Math.sin(angle) * rayonM * 10);
    const [px, pz, orientation] = porte(x, z, cote, cote);
    terrains.push({ terrain: terrains.length + 1, genre, forme: 'rect', x, z, a: cote, b: cote, porte_x: px, porte_z: pz, orientation });
  };
  // Les tours des institutions : une couronne à 64 m (monde.js, disposer : les tours).
  for (let k = 0; k < 20; k += 1) poser('tour', (k / 20) * Math.PI * 2 - Math.PI / 2 + 0.12, 64, 120);
  // Les salles des lieux : une couronne à 116 m, à partir de 0,62 π.
  for (let k = 0; k < 18; k += 1) poser('salle', Math.PI * 0.62 + k * ((Math.PI * 2) / 18), 116, 260);
  // Les entreprises : à 152 m, à l'est et à l'ouest, en alternance, de plus en plus écartées.
  for (let k = 0; k < 18; k += 1) {
    const cote = k % 2 ? Math.PI : 0, rang = Math.floor(k / 2);
    poser('entreprise', cote + (rang % 2 ? -1 : 1) * Math.ceil(rang / 2) * 0.17, 152, 150);
  }
  // Les chantiers : au nord, à 160 m.
  for (let k = 0; k < 7; k += 1) poser('chantier', -Math.PI / 2 + (k - 3) * 0.2, 160, 160);
  return { A, B, ile, terrains };
}

const lignes = (nombres, retrait) => {
  const sortie = [];
  for (let i = 0; i < nombres.length; i += 20) sortie.push(`${retrait}${nombres.slice(i, i + 20).join(', ')},`);
  return sortie.join('\n');
};
export function ecrireBloc({ A, B, ile, terrains }) {
  const t = terrains.map((e) => `    Object.freeze({ terrain: ${e.terrain}, genre: '${e.genre}', forme: '${e.forme}', x: ${e.x}, z: ${e.z}, a: ${e.a}, b: ${e.b}, porte_x: ${e.porte_x}, porte_z: ${e.porte_z}, orientation: ${e.orientation} }),`);
  return [
    DEBUT,
    '// Le cours principal : z du milieu de l\'eau (cm), pour x = FLEUVE_DEBUT_CM + k × FLEUVE_PAS_CM.',
    'export const FLEUVE_A_CM = Object.freeze({',
    '  1: Object.freeze([',
    lignes(A, '    '),
    '  ]),',
    '});',
    '// Le bras : x du milieu de l\'eau (cm), pour z = FLEUVE_DEBUT_CM + k × FLEUVE_PAS_CM (il n\'existe qu\'au nord du cours).',
    'export const FLEUVE_B_CM = Object.freeze({',
    '  1: Object.freeze([',
    lignes(B, '    '),
    '  ]),',
    '});',
    `export const ILE_CM = Object.freeze({ 1: Object.freeze({ x: ${ile.x}, z: ${ile.z}, rx: ${ile.rx}, rz: ${ile.rz} }) });`,
    '// Les terrains du Centre (dm) : x, z au centre, a et b les côtés, la porte, et l\'orientation de la porte (0 = nord, −z).',
    'export const TERRAINS_CENTRE = Object.freeze({',
    '  1: Object.freeze([',
    ...t,
    '  ]),',
    '});',
    FIN,
  ].join('\n');
}

function lireBloc(texte) {
  const a = texte.indexOf(DEBUT), b = texte.indexOf(FIN);
  if (a < 0 || b < a) throw new Error(T(`Bloc des tables introuvable dans ${FICHIER}.`, `Table block not found in ${FICHIER}.`));
  return { a, b: b + FIN.length, bloc: texte.slice(a, b + FIN.length) };
}

// Écart entre deux blocs : on compare nombre à nombre. Un écart de 1 (un arrondi qui tombe autrement sur un autre
// moteur) est signalé, mais c'est le fichier qui fait foi ; au-delà, les tables ne correspondent plus à la formule.
function comparer(fichier, attendu) {
  const n1 = fichier.match(/-?\d+/g) || [], n2 = attendu.match(/-?\d+/g) || [];
  if (n1.length !== n2.length) return { egal: false, grave: true, ecarts: Math.abs(n1.length - n2.length) };
  let ecarts = 0, grave = false;
  for (let i = 0; i < n1.length; i += 1) { const d = Math.abs(Number(n1[i]) - Number(n2[i])); if (d) { ecarts += 1; if (d > 1) grave = true; } }
  return { egal: ecarts === 0 && fichier === attendu, grave, ecarts };
}

async function resume() {
  const carte = await import(`../src/monde/carte.js?${Date.now()}`);
  const c = carte.creerCarte();
  const z = carte.relier(c);
  let t = 0, q = 0, e = 0;
  for (let qx = -2; qx <= 1; qx += 1) for (let qz = -2; qz <= 1; qz += 1) {
    if (carte.estCentre(qx, qz)) continue;
    for (const g of carte.masqueQuartier(qx, qz)) { if (g === 't') t += 1; else if (g === 'q') q += 1; else e += 1; }
  }
  console.log(T(`Centre : ${z.cases} cases de 2 m praticables, ${z.nombre} zone(s) reliée(s).`, `Centre: ${z.cases} walkable 2 m cells, ${z.nombre} connected zone(s).`));
  console.log(T(`Première couronne de quartiers (12) : ${t} parcelles t, ${q} parcelles q, ${e} parcelles e.`, `First ring of districts (12): ${t} t plots, ${q} q plots, ${e} e plots.`));
  console.log(T(`Terrains du Centre : ${carte.TERRAINS_CENTRE[carte.VERSION_CARTE].length}.`, `Sites in the Centre: ${carte.TERRAINS_CENTRE[carte.VERSION_CARTE].length}.`));
}

const texte = readFileSync(FICHIER, 'utf8');
const { a, b, bloc } = lireBloc(texte);
const attendu = ecrireBloc(genererTables());
if (process.argv.includes('--ecrire')) {
  if (bloc === attendu) console.log(T('Les tables sont déjà à jour : rien à écrire.', 'The tables are already up to date: nothing to write.'));
  else { writeFileSync(FICHIER, texte.slice(0, a) + attendu + texte.slice(b)); console.log(T(`Tables écrites dans ${FICHIER}.`, `Tables written to ${FICHIER}.`)); }
  await resume();
} else {
  const r = comparer(bloc, attendu);
  if (r.egal) console.log(T('Les tables de src/monde/carte.js sont conformes à la formule.', 'The tables of src/monde/carte.js match the formula.'));
  else if (!r.grave) console.log(T(`Les tables diffèrent de 1 sur ${r.ecarts} valeur(s) (arrondi de ce moteur) : le fichier fait foi.`, `The tables differ by 1 on ${r.ecarts} value(s) (this engine’s rounding): the file is authoritative.`));
  else { console.error(T(`Les tables de src/monde/carte.js ne correspondent pas à la formule (${r.ecarts} écart(s)). Une nouvelle géographie est une nouvelle version, pas une retouche.`, `The tables of src/monde/carte.js do not match the formula (${r.ecarts} difference(s)). A new geography is a new version, not a touch-up.`)); process.exitCode = 1; }
  if (!process.exitCode) await resume();
}
