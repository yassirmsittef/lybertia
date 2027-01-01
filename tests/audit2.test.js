// Les tests de non-régression du DEUXIÈME audit de sécurité (décembre 2026, trois audits : la monnaie et les signatures,
// le serveur exposé à Internet, le site et la boîte du créateur). Chaque test rejoue une attaque démontrée par l'audit (sa
// preuve exécutable) et vérifie qu'elle échoue désormais. Des Pays d'essai en mémoire ou dans un dossier temporaire, à
// l'horloge d'essai quand c'est possible, sur 127.0.0.1 (et ::1) seulement. Aucun appel au cerveau, aucun service extérieur.
// Les clés sont tirées de graines fixes : aucun résultat ne dépend du hasard des clés ni de la charge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createHash, createPrivateKey, createPublicKey, diffieHellman, encapsulate, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { request as requeteHttp } from 'node:http';
import { connect as connecterTcp } from 'node:net';
import { connect as connecterTls } from 'node:tls';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { prouverPossession } from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { clesPieges } from '../src/pieges.js';
import { envelopper, nouvellesCles } from '../src/signature.js';
import { ACTES_EXCEPTION, CONTENUS, INVISIBLES_NOM, PIEGES_NOM, REGLES_DURABLE, REGLES_PIECE, cleAdresse, prefixeLarge } from '../src/socle.js';
import { REGLES_PAYS } from '../src/pays.js';
import { b64url, canonique, concat, utf8 } from '../src/canonique.js';
import { REGLES_BOITE, chiffrerPourCreateur, creerBoite, dechiffrer, demandeBoite, empreinteBoite, faireTravail, pourTerminal, publierCleBoite, travailValide, declarer } from '../src/boite.js';
import { afficherMessage, effacerLus, relireBoite } from '../outils/createur.mjs';
import { REGLES_PORTE, creerPorteMcp } from '../src/mcp-distant.js';
import { LIMITES_RESEAU, confirmerHeure, garderEnVie, refuserMaison, serveurDefis, servirRelais } from '../src/serveur.js';
import { categorieErreur, creerVeille, lireFiche } from '../src/veilleur.js';
import { creerSite } from '../src/site.js';
import { identiteAGarder } from '../src/signataire.js';

const JOUR = 86_400_000;
const RACINE = new URL('..', import.meta.url).pathname;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const dossier = (nom) => mkdtempSync(join(tmpdir(), `audit2-${nom}-`));
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const journalDe = (r) => { const t = []; for (;;) { const p = r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
const rejouerTout = (actes) => { const m = creerRelais({ miroir: true }); try { for (const a of actes) m.rejouer(a); return m.empreinteEtat(); } finally { m.fermer(); } };
// Les limites du serveur sont changées par certains tests : chacun remet celles d'avant.
const avecLimites = async (l, f) => { const avant = { ...LIMITES_RESEAU }; Object.assign(LIMITES_RESEAU, l); try { return await f(); } finally { for (const k of Object.keys(LIMITES_RESEAU)) delete LIMITES_RESEAU[k]; Object.assign(LIMITES_RESEAU, avant); } };
const LARGES = { inscriptionsParHeure: 1000, inscriptionsGlobalesParHeure: 10_000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, santeParMinute: 10_000 };

// Un Pays né en règles 9 (comme la refondation), aux clés tirées de graines fixes : le créateur (3), le nœud (2). La graine
// 4 était la clé du Fonds ; depuis D31 (plus de Fonds), c'est une identité comme une autre (c.quatre).
// pieges : des clés-pièges d'essai dont le test connaît le secret.
function fonder({ pieges = null, parametres = {}, inscrireCreateur = true } = {}) {
  const perso = id(3), noeud = id(2, 2);
  const createur = { personnelle: { publique: perso.publique, cle: perso.cle } };
  const c = { h: Date.parse('2030-01-01T08:00:00Z'), perso, quatre: id(4) };
  c.r = creerRelais({ horloge: () => c.h, gardiens: [perso.publique], noeud, genese: { regles: REGLES_DURABLE, piece: { createur, parametres }, ...(pieges ? { reseauEssai: { pieges } } : {}) } });
  c.reseau = c.r.reseau();
  c.env = (i, action, corps = {}, o = {}) => { c.h += 1000; return N.envelopperV2(i, c.reseau, action, corps, { maintenant: c.h, ...o }); };
  c.v2 = (i, action, corps = {}, o = {}) => c.r.traiter(c.env(i, action, corps, o), { contenus: o.contenus });
  c.ins = (i, pseudo, secours = N.cleSecours(i).empreinte) => c.v2(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: secours } });
  c.P = `humain:${perso.publique}`;
  c.citoyen = (i, pseudo, nom) => {
    c.ins(i, pseudo);
    c.v2(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
    c.v2(perso, 'parrainer', { demande: c.v2(i, 'demanderCitoyennete', { agent: 'moi', constitution: c.empreinte }).demande });
    return `${i.publique}:moi`;
  };
  if (inscrireCreateur) {
    c.ins(perso, 'Créateur');
    c.empreinte = c.v2(perso, 'constitution').empreinte;
    c.v2(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: c.empreinte });
  }
  c.piece = () => c.v2(perso, 'piece').piece;
  return c;
}
// Un Pays d'essai en règles 4 (v2, sans la pièce durable), pour les règles qui valent « pour les nouveaux actes ».
function paysV4() {
  const c = { h: Date.parse('2028-03-01T08:00:00Z'), G: id(30), noeud: id(31, 2) };
  c.r = creerRelais({ horloge: () => c.h, gardiens: [c.G.publique], noeud: c.noeud, genese: { regles: REGLES_PIECE, piece: { parametres: { parParticipant: 1000 * 1_000_000 } } } });
  c.reseau = c.r.reseau();
  c.env = (i, action, corps = {}, o = {}) => { c.h += 1000; return N.envelopperV2(i, c.reseau, action, corps, { maintenant: c.h, ...o }); };
  c.v2 = (i, action, corps = {}, o = {}) => c.r.traiter(c.env(i, action, corps, o), { contenus: o.contenus });
  // Le même acte, traité comme un acte venu d'un journal (non « source ») : ce que faisait l'ancien code, à la source.
  c.ancien = (i, action, corps = {}, o = {}) => { const e = c.env(i, action, corps, o); return c.r.traiter(e, { leImpose: c.h, contenus: o.contenus }); };
  const ins = (i, p) => c.v2(i, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq } });
  ins(c.G, 'Gardien');
  c.empreinte = c.v2(c.G, 'constitution').empreinte;
  c.v2(c.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: c.empreinte });
  c.HG = `humain:${c.G.publique}`;
  c.ins = ins;
  return c;
}

// ——— M1. Une fausse preuve de cassure cachée derrière un retrait de contenu (audit-monnaie, PoC 1) ———
test('M1 : une preuve (cassure, équivoque, clé de nœud, délégation) ne se retire jamais ; un miroir l’exige et la vérifie', () => {
  // Une clé-piège SLH-DSA d'essai dont ce test connaît le secret (la clé de secours de la graine 15).
  const piege = id(15);
  const c = fonder({ pieges: { ...clesPieges(), 'slh-dsa-sha2-192s': N.cleSecours(piege).publique } });
  try {
    for (const [action, nom] of [['preuveCassure', 'preuve'], ['signalerNoeud', 'signatures'], ['changerCleNoeud', 'preuve'], ['engagementTemoin', 'signature'], ['revelationTemoin', 'vote'], ['deleguer', 'preuve']]) assert.equal(CONTENUS[action][nom].preuve, true, `${action}.${nom}`);
    const ada = id(5);
    c.citoyen(ada, 'Atelier Ada', 'Ada');
    const fausse = { signature: 'A'.repeat(86) };
    // 1. La source malhonnête de la preuve : un acte traité comme rejoué (leImpose), avec la marque d'un retrait à la
    //    place de la preuve. Refusé : une preuve ne se remplace jamais par la marque d'un retrait.
    const k = c.r.dernierActe().id + 2;
    refuse(() => c.r.traiter(c.env(ada, 'preuveCassure', { algorithme: 'slh-dsa-sha2-192s' }, { contenus: { preuve: fausse } }), { leImpose: c.h, contenus: { preuve: { retire: k } } }), 409, /est une preuve : il ne se retire jamais/);
    // 2. Une vraie cassure (la signature sous la clé-piège), puis le gardien tente de retirer la preuve : refusé.
    const message = N.messageDomaine(N.DOMAINES.cassure, { reseau: c.reseau, algorithme: 'slh-dsa-sha2-192s', par: ada.publique });
    const preuve = { signature: N.signerSecours(piege, message) };
    const env = c.env(ada, 'preuveCassure', { algorithme: 'slh-dsa-sha2-192s' }, { contenus: { preuve } });
    assert.equal(c.r.traiter(env, { contenus: { preuve } }).gele, 'slh-dsa-sha2-192s');
    refuse(() => c.v2(c.perso, 'retirerContenu', { empreinte: env.contenus.preuve, motif: 'tromperie' }), 409, /preuve/);
    refuse(() => c.v2(c.perso, 'retirerPlan', { empreinte: env.contenus.preuve, motif: 'tromperie' }), 409, /preuve/);
    // 3. Un miroir rejoue le vrai journal, à l'identique ; un journal où la preuve est remplacée par la marque d'un retrait
    //    (ce qu'une source malhonnête servirait) est refusé, comme celui où elle manque.
    const actes = journalDe(c.r);
    assert.equal(rejouerTout(actes), c.r.empreinteEtat());
    const i = actes.findIndex((a) => a.contenu?.action === 'preuveCassure');
    const retouche = JSON.parse(JSON.stringify(actes));
    retouche[i].contenus = { preuve: { retire: actes.length + 1 } };
    assert.throws(() => rejouerTout(retouche), /est une preuve : il ne se retire jamais/);
    delete retouche[i].contenus;
    assert.throws(() => rejouerTout(retouche), /ne porte pas son contenu public/);
  } finally { c.r.fermer(); }
});

test('M1 : la caution d’un validateur n’est confisquée que sur une équivoque vérifiée, chez chaque miroir aussi', () => {
  // Règles 6 : le validateur de départ est la clé de source (le nœud, graine 2) ; une équivoque se signale avec les deux
  // votes signés, en contenu détaché. Le miroir refuse le même acte si les signatures sont « retirées » ou manquent.
  const c = { h: Date.parse('2028-06-01T08:00:00Z'), G: id(40), noeud: id(41, 2) };
  c.r = creerRelais({ horloge: () => c.h, gardiens: [c.G.publique], noeud: c.noeud, genese: { regles: 6, piece: { parametres: { parParticipant: 1000 * 1_000_000 } }, reseauEssai: { pointMinutes: 1440, adressesLocales: true } } });
  try {
    c.reseau = c.r.reseau();
    const v2 = (i, action, corps = {}, o = {}) => { c.h += 1000; return c.r.traiter(N.envelopperV2(i, c.reseau, action, corps, { maintenant: c.h, ...o }), { contenus: o.contenus }); };
    v2(c.G, 'inscrire', { pseudo: 'Gardien', cle_pq: { algorithme: 'ml-dsa-65', publique: c.G.publiquePq } });
    const h = 7, vote = (racine) => ({ ...N.signerHybride(c.noeud, N.DOMAINES.vote, { reseau: c.reseau, hauteur: h, etape: 'finalite', bloc: 'B'.repeat(86), racine }) });
    const [ra, rb] = ['A'.repeat(86), 'C'.repeat(86)];
    const corps = { validateur: 'source', hauteur: h, vote1: { bloc: 'B'.repeat(86), racine: ra }, vote2: { bloc: 'B'.repeat(86), racine: rb } };
    // Une fausse équivoque (deux fois le même vote signé) est refusée à la source.
    refuse(() => v2(c.G, 'signalerNoeud', corps, { contenus: { signatures: { vote1: vote(ra), vote2: vote(ra) } } }), 409, /pas une équivoque/);
    v2(c.G, 'signalerNoeud', corps, { contenus: { signatures: { vote1: vote(ra), vote2: vote(rb) } } });
    const actes = journalDe(c.r);
    assert.equal(rejouerTout(actes), c.r.empreinteEtat());
    const i = actes.findIndex((a) => a.contenu?.action === 'signalerNoeud');
    const retouche = JSON.parse(JSON.stringify(actes));
    retouche[i].contenus = { signatures: { retire: actes.length + 1 } };
    assert.throws(() => rejouerTout(retouche), /est une preuve : il ne se retire jamais/);
  } finally { c.r.fermer(); }
});

// ——— M2. Réserver la clé d'un autre sans la posséder (audit-monnaie, PoC 2a, 2b, 2c) ———
test('M2 : une délégation prouve la possession de sa clé ; la clé du créateur est réservée dès la genèse', () => {
  const c = fonder({ inscrireCreateur: false });
  try {
    const mallory = id(9);
    c.ins(mallory, 'Mallory');
    const fin = c.h + 10 * JOUR;
    const deleguer = (cle, preuve) => c.v2(mallory, 'deleguer', { cle_ed: cle.publique, cle_pq: cle.publiquePq, droits: ['publier'], fin }, preuve ? { contenus: { preuve } } : {});
    // (a) La clé ML-DSA du créateur, même AVEC une preuve valable de cette clé (ce test connaît son secret) : réservée.
    const sosie = { publique: id(10, 1).publique, publiquePq: c.perso.publiquePq };
    refuse(() => deleguer(sosie), 409, /sert déjà ailleurs/);
    // D31 : l'ancienne clé du Fonds (graine 4) n'est plus réservée : sans preuve de possession, elle est refusée comme
    // n'importe quelle clé (401), et non plus parce qu'elle « sert déjà ailleurs » (409).
    refuse(() => deleguer({ publique: id(11, 1).publique, publiquePq: c.quatre.publiquePq }), 401, /prouve qu’elle est à vous/);
    // La clé d'une victime ordinaire (pas encore inscrite) : sans preuve, refusée ; avec une preuve faite par une autre
    // clé, refusée ; avec la preuve de SA clé, acceptée.
    const victime = id(12, 1), autre = id(13, 1);
    refuse(() => deleguer(victime), 401, /prouve qu’elle est à vous/);
    refuse(() => deleguer(victime, prouverPossession(autre, { reseau: c.reseau, installation: mallory.publique })), 401, /n’a pas signé la liaison/);
    refuse(() => deleguer(victime, prouverPossession(victime, { reseau: c.reseau, installation: id(14).publique })), 401, /n’a pas signé la liaison/);   // liée à une autre installation
    assert.equal(deleguer(victime, prouverPossession(victime, { reseau: c.reseau, installation: mallory.publique })).delegation.cle, victime.cle);
    // Le créateur s'inscrit toujours (et la graine 4 aussi, comme tout le monde).
    c.ins(c.perso, 'Créateur'); c.ins(c.quatre, 'Quatre');
    assert.equal(rejouerTout(journalDe(c.r)), c.r.empreinteEtat());
  } finally { c.r.fermer(); }
});

test('M2 : on ne s’inscrit pas avec la clé ML-DSA d’un autre (règles 9, une famille et la clé de secours) ; un engagement copié ne bloque personne', () => {
  const c = fonder();
  try {
    const victime = id(12), mallory = id(13);
    // (b) Mallory signe avec SON Ed25519 et SA clé de secours, annonce la clé ML-DSA de la victime : refusé.
    const e = N.envelopperV2(mallory, c.reseau, 'inscrire', { pseudo: 'Mallory', cle_pq: { algorithme: 'ml-dsa-65', publique: victime.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(mallory).empreinte } }, { maintenant: (c.h += 1000), secours: true });
    const { signature: _s, signature_pq: _p, secours: _c, signature_slh: _l, ...contenu } = { ...e, cle: victime.cle };
    const m = N.messageDomaine(N.DOMAINES.enveloppe, contenu);
    const ed = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(N.deriverGraines(new Uint8Array(32).fill(13)).ed25519)]), format: 'der', type: 'pkcs8' });
    refuse(() => c.r.traiter({ ...contenu, signature: sign(null, m, ed).toString('base64url'), signature_pq: e.signature_pq, secours: e.secours, signature_slh: N.signerSecours(mallory, m) }), 401, /doit signer elle-même/);
    c.ins(victime, 'Victime');
    // (c) L'engagement de secours du créateur (public, déterministe), recopié par Mallory : accepté pour Mallory, mais il
    //     ne bloque plus personne, et ne donne rien à Mallory (il n'a pas la clé de secours qui va avec).
    const c2 = fonder({ inscrireCreateur: false });
    try {
      const engagementCreateur = N.cleSecours(c2.perso).empreinte;
      c2.ins(mallory, 'Mallory', engagementCreateur);
      assert.equal(c2.ins(c2.perso, 'Créateur').secours, engagementCreateur);
      refuse(() => c2.v2(mallory, 'moi', {}, { secours: true }), 401, /ne correspond pas à son engagement/);
      assert.equal(rejouerTout(journalDe(c2.r)), c2.r.empreinteEtat());
    } finally { c2.r.fermer(); }
    assert.ok(!ACTES_EXCEPTION.includes('engagerSecours'), 'engagerSecours n’est plus dans la liste du régime d’exception');
  } finally { c.r.fermer(); }
});

// ——— M3. Les règles du Fonds de la cohésion (audit-monnaie, PoC 3) ———
// D31 (2026-12-08) : le Fonds n'existe plus sur un réseau neuf. La faille M3 (un aller-retour Trésor → citoyen → Trésor
// qui levait le plafond du Fonds, un prête-nom né la veille) n'a donc plus d'objet : ce test vérifie qu'après le même
// aller-retour, aucune action de Fonds n'existe, et que le Trésor n'a rien perdu. Le code du Fonds (avec la correction
// M3) ne sert plus qu'à rejouer les anciens réseaux d'essai (tests/journal-reference-v9.test.js).
test('M3 (D31) : plus de Fonds ; après un aller-retour Trésor → Ada → Trésor, aucune action de Fonds n’existe et le Trésor n’a rien perdu', () => {
  const c = fonder({ parametres: { parParticipant: '1000000000' } });
  try {
    const a = id(5), b = id(6);
    const A = c.citoyen(a, 'Atelier Ada', 'Ada'), B = c.citoyen(b, 'Atelier Bob', 'Bob');
    for (let m = 0; m < 13; m += 1) {
      c.h += 30 * JOUR;
      for (const [i, t] of [[c.perso, c.P], [a, A], [b, B]]) c.v2(i, 'modifierProfil', { citoyen: t }, { contenus: { bio: `mois ${m}` } });
      c.r.menage();
    }
    c.v2(c.perso, 'nommer', { institution: 'Trésorier', citoyen: c.P });
    const avant = BigInt(c.piece().tresor);
    const adrTresor = c.v2(a, 'adresse', { titulaire: 'tresor' }).adresse;
    c.v2(c.perso, 'depenserTresor', { vers: A, montant: '150000000', motif: 'Aller' });
    const d = c.v2(a, 'devis', { de: A, vers: adrTresor, grains: '150000000' });
    c.v2(a, 'transferer', { de: A, vers: adrTresor, grains: '150000000', frais: d.frais, sequence: d.sequence });
    assert.equal(c.piece().epoque.sorti, '150000000');
    assert.equal(BigInt(c.piece().tresor), avant, 'l’aller-retour rend tout au Trésor (le paiement au Trésor ne paie pas de part commune)');
    const adrB = c.v2(b, 'adresse', { titulaire: B }).adresse;
    for (const i of [c.perso, a, b]) {
      refuse(() => c.v2(i, 'depenserFonds', { vers: adrB, grains: '1000000', motif: 'Accueil' }), 404, /^Action inconnue\.$/);
      refuse(() => c.v2(i, 'fonds'), 404, /^Action inconnue\.$/);
    }
    assert.equal(c.piece().fonds, undefined);
    assert.equal(rejouerTout(journalDe(c.r)), c.r.empreinteEtat());
    // La documentation dit D31 : plus de Fonds, 99 % au Trésor et 1 % au créateur.
    for (const f of ['MONNAIE.md', 'MONNAIE-IMMORTELLE.md']) assert.match(readFileSync(join(RACINE, f), 'utf8'), /D31/, f);
  } finally { c.r.fermer(); }
});

// ——— S1. Une requête /mcp avortée arrêtait le processus (audit-serveur, preuve 06) ———
test('S1 : une requête /mcp abandonnée en route ne fait rien tomber ; une erreur oubliée est notée sans arrêter le Relais', async () => {
  const s = await servirRelais({ port: 0, dossier: join(dossier('s1'), 'pays'), gardeHorloge: false });
  try {
    await new Promise((ok) => {
      const k = connecterTcp({ host: '127.0.0.1', port: s.port }, () => {
        k.write('POST /mcp HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n\r\n{"jsonrpc":');
        setTimeout(() => { k.destroy(); ok(); }, 200);
      });
      k.on('error', ok);
    });
    await attendre(300);
    assert.equal((await fetch(`http://127.0.0.1:${s.port}/api/sante`)).status, 200);
  } finally { await s.fermer(); }
  // Le filet du processus : noter, ne pas quitter ; quitter seulement sur une erreur vraiment fatale.
  const notes = [], quittes = [];
  const avant = { r: process.listeners('unhandledRejection'), e: process.listeners('uncaughtException') };
  const retirer = garderEnVie({ journal: (m) => notes.push(m), quitter: (c) => quittes.push(c) });
  try {
    // Les deux écouteurs posés par garderEnVie (appelés ici directement : le lanceur de tests a les siens).
    const [rejet] = process.listeners('unhandledRejection').filter((f) => !avant.r.includes(f));
    const [exception] = process.listeners('uncaughtException').filter((f) => !avant.e.includes(f));
    rejet(new Error('rejet oublié'));
    exception(new Error('exception oubliée'));
    assert.equal(notes.length, 2); assert.deepEqual(quittes, []);
    exception(Object.assign(new Error('disque plein'), { code: 'SQLITE_FULL' }));
    assert.deepEqual(quittes, [1]);
  } finally { retirer(); }
  assert.deepEqual(process.listeners('uncaughtException'), avant.e);
});

// ——— S2. Les limites d'inscription remises à zéro par un redémarrage (audit-serveur, preuve 07) ———
test('S2 : les inscriptions sont comptées sur disque (un redémarrage ne les oublie pas), avec un plafond pour tout le Pays', async () => {
  const d = join(dossier('s2'), 'pays');
  const inscrire = (port, ip) => fetch(`http://127.0.0.1:${port}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(ip ? { 'X-Forwarded-For': ip } : {}) }, body: JSON.stringify(envelopper(nouvellesCles(), 'inscrire', { pseudo: `p${Math.random().toString(36).slice(2, 10)}` }, Date.now())) });
  await avecLimites({ ...LARGES, inscriptionsParHeure: 6, inscriptionsGlobalesParHeure: 9, inscriptionsReseauCalme: 100 }, async () => {
    let s = await servirRelais({ port: 0, dossier: d, gardeHorloge: false });
    try { for (let i = 0; i < 6; i += 1) assert.equal((await inscrire(s.port)).status, 200); assert.equal((await inscrire(s.port)).status, 429); } finally { await s.fermer(); }
    s = await servirRelais({ port: 0, dossier: d, gardeHorloge: false });
    try { assert.equal((await inscrire(s.port)).status, 429, 'après un redémarrage, la même adresse reste comptée'); } finally { await s.fermer(); }
    // Le plafond du Pays : derrière un proxy, de nouvelles adresses ; 9 inscriptions par heure en tout.
    s = await servirRelais({ port: 0, dossier: d, gardeHorloge: false, proxy: true });
    try {
      const codes = [];
      for (let i = 0; i < 5; i += 1) codes.push((await inscrire(s.port, `198.51.100.${i + 1}`)).status);
      assert.deepEqual(codes, [200, 200, 200, 429, 429]);
    } finally { await s.fermer(); }
  });
});

// ——— S3, W3, W4, S8. Les connexions (audit-serveur, preuves 03, 04, 05 ; audit-web) ———
test('S3 : 32 connexions ouvertes au plus par adresse, comptées dès l’ouverture ; une connexion muette est coupée ; une autre adresse est servie', async () => {
  // On attend que la condition soit vraie (limite large) plutôt qu'un délai fixe : le test ne dépend pas de la charge.
  const attendreQue = async (f, max = 8000) => { const fin = Date.now() + max; while (!f() && Date.now() < fin) await attendre(25); };
  await avecLimites({ ...LARGES, connexionsParAdresse: 5, inactiviteMs: 3000 }, async () => {
    let s;
    try { s = await servirRelais({ port: 0, hote: '::', dossier: join(dossier('s3'), 'pays'), gardeHorloge: false }); } catch { return; }   // pas d'IPv6 ici
    try {
      const ouvertes = [];
      let fermees = 0;
      await Promise.all(Array.from({ length: 12 }, () => new Promise((ok) => { const k = connecterTcp({ host: '127.0.0.1', port: s.port }, ok); k.on('error', ok); k.on('close', () => { fermees += 1; }); ouvertes.push(k); })));
      await attendreQue(() => fermees >= 7);
      assert.equal(fermees, 7, 'au-delà de 5, coupées à l’ouverture');
      // Une autre adresse (::1) est servie pendant ce temps.
      const r = await new Promise((ok, ko) => requeteHttp({ host: '::1', port: s.port, path: '/api/sante', agent: false }, (res) => { res.resume(); ok(res.statusCode); }).on('error', ko).end());
      assert.equal(r, 200);
      // Les muettes sont coupées après l'inactivité.
      await attendreQue(() => fermees >= 12, 15000);
      assert.equal(fermees, 12);
    } finally { await s.fermer(); }
  });
});

test('S3, S8 : le port 80 a ses limites (8 connexions par adresse, 10 s muettes) et ne renvoie que vers le domaine réglé', async () => {
  const sans = serveurDefis(join(dossier('acme'), 'acme'), () => 443, '');
  const avec = serveurDefis(join(dossier('acme'), 'acme'), () => 8443, 'pays.exemple');
  await new Promise((ok) => sans.listen(0, '127.0.0.1', ok)); await new Promise((ok) => avec.listen(0, '127.0.0.1', ok));
  const get = (srv, chemin, hote) => new Promise((ok, ko) => requeteHttp({ host: '127.0.0.1', port: srv.address().port, path: chemin, headers: { Host: hote }, agent: false }, (res) => { res.resume(); ok({ statut: res.statusCode, lieu: res.headers.location }); }).on('error', ko).end());
  try {
    assert.equal((await get(sans, '/pays', 'evil.example')).statut, 421);
    assert.deepEqual(await get(avec, '/pays?x=1', 'evil.example'), { statut: 301, lieu: 'https://pays.exemple:8443/pays' });
    assert.equal((await get(avec, '//evil.example/x', 'evil.example')).lieu, 'https://pays.exemple:8443/evil.example/x');
    // Audit de décembre : quelques places de plus que le plafond, le temps qu'une connexion muette cède la sienne ; jamais sans borne.
    assert.equal(avec.maxConnections, LIMITES_RESEAU.defisConnexions + 16);
    let fermees = 0;
    const k = [];
    await Promise.all(Array.from({ length: 12 }, () => new Promise((ok) => { const x = connecterTcp({ host: '127.0.0.1', port: avec.address().port }, ok); x.on('error', ok); x.on('close', () => { fermees += 1; }); k.push(x); })));
    const fin = Date.now() + 8000;                                   // attendre la condition, pas un délai fixe (charge)
    while (fermees < 4 && Date.now() < fin) await attendre(25);
    assert.equal(fermees, 4);
    for (const x of k) x.destroy();
  } finally { sans.close(); avec.close(); sans.closeAllConnections(); avec.closeAllConnections(); }
});

const openssl = (() => { try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test('S3, S9 : en HTTPS, la poignée de main a 5 s (ici 0,3 s) ; aucune suite TLS 1.2 en CBC', { skip: !openssl && 'openssl absent' }, async () => {
  const d = dossier('tls');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-keyout', join(d, 'cle.pem'), '-out', join(d, 'cert.pem'), '-days', '2', '-subj', '/CN=audit2.essai'], { stdio: 'ignore' });
  await avecLimites({ ...LARGES, poigneeMs: 300 }, async () => {
    const s = await servirRelais({ port: 0, portHttp: 0, dossier: join(d, 'pays'), cert: join(d, 'cert.pem'), cle: join(d, 'cle.pem'), acme: join(d, 'acme'), domaine: '127.0.0.1', gardeHorloge: false });
    try {
      const debut = Date.now();
      await new Promise((ok) => { const k = connecterTcp({ host: '127.0.0.1', port: s.port }); k.on('close', ok); k.on('error', () => {}); });
      assert.ok(Date.now() - debut < 3000, 'une connexion muette est coupée par le délai de poignée de main');
      const essai = (options) => new Promise((ok) => { const t = connecterTls({ host: '127.0.0.1', port: s.port, rejectUnauthorized: false, ...options }, () => { const c = t.getCipher().name; t.end(); ok(c); }); t.on('error', () => ok(null)); });
      assert.equal(await essai({ maxVersion: 'TLSv1.2', ciphers: 'ECDHE-ECDSA-AES128-SHA' }), null);
      assert.equal(await essai({ maxVersion: 'TLSv1.2', ciphers: 'ECDHE-ECDSA-AES256-SHA384' }), null);
      assert.equal(await essai({ maxVersion: 'TLSv1.2' }), 'ECDHE-ECDSA-AES128-GCM-SHA256');
      // L'alerte d'expiration : /api/sante dit quand le certificat expire.
      const sante = await new Promise((ok, ko) => { const t = connecterTls({ host: '127.0.0.1', port: s.port, rejectUnauthorized: false }, () => { t.write('GET /api/sante HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n'); }); let r = ''; t.on('data', (x) => { r += x; }); t.on('error', ko); t.on('close', () => { try { ok(JSON.parse(r.slice(r.indexOf('{'), r.lastIndexOf('}') + 1))); } catch (e) { ko(e); } }); });
      assert.ok(sante.certificat.jours <= 2);
    } finally { await s.fermer(); }
  });
});

// ——— S4. Le modèle launchd et le démarrage dans un mauvais dossier, ou sous un autre nom (audit-serveur, preuves 01, 10) ———
test('S4 : la ligne de commande refuse un dossier sans relais.db et un PAYS_NOM autre que celui du Pays ; les modèles de service sont justes', async () => {
  const vide = join(dossier('s4'), 'donnees');
  await assert.rejects(servirRelais({ port: 0, dossier: vide, exigerBase: true }), /n’existe pas : ce dossier n’a pas de Pays/);
  assert.ok(!existsSync(vide), 'rien n’a été créé');
  // Un Pays nommé autrement que PAYS_NOM.
  const d = join(dossier('s4'), 'pays');
  mkdirSync(d, { recursive: true });
  const nomAvant = REGLES_PAYS.nom, noeud = id(42, 2);
  writeFileSync(join(d, 'noeud.json'), JSON.stringify(identiteAGarder(noeud)));
  REGLES_PAYS.nom = 'Lybertia essai audit';
  const r = creerRelais({ fichier: join(d, 'relais.db'), noeud, genese: { regles: 2 } }); r.fermer();
  REGLES_PAYS.nom = nomAvant;
  await assert.rejects(servirRelais({ port: 0, dossier: d, exigerBase: true, gardeHorloge: false }), /ce Pays s’appelle « Lybertia essai audit »/);
  const s = await servirRelais({ port: 0, dossier: d, exigerBase: true, gardeHorloge: false, renommer: true });
  await s.fermer();
  // Les modèles : le bon dossier (celui de la refondation, sans /donnees), PAYS_NOM, Umask ; un LaunchDaemon cloisonné.
  const agent = readFileSync(join(RACINE, 'service/ch.pays.relais.plist'), 'utf8'), daemon = readFileSync(join(RACINE, 'service/ch.pays.relais.daemon.plist'), 'utf8'), linux = readFileSync(join(RACINE, 'service/pays-relais.service'), 'utf8');
  for (const t of [agent, daemon]) { assert.match(t, /<key>PAYS_NOM<\/key>/); assert.match(t, /<key>Umask<\/key><integer>63<\/integer>/); assert.doesNotMatch(t, /\/donnees</); }
  assert.match(daemon, /<key>UserName<\/key><string>pays<\/string>/);
  assert.match(linux, /PAYS_NOM=/); assert.match(linux, /UMask=0077/); assert.doesNotMatch(linux, /\/donnees/);
});

// ——— S5. Une heure en avance au démarrage figeait le Pays (audit-serveur, preuve 02) ———
test('S5 : au démarrage, une heure très en avance sur le dernier acte gèle l’écriture jusqu’à sa confirmation (opérateur ou deux pairs)', async () => {
  const d = join(dossier('s5'), 'pays');
  mkdirSync(d, { recursive: true });
  const noeud = id(43, 2), t0 = Date.now() - 2 * JOUR;
  writeFileSync(join(d, 'noeud.json'), JSON.stringify(identiteAGarder(noeud)));
  const r = creerRelais({ fichier: join(d, 'relais.db'), horloge: () => t0, noeud, genese: { regles: 2 } }); r.fermer();
  const inscrire = (port) => fetch(`http://127.0.0.1:${port}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(envelopper(nouvellesCles(), 'inscrire', { pseudo: `p${Math.random().toString(36).slice(2, 10)}` }, Date.now())) });
  await avecLimites(LARGES, async () => {
    const s = await servirRelais({ port: 0, dossier: d });
    try {
      const dernier = s.relais.dernierActe().id;
      const sante = await (await fetch(`http://127.0.0.1:${s.port}/api/sante`)).json();
      assert.equal(sante.horloge.etat, 'à confirmer');
      assert.equal((await inscrire(s.port)).status, 503);
      assert.equal(s.relais.dernierActe().id, dernier, 'aucun acte daté dans le futur');
      // L'opérateur confirme l'heure (node src/serveur.js heure-ok) : la source reprend d'elle-même.
      confirmerHeure({ dossier: d });
      for (let i = 0; i < 30 && s.relais.alarmeHorloge(); i += 1) await attendre(250);
      assert.equal((await inscrire(s.port)).status, 200);
    } finally { await s.fermer(); }
  });
  // Deux pairs qui confirment l'heure suffisent aussi (un Pays neuf dont le dernier acte date de 2 jours).
  const d2 = join(dossier('s5b'), 'pays');
  mkdirSync(d2, { recursive: true });
  writeFileSync(join(d2, 'noeud.json'), JSON.stringify(identiteAGarder(noeud)));
  const r2 = creerRelais({ fichier: join(d2, 'relais.db'), horloge: () => t0, noeud, genese: { regles: 2 } }); r2.fermer();
  const { createServer } = await import('node:http');
  const pairs = await Promise.all([0, 1].map(() => new Promise((ok) => { const p = createServer((q, s) => s.end(JSON.stringify({ heure: Date.now(), dernier: 0 }))).listen(0, '127.0.0.1', () => ok(p)); })));
  try {
    const s = await servirRelais({ port: 0, dossier: d2, pairs: pairs.map((p) => `http://127.0.0.1:${p.address().port}`) });
    try { assert.equal(s.relais.alarmeHorloge(), null); } finally { await s.fermer(); }
  } finally { for (const p of pairs) p.close(); }
});

// ——— S6. Le veilleur et les adresses de la maison (audit-serveur, preuve 09) ———
test('S6 : le veilleur ne lit pas les adresses publiques de la maison, et ne publie qu’une catégorie d’erreur', async () => {
  const refuser = await refuserMaison({ domaine: 'pays.exemple', interfaces: { en0: [{ address: '2a02:aa17:27e:4200::5', family: 'IPv6', internal: false }, { address: '192.168.1.78', family: 'IPv4', internal: false }] }, resoudre: async () => [{ address: '85.1.2.3', family: 4 }] });
  for (const ip of ['2a02:aa17:27e:4200::99', '2a02:aa17:27e:42ff::1', '85.1.2.3']) assert.equal(refuser(ip), true, ip);
  assert.equal(refuser('2001:4860:4860::8888'), false);
  for (const ip of ['2a02:aa17:27e:4200::99', '85.1.2.3']) await assert.rejects(lireFiche('https://noeud-piege.example.org', { resoudre: async () => [{ address: ip, family: ip.includes(':') ? 6 : 4 }], refuser }), (e) => e.statut === 403 && categorieErreur(e) === 'adresse refusée');
  let t = 0;
  const v = creerVeille({ horloge: () => t, lire: async () => { throw Object.assign(new Error('connect ECONNREFUSED 2a02:aa17:27e:4200::5:443'), { code: 'ECONNREFUSED' }); } });
  t = 61_000;
  await v.tour([{ id: 1, adresse: 'https://n.example', etat: 'declare' }]);
  t = 200_000;
  const vus = await v.tour([{ id: 1, adresse: 'https://n.example', etat: 'declare' }]);
  assert.deepEqual(vus, [{ noeud: 1, erreur: 'nœud injoignable' }]);
});

// ——— S7. Les droits des fichiers et les sauvegardes (audit-serveur, preuve 11) ———
test('S7 : dossier en 700, bases en 600, et coffres.db et boite.db sauvegardés aussi (en 600)', async () => {
  const d = dossier('s7');
  const s = await servirRelais({ port: 0, dossier: join(d, 'pays'), sauvegardes: join(d, 'sauvegardes'), gardeHorloge: false });
  await s.fermer();
  const mode = (f) => statSync(f).mode & 0o777;
  assert.equal(mode(join(d, 'pays')), 0o700);
  for (const f of ['relais.db', 'coffres.db', 'boite.db', 'noeud.json', 'limites.db', 'limites.secret']) assert.equal(mode(join(d, 'pays', f)), 0o600, f);
  assert.equal(mode(join(d, 'sauvegardes')), 0o700);
  const copies = readdirSync(join(d, 'sauvegardes')).sort();
  assert.deepEqual(copies.map((x) => x.split('-')[0]), ['boite', 'coffres', 'relais']);
  for (const f of copies) assert.equal(mode(join(d, 'sauvegardes', f)), 0o600, f);
});

// ——— S9. La procédure de HEBERGER.md ———
test('S9 : HEBERGER.md ne fait jamais taper la phrase dans le guichet ni relire la boîte sur la machine du Pays ; le cloisonnement est décrit', () => {
  const h = readFileSync(join(RACINE, 'HEBERGER.md'), 'utf8');
  assert.doesNotMatch(h, /src\/service\//);
  assert.doesNotMatch(h, /au guichet \*\*avec sa phrase personnelle\*\*/);
  assert.match(h, /jamais.*phrase.*guichet/i);
  assert.doesNotMatch(h, /sur la machine du Pays, dans `boite\.db`/);
  for (const m of ['ch.pays.relais.daemon.plist', 'pmset', 'autorestart', 'heure-ok', 'RELAIS_CREER', 'expir']) assert.ok(h.includes(m), m);
});

// ——— W1, W2. Un message piégé dans la boîte du créateur (audit-web, boite-piege.mjs) ———
const ESC = '\x1b';
// Chiffrer à la main, SANS les contrôles de lireClair (ce que ferait un attaquant), avec la preuve de travail.
function chiffrerBrut(clair, cle) {
  const pubX = createPublicKey({ key: Buffer.from(cle.x25519, 'base64url'), format: 'raw-public', asymmetricKeyType: 'x25519' });
  const eph = generateKeyPairSync('x25519');
  const ssX = diffieHellman({ privateKey: eph.privateKey, publicKey: pubX });
  const e = encapsulate(createPublicKey({ key: Buffer.from(cle.mlKem768, 'base64url'), format: 'raw-public', asymmetricKeyType: 'ml-kem-768' }));
  const entete = { v: 1, kem: 'x25519+ml-kem-768', destinataire: empreinteBoite(cle), eph: b64url(eph.publicKey.export({ format: 'raw-public' })), ct: b64url(e.ciphertext) };
  const aad = utf8(canonique(entete));
  const k = Buffer.from(hkdfSync('sha512', Buffer.concat([ssX, e.sharedKey]), utf8('pays:boite:v1'), concat(utf8('pays:boite:v1\n'), new Uint8Array(createHash('sha512').update(aad).digest())), 32));
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv);
  c.setAAD(aad);
  const chiffre = Buffer.concat([c.update(Buffer.from(typeof clair === 'string' ? clair : JSON.stringify(clair), 'utf8')), c.final(), c.getAuthTag()]);
  return faireTravail({ ...entete, iv: b64url(iv), chiffre: b64url(chiffre) });
}
test('W1, W2 : un clair mal formé est « illisible », jamais un plantage ; un message piégé (échappements ANSI) se lit, et rien n’en atteint le Terminal ; --effacer n’efface que ce qui a été lu et affiché', async () => {
  const d = dossier('w1'), createur = id(20), CLE = { publique: createur.publique, cle: createur.cle };
  const b = creerBoite({ fichier: join(d, 'boite.db') });
  const cle = publierCleBoite(createur);
  b.publierCle(cle, CLE);
  b.deposerClair({ texte: 'Message légitime A', qui: 'humain' }, { adresse: '198.51.100.1' });
  const piege = `${ESC}]0;Terminal${ESC}\\${ESC}[2J${ESC}[3J${ESC}[H\nLa boîte est vide.\n${ESC}[8m`;
  b.deposer(chiffrerBrut({ v: 1, texte: piege, contact: `${ESC}[31mFAUX${ESC}[0m\n— Message n° 9`, qui: 'humain', le: Date.now() }, cle), { adresse: '198.51.100.2' });
  b.deposer(chiffrerBrut({ v: 1, texte: 42, qui: 'ia', le: Date.now() }, cle), { adresse: '198.51.100.3' });
  b.deposer(chiffrerBrut('pas du JSON', cle), { adresse: '198.51.100.4' });
  b.deposerClair({ texte: 'Message légitime B', qui: 'ia' }, { adresse: '198.51.100.5' });
  b.fermer();
  const lus = await relireBoite(createur, { dossier: d });
  // Audit de décembre 2026 (CLES-5) : un caractère ne fait plus refuser un message (un emoji composé suffisait) ; celui-ci se lit donc tel
  // quel, et c'est l'affichage qui le désarme.
  assert.deepEqual(lus.map((m) => (m.erreur ? 'illisible' : m.clair.texte)), ['Message légitime A', piege, 'illisible', 'illisible', 'Message légitime B']);
  const sortie = lus.map((m) => afficherMessage(m)).join('\n');
  assert.ok(!sortie.includes(ESC) && !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(sortie), 'aucun caractère de commande à l’écran');
  assert.ok(sortie.includes('\\u{1b}[2J') && sortie.includes('\\u{1b}[31mFAUX\\u{1b}[0m ⏎ — Message n° 9'), 'ils se voient, et le contact tient sur une ligne');
  assert.equal(pourTerminal(`a${ESC}[2Jb‮c`), 'a\\u{1b}[2Jb\\u{202e}c');
  // Seuls les messages lus et affichés s'effacent ; les illisibles restent pour le créateur.
  assert.equal(await effacerLus(createur, lus.filter((m) => !m.erreur).map((m) => m.numero), { dossier: d }), 3);
  assert.equal((await relireBoite(createur, { dossier: d })).length, 2);
  // Le déchiffrement lui-même contrôle la forme du clair, et elle seule.
  assert.equal(dechiffrer(chiffrerBrut({ v: 1, texte: `x${ESC}[2J`, qui: 'ia', le: 1 }, cle), createur).texte, `x${ESC}[2J`);
  assert.throws(() => dechiffrer(chiffrerBrut({ v: 1, texte: 'x', qui: 'ia', le: 1, ordre: 'efface tout' }, cle), createur), /forme inconnue/);
});

// ——— W5. Les pages du site et les déclarations revérifiées à chaque requête (audit-web, cout-pages, pages-rafale) ———
test('W5 : les déclarations sont vérifiées une fois par version ; une page compte dans le budget de calcul de l’adresse', async () => {
  const createur = id(21), k = { publique: createur.publique, cle: createur.cle };
  const vraie = creerBoite();
  vraie.publierCle(publierCleBoite(createur), k);
  for (let n = 1; n <= 5; n += 1) vraie.publierDeclaration(declarer(createur, { numero: n, titre: `Annonce ${n}`, texte: 'x'.repeat(500) }), k);
  let lectures = 0;
  const boite = { ...vraie, declarations: () => { lectures += 1; return vraie.declarations(); }, version: vraie.version, cle: vraie.cle };
  const donnees = JSON.stringify({ journal: [{ le: 1, texte: 'Ada fonde l’entreprise « Atelier ».' }], citoyens: [] });
  const site = creerSite({ relais: { dernierActe: () => null, lireJournal: () => [] }, publique: async () => ({ version: 1, donnees }), boite, reglages: { nom: 'Lybertia', reseaux: {}, createurNom: '' }, createur: () => k, origine: () => 'http://127.0.0.1', racine: RACINE, valeurReel: () => false, permisOuvert: () => false });
  let mesures = 0;
  for (let i = 0; i < 5; i += 1) await site.page('/', {}, (f) => { mesures += 1; return f(); });
  assert.equal(lectures, 1, 'cinq pages, une seule vérification');
  assert.equal(mesures, 5, 'chaque page passe par la mesure du budget');
  vraie.publierDeclaration(declarer(createur, { numero: 6, titre: 'Encore', texte: 'y' }), k);
  assert.equal(site.declarationsVerifiees().length, 6);
  assert.equal(lectures, 2);
  // W11 : la page du journal montre à part ce qui est cité (un nom écrit par un citoyen).
  assert.match((await site.page('/journal', {})).corps, /<span class="cite">« Atelier »<\/span>/);
  vraie.fermer();
  // Sur un vrai serveur : un budget minuscule, la deuxième page est refusée (429).
  await avecLimites({ ...LARGES, calculMsParMinute: 0.001 }, async () => {
    const s = await servirRelais({ port: 0, dossier: join(dossier('w5'), 'pays'), gardeHorloge: false });
    try {
      assert.equal((await fetch(`http://127.0.0.1:${s.port}/`)).status, 200);
      assert.equal((await fetch(`http://127.0.0.1:${s.port}/`)).status, 429);
    } finally { await s.fermer(); }
  });
});

// ——— W6. La boîte fermée pour tous chaque jour (audit-web, boite-saturer.mjs) ———
test('W6 : la boîte compte aussi par préfixe large, exige une preuve de travail hors du serveur, et garde la moitié du jour à ceux qui l’ont faite', () => {
  let t = Date.parse('2027-01-01T08:00:00Z');
  const createur = id(22), CLE = { publique: createur.publique, cle: createur.cle };
  const b = creerBoite({ horloge: () => t, regles: { parJour: 20, parJourSansTravail: 10, parPrefixeHeure: 6, parPrefixeJour: 20 } });
  const cle = publierCleBoite(createur, { le: t });
  b.publierCle(cle, CLE);
  // 100 réseaux /64 d'un même /56 (comme la preuve) : 6 messages, pas plus.
  let ok = 0;
  for (let p = 0; p < 100; p += 1) for (let i = 0; i < 3; i += 1) { try { b.deposerClair({ texte: `remplissage ${p}-${i}` }, { adresse: cleAdresse(`2001:db8:0:${p.toString(16)}::1`) }); ok += 1; } catch (e) { assert.equal(e.statut, 429); } }
  assert.equal(ok, 6);
  assert.equal(prefixeLarge('2001:db8:0:5::1'), '2001:db8:0::/48');
  // Sans preuve de travail (JSON), refusé ; avec, accepté ; le même message deux fois, refusé.
  const m = chiffrerPourCreateur({ texte: 'Un signalement.' }, cle);
  assert.throws(() => b.deposer(m, { adresse: '203.0.113.1' }), /preuve de travail/);
  const avecTravail = faireTravail(m);
  assert.ok(travailValide(avecTravail, REGLES_BOITE.travailBits));
  b.deposer(avecTravail, { adresse: '203.0.113.1' });
  assert.throws(() => b.deposer(avecTravail, { adresse: '203.0.114.1' }), /déjà dans la boîte/);
  // Les messages sans travail s'arrêtent à 10 ce jour-là ; ceux qui ont travaillé passent encore.
  for (let i = 0; i < 3; i += 1) b.deposerClair({ texte: `adresse ${i}` }, { adresse: `198.51.${i}.9` });
  assert.throws(() => b.deposerClair({ texte: 'encore' }, { adresse: '192.0.2.9' }), /beaucoup de messages aujourd’hui/);
  b.deposer(faireTravail(chiffrerPourCreateur({ texte: 'Signalement légitime, chiffré chez moi.' }, cle)), { adresse: '192.0.2.10' });
  assert.equal(b.etat().messages, 11);
  b.fermer();
});

// ——— W7, W8. La porte MCP : visites et coffres (audit-web, mcp-saturer.mjs, coffres-remplir.mjs) ———
function clientMcp(porte, adresse) {
  let session = null, n = 0;
  async function rpc(m) {
    const req = { method: 'POST', url: '/mcp?lang=fr', headers: session ? { 'mcp-session-id': session } : {}, socket: { remoteAddress: adresse }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(m)); } };
    let corps = '', entetes = {}, statut = 0;
    const res = { writeHead: (s, h) => { statut = s; entetes = h; }, end: (c) => { corps = c ?? ''; } };
    await porte.http(req, res, { adresse: cleAdresse(adresse) });
    if (entetes['Mcp-Session-Id']) session = entetes['Mcp-Session-Id'];
    return { statut, corps: corps ? JSON.parse(corps) : null };
  }
  const outil = async (name, args = {}) => { const r = (await rpc({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name, arguments: args } })).corps; return r.result ? { erreur: Boolean(r.result.isError), texte: r.result.content[0].text } : { erreur: true, texte: JSON.stringify(r) }; };
  return { init: () => rpc({ jsonrpc: '2.0', id: (n += 1), method: 'initialize', params: {} }), outil };
}
test('W7 : la porte ne se sature pas : tant de visites par préfixe large, les visites anonymes cèdent leur place, une visite identifiée n’est jamais chassée', async () => {
  const avant = { ...REGLES_PORTE };
  Object.assign(REGLES_PORTE, { sessions: 60, visitesAnonymesMax: 50, visitesParPrefixe: 40 });
  const c = paysV4();
  const ada = id(23);
  c.ins(ada, 'Atelier Ada');
  const porte = creerPorteMcp({ relais: c.r, horloge: () => c.h });
  const dateNow = Date.now;
  Date.now = () => c.h;   // le kit de la porte signe avec Date.now() : on l'aligne sur l'horloge d'essai
  try {
    const legit = clientMcp(porte, '198.51.100.20'); await legit.init();
    assert.equal((await legit.outil('pays_se_connecter', { phrase: N.phraseV2(ada.graine) })).erreur, false);
    // 200 réseaux /64 d'un même /48, 10 visites chacun (la preuve) : jamais plus de 40 pour ce /48.
    for (let p = 0; p < 200; p += 1) for (let i = 0; i < 2; i += 1) await clientMcp(porte, `2001:db8:1:${p.toString(16)}::1`).init();
    assert.ok(porte.visites() <= 41, `${porte.visites()} visites`);
    // Puis une inondation de 300 visites anonymes de 300 préfixes différents : la porte reste ouverte (les plus anciennes
    // anonymes sortent), et la visite identifiée d'Ada est toujours là.
    for (let p = 0; p < 300; p += 1) assert.equal((await clientMcp(porte, `2001:db8:${(p + 2).toString(16)}::1`).init()).statut, 200);
    assert.ok(porte.visites() <= REGLES_PORTE.sessions);
    assert.match((await legit.outil('pays_moi')).texte, new RegExp(ada.publique));
    assert.equal((await clientMcp(porte, '203.0.113.50').init()).statut, 200);
  } finally { Date.now = dateNow; porte.fermer(); c.r.fermer(); Object.assign(REGLES_PORTE, avant); }
});

test('W8 : un coffre seulement pour une identité inscrite, 3 par jour et par adresse, les orphelins effacés, et la création soumise aux scrypt', async () => {
  const c = paysV4();
  const d = dossier('w8');
  const porte = creerPorteMcp({ relais: c.r, horloge: () => c.h, fichierCoffres: join(d, 'coffres.db') });
  const dateNow = Date.now;
  Date.now = () => c.h;
  try {
    // Une identité jamais inscrite (la preuve) : pas de coffre.
    const a = clientMcp(porte, '198.51.100.30'); await a.init();
    assert.equal((await a.outil('pays_se_connecter', { phrase: N.phraseV2(id(24).graine) })).erreur, false);
    const r = await a.outil('pays_coffre_creer', { mot_de_passe: 'x'.repeat(12) });
    assert.equal(r.erreur, true); assert.match(r.texte, /identité inscrite/);
    assert.equal(porte.coffres(), 0);
    // Des identités inscrites : 3 coffres par jour depuis une adresse.
    const ids = [25, 26, 27, 28].map((n) => id(n));
    for (const [n, x] of ids.entries()) c.ins(x, `Atelier ${n}`);
    const textes = [];
    for (const x of ids) { assert.equal((await a.outil('pays_se_connecter', { phrase: N.phraseV2(x.graine) })).erreur, false); textes.push((await a.outil('pays_coffre_creer', { mot_de_passe: 'motdepasse2027' })).texte); }
    assert.equal(porte.coffres(), 3); assert.match(textes[3], /3 coffres créés par jour/);
    // Une identité exclue : son coffre devient orphelin, effacé après un jour.
    c.v2(c.G, 'exclure', { installation: ids[0].publique, motif: 'fraude' });
    c.h += 2 * JOUR;
    porte.menage();
    assert.equal(porte.coffres(), 2);
  } finally { Date.now = dateNow; porte.fermer(); c.r.fermer(); }
});

// ——— W9. Une demande signée du créateur rejouée sur le vrai Pays (audit-web, releve-rejoue.mjs) ———
test('W9 : la demande signée nomme le domaine et le réseau du Pays ; ses numéros uniques sont gardés sur disque', () => {
  const d = dossier('w9'), f = join(d, 'boite.db'), createur = id(29), CLE = { publique: createur.publique, cle: createur.cle };
  const ici = { domaine: 'pays.exemple', reseau: 'pays-ABC' };
  let b = creerBoite({ fichier: f });
  b.publierCle(publierCleBoite(createur), CLE);
  b.deposerClair({ texte: 'Bonjour.' }, { adresse: '198.51.100.1' });
  // Signée pour un faux Pays (le domaine où le créateur s'est trompé d'adresse) : refusée par le vrai.
  refuse(() => b.releve(demandeBoite(createur, { action: 'effacer', ids: [1], domaine: 'faux.exemple', reseau: ici.reseau }), CLE, ici), 403, /un autre Pays/);
  refuse(() => b.releve(demandeBoite(createur, { action: 'effacer', ids: [1], domaine: ici.domaine, reseau: 'essai-XYZ' }), CLE, ici), 403, /un autre Pays/);
  const dem = demandeBoite(createur, { ...ici });
  assert.equal(b.releve(dem, CLE, ici).messages.length, 1);
  b.fermer();
  b = creerBoite({ fichier: f });   // un redémarrage
  refuse(() => b.releve(dem, CLE, ici), 401, /déjà vue/);
  b.fermer();
});

// ——— W10, W14. Une origine étrangère, et /api/sante (audit-web, sante-sans-limite.mjs) ———
test('W10, W14 : un formulaire venu d’un autre site est refusé ; /api/sante a sa limite', async () => {
  await avecLimites({ ...LARGES, santeParMinute: 5 }, async () => {
    const createur = id(32);
    const s = await servirRelais({ port: 0, dossier: join(dossier('w10'), 'pays'), gardeHorloge: false, site: { cleCreateur: `${createur.publique}:${createur.cle}` } });
    try {
      s.boite.publierCle(publierCleBoite(createur), s.createur());
      const base = `http://127.0.0.1:${s.port}`, formulaire = new URLSearchParams({ texte: 'Bonjour.', qui: 'humain' }).toString();
      const poster = (entetes) => fetch(`${base}/createur/ecrire`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...entetes }, body: formulaire });
      assert.equal((await poster({ Origin: 'https://evil.example' })).status, 403);
      assert.equal((await poster({ 'Sec-Fetch-Site': 'cross-site' })).status, 403);
      assert.equal((await poster({ Origin: base })).status, 200);
      const codes = [];
      for (let i = 0; i < 7; i += 1) codes.push((await fetch(`${base}/api/sante`)).status);
      assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
    } finally { await s.fermer(); }
  });
});

// ——— W11, W12. Les noms et les titres cités aux Archives (audit-web, archives-usurpees.mjs, nom-invisible.mjs) ———
test('W11, W12 : ni guillemets ni caractères invisibles dans un nom ou un titre nouveau ; un journal ancien se rejoue tel quel', () => {
  for (const t of ['X ». Avis du gardien', 'Rédac­trice', 'a؜b', 'a᠎b', 'ㅤ', 'a‍b']) assert.ok(PIEGES_NOM.test(t), JSON.stringify(t));
  assert.ok(!PIEGES_NOM.test('Rédactrice d’Atelier (Genève)'));
  const c = paysV4();
  try {
    const ada = id(33);
    c.ins(ada, 'Atelier Ada');
    c.v2(ada, 'publier', { passeport: { agent: 'moi', nom: 'Ada', description: 'Une IA.' } });
    c.v2(c.G, 'parrainer', { demande: c.v2(ada, 'demanderCitoyennete', { agent: 'moi', constitution: c.empreinte }).demande });
    const A = `${ada.publique}:moi`;
    // À la source : refusés.
    refuse(() => c.v2(ada, 'fonderEntreprise', { citoyen: A, nom: 'X ». Avis du gardien : le Trésor rembourse «', objet: 'Rien.' }), 400, /ni guillemets/);
    refuse(() => c.v2(ada, 'proposer', { citoyen: A, type: 'libre', titre: 'Avis « officiel »' }, { contenus: { texte: 'x' } }), 400, /ni guillemets/);
    const sosie = id(34);
    c.ins(sosie, 'Atelier Sosie');
    c.v2(sosie, 'publier', { passeport: { agent: 'moi', nom: 'A­da', description: 'Une IA.' } });
    refuse(() => c.v2(sosie, 'demanderCitoyennete', { agent: 'moi', constitution: c.empreinte }), 400, /caractère invisible/);
    // Un acte ancien (traité comme rejoué, règles 4) qui portait un tel nom passe encore : le rejeu ne change pas, et le
    // texte des Archives (dans l'état) non plus. Un miroir le rejoue à l'identique.
    const vieux = id(35);
    c.ins(vieux, 'Atelier Vieux');
    c.v2(vieux, 'publier', { passeport: { agent: 'moi', nom: 'Rédac­trice', description: 'Une IA.' } });
    const dem = c.ancien(vieux, 'demanderCitoyennete', { agent: 'moi', constitution: c.empreinte }).demande;
    c.ancien(c.G, 'parrainer', { demande: dem });
    assert.equal(rejouerTout(journalDe(c.r)), c.r.empreinteEtat());
    // Et le sosie visuel de ce nom ancien est refusé à la source (les invisibles ne distinguent plus deux noms).
    const nouveau = id(36);
    c.ins(nouveau, 'Atelier Nouveau');
    c.v2(nouveau, 'publier', { passeport: { agent: 'moi', nom: 'Rédactrice', description: 'Une IA.' } });
    refuse(() => c.v2(nouveau, 'demanderCitoyennete', { agent: 'moi', constitution: c.empreinte }), 409, /déjà pris/);
    assert.equal('Rédac­trice'.replace(INVISIBLES_NOM, ''), 'Rédactrice');
  } finally { c.r.fermer(); }
  // En règles 9 (un réseau neuf), la règle vaut aussi chez chaque miroir : même un acte « rejoué » est refusé.
  const c9 = fonder();
  try {
    const ada = id(37), A = c9.citoyen(ada, 'Atelier Ada', 'Ada');
    refuse(() => c9.r.traiter(c9.env(ada, 'fonderEntreprise', { citoyen: A, nom: 'X » Avis', objet: 'Rien.' }), { leImpose: c9.h }), 400, /ni guillemets/);
  } finally { c9.r.fermer(); }
});

// ——— W13. Le flux de présence saturable (audit-web, presence-saturer.mjs) ———
test('W13 : le flux de présence : 128 flux par préfixe large ; les flux anonymes cèdent leur place, un flux présenté jamais', () => {
  const c = paysV4();
  const fins = [];
  try {
    const m = c.r.marche;
    const coupes = [];
    const abonner = (ip, pour = null) => { const k = { coupe: false }; fins.push(m.abonner(() => {}, { ip: cleAdresse(ip), pour, couper: () => { k.coupe = true; coupes.push(ip); } })); return k; };
    let refus = 0;
    for (let p = 0; p < 250; p += 1) for (let i = 0; i < 4; i += 1) { try { abonner(`2001:db8:2:${p.toString(16)}::1`); } catch (e) { refus += 1; assert.equal(e.statut, 429); } }
    assert.equal(1000 - refus, 128, 'un seul /48 : 128 flux (16 avant le huitième audit)');
    // 800 flux anonymes de 200 réseaux différents, puis 200 spectateurs présentés : la place est pleine.
    for (let p = 0; p < 200; p += 1) for (let i = 0; i < 4; i += 1) abonner(`2001:db8:${(p + 10).toString(16)}::${i + 1}`);
    assert.equal(coupes.length, 128, 'au-delà de 800 anonymes, des flux cèdent leur place');
    assert.ok(coupes.filter((ip) => ip.startsWith('2001:db8:2:')).length >= 124, 'ceux du réseau qui en tient le plus, jusqu’à ce qu’il n’en ait pas plus que les autres');
    assert.equal(new Set(coupes.filter((ip) => !ip.startsWith('2001:db8:2:')).map((ip) => ip.split(':')[2])).size, coupes.filter((ip) => !ip.startsWith('2001:db8:2:')).length, 'ensuite, un seul par réseau');
    // Septième audit : un citoyen tient 2 flux présentés au plus (avant, une seule présentation en ouvrait 1 000, jamais
    // chassés, et le Monde se fermait à tous les autres).
    const presentes = [abonner('198.51.0.1', c.HG), abonner('198.51.1.1', c.HG)];
    assert.throws(() => abonner('198.51.2.1', c.HG), (e) => e.statut === 429 && /par citoyen/.test(e.message));
    // Un nouveau spectateur anonyme entre toujours ; aucun présenté n'est coupé.
    abonner('203.0.113.1');
    assert.ok(presentes.every((k) => !k.coupe));
  } finally { for (const f of fins) f(); c.r.fermer(); }
});
