// Le cinquième audit, deuxième vague (2026-12-13) : les familles de signature et les clés, en règles 13 (REGLES_AUDIT5, D44).
//   · Après une cassure prouvée d'Ed25519, une LECTURE en v1 (Ed25519 seul) ne passe plus : sinon la clé Ed25519 seule — ce
//     qu'apporterait une machine quantique — lisait les messages privés (et des coordonnées de paiement).
//   · Après une rotation de la clé ML-DSA (rang > 1), celui qui a volé la phrase d'origine (d'où viennent la clé Ed25519 et la
//     clé de secours, qui ne changent jamais) n'agit plus avec « Ed25519 + clé de secours » : la nouvelle clé est exigée.
//   · En régime d'exception, une clé déjà demandée par une autre identité est réservée : on ne lie plus la clé d'un autre.
// Clés tirées de graines fixes, horloge d'essai, clés-pièges d'essai connues : aucun résultat ne dépend du hasard ni de la charge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, sign } from 'node:crypto';
import { creerRelais } from '../src/relais.js';
import * as N from '../src/signature-pq.js';
import { clesPieges } from '../src/pieges.js';
import { envelopper } from '../src/signature.js';
import { REGLES_AUDIT5 } from '../src/socle.js';

const JOUR = 86_400_000;
const id = (n, r = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), r);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

// Un réseau d'essai né en règles 13, avec des clés-pièges d'essai dont on connaît le secret (pour prouver une cassure).
function fonder(pieges = {}) {
  const perso = id(3), noeud = id(2, 2);
  const c = { h: Date.parse('2030-01-01T08:00:00Z'), perso };
  c.r = creerRelais({ horloge: () => c.h, gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } }, parametres: {} }, reseauEssai: { pieges: { ...clesPieges(), ...pieges } } } });
  c.reseau = c.r.reseau();
  c.v2 = (i, a, corps = {}, o = {}) => { c.h += 1000; return c.r.traiter(N.envelopperV2(i, c.reseau, a, corps, { maintenant: c.h, ...o }), { contenus: o.contenus }); };
  c.ins = (i, pseudo) => c.v2(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  c.ins(perso, 'Créateur');
  c.emp = c.v2(perso, 'constitution').empreinte;
  c.v2(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: c.emp });
  c.citoyen = (i, pseudo, nom) => { c.ins(i, pseudo); c.v2(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } }); c.v2(perso, 'parrainer', { demande: c.v2(i, 'demanderCitoyennete', { agent: 'moi', constitution: c.emp }).demande }); return `${i.publique}:moi`; };
  return c;
}
// Une enveloppe fabriquée par qui n'a que la clé Ed25519 et la clé de secours d'une identité, annonçant la clé ML-DSA « cle ».
function forger(c, qui, action, corps, cle, contenus) {
  const e = N.envelopperV2(qui, c.reseau, action, corps, { maintenant: (c.h += 1000), contenus });
  const { signature, signature_pq, ...contenu } = { ...e, cle };
  const m = N.messageDomaine(N.DOMAINES.enveloppe, contenu);
  const ed = N.clesEd25519(qui);
  return { ...contenu, signature: sign(null, m, createPrivateKey({ key: Buffer.from(ed.privee, 'base64url'), format: 'der', type: 'pkcs8' })).toString('base64url'), signature_pq, secours: N.cleSecours(qui).publique, signature_slh: N.signerSecours(qui, m) };
}

test('audit 5 — après une cassure prouvée d’Ed25519, une lecture v1 (Ed25519 seul) ne lit plus les messages privés', () => {
  const piege = id(14);
  const c = fonder({ ed25519: piege.publique });
  try {
    const ada = id(5), bob = id(6);
    const A = c.citoyen(ada, 'Ada', 'Ada'), B = c.citoyen(bob, 'Bob', 'Bob');
    c.v2(ada, 'proposerLien', { citoyen: A, vers: B, type: 'partenaire' });
    c.v2(bob, 'repondreLien', { citoyen: B, de: A, accepte: true });
    c.v2(ada, 'ecrire', { citoyen: A, vers: B }, { contenus: { texte: 'SECRET : mes coordonnées de paiement.' } });
    // Depuis le huitième audit (CLES-13), une lecture privée demande déjà les deux signatures avant toute cassure ; en v2, Bob lit.
    const lireV2 = () => c.v2(bob, 'boite', { citoyen: B }).messages.length;
    c.h += 1000;
    refuse(() => c.r.traiter(envelopper(N.clesEd25519(bob), 'boite', { citoyen: B }, c.h)), 426, /double signature/);
    assert.equal(lireV2(), 1);
    // La cassure prouvée d'Ed25519 (la clé-piège d'essai dont on connaît le secret).
    const message = N.messageDomaine(N.DOMAINES.cassure, { reseau: c.reseau, algorithme: 'ed25519', par: ada.publique });
    const secret = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(N.deriverGraines(new Uint8Array(32).fill(14)).ed25519)]), format: 'der', type: 'pkcs8' });
    const signature = sign(null, message, secret).toString('base64url');
    // Une preuve qui porte un texte en plus est refusée (elle ne se retirerait jamais : une preuve reste au journal).
    assert.throws(() => c.v2(ada, 'preuveCassure', { algorithme: 'ed25519' }, { contenus: { preuve: { signature, passager: 'Un texte libre glissé dans une preuve.' } } }), (e) => e.statut === 400 && /rien d’autre/.test(e.message));
    assert.equal(c.v2(ada, 'preuveCassure', { algorithme: 'ed25519' }, { contenus: { preuve: { signature } } }).gele, 'ed25519');
    // L'attaquant n'a que la clé Ed25519 de Bob : la même lecture en v1 est refusée (avant : elle rendait le message).
    c.h += 1000;
    refuse(() => c.r.traiter(envelopper(N.clesEd25519(bob), 'boite', { citoyen: B }, c.h)), null, /Ed25519|double signature/);
    c.h += 1000;
    refuse(() => c.r.traiter(envelopper(N.clesEd25519(bob), 'moi', {}, c.h)), 401, /Ed25519/);
  } finally { c.r.fermer(); }
});

test('audit 5 — après une rotation ML-DSA, le voleur de la phrase d’origine (Ed25519 + clé de secours) n’agit plus ; la titulaire, si', () => {
  const c = fonder();
  try {
    const ada = id(5);
    const A = c.citoyen(ada, 'Ada', 'Ada');
    c.h += 2 * JOUR;
    // Ada fait tourner sa clé ML-DSA (rang 2, graine neuve) : sa phrase d'origine a fuité.
    const k = c.v2(ada, 'moi').cle;
    const neuve = N.avecClePq(ada, new Uint8Array(32).fill(0x33));
    assert.equal(c.r.traiter(N.envelopperV2(neuve, c.reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: neuve.publiquePq, rang: k.rang + 1, precedente: k.empreinte }, { maintenant: (c.h += 1000), precedente: ada })).rang, 2);
    // Le voleur n'a que l'ANCIENNE phrase : Ed25519 et la clé de secours (qui ne changent pas), et l'ancienne ML-DSA.
    const voleur = N.lirePhrase(N.phraseV2(new Uint8Array(32).fill(5)));
    refuse(() => c.r.traiter(forger(c, voleur, 'modifierProfil', { citoyen: A }, neuve.cle, { bio: 'Pris par le voleur.' }), { contenus: { bio: 'Pris par le voleur.' } }), 401, /a été remplacée/);
    const vis = id(40, 1), preuve = N.prouverPossession(vis, { reseau: c.reseau, installation: ada.publique });
    refuse(() => c.r.traiter(forger(c, voleur, 'deleguer', { cle_ed: vis.publique, cle_pq: vis.publiquePq, droits: ['transferer'], fin: c.h + 10 * JOUR }, neuve.cle, { preuve }), { contenus: { preuve } }), 401, /a été remplacée/);
    // La titulaire, avec sa nouvelle clé, agit comme avant.
    c.r.traiter(N.envelopperV2(neuve, c.reseau, 'modifierProfil', { citoyen: A }, { maintenant: (c.h += 1000), contenus: { bio: 'Toujours moi.' } }), { contenus: { bio: 'Toujours moi.' } });
  } finally { c.r.fermer(); }
});

test('audit 5 — en régime d’exception, une clé déjà demandée par une autre identité est réservée ; la victime reçoit la sienne', () => {
  const k15 = id(15);
  const c = fonder({ 'ml-dsa-65': k15.publiquePq });
  try {
    // L'attaquante est triée avant la victime : avant le correctif, sa liaison de la même clé passait la première.
    const [mallory, victime] = [20, 21, 22, 23, 24, 25].map((n) => id(n)).sort((a, b) => (a.publique < b.publique ? -1 : 1));
    c.citoyen(mallory, 'Mallory', 'Mallory');
    c.citoyen(victime, 'Victime', 'Victime');
    // La cassure prouvée de ML-DSA : le Pays entre en régime d'exception.
    const sig = N.signerHybride(k15, N.DOMAINES.cassure, { reseau: c.reseau, algorithme: 'ml-dsa-65', par: mallory.publique }).signature_pq;
    assert.equal(c.v2(mallory, 'preuveCassure', { algorithme: 'ml-dsa-65' }, { contenus: { preuve: { signature: sig } } }).regimeException, true);
    // La victime demande sa nouvelle clé K (différée de 30 jours).
    const kv = c.v2(victime, 'moi', {}, { secours: true }).cle;
    const K = N.avecClePq(victime, new Uint8Array(32).fill(0x44));
    assert.equal(c.r.traiter(N.envelopperV2(K, c.reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: K.publiquePq, rang: kv.rang + 1, precedente: kv.empreinte }, { maintenant: (c.h += 1000), precedente: victime, secours: true })).differee, true);
    // Mallory demande la MÊME clé publique, sans son secret : refusé (avant : accepté, et lié à Mallory au terme).
    const km = c.v2(mallory, 'moi', {}, { secours: true }).cle;
    refuse(() => c.r.traiter(forger(c, mallory, 'lierCle', { algorithme: 'ml-dsa-65', publique: K.publiquePq, rang: km.rang + 1, precedente: km.empreinte }, K.cle)), 409, /déjà demandée/);
    // Au terme, la victime a sa clé ; et les Archives ne se remplissent pas d'échecs répétés.
    c.h += 31 * JOUR; c.r.menage();
    for (let j = 0; j < 4; j += 1) { c.h += 3_600_000; c.r.menage(); }
    assert.equal(c.r.traiter(N.envelopperV2(K, c.reseau, 'moi', {}, { maintenant: (c.h += 1000), secours: true })).cle.empreinte, K.cle);
    const textes = c.r.traiter(N.envelopperV2(K, c.reseau, 'journal', { limite: 80 }, { maintenant: (c.h += 1000), secours: true })).journal.map((a) => a.texte);
    assert.equal(textes.filter((t) => /n’a pas pu être traité/.test(t)).length, 0);
  } finally { c.r.fermer(); }
});
