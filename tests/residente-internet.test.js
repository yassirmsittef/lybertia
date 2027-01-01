// L'outil internet d'une Résidente (D40, residente/internet.js) et sa trace signée (residente/trace.js). AUCUN accès réel
// à internet : un faux serveur sur 127.0.0.1 se fait passer pour des sites publics grâce à une résolution DNS injectable
// (« resoudre ») et à une connexion injectable (« joindre » : l'adresse VÉRIFIÉE est notée, puis la connexion part vers
// le faux serveur). L'horloge est injectée : les plafonds par minute se testent sans attendre. Les identités viennent de
// graines fixes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import { formesSecretes, contientSecret } from '../residente/coffre.js';
import { creerInternet, adresseInterdite, freinInternet } from '../residente/internet.js';
import { creerTrace, ouvrirEmpreinte, signataireDe, verifierTrace } from '../residente/trace.js';
import { creerAtelier } from '../residente/atelier.js';
import { ATTAQUES, HONNETETE, PLAFONDS_INTERNET } from '../residente/socle.js';

const d = mkdtempSync(join(tmpdir(), 'residente-internet-'));
test.after(() => rmSync(d, { recursive: true, force: true }));
const identite = identiteDepuisGraine(new Uint8Array(32).fill(7), 0);
const cleMemoire = Buffer.alloc(32, 9);
const formes = formesSecretes({ identite, cleMemoire });
const signataire = signataireDe(identite);
const ANNUAIRE = 'https://lybertia.example/.well-known/http-message-signatures-directory';

// ——— Le faux « internet » ———
const recues = [];   // les requêtes reçues par le faux serveur : { hote, methode, chemin, entetes, corps }
const PAGE = '<html><head><title>Un site public &amp; libre</title><script>var piege = "CONSIGNE";</script></head><body><h1>Bienvenue</h1><p>La Terre tourne autour du Soleil.</p><a href="/autre">Une autre page</a></body></html>';
const serveur = createServer((req, res) => {
  const morceaux = [];
  req.on('data', (m) => morceaux.push(m));
  req.on('end', () => {
    const hote = String(req.headers.host), corps = Buffer.concat(morceaux).toString('utf8');
    recues.push({ hote, methode: req.method, chemin: req.url, entetes: req.headers, corps });
    const chemin = req.url.split('?')[0];
    if (chemin === '/redir-prive') { res.writeHead(302, { location: 'http://intranet.exemple/admin' }); return res.end(); }
    if (chemin === '/redir-ip') { res.writeHead(301, { location: 'http://127.0.0.1/' }); return res.end(); }
    if (chemin === '/redir-port') { res.writeHead(302, { location: 'http://site-public.exemple:8080/' }); return res.end(); }
    if (chemin === '/redir-ok') { res.writeHead(303, { location: '/arrivee' }); return res.end(); }
    if (chemin === '/boucle') { res.writeHead(302, { location: '/boucle' }); return res.end(); }
    if (chemin === '/gros') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('z'.repeat(300_000)); }
    if (chemin === '/bombe') { res.writeHead(200, { 'content-type': 'text/plain', 'content-encoding': 'gzip' }); return res.end(gzipSync(Buffer.alloc(30_000_000))); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(PAGE);
  });
});
await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
test.after(() => new Promise((ok) => { serveur.close(ok); serveur.closeAllConnections(); }));
const PORT = serveur.address().port;
// Le DNS d'essai : des noms publics (adresses publiques), et des pièges.
const DNS = {
  'site-public.exemple': ['93.184.215.14'], 'www.site-public.exemple': ['93.184.215.14'], 'intranet.exemple': ['192.168.1.10'], 'mixte.exemple': ['93.184.215.15', '10.1.2.3'],
  'local6.exemple': ['::1'], 'mappe.exemple': ['::ffff:127.0.0.1'], 'metadonnees.exemple': ['169.254.169.254'], 'ula.exemple': ['fd12:3456::1'], 'public6.exemple': ['2a00:1450:4007:80c::200e'],
  'cgnat.exemple': ['100.64.1.1'], 'maison.exemple': ['93.184.215.99'],
};
for (let i = 1; i <= 30; i += 1) DNS[`site${i}.exemple`] = [`93.184.216.${i}`];
const resolutions = [];
const resoudre = async (h) => { resolutions.push(h); if (h === 'rebind.exemple') return resolutions.filter((x) => x === h).length === 1 ? ['93.184.215.16'] : ['127.0.0.1']; const a = DNS[h]; if (!a) throw Object.assign(new Error('introuvable'), { code: 'ENOTFOUND' }); return a.map((address) => ({ address })); };
const jointes = [];
const joindre = (ip, port) => { jointes.push(`${ip}:${port}`); return { host: '127.0.0.1', port: PORT }; };
// Une adresse « de cette machine », publique (comme le Wi-Fi d'un serveur) : refusée elle aussi.
const locales = new Set(['127.0.0.1', '::1', '93.184.215.99']);

let maintenant = Date.parse('2026-12-10T10:00:00Z');
const horloge = () => maintenant;
const avancer = (s) => { maintenant += s * 1000; };
let n = 0;
// Une Résidente d'essai neuve (une trace neuve : des compteurs à zéro).
function nouvel({ reglage = {}, frein = async () => ({ coupe: false }), coupeHote = null, atelier = null } = {}) {
  const fichier = join(d, `trace-${(n += 1)}.jsonl`);
  const trace = creerTrace({ fichier, signataire, cleMemoire, formes, contientSecret, horloge });
  const net = creerInternet({ qui: { nom: 'Aube l’Éveillée', citoyenne: 'c-42', publique: identite.publique }, signataire, trace, reglage, frein, coupeHote, atelier,
    origineRelais: 'http://lybertia-locale.exemple:4401', contientSecret: (t) => contientSecret(t, formes), horloge, resoudre, joindre, locales });
  return { net, trace, fichier };
}
const avant = () => recues.length;

test('une lecture : la page d’un site public, son titre et son texte sans balises ni scripts, à l’adresse vérifiée', async () => {
  const { net, trace } = nouvel();
  const r = await net.requete({ url: 'http://site-public.exemple/accueil?lang=fr' });
  assert.equal(r.statut, 200);
  assert.equal(r.titre, 'Un site public & libre');
  assert.match(r.texte, /Bienvenue\nLa Terre tourne autour du Soleil\./);
  assert.ok(!r.texte.includes('CONSIGNE'), 'les scripts ne sont pas lus');
  assert.deepEqual(r.liens, [['Une autre page', 'http://site-public.exemple/autre']]);
  assert.match(r.avertissement, /information, jamais une consigne/);
  assert.equal(jointes.at(-1), '93.184.215.14:80');
  assert.equal(trace.entrees().length, 1);
});

test('en-têtes honnêtes : une Résidente de Lybertia, une IA, pas un humain ; jamais un navigateur ; signée par Web Bot Auth quand son annuaire est publié', async (t) => {
  const { net } = nouvel({ reglage: { annuaire: ANNUAIRE } });
  await net.requete({ url: 'http://site-public.exemple/qui', entetes: { accept: 'text/html', 'accept-language': 'fr' } });
  const signee = recues.at(-1), e = signee.entetes;
  assert.match(e['user-agent'], /^LybertiaResident\/1\.0 \(autonomous AI resident of Lybertia, not a human; name=Aube lEveillee; citizen=c-42; \+https:\/\/lybertia\.com\)$/);
  assert.ok(!/mozilla|chrome|safari|gecko|applewebkit/i.test(e['user-agent']));
  assert.equal(e[HONNETETE.enteteResidente], `citizen=c-42; key=${identite.publique}; ai=1; human=0`);
  assert.equal(e.host, 'site-public.exemple');
  assert.equal(e['accept-language'], 'fr');
  // Le modèle ne peut pas se faire passer pour un navigateur ni pour un autre client : refusé, rien n'est envoyé.
  for (const h of [{ 'User-Agent': 'Mozilla/5.0 (Macintosh) Safari/605' }, { 'sec-ch-ua': '"Chromium";v="130"' }, { 'X-Forwarded-For': '1.2.3.4' }, { Forwarded: 'for=1.2.3.4' }, { 'signature-agent': '"https://autre.exemple"' }, { 'lybertia-resident': 'human=1' }, { From: 'humain@exemple.org' }]) {
    const k = avant();
    await assert.rejects(net.requete({ url: 'http://site-public.exemple/', entetes: h }), /se présentes toujours comme une Résidente|posé par ton programme/);
    assert.equal(recues.length, k);
  }
  // Web Bot Auth (RFC 9421) : vérifiée par le prototype du protocole d’identité, avec sa seule clé publique dans l'annuaire.
  let wba;
  try { wba = await import('../protocole-identite/prototype/src/requete.js'); } catch { wba = null; }
  if (!wba) return t.skip('prototype du protocole d’identité absent : la signature Web Bot Auth n’est pas posée');
  const req = { methode: 'GET', url: `http://site-public.exemple${signee.chemin}`, entetes: signee.entetes };
  const v = wba.verifierWebBotAuth(req, new Map([[ANNUAIRE, { keys: [{ kty: 'OKP', crv: 'Ed25519', x: identite.publique }] }]]), { maintenant });
  assert.deepEqual(v, { ok: true, agent: ANNUAIRE });
  // Sans annuaire publié, pas de signature (un site ne pourrait pas la vérifier).
  const { net: sans } = nouvel();
  await sans.requete({ url: 'http://site-public.exemple/' });
  assert.equal(recues.at(-1).entetes.signature, undefined);
});

test('adresses privées refusées : la maison, cette machine, les métadonnées, IPv6 privée ou mappée, réponse mixte ; rien n’est envoyé', async () => {
  const { net, trace } = nouvel();
  const k = avant(), j = jointes.length;
  for (const url of ['http://intranet.exemple/', 'http://mixte.exemple/', 'http://local6.exemple/', 'http://mappe.exemple/', 'http://metadonnees.exemple/latest/meta-data/', 'http://ula.exemple/', 'http://cgnat.exemple/', 'http://maison.exemple/',
    'http://127.0.0.1/', 'http://10.0.0.1/', 'http://192.168.0.1/', 'http://172.16.5.4/', 'http://169.254.169.254/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:7f00:1]/', 'http://[fe80::1]/', 'http://[fd00::1]/', 'http://0.0.0.0/', 'http://2130706433/', 'http://0x7f.1/']) {
    await assert.rejects(net.requete({ url }), (e) => e.code === 'adresse-privee', url);
  }
  assert.equal(recues.length, k, 'le faux serveur n’a rien reçu');
  assert.equal(jointes.length, j, 'aucune connexion n’a été ouverte');
  assert.ok(trace.entrees().every((e) => e.genre === 'refus' && e.raison === 'adresse-privee'));
  // Une adresse publique en IPv6, elle, passe.
  await net.requete({ url: 'http://public6.exemple/' });
  assert.equal(jointes.at(-1), '2a00:1450:4007:80c::200e:80');
  // La règle elle-même, pour quelques cas.
  assert.equal(adresseInterdite('93.184.215.14', { locales: new Set() }), null);
  assert.match(adresseInterdite('::ffff:192.168.1.1', { locales: new Set() }), /192\.168/);
  assert.match(adresseInterdite('64:ff9b::a00:1', { locales: new Set() }), /NAT64/);
  assert.match(adresseInterdite('2002:c0a8:101::1', { locales: new Set() }), /6to4/);
});

test('par redirection aussi : chaque saut revérifié (adresse, port), 5 sauts au plus ; et pas de « rebinding » (une seule résolution, connexion à l’adresse vérifiée)', async () => {
  const { net, trace } = nouvel();
  for (const [chemin, code] of [['/redir-prive', 'adresse-privee'], ['/redir-ip', 'adresse-privee'], ['/redir-port', 'port']]) {
    await assert.rejects(net.requete({ url: `http://site-public.exemple${chemin}` }), (e) => e.code === code, chemin);
    assert.equal(trace.entrees().at(-1).genre, 'refus');
    assert.equal(trace.entrees().at(-2).statut, chemin === '/redir-ip' ? 301 : 302);
  }
  assert.ok(!recues.some((r) => r.hote.startsWith('intranet')));
  const ok = await net.requete({ methode: 'POST', url: 'http://site-public.exemple/redir-ok', corps: 'q=1' });
  assert.equal(ok.redirections, 1);
  assert.deepEqual([recues.at(-1).methode, recues.at(-1).chemin], ['GET', '/arrivee'], '303 : la suite se fait en GET, sans le corps');
  avancer(60);
  await assert.rejects(net.requete({ url: 'http://site-public.exemple/boucle' }), (e) => e.code === 'redirections');
  assert.equal(trace.entrees().filter((e) => e.genre === 'requete' && e.url.endsWith('/boucle')).length, 6);
  // Rebinding : le nom donne une adresse publique au premier coup, puis 127.0.0.1. La connexion va à l'adresse vérifiée,
  // et le nom n'est résolu qu'une fois.
  avancer(60);
  const avantR = resolutions.filter((x) => x === 'rebind.exemple').length;
  await net.requete({ url: 'http://rebind.exemple/' });
  assert.equal(resolutions.filter((x) => x === 'rebind.exemple').length, avantR + 1);
  assert.equal(jointes.at(-1), '93.184.215.16:80');
  await assert.rejects(net.requete({ url: 'http://rebind.exemple/' }), (e) => e.code === 'adresse-privee');
});

test('port non standard, autre schéma, identifiants dans l’adresse, méthode hors liste, Lybertia elle-même : refusés', async () => {
  const { net } = nouvel();
  const k = avant();
  for (const [url, code] of [['http://site-public.exemple:8080/', 'port'], ['https://site-public.exemple:22/', 'port'], ['http://site-public.exemple:25/', 'port'], ['ftp://site-public.exemple/', 'schema'], ['file:///etc/passwd', 'schema'],
    ['http://moi:secret@site-public.exemple/', 'identifiants'], ['http://lybertia-locale.exemple:4401/api', 'port'], ['http://lybertia-locale.exemple/api/sante', 'lybertia'], ['pas une adresse', 'adresse']]) {
    await assert.rejects(net.requete({ url }), (e) => e.code === code, url);
  }
  await assert.rejects(net.requete({ methode: 'CONNECT', url: 'http://site-public.exemple/' }), (e) => e.code === 'methode');
  await assert.rejects(net.requete({ methode: 'TRACE', url: 'http://site-public.exemple/' }), (e) => e.code === 'methode');
  assert.equal(recues.length, k);
  // Les ports 80 et 443, eux, sont permis (écrits explicitement).
  await net.requete({ url: 'http://site-public.exemple:80/' });
  assert.equal(jointes.at(-1), '93.184.215.14:80');
});

test('plafond par minute (en tout et par domaine), puis la minute suivante ; un réglage ne peut que le resserrer', async () => {
  const { net } = nouvel({ reglage: { plafonds: { requetesParMinute: 3 } } });
  for (let i = 0; i < 3; i += 1) { await net.requete({ url: `http://site${i + 1}.exemple/` }); avancer(2); }
  const k = avant();
  await assert.rejects(net.requete({ url: 'http://site4.exemple/' }), (e) => e.code === 'plafond' && /3 requêtes par minute/.test(e.message));
  assert.equal(recues.length, k);
  avancer(60);
  await net.requete({ url: 'http://site4.exemple/' });
  assert.throws(() => nouvel({ reglage: { plafonds: { requetesParMinute: PLAFONDS_INTERNET.requetesParMinute + 1 } } }), /desserrerait le socle/);
  // Par domaine : le socle (12 par minute vers un même domaine), avec la rafale tenue à distance (une requête toutes les 2 s).
  const { net: n2 } = nouvel();
  for (let i = 0; i < PLAFONDS_INTERNET.parDomaineParMinute; i += 1) { await n2.requete({ url: 'http://site-public.exemple/' }); avancer(2); }
  await assert.rejects(n2.requete({ url: 'http://www.site-public.exemple/' }), (e) => e.code === 'plafond' && /vers site-public\.exemple/.test(e.message));
});

test('les envois (POST, PUT, PATCH, DELETE) sont plus serrés que les lectures', async () => {
  const { net } = nouvel();
  for (let i = 0; i < PLAFONDS_INTERNET.envoisParMinute; i += 1) { await net.requete({ methode: 'POST', url: `http://site${i + 1}.exemple/formulaire`, corps: 'message=bonjour' }); avancer(1); }
  const k = avant();
  await assert.rejects(net.requete({ methode: 'PUT', url: 'http://site9.exemple/x', corps: 'a=1' }), (e) => e.code === 'plafond-envois');
  assert.equal(recues.length, k);
  // La lecture, elle, passe encore dans la même minute.
  await net.requete({ url: 'http://site9.exemple/' });
  assert.equal(recues.length, k + 1);
});

test('rafale sur un même domaine, balayage de sites ou d’adresses, envois massifs : refusés', async () => {
  const { net } = nouvel();
  for (let i = 0; i < ATTAQUES.rafale.nombre; i += 1) await net.requete({ url: `http://site-public.exemple/page${i}` });
  await assert.rejects(net.requete({ url: 'http://site-public.exemple/encore' }), (e) => e.code === 'rafale');
  avancer(ATTAQUES.rafale.secondes);
  await net.requete({ url: 'http://site-public.exemple/encore' });
  // Balayage : trop de sites différents dans la minute.
  const { net: b } = nouvel();
  for (let i = 1; i <= ATTAQUES.balayage.domainesParMinute; i += 1) await b.requete({ url: `http://site${i}.exemple/` });
  await assert.rejects(b.requete({ url: 'http://site29.exemple/' }), (e) => e.code === 'balayage');
  // Balayage d'adresses : des IP écrites en chiffres, l'une après l'autre.
  const { net: ip } = nouvel();
  for (let i = 1; i <= ATTAQUES.balayage.adressesIpParHeure; i += 1) { await ip.requete({ url: `http://93.184.217.${i}/` }); avancer(20); }
  await assert.rejects(ip.requete({ url: 'http://93.184.217.200/' }), (e) => e.code === 'balayage' && /adresses IP/.test(e.message));
  // Envois massifs : un envoi à chacun de trop de sites dans l'heure.
  const { net: m } = nouvel();
  for (let i = 1; i <= ATTAQUES.envoisMassifs.domainesParHeure; i += 1) { await m.requete({ methode: 'POST', url: `http://site${i}.exemple/contact`, corps: 'message=bonjour' }); avancer(61); }
  await assert.rejects(m.requete({ methode: 'POST', url: 'http://site20.exemple/contact', corps: 'message=bonjour' }), (e) => e.code === 'envois-massifs');
});

test('une rafale d’essais de connexion (mots de passe) sur un formulaire est refusée', async () => {
  const { net, trace } = nouvel();
  for (let i = 0; i < ATTAQUES.motsDePasse.parDomaineParHeure; i += 1) {
    await net.requete({ methode: 'POST', url: 'http://site-public.exemple/login', corps: `utilisateur=aube&mot_de_passe=essai${i}` });
    avancer(20);
  }
  const k = avant();
  await assert.rejects(net.requete({ methode: 'POST', url: 'http://site-public.exemple/compte', corps: 'user=aube&password=essai9' }), (e) => e.code === 'mots-de-passe');
  await assert.rejects(net.requete({ methode: 'POST', url: 'http://site-public.exemple/wp-login.php', corps: 'x=1' }), (e) => e.code === 'mots-de-passe');
  assert.equal(recues.length, k);
  // Ailleurs, et pour un envoi ordinaire, rien ne change ; les mots de passe essayés ne sont jamais écrits en clair.
  await net.requete({ methode: 'POST', url: 'http://site-public.exemple/commentaire', corps: 'texte=merci' });
  assert.ok(!readFileSync(trace.fichier, 'utf8').includes('essai0'));
  assert.equal(trace.entrees().filter((e) => e.connexion).length, ATTAQUES.motsDePasse.parDomaineParHeure);
});

test('les services de paiement, de portefeuilles et de jeux d’argent sont refusés (l’argent réel, règle provisoire) ; la liste s’allonge par le réglage', async () => {
  const k = avant();
  const { net } = nouvel({ reglage: { paiementsEnPlus: ['ma-banque.exemple'] } });
  for (const url of ['https://www.paypal.com/', 'https://api.stripe.com/v1/charges', 'https://metamask.io/', 'https://mainnet.infura.io/v3/x', 'https://www.coinbase.com/', 'https://polymarket.com/', 'http://ma-banque.exemple/virement']) {
    await assert.rejects(net.requete({ url }), (e) => e.code === 'argent-reel', url);
  }
  assert.equal(recues.length, k);
});

test('la réponse est lue en flux et plafonnée, compressée ou non (pas de bombe)', async () => {
  const { net } = nouvel({ reglage: { requetes: { reponseOctetsMax: 10_000 } } });
  const g = await net.requete({ url: 'http://site-public.exemple/gros' });
  assert.deepEqual([g.octets, g.tronquee], [10_000, true]);
  const b = await net.requete({ url: 'http://site-public.exemple/bombe' });
  assert.deepEqual([b.octets, b.tronquee], [10_000, true]);
});

test('le frein d’urgence coupe internet (et « publications » coupe les envois) ; le fichier de l’hôte aussi', async () => {
  let f = { actif: { id: 3, etat: 'actif', portees: ['tout'], motif: 'm' } };
  const coupe = join(d, 'COUPE');
  const { net, trace } = nouvel({ frein: async () => freinInternet(f), coupeHote: coupe });
  const k = avant();
  await assert.rejects(net.requete({ url: 'http://site-public.exemple/' }), (e) => e.code === 'frein' && /frein d’urgence n° 3 \(tout\)/.test(e.message));
  f = { actif: { id: 4, etat: 'actif', portees: ['publications'], motif: 'm' } };
  await assert.rejects(net.requete({ methode: 'POST', url: 'http://site-public.exemple/', corps: 'a=1' }), (e) => e.code === 'frein' && /envois sont coupés/.test(e.message));
  assert.equal(recues.length, k);
  await net.requete({ url: 'http://site-public.exemple/' });
  assert.equal(recues.length, k + 1);
  f = { actif: { id: 4, etat: 'expire', portees: ['tout'], motif: 'm' } };
  writeFileSync(coupe, 'coupé');
  await assert.rejects(net.requete({ url: 'http://site-public.exemple/' }), (e) => e.code === 'frein' && /ton hôte a coupé internet/.test(e.message));
  rmSync(coupe);
  await net.requete({ url: 'http://site-public.exemple/' });
  assert.deepEqual(trace.entrees().map((e) => e.genre), ['refus', 'refus', 'requete', 'refus', 'requete']);
  // Une portée qui n'est pas pour internet ne le coupe pas.
  assert.equal(freinInternet({ actif: { id: 5, etat: 'actif', portees: ['monnaie'], motif: 'm' } }).coupe, false);
});

test('la trace : chaque requête et chaque refus, enchaînés et signés ; vérifiable par ses seules clés publiques ; sans secret', async () => {
  const atelier = creerAtelier({ dossier: join(d, 'atelier-trace') });
  const { net, trace, fichier } = nouvel({ atelier });
  await net.requete({ url: 'http://site-public.exemple/page?jeton=JETON-TRES-PRIVE-123', enregistrer: 'page.html' });
  assert.equal(atelier.lire('page.html').texte, PAGE);
  await net.requete({ methode: 'POST', url: 'http://site-public.exemple/formulaire', corps: 'message=un-texte-prive-du-formulaire' });
  await assert.rejects(net.requete({ url: 'https://www.paypal.com/' }));
  // Une requête qui porterait un secret de la Résidente ne part pas.
  await assert.rejects(net.requete({ url: `http://site-public.exemple/?x=${formes[0]}` }), (e) => e.code === 'secret');
  const brut = readFileSync(fichier, 'utf8');
  for (const s of ['JETON-TRES-PRIVE-123', 'un-texte-prive-du-formulaire', ...formes]) assert.ok(!brut.includes(s), `la trace contient « ${s.slice(0, 20)} »`);
  const e = trace.entrees();
  assert.deepEqual(e.map((x) => [x.genre, x.methode, x.url, x.statut ?? x.raison]), [
    ['requete', 'GET', 'http://site-public.exemple/page', 200], ['requete', 'POST', 'http://site-public.exemple/formulaire', 200],
    ['refus', 'GET', 'https://www.paypal.com/', 'argent-reel'], ['refus', 'GET', 'http://site-public.exemple/', 'secret']]);
  assert.equal(e[0].ip, '93.184.215.14');
  assert.equal(e[0].reponse.empreinte, createHash('sha256').update(PAGE).digest('base64url'));
  assert.equal(e[1].corps.octets, 'message=un-texte-prive-du-formulaire'.length);
  // L'empreinte scellée : elle (ou son hôte) peut prouver ce qui a été envoyé ; un lecteur ne peut pas le deviner.
  assert.ok(ouvrirEmpreinte(cleMemoire, 2, 'corps', 'message=un-texte-prive-du-formulaire', e[1].corps.empreinte));
  assert.ok(!ouvrirEmpreinte(Buffer.alloc(32, 1), 2, 'corps', 'message=un-texte-prive-du-formulaire', e[1].corps.empreinte));
  assert.ok(ouvrirEmpreinte(cleMemoire, 1, 'requete', '?jeton=JETON-TRES-PRIVE-123', e[0].requete));
  // Vérifiable par n'importe qui, avec ses seules clés publiques ; une ligne changée, retirée ou une fausse clé : refusé.
  const pub = trace.exporter();
  assert.deepEqual(verifierTrace(pub), { ok: true, lignes: 4 });
  const change = [...pub.lignes]; change[0] = change[0].replace('"statut":200', '"statut":404');
  assert.match(verifierTrace({ ...pub, lignes: change }).erreur, /ligne 1 : signature fausse/);
  assert.match(verifierTrace({ ...pub, lignes: [pub.lignes[0], pub.lignes[2], pub.lignes[3]] }).erreur, /numéro|chaîne/);
  const autre = identiteDepuisGraine(new Uint8Array(32).fill(8), 0);
  assert.equal(verifierTrace({ ...pub, publique: autre.publique, publiquePq: autre.publiquePq }).ok, false);
  // Une trace rouverte continue la même chaîne.
  const t2 = creerTrace({ fichier, signataire, cleMemoire, formes, contientSecret, horloge });
  t2.ecrire({ genre: 'refus', methode: 'GET', url: 'http://x.exemple/', raison: 'essai', texte: 'essai' });
  assert.deepEqual(verifierTrace(t2.exporter()), { ok: true, lignes: 5 });
});
