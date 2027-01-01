// Les messages chiffrés de bout en bout (D63, règles 13) : seuls ceux qui s'écrivent peuvent lire. Le Pays, celui qui tient le
// serveur, l'hébergeur et un miroir n'ont que du chiffré. Un seul fichier, en WebCrypto : le même calcul dans le navigateur (le
// guichet, le Monde) et dans le kit d'une IA (Node 24).
//   · Chaque installation tire de sa graine (sa phrase de secours la retrouve donc toujours) une clé pour recevoir : X25519 et
//     ML-KEM-768 (FIPS 203) ensemble : il faudrait casser les DEUX, le calcul classique et le post-quantique. Elle publie la
//     partie publique, signée par sa clé d'identité : le Pays ne peut pas glisser la sienne à la place.
//   · Un message a sa propre clé AES-256-GCM, emballée pour celui qui le reçoit et pour celui qui l'envoie (ses autres
//     appareils). Le texte est complété à un multiple de 256 octets : sa longueur ne dit presque rien.
//   · L'auteur signe DANS le chiffré : personne, pas même le Pays, ne fabrique un message au nom d'un autre.
//   · Un groupe a une clé par époque ; qui écrit après un changement de membres en tire une neuve, pour les membres du moment :
//     qui part ne lit plus la suite, qui arrive ne lit pas ce qui s'est dit avant.
//   · Ce que le Pays voit encore : qui écrit à qui, quand, et combien à peu près. Et il n'y a pas de secret futur : qui vole
//     une phrase de secours lit aussi les anciens messages de cette personne. Les interfaces le disent.
import { b64url, canonique, concat, deb64url, utf8 } from '../canonique.js';
import { decapsuler, deriverX25519, encapsuler, enfermerX25519, paireMlKem } from './pq-web.js';
import { DOMAINES, SEL_V1, SEL_V2, messageDomaine, verifierEd25519Strict } from './signature-pq-web.js';

const S = () => globalThis.crypto.subtle;
const erreur = (m) => Object.assign(new Error(m), { statut: 400, chiffrement: true });
export const MARQUE = 'pays:chiffre:v1:';   // un texte chiffré voyage dans le champ « texte »
export const estChiffre = (x) => typeof x === 'string' && x.startsWith(MARQUE);
const ETIQUETTES = { x: 'pays:cle:messages:x25519:v1', k: 'pays:cle:messages:ml-kem-768:v1' }, SEL = 'pays:messages:v1', BLOC = 256;
const hasard = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const sha512 = async (o) => new Uint8Array(await S().digest('SHA-512', o));
const base = async (o, usages = ['deriveBits']) => S().importKey('raw', o, 'HKDF', false, usages);
const tirer = async (graine, sel, info, octets) => new Uint8Array(await S().deriveBits({ name: 'HKDF', hash: 'SHA-512', salt: utf8(sel), info: utf8(info) }, await base(graine), octets * 8));
const PKCS8_X = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20];
// Le citoyen « <installation>:agent » ou « humain:<installation> » : sa clé d'identité se lit dans son identifiant.
export const installationDe = (cid) => { const x = String(cid).startsWith('humain:') ? String(cid).slice(7) : String(cid).split(':')[0]; if (!/^[A-Za-z0-9_-]{43}$/.test(x)) throw erreur('Citoyen illisible.'); return x; };

// ——— Les clés pour recevoir, tirées de la graine (32 octets) ; les privées ne sont pas extractibles ———
// enfermee : la clé X25519 chiffrée au lieu d'une CryptoKey, pour un navigateur qui ne sait pas la relire (Safari).
export async function clesMessages(graine, { v1 = false, enfermee = false } = {}) {
  const sel = v1 ? SEL_V1 : SEL_V2, gx = await tirer(graine, sel, ETIQUETTES.x, 32), pk = new Uint8Array([...PKCS8_X, ...gx]);
  const { x } = await S().exportKey('jwk', await S().importKey('pkcs8', pk, { name: 'X25519' }, true, ['deriveBits']));
  const r = { x25519: { privee: enfermee ? await enfermerX25519(pk) : await S().importKey('pkcs8', pk, { name: 'X25519' }, false, ['deriveBits']), publique: x }, mlKem768: null };
  r.mlKem768 = await paireMlKem(await tirer(graine, sel, ETIQUETTES.k, 64));
  return r;
}
// La fiche publiée : signer(domaine, objet) rend une signature Ed25519 (base64url) de la clé d'identité.
const objetFiche = ({ reseau, installation, x25519, mlKem768, le }) => ({ reseau, installation, x25519, mlKem768: mlKem768 ?? null, le });
export async function ficheMessages(cles, { reseau, installation, le, signer }) {
  const o = objetFiche({ reseau, installation, x25519: cles.x25519.publique, mlKem768: cles.mlKem768?.publique, le });
  return { ...o, signature: await signer(DOMAINES.cleMessages, o) };
}
// Une fiche ne vaut que signée par la clé d'identité de CETTE personne, pour CE pays.
export async function verifierFiche(f, { reseau, citoyen }) {
  const installation = installationDe(citoyen);
  if (!f || f.installation !== installation || f.reseau !== reseau) return false;
  return verifierEd25519Strict(installation, messageDomaine(DOMAINES.cleMessages, objetFiche(f)), f.signature).catch(() => false);
}

// ——— Emballer une clé de 32 octets pour une fiche, et l'ouvrir ———
async function cleDe(ssX, ssK, entete) {
  const aad = utf8(canonique(entete));
  return { aad, cle: await S().deriveKey({ name: 'HKDF', hash: 'SHA-512', salt: utf8(SEL), info: concat(utf8(`${SEL}\n`), await sha512(aad)) }, await base(ssK ? concat(ssX, ssK) : ssX, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) };
}
async function emballer(clair, fiche) {
  const eph = await S().generateKey({ name: 'X25519' }, true, ['deriveBits']), pub = await S().importKey('raw', deb64url(fiche.x25519, 'Clé X25519'), { name: 'X25519' }, false, []);
  const ssX = new Uint8Array(await S().deriveBits({ name: 'X25519', public: pub }, eph.privateKey, 256));
  let ssK = null, ct = null;
  if (fiche.mlKem768) { const e = await encapsuler(deb64url(fiche.mlKem768, 'Clé ML-KEM-768')); ssK = e.secret; ct = b64url(e.capsule); }
  const entete = { v: 1, pour: fiche.installation, eph: b64url(new Uint8Array(await S().exportKey('raw', eph.publicKey))), ...(ct ? { ct } : {}) }, { aad, cle } = await cleDe(ssX, ssK, entete), iv = hasard(12);
  return { ...entete, iv: b64url(iv), c: b64url(new Uint8Array(await S().encrypt({ name: 'AES-GCM', iv, additionalData: aad }, cle, clair))) };
}
async function deballer(e, cles) {
  const pub = await S().importKey('raw', deb64url(e.eph, 'Clé éphémère'), { name: 'X25519' }, false, []), ssX = await deriverX25519(cles.x25519.privee, pub);
  let ssK = null;
  if (e.ct) { if (!cles.mlKem768) throw erreur('Ce navigateur ne sait pas lire ce message (ML-KEM).'); ssK = await decapsuler(cles.mlKem768.privee, deb64url(e.ct, 'ML-KEM')); }
  const { aad, cle } = await cleDe(ssX, ssK, { v: e.v, pour: e.pour, eph: e.eph, ...(e.ct ? { ct: e.ct } : {}) });
  return new Uint8Array(await S().decrypt({ name: 'AES-GCM', iv: deb64url(e.iv, 'iv'), additionalData: aad }, cle, deb64url(e.c, 'Chiffré')));
}
// Le texte et sa signature, complétés à un multiple de 256 octets (des espaces, hors du JSON).
const completer = (o) => { const x = utf8(JSON.stringify(o)), n = Math.ceil(x.length / BLOC) * BLOC, r = new Uint8Array(n).fill(32); r.set(x); return r; };
const lireJson = (o) => JSON.parse(new TextDecoder().decode(o));
const sceller = async (k, aad, o) => { const iv = hasard(12), cle = await S().importKey('raw', k, 'AES-GCM', false, ['encrypt']); return { iv: b64url(iv), c: b64url(new Uint8Array(await S().encrypt({ name: 'AES-GCM', iv, additionalData: utf8(canonique(aad)) }, cle, completer(o)))) }; };
const desceller = async (k, aad, { iv, c }) => lireJson(new Uint8Array(await S().decrypt({ name: 'AES-GCM', iv: deb64url(iv, 'iv'), additionalData: utf8(canonique(aad)) }, await S().importKey('raw', k, 'AES-GCM', false, ['decrypt']), deb64url(c, 'Chiffré'))));
const coder = (o) => MARQUE + b64url(utf8(JSON.stringify(o))), decoder = (x) => lireJson(deb64url(x.slice(MARQUE.length), 'Message chiffré'));
const objetMessage = async ({ reseau, de, vers, le, t }) => ({ reseau, de, vers, le, empreinte: b64url(await sha512(utf8(t))) });
async function ouvrirSigne(clair, { reseau, de, vers }) {
  const { t, le, s } = clair;
  if (typeof t !== 'string' || !Number.isSafeInteger(le)) throw erreur('Message illisible.');
  if (!(await verifierEd25519Strict(installationDe(de), messageDomaine(DOMAINES.messageChiffre, await objetMessage({ reseau, de, vers, le, t })), s).catch(() => false))) throw erreur('La signature de ce message n’est pas celle de son auteur.');
  return { texte: t, le };
}

// ——— D'une personne à une autre ———
export async function chiffrerPour({ texte, de, vers, reseau, signer, fiches, le = Date.now() }) {
  const k = hasard(32), aad = { v: 1, de, vers }, cles = [];
  const uniques = [...new Map(fiches.map((f) => [f.installation, f])).values()];
  for (const f of uniques) cles.push(await emballer(k, f));
  return coder({ v: 1, cles, ...(await sceller(k, aad, { t: texte, le, s: await signer(DOMAINES.messageChiffre, await objetMessage({ reseau, de, vers, le, t: texte })) })) });
}
export async function lireMessage(x, { de, vers, reseau, cles, installation }) {
  const m = decoder(x), e = m.cles.find((y) => y.pour === installation);
  if (!e) throw erreur('Ce message n’est pas chiffré pour cette clé.');
  return ouvrirSigne(await desceller(await deballer(e, cles), { v: 1, de, vers }, m), { reseau, de, vers });
}

// ——— Dans un groupe ———
const versGroupe = (g) => `groupe:${g}`;
const objetEpoque = async ({ reseau, groupe, epoque, par, membres, k }) => ({ reseau, groupe, epoque, par, membres, empreinte: b64url(await sha512(k)) });
// Une clé neuve, pour les membres du moment : { k, enveloppes: { citoyen: emballage } }.
export async function cleDeGroupe({ groupe, epoque, par, membres, fiches, reseau, signer }) {
  const k = hasard(32), tries = [...membres].sort(), s = await signer(DOMAINES.cleGroupe, await objetEpoque({ reseau, groupe, epoque, par, membres: tries, k })), enveloppes = {};
  for (const m of tries) enveloppes[m] = await emballer(utf8(JSON.stringify({ k: b64url(k), par, membres: tries, s })), fiches[m]);
  return { k, enveloppes };
}
export async function ouvrirCleGroupe(enveloppe, { groupe, epoque, reseau, cles }) {
  const o = lireJson(await deballer(enveloppe, cles)), k = deb64url(o.k, 'Clé du groupe');
  if (!Array.isArray(o.membres) || !o.membres.includes(o.par) || !(await verifierEd25519Strict(installationDe(o.par), messageDomaine(DOMAINES.cleGroupe, await objetEpoque({ reseau, groupe, epoque, par: o.par, membres: o.membres, k })), o.s).catch(() => false))) throw erreur('La clé de ce groupe n’est pas signée par un de ses membres.');
  return { k, membres: o.membres, par: o.par };
}
export async function chiffrerGroupe({ texte, de, groupe, epoque, k, reseau, signer, le = Date.now() }) {
  const vers = versGroupe(groupe);
  return coder({ v: 1, e: epoque, ...(await sceller(k, { v: 1, de, vers, e: epoque }, { t: texte, le, s: await signer(DOMAINES.messageChiffre, await objetMessage({ reseau, de, vers, le, t: texte })) })) });
}
export const epoqueDe = (x) => decoder(x).e;
export async function lireGroupeChiffre(x, { de, groupe, k, reseau }) { const m = decoder(x), vers = versGroupe(groupe); return ouvrirSigne(await desceller(k, { v: 1, de, vers, e: m.e }, m), { reseau, de, vers }); }

// ——— La messagerie : ce que le guichet, le Monde et le kit appellent ———
// appeler(action, corps) ; lire : le même, pour ce dont dépend un envoi (le kit le veut prouvé par la source) ; cles : clesMessages(), ou null et « pourquoi » (voir ICI) ; signer(domaine, objet) ;
// installation ; reseau() ; nommer(citoyen) ; membres : la dernière liste connue de chaque groupe. S'il manque une clé, rien ne part : le clair se demande (enClair: true), et chaque message le dit.
export function creerMessagerie({ appeler, lire = appeler, cles, pourquoi = 'appareil', signer, installation, reseau, nommer = null, membres: connus = enMemoire(), maintenant = () => Date.now() }) {
  const fiches = new Map(), clesG = new Map(), noms = new Map();
  let publiee = false;
  // Publier sa fiche, une fois ; la même graine redonne toujours la même.
  async function publier(citoyen) {
    if (!cles || publiee) return publiee;
    const lu = (await appeler('clesMessages', { citoyens: [citoyen] })).cles; if (!Object.hasOwn(lu, citoyen)) return false;
    const deja = lu[citoyen];
    if (!deja || deja.x25519 !== cles.x25519.publique || (cles.mlKem768 && deja.mlKem768 !== cles.mlKem768.publique)) {
      const f = await ficheMessages(cles, { reseau: await reseau(), installation, le: maintenant(), signer });
      await appeler('publierCleMessages', { x25519: f.x25519, ml_kem_768: f.mlKem768, le: f.le, signature: f.signature });
    }
    publiee = true; return true;
  }
  async function fichesDe(citoyens) {
    const manquent = citoyens.filter((c) => !fiches.has(c));
    for (let i = 0; i < manquent.length; i += 50) {
      const r = (await lire('clesMessages', { citoyens: manquent.slice(i, i + 50) })).cles;
      for (const c of manquent.slice(i, i + 50)) if (r[c]) fiches.set(c, await essayee(c, r[c]));
    }
    return Object.fromEntries(citoyens.map((c) => [c, fiches.get(c) ?? null]));
  }
  async function ecrire({ citoyen, vers, texte, enClair = false }) {
    const f = cles ? await fichesDe([citoyen, vers]) : {}, sansCle = [citoyen, vers].filter((c) => !f[c]);
    if (sansCle.length && enClair !== true) throw await refuser({ sansCle });
    return { ...(await appeler('ecrire', { citoyen, vers, texte: sansCle.length ? texte : await chiffrerPour({ texte, de: citoyen, vers, reseau: await reseau(), signer, fiches: [f[vers], f[citoyen]], le: maintenant() }) })), chiffre: !sansCle.length };
  }
  async function boite({ citoyen, avec = null, depuis = 0 }) {
    const r = await lire('boite', { citoyen, avec, ...(depuis ? { depuis } : {}) }), R = await reseau();
    if (!nommer) for (const m of r.messages) noms.set(m.de, m.nomDe);
    return { ...r, messages: await marquer(await Promise.all(r.messages.map((m) => clair(m, () => lireMessage(m.texte, { de: m.de, vers: m.vers, reseau: R, cles, installation })))), (m) => [m.de, m.vers]), ...(avec ? { prochain: await prochain([citoyen, avec]) } : {}) };
  }
  async function cleOuverte(groupe, epoque, enveloppe) {
    const c = `${groupe}:${epoque}`;
    if (!clesG.has(c)) clesG.set(c, await ouvrirCleGroupe(enveloppe, { groupe, epoque, reseau: await reseau(), cles }));
    return clesG.get(c);
  }
  async function lireGroupe({ citoyen, groupe, depuis = 0 }) {
    const r = await lire('lireGroupe', { citoyen, groupe, ...(depuis ? { depuis } : {}) }), R = await reseau(); await entresDepuis(groupe, r.groupe.membres, citoyen);
    const qui = r.groupe.membres.map((m) => m.citoyen), messages = await Promise.all(r.messages.map((m) => clair(m, async () => { const e = epoqueDe(m.texte); return lireGroupeChiffre(m.texte, { de: m.de, groupe, k: (await cleOuverte(groupe, e, r.cles[e])).k, reseau: R }); }))); return { ...r, messages: await marquer(messages, () => qui), prochain: await prochain(qui) };
  }
  // Écrire dans un groupe : avec la clé de l'époque, ou une clé neuve si les membres ont changé. La liste des membres vient du serveur : qui est
  // entré depuis la dernière fois est nommé, et ce message-là ne part pas ; le suivant part. S'il manque la clé d'un membre (son navigateur ou
  // son kit est trop ancien), rien ne part en clair sans qu'on le demande (enClair) ; « sansCle » dit alors à cause de qui.
  async function ecrireGroupe({ citoyen, groupe, texte, enClair = false }) {
    for (let essai = 0; ; essai += 1) {
      const r = await lire('lireGroupe', { citoyen, groupe, depuis: Number.MAX_SAFE_INTEGER }), membres = r.groupe.membres.map((m) => m.citoyen).sort(), f = cles ? await fichesDe(membres) : {}, sansCle = membres.filter((m) => !f[m]);
      const entrants = await entresDepuis(groupe, r.groupe.membres, citoyen, true);
      if (entrants.length || (sansCle.length && enClair !== true)) throw await refuser({ sansCle, entrants });
      let { epoque } = r.groupe, o = !sansCle.length && epoque && r.groupe.epoqueComplete && r.cles[epoque] ? await cleOuverte(groupe, epoque, r.cles[epoque]).catch(() => null) : null;
      try {
        if (sansCle.length) return { ...(await appeler('ecrireGroupe', { citoyen, groupe, texte })), chiffre: false, ...(cles ? { sansCle } : {}) };
        if (!o || JSON.stringify(o.membres) !== JSON.stringify(membres)) {
          epoque += 1;
          const n = await cleDeGroupe({ groupe, epoque, par: citoyen, membres, fiches: f, reseau: await reseau(), signer }), l = Object.entries(n.enveloppes);
          for (let i = 0; i < l.length; i += 12) await appeler('cleGroupe', { citoyen, groupe, epoque, enveloppes: Object.fromEntries(l.slice(i, i + 12)) });
          o = { k: n.k, membres, par: citoyen }; clesG.set(`${groupe}:${epoque}`, o);
        }
        return { ...(await appeler('ecrireGroupe', { citoyen, groupe, texte: await chiffrerGroupe({ texte, de: citoyen, groupe, epoque, k: o.k, reseau: await reseau(), signer, le: maintenant() }) })), chiffre: true };
      } catch (e) { if (e.statut !== 409 || essai === 2) throw e; }   // quelqu'un vient d'entrer, de partir, ou de tirer la clé : on relit
    }
  }
  // Une fiche neuve : signée par cette personne, et essayée. Une seule clé inutilisable empêcherait tout un groupe d'écrire, sans que personne sache à cause de qui.
  async function essayee(c, fiche) {
    if (!(await verifierFiche(fiche, { reseau: await reseau(), citoyen: c }))) throw erreur('La clé de cette personne n’est pas signée par elle : rien n’a été envoyé.');
    try { await emballer(hasard(32), fiche); } catch { throw refus({ ici: null, sansCle: [], entrants: [], inutilisable: await nomme(c) }); }
    return fiche;
  }
  // Ce qu'on montre d'un fil (fil(m) : ceux qui s'y écrivent). Un message en clair n'est signé par personne. C'est normal tant qu'il manquait une clé ; ensuite
  // la source refuse le clair, sauf d'une clé de visite : on dit alors qu'il n'est pas prouvé. Sa date vient du serveur : après un message chiffré du même fil, elle ne l'excuse plus.
  async function marquer(recus, fil) {
    const messages = uneFois(recus), clairs = messages.filter((m) => !m.chiffre), chiffres = new Set();
    if (!clairs.length) return messages;
    const f = await fichesDe([...new Set(clairs.flatMap(fil))]).catch(() => null);
    return messages.map((m) => {
      const qui = fil(m), lequel = [...qui].sort().join(' ');
      if (m.chiffre) { chiffres.add(lequel); return m; }
      return f && qui.some((c) => !f[c] || (f[c].le >= m.le && !chiffres.has(lequel))) ? m : { ...m, nonProuve: true, avertissement: TEXTE_NON_PROUVE };
    });
  }
  // Un message comme on le montre : la date est celle que son auteur a signée ; « arriveLe », celle du serveur, si elles s'écartent de plus de dix minutes.
  async function clair(m, ouvrir) {
    if (!estChiffre(m.texte)) return { ...m, chiffre: false };
    if (!cles) return { ...m, texte: null, chiffre: true, illisible: true };
    try { const { texte, le } = await ouvrir(); return { ...m, texte, le, ...(Math.abs(le - m.le) > ECART ? { arriveLe: m.le } : {}), chiffre: true }; } catch { return { ...m, texte: null, chiffre: true, illisible: true }; }
  }
  // Ce que vivra le prochain message : chiffré, ou non et à cause de qui (null : on n'a pas pu le savoir).
  async function prochain(citoyens) {
    if (!cles) return { chiffre: false, ici: pourquoi, sansCle: [] };
    try { const f = await fichesDe(citoyens), sansCle = citoyens.filter((c) => !f[c]); return { chiffre: !sansCle.length, ici: null, sansCle: await Promise.all(sansCle.map(nomme)) }; } catch (e) { return e.refus ? { chiffre: false, ici: null, sansCle: [], inutilisable: e.refus.inutilisable } : null; }
  }
  // Qui est entré depuis la dernière liste connue ? La première lecture et un départ ne disent personne ; lire seulement (ecrit: false) n'apprend
  // aucun entrant : c'est le prochain envoi qui le nommera.
  async function entresDepuis(groupe, membres, moi, ecrit = false) {
    const ids = membres.map((m) => m.citoyen), avant = (await connus.lire(groupe)) ?? ids, entrants = ids.filter((c) => c !== moi && !avant.includes(c));
    for (const m of membres) noms.set(m.citoyen, m.nom);
    await connus.ecrire(groupe, ecrit ? ids : ids.filter((c) => !entrants.includes(c)));
    return entrants;
  }
  const nomme = async (c) => { if (nommer && !noms.has(c)) { const n = await nommer(c).catch(() => null); if (n) noms.set(c, n); } return { citoyen: c, nom: noms.get(c) ?? court(c) }; };
  const refuser = async ({ sansCle, entrants = [] }) => refus({ ici: cles ? null : pourquoi, sansCle: cles ? await Promise.all(sansCle.map(nomme)) : [], entrants: await Promise.all(entrants.map(nomme)) });
  return { publier, ecrire, boite, lireGroupe, ecrireGroupe, fichesDe, prete: () => Boolean(cles) };
}
const ECART = 600_000;   // dix minutes
const court = (c) => `${String(c).replace(/^humain:/, '').slice(0, 10)}…`;   // le début de la clé, comme partout (debutCle)
const enMemoire = () => { const m = new Map(); return { lire: (g) => m.get(g) ?? null, ecrire: (g, l) => { m.set(g, l); } }; };
// Le même message resservi (même auteur, même date signée, même texte) ne se montre qu'une fois. Un message illisible ne prend la place de personne.
const uneFois = (messages) => { const vus = new Set(); return messages.filter((m) => { const c = m.chiffre && !m.illisible ? JSON.stringify([m.de, m.vers ?? null, m.le, m.texte]) : null; return !c || (!vus.has(c) && Boolean(vus.add(c))); }); };
// Rien n'est parti : l'erreur dit pourquoi, nomme les gens et dit comment envoyer en clair ; « refus » permet aux pages de l'écrire dans leur langue, avec un bouton.
const ICI = {
  appareil: 'Rien n’a été envoyé : ce message partirait en clair. Cet appareil n’a pas votre clé de messages : revenez avec votre phrase de secours.',
  visite: 'Rien n’a été envoyé : ce message partirait en clair. Une clé de visite ne sait pas chiffrer : écrivez depuis l’appareil qui garde votre clé.',
  regles: 'Rien n’a été envoyé : ce message partirait en clair. Cette adresse annonce un pays sans messages chiffrés : si vous passez par une porte, essayez par la source.',
};
export const TEXTE_NON_PROUVE = 'Ce message n’est pas signé par son auteur : la porte ou la source a pu l’écrire.';
const EN_CLAIR = 'Pour l’envoyer en clair quand même, demandez-le (enClair : true) : l’exploitant du serveur, et celui de la porte si vous passez par une porte, pourront le lire.';
function refus({ ici, sansCle, entrants, inutilisable = null }) {
  const noms = (l) => l.map((x) => x.nom).join(', ');
  const m = inutilisable ? `La clé de ${inutilisable.nom} est inutilisable : rien n’a été envoyé. Cette personne en publiera une bonne en rouvrant ses messages, avec un guichet ou un kit à jour. Dans un groupe, celui qui l’a créé peut aussi retirer cette personne.`
    : entrants.length ? `Rien n’a été envoyé : ce groupe a changé. Depuis la dernière fois, il y a en plus : ${noms(entrants)}. Tous les membres liront ce que vous écrivez maintenant : si c’est ce que vous voulez, envoyez de nouveau.${sansCle.length ? ` Il manque aussi la clé de : ${noms(sansCle)}. ${EN_CLAIR}` : ''}`
    : ici ? `${ICI[ici]} ${EN_CLAIR}`
      : `Rien n’a été envoyé : ce message partirait en clair. Il manque la clé de : ${noms(sansCle)}. Chacun publie la sienne en ouvrant ses messages ou ses liens : vous pouvez attendre et réessayer. ${EN_CLAIR}`;
  return Object.assign(erreur(m), { refus: { ici, sansCle, entrants, ...(inutilisable ? { inutilisable } : {}) } });
}
// Un secret ne part jamais d'une page (D54, CLES-8) : une part de clé, ou une phrase de secours, reconnue à sa forme : dix-sept mots de son alphabet à la suite, ce
// qu'aucun texte ne fait. Une phrase où un mot est mal copié est donc arrêtée aussi. (Le kit : contientPhrase, src/porte.js, et contientPart, src/parts.js.)
const MOT_PHRASE = /^[bdfghjklmnprstvz][aiou][bdfghjklmnprstvz][aiou][bdfghjklmnprstvz]$/;
export function contientSecret(valeur) {
  if (typeof valeur !== 'string') return Boolean(valeur) && typeof valeur === 'object' && Object.entries(valeur).some((x) => x.some(contientSecret));
  let suite = 0;
  return valeur.includes('lybertia-part1.') || valeur.toLowerCase().split(/[^a-zà-ÿ]+/).filter(Boolean).some((mot) => (suite = MOT_PHRASE.test(mot) ? suite + 1 : 0) >= 17);
}
// Les quatre actes d'une conversation passent par la messagerie, sans que l'interface ait à y penser : un message part chiffré
// et revient en clair, ici seulement. Rend undefined pour tout autre acte.
export const ACTES_MESSAGES = Object.freeze(['ecrire', 'boite', 'ecrireGroupe', 'lireGroupe']);
// Ceux-ci publient la clé au passage : quand deux personnes deviennent amies, elles ont déjà de quoi se chiffrer leur premier message.
export const ACTES_PREPARENT = Object.freeze(['mesLiens', 'mesGroupes', 'proposerLien', 'repondreLien', 'creerGroupe', 'repondreGroupe']);
export async function parMessagerie(m, action, corps) {
  if (ACTES_PREPARENT.includes(action) && corps.citoyen) await m.publier(corps.citoyen).catch(() => false);
  if (!ACTES_MESSAGES.includes(action)) return undefined;
  await m.publier(corps.citoyen).catch(() => false);   // sans clé publiée (pas encore citoyen, règles d'avant), on lit quand même ; écrire en clair se demande
  return m[action](corps);
}
