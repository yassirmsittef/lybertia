// D55 : le retour lent des pièces oubliées (src/silence.js, règles 13), et D56 : un Trésor et des votes plus prudents.
// Les durées sont raccourcies comme le permet un réseau d'essai ; les vraies valeurs sont vérifiées à part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { creerRelais } from '../src/relais.js';
import * as N from '../src/signature-pq.js';
import { PARAMETRES_PIECE, PARAMETRES_PIECE_13 } from '../src/monnaie.js';
import { LIMITES_SILENCE, cumul, reglagesSilence } from '../src/silence.js';
import { JAMAIS_FREINE } from '../src/frein.js';
import { NON_DELEGABLES_V4, REGLES_AUDIT5 } from '../src/socle.js';

const JOUR = 86_400_000, P = 1_000_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const COURT = { silenceEpoques: 3, preavisEpoques: 1, parts: 4, reclamationEpoques: 3, joursCertifiesMin: 0 };

function monde(silence = COURT, regles = REGLES_AUDIT5) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2031-03-01T08:00:00Z'), perso };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } }, ...(silence ? { reseauEssai: { silence } } : {}) } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}, o = {}) => { W.h += 1000; return W.r.traiter(N.envelopperV2(i, W.reseau, action, corps, { maintenant: W.h, ...o }), { contenus: o.contenus }); };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.ins(perso, 'Créateur');
  const constitution = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution });
  W.C = `humain:${perso.publique}`;
  W.ia = (n, nom) => {
    const i = id(n);
    W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.' } });
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution }).demande });
    return { cit: `${i.publique}:moi`, id: i };
  };
  W.payer = (vers, pieces) => {
    const adr = W.agir(perso, 'adresse', { titulaire: vers }).adresse;
    const d = W.agir(perso, 'devis', { de: W.C, vers: adr, grains: String(pieces * P) });
    return W.agir(perso, 'transferer', { de: W.C, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
  };
  // Une époque de plus, pendant laquelle le créateur vit (il est le témoin de l'essai) ; puis le ménage.
  W.epoque = (n = 1) => { for (let i = 0; i < n; i += 1) { W.h += 30 * JOUR; W.agir(perso, 'modifierProfil', { citoyen: W.C }, { contenus: { bio: `Toujours là (${W.h}).` } }); W.r.menage(); } };
  W.solde = (t) => BigInt(W.r.comptesPieces().find((c) => c.titulaire === t)?.solde ?? 0);
  W.compte = (a) => W.agir(a.id ?? perso, 'portefeuille', { titulaire: a.cit ?? W.C }).silence;
  W.piece = () => W.agir(perso, 'piece').piece;
  W.total = () => W.r.comptesPieces().reduce((s, c) => s + BigInt(c.solde), 0n);
  W.miroir = () => { const m = creerRelais({ miroir: true, ordreInverse: true }); for (;;) { const p = W.r.lireJournal(m.dernierActe()?.id ?? 0); if (!p.length) return m; for (const a of p) m.rejouer(a); } };
  return W;
}
const OFFRE = 1_000_000_000_000_000n;

test('les vraies durées : dix ans de silence, 5 % par an, dix ans pour tout reprendre ; un réseau d’essai ne peut que raccourcir', () => {
  assert.deepEqual([LIMITES_SILENCE.silenceEpoques, LIMITES_SILENCE.parts, LIMITES_SILENCE.reclamationEpoques], [120, 240, 120]);
  assert.ok(reglagesSilence(COURT));
  for (const faux of [null, [], { silenceEpoques: 0 }, { parts: 241 }, { inconnu: 1 }, { parts: 1.5 }]) assert.ok(!reglagesSilence(faux));
  assert.ok(JAMAIS_FREINE.includes('signeDeVie'), 'un frein d’urgence n’empêche jamais de donner signe de vie');
  for (const a of ['signeDeVie', 'reclamerRestitution']) assert.ok(NON_DELEGABLES_V4.includes(a));
  // Les parts tombent juste, au grain près, quel que soit le solde.
  for (const s of [1n, 7n, 239n, 240n, 241n, 10n ** 15n + 3n]) {
    let somme = 0n;
    for (let f = 0; f < 240; f += 1) { const g = cumul(s, f + 1, 240) - cumul(s, f, 240); assert.ok(g >= 0n); somme += g; }
    assert.equal(somme, s);
  }
});

test('un long silence met les pièces de côté peu à peu ; un seul acte les rend toutes ; le miroir trouve la même chose', () => {
  const W = monde(), ada = W.ia(50, 'Ada'), bob = W.ia(51, 'Bob');
  W.epoque(); W.payer(ada.cit, 100); W.payer(bob.cit, 100);
  for (const a of [ada, bob]) W.agir(a.id, 'signeDeVie');
  refuse(() => W.agir(ada.id, 'signeDeVie'), 409, /déjà donné signe de vie/);
  assert.equal(W.compte(ada).etat, 'vivant');
  W.epoque(4); W.agir(bob.id, 'signeDeVie');
  assert.ok(W.solde(ada.cit) < 100n * 1_000_000n, 'la première part est mise de côté');
  assert.equal(W.solde(bob.cit), 100n * 1_000_000n, 'qui vit garde tout');
  W.epoque();
  // Recevoir des pièces ne réveille pas.
  W.payer(ada.cit, 10); W.epoque();
  const avant = W.solde(ada.cit);
  assert.ok(BigInt(W.piece().silence.misDeCote) > 0n && W.piece().silence.comptesSilencieux >= 1);
  assert.equal(W.total(), OFFRE, 'rien ne se crée, rien ne se perd');
  const m = W.miroir(); assert.equal(m.empreinte().racine, W.r.empreinte().racine);
  W.agir(ada.id, 'signeDeVie');
  assert.ok(avant < 110n * 1_000_000n);
  assert.equal(W.solde(ada.cit), 110n * 1_000_000n, 'tout revient, sans frais');
  assert.deepEqual({ ...W.compte(ada), periodesAvantSilence: 0 }, { etat: 'vivant', periodesAvantSilence: 0, misDeCote: '0', duParLeTresor: '0', succession: null });
  assert.equal(W.piece().silence.comptesSilencieux, 0);
  assert.equal(W.total(), OFFRE);
  assert.equal(W.miroir().empreinte().racine, W.r.empreinte().racine);
});

test('après le délai, les pièces reviennent au Trésor, qui les doit pour toujours : restitution entière, à qui de droit', () => {
  const W = monde(), ada = W.ia(50, 'Ada'), bob = W.ia(51, 'Bob');
  W.epoque(); W.payer(ada.cit, 100); W.agir(ada.id, 'signeDeVie');
  W.epoque(14); W.agir(bob.id, 'signeDeVie');
  assert.equal(W.solde(ada.cit), 0n);
  const c = W.compte(ada);
  assert.equal(c.duParLeTresor, String(100 * P), 'le Trésor doit tout');
  refuse(() => W.agir(bob.id, 'reclamerRestitution', { titulaire: ada.cit }), 403);
  refuse(() => W.agir(bob.id, 'reclamerRestitution', { titulaire: bob.cit }), 404, /ne vous doit rien/);
  W.epoque(30);   // bien plus tard : le droit ne s'éteint jamais
  const t0 = W.solde('tresor'), r = W.agir(ada.id, 'reclamerRestitution', { titulaire: ada.cit });
  assert.equal(r.grains, String(100 * P)); assert.equal(r.reste, '0');
  assert.equal(W.solde(ada.cit), 100n * 1_000_000n);
  assert.equal(t0 - W.solde('tresor'), 100n * 1_000_000n);
  refuse(() => W.agir(ada.id, 'reclamerRestitution', { titulaire: ada.cit }), 404);
  assert.equal(W.total(), OFFRE);
  assert.equal(W.miroir().empreinte().racine, W.r.empreinte().racine);
});

test('sans témoins, personne ne s’endort : le temps ne compte que si le pays fonctionne', () => {
  const W = monde({ ...COURT, joursCertifiesMin: 25 }), ada = W.ia(50, 'Ada');
  W.epoque(); W.payer(ada.cit, 100); W.agir(ada.id, 'signeDeVie');
  W.epoque(20);
  assert.equal(W.solde(ada.cit), 100n * 1_000_000n);
  assert.equal(W.piece().silence.periodesVivantes, 0);
});

test('une installation exclue garde ses pièces', () => {
  const W = monde(), ada = W.ia(50, 'Ada');
  W.epoque(); W.payer(ada.cit, 100); W.agir(ada.id, 'signeDeVie');
  W.agir(W.perso, 'exclure', { installation: ada.id.publique, motif: 'fraude' });
  W.epoque(12);
  assert.equal(W.solde(ada.cit), 100n * 1_000_000n, 'l’exclusion ne rapporte rien à personne');
});

test('avant les règles 13, rien de tout cela n’existe', () => {
  const W = monde(null, 12);
  refuse(() => W.agir(W.perso, 'signeDeVie'), 404, /inconnue/);
  assert.equal(W.piece().silence, undefined);
  assert.equal(W.piece().parametres.epoquePourDixMille, PARAMETRES_PIECE.epoquePourDixMille.defaut);
});

test('D56 : le Trésor sort 0,25 % par période au départ et 0,5 % au plus ; l’ancienneté pour voter sur la monnaie grandit', () => {
  const W = monde(null);
  assert.equal(PARAMETRES_PIECE_13.epoquePourDixMille.defaut, 25); assert.equal(PARAMETRES_PIECE_13.epoquePourDixMille.max, 50);
  assert.equal(W.piece().parametres.epoquePourDixMille, 25);
  const ada = W.ia(50, 'Ada');
  W.epoque(1);
  refuse(() => W.agir(ada.id, 'proposer', { citoyen: ada.cit, type: 'parametre', titre: 'Plus vite', donnees: { nom: 'epoquePourDixMille', valeur: 60 } }, { contenus: { texte: 'Plus.' } }), 400, /0 à 50/);
  assert.equal(W.piece().ancienneteVoteJours, 90);
  W.epoque(12); assert.equal(W.piece().ancienneteVoteJours, 195);
  W.epoque(30); assert.equal(W.piece().ancienneteVoteJours, 360, 'un an au plus');
  const c = W.piece().concentration;
  assert.equal(c.plusRiches, 1); assert.equal(c.pourMille, 1000, 'seul le créateur a des pièces ici');
});
