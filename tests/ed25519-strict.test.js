// Ed25519 strict (SPECIFICATION-V2.md, § S8) : une liste de contrôle, pas de la cryptographie maison. Encodage canonique
// (y < p), points de petit ordre refusés pour la clé comme pour R, et S < ℓ. Appliquée par le Relais à partir des règles 2,
// à l'inscription, à chaque vérification de signature et aux clés déclarées (clé de source, autorité du permis).
import test from 'node:test';
import assert from 'node:assert/strict';
import { creerRelais } from '../src/relais.js';
import { envelopper, nouvellesCles, signer } from '../src/signature.js';
import { PETIT_ORDRE, VECTEURS, clePubliqueStricte, nouvelleIdentite, signatureEd25519Stricte } from '../src/signature-pq.js';

const P = 2n ** 255n - 19n, ELL = 2n ** 252n + 27742317777372353535851937790883648493n;
const encoder = (n) => { const o = Buffer.alloc(32); for (let i = 0; i < 32; i += 1) { o[i] = Number(n & 255n); n >>= 8n; } return o; };
const lire = (o) => { let n = 0n; for (let i = o.length - 1; i >= 0; i -= 1) n = (n << 8n) | BigInt(o[i]); return n; };
const b64 = (o) => Buffer.from(o).toString('base64url');
const SIGNE = 1n << 255n;

// Les 5 encodages de petit ordre (et leurs jumeaux, bit de signe posé), puis y = p et y = p + 1 (non canoniques).
const MAUVAISES_CLES = [...PETIT_ORDRE.flatMap((y) => [encoder(y), encoder(y | SIGNE)]), encoder(P), encoder(P + 1n)];

test('les 5 encodages de petit ordre, leurs jumeaux et y ≥ p sont refusés comme clé publique', () => {
  assert.equal(PETIT_ORDRE.length, 5);
  for (const c of MAUVAISES_CLES) assert.equal(clePubliqueStricte(b64(c)), false, c.toString('hex'));
  assert.equal(clePubliqueStricte(VECTEURS.refuseeEd25519), false);
  assert.equal(VECTEURS.refuseeEd25519, 'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');   // l'exemple d'agents.md
  assert.equal(clePubliqueStricte(nouvellesCles().publique), true);
});

test('une signature dont R est de petit ordre, ou dont S ≥ ℓ, est refusée', () => {
  const k = nouvellesCles(), sig = Buffer.from(signer(k.privee, { x: 1 }), 'base64url');
  assert.equal(signatureEd25519Stricte(sig), true);
  for (const y of PETIT_ORDRE) assert.equal(signatureEd25519Stricte(Buffer.concat([encoder(y), sig.subarray(32)])), false);
  const plusL = Buffer.concat([sig.subarray(0, 32), encoder(lire(sig.subarray(32)) + ELL)]);
  assert.equal(signatureEd25519Stricte(plusL), false);
});

test('le Relais en règles 2 : inscription d’une clé de petit ordre, signature malléable, clé de source non stricte, tout est refusé', () => {
  let heure = Date.parse('2027-03-01T10:00:00Z');
  const g = nouvellesCles();
  const relais = creerRelais({ horloge: () => heure, gardiens: [g.publique], genese: { regles: 2 } });
  try {
    for (const c of MAUVAISES_CLES.slice(0, 4)) {
      const e = { action: 'inscrire', corps: { pseudo: 'Petit' }, installation: b64(c), le: heure, nonce: b64(c.subarray(0, 9)), signature: b64(Buffer.alloc(64, 1)) };
      assert.throws(() => relais.traiter(e), (x) => x.statut === 401 && /Ed25519 strict/.test(x.message));
    }
    heure += 1000;
    relais.traiter(envelopper(g, 'inscrire', { pseudo: 'Gardien' }, heure));
    const e = envelopper(g, 'moi', {}, heure), sig = Buffer.from(e.signature, 'base64url');
    const malleable = Buffer.concat([sig.subarray(0, 32), encoder(lire(sig.subarray(32)) + ELL)]);
    assert.throws(() => relais.traiter({ ...e, signature: b64(malleable) }), (x) => x.statut === 401 && /Ed25519 strict/.test(x.message));
    const noeud = nouvelleIdentite(2);
    heure += 1000;
    assert.throws(() => relais.traiter(envelopper(g, 'cleSource', { publique: VECTEURS.refuseeEd25519, publiquePq: noeud.publiquePq }, heure)), /Ed25519 strict/);
  } finally { relais.fermer(); }
});
