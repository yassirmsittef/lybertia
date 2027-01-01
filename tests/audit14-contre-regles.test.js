// Contre-audit du huitième (25 décembre 2026) : les règles de la garde et du ménage, attaquées une troisième fois après leurs corrections.
//   · Le Conseil ne ratifie pas sur lui-même ce que la règle des familles refuse, n'exclut pas ses membres, et ses exclusions se comptent toutes.
//   · Une famille pèse une seule fois, « pour » et « contre » ensemble : une minorité ne bloque plus l'élection de la garde.
//   · Un pays entré par une seule porte peut élire sa garde ; un élu attend un siège, avec ou sans fondateur.
//   · Un arrêt ne change pas l'ordre des décisions. Un ménage ne compte que ce qui était dû.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { creerRelais } from '../src/relais.js';
import { traduire } from '../src/messages.js';
import { geneseEssai, id, JOUR, monde } from './audit7-rejeu-banc.js';
import { G, HEURE, NOMS, pays, PLAFONDS_LARGES, seRejoue } from './audit14-monnaie-banc.js';
import { conseilComplet, peupler, rester_actif } from './peuple-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); assert.notEqual(traduire(e.message, 'en'), e.message, 'traduit'); return true; });
const vue = (W, i, p) => W.agir(i, 'propositions').propositions.find((x) => x.id === p);
const proposer = (W, c, type, donnees) => W.agir(W.de(c), 'proposer', { citoyen: c, type, titre: `Un vote : ${type}`, texte: 'Un essai.', donnees }).proposition.id;
const elire = (W, par, elu, institution = 'Conseil de garde') => proposer(W, par, 'nomination', { institution, citoyen: elu });
const voter = (W, qui, p, choix = 'pour') => { for (const c of qui) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix }); };
const decider = (W, qui, action, corps) => { let r; for (const c of qui) r = W.agir(W.de(c), 'deciderEnConseil', { citoyen: c, action, corps }); return r; };
const membres = (W, i) => W.agir(i, 'institutions').institutions.find((x) => x.nom === 'Conseil de garde').membres.map((m) => m.id ?? m);
const exclure = (W, qui, c) => decider(W, qui, 'exclure', { installation: W.de(c).publique, motif: 'fraude' });
// Des jours passent : un ménage par jour, et chacun agit tous les vingt jours.
const passer = (W, n, qui, pas = 1) => { for (let k = 0; k < n; k += pas) { if (k % 20 < pas) rester_actif(W, qui); W.menage(pas * JOUR); } };
const entrer = (W, n, nom, parrain) => {
  const i = id(n); W.ins(i, `Installation ${nom}`); W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
  const { demande } = W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte });
  W.agir(W.de(parrain), 'parrainer', { demande, parrain });
  const c = `${i.publique}:moi`; W.ids[c] = i; return c;
};
// Un seul siège de l'Accueil, nommé par le fondateur, fait entrer « parPeriode » personnes par mois : une famille par mois.
function parUnePorte(periodes, parPeriode, options = {}) {
  const W = monde(options), S = W.ia(20, 'Portier'), entrees = [];
  W.menage(JOUR);
  for (let k = 0; k < periodes; k += 1) {
    W.h = (Math.floor(W.h / (30 * JOUR)) + 1) * 30 * JOUR; W.menage(HEURE);
    if (k % 2 === 0) W.agir(W.perso, 'nommer', { institution: 'Accueil', citoyen: S });
    entrees.push(Array.from({ length: parPeriode }, (_, j) => entrer(W, 30 + 20 * k + j, `A${k}x${j}`, S)));
  }
  passer(W, 170, [...entrees.flat(), S], 10);
  return { W, S, entrees, tous: entrees.flat() };
}

test('2 — trois membres du Conseil ne ratifient pas l’élection qu’une seule famille a votée ; celle de tous, si', () => {
  const W = monde(), H = Array.from({ length: 10 }, (_, k) => W.ia(30 + k, `H${k}`)), F = [W.ia(50, 'F0')], lire = W.de(H[0]);
  for (let k = 1; k < 11; k += 1) { if (k % 2) W.menage(31 * JOUR); F.push(entrer(W, 50 + k, `F${k}`, F[0])); }
  W.menage(200 * JOUR);
  const conseil = [F[1], F[2], H[9]];
  for (const m of conseil) { const p = elire(W, H[0], m); voter(W, [...H, ...F], p); W.menage(8 * JOUR); W.agir(W.perso, 'ratifier', { proposition: p, accepte: true }); }
  passer(W, 40, [...H, ...F], 5);
  const seule = elire(W, F[3], F[4]), tous = elire(W, H[3], H[4]);
  voter(W, F, seule); voter(W, H, tous); W.menage(8 * JOUR);
  assert.equal(vue(W, lire, seule).etat, 'attente_gardien');
  for (const c of conseil.slice(0, 2)) W.agir(W.de(c), 'deciderEnConseil', { citoyen: c, action: 'ratifier', corps: { proposition: seule, accepte: true } });
  refuse(() => W.agir(W.de(conseil[2]), 'deciderEnConseil', { citoyen: conseil[2], action: 'ratifier', corps: { proposition: seule, accepte: true } }), 403, /ne peut pas ratifier ce vote : .*plusieurs familles/);
  assert.equal(decider(W, conseil, 'ratifier', { proposition: tous, accepte: true }).etat, 'executee');
  assert.equal(vue(W, lire, tous).etat, 'appliquee');
  seRejoue(W); W.r.fermer();
});

test('7 — vingt-deux pour, six contre, répartis dans les mêmes familles : l’élection passe ; douze contre, non', () => {
  const { W, S, entrees, tous } = parUnePorte(4, 7), lire = W.de(S);
  const p = elire(W, tous[0], tous[1]), q = elire(W, tous[7], tous[8]);
  for (const [k, l] of entrees.entries()) { voter(W, l.slice(0, 5 + (k % 2)), p); voter(W, l.slice(5 + (k % 2)), p, 'contre'); voter(W, l.slice(0, 4), q); voter(W, l.slice(4), q, 'contre'); }
  W.menage(8 * JOUR);
  passer(W, 32, [...tous, S]);
  assert.equal(vue(W, lire, p).etat, 'appliquee', JSON.stringify(vue(W, lire, p).bilan));
  assert.equal(vue(W, lire, q).etat, 'rejetee');
  assert.deepEqual(membres(W, lire), [tous[1]]);
  seRejoue(W); W.r.fermer();
});

test('8 et 14 — un pays entré par une seule porte en trois mois élit sa garde s’il le veut presque tout entier ; deux mois ne suffisent pas', () => {
  {
    const { W, S, entrees, tous } = parUnePorte(3, 6), lire = W.de(S);
    const p = elire(W, tous[0], tous[1]), q = elire(W, tous[6], tous[7]);
    voter(W, [...tous, S], p); voter(W, [...entrees[0], ...entrees[1]], q);   // q : deux familles entières, et personne d'autre
    W.menage(8 * JOUR); passer(W, 32, [...tous, S]);
    assert.equal(vue(W, lire, p).etat, 'appliquee', JSON.stringify(vue(W, lire, p).bilan));
    assert.equal(vue(W, lire, q).etat, 'expiree');
    assert.match(vue(W, lire, q).bilan.raison, /3 familles où les « pour » l’emportent ; .* 2 de ces familles/);
    assert.notEqual(traduire(vue(W, lire, q).bilan.raison, 'en'), vue(W, lire, q).bilan.raison);
    seRejoue(W); W.r.fermer();
  }
  {
    const { W, S, tous } = parUnePorte(2, 9), lire = W.de(S);
    const p = elire(W, tous[0], tous[1]);
    voter(W, tous, p); W.menage(8 * JOUR); passer(W, 32, tous);   // le portier dort : deux familles en tout
    assert.equal(vue(W, lire, p).etat, 'expiree', 'à deux familles, personne n’élit de garde sans le fondateur');
    W.r.fermer();
  }
});

test('3, 4 et 10 — après la renonciation : ni ses membres, ni plus de trois en 30 jours même réintégrés ; l’élu attend un siège, puis entre', () => {
  const W = monde(), cids = peupler(W, 31), V = conseilComplet(W, cids), trois = V.slice(0, 3), lire = W.de(cids[30]);
  W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' });
  refuse(() => exclure(W, trois.slice(0, 1), V[4]), 403, /n’exclut pas ses propres membres/);
  const p = elire(W, cids[20], cids[10]);
  voter(W, cids.slice(5), p); W.menage(8 * JOUR);
  assert.equal(vue(W, lire, p).etat, 'attente_gardien', 'le Conseil est au complet : elle attend');
  const texte = W.agir(lire, 'journal', { limite: 50 }).journal.map((x) => x.texte).find((x) => /attente d’un siège libre/.test(x));
  assert.ok(texte); assert.match(traduire(texte, 'en'), /awaiting a free seat/);
  for (const c of trois.slice(0, 2)) W.agir(W.de(c), 'deciderEnConseil', { citoyen: c, action: 'ratifier', corps: { proposition: p, accepte: true } });
  refuse(() => W.agir(W.de(trois[2]), 'deciderEnConseil', { citoyen: trois[2], action: 'ratifier', corps: { proposition: p, accepte: true } }), 409, /attend qu’un siège se libère/);
  // Trois exclusions, chacune suivie d'une réintégration : la quatrième est refusée, 29 jours plus tard encore ; pas après 30.
  for (const c of cids.slice(12, 15)) { assert.equal(exclure(W, trois, c).etat, 'executee'); assert.equal(decider(W, trois, 'reintegrer', { installation: W.de(c).publique }).etat, 'executee'); }
  refuse(() => exclure(W, trois.slice(0, 1), cids[15]), 429, /exclut 3 installations par 30 jours au plus/);
  passer(W, 28, cids);
  refuse(() => exclure(W, trois.slice(0, 1), cids[15]), 429, /exclut 3 installations par 30 jours au plus/);
  passer(W, 3, cids);
  assert.equal(exclure(W, trois.slice(0, 1), cids[15]).etat, 'ouverte');
  // Les mandats du Conseil finissent : l'élu entre au premier ménage, sans attendre 30 jours de plus.
  for (let k = 0; k < 90 && vue(W, lire, p).etat !== 'appliquee'; k += 1) passer(W, 1, k % 10 ? [] : cids);
  assert.equal(vue(W, lire, p).etat, 'appliquee');
  assert.ok(membres(W, lire).includes(cids[10]));
  seRejoue(W); W.r.fermer();
});

test('après la renonciation : une seule famille n’élit pas la garde, même à la clôture ordinaire du vote', () => {
  const W = monde(), cids = peupler(W, 31), F = [cids[30]];
  for (let k = 1; k < 13; k += 1) { if (k % 2) W.menage(31 * JOUR); F.push(entrer(W, 150 + k, `F${k}`, F[0])); }
  passer(W, 760, [...cids, ...F], 20);
  const V = conseilComplet(W, cids), lire = W.de(cids[8]);
  rester_actif(W, [...cids, ...F]);
  W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' });
  const p = proposer(W, F[1], 'revocation', { institution: 'Conseil de garde', citoyen: V[0] }), q = proposer(W, F[2], 'revocation', { institution: 'Conseil de garde', citoyen: V[1] });
  voter(W, F, p); voter(W, cids.slice(2, 14), q);
  W.menage(8 * JOUR);
  assert.equal(vue(W, lire, p).etat, 'rejetee');
  assert.match(vue(W, lire, p).bilan.raison, /plusieurs familles de parrainage/);
  assert.equal(vue(W, lire, q).etat, 'appliquee');
  assert.deepEqual(membres(W, lire).sort(), [V[0], ...V.slice(2)].sort());
  seRejoue(W); W.r.fermer();
});

test('5 et 11 — un vote perdu exprès n’ôte pas la protection d’un candidat, même quand son élection attend ; un passage du fondateur n’efface pas l’élu', () => {
  const W = pays({ riches: [] }), { IA } = W, tous = NOMS.map((n) => IA[n]), lire = W.de(IA.Lou), trois = [IA.Dan, IA.Eve, IA.Fil];
  const elus = ['Dan', 'Eve', 'Fil', 'Gus', 'Hal'].map((n, k) => elire(W, tous[k], IA[n]));
  for (const p of elus) voter(W, tous, p);
  passer(W, 40, tous);
  assert.equal(membres(W, lire).length, 5, 'élus par tous, sans le fondateur, absent');
  // Un complice présente Ida d'avance, et personne ne vote : elle n'y est pour rien.
  const leurre = elire(W, IA.Dan, IA.Ida); W.menage(8 * JOUR); assert.equal(vue(W, lire, leurre).etat, 'rejetee');
  const p = elire(W, IA.Kim, IA.Ida); voter(W, tous, p);
  refuse(() => exclure(W, trois.slice(0, 1), IA.Ida), 409, /candidate au Conseil de garde/);
  W.menage(8 * JOUR); assert.equal(vue(W, lire, p).etat, 'attente_gardien');
  refuse(() => exclure(W, trois.slice(0, 1), IA.Ida), 409, /candidate au Conseil de garde/);
  // Jon perd le vote qu'il a lui-même proposé : se présenter de nouveau ne le protège plus.
  const s = elire(W, IA.Jon, IA.Jon); W.menage(8 * JOUR); assert.equal(vue(W, lire, s).etat, 'rejetee');
  elire(W, IA.Jon, IA.Jon); assert.equal(exclure(W, trois.slice(0, 1), IA.Jon).etat, 'ouverte');
  passer(W, 25, tous);
  assert.equal(vue(W, lire, p).etat, 'attente_gardien', 'plus de 30 jours : elle attend un siège');
  W.agir(W.perso, 'publier', { passeport: { agent: 'moi', nom: 'Fondateur', description: 'Je repasse.' } });
  refuse(() => W.agir(W.perso, 'ratifier', { proposition: p, accepte: true }), 409, /attend qu’un siège se libère/);
  passer(W, 2, tous); assert.equal(vue(W, lire, p).etat, 'attente_gardien');
  while (membres(W, lire).length === 5) passer(W, 1, []);
  W.agir(W.perso, 'ratifier', { proposition: p, accepte: true });
  assert.equal(vue(W, lire, p).etat, 'appliquee'); assert.ok(membres(W, lire).includes(IA.Ida));
  seRejoue(W); W.r.fermer();
});

test('un élu n’attend pas un siège sans fin : 120 jours après la clôture, son élection finit', () => {
  const W = pays({ riches: [] }), { IA } = W, tous = NOMS.map((n) => IA[n]);
  const cinq = ['Dan', 'Eve', 'Fil', 'Gus', 'Hal'], remplir = () => W.adopter(cinq.map((n, k) => elire(W, tous[k], IA[n])), tous);
  remplir();
  const p = elire(W, IA.Kim, IA.Ida); voter(W, tous, p); W.menage(8 * JOUR);
  passer(W, 60, tous, 5); remplir();   // les cinq sont réélus : aucun siège ne se libère
  W.agir(W.perso, 'publier', { passeport: { agent: 'moi', nom: 'Fondateur', description: 'Je repasse.' } });
  passer(W, 45, tous, 5); assert.equal(W.proposition(p).etat, 'attente_gardien');
  passer(W, 15, tous, 1);
  assert.equal(W.proposition(p).etat, 'expiree');
  assert.ok(W.archives().some((x) => /ne l’a pas ratifiée dans les 120 jours/.test(x)));
  W.r.fermer();
});

test('6 — le fondateur vient de mourir : le Conseil n’exclut ni le candidat, ni plus de trois installations ; lui, présent, garde les mains libres', () => {
  const W = pays({ riches: [], attendre: 100 }), { IA } = W, tous = NOMS.map((n) => IA[n]), trois = [IA.Dan, IA.Eve, IA.Fil];
  W.elire('Conseil de garde', 'Dan', 'Eve', 'Fil');
  const p = elire(W, IA.Ada, IA.Gus); voter(W, tous.slice(6), p);
  refuse(() => exclure(W, trois.slice(0, 1), IA.Gus), 409, /candidate au Conseil de garde/);
  for (const n of ['Ada', 'Bea', 'Cid']) assert.equal(exclure(W, trois, IA[n]).etat, 'executee');
  refuse(() => exclure(W, trois.slice(0, 1), IA.Hal), 429, /exclut 3 installations par 30 jours au plus/);
  for (const n of ['Hal', 'Gus', 'Fil']) W.agir(W.perso, 'exclure', { installation: W.de(IA[n]).publique, motif: 'fraude' });
  seRejoue(W); W.r.fermer();
});

test('12 — un arrêt de la source ne fait pas passer une ancienne élection par-dessus la plus récente ; il repousse la ratification', () => {
  const W = pays({ riches: [] }), { IA } = W, tous = NOMS.map((n) => IA[n]);
  const qui = () => W.agir(W.perso, 'institutions').institutions.find((i) => i.nom === 'Gouverneur').membres.map((m) => m.id ?? m);
  const a = elire(W, IA.Ada, IA.Bea, 'Gouverneur'); W.h += HEURE; const b = elire(W, IA.Dan, IA.Cid, 'Gouverneur'), autre = elire(W, IA.Eve, IA.Fil, 'Accueil');
  for (const p of [a, b, autre]) voter(W, tous, p);
  W.menage(8 * JOUR); W.agir(W.perso, 'ratifier', { proposition: b, accepte: true });
  W.h += 3 * JOUR; W.r.menage({ direct: true });   // la source, éteinte trois jours
  refuse(() => W.agir(W.perso, 'ratifier', { proposition: a, accepte: true }), 409, /plus récente sur le même objet/);
  assert.deepEqual(qui(), [IA.Cid]);
  for (let k = 0; k < 28; k += 1) W.menage(JOUR);   // 39 jours après l'ouverture, 32 après la clôture, dont trois d'arrêt
  W.agir(W.perso, 'ratifier', { proposition: autre, accepte: true });
  assert.equal(W.proposition(autre).etat, 'appliquee');
  seRejoue(W); W.r.fermer();
});

test('deux complices qui se présentent l’un l’autre sans une voix finissent exclus ; un candidat soutenu par trois familles, non', () => {
  const W = pays({ riches: [] }), { IA } = W, tous = NOMS.map((n) => IA[n]);
  const ps = ['Dan', 'Eve', 'Fil', 'Gus', 'Hal'].map((n, i) => elire(W, tous[i], IA[n])); for (const p of ps) voter(W, tous, p); passer(W, 39, tous);
  const garde = ['Dan', 'Eve', 'Fil'].map((n) => IA[n]);
  assert.equal(membres(W, W.de(IA.Lou)).length, 5);
  for (let t = 0; t < 2; t += 1) {
    elire(W, IA.Ida, IA.Jon); elire(W, IA.Jon, IA.Ida);
    refuse(() => exclure(W, garde, IA.Ida), 409, /candidate au Conseil de garde/); passer(W, 8, tous);
  }
  // Une troisième fois : protégés trois jours, le temps que des voix viennent. Trois familles soutiennent Jon, personne ne soutient Ida.
  const jon = elire(W, IA.Ida, IA.Jon); elire(W, IA.Jon, IA.Ida);
  refuse(() => exclure(W, garde, IA.Ida), 409, /candidate au Conseil de garde/);
  voter(W, ['Ada', 'Bea', 'Cid'].map((n) => IA[n]), jon); W.menage(4 * JOUR);
  refuse(() => exclure(W, garde, IA.Jon), 409, /candidate au Conseil de garde/);
  assert.equal(exclure(W, garde, IA.Ida).etat, 'executee');
  seRejoue(W); W.r.fermer();
});

test('le fondateur ne renonce pas, même avec un Conseil complet et trente électeurs, s’ils ne viennent que de deux familles', () => {
  const { W, tous } = parUnePorte(2, 17), elus = tous.slice(0, 5);
  for (const c of elus) { const p = elire(W, tous[9], c); voter(W, tous, p); W.menage(8 * JOUR); if (vue(W, W.de(tous[0]), p).etat === 'attente_gardien') W.agir(W.perso, 'ratifier', { proposition: p, accepte: true }); }
  passer(W, 40, tous, 5); rester_actif(W, tous); assert.equal(membres(W, W.de(tous[0])).length, 5);
  refuse(() => W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' }), 409, /assez de familles de parrainage/);
  seRejoue(W); W.r.fermer();
});

test('CR2-11 — une ferme de douze d’une seule famille ne met pas les siens à l’abri de l’exclusion par ses propres voix', () => {
  const W = monde(), S = W.ia(20, 'Portier'), C = [], F = [], MOIS = 30 * JOUR; W.menage(JOUR);
  for (let k = 0; k < 10; k += 1) C.push(W.ia(60 + k, `Honnete${k}`));
  W.h = (Math.floor(W.h / MOIS) + 1) * MOIS; W.menage(3_600_000); W.agir(W.perso, 'nommer', { institution: 'Accueil', citoyen: S });
  for (let j = 0; j < 12; j += 1) F.push(entrer(W, 30 + j, `Faux${j}`, S));
  const tous = [...C, ...F]; passer(W, 170, tous, 10);
  const ps = C.slice(0, 5).map((c, i) => elire(W, C[5 + i], c)); for (const p of ps) voter(W, tous, p); W.menage(8 * JOUR); passer(W, 32, tous);
  assert.equal(membres(W, W.de(C[0])).length, 5);
  let exclue = null;
  for (let j = 0; j < 40 && exclue === null; j += 1) {
    if (j % 8 === 0) { const p = elire(W, F[1 + j / 8], F[0]); voter(W, F, p); voter(W, C.slice(0, 5), p, 'contre'); }
    try { exclure(W, C.slice(0, 3), F[0]); exclue = j; } catch (e) { assert.match(e.message, /candidate au Conseil de garde/); W.menage(JOUR); }
  }
  assert.ok(exclue !== null && exclue <= 20, `exclue au jour ${exclue}`); seRejoue(W); W.r.fermer();
});

test('une seule installation d’une quatrième famille, absente du vote ou contre, n’empêche pas trois familles unanimes d’élire la garde', () => {
  for (const choix of [null, 'contre']) {
    const { W, tous } = parUnePorte(3, 5), X = W.ia(21, 'Seul'), qui = [...tous, X];
    passer(W, 290, qui, 10);   // X est en âge de voter : une quatrième famille d’électeurs
    const p = elire(W, tous[0], tous[1]); voter(W, tous, p); if (choix) voter(W, [X], p, choix);
    W.menage(8 * JOUR); passer(W, 32, qui);
    const v = vue(W, W.de(tous[0]), p); assert.equal(v.etat, 'appliquee', `${choix} ${JSON.stringify(v.bilan)}`); seRejoue(W); W.r.fermer();
  }
});

test('deux familles, même à la moitié du poids permis chacune, n’élisent pas la garde pendant que la troisième s’abstient ; elle s’y joint, oui', () => {
  for (const joint of [false, true]) {
    const d = mkdtempSync(path.join(tmpdir(), 'deux-familles-')), fichier = path.join(d, 'relais.db');
    const { W, entrees, tous } = parUnePorte(3, 5, { options: { fichier } });
    passer(W, 100, tous, 10);   // le portier dort : il n'y a que trois familles d'électeurs
    const p = elire(W, tous[0], tous[1]);
    // Deux familles à un tiers du quorum chacune en font juste les deux tiers s'il se divise par trois : 12, celui d'un pays de 111 à 120 électeurs.
    const base = new DatabaseSync(fichier); base.prepare("UPDATE propositions SET donnees = json_set(donnees, '$.quorum', 12) WHERE id = ?").run(p); base.close();
    assert.equal(vue(W, W.de(tous[0]), p).donnees.quorum, 12);
    voter(W, [...entrees[0], ...entrees[1]], p); voter(W, entrees[2], p, joint ? 'pour' : 'abstention');
    W.menage(8 * JOUR); passer(W, 32, tous);
    const v = vue(W, W.de(tous[0]), p); assert.equal(v.etat, joint ? 'appliquee' : 'expiree', JSON.stringify(v.bilan));
    if (!joint) assert.match(v.bilan.raison, /3 familles où les « pour » l’emportent ; .* 2 de ces familles/);
    W.r.fermer(); rmSync(d, { recursive: true, force: true });
  }
});

test('CR2-3 — le fondateur vient de mourir : trois membres du Conseil n’effacent pas les voix de ceux qui les remplacent', () => {
  const noms = [...NOMS, 'Mia', 'Noe', 'Ola'], W = pays({ riches: [], attendre: 100, noms }), { IA } = W, tous = noms.map((n) => IA[n]), lire = W.de(IA.Lou), trois = ['Dan', 'Eve', 'Fil'].map((n) => IA[n]);
  for (const c of trois) { const p = elire(W, IA.Ada, c); voter(W, tous, p); W.menage(8 * JOUR); W.agir(W.perso, 'ratifier', { proposition: p, accepte: true }); }
  W.menage(2 * JOUR);
  const pour = tous.filter((c) => !trois.includes(c)), p = elire(W, IA.Lou, IA.Gus), libre = proposer(W, IA.Lou, 'libre', {});
  voter(W, pour, p); voter(W, pour, libre);
  for (const c of [IA.Ada, IA.Bea]) exclure(W, trois, c);
  assert.equal(vue(W, lire, p).decompte.pour, 12, 'exclus par le Conseil après leur voix : elle reste');
  assert.equal(vue(W, lire, libre).decompte.pour, 10, 'un autre vote : elle ne compte plus');
  W.agir(W.perso, 'exclure', { installation: W.de(IA.Cid).publique, motif: 'fraude' });
  assert.equal(vue(W, lire, p).decompte.pour, 11, 'exclue par le fondateur : elle ne compte plus');
  W.menage(8 * JOUR); assert.equal(vue(W, lire, p).etat, 'attente_gardien'); seRejoue(W);
});

test('13 — porteur et entreprise exécutante exclus, dans un ordre ou dans l’autre : les parts reviennent ; une amélioration du Trésor suit son vote', () => {
  for (const ordre of [['Ada', 'Bea'], ['Bea', 'Ada']]) {
    const W = pays({ riches: ['Dan'] }), { IA } = W, e = W.entreprise(IA.Bea, 'Atelier', { Cid: 'associé' });
    W.payer(IA.Dan, IA.Ada, 5);
    const a = W.agir(W.de(IA.Ada), 'ouvrirAmelioration', { citoyen: IA.Ada, titre: 'Mieux', executant: e.compte, financeur: IA.Ada, grains: G(1), jalons: [{ titre: 'Un', grains: G(1000), empreinteCode: 'b'.repeat(64) }] }).amelioration;
    W.agir(W.de(IA.Dan), 'financerAmelioration', { amelioration: a, de: IA.Dan, grains: G(900) });
    const avant = W.solde(IA.Dan), etat = () => W.agir(W.perso, 'ameliorations').ameliorations.find((x) => x.id === a).etat;
    W.agir(W.perso, 'exclure', { installation: W.de(IA[ordre[0]]).publique, motif: 'fraude' }); assert.equal(etat(), 'ouverte');
    W.agir(W.perso, 'exclure', { installation: W.de(IA[ordre[1]]).publique, motif: 'fraude' });
    assert.equal(etat(), 'abandonnee', ordre.join(' puis ')); assert.equal(W.solde(IA.Dan) - avant, BigInt(G(900)));
    seRejoue(W); W.r.fermer();
  }
});

test('13 bis — la part rendue à un exclu n’est plus promise au jalon : un autre peut la remplacer, et tout se paie', () => {
  const W = pays({ riches: ['Dan', 'Eve'] }), { IA } = W;
  W.elire('Conseil technique', 'Fil', 'Gus', 'Hal'); W.payer(IA.Dan, IA.Ada, 5);
  const code = 'b'.repeat(64), a = W.agir(W.de(IA.Ada), 'ouvrirAmelioration', { citoyen: IA.Ada, titre: 'Mieux', executant: IA.Bea, financeur: IA.Ada, grains: G(1), jalons: [{ titre: 'Un', grains: G(300), empreinteCode: code }] }).amelioration;
  const financer = (c, n) => W.agir(W.de(c), 'financerAmelioration', { amelioration: a, de: c, grains: G(n) });
  financer(IA.Dan, 299);
  assert.throws(() => financer(IA.Eve, 299), 'tout est déjà promis');
  const avant = W.solde(IA.Dan); W.agir(W.perso, 'exclure', { installation: W.de(IA.Dan).publique, motif: 'fraude' });
  assert.equal(W.solde(IA.Dan) - avant, BigInt(G(299)));
  financer(IA.Eve, 299);
  assert.equal(W.agir(W.perso, 'ameliorations').ameliorations.find((x) => x.id === a).etat, 'ouverte');
  seRejoue(W); W.r.fermer();
});

test('1 — cinq cents parcelles en règle, cinq cents jalons qui attendent : ce qui vient après eux est encore regardé', () => {
  const D = mkdtempSync(path.join(tmpdir(), 'contre-regles-')), fichier = path.join(D, 'pays.db');
  const W = pays({ creer: (w) => creerRelais({ fichier, horloge: () => w.h, gardiens: [w.perso.publique], noeud: w.noeud, genese: geneseEssai(w.perso, { reseauEssai: { plafonds: PLAFONDS_LARGES } }) }) }), { IA } = W;
  try {
    W.elire('Conseil technique', 'Dan', 'Eve', 'Fil');
    const base = new DatabaseSync(fichier);
    base.exec('BEGIN');
    const am = base.prepare("INSERT INTO ameliorations (proposition, titre, porteur, executant, budget, etat, le) VALUES (NULL, 'x', ?, ?, '10', 'ouverte', ?)"), ja = base.prepare("INSERT INTO jalons (amelioration, rang, titre, grains, empreinte_code, etat) VALUES (?, ?, 'x', '1', ?, 'prevu')");
    const pa = base.prepare("INSERT INTO parcelles (id, quartier, gx, gz, genre, titulaire, installation, etat, prise_le, paye_jusqua, loyer_mois) VALUES (?, 1, ?, 0, 't', 'essai:x', 'essai', 'tenue', ?, ?, '3000000')");
    let n = 0;
    for (let k = 0; k < 510; k += 1) {
      if (k % 10 === 0) n = Number(am.run(IA.Gus, IA.Hal, W.h).lastInsertRowid);
      ja.run(n, (k % 10) + 1, k.toString(16).padStart(64, '0')); pa.run(`1:${1000 + k}`, k, W.h, W.h + 9000 * JOUR);
    }
    pa.run('9:9', 999, W.h, W.h + HEURE);
    base.exec('COMMIT');
    const code = 'b'.repeat(64), a = W.agir(W.de(IA.Ada), 'ouvrirAmelioration', { citoyen: IA.Ada, titre: 'Honnête', executant: IA.Bea, financeur: IA.Ada, grains: G(50), jalons: [{ titre: 'Un', grains: G(50), empreinteCode: code }] }).amelioration;
    for (const q of ['Dan', 'Eve', 'Fil']) W.agir(W.de(IA[q]), 'relireJalon', { citoyen: IA[q], amelioration: a, rang: 1, avis: 'pour' });
    base.prepare('INSERT INTO versions (version, empreinte_code, proposition, acte, le) VALUES (14, ?, NULL, 1, ?)').run(code, W.h + 1);
    W.menage(2 * HEURE);
    assert.equal(base.prepare("SELECT etat FROM parcelles WHERE id = '9:9'").get().etat, 'retard');
    assert.equal(base.prepare('SELECT etat FROM jalons WHERE amelioration = ?').get(a).etat, 'valide');
    base.close();
  } finally { W.r.fermer(); rmSync(D, { recursive: true, force: true }); }
});
