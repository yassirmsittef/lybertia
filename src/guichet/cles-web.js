// Le trousseau du guichet (chantier C, § C10) : les clés d'une identité dans le navigateur, et la façon de signer chaque acte.
//   · Les clés sont des CryptoKey NON extractibles (Ed25519 et ML-DSA-65), rangées telles quelles dans IndexedDB : aucun
//     script, pas même celui du guichet, ne peut plus les lire. Ce que ça vaut, dit honnêtement : cela empêche de COPIER la
//     clé, pas un script qui tournerait dans la page de s'en SERVIR pour signer (les textes du guichet le disent). La graine est montrée en phrase de 18 mots,
//     jusqu'à ce que deux de ces mots soient retapés (CLES-28), puis oubliée (sauf la copie chiffrée, facultative : PBKDF2-SHA-256, 600 000 itérations, puis AES-GCM).
//   · Une ancienne identité v1 (localStorage, 17 mots) reçoit sa clé ML-DSA (lierCle) ; sa graine quitte localStorage dès
//     que la liaison est faite et que la phrase est confirmée (deux mots retapés).
//   · D65 : là où le navigateur n'a pas ML-DSA (Safari, iPhone, iPad, Firefox), la page signe elle-même (pq-web.js) : la moitié
//     Ed25519 reste non extractible, la moitié ML-DSA est une graine chiffrée, ouverte le temps d'un geste. Jamais de signature
//     par le serveur. Le repli (lire, parler, recevoir, en v1) ne reste que si l'auto-test échoue.
//   · Règles 9 : quand la graine est là (création, phrase, copie), l'engagement de la clé de secours SLH-DSA est calculé et
//     rangé avec l'identité (une empreinte publique, aucun secret) ; il part avec l'inscription, ou par engagerSecours.
// Ce module marche aussi dans Node (les tests s'en servent, avec un magasin en mémoire à la place d'IndexedDB).
import { b64url, deb64url, utf8 } from '../canonique.js';
import { canonique as canoniqueV1 } from './signature-web.js';
import { ALGO_PQ, TEXTE_REPLI, engagementSecours, envelopperV2, graineDePhrase, identiteDepuisGraine, identiteV1, lirePhrase, nouvelleGraine, moteurPq, phraseV2, pqDisponible, selPublic } from './signature-pq-web.js';
import { CONTENUS, TEXTES_CLES, detacher, exigeV2 } from '../socle.js';
import { clesMessages, creerMessagerie, parMessagerie } from './chiffre-web.js';
import { messageDomaine } from './signature-pq-web.js';

export { TEXTE_REPLI, moteurPq, pqDisponible };
export const TEXTE_HONNETETE = 'Le guichet vous est envoyé par le Relais. Au moment où vous tapez votre phrase, un Relais malveillant pourrait la lire. Pour de grosses sommes, utilisez le kit.';
export const TEXTE_AUTRE_ONGLET = 'Ce navigateur garde déjà une identité, créée ou retrouvée dans un autre onglet. Rien n’a été changé. Rechargez cette page pour la voir, et notez sa phrase de secours si ce n’est pas fait.';
export const TEXTE_NON_GARDEE = 'Ce navigateur ne garde pas vos clés : elles seraient perdues en fermant la page. Essayez une fenêtre normale (pas privée), ou un autre navigateur.';
// M10 : ce que répond la source (src/familles.js) quand une famille de signature est cassée ou gelée. Ce guichet ne sait pas
// encore signer avec la clé de secours : il reconnaît ces réponses, pour dire d'utiliser le kit, qui le sait. Elles arrivent
// en français, ou en anglais (les dix autres langues les reçoivent en anglais : tests/audit13-guichet.test.js le vérifie pour
// chacune ; si un dictionnaire venait à les traduire, cet essai le dirait).
//   · demandeSecours : l'acte passerait avec la clé de secours (« Joignez… », « Signez en v2, avec… »), ou une lecture v1 est
//     refusée (« Lisez en v2. » : ce navigateur ne signe pas en v2) ;
//   · regimeException : le Pays est en régime d'exception (seuls le vote, la liaison d'une clé, la contestation d'une liaison
//     et la preuve d'une cassure passent, avec la clé de secours) : la réponse du Pays le dit elle-même.
// Une clé de secours elle-même gelée n'est aucun de ces cas : son message finit par le texte du gel.
const FINS_SECOURS = /(?:Joignez la signature de votre clé de secours|Attach the signature of your backup key|Signez en v2, avec votre clé de secours|Sign in v2, with your backup key|Lisez en v2|Read in v2)\.$/;
const EXCEPTION = /^(?:Le Pays est en régime d’exception cryptographique|The Country is in a cryptographic state of exception)/;
export const demandeSecours = (texte) => FINS_SECOURS.test(String(texte ?? ''));
export const regimeException = (texte) => EXCEPTION.test(String(texte ?? ''));
const LIRE_EN_V2 = /(?:Lisez en v2|Read in v2)\.$/;
const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });
const ED = { name: 'Ed25519' };

// ——— Le magasin : IndexedDB dans le navigateur, une Map dans les tests ———
export function magasinIndexedDB(nom = 'pays', magasin = 'trousseau') {
  const ouvrir = () => new Promise((ok, ko) => {
    const r = indexedDB.open(nom, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(magasin);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
  const faire = async (mode, f) => {
    const db = await ouvrir();
    try {
      return await new Promise((ok, ko) => { const t = db.transaction(magasin, mode), q = f(t.objectStore(magasin)); t.oncomplete = () => ok(q?.result); t.onerror = () => ko(t.error); t.onabort = () => ko(t.error); });
    } finally { db.close(); }
  };
  return {
    lire: (cle) => faire('readonly', (m) => m.get(cle)),
    ecrire: (cle, valeur) => faire('readwrite', (m) => m.put(valeur, cle)),
    effacer: (cle) => faire('readwrite', (m) => m.delete(cle)),
  };
}
export function magasinMemoire() {
  const m = new Map();
  return { lire: async (cle) => m.get(cle), ecrire: async (cle, v) => { m.set(cle, v); }, effacer: async (cle) => { m.delete(cle); }, brut: m };
}

// ——— Signer en v1 avec une CryptoKey (la même enveloppe que src/signature.js) ———
export async function envelopperV1(identite, action, corps = {}, maintenant = Date.now()) {
  const contenu = { action, corps, installation: identite.publique, le: maintenant, nonce: b64url(globalThis.crypto.getRandomValues(new Uint8Array(12))) };
  const sig = await globalThis.crypto.subtle.sign(ED, identite.privees.ed, utf8(canoniqueV1(contenu)));
  return { ...contenu, signature: b64url(new Uint8Array(sig)) };
}
// Une identité v1 sans ML-DSA (le repli) : sa seule clé Ed25519, non extractible.
async function identiteV1Seule(cles) {
  const pkcs8 = deb64url(cles.privee, 'Clé privée');
  if (pkcs8.length !== 48) throw erreur('Clé privée v1 non valide.');
  const ed = await globalThis.crypto.subtle.importKey('pkcs8', pkcs8, ED, false, ['sign']);
  return { version: 1, publique: cles.publique, privees: { ed } };
}

// ——— La phrase : la confirmer en retapant deux mots choisis ———
export function motsAConfirmer(phrase, hasard = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0]) {
  const n = String(phrase).split(' ').length, a = hasard() % n;
  let b = hasard() % (n - 1); if (b >= a) b += 1;
  return [a, b].sort((x, y) => x - y);
}
export const confirmerMots = (phrase, positions, mots) => positions.every((p, i) => String(mots[i] ?? '').trim().toLowerCase() === String(phrase).split(' ')[p]);

// ——— La copie chiffrée, facultative : PBKDF2-SHA-256 (600 000 itérations), puis AES-GCM ———
export const ITERATIONS_COPIE = 600_000;
async function cleDeCopie(motDePasse, sel, iterations) {
  const base = await globalThis.crypto.subtle.importKey('raw', utf8(String(motDePasse)), 'PBKDF2', false, ['deriveKey']);
  return globalThis.crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sel, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function chiffrerGraine(graine, motDePasse, { reglage = 0, iterations = ITERATIONS_COPIE } = {}) {
  if (String(motDePasse).length < 12) throw erreur('Le mot de passe de la copie doit avoir 12 caractères au moins.');
  const sel = globalThis.crypto.getRandomValues(new Uint8Array(16)), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const chiffre = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cleDeCopie(motDePasse, sel, iterations), typeof graine === 'string' ? deb64url(graine) : graine);
  return { pays: 'copie-chiffree', version: 1, reglage, kdf: 'PBKDF2-SHA-256', iterations, sel: b64url(sel), iv: b64url(iv), chiffre: b64url(new Uint8Array(chiffre)) };
}
export async function dechiffrerGraine(copie, motDePasse) {
  if (copie?.pays !== 'copie-chiffree' || copie.version !== 1) throw erreur('Ce fichier n’est pas une copie chiffrée du Pays.');
  try {
    const g = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: deb64url(copie.iv) }, await cleDeCopie(motDePasse, deb64url(copie.sel), copie.iterations), deb64url(copie.chiffre));
    return { graine: new Uint8Array(g), reglage: copie.reglage ?? 0 };
  } catch { throw erreur('Mot de passe faux, ou copie abîmée.'); }
}

// ——— Le trousseau ———
// magasin : où vivent les clés ; envoyer(corpsPost) : poste au Relais ; sante() : { reseau, cles } (GET /api/sante) ;
// pq : ce navigateur sait-il signer en ML-DSA (pqDisponible()) ? horloge : l'heure des enveloppes (les tests la règlent).
export function creerTrousseau({ magasin, envoyer, sante, pq, horloge = () => Date.now() }) {
  let messagerie = null, identite = null, etat = null, inscrit, lie, engage;
  const etatDuPays = async (frais = false) => {
    if (!etat || frais) {
      const i = await sante();
      const epingle = await magasin.lire('reseau'), change = Boolean(epingle && i.reseau && epingle !== i.reseau);
      if (change && (identite || await magasin.lire('identite'))) throw erreur(TEXTES_CLES.autrePays, 409);   // le pays retenu protège l'identité de ce navigateur
      if (i.reseau && (!epingle || change)) await magasin.ecrire('reseau', i.reseau);   // sans identité, rien à protéger : un pays né depuis à cette adresse remplace l'ancien
      etat = i;
    }
    return etat;
  };
  // Audit de décembre (CLES-28) : la phrase d'une identité neuve ne vivait que dans l'onglet ; rechargé, elle était perdue pour toujours. Elle
  // reste ici, chiffrée par une clé non extractible, jusqu'à ce que deux de ses mots soient retapés. Ce que ça vaut : elle n'est nulle part en
  // clair, mais qui ouvre ce navigateur d'ici là peut la lire. Rend vrai si elle se relit ; sinon, il reste une marque sans secret.
  const AES = 'AES-GCM', pourElle = (publique) => utf8(`pays:phrase:${publique}`);
  const ouvrirPhrase = async (p) => { try { return JSON.parse(new TextDecoder().decode(await globalThis.crypto.subtle.decrypt({ name: AES, iv: p.iv, additionalData: pourElle(p.publique) }, p.cle, p.chiffre))); } catch { return null; } };
  const garderPhrase = async (publique, phrase, positions) => {
    try {
      const cle = await globalThis.crypto.subtle.generateKey({ name: AES, length: 256 }, false, ['encrypt', 'decrypt']), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
      const chiffre = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: AES, iv, additionalData: pourElle(publique) }, cle, utf8(JSON.stringify({ phrase, positions }))));
      await magasin.ecrire('phrase', { publique, cle, iv, chiffre });
      if ((await ouvrirPhrase(await magasin.lire('phrase')))?.phrase === phrase) return true;
    } catch { /* ce navigateur ne sait pas la garder */ }
    await magasin.ecrire('phrase', { publique }).catch(() => {});
    return false;
  };
  // Huitième audit (CONTRE-CLES-1) : deux onglets, un seul magasin. Créer ou retrouver une identité dans l'un effaçait celle que l'autre venait de
  // créer, et sa phrase avec elle. On relit donc le magasin avant d'écrire : une identité que cet onglet ne connaît pas n'est jamais remplacée.
  const autreOnglet = async (publique = null) => { const r = await magasin.lire('identite').catch(() => null); return Boolean(r?.publique && r.publique !== publique && r.publique !== identite?.publique); };
  const refuserAutreOnglet = async (publique) => { if (await autreOnglet(publique)) throw erreur(TEXTE_AUTRE_ONGLET, 409); };
  // Un onglet à la fois, quand le navigateur sait le faire.
  const seul = (f) => (globalThis.navigator?.locks?.request ? globalThis.navigator.locks.request('pays-identite', f) : f());
  // graine : quand elle est là, l'engagement de la clé de secours (règles 9) est calculé et rangé avec l'identité.
  const ranger = async (id, graine = null, v1 = false, neuve = false) => {
    await refuserAutreOnglet(id.publique);
    if (graine && !id.secours) id.secours = await engagementSecours(graine, { v1 });
    // D63 : les clés pour recevoir des messages chiffrés, tirées de la même graine, non extractibles elles aussi.
    if (graine && !id.messages) id.messages = await clesMessages(graine, { v1 }).catch(() => null);
    // D65 : on relit ce qu'on vient de ranger. Safari perd en silence une clé X25519, et toute l'identité avec elle.
    const gardee = async () => { await magasin.ecrire('identite', id); const r = await magasin.lire('identite'); return Boolean(r?.publique === id.publique && r.privees?.ed && (!id.privees.pq || r.privees.pq) && (!id.messages || r.messages?.x25519?.privee)); };
    if (!(await gardee().catch(() => false))) {
      if (graine && id.messages) id.messages = await clesMessages(graine, { v1, enfermee: true }).catch(() => null);
      if (!(await gardee().catch(() => false))) { await magasin.effacer('identite').catch(() => {}); await magasin.effacer('phrase').catch(() => {}); throw erreur(TEXTE_NON_GARDEE, 507); }
    }
    if (!neuve) await magasin.effacer('phrase');   // une identité retrouvée : sa phrase est connue, et celle d'une autre n'a rien à faire ici
    messagerie = null; identite = id; inscrit = undefined; lie = undefined; engage = undefined; return id;
  };
  // M10 : Ed25519 gelé, la source refuse une lecture v1 (« Lisez en v2. ») : ce navigateur, s'il signe en ML-DSA, relit en v2.
  async function sonder() {
    if (inscrit !== undefined) return;
    const lire = async () => {
      try { return await envoyer(await envelopperV1(identite, 'moi', {}, horloge())); }
      catch (e) { if (e.statut === 401 && LIRE_EN_V2.test(String(e.message)) && pq && identite.privees?.pq) return v2('moi', {}); throw e; }
    };
    try { const m = await lire(); inscrit = Boolean(m.pseudo); lie = Boolean(m.cle); engage = m.secours !== undefined ? Boolean(m.secours) : undefined; }
    catch (e) { if (e.statut === 403) { inscrit = false; lie = false; } else throw e; }
  }
  // C7 : la première clé (rang 1), signée par Ed25519 et par cette nouvelle clé ML-DSA.
  async function lier() {
    if (!pq) throw erreur(TEXTE_REPLI, 426);
    const r = await v2('lierCle', { algorithme: ALGO_PQ, publique: identite.publiquePq, rang: 1, precedente: null });
    lie = true;
    return r;
  }
  async function v2(action, corps = {}) {
    const { reseau } = await etatDuPays();
    // Audit de décembre (GOUVERNANCE-4) : tout texte libre quitte le corps signé, titres, motifs et raisons compris (src/socle.js, detacher).
    const { corps: c, contenus } = detacher(action, corps);
    // Un texte part salé : son empreinte, publiée au journal, ne se devine pas (comme src/signataire.js).
    for (const [nom, v] of Object.entries(contenus)) {
      const d = CONTENUS[action][nom];
      if (typeof v === 'string' && !d.sansSel) contenus[nom] = { sel: d.genre === 'prive' ? b64url(globalThis.crypto.getRandomValues(new Uint8Array(16))) : await selPublic(identite, v), texte: v };
    }
    const e = await envelopperV2(identite, reseau, action, c, { contenus, maintenant: horloge() });
    return envoyer(Object.keys(contenus).length ? { enveloppe: e, contenus } : e);
  }
  return {
    // L'identité de cet appareil, ou null. Une ancienne identité v1 (localStorage) est rangée dans le magasin.
    async charger(ancienneV1 = null) {
      identite = (await magasin.lire('identite')) || null;
      if (!identite && ancienneV1?.publique && ancienneV1?.privee) await ranger(pq ? await identiteV1(ancienneV1) : await identiteV1Seule(ancienneV1), pq ? deb64url(ancienneV1.privee).slice(16) : null, true);
      return identite;
    },
    identite: () => identite,
    // Une identité neuve, v2 : la phrase (18 mots), à noter, et les rangs des deux mots à retaper. Elle est gardée avant l'identité : jamais
    // d'identité neuve sans sa phrase. gardee : faux si ce navigateur ne sait pas la garder.
    async nouvelle() {
      if (!pq) throw erreur(TEXTE_REPLI, 426);
      const g = nouvelleGraine(), id = await identiteDepuisGraine(g), phrase = await phraseV2(g), positions = motsAConfirmer(phrase);
      return seul(async () => {
        await refuserAutreOnglet(id.publique);   // avant la phrase : celle de l'autre onglet est peut-être la seule copie
        const gardee = await garderPhrase(id.publique, phrase, positions);
        await ranger(id, g, false, true);
        return { phrase, graine: g, positions, gardee };
      });
    },
    // La phrase de l'identité d'ici, tant qu'elle n'est pas confirmée ; null s'il n'y a rien à noter ; phrase: null si elle ne se relit plus.
    async phraseANoter() {
      const p = await magasin.lire('phrase'), id = identite ?? await magasin.lire('identite');
      if (!p || !id || p.publique !== id.publique) return null;
      const c = p.cle ? await ouvrirPhrase(p) : null;
      return c ? { ...c, graine: (await graineDePhrase(c.phrase)).graine, gardee: true } : { phrase: null, gardee: false };
    },
    phraseNotee: () => magasin.effacer('phrase'),
    // Revenir avec sa phrase : 18 mots (v2) ou 17 (v1). Sans ML-DSA, seule une phrase v1 peut servir (en repli).
    async depuisPhrase(phrase) {
      const mots = String(phrase || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
      if (!pq && mots.length === 18) throw erreur(TEXTE_REPLI, 426);
      if (!pq) { const { clesDepuisPhrase } = await import('./signature-web.js'); return ranger(await identiteV1Seule(await clesDepuisPhrase(mots.join(' ')))); }
      if (mots.length === 17) { const { clesDepuisPhrase } = await import('./signature-web.js'); const c = await clesDepuisPhrase(mots.join(' ')); return ranger(await identiteV1(c), deb64url(c.privee).slice(16), true); }
      return ranger(await lirePhrase(mots.join(' ')), (await graineDePhrase(mots.join(' '))).graine);
    },
    async depuisCopie(copie, motDePasse) {
      if (!pq) throw erreur(TEXTE_REPLI, 426);
      const { graine, reglage } = await dechiffrerGraine(copie, motDePasse);
      return ranger(await identiteDepuisGraine(graine, reglage), graine);
    },
    // Partir de cet appareil, ou oublier une identité refusée (« laMienne » : même si cet onglet n'en a aucune, rien d'autre ne part). Celle qu'un
    // autre onglet a créée reste où elle est.
    async oublier({ laMienne = false } = {}) {
      const autre = (laMienne || identite) && await autreOnglet();
      identite = null; messagerie = null; inscrit = undefined; lie = undefined; engage = undefined;
      if (!autre) { await magasin.effacer('phrase'); await magasin.effacer('identite'); }
    },
    // Cette identité est-elle inscrite ? Relu au Pays à chaque fois (CLES-29) : la réponse à une inscription a pu se perdre.
    inscrite: async () => { inscrit = undefined; await sonder(); return inscrit; },
    etat: () => etatDuPays(),
    // Le guichet sait-il agir ainsi ? (pour griser un bouton avant de cliquer)
    async permis(action) { const { cles } = await etatDuPays(); return !cles || pq || !exigeV2(action); },
    lier,
    estLiee: async () => { await sonder(); return lie; },
    // Cet appareil peut-il chiffrer ? Une identité rangée ici avant les messages chiffrés redemande sa phrase, une fois.
    chiffre: () => Boolean(identite?.messages && identite.privees?.pq && pq),
    async appeler(action, corps = {}) {
      if (identite) {   // un pays d'avant les règles 13 n'a pas de clés de messages : là non plus, rien ne part en clair sans qu'on le demande (CLES-3)
        const sans = ((await etatDuPays()).regles ?? 0) < 13;
        messagerie ??= creerMessagerie({ appeler: (a, c) => this.acte(a, c), cles: !sans && pq && identite.privees?.pq ? identite.messages ?? null : null, pourquoi: sans ? 'regles' : 'appareil', installation: identite.publique, reseau: async () => (await etatDuPays()).reseau, maintenant: horloge,
          signer: async (d, o) => b64url(new Uint8Array(await globalThis.crypto.subtle.sign({ name: 'Ed25519' }, identite.privees.ed, messageDomaine(d, o)))) });
        const r = await parMessagerie(messagerie, action, corps);
        if (r !== undefined) return r;
      }
      return this.acte(action, corps);
    },
    async acte(action, corps = {}) {
      if (!identite) throw erreur('Créez d’abord votre identité.', 403);
      let { cles } = await etatDuPays();
      // Audit de décembre (CLES-13) : une enveloppe v1 ne nomme aucun réseau, elle vaudrait aussi dans un autre pays. Qui a sa clé ML-DSA n'y signe que « moi ».
      if (!cles && identite.privees.pq && action !== 'moi' && !({ cles } = await etatDuPays(true)).cles) throw erreur(TEXTES_CLES.avantCles, 409);
      if (!cles) return envoyer(await envelopperV1(identite, action, corps, horloge()));
      if (!pq || !identite.privees.pq) {
        if (exigeV2(action)) throw erreur(TEXTE_REPLI, 426);
        return envoyer(await envelopperV1(identite, action, corps, horloge()));
      }
      await sonder();
      if (!inscrit) {
        if (action === 'inscrire') {
          // Règles 9 : l'engagement de la clé de secours part avec l'inscription.
          const { regles = 0 } = await etatDuPays();
          if (regles >= 9 && !identite.secours) throw erreur('Ce Pays demande l’engagement de votre clé de secours : revenez avec votre phrase de secours (elle le recalcule).', 409);
          const r = await v2('inscrire', { ...corps, cle_pq: { algorithme: ALGO_PQ, publique: identite.publiquePq }, ...(regles >= 9 ? { secours: identite.secours } : {}) }).catch((e) => { inscrit = undefined; throw e; });
          inscrit = true; lie = true; return r;
        }
        return v2(action, corps);
      }
      if (!lie) await lier();
      // Règles 9 : une identité née avant engage sa clé de secours, une fois, si sa graine l'a laissée calculer.
      if (engage === false && identite.secours && action !== 'engagerSecours') { await v2('engagerSecours', identite.secours); engage = true; }
      return v2(action, corps);
    },
  };
}

// M10 et les derniers restes (D99) : les commandes du kit que montre la carte de la clé de secours (src/guichet/guichet.js), pour
// chaque système : Mac et Linux (un terminal), Windows (PowerShell, et l'invite de commandes). origine : l'adresse du pays (PAYS_RELAIS).
// Le JSON de l'outil arrive à Node tel quel partout : sous PowerShell, « --% » passe la fin de la ligne sans l'analyser (toutes ses
// versions) ; sous PowerShell et dans l'invite de commandes, les guillemets intérieurs s'écrivent \" (la règle de Windows pour les
// arguments d'un programme). La phrase de secours ne passe jamais en argument : « restaurer » la lit au clavier.
// Regard neuf sur ces restes : un seul exemple, écrit ici (voter « pour » la proposition n° 12), et non un outil et un JSON au choix. Ce JSON
// n'a ni barre oblique inverse, ni apostrophe, ni caractère que l'invite de commandes ou PowerShell lirait : l'écrire entre guillemets, ses
// guillemets intérieurs en \", suffit. Un autre JSON demanderait d'autres échappements (une barre avant un guillemet, sous Windows ; une
// apostrophe, sous Mac et Linux).
const EXEMPLE_KIT = Object.freeze({ outil: 'pays_voter', corps: '{"proposition": 12, "choix": "pour"}' });
export function commandesDuKit(origine) {
  const { outil, corps } = EXEMPLE_KIT, windows = `"${corps.replace(/"/g, '\\"')}"`;
  return {
    unix: [`PAYS_RELAIS=${origine} node src/agent.js restaurer`, `PAYS_RELAIS=${origine} node src/agent.js ${outil} '${corps}'`],
    powershell: [`$env:PAYS_RELAIS = "${origine}"`, 'node src/agent.js restaurer', `node src/agent.js ${outil} --% ${windows}`],
    cmd: [`set "PAYS_RELAIS=${origine}"`, 'node src/agent.js restaurer', `node src/agent.js ${outil} ${windows}`],
  };
}
