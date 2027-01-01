// Les formes libres (src/formes.js) : le plan modèle de la spécification et les plans intégrés sont acceptés ; chaque
// limite dépassée est refusée avec un message qui dit quoi faire ; la validation est déterministe et ne touche pas au plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  validerFormes, formesValides, decrireFormes, octetsCanoniques, isqrtPlafond, PLANS_INTEGRES,
  CORPS, BATIMENT, PROFILS, SINUS, COS15, OS, MATIERES, TEINTES_CORPS, DEMARCHES,
} from '../src/formes.js';
import { canonique } from '../src/signature.js';

const copie = (o) => structuredClone(o);
// Une pièce de corps, posée à une hauteur donnée (pour que deux pièces ne soient jamais identiques).
const piece = (y, autre = {}) => ({ forme: 'boite', position: [0, y, 0], taille: [10, 10, 10], rotation: [0, 0, 0], teinte: 'principale', matiere: 'hologramme', eclat: 100, os: 'corps', ...autre });
const corps = (pieces, autre = {}) => ({ version: 1, demarche: 'glisse', pieces, ...autre });
const pieces = (n, autre = {}) => Array.from({ length: n }, (_, i) => piece(20 + i * 12, autre));
const refuse = (plan, motif, profil = CORPS) => assert.throws(() => validerFormes(plan, profil, 3), (e) => {
  assert.equal(e.statut, 400, e.message);
  assert.match(e.message, motif);
  return true;
});
const MODELE = { version: 1, demarche: 'glisse', pieces: [{ forme: 'sphere', position: [0, 230, 0], taille: [120, 80, 120], rotation: [0, 0, 0],
  teinte: 'principale', matiere: 'verre', eclat: 100, os: 'corps', anim: { genre: 'pulser', frequence: 24, amplitude: 6, phase: 0 } }] };
// Réécrit un objet avec ses clés dans l'ordre inverse, à toutes les profondeurs.
const inverser = (v) => (Array.isArray(v) ? v.map(inverser) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, inverser(v[k])])) : v);
const empreinte = (plan) => createHash('sha512').update('pays:contenu:v1\0').update(canonique(plan)).digest('base64url');

// ——— Les plans acceptés ———
test('le plan modèle de la spécification est accepté, et son empreinte ne dépend pas de l’ordre des clés', () => {
  const r = validerFormes(MODELE, CORPS, 3);
  assert.deepEqual(r, { genre: 'corps', pieces: 1, points: 3, sommets: 0, lumieres: 0, surface: 26712, octets: 255, boite: [-63, 187, -63, 63, 273, 63], repos: [-60, 190, -60, 60, 270, 60] });
  const inverse = inverser(MODELE);
  assert.notEqual(JSON.stringify(inverse), JSON.stringify(MODELE));
  assert.deepEqual(validerFormes(inverse, 'corps', 3), r);
  assert.equal(empreinte(inverse), empreinte(MODELE));
  assert.equal(octetsCanoniques(inverse), octetsCanoniques(MODELE));
  assert.equal(octetsCanoniques(MODELE), Buffer.byteLength(canonique(MODELE)), 'même écriture canonique que le Pays');
  assert.ok(formesValides(MODELE, 'corps'));
});

test('les plans intégrés (silhouette de 12 pièces, orbe, cristal) sont valides, figés et décrits', () => {
  assert.deepEqual(Object.keys(PLANS_INTEGRES), ['silhouette', 'orbe', 'cristal']);
  assert.equal(PLANS_INTEGRES.silhouette.pieces.length, 12);
  for (const [nom, plan] of Object.entries(PLANS_INTEGRES)) {
    const r = validerFormes(plan, CORPS, 3);
    assert.equal(r.genre, 'corps', nom);
    assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.pieces[0].position), `${nom} figé`);
    assert.equal(decrireFormes(plan, 'corps'), decrireFormes(copie(plan), 'corps'));
  }
  assert.throws(() => { PLANS_INTEGRES.orbe.pieces[0].eclat = 150; }, TypeError);
  assert.equal(decrireFormes(PLANS_INTEGRES.silhouette, CORPS),
    'Corps de 12 pièces, qui marche : 3 sphères, 9 boîtes. Matières : hologramme (12). Aucune pièce animée. Aucune pièce en lumière. Au repos : 207 cm de haut, 94 cm de large, 38 cm de profondeur ; en mouvement, il tient dans 94 × 211 × 164 cm.');
  assert.equal(decrireFormes(PLANS_INTEGRES.orbe, CORPS),
    'Corps de 1 pièce, qui flotte : 1 sphère. Matières : lumière (1). Mouvements : flotte (1). 1 pièce en lumière. Au repos : 210 cm de haut, 110 cm de large, 110 cm de profondeur ; en mouvement, il tient dans 110 × 166 × 110 cm.');
  assert.match(decrireFormes(PLANS_INTEGRES.cristal, CORPS), /^Corps de 1 pièce, qui glisse : 1 cristal\. .*Mouvements : tourne \(1\)\./);
});

test('limites tout juste tenues : 24 pièces, 32 points, 8 lumières, 6 m², 4 lumières superposées', () => {
  // 24 pièces : 4 sphères (12 points) + 20 boîtes (20 points) = 32 points.
  const p = [...pieces(20), ...[0, 1, 2, 3].map((i) => piece(270 + i * 15, { forme: 'sphere' }))];
  assert.equal(validerFormes(corps(p), CORPS).points, 32);
  // 8 lumières, dont 4 superposées au même endroit.
  const l = [...[0, 1, 2, 3].map((i) => piece(100, { matiere: 'lumiere', taille: [10 + i, 10, 10] })), ...[0, 1, 2, 3].map((i) => piece(200 + i * 20, { matiere: 'lumiere' }))];
  assert.equal(validerFormes(corps(l), CORPS).lumieres, 8);
  // Surface : 6 m² exactement (trois cubes de 100 cm : deux faces de 1 m² chacun).
  const s = [0, 1, 2].map((i) => piece(60 + i * 100, { taille: [100, 100, 100], position: [0, 60 + i * 100, 0] }));
  assert.equal(validerFormes(corps(s), CORPS).surface, 60_000);
  // Boîte du corps : une pièce qui touche le bord à 150 cm exactement.
  assert.ok(formesValides(corps([piece(100, { position: [145, 100, -145] })]), CORPS));
  // Rotations par pas de 5° sur les trois axes.
  assert.ok(formesValides(corps([piece(100, { rotation: [5, 355, 90] })]), CORPS));
});

// ——— Les refus du chantier F (tests de la spécification) ———
test('refus : champ inconnu, champ réservé, texte libre, mauvaise version', () => {
  refuse(corps(pieces(1), { nom: 'Ada' }), /Champ inconnu « nom » dans le plan du corps/);
  refuse(corps([piece(50, { etiquette: 'salut' })]), /Champ inconnu « etiquette » dans la pièce 1/);
  refuse(corps(pieces(1), { articulations: [] }), /« articulations » .* réservé/);
  refuse(corps(pieces(1), { palette: ['#ffffff'] }), /Champ inconnu « palette »/);
  refuse(corps([piece(50, { anim: { genre: 'flotter', frequence: 10, amplitude: 5, phase: 0, vitesse: 1 } })]), /Champ inconnu « vitesse » dans l'animation de la pièce 1/);
  refuse({ demarche: 'glisse', pieces: pieces(1) }, /Il manque le champ « version »/);
  refuse(corps(pieces(1), { version: 2 }), /Version du plan : 1/);
  refuse(corps([{ ...piece(50), os: undefined }]), /os/);
  refuse(corps([piece(50, { forme: 'Une lettre A' })]), /Pièce 1, forme : « Une lettre A » n'existe pas/);
  refuse(corps(pieces(1), { demarche: 'court' }), /Démarche : « court » n'existe pas/);
  refuse([MODELE], /doit être un objet/);
  refuse(null, /doit être un objet/);
});

test('refus : 25 pièces, aucune pièce, 33 points', () => {
  refuse(corps(pieces(25)), /Trop de pièces : de 1 à 24 \(reçu : 25\)/);
  refuse(corps([]), /Pas assez de pièces/);
  refuse(corps('pieces'), /une liste de pièces/);
  const p = [...pieces(19), ...[0, 1, 2, 3, 4].map((i) => piece(270 + i * 15, { forme: 'sphere' }))];
  assert.equal(p.length, 24);
  refuse(corps([...pieces(21), ...[0, 1, 2].map((i) => piece(290 + i * 15, { forme: 'tore' }))]), /^Corps trop coûteux à dessiner : 33 points \(32 au plus/);
});

test('refus : 9 pièces en lumière, plus de 4 lumières superposées, grande lumière trop vive', () => {
  refuse(corps(pieces(9, { matiere: 'lumiere' })), /Trop de pièces en lumière : 9 \(8 au plus\)/);
  const cinq = [0, 1, 2, 3, 4].map((i) => piece(100, { matiere: 'lumiere', taille: [10 + i, 10, 10] }));
  refuse(corps(cinq), /Trop de lumières superposées : les pièces 1, 2, 3, 4, 5 se recouvrent/);
  // Cinq lumières qui se touchent seulement par un bord ne se recouvrent pas (intervalles ouverts).
  const bord = [0, 1, 2, 3, 4].map((i) => piece(100 + i * 10, { matiere: 'lumiere' }));
  assert.ok(formesValides(corps(bord), CORPS));
  // Une lumière de plus de 100 cm : éclat 100 au plus.
  refuse(corps([piece(100, { matiere: 'lumiere', taille: [101, 10, 10], eclat: 101 })]), /lumière de plus de 100 cm : son éclat est de 100 au plus/);
  assert.ok(formesValides(corps([piece(100, { matiere: 'lumiere', taille: [101, 10, 10], eclat: 100 })]), CORPS));
  assert.ok(formesValides(corps([piece(100, { matiere: 'verre', taille: [101, 10, 10], eclat: 150 })]), CORPS));
});

test('refus : pièce qui sort de sa boîte, sans et avec animation, et par ses os', () => {
  // L'exemple de la spécification, mot pour mot : la pièce 7 à x = 162.
  const p = pieces(7); p[6] = piece(150, { position: [157, 150, 0] });
  refuse(corps(p), /^La pièce 7 sort de sa boîte de 12 cm par la gauche \(x = 162 ; 150 au plus\)\.$/);
  refuse(corps([piece(100, { position: [-148, 100, 0] })]), /^La pièce 1 sort de sa boîte de 3 cm par la droite \(x = -153 ; -150 au moins\)\.$/);
  refuse(corps([piece(4, { taille: [10, 10, 10] })]), /par le bas \(y = -1 ; 0 au moins\)/);
  refuse(corps([piece(346, {})]), /par le haut \(y = 351 ; 350 au plus\)/);
  refuse(corps([piece(100, { position: [0, 100, 146] })]), /par l’avant \(z = 151/);
  // Au repos dans la boîte, dehors en bougeant.
  refuse(corps([piece(320, { anim: { genre: 'flotter', frequence: 30, amplitude: 30, phase: 0 } })]), /^La pièce 1 sort de sa boîte de 5 cm par le haut en bougeant/);
  refuse(corps([piece(100, { position: [145, 100, 0], anim: { genre: 'orbiter', frequence: 10, amplitude: 0, phase: 0 } })]), /par la gauche en bougeant/);
  refuse(corps([piece(100, { position: [140, 100, 0], taille: [10, 10, 20], anim: { genre: 'tourner', frequence: 10, amplitude: 0, phase: 0 } })]), /en bougeant/);
  refuse(corps([piece(338)], { demarche: 'flotte' }), /par le haut en bougeant/);
  assert.ok(formesValides(corps([piece(338)], { demarche: 'glisse' }), CORPS));
  refuse(corps([piece(100, { taille: [10, 10, 10], position: [144, 100, 0], anim: { genre: 'pulser', frequence: 10, amplitude: 4, phase: 0 } })]), /par la gauche en bougeant/);
  // Un pied pendu à la jambe, qui dépasse vers l'avant : il passe sous le sol quand la jambe se balance.
  refuse(corps([piece(4, { taille: [22, 8, 30], position: [13, 4, 10], os: 'jambe_gauche' })]), /par le bas en bougeant/);
  assert.ok(formesValides(corps([piece(4, { taille: [22, 8, 30], position: [13, 4, 10], os: 'corps' })]), CORPS));
  // Un bras levé (90°) ne sort pas d'une boîte de 350 cm.
  assert.ok(formesValides(corps([piece(124, { taille: [15, 68, 16], position: [38, 124, 0], os: 'bras_gauche' })]), CORPS));
});

test('refus : rotation de 7°, battre à 180/min, tourner une boîte à 60/min, lumière qui clignote', () => {
  refuse(corps([piece(100, { rotation: [7, 0, 0] })]), /rotation \(x\) : un multiple de 5° \(reçu : 7°\)/);
  refuse(corps([piece(100, { rotation: [0, 360, 0] })]), /rotation \(y\) : de 0 à 359°/);
  refuse(corps([piece(100, { anim: { genre: 'battre', frequence: 180, amplitude: 20, phase: 0 } })]), /^Animation trop rapide pour la pièce 1 : « battre » va à 60 par minute au plus \(reçu : 180\)\.$/);
  refuse(corps([piece(100, { anim: { genre: 'tourner', frequence: 60, amplitude: 0, phase: 0 } })]), /« tourner » \(forme « boite »\) va à 30 par minute au plus \(reçu : 60\)/);
  assert.ok(formesValides(corps([piece(100, { forme: 'sphere', anim: { genre: 'tourner', frequence: 60, amplitude: 0, phase: 0 } })]), CORPS));
  refuse(corps([piece(100, { matiere: 'lumiere', anim: { genre: 'pulser', frequence: 61, amplitude: 5, phase: 0 } })]), /^Animation trop rapide pour la pièce 1 : une lumière qui clignote peut provoquer des crises\./);
  refuse(corps([piece(100, { anim: { genre: 'flotter', frequence: 121, amplitude: 5, phase: 0 } })]), /120 par minute au plus/);
  refuse(corps([piece(100, { anim: { genre: 'orbiter', frequence: 31, amplitude: 0, phase: 0 } })]), /30 par minute au plus/);
  refuse(corps([piece(100, { anim: { genre: 'battre', frequence: 30, amplitude: 65, phase: 0 } })]), /amplitude de « battre » : de 5 à 60°/);
  refuse(corps([piece(100, { anim: { genre: 'battre', frequence: 30, amplitude: 12, phase: 0 } })]), /un multiple de 5°/);
  refuse(corps([piece(100, { anim: { genre: 'flotter', frequence: 30, amplitude: 31, phase: 0 } })]), /de 1 à 30 cm/);
  refuse(corps([piece(100, { anim: { genre: 'tourner', frequence: 10, amplitude: 3, phase: 0 } })]), /pour « tourner », l'amplitude vaut 0/);
  refuse(corps([piece(100, { anim: { genre: 'clignoter', frequence: 10, amplitude: 3, phase: 0 } })]), /« clignoter » n'est pas permise/);
  refuse(corps([piece(100, { anim: { genre: 'flotter', frequence: 0, amplitude: 3, phase: 0 } })]), /fréquence : un nombre entier de fois par minute, 1 ou plus/);
  refuse(corps([piece(100, { anim: { genre: 'flotter', frequence: 10, amplitude: 3, phase: 360 } })]), /phase : de 0 à 359°/);
});

test('refus : éclat de 10, surface de 7 m², couleur « rouge », pièces identiques', () => {
  refuse(corps([piece(100, { eclat: 10 })]), /Pièce 1, eclat : de 30 à 150 \(reçu : 10\)/);
  refuse(corps([piece(100, { eclat: 151 })]), /de 30 à 150/);
  // 7 m² : trois cubes de 100 cm (2 m² chacun) et deux de 50 cm (0,5 m² chacun).
  const s = [0, 1, 2].map((i) => piece(60 + i * 100, { taille: [100, 100, 100], position: [0, 60 + i * 100, 0] }));
  refuse(corps([...s, piece(320, { taille: [50, 50, 50], position: [0, 300, 100] }), piece(320, { taille: [50, 50, 50], position: [0, 300, -100] })]), /Corps trop grand : 7,00 m² de surface \(6 m² au plus/);
  refuse(corps([piece(100, { teinte: 'rouge' })]), /teinte \(les couleurs viennent du citoyen\) : « rouge » n'existe pas\. Choisissez parmi « principale », « secondaire », « claire », « sombre »/);
  refuse(corps([piece(100, { teinte: '#ff0000' })]), /« #ff0000 » n'existe pas/);
  refuse(corps([piece(100, { matiere: 'or' })]), /matiere : « or » n'existe pas/);
  refuse(corps([piece(100), piece(50), piece(100)]), /^Les pièces 1 et 3 sont identiques : retirez l'une des deux\.$/);
  // L'ordre des clés ne trompe pas la recherche des doublons.
  refuse(corps([piece(100), inverser(piece(100))]), /Les pièces 1 et 2 sont identiques/);
});

test('refus : nombres non entiers, -0, textes à la place des nombres, mauvaises longueurs', () => {
  refuse(corps([piece(100, { position: [0.5, 100, 0] })]), /position \(x\) : un nombre entier/);
  refuse(corps([piece(100, { position: [-0, 100, 0] })]), /position \(x\) : un nombre entier/);
  refuse(corps([piece(100, { position: ['0', 100, 0] })]), /un nombre entier/);
  refuse(corps([piece(100, { position: [0, 100] })]), /position : trois nombres entiers/);
  refuse(corps([piece(100, { taille: [0, 10, 10] })]), /taille \(x\) : de 1 à 350 cm/);
  refuse(corps([piece(100, { eclat: Number.NaN })]), /un nombre entier/);
  refuse(corps([piece(100, { position: [1001, 100, 0] })]), /position \(x\) : de -1000 à 1000 cm \(reçu : 1001\)/);
  refuse(corps([piece(100, { position: [1e20, 100, 0] })]), /un nombre entier/);
  refuse(corps([piece(100, { rotation: 0 })]), /rotation : trois angles/);
});

test('8 000 octets : la borne d’un corps, et 12 000 pour un bâtiment', () => {
  // Avec la grammaire v1, 24 pièces de corps tiennent toujours sous 8 000 octets : la borne reste un garde-fou.
  const lourde = { forme: 'cylindre', position: [-1000, -1000, -1000], taille: [350, 350, 350], rotation: [355, 355, 355], teinte: 'secondaire', matiere: 'hologramme', eclat: 150, os: 'jambe_gauche', anim: { genre: 'flotter', frequence: 120, amplitude: 30, phase: 359 } };
  const plan = corps(Array.from({ length: 24 }, (_, i) => ({ ...lourde, position: [-1000 + i, -1000, -1000] })));
  assert.ok(octetsCanoniques(plan) < CORPS.octets);
  refuse(plan, /sort de sa boîte/);   // refusé plus loin, mais pas pour son poids
  // Un bâtiment de 120 pièces lourdes dépasse 12 000 octets.
  const b = { version: 1, palette: ['#102030', '#a0b0c0'], pieces: Array.from({ length: 120 }, (_, i) => ({ forme: 'boite', position: [-5000 + i, 4999, -5000], taille: [2000, 2000, 2000], rotation: [0, 345, 0], teinte: 1, matiere: 'hologramme', eclat: 150, anim: { genre: 'pulser', frequence: 30, amplitude: 100, phase: 359 } })) };
  refuse(b, /^Plan trop lourd : \d+ octets \(12000 au plus\)/, BATIMENT);
});

test('déterminisme : même plan, même résultat ; ordre des clés sans effet ; le plan n’est pas modifié', () => {
  const plan = copie(PLANS_INTEGRES.silhouette);
  plan.pieces[3] = { ...plan.pieces[3], rotation: [35, 40, 75], anim: { genre: 'battre', frequence: 20, amplitude: 25, phase: 90 } };
  const avant = JSON.stringify(plan);
  const r1 = validerFormes(plan, CORPS, 3), r2 = validerFormes(copie(plan), CORPS, 3), r3 = validerFormes(inverser(plan), 'corps', 3);
  assert.deepEqual(r1, r2); assert.deepEqual(r1, r3);
  assert.equal(JSON.stringify(plan), avant, 'le plan est intact');
  assert.equal(decrireFormes(plan, CORPS), decrireFormes(inverser(plan), CORPS));
  // Deux défauts : le premier refus est toujours le même, quel que soit l'ordre des clés.
  const fautif = corps([piece(100, { zeta: 1, alpha: 2 })]);
  let m1, m2;
  try { validerFormes(fautif, CORPS); } catch (e) { m1 = e.message; }
  try { validerFormes(inverser(fautif), CORPS); } catch (e) { m2 = e.message; }
  assert.equal(m1, m2);
  assert.match(m1, /« alpha »/);
  // Le profil se donne par objet ou par nom ; un profil inconnu est une erreur du programme.
  assert.deepEqual(validerFormes(MODELE, PROFILS.corps), validerFormes(MODELE, 'corps'));
  assert.throws(() => validerFormes(MODELE, 'avion'), (e) => e.statut === 500);
  assert.throws(() => validerFormes(MODELE, CORPS, 0), (e) => e.statut === 500);
});

test('le module est pur et suit le garde-fou du déterminisme (§ S6)', () => {
  const source = readFileSync(new URL('../src/formes.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /^\s*import\b/m, 'aucun import');
  assert.doesNotMatch(source, /node:/);
  assert.doesNotMatch(source, /Math\.(sin|cos|tan|exp|log|pow|hypot|atan2|random)|\*\*|Date\.now|new Date\(|localeCompare/);
});

test('les tables entières : 37 sinus et COS15 arrondis vers le haut ; racine entière', () => {
  assert.equal(SINUS.length, 37);
  SINUS.forEach((s, k) => {
    const vrai = Math.sin((k * 5 * Math.PI) / 180) * 10_000;
    assert.ok(s >= vrai - 1e-6 && s - vrai < 1, `sin ${k * 5}°`);
    assert.equal(s, SINUS[36 - k]);
  });
  assert.equal(COS15.length, 7);
  COS15.forEach((c, k) => { const vrai = Math.cos((k * 15 * Math.PI) / 180) * 10_000; assert.ok(c >= vrai - 1e-6 && c - vrai < 1, `cos ${k * 15}°`); });
  for (const n of [0, 1, 2, 3, 4, 15, 16, 17, 99, 100, 101, 2 ** 31, 2 ** 40 + 1, 9_007_199_254_740_991]) {
    const r = isqrtPlafond(n);
    assert.ok(BigInt(r) * BigInt(r) >= BigInt(n) && (r === 0 || BigInt(r - 1) * BigInt(r - 1) < BigInt(n)), `isqrt ${n}`);
  }
  assert.deepEqual(MATIERES, ['hologramme', 'lumiere', 'verre', 'solide']);
  assert.equal(TEINTES_CORPS[0], 'principale');
  assert.ok(Object.isFrozen(OS) && Object.isFrozen(DEMARCHES) && Object.isFrozen(CORPS.animations.tourner));
});

// ——— Les bâtiments (§ T3) ———
const pb = (y, autre = {}) => ({ forme: 'boite', position: [0, y, 0], taille: [20, 20, 20], rotation: [0, 0, 0], teinte: 0, matiere: 'solide', eclat: 0, ...autre });
const bat = (pieces, autre = {}) => ({ version: 1, palette: ['#d8c8a8', '#6fd3ff'], pieces, ...autre });
// Une maison : socle, murs, toit en prisme, une salle de 12 × 12 × 10 m au rez-de-chaussée, une lanterne qui pulse.
const MAISON = bat([
  pb(5, { taille: [200, 10, 200] }),
  pb(60, { position: [-95, 60, 0], taille: [10, 100, 200] }),
  pb(60, { position: [95, 60, 0], taille: [10, 100, 200] }),
  pb(60, { position: [0, 60, -95], taille: [180, 100, 10] }),
  pb(60, { position: [0, 60, 95], taille: [180, 100, 10], matiere: 'verre', teinte: 1, eclat: 40 }),
  pb(140, { forme: 'prisme', taille: [200, 60, 200], rotation: [0, 90, 0], teinte: 1 }),
  pb(200, { forme: 'sphere', taille: [10, 10, 10], matiere: 'lumiere', eclat: 120, anim: { genre: 'pulser', frequence: 30, amplitude: 40, phase: 0 } }),
], { salle: { position: [0, 60, 0], taille: [180, 100, 180] } });

test('bâtiment : la maison modèle est acceptée et décrite', () => {
  const r = validerFormes(MAISON, BATIMENT, 4);
  assert.equal(r.genre, 'batiment');
  assert.equal(r.sommets, 24 * 5 + 18 + 325);
  assert.equal(r.lumieres, 1);
  assert.equal(r.boite[4], 205, 'la lanterne : 200 + 5 dm');
  assert.equal(decrireFormes(MAISON, 'batiment'),
    'Bâtiment de 7 pièces : 5 boîtes, 1 sphère, 1 prisme. Matières : lumière (1), verre (1), solide (5). Palette de 2 couleurs : #d8c8a8, #6fd3ff. Mouvements : pulse (1). Hauteur 20,5 m, emprise 20 m × 20 m. Avec une salle de 18 m × 18 m, haute de 10 m.');
  assert.deepEqual(validerFormes(inverser(MAISON), 'batiment', 4), r);
});

test('bâtiment : rotation, palette, teinte, pièces, sommets, lumières', () => {
  refuse(bat([pb(50, { rotation: [0, 50, 0] })]), /rotation \(y\) : un multiple de 15°/, BATIMENT);
  refuse(bat([pb(50, { rotation: [15, 0, 0] })]), /ne tourne qu'autour de l'axe vertical/, BATIMENT);
  assert.ok(formesValides(bat([pb(50, { rotation: [0, 345, 0] })]), BATIMENT));
  refuse(bat([pb(50)], { palette: [] }), /Palette : de 1 à 6 couleurs/, BATIMENT);
  refuse(bat([pb(50)], { palette: ['#000000', '#111111', '#222222', '#333333', '#444444', '#555555', '#666666'] }), /de 1 à 6 couleurs/, BATIMENT);
  refuse(bat([pb(50)], { palette: ['rouge'] }), /Palette, couleur 0 : écrivez-la comme « #6fd3ff »/, BATIMENT);
  refuse(bat([pb(50)], { palette: ['#6FD3FF'] }), /minuscules/, BATIMENT);
  refuse(bat([pb(50)], { palette: ['#6fd3ff', '#6fd3ff'] }), /écrite deux fois/, BATIMENT);
  refuse(bat([pb(50, { teinte: 2 })]), /teinte \(le numéro d'une couleur de la palette, à partir de 0\) : de 0 à 1 \(reçu : 2\)/, BATIMENT);
  refuse(bat([pb(50, { teinte: 'principale' })]), /un nombre entier/, BATIMENT);
  refuse(bat([pb(50, { os: 'corps' })]), /Champ inconnu « os »/, BATIMENT);
  refuse(bat([pb(50)], { demarche: 'marche' }), /Champ inconnu « demarche »/, BATIMENT);
  refuse(bat([pb(50, { forme: 'capsule' })]), /« capsule » n'existe pas/, BATIMENT);
  refuse(bat(Array.from({ length: 121 }, (_, i) => pb(10 + i * 2, { taille: [2, 2, 2] }))), /Trop de pièces : de 1 à 120 \(reçu : 121\)/, BATIMENT);
  refuse(bat(Array.from({ length: 37 }, (_, i) => pb(20 + i * 20, { forme: 'sphere' }))), /12025 sommets \(12000 au plus/, BATIMENT);
  refuse(bat(Array.from({ length: 25 }, (_, i) => pb(20 + i * 20, { matiere: 'lumiere' }))), /Trop de pièces en lumière : 25 \(24 au plus\)/, BATIMENT);
  refuse(bat([pb(160, { matiere: 'lumiere', taille: [10, 301, 10] })]), /lumière de 301 dm : 300 dm \(30 m\) au plus/, BATIMENT);
  assert.ok(formesValides(bat([pb(160, { matiere: 'lumiere', taille: [10, 300, 10] })]), BATIMENT));
  assert.ok(formesValides(bat([pb(50, { eclat: 0 })]), BATIMENT), 'un mur peut être sans éclat');
});

test('bâtiment : parcelle, demi-emprise d’une pièce qui tourne, flotter vers le haut seulement, animations permises', () => {
  refuse(bat([pb(50, { position: [115, 50, 0] })]), /^La pièce 1 sort de sa parcelle de 5 dm par la gauche \(x = 125 ; 120 au plus\)\.$/, BATIMENT);
  refuse(bat([pb(995)]), /par le haut \(y = 1005 ; 1000 au plus\)/, BATIMENT);
  // 45° : demi-largeur = ⌈(cos 45 + sin 45) × 100⌉ = 142 > 120.
  refuse(bat([pb(50, { taille: [200, 20, 200], rotation: [0, 45, 0] })]), /sort de sa parcelle .* par la gauche \(x = 142/, BATIMENT);
  // Une pièce de 160 × 40 qui tourne compte ⌈(160 + 40) / 2⌉ = 100 de demi-emprise, dans x et dans z.
  assert.ok(formesValides(bat([pb(50, { position: [20, 50, 0], taille: [160, 20, 40], anim: { genre: 'tourner', frequence: 2, amplitude: 0, phase: 0 } })]), BATIMENT));
  refuse(bat([pb(50, { position: [21, 50, 0], taille: [160, 20, 40], anim: { genre: 'tourner', frequence: 2, amplitude: 0, phase: 0 } })]), /^La pièce 1 sort de sa parcelle de 1 dm par la gauche en bougeant \(animation, os ou démarche\) \(x = 121 ; 120 au plus\)\.$/, BATIMENT);
  refuse(bat([pb(50, { anim: { genre: 'tourner', frequence: 7, amplitude: 0, phase: 0 } })]), /« tourner » va à 6 par minute au plus/, BATIMENT);
  // Flotter : vers le haut seulement, de 5 dm au plus ; une pièce posée au sol peut flotter.
  const r = validerFormes(bat([pb(10, { anim: { genre: 'flotter', frequence: 10, amplitude: 5, phase: 0 } })]), BATIMENT);
  assert.deepEqual([r.boite[1], r.boite[4]], [0, 25]);
  refuse(bat([pb(50, { anim: { genre: 'flotter', frequence: 10, amplitude: 6, phase: 0 } })]), /de 1 à 5 dm/, BATIMENT);
  // Pulser : la luminosité, à 0,5 Hz (30 par minute) au plus.
  refuse(bat([pb(50, { matiere: 'lumiere', eclat: 100, anim: { genre: 'pulser', frequence: 31, amplitude: 50, phase: 0 } })]), /une lumière qui clignote peut provoquer des crises/, BATIMENT);
  refuse(bat([pb(50, { anim: { genre: 'battre', frequence: 10, amplitude: 10, phase: 0 } })]), /« battre » n'est pas permise pour un bâtiment/, BATIMENT);
  refuse(bat([pb(50, { anim: { genre: 'orbiter', frequence: 10, amplitude: 0, phase: 0 } })]), /« orbiter » n'est pas permise/, BATIMENT);
});

test('bâtiment : la salle (100 × 100 × 100 dm au moins, plancher à 20 dm au plus, rien d’opaque au travers)', () => {
  const DEHORS = pb(10, { position: [100, 10, 100] });
  assert.ok(formesValides(bat([DEHORS], { salle: { position: [0, 50, 0], taille: [100, 100, 100] } }), BATIMENT));
  refuse(bat([DEHORS], { salle: { position: [0, 50, 0], taille: [99, 100, 100] } }), /Salle, taille \(au moins 100 dm de côté\) \(x\) : de 100 à 2000 dm/, BATIMENT);
  refuse(bat([DEHORS], { salle: { position: [0, 71, 0], taille: [100, 100, 100] } }), /Le plancher de la salle est à 21 dm : de 0 à 20 dm du sol/, BATIMENT);
  refuse(bat([DEHORS], { salle: { position: [0, 49, 0], taille: [100, 100, 100] } }), /plancher de la salle est à -1 dm/, BATIMENT);
  refuse(bat([DEHORS], { salle: { position: [80, 60, 0], taille: [100, 100, 100] } }), /^La salle sort de sa parcelle de 10 dm par la gauche/, BATIMENT);
  refuse(bat([DEHORS], { salle: { position: [0, 60, 0] } }), /Il manque le champ « taille » dans la salle/, BATIMENT);
  refuse(bat([DEHORS], { salle: { position: [0, 60, 0], taille: [100, 100, 100], nom: 'Agora' } }), /Champ inconnu « nom » dans la salle/, BATIMENT);
  // Une colonne opaque au milieu de la salle : refusée. En verre : acceptée. Un mur qui la touche par un bord : accepté.
  const salle = { position: [0, 60, 0], taille: [100, 100, 100] };
  refuse(bat([pb(60, { taille: [10, 100, 10] })], { salle }), /^La pièce 1 est opaque et traverse la salle : déplacez-la, ou faites-la en verre\.$/, BATIMENT);
  assert.ok(formesValides(bat([pb(60, { taille: [10, 100, 10], matiere: 'verre' })], { salle }), BATIMENT));
  assert.ok(formesValides(bat([pb(60, { position: [55, 60, 0], taille: [10, 100, 100] }), pb(5, { taille: [100, 10, 100] })], { salle }), BATIMENT));
  // Une pièce opaque qui flotte jusque dans la salle : refusée (l'enveloppe compte).
  refuse(bat([pb(4, { taille: [20, 8, 20], anim: { genre: 'flotter', frequence: 10, amplitude: 5, phase: 0 } })], { salle }), /opaque et traverse la salle/, BATIMENT);
});
