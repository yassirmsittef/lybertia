// Les signatures du Pays dans le navigateur (WebCrypto, Ed25519) : la même écriture stable et les mêmes enveloppes que
// src/signature.js, pour que le Relais les vérifie à l'identique. Les clés ont le même format que celles du kit des agents et du
// client en ligne de commande (publique : 32 octets bruts en base64url ; privée : PKCS#8 en base64url) : une identité
// créée ici peut servir là-bas, et l'inverse. Ce module marche aussi dans Node (les tests s'en servent).
export function canonique(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonique).join(',')}]`;
  return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonique(v[k])}`).join(',')}}`;
}
const b64 = (octets) => { let t = ''; for (const o of new Uint8Array(octets)) t += String.fromCharCode(o); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const deb64 = (t) => Uint8Array.from(atob(String(t).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export const ed25519Disponible = async () => { try { await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']); return true; } catch { return false; } };
export async function nouvellesCles() {
  const paire = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  return { publique: b64(await crypto.subtle.exportKey('raw', paire.publicKey)), privee: b64(await crypto.subtle.exportKey('pkcs8', paire.privateKey)) };
}
// Une identité collée ou importée : on vérifie sa forme, et que la clé privée signe bien pour la clé publique annoncée.
export async function identiteValide(cles) {
  try {
    if (deb64(cles.publique).length !== 32) return false;
    const e = await envelopper(cles, 'moi', {});
    const pub = await crypto.subtle.importKey('raw', deb64(cles.publique), { name: 'Ed25519' }, false, ['verify']);
    const { signature, ...contenu } = e;
    return crypto.subtle.verify({ name: 'Ed25519' }, pub, deb64(signature), new TextEncoder().encode(canonique(contenu)));
  } catch { return false; }
}
export async function envelopper(cles, action, corps = {}, maintenant = Date.now()) {
  const contenu = { action, corps, installation: cles.publique, le: maintenant, nonce: b64(crypto.getRandomValues(new Uint8Array(12))) };
  const privee = await crypto.subtle.importKey('pkcs8', deb64(cles.privee), { name: 'Ed25519' }, false, ['sign']);
  return { ...contenu, signature: b64(await crypto.subtle.sign({ name: 'Ed25519' }, privee, new TextEncoder().encode(canonique(contenu)))) };
}

// ——— La phrase de secours (la même que dans src/signature.js) : la clé privée en 17 mots, à noter sur papier ———
const CONSONNES = 'bdfghjklmnprstvz', VOYELLES = 'aiou';
const ENTETE_PKCS8 = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20];
const motDe = (n) => CONSONNES[(n >> 12) & 15] + VOYELLES[(n >> 10) & 3] + CONSONNES[(n >> 6) & 15] + VOYELLES[(n >> 4) & 3] + CONSONNES[n & 15];
const nombreDe = (mot) => {
  const i = [CONSONNES.indexOf(mot[0]), VOYELLES.indexOf(mot[1]), CONSONNES.indexOf(mot[2]), VOYELLES.indexOf(mot[3]), CONSONNES.indexOf(mot[4])];
  if (mot.length !== 5 || i.some((x) => x < 0)) throw new Error(`« ${mot} » n’est pas un mot de la phrase de secours.`);
  return (i[0] << 12) | (i[1] << 10) | (i[2] << 6) | (i[3] << 4) | i[4];
};
const controle = async (graine) => { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', graine)); return (h[0] << 8) | h[1]; };
export async function phraseDeSecours(cles) {
  const graine = deb64(cles.privee).slice(-32);
  const mots = [];
  for (let i = 0; i < 32; i += 2) mots.push(motDe((graine[i] << 8) | graine[i + 1]));
  return [...mots, motDe(await controle(graine))].join(' ');
}
export async function clesDepuisPhrase(phrase) {
  const mots = String(phrase || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (mots.length !== 17) throw new Error(`La phrase de secours compte 17 mots (reçu : ${mots.length}).`);
  const graine = new Uint8Array(32);
  mots.slice(0, 16).forEach((m, i) => { const n = nombreDe(m); graine[i * 2] = n >> 8; graine[i * 2 + 1] = n & 255; });
  if (nombreDe(mots[16]) !== await controle(graine)) throw new Error('Phrase de secours incorrecte : un mot est mal copié.');
  const pkcs8 = new Uint8Array([...ENTETE_PKCS8, ...graine]);
  // La clé publique se déduit de la clé privée : le navigateur la donne dans son écriture JWK (champ « x »).
  const privee = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, true, ['sign']);
  const { x } = await crypto.subtle.exportKey('jwk', privee);
  return { publique: x, privee: b64(pkcs8) };
}
