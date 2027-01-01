// Les clés post-quantiques (chantier C) : src/signature-pq.js (Node) et src/guichet/signature-pq-web.js (WebCrypto) doivent
// donner les mêmes octets. Le module web tourne ici sur la WebCrypto de Node (ML-DSA y est marqué expérimental), avec un
// crypto.subtle.digest qui refuse SHA3, comme Chromium. Aucun réseau, aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { b64url, deb64url } from '../src/canonique.js';
import { clesDepuisPhrase, envelopper, nouvellesCles, ouvrirEnveloppe, phraseDeSecours } from '../src/signature.js';

// Comme Chromium : pas de SHA3 dans WebCrypto. Si le module web en demandait, ses tests échoueraient.
const digest = crypto.subtle.digest.bind(crypto.subtle);
crypto.subtle.digest = (algo, donnees) => {
  if (/sha3/i.test(typeof algo === 'string' ? algo : algo?.name)) return Promise.reject(new DOMException('SHA3 absent', 'NotSupportedError'));
  return digest(algo, donnees);
};
const N = await import('../src/signature-pq.js');
const W = await import('../src/guichet/signature-pq-web.js');

const heure = Date.parse('2026-12-05T10:00:00Z');
const reseauA = N.identifiantReseau('essai', 'a'.repeat(64)), reseauB = N.identifiantReseau('essai', 'b'.repeat(64));
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const refuseW = (p, statut, motif) => assert.rejects(p, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const sha256hex = (o) => createHash('sha256').update(o).digest('hex');
const retourne = (b64, i = 0) => { const o = deb64url(b64); o[i] ^= 1; return b64url(o); };

test('vecteurs figés (graine 0x07) et auto-tests, côté Node comme côté web', async () => {
  assert.equal(N.autoTestPq(), true);
  assert.equal(await W.autoTestPq(), true);
  assert.equal(await W.pqDisponible(), true);
  assert.deepEqual(W.VECTEURS, N.VECTEURS);
  const g = Buffer.alloc(32, 7), dn = N.deriverGraines(g), dw = await W.deriverGraines(g);
  assert.equal(Buffer.from(dn.ed25519).toString('hex').slice(0, 8), 'e35de9a5');   // les préfixes écrits dans la spécification
  assert.equal(Buffer.from(dn.mlDsa65).toString('hex').slice(0, 8), 'dcd82b00');
  for (const k of ['ed25519', 'mlDsa65', 'mlKem768']) assert.deepEqual(dw[k], dn[k]);
  assert.notDeepEqual(dn.mlKem768, dn.mlDsa65);
  const id = N.identiteDepuisGraine(g);
  assert.equal(sha256hex(deb64url(id.publiquePq)).slice(0, 8), 'a5fdd50b');
  // Le vecteur v1 : l'identité v1 de graine 0x07 (17 mots) reçoit la clé ML-DSA « 5ff3efab… ».
  const v1 = clesDepuisPhrase(phraseDeSecours({ privee: b64url(Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), g])) }));
  assert.equal(sha256hex(deb64url(N.identiteV1(v1).publiquePq)).slice(0, 8), '5ff3efab');
  assert.equal((await W.identiteV1(v1)).publiquePq, N.identiteV1(v1).publiquePq);
});

test('même graine → mêmes clés publiques dans Node et dans le navigateur (v2 et v1)', async () => {
  for (let i = 0; i < 4; i++) {
    const g = randomBytes(32), n = N.identiteDepuisGraine(g), w = await W.identiteDepuisGraine(g);
    assert.equal(w.publique, n.publique);
    assert.equal(w.publiquePq, n.publiquePq);
    assert.equal(w.cle, n.cle);
    assert.equal(deb64url(n.publiquePq).length, 1952);
    assert.equal(n.cle.length, 86);
    assert.equal(w.privees.ed.extractable, false);
    assert.equal(w.privees.pq.extractable, false);
  }
  const v1 = nouvellesCles(), n1 = N.identiteV1(v1), w1 = await W.identiteV1(v1);
  assert.equal(n1.publique, v1.publique);
  assert.equal(w1.publiquePq, n1.publiquePq);
  assert.notEqual(n1.publiquePq, N.identiteDepuisGraine(deb64url(v1.privee).subarray(16)).publiquePq);   // v1 et v2 : étiquettes distinctes
  refuse(() => N.identiteV1({ ...v1, publique: nouvellesCles().publique }), 400, /incohérente/);
});

test('une identité rangée en JSON puis relue signe encore ; retouchée, elle est refusée', () => {
  const id = N.nouvelleIdentite(), relue = JSON.parse(JSON.stringify(id));
  assert.deepEqual(Object.keys(relue).sort(), ['cle', 'graine', 'publique', 'publiquePq', 'reglage', 'version']);
  const e = N.envelopperV2(relue, reseauA, 'moi', {}, { maintenant: heure });
  assert.ok(N.ouvrirEnveloppeV2(e, { reseau: reseauA, publiquePq: id.publiquePq, maintenant: heure }));
  refuse(() => N.envelopperV2({ ...relue, publiquePq: N.nouvelleIdentite().publiquePq }, reseauA, 'moi', {}), 400, /incohérente/);
});

test('phrase de secours v2 : 18 mots, aller-retour, faute de copie détectée, v1 toujours lue', async () => {
  const g = randomBytes(32), phrase = N.phraseV2(g);
  assert.equal(phrase.split(' ').length, 18);
  assert.equal(await W.phraseV2(g), phrase);
  assert.match(phrase, /^bamab /);
  const n = N.lirePhrase(phrase), w = await W.lirePhrase(phrase);
  assert.equal(n.graine, b64url(g));
  assert.equal(w.publique, n.publique);
  assert.equal(w.cle, n.cle);
  assert.equal(N.lirePhrase(`  ${phrase.toUpperCase().replace(/ /g, ', ')}\n`).cle, n.cle);   // majuscules et ponctuation tolérées, comme en v1
  // Une faute de copie, n'importe où, est vue.
  const mots = phrase.split(' ');
  for (const i of [0, 5, 16, 17]) {
    const faux = [...mots]; faux[i] = faux[i] === 'bisal' ? 'bisam' : 'bisal';
    refuse(() => N.lirePhrase(faux.join(' ')), 400, /mal copié|version inconnue/);
    await refuseW(W.lirePhrase(faux.join(' ')), 400, /mal copié|version inconnue/);
  }
  refuse(() => N.lirePhrase(mots.slice(0, 16).join(' ')), 400, /17 ou 18 mots \(reçu : 16\)/);
  refuse(() => N.lirePhrase(`${phrase} bisal`), 400, /reçu : 19/);
  refuse(() => N.lirePhrase(phrase.replace(/^bamab/, 'bamax')), 400, /n’est pas un mot/);
  // La v1 (17 mots) est toujours lue, par la lecture d'origine, et reçoit sa clé ML-DSA.
  const v1 = nouvellesCles(), p1 = phraseDeSecours(v1);
  const l1 = N.lirePhrase(p1), lw1 = await W.lirePhrase(p1);
  assert.equal(l1.version, 1);
  assert.equal(l1.publique, v1.publique);
  assert.equal(lw1.publiquePq, l1.publiquePq);
  assert.throws(() => N.lirePhrase(p1.replace(/\w+$/, (m) => (m === 'bisal' ? 'bisam' : 'bisal'))), /mal copié/);
});

test('phrase v2 : les réglages (identité, visite, nœud) ne se mélangent pas ; version inconnue refusée', async () => {
  const g = randomBytes(32), noeud = N.phraseV2(g, 2), visite = N.phraseV2(g, 1);
  assert.notEqual(noeud.split(' ')[0], visite.split(' ')[0]);
  refuse(() => N.lirePhrase(noeud), 400, /graine de nœud : elle ne sert pas ici/);
  await refuseW(W.lirePhrase(noeud), 400, /graine de nœud/);
  assert.equal(N.lirePhrase(noeud, { reglages: [2] }).reglage, 2);
  refuse(() => N.lirePhrase(N.phraseV2(g), { reglages: [2] }), 400, /identité/);
  refuse(() => N.lirePhrase(phraseDeSecours(nouvellesCles()), { reglages: [2] }), 400, /identité/);
  // Une en-tête de version 3, avec un contrôle juste : refusée quand même.
  const CONS = 'bdfghjklmnprstvz', VOY = 'aiou';
  const mot = (n) => CONS[(n >> 12) & 15] + VOY[(n >> 10) & 3] + CONS[(n >> 6) & 15] + VOY[(n >> 4) & 3] + CONS[n & 15];
  const h = createHash('sha256').update(Buffer.concat([Buffer.from('pays:phrase:v2'), Buffer.from([3, 0]), g])).digest();
  const v3 = [mot(0x0300), ...N.phraseV2(g).split(' ').slice(1, 17), mot(h.readUInt16BE(0))].join(' ');
  refuse(() => N.lirePhrase(v3), 400, /version inconnue/);
});

test('enveloppe v2 : signée par le module web, vérifiée par Node, et l’inverse', async () => {
  const g = randomBytes(32), n = N.identiteDepuisGraine(g), w = await W.identiteDepuisGraine(g);
  const ew = await W.envelopperV2(w, reseauA, 'poster', { salon: 3, texte: 'Bonjour à tous 👋' }, { maintenant: heure });
  assert.deepEqual(Object.keys(ew).sort(), ['action', 'cle', 'corps', 'delegation', 'installation', 'le', 'nonce', 'reseau', 'signature', 'signature_pq', 'v'].sort());
  assert.equal(ew.installation, n.publique);
  const lue = N.ouvrirEnveloppeV2(ew, { reseau: reseauA, publiquePq: n.publiquePq, maintenant: heure });
  assert.equal(lue.contenu.corps.texte, 'Bonjour à tous 👋');
  assert.equal(lue.txid.length, 86);
  // Le texte JSON tel qu'il arrive sur le réseau passe aussi.
  assert.equal(N.ouvrirEnveloppeV2(JSON.stringify(ew), { reseau: reseauA, publiquePq: n.publiquePq, maintenant: heure }).txid, lue.txid);
  const en = N.envelopperV2(n, reseauA, 'voter', { proposition: 7, choix: 'pour' }, { maintenant: heure });
  const luew = await W.ouvrirEnveloppeV2(en, { reseau: reseauA, publiquePq: w.publiquePq, maintenant: heure });
  assert.equal(luew.txid, N.lireEnveloppeV2(en, { reseau: reseauA, maintenant: heure }).txid);   // même txid des deux côtés
  // Le txid ne dépend pas des signatures (ML-DSA tire au hasard) : deux signatures du même contenu, un seul txid.
  assert.equal(N.lireEnveloppeV2({ ...en, ...N.signerHybride(n, N.DOMAINES.enveloppe, (({ signature, signature_pq, ...c }) => c)(en)) }, { reseau: reseauA, maintenant: heure }).txid, luew.txid);
});

test('les deux signatures sont obligatoires : une seule fausse ou absente, et tout est refusé', async () => {
  const n = N.nouvelleIdentite(), w = await W.identiteDepuisGraine(deb64url(n.graine));
  const e = N.envelopperV2(n, reseauA, 'transferer', { vers: 'x', grains: 5 }, { maintenant: heure });
  const ouvrir = (x, pq = n.publiquePq) => N.ouvrirEnveloppeV2(x, { reseau: reseauA, publiquePq: pq, maintenant: heure });
  const ouvrirW = (x, pq = n.publiquePq) => W.ouvrirEnveloppeV2(x, { reseau: reseauA, publiquePq: pq, maintenant: heure });
  for (const i of [0, 40, 63]) refuse(() => ouvrir({ ...e, signature: retourne(e.signature, i) }), 401, /Signature refusée/);
  for (const i of [0, 1000, 3308]) refuse(() => ouvrir({ ...e, signature_pq: retourne(e.signature_pq, i) }), 401, /post-quantique refusée/);
  await refuseW(ouvrirW({ ...e, signature: retourne(e.signature) }), 401, /Signature refusée/);
  await refuseW(ouvrirW({ ...e, signature_pq: retourne(e.signature_pq) }), 401, /post-quantique refusée/);
  const { signature_pq, ...sansPq } = e, { signature, ...sansEd } = e;
  refuse(() => ouvrir(sansPq), 401, /Il manque la signature post-quantique/);
  refuse(() => ouvrir(sansEd), 401, /mal formée \(signature\)/);
  await refuseW(ouvrirW(sansPq), 401, /Il manque la signature post-quantique/);
  // Une vraie signature ML-DSA, mais d'un autre message : refusée.
  const autre = N.envelopperV2(n, reseauA, 'transferer', { vers: 'x', grains: 500 }, { maintenant: heure });
  refuse(() => ouvrir({ ...e, signature_pq: autre.signature_pq }), 401, /post-quantique refusée/);
  refuse(() => ouvrir({ ...e, signature: autre.signature }), 401, /Signature refusée/);
  // Le corps changé après coup : les deux tombent.
  refuse(() => ouvrir({ ...e, corps: { vers: 'x', grains: 500 } }), 401, /Signature refusée/);
  // Une autre clé ML-DSA que celle de l'enveloppe, ou une enveloppe qui annonce une autre clé.
  const m = N.nouvelleIdentite();
  refuse(() => ouvrir(e, m.publiquePq), 401, /ne correspond pas/);
  refuse(() => ouvrir({ ...e, cle: m.cle }, m.publiquePq), 401, /Signature refusée/);
  refuse(() => N.ouvrirEnveloppeV2(e, { reseau: reseauA, maintenant: heure }), 401, /inconnue/);   // aucune clé ML-DSA dans l'état
  await refuseW(W.ouvrirEnveloppeV2(e, { reseau: reseauA, maintenant: heure }), 401, /inconnue/);
  // Chloé signe avec ses deux clés en se faisant passer pour Alice : la clé Ed25519 attendue est celle de l'installation.
  const faux = N.envelopperV2(m, reseauA, 'transferer', { vers: 'x', grains: 5 }, { maintenant: heure });
  refuse(() => ouvrir({ ...faux, installation: n.publique }, m.publiquePq), 401, /Signature refusée/);
  assert.ok(await ouvrirW(e));
  void w;
});

test('séparation des domaines : un autre réseau, un autre type d’objet, une autre version', async () => {
  const n = N.nouvelleIdentite(), w = await W.identiteDepuisGraine(deb64url(n.graine));
  const e = N.envelopperV2(n, reseauA, 'voter', { proposition: 1 }, { maintenant: heure });
  refuse(() => N.ouvrirEnveloppeV2(e, { reseau: reseauB, publiquePq: n.publiquePq, maintenant: heure }), 401, /autre réseau/);
  refuse(() => N.ouvrirEnveloppeV2({ ...e, reseau: reseauB }, { reseau: reseauB, publiquePq: n.publiquePq, maintenant: heure }), 401, /Signature refusée/);
  await refuseW(W.ouvrirEnveloppeV2(await W.envelopperV2(w, reseauB, 'voter', {}, { maintenant: heure }), { reseau: reseauA, publiquePq: n.publiquePq, maintenant: heure }), 401, /autre réseau/);
  // La même signature hybride ne vaut que pour son domaine.
  const vote = { proposition: 1, choix: 'pour' }, s = N.signerHybride(n, N.DOMAINES.vote, vote);
  assert.equal(N.verifierHybride(n, N.DOMAINES.vote, vote, s), true);
  assert.equal(await W.verifierHybride(n, W.DOMAINES.vote, vote, s), true);
  assert.equal(N.verifierHybride(n, N.DOMAINES.bloc, vote, s), false);
  assert.equal(N.verifierHybride(n, N.DOMAINES.vote, vote, { ...s, signature_pq: retourne(s.signature_pq) }), false);
  assert.equal(N.verifierHybride(n, N.DOMAINES.vote, vote, { signature: s.signature }), false);
  const sw = await W.signerHybride(w, W.DOMAINES.liaison, vote);
  assert.equal(N.verifierHybride(n, N.DOMAINES.liaison, vote, sw), true);
  assert.equal(N.verifierHybride(n, N.DOMAINES.noeud, vote, sw), false);
  refuse(() => N.messageDomaine('pays:autre:v1', vote), 400, /Domaine de signature inconnu/);
  // v1 et v2 ne se confondent jamais.
  const v1 = nouvellesCles(), e1 = envelopper(v1, 'moi', {}, heure);
  refuse(() => N.ouvrirEnveloppeV2(e1, { reseau: reseauA, publiquePq: n.publiquePq, maintenant: heure }), 400, /Champ inconnu|v2 attendue/);
  const i1 = N.identiteV1(v1), e2 = N.envelopperV2(i1, reseauA, 'moi', {}, { maintenant: heure });
  assert.throws(() => ouvrirEnveloppe(e2, heure), /Signature refusée/);
  assert.throws(() => ouvrirEnveloppe({ ...e1, signature: e2.signature }, heure), /Signature refusée/);
  assert.ok(N.ouvrirEnveloppeV2(e2, { reseau: reseauA, publiquePq: i1.publiquePq, maintenant: heure }));   // une identité v1 signe en v2 (lierCle)
});

test('textes interdits dans ce qui est signé : refusés à la signature comme à la lecture', async () => {
  const n = N.nouvelleIdentite(), w = await W.identiteDepuisGraine(deb64url(n.graine));
  for (const t of ['a\nb', 'a\tb', 'a\u0000b', 'a\u0085b', 'a‮b', 'a⁧b', 'a​b', '﻿a']) {
    refuse(() => N.envelopperV2(n, reseauA, 'poster', { texte: t }, { maintenant: heure }), 400, /interdit/);
    await refuseW(W.envelopperV2(w, reseauA, 'poster', { texte: t }, { maintenant: heure }), 400, /interdit/);
    // Décision du créateur : dans un contenu détaché (texte libre), le retour à la ligne U+000A est permis ; le reste, non.
    if (t === 'a\nb') assert.equal(N.verifierContenus(N.envelopperV2(n, reseauA, 'poster', {}, { maintenant: heure, contenus: { texte: t } }).contenus, { texte: t }), true);
    else refuse(() => N.envelopperV2(n, reseauA, 'poster', {}, { maintenant: heure, contenus: { texte: t } }), 400, /interdit/);
    // Une enveloppe fabriquée à la main avec ce texte : refusée avant toute vérification de signature.
    const e = N.envelopperV2(n, reseauA, 'poster', { texte: 'ok' }, { maintenant: heure });
    refuse(() => N.ouvrirEnveloppeV2({ ...e, corps: { texte: t } }, { reseau: reseauA, publiquePq: n.publiquePq, maintenant: heure }), 400, /interdit/);
  }
  refuse(() => N.envelopperV2(n, reseauA, 'poster', { texte: '\ud800' }, { maintenant: heure }), 400, /mal formé/);
  refuse(() => N.envelopperV2(n, reseauA, 'poster', { prix: 1.5 }, { maintenant: heure }), 400, /entiers sûrs/);
});

test('enveloppe stricte : clés exactes, tailles, fraîcheur', () => {
  const n = N.nouvelleIdentite(), e = N.envelopperV2(n, reseauA, 'moi', {}, { maintenant: heure });
  const ouvrir = (x, maintenant = heure) => N.ouvrirEnveloppeV2(x, { reseau: reseauA, publiquePq: n.publiquePq, maintenant });
  refuse(() => ouvrir({ ...e, intrus: 1 }), 400, /Champ inconnu « intrus »/);
  refuse(() => ouvrir({ ...e, v: 1 }), 400, /v2 attendue/);
  refuse(() => ouvrir({ ...e, delegation: undefined }), 400, /delegation/);
  refuse(() => ouvrir({ ...e, delegation: 0 }), 400, /delegation/);
  refuse(() => ouvrir({ ...e, le: heure + 0.5 }), 400, /le/);
  refuse(() => ouvrir({ ...e, corps: [] }), 400, /corps/);
  refuse(() => ouvrir({ ...e, contenus: {} }), 400, /contenus/);
  refuse(() => ouvrir({ ...e, nonce: 'court' }), 400, /nonce/);
  refuse(() => ouvrir({ ...e, reseau: 'essai' }), 400, /réseau/);
  refuse(() => ouvrir({ ...e, action: '__proto__' }), 400, /Action/);
  refuse(() => ouvrir(JSON.stringify(e).replace('{', '{"__proto__":{},')), 400, /Champ inconnu « __proto__ »/);
  refuse(() => ouvrir('{pas du json'), 400, /illisible/);
  refuse(() => ouvrir(null), 400, /illisible/);
  refuse(() => ouvrir(e, heure + 6 * 60_000), 401, /périmée/);
  assert.ok(ouvrir(e, heure + 4 * 60_000));
  refuse(() => N.envelopperV2(n, reseauA, 'poster', { texte: 'x'.repeat(4100) }, { maintenant: heure }), 413, /contenus détachés/);
  refuse(() => ouvrir({ ...e, corps: { texte: 'x'.repeat(13_000) } }), 413, /12288/);
  refuse(() => ouvrir({ ...e, corps: { texte: 'x'.repeat(4100) } }), 413, /4096/);
});

test('contenus détachés : l’enveloppe signe leur empreinte ; Node et web d’accord', async () => {
  const n = N.nouvelleIdentite(), w = await W.identiteDepuisGraine(deb64url(n.graine));
  const contenus = { texte: 'Un long discours sur la place.', plan: { murs: [[0, 0], [10, 0]], hauteur: 30 } };
  assert.equal(await W.empreinteContenu(contenus.plan), N.empreinteContenu(contenus.plan));
  assert.equal(N.empreinteContenu({ b: 1, a: 2 }), N.empreinteContenu({ a: 2, b: 1 }));
  const ew = await W.envelopperV2(w, reseauA, 'batir', { parcelle: 4 }, { maintenant: heure, contenus });
  const lue = N.ouvrirEnveloppeV2(ew, { reseau: reseauA, publiquePq: n.publiquePq, maintenant: heure });
  assert.deepEqual(Object.keys(lue.contenu.contenus).sort(), ['plan', 'texte']);
  assert.equal(N.verifierContenus(lue.contenu.contenus, contenus), true);
  assert.equal(await W.verifierContenus(lue.contenu.contenus, contenus), true);
  refuse(() => N.verifierContenus(lue.contenu.contenus, { ...contenus, texte: 'Un autre discours.' }), 401, /ne correspond pas/);
  refuse(() => N.verifierContenus(lue.contenu.contenus, { texte: contenus.texte }), 400, /Il manque le contenu « plan »/);
  refuse(() => N.verifierContenus(lue.contenu.contenus, { ...contenus, cache: 'x' }), 400, /non annoncé/);
  refuse(() => N.ouvrirEnveloppeV2({ ...ew, contenus: { ...ew.contenus, texte: N.empreinteContenu('autre') } }, { reseau: reseauA, publiquePq: n.publiquePq, maintenant: heure }), 401, /Signature refusée/);
  refuse(() => N.empreintesContenus({ 'Mauvais-Nom': 'x' }), 400, /Nom de contenu/);
  // Sans contenus, la clé est absente (pas vide) : une seule écriture possible.
  assert.equal('contenus' in N.envelopperV2(n, reseauA, 'moi', {}, { contenus: {}, maintenant: heure }), false);
});

test('délégation : la clé déléguée signe au nom de son titulaire', async () => {
  const titulaire = N.nouvelleIdentite(), visite = N.lirePhrase(N.phraseV2(randomBytes(32), 1), { reglages: [1] });
  const e = N.envelopperV2(visite, reseauA, 'poster', { texte: 'par ma clé de visite' }, { maintenant: heure, delegation: 12, installation: titulaire.publique });
  assert.equal(e.installation, titulaire.publique);
  assert.equal(e.cle, visite.cle);
  assert.ok(N.ouvrirEnveloppeV2(e, { reseau: reseauA, publiquePq: visite.publiquePq, publiqueEd: visite.publique, maintenant: heure }));
  refuse(() => N.ouvrirEnveloppeV2(e, { reseau: reseauA, publiquePq: visite.publiquePq, maintenant: heure }), 401, /Signature refusée/);
  refuse(() => N.envelopperV2(visite, reseauA, 'poster', {}, { delegation: 12 }), 400, /titulaire/);
});

test('Ed25519 strict : points de petit ordre, encodage non canonique et S ≥ ℓ refusés', async () => {
  const P = 2n ** 255n - 19n, L = 2n ** 252n + 27742317777372353535851937790883648493n;
  const le32 = (n) => { const o = new Uint8Array(32); for (let i = 0; i < 32; i++) { o[i] = Number(n & 255n); n >>= 8n; } return o; };
  const versN = (o) => { let n = 0n; for (let i = 31; i >= 0; i--) n = (n << 8n) | BigInt(o[i]); return n; };
  // La liste noire de libsodium (ed25519_ref10.c, ge25519_has_small_order), figée ici.
  const libsodium = ['0000000000000000000000000000000000000000000000000000000000000000', '0100000000000000000000000000000000000000000000000000000000000000',
    '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05', 'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a',
    'ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f', 'edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
    'eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f'];
  assert.deepEqual(W.PETIT_ORDRE, N.PETIT_ORDRE);
  for (const h of libsodium) {
    const o = Uint8Array.from(Buffer.from(h, 'hex'));
    assert.equal(N.pointStrict(o), false, h);
    const signe = o.slice(); signe[31] |= 0x80;   // bit de signe mis : toujours refusé
    assert.equal(N.pointStrict(signe), false, h);
    assert.equal(N.clePubliqueStricte(b64url(o)), false);
    assert.equal(await W.clePubliqueStricte(b64url(o)), false);
  }
  assert.equal(N.PETIT_ORDRE.length, 5);
  for (const y of N.PETIT_ORDRE) assert.ok(libsodium.some((h) => versN(Buffer.from(h, 'hex')) === y));
  assert.equal(N.clePubliqueStricte(N.VECTEURS.refuseeEd25519), false);   // l'exemple de la spécification
  assert.equal(N.pointStrict(le32(P + 5n)), false);   // y ≥ p : encodage non canonique
  // Une vraie signature passe ; la même avec S + ℓ (mathématiquement équivalente) est refusée.
  const id = N.nouvelleIdentite(), m = N.messageDomaine(N.DOMAINES.vote, { a: 1 }), s = N.signerHybride(id, N.DOMAINES.vote, { a: 1 });
  assert.equal(N.verifierEd25519Strict(id.publique, m, s.signature), true);
  assert.equal(await W.verifierEd25519Strict(id.publique, m, s.signature), true);
  const sig = deb64url(s.signature), S = versN(sig.subarray(32));
  const malleable = new Uint8Array([...sig.subarray(0, 32), ...le32(S + L)]);
  if (S + L < 2n ** 256n) {
    assert.equal(N.signatureEd25519Stricte(malleable), false);
    assert.equal(N.verifierEd25519Strict(id.publique, m, b64url(malleable)), false);
    assert.equal(await W.verifierEd25519Strict(id.publique, m, b64url(malleable)), false);
  }
  // R de petit ordre : refusé avant même la vérification.
  assert.equal(N.signatureEd25519Stricte(new Uint8Array([...Buffer.from(libsodium[2], 'hex'), ...sig.subarray(32)])), false);
  assert.equal(N.clePubliqueStricte(id.publique), true);
  assert.equal(await W.clePubliqueStricte(id.publique), true);
});

test('empreintes de clé, adresses et identifiant de réseau : mêmes octets des deux côtés', async () => {
  const id = N.nouvelleIdentite();
  assert.equal(await W.empreinteCle('ml-dsa-65', id.publiquePq), id.cle);
  assert.equal(await W.empreinteCle('ed25519', id.publique), N.empreinteCle('ed25519', id.publique));
  assert.notEqual(N.empreinteCle('ed25519', id.publique), id.cle);
  refuse(() => N.empreinteCle('ed25519', id.publiquePq), 400, /32 octets/);
  refuse(() => N.empreinteCle('rsa', id.publique), 400, /inconnu/);
  assert.match(N.empreinteCourte(id.cle), /^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$/);
  assert.equal(W.empreinteCourte(id.cle), N.empreinteCourte(id.cle));

  assert.match(reseauA, /^essai-[A-Za-z0-9_-]{22}$/);
  assert.notEqual(reseauA, reseauB);
  assert.equal(await W.identifiantReseau('essai', 'a'.repeat(64)), reseauA);
  refuse(() => N.identifiantReseau('Essai', 'a'.repeat(64)), 400, /Nom court/);
  const reprise = N.identifiantReprise({ ancien: reseauA, hauteur: 1234, dernierBloc: new Uint8Array(64).fill(1), validateurs: new Uint8Array(64).fill(2) });
  assert.match(reprise, /^essai-/);
  assert.notEqual(reprise, reseauA);
  assert.notEqual(reprise, N.identifiantReprise({ ancien: reseauA, hauteur: 1235, dernierBloc: new Uint8Array(64).fill(1), validateurs: new Uint8Array(64).fill(2) }));

  const a = N.adresse({ reseau: reseauA, titulaire: id.publique, empreinte: id.cle });
  assert.match(a, /^essai1[a-z2-7]{58}$/);
  assert.equal(await W.adresse({ reseau: reseauA, titulaire: id.publique, empreinte: id.cle }), a);
  assert.equal(N.lireAdresse(a, reseauA), a);
  assert.equal(await W.lireAdresse(a, reseauA), a);
  assert.notEqual(N.adresse({ reseau: reseauB, titulaire: id.publique, empreinte: id.cle }), a);   // une adresse par réseau
  assert.notEqual(N.adresse({ reseau: reseauA, titulaire: 'entreprise:3', empreinte: id.cle }), a);
  for (let i = 6; i < a.length; i += 9) {
    const faux = a.slice(0, i) + (a[i] === 'a' ? 'b' : 'a') + a.slice(i + 1);
    refuse(() => N.lireAdresse(faux, reseauA), 400, /Adresse mal copiée : vérifiez-la lettre par lettre/);
  }
  refuse(() => N.lireAdresse(a.toUpperCase(), reseauA), 400, /mal copiée/);
  refuse(() => N.lireAdresse(a.slice(0, -1), reseauA), 400, /mal copiée/);
  await refuseW(W.lireAdresse(a.slice(0, -1), reseauA), 400, /mal copiée/);
  const tresor = N.adresseTresor(reseauA);
  assert.equal(await W.adresseTresor(reseauA), tresor);
  assert.equal(N.lireAdresse(tresor, reseauA), tresor);
  assert.match(N.adresse({ reseau: N.identifiantReseau('pays', 'a'.repeat(64)), titulaire: 'tresor', empreinte: N.EMPREINTE_TRESOR }), /^pays1/);
  refuse(() => N.adresse({ reseau: reseauA, titulaire: 'a\u0000b', empreinte: id.cle }), 400, /interdit/);

  const v1 = nouvellesCles(), graineV1 = deb64url(v1.privee).subarray(16);
  assert.equal(await W.engagementReprise(v1.publique, graineV1, id.cle), N.engagementReprise(v1.publique, graineV1, id.cle));
  assert.notEqual(N.engagementReprise(v1.publique, graineV1, id.cle), N.engagementReprise(v1.publique, graineV1, N.nouvelleIdentite().cle));
});

test('le module web n’utilise jamais SHA3 (comme Chromium) ; avec un navigateur qui a ML-DSA, c’est lui qui signe', async () => {
  await assert.rejects(crypto.subtle.digest('SHA3-256', new Uint8Array(1)), /SHA3/);
  assert.equal(await W.pqDisponible(), true);
  assert.equal(await W.moteurPq(), 'navigateur');
});
