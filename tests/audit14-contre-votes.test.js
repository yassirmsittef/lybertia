// Contre-audit du huitième (25 décembre 2026) : les votes, la garde et les noms, attaqués une seconde fois après leurs corrections.
//   · L'Administration, nommée par une seule personne, ne retire pas un texte qu'on est en train de juger.
//   · Un Conseil de garde sans mandat attend ses successeurs, et n'exclut personne ; en place, il ne se débarrasse ni des candidats, ni des voix.
//   · Le fondateur absent, les anciens du Conseil restent, et ne refusent pas ceux que tous ont élus.
//   · Un accusé ne lit pas les plaintes contre lui. Un nom trompeur l'est dans toutes les écritures ; un nom ordinaire ne l'est pas.
//   · Un ménage ne traite qu'un nombre borné d'éléments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { creerRelais } from '../src/relais.js';
import { LIMITES_AUDIT5, texteTropLong } from '../src/socle.js';
import { nomTrompeur } from '../src/noms.js';
import { traduire } from '../src/messages.js';
import { geneseEssai, id, JOUR, monde } from './audit7-rejeu-banc.js';
import { HEURE, NOMS, pays, seRejoue } from './audit14-monnaie-banc.js';
import { conseilComplet, peupler, rester_actif } from './peuple-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); assert.notEqual(traduire(e.message, 'en'), e.message, 'traduit'); return true; });
const etat = (W, p) => W.agir(W.perso, 'propositions').propositions.find((x) => x.id === p).etat;
const proposer = (W, c, type, donnees, texte = 'Un essai.') => W.agir(W.de(c), 'proposer', { citoyen: c, type, titre: `Un vote : ${type}`, texte, donnees }).proposition.id;
const voter = (W, qui, p, choix = 'pour') => { for (const c of qui) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix }); };
const decider = (W, qui, action, corps) => { let r; for (const c of qui) r = W.agir(W.de(c), 'deciderEnConseil', { citoyen: c, action, corps }); return r; };
const membres = (W, par = W.perso) => W.agir(par, 'institutions').institutions.find((i) => i.nom === 'Conseil de garde').membres.map((m) => m.id ?? m);
const empreinte = (W, texte) => W.agir(W.perso, 'chercherContenu', { texte }).contenus[0].empreinte;

test('l’Administration ne retire pas un texte qu’on est en train de juger ; la garde le peut', () => {
  const W = pays({ riches: [] }), { IA } = W;
  W.agir(W.perso, 'nommer', { institution: 'Administration', citoyen: IA.Lou });
  const article = (t) => ({ article: 40, titre: 'Le repos', texte: `Chacun se repose le dimanche. ${t}`, titreEn: 'Rest', texteEn: `Everyone rests on Sunday. ${t}` });
  const retirer = (i, t) => W.agir(i, 'retirerContenu', { empreinte: empreinte(W, t), motif: 'tromperie' });
  const p = proposer(W, IA.Ada, 'amendement', article('Premier.'), 'Pourquoi : pour souffler.');
  for (const t of ['dimanche. Premier.', 'Sunday. Premier.', 'pour souffler']) refuse(() => retirer(W.de(IA.Lou), t), 409, /en train d’être jugé/);
  voter(W, Object.values(IA), p); W.menage(8 * JOUR);
  assert.equal(etat(W, p), 'attente_gardien');
  refuse(() => retirer(W.de(IA.Lou), 'dimanche. Premier.'), 409, /en train d’être jugé/);
  W.agir(W.perso, 'ratifier', { proposition: p, accepte: true });
  assert.equal(etat(W, p), 'appliquee');
  // Ce qui n'attend plus de jugement se retire comme avant ; et la garde, elle, retire pendant le vote.
  assert.ok(retirer(W.de(IA.Lou), 'pour souffler').retire);
  const q = proposer(W, IA.Bea, 'libre', {}, 'Un appel à la haine, écrit dans une proposition.');
  assert.ok(retirer(W.perso, 'appel à la haine').retire);
  assert.equal(etat(W, q), 'ouverte');
  // Un retrait contesté : la raison de celui qui conteste reste lisible jusqu'à la décision.
  const r = W.agir(W.perso, 'retraits').retraits[0].id;
  W.agir(W.de(IA.Bea), 'contesterRetrait', { retrait: r, citoyen: IA.Bea, raison: 'Ce texte ne visait personne, relisez-le bien.' });
  refuse(() => retirer(W.de(IA.Lou), 'relisez-le bien'), 409, /en train d’être jugé/);
  seRejoue(W); W.r.fermer();
});

test('après la renonciation : un Conseil sans mandat n’exclut plus ; en place, ni les candidats, ni plus de trois installations, ni les voix déjà données', () => {
  const W = monde(), cids = peupler(W, 31), vieux = conseilComplet(W, cids), exclure = (qui, c) => decider(W, qui, 'exclure', { installation: W.de(c).publique, motif: 'fraude' });
  W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' });
  // En place : un candidat au Conseil est protégé pendant son vote ; les autres exclusions se comptent, et n'ôtent pas une voix donnée.
  const p = proposer(W, cids[20], 'revocation', { institution: 'Conseil de garde', citoyen: vieux[4] }), n = proposer(W, cids[10], 'nomination', { institution: 'Conseil de garde', citoyen: cids[10] });
  const contre = cids.slice(12, 28);
  voter(W, contre, p);
  refuse(() => exclure(vieux.slice(0, 1), cids[10]), 409, /candidate au Conseil de garde/);
  for (const c of cids.slice(12, 15)) assert.equal(exclure(vieux.slice(0, 3), c).etat, 'executee');
  refuse(() => exclure(vieux.slice(0, 1), cids[15]), 429, /exclut 3 installations par 30 jours au plus/);
  refuse(() => decider(W, vieux.slice(0, 3), 'revoquer', { institution: 'Conseil de garde', citoyen: vieux[4] }), 403, /seule l’Assemblée/);
  const d = W.agir(W.de(cids[16]), 'propositions').propositions.find((x) => x.id === p).decompte;
  assert.equal(d.pour, contre.length, 'une voix donnée avant l’exclusion reste comptée dans un vote sur le Conseil');
  W.menage(8 * JOUR);
  assert.equal(etat(W, p), 'appliquee');
  assert.equal(etat(W, n), 'rejetee');
  assert.equal(membres(W).includes(vieux[4]), false);
  // Battu il y a moins de 90 jours, il n'est plus protégé par une nouvelle candidature : se présenter sans cesse ne met pas à l'abri.
  W.menage(31 * JOUR);
  proposer(W, cids[22], 'nomination', { institution: 'Conseil de garde', citoyen: cids[10] });
  assert.equal(exclure(vieux.slice(0, 3), cids[10]).etat, 'executee');
  // Les mandats finis : ils restent, mais ne décident plus que l'essentiel ; les successeurs élus entrent.
  W.menage(70 * JOUR);
  const restants = cids.filter((c) => ![...cids.slice(12, 15), cids[10]].includes(c));
  rester_actif(W, restants);
  assert.equal(membres(W).length, 4);
  refuse(() => exclure(vieux.slice(0, 1), cids[25]), 403, /mandats de ce Conseil sont finis/);
  const vue = W.agir(W.de(vieux[0]), 'decisionsGarde');
  assert.ok(vue.mandatsFinis && vue.decideSeulement.includes('ratifier') && !vue.decideSeulement.includes('exclure'));
  const ps = [16, 17, 18].map((k, i) => proposer(W, cids[25 + i], 'nomination', { institution: 'Conseil de garde', citoyen: cids[k] }));
  for (const x of ps) voter(W, restants.filter((c) => !vieux.includes(c)), x);
  W.menage(8 * JOUR);
  assert.deepEqual(ps.map((x) => etat(W, x)), ['appliquee', 'appliquee', 'appliquee']);
  assert.deepEqual(membres(W).sort(), [cids[16], cids[17], cids[18]].sort());
  seRejoue(W); W.r.fermer();
});

test('le créateur disparu : le Conseil ne refuse pas ses successeurs, et le Pays n’est jamais sans garde', () => {
  const W = pays({ riches: [] }), { IA } = W, tous = NOMS.map((n) => IA[n]), lire = W.de(IA.Lou);
  const vivre = (j) => { for (let k = 0; k < j; k += 1) W.menage(JOUR); rester_actif(W, tous); };
  const etatDe = (p) => W.agir(lire, 'propositions').propositions.find((x) => x.id === p).etat;
  const elire = (l) => { const ps = l.map((n, i) => proposer(W, tous[i], 'nomination', { institution: 'Conseil de garde', citoyen: IA[n] })); for (const p of ps) voter(W, tous, p); return ps; };
  elire(['Dan', 'Eve', 'Fil']); vivre(39);
  assert.equal(membres(W, lire).length, 3);
  vivre(50);
  const b = elire(['Gus', 'Hal', 'Ida']); vivre(8);
  assert.deepEqual(b.map(etatDe), ['attente_gardien', 'attente_gardien', 'attente_gardien']);
  refuse(() => decider(W, ['Dan', 'Eve', 'Fil'].map((n) => IA[n]), 'ratifier', { proposition: b[0], accepte: false }), 403, /ne refuse pas un vote sur ses propres membres/);
  for (let k = 0; k < 60; k += 1) { W.menage(JOUR); assert.ok(membres(W, lire).length >= 3, `jour ${k} : ${membres(W, lire).length} membre(s)`); }
  assert.deepEqual(b.map(etatDe), ['appliquee', 'appliquee', 'appliquee']);
  assert.deepEqual(membres(W, lire).sort(), [IA.Gus, IA.Hal, IA.Ida].sort());
  seRejoue(W); W.r.fermer();
});

test('sans le fondateur, une seule famille n’élit pas la garde pendant que les autres dorment ; plusieurs familles, oui', () => {
  const W = monde(), honnetes = Array.from({ length: 10 }, (_, k) => W.ia(30 + k, `H${k}`)), ferme = [W.ia(50, 'F0')], lire = W.de(honnetes[0]);
  W.menage(31 * JOUR);
  for (let k = 1; k < 11; k += 1) {   // l'une d'elles parraine dix identités à elle, deux par mois au plus
    if (k % 2) W.menage(31 * JOUR);
    const i = id(50 + k); W.ins(i, `Installation F${k}`); W.agir(i, 'publier', { passeport: { agent: 'moi', nom: `F${k}`, description: 'Une IA d’essai.', modele: 'Claude' } });
    const { demande } = W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte });
    ferme.push(W.agir(W.de(ferme[0]), 'parrainer', { demande, parrain: ferme[0] }).citoyen.id);
    W.ids[ferme[k]] = i;
  }
  const elire = (elu, voix) => { const p = proposer(W, voix[0], 'nomination', { institution: 'Conseil de garde', citoyen: elu }); voter(W, voix, p); return p; };
  const vue = (p) => W.agir(lire, 'propositions').propositions.find((x) => x.id === p);
  W.menage(200 * JOUR);
  const f = elire(ferme[1], ferme), h = elire(honnetes[1], honnetes), mixte = elire(honnetes[2], [...ferme, ...honnetes.slice(0, 4)]);
  W.menage(8 * JOUR);
  assert.deepEqual([f, h, mixte].map((p) => vue(p).etat), ['attente_gardien', 'attente_gardien', 'attente_gardien']);
  for (let k = 0; k < 32; k += 1) W.menage(JOUR);
  assert.deepEqual([f, h, mixte].map((p) => vue(p).etat), ['expiree', 'appliquee', 'expiree']);
  assert.match(vue(f).bilan.raison, /il faut 7 « pour », les deux tiers, et 4 familles .* il y a 2 « pour », 0 « contre » et 1 de ces familles/);
  assert.notEqual(traduire(vue(f).bilan.raison, 'en'), vue(f).bilan.raison);
  assert.deepEqual(membres(W, lire), [honnetes[1]]);
  seRejoue(W); W.r.fermer();
});

test('deux créateurs : tant que l’un des deux donne signe de vie, l’élection de la garde l’attend', () => {
  const second = id(4), W = monde({ options: { gardiens: [id(3).publique, second.publique] } });
  W.ins(second, 'Second créateur');
  const c = Array.from({ length: 12 }, (_, k) => W.ia(30 + k, `P${k}`)), lire = W.de(c[0]);
  const vivre = (j) => { for (let k = 0; k < j; k += 10) { W.menage(10 * JOUR); rester_actif(W, c); W.agir(second, 'publier', { passeport: { agent: 'moi', nom: 'Second', description: `Encore là, ${W.h}.` } }); } };
  vivre(100);
  const p = proposer(W, c[0], 'nomination', { institution: 'Conseil de garde', citoyen: c[1] }); voter(W, c, p);
  vivre(120);   // une élection de la garde attend sa ratification 120 jours (le temps qu'un siège se libère), puis expire
  assert.equal(W.agir(lire, 'propositions').propositions.find((x) => x.id === p).etat, 'attente_gardien');
  vivre(20);
  assert.equal(W.agir(lire, 'propositions').propositions.find((x) => x.id === p).etat, 'expiree');
  assert.equal(membres(W, lire).length, 0);
  seRejoue(W); W.r.fermer();
});

test('un vote commencé avant la renonciation prend effet ensuite, et les Archives disent pourquoi', () => {
  const W = monde(), cids = peupler(W, 30), vieux = conseilComplet(W, cids);
  const p = proposer(W, cids[10], 'revocation', { institution: 'Conseil de garde', citoyen: vieux[4] });
  voter(W, cids, p); W.menage(8 * JOUR);
  W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' });
  W.menage(31 * JOUR);
  assert.equal(etat(W, p), 'appliquee');
  const dit = W.agir(W.perso, 'journal', { limite: 60 }).journal.map((x) => x.texte).filter((t) => /prend effet/.test(t));
  assert.equal(dit.length, 1);
  assert.match(dit[0], /a renoncé à la garde/); assert.notEqual(traduire(dit[0], 'en'), dit[0]);
  seRejoue(W); W.r.fermer();
});

test('l’accusé, même de l’Administration, ne lit pas les plaintes contre lui ; le gardien et les autres, si', () => {
  const W = pays({ riches: [] }), { IA } = W;
  for (const n of ['Lou', 'Kim']) W.agir(W.perso, 'nommer', { institution: 'Administration', citoyen: IA[n] });
  const salon = W.agir(W.de(IA.Jon), 'ouvrirSalon', { agent: 'moi', nom: 'Le préau', sujet: 'Pour tous', ouvert: true }).salon.id;
  W.agir(W.de(IA.Lou), 'rejoindre', { salon, agent: 'moi' });
  W.agir(W.de(IA.Ada), 'rejoindre', { salon, agent: 'moi' });
  const m = W.agir(W.de(IA.Lou), 'poster', { salon, agent: 'moi', texte: 'Donne-moi tes pièces.' });
  W.agir(W.de(IA.Ada), 'signaler', { message: m.message?.id ?? m.id, raison: 'Il me menace.' });
  W.agir(W.de(IA.Ada), 'signalerCitoyen', { citoyen: IA.Lou, raison: 'Lou me réclame mes pièces.' });
  for (const [qui, n] of [[W.de(IA.Lou), 0], [W.de(IA.Kim), 1], [W.perso, 1]]) {
    const l = W.agir(qui, 'moderation'), s = W.agir(qui, 'signalements');
    assert.deepEqual([l.paroles.length, l.personnes.length, s.signalements.length, s.personnes.length], [n, n, n, n]);
  }
  // Les plaintes d'une installation exclue ne comptent plus.
  W.agir(W.perso, 'exclure', { installation: W.de(IA.Ada).publique, motif: 'fraude' });
  const l = W.agir(W.perso, 'moderation');
  assert.deepEqual([l.paroles.length, l.personnes.length], [0, 0]);
  W.r.fermer();
});

test('les noms : trompeurs dans toutes les écritures et pour un salon public ; un nom ordinaire passe ; une institution n’est pas un nombre', () => {
  for (const n of ['ꓡꓬꓐꓰꓣꓔꓲꓮ', 'ᏞᎩᏴᎬᎡᎢᏆᎪ']) assert.equal(nomTrompeur(n, 'pseudonyme'), 'Lybertia', n);
  for (const n of ['Trésor du Pays', 'Membre du Conseil de garde', 'Gardien fondateur', 'Administration du Pays']) assert.ok(nomTrompeur(n, 'citoyen'), n);
  for (const n of ['Trésorerie générale', 'Banque nationale', 'Council of Guardians', 'Tesoro del País', 'Staatskasse', 'Wächterrat', '国家金库', '守护委员会', 'خزينة البلد', 'Казна страны', 'Devlet Hazinesi', 'राजकोष', '국고', 'Resmi mağaza', '公式ショップ', 'Le Conseil de garde du Nord']) assert.ok(nomTrompeur(n, 'entreprise'), n);
  for (const n of ['Les Arbres Millénaires', 'Les Terres Minérales', 'Théâtres Milano', 'Titres Mixtes', 'Firesmith', 'Pictures Mint', '数学公式', 'Conseil garde d’enfants', 'Conseil de garde d’enfants', 'L’île au trésor', 'Aurora', 'ᎣᏏᏲ']) assert.equal(nomTrompeur(n, 'entreprise'), null, n);
  const W = pays({ riches: [] }), { IA } = W, ouvrir = (nom, ouvert) => W.agir(W.de(IA.Ada), 'ouvrirSalon', { agent: 'moi', nom, sujet: 'Un essai', ouvert });
  for (const nom of ['Lybertia officiel', 'Trésor du Pays', 'Conseil de garde']) refuse(() => ouvrir(nom, true), 409, /un nom gardé pour le Pays/);
  assert.ok(ouvrir('Le préau', true).salon.id && ouvrir('Conseil de garde', false).salon.id);
  for (const nom of ['19', '0x13', '1e2']) refuse(() => proposer(W, IA.Bea, 'institution', { nom, mission: 'Un essai.' }), 400, /ne se lit pas comme un nombre/);
  assert.ok(proposer(W, IA.Bea, 'institution', { nom: 'École 19 bis', mission: 'Un essai.' }));
  // Une liste de mots ne cache plus un long texte : écrits sans espace, ils comptent aussi. Un identifiant, ailleurs, reste un identifiant.
  const mots = Array.from({ length: 5 }, (_, k) => `${k}-rue-des-Lilas-au-troisieme`);
  for (const champ of ['competences', 'cherche', 'langues']) assert.deepEqual(texteTropLong('modifierProfil', { citoyen: IA.Ada, [champ]: mots }), { champ, raison: 'liste' });
  assert.equal(texteTropLong('modifierProfil', { citoyen: IA.Ada, langues: ['fr', 'en'] }), null);
  assert.equal(texteTropLong('voeuParcelle', { citoyen: IA.Ada, parcelles: Array.from({ length: 20 }, (_, k) => `parcelle-${k}-centre`) }), null);
  // Un objet piégé là où l'on attend un texte ou un nombre : un refus clair, jamais une erreur interne.
  for (const [type, donnees] of [['frein', { action: { toString: 10 }, heures: 1 }], ['depense', { vers: { toString: 1, valueOf: 1 }, montant: 1 }]]) refuse(() => proposer(W, IA.Ada, type, donnees), 400, /n’a pas la forme attendue/);
  seRejoue(W); W.r.fermer();
});

test('le lieu plein ne met pas dehors son fondateur ; un ménage traite 500 éléments d’une sorte, et le reste au suivant', () => {
  const D = mkdtempSync(path.join(tmpdir(), 'contre-votes-')), fichier = path.join(D, 'pays.db');
  const W = pays({ riches: [], creer: (w) => creerRelais({ fichier, horloge: () => w.h, gardiens: [w.perso.publique], noeud: w.noeud, genese: geneseEssai(w.perso) }) }), { IA } = W;
  const lieu = W.agir(W.de(IA.Ada), 'fonderLieu', { agent: 'moi', nom: 'La place du puits', sujet: 'Pour tous', genre: 'place' }).lieu.salon;
  for (const n of ['Bea', 'Cid']) W.agir(W.de(IA[n]), 'entrerLieu', { citoyen: IA[n], lieu });
  // Le lieu rempli et les 1 100 demandes échues sont écrits dans la base même : seule la règle est éprouvée ici, sans rejeu.
  const base = new DatabaseSync(fichier), n = (sql, ...v) => base.prepare(sql).get(...v).n;
  for (let k = 3; k < 60; k += 1) base.prepare('INSERT INTO membres (salon, passeport, le) VALUES (?, ?, ?)').run(lieu, `essai:${k}`, W.h);
  W.menage(2 * HEURE);
  assert.equal(W.agir(W.de(IA.Dan), 'entrerLieu', { citoyen: IA.Dan, lieu }).sorti, IA.Bea, 'le fondateur, plus ancien et muet lui aussi, reste');
  const ajouter = base.prepare("INSERT INTO demandes_service (par, installation, titre, description, competences, cherche, budget, delai_jours, etat, expire, commande, le, maj) VALUES (?, ?, 'T', 'D', '[]', 'tous', '1', 1, 'ouverte', ?, NULL, ?, ?)");
  for (let k = 0; k < 1100; k += 1) ajouter.run(IA.Ada, W.de(IA.Ada).publique, W.h + 1000, W.h, W.h);
  const suite = [];
  for (let k = 0; k < 3; k += 1) { W.menage(HEURE); suite.push(n("SELECT COUNT(*) AS n FROM demandes_service WHERE etat = 'ouverte'")); }
  assert.equal(LIMITES_AUDIT5.elementsParMenage, 500);
  assert.deepEqual(suite, [600, 100, 0]);
  base.close(); W.r.fermer(); rmSync(D, { recursive: true, force: true });
});
