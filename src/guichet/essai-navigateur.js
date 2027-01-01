// La page d'essai du navigateur (M8), servie à /pays/essai-navigateur : ce navigateur sait-il tout ce que le guichet lui
// demande ? Elle le dit en une phrase (« tout passe », ou ce qui échoue), avec le nom du navigateur.
//   · Ce qu'elle essaie : la cryptographie du navigateur (une page sûre : HTTPS, ou cette machine même), Ed25519, l'auto-test
//     post-quantique du guichet (ML-DSA-65, la phrase de 18 mots, l'enveloppe signée : signature-pq-web.js), ML-KEM-768 (un
//     vecteur figé, fait avec OpenSSL et liboqs ; la capsule ; le rejet d'une capsule fausse), l'engagement de la clé de
//     secours (SLH-DSA), un message chiffré de bout en bout, aller et retour (D63), et la garde des clés dans le navigateur
//     (IndexedDB : ranger, relire, puis signer et déchiffrer avec les clés relues).
//   · Graines d'essai figées, aucune vraie clé : ce qui est calculé ici ne sert à personne.
//   · Rien n'est envoyé au serveur : aucune requête d'écriture. Le trousseau d'essai reçoit un « envoyer » qui refuse tout.
//   · La garde s'essaie dans une base à part (BASE_ESSAI), effacée à la fin : l'identité du guichet, s'il y en a une sur cet
//     appareil, n'est pas touchée.
// essaisNavigateur() marche aussi dans Node (tests/audit13-guichet.test.js) ; la page ne se dessine que dans un navigateur.
// Tout texte est posé en textContent, jamais en HTML.
import { b64url, concat, deb64url, egaux, utf8 } from '../canonique.js';
import { ed25519Disponible } from './signature-web.js';
import { VECTEURS, autoTestPq, engagementSecours, envelopperV2, identifiantReseau, identiteDepuisGraine, messageDomaine, moteurPq, ouvrirEnveloppeV2 } from './signature-pq-web.js';
import { decapsuler, encapsuler, imposerLogiciel, paireMlKem } from './pq-web.js';
import { decapsulerMlKem768, encapsulerMlKem768, publiqueMlKem768 } from './pq-logiciel.js';
import { chiffrerPour, clesMessages, estChiffre, ficheMessages, lireMessage, verifierFiche } from './chiffre-web.js';
import { TEXTE_NON_GARDEE, creerTrousseau, magasinIndexedDB } from './cles-web.js';
import { langue, mt, selecteurLangue, t, tr } from './langue.js';

// La base IndexedDB de l'essai : jamais celle du guichet (« pays »).
export const BASE_ESSAI = 'pays-essai-navigateur';
// ML-KEM-768 : le premier cas des vecteurs figés (tests/vecteurs-pq/vecteurs.json, faits avec OpenSSL 4.1 et liboqs 0.17) :
// la graine SHA-512(« lybertia:kem:0 »), le hasard SHA-256(« lybertia:capsule:0 ») ; SHA-256(clé publique ‖ capsule ‖ secret).
export const VECTEUR_KEM = Object.freeze({ graine: 'lybertia:kem:0', hasard: 'lybertia:capsule:0', empreinte: '07d467b875f28b6d1b583dcaba6c1c5729b2bd19609b3bfb974e65601bf99a94' });
// Deux identités d'essai (graines figées), une heure figée, un texte avec des accents, un idéogramme et un emoji.
const GRAINES = Object.freeze([0x0a, 0x0b]), LE = 1_800_000_000_000, TEXTE = 'Essai du navigateur : é, ü, ß, 字, 🙂';

const S = () => globalThis.crypto.subtle;
const hex = (o) => Array.from(o, (x) => x.toString(16).padStart(2, '0')).join('');
const deHex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
const condense = async (algo, texte) => new Uint8Array(await S().digest(algo, utf8(texte)));
const sha256 = async (...o) => hex(new Uint8Array(await S().digest('SHA-256', concat(...o))));
const rate = (quoi) => { throw new Error(t(mt`résultat inattendu (${quoi})`, mt`unexpected result (${quoi})`)); };
// Rien ne part au serveur : le trousseau d'essai n'a pas de quoi envoyer.
const refuser = async () => { throw new Error(t('La page d’essai n’envoie rien.', 'The test page sends nothing.')); };
const effacerBase = (nom) => new Promise((ok) => { try { const q = globalThis.indexedDB.deleteDatabase(nom); q.onsuccess = () => ok(); q.onerror = () => ok(); q.onblocked = () => ok(); } catch { ok(); } });
const signerAvec = (id) => async (d, o) => b64url(new Uint8Array(await S().sign({ name: 'Ed25519' }, id.privees.ed, messageDomaine(d, o))));
async function personne(n, reseau) {
  const graine = new Uint8Array(32).fill(n), id = await identiteDepuisGraine(graine), cles = await clesMessages(graine), signer = signerAvec(id);
  return { id, cles, signer, cit: `humain:${id.publique}`, fiche: await ficheMessages(cles, { reseau, installation: id.publique, le: LE, signer }) };
}
const lirePour = (p, de, vers, reseau) => ({ de, vers, reseau, cles: p.cles, installation: p.id.publique });
const refuse = (promesse) => promesse.then(() => false, () => true);

// Les erreurs des modules du navigateur, dans la langue de la page quand on les connaît (les autres restent telles quelles :
// elles servent à qui cherche la panne).
function expliquer(e) {
  const m = String(e?.message ?? e);
  if (langue() === 'fr') return m;
  if (m === TEXTE_NON_GARDEE) return tr('This browser does not keep your keys: they would be lost when the page closes. Try a normal window (not private), or another browser.');
  const a = /^Auto-test post-quantique échoué \((.*)\) : ce navigateur ne signe pas comme le Relais\.$/.exec(m);
  return a ? tr(mt`Post-quantum self-test failed (${a[1]}): this browser does not sign like the Relay.`) : m;
}
async function essai(cle, nom, faire) {
  const debut = performance.now();
  try { const detail = await faire(); return { cle, nom, ok: true, detail: detail ?? '', ms: Math.round(performance.now() - debut) }; }
  catch (e) { return { cle, nom, ok: false, detail: expliquer(e), ms: Math.round(performance.now() - debut) }; }
}

// Les essais, l'un après l'autre. magasin : où ranger les clés d'essai (par défaut, la base BASE_ESSAI, effacée à la fin) ;
// logiciel : faire comme un navigateur sans ML-DSA ni ML-KEM (Safari, l'iPhone, Firefox), pour les essais de Node.
// Rend [{ cle, nom, ok, detail, ms }].
export async function essaisNavigateur({ magasin = null, logiciel = false } = {}) {
  imposerLogiciel(Boolean(logiciel));
  const r = [];
  r.push(await essai('contexte', t('La cryptographie du navigateur', 'The browser’s cryptography'), async () => {
    if (globalThis.isSecureContext === false || !globalThis.crypto?.subtle) throw new Error(t('absente : ouvrez cette page en HTTPS (ou sur cette machine même)', 'missing: open this page over HTTPS (or on this very machine)'));
    return '';
  }));
  r.push(await essai('ed25519', t('Les signatures Ed25519', 'Ed25519 signatures'), async () => { if (!(await ed25519Disponible())) throw new Error(t('absentes', 'missing')); return ''; }));
  // L'auto-test du guichet, sur ses vecteurs figés : avec l'algorithme du navigateur, sinon avec le nôtre (D65), comme le guichet.
  let pq = false;
  r.push(await essai('pq', t('L’auto-test post-quantique : ML-DSA-65, la phrase de 18 mots, l’enveloppe signée', 'The post-quantum self-test: ML-DSA-65, the 18-word phrase, the signed envelope'), async () => {
    try { await autoTestPq(); } catch (e) { if (logiciel) throw e; imposerLogiciel(true); await autoTestPq(); }
    pq = true;
    return (await moteurPq()) === 'navigateur' ? t('fait par le navigateur', 'done by the browser') : t('fait par la page : ce navigateur n’a pas encore ML-DSA', 'done by the page: this browser does not have ML-DSA yet');
  }));
  // ML-KEM-768 : le vecteur figé (notre code), puis le moteur de cette page : la même clé, le même secret, un aller-retour,
  // et une capsule fausse rejetée comme le veut FIPS 203 (un autre secret, le même que celui de notre code).
  r.push(await essai('mlKem', t('ML-KEM-768 : la clé, la capsule, le rejet d’une capsule fausse', 'ML-KEM-768: the key, the capsule, the rejection of a false capsule'), async () => {
    const g = await condense('SHA-512', VECTEUR_KEM.graine), k = publiqueMlKem768(g), e = encapsulerMlKem768(k, await condense('SHA-256', VECTEUR_KEM.hasard));
    if (await sha256(k, e.capsule, e.secret) !== VECTEUR_KEM.empreinte) rate('kem-vecteur');
    const paire = await paireMlKem(g);
    if (paire.publique !== b64url(k)) rate('kem-cle');
    if (!egaux(await decapsuler(paire.privee, e.capsule), e.secret)) rate('kem-secret');
    const x = await encapsuler(deb64url(paire.publique));
    if (!egaux(await decapsuler(paire.privee, x.capsule), x.secret)) rate('kem-aller-retour');
    const fausse = e.capsule.slice(); fausse[100] ^= 1;
    const rejet = await decapsuler(paire.privee, fausse);
    if (egaux(rejet, e.secret) || !egaux(rejet, decapsulerMlKem768(g, fausse))) rate('kem-rejet');
    return typeof paire.privee?.logiciel === 'string' ? t('fait par la page', 'done by the page') : t('fait par le navigateur', 'done by the browser');
  }));
  r.push(await essai('secours', t('L’engagement de la clé de secours (SLH-DSA)', 'The commitment of the recovery key (SLH-DSA)'), async () => {
    if ((await engagementSecours(deHex(VECTEURS.graine))).empreinte !== VECTEURS.engagementSecours) rate('slh-engagement');
    return '';
  }));
  // D63 : d'une identité d'essai à l'autre ; chacune relit le message ; un message retouché, ou signé par un autre que son
  // auteur, est refusé.
  let reseau = null;
  const reseauEssai = async () => (reseau ??= await identifiantReseau('essai', '0'.repeat(64)));
  r.push(await essai('chiffre', t('Un message chiffré de bout en bout, aller et retour', 'An end-to-end encrypted message, there and back'), async () => {
    await reseauEssai();
    const [a, b] = await Promise.all(GRAINES.map((n) => personne(n, reseau)));
    if (!(await verifierFiche(b.fiche, { reseau, citoyen: b.cit })) || await verifierFiche(b.fiche, { reseau, citoyen: a.cit })) rate('fiche');
    const x = await chiffrerPour({ texte: TEXTE, de: a.cit, vers: b.cit, reseau, signer: a.signer, fiches: [b.fiche, a.fiche], le: LE });
    if (!estChiffre(x) || x.includes(TEXTE)) rate('clair');
    for (const p of [b, a]) if ((await lireMessage(x, lirePour(p, a.cit, b.cit, reseau))).texte !== TEXTE) rate('relu');
    if (!(await refuse(lireMessage(`${x.slice(0, -12)}${x.endsWith('AAAAAAAAAAAA') ? 'BBBBBBBBBBBB' : 'AAAAAAAAAAAA'}`, lirePour(b, a.cit, b.cit, reseau))))) rate('retouche');
    const faux = await chiffrerPour({ texte: TEXTE, de: a.cit, vers: b.cit, reseau, signer: b.signer, fiches: [b.fiche], le: LE });
    if (!(await refuse(lireMessage(faux, lirePour(b, a.cit, b.cit, reseau))))) rate('auteur');
    return '';
  }));
  // La garde : l'identité de la phrase d'essai rangée, relue, puis ses clés relues signent une enveloppe (les deux moitiés) et
  // déchiffrent un message écrit pour elle. Rien ne part au serveur.
  r.push(await essai('garde', t('La garde des clés dans ce navigateur (IndexedDB)', 'Keeping keys in this browser (IndexedDB)'), async () => {
    if (!pq) throw new Error(t('non essayée : la signature post-quantique échoue', 'not tried: post-quantum signing fails'));
    await reseauEssai();
    const m = magasin ?? magasinIndexedDB(BASE_ESSAI), trousseau = creerTrousseau({ magasin: m, envoyer: refuser, sante: refuser, pq: true, horloge: () => LE });
    try {
      await trousseau.depuisPhrase(VECTEURS.phrase);
      const relu = await m.lire('identite'), attendue = await identiteDepuisGraine(deHex(VECTEURS.graine));
      if (relu?.publique !== attendue.publique || relu.cle !== attendue.cle || relu.secours?.empreinte !== VECTEURS.engagementSecours) rate('relue');
      const pqk = relu.privees.pq;
      if (relu.privees.ed.extractable !== false || pqk.extractable === true || (typeof pqk.logiciel === 'string' && pqk.cle?.extractable !== false)) rate('lisible');
      await ouvrirEnveloppeV2(await envelopperV2(relu, reseau, 'essaiNavigateur', { n: 1 }, { maintenant: LE }), { reseau, publiquePq: relu.publiquePq, maintenant: LE });
      const a = await personne(GRAINES[0], reseau), cit = `humain:${relu.publique}`;
      const fiche = await ficheMessages(relu.messages, { reseau, installation: relu.publique, le: LE, signer: signerAvec(relu) });
      const x = await chiffrerPour({ texte: TEXTE, de: a.cit, vers: cit, reseau, signer: a.signer, fiches: [fiche], le: LE });
      if ((await lireMessage(x, { de: a.cit, vers: cit, reseau, cles: relu.messages, installation: relu.publique })).texte !== TEXTE) rate('dechiffre');
      // Reprise des finitions : là où la page signe elle-même (pas de ML-DSA dans le navigateur), la moitié post-quantique est une graine
      // chiffrée qu'un script de la page pourrait ouvrir (src/guichet/pq-web.js) : le résultat le dit, au lieu de « on ne peut pas les copier ».
      const x25519Enfermee = typeof relu.messages?.x25519?.privee?.logiciel === 'string';
      if (typeof pqk.logiciel === 'string') {
        return x25519Enfermee
          ? t('gardées ; la moitié classique ne se copie pas, la moitié post-quantique est une graine chiffrée qu’un script de la page pourrait ouvrir ; la clé X25519 est enfermée, car ce navigateur ne sait pas la relire telle quelle', 'kept; the classical half cannot be copied, the post-quantum half is an encrypted seed that a script on the page could open; the X25519 key is enclosed, because this browser cannot read it back as it is')
          : t('gardées ; la moitié classique ne se copie pas, la moitié post-quantique est une graine chiffrée qu’un script de la page pourrait ouvrir', 'kept; the classical half cannot be copied, the post-quantum half is an encrypted seed that a script on the page could open');
      }
      return x25519Enfermee
        ? t('gardées ; la clé X25519 est enfermée, car ce navigateur ne sait pas la relire telle quelle', 'kept; the X25519 key is enclosed, because this browser cannot read it back as it is')
        : t('gardées, et on ne peut pas les copier (un script de la page pourrait toutefois s’en servir)', 'kept, and they cannot be copied (a script on the page could still use them)');
    } finally {
      await trousseau.oublier().catch(() => {});
      if (!magasin) await effacerBase(BASE_ESSAI);
    }
  }));
  return r;
}

// « Tout passe », ou ce qui échoue.
export const toutPasse = (resultats) => resultats.length > 0 && resultats.every((x) => x.ok);
export function verdict(resultats) {
  const ko = resultats.filter((x) => !x.ok).map((x) => x.nom);
  return ko.length ? t(mt`Ce qui échoue : ${ko.join(' ; ')}.`, mt`What fails: ${ko.join('; ')}.`) : t('Tout passe : ce navigateur sait faire tout ce que demande le guichet.', 'Everything passes: this browser can do everything the front desk needs.');
}
// Le nom du navigateur et de son système, lus dans ce qu'il dit de lui-même. tactile : navigator.maxTouchPoints (un iPad
// se dit « Macintosh »).
export function nomNavigateur(ua = '', { tactile = 0 } = {}) {
  const v = (nom, re) => { const m = re.exec(ua); return m ? `${nom} ${m[1].split('.').slice(0, 2).join('.')}` : null; };
  const nom = v('Edge', /Edg(?:A|iOS)?\/([\d.]+)/) ?? v('Opera', /OPR\/([\d.]+)/) ?? v('Samsung Internet', /SamsungBrowser\/([\d.]+)/) ?? v('Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/)
    ?? v('Chrome', /(?:Chrome|CriOS)\/([\d.]+)/) ?? v('Safari', /Version\/([\d.]+).*Safari\//);
  const systeme = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && tactile > 1) ? 'iPad' : /Android/.test(ua) ? 'Android' : /CrOS/.test(ua) ? 'ChromeOS'
    : /Macintosh|Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : null;
  if (!nom) return systeme ? t(mt`un navigateur inconnu, sur ${systeme}`, mt`an unknown browser, on ${systeme}`) : t('un navigateur inconnu', 'an unknown browser');
  return systeme ? `${nom} · ${systeme}` : nom;
}
// Le résultat en texte, à copier (rien n'est envoyé : c'est la personne qui le colle où elle veut).
export function resume(resultats, { navigateur, ua = '', le = Date.now() } = {}) {
  return [t(mt`Essai du navigateur : ${navigateur}`, mt`Browser test: ${navigateur}`), ua, new Date(le).toISOString(),
    ...resultats.map((x) => `${x.ok ? '✓' : '✗'} ${x.nom}${x.detail ? `${t(' : ', ': ')}${x.detail}` : ''} (${x.ms} ms)`), verdict(resultats)].filter(Boolean).join('\n');
}

// ——— La page, dans un navigateur ———
function el(balise, attributs = {}, ...enfants) {
  const e = document.createElement(balise);
  for (const [k, v] of Object.entries(attributs)) { if (k === 'classe') e.className = v; else if (k === 'clic') e.addEventListener('click', v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of enfants.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
async function dessiner() {
  const titre = t('Essayer ce navigateur', 'Test this browser');
  document.title = `${titre} · Lybertia`;
  document.getElementById('titre').textContent = titre;
  document.getElementById('nav')?.replaceChildren(el('a', { href: langue() === 'fr' ? '/?lang=fr' : `/${langue()}`, classe: 'marque', translate: 'no' }, 'Lybertia'), el('a', { href: '/pays/entrer' }, t('Le guichet', 'The front desk')));
  document.getElementById('langues')?.replaceWith(selecteurLangue());
  document.getElementById('intro').replaceChildren(
    el('p', {}, t('Cette page essaie, dans ce navigateur, tout ce dont le guichet a besoin : signer, chiffrer, et garder vos clés.', 'This page tests, in this browser, everything the front desk needs: signing, encrypting, and keeping your keys.')),
    el('p', { classe: 'doux' }, t('Elle n’utilise que des clés d’essai, figées, qui ne servent à rien d’autre. Elle n’envoie rien au serveur, et ne touche pas à votre identité.', 'It only uses frozen test keys, which serve no other purpose. It sends nothing to the server, and does not touch your identity.')));
  const zone = document.getElementById('essais'), navigateur = nomNavigateur(navigator.userAgent, { tactile: navigator.maxTouchPoints || 0 });
  const lancer = async () => {
    zone.replaceChildren(el('section', { classe: 'carte' }, el('p', { classe: 'doux' }, t('Essai en cours (quelques secondes)…', 'Testing (a few seconds)…'))));
    let r;
    try { r = await essaisNavigateur(); } catch (e) { zone.replaceChildren(el('section', { classe: 'carte attention', role: 'status' }, el('h2', {}, t('L’essai s’est arrêté', 'The test stopped')), el('p', { classe: 'doux' }, expliquer(e)), el('button', { type: 'button', classe: 'second', clic: lancer }, t('Relancer', 'Run again')))); return; }
    const texte = resume(r, { navigateur, ua: navigator.userAgent });
    const copie = el('textarea', { rows: 9, readonly: true, spellcheck: 'false', 'aria-label': t('Le résultat, en texte', 'The result, as text') }, texte);
    zone.replaceChildren(
      el('section', { classe: `carte ${toutPasse(r) ? 'bien' : 'attention'}`, role: 'status' }, el('h2', {}, verdict(r)), el('p', {}, t(mt`Navigateur : ${navigateur}`, mt`Browser: ${navigateur}`))),
      el('section', { classe: 'carte' }, el('ul', { classe: 'liste' }, r.map((x) => el('li', { classe: x.ok ? 'ok' : 'ko' }, el('b', {}, `${x.ok ? '✓' : '✗'} ${x.nom}`), el('span', { classe: 'etiquette' }, `${x.ms} ms`), x.detail ? el('p', { classe: 'doux' }, x.detail) : null)))),
      el('section', { classe: 'carte' },
        el('details', {}, el('summary', {}, t('Le résultat en texte, et ce que dit le navigateur de lui-même', 'The result as text, and what the browser says about itself')), copie, el('code', { classe: 'cle' }, navigator.userAgent)),
        el('div', { classe: 'ligne' },
          el('button', { type: 'button', clic: async (e) => { try { await navigator.clipboard.writeText(texte); e.target.textContent = t('Résultat copié', 'Result copied'); } catch { copie.closest('details').open = true; copie.select(); } } }, t('Copier le résultat', 'Copy the result')),
          el('button', { type: 'button', classe: 'second', clic: lancer }, t('Relancer', 'Run again')))));
  };
  await lancer();
}
if (typeof document !== 'undefined' && document.getElementById('essais')) await dessiner();
