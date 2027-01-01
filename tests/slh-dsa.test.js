// La clé publique SLH-DSA-SHA2-192s calculée en JavaScript pur (src/slh-dsa.js), contrôlée contre OpenSSL. Aucun hasard :
// des vecteurs figés tirés une fois d'OpenSSL, des graines fixes, et SHA-2 comparé à node:crypto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { SLH_DSA_SHA2_192S, priveeSlhDsa, publiqueSlhDsa, sha256, sha512 } from '../src/slh-dsa.js';

const hex = (o) => Buffer.from(o).toString('hex');
const deHex = (h) => new Uint8Array(Buffer.from(h, 'hex'));

// Deux clés privées « raw-private » (SK.seed ‖ SK.prf ‖ PK.seed ‖ PK.root, 96 octets), tirées une fois par
// generateKeyPairSync('slh-dsa-sha2-192s') d'OpenSSL 3.5.7 (Node 24.18.0), puis figées ici.
const VECTEURS = [
  '9871dff54f889be2bde3ebfd4ee5b20e35e53373fb2f02e503245a96b05c3ee238465532743922fcde23555afade1a5a12f548a5542a20cbdd845c25883b234c6768ad8270cb73917bafb24b7398f82cfd7da251966043a7ce9adeaf59c6963c',
  'a834d9ad1e5f8a9e60613a361e4541f4d52ee55a349276f22ef82849eab61d18e6725c867d81a94050b81233e630e09550f20529624f301c220522ddea1f0577c5a312b11b13ef68304ce51ce27232378f2c05f44d8a8927ebef46ef8098fdb8',
];

test('module pur : aucun import, il tourne aussi dans le navigateur', () => {
  // Le code seul, sans ses commentaires (l'en-tête parle de node:crypto pour dire pourquoi on s'en passe).
  const source = readFileSync(new URL('../src/slh-dsa.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(source, /^\s*import\b|\bimport\s*\(/m);
  assert.doesNotMatch(source, /node:|Buffer\.|require\(/);
  assert.deepEqual({ ...SLH_DSA_SHA2_192S }, { nom: 'slh-dsa-sha2-192s', n: 24, publique: 48, privee: 96, signature: 16224 });
  assert.ok(Object.isFrozen(SLH_DSA_SHA2_192S));
});

VECTEURS.forEach((v, i) => {
  test(`vecteur figé n° ${i + 1} : la clé publique d'OpenSSL retrouvée depuis les graines`, () => {
    const sk = deHex(v);
    assert.equal(sk.length, 96);
    const [skSeed, skPrf, pkSeed] = [sk.subarray(0, 24), sk.subarray(24, 48), sk.subarray(48, 72)];
    // priveeSlhDsa = SK.seed ‖ SK.prf ‖ publiqueSlhDsa(…) : les 48 derniers octets sont PK.seed ‖ PK.root d'OpenSSL.
    assert.equal(hex(priveeSlhDsa(skSeed, skPrf, pkSeed)), v);
  });
});

test('aller-retour OpenSSL : la clé privée de 96 octets signe, la publique de 48 octets vérifie', () => {
  const [skSeed, skPrf, pkSeed] = [1, 2, 3].map((x) => new Uint8Array(24).fill(x));
  const privee = priveeSlhDsa(skSeed, skPrf, pkSeed), publique = publiqueSlhDsa(skSeed, skPrf, pkSeed);
  assert.equal(privee.length, SLH_DSA_SHA2_192S.privee);
  assert.equal(publique.length, SLH_DSA_SHA2_192S.publique);
  assert.deepEqual(privee.subarray(48), publique);
  const cle = createPrivateKey({ key: Buffer.from(privee), format: 'raw-private', asymmetricKeyType: 'slh-dsa-sha2-192s' });
  const cleP = createPublicKey({ key: Buffer.from(publique), format: 'raw-public', asymmetricKeyType: 'slh-dsa-sha2-192s' });
  // La publique qu'OpenSSL tire de la clé privée importée est bien la nôtre.
  assert.equal(hex(createPublicKey(cle).export({ format: 'raw-public' })), hex(publique));
  const message = new TextEncoder().encode('Le Pays : une signature qui tient face à un ordinateur quantique.');
  const signature = sign(null, message, cle);
  assert.equal(signature.length, SLH_DSA_SHA2_192S.signature);
  assert.equal(verify(null, message, cleP, signature), true);
  const modifie = Uint8Array.from(message);
  modifie[0] ^= 1;
  assert.equal(verify(null, modifie, cleP, signature), false);
});

test('graines de mauvaise taille ou de mauvais type : refusées, en français', () => {
  const bon = new Uint8Array(24);
  for (const mauvais of [new Uint8Array(23), new Uint8Array(25), new Uint8Array(0), [...bon], 'x'.repeat(24), null]) {
    assert.throws(() => publiqueSlhDsa(mauvais, bon, bon), /SK\.seed doit être un Uint8Array de 24 octets/);
    assert.throws(() => publiqueSlhDsa(bon, mauvais, bon), /SK\.prf/);
    assert.throws(() => priveeSlhDsa(bon, bon, mauvais), /PK\.seed/);
  }
});

test('SHA-256 et SHA-512 identiques à node:crypto', () => {
  const entrees = [new Uint8Array(0), new TextEncoder().encode('abc'), Uint8Array.from({ length: 1000 }, (_, i) => (i * 31 + 7) & 255)];
  for (const l of [1, 55, 56, 63, 64, 65, 111, 112, 119, 120, 127, 128, 129, 200, 256]) entrees.push(Uint8Array.from({ length: l }, (_, i) => (i * 13 + l) & 255));
  for (const e of entrees) {
    assert.equal(hex(sha256(e)), createHash('sha256').update(e).digest('hex'), `sha256, ${e.length} octets`);
    assert.equal(hex(sha512(e)), createHash('sha512').update(e).digest('hex'), `sha512, ${e.length} octets`);
  }
  assert.equal(hex(sha256(new TextEncoder().encode('abc'))), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.throws(() => sha256('abc'), /Uint8Array/);
});

test('la vitesse (mesurée et affichée, jamais exigée)', () => {
  const graines = [7, 8, 9].map((x) => new Uint8Array(24).fill(x));
  const debut = performance.now();
  const pk = publiqueSlhDsa(...graines);
  const ms = performance.now() - debut;
  assert.equal(pk.length, 48);
  console.log(`SLH-DSA-SHA2-192s : une clé publique en ${ms.toFixed(0)} ms (objectif : moins de 1 500 ms).`);
});
