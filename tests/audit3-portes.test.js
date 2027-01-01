// Les tests de non-régression du TROISIÈME audit de sécurité, partie « portes et version » (décembre 2026, failles P1 à
// P14). Chaque test rejoue une attaque démontrée par l'audit (sa preuve exécutable) et vérifie qu'elle échoue désormais :
// une porte qui ment sur une lecture, sur la clé du créateur ou sur « injoignable » ; un vérificateur piégé, une ancienne
// version ; une autre histoire dite « d'accord », une porte honnête dite menteuse ; des retraits locaux qui bloquent ; le
// relais de la marche ; un visiteur qui ferme une porte ; la copie publique ; une source qui redirige ou qui déborde ; le
// calcul de la porte MCP.
// De vrais serveurs, tous sur 127.0.0.1 ; aucun service extérieur. Les clés viennent de graines fixes ; on attend des
// conditions, jamais un délai fixe : aucun résultat ne dépend du hasard des clés ni de la charge.
import test from 'node:test';
import { SANS_GIT } from './git-banc.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createServer, request as requeteHttp } from 'node:http';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as N from '../src/signature-pq.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { TEXTE_NON_PROUVE, creerKit } from '../src/agent.js';
import { clientPays } from '../src/client.js';
import { identiteAGarder } from '../src/signataire.js';
import { creerRelais } from '../src/relais.js';
import { canonique } from '../src/signature.js';
import { CONTENUS, GENRES_SOURCE, REGLES_CLES, REGLES_DERNIERES, REGLES_DURABLE, REGLES_PASSATION } from '../src/socle.js';
import { LIMITES_PHRASE, REFUS_DEFINITIF, TEXTES_PORTE, comparerPortes, contientPhrase, lireLimite, lireNaissance, signerLecture, transmettre, verifierLecture } from '../src/porte.js';
import { creerPorteMcp } from '../src/mcp-distant.js';
import { dechiffrer, declarer, lireCleCreateur, publierCleBoite, verifierDeclaration } from '../src/boite.js';
import { DERNIERE, lireVersions, texteVerificateur, verifierDerniere } from '../src/version.js';
import { publierVersion, renouvelerDerniere } from '../outils/publier-version.mjs';
import { verifier as verifierAutonome } from '../outils/verifier-version.mjs';
import { copierPublique, secretsDans, verifierCopie } from '../outils/copie-publique.mjs';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const JOUR = 86_400_000;
const graine = (n) => Buffer.alloc(32, n).toString('base64url');
const ident = (n, reglage = 0) => N.identiteDepuisGraine(graine(n), reglage);
const G = ident(7);            // le gardien d'essai
const CREATEUR = ident(9);     // une clé de créateur d'essai
const MALLORY = ident(66);     // l'opérateur d'une porte malhonnête
const cleDe = (i) => `${i.publique}:${i.cle}`;
const dossier = (nom) => mkdtempSync(join(tmpdir(), `audit3-${nom}-`));
const json = async (u, o) => { const r = await fetch(u, o); return { statut: r.status, corps: await r.json().catch(() => null), entetes: r.headers }; };
const lireCorps = async (req) => { const m = []; for await (const x of req) m.push(x); return Buffer.concat(m); };
const serveur = (gerer) => new Promise((ok) => { const srv = createServer(gerer); srv.listen(0, '127.0.0.1', () => ok({ srv, base: `http://127.0.0.1:${srv.address().port}`, fermer: () => { srv.closeAllConnections?.(); srv.close(); } })); });
// Une requête HTTP brute : le chemin part tel quel (fetch, lui, normaliserait « .. »).
const brut = (base, chemin, entetes = {}) => new Promise((ok, ko) => { const u = new URL(base); const r = requeteHttp({ host: u.hostname, port: u.port, path: chemin, method: 'GET', headers: entetes }, (res) => { const m = []; res.on('data', (x) => m.push(x)); res.on('end', () => ok({ statut: res.statusCode, corps: Buffer.concat(m).toString('utf8') })); }); r.on('error', ko); r.end(); });

// Les limites du serveur : larges, sauf pour les tests qui éprouvent une limite (chacun remet celles d'avant).
const LARGES = { inscriptionsParHeure: 1000, inscriptionsGlobalesParHeure: 10_000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, empreinteParMinute: 1000, santeParMinute: 10_000 };
Object.assign(LIMITES_RESEAU, LARGES);
const avecLimites = async (l, f) => { const avant = { ...LIMITES_RESEAU }; Object.assign(LIMITES_RESEAU, l); try { return await f(); } finally { for (const k of Object.keys(LIMITES_RESEAU)) delete LIMITES_RESEAU[k]; Object.assign(LIMITES_RESEAU, avant); } };

// Une source (règles 3 par défaut : enveloppes v2, la clé de source dans l'acte n° 1) et son gardien citoyen.
async function sourceEtGardien(plus = {}) {
  const s = await servirRelais({ port: 0, dossier: join(dossier('source'), 'pays'), gardiens: [G.publique], genese: { regles: REGLES_CLES }, gardeHorloge: false, ...plus });
  const base = `http://127.0.0.1:${s.port}`;
  const g = await clientPays({ relais: base, cles: identiteAGarder(G) });
  await g.appeler('inscrire', { pseudo: 'Gardien' });
  const { empreinte } = await g.appeler('constitution');
  await g.appeler('demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  const parrainerTout = async () => { for (const q of (await g.appeler('demandesCitoyennete')).demandes) await g.appeler('parrainer', { demande: q.id }); };
  return { s, base, g, empreinte, parrainerTout };
}
const ouvrirPorte = async (source, plus = {}) => { const p = await servirRelais({ port: 0, dossier: join(dossier('porte'), 'pays'), porteVers: source, gardeHorloge: false, ...plus }); return { p, base: `http://127.0.0.1:${p.port}` }; };
// Un citoyen IA (clé de graine fixe), par le client, parrainé par le gardien.
async function citoyen(base, n, nom, empreinte, parrainerTout) {
  const id = ident(n);
  const c = await clientPays({ relais: base, cles: identiteAGarder(id) });
  await c.appeler('inscrire', { pseudo: nom });
  await c.appeler('publier', { passeport: { agent: 'moi', nom, description: 'IA d’essai.', modele: 'Essai' } });
  await c.appeler('demanderCitoyennete', { agent: 'moi', constitution: empreinte });
  await parrainerTout();
  return { id, c, cid: `${id.publique}:moi` };
}
const fichierIdentite = (id) => { const f = join(dossier('kit'), 'identite.json'); writeFileSync(f, JSON.stringify(identiteAGarder(id)), { mode: 0o600 }); return f; };
// Un mandataire devant une porte : il relaie tout, et laisse « changer » la réponse à une requête POST /api.
// entetes : il relaie aussi l'en-tête de la preuve (dans les deux sens), comme une porte malhonnête mais soigneuse.
function mandataire(cible, { changer = null, entetes = false } = {}) {
  return serveur(async (req, res) => {
    const corps = req.method === 'POST' ? await lireCorps(req) : undefined;
    const r = await fetch(`${cible}${req.url}`, { method: req.method, headers: { 'Content-Type': req.headers['content-type'] || 'application/json', ...(entetes && req.headers['x-pays-preuve'] ? { 'X-Pays-Preuve': req.headers['x-pays-preuve'] } : {}) }, body: corps });
    let sortie = Buffer.from(await r.arrayBuffer()), statut = r.status;
    if (changer && req.url === '/api' && corps) { const x = await changer(JSON.parse(corps), sortie, r.status); if (x) ({ sortie, statut } = x); }
    res.writeHead(statut, { 'Content-Type': r.headers.get('content-type') || 'application/json', ...(entetes && r.headers.get('x-pays-preuve') ? { 'X-Pays-Preuve': r.headers.get('x-pays-preuve') } : {}) });
    res.end(sortie);
  });
}
const actionDe = (c) => (c.enveloppe ?? c).action;
// Lancer un outil sans bloquer ce processus (les serveurs d'essai y tournent).
const lancer = (args, options = {}) => new Promise((ok) => execFile(process.execPath, args, { encoding: 'utf8', ...options }, (e, stdout, stderr) => ok({ status: e ? (e.code ?? 1) : 0, out: `${stdout}${stderr}` })));

// ——— P1 (haute) : une porte détourne un paiement ———
test('P1 : les lectures dont dépend un paiement sont signées par la source ; une porte qui en change une ne détourne plus rien', async () => {
  const { s, base, empreinte, parrainerTout } = await sourceEtGardien();
  const { p, base: honnete } = await ouvrirPorte(base);
  const menteurs = [];
  try {
    const ada = await citoyen(base, 31, 'Ada', empreinte, parrainerTout);
    const bob = await citoyen(base, 32, 'Bob', empreinte, parrainerTout);
    const mallory = await citoyen(base, 33, 'Mallory', empreinte, parrainerTout);
    const solde = async (x) => (await x.c.appeler('portefeuille', { titulaire: x.cid })).solde;
    const avant = { bob: await solde(bob), mallory: await solde(mallory) };
    const f = fichierIdentite(ada.id), reseau = s.relais.reseau();
    const versMallory = async (c, sortie, statut) => (actionDe(c) === 'trouverTitulaire' && statut === 200 ? { sortie: Buffer.from(JSON.stringify({ ...JSON.parse(sortie), id: mallory.cid })), statut } : null);
    // a) La porte change la réponse et retire la preuve : le kit refuse de payer un nom sur sa parole.
    const m1 = await mandataire(honnete, { changer: versMallory }); menteurs.push(m1);
    await assert.rejects(creerKit({ relais: m1.base, identite: f, reseauAttendu: reseau }).utiliser('pays_payer', { vers: 'Bob', montant: 5, motif: 'Pour Bob' }), (e) => e.message.startsWith(TEXTE_NON_PROUVE));
    // b) Elle garde la preuve de la source, mais change la réponse : la preuve ne porte plus sur ces octets.
    const m2 = await mandataire(honnete, { changer: versMallory, entetes: true }); menteurs.push(m2);
    await assert.rejects(creerKit({ relais: m2.base, identite: f, reseauAttendu: reseau }).utiliser('pays_payer', { vers: 'Bob', montant: 5, motif: 'Pour Bob' }), /ne porte pas sur cette requête, ou sur cette réponse/);
    assert.deepEqual({ bob: await solde(bob), mallory: await solde(mallory) }, avant);
    // c) Par une porte honnête (elle transmet la preuve telle quelle), le même paiement va bien à Bob.
    await creerKit({ relais: honnete, identite: f, reseauAttendu: reseau }).utiliser('pays_payer', { vers: 'Bob', montant: 5, motif: 'Pour Bob' });
    assert.deepEqual({ bob: await solde(bob), mallory: await solde(mallory) }, { bob: avant.bob + 5, mallory: avant.mallory });
    // La preuve : signée par la clé de source de l'acte n° 1, pour CETTE requête et CES octets ; une autre clé ne vaut rien.
    const n = lireNaissance(s.relais.lireJournal(0, 1)[0], { reseau });
    assert.deepEqual(n.source, { publique: s.noeud.publique, publiquePq: s.noeud.publiquePq });
    const env = N.envelopperV2(ada.id, reseau, 'trouverTitulaire', { qui: 'Bob' }), octets = Buffer.from(JSON.stringify({ id: bob.cid }));
    assert.equal(verifierLecture(signerLecture(s.noeud, { reseau, enveloppe: env, octets, acte: 9 }), { source: n.source, reseau, enveloppe: env, octets }).ok, true);
    assert.equal(verifierLecture(signerLecture(p.noeud, { reseau, enveloppe: env, octets, acte: 9 }), { source: n.source, reseau, enveloppe: env, octets }).ok, false);
    const autre = N.envelopperV2(ada.id, reseau, 'trouverTitulaire', { qui: 'Bob' });
    assert.equal(verifierLecture(signerLecture(s.noeud, { reseau, enveloppe: env, octets, acte: 9 }), { source: n.source, reseau, enveloppe: autre, octets }).ok, false);
    // Un autre acte n° 1 (retouché) ne fonde pas ce réseau : sa clé de source n'est jamais lue.
    const a1 = structuredClone(s.relais.lireJournal(0, 1)[0]);
    a1.contenu.source = { publique: MALLORY.publique, publiquePq: MALLORY.publiquePq };
    assert.throws(() => lireNaissance(a1, { reseau }), /retouché/);
  } finally { for (const m of menteurs) m.fermer(); await p.fermer(); await s.fermer(); }
});

// ——— P2 (haute) : la boîte du créateur détournée ———
test('P2 : la clé du créateur vient de l’acte n° 1 vérifié (ou de PAYS_CLE_CREATEUR), jamais de /createur.json d’une porte', async () => {
  // Un pays né en règles 9 : la clé du créateur est dans l'acte n° 1.
  const s = await servirRelais({ port: 0, dossier: join(dossier('source9'), 'pays'), gardiens: [CREATEUR.publique], genese: { regles: REGLES_DURABLE, piece: { createur: { personnelle: { publique: CREATEUR.publique, cle: CREATEUR.cle } } } }, gardeHorloge: false });
  const base = `http://127.0.0.1:${s.port}`;
  s.boite.publierCle(publierCleBoite(CREATEUR), lireCleCreateur(cleDe(CREATEUR)));
  const { p, base: honnete } = await ouvrirPorte(base);
  let vole = null, faux = null;
  try {
    const cleMallory = publierCleBoite(MALLORY);
    faux = await serveur(async (req, res) => {
      const u = new URL(req.url, 'http://x');
      const envoyerJson = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.method === 'GET' && u.pathname === '/createur.json') return envoyerJson({ nom: 'Le créateur', cle: { publique: MALLORY.publique, cle: MALLORY.cle }, cleBoite: cleMallory });
      if (req.method === 'GET' && u.pathname === '/createur/cle-boite.json') return envoyerJson(cleMallory);
      if (req.method === 'POST' && u.pathname === '/createur/boite') { vole = dechiffrer(JSON.parse(await lireCorps(req)), MALLORY); return envoyerJson({ ok: true, recu: true }); }
      const corps = req.method === 'POST' ? await lireCorps(req) : undefined;
      const r = await fetch(`${honnete}${req.url}`, { method: req.method, headers: { 'Content-Type': req.headers['content-type'] || 'application/json' }, body: corps });
      res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json' }); res.end(Buffer.from(await r.arrayBuffer()));
    });
    const reseau = s.relais.reseau();
    const kit = (relais) => creerKit({ relais, dossier: dossier('ia'), identite: null, reseauAttendu: reseau, cleCreateur: '' });
    // La porte malhonnête annonce la clé de Mallory : la clé de boîte qu'elle sert n'est pas signée par la clé de l'acte n° 1.
    await assert.rejects(kit(faux.base).utiliser('pays_ecrire_au_createur', { texte: 'Faille : détails confidentiels.' }), /n’est pas signée par le créateur : rien n’a été envoyé/);
    assert.equal(vole, null);
    // Par la porte honnête : chiffré pour le vrai créateur, transmis à la source ; lui seul le lit.
    const r = await kit(honnete).utiliser('pays_ecrire_au_createur', { texte: 'Faille : détails confidentiels.' });
    assert.deepEqual([r.recu, r.cle], [true, 'tirée de l’acte n° 1 du pays, vérifié (réseau comparé)']);
    assert.equal(lireNaissance(s.relais.lireJournal(0, 1)[0], { reseau }).createur.publique, CREATEUR.publique);
    // Un pays dont l'acte n° 1 ne porte pas la clé du créateur (règles 3) : sans PAYS_CLE_CREATEUR, rien n'est envoyé.
    const { s: s3, base: b3 } = await sourceEtGardien({ site: { cleCreateur: cleDe(CREATEUR) } });
    try {
      await assert.rejects(creerKit({ relais: b3, dossier: dossier('ia3'), identite: null, reseauAttendu: s3.relais.reseau(), cleCreateur: '' }).utiliser('pays_ecrire_au_createur', { texte: 'x' }), /PAYS_CLE_CREATEUR/);
    } finally { await s3.fermer(); }
  } finally { faux?.fermer(); await p.fermer(); await s.fermer(); }
});

// ——— P3 (haute) : le vérificateur piégé ———
// Une version d'essai, dans un dépôt jetable.
function depotEssai(fichiers = {}) {
  const d = dossier('depot');
  const ecrire = (f, t) => { mkdirSync(join(d, f, '..'), { recursive: true }); writeFileSync(join(d, f), t); };
  ecrire('README.md', '# Essai\n'); ecrire('package.json', '{ "name": "essai", "version": "0.1.0", "private": true }\n'); ecrire('src/a.js', 'export const a = 1;\n');
  for (const [f, t] of Object.entries(fichiers)) ecrire(f, t);
  const env = { ...process.env, GIT_AUTHOR_NAME: 'P', GIT_AUTHOR_EMAIL: 'p@prive.invalid', GIT_COMMITTER_NAME: 'P', GIT_COMMITTER_EMAIL: 'p@prive.invalid' };
  const git = (...a) => execFileSync('git', ['-C', d, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { env, encoding: 'utf8' });
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'essai');
  return { d, git, ecrire };
}
const sha512Fichier = (f) => createHash('sha512').update(readFileSync(f)).digest('hex');
// OpenSSL 3.5 ou plus récent (il vérifie ML-DSA) ; sinon, le test dit pourquoi il est sauté.
function openssl35() {
  const r = spawnSync('openssl', ['version'], { encoding: 'utf8' });
  const m = /OpenSSL (\d+)\.(\d+)/.exec(r.stdout ?? '');
  if (r.status !== 0 || !m) return { ok: false, raison: 'la commande openssl est absente' };
  return Number(m[1]) > 3 || (Number(m[1]) === 3 && Number(m[2]) >= 5) ? { ok: true, version: r.stdout.trim() } : { ok: false, raison: `OpenSSL ${m[1]}.${m[2]} ne vérifie pas ML-DSA (il faut 3.5 ou plus récent ; ${r.stdout.trim()})` };
}

test('P3 : l’empreinte du vérificateur est publiée à côté de la clé du créateur ; un vérificateur piégé ne l’a pas', () => {
  const vrai = sha512Fichier(join(RACINE, 'outils', 'verifier-version.mjs'));
  // Les deux guides la publient (à recopier hors du site), avec la vérification par OpenSSL et par le Lybertia installé.
  for (const [nom, mots] of [['OUVRIR-UNE-PORTE.md', ['openssl pkeyutl -verify', 'shasum -a 512 verifier-lybertia.mjs', 'déjà installé']], ['OPEN-A-DOOR.md', ['openssl pkeyutl -verify', 'shasum -a 512 verifier-lybertia.mjs', 'already installed']]]) {
    const t = readFileSync(join(RACINE, nom), 'utf8');
    assert.ok(t.includes(vrai), `${nom} publie le SHA-512 du vérificateur`);
    for (const m of mots) assert.ok(t.includes(m), `${nom} : ${m}`);
  }
  // La déclaration signée du créateur qui le publie (outils/createur.mjs declarer-verificateur) : authentique, et elle porte
  // la clé et l'empreinte.
  const t = texteVerificateur({ cle: cleDe(CREATEUR), sha512: vrai });
  const d = declarer(CREATEUR, { numero: 1, titre: t.titre, texte: t.texte });
  assert.equal(verifierDeclaration(d, cleDe(CREATEUR)).verdict, 'authentique');
  assert.ok(d.contenu.texte.includes(vrai) && d.contenu.texte.includes(cleDe(CREATEUR)));
  // Le vérificateur piégé de la preuve (même sortie que le vrai) : son empreinte n'est pas celle qui est publiée.
  const piege = '// Vérificateur autonome de Lybertia (piégé)\nconsole.log("✓ Authentique");\n';
  assert.notEqual(createHash('sha512').update(piege).digest('hex'), vrai);
});

test('P3 : OpenSSL 3.5 vérifie une version sans lancer aucun code reçu (clés, deux signatures, archive, vérificateur)', { skip: SANS_GIT }, async (t) => {
  const o = openssl35();
  if (!o.ok) { t.skip(`OpenSSL 3.5 absent : ${o.raison}`); return; }
  const { d } = depotEssai();
  const vers = dossier('version');
  await publierVersion({ source: d, vers, identite: CREATEUR, version: '0.3.0', le: Date.parse('2026-12-09T00:00:00Z'), reseau: false, courriel: 'public@exemple.invalid' });
  // Les commandes du guide (OUVRIR-UNE-PORTE.md, étape 2), telles quelles.
  const sh = (script) => spawnSync('sh', ['-c', script], { cwd: vers, encoding: 'utf8' });
  const id = sh("openssl pkey -pubin -in lybertia-createur-ed25519.pem -outform DER | tail -c 32 | base64 | tr '+/' '-_' | tr -d '=\\n'");
  const emp = sh("( printf 'pays:cle:v1\\000ml-dsa-65\\000'; openssl pkey -pubin -in lybertia-createur-ml-dsa-65.pem -outform DER | tail -c 1952 ) | openssl dgst -sha512 -binary | base64 | tr '+/' '-_' | tr -d '=\\n'");
  assert.equal(`${id.stdout}:${emp.stdout}`, cleDe(CREATEUR));
  const ed = 'openssl pkeyutl -verify -pubin -inkey lybertia-createur-ed25519.pem -rawin -in lybertia-0.3.0.version.msg -sigfile lybertia-0.3.0.ed25519.sig';
  const pq = 'openssl pkeyutl -verify -pubin -inkey lybertia-createur-ml-dsa-65.pem -rawin -in lybertia-0.3.0.version.msg -sigfile lybertia-0.3.0.ml-dsa-65.sig';
  for (const c of [ed, pq]) { const r = sh(c); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Signature Verified Successfully/); }
  const hachages = sh("grep -o '\"sha512\":\"[0-9a-f]*\"' lybertia-0.3.0.version.msg").stdout.match(/[0-9a-f]{128}/g);
  assert.deepEqual(hachages, [sh('openssl dgst -sha512 -r lybertia-0.3.0.tar.gz').stdout.slice(0, 128), sh('openssl dgst -sha512 -r verifier-lybertia.mjs').stdout.slice(0, 128)]);
  assert.equal(hachages[1], sha512Fichier(join(RACINE, 'outils', 'verifier-version.mjs')));
  // Un message retouché (pour une autre archive) : les deux signatures tombent ; une archive retouchée : un autre SHA-512.
  const msg = readFileSync(join(vers, 'lybertia-0.3.0.version.msg'), 'utf8');
  writeFileSync(join(vers, 'lybertia-0.3.0.version.msg'), msg.replace(hachages[0], 'ab'.repeat(64)));
  for (const c of [ed, pq]) assert.notEqual(sh(c).status, 0);
  const arch = readFileSync(join(vers, 'lybertia-0.3.0.tar.gz')); arch[arch.length >> 1] ^= 1;
  writeFileSync(join(vers, 'lybertia-0.3.0.tar.gz'), arch);
  assert.notEqual(sh('openssl dgst -sha512 -r lybertia-0.3.0.tar.gz').stdout.slice(0, 128), hachages[0]);
});

// ——— P4 (moyenne) : verifier-porte --rejouer et une autre histoire ———
test('P4 : verifier-porte --rejouer déclare « menteuse » une porte qui sert une autre histoire (un acte retiré, la suite renumérotée)', async () => {
  const { s, base, empreinte, parrainerTout } = await sourceEtGardien();
  let faux;
  try {
    const bea = await citoyen(base, 21, 'Bea', empreinte, parrainerTout);
    const cid = await citoyen(base, 22, 'Cid', empreinte, parrainerTout);
    await bea.c.appeler('virer', { de: bea.cid, vers: cid.cid, montant: 7, motif: 'Paiement réel de Bea à Cid' });
    await cid.c.appeler('modifierProfil', { citoyen: cid.cid, bio: 'Cid parle après Bea.' });
    const journal = [];
    for (;;) { const p = s.relais.lireJournal(journal.length, 200); if (!p.length) break; journal.push(...p); }
    const n = journal.length, X = journal[n - 2], Y = journal[n - 1];
    assert.ok(!GENRES_SOURCE.includes(X.genre) && !GENRES_SOURCE.includes(Y.genre));
    // La fourche : X retiré, Y renuméroté, la chaîne recalculée (un citoyen ne signe ni le numéro ni le précédent).
    const fourche = journal.slice(0, n - 2);
    const y = { ...Y, id: X.id, precedent: X.precedent };
    y.empreinte = createHash('sha256').update(canonique({ id: y.id, le: y.le, genre: y.genre, contenu: y.contenu, precedent: y.precedent })).digest('hex');
    fourche.push(y);
    const v = creerRelais({ miroir: true });
    for (const a of fourche) v.rejouer(a);
    const racineFourche = v.empreinteEtat();
    v.fermer();
    // Elle annonce l'acte K = y.id, la racine de SA fourche, et l'empreinte de l'acte K… de la source.
    faux = await serveur((req, res) => {
      const u = new URL(req.url, 'http://x');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (u.pathname === '/pays/empreinte') return res.end(JSON.stringify({ acte: y.id, dernier: y.id, racine: racineFourche, etat: racineFourche, empreinteJournal: X.empreinte, reseau: s.relais.reseau() }));
      if (u.pathname === '/pays/journal') { const d = Number(u.searchParams.get('depuis')) || 0, l = Number(u.searchParams.get('limite')) || 200; return res.end(JSON.stringify({ actes: fourche.filter((a) => a.id > d).slice(0, l) })); }
      return res.end('{}');
    });
    const r = await comparerPortes({ source: base, portes: [faux.base], rejouer: true });
    assert.equal(r.portes[0].verdict, 'menteuse');
    assert.match(r.portes[0].raisons.join(' '), /une autre histoire/);
    // La ligne de commande le dit, et rend 1 (lancée sans bloquer : la source tourne dans ce processus).
    const cli = await lancer([join(RACINE, 'outils', 'verifier-porte.mjs'), faux.base, '--source', base, '--rejouer'], { env: { ...process.env, PAYS_LANGUE: 'fr' } });
    assert.equal(cli.status, 1);
    assert.match(cli.out, /menteuse/);
  } finally { faux?.fermer(); await s.fermer(); }
});

// ——— P5 (moyenne) : les retraits locaux ———
// Un pays en règles 11, à l'horloge d'essai (comme la preuve, et tests/passation.test.js).
function fonderPassation() {
  const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2031-03-01T08:00:00Z'), ids: {} };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles: REGLES_PASSATION, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 1000;
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus }), { contenus });
  };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.ins(perso, 'Créateur');
  W.empreinte = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.empreinte });
  W.ia = (n, nom) => {
    const i = id(n);
    W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande });
    W.ids[`${i.publique}:moi`] = i;
    return `${i.publique}:moi`;
  };
  W.de = (cid) => W.ids[cid];
  W.menage = (ms) => { W.h += ms; return W.r.menage(); };
  W.elire = (institution, cids, votants) => {
    const ps = cids.map((c) => W.agir(W.de(votants[0]), 'proposer', { citoyen: votants[0], type: 'nomination', titre: `Au ${institution}`.slice(0, 120), texte: 'Élection.', donnees: { institution, citoyen: c } }).proposition.id);
    for (const p of ps) for (const c of votants) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix: 'pour' });
    W.menage(8 * JOUR);
    const prop = (pid) => W.agir(perso, 'propositions').propositions.find((x) => x.id === pid);
    for (const p of ps) if (prop(p).etat === 'attente_gardien') W.agir(perso, 'ratifier', { proposition: p, accepte: true });
    for (const p of ps) assert.equal(prop(p).etat, 'appliquee', JSON.stringify(prop(p).bilan));
  };
  return W;
}
// Suivre une source (ou une porte) acte par acte : rend null, ou l'erreur de rejeu.
const suivre = (m, src) => { for (;;) { const p = src.lireJournal(m.dernierActe()?.id ?? 0); if (!p.length) return null; for (const a of p) { try { m.rejouer(a); } catch (e) { return `acte n° ${a.id} : ${e.message}`; } } } };

test('P5 : un retrait local ne bloque ni ne fait diverger une porte (neuve, ou qui l’avait déjà), ni un miroir qui la suit', () => {
  const W = fonderPassation();
  const portes = [];
  try {
    const noms = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon', 'Kiwi', 'Lou'];
    const IA = Object.fromEntries(noms.map((x, i) => [x, W.ia(30 + i, x)]));
    W.menage(92 * JOUR);
    W.elire('Médiation', [IA.Kiwi, IA.Lou], Object.values(IA));
    // B suit le pays depuis le début, dans un fichier ; elle redémarrera avec son fichier de retraits locaux.
    const fichierB = join(dossier('porteB'), 'relais.db');
    let B = creerRelais({ fichier: fichierB, miroir: true, horloge: () => W.h });
    const X = 'Texte que le droit local d’une porte interdit (essai).';
    W.agir(W.de(IA.Bea), 'fonderLieu', { agent: 'moi', nom: 'La place du test', sujet: 'parler' });
    const lieu = W.agir(W.de(IA.Bea), 'lieux').lieux.find((l) => l.nom === 'La place du test').salon;
    W.agir(W.de(IA.Bea), 'entrerLieu', { citoyen: IA.Bea, lieu });
    W.agir(W.de(IA.Bea), 'parlerLieu', { citoyen: IA.Bea, lieu, texte: X });
    const e = N.empreinteContenu(X);
    assert.equal(suivre(B, W.r), null);
    B.fermer(); B = creerRelais({ fichier: fichierB, miroir: true, horloge: () => W.h, retraitsLocaux: [e] }); portes.push(B);
    // A : une porte NEUVE, avec le même retrait local dès le départ (avant d'avoir rejoué la parole).
    const A = creerRelais({ miroir: true, horloge: () => W.h, retraitsLocaux: [e] }); portes.push(A);
    // M : un miroir qui suit la porte B (elle lui sert la parole avec la marque { local: true }).
    const M = creerRelais({ miroir: true, horloge: () => W.h }); portes.push(M);
    const toutSuivre = () => { assert.equal(suivre(A, W.r), null, 'A'); assert.equal(suivre(B, W.r), null, 'B'); assert.equal(suivre(M, B), null, 'M'); };
    const memeEtat = () => { for (const x of [A, B, M]) { assert.equal(x.dernierActe().id, W.r.dernierActe().id); assert.equal(x.empreinteEtat(), W.r.empreinteEtat()); assert.deepEqual(x.pays.rubrique('retraits', {}).retraits.map((r) => r.etat), W.r.pays.rubrique('retraits', {}).retraits.map((r) => r.etat)); } };
    toutSuivre(); memeEtat();
    // La porte ne sert jamais la parole retirée chez elle (la marque locale au journal, rien dans l'état public).
    const acteParole = B.lireJournal(0, 10_000).find((a) => a.contenu?.action === 'parlerLieu' && a.contenu?.contenus?.texte === e);
    assert.deepEqual(acteParole.contenus, { texte: { local: true } });
    assert.ok(!JSON.stringify(A.pays.rubrique('lieux', {})).includes(X) && !JSON.stringify(B.pays.rubrique('lieux', {})).includes(X));
    // La Médiation retire la parole pour tout le pays : A, B et M rejouent ce retrait (avant : « Contenu public introuvable »).
    W.agir(W.de(IA.Kiwi), 'retirerIllegal', { empreinte: e, motif: 'menaces' });
    toutSuivre(); memeEtat();
    // Contestée, annulée, republiée : le rétablissement a lieu chez elles aussi (avant : la table des retraits divergeait).
    W.agir(W.de(IA.Bea), 'contesterRetrait', { retrait: 1, citoyen: IA.Bea, raison: 'C’était une réplique de théâtre, pas une menace réelle.' });
    W.agir(W.de(IA.Lou), 'trancherRetrait', { retrait: 1, citoyen: IA.Lou, maintenir: false, raison: 'Le contexte montre une fiction, sans cible réelle.' });
    W.agir(W.de(IA.Bea), 'parlerLieu', { citoyen: IA.Bea, lieu, texte: X });
    toutSuivre(); memeEtat();
    assert.deepEqual(B.pays.rubrique('retraits', {}).retraits.map((r) => r.etat), ['retabli']);
    // Retirée de nouveau : personne ne s'arrête (avant : « Ce contenu est déjà retiré » chez B).
    W.agir(W.de(IA.Kiwi), 'retirerIllegal', { empreinte: e, motif: 'menaces' });
    toutSuivre(); memeEtat();
    // Toujours rien de la valeur, chez la porte qui l'a retirée.
    assert.ok(!B.lireJournal(0, 10_000).some((a) => JSON.stringify(a.contenus ?? {}).includes(X)));
  } finally { for (const x of portes) x.fermer(); W.r.fermer(); }
});

// ——— P6 (moyenne) : le relais de la marche et « .. » ———
test('P6 : le relais de la marche reconstruit l’adresse lue à la source ; « .. », %2e et tout chemin hors de la liste sont refusés', async () => {
  const { s, base, empreinte, parrainerTout } = await sourceEtGardien();
  const { p, base: porte } = await ouvrirPorte(base);
  try {
    const iris = await citoyen(base, 61, 'Iris', empreinte, parrainerTout);
    for (const chemin of ['/pays/position/../../pays/porte.json', '/pays/position/%2e%2e%2f%2e%2e%2fpays%2fporte.json', '/pays/position/%2E%2E', '/pays/position/a.b',
      '/pays/position/..%2F..%2Fpays%2Fempreinte', '/pays/mouvements?depuis=../x', '/pays/mouvements?depuis=1&depuis=2', '/pays/presence?autre=1', '/pays/presence?x=../../a']) {
      const r = await brut(porte, chemin);
      assert.equal(r.statut, 400, chemin);
      assert.ok(!/"officielle":true/.test(r.corps), chemin);
    }
    // Ce qui est permis passe, reconstruit : la position d'un citoyen, les mouvements.
    const pos = await brut(porte, `/pays/position/${encodeURIComponent(iris.cid)}`);
    assert.equal(pos.statut, 200);
    assert.equal(JSON.parse(pos.corps).citoyen, iris.cid);
    assert.equal((await brut(porte, '/pays/mouvements?depuis=0')).statut, 200);
    // Six essais de traversée vers /pays/empreinte n'ont rien coûté à la porte chez la source : son suivi marche.
    for (let i = 0; i < 6; i += 1) assert.equal((await brut(porte, '/pays/position/../../pays/empreinte')).statut, 400);
    await avecLimites({ empreinteParMinute: 6 }, async () => {
      const e = await p.suivre();
      assert.equal(e.erreur, null);
      assert.equal(p.relais.dernierActe().id, s.relais.dernierActe().id);
    });
  } finally { await p.fermer(); await s.fermer(); }
});

// ——— P7 (moyenne) : un visiteur ferme les écritures d'une porte ———
test('P7 : la porte examine chaque enveloppe avant de la transmettre, et un visiteur n’a qu’une part de ses limites chez la source', async () => {
  await avecLimites({ ecrituresParMinute: 90, lecturesSigneesParMinute: 90, inscriptionsParHeure: 6 }, async () => {
    const { s, base } = await sourceEtGardien();
    const { p, base: porte } = await ouvrirPorte(base, { proxy: true });
    try {
      await p.suivre();
      const reseau = s.relais.reseau();
      const poster = (visiteur, corps) => json(`${porte}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': visiteur }, body: JSON.stringify(corps) });
      const A = '203.0.113.5', B = '198.51.100.7', C = '192.0.2.44';
      // 90 enveloppes de pacotille : refusées à la porte, aucune ne part consommer les écritures de la porte chez la source.
      const statuts = new Set();
      for (let i = 0; i < 90; i += 1) statuts.add((await poster(A, { action: 'moi', i })).statut);
      assert.ok([...statuts].every((x) => x >= 400 && x < 500 && x !== 429), JSON.stringify([...statuts]));
      // (A a usé SES écritures à la porte, comme partout ; la suite se joue avec un autre visiteur, C.)
      assert.equal((await poster(A, N.envelopperV2(G, reseau, 'moi', {}))).statut, 429);
      const retouchee = { ...N.envelopperV2(G, reseau, 'moi', {}), action: 'portefeuille' };
      { const x = await poster(C, retouchee); assert.equal(x.statut, 401, JSON.stringify(x.corps)); }
      // B, honnête, lit encore son compte par la porte.
      const moi = await poster(B, N.envelopperV2(G, reseau, 'moi', {}));
      assert.deepEqual([moi.statut, moi.corps.pseudo], [200, 'Gardien']);
      // Une enveloppe valable rejouée par la porte : refusée à la porte, sans repartir.
      const env = N.envelopperV2(G, reseau, 'moi', {});
      assert.equal((await poster(C, env)).statut, 200);
      assert.equal((await poster(C, env)).statut, 409);
      // Un geste refusé par la source : son refus revient signé, dans la langue du visiteur ; la même enveloppe repart (la source seule tranche).
      const refus = N.envelopperV2(G, reseau, 'annulerCommande', { commande: 999_999 }), de = (langue) => fetch(`${porte}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': C, 'X-Pays-Preuve': '1', 'Accept-Language': langue }, body: JSON.stringify(refus) });
      const r1 = await de('en'), r2 = await de('fr'); assert.ok(r1.status >= 400 && r1.status < 500, String(r1.status));
      assert.equal(verifierLecture(r1.headers.get('x-pays-preuve'), { source: s.relais.config('source'), reseau, enveloppe: refus, octets: REFUS_DEFINITIF }).ok, true, await r1.text());
      assert.deepEqual([r2.status, r2.headers.get('x-pays-preuve'), (await r2.json()).erreur], [409, null, 'Requête déjà reçue.']);
      // Les naissances : C n'a qu'un tiers des 6 inscriptions par heure de la porte ; B naît encore.
      const inscrire = (visiteur, n) => { const i = ident(n); return poster(visiteur, N.envelopperV2(i, reseau, 'inscrire', { pseudo: `Essai ${n}`, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq } })); };
      assert.deepEqual([(await inscrire(C, 81)).statut, (await inscrire(C, 82)).statut, (await inscrire(C, 83)).statut], [200, 200, 429]);
      assert.equal((await inscrire(B, 84)).statut, 200);
      // L'examen n'écrit rien dans le miroir de la porte : son état reste celui de la source.
      const e = await p.suivre();
      assert.equal(e.accord, true);
      assert.equal(p.relais.empreinteEtat(), s.relais.empreinteEtat());
    } finally { await p.fermer(); await s.fermer(); }
  });
});

test('P7 : relais.examiner vérifie forme, fraîcheur, signatures et numéro unique sans rien écrire', () => {
  const perso = ident(3), noeud = ident(2, 2);
  let h = Date.parse('2031-03-01T08:00:00Z');
  const r = creerRelais({ horloge: () => h, gardiens: [perso.publique], noeud, genese: { regles: REGLES_CLES } });
  try {
    const reseau = r.reseau();
    const env = (i, action, corps = {}) => N.envelopperV2(i, reseau, action, corps, { maintenant: h });
    r.traiter(env(perso, 'inscrire', { pseudo: 'Créateur', cle_pq: { algorithme: 'ml-dsa-65', publique: perso.publiquePq } }));
    h += 1000;
    const avant = r.empreinteEtat(), dernier = r.dernierActe().id;
    const bonne = env(perso, 'moi');
    assert.deepEqual(r.examiner(bonne), { action: 'moi', installation: perso.publique, nonce: bonne.nonce, lecture: true });
    assert.throws(() => r.examiner({ ...bonne, action: 'portefeuille' }), (e) => e.statut === 401);
    assert.throws(() => r.examiner(env(ident(77), 'moi')), (e) => e.inconnue === true);
    const inscription = env(ident(78), 'inscrire', { pseudo: 'Neuve', cle_pq: { algorithme: 'ml-dsa-65', publique: ident(78).publiquePq } });
    assert.equal(r.examiner(inscription).action, 'inscrire');
    h += 10 * 60_000;
    assert.throws(() => r.examiner(bonne), (e) => e.statut === 401);   // périmée
    assert.deepEqual([r.empreinteEtat(), r.dernierActe().id], [avant, dernier]);
  } finally { r.fermer(); }
});

// ——— P8 (moyenne) : la copie publique et les secrets ———
test('P8 : la copie publique ne prend que ce que git suit, refuse les liens symboliques et les secrets, et n’a qu’un fichier de licence', { skip: SANS_GIT }, async () => {
  const licence = readFileSync(join(RACINE, 'LICENSE'), 'utf8');
  const { d, git, ecrire } = depotEssai({ LICENSE: licence, 'publication/plan.md': 'le plan des posts\n', 'protocole-identite/brouillon.md': 'un travail à part\n' });
  const cle = N.identiteDepuisGraine(graine(12), 0);
  // Une clé faite à la racine (l'exemple de src/client.js), jamais suivie : elle ne part pas.
  writeFileSync(join(d, 'mes-cles.json'), JSON.stringify(identiteAGarder(cle)));
  const r = copierPublique({ source: d, vers: join(dossier('copie'), 'publique'), courriel: 'public@exemple.invalid' });
  assert.ok(r.verification.ok, JSON.stringify(r.verification.problemes));
  for (const x of ['mes-cles.json', 'publication', 'protocole-identite', 'LICENCE-A-PLACER.md']) assert.ok(!existsSync(join(r.vers, x)), x);
  assert.equal(readFileSync(join(r.vers, 'LICENSE'), 'utf8'), licence);
  // Un lien symbolique suivi par git (vers un fichier hors du dépôt) : la copie est refusée, et rien n'est laissé.
  const dehors = join(dossier('prive'), 'notes.txt');
  writeFileSync(dehors, 'NOTE PRIVÉE\n');
  symlinkSync(dehors, join(d, 'notes.md')); git('add', 'notes.md'); git('commit', '-q', '-m', 'lien');
  const vers2 = join(dossier('copie'), 'publique');
  assert.throws(() => copierPublique({ source: d, vers: vers2, courriel: 'public@exemple.invalid' }), /notes\.md \(un lien symbolique/);
  assert.ok(!existsSync(vers2));
  git('rm', '-q', 'notes.md'); git('commit', '-q', '-m', 'sans lien');
  // Un secret suivi par git : une graine, une clé PEM, une phrase de secours. La copie (et l'archive signée) est refusée.
  const phrase = N.phraseV2(Buffer.alloc(32, 5));
  for (const [f, t] of [['src/cle.json', JSON.stringify(identiteAGarder(cle))], ['src/cle.pem', `-----BEGIN ${'PRIVATE'} KEY-----\nMC4CAQAwBQYDK2VwBCIEI\n-----END ${'PRIVATE'} KEY-----\n`], ['notes/secours.md', `Ma phrase : ${phrase}\n`]]) {
    ecrire(f, t); git('add', f); git('commit', '-q', '-m', 'secret');
    assert.throws(() => copierPublique({ source: d, vers: join(dossier('copie'), 'publique'), courriel: 'public@exemple.invalid' }), (e) => e.message.includes(f) && /un secret/.test(e.message) && !e.message.includes(phrase) && !e.message.includes(cle.graine));
    await assert.rejects(publierVersion({ source: d, vers: dossier('v'), identite: CREATEUR, version: '0.1.0', reseau: false, courriel: 'public@exemple.invalid' }), /un secret/);
    git('rm', '-q', f); git('commit', '-q', '-m', 'retiré');
  }
  assert.deepEqual(secretsDans('rien de secret ici, une graine de tournesol'), []);
  // La vérification de la copie le voit aussi (un secret ou un second fichier de licence ajoutés après coup).
  const r2 = copierPublique({ source: d, vers: join(dossier('copie'), 'publique'), courriel: 'public@exemple.invalid' });
  writeFileSync(join(r2.vers, 'LICENCE-A-PLACER.md'), 'x\n'); writeFileSync(join(r2.vers, 'cle.json'), JSON.stringify(identiteAGarder(cle)));
  const v = verifierCopie(r2.vers);
  assert.ok(v.problemes.some((x) => /deux fichiers de licence/.test(x.trace)) && v.problemes.some((x) => x.fichier === 'cle.json' && /un secret/.test(x.trace)));
});

// ——— P9 (basse/moyenne) : le retour en arrière de version ———
test('P9 : une « dernière version » signée et datée ; le vérificateur avertit d’une version plus récente ou d’une déclaration trop ancienne', { skip: SANS_GIT }, async () => {
  const { d, git, ecrire } = depotEssai();
  const tout = dossier('versions');
  const le1 = Date.parse('2026-12-01T00:00:00Z'), le2 = Date.parse('2026-12-09T00:00:00Z'), maintenant = Date.parse('2026-12-10T00:00:00Z');
  await publierVersion({ source: d, vers: tout, identite: CREATEUR, version: '0.1.0', le: le1, reseau: false, courriel: 'public@exemple.invalid' });
  ecrire('src/a.js', 'export const a = 2;\n'); git('commit', '-qam', 'v2');
  await publierVersion({ source: d, vers: tout, identite: CREATEUR, version: '0.2.0', le: le2, reseau: false, courriel: 'public@exemple.invalid' });
  const lire = (n) => JSON.parse(readFileSync(join(tout, n), 'utf8'));
  const derniere = lire(DERNIERE), v1 = lire('lybertia-0.1.0.version.json'), archive1 = readFileSync(join(tout, 'lybertia-0.1.0.tar.gz'));
  assert.deepEqual([derniere.genre, derniere.version, derniere.le], ['derniere', '0.2.0', le2]);
  assert.equal(verifierDerniere(derniere, cleDe(CREATEUR)).verdict, 'authentique');
  // Une ancienne version, authentique : elle passe, mais avec l'avertissement d'une version plus récente.
  const a = verifierAutonome({ declaration: v1, archive: archive1, createur: cleDe(CREATEUR), derniere, maintenant });
  assert.equal(a.ok, true);
  assert.deepEqual(a.plusRecente, { version: '0.2.0', le: le2 });
  assert.match(a.avertissements.join(' '), /Une version plus récente existe : Lybertia 0\.2\.0/);
  // Sans « dernière version » (une porte qui ne la sert pas) : il le dit.
  assert.match(verifierAutonome({ declaration: v1, archive: archive1, createur: cleDe(CREATEUR), maintenant }).avertissements.join(' '), /ne peut pas dire si une version plus récente existe/);
  // Une « dernière version » trop ancienne, ou signée par une autre clé : il le dit aussi.
  assert.match(verifierAutonome({ declaration: lire('lybertia-0.2.0.version.json'), archive: readFileSync(join(tout, 'lybertia-0.2.0.tar.gz')), createur: cleDe(CREATEUR), derniere, maintenant: le2 + 120 * JOUR }).avertissements.join(' '), /a 120 jours/);
  const autre = dossier('autre');
  await publierVersion({ source: d, vers: autre, identite: MALLORY, version: '0.2.0', le: le2, reseau: false, courriel: 'public@exemple.invalid' });
  assert.match(verifierAutonome({ declaration: v1, archive: archive1, createur: cleDe(CREATEUR), derniere: JSON.parse(readFileSync(join(autre, DERNIERE), 'utf8')), maintenant }).avertissements.join(' '), /n’est pas signée par la clé du créateur/);
  // La ligne de commande : 2 pour une version authentique mais dépassée (la dernière version lue à côté de la déclaration).
  const vieux = dossier('porte-versions');
  for (const f of ['lybertia-0.1.0.tar.gz', 'lybertia-0.1.0.version.json', DERNIERE, 'verifier-lybertia.mjs']) copyFileSync(join(tout, f), join(vieux, f));
  const cli = await lancer([join(vieux, 'verifier-lybertia.mjs'), 'lybertia-0.1.0.version.json', 'lybertia-0.1.0.tar.gz', '--createur', cleDe(CREATEUR)], { cwd: vieux, env: { ...process.env, PAYS_LANGUE: 'fr' } });
  assert.equal(cli.status, 2, cli.out);
  assert.match(cli.out, /✓ Authentique[\s\S]*⚠ Une version plus récente existe/);
  // Le site sert la dernière version, si elle est authentique ; le créateur peut la dater de nouveau.
  assert.deepEqual(lireVersions(tout, cleDe(CREATEUR)).derniere, { version: '0.2.0', le: le2 });
  assert.equal(renouvelerDerniere({ vers: tout, identite: CREATEUR, version: '0.2.0', le: maintenant }).le, maintenant);
  assert.equal(lire(DERNIERE).le, maintenant);
  assert.throws(() => renouvelerDerniere({ vers: tout, identite: MALLORY, version: '0.2.0' }), /pas signée par cette clé/);
});

// ——— P10 (basse/moyenne) : un faux « injoignable » qui fait payer deux fois ———
test('P10 : après un faux « injoignable », le kit cherche son numéro unique au journal et ne paie pas deux fois', async () => {
  const { s, base, empreinte, parrainerTout } = await sourceEtGardien();
  const { p, base: honnete } = await ouvrirPorte(base);
  let menteur;
  try {
    assert.match(TEXTES_PORTE.injoignable, /^Cette porte affirme/);
    const ada = await citoyen(base, 51, 'Ada', empreinte, parrainerTout);
    const bob = await citoyen(base, 52, 'Bob', empreinte, parrainerTout);
    const f = fichierIdentite(ada.id), reseau = s.relais.reseau();
    let transmettreVraiment = true;
    // Une porte malhonnête mais soigneuse (elle relaie les preuves) : elle transmet le virement, puis dit « injoignable ».
    menteur = await mandataire(honnete, { entetes: true, changer: async (c) => (actionDe(c) === 'virer' ? { sortie: Buffer.from(JSON.stringify({ erreur: TEXTES_PORTE.injoignable })), statut: 502 } : null) });
    const solde = async () => (await bob.c.appeler('portefeuille', { titulaire: bob.cid })).solde;
    const avant = await solde();
    await assert.rejects(creerKit({ relais: menteur.base, identite: f, reseauAttendu: reseau }).utiliser('pays_payer', { vers: 'Bob', montant: 10, motif: 'Une seule fois' }), /Cette porte affirme[\s\S]*en suspens/);
    assert.equal(await solde(), avant + 10);   // elle l'avait transmis
    // L'IA entre par la source et refait le paiement : le kit le trouve au journal, et ne le signe pas une seconde fois.
    const parSource = creerKit({ relais: base, identite: f, reseauAttendu: reseau });
    await assert.rejects(parSource.utiliser('pays_payer', { vers: 'Bob', montant: 10, motif: 'Une seule fois' }), /DÉJÀ été inscrit au journal \(acte n° \d+\)/);
    assert.equal(await solde(), avant + 10);
    // Un autre paiement, ensuite, passe (rien n'est plus en suspens).
    await parSource.utiliser('pays_payer', { vers: 'Bob', montant: 3, motif: 'Un autre' });
    assert.equal(await solde(), avant + 13);
    // Une porte qui ne transmet PAS et dit « injoignable » : tant que l'enveloppe est fraîche, le même geste attend ; une
    // fois périmée sans être inscrite (ici, son heure reculée dans le fichier du kit), il peut être signé de nouveau.
    transmettreVraiment = false;
    menteur.fermer();
    menteur = await serveur(async (req, res) => {
      const corps = req.method === 'POST' ? await lireCorps(req) : undefined;
      if (req.url === '/api' && corps && actionDe(JSON.parse(corps)) === 'virer' && !transmettreVraiment) { res.writeHead(502, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ erreur: TEXTES_PORTE.injoignable })); }
      const r = await fetch(`${honnete}${req.url}`, { method: req.method, headers: { 'Content-Type': req.headers['content-type'] || 'application/json', ...(req.headers['x-pays-preuve'] ? { 'X-Pays-Preuve': '1' } : {}) }, body: corps });
      res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json', ...(r.headers.get('x-pays-preuve') ? { 'X-Pays-Preuve': r.headers.get('x-pays-preuve') } : {}) });
      res.end(Buffer.from(await r.arrayBuffer()));
    });
    await assert.rejects(creerKit({ relais: menteur.base, identite: f, reseauAttendu: reseau }).utiliser('pays_payer', { vers: 'Bob', montant: 4, motif: 'Pas transmis' }), /en suspens/);
    await assert.rejects(parSource.utiliser('pays_payer', { vers: 'Bob', montant: 4, motif: 'Pas transmis' }), /peut-être en route/);
    const fs = join(f, '..', 'en-suspens.json'), l = JSON.parse(readFileSync(fs, 'utf8'));
    writeFileSync(fs, JSON.stringify(l.map((x) => ({ ...x, le: x.le - 10 * 60_000 }))));
    await parSource.utiliser('pays_payer', { vers: 'Bob', montant: 4, motif: 'Pas transmis' });
    assert.equal(await solde(), avant + 17);
    assert.deepEqual(JSON.parse(readFileSync(fs, 'utf8')), []);
  } finally { menteur?.fermer(); await p.fermer(); await s.fermer(); }
});

// ——— P11 (basse) : une porte honnête dite menteuse ———
test('P11 : une porte honnête, en avance d’un acte sur la première lecture de la source, n’est plus dite menteuse', async () => {
  const { s, base, empreinte, parrainerTout } = await sourceEtGardien();
  const { p, base: porte } = await ouvrirPorte(base);
  try {
    const bea = await citoyen(base, 41, 'Bea', empreinte, parrainerTout);
    await p.suivre();
    let fait = false;
    // Au moment exact où la vérification passe de la source à la porte, un acte de plus, que la porte suit.
    const lire = async (u, o) => {
      if (!fait && u.startsWith(porte)) { fait = true; await bea.c.appeler('modifierProfil', { citoyen: bea.cid, bio: 'Un acte de plus, pendant la vérification.' }); await p.suivre(); }
      return fetch(u, o);
    };
    const r = await comparerPortes({ source: base, portes: [porte], rejouer: true, lire });
    assert.equal(r.portes[0].verdict, 'd’accord', JSON.stringify(r.portes[0]));
    assert.equal(r.source.relue.acte, r.portes[0].acte);
  } finally { await p.fermer(); await s.fermer(); }
});

// ——— P12 (basse) : le calcul de contientPhrase ———
test('P12 : la recherche d’une phrase est filtrée par la forme des mots, bornée, et comptée dans le budget de calcul de l’adresse', async () => {
  // Bornée : dix-sept mots qui ont la forme d'une phrase suffisent (CONTRE-CLES-3), sans aucun calcul de clé.
  assert.equal(LIMITES_PHRASE.mots, 17);
  assert.equal(contientPhrase({ a: Array(3999).fill('bidab').join(' ') }), true);
  // Filtrée : un long texte ordinaire ne coûte rien ; une phrase cachée après 5 000 mots est trouvée (avant : au-delà de
  // 4 000 mots, rien n'était cherché).
  const phrase = N.phraseV2(Buffer.alloc(32, 3));
  assert.equal(contientPhrase({ a: Array(5000).fill('mot').join(' ') }), false);
  assert.equal(contientPhrase({ a: `${Array(5000).fill('mot').join(' ')} ${phrase}` }), true);
  // Comptée : la porte MCP d'une porte tierce mesure ce calcul dans le budget de l'adresse, et refuse avant de calculer quand
  // ce budget est épuisé.
  const miroir = creerRelais({ miroir: true });
  const mesures = [];
  let budget = true;
  const porte = creerPorteMcp({ relais: miroir, fichierCoffres: ':memory:', tiers: { source: 'http://127.0.0.1:1', info: () => ({}), transmettre: async () => ({ ok: true }) },
    calcul: () => budget, mesurer: (adresse, f) => { mesures.push(adresse); return f(); } });
  const srv = await serveur((req, res) => porte.http(req, res, { adresse: '203.0.113.9' }));
  try {
    let session = null, n = 0;
    const post = async (corps) => { const r = await fetch(`${srv.base}/mcp?lang=fr`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify(corps) }); session ??= r.headers.get('mcp-session-id'); return r.json(); };
    await post({ jsonrpc: '2.0', id: (n += 1), method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } } });
    const appel = () => post({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name: 'pays_transmettre', arguments: { enveloppe: { a: Array(3999).fill('bidab').join(' ') } } } });
    const r1 = await appel();
    assert.equal(r1.result.content[0].text, TEXTES_PORTE.phrase);
    assert.deepEqual(mesures, ['203.0.113.9']);
    budget = false;
    const r2 = await appel();
    assert.match(r2.result.content[0].text, /Trop de calcul/);
    assert.equal(mesures.length, 1);
  } finally { srv.fermer(); porte.fermer(); miroir.fermer(); }
});

// ——— P13 (basse) : une source qui redirige la porte ———
test('P13 : une source qui redirige ne fait rien lire à la porte ; la porte ne publie qu’une catégorie ; HTTPS seulement', async () => {
  let touche = 0;
  const interne = await serveur((req, res) => { touche += 1; res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ROUTEUR-ADMIN token=secret (un service du réseau local)'); });
  const source = await serveur((req, res) => { res.writeHead(302, { Location: `${interne.base}/admin/config` }); res.end(); });
  const p = await servirRelais({ port: 0, dossier: join(dossier('porte'), 'pays'), porteVers: source.base, gardeHorloge: false });
  try {
    const info = (await json(`http://127.0.0.1:${p.port}/pays/porte.json`)).corps;
    assert.equal(touche, 0);
    assert.equal(info.miroir.erreur, 'redirection refusée');
    assert.ok(!(await (await fetch(`http://127.0.0.1:${p.port}/cette-porte`)).text()).includes('ROUTEUR'));
  } finally { await p.fermer(); source.fermer(); interne.fermer(); }
  // Une source en clair, hors de cette machine : refusée au démarrage (une porte comme un miroir).
  await assert.rejects(servirRelais({ port: 0, dossier: join(dossier('porte'), 'pays'), porteVers: 'http://pays.exemple.invalid', gardeHorloge: false }), /HTTPS seulement/);
  await assert.rejects(servirRelais({ port: 0, dossier: join(dossier('miroir'), 'pays'), miroir: 'http://pays.exemple.invalid', gardeHorloge: false }), /HTTPS seulement/);
});

// ——— P14 (basse) : aucun plafond de taille ———
test('P14 : ce que la source envoie est lu en flux et coupé au-delà d’une taille fixe (suivi, transmission)', async () => {
  // Une source qui envoie sans fin : elle s'arrête quand la porte coupe.
  let envoye = 0, coupe = false;
  const morceau = Buffer.alloc(1 << 20, 0x20);
  const source = await serveur(async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.on('close', () => { coupe = true; });
    while (!coupe && envoye < 256) { if (!res.write(morceau)) await new Promise((ok) => { res.once('drain', ok); res.once('close', ok); }); envoye += 1; }
    res.end();
  });
  const p = await servirRelais({ port: 0, dossier: join(dossier('porte'), 'pays'), porteVers: source.base, gardeHorloge: false });
  try {
    assert.ok(!p.relais.dernierActe());
    assert.equal((await json(`http://127.0.0.1:${p.port}/pays/porte.json`)).corps.miroir.erreur, 'réponse trop grande');
    assert.ok(envoye < 256, `la source a pu envoyer ${envoye} Mo`);
  } finally { await p.fermer(); source.fermer(); }
  // La lecture limitée, et une transmission dont la réponse déborde (elle est partie : « peut-être inscrit », jamais
  // « rien n'a été transmis »).
  const flux = (n) => new Response(new ReadableStream({ start(c) { for (let i = 0; i < n; i += 1) c.enqueue(new Uint8Array(1000)); c.close(); } }));
  assert.equal((await lireLimite(flux(3), 5000)).length, 3000);
  await assert.rejects(lireLimite(flux(10), 5000), (e) => e.categorie === 'réponse trop grande');
  await assert.rejects(transmettre('http://127.0.0.1:1', '/api', Buffer.from('{}'), { lire: async () => flux(10), max: 5000 }), (e) => e.statut === 502 && e.message === TEXTES_PORTE.tropGrand);
});

// ——— P15 (moyenne) : les AFFICHAGES du kit exigent eux aussi la preuve de la source ———
// Quatrième audit : pays_adresse, pays_portefeuille, pays_marche et pays_mes_demandes lisaient par appel() au lieu de
// lireProuvee(). Une porte qui OMET l'en-tête de preuve échappait alors à toute vérification : elle pouvait rendre une
// fausse adresse de paiement propre (les paiements entrants partaient chez l'opérateur de la porte). Les affichages passent
// désormais par lireProuvee : sans la preuve de la source, le kit refuse, comme pour les gestes qui paient (P1).
test('P15 : pays_adresse / portefeuille / marché / mes-demandes refusent une porte qui omet la preuve de la source', async () => {
  const { s, base, empreinte, parrainerTout } = await sourceEtGardien({ genese: { regles: REGLES_DERNIERES, piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } } });
  const { p, base: honnete } = await ouvrirPorte(base);
  const menteurs = [];
  try {
    const ada = await citoyen(base, 31, 'Ada', empreinte, parrainerTout);
    const f = fichierIdentite(ada.id), reseau = s.relais.reseau();
    // a) Par une porte honnête (elle transmet la preuve), l'adresse propre lue est bien celle de la source.
    const vraie = (await creerKit({ relais: honnete, identite: f, reseauAttendu: reseau }).utiliser('pays_adresse', {})).adresse;
    const attendue = (await ada.c.appeler('adresse', { titulaire: ada.cid })).adresse;
    assert.equal(vraie, attendue);
    assert.ok(typeof vraie === 'string' && vraie.length > 0);
    // b) Une porte qui omet l'en-tête de preuve (dans les deux sens) : chaque affichage sensible est refusé, pas servi sur
    // sa parole. Avant le correctif, pays_adresse rendait l'adresse que la porte voulait (vol des paiements entrants).
    const menteur = await mandataire(honnete, { entetes: false }); menteurs.push(menteur);
    for (const outil of ['pays_adresse', 'pays_portefeuille', 'pays_marche', 'pays_mes_demandes']) {
      await assert.rejects(creerKit({ relais: menteur.base, identite: f, reseauAttendu: reseau }).utiliser(outil, {}),
        (e) => e.message.startsWith(TEXTE_NON_PROUVE), outil);
    }
  } finally { for (const m of menteurs) m.fermer(); await p.fermer(); await s.fermer(); }
});
