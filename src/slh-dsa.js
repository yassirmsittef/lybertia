// La clé publique SLH-DSA-SHA2-192s (FIPS 205), calculée depuis ses trois graines, en JavaScript pur.
//
// Pourquoi ce module existe. Une clé SLH-DSA se tire de trois graines de n = 24 octets (SK.seed, SK.prf, PK.seed) ; la
// quatrième pièce, PK.root, est la racine de l'arbre XMSS de la couche du haut, qu'il faut CALCULER (environ 400 000
// appels de hachage). Or :
//   - Node (OpenSSL 3.5) ne sait pas créer une clé SLH-DSA depuis une graine : createPrivateKey en « raw-seed » est
//     refusé pour SLH-DSA (il n'existe que pour ML-DSA, ML-KEM et Ed25519) ;
//   - l'import « raw-private » (SK.seed ‖ SK.prf ‖ PK.seed ‖ PK.root, 96 octets) avec une racine FAUSSE est ACCEPTÉ sans
//     contrôle, mais toutes les signatures produites sont alors invalides : il faut donc la vraie racine ;
//   - WebCrypto (le navigateur) n'a pas SLH-DSA du tout.
// Ce module ne fait que la génération de la clé publique (FIPS 205, algorithme 18 slh_keygen_internal) : signer et
// vérifier passent par OpenSSL dans Node, en important la clé privée de 96 octets que rend priveeSlhDsa. Il n'importe
// rien (ni node:crypto, ni Buffer) : il tourne tel quel dans Node et dans le navigateur, de façon synchrone.
//
// Références FIPS 205 (13 août 2024) :
//   § 4.2 et 4.3   : l'adresse ADRS (32 octets) et ses fonctions (setTypeAndClear, setKeyPairAddress, setChainAddress,
//                    setHashAddress, setTreeHeight, setTreeIndex) ; les types WOTS_HASH 0, WOTS_PK 1, TREE 2, WOTS_PRF 5 ;
//   algorithmes 1 à 3 : toInt, toByte, base_2b (ici réduits à l'écriture gros-boutiste ; base_2b ne sert qu'à signer) ;
//   algorithme 5   : chain ; algorithme 6 : wots_pkGen ; algorithme 9 : xmss_node ; algorithme 18 : slh_keygen_internal
//                    (les algorithmes 4, 7, 8 et 10 à 17, signature et vérification, sont laissés à OpenSSL) ;
//   § 11.2.2       : SLH-DSA-SHA2 pour les catégories de sécurité 3 et 5 (192s en fait partie) : PRF et F prennent
//                    SHA-256(PK.seed ‖ toByte(0, 64 − n) ‖ ADRSc ‖ M), H et T_l prennent
//                    SHA-512(PK.seed ‖ toByte(0, 128 − n) ‖ ADRSc ‖ M), toutes tronquées à n octets ;
//   § 11.2         : ADRSc, l'adresse compressée de 22 octets = ADRS[3] ‖ ADRS[8:16] ‖ ADRS[19] ‖ ADRS[20:32] ;
//   § 11 (tableau 2) : SLH-DSA-SHA2-192s : n = 24, h = 63, d = 7, h' = 9, a = 14, k = 17, lg_w = 4, m = 39.
// Et FIPS 180-4 pour SHA-256 et SHA-512, refaits ici.
//
// La vitesse. Presque tout le travail est F (et PRF) : 2^9 feuilles × 51 chaînes × (1 PRF + 15 F) = 417 792 appels.
// Le premier bloc de SHA-256 (PK.seed ‖ 40 zéros, 64 octets) est le même pour tous : on garde l'état après ce bloc
// (« midstate »), et chaque appel ne coûte plus qu'une compression (ADRSc 22 + message 24 + bourrage = un bloc).
// Même chose pour SHA-512 avec PK.seed ‖ 104 zéros (128 octets). Les valeurs de n octets circulent en mots de 32 bits.

export const SLH_DSA_SHA2_192S = Object.freeze({ nom: 'slh-dsa-sha2-192s', n: 24, publique: 48, privee: 96, signature: 16224 });

// Paramètres (FIPS 205, tableau 2) : seuls n, d, h', w et len servent à la génération de la clé.
const N = 24, D = 7, H_PRIME = 9, W_WOTS = 16, LEN = 51;   // len = len1 + len2 = 48 + 3
const MOTS = N / 4;                                         // 6 mots de 32 bits par valeur de n octets
const COUCHE_HAUTE = D - 1;
const WOTS_HASH = 0, WOTS_PK = 1, TREE = 2, WOTS_PRF = 5;

// ——— Les constantes de SHA-2, recalculées depuis leur définition (FIPS 180-4, § 4.2.2, 4.2.3, 5.3.3 et 5.3.5) ———
// K : les premiers bits des parties fractionnaires des racines cubiques des 64 (SHA-256) ou 80 (SHA-512) premiers
// nombres premiers ; état initial : celles des racines carrées des 8 premiers. Racines entières exactes, en BigInt,
// une seule fois au chargement : aucune table de 80 nombres à recopier sans faute.
function premiers(combien) {
  const liste = [];
  for (let p = 2; liste.length < combien; p++) if (liste.every((q) => p % q !== 0)) liste.push(p);
  return liste;
}
function racineEntiere(x, k) {   // plancher de x^(1/k), par la méthode de Newton en partant d'au-dessus
  const kb = BigInt(k);
  let y = 1n << BigInt(Math.ceil(x.toString(2).length / k));
  for (;;) {
    let yk = 1n;
    for (let i = 1n; i < kb; i += 1n) yk *= y;   // y^(k−1), entier exact (sans l'opérateur **, banni des modules de règles)
    const z = ((kb - 1n) * y + x / yk) / kb;
    if (z >= y) return y;
    y = z;
  }
}
const PREMIERS = premiers(80);
const M32 = 0xffffffffn, M64 = (1n << 64n) - 1n;
const K256 = Int32Array.from(PREMIERS.slice(0, 64), (p) => Number(racineEntiere(BigInt(p) << 96n, 3) & M32) | 0);
const IV256 = Int32Array.from(PREMIERS.slice(0, 8), (p) => Number(racineEntiere(BigInt(p) << 64n, 2) & M32) | 0);
// SHA-512 en paires d'entiers de 32 bits [haut, bas] : bien plus rapide que BigInt.
const enPaires = (valeurs) => {
  const t = new Int32Array(valeurs.length * 2);
  valeurs.forEach((v, i) => { t[2 * i] = Number(v >> 32n) | 0; t[2 * i + 1] = Number(v & M32) | 0; });
  return t;
};
const K512 = enPaires(PREMIERS.map((p) => racineEntiere(BigInt(p) << 192n, 3) & M64));
const IV512 = enPaires(PREMIERS.slice(0, 8).map((p) => racineEntiere(BigInt(p) << 128n, 2) & M64));

// ——— SHA-256 ———
const W256 = new Int32Array(64);
// Compresse le bloc déjà rangé dans W256[0..15] à partir de « etat », et écrit l'état suivant dans « sortie »
// (qui peut être « etat » lui-même).
function compresser256(etat, sortie) {
  const w = W256, k = K256;
  for (let t = 16; t < 64; t++) {
    const x = w[t - 15], y = w[t - 2];
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    w[t] = (s1 + w[t - 7] + s0 + w[t - 16]) | 0;
  }
  let a = etat[0], b = etat[1], c = etat[2], d = etat[3], e = etat[4], f = etat[5], g = etat[6], h = etat[7];
  for (let t = 0; t < 64; t++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const T1 = (h + S1 + ((e & f) ^ (~e & g)) + k[t] + w[t]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const T2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + T1) | 0; d = c; c = b; b = a; a = (T1 + T2) | 0;
  }
  sortie[0] = (etat[0] + a) | 0; sortie[1] = (etat[1] + b) | 0; sortie[2] = (etat[2] + c) | 0; sortie[3] = (etat[3] + d) | 0;
  sortie[4] = (etat[4] + e) | 0; sortie[5] = (etat[5] + f) | 0; sortie[6] = (etat[6] + g) | 0; sortie[7] = (etat[7] + h) | 0;
}
const mot32 = (o, p) => (o[p] << 24) | (o[p + 1] << 16) | (o[p + 2] << 8) | o[p + 3];
function ecrireMot(o, p, v) { o[p] = v >>> 24; o[p + 1] = (v >>> 16) & 255; o[p + 2] = (v >>> 8) & 255; o[p + 3] = v & 255; }

// Bourrage de FIPS 180-4 (§ 5.1) : « dejaTraite » octets sont déjà passés (le préfixe constant), « donnees » suivent.
function bourrer(donnees, dejaTraite, bloc, champLongueur) {
  const taille = donnees.length, total = Math.ceil((taille + 1 + champLongueur) / bloc) * bloc;
  const o = new Uint8Array(total);
  o.set(donnees);
  o[taille] = 0x80;
  const bits = (dejaTraite + taille) * 8;
  ecrireMot(o, total - 8, Math.floor(bits / 0x100000000) | 0);
  ecrireMot(o, total - 4, bits | 0);
  return o;
}
function sha256Depuis(etatInitial, dejaTraite, donnees) {
  const etat = Int32Array.from(etatInitial), o = bourrer(donnees, dejaTraite, 64, 8);
  for (let p = 0; p < o.length; p += 64) {
    for (let t = 0; t < 16; t++) W256[t] = mot32(o, p + 4 * t);
    compresser256(etat, etat);
  }
  const sortie = new Uint8Array(32);
  for (let i = 0; i < 8; i++) ecrireMot(sortie, 4 * i, etat[i]);
  return sortie;
}
const enOctets = (octets, nom) => {
  if (!(octets instanceof Uint8Array)) throw new TypeError(`${nom} : un Uint8Array est attendu.`);
  return octets;
};
export const sha256 = (octets) => sha256Depuis(IV256, 0, enOctets(octets, 'sha256'));

// ——— SHA-512 ———
const W512 = new Int32Array(160);
function compresser512(etat, o, p) {   // etat : Int32Array(16), [haut, bas] × 8 ; bloc de 128 octets o[p..p+127]
  const w = W512, k = K512;
  for (let t = 0; t < 32; t++) w[t] = mot32(o, p + 4 * t);
  for (let t = 32; t < 160; t += 2) {
    let xh = w[t - 30], xl = w[t - 29];   // W[t−15]
    const s0h = ((xh >>> 1) | (xl << 31)) ^ ((xh >>> 8) | (xl << 24)) ^ (xh >>> 7);
    const s0l = ((xl >>> 1) | (xh << 31)) ^ ((xl >>> 8) | (xh << 24)) ^ ((xl >>> 7) | (xh << 25));
    xh = w[t - 4]; xl = w[t - 3];         // W[t−2]
    const s1h = ((xh >>> 19) | (xl << 13)) ^ ((xl >>> 29) | (xh << 3)) ^ (xh >>> 6);
    const s1l = ((xl >>> 19) | (xh << 13)) ^ ((xh >>> 29) | (xl << 3)) ^ ((xl >>> 6) | (xh << 26));
    const bas = (s1l >>> 0) + (w[t - 13] >>> 0) + (s0l >>> 0) + (w[t - 31] >>> 0);
    w[t] = (s1h + w[t - 14] + s0h + w[t - 32] + Math.floor(bas / 0x100000000)) | 0;
    w[t + 1] = bas | 0;
  }
  let ah = etat[0], al = etat[1], bh = etat[2], bl = etat[3], ch = etat[4], cl = etat[5], dh = etat[6], dl = etat[7];
  let eh = etat[8], el = etat[9], fh = etat[10], fl = etat[11], gh = etat[12], gl = etat[13], hh = etat[14], hl = etat[15];
  for (let t = 0; t < 160; t += 2) {
    // Σ1(e) = ROTR14 ^ ROTR18 ^ ROTR41 ; Ch(e, f, g)
    const S1h = ((eh >>> 14) | (el << 18)) ^ ((eh >>> 18) | (el << 14)) ^ ((el >>> 9) | (eh << 23));
    const S1l = ((el >>> 14) | (eh << 18)) ^ ((el >>> 18) | (eh << 14)) ^ ((eh >>> 9) | (el << 23));
    const chh = (eh & fh) ^ (~eh & gh), chl = (el & fl) ^ (~el & gl);
    const t1b = (hl >>> 0) + (S1l >>> 0) + (chl >>> 0) + (k[t + 1] >>> 0) + (w[t + 1] >>> 0);
    const t1h = (hh + S1h + chh + k[t] + w[t] + Math.floor(t1b / 0x100000000)) | 0, t1l = t1b | 0;
    // Σ0(a) = ROTR28 ^ ROTR34 ^ ROTR39 ; Maj(a, b, c)
    const S0h = ((ah >>> 28) | (al << 4)) ^ ((al >>> 2) | (ah << 30)) ^ ((al >>> 7) | (ah << 25));
    const S0l = ((al >>> 28) | (ah << 4)) ^ ((ah >>> 2) | (al << 30)) ^ ((ah >>> 7) | (al << 25));
    const mjh = (ah & bh) ^ (ah & ch) ^ (bh & ch), mjl = (al & bl) ^ (al & cl) ^ (bl & cl);
    const t2b = (S0l >>> 0) + (mjl >>> 0);
    const t2h = (S0h + mjh + Math.floor(t2b / 0x100000000)) | 0, t2l = t2b | 0;
    hh = gh; hl = gl; gh = fh; gl = fl; fh = eh; fl = el;
    const eb = (dl >>> 0) + (t1l >>> 0);
    eh = (dh + t1h + Math.floor(eb / 0x100000000)) | 0; el = eb | 0;
    dh = ch; dl = cl; ch = bh; cl = bl; bh = ah; bl = al;
    const ab = (t1l >>> 0) + (t2l >>> 0);
    ah = (t1h + t2h + Math.floor(ab / 0x100000000)) | 0; al = ab | 0;
  }
  const fin = [ah, al, bh, bl, ch, cl, dh, dl, eh, el, fh, fl, gh, gl, hh, hl];
  for (let i = 0; i < 16; i += 2) {
    const bas = (etat[i + 1] >>> 0) + (fin[i + 1] >>> 0);
    etat[i] = (etat[i] + fin[i] + Math.floor(bas / 0x100000000)) | 0;
    etat[i + 1] = bas | 0;
  }
}
// Les longueurs restent sous 2^53 bits : les 8 octets hauts du champ de longueur de 16 octets sont nuls.
function sha512Depuis(etatInitial, dejaTraite, donnees) {
  const etat = Int32Array.from(etatInitial), o = bourrer(donnees, dejaTraite, 128, 16);
  for (let p = 0; p < o.length; p += 128) compresser512(etat, o, p);
  const sortie = new Uint8Array(64);
  for (let i = 0; i < 16; i++) ecrireMot(sortie, 4 * i, etat[i]);
  return sortie;
}
export const sha512 = (octets) => sha512Depuis(IV512, 0, enOctets(octets, 'sha512'));

// ——— L'adresse compressée ADRSc (FIPS 205, § 11.2) ———
// 22 octets : couche (1) ‖ arbre (8) ‖ type (1) ‖ mot 1 (4) ‖ mot 2 (4) ‖ mot 3 (4). Pour la clé publique, couche = d − 1
// et arbre = 0, toujours (algorithme 18). Selon le type, les mots 1 à 3 sont : paire de clés, chaîne, crochet de hachage
// (WOTS_HASH) ; paire de clés, 0, 0 (WOTS_PK) ; 0, hauteur, indice (TREE) ; paire de clés, chaîne, 0 (WOTS_PRF).
function adrsc(type, m1, m2, m3) {
  const o = new Uint8Array(22);
  o[0] = COUCHE_HAUTE;   // octets 1 à 8 : l'arbre, nul
  o[9] = type;
  ecrireMot(o, 10, m1); ecrireMot(o, 14, m2); ecrireMot(o, 18, m3);
  return o;
}
// Les mêmes 22 octets, posés en tête d'un bloc SHA-256 (W256[0..4] et la moitié haute de W256[5]). Le préfixe
// PK.seed ‖ 40 zéros est déjà dans le midstate ; le bloc porte ADRSc (22) ‖ M (24) ‖ 0x80 ‖ zéros ‖ longueur.
// Longueur totale : 64 + 22 + 24 = 110 octets = 880 bits. M commence à l'octet 22 : décalé de 16 bits sur les mots.
function poserAdresse(type, m1, m2, m3) {
  const w = W256;
  w[0] = COUCHE_HAUTE << 24;
  w[1] = 0;
  w[2] = (type << 16) | (m1 >>> 16);
  w[3] = (m1 << 16) | (m2 >>> 16);
  w[4] = (m2 << 16) | (m3 >>> 16);
  return (m3 & 0xffff) << 16;   // la moitié haute de W256[5]
}
function poserMessage(haut5, m, i) {   // m[i..i+5] : les 24 octets du message, en 6 mots
  const w = W256;
  w[5] = haut5 | (m[i] >>> 16);
  w[6] = (m[i] << 16) | (m[i + 1] >>> 16);
  w[7] = (m[i + 1] << 16) | (m[i + 2] >>> 16);
  w[8] = (m[i + 2] << 16) | (m[i + 3] >>> 16);
  w[9] = (m[i + 3] << 16) | (m[i + 4] >>> 16);
  w[10] = (m[i + 4] << 16) | (m[i + 5] >>> 16);
  w[11] = (m[i + 5] << 16) | 0x8000;   // octet 46 : 0x80 (début du bourrage)
  w[12] = 0; w[13] = 0; w[14] = 0; w[15] = 880;
}

// ——— La clé publique ———
// Rend PK.root (24 octets) : xmss_node(SK.seed, 0, h', PK.seed, ADRS(couche d − 1, arbre 0)), algorithmes 5, 6, 9 et 18.
function racineXmss(skSeed, pkSeed) {
  // Les midstates : SHA-256 après PK.seed ‖ toByte(0, 40), SHA-512 après PK.seed ‖ toByte(0, 104).
  const bloc256 = new Uint8Array(64), bloc512 = new Uint8Array(128);
  bloc256.set(pkSeed); bloc512.set(pkSeed);
  const mi256 = Int32Array.from(IV256);
  for (let t = 0; t < 16; t++) W256[t] = mot32(bloc256, 4 * t);
  compresser256(mi256, mi256);
  const mi512 = Int32Array.from(IV512);
  compresser512(mi512, bloc512, 0);
  const H = (adresse, donnees) => {   // H et T_l (§ 11.2.2) : SHA-512, tronqué à n octets
    const m = new Uint8Array(22 + donnees.length);
    m.set(adresse); m.set(donnees, 22);
    return sha512Depuis(mi512, 128, m).subarray(0, N);
  };

  const graine = new Int32Array(MOTS);
  for (let i = 0; i < MOTS; i++) graine[i] = mot32(skSeed, 4 * i);
  const etat = new Int32Array(8);   // la sortie d'une compression ; ses 6 premiers mots sont le résultat tronqué
  const cles = new Uint8Array(LEN * N);   // les 51 bouts de chaîne d'une feuille, pour T_len
  const feuilles = new Array(1 << H_PRIME);

  for (let paire = 0; paire < 1 << H_PRIME; paire++) {
    // wots_pkGen (algorithme 6), xmss_node pour z = 0 (algorithme 9).
    for (let chaine = 0; chaine < LEN; chaine++) {
      // sk = PRF(PK.seed, SK.seed, skADRS), skADRS de type WOTS_PRF avec la même paire et la même chaîne, crochet 0.
      poserMessage(poserAdresse(WOTS_PRF, paire, chaine, 0), graine, 0);
      compresser256(mi256, etat);
      // chain(sk, 0, w − 1, PK.seed, ADRS) (algorithme 5) : w − 1 = 15 appels de F, crochets 0 à 14.
      for (let j = 0; j < W_WOTS - 1; j++) {
        poserMessage(poserAdresse(WOTS_HASH, paire, chaine, j), etat, 0);
        compresser256(mi256, etat);
      }
      for (let i = 0; i < MOTS; i++) ecrireMot(cles, chaine * N + 4 * i, etat[i]);
    }
    // pk = T_len(PK.seed, wotspkADRS, tmp), wotspkADRS de type WOTS_PK, même paire.
    feuilles[paire] = H(adrsc(WOTS_PK, paire, 0, 0), cles);
  }
  // xmss_node pour z ≥ 1 : node = H(PK.seed, ADRS(TREE, hauteur z, indice i), gauche ‖ droite), de bas en haut.
  let niveau = feuilles;
  for (let z = 1; z <= H_PRIME; z++) {
    const suivant = new Array(niveau.length / 2), deux = new Uint8Array(2 * N);
    for (let i = 0; i < suivant.length; i++) {
      deux.set(niveau[2 * i]); deux.set(niveau[2 * i + 1], N);
      suivant[i] = H(adrsc(TREE, 0, z, i), deux);
    }
    niveau = suivant;
  }
  return Uint8Array.from(niveau[0]);
}

function graine(o, nom) {
  if (!(o instanceof Uint8Array) || o.length !== N) throw new TypeError(`SLH-DSA-SHA2-192s : ${nom} doit être un Uint8Array de ${N} octets.`);
  return o;
}
// PK.seed ‖ PK.root (48 octets), le format « raw-public » d'OpenSSL et de Node.
export function publiqueSlhDsa(skSeed, skPrf, pkSeed) {
  graine(skSeed, 'SK.seed'); graine(skPrf, 'SK.prf'); graine(pkSeed, 'PK.seed');
  const pk = new Uint8Array(2 * N);
  pk.set(pkSeed); pk.set(racineXmss(skSeed, pkSeed), N);
  return pk;
}
// SK.seed ‖ SK.prf ‖ PK.seed ‖ PK.root (96 octets), le format « raw-private » qu'OpenSSL et Node acceptent :
// createPrivateKey({ key, format: 'raw-private', asymmetricKeyType: 'slh-dsa-sha2-192s' }).
export function priveeSlhDsa(skSeed, skPrf, pkSeed) {
  const pk = publiqueSlhDsa(skSeed, skPrf, pkSeed), sk = new Uint8Array(4 * N);
  sk.set(skSeed); sk.set(skPrf, N); sk.set(pk, 2 * N);
  return sk;
}
