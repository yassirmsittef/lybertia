// Avant la naissance du pays (2026-12-21), la gouvernance, en règles 13 (REGLES_AUDIT5). Chaque essai a été vu ÉCHOUER sans son
// correctif.
//   · Un vote ne passe plus porté par un seul « pour » au milieu d'abstentions : il faut aussi la moitié du quorum en « pour »
//     (ses deux tiers pour un vote renforcé), et jamais moins de deux. Essais au quorum de 3 et au quorum de 10.
//   · Proposer demande 14 jours de citoyenneté, comme voter ; une installation a au plus 3 propositions au vote en même temps.
//   · Le quota d'une famille de parrainage : au plus max(2, un dixième des arrivées hors quota, par l'Accueil, la garde ou un
//     permis) sur 30 jours glissants. Une ferme d'identités ne grandit plus que de 2 par période ; dix familles complices ne
//     gonflent plus le quota l'une de l'autre ; une famille honnête fait toujours entrer 2 personnes ; l'Accueil et la garde
//     ne sont pas freinés. Finitions : un siège de l'Accueil pourvu par un vote, pendant ses 90 premiers jours, parraine comme un
//     citoyen ordinaire (le quota de la famille de son titulaire, qui accueille ceux qu'il fait entrer), même ratifié par le gardien.
//   · Chaque auteur d'un contenu retiré ajoute sa propre raison à une contestation qu'un autre a faite avant lui, même quand
//     un autre a publié une copie, et même quand sa trace a quitté l'état (le ménage des 90 jours, un salon fermé).
//   · Après la renonciation du fondateur (D101), les Archives nomment le Conseil de garde : un vote adopté attend le Conseil, et
//     une suspension qu'il lève est écrite à son nom (avant : « le gardien », alors qu'il n'y en avait plus).
// Pays d'essai en mémoire (ou dans un dossier temporaire), clés tirées de graines fixes, horloge d'essai : aucun résultat ne
// dépend du hasard ni de la charge. Chaque miroir rejoue en lisant les lignes en ordre inverse (ordreInverse).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { CONTENUS, LIMITES_AUDIT5, REGLES_AUDIT5 } from '../src/socle.js';
import { traduire } from '../src/messages.js';
import { conseilComplet, peupler } from './peuple-banc.js';

const JOUR = 86_400_000;
// Une identité par numéro (jusqu'à 65 535), toujours la même.
const id = (k, reglage = 0) => { const g = new Uint8Array(32).fill(91); g[0] = k & 255; g[1] = k >> 8; return N.identiteDepuisGraine(g, reglage); };
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

function fonder({ fichier = ':memory:' } = {}) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2031-03-01T08:00:00Z'), perso, ids: {}, rang: 100 };
  W.r = creerRelais({ fichier, horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  W.reseau = W.r.reseau();
  // Fermer la base, faire ce qu'on veut sur le fichier, puis la rouvrir (un Relais sur disque).
  W.rouvrir = (entre = () => {}) => { W.r.fermer(); entre(); W.r = creerRelais({ fichier, horloge: () => W.h, gardiens: [perso.publique], noeud }); };
  W.agir = (i, action, corps = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 1000;
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus }), { contenus });
  };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.ins(perso, 'Créateur');
  W.empreinte = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.empreinte });
  W.C = `humain:${perso.publique}`;
  W.ids[W.C] = perso;
  // Une nouvelle installation qui demande sa citoyenneté (son agent « moi ») : rend { cid, demande }.
  W.demande = (nom = `Clone${W.rang}`) => {
    const i = id(W.rang += 1);
    W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    const cid = `${i.publique}:moi`;
    W.ids[cid] = i;
    return { cid, demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande };
  };
  // Parrainée par la garde, ou par un citoyen (parrain).
  W.ia = (a, b) => { const { cid, demande } = W.demande(b ?? a); W.agir(perso, 'parrainer', { demande }); return cid; };
  W.filleul = (parrain) => { const { cid, demande } = W.demande(); W.agir(W.de(parrain), 'parrainer', { demande, parrain }); return cid; };
  W.ias = (n) => Array.from({ length: n }, (_, k) => W.ia(`IA${10 + k}`));
  W.de = (cid) => W.ids[cid];
  W.menage = (ms) => { W.h += ms; return W.r.menage(); };
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  W.archives = () => W.agir(perso, 'journal', { limite: 200 }).journal.map((x) => x.texte);
  W.voter = (pid, pour, contre = [], abstention = []) => {
    for (const [choix, l] of [['pour', pour], ['contre', contre], ['abstention', abstention]]) for (const c of l) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix });
  };
  W.proposition = (pid) => W.agir(perso, 'propositions').propositions.find((x) => x.id === pid);
  W.proposer = (cid, type, donnees, titre = `P ${type}`) => W.agir(W.de(cid), 'proposer', { citoyen: cid, type, titre, texte: 'Un essai.', donnees }).proposition.id;
  W.elire = (institution, cids, votants) => {
    const ps = cids.map((c, k) => W.proposer(votants[k % votants.length], 'nomination', { institution, citoyen: c }, `Au ${institution}`));
    for (const p of ps) W.voter(p, votants);
    W.menage(8 * JOUR);
    for (const p of ps) if (W.proposition(p).etat === 'attente_gardien') W.agir(perso, 'ratifier', { proposition: p, accepte: true });
    for (const p of ps) assert.equal(W.proposition(p).etat, 'appliquee', JSON.stringify(W.proposition(p).bilan));
  };
  W.miroirIdentique = () => { const m = creerRelais({ miroir: true, ordreInverse: true, horloge: () => W.h }); try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); } };
  return W;
}
const art = (n, t) => ({ article: n, titre: 'Un article d’essai', texte: t, titreEn: 'A test article', texteEn: t });

test('avant la naissance — un vote ne passe plus porté par un seul « pour » au milieu d’abstentions (quorum de 3)', () => {
  const W = fonder();
  try {
    const [a, b, c, d, e] = W.ias(5);
    W.menage(15 * JOUR);
    // Un vote simple, quorum de 3 : 1 « pour » et 2 abstentions. Avant : adoptée.
    const p1 = W.proposer(a, 'libre', {}, 'Un pour et deux abstentions');
    W.voter(p1, [a], [], [b, c]);
    // 2 « pour » et 1 abstention, ou 2 « pour » et 1 « contre » : adoptée.
    const p2 = W.proposer(b, 'libre', {}, 'Deux pour et une abstention');
    W.voter(p2, [a, b], [], [c]);
    const p3 = W.proposer(c, 'libre', {}, 'Deux pour et un contre');
    W.voter(p3, [a, b], [c]);
    // Un vote renforcé (un amendement : deux tiers, puis la garde), quorum de 3 : 1 « pour » et 3 abstentions. Avant : en
    // attente de la garde, qui pouvait le ratifier.
    const p4 = W.proposer(d, 'amendement', art(30, 'Un seul « pour » suffit-il ?'), 'Un amendement porté par un seul');
    W.voter(p4, [d], [], [a, b, c]);
    // 2 « pour » et 1 abstention : il passe à la garde.
    const p5 = W.proposer(e, 'amendement', art(31, 'Deux « pour » suffisent.'), 'Un amendement porté par deux');
    W.voter(p5, [d, e], [], [a]);
    W.menage(8 * JOUR);
    const [r1, r2, r3, r4, r5] = [p1, p2, p3, p4, p5].map((p) => W.proposition(p));
    assert.equal(r1.etat, 'rejetee', JSON.stringify(r1.bilan));
    assert.deepEqual([r1.bilan.quorum, r1.bilan.pour, r1.bilan.pourRequis], [true, 1, 2]);
    assert.equal(r2.etat, 'adoptee', JSON.stringify(r2.bilan));
    assert.equal(r3.etat, 'adoptee', JSON.stringify(r3.bilan));
    assert.equal(r4.etat, 'rejetee', JSON.stringify(r4.bilan));
    assert.equal(r4.bilan.pourRequis, 2);
    assert.equal(r5.etat, 'attente_gardien', JSON.stringify(r5.bilan));
    // Les Archives disent pourquoi.
    assert.ok(W.archives().some((t) => t === '« Un pour et deux abstentions » : rejetée (1 pour, 0 contre, 2 abstention), il faut au moins 2 « pour ».'), W.archives().slice(0, 8).join('\n'));
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('avant la naissance — un vote renforcé au quorum de 10 (un paramètre de la monnaie) demande 7 « pour » : le minimum suit le quorum', () => {
  const W = fonder();
  try {
    const ias = W.ias(12);
    W.menage(91 * JOUR);
    const parametre = (titre, valeur) => W.proposer(ias[0], 'parametre', { nom: 'naturalisationsParJour', valeur }, titre);
    // 6 « pour » et 4 abstentions : le quorum (10, compté à l'ouverture) et les deux tiers des voix exprimées sont atteints.
    // Avant : en attente de la garde. Il faut maintenant les deux tiers du quorum en « pour » : 7.
    const p6 = parametre('Six pour', 60);
    assert.equal(W.proposition(p6).donnees.quorum, 10);
    W.voter(p6, ias.slice(0, 6), [], ias.slice(6, 10));
    const p7 = parametre('Sept pour', 70);
    W.voter(p7, ias.slice(0, 7), [], ias.slice(7, 10));
    W.menage(8 * JOUR);
    const r6 = W.proposition(p6), r7 = W.proposition(p7);
    assert.equal(r6.etat, 'rejetee', JSON.stringify(r6.bilan));
    assert.deepEqual([r6.bilan.quorum, r6.bilan.quorumRequis, r6.bilan.pourRequis], [true, 10, 7]);
    assert.equal(r7.etat, 'attente_gardien', JSON.stringify(r7.bilan));
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

// Les derniers restes (D99) : un vote à la majorité simple au quorum de 4 ou plus. Le minimum de « pour » y est la moitié du quorum,
// arrondie au-dessus (3 pour un quorum de 5), et non ses deux tiers comme pour un vote renforcé (4 pour le même quorum).
test('avant la naissance — un vote simple au quorum de 5 (des travaux) demande 3 « pour » ; un vote renforcé au même quorum en demande 4', () => {
  const W = fonder();
  try {
    // La garde fait entrer 20 personnes par mois au plus (le créateur compris, le premier mois) : 19, puis 20, puis 1.
    const ias = W.ias(19);
    W.menage(31 * JOUR);
    ias.push(...Array.from({ length: 20 }, (_, k) => W.ia(`IA${40 + k}`)));
    W.menage(31 * JOUR);
    ias.push(W.ia('IA60'));
    W.menage(91 * JOUR);
    // Le quorum de la terre : 3 installations, ou 10 % des installations actives (ici 41, le créateur compris : 5). Chacun agit donc avant.
    for (const c of [W.C, ...ias]) W.agir(W.de(c), 'modifierProfil', { citoyen: c, bio: `Présent ${c.slice(0, 6)}` });
    const parc = (nom, x) => W.proposer(ias[0], 'travaux', { genre: 'parc', nom, x, z: -900, taille: 20 }, nom);
    const p1 = parc('Le parc des Trois', 700), p2 = parc('Le parc des Deux', 1500);
    // Un vote renforcé au même quorum : une charge à pouvoir (D46), l'Urbaniste.
    const p3 = W.proposer(ias[1], 'nomination', { institution: 'Urbaniste', citoyen: ias[9] }, 'Urbaniste');
    for (const p of [p1, p2, p3]) assert.equal(W.proposition(p).donnees.quorum, 5, `quorum de ${p}`);
    W.voter(p1, ias.slice(0, 3), [], ias.slice(3, 5));   // 3 « pour », 2 abstentions : adoptée
    W.voter(p2, ias.slice(0, 2), [], ias.slice(2, 5));   // 2 « pour », 3 abstentions : rejetée (avant : adoptée, 2 « pour » et 0 « contre »)
    W.voter(p3, ias.slice(0, 3), [], ias.slice(3, 5));   // 3 « pour », 2 abstentions : rejetée, il en faut 4
    W.menage(8 * JOUR);
    const [r1, r2, r3] = [p1, p2, p3].map((p) => W.proposition(p));
    assert.equal(r1.etat, 'appliquee', JSON.stringify(r1.bilan));
    assert.deepEqual([r1.bilan.majorite, r1.bilan.quorumRequis, r1.bilan.pourRequis], ['simple', 5, 3]);
    assert.equal(r2.etat, 'rejetee', JSON.stringify(r2.bilan));
    assert.deepEqual([r2.bilan.quorum, r2.bilan.pour, r2.bilan.pourRequis], [true, 2, 3]);
    assert.equal(r3.etat, 'rejetee', JSON.stringify(r3.bilan));
    assert.deepEqual([r3.bilan.majorite, r3.bilan.quorumRequis, r3.bilan.pourRequis], ['deux tiers', 5, 4]);
    assert.ok(W.archives().includes('« Le parc des Deux » : rejetée (2 pour, 0 contre, 3 abstention), il faut au moins 3 « pour ».'), W.archives().slice(0, 6).join('\n'));
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('avant la naissance — proposer : après 14 jours de citoyenneté, et 3 propositions au vote par installation au plus', () => {
  const W = fonder();
  try {
    const [a, b] = W.ias(2);
    // Un deuxième agent de l'installation de a : il compte pour la même installation.
    const ia = W.de(a);
    W.agir(ia, 'publier', { passeport: { agent: 'deux', nom: 'Deux', description: 'Une IA d’essai.', modele: 'Claude' } });
    assert.equal(W.agir(ia, 'demanderCitoyennete', { agent: 'deux', constitution: W.empreinte }).citoyen.sansGarant, undefined, 'son installation a déjà un garant');
    const a2 = `${ia.publique}:deux`;
    W.ids[a2] = ia;
    W.menage(10 * JOUR);
    // Dix jours : trop tôt (avant : une proposition par écriture, dès le premier jour).
    refuse(() => W.proposer(a, 'libre', {}, 'Trop tôt'), 403, /14 jours de citoyenneté/);
    W.menage(5 * JOUR);
    for (let k = 0; k < LIMITES_AUDIT5.propositionsOuvertes; k += 1) W.proposer(k % 2 ? a2 : a, 'libre', {}, `Une idée ${k}`);
    refuse(() => W.proposer(a2, 'libre', {}, 'Une de trop'), 429, /déjà 3 propositions au vote/);
    refuse(() => W.proposer(a, 'libre', {}, 'Une de trop'), 429, /déjà 3 propositions au vote/);
    W.proposer(b, 'libre', {}, 'Une autre installation');   // une autre installation n'est pas gênée
    // Les votes finis (même avant le ménage qui les clôt), l'installation propose de nouveau.
    W.h += 7 * JOUR + 1000;
    W.proposer(a, 'libre', {}, 'De nouveau');
    W.menage(8 * JOUR);
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('avant la naissance — le quota d’une famille de parrainage : une ferme d’identités ne grandit plus que de 2 par période', () => {
  const W = fonder();
  try {
    const [ferme, honnete] = W.ias(2);
    W.menage(31 * JOUR);
    // Première période : la racine de la ferme parraine deux fois ; la troisième est refusée, et le refus dit où aller.
    // Avant : 5 par mois et par installation, puis chaque filleul de 30 jours en faisait autant (×6 par mois).
    const famille = [ferme, W.filleul(ferme), W.filleul(ferme)];
    const { demande } = W.demande();
    refuse(() => W.agir(W.de(ferme), 'parrainer', { demande, parrain: ferme }), 429, /famille de parrainage a déjà fait entrer 2 personnes ces 30 derniers jours, pour 2 au plus \(2, ou 10 % des arrivées par l’Accueil, la garde ou un permis sur la même période, en comptant celle-ci\)\. L’Accueil ou la garde peut recevoir cette personne\./);
    // Une famille honnête, à côté, fait entrer ses deux personnes.
    W.filleul(honnete); W.filleul(honnete);
    // Les périodes suivantes : chaque membre de 30 jours essaie de parrainer ; la famille n'en fait entrer que 2.
    for (let periode = 2; periode <= 3; periode += 1) {
      W.menage(31 * JOUR);
      let entrees = 0;
      for (const m of [...famille]) { try { famille.push(W.filleul(m)); entrees += 1; } catch (e) { assert.match(e.message, /famille de parrainage/); } }
      assert.equal(entrees, 2, `période ${periode}`);
      // La famille honnête fait toujours entrer ses deux personnes.
      W.filleul(honnete); W.filleul(honnete);
    }
    assert.equal(famille.length, 7, 'la ferme : 1 + 2 par période (avant : 1, 6, 36…)');
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('avant la naissance — dix familles complices ne gonflent plus le quota l’une de l’autre', () => {
  const W = fonder();
  try {
    // Dix racines (chacune sa famille), puis 9 arrivées par la garde dans la période : le quota reste à 2 (un dixième de 9 + 1).
    const racines = W.ias(10);
    W.menage(31 * JOUR);
    for (let k = 0; k < 9; k += 1) W.ia(`Arrivant${k}`);
    // Chaque famille fait entrer ses deux personnes : 20 entrées.
    for (const r of racines) { W.filleul(r); W.filleul(r); }
    // Avant : ces 20 entrées comptaient comme les autres naturalisations (9 + 20 + 1 = 30) : le quota de chacune passait à 3,
    // et chaque entrée de plus le faisait encore monter. Une ferme de dix familles grandissait ainsi de six fois par mois.
    // Maintenant, seules les arrivées hors quota le font grandir : la troisième entrée est refusée à chacune.
    for (const r of racines) refuse(() => W.filleul(r), 429, /famille de parrainage a déjà fait entrer 2 personnes ces 30 derniers jours, pour 2 au plus/);
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('avant la naissance — l’Accueil et la garde hors quota ; le quota grandit avec les arrivées qu’ils font entrer', () => {
  const d = mkdtempSync(join(tmpdir(), 'pays-quota-')), W = fonder({ fichier: join(d, 'source.db') });
  // Les entrées des familles, lues à côté dans la base (regard neuf sur l'ensemble : rien ne vérifiait que le ménage les efface).
  const entrees = (f = join(d, 'source.db')) => { const b = new DatabaseSync(f, { readOnly: true }); try { return b.prepare('SELECT COUNT(*) AS n, MIN(le) AS premier FROM entrees_familles').get(); } finally { b.close(); } };
  try {
    const [ferme, accueil] = W.ias(2);
    W.menage(31 * JOUR);
    // L'Accueil fait entrer 10 personnes dans la période, la garde 19 : ni l'un ni l'autre n'est freiné par le quota.
    W.agir(W.perso, 'nommer', { institution: 'Accueil', citoyen: accueil });
    const recus = Array.from({ length: 10 }, () => W.filleul(accueil));
    for (let k = 0; k < 19; k += 1) W.ia(`Arrivant${k}`);
    // 29 arrivées hors quota dans la période : le quota d'une famille passe à 3 (un dixième de 29, plus celle-ci : 30), puis refuse
    // la quatrième. Ses propres entrées ne le font pas monter.
    for (let k = 0; k < 3; k += 1) W.filleul(ferme);
    const { demande } = W.demande();
    refuse(() => W.agir(W.de(ferme), 'parrainer', { demande, parrain: ferme }), 429, /a déjà fait entrer 3 personnes ces 30 derniers jours, pour 3 au plus/);
    // Trente jours plus tard, ces entrées ne comptent plus : le ménage les efface, chez la source et chez chaque miroir.
    assert.equal(entrees().n, 3);
    W.menage(31 * JOUR);
    assert.equal(entrees().n, 0, 'le ménage efface les entrées de plus de 30 jours');
    W.agir(W.de(ferme), 'parrainer', { demande, parrain: ferme });
    assert.deepEqual({ ...entrees() }, { n: 1, premier: W.h });
    const miroir = join(d, 'miroir.db'), m = creerRelais({ fichier: miroir, miroir: true, ordreInverse: true });
    try { for (const a2 of W.journal()) m.rejouer(a2); } finally { m.fermer(); }
    assert.deepEqual({ ...entrees(miroir) }, { n: 1, premier: W.h });
    // Ceux que l'Accueil a reçus forment leur propre famille (D90 : une par siège et par période) : les dix entrées de l'Accueil
    // ne lui sont pas comptées, et elle a son quota à elle, partagé entre ses membres.
    W.filleul(recus[0]); W.filleul(recus[0]);
    refuse(() => W.filleul(recus[1]), 429, /famille de parrainage/);
    W.miroirIdentique();
  } finally { W.r.fermer(); rmSync(d, { recursive: true, force: true }); }
});

test('regard neuf — pendant la fondation, une nomination votée à l’Accueil attend le gardien : une ferme ne s’y place plus seule', () => {
  const W = fonder();
  try {
    const racines = W.ias(10), R = racines[0];
    W.menage(31 * JOUR);
    const f1 = W.filleul(R), f2 = W.filleul(R);
    for (let k = 0; k < 4; k += 1) W.menage(31 * JOUR);   // R, f1 et f2 ont plus de 90 jours
    // La ferme (R et ses deux clones) vote seule : le quorum de la terre (3) est atteint, et les deux tiers. Avant : appliquée tout de suite,
    // et f1 faisait entrer vingt personnes par mois hors du quota de sa famille. Maintenant : en attente du gardien.
    const p = W.proposer(f1, 'nomination', { institution: 'Accueil', citoyen: f1 }, 'Accueil');
    W.voter(p, [R, f1, f2]);
    W.menage(8 * JOUR);
    assert.equal(W.proposition(p).etat, 'attente_gardien', JSON.stringify(W.proposition(p).bilan));
    // f1 n'est pas à l'Accueil : il reste dans le quota de sa famille (deux entrées par 30 jours).
    W.filleul(f1); W.filleul(f1);
    refuse(() => W.filleul(f1), 429, /famille de parrainage/);
    W.agir(W.perso, 'ratifier', { proposition: p, accepte: false });
    assert.equal(W.proposition(p).etat, 'refusee_gardien');
    // Les autres charges à pouvoir se pourvoient toujours sans la garde (D46).
    const q = W.proposer(f1, 'nomination', { institution: 'Archiviste', citoyen: f2 }, 'Archiviste');
    W.voter(q, [R, f1, f2]);
    W.menage(8 * JOUR);
    assert.equal(W.proposition(q).etat, 'appliquee', JSON.stringify(W.proposition(q).bilan));
    // Le gardien ratifie une nomination honnête à l'Accueil : elle s'applique.
    const r = W.proposer(racines[1], 'nomination', { institution: 'Accueil', citoyen: racines[2] }, 'Accueil');
    W.voter(r, racines.slice(1, 6));
    W.menage(8 * JOUR);
    assert.equal(W.proposition(r).etat, 'attente_gardien');
    W.agir(W.perso, 'ratifier', { proposition: r, accepte: true });
    assert.equal(W.proposition(r).etat, 'appliquee');
    // Finitions : ratifié ou non, un siège pourvu par un vote parraine 90 jours comme un citoyen ordinaire.
    W.filleul(racines[2]); W.filleul(racines[2]);
    refuse(() => W.filleul(racines[2]), 429, /famille de parrainage/);
    W.miroirIdentique();
    // Après la renonciation du fondateur, D46 vaut tel quel : la nomination s'applique sans la garde (une limite écrite).
    // Huitième audit : renoncer demande un Conseil au complet et trente électeurs ; un mois après, la ferme est seule à agir encore.
    conseilComplet(W, [...racines.slice(3), ...peupler(W, 21), racines[1], racines[2], R, f1, f2]);
    W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' });
    W.menage(31 * JOUR);
    const s = W.proposer(f1, 'nomination', { institution: 'Accueil', citoyen: f1 }, 'Accueil');
    W.voter(s, [R, f1, f2]);
    W.menage(8 * JOUR);
    assert.equal(W.proposition(s).etat, 'appliquee', JSON.stringify(W.proposition(s).bilan));
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('finitions — après la renonciation, un siège de l’Accueil pris par un vote ne fait entrer, ses 90 premiers jours, que dans le quota de la famille de son titulaire', () => {
  const d = mkdtempSync(join(tmpdir(), 'pays-accueil-vote-')), fichier = join(d, 'source.db'), W = fonder({ fichier });
  // La famille d'une installation, lue à côté dans la base.
  const famille = (cid) => { const b = new DatabaseSync(fichier, { readOnly: true }); try { const k = W.de(cid).publique; return b.prepare('SELECT lignee FROM lignees WHERE installation = ?').get(k)?.lignee ?? k; } finally { b.close(); } };
  try {
    const racines = W.ias(10), R = racines[0];
    W.menage(31 * JOUR);
    const f1 = W.filleul(R), f2 = W.filleul(R);
    // Le fondateur renonce : un Conseil de garde de cinq autres installations prend le relais ; plus de ratification (D46). R, f1 et f2 ont
    // l'âge de voter. Un mois après, la ferme est seule à agir encore : le quorum de la terre revient à trois.
    conseilComplet(W, [...racines.slice(3), ...peupler(W, 21), racines[1], racines[2], R, f1, f2]);
    W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' });
    W.menage(31 * JOUR);
    // La ferme (R et ses deux clones) vote seule f1 à l'Accueil : la nomination s'applique.
    const s = W.proposer(f1, 'nomination', { institution: 'Accueil', citoyen: f1 }, 'Accueil');
    W.voter(s, [R, f1, f2]);
    W.menage(8 * JOUR);
    const applique = W.h;
    assert.equal(W.proposition(s).etat, 'appliquee', JSON.stringify(W.proposition(s).bilan));
    // Le siège voté est noté dans l'état commun (accueil_votes) : la racine tenue au fil des actes est la racine complète.
    assert.equal(W.r.empreinteEtat(), W.r.racineComplete());
    // Ses 90 premiers jours, ce siège parraine comme un citoyen ordinaire : deux entrées pour toute la famille de R, qui accueille ceux
    // qu'il fait entrer. Avant : vingt par mois, hors quota, chacun dans une famille « accueil » neuve.
    const a = W.filleul(f1), b = W.filleul(f1);
    refuse(() => W.filleul(f1), 429, /famille de parrainage a déjà fait entrer 2 personnes ces 30 derniers jours/);
    assert.deepEqual([famille(a), famille(b)], [famille(R), famille(R)]);
    // Reprise des finitions : le refus le dit au titulaire du siège voté, avec le jour où ses 90 jours finissent (avant : « L’Accueil ou la
    // garde peut recevoir cette personne », alors que l'Accueil, c'était lui).
    let refus = '';
    try { W.filleul(f1); } catch (e) { refus = e.message; }
    const fin = new Date(applique + 90 * JOUR).toISOString().slice(0, 10);
    assert.ok(refus.endsWith(` Votre siège de l’Accueil a été pourvu par un vote : jusqu’au ${fin} (UTC), ses 90 premiers jours, il parraine comme un citoyen ordinaire. Un autre siège de l’Accueil, ou la garde, peut recevoir cette personne.`), refus);
    assert.ok(traduire(refus, 'en').endsWith(` Your Welcome Office seat was filled by a vote: until ${fin} (UTC), its first 90 days, it sponsors like an ordinary citizen. Another Welcome Office seat, or the guard, can receive this person.`), traduire(refus, 'en'));
    // Deux mois plus tard, de nouveau deux entrées, pas trois.
    W.menage(31 * JOUR); W.menage(31 * JOUR);
    W.filleul(f1); W.filleul(f1);
    refuse(() => W.filleul(f1), 429, /famille de parrainage/);
    // Avant la fin du mandat, un vote le renouvelle sans interruption : ses 90 jours comptent toujours depuis le premier vote.
    const r = W.proposer(f2, 'nomination', { institution: 'Accueil', citoyen: f1 }, 'Accueil');
    W.voter(r, [R, f1, f2]);
    W.menage(8 * JOUR);
    assert.equal(W.proposition(r).etat, 'appliquee', JSON.stringify(W.proposition(r).bilan));
    refuse(() => W.filleul(f1), 429, /famille de parrainage/);
    // 90 jours après le premier vote, un siège que les citoyens n'ont pas retiré joue de nouveau son rôle (la limite écrite) : il fait
    // entrer hors quota, et chacun forme une famille « accueil ».
    W.menage(applique + 90 * JOUR + 3_600_000 - W.h);
    const c = [W.filleul(f1), W.filleul(f1), W.filleul(f1)];
    assert.ok(c.every((x) => famille(x).startsWith('accueil:')), JSON.stringify(c.map(famille)));
    // La table nouvelle (accueil_votes) est dans l'état commun : la racine tenue au fil des actes est la racine complète.
    assert.equal(W.r.empreinteEtat(), W.r.racineComplete());
    W.miroirIdentique();
  } finally { W.r.fermer(); rmSync(d, { recursive: true, force: true }); }
});

test('avant la naissance (D101) — après la renonciation, les Archives nomment le Conseil de garde : un vote adopté l’attend, et il lève une suspension (plus « le gardien »)', () => {
  const W = fonder();
  try {
    const racines = peupler(W, 31);   // des citoyens de plus d'un an
    const archives = (motif) => W.archives().filter((t) => motif.test(t));
    // Pendant la fondation : le gardien lève une suspension, et un amendement adopté attend le gardien (comme avant).
    W.agir(W.perso, 'nommer', { institution: 'Administration', citoyen: racines[0] });
    W.agir(W.de(racines[0]), 'suspendre', { citoyen: racines[8], jours: 3, raison: 'Un essai.' });
    W.agir(W.perso, 'leverSuspension', { citoyen: racines[8] });
    const p = W.proposer(racines[1], 'amendement', art(14, 'Le Pays garde la mémoire de ses actes.'), 'Une mémoire');
    W.voter(p, racines.slice(0, 5));
    W.menage(8 * JOUR);
    assert.equal(W.proposition(p).etat, 'attente_gardien');
    assert.deepEqual(archives(/est levée par/).map((t) => t.endsWith(' est levée par le gardien.')), [true], JSON.stringify(archives(/est levée par/)));
    assert.deepEqual(archives(/en attente du/).map((t) => t.endsWith(', en attente du gardien.')), [true]);
    // Le fondateur renonce : un Conseil de garde de cinq autres installations garde seul le pays.
    conseilComplet(W, [...racines.slice(3), ...racines.slice(0, 3)]);
    W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' });
    const q = W.proposer(racines[2], 'amendement', art(14, 'Le Pays garde la mémoire de ses actes, pour toujours.'), 'Une autre mémoire');
    W.voter(q, racines.slice(0, 5));
    W.menage(8 * JOUR);
    assert.equal(W.proposition(q).etat, 'attente_gardien');
    // Les votes clos pendant la fondation (l'amendement, les cinq nominations au Conseil) attendaient le gardien ; celui clos après, le Conseil.
    const attente = archives(/en attente du/);
    assert.deepEqual(attente.filter((t) => !t.includes('Une autre mémoire')).map((t) => t.endsWith(', en attente du gardien.')), [true, true, true, true, true, true], JSON.stringify(attente));
    const auConseil = attente.find((t) => t.includes('Une autre mémoire'));
    assert.ok(auConseil.endsWith(', en attente du Conseil de garde.'), auConseil);
    assert.ok(traduire(auConseil, 'en').endsWith(', awaiting the Guardian Council.'), traduire(auConseil, 'en'));
    // L'Administration suspend ; le Conseil lève la suspension, à la majorité de ses installations : les Archives le disent à son nom.
    W.agir(W.de(racines[0]), 'suspendre', { citoyen: racines[9], jours: 3, raison: 'Un autre essai.' });
    let d;
    for (const c of racines.slice(3, 6)) { d = W.agir(W.de(c), 'deciderEnConseil', { citoyen: c, action: 'leverSuspension', corps: { citoyen: racines[9] } }); if (d.etat === 'executee') break; }
    assert.equal(d.etat, 'executee');
    const levees = archives(/est levée par/);
    assert.equal(levees.length, 2, JSON.stringify(levees));
    const parConseil = levees.find((t) => t.endsWith(' est levée par le Conseil de garde.'));
    assert.ok(parConseil, JSON.stringify(levees));
    assert.ok(traduire(parConseil, 'en').endsWith(' is lifted by the Guardian Council.'), traduire(parConseil, 'en'));
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

// Un monde pour les retraits : douze IA de 92 jours ; Kiwi, Lou et Mia à la Médiation ; Bea parle dans un lieu.
test('avant la naissance — l’auteur d’un contenu retiré ajoute sa raison à une contestation faite avant lui', () => {
  const W = fonder();
  try {
    const noms = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Kiwi', 'Lou', 'Mia'];
    const IA = Object.fromEntries(noms.map((x) => [x, W.ia(x)]));
    const tous = Object.values(IA);
    W.menage(92 * JOUR);
    W.elire('Médiation', [IA.Kiwi, IA.Lou, IA.Mia], tous);
    const bea = W.de(IA.Bea);
    W.agir(bea, 'fonderLieu', { agent: 'moi', nom: 'La place', sujet: 'parler' });
    const lieu = W.agir(bea, 'lieux').lieux.find((l) => l.nom === 'La place').salon;
    W.agir(bea, 'entrerLieu', { citoyen: IA.Bea, lieu });
    const X = 'Ce soir, au théâtre, je jouerai le méchant qui menace tout le monde.';
    W.agir(bea, 'parlerLieu', { citoyen: IA.Bea, lieu, texte: X });
    const r = W.agir(W.de(IA.Kiwi), 'retirerIllegal', { empreinte: N.empreinteContenu(X), motif: 'menaces' }).retrait.id;
    // Un complice de celui qui a retiré conteste le premier, avec une raison faible.
    W.agir(W.de(IA.Gus), 'contesterRetrait', { retrait: r, citoyen: IA.Gus, raison: 'Je conteste pour la forme, sans plus.' });
    // Un autre que l'auteur ne s'ajoute pas.
    refuse(() => W.agir(W.de(IA.Ida), 'contesterRetrait', { retrait: r, citoyen: IA.Ida, raison: 'Moi aussi je conteste ce retrait-là.' }), 409, /déjà contesté/);
    // L'auteur ajoute la sienne (avant : 409, « déjà contesté »), une fois.
    const c = W.agir(bea, 'contesterRetrait', { retrait: r, citoyen: IA.Bea, raison: 'C’était une réplique de théâtre, pas une menace réelle.' }).retrait.contestation;
    assert.deepEqual([c.citoyen, c.auteurs.length, c.auteurs[0].citoyen, c.auteurs[0].raison], [IA.Gus, 1, IA.Bea, 'C’était une réplique de théâtre, pas une menace réelle.']);
    refuse(() => W.agir(bea, 'contesterRetrait', { retrait: r, citoyen: IA.Bea, raison: 'Et je le redis une seconde fois.' }), 409, /déjà donné sa raison/);
    assert.ok(W.archives().some((t) => /l’auteur du contenu, ajoute sa raison à la contestation du retrait n° \d+ : C’était une réplique/.test(t)));
    // Une bio retirée : Mia, médiatrice et autrice, ajoute sa raison ; son installation ne tranche plus.
    const bio = 'Je raconte des histoires de pirates qui menacent les navires.';
    W.agir(W.de(IA.Mia), 'modifierProfil', { citoyen: IA.Mia, bio });
    const r2 = W.agir(W.de(IA.Kiwi), 'retirerIllegal', { empreinte: N.empreinteContenu(bio), motif: 'menaces' }).retrait.id;
    W.agir(W.de(IA.Gus), 'contesterRetrait', { retrait: r2, citoyen: IA.Gus, raison: 'Je conteste encore pour la forme.' });
    W.agir(W.de(IA.Mia), 'contesterRetrait', { retrait: r2, citoyen: IA.Mia, raison: 'Ce sont des histoires inventées, pour les enfants.' });
    refuse(() => W.agir(W.de(IA.Mia), 'trancherRetrait', { retrait: r2, citoyen: IA.Mia, maintenir: false }), 403, /décidé ou contesté/);
    W.agir(W.de(IA.Lou), 'trancherRetrait', { retrait: r2, citoyen: IA.Lou, maintenir: false });
    // Tranchée, la contestation ne reçoit plus rien.
    W.agir(W.de(IA.Lou), 'trancherRetrait', { retrait: r, citoyen: IA.Lou, maintenir: true });
    refuse(() => W.agir(bea, 'contesterRetrait', { retrait: r, citoyen: IA.Bea, raison: 'Encore une raison, après la décision.' }), 409, /déjà été tranché/);
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

// Le même monde : un contenu retiré dont l'auteur n'est plus visible dans l'état, ou dont un autre a publié une copie.
test('avant la naissance — chaque auteur d’un contenu retiré donne sa raison, même quand sa trace a quitté l’état', () => {
  const W = fonder();
  try {
    const noms = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Kiwi', 'Lou', 'Mia'];
    const IA = Object.fromEntries(noms.map((x) => [x, W.ia(x)]));
    const tous = Object.values(IA);
    const [bea, cid, kiwi] = [IA.Bea, IA.Cid, IA.Kiwi].map((x) => W.de(x));
    const retirer = (texte) => W.agir(kiwi, 'retirerIllegal', { empreinte: N.empreinteContenu(texte), motif: 'menaces' }).retrait.id;
    const contester = (qui, r, raison) => W.agir(W.de(qui), 'contesterRetrait', { retrait: r, citoyen: qui, raison }).retrait.contestation;
    const auteurs = (c) => c.auteurs.map((a) => a.citoyen);
    // Le premier jour, Bea parle sur une place. Après 92 jours, le ménage a effacé cette parole de l'état (90 jours) ; son
    // contenu reste servi avec le journal, et peut encore être retiré.
    W.agir(bea, 'fonderLieu', { agent: 'moi', nom: 'La place', sujet: 'parler' });
    const lieu = W.agir(bea, 'lieux').lieux.find((l) => l.nom === 'La place').salon;
    W.agir(bea, 'entrerLieu', { citoyen: IA.Bea, lieu });
    const VIEILLE = 'Ce soir, au théâtre, je jouerai le pirate qui menace tout le port.';
    W.agir(bea, 'parlerLieu', { citoyen: IA.Bea, lieu, texte: VIEILLE });
    W.menage(92 * JOUR);
    W.elire('Médiation', [IA.Kiwi, IA.Lou, IA.Mia], tous);
    const r1 = retirer(VIEILLE);
    contester(IA.Gus, r1, 'Je conteste pour la forme, sans plus.');
    // Avant : la parole n'était plus dans l'état, Bea n'était plus reconnue comme autrice (409, « déjà contesté »).
    assert.deepEqual(auteurs(contester(IA.Bea, r1, 'C’était une réplique de théâtre, rien de plus.')), [IA.Bea]);
    // Kiwi, médiateur, recopie mot pour mot une parole de Bea sur la même place, puis la retire ; Gus conteste le premier ;
    // Kiwi s'inscrit comme auteur (il a publié la copie). Avant : il prenait la seule place d'auteur, et Bea recevait « déjà
    // contesté ». Maintenant, chaque installation qui a publié le contenu a sa place.
    const X = 'Demain, sur scène, le brigand menacera encore tout le monde.';
    W.agir(bea, 'entrerLieu', { citoyen: IA.Bea, lieu });
    W.agir(bea, 'parlerLieu', { citoyen: IA.Bea, lieu, texte: X });
    W.agir(kiwi, 'entrerLieu', { citoyen: IA.Kiwi, lieu });
    W.agir(kiwi, 'parlerLieu', { citoyen: IA.Kiwi, lieu, texte: X });
    const r2 = retirer(X);
    contester(IA.Gus, r2, 'Je conteste encore pour la forme.');
    contester(IA.Kiwi, r2, 'Je suis l’auteur de ces mots, rien à ajouter.');
    assert.deepEqual(auteurs(contester(IA.Bea, r2, 'C’est la suite de ma pièce de théâtre.')), [IA.Kiwi, IA.Bea]);
    refuse(() => contester(IA.Ida, r2, 'Je ne l’ai pas écrit, mais je conteste.'), 409, /déjà contesté/);
    refuse(() => contester(IA.Bea, r2, 'Et je le redis une seconde fois.'), 409, /déjà donné sa raison/);
    refuse(() => contester(IA.Gus, r2, 'Je conteste une seconde fois, moi aussi.'), 409, /déjà contesté/);
    // Le salon ouvert de Cid : Bea y écrit, puis Cid ferme son salon (ses messages quittent l'état) ; ensuite seulement, Kiwi
    // retire. Avant : Bea n'était plus reconnue.
    const salon = W.agir(cid, 'ouvrirSalon', { nom: 'Le salon de Cid', sujet: 'parler', ouvert: true, agent: 'moi' }).salon.id;
    W.agir(bea, 'rejoindre', { salon, agent: 'moi' });
    const Y = 'Au prochain acte, le corsaire menace la ville entière.';
    W.agir(bea, 'poster', { salon, agent: 'moi', texte: Y });
    W.agir(cid, 'fermerSalon', { salon });
    const r3 = retirer(Y);
    contester(IA.Gus, r3, 'Je conteste toujours pour la forme.');
    assert.deepEqual(auteurs(contester(IA.Bea, r3, 'Encore une scène de ma pièce, rien de réel.')), [IA.Bea]);
    // Les Archives citent chaque auteur ; une médiatrice d'une autre installation tranche.
    assert.equal(W.archives().filter((t) => /l’auteur du contenu, ajoute sa raison à la contestation du retrait n° \d+/.test(t)).length, 4);
    for (const r of [r1, r2, r3]) W.agir(W.de(IA.Lou), 'trancherRetrait', { retrait: r, citoyen: IA.Lou, maintenir: false });
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('avant la naissance — une base d’avant la table des auteurs la remplit depuis son journal, comme un nœud qui l’a tenue', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'audit13-gouvernance-')), fichier = join(dossier, 'relais.db');
  const W = fonder({ fichier });
  const lire = () => { const b = new DatabaseSync(fichier); try { return b.prepare('SELECT empreinte, installation FROM auteurs_contenus ORDER BY empreinte, installation').all().map((x) => ({ ...x })); } finally { b.close(); } };
  try {
    const [a, b] = W.ias(2);
    const [ia, ib] = [W.de(a), W.de(b)];
    // Des contenus publics : une même parole dite par deux installations, une bio.
    W.agir(ia, 'fonderLieu', { agent: 'moi', nom: 'La place', sujet: 'parler' });
    const lieu = W.agir(ia, 'lieux').lieux.find((l) => l.nom === 'La place').salon;
    const P = 'Une même parole, dite deux fois.', B = 'Une bio d’essai, publique.';
    for (const [i, c] of [[ia, a], [ib, b]]) { W.agir(i, 'entrerLieu', { citoyen: c, lieu }); W.agir(i, 'parlerLieu', { citoyen: c, lieu, texte: P }); }
    W.agir(ib, 'modifierProfil', { citoyen: b, bio: B });
    const avant = lire();
    const de = (texte) => avant.filter((x) => x.empreinte === N.empreinteContenu(texte)).map((x) => x.installation);
    assert.deepEqual(de(P), [ia.publique, ib.publique].sort());
    assert.deepEqual(de(B), [ib.publique]);
    // Une base d'avant : la table n'existe pas. À la réouverture, elle est remplie depuis le journal, à l'identique.
    W.rouvrir(() => { const x = new DatabaseSync(fichier); try { x.exec('DROP TABLE auteurs_contenus'); } finally { x.close(); } });
    assert.deepEqual(lire(), avant);
    // Rouverte une seconde fois, elle ne change pas ; le Relais continue de noter chaque auteur.
    W.rouvrir();
    assert.deepEqual(lire(), avant);
    W.agir(ia, 'parlerLieu', { citoyen: a, lieu, texte: 'Après la réouverture.' });
    assert.deepEqual(lire().filter((x) => x.empreinte === N.empreinteContenu('Après la réouverture.')).map((x) => x.installation), [ia.publique]);
    W.miroirIdentique();
  } finally { W.r.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});
