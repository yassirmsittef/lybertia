// D65 : ML-DSA-65 et ML-KEM-768 écrits en JavaScript (src/guichet/pq-logiciel.js), pour Safari, l'iPhone et Firefox, et le choix du
// moteur (src/guichet/pq-web.js). Le module est jugé par d'autres que lui : des signatures figées d'OpenSSL et de liboqs, octet par
// octet ; Node dans les deux sens ; puis une vie entière (naître, voter, payer, s'écrire) dans un Pays, sans ML-DSA dans WebCrypto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, decapsulate, encapsulate, randomBytes, sign, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { deb64url } from '../src/canonique.js';
import * as P from '../src/guichet/pq-logiciel.js';
import * as N from '../src/signature-pq.js';
import { paysTerre } from './audit7-terre-banc.js';

const u = (x) => new Uint8Array(x), eg = (a, b, quoi) => assert.equal(Buffer.from(a).toString('hex'), Buffer.from(b).toString('hex'), quoi);
const h = (a, e, i) => u(createHash(a).update(`lybertia:${e}:${i}`).digest()), sha = (...o) => { const c = createHash('sha256'); for (const x of o) c.update(x); return c.digest('hex'); };

test('Keccak : SHA3 et SHAKE, comme Node, à toutes les longueurs de bord', () => {
  for (const n of [0, 1, 71, 72, 73, 135, 136, 137, 167, 168, 169, 400]) {
    const m = u(randomBytes(n));
    eg(P.sha3_256(m), createHash('sha3-256').update(m).digest()); eg(P.sha3_512(m), createHash('sha3-512').update(m).digest());
    eg(P.shake128(500, m), createHash('shake128', { outputLength: 500 }).update(m).digest()); eg(P.shake256(500, m), createHash('shake256', { outputLength: 500 }).update(m).digest());
  }
});

test('octet par octet : les clés, les signatures et les capsules d’OpenSSL et de liboqs (graine, message et hasard imposés)', () => {
  const { cas } = JSON.parse(readFileSync(new URL('./vecteurs-pq/vecteurs.json', import.meta.url), 'utf8'));
  assert.equal(cas.length, 64); assert.ok(cas.some((c) => c.tours === 1) && cas.some((c) => c.tours > 25), 'les rejets sont couverts');
  for (const { i, tours, publique, signature, kem } of cas) {
    const g = h('sha256', 'graine', i), suivi = {}, s = P.signerMlDsa65(g, h('sha512', 'message', i).subarray(0, i % 65), i % 2 ? h('sha256', 'hasard', i) : new Uint8Array(32), { suivi });
    assert.equal(sha(P.publiqueMlDsa65(g)), publique, `clé ${i}`); assert.equal(sha(s), signature, `signature ${i}`); assert.equal(suivi.tours, tours);
    const k = P.publiqueMlKem768(h('sha512', 'kem', i)), e = P.encapsulerMlKem768(k, h('sha256', 'capsule', i));
    assert.equal(sha(k, e.capsule, e.secret), kem, `capsule ${i}`);
  }
});

test('contre Node, dans les deux sens ; tout octet changé est refusé, comme Node ; une capsule fausse rend le même secret perdu', () => {
  for (let i = 0; i < 25; i += 1) {
    const g = u(randomBytes(32)), prive = createPrivateKey({ key: Buffer.from(g), format: 'raw-seed', asymmetricKeyType: 'ml-dsa-65' }), pub = createPublicKey(prive), brut = u(pub.export({ format: 'raw-public' })), m = u(randomBytes(i * 37));
    const mienne = P.signerMlDsa65(g, m, u(randomBytes(32)));
    assert.ok(verify(null, m, pub, mienne)); assert.ok(P.verifierMlDsa65(brut, m, u(sign(null, m, prive)))); assert.ok(P.verifierMlDsa65(brut, m, mienne));
    for (const ou of [i, 48 + 97 * i, 3248 + i, 3303 + (i % 6)]) { const f = mienne.slice(); f[ou] ^= 1 << (i % 8); assert.equal(P.verifierMlDsa65(brut, m, f), false); assert.equal(verify(null, m, pub, f), false); }
    assert.equal(P.verifierMlDsa65(brut, u([...m, 0]), mienne), false); assert.equal(P.verifierMlDsa65(brut, m, mienne, { contexte: u([1]) }), false);
    const gk = u(randomBytes(64)), kp = createPrivateKey({ key: Buffer.from(gk), format: 'raw-seed', asymmetricKeyType: 'ml-kem-768' }), kq = createPublicKey(kp), kb = u(kq.export({ format: 'raw-public' }));
    const e = P.encapsulerMlKem768(kb, u(randomBytes(32))), n = encapsulate(kq);
    eg(decapsulate(kp, e.capsule), e.secret); eg(P.decapsulerMlKem768(gk, u(n.ciphertext)), n.sharedKey);
    const x = u(n.ciphertext); x[i * 43] ^= 1; eg(P.decapsulerMlKem768(gk, x), decapsulate(kp, x), 'le rejet implicite');
  }
  assert.equal(P.verifierMlDsa65(new Uint8Array(3), new Uint8Array(0), new Uint8Array(3309)), false);
  assert.throws(() => P.encapsulerMlKem768(new Uint8Array(1184).fill(255), new Uint8Array(32)), /mal formée/);
  assert.throws(() => P.signerMlDsa65(new Uint8Array(31), new Uint8Array(0), new Uint8Array(32)), /32 octets/);
});

test('le module n’importe rien et ne tire aucun hasard lui-même', () => {
  const s = readFileSync(new URL('../src/guichet/pq-logiciel.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.ok(!/\bimport\b|Math\.random|crypto\b/.test(s));
});

test('un navigateur sans ML-DSA ni ML-KEM (comme Safari) se reconnaît tout seul, et l’auto-test passe', () => {
  const code = `const p = SubtleCrypto.prototype; for (const f of ['importKey', 'generateKey']) { const v = p[f]; p[f] = function (...a) { const al = a[f === 'importKey' ? 2 : 0]; if (/^ML-/.test(al?.name ?? al)) throw new DOMException('absent', 'NotSupportedError'); return v.apply(this, a); }; }
    const W = await import(${JSON.stringify(new URL('../src/guichet/signature-pq-web.js', import.meta.url).href)}); console.log(JSON.stringify([await W.pqDisponible(), await W.moteurPq()]));`;
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', code], { encoding: 'utf8' })), [true, 'page']);
});

test('une vie entière avec le moteur de la page : naître, engager sa clé de secours, parler, payer, s’écrire en secret, revenir par sa phrase', async () => {
  const { imposerLogiciel } = await import('../src/guichet/pq-web.js'), CW = await import('../src/guichet/cles-web.js');
  const ctx = paysTerre(8), A = ctx.gens[0]; imposerLogiciel(true);
  try {
    const magasin = CW.magasinMemoire(), horloge = () => ctx.heure;
    const sante = async () => ({ reseau: ctx.reseau, cles: true, regles: 13 });
    const envoyer = async (c) => { ctx.heure += 1000; return c.enveloppe ? ctx.relais.traiter(c.enveloppe, { contenus: c.contenus }) : ctx.relais.traiter(c); };
    const T = CW.creerTrousseau({ magasin, envoyer, sante, pq: true, horloge }), { phrase, graine } = await T.nouvelle();
    const id = magasin.brut.get('identite'); assert.equal(id.privees.pq.logiciel, 'ML-DSA-65'); assert.equal(id.messages.mlKem768.privee.logiciel, 'ML-KEM-768');
    assert.equal(id.privees.pq.cle.extractable, false); assert.equal(id.privees.ed.extractable, false);
    assert.ok(!Buffer.from(id.privees.pq.chiffre).includes(Buffer.from((await (await import('../src/guichet/signature-pq-web.js')).deriverGraines(graine)).mlDsa65)), 'la graine n’est pas rangée en clair');
    assert.equal(id.publiquePq, N.identiteDepuisGraine(Buffer.from(graine)).publiquePq, 'la même clé que partout ailleurs');
    await T.appeler('inscrire', { pseudo: 'Chez Lina' });
    const { empreinte } = await T.appeler('constitution'), d = await T.appeler('demanderCitoyennete', { humain: true, nom: 'Lina', constitution: empreinte });
    ctx.v2(ctx.G, 'parrainer', { demande: d.demande }); const L = `humain:${id.publique}`;
    await T.appeler('proposerLien', { citoyen: L, vers: ctx.HG, type: 'ami' }); ctx.v2(ctx.G, 'repondreLien', { citoyen: ctx.HG, de: L, accepte: true });
    // Son ami utilise l'algorithme du navigateur : les deux moteurs se comprennent, dans les deux sens.
    const C = await import('../src/guichet/chiffre-web.js'); imposerLogiciel(false);
    const M = C.creerMessagerie({ appeler: async (a, { texte, ...c }) => ctx.v2(ctx.G, a, c, texte === undefined ? {} : { contenus: { texte } }), cles: await C.clesMessages(Buffer.from(ctx.G.graine, 'base64url')), signer: async (x, o) => N.signerEd25519(ctx.G, x, o), installation: ctx.G.publique, reseau: async () => ctx.reseau, maintenant: horloge });
    await M.publier(ctx.HG); imposerLogiciel(true);
    assert.equal((await T.appeler('ecrire', { citoyen: L, vers: ctx.HG, texte: 'Depuis mon téléphone' })).chiffre, true);
    imposerLogiciel(false); assert.equal((await M.boite({ citoyen: ctx.HG, avec: L })).messages.at(-1).texte, 'Depuis mon téléphone');
    assert.equal((await M.ecrire({ citoyen: ctx.HG, vers: L, texte: 'Bien reçu' })).chiffre, true); imposerLogiciel(true);
    assert.equal((await T.appeler('boite', { citoyen: L, avec: ctx.HG })).messages.at(-1).texte, 'Bien reçu');
    // Revenir sur un autre appareil, avec la phrase.
    const T2 = CW.creerTrousseau({ magasin: CW.magasinMemoire(), envoyer, sante, pq: true, horloge }); assert.equal((await T2.depuisPhrase(phrase)).cle, id.cle);
    assert.equal((await T2.appeler('boite', { citoyen: L, avec: ctx.HG })).messages.length, 2);
    assert.equal(ctx.miroir().empreinte().racine, ctx.relais.empreinte().racine, 'un miroir revérifie chaque signature');
    assert.ok(A && deb64url(id.publiquePq).length === 1952);
  } finally { imposerLogiciel(false); }
});

test('Safari rend vide une clé X25519 rangée : on s’en aperçoit, on l’enferme, et les messages se lisent ; un navigateur qui ne garde rien le dit', async () => {
  const CW = await import('../src/guichet/cles-web.js'), C = await import('../src/guichet/chiffre-web.js'), T0 = 1_900_000_000_000;
  const porteX = (v) => v instanceof CryptoKey ? v.algorithm.name === 'X25519' : Boolean(v && typeof v === 'object' && !(v instanceof Uint8Array) && Object.values(v).some(porteX));
  const safari = () => { const m = CW.magasinMemoire(), { lire } = m; return { ...m, lire: async (c) => { const v = await lire(c); return porteX(v) ? null : v; } }; };
  const outils = { envoyer: async () => ({}), sante: async () => ({ reseau: 'essai-AAAAAAAAAAAAAAAAAAAAAA', cles: true, regles: 13 }), pq: true };
  const m = safari(), { graine } = await CW.creerTrousseau({ magasin: m, ...outils }).nouvelle(), id = await CW.creerTrousseau({ magasin: m, ...outils }).charger();
  assert.equal(id.messages.x25519.privee.logiciel, 'X25519'); assert.equal(id.messages.x25519.publique, (await C.clesMessages(graine)).x25519.publique);
  const reseau = 'essai-AAAAAAAAAAAAAAAAAAAAAA', de = N.nouvelleIdentite(), signer = async (d, o) => N.signerEd25519(de, d, o), fiche = { installation: id.publique, x25519: id.messages.x25519.publique, mlKem768: id.messages.mlKem768.publique };
  const x = await C.chiffrerPour({ texte: 'Lu dans Safari', de: `${de.publique}:moi`, vers: `humain:${id.publique}`, reseau, signer, fiches: [fiche], le: T0 });
  assert.equal((await C.lireMessage(x, { de: `${de.publique}:moi`, vers: `humain:${id.publique}`, reseau, cles: id.messages, installation: id.publique })).texte, 'Lu dans Safari');
  const perdu = CW.magasinMemoire(), T = CW.creerTrousseau({ magasin: { ...perdu, lire: async () => null }, ...outils });
  await assert.rejects(T.nouvelle(), (e) => e.message === CW.TEXTE_NON_GARDEE && e.statut === 507); assert.equal(T.identite(), null); assert.equal(perdu.brut.has('identite'), false);
});
