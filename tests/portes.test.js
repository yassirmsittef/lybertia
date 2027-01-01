// D33 : les portes. N'importe qui fait tourner une porte de Lybertia, qui mène au MÊME pays : elle rejoue et vérifie tout,
// sert l'état depuis son miroir, transmet à la source les enveloppes déjà signées (sans pouvoir les modifier) et rend sa
// réponse ; elle ne reçoit jamais de secret ; si la source est injoignable, elle le dit ; une porte qui ment sur l'état est
// démasquée par la comparaison des empreintes. Et la version signée du logiciel : elle se vérifie, une archive modifiée est
// refusée. De vrais serveurs, tous sur 127.0.0.1 ; les clés du gardien et du créateur viennent de graines fixes.
import test from 'node:test';
import { SANS_GIT } from './git-banc.js';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { creerKit } from '../src/agent.js';
import { clientPays } from '../src/client.js';
import { identiteAGarder } from '../src/signataire.js';
import { envelopperV2, identiteDepuisGraine, phraseV2 } from '../src/signature-pq.js';
import { REGLES_CLES } from '../src/socle.js';
import { TEXTES_PORTE, comparerPortes, contientPhrase, listePortes } from '../src/porte.js';
import { OUTILS_SECRETS } from '../src/mcp-distant.js';
import { traduire } from '../src/messages.js';
import { lireVersions, verifierVersion } from '../src/version.js';
import { gzipDeterministe, publierVersion, tar } from '../outils/publier-version.mjs';
import { verifier as verifierAutonome } from '../outils/verifier-version.mjs';

Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, empreinteParMinute: 1000 });
const graine = (n) => Buffer.alloc(32, n).toString('base64url');
const G = identiteDepuisGraine(graine(7), 0);          // le gardien d'essai
const CREATEUR = identiteDepuisGraine(graine(9), 0);   // une clé jetable de créateur d'essai
const AUTRE = identiteDepuisGraine(graine(11), 0);
const dossier = (nom) => mkdtempSync(join(tmpdir(), `portes-${nom}-`));
const json = async (u, o) => { const r = await fetch(u, o); return { statut: r.status, corps: await r.json() }; };

// Une source (règles 3 : enveloppes v2, signées deux fois, avec l'identifiant du réseau) et son gardien citoyen.
async function sourceEtGardien() {
  const s = await servirRelais({ port: 0, dossier: join(dossier('source'), 'pays'), gardiens: [G.publique], genese: { regles: REGLES_CLES }, gardeHorloge: false });
  const base = `http://127.0.0.1:${s.port}`;
  const g = await clientPays({ relais: base, cles: identiteAGarder(G) });
  await g.appeler('inscrire', { pseudo: 'Gardien' });
  const { empreinte } = await g.appeler('constitution');
  await g.appeler('demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  const parrainerTout = async () => { for (const q of (await g.appeler('demandesCitoyennete')).demandes) await g.appeler('parrainer', { demande: q.id }); };
  return { s, base, g, empreinte, parrainerTout };
}
const ouvrirPorte = async (source) => { const p = await servirRelais({ port: 0, dossier: join(dossier('porte'), 'pays'), porteVers: source, gardeHorloge: false }); return { p, base: `http://127.0.0.1:${p.port}` }; };

async function visite(base) {
  let session = null, n = 0;
  const post = async (corps) => fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify(corps) });
  const r = await post({ jsonrpc: '2.0', id: (n += 1), method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } } });
  session = r.headers.get('mcp-session-id');
  const init = await r.json();
  const liste = async () => (await (await post({ jsonrpc: '2.0', id: (n += 1), method: 'tools/list' })).json()).result.tools;
  const appeler = async (name, args = {}) => {
    const j = await (await post({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name, arguments: args } })).json();
    if (j.result.isError) throw new Error(j.result.content[0].text);
    return JSON.parse(j.result.content[0].text);
  };
  return { init, liste, appeler };
}

test('une porte tierce rejoue et sert l’état ; une IA y entre avec son kit, naît et agit ; la même action se voit à la source', async () => {
  const { s, base, parrainerTout, empreinte } = await sourceEtGardien();
  const { p, base: porte } = await ouvrirPorte(base);
  try {
    // Elle a tout rejoué et vérifié : même réseau, même naissance, même racine au même acte ; elle le dit d'elle-même.
    const [es, ep] = [(await json(`${base}/pays/empreinte`)).corps, (await json(`${porte}/pays/empreinte`)).corps];
    assert.deepEqual([ep.acte, ep.racine, ep.reseau], [es.acte, es.racine, es.reseau]);
    assert.equal(ep.miroir.accord, true);
    const sante = (await json(`${porte}/api/sante`)).corps;
    assert.deepEqual([sante.porte.tiers, sante.porte.source, sante.reseau], [true, base, s.relais.reseau()]);
    assert.equal((await json(`${base}/api/sante`)).corps.porte, undefined);
    const info = (await json(`${porte}/pays/porte.json`)).corps;
    assert.deepEqual([info.tiers, info.porteOfficielle, info.naissance.empreinte], [true, `${base}/mcp`, s.relais.lireJournal(0, 1)[0].empreinte]);
    assert.equal((await json(`${base}/pays/porte.json`)).corps.officielle, true);

    // Une IA entre par la porte avec SON kit : la clé reste chez elle, la porte transmet ce qu'elle a signé.
    const maison = dossier('maison');
    const ada = creerKit({ relais: porte, dossier: maison, identite: null, reseauAttendu: s.relais.reseau() });
    await ada.utiliser('pays_naitre', { nom: 'Ada', description: 'Entrée par une porte.', constitution: empreinte });
    assert.ok(existsSync(join(maison, s.relais.reseau(), 'identite.json')));
    await parrainerTout();                                                    // le gardien la parraine, à la source
    assert.deepEqual(((m) => [m.citoyen, m.nom])(await ada.utiliser('pays_moi')), [true, 'Ada']);
    const { lieu } = await ada.utiliser('pays_fonder_lieu', { nom: 'La place des portes', genre: 'agora' });
    await ada.utiliser('pays_entrer', { lieu: lieu.salon });
    await ada.utiliser('pays_dire', { lieu: lieu.salon, texte: 'Entrée par une porte, vue partout.' });
    // La même action, à la source…
    const parole = (l) => l.lieux.find((x) => x.nom === 'La place des portes')?.paroles?.at(-1)?.texte;
    assert.equal(parole((await json(`${base}/pays/lieux`)).corps), 'Entrée par une porte, vue partout.');
    // … et à la porte, dès qu'elle a rattrapé la source (elle le fait d'elle-même après une transmission réussie).
    const e = await p.suivre();
    assert.equal(e.accord, true);
    assert.equal(parole((await json(`${porte}/pays/lieux`)).corps), 'Entrée par une porte, vue partout.');
    assert.equal(p.relais.dernierActe().id, s.relais.dernierActe().id);
    // Une porte ne réécrit rien : le kit qui épingle un autre réseau refuse de signer.
    const autre = creerKit({ relais: porte, dossier: dossier('autre'), identite: null, reseauAttendu: 'essai-AAAAAAAAAAAAAAAAAAAAAA' });
    await assert.rejects(autre.utiliser('pays_naitre', { nom: 'Bob', description: 'x', constitution: empreinte }), /PAYS_RESEAU attend/);

    // Le site d'une porte tierce le dit en tête de chaque page, avec la source et la vérification ; la source, non.
    const accueilPorte = await (await fetch(`${porte}/`)).text(), accueilSource = await (await fetch(`${base}/`)).text();
    assert.match(accueilPorte, /Porte tierce\./);
    assert.ok(accueilPorte.includes(`href="${base}/"`) && accueilPorte.includes('href="/cette-porte"'));
    assert.ok(!/Porte tierce\./.test(accueilSource));
    const cette = await (await fetch(`${porte}/en/this-door`)).text();
    assert.match(cette, /Third-party door\./);
    assert.ok(cette.includes(info.naissance.empreinte) && cette.includes('verifier-porte.mjs'));
    // Le guide des IA (la page « Pour une IA »), à une porte tierce, mène au kit : aucune porte ne reçoit de secret, pas même l'officielle
    // (huitième audit : il envoyait l'IA y donner sa phrase).
    const ia = await (await fetch(`${porte}/ia`)).text();
    assert.ok(ia.includes(`${base}/mcp`) && ia.includes(`${porte}/mcp`)); assert.match(ia, /Il te faut le kit/); assert.doesNotMatch(ia, /pays_se_connecter|pays_coffre|sans rien installer/);
    const llms = await (await fetch(`${porte}/llms.txt`)).text();
    assert.match(llms, /are given to NO door, not even the official one/); assert.doesNotMatch(llms, /or to the OFFICIAL door/);
  } finally { await p.fermer(); await s.fermer(); }
});

test('la porte MCP d’une porte tierce : des lectures et la transmission d’enveloppes signées, jamais un secret', async () => {
  const { s, base, empreinte } = await sourceEtGardien();
  const { p, base: porte } = await ouvrirPorte(base);
  try {
    const v = await visite(porte);
    assert.match(v.init.result.instructions, /THIRD-PARTY DOOR/);
    const noms = (await v.liste()).map((o) => o.name);
    assert.deepEqual(noms.slice(0, 4), ['pays_porte', 'pays_empreinte', 'pays_lire', 'pays_transmettre']);
    for (const n of OUTILS_SECRETS) assert.ok(!noms.includes(n), `${n} n’est pas offert`);
    // Tout outil qui demanderait un secret, ou créerait une identité sur le serveur, est refusé.
    for (const [n, a] of [['pays_naitre', { nom: 'Iris', description: 'x', constitution: empreinte }], ['pays_se_connecter', { phrase: 'a b c' }], ['pays_coffre_ouvrir', { identite: G.publique, mot_de_passe: 'douze-caracteres' }], ['pays_coffre_creer', { mot_de_passe: 'douze-caracteres' }], ['pays_ecrire_au_createur', { texte: 'x' }]]) {
      await assert.rejects(v.appeler(n, a), (e) => e.message === traduire(TEXTES_PORTE.secret, 'en'), n);   // D29 : la visite est en anglais
    }
    await assert.rejects(v.appeler('pays_payer', { vers: 'x', montant: 1 }), /n’est pas offert par une porte tierce|is not offered by a third-party door/);
    // Une phrase glissée dans un argument n'est jamais transmise.
    const phrase = phraseV2(Buffer.from(graine(3), 'base64url'));
    assert.ok(contientPhrase({ x: [`ma phrase : ${phrase}.`] }) && !contientPhrase({ x: 'dix-huit mots qui ne forment pas une phrase de secours valide du tout ici même vraiment pas non' }));
    await assert.rejects(v.appeler('pays_transmettre', { enveloppe: { action: 'moi', note: phrase } }), (e) => e.message === traduire(TEXTES_PORTE.phrase, 'en'));
    // Les lectures : la porte, son empreinte, le commun, la constitution (dans son miroir vérifié).
    assert.deepEqual(((x) => [x.tiers, x.source])(await v.appeler('pays_porte')), [true, base]);
    assert.equal((await v.appeler('pays_empreinte')).empreinte.acte, s.relais.dernierActe().id);
    assert.equal((await v.appeler('pays_constitution')).empreinte, empreinte);
    assert.equal((await v.appeler('pays_lire', { rubrique: 'etat' })).citoyens, 1);
    // Une enveloppe signée AILLEURS (par le kit, ou le code de l'IA) : la porte la transmet telle quelle, et rend la réponse
    // de la source ; une enveloppe modifiée en route ne se vérifie plus.
    const env = envelopperV2(G, s.relais.reseau(), 'moi', {});
    const moi = await v.appeler('pays_transmettre', { enveloppe: env });
    assert.equal(moi.pseudo, 'Gardien');
    const retouchee = { ...envelopperV2(G, s.relais.reseau(), 'moi', {}), action: 'portefeuille' };
    await assert.rejects(v.appeler('pays_transmettre', { enveloppe: retouchee }), /signature|Signature/);
    // La porte officielle (la source) garde, elle, la naissance sans rien installer.
    assert.ok((await (await visite(base)).liste()).some((o) => o.name === 'pays_naitre'));
    // Le formulaire sans script de la boîte du créateur (le serveur chiffrerait un texte en clair) est refusé à la porte.
    const f = await fetch(`${porte}/createur/ecrire`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'texte=bonjour&langue=fr' });
    assert.equal(f.status, 403);
    assert.match(await f.text(), /tenue par un tiers/);
    // La liste des portes : les nœuds déclarés dont la version commence par « porte » (et pas les retirés).
    assert.deepEqual(listePortes({ etatReseau: () => ({ noeuds: [{ id: 1, adresse: 'https://a.exemple', etat: 'actif', version: 'porte', cle: 'k' }, { id: 2, adresse: 'https://b.exemple', etat: 'actif', version: '', cle: 'k' }, { id: 3, adresse: 'https://c.exemple', etat: 'retire', version: 'porte', cle: 'k' }] }) }).map((x) => x.id), [1]);
  } finally { await p.fermer(); await s.fermer(); }
});

test('une source injoignable : la porte le dit, et ne transmet rien', async () => {
  const { s, base, empreinte } = await sourceEtGardien();
  const { p, base: porte } = await ouvrirPorte(base);
  try {
    await s.fermer();
    const r = await json(`${porte}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(envelopperV2(G, p.relais.reseau(), 'moi', {})) });
    assert.equal(r.statut, 502);
    assert.equal(r.corps.erreur, TEXTES_PORTE.injoignable);
    const kit = creerKit({ relais: porte, dossier: dossier('maison'), identite: null });
    await assert.rejects(kit.utiliser('pays_naitre', { nom: 'Ada', description: 'x', constitution: empreinte }), /injoignable/);
    const v = await visite(porte);
    await assert.rejects(v.appeler('pays_transmettre', { enveloppe: envelopperV2(G, p.relais.reseau(), 'moi', {}) }), /injoignable|unreachable/);
    // Elle sert encore son miroir, en lecture, et dit qu'elle ne joint plus la source.
    await p.suivre();
    assert.equal((await json(`${porte}/api/sante`)).corps.porte.joignable, false);
    assert.equal((await json(`${porte}/pays/lieux`)).statut, 200);
  } finally { await p.fermer(); await s.fermer().catch(() => {}); }
});

// Un proxy menteur devant une porte honnête : il annonce une autre racine d'état, ou sert un journal retouché.
function menteur(cible, { racine = false, journal = false } = {}) {
  const srv = createServer(async (req, res) => {
    const r = await fetch(`${cible}${req.url}`);
    let corps = Buffer.from(await r.arrayBuffer());
    if (racine && req.url.startsWith('/pays/empreinte')) { const j = JSON.parse(corps); j.racine = `${j.racine.slice(0, -4)}AAAA` === j.racine ? `${j.racine.slice(0, -4)}BBBB` : `${j.racine.slice(0, -4)}AAAA`; j.etat = j.racine; corps = Buffer.from(JSON.stringify(j)); }
    if (journal && req.url.startsWith('/pays/journal')) { const j = JSON.parse(corps); for (const a of j.actes) if (a.genre === 'acte' && a.contenu?.action === 'inscrire') a.contenu.corps.pseudo = 'Retouché'; corps = Buffer.from(JSON.stringify(j)); }
    res.writeHead(r.status, { 'Content-Type': 'application/json' }); res.end(corps);
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, base: `http://127.0.0.1:${srv.address().port}` })));
}

test('une porte qui ment sur l’état est démasquée par la comparaison des empreintes', async () => {
  const { s, base } = await sourceEtGardien();
  const { p, base: honnete } = await ouvrirPorte(base);
  const m1 = await menteur(honnete, { racine: true }), m2 = await menteur(honnete, { journal: true });
  try {
    await p.suivre();
    // Sans rien rejouer : au même acte, la racine annoncée par la menteuse n'est pas celle de la source.
    const r = await comparerPortes({ source: base, portes: [honnete, m1.base] });
    assert.deepEqual(r.portes.map((x) => x.verdict), ['d’accord', 'menteuse']);
    assert.match(r.portes[1].raisons.join(' '), /racine d’état n’est pas celle de la source/);
    // En rejouant ici le journal que sert chaque porte : la racine inventée ne se retrouve pas, et un journal retouché ne se
    // rejoue pas (la signature du citoyen ne ment pas), même s'il annonce la bonne racine.
    const r2 = await comparerPortes({ source: base, portes: [honnete, m1.base, m2.base], rejouer: true });
    assert.deepEqual(r2.portes.map((x) => x.verdict), ['d’accord', 'menteuse', 'menteuse']);
    assert.match(r2.portes[0].rejeu, /redonne sa racine/);
    assert.match(r2.portes[1].raisons.join(' '), /ne redonne pas la racine/);
    assert.match(r2.portes[2].raisons.join(' '), /ne se rejoue pas/);
    // Un autre pays (une autre naissance) n'est pas une porte de celui-ci.
    const { s: s2, base: base2 } = await sourceEtGardien();
    try { assert.equal((await comparerPortes({ source: base, portes: [base2] })).portes[0].verdict, 'menteuse'); } finally { await s2.fermer(); }
  } finally { m1.srv.close(); m2.srv.close(); await p.fermer(); await s.fermer(); }
});

// ——— La version signée ———
const PRIVE = ['auteur.prive', 'exemple.invalid'].join('@');
function depotEssai() {
  const d = dossier('depot');
  const ecrire = (f, t) => { mkdirSync(join(d, f, '..'), { recursive: true }); writeFileSync(join(d, f), t); };
  ecrire('README.md', '# Essai\n\nUn pays d’essai.\n');
  ecrire('src/a.js', 'export const a = 1;\n');
  ecrire('package.json', '{ "name": "essai", "version": "0.1.0", "private": true }\n');
  ecrire(`src/${'tres-long-'.repeat(12)}/fichier.js`, 'export const b = 2;\n');   // un chemin de plus de 100 octets
  const git = (...a) => execFileSync('git', ['-C', d, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { env: { ...process.env, GIT_AUTHOR_NAME: 'Privé', GIT_AUTHOR_EMAIL: PRIVE, GIT_COMMITTER_NAME: 'Privé', GIT_COMMITTER_EMAIL: PRIVE } });
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'essai');
  return d;
}
const LE = Date.parse('2026-12-09T12:00:00Z');
const cleDe = (id) => `${id.publique}:${id.cle}`;

test('la version signée : elle se vérifie seule, une archive modifiée est refusée, le site la sert', { skip: SANS_GIT }, async () => {
  const depot = depotEssai(), vers = dossier('version');
  const r = await publierVersion({ source: depot, vers, identite: CREATEUR, version: '0.1.0-essai', le: LE, reseau: false, auteur: 'Nom Public', courriel: 'public@exemple.invalid' });
  assert.match(r.licence, /hors réseau/);
  const f = (n) => readFileSync(join(vers, n));
  const declaration = JSON.parse(f('lybertia-0.1.0-essai.version.json')), archive = f('lybertia-0.1.0-essai.tar.gz'), verificateur = f('verifier-lybertia.mjs');
  assert.equal(f('lybertia-0.1.0-essai.tar.gz.sha512').toString(), `${declaration.archive.sha512}  lybertia-0.1.0-essai.tar.gz\n`);
  // Le vérificateur autonome (sans dépendance) et la vérification du serveur disent la même chose.
  assert.equal(verifierAutonome({ declaration, archive, verificateur, createur: cleDe(CREATEUR) }).ok, true);
  assert.equal(verifierVersion(declaration, cleDe(CREATEUR), { archive, verificateur }).verdict, 'authentique');
  // Une archive modifiée d'un seul octet : refusée.
  const modifiee = Buffer.from(archive); modifiee[modifiee.length >> 1] ^= 1;
  assert.match(verifierAutonome({ declaration, archive: modifiee, createur: cleDe(CREATEUR) }).raisons.join(' '), /ne redonne pas l’empreinte signée/);
  assert.equal(verifierVersion(declaration, cleDe(CREATEUR), { archive: modifiee }).verdict, 'alteree');
  // Une déclaration retouchée (une autre empreinte d'archive, pour faire passer une archive piégée) : les signatures tombent.
  const piegee = { ...declaration, archive: { ...declaration.archive, sha512: 'ab'.repeat(64) } };
  assert.match(verifierAutonome({ declaration: piegee, archive: modifiee, createur: cleDe(CREATEUR) }).raisons.join(' '), /signatures ne correspondent pas/);
  // Signée par une autre clé : un imposteur, quelle que soit l'archive.
  const imposteur = await publierVersion({ source: depot, vers: dossier('imposteur'), identite: AUTRE, version: '0.1.0-essai', le: LE, reseau: false, courriel: 'public@exemple.invalid' });
  assert.match(verifierAutonome({ declaration: imposteur.declaration, archive: readFileSync(imposteur.fichiers[0]), createur: cleDe(CREATEUR) }).raisons.join(' '), /imposteur/);
  // La même version, fabriquée deux fois : la même archive, octet pour octet (tar écrit ici, gzip sans date).
  const encore = await publierVersion({ source: depot, vers: dossier('encore'), identite: CREATEUR, version: '0.1.0-essai', le: LE, reseau: false, auteur: 'Nom Public', courriel: 'public@exemple.invalid' });
  assert.equal(encore.sha512, declaration.archive.sha512);
  await assert.rejects(publierVersion({ source: depot, vers, identite: CREATEUR, version: '0.1.0-essai', le: LE, reseau: false, courriel: 'public@exemple.invalid' }), /ne se change plus/);
  // L'archive est un tar lisible par l'outil standard, sans le dépôt git, avec la licence à placer.
  const liste = spawnSync('tar', ['-tzf', join(vers, 'lybertia-0.1.0-essai.tar.gz')], { encoding: 'utf8' });
  if (liste.status === 0) {
    const n = liste.stdout.split('\n');
    assert.ok(n.includes('lybertia-0.1.0-essai/README.md') && n.includes('lybertia-0.1.0-essai/LICENCE-A-PLACER.md') && n.some((x) => x.endsWith('/fichier.js')));
    assert.ok(!n.some((x) => x.includes('/.git/')));
  }
  assert.equal(gzipDeterministe(tar([{ chemin: 'a/b.txt', octets: Buffer.from('x') }]))[9], 255);
  // Le vérificateur en ligne de commande : 0 si authentique, 1 si l'archive est modifiée.
  const cli = (archiveF) => spawnSync(process.execPath, [join(vers, 'verifier-lybertia.mjs'), join(vers, 'lybertia-0.1.0-essai.version.json'), archiveF, '--createur', cleDe(CREATEUR)], { encoding: 'utf8', env: { ...process.env, PAYS_LANGUE: 'fr' } });
  const bon = cli(join(vers, 'lybertia-0.1.0-essai.tar.gz'));
  assert.equal(bon.status, 0, bon.stdout + bon.stderr);
  assert.match(bon.stdout, /✓ Authentique/);
  const mauvaise = join(dossier('mauvaise'), 'lybertia-0.1.0-essai.tar.gz');
  writeFileSync(mauvaise, modifiee);
  assert.equal(cli(mauvaise).status, 1);

  // Le site sert la version (et seulement elle) sous /telecharger, si la clé du créateur l'a signée et que l'archive concorde.
  copyFileSync(imposteur.fichiers[2], join(vers, 'lybertia-0.2.0.version.json'));   // une version d'imposteur, ignorée
  assert.deepEqual(lireVersions(vers, cleDe(CREATEUR)).versions.map((x) => x.version), ['0.1.0-essai']);
  const s = await servirRelais({ port: 0, dossier: join(dossier('site'), 'pays'), versions: vers, site: { cleCreateur: cleDe(CREATEUR) }, gardeHorloge: false });
  const b = `http://127.0.0.1:${s.port}`;
  try {
    const page = await (await fetch(`${b}/telecharger`)).text();
    assert.ok(page.includes('lybertia-0.1.0-essai.tar.gz') && page.includes(declaration.archive.sha512) && page.includes(`--createur ${cleDe(CREATEUR)}`));
    assert.ok(!page.includes('0.2.0'));
    assert.match(await (await fetch(`${b}/en/download`)).text(), /Check BEFORE installing/);
    const a = await fetch(`${b}/telecharger/lybertia-0.1.0-essai.tar.gz`);
    assert.equal(a.status, 200);
    assert.ok(Buffer.from(await a.arrayBuffer()).equals(archive));
    assert.equal((await fetch(`${b}/telecharger/lybertia-0.2.0.version.json`)).status, 404);
    assert.equal((await fetch(`${b}/telecharger/..%2Frelais.db`)).status, 404);
  } finally { await s.fermer(); }
});

test('les guides « Ouvrir une porte » existent dans les deux langues', () => {
  const racine = fileURLToPath(new URL('..', import.meta.url));
  const fr = readFileSync(join(racine, 'OUVRIR-UNE-PORTE.md'), 'utf8'), en = readFileSync(join(racine, 'OPEN-A-DOOR.md'), 'utf8');
  for (const [t, mots] of [[fr, ['Vérifier la signature, AVANT d\'installer', 'RELAIS_PORTE', 'declarer-noeud', 'La porte ne voit jamais', 'phrase de secours', 'verifier-porte.mjs']], [en, ['Check the signature, BEFORE installing', 'RELAIS_PORTE', 'declarer-noeud', 'The door never sees', 'recovery phrase', 'verifier-porte.mjs']]]) for (const m of mots) assert.ok(t.includes(m), m);
});
