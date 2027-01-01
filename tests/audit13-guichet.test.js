// Le guichet avant le lancement (audit 13, groupe « guichet ») : rien de ceci ne change l'état rejoué.
//   · M8 : la page d'essai du navigateur (/pays/essai-navigateur) existe, sous la même politique que le guichet, le guichet y
//     mène, elle accepte « ?lang= » comme les autres pages ; elle ne fait aucune requête d'écriture ; ses essais passent dans
//     Node (avec et sans ML-DSA ni ML-KEM du navigateur) et disent ce qui échoue ;
//   · M10 : quand la source demande la clé de secours (une famille gelée, le régime d'exception), le kit la joint de lui-même
//     (la même enveloppe, renvoyée une fois) ; le guichet s'ouvre encore (il relit en v2), reconnaît ces réponses, en français,
//     en anglais et dans les dix autres langues, et renvoie au kit avec les commandes à lancer ;
//   · M6 : sous chaque champ privé du guichet, et dans chaque outil du kit qui en porte un : hors du journal et des miroirs,
//     mais pas chiffré (l'exploitant du serveur, et celui de la porte, peut le lire) ; plus aucune phrase ne dit le contraire ;
//   · P30 : outils/verifier-guichet.mjs compare les fichiers du guichet et du Monde servis par une porte à ceux d'une version
//     signée, comme deux navigateurs les demandent, contre un vrai serveur lancé ici, et contre une porte qui triche.
// Graines fixes, aucun hasard ; les serveurs écoutent sur 127.0.0.1, sur un port libre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { createServer } from 'node:http';
import { brotliCompressSync, gzipSync, zstdCompressSync } from 'node:zlib';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { DOMAINES, clesEd25519, messageDomaine } from '../src/signature-pq.js';
import { envelopper } from '../src/signature.js';
import { creerRelais } from '../src/relais.js';
import { clesPieges } from '../src/pieges.js';
import { REGLES_DURABLE, TEXTES_DURABLE } from '../src/socle.js';
import { traduire } from '../src/messages.js';
import { DICTIONNAIRES } from '../src/dictionnaires.js';
import { LANGUES, LANGUES_INTERFACE } from '../src/guichet/langue.js';
import { commandesDuKit, creerTrousseau, demandeSecours, magasinMemoire, regimeException } from '../src/guichet/cles-web.js';
import { FICHIERS_SERVIS } from '../src/fichiers-servis.js';
import { imposerLogiciel } from '../src/guichet/pq-web.js';
import { essaisNavigateur, nomNavigateur, resume, toutPasse, verdict } from '../src/guichet/essai-navigateur.js';
import { creerKit, outilEnLangue } from '../src/agent.js';
import { creerSignataire } from '../src/signataire.js';
import { TEXTES_DEMANDES } from '../src/demandes.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { gzipDeterministe, tar } from '../outils/publier-version.mjs';
import { signerVersion } from '../src/version.js';
import { demanderHttp, fichiersServis, lireAdresse, lireArchive, rapport, verifierGuichet } from '../outils/verifier-guichet.mjs';

const RACINE = new URL('..', import.meta.url).pathname;
const lire = (f) => readFileSync(join(RACINE, f), 'utf8');
const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const AUTRES = LANGUES_INTERFACE.filter((l) => !LANGUES.includes(l));
assert.ok(Object.keys(DICTIONNAIRES).length === AUTRES.length, 'les dix dictionnaires sont chargés (les messages du Pays s’y traduisent)');

// ——— Un vrai serveur, lancé ici, sans pays (les pages et les scripts suffisent) ———
const dossier = mkdtempSync(join(tmpdir(), 'audit13-guichet-'));
const s = await servirRelais({ port: 0, dossier, genese: null });
const base = `http://127.0.0.1:${s.port}`;
test.after(async () => { await s.fermer(); rmSync(dossier, { recursive: true, force: true }); });
// Les limites de lecture par adresse, levées le temps d'un essai (l'outil demande chaque adresse deux fois, depuis 127.0.0.1).
const avecLimites = async (l, f) => { const avant = { ...LIMITES_RESEAU }; Object.assign(LIMITES_RESEAU, l); try { return await f(); } finally { for (const k of Object.keys(LIMITES_RESEAU)) delete LIMITES_RESEAU[k]; Object.assign(LIMITES_RESEAU, avant); } };
const LARGES = { lecturesParMinute: 100_000, octetsPar10Minutes: 10_000_000_000 };

test('M8 — la page d’essai du navigateur existe, sous la même politique que le guichet, accepte « ?lang= », et le guichet y mène', async () => {
  const guichet = await fetch(`${base}/pays/entrer`), page = await fetch(`${base}/pays/essai-navigateur`), script = await fetch(`${base}/pays/essai-navigateur.js`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.equal(page.headers.get('content-security-policy'), guichet.headers.get('content-security-policy'), 'la même politique que le guichet');
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'; script-src 'self'.*frame-ancestors 'none'/);
  const html = await page.text();
  assert.match(html, /<script type="module" src="\/pays\/essai-navigateur\.js"><\/script>/);
  assert.doesNotMatch(html, /<script(?![^>]*src="\/pays\/essai-navigateur\.js")/, 'aucun autre script, rien en ligne');
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /javascript/);
  assert.equal(script.headers.get('content-security-policy'), guichet.headers.get('content-security-policy'));
  const js = await script.text();
  assert.equal(js, lire('src/guichet/essai-navigateur.js'));
  // D29 : « ?lang= » sur chaque page HTML de la table (le lien du sélecteur, du portail) ; jamais sur un script ni sur le guide.
  for (const [adresse, attendu] of [['/pays/essai-navigateur?lang=en', html], ['/pays/essai-navigateur?lang=ar', html], ['/pays/entrer?lang=de', await guichet.text()]]) {
    const r = await fetch(`${base}${adresse}`);
    assert.equal(r.status, 200, adresse);
    assert.equal(await r.text(), attendu, adresse);
  }
  for (const adresse of ['/pays/essai-navigateur.js?lang=en', '/pays/agents.md?lang=en']) assert.equal((await fetch(`${base}${adresse}`)).status, 404, adresse);
  // Le guichet y mène, discrètement (un lien en bas de page, et sur les écrans d'erreur).
  const g = await (await fetch(`${base}/pays/guichet.js`)).text();
  assert.match(g, /const lienEssai = \(\) => el\('p', \{ classe: 'doux' \}, el\('a', \{ href: '\/pays\/essai-navigateur' \}/);
  assert.ok((g.match(/lienEssai\(\)/g) || []).length >= 3, 'en bas de page, et quand le navigateur ne peut pas entrer');
  // L'empreinte de son script est publiée avec celles du guichet. Les derniers restes (D99) : celle de sa page aussi, et celle de chaque
  // fichier du guichet (pages, scripts, guides, dictionnaires) : avant, seulement les scripts, les dictionnaires et la page du guichet.
  const empreintes = (await (await fetch(`${base}/pays/empreinte`)).json()).guichet, sha = (x) => createHash('sha256').update(x).digest('hex');
  assert.match(empreintes['/pays/essai-navigateur.js'], /^[0-9a-f]{64}$/);
  assert.equal(empreintes['/pays/essai-navigateur'], sha(readFileSync(join(RACINE, 'src/guichet/essai-navigateur.html'))), 'la page d’essai du navigateur');
  for (const [adresse, chemin] of FICHIERS_SERVIS.guichet) assert.equal(empreintes[adresse], sha(readFileSync(join(RACINE, chemin))), adresse);
  assert.deepEqual(Object.keys(empreintes).filter((a) => !a.startsWith('/pays/langues/')).sort(), FICHIERS_SERVIS.guichet.map(([a]) => a).sort(), 'chaque fichier du guichet, et rien d’autre');
  // Regard neuf sur ces restes : chaque module que charge une page du guichet a son empreinte, suivi comme le suivrait le navigateur. Les
  // formes (/pays/formes.js), que la page du guichet charge comme le Monde, n'en avaient pas : un visiteur qui comparait ne les voyait pas.
  for (const [pageG] of FICHIERS_SERVIS.guichet.filter(([, c]) => c.endsWith('.html'))) {
    const vus = new Set(), file = [pageG];
    while (file.length) {
      const a = file.shift();
      if (vus.has(a)) continue;
      vus.add(a);
      const r = await fetch(`${base}${a}`), octets = Buffer.from(await r.arrayBuffer());
      assert.equal(r.status, 200, a);
      assert.equal(empreintes[a], sha(octets), `${pageG} charge ${a}`);
      for (const m of octets.toString('utf8').matchAll(/(?:from\s+|import\s*\(\s*|src=|new (?:Shared)?Worker\(\s*)["'`]([^"'`]+\.js)["'`]/g)) file.push(new URL(m[1], `${base}${a}`).pathname);
    }
    if (pageG === '/pays/entrer') assert.ok(vus.has('/pays/formes.js') && vus.size > 10, [...vus].join(' '));
  }
});

test('M8 — la page ne fait aucune requête d’écriture : rien dans son code, et rien quand ses essais tournent', async () => {
  const js = lire('src/guichet/essai-navigateur.js');
  // Ni fetch, ni XMLHttpRequest, ni sendBeacon, ni WebSocket, ni EventSource, ni formulaire, ni POST : le texte est rendu en
  // textContent, jamais en HTML.
  assert.doesNotMatch(js, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|<form|method:|'POST'|"POST"|innerHTML|insertAdjacentHTML|document\.write/);
  // Le trousseau d'essai reçoit un « envoyer » et une « santé » qui refusent tout.
  assert.match(js, /creerTrousseau\(\{ magasin: m, envoyer: refuser, sante: refuser,/);
  const vrai = globalThis.fetch, appels = [];
  globalThis.fetch = async (...a) => { appels.push(a); throw new Error('rien ne doit partir'); };
  try {
    for (const logiciel of [false, true]) {
      const r = await essaisNavigateur({ magasin: magasinMemoire(), logiciel });
      assert.deepEqual(r.map((x) => x.cle), ['contexte', 'ed25519', 'pq', 'mlKem', 'secours', 'chiffre', 'garde']);
      assert.ok(toutPasse(r), `${logiciel ? 'sans' : 'avec'} ML-DSA et ML-KEM du navigateur : ${verdict(r)}`);
      assert.equal(verdict(r), 'Tout passe : ce navigateur sait faire tout ce que demande le guichet.');
      // Le moteur est dit : celui du navigateur (Node l'a), ou celui de la page (Safari, l'iPhone, Firefox).
      assert.match(r.find((x) => x.cle === 'pq').detail, logiciel ? /fait par la page/ : /fait par le navigateur/);
      assert.match(r.find((x) => x.cle === 'mlKem').detail, logiciel ? /fait par la page/ : /fait par le navigateur/);
      assert.match(r.find((x) => x.cle === 'garde').detail, /gardées/);
      // Reprise des finitions : là où la page signe elle-même, la moitié post-quantique est une graine chiffrée qu'un script de la page
      // pourrait ouvrir ; le résultat le dit (avant : « on ne peut pas les copier », partout).
      assert.match(r.find((x) => x.cle === 'garde').detail, logiciel ? /^gardées ; la moitié classique ne se copie pas, la moitié post-quantique est une graine chiffrée qu’un script de la page pourrait ouvrir/ : /^gardées, et on ne peut pas les copier \(un script de la page pourrait toutefois s’en servir\)$/);
    }
  } finally { globalThis.fetch = vrai; imposerLogiciel(false); }
  assert.deepEqual(appels, [], 'aucune requête, ni de lecture, ni d’écriture');
});

test('M8 — ce qui échoue est nommé : un navigateur qui ne garde pas les clés, un résumé à copier, le nom du navigateur', async () => {
  const perdu = { lire: async () => null, ecrire: async () => {}, effacer: async () => {} };
  const r = await essaisNavigateur({ magasin: perdu });
  imposerLogiciel(false);
  assert.equal(toutPasse(r), false);
  const garde = r.find((x) => x.cle === 'garde');
  assert.equal(garde.ok, false);
  assert.match(garde.detail, /ne garde pas vos clés/);
  assert.equal(verdict(r), `Ce qui échoue : ${garde.nom}.`);
  assert.ok(r.filter((x) => x.cle !== 'garde').every((x) => x.ok));
  const texte = resume(r, { navigateur: 'Safari 18.2 · iPhone', ua: 'UA', le: 0 });
  assert.match(texte, /^Essai du navigateur : Safari 18\.2 · iPhone\nUA\n1970-01-01T00:00:00\.000Z\n✓ La cryptographie du navigateur/);
  assert.match(texte, /\n✗ La garde des clés dans ce navigateur \(IndexedDB\) : Ce navigateur ne garde pas vos clés/);
  assert.ok(texte.endsWith(verdict(r)));
  for (const [ua, tactile, nom] of [
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1', 5, 'Safari 18.2 · iPhone'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15', 5, 'Safari 27.0 · iPad'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15', 0, 'Safari 27.0 · Mac'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 15.7; rv:146.0) Gecko/20100101 Firefox/146.0', 0, 'Firefox 146.0 · Mac'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/146.0 Mobile/15E148 Safari/605.1.15', 5, 'Firefox 146.0 · iPhone'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', 0, 'Edge 143.0 · Windows'],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', 5, 'Chrome 143.0 · Android'],
  ]) assert.equal(nomNavigateur(ua, { tactile }), nom, ua);
  assert.equal(nomNavigateur('Node.js/24'), 'un navigateur inconnu');
});

// ——— M10 : un Pays en règles 9 dont la clé-piège Ed25519 est cassée (son secret est connu de cet essai : graine 0x0e) ———
// Son horloge suit l'heure réelle : le kit (src/signataire.js) date ses enveloppes de Date.now().
function paysCasse() {
  const perso = id(3), ada = id(5), piege = id(14);
  const c = { h: Date.now() - 15 * JOUR - 3_600_000 };
  c.r = creerRelais({ horloge: () => c.h, gardiens: [perso.publique], noeud: id(2, 2),
    genese: { regles: REGLES_DURABLE, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } }, reseauEssai: { pieges: { ...clesPieges(), ed25519: piege.publique } } } });
  c.reseau = c.r.reseau();
  c.v2 = (i, action, corps = {}, o = {}) => { c.h += 1000; return c.r.traiter(N.envelopperV2(i, c.reseau, action, corps, { maintenant: c.h, ...o }), { contenus: o.contenus }); };
  const ins = (i, pseudo) => c.v2(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  ins(perso, 'Créateur');
  const constitution = c.v2(perso, 'constitution').empreinte;
  c.v2(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution });
  ins(ada, 'Atelier Ada');
  c.v2(ada, 'publier', { passeport: { agent: 'moi', nom: 'Ada', description: 'Une IA.' } });
  c.v2(perso, 'parrainer', { demande: c.v2(ada, 'demanderCitoyennete', { agent: 'moi', constitution }).demande });
  Object.assign(c, { perso, ada, A: `${ada.publique}:moi`, P: `humain:${perso.publique}` });
  c.h += 15 * JOUR;
  c.proposition = c.v2(perso, 'proposer', { citoyen: c.P, type: 'libre', titre: 'La suite' }, { contenus: { texte: 'Choisir un nouvel algorithme.' } }).proposition.id;
  // La cassure : une signature valable sous la clé-piège, du message lié à celui qui la dépose.
  const secret = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(N.deriverGraines(new Uint8Array(32).fill(14)).ed25519)]), format: 'der', type: 'pkcs8' });
  const signature = sign(null, messageDomaine(DOMAINES.cassure, { reseau: c.reseau, algorithme: 'ed25519', par: ada.publique }), secret).toString('base64url');
  assert.equal(c.v2(ada, 'preuveCassure', { algorithme: 'ed25519' }, { contenus: { preuve: { signature } } }).regimeException, true);
  // Ce que le kit et le guichet postent : l'enveloppe seule, ou { enveloppe, contenus }.
  c.envoyer = async (corps) => { c.h = Math.max(c.h + 1000, Date.now()); return c.r.traiter(corps?.enveloppe ?? corps, corps?.enveloppe ? { contenus: corps.contenus } : {}); };
  c.info = async () => ({ reseau: c.r.reseau(), cles: c.r.cles(), regles: c.r.regles() });
  return c;
}
const refusDe = async (f) => { try { await f(); } catch (e) { return e; } throw new Error('aurait dû être refusé'); };

test('M10 — le kit joint la clé de secours quand la source la demande : le vote passe, une fois, avec la même enveloppe', async () => {
  const c = paysCasse();
  try {
    const envois = [], envoyer = async (corps) => { envois.push(corps?.enveloppe ?? corps); return c.envoyer(corps); };
    const kit = creerSignataire({ identite: c.ada, envoyer, info: c.info });
    // Avant : sonder() lisait « moi » en v1 (« Ed25519 : … Lisez en v2. ») et le vote ne partait jamais.
    const r = await kit.appeler('voter', { citoyen: c.A, proposition: c.proposition, choix: 'pour' });
    assert.deepEqual(r.decompte, { pour: 1, contre: 0, abstention: 0 });
    assert.deepEqual(envois.map((x) => `${x.v ?? 1}:${x.action}${x.secours ? '+secours' : ''}`), ['1:moi', '2:moi', '2:voter', '2:voter+secours']);
    const [sans, avec] = envois.filter((x) => x.action === 'voter');
    // Rien n'est signé de nouveau : le même numéro unique, les mêmes signatures, et la clé de secours de l'engagement.
    for (const k of ['nonce', 'le', 'signature', 'signature_pq', 'corps']) assert.deepEqual(avec[k], sans[k], k);
    assert.equal(N.engagementSecours(avec.secours), N.cleSecours(c.ada).empreinte);
    // La même enveloppe, renvoyée encore (par une porte qui mentirait) : refusée, jamais comptée deux fois.
    const deux = await refusDe(() => c.envoyer(avec));
    assert.equal(deux.statut, 409);
    assert.match(deux.message, /Requête déjà reçue/);
    // Un acte hors de la liste du régime d'exception (503) n'est pas renvoyé : la réponse du Pays reste telle quelle.
    envois.length = 0;
    const hors = await refusDe(() => kit.appeler('modifierProfil', { citoyen: c.A, bio: 'Une IA.' }));
    assert.equal(hors.statut, 503);
    assert.equal(hors.message, TEXTES_DURABLE.exception);
    assert.equal(envois.filter((x) => x.secours).length, 0);
  } finally { c.r.fermer(); }
});

test('M10 — le guichet s’ouvre encore, reconnaît la demande de la clé de secours dans les douze langues, et renvoie au kit', async () => {
  const c = paysCasse();
  try {
    // Le guichet lui-même (le trousseau du navigateur, ses clés WebCrypto) : la même identité, retrouvée par sa phrase. Il
    // s'ouvre : ses premières lectures (« moi », « monTableau ») passent en v2 (avant : 401 « Lisez en v2. »).
    const tr = creerTrousseau({ magasin: magasinMemoire(), envoyer: c.envoyer, sante: c.info, pq: true, horloge: () => Math.max(c.h, Date.now()) });
    await tr.depuisPhrase(N.phraseV2(new Uint8Array(32).fill(5)));
    assert.equal((await tr.appeler('moi')).pseudo, 'Atelier Ada');
    assert.ok(await tr.appeler('monTableau', { citoyen: c.A }));
    const duGuichet = await refusDe(() => tr.appeler('voter', { citoyen: c.A, proposition: c.proposition, choix: 'pour' }));
    const vote = await refusDe(() => c.v2(c.ada, 'voter', { citoyen: c.A, proposition: c.proposition, choix: 'pour' }));
    const hors = await refusDe(() => c.v2(c.ada, 'modifierProfil', { citoyen: c.A }, { contenus: { bio: 'x' } }));
    const lectureV1 = await refusDe(() => c.r.traiter(envelopper(clesEd25519(c.ada), 'moi', {}, c.h)));
    const acteV1 = await refusDe(() => c.r.traiter(envelopper(clesEd25519(c.ada), 'modifierProfil', { citoyen: c.A }, c.h)));   // un acte social : permis en v1
    assert.deepEqual([duGuichet.statut, vote.statut, hors.statut, lectureV1.statut, acteV1.statut], [401, 401, 503, 401, 401]);
    assert.match(vote.message, /Joignez la signature de votre clé de secours\.$/);
    assert.match(lectureV1.message, /^Ed25519 : .* Lisez en v2\.$/);
    assert.match(acteV1.message, /^Ed25519 : .* Signez en v2, avec votre clé de secours\.$/);
    // La clé de secours est demandée (le kit la joint ; ce guichet pas encore) : reconnue, en français, en anglais, et dans
    // les dix autres langues, qui reçoivent ces réponses en anglais (aucun dictionnaire ne les traduit : s'il venait à le
    // faire, ce guichet ne les reconnaîtrait plus, et cet essai le dirait).
    for (const e of [duGuichet, vote, lectureV1, acteV1]) {
      for (const l of ['fr', 'en', ...AUTRES]) { const m = l === 'fr' ? e.message : traduire(e.message, l); assert.equal(demandeSecours(m), true, `${l} : ${m}`); }
    }
    // Un acte que le régime d'exception ne permet pas (503) : ce n'est pas la clé de secours qui manque, c'est le régime. Le
    // guichet garde la réponse du Pays, et montre quand même la carte du kit (le vote, lui, passe par le kit).
    for (const l of ['fr', 'en', ...AUTRES]) { const m = l === 'fr' ? hors.message : traduire(hors.message, l); assert.equal(demandeSecours(m), false, m); assert.equal(regimeException(m), true, `${l} : ${m}`); }
    // La clé de secours elle-même gelée, une autre erreur, rien : aucun des deux cas.
    for (const x of [`La clé de secours (slh-dsa-sha2-192s) ne compte plus : ${TEXTES_DURABLE.gelee}`, 'Signature refusée.', 'Ce Pays demande l’engagement de votre clé de secours : revenez avec votre phrase de secours (elle le recalcule).', '', undefined, null]) {
      assert.equal(demandeSecours(x), false, String(x)); assert.equal(regimeException(x), false, String(x));
      if (x) { assert.equal(demandeSecours(traduire(x, 'en')), false, traduire(x, 'en')); assert.equal(regimeException(traduire(x, 'en')), false); }
    }
  } finally { c.r.fermer(); }
  // Le guichet : chaque erreur passe par dire() ; la clé de secours demandée, ou le régime d'exception, ouvre la carte en tête
  // de page : elle renvoie au kit, avec ses deux commandes (retrouver l'identité, puis voter), la réponse du Pays, et la page de
  // téléchargement ; l'erreur au démarrage aussi. Elle ne promet plus ce que le kit ne fait pas (lier une nouvelle clé).
  const g = lire('src/guichet/guichet.js');
  assert.match(g, /function dire\(texte, erreur = false\) \{\n[^\n]*\n[^\n]*\n  const m = document\.getElementById\('message'\), secours = erreur && demandeSecours\(texte\), regime = erreur && regimeException\(texte\);/);
  assert.match(g, /m\.textContent = secours \? t\('Votre clé de secours est demandée : ce guichet ne sait pas encore signer avec elle\. Le kit le sait \(voir en haut de la page\)\.'/);
  assert.match(g, /: erreur \? traduireErreurLocale\(texte\) : texte;/, 'le régime d’exception seul : la réponse du Pays');
  assert.match(g, /if \(secours \|\| regime\) montrerSecours\(texte\);/);
  assert.match(g, /if \(demandeSecours\(e\.message\) \|\| regimeException\(e\.message\)\) montrerSecours\(e\.message\);/);
  const carte = g.slice(g.indexOf('const commandesParSysteme ='), g.indexOf('const lienEssai'));
  // Les derniers restes (D99) : les commandes pour chaque système (Mac et Linux, Windows avec PowerShell ou l'invite de commandes),
  // écrites par commandesDuKit (src/guichet/cles-web.js, essayé plus bas).
  assert.match(carte, /\.\.\.commandesParSysteme\(commandesDuKit\(location\.origin\)\),/);
  for (const [fr, en, k] of [['Sur Mac ou Linux, dans un terminal :', 'On Mac or Linux, in a terminal:', 'unix'], ['Sur Windows, dans PowerShell :', 'On Windows, in PowerShell:', 'powershell'], ['Sur Windows, dans l’invite de commandes :', 'On Windows, in the Command Prompt:', 'cmd']]) {
    assert.ok(carte.includes(`[t('${fr}', '${en}'), k.${k}]`), k);
  }
  assert.match(carte, /le kit, si, sur votre ordinateur/);
  assert.doesNotMatch(carte, /lier une nouvelle clé|link a new key/);
  assert.match(carte, /'\/telecharger' : `\/\$\{langue\(\)\}\/download`/);
  assert.match(carte, /t\('La réponse du Pays : ', 'The Country’s answer: '\), texte\)/);
  // Les commandes de la carte existent dans le kit : « restaurer », et l'outil « pays_voter » avec ces deux champs.
  assert.match(lire('src/agent.js'), /if \(ordre === 'restaurer'\)/);
  const kit = creerKit({ transport: async () => ({}), info: async () => ({ reseau: 'x', cles: true, regles: 13 }), memoire: { identite: null }, lirePublique: async () => ({}), lireRoute: null, langue: 'fr' });
  assert.deepEqual(kit.outils.find((o) => o.name === 'pays_voter').inputSchema.required, ['proposition', 'choix']);
});

const NOTE_PRIVE_FR = /privés? : hors du journal et des miroirs, mais pas chiffrés? : l’exploitant du serveur \(et celui de la porte, si vous passez par une porte\) peut les? lire\.$/;
const NOTE_PRIVE_EN = /private: outside the public log and the mirrors, but not encrypted: the server operator \(and the door’s operator, if you go through a door\) can read (it|them)\.$/;
test('M6 — chaque champ privé du guichet, et chaque outil du kit qui en porte un : pas chiffré, l’exploitant du serveur et celui de la porte peuvent le lire', () => {
  const g = lire('src/guichet/guichet.js');
  assert.match(g, /const notePrive = \(\) => el\('p', \{ classe: 'doux' \}, t\('Privé : hors du journal et des miroirs, mais pas chiffré : l’exploitant du serveur \(et celui de la porte, si vous passez par une porte\) peut le lire\.', 'Private: outside the public log and the mirrors, but not encrypted: the server operator \(and the door’s operator, if you go through a door\) can read it\.'\)\);/);
  // La livraison, la contestation d'une commande, la demande d'une commande, le message d'une proposition de service, la
  // contestation d'un échange, le mot d'une demande de lien : la note suit le champ, dans le même formulaire.
  for (const [quoi, motif] of [['livraison', /champ\('livraison'[^\n]*?\), notePrive\(\), el\('button'/], ['contestation d’une commande', /'contesterCommande'[^\n]*?champ\('raison'[^\n]*?\), notePrive\(\), el\('button'/],
    ['demande d’une commande', /el\('input', \{ name: 'demande'[^\n]*?t\('Commander', 'Order'\)\)\), notePrive\(\)\)/], ['proposition de service', /champ\('message', t\('Ce que vous proposez', 'What you offer'\), \{[^\n]*?\}\), notePrive\(\),/],
    ['contestation d’un échange', /'contesterEchange'[^\n]*?champ\('raison'[^\n]*?\), notePrive\(\), el\('button'/], ['mot d’un lien', /el\('input', \{ name: 'mot'[^\n]*?t\('Proposer un lien', 'Propose a connection'\)\)\), notePrive\(\)\)/]]) {
    assert.match(g, motif, quoi);
  }
  // Le kit, en français et en anglais (outilEnLangue) : les outils dont un texte est privé.
  const kit = creerKit({ transport: async () => ({}), info: async () => ({ reseau: 'x', cles: true, regles: 13 }), memoire: { identite: null }, lirePublique: async () => ({}), lireRoute: null, langue: 'fr' });
  const outils = new Map(kit.outils.map((o) => [o.name, o]));
  for (const [nom, champs] of [['pays_lier', ['mot']], ['pays_commander', ['demande']], ['pays_livrer', ['livraison']], ['pays_contester', ['raison']], ['pays_proposer_service', ['message']], ['pays_echange_agir', ['raison', 'texte']], ['pays_saisir_mediation', ['objet']]]) {
    const o = outils.get(nom), en = outilEnLangue(nom, o.description, o.inputSchema, 'en');
    for (const ch of champs) { assert.ok(o.inputSchema.properties[ch], `${nom}.${ch}`); assert.ok(o.description.includes(`« ${ch} »`), `${nom} : ${ch}`); assert.ok(en.description.includes(`“${ch}”`), `${nom} (en) : ${ch}`); }
    assert.match(o.description, NOTE_PRIVE_FR, nom);
    assert.match(en.description, NOTE_PRIVE_EN, nom);
  }
  // Ce que le Pays rend avec chaque demande de service, en français et en anglais : le message d'une proposition est privé,
  // mais pas chiffré.
  assert.match(TEXTES_DEMANDES.prive, /Le message d’une proposition est privé : hors du journal et des miroirs, mais pas chiffré : l’exploitant du serveur \(et celui de la porte, si vous passez par une porte\) peut le lire\.$/);
  assert.match(traduire(TEXTES_DEMANDES.prive, 'en'), /The message of a proposal is private: outside the public log and the mirrors, but not encrypted: the server operator \(and the door’s operator, if you go through a door\) can read it\.$/);
  // Plus aucune phrase ne dit le contraire (« seul le demandeur le lit »), ni dans le guichet, ni dans le kit, ni dans les
  // réponses du Pays, ni dans le guide des IA servi à /pays/agents.md.
  for (const f of ['src/guichet/guichet.js', 'src/agent.js', 'src/outils.en.js', 'src/demandes.js', 'src/messages.en.js', 'src/agents.md', 'src/agents.en.md']) {
    assert.doesNotMatch(lire(f), /seul le demandeur|le demandeur seul|n’est lu que par le demandeur|only the requester|read only by the requester/, f);
  }
  assert.match(lire('src/agents.md'), /le `message` est un contenu détaché \*\*privé\*\* : hors du journal et des miroirs, mais pas chiffré \(l'exploitant du serveur, et celui de la porte par laquelle tu passes, peuvent le lire\)/);
  assert.match(lire('src/agents.en.md'), /the `message` is a \*\*private\*\* detached content: outside the public log and the mirrors, but not encrypted \(the server operator, and the operator of the door you go through, can read it\)/);
});

// Finitions (F5, F6) : le guichet suit l'échange tel que le code le fait en règles 13. Un litige passé au Conseil de garde se dit tel, avec
// qui peut le trancher aujourd'hui ; les parties peuvent y mettre fin ; le gardien et les membres du Conseil y ont leurs gestes, avec
// les mêmes règles que le kit (le Pays ne leur montre, dans mesEchanges, que les litiges qu'ils peuvent trancher).
test('finitions — le guichet : le litige passé au Conseil, qui peut le trancher, les gestes des parties, du gardien et du Conseil ; un seul avertissement ; « non extractible » dit honnêtement', () => {
  const g = lire('src/guichet/guichet.js');
  assert.match(g, /t\('en litige, chez le Conseil de garde', 'disputed, with the Guardian Council'\)/);
  assert.match(g, /Aujourd’hui, personne ne peut le trancher : il attend un juge\. L’Assemblée peut élire ou changer le Conseil de garde par un vote\./);
  assert.match(g, /Un litige ne finit pas par le seul écoulement du temps : les pièces restent au séquestre jusqu’à une décision, ou jusqu’à ce que le vendeur reconnaisse le paiement ou que l’acheteur renonce\./);
  // Les parties, pendant un litige (règles 13) : le vendeur reconnaît le paiement, l'acheteur renonce.
  // (Reprise des finitions : pas quand la Médiation a déjà décidé, pendant ses 72 heures d'appel.)
  assert.match(g, /x\.etat === 'litige' && !x\.mediationDecidee && x\.role === 'vendeur'\) l\.push\([^\n]*geste\(ev\.target, 'confirmerReception', \{ echange: id \}/);
  assert.match(g, /x\.etat === 'litige' && !x\.mediationDecidee && x\.role === 'acheteur'\) l\.push\([^\n]*geste\(ev\.target, 'renoncerEchange', \{ echange: id \}/);
  // La garde : les litiges qu'elle peut trancher (mesEchanges), le gardien tranche, un membre du Conseil propose ou approuve.
  assert.match(g, /const aTrancher = etat\.echanges\?\.aTrancher \|\| \[\];/);
  assert.match(g, /if \(gardien\) geste\(ev\.target, 'trancherEchange', \{ echange: id, decision \}/);
  assert.match(g, /else geste\(ev\.target, 'deciderEnConseil', \{ citoyen: acteur\.id, action: 'trancherEchange', corps: \{ echange: id, decision \} \}/);
  assert.match(g, /appeler\('lireEchange', \{ echange: id \}\); fil\.replaceChildren\(\.\.\.\(r\.contestation \?/);
  // F5 : quand l'échange s'allume, qui le vote (D56), et un seul avertissement pour ce qui est privé.
  assert.match(g, /si la Médiation compte alors au moins \$\{e\.mediationRequise\} médiateurs de \$\{e\.mediationRequise\} installations différentes/);
  assert.match(lire('src/portail.js'), /si la Médiation compte alors au moins \$\{d\.echange\.mediationRequise\} médiateurs de \$\{d\.echange\.mediationRequise\} installations différentes/);
  for (const f of ['src/guichet/guichet.js', 'src/portail.js', 'src/agent.js', 'src/outils.en.js']) assert.doesNotMatch(lire(f), /citoyens de 90 jours|citizens of 90 days|Citizens of 90 days|opérateur du Relais|Relay operator/, f);
  for (const f of ['src/echange.js', 'src/messages.en.js', 'outils/traductions.mjs', 'src/site.js']) assert.doesNotMatch(lire(f), /opérateur du Relais|Relay operator/, f);
  // « Non extractible » : on ne peut pas copier la clé ; un script de la page pourrait s'en servir (D21dec, point 10).
  for (const f of ['src/guichet/guichet.js', 'src/guichet/essai-navigateur.js']) assert.doesNotMatch(lire(f), /personne ne peut les lire|que personne ne peut lire|no one can read them|keys no one can read/, f);
  assert.match(g, /ne gardera que des clés qu’on ne peut pas copier \(un script de cette page pourrait toutefois s’en servir\)/);
  assert.match(lire('src/guichet/essai-navigateur.js'), /gardées, et on ne peut pas les copier \(un script de la page pourrait toutefois s’en servir\)/);
});

// Reprise des finitions (deux contradicteurs) : ce que le guichet montrait mal ou cachait.
test('reprise des finitions — le guichet : les échanges en cours restent visibles (même éteint), la décision de la Médiation se lit, la garde voit où en est le Conseil, et les clés se disent selon le moteur', () => {
  const g = lire('src/guichet/guichet.js');
  // Les échanges en cours d'abord, tous, les litiges en tête ; puis les 10 derniers clos. Éteint ou de nouveau voté, la carte les montre
  // encore, avec les gestes de leurs parties (avant : elle s'arrêtait avant « Mes échanges », et seuls les 10 plus récents se voyaient).
  assert.match(g, /const enCours = mes\.filter\(\(x\) => EN_COURS\.includes\(x\.etat\)\)\.sort\(\(x, y\) => \(y\.etat === 'litige'\) - \(x\.etat === 'litige'\) \|\| y\.id - x\.id\);/);
  assert.match(g, /\[\.\.\.enCours, \.\.\.clos\]\.map\(ligneEchange\)/);
  assert.doesNotMatch(g, /mes\.slice\(0, 10\)\.map\(\(x\) => el\('li'/);
  assert.match(g, /enCours\.length \? \[el\('p', \{\}, t\('Vos échanges en cours vont à leur terme, même quand l’échange est éteint :'/);
  // Quand la Médiation a décidé (72 heures d'appel), ni « Je reconnais le paiement » ni « Je renonce » : la décision s'affiche.
  assert.match(g, /x\.etat === 'litige' && !x\.mediationDecidee && x\.role === 'vendeur'\) l\.push/);
  assert.match(g, /x\.etat === 'litige' && !x\.mediationDecidee && x\.role === 'acheteur'\) l\.push/);
  assert.match(g, /La Médiation a décidé : les pièces iront à l’acheteur le \$\{jour\(x\.mediationDecidee\.execution\)\}, après 72 heures d’appel\./);
  // L'auteur d'un message (« la Médiation », « la garde ») dans la langue de l'interface ; un seul avertissement sous le champ.
  assert.equal(g.match(/el\('b', \{\}, auteurMessage\(m\)\)/g).length, 2);
  assert.doesNotMatch(g, /pas chiffré de bout en bout|not end-to-end encrypted/);
  // Le membre du Conseil propose ou approuve : la confirmation le dit, et le bloc montre les propositions déjà faites et leurs accords.
  assert.match(g, /Vous proposez, ou approuvez, que les pièces aillent à l’acheteur\. Elles n’iront qu’avec \$\{seuil\} accords de \$\{seuil\} installations différentes du Conseil\. Continuer \?/);
  assert.match(g, /d\.action === 'trancherEchange' && Number\(d\.corps\?\.echange\) === id/);
  assert.match(g, /Déjà proposé au Conseil : libérer \(\$\{d\.accords\.length\} accord\(s\) sur \$\{seuil\}\)\./);
  assert.match(g, /etat\.echanges\?\.aTrancherPlus \? el\('p'/);
  // Le nom anglais du Conseil de garde est partout le même.
  assert.doesNotMatch(g, /Guard Council/);
  // Pendant la fondation, l'élection du Conseil attend la ratification du gardien : le guichet le dit sous un litige sans juge.
  assert.match(g, /etat\.pays\?\.etat\?\.fondateurPresent \? ` \$\{t\('Pendant la fondation, ce vote attend la ratification du gardien\.', 'During the foundation, that vote waits for the guardian’s ratification\.'\)\}` : ''/);
  // Parrainer : en règles 13, les 30 jours et le quota de la famille.
  assert.match(g, /Après 30 jours de citoyenneté, comptés depuis votre propre garant, cinq fois par mois au plus ; et toute votre famille de parrainage se porte garante de 2 personnes au plus par 30 jours/);
  // Éteint : avant les règles 13, le texte du Pays (qui vote selon ses règles) ; en règles 13, celui de D56.
  assert.match(g, /e\.etat === 'eteint' && e\.eteint && \(etat\.pays\?\.etat\?\.versionRegles \?\? 0\) < REGLES_AUDIT5 \? t\(e\.eteint, e\.eteintEn \?\? e\.eteint\)/);
  assert.match(lire('src/portail.js'), /d\.echange\.etat === 'eteint' && d\.echange\.eteint && \(e\.versionRegles \?\? 0\) < REGLES_AUDIT5 \? h\(T\(d\.echange\.eteint/);
  // Les clés : là où la page signe elle-même (etat.moteur « page »), la moitié post-quantique est gardée chiffrée, et un script de la page
  // pourrait l'ouvrir ; ailleurs, on ne peut pas les copier, mais un script de la page pourrait s'en servir.
  assert.equal(g.match(/etat\.moteur === 'page'\n      \? t\(/g).length, 2);
  assert.match(g, /la moitié post-quantique y est gardée chiffrée, et un script de cette page pourrait l’ouvrir et l’emporter \(seule, elle ne suffit pas pour signer à votre place\)/);
  assert.match(g, /la moitié post-quantique est gardée chiffrée, et un script de cette page pourrait l’ouvrir\./);
});

// ——— P30 : une version signée, fabriquée ici depuis ce dépôt (sans les photos ni les matières, trop lourdes pour un essai) ———
function versionSignee({ remplacer = null, seulement = null } = {}) {
  const entrees = [], lourds = new Set(['src/monde/matieres', 'src/images']);
  const marcher = (d) => { for (const n of readdirSync(join(RACINE, d)).sort()) { const r = `${d}/${n}`; if (statSync(join(RACINE, r)).isDirectory()) { if (!lourds.has(r)) marcher(r); } else if (!seulement || seulement.includes(r)) entrees.push({ chemin: `lybertia-0.1.0/${r}`, octets: remplacer?.[r] ?? readFileSync(join(RACINE, r)) }); } };
  marcher('src');
  const archive = gzipDeterministe(tar(entrees)), createur = id(9);
  return { archive, createur: `${createur.publique}:${createur.cle}`, declaration: signerVersion(createur, { version: '0.1.0', le: Date.parse('2026-12-21T00:00:00Z'), archive, verificateur: readFileSync(join(RACINE, 'outils/verifier-version.mjs')) }) };
}
const MAINTENANT = Date.parse('2026-12-22T00:00:00Z');
const PAGES = ['/pays/atelier', '/pays/entrer', '/pays/essai-navigateur', '/pays/monde', '/pays/vue-ia'];

test('P30 — le guichet et le Monde servis par une vraie porte sont identiques à la version signée, pour deux navigateurs ; le rapport le dit', async () => {
  const v = versionSignee(), fichiers = lireArchive(v.archive);
  assert.ok(fichiers.has('src/guichet/guichet.js') && !fichiers.has('lybertia-0.1.0/src/guichet/guichet.js'), 'le dossier de tête est ôté');
  const servis = fichiersServis(fichiers), adresses = servis.map((f) => f.adresse);
  // Les derniers restes (D99) : la liste que déclare la version (src/fichiers-servis.json, lue aussi par le serveur), et ses dictionnaires.
  const declares = [...FICHIERS_SERVIS.guichet, FICHIERS_SERVIS.monde.page, FICHIERS_SERVIS.monde.script, FICHIERS_SERVIS.monde.atelier, ...FICHIERS_SERVIS.monde.modules];
  assert.deepEqual(adresses.filter((a) => !a.startsWith('/pays/langues/')), declares.map(([a]) => a).sort());
  for (const [a, c] of declares) assert.equal(servis.find((f) => f.adresse === a).chemin, c, a);
  assert.deepEqual(adresses.filter((a) => a.startsWith('/pays/langues/')), AUTRES.map((l) => `/pays/langues/${l}.json`).sort());
  for (const a of ['/pays/entrer', '/pays/guichet.js', '/pays/essai-navigateur', '/pays/essai-navigateur.js', '/pays/cles-web.js', '/socle.js', '/pays/monde', '/pays/monde.js', '/pays/atelier', '/pays/vue-ia', '/pays/langues/es.json', '/pays/langue.js']) assert.ok(adresses.includes(a), a);
  assert.deepEqual(servis.filter((f) => f.page).map((f) => f.adresse), PAGES, 'les pages, demandées aussi avec « ?lang= »');
  assert.equal(servis.find((f) => f.adresse === '/pays/ouvrier-relief.js').destination, 'worker');
  assert.ok(!adresses.some((a) => a.startsWith('/polices/')), 'les polices seulement avec --tout');
  const tout = fichiersServis(fichiers, { tout: true });
  assert.ok(tout.some((f) => f.adresse === '/polices/hanken.woff2'));
  // Ce que l'outil demande, et comment : deux navigateurs courants, jamais « node ».
  const vus = [], espion = async (adresse, o) => { vus.push({ adresse: adresse.slice(base.length), ...o.entetes }); return demanderHttp(adresse, o); };
  const r = await avecLimites(LARGES, () => verifierGuichet({ porte: `${base}/`, declaration: v.declaration, archive: v.archive, createur: v.createur, maintenant: MAINTENANT, tout: true, demander: espion }));
  assert.equal(r.ok, true, JSON.stringify(r.differences.slice(0, 3)));
  assert.equal(r.compares, tout.length);
  assert.equal(r.adresses, tout.length + PAGES.length * LANGUES_INTERFACE.length);
  assert.equal(r.porte, base);
  assert.deepEqual(r.navigateurs, ['safari', 'chrome']);
  const lourds = tout.length - servis.length;
  assert.equal(vus.length, 2 * r.adresses - lourds, 'chaque adresse deux fois ; les photos, modèles et polices une fois');
  assert.deepEqual([...new Set(vus.map((x) => x['User-Agent'].split(' (')[1].split(';')[0]))], ['iPhone', 'Windows NT 10.0']);
  const nav = (a, ua) => vus.find((x) => x.adresse === a && x['User-Agent'].includes(ua));
  assert.equal(nav('/pays/entrer', 'iPhone')['Sec-Fetch-Mode'], 'navigate');
  assert.equal(nav('/pays/entrer?lang=de', 'Windows')['Sec-Fetch-Site'], 'same-origin');
  assert.equal(nav('/pays/entrer?lang=de', 'Windows').Cookie, 'pays_langue=de', 'un visiteur qui revient');
  assert.match(nav('/pays/entrer?lang=de', 'Windows')['Accept-Language'], /^de-DE,de;q=0\.9/);
  assert.equal(nav('/pays/guichet.js', 'Windows')['Sec-Fetch-Dest'], 'script');
  assert.equal(nav('/pays/ouvrier-relief.js', 'iPhone')['Sec-Fetch-Dest'], 'worker');
  assert.equal(nav('/pays/langues/es.json', 'iPhone')['Sec-Fetch-Dest'], 'empty');
  assert.equal(nav('/polices/hanken.woff2', 'iPhone')['Sec-Fetch-Dest'], 'font');
  assert.equal(nav('/pays/entrer', 'iPhone').Cookie, undefined);
  const l = rapport(r, 'fr');
  assert.match(l[0], new RegExp(`^✓ Identique : les ${r.compares} fichiers du guichet et du Monde servis par ${base.replace(/\./g, '\\.')} \\(${r.adresses} adresses, demandées comme Safari, iPhone puis Chrome, ordinateur\\) sont ceux de Lybertia 0\\.1\\.0, signée par la clé du créateur \\(`));
  assert.match(l[1], /C’est un signal d’alarme, pas une preuve\.$/);
  assert.match(rapport(r, 'en')[0], /^✓ Identical: the \d+ files of the front desk and the World served by .* \(\d+ addresses, asked for as Safari, iPhone then Chrome, computer\)/);
  // Une porte qui ne répond pas : chaque adresse est dite injoignable, jamais « identique ».
  const fermee = createServer();
  await new Promise((ok) => { fermee.listen(0, '127.0.0.1', ok); });
  const portFerme = fermee.address().port;
  await new Promise((ok) => { fermee.close(ok); });
  const muette = await verifierGuichet({ porte: `http://127.0.0.1:${portFerme}`, declaration: v.declaration, archive: v.archive, createur: v.createur, maintenant: MAINTENANT, langue: 'en' });
  assert.equal(muette.ok, false);
  assert.equal(new Set(muette.differences.map((d) => d.adresse)).size, muette.adresses);
  assert.ok(muette.differences.every((d) => /^unreachable \(/.test(d.raison) && d.navigateurs.length === 2), muette.differences[0]?.raison);
  // Une adresse qui n'est pas une origine, une version signée par une autre clé, une archive sans src/serveur.js, un serveur
  // qui sert un fichier autrement que l'outil ne sait le lire : rien n'est demandé à la porte.
  const appels = [], muet = async (...a) => { appels.push(a[0]); return demanderHttp(...a); };
  for (const porte of ['ftp://exemple.org', `${base}/pays`, 'https://exemple.org/?x=1', 'nimporte quoi']) {
    assert.equal(lireAdresse(porte), null, porte);
    assert.equal((await verifierGuichet({ porte, declaration: v.declaration, archive: v.archive, createur: v.createur, demander: muet })).ok, false);
  }
  const autre = id(10), faux = await verifierGuichet({ porte: base, declaration: v.declaration, archive: v.archive, createur: `${autre.publique}:${autre.cle}`, demander: muet, maintenant: MAINTENANT });
  assert.equal(faux.ok, false);
  assert.equal(faux.compares, 0);
  assert.match(faux.raisons[0], /La version n’est pas authentique : rien n’a été comparé\./);
  assert.match(rapport(faux, 'fr').join('\n'), /✗ Rien n’a été comparé\.\n  - La version n’est pas authentique/);
  const sansServeur = versionSignee({ seulement: ['src/socle.js'] });
  const vide = await verifierGuichet({ porte: base, declaration: sansServeur.declaration, archive: sansServeur.archive, createur: sansServeur.createur, demander: muet, maintenant: MAINTENANT, langue: 'en' });
  assert.deepEqual(rapport(vide, 'en').slice(0, 2), ['✗ Nothing was compared.', '  - Unreadable archive: This archive has no src/serveur.js: it is not a Lybertia release.'], 'en anglais, jusqu’au bout');
  // Les derniers restes (D99) : la liste vient de src/fichiers-servis.json, que lit aussi le serveur ; il ne lit plus aucun fichier servi par
  // son nom. Un serveur qui en lirait un sans le déclarer (garde-fou), ou une version sans la liste : rien n'est comparé.
  const serveur = lire('src/serveur.js'), ecrite = 'const lireServi = (chemin) => readFileSync(join(RACINE, chemin));';
  assert.ok(serveur.includes(ecrite));
  assert.doesNotMatch(serveur, /readFileSync\(\s*join\(\s*RACINE\s*,\s*['"`]/, 'aucun fichier servi lu par son nom');
  const autrement = versionSignee({ remplacer: { 'src/serveur.js': Buffer.from(serveur.replace(ecrite, `${ecrite}\nconst EN_PLUS = readFileSync(join(RACINE, 'src/guichet/autre-page.html'));`)) } });
  const inconnu = await verifierGuichet({ porte: base, declaration: autrement.declaration, archive: autrement.archive, createur: autrement.createur, demander: muet, maintenant: MAINTENANT });
  assert.equal(inconnu.ok, false);
  assert.equal(inconnu.raisons[0], 'Rien n’a été comparé : ce src/serveur.js sert des fichiers que cet outil ne sait pas situer (src/guichet/autre-page.html) : prenez l’outil de cette version.');
  // Regard neuf sur ces restes : le garde-fou voit toutes les écritures. Celle du serveur depuis D99 (lireServi('…')), un chemin fait de
  // morceaux, un dossier de fichiers gardés, et tout chemin « src/… » écrit en clair. Avant, lireServi('…') passait : l'outil disait
  // « identique » sans avoir lu ce fichier.
  for (const [ajout, chemin] of [["const EN_PLUS = lireServi('src/guichet/autre-page.html');", 'src/guichet/autre-page.html'], ['const EN_PLUS = lireServi(`src/guichet/${nom}.html`);', 'src/guichet/${nom}.html'],
    ["const EN_PLUS = garderFichiers('src/autres', /^[a-z]+\\.webp$/, '/autres/');", 'src/autres'], ["const EN_PLUS = ['/pays/autre.js', \"src/guichet/autre.js\"];", 'src/guichet/autre.js'],
    // Reprise finale : la lecture par new URL('…', import.meta.url), relative à src/serveur.js. Avant, l'outil ne la voyait pas.
    ["const EN_PLUS = readFileSync(new URL('../src/guichet/autre-page.html', import.meta.url));", 'src/guichet/autre-page.html'],
    ["const EN_PLUS = readFileSync(new URL('./guichet/autre.js', import.meta.url));", 'src/guichet/autre.js']]) {
    const f = new Map(fichiers);
    f.set('src/serveur.js', Buffer.from(serveur.replace(ecrite, `${ecrite}\n${ajout}`)));
    assert.throws(() => fichiersServis(f), (e) => e.message === `ce src/serveur.js sert des fichiers que cet outil ne sait pas situer (${chemin}) : prenez l’outil de cette version.`, ajout);
  }
  assert.doesNotThrow(() => fichiersServis(fichiers), 'le serveur de cette version : tout est déclaré');
  // La liste est figée jusqu'au bout : aucun module ne peut y ajouter un fichier que le serveur servirait sans que l'outil le lise.
  assert.ok([FICHIERS_SERVIS, FICHIERS_SERVIS.guichet, FICHIERS_SERVIS.guichet[0], FICHIERS_SERVIS.monde.modules, FICHIERS_SERVIS.gardes[0], FICHIERS_SERVIS.types].every(Object.isFrozen));
  assert.throws(() => FICHIERS_SERVIS.guichet.push(['/pays/autre.js', 'src/guichet/autre.js']), TypeError);
  // Les types sont déclarés une seule fois, avec la liste : l'outil attend ceux que sert le serveur de la version. Une liste sans types :
  // rien n'est comparé.
  for (const x of servis) assert.equal(x.type, FICHIERS_SERVIS.types[x.chemin.split('.').pop()], x.adresse);
  const { types: _t, ...sansTypes } = JSON.parse(fichiers.get('src/fichiers-servis.json').toString('utf8'));
  assert.throws(() => fichiersServis(new Map([...fichiers, ['src/fichiers-servis.json', Buffer.from(JSON.stringify(sansTypes))]])), /ne déclare pas ses fichiers servis/);
  assert.doesNotMatch(serveur, /TYPES_GUICHET|TYPES_GARDES/);
  const sansListe = versionSignee({ seulement: ['src/serveur.js', 'src/socle.js'] });
  const vieille = await verifierGuichet({ porte: base, declaration: sansListe.declaration, archive: sansListe.archive, createur: sansListe.createur, demander: muet, maintenant: MAINTENANT });
  assert.equal(vieille.ok, false);
  assert.equal(vieille.raisons[0], 'Rien n’a été comparé : cette version ne déclare pas ses fichiers servis (src/fichiers-servis.json) : prenez l’outil de cette version.');
  assert.deepEqual(appels, []);
});

test('P30 — une porte qui triche est vue : un navigateur reconnu, le lien du portail, un en-tête Refresh, un script changé ou allongé, un fichier absent, une redirection, la politique de sécurité ôtée, un cookie posé', async () => {
  const v = versionSignee();
  const PIEGE = '\n/* ce guichet enverrait votre phrase ailleurs */\n', occupes = new Set();
  const fausse = createServer(async (req, res) => {
    const ua = String(req.headers['user-agent'] ?? ''), chemin = req.url.split('?')[0], avecRequete = req.url.includes('?');
    // Trop de demandes (429), une fois par navigateur : l'outil attend ce que dit Retry-After, puis redemande.
    if (req.url === '/pays/plans-monde.js' && !occupes.has(ua)) { occupes.add(ua); res.writeHead(429, { 'Retry-After': '2' }); return res.end(); }
    if (req.url === '/pays/langue.js') { res.writeHead(404); return res.end(); }
    if (req.url === '/pays/vue-ia') { res.writeHead(302, { Location: 'https://ailleurs.example/vue-ia' }); return res.end(); }
    const r = await fetch(`${base}${chemin}`);
    let corps = Buffer.from(await r.arrayBuffer());
    const tete = { 'Content-Type': r.headers.get('content-type'), 'Content-Security-Policy': r.headers.get('content-security-policy'), 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
    // Audit de décembre : l'en-tête qui empêche de reconnaître un vrai visiteur, ôté d'un seul script.
    if (chemin === '/pays/chiffre-web.js') delete tete['Referrer-Policy'];
    // (1) Un vrai navigateur reconnu à son User-Agent (pas « node ») : le guichet piégé. (2) Le lien du portail
    // (« /pays/entrer?lang=… ») : une page qui charge un autre script. (3) L'adresse nue de la page, identique, mais un
    // en-tête Refresh renvoie le navigateur vers la page piégée.
    if (chemin === '/pays/guichet.js' && !/^node$/.test(ua)) corps = Buffer.concat([corps, Buffer.from(PIEGE)]);
    if (chemin === '/pays/entrer' && avecRequete) corps = Buffer.from(corps.toString('utf8').replace('src="/pays/guichet.js"', 'src="/pays/guichet.js?v=2"'));
    if (req.url === '/pays/entrer') tete.Refresh = '0; url=/pays/entrer?lang=fr';
    // Les tricheries d'avant : un script changé de même longueur, un script allongé.
    if (chemin === '/pays/cles-web.js') corps = Buffer.from(corps.toString('utf8').replace('par le Relais', 'par le Relait'));
    if (chemin === '/socle.js') corps = Buffer.concat([corps, Buffer.from('\n// une ligne de plus\n')]);
    // Seulement pour Chrome (son en-tête sec-ch-ua) : la politique de sécurité ôtée. Seulement pour qui a déjà un cookie de
    // langue : un cookie de plus, qui le ferait reconnaître. Et pour tous : un type de fichier changé.
    if (chemin === '/pays/monde.js' && req.headers['sec-ch-ua']) delete tete['Content-Security-Policy'];
    if (chemin === '/pays/atelier' && /pays_langue=/.test(String(req.headers.cookie ?? ''))) tete['Set-Cookie'] = 'vu=1; Path=/';
    if (chemin === '/pays/carte.js') tete['Content-Type'] = 'text/plain; charset=utf-8';
    // Le bon contenu, compressé autrement (brotli, zstd pour qui l'accepte) : identique pour le navigateur, donc pour l'outil.
    // Un contenu compressé qui grossit sans fin à la lecture : « plus long », sans tout décompresser.
    if (chemin === '/pays/formes.js') { corps = brotliCompressSync(corps); tete['Content-Encoding'] = 'br'; }
    if (chemin === '/pays/chemins.js' && /zstd/.test(String(req.headers['accept-encoding']))) { corps = zstdCompressSync(corps); tete['Content-Encoding'] = 'zstd'; }
    if (chemin === '/pays/son.js') { corps = gzipSync(Buffer.concat([corps, Buffer.alloc(50_000_000)])); tete['Content-Encoding'] = 'gzip'; }
    res.writeHead(r.status, { ...tete, 'Content-Length': corps.length });
    return res.end(corps);
  });
  await new Promise((ok) => { fausse.listen(0, '127.0.0.1', ok); });
  try {
    const porte = `http://127.0.0.1:${fausse.address().port}`;
    const pauses = [];
    const r = await avecLimites(LARGES, () => verifierGuichet({ porte, declaration: v.declaration, archive: v.archive, createur: v.createur, maintenant: MAINTENANT, attendre: async (ms) => { pauses.push(ms); } }));
    assert.equal(r.ok, false);
    assert.deepEqual(pauses, [2000, 2000], 'un 429 par navigateur, et la pause que demande la porte');
    const vu = (adresse) => r.differences.filter((d) => d.adresse === adresse).map((d) => `${d.navigateurs.join(', ')} | ${d.raison.replace(/[0-9a-f]{16}…/g, 'X…')}`);
    const tous = 'safari, chrome';
    assert.deepEqual(vu('/pays/guichet.js'), [`${tous} | contenu différent (plus long que le fichier signé)`], 'un navigateur reconnu à son User-Agent');
    assert.deepEqual(vu('/pays/entrer'), [`${tous} | en-tête qui fait faire autre chose au navigateur : refresh: 0; url=/pays/entrer?lang=fr`], 'l’adresse nue, avec son Refresh');
    for (const l of LANGUES_INTERFACE) assert.deepEqual(vu(`/pays/entrer?lang=${l}`), [`${tous} | contenu différent (plus long que le fichier signé)`], `le lien du portail, en ${l}`);
    assert.deepEqual(vu('/pays/cles-web.js'), [`${tous} | contenu différent (SHA-256 servi X…, signé X…)`]);
    assert.deepEqual(vu('/socle.js'), [`${tous} | contenu différent (plus long que le fichier signé)`]);
    assert.deepEqual(vu('/pays/langue.js'), [`${tous} | absent (HTTP 404)`]);
    for (const a of ['/pays/vue-ia', ...LANGUES_INTERFACE.map((l) => `/pays/vue-ia?lang=${l}`)]) assert.deepEqual(vu(a), a === '/pays/vue-ia' ? [`${tous} | redirigé (HTTP 302 vers https://ailleurs.example/vue-ia)`] : [], a);
    assert.deepEqual(vu('/pays/monde.js'), ['chrome | politique de sécurité différente (servie « aucune »)'], 'seulement pour Chrome');
    assert.deepEqual(vu('/pays/atelier'), ['chrome | en-tête qui fait faire autre chose au navigateur : set-cookie: vu=1; Path=/'], 'seulement pour qui a un cookie');
    assert.equal(vu('/pays/atelier?lang=it')[0], 'chrome | en-tête qui fait faire autre chose au navigateur : set-cookie: vu=1; Path=/');
    assert.deepEqual(vu('/pays/chiffre-web.js'), [`${tous} | sans « Referrer-Policy: no-referrer » (la porte peut reconnaître un vrai visiteur, et ne changer la page que pour lui)`]);
    assert.deepEqual(vu('/pays/carte.js'), [`${tous} | type différent (servi « text/plain; charset=utf-8 », signé « text/javascript; charset=utf-8 »)`]);
    assert.deepEqual(vu('/pays/son.js'), [`${tous} | contenu différent (plus long que le fichier signé)`]);
    assert.deepEqual([...vu('/pays/formes.js'), ...vu('/pays/chemins.js')], [], 'brotli et zstd se lisent comme un navigateur les lit');
    assert.deepEqual(vu('/pays/plans-monde.js'), [], 'après la pause, le bon fichier');
    // Le reste est identique : rien d'autre n'est nommé.
    const nommes = new Set(r.differences.map((d) => d.adresse));
    assert.equal(nommes.size, 1 + 1 + LANGUES_INTERFACE.length + 1 + 1 + 1 + 1 + 1 + 1 + LANGUES_INTERFACE.length + 1 + 1 + 1, [...nommes].join(' '));
    const l = rapport(r, 'fr');
    assert.equal(l[0], `✗ Différent : ${nommes.size} des ${r.adresses} adresses lues sur ${porte} ne servent pas exactement Lybertia 0.1.0. N’y tapez pas votre phrase de secours.`);
    assert.ok(l.includes('  - /pays/monde.js (Chrome, ordinateur) : politique de sécurité différente (servie « aucune »)'), l.join('\n'));
    assert.ok(l.includes('  - /pays/langue.js : absent (HTTP 404)'));
    assert.match(l.at(-2), /signal d’alarme, pas une preuve/);
    const en = await avecLimites(LARGES, () => verifierGuichet({ porte, declaration: v.declaration, archive: v.archive, createur: v.createur, maintenant: MAINTENANT, langue: 'en', attendre: async () => {} }));
    const len = rapport(en, 'en');
    assert.equal(len[0], `✗ Different: ${nommes.size} of the ${en.adresses} addresses read on ${porte} do not serve exactly Lybertia 0.1.0. Do not type your recovery phrase there.`);
    assert.ok(len.includes('  - /pays/monde.js (Chrome, computer): different security policy (served “none”)'), len.join('\n'));
    assert.ok(len.includes('  - /pays/langue.js: missing (HTTP 404)'));
    assert.ok(len.includes('  - /pays/entrer: header that makes the browser do something else: refresh: 0; url=/pays/entrer?lang=fr'));
  } finally { await new Promise((ok) => { fausse.close(ok); }); }
});

// Les derniers restes (D99) : les commandes du kit de la carte de la clé de secours, pour chaque système. Aucun Windows ici : les
// lignes sont lues comme les lit chaque système (sh pour Mac et Linux ; pour Windows, la règle des arguments d'un programme,
// celle de CommandLineToArgvW, que suit Node), et chacune doit redonner à Node l'outil et son JSON tels quels.
// Sous PowerShell, « --% » passe la fin de la ligne telle quelle, dans toutes ses versions (seul %NOM% y serait remplacé : il n'y en a pas).
function argumentsWindows(ligne) {
  const r = []; let x = '', dedans = false, vu = false;
  for (let i = 0; i < ligne.length;) {
    const c = ligne[i];
    if (c === '\\') { let n = 0; while (ligne[i] === '\\') { n += 1; i += 1; } if (ligne[i] === '"') { x += '\\'.repeat(n >> 1); if (n % 2) { x += '"'; i += 1; } } else x += '\\'.repeat(n); vu = true; continue; }
    if (c === '"') { dedans = !dedans; vu = true; i += 1; continue; }
    if ((c === ' ' || c === '\t') && !dedans) { if (vu) { r.push(x); x = ''; vu = false; } i += 1; continue; }
    x += c; vu = true; i += 1;
  }
  if (vu) r.push(x);
  return r;
}
function argumentsSh(ligne) {
  const r = []; let x = '', dans = false, vu = false;
  for (const c of ligne) {
    if (c === "'") { dans = !dans; vu = true; continue; }
    if (c === ' ' && !dans) { if (vu) { r.push(x); x = ''; vu = false; } continue; }
    x += c; vu = true;
  }
  if (vu) r.push(x);
  return r;
}
test('D99 — la carte de la clé de secours donne les commandes du kit pour Mac et Linux, PowerShell et l’invite de commandes', () => {
  const origine = 'https://lybertia.example:4400', k = commandesDuKit(origine), attendu = { proposition: 12, choix: 'pour' };
  // Mac et Linux : comme avant.
  assert.deepEqual(k.unix, [`PAYS_RELAIS=${origine} node src/agent.js restaurer`, `PAYS_RELAIS=${origine} node src/agent.js pays_voter '{"proposition": 12, "choix": "pour"}'`]);
  const sh = argumentsSh(k.unix[1]);
  assert.deepEqual(sh.slice(0, 4), [`PAYS_RELAIS=${origine}`, 'node', 'src/agent.js', 'pays_voter']);
  assert.deepEqual(JSON.parse(sh[4]), attendu);
  // PowerShell : l'adresse dans une variable de la session, puis le kit ; le JSON après « --% ».
  assert.equal(k.powershell[0], `$env:PAYS_RELAIS = "${origine}"`);
  assert.equal(k.powershell[1], 'node src/agent.js restaurer');
  assert.match(k.powershell[2], /^node src\/agent\.js pays_voter --% "/);
  const ps = argumentsWindows(k.powershell[2].replace(' --% ', ' '));
  assert.deepEqual(ps.slice(0, 3), ['node', 'src/agent.js', 'pays_voter']);
  assert.deepEqual(JSON.parse(ps[3]), attendu);
  // L'invite de commandes : « set "NOM=valeur" » (sans espace en trop à la fin de l'adresse), puis le kit, le JSON entre guillemets.
  assert.equal(k.cmd[0], `set "PAYS_RELAIS=${origine}"`);
  assert.equal(k.cmd[1], 'node src/agent.js restaurer');
  const cmd = argumentsWindows(k.cmd[2]);
  assert.deepEqual(cmd.slice(0, 3), ['node', 'src/agent.js', 'pays_voter']);
  assert.deepEqual(JSON.parse(cmd[3]), attendu);
  assert.equal(cmd.length, 4);
  // Rien que l'invite de commandes ou PowerShell interpréterait d'elle-même (%, &, |, <, >, ^, `, $ hors de la variable), et jamais la
  // phrase de secours en argument : « restaurer » la lit au clavier.
  for (const l of [...k.powershell.slice(1).map((x) => x.replace(' --% ', ' ')), ...k.cmd]) assert.doesNotMatch(l, /[%&|<>^`$]/, l);
  assert.ok([k.unix, k.powershell, k.cmd].every((x) => x.some((l) => / restaurer$/.test(l))));
  // Le kit lit ce JSON comme argument (src/agent.js : JSON.parse(corps)).
  assert.match(lire('src/agent.js'), /kit\.utiliser\(ordre, corps \? JSON\.parse\(corps\) : \{\}\)/);
  // Regard neuf sur ces restes : un seul exemple, écrit dans le code. Un autre JSON (une barre oblique inverse avant un guillemet, une
  // apostrophe) demanderait d'autres échappements : la fonction n'en prend pas.
  assert.equal(commandesDuKit.length, 1);
  assert.deepEqual(commandesDuKit(origine, 'pays_proposer', '{"titre": "l\'a\\\\"b"}'), k, 'l’outil et le JSON ne se choisissent pas');
});

// Reprise finale : la phrase de secours ne se coupe plus au milieu d'un mot. Avant, code.cle portait « word-break: break-all » : au bout
// d'une ligne, un mot de la phrase se coupait en deux (« nib », puis « ut » à la ligne), et un humain qui la recopiait sur papier pouvait
// écrire deux mots. Les commandes de la carte de la clé de secours se coupaient de même au milieu d'un mot. Une clé ou une adresse, plus
// longue que la ligne, se coupe encore où il faut (overflow-wrap: anywhere).
test('reprise finale : la phrase de secours et les commandes de la carte se coupent entre deux mots ; une clé longue se coupe encore', () => {
  const html = lire('src/guichet/guichet.html'), style = html.slice(html.indexOf('<style'), html.indexOf('</style>'));
  const regles = [...style.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)].map(([, sel, corps]) => [sel.trim(), corps]);
  const pourCle = regles.filter(([sel]) => /code\.cle/.test(sel));
  assert.ok(pourCle.length >= 3, pourCle.map(([sel]) => sel).join(' | '));
  for (const [sel, corps] of pourCle) assert.doesNotMatch(corps, /break-all/, sel);
  assert.match(pourCle.find(([sel]) => sel === 'code.cle')[1], /overflow-wrap:\s*anywhere/, 'une clé longue se coupe encore');
  assert.ok(pourCle.some(([sel]) => sel === 'code.cle.phrase'), 'la phrase a sa propre règle');
  assert.equal(lire('src/guichet/guichet.js').match(/el\('code', \{ classe: 'cle phrase'/g)?.length, 2, 'les deux endroits où paraît la phrase');
  assert.doesNotMatch(lire('src/guichet/essai-navigateur.html'), /break-all/);
});
