// ML-DSA-65 (FIPS 204) et ML-KEM-768 (FIPS 203) en JavaScript pur, pour les navigateurs qui ne les ont pas encore (Safari,
// l'iPhone, l'iPad, Firefox). D65 : sans ce module, personne n'entrait dans le Pays depuis un téléphone d'Apple.
//
// Quand sert-il ? Seulement quand le navigateur ne sait pas : src/guichet/pq-web.js prend toujours l'algorithme du navigateur s'il
// l'a. Le résultat est le même octet pour octet (tests/pq-logiciel.test.js : contre Node/OpenSSL, dans les deux sens, et contre des
// signatures figées faites par OpenSSL en mode déterministe, qui contrôlent aussi chaque rejet de l'algorithme de signature).
//
// Ce qu'il faut savoir :
//   · Le calcul sur les secrets n'a ni branche ni lecture de tableau qui dépende d'un secret, et pas de division entière
//     (l'attaque « KyberSlash ») : les réductions passent par des multiplications. Mais un moteur JavaScript ne PROMET pas un temps
//     constant, et la mémoire effacée ici a pu être copiée par lui. C'est moins solide que l'algorithme du navigateur.
//   · Les seules choses que le temps montre sont le nombre d'essais de la signature et le tirage des secrets par rejet : FIPS 204
//     les tient pour publics (les essais rejetés ne disent rien de la clé).
//   · Rien n'est importé : ni bibliothèque, ni crypto du système. Le hasard est donné par celui qui appelle.

// ——— Keccak-f[1600] (FIPS 202), chaque mot de 64 bits en deux moitiés de 32 ———
const RC = (() => {   // les 24 constantes de ronde, par leur registre à décalage (FIPS 202, algorithme 5)
  const r = new Int32Array(48); let l = 1;
  for (let i = 0; i < 24; i += 1) for (let j = 0; j < 7; j += 1) {
    if (l & 1) { const p = (1 << j) - 1; if (p < 32) r[2 * i] |= 1 << p; else r[2 * i + 1] |= 1 << (p - 32); }
    l = (l << 1) ^ ((l >> 7) * 0x171);
  }
  return r;
})();
const ROT = [], PI = [];
{ let x = 1, y = 0; for (let t = 0; t < 24; t += 1) { ROT.push(((t + 1) * (t + 2) / 2) % 64); const v = (2 * x + 3 * y) % 5; x = y; y = v; PI.push(x + 5 * y); } }
const C = new Int32Array(10);
function keccak(s) {
  for (let ronde = 0; ronde < 24; ronde += 1) {
    for (let x = 0; x < 10; x += 1) C[x] = s[x] ^ s[x + 10] ^ s[x + 20] ^ s[x + 30] ^ s[x + 40];
    for (let x = 0; x < 5; x += 1) {
      const a = 2 * ((x + 4) % 5), b = 2 * ((x + 1) % 5), lo = C[a] ^ ((C[b] << 1) | (C[b + 1] >>> 31)), hi = C[a + 1] ^ ((C[b + 1] << 1) | (C[b] >>> 31));
      for (let y = 0; y < 50; y += 10) { s[2 * x + y] ^= lo; s[2 * x + y + 1] ^= hi; }
    }
    let lo = s[2], hi = s[3];
    for (let t = 0; t < 24; t += 1) {
      const j = 2 * PI[t], l2 = s[j], h2 = s[j + 1]; let n = ROT[t], a = lo, b = hi;
      if (n >= 32) { a = hi; b = lo; n -= 32; }
      s[j] = n ? (a << n) | (b >>> (32 - n)) : a; s[j + 1] = n ? (b << n) | (a >>> (32 - n)) : b;
      lo = l2; hi = h2;
    }
    for (let y = 0; y < 50; y += 10) for (let m = 0; m < 2; m += 1) {
      const i = y + m, a = s[i], b = s[i + 2], c = s[i + 4], d = s[i + 6], e = s[i + 8];
      s[i] = a ^ (~b & c); s[i + 2] = b ^ (~c & d); s[i + 4] = c ^ (~d & e); s[i + 6] = d ^ (~e & a); s[i + 8] = e ^ (~a & b);
    }
    s[0] ^= RC[2 * ronde]; s[1] ^= RC[2 * ronde + 1];
  }
}
// L'éponge : on absorbe les parties, puis on presse autant d'octets qu'on veut (XOF).
function eponge(taux, suffixe, parties) {
  const s = new Int32Array(50); let p = 0;
  const xor = (i, v) => { s[i >> 2] ^= v << (8 * (i & 3)); };
  for (const o of parties) for (let i = 0; i < o.length; i += 1) { xor(p, o[i]); p += 1; if (p === taux) { keccak(s); p = 0; } }
  xor(p, suffixe); xor(taux - 1, 0x80); keccak(s); p = 0;
  return {
    presser(n) { const r = new Uint8Array(n); for (let i = 0; i < n; i += 1) { if (p === taux) { keccak(s); p = 0; } r[i] = s[p >> 2] >>> (8 * (p & 3)); p += 1; } return r; },
    effacer() { s.fill(0); },
  };
}
const unCoup = (taux, suffixe, n, parties) => { const e = eponge(taux, suffixe, parties), r = e.presser(n); e.effacer(); return r; };
export const shake128 = (n, ...p) => unCoup(168, 0x1f, n, p);
export const shake256 = (n, ...p) => unCoup(136, 0x1f, n, p);
export const sha3_256 = (...p) => unCoup(136, 0x06, 32, p);
export const sha3_512 = (...p) => unCoup(72, 0x06, 64, p);

const taille = (o, n, quoi) => { if (!(o instanceof Uint8Array) || o.length !== n) throw new Error(`${quoi} : ${n} octets attendus.`); return o; };
const inverserBits = (x, n) => { let r = 0; for (let i = 0; i < n; i += 1) r |= ((x >> i) & 1) << (n - 1 - i); return r; };
const puissance = (b, e, q) => { let r = 1; for (; e; e >>= 1) { if (e & 1) r = (r * b) % q; b = (b * b) % q; } return r; };   // seulement pour des constantes publiques
const bits16 = (n) => new Uint8Array([n & 255, n >> 8]);

// ——————————————————————————————— ML-DSA-65 ———————————————————————————————
const Q = 8380417, N = 256, K = 6, L = 5, D = 13, ETA = 4, TAU = 49, BETA = 196, GAMMA1 = 1 << 19, GAMMA2 = (Q - 1) / 32, OMEGA = 55, INV_Q = 1 / Q;
export const ML_DSA_65 = Object.freeze({ nom: 'ml-dsa-65', graine: 32, publique: 1952, signature: 3309 });
// a × b mod Q : le produit (moins de 2^46) est exact en flottant ; le quotient est juste à 1 près, corrigé sans branche.
const mul = (a, b) => { const p = a * b; let r = p - Math.floor(p * INV_Q) * Q; r += Q & (r >> 31); r -= Q; return r + (Q & (r >> 31)); };
const add = (a, b) => { const r = a + b - Q; return r + (Q & (r >> 31)); };
const sub = (a, b) => { const r = a - b; return r + (Q & (r >> 31)); };
const ZETAS = Int32Array.from({ length: N }, (_, i) => puissance(1753, inverserBits(i, 8), Q)), INV_256 = puissance(256, Q - 2, Q);
const poly = () => new Int32Array(N);
function ntt(a) {   // algorithme 41, sur place
  let m = 0;
  for (let l = 128; l >= 1; l >>= 1) for (let d = 0; d < N; d += 2 * l) { m += 1; const z = ZETAS[m]; for (let j = d; j < d + l; j += 1) { const t = mul(z, a[j + l]); a[j + l] = sub(a[j], t); a[j] = add(a[j], t); } }
  return a;
}
function inttt(a) {   // algorithme 42, sur place
  let m = N;
  for (let l = 1; l < N; l <<= 1) for (let d = 0; d < N; d += 2 * l) { m -= 1; const z = Q - ZETAS[m]; for (let j = d; j < d + l; j += 1) { const t = a[j]; a[j] = add(t, a[j + l]); a[j + l] = mul(z, sub(t, a[j + l])); } }
  for (let j = 0; j < N; j += 1) a[j] = mul(a[j], INV_256);
  return a;
}
const produit = (a, b) => { const r = poly(); for (let i = 0; i < N; i += 1) r[i] = mul(a[i], b[i]); return r; };
const copie = (v) => v.map((p) => p.slice());
const effacer = (...l) => { for (const x of l) { if (Array.isArray(x)) effacer(...x); else x?.fill?.(0); } };
// La matrice A (publique), tirée de rho par rejet (algorithmes 30 et 32).
function matriceA(rho) {
  return Array.from({ length: K }, (_, r) => Array.from({ length: L }, (_, s) => {
    const e = eponge(168, 0x1f, [rho, new Uint8Array([s, r])]), p = poly(); let n = 0;
    while (n < N) { const o = e.presser(168); for (let i = 0; i < 168 && n < N; i += 3) { const z = o[i] | (o[i + 1] << 8) | ((o[i + 2] & 127) << 16); if (z < Q) { p[n] = z; n += 1; } } }
    return p;
  }));
}
const fois = (A, v) => A.map((ligne) => { const r = poly(); for (let s = 0; s < L; s += 1) for (let i = 0; i < N; i += 1) r[i] = add(r[i], mul(ligne[s][i], v[s][i])); return r; });
// Les petits secrets s1 et s2, entre −4 et 4 (algorithmes 31 et 33).
function petit(rhoP, n) {
  const e = eponge(136, 0x1f, [rhoP, bits16(n)]), p = poly(); let j = 0;
  while (j < N) { const [o] = e.presser(1); for (const z of [o & 15, o >> 4]) if (z < 9 && j < N) { p[j] = sub(ETA, z); j += 1; } }
  e.effacer(); return p;
}
// Ranger des entiers de b bits (les plus petits bits d'abord).
function ranger(p, b, f = (x) => x) { const r = new Uint8Array(N * b / 8); let acc = 0, n = 0, k = 0; for (let i = 0; i < N; i += 1) { acc |= f(p[i]) << n; n += b; while (n >= 8) { r[k] = acc & 255; k += 1; acc >>>= 8; n -= 8; } } return r; }
function deranger(o, b, f = (x) => x) { const p = poly(), masque = 2 ** b - 1; let acc = 0, n = 0, k = 0; for (let i = 0; i < N; i += 1) { while (n < b) { acc |= o[k] << n; k += 1; n += 8; } p[i] = f(acc & masque); acc >>>= b; n -= b; } return p; }
const assembler = (...parties) => { const r = new Uint8Array(parties.reduce((n, x) => n + x.length, 0)); let k = 0; for (const x of parties) { r.set(x, k); k += x.length; } return r; };

// Decompose (algorithme 36), sans branche ni division : r1 entre 0 et 15, r0 entre −γ2 et γ2.
const INV_2G = 1 / (2 * GAMMA2);
function haut(r) { const n = r + GAMMA2 - 1, h = Math.floor(n * INV_2G), x = n - h * 2 * GAMMA2; return (h + (x >> 31) + 1 + ((x - 2 * GAMMA2) >> 31)) & 15; }   // le bord (Q − 1) / (2 γ2) = 16 devient 0
function bas(r, r1) { const b = r - r1 * 2 * GAMMA2; return b - (Q & (((Q - 1) / 2 - b) >> 31)); }
const absolu = (x) => { const s = x >> 31; return (x ^ s) - s; };
const centrer = (x) => x - (Q & (((Q - 1) / 2 - x) >> 31));
// La plus grande valeur absolue : toute la liste est lue, sans arrêt en route.
const norme = (v, f = centrer) => { let m = 0; for (const p of v) for (let i = 0; i < N; i += 1) { const d = m - absolu(f(p[i])); m -= d & (d >> 31); } return m; };

function expanser(xi) {
  taille(xi, 32, 'Graine ML-DSA');
  const h = shake256(128, xi, new Uint8Array([K, L])), rho = h.slice(0, 32), rhoP = h.slice(32, 96), cle = h.slice(96, 128);
  const s1 = Array.from({ length: L }, (_, i) => petit(rhoP, i)), s2 = Array.from({ length: K }, (_, i) => petit(rhoP, L + i)), A = matriceA(rho);
  const s1n = copie(s1).map(ntt), t = fois(A, s1n).map(inttt), t0 = [], morceaux = [rho];
  for (let r = 0; r < K; r += 1) {
    const t1 = poly(), b = poly();
    for (let i = 0; i < N; i += 1) { const x = add(t[r][i], s2[r][i]), h1 = (x + (1 << (D - 1)) - 1) >> D; t1[i] = h1; b[i] = sub(x, h1 << D); }   // Power2Round (algorithme 35)
    t0.push(b); morceaux.push(ranger(t1, 10));
  }
  const publique = assembler(...morceaux);
  effacer(h, rhoP, s1, t);
  return { publique, A, cle, tr: shake256(64, publique), s1n, s2n: s2.map(ntt), t0n: t0.map(ntt) };
}
export function publiqueMlDsa65(graine) { const c = expanser(graine), { publique } = c; effacer(c.cle, c.s1n, c.s2n, c.t0n); return publique; }

// Le défi c : 49 coefficients à ±1 (algorithme 29). Il se lit dans la signature : il est public.
function defi(ct) {
  const e = eponge(136, 0x1f, [ct]), signes = e.presser(8), c = poly();
  for (let i = N - TAU, k = 0; i < N; i += 1, k += 1) { let j; do { [j] = e.presser(1); } while (j > i); c[i] = c[j]; c[j] = (signes[k >> 3] >> (k & 7)) & 1 ? Q - 1 : 1; }
  return c;
}
const messageDe = (tr, message, contexte) => { if (contexte.length > 255) throw new Error('Contexte ML-DSA trop long.'); return shake256(64, tr, new Uint8Array([0, contexte.length]), contexte, message); };
// Signer (algorithmes 2 et 7). alea : 32 octets de hasard neufs (la forme conseillée par FIPS 204), ou 32 zéros (déterministe, pour
// les contrôles). suivi : pour les essais seulement, reçoit le nombre de tours.
export function signerMlDsa65(graine, message, alea, { contexte = new Uint8Array(0), suivi = null } = {}) {
  taille(alea, 32, 'Hasard ML-DSA');
  const { A, cle, tr, s1n, s2n, t0n } = expanser(graine), mu = messageDe(tr, message, contexte), rhoS = shake256(64, cle, alea, mu);
  for (let kappa = 0; ; kappa += L) {
    if (suivi) suivi.tours = kappa / L + 1;
    const y = Array.from({ length: L }, (_, r) => deranger(shake256(640, rhoS, bits16(kappa + r)), 20, (v) => { const x = GAMMA1 - v; return x + (Q & (x >> 31)); }));
    const w = fois(A, copie(y).map(ntt)).map(inttt), w1 = w.map((p) => p.map(haut));
    const ct = shake256(48, mu, ...w1.map((p) => ranger(p, 4))), c = ntt(defi(ct));
    const z = y.map((p, r) => { const x = inttt(produit(c, s1n[r])); for (let i = 0; i < N; i += 1) x[i] = add(x[i], p[i]); return x; });
    const wcs2 = w.map((p, r) => { const x = inttt(produit(c, s2n[r])); for (let i = 0; i < N; i += 1) x[i] = sub(p[i], x[i]); return x; });
    const nz = norme(z), n0 = norme(wcs2, (x) => bas(x, haut(x)));
    if (nz >= GAMMA1 - BETA || n0 >= GAMMA2 - BETA) { effacer(y, z, w, w1, wcs2); continue; }
    const ct0 = t0n.map((p) => inttt(produit(c, p))), indices = new Uint8Array(OMEGA + K), hs = []; let poids = 0;
    for (let r = 0; r < K; r += 1) { const h = poly(); for (let i = 0; i < N; i += 1) { const h1 = haut(wcs2[r][i]), h2 = haut(add(wcs2[r][i], ct0[r][i])), d = h1 ^ h2; h[i] = (d | -d) >>> 31; poids += h[i]; } hs.push(h); }   // MakeHint (algorithme 39)
    if (norme(ct0) >= GAMMA2 || poids > OMEGA) { effacer(y, z, w, w1, wcs2, ct0, hs); continue; }
    let k = 0; for (let r = 0; r < K; r += 1) { for (let i = 0; i < N; i += 1) if (hs[r][i]) { indices[k] = i; k += 1; } indices[OMEGA + r] = k; }   // HintBitPack (algorithme 20) ; l'indice est public
    const signature = assembler(ct, ...z.map((p) => ranger(p, 20, (x) => GAMMA1 - centrer(x))), indices);
    effacer(y, w, w1, wcs2, ct0, cle, rhoS, s1n, s2n, t0n);
    return signature;
  }
}
// Vérifier (algorithmes 3 et 8). Tout est public ici. Une entrée mal formée rend faux.
export function verifierMlDsa65(publique, message, signature, { contexte = new Uint8Array(0) } = {}) {
  if (!(publique instanceof Uint8Array) || !(signature instanceof Uint8Array) || publique.length !== ML_DSA_65.publique || signature.length !== ML_DSA_65.signature) return false;
  const ct = signature.subarray(0, 48), z = Array.from({ length: L }, (_, r) => deranger(signature.subarray(48 + 640 * r, 688 + 640 * r), 20, (v) => { const x = GAMMA1 - v; return x + (Q & (x >> 31)); }));
  const y = signature.subarray(48 + 640 * L), h = Array.from({ length: K }, poly); let k = 0;
  for (let r = 0; r < K; r += 1) {   // HintBitUnpack (algorithme 21) : un indice a une seule écriture permise
    const fin = y[OMEGA + r]; if (fin < k || fin > OMEGA) return false;
    for (const debut = k; k < fin; k += 1) { if (k > debut && y[k - 1] >= y[k]) return false; h[r][y[k]] = 1; }
  }
  for (; k < OMEGA; k += 1) if (y[k] !== 0) return false;
  if (norme(z) >= GAMMA1 - BETA) return false;
  const A = matriceA(publique.subarray(0, 32)), mu = messageDe(shake256(64, publique), message, contexte), c = ntt(defi(ct)), Az = fois(A, z.map(ntt)), w1 = [];
  for (let r = 0; r < K; r += 1) {
    const t1 = ntt(deranger(publique.subarray(32 + 320 * r, 352 + 320 * r), 10, (v) => v << D)), w = poly();
    for (let i = 0; i < N; i += 1) w[i] = sub(Az[r][i], mul(c[i], t1[i]));
    inttt(w);
    for (let i = 0; i < N; i += 1) { const r1 = haut(w[i]); w[i] = h[r][i] ? (bas(w[i], r1) > 0 ? (r1 + 1) & 15 : (r1 + 15) & 15) : r1; }   // UseHint (algorithme 40)
    w1.push(ranger(w, 4));
  }
  const attendu = shake256(48, mu, ...w1); let d = 0; for (let i = 0; i < 48; i += 1) d |= attendu[i] ^ ct[i];
  return d === 0;
}

// ——————————————————————————————— ML-KEM-768 ———————————————————————————————
const QK = 3329, INV_QK = 1 / QK, RANG = 3;
export const ML_KEM_768 = Object.freeze({ nom: 'ml-kem-768', graine: 64, publique: 1184, capsule: 1088, secret: 32 });
const redK = (p) => { let r = p - Math.floor(p * INV_QK) * QK; r += QK & (r >> 31); r -= QK; return r + (QK & (r >> 31)); };
const addK = (a, b) => { const r = a + b - QK; return r + (QK & (r >> 31)); };
const subK = (a, b) => { const r = a - b; return r + (QK & (r >> 31)); };
const ZETAS_K = Int32Array.from({ length: 128 }, (_, i) => puissance(17, inverserBits(i, 7), QK)), GAMMAS_K = Int32Array.from({ length: 128 }, (_, i) => puissance(17, 2 * inverserBits(i, 7) + 1, QK));
function nttK(f) { let m = 1; for (let l = 128; l >= 2; l >>= 1) for (let d = 0; d < N; d += 2 * l) { const z = ZETAS_K[m]; m += 1; for (let j = d; j < d + l; j += 1) { const t = redK(z * f[j + l]); f[j + l] = subK(f[j], t); f[j] = addK(f[j], t); } } return f; }
function inttK(f) { let m = 127; for (let l = 2; l <= 128; l <<= 1) for (let d = 0; d < N; d += 2 * l) { const z = ZETAS_K[m]; m -= 1; for (let j = d; j < d + l; j += 1) { const t = f[j]; f[j] = addK(t, f[j + l]); f[j + l] = redK(z * subK(f[j + l], t)); } } for (let j = 0; j < N; j += 1) f[j] = redK(f[j] * 3303); return f; }
function ajouterProduitK(r, a, b) { for (let i = 0; i < 128; i += 1) { const a0 = a[2 * i], a1 = a[2 * i + 1], b0 = b[2 * i], b1 = b[2 * i + 1]; r[2 * i] = addK(r[2 * i], redK(a0 * b0 + redK(a1 * b1) * GAMMAS_K[i])); r[2 * i + 1] = addK(r[2 * i + 1], redK(a0 * b1 + a1 * b0)); } }
function tirerK(rho, j, i) {   // SampleNTT (algorithme 7)
  const e = eponge(168, 0x1f, [rho, new Uint8Array([j, i])]), p = poly(); let n = 0;
  while (n < N) { const o = e.presser(168); for (let k = 0; k < 168 && n < N; k += 3) { const d1 = o[k] | ((o[k + 1] & 15) << 8), d2 = (o[k + 1] >> 4) | (o[k + 2] << 4); if (d1 < QK) { p[n] = d1; n += 1; } if (d2 < QK && n < N) { p[n] = d2; n += 1; } } }
  return p;
}
const matriceK = (rho) => Array.from({ length: RANG }, (_, i) => Array.from({ length: RANG }, (_, j) => tirerK(rho, j, i)));
function binomial(graine, n) { const o = shake256(128, graine, new Uint8Array([n])), p = poly(); for (let i = 0; i < N; i += 1) { const x = o[i >> 1] >> (4 * (i & 1)); p[i] = subK((x & 1) + ((x >> 1) & 1), ((x >> 2) & 1) + ((x >> 3) & 1)); } effacer(o); return p; }   // η = 2
const compresser = (d) => (x) => { const n = x * 2 ** d + 1664, q0 = Math.floor(n * INV_QK), r = n - q0 * QK; return (q0 + (r >> 31) + 1 + ((r - QK) >> 31)) & (2 ** d - 1); };
const decompresser = (d) => (y) => (y * QK + 2 ** (d - 1)) >> d;
function clesK(dz) {
  taille(dz, 64, 'Graine ML-KEM');
  const g = sha3_512(dz.subarray(0, 32), new Uint8Array([RANG])), rho = g.slice(0, 32), sigma = g.slice(32), A = matriceK(rho);
  const s = Array.from({ length: RANG }, (_, i) => nttK(binomial(sigma, i))), t = Array.from({ length: RANG }, (_, i) => { const r = nttK(binomial(sigma, RANG + i)); for (let j = 0; j < RANG; j += 1) ajouterProduitK(r, A[i][j], s[j]); return r; });
  effacer(g, sigma);
  return { publique: assembler(...t.map((p) => ranger(p, 12)), rho), s, z: dz.slice(32) };
}
export function publiqueMlKem768(graine) { const c = clesK(graine); effacer(c.s, c.z); return c.publique; }
function chiffrerK(publique, m, r) {
  const t = Array.from({ length: RANG }, (_, i) => deranger(publique.subarray(384 * i, 384 * (i + 1)), 12)), A = matriceK(publique.subarray(1152));
  const y = Array.from({ length: RANG }, (_, i) => nttK(binomial(r, i))), v = poly();
  const u = Array.from({ length: RANG }, (_, i) => { const x = poly(), e1 = binomial(r, RANG + i); for (let j = 0; j < RANG; j += 1) ajouterProduitK(x, A[j][i], y[j]); inttK(x); for (let k = 0; k < N; k += 1) x[k] = addK(x[k], e1[k]); effacer(e1); return x; });
  for (let j = 0; j < RANG; j += 1) ajouterProduitK(v, t[j], y[j]);
  inttK(v); const e2 = binomial(r, 2 * RANG);
  for (let k = 0; k < N; k += 1) v[k] = addK(addK(v[k], e2[k]), -((m[k >> 3] >> (k & 7)) & 1) & 1665);
  const c = assembler(...u.map((p) => ranger(p, 10, compresser(10))), ranger(v, 4, compresser(4)));
  effacer(y, v, u, e2); return c;
}
// Encapsuler (algorithmes 17 et 20) : alea, 32 octets de hasard neufs. Une clé publique mal formée est refusée (§ 7.2).
export function encapsulerMlKem768(publique, alea) {
  taille(publique, ML_KEM_768.publique, 'Clé ML-KEM-768'); taille(alea, 32, 'Hasard ML-KEM');
  for (let i = 0; i < RANG; i += 1) if (deranger(publique.subarray(384 * i, 384 * (i + 1)), 12).some((x) => x >= QK)) throw new Error('Clé ML-KEM-768 mal formée.');
  const g = sha3_512(alea, sha3_256(publique)), capsule = chiffrerK(publique, alea, g.subarray(32)), secret = g.slice(0, 32); effacer(g);
  return { secret, capsule };
}
// Décapsuler (algorithmes 18 et 21) : une capsule fausse rend un secret au hasard, jamais une erreur (rejet implicite).
export function decapsulerMlKem768(graine, capsule) {
  taille(capsule, ML_KEM_768.capsule, 'Capsule ML-KEM-768');
  const { publique, s, z } = clesK(graine), w = poly(), m = new Uint8Array(32), v = deranger(capsule.subarray(960), 4, decompresser(4));
  for (let i = 0; i < RANG; i += 1) ajouterProduitK(w, s[i], nttK(deranger(capsule.subarray(320 * i, 320 * (i + 1)), 10, decompresser(10))));
  inttK(w);
  const bit = compresser(1); for (let k = 0; k < N; k += 1) m[k >> 3] |= bit(subK(v[k], w[k])) << (k & 7);
  const g = sha3_512(m, sha3_256(publique)), rejet = shake256(32, z, capsule), refait = chiffrerK(publique, m, g.subarray(32)); let d = 0;
  for (let i = 0; i < capsule.length; i += 1) d |= capsule[i] ^ refait[i];
  const masque = (d | -d) >> 31, secret = new Uint8Array(32); for (let i = 0; i < 32; i += 1) secret[i] = (g[i] & ~masque) | (rejet[i] & masque);
  effacer(s, z, w, m, g, rejet, refait); return secret;
}
