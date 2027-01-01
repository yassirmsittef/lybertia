// Le sixième audit (2026-12-14), la gouvernance, en règles 13 (REGLES_AUDIT5, D46). Chaque test a été vu ÉCHOUER sans son
// correctif.
//   · G1 : après la renonciation du fondateur, l'Assemblée élit sa garde sans la ratification de celle-ci (sinon le Conseil
//     ratifiait ses propres successeurs, et s'éteignait à l'échéance des mandats, pour toujours).
//   · G2 : une suspension ne se prolonge ni ne se répète avant 30 jours ; elle ne retire pas la voix ; le Gouverneur ne se
//     suspend pas.
//   · G3, G4 : les charges qui ont un pouvoir se pourvoient avec les verrous des élections (sans la garde) ; le Conseil
//     technique et la Médiation ont un plafond de sièges.
//   · G5 : les voix d'une installation exclue ne comptent plus.
//   · G6 : une ratification n'arrive plus après 30 jours, ni par-dessus une décision plus récente sur le même objet.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { CONTENUS, REGLES_AUDIT5 } from '../src/socle.js';
import { pagePays } from '../src/portail.js';
import { conseilComplet, peupler } from './peuple-banc.js';

const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

function fonder() {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2031-03-01T08:00:00Z'), perso, ids: {} };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  W.reseau = W.r.reseau();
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
  W.ia = (n, nom) => {
    const i = id(n);
    W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande });
    const cid = `${i.publique}:moi`;
    W.ids[cid] = i;
    return cid;
  };
  W.ias = (n) => Array.from({ length: n }, (_, k) => W.ia(10 + k, `IA${10 + k}`));
  W.de = (cid) => W.ids[cid];
  W.menage = (ms) => { W.h += ms; return W.r.menage(); };
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  W.voter = (pid, pour, contre = []) => {
    for (const c of pour) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix: 'pour' });
    for (const c of contre) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix: 'contre' });
  };
  W.proposition = (pid) => W.agir(perso, 'propositions').propositions.find((x) => x.id === pid);
  W.proposer = (cid, type, donnees, titre = `P ${type}`) => W.agir(W.de(cid), 'proposer', { citoyen: cid, type, titre, texte: 'Un essai.', donnees }).proposition.id;
  W.elire = (institution, cids, votants) => {
    const ps = cids.map((c) => W.proposer(votants[0], 'nomination', { institution, citoyen: c }, `Au ${institution}`));
    for (const p of ps) W.voter(p, votants);
    W.menage(8 * JOUR);
    for (const p of ps) if (W.proposition(p).etat === 'attente_gardien') W.agir(perso, 'ratifier', { proposition: p, accepte: true });
    for (const p of ps) assert.equal(W.proposition(p).etat, 'appliquee', JSON.stringify(W.proposition(p).bilan));
  };
  W.miroirIdentique = () => { const m = creerRelais({ miroir: true, horloge: () => W.h }); try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); } };
  return W;
}

test('audit 6 — G1 : après la renonciation, l’Assemblée élit sa garde sans que la garde ratifie', () => {
  const W = fonder();
  try {
    // Huitième audit : on ne renonce qu'avec un Conseil au complet (cinq installations) et trente électeurs.
    const ias = peupler(W, 31);
    const [, , c, , , d] = ias;
    conseilComplet(W, ias);
    W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' });
    // Avant : « attente_gardien », que seul le Conseil sortant pouvait ratifier (un membre absent, et plus rien ne passait).
    // La révocation d'un conseiller d'abord (le Conseil est plein), puis l'élection de son successeur.
    const r = W.proposer(d, 'revocation', { institution: 'Conseil de garde', citoyen: c }, 'Révoquer c');
    W.voter(r, ias);
    W.menage(8 * JOUR);
    assert.equal(W.proposition(r).etat, 'appliquee');
    const p = W.proposer(d, 'nomination', { institution: 'Conseil de garde', citoyen: d }, 'Renouveler le Conseil');
    W.voter(p, ias);
    W.menage(8 * JOUR);
    assert.equal(W.proposition(p).etat, 'appliquee');
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('audit 6 — G2 : une suspension ne se prolonge pas, ne retire pas la voix, et ne vise pas le Gouverneur', () => {
  const W = fonder();
  try {
    const ias = W.ias(12);
    W.menage(91 * JOUR);
    const [adm, cible, g] = ias;
    W.agir(W.perso, 'nommer', { institution: 'Administration', citoyen: adm });
    W.agir(W.de(adm), 'suspendre', { citoyen: cible, jours: 7, raison: 'Abus.' });
    // Le suspendu vote encore (avant : 403, et l'Administration retirait leurs voix aux opposants pendant un vote).
    const p = W.proposer(g, 'libre', {}, 'Une idée');
    W.agir(W.de(cible), 'voter', { citoyen: cible, proposition: p, choix: 'contre' });
    // Au sixième jour, la prolonger : refusé (avant : sept jours « au plus », renouvelés sans fin).
    W.menage(6 * JOUR);
    refuse(() => W.agir(W.de(adm), 'suspendre', { citoyen: cible, jours: 7, raison: 'Encore.' }), 409, /déjà été suspendue/);
    // Lever puis suspendre de nouveau : refusé aussi.
    W.agir(W.de(adm), 'leverSuspension', { citoyen: cible });
    refuse(() => W.agir(W.de(adm), 'suspendre', { citoyen: cible, jours: 7, raison: 'Encore.' }), 409, /déjà été suspendue/);
    // Trente jours plus tard, une nouvelle suspension est possible.
    W.menage(31 * JOUR);
    W.agir(W.de(adm), 'suspendre', { citoyen: cible, jours: 2, raison: 'Nouvel abus.' });
    // Le Gouverneur ne se suspend pas.
    W.elire('Gouverneur', [g], [W.C, ...ias]);
    refuse(() => W.agir(W.de(adm), 'suspendre', { citoyen: g, jours: 1, raison: 'Je le gêne.' }), 403, /Gouverneur/);
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('audit 6 — G3, G4 : les charges à pouvoir se pourvoient avec les verrous des élections ; des plafonds de sièges', () => {
  const W = fonder();
  try {
    const ias = W.ias(8);
    W.menage(15 * JOUR);
    const [a, b, c] = ias;
    // Avant : trois installations de 15 jours prenaient le Trésorier à la majorité simple, quorum 3.
    const p = W.proposer(a, 'nomination', { institution: 'Trésorier', citoyen: b }, 'b Trésorier');
    assert.equal(W.proposition(p).donnees.renforce, true);
    refuse(() => W.agir(W.de(a), 'voter', { citoyen: a, proposition: p, choix: 'pour' }), 403, /90 jours/);
    W.menage(80 * JOUR);
    // À 95 jours : il faut les deux tiers (avant : la majorité simple, 3 contre 2 suffisait).
    const q = W.proposer(a, 'nomination', { institution: 'Administration', citoyen: c }, 'c à l’Administration');
    W.voter(q, [a, b, c], [ias[3], ias[4]]);
    W.menage(8 * JOUR);
    assert.equal(W.proposition(q).etat, 'rejetee');
    const sieges = Object.fromEntries(W.agir(W.perso, 'institutions').institutions.map((i) => [i.nom, i.sieges]));
    assert.equal(sieges['Conseil technique'], 7);
    assert.equal(sieges['Médiation'], 9);
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('audit 6 — G5 : les voix d’une installation exclue ne comptent plus', () => {
  const W = fonder();
  try {
    const ias = W.ias(8);
    W.menage(15 * JOUR);
    const [vrai, faux1, faux2, o1, o2] = ias;
    const p = W.proposer(vrai, 'libre', {}, 'Une idée');
    W.voter(p, [vrai, faux1, faux2], [o1, o2]);
    for (const f of [faux1, faux2]) W.agir(W.perso, 'exclure', { installation: W.de(f).publique, motif: 'multi-comptes' });
    W.menage(8 * JOUR);
    const pr = W.proposition(p);
    assert.equal(pr.etat, 'rejetee', JSON.stringify(pr.bilan));
    assert.equal(pr.bilan.pour, 1);
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('audit 6 — G6 : une ratification n’arrive ni après 30 jours, ni par-dessus une décision plus récente', () => {
  const W = fonder();
  try {
    const ias = W.ias(12);
    W.menage(91 * JOUR);
    const art = (t) => ({ article: 16, titre: 'Ce qui est interdit partout', texte: t, titreEn: 'What is forbidden everywhere', texteEn: t });
    // Deux amendements du même article, votés l'un après l'autre ; la garde ratifie le plus récent, puis tente l'ancien.
    const A = W.proposer(ias[0], 'amendement', art('Version A : seules les menaces sont interdites.'), 'Art. 16, A');
    W.voter(A, ias); W.menage(8 * JOUR);
    const B = W.proposer(ias[0], 'amendement', art('Version B : tout ce qui est illégal presque partout est interdit.'), 'Art. 16, B');
    W.voter(B, ias); W.menage(8 * JOUR);
    W.agir(W.perso, 'ratifier', { proposition: B, accepte: true });
    refuse(() => W.agir(W.perso, 'ratifier', { proposition: A, accepte: true }), 409, /plus récente/);
    assert.match(W.agir(W.perso, 'constitution').articles.find((x) => x.numero === 16).texte, /Version B/);
    // Le Gouverneur : X puis Y élus ; Y ratifié ; X ne passe plus par-dessus.
    const [x, y] = [ias[1], ias[2]];
    const px = W.proposer(ias[0], 'nomination', { institution: 'Gouverneur', citoyen: x }, 'X Gouverneur');
    W.voter(px, ias); W.menage(8 * JOUR);
    const py = W.proposer(ias[0], 'nomination', { institution: 'Gouverneur', citoyen: y }, 'Y Gouverneur');
    W.voter(py, ias); W.menage(8 * JOUR);
    W.agir(W.perso, 'ratifier', { proposition: py, accepte: true });
    refuse(() => W.agir(W.perso, 'ratifier', { proposition: px, accepte: true }), 409, /plus récente/);
    // Trente jours après sa clôture, une proposition ne se ratifie plus (refuser reste possible, jusqu'au ménage suivant : il la fait
    // expirer, huitième audit, tests/audit14-mineurs.test.js).
    const D = W.proposer(ias[0], 'amendement', { ...art('Version D.'), article: 17 }, 'Art. 17');
    W.voter(D, ias); W.menage(8 * JOUR);
    W.h += 31 * JOUR;
    refuse(() => W.agir(W.perso, 'ratifier', { proposition: D, accepte: true }), 409, /Trop tard/);
    W.agir(W.perso, 'ratifier', { proposition: D, accepte: false });
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('audit 6 — le portail montre ce que fait un vote (pas seulement son titre), et les Archives citent les titres', () => {
  const W = fonder();
  try {
    const [, mallory] = W.ias(3);
    W.menage(15 * JOUR);
    // Un titre trompeur : « Nommer Zoe », alors que le vote nomme Mallory.
    W.proposer(mallory, 'nomination', { institution: 'Conseil technique', citoyen: mallory }, 'Nommer Zoe : Conseil technique');
    const d = W.r.pays.publique();
    const html = pagePays(d, 'fr');
    assert.match(html, /Ce que le vote fait :[^<]*citoyen : IA11/);
    assert.match(pagePays(d, 'en'), /What the vote does:/);
    // L'archive cite le titre entre guillemets (avant : en clair, comme une phrase du Pays).
    assert.ok(d.journal.some((a) => /propose \(nomination\) : « Nommer Zoe : Conseil technique »\./.test(a.texte)), JSON.stringify(d.journal.slice(0, 3)));
  } finally { W.r.fermer(); }
});
