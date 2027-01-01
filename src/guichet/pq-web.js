// Le choix du moteur post-quantique dans le navigateur (D65) : l'algorithme du navigateur s'il l'a (Chrome, Edge : une clé que même
// la page ne peut pas lire), sinon le nôtre (src/guichet/pq-logiciel.js : Safari, l'iPhone, l'iPad, Firefox).
//
// Une clé « logicielle » ne peut pas être une CryptoKey. On ne garde que sa graine, chiffrée par une clé AES-256-GCM non
// extractible propre à elle ; elle n'est ouverte que le temps d'un geste, puis effacée. Ce que ça vaut, sans l'embellir : la graine
// ne traîne pas en clair dans la base du navigateur, mais un script étranger qui tournerait dans la page pourrait la faire ouvrir et
// l'emporter. La clé Ed25519, elle, reste non extractible partout, et tout acte protégé demande les DEUX signatures : emporter
// la moitié post-quantique ne suffit pas pour agir ailleurs au nom de quelqu'un.
import { b64url } from '../canonique.js';
import { decapsulerMlKem768, encapsulerMlKem768, publiqueMlDsa65, publiqueMlKem768, signerMlDsa65, verifierMlDsa65 } from './pq-logiciel.js';

const S = () => globalThis.crypto.subtle;
const DSA = { name: 'ML-DSA-65' }, KEM = { name: 'ML-KEM-768' };
const hasard = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const o8 = (x) => new Uint8Array(x);

// Ce navigateur sait-il ? Demandé une fois par algorithme, en essayant vraiment (une clé d'essai, sans valeur).
let impose = false; const connus = new Map();
const natif = (algo, graine) => {
  if (impose) return Promise.resolve(false);
  if (!connus.has(algo.name)) connus.set(algo.name, (async () => { try { const usage = algo === DSA ? 'sign' : 'decapsulateBits', c = await S().importKey('raw-seed', new Uint8Array(graine), algo, false, [usage]); await S().getPublicKey(c, [algo === DSA ? 'verify' : 'encapsulateBits']); return true; } catch { return false; } })());
  return connus.get(algo.name);
};
const dsaNatif = () => natif(DSA, 32), kemNatif = () => natif(KEM, 64);
// Prendre notre moteur même si le navigateur a le sien : pour les essais, et si le sien échoue à l'auto-test.
export const imposerLogiciel = (oui = true) => { impose = Boolean(oui); };
// 'navigateur' ou 'page' : qui signe ici (l'interface le dit).
export const moteurPq = async () => ((await dsaNatif()) ? 'navigateur' : 'page');

const logicielle = (cle) => cle !== null && typeof cle === 'object' && typeof cle.logiciel === 'string';
async function enfermer(nom, graine) {
  const cle = await S().generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), iv = hasard(12);
  return { logiciel: nom, iv, chiffre: o8(await S().encrypt({ name: 'AES-GCM', iv }, cle, graine)), cle };
}
async function avecGraine(privee, nom, faire) {
  if (privee.logiciel !== nom) throw new Error(`Clé ${nom} attendue.`);
  const graine = o8(await S().decrypt({ name: 'AES-GCM', iv: privee.iv }, privee.cle, privee.chiffre));
  try { return await faire(graine); } finally { graine.fill(0); }
}
// ——— X25519 ——— Safari 27 range une CryptoKey X25519 dans IndexedDB, puis rend null à la relecture, sans erreur, et perd avec elle
// tout l'objet qui la contient. Là (cles-web.js s'en aperçoit en relisant), sa clé privée est enfermée comme les autres.
const X = { name: 'X25519' };
export const enfermerX25519 = (pkcs8) => enfermer(X.name, pkcs8);
export async function deriverX25519(privee, publique) {
  const tirer = async (cle) => o8(await S().deriveBits({ name: 'X25519', public: publique }, cle, 256));
  return logicielle(privee) ? avecGraine(privee, X.name, async (p) => tirer(await S().importKey('pkcs8', p, X, false, ['deriveBits']))) : tirer(privee);
}

// ——— ML-DSA-65 ——— une paire { privee, publique (base64url) } depuis une graine de 32 octets
export async function paireMlDsa(graine) {
  if (await dsaNatif()) {
    const privee = await S().importKey('raw-seed', graine, DSA, false, ['sign']);
    return { privee, publique: b64url(o8(await S().exportKey('raw-public', await S().getPublicKey(privee, ['verify'])))) };
  }
  return { privee: await enfermer(DSA.name, graine), publique: b64url(publiqueMlDsa65(graine)) };
}
export async function signerMlDsa(privee, message) {
  if (!logicielle(privee)) return o8(await S().sign(DSA, privee, message));
  return avecGraine(privee, DSA.name, (g) => signerMlDsa65(g, message, hasard(32)));
}
export async function verifierMlDsaBrut(publique, message, signature) {
  if (!(await dsaNatif())) return verifierMlDsa65(publique, message, signature);
  return S().verify(DSA, await S().importKey('raw-public', publique, DSA, false, ['verify']), signature, message);   // contexte vide
}

// ——— ML-KEM-768 ——— une paire depuis une graine de 64 octets (d ‖ z)
export async function paireMlKem(graine) {
  if (await kemNatif()) {
    const privee = await S().importKey('raw-seed', graine, KEM, false, ['decapsulateBits']);
    return { privee, publique: b64url(o8(await S().exportKey('raw-public', await S().getPublicKey(privee, ['encapsulateBits'])))) };
  }
  return { privee: await enfermer(KEM.name, graine), publique: b64url(publiqueMlKem768(graine)) };
}
export async function encapsuler(publique) {
  if (!(await kemNatif())) return encapsulerMlKem768(publique, hasard(32));
  const e = await S().encapsulateBits(KEM, await S().importKey('raw-public', publique, KEM, false, ['encapsulateBits']));
  return { secret: o8(e.sharedKey), capsule: o8(e.ciphertext) };
}
export async function decapsuler(privee, capsule) {
  if (!logicielle(privee)) return o8(await S().decapsulateBits(KEM, privee, capsule));
  return avecGraine(privee, KEM.name, (g) => decapsulerMlKem768(g, capsule));
}
