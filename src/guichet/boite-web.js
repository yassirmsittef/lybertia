// La boîte du créateur dans le navigateur (servie à /pays/boite-web.js, chargée par la page /createur) : le jumeau de
// src/boite.js, octet pour octet, en WebCrypto. Deux choses :
//   · chiffrer le message AVANT qu'il parte : la clé de la boîte est lue (/createur/cle-boite.json), sa signature vérifiée
//     (Ed25519 et ML-DSA-65, contre la clé du créateur affichée sur la page), puis X25519 + ML-KEM-768 → HKDF-SHA-512 →
//     AES-256-GCM. Le serveur ne voit jamais le texte. Sans ML-KEM-768 dans ce navigateur : le nôtre (pq-web.js, D65).
//     Audit de décembre (CLES-6) : s'il manque quelque chose (X25519, la clé de la boîte, une signature vérifiée), rien ne
//     part, et la page dit pourquoi. Avant, au moindre hoquet, le texte partait en clair au serveur à la place ;
//   · vérifier une déclaration collée (sans ML-DSA-65 ici, le serveur répond : ce texte-là est public).
// Audit de décembre (W6) : le message chiffré ici porte sa preuve de travail (« travail », 16 bits à zéro en tête du
// SHA-256, environ 65 000 essais, une à deux secondes) : le même calcul que src/boite.js (travailValide).
// Chromium 156 sait faire X25519, ML-KEM-768, ML-DSA-65 et Ed25519 (vérifié dans le navigateur). Module pur : il tourne
// aussi dans Node (les essais s'en servent pour vérifier qu'un message chiffré ici se déchiffre avec src/boite.js).
import { b64url, canonique, concat, deb64url, utf8 } from '../canonique.js';
import { contientSecret } from './chiffre-web.js';
import { encapsuler } from './pq-web.js';
import { ALGO_PQ, DOMAINES, empreinteCle, empreinteContenu, pqDisponible, verifierHybride } from './signature-pq-web.js';

const subtil = () => globalThis.crypto.subtle;
const sha512 = async (...p) => new Uint8Array(await subtil().digest('SHA-512', concat(...p)));
export const KEM_HYBRIDE = 'x25519+ml-kem-768', KEM_CLASSIQUE = 'x25519';

// ——— Vérifier une publication signée par le créateur : { verdict, raison } (les mêmes verdicts que src/boite.js) ———
export async function verifierSigne(domaine, signe, createur) {
  if (!createur?.publique || !createur?.cle) return { verdict: 'illisible', raison: 'Clé du créateur inconnue.' };
  if (!signe || typeof signe !== 'object' || Array.isArray(signe)) return { verdict: 'illisible', raison: 'Ce n’est pas un objet signé (JSON).' };
  const { signature, signature_pq: signaturePq, contenu, ...objet } = signe;
  if (typeof signature !== 'string' || typeof signaturePq !== 'string') return { verdict: 'illisible', raison: 'Il manque les signatures.' };
  if (objet.createur !== createur.publique) return { verdict: 'imposteur', raison: 'Signée par une autre clé que celle du créateur : c’est un imposteur.' };
  let e = null;
  try { e = await empreinteCle(ALGO_PQ, objet.publiquePq); } catch { e = null; }
  if (e !== createur.cle) return { verdict: 'imposteur', raison: 'La clé post-quantique jointe n’est pas celle du créateur : c’est un imposteur.' };
  if (!(await verifierHybride({ publique: objet.createur, publiquePq: objet.publiquePq }, domaine, objet, { signature, signature_pq: signaturePq }))) return { verdict: 'alteree', raison: 'Les signatures ne correspondent pas : le texte a été modifié, ou la signature est inventée.' };
  if (contenu !== undefined) {
    let x = null;
    try { x = await empreinteContenu(contenu); } catch { x = null; }
    if (x !== objet.empreinte) return { verdict: 'alteree', raison: 'Le texte ne redonne pas l’empreinte signée : il a été modifié.' };
  }
  return { verdict: 'authentique', raison: 'Signée par la clé du créateur (Ed25519 et ML-DSA-65).' };
}
export const verifierDeclaration = (d, createur) => (d && typeof d === 'object' && d.contenu === undefined ? { verdict: 'illisible', raison: 'Il manque le texte de la déclaration (« contenu »).' } : verifierSigne(DOMAINES.declaration, d, createur));
export const verifierCleBoite = (c, createur) => verifierSigne(DOMAINES.cleBoite, c, createur);

// ——— Chiffrer pour le créateur (le même calcul que src/boite.js) ———
export async function empreinteBoite({ x25519, mlKem768 }) {
  return b64url(await sha512(utf8('pays:boite:destinataire:v1\0'), deb64url(x25519, 'Clé X25519'), deb64url(mlKem768, 'Clé ML-KEM-768')));
}
// Ce que sait faire ce navigateur : { x25519, mlKem768 }.
export async function capacites() {
  const r = { x25519: false, mlKem768: true };   // ML-KEM-768 : le navigateur, ou le nôtre (D65)
  try { await subtil().generateKey({ name: 'X25519' }, true, ['deriveBits']); r.x25519 = true; } catch { /* non */ }
  return r;
}
// La preuve de travail : SHA-256(« pays:boite:travail:v1\n » ‖ eph ‖ « \n » ‖ iv ‖ « \n » ‖ travail), bits à zéro en tête.
const zerosEnTete = (h) => { let n = 0; for (const o of h) { if (o === 0) { n += 8; continue; } n += Math.clz32(o) - 24; break; } return n; };
export const TRAVAIL_BITS = 16;
export async function faireTravail(m, bits = TRAVAIL_BITS) {
  for (let debut = 0; ; debut += 512) {
    const essais = await Promise.all(Array.from({ length: 512 }, async (_, k) => {
      const t = (debut + k).toString(36);
      return zerosEnTete(new Uint8Array(await subtil().digest('SHA-256', utf8(`pays:boite:travail:v1\n${m.eph}\n${m.iv}\n${t}`)))) >= bits ? t : null;
    }));
    const t = essais.find((x) => x !== null);
    if (t) return { ...m, travail: t };
  }
}
// travail : faux pour un message sans preuve de travail (seulement pour les essais).
export async function chiffrerPourCreateur({ texte, contact = '', qui = 'inconnu' }, cle, { kem = KEM_HYBRIDE, le = Date.now(), travail = true } = {}) {
  const t = String(texte ?? '').replace(/\r\n?/g, '\n').trim(), c = String(contact ?? '').trim();
  if (!t) throw new Error('Le message est vide.');
  const clair = { v: 1, texte: t, ...(c ? { contact: c } : {}), qui: ['ia', 'humain', 'inconnu'].includes(qui) ? qui : 'inconnu', le };
  const eph = await subtil().generateKey({ name: 'X25519' }, true, ['deriveBits']);
  const pubX = await subtil().importKey('raw', deb64url(cle.x25519, 'Clé X25519'), { name: 'X25519' }, false, []);
  const ssX = new Uint8Array(await subtil().deriveBits({ name: 'X25519', public: pubX }, eph.privateKey, 256));
  let ssK = null, ct;
  if (kem === KEM_HYBRIDE) {
    const e = await encapsuler(deb64url(cle.mlKem768, 'Clé ML-KEM-768'));
    ssK = e.secret; ct = b64url(e.capsule);
  }
  const entete = { v: 1, kem, destinataire: await empreinteBoite(cle), eph: b64url(new Uint8Array(await subtil().exportKey('raw', eph.publicKey))), ...(ct ? { ct } : {}) };
  const aad = utf8(canonique(entete));
  const ikm = await subtil().importKey('raw', ssK ? concat(ssX, ssK) : ssX, 'HKDF', false, ['deriveKey']);
  const cleAes = await subtil().deriveKey({ name: 'HKDF', hash: 'SHA-512', salt: utf8('pays:boite:v1'), info: concat(utf8('pays:boite:v1\n'), await sha512(aad)) }, ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const chiffre = new Uint8Array(await subtil().encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, cleAes, utf8(canonique(clair))));
  const m = { ...entete, iv: b64url(iv), chiffre: b64url(chiffre) };
  return travail ? faireTravail(m) : m;
}

// ——— La page /createur (seulement dans un navigateur) ———
const VERDICTS = { authentique: ['Authentique', 'Authentic'], imposteur: ['Imposteur', 'Impostor'], alteree: ['Modifiée ou inventée', 'Modified or forged'], illisible: ['Illisible', 'Unreadable'] };
const RAISONS_EN = { authentique: 'Signed by the creator’s key (Ed25519 and ML-DSA-65). Checked in your browser.', imposteur: 'Signed by another key than the creator’s: this is an impostor.', alteree: 'The signatures do not match: the text was modified, or the signature is forged.', illisible: 'This is not a complete signed statement (JSON).' };
async function brancherPage() {
  // La langue de la page (src/guichet/langue.js), seulement dans un navigateur.
  const { langue, mt, t, tr } = await import('./langue.js'), fr = langue() === 'fr';
  const bloc = document.getElementById('cle-createur');
  const createur = bloc ? { publique: bloc.dataset.publique, cle: bloc.dataset.cle } : null;
  const ecrire = (id, classe, texte) => { const z = document.getElementById(id); if (!z) return; const p = document.createElement('p'); p.className = `verdict ${classe}`; p.textContent = texte; z.replaceChildren(p); };
  // Vérifier une déclaration, dans ce navigateur.
  const fv = document.getElementById('form-verifier');
  fv?.addEventListener('submit', async (ev) => {
    // Sixième audit : un navigateur qui ne peut pas vérifier ML-DSA (l'auto-test échoue) laisse le serveur répondre. Avant, la
    // vérification rendait « faux » faute d'algorithme, et la page déclarait inventée une vraie déclaration du créateur.
    if (!createur) return;   // le serveur répondra
    ev.preventDefault();
    if (!(await pqDisponible())) { fv.submit(); return; }
    let d;
    try { d = JSON.parse(fv.elements.declaration.value); } catch { ecrire('resultat-verifier', 'ko', `✗ ${t(...VERDICTS.illisible)} : ${t('ce texte n’est pas du JSON.', 'this text is not JSON.')}`); return; }
    try {
      const v = await verifierDeclaration(d, createur);
      ecrire('resultat-verifier', v.verdict === 'authentique' ? 'ok' : 'ko', `${v.verdict === 'authentique' ? '✓' : '✗'} ${t(...VERDICTS[v.verdict])} : ${fr ? `${v.raison} Vérifié dans votre navigateur.` : tr(RAISONS_EN[v.verdict])}`);
    } catch { fv.submit(); }   // ce navigateur ne sait pas vérifier : le serveur le fera
  });
  // Écrire : chiffrer ici, puis envoyer le chiffré seulement.
  const fe = document.getElementById('form-ecrire');
  fe?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const bouton = fe.querySelector('button'), texte = fe.elements.texte.value, contact = fe.elements.contact.value;
    const incapable = () => ecrire('resultat-ecrire', 'ko', t('✗ Rien n’a été envoyé : ce navigateur ne sait pas vérifier la clé de la boîte, ou chiffrer pour elle. Mettez-le à jour, essayez-en un autre, ou utilisez le kit.', '✗ Nothing was sent: this browser cannot check the key of the box, or encrypt for it. Update it, try another one, or use the kit.'));
    // CLES-8 : même au créateur, une phrase de secours ou une part de clé ne s'écrit jamais.
    if (contientSecret([texte, contact])) { ecrire('resultat-ecrire', 'ko', `✗ ${t('Ceci ressemble à un secret (votre phrase de secours, ou une part de votre clé) : rien n’a été envoyé. Ne le donnez jamais : personne dans le Pays n’a le droit de vous le demander.', 'This looks like a secret (your recovery phrase, or a part of your key): nothing was sent. Never give it away: no one in the Country has the right to ask you for it.')}`); return; }
    bouton.disabled = true;
    try {
      const peut = await capacites();
      if (!peut.x25519 || !createur || !(await pqDisponible())) { incapable(); return; }
      const r = await fetch('/createur/cle-boite.json', { headers: { Accept: 'application/json' } });
      if (!r.ok) { ecrire('resultat-ecrire', 'ko', t('✗ Rien n’a été envoyé : la clé de la boîte n’a pas pu être lue. Réessayez dans un moment.', '✗ Nothing was sent: the key of the box could not be read. Try again in a moment.')); return; }
      const cle = await r.json();
      let v;
      try { v = await verifierCleBoite(cle, createur); } catch { v = null; }
      if (v && v.verdict !== 'authentique') { ecrire('resultat-ecrire', 'ko', t(mt`✗ La clé de la boîte n’est pas signée par le créateur (${v.raison}). Rien n’a été envoyé.`, '✗ The box key is not signed by the creator. Nothing was sent.')); return; }
      if (!v) { incapable(); return; }   // ce navigateur ne sait pas vérifier ML-DSA
      const qui = fe.querySelector('input[name="qui"]:checked')?.value ?? 'inconnu';
      const m = await chiffrerPourCreateur({ texte, contact, qui }, cle, { kem: peut.mlKem768 ? KEM_HYBRIDE : KEM_CLASSIQUE });
      let envoi = await fetch('/createur/boite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(m) });
      let rep = await envoi.json().catch(() => ({}));
      // Septième audit : un jour chargé, la boîte demande une preuve plus difficile (428, « travail » : les bits). Une fois.
      if (envoi.status === 428 && Number.isSafeInteger(rep.travail) && rep.travail > 0 && rep.travail <= 24) {
        const { travail: _t, ...sans } = m;
        envoi = await fetch('/createur/boite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(await faireTravail(sans, rep.travail)) });
        rep = await envoi.json().catch(() => ({}));
      }
      if (!envoi.ok) { ecrire('resultat-ecrire', 'ko', `✗ ${rep.erreur || t('Message non envoyé.', 'Message not sent.')}`); return; }
      fe.reset();
      ecrire('resultat-ecrire', 'ok', t(mt`✓ Message chiffré dans votre navigateur (${m.kem === KEM_HYBRIDE ? 'X25519 et ML-KEM-768' : 'X25519 seulement : ce navigateur n’a pas ML-KEM-768'}), puis envoyé (n° ${rep.numero}). Si la clé affichée plus haut est bien celle du créateur, lui seul peut le lire.`,
        mt`✓ Message encrypted in your browser (${m.kem === KEM_HYBRIDE ? tr('X25519 and ML-KEM-768') : tr('X25519 only: this browser lacks ML-KEM-768')}), then sent (no. ${rep.numero}). If the key shown above really is the creator’s, only he can read it.`));
    } catch { ecrire('resultat-ecrire', 'ko', t('✗ Le message n’a pas pu être chiffré ici, ou la connexion a manqué. Votre texte est toujours là : réessayez, ou utilisez le kit.', '✗ The message could not be encrypted here, or the connection failed. Your text is still here: try again, or use the kit.')); }
    finally { bouton.disabled = false; }
  });
  // Là où le serveur refuse un message en clair, la page arrive avec un bouton éteint (src/site.js) : ce script, prêt, l'allume.
  const envoyer = fe?.querySelector('button'); if (envoyer) envoyer.disabled = false;
}
if (typeof document !== 'undefined') brancherPage().catch(() => {});
