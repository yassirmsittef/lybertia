// Huitième audit (25 décembre 2026, LENTEURS-8 à 13) : les outils du créateur ne devinent plus. L'installateur refuse ce que le vérificateur dit
// de ne pas installer ; une valeur oubliée arrête tout ; la dernière version ne recule pas par mégarde ; une publication coupée se relance ;
// le vérificateur prend une version à la fois ; la répétition arrêtée n'en laisse aucun serveur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerCles } from '../src/client.js';
import { comparerPortes } from '../src/porte.js';
import { traduire } from '../src/messages.js';
import { lireIdentite } from '../src/signataire.js';
import { DERNIERE, fichiersDe, signerDerniere, signerVersion } from '../src/version.js';
import { publierVersion, renouvelerDerniere } from '../outils/publier-version.mjs';
import { id } from './audit7-rejeu-banc.js';
import { SANS_GIT } from './git-banc.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url)), D = mkdtempSync(join(tmpdir(), 'outils-'));
test.after(() => rmSync(D, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const CREATEUR = id(3), CLE = `${CREATEUR.publique}:${CREATEUR.cle}`, VERIFICATEUR = readFileSync(join(RACINE, 'outils/verifier-version.mjs'));
let n = 0;
const dossier = () => { const d = join(D, `d${n += 1}`); mkdirSync(d); return d; };
const outil = (nom, args, { langue = 'fr', cwd = RACINE, env = {} } = {}) => { const r = spawnSync(process.execPath, [join(RACINE, 'outils', nom), ...args], { cwd, encoding: 'utf8', env: { ...process.env, PAYS_LANGUE: langue, ...env } }); return { code: r.status, dit: r.stdout + r.stderr }; };
// Un petit dépôt git jetable, avec ce que la copie publique demande.
function depot() {
  const d = dossier(), git = (...a) => execFileSync('git', ['-C', d, '-c', 'core.fsmonitor=false', '-c', 'user.name=x', '-c', 'user.email=x@example.org', '-c', 'commit.gpgsign=false', ...a], { stdio: 'pipe' });
  mkdirSync(join(d, 'src')); writeFileSync(join(d, 'src', 'a.js'), '1\n'); writeFileSync(join(d, 'package.json'), '{"version":"0.2.0"}'); git('init', '-q'); git('add', '.'); git('commit', '-qm', 'x'); return d;
}
const publier = (source, vers, version, o = {}) => publierVersion({ source, vers, identite: CREATEUR, version, reseau: false, courriel: 'public@example.org', ...o });
const lue = (d) => JSON.parse(readFileSync(join(d, DERNIERE), 'utf8')).version;
// Une version signée, telle qu'elle est servie, dans un dossier.
function poser(d, version, { contenu = version, derniere = true } = {}) {
  const f = fichiersDe(version), s = dossier(); mkdirSync(join(s, `lybertia-${version}`, 'src'), { recursive: true }); writeFileSync(join(s, `lybertia-${version}`, 'src', 'serveur.js'), `// ${contenu}\n`);
  execFileSync('tar', ['-czf', join(d, f.archive), '-C', s, `lybertia-${version}`], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
  const signee = signerVersion(CREATEUR, { version, archive: readFileSync(join(d, f.archive)), verificateur: VERIFICATEUR });
  writeFileSync(join(d, f.declaration), JSON.stringify(signee)); if (derniere) writeFileSync(join(d, DERNIERE), JSON.stringify(signerDerniere(CREATEUR, { version, archive: signee.archive }))); return signee;
}

test('LENTEURS-8 : l’installateur refuse une version remplacée, sauf --ancienne, et ne laisse aucun dossier provisoire', () => {
  // Un faux Debian : les dossiers de root du script mènent ici, et les commandes d'administration sont des leurres.
  const d = dossier(), bin = join(d, 'bin'), local = join(d, 'usr/local'); mkdirSync(bin); mkdirSync(join(local, 'bin'), { recursive: true });
  const leurre = (nom, corps = '') => { const f = join(bin, nom); writeFileSync(f, `#!/bin/bash\n${corps}\n`); chmodSync(f, 0o755); };
  leurre('id', 'echo 0'); leurre('uname', 'echo Linux'); leurre('chown'); leurre('systemctl', 'exit 1'); leurre('sha512sum', 'exec shasum -a 512 "$@"');
  symlinkSync(process.execPath, join(local, 'bin/node')); writeFileSync(join(d, 'os-release'), 'ID=debian\nVERSION_ID="13"\n');
  const script = join(d, 'installer-serveur.sh'); writeFileSync(join(d, 'verifier-version.mjs'), VERIFICATEUR);
  writeFileSync(script, readFileSync(join(RACINE, 'service/installer-serveur.sh'), 'utf8').replaceAll('/usr/local', local).replaceAll('/etc/os-release', join(d, 'os-release')));
  const installer = (...a) => { const r = spawnSync('/bin/bash', [script, 'code', ...a], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PAYS_LANGUE: 'fr' } }); return { code: r.status, dit: r.stdout + r.stderr }; };
  const ici = () => readdirSync(local).filter((x) => x !== 'bin').sort(), provisoires = () => ici().filter((x) => x.startsWith('.'));
  const vieille = dossier(), deux = dossier(); poser(vieille, '0.1.0'); poser(deux, '0.2.0'); cpSync(join(deux, DERNIERE), join(vieille, DERNIERE));
  let r = installer(vieille, CLE); assert.equal(r.code, 1, r.dit); assert.match(r.dit, /la version 0\.1\.0 est remplacée.*rien n'est installé.*--ancienne/); assert.deepEqual(ici(), []);
  for (const faux of [['--anciennes'], ['--ancienne', 'x']]) { r = installer(vieille, CLE, ...faux); assert.equal(r.code, 1); assert.match(r.dit, /usage : code/); }
  r = installer(vieille, CLE, '--ancienne'); assert.equal(r.code, 0, r.dit); assert.match(r.dit, /installée quand même : --ancienne/); assert.match(r.dit, /Version 0\.1\.0 installée/); assert.deepEqual(provisoires(), []);
  // --ancienne n'excuse rien d'autre : une archive modifiée reste refusée.
  const abimee = dossier(); cpSync(vieille, abimee, { recursive: true }); writeFileSync(join(abimee, fichiersDe('0.1.0').archive), 'autre'); r = installer(abimee, CLE, '--ancienne'); assert.equal(r.code, 1); assert.match(r.dit, /version non vérifiée : rien n'est installé/);
  // La dernière s'installe sans rien demander ; une préversion du même numéro, à côté, ne passe pas devant.
  poser(deux, '0.2.0-essai', { derniere: false }); r = installer(deux, CLE); assert.equal(r.code, 0, r.dit); assert.match(r.dit, /Version 0\.2\.0 installée/);
  // Coupé pendant le tar : par un signal, rien ne reste ; net (kill -9), le reste s'efface au passage suivant, et rien d'autre.
  const trois = dossier(); poser(trois, '0.3.0');
  leurre('tar', '/usr/bin/tar "$@"; kill -TERM $PPID; sleep 0.2'); r = installer(trois, CLE); assert.notEqual(r.code, 0); assert.deepEqual(provisoires(), []); assert.ok(!existsSync(join(local, 'lybertia-0.3.0')));
  leurre('tar', '/usr/bin/tar "$@"; kill -9 $PPID'); r = installer(trois, CLE); assert.notEqual(r.code, 0); assert.equal(provisoires().length, 1); rmSync(join(bin, 'tar'));
  mkdirSync(join(local, '.lybertia-a-moi')); symlinkSync(vieille, join(local, '.lybertia-LIEN12'));
  r = installer(trois, CLE); assert.equal(r.code, 0, r.dit); assert.match(r.dit, /Reste d'une installation coupée, effacé/); assert.deepEqual(provisoires(), ['.lybertia-LIEN12', '.lybertia-a-moi']); assert.ok(readdirSync(vieille).length > 2);
});

test('LENTEURS-9 : une valeur oubliée, une option inconnue ou un mot en trop arrêtent l’outil avant qu’il écrive', () => {
  const d = dossier(), bon = ['--dossier', join(d, 'pays'), '--nom', 'Essai', '--personnelle', CLE];
  const refus = [
    [['--dossier', join(d, 'pays'), '--nom', '--personnelle', CLE], /--nom attend une valeur/, /--nom needs a value/], [['--dossier', '--nom', 'Essai', '--personnelle', CLE], /--dossier attend une valeur/, /--dossier needs a value/],
    [bon.slice(0, 5), /--personnelle attend une valeur/, /--personnelle needs a value/], [[...bon, '--permis-ouverts'], /Option inconnue : --permis-ouverts/, /Unknown option: --permis-ouverts/],
    [['--dossier', join(d, 'pays'), '--nom', 'Le', 'Pays', '--personnelle', CLE], /Un mot en trop : « Pays »/, /One word too many: “Pays”/], [[...bon, '--nom', 'Autre'], /--nom est donné deux fois/, /--nom is given twice/],
  ];
  for (const [args, fr, en] of refus) for (const [langue, dit] of [['fr', fr], ['en', en]]) { const r = outil('refonder.mjs', args, { cwd: d, langue }); assert.equal(r.code, 1, r.dit); assert.match(r.dit, dit); assert.deepEqual(readdirSync(d), []); }
  assert.match(outil('refonder.mjs', [...bon, '--fonds', 'x'], { cwd: d }).dit, /D31/);
  // Une vraie clé peut commencer par « -- » (une sur quatre mille) : elle n'est pas prise pour une option.
  const rare = `--${'A'.repeat(41)}:${'B'.repeat(86)}`; assert.doesNotMatch(outil('refonder.mjs', ['--dossier', join(D, 'rare'), '--nom', 'x', '--personnelle', rare], { cwd: d }).dit, /attend une valeur/);
  const v = join(d, 'v');
  for (const [nom, args, dit] of [['publier-version.mjs', ['--cles', 'x', '--vers', v, '--version'], /--version attend une valeur/], ['publier-version.mjs', ['--cles', '--vers', v], /--cles attend une valeur/], ['publier-version.mjs', ['--cles', 'x', '--vers', v, '--derniere'], /--derniere attend une valeur/],
    ['publier-version.mjs', ['--cles', 'x', '--vers', v, '--licence', ''], /elle est vide/], ['copie-publique.mjs', ['--vers', '--auteur', 'x'], /--vers attend une valeur/], ['createur.mjs', ['declarer', '--cles', 'x', '--titre', '--texte', 'y', '--numero', '1'], /./]]) {
    const r = outil(nom, args, { cwd: d }); assert.equal(r.code, 1, r.dit); assert.match(r.dit, dit); assert.ok(!existsSync(v));
  }
  const cles = join(d, 'cles.json'); creerCles(cles); assert.match(outil('createur.mjs', ['declarer', '--cles', cles, '--titre', '--texte', 'y', '--numero', '1'], { cwd: d }).dit, /--titre attend une valeur/);
});

test('LENTEURS-10 : la dernière version ne recule pas par une faute de numéro ; --forcer le permet', { skip: SANS_GIT }, async () => {
  const d = depot(), v = dossier(), le = Date.now(); await publier(d, v, '0.1.0', { le: le - 2000 }); await publier(d, v, '0.10.0', { le: le - 1000 }); assert.equal(lue(v), '0.10.0');
  const refuse = (f) => assert.throws(f, (e) => /La dernière version signée ici est la 0\.10\.0, plus haute que la 0\.1\.0.*Rien n’est signé.*--forcer/.test(e.message) && /The latest release signed here is 0\.10\.0, higher than 0\.1\.0.*--forcer/.test(e.en));
  refuse(() => renouvelerDerniere({ vers: v, identite: CREATEUR, version: '0.1.0' })); assert.equal(lue(v), '0.10.0');
  assert.equal(renouvelerDerniere({ vers: v, identite: CREATEUR, version: '0.10.0' }).version, '0.10.0');
  // Sans le fichier « dernière version », ou avec celui d'un autre, ce sont les déclarations signées ici qui parlent.
  for (const reste of [null, signerDerniere(id(5), { version: '0.1.0', archive: { fichier: 'lybertia-0.1.0.tar.gz', taille: 1, sha512: 'a'.repeat(128) } })]) { rmSync(join(v, DERNIERE), { force: true }); if (reste) writeFileSync(join(v, DERNIERE), JSON.stringify(reste)); refuse(() => renouvelerDerniere({ vers: v, identite: CREATEUR, version: '0.1.0' })); }
  // Publier un numéro plus bas la ferait reculer aussi.
  await assert.rejects(publier(d, v, '0.2.0'), /plus haute que la 0\.2\.0/); assert.ok(!existsSync(join(v, fichiersDe('0.2.0').declaration)));
  renouvelerDerniere({ vers: v, identite: CREATEUR, version: '0.1.0', forcer: true }); assert.equal(lue(v), '0.1.0');
  // La ligne de commande le dit, code 1.
  const cles = join(D, 'cles-10.json'); creerCles(cles); const i = lireIdentite(JSON.parse(readFileSync(cles, 'utf8'))), w = dossier(); await publier(d, w, '0.1.0', { identite: i }); await publier(d, w, '0.2.0', { identite: i });
  const r = outil('publier-version.mjs', ['--cles', cles, '--vers', w, '--derniere', '0.1.0']); assert.equal(r.code, 1, r.dit); assert.match(r.dit, /plus haute que la 0\.1\.0/); assert.equal(lue(w), '0.2.0');
  assert.equal(outil('publier-version.mjs', ['--cles', cles, '--vers', w, '--derniere', '0.1.0', '--forcer']).code, 0); assert.equal(lue(w), '0.1.0');
});

test('LENTEURS-11 : une publication coupée n’a rien publié ; la même commande recommence, et n’efface que son propre reste', { skip: SANS_GIT }, async () => {
  const d = depot(), v = dossier(), f = fichiersDe('0.2.0');
  const programme = `import { publierVersion } from ${JSON.stringify(new URL('../outils/publier-version.mjs', import.meta.url).href)}; import { id } from ${JSON.stringify(new URL('./audit7-rejeu-banc.js', import.meta.url).href)};
    import fs from 'node:fs'; import { dirname } from 'node:path'; import { syncBuiltinESMExports } from 'node:module';
    let n = 0; const pose = (f) => { if (dirname(String(f)) === process.argv[2] && (n += 1) === Number(process.argv[1])) process.kill(process.pid, 'SIGKILL'); };
    for (const [nom, k] of [['renameSync', 1], ['writeFileSync', 0]]) { const vrai = fs[nom]; fs[nom] = (...a) => { pose(a[k]); return vrai(...a); }; } syncBuiltinESMExports();
    await publierVersion({ source: ${JSON.stringify(d)}, vers: process.argv[2], identite: id(3), version: '0.2.0', reseau: false, courriel: 'public@example.org' });`;
  // Coupée net juste avant chaque nom posé, du premier au dernier (la déclaration signée).
  for (const coup of [2, 1, 6, 10]) {
    const w = dossier(), p = spawnSync(process.execPath, ['--input-type=module', '-e', programme, String(coup), w], { encoding: 'utf8' }); assert.equal(p.signal, 'SIGKILL', p.stderr);
    assert.ok(!existsSync(join(w, f.declaration)), 'sans sa déclaration signée, rien n’est publié'); writeFileSync(join(w, 'mes-notes.txt'), 'à moi');
    const r = await publier(d, w, '0.2.0'); assert.equal(r.reprise, true); assert.equal(readdirSync(w).filter((x) => x.startsWith('.')).length, 0);
    assert.equal(outil('verifier-version.mjs', [join(w, f.declaration), join(w, f.archive), '--createur', CLE]).code, 0); assert.equal(readFileSync(join(w, 'mes-notes.txt'), 'utf8'), 'à moi');
  }
  assert.equal((await publier(d, v, '0.2.0')).reprise, false); await assert.rejects(publier(d, v, '0.2.0'), /existe déjà : une version publiée ne se change plus/);
  // L'archive seule (l'ancien outil, ou un fichier déplacé) : rien n'est effacé, et le message dit la vérité.
  rmSync(join(v, f.declaration)); await assert.rejects(publier(d, v, '0.2.0'), (e) => /sans la déclaration signée.*n’est pas publiée dans ce dossier\. Effacez/.test(e.message) && !/ne se change plus/.test(e.message) && /is not published in this folder/.test(e.en)); assert.ok(existsSync(join(v, f.archive)));
  // Un dossier de ce nom qui n'est pas le nôtre ; une erreur en route (un fichier de licence faux) : rien d'effacé, rien de laissé.
  const autre = dossier(); mkdirSync(join(autre, '.version-en-cours-0.2.0')); writeFileSync(join(autre, '.version-en-cours-0.2.0', 'x'), 'à moi'); await assert.rejects(publier(d, autre, '0.2.0'), /ne vient pas de cet outil/); assert.ok(existsSync(join(autre, '.version-en-cours-0.2.0', 'x')));
  const rate = dossier(); await assert.rejects(publier(d, rate, '0.2.0', { exclure: ['package.json', 'src'], courriel: 'sans-arobase' })); assert.deepEqual(readdirSync(rate), []);
});

test('LENTEURS-12 : le vérificateur, et celui du guichet, prennent une version à la fois, et n’ignorent aucun mot', () => {
  const d = dossier(), a = fichiersDe('0.1.0'), b = fichiersDe('0.2.0'); poser(d, '0.1.0'); poser(d, '0.2.0'); writeFileSync(join(d, b.archive), 'abîmée exprès');
  const verifier = (args, langue = 'fr') => outil('verifier-version.mjs', args, { cwd: d, langue }), CR = ['--createur', CLE];
  for (const args of [[a.declaration, b.declaration, a.archive, b.archive], [a.declaration, a.archive, b.archive], [a.declaration, b.declaration, a.archive]]) {
    let r = verifier([...args, ...CR]); assert.equal(r.code, 1, r.dit); assert.match(r.dit, /une version à la fois.*aucune n’est vérifiée/); assert.doesNotMatch(r.dit, /Authenti/); assert.match(r.dit.trimEnd(), /✗ REFUSÉE[^\n]*$/);
    r = verifier([...args, ...CR], 'en'); assert.equal(r.code, 1); assert.match(r.dit, /one release at a time.*none is checked/);
    assert.match(outil('verifier-guichet.mjs', ['http://127.0.0.1:1', ...args, ...CR], { cwd: d }).dit, /une version à la fois/);
  }
  const bons = [a.declaration, a.archive, ...CR];
  for (const [args, dit] of [[[...bons, 'autre\u001b[2J.zip'], /un mot que ce vérificateur ne connaît pas \(« autre\\u\{1b\}\[2J\.zip »\)/], [[...bons, '--derniere'], /--derniere attend une valeur/], [[...bons, ...CR], /--createur attend une valeur, et une seule/], [[...bons, '--derniere', 'absente.json'], /elle n’existe pas/]]) { const r = verifier(args); assert.equal(r.code, 1, r.dit); assert.match(r.dit, dit); assert.doesNotMatch(r.dit, /Authenti|\u001b/); }
  assert.match(outil('verifier-guichet.mjs', ['http://127.0.0.1:1', 'http://127.0.0.1:2', ...bons], { cwd: d }).dit, /une porte à la fois/);
  assert.equal(verifier(bons).code, 2, 'seule, elle est authentique, et remplacée'); rmSync(join(d, DERNIERE)); assert.equal(verifier(bons).code, 0);
});

test('LENTEURS-13 : la répétition arrêtée arrête ses propres serveurs, eux seuls, et efface son dossier', async () => {
  const vit = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }, attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
  for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]]) {
    const temporaire = dossier(), voisin = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', 'src/serveur.js'], { stdio: 'ignore' });
    const p = spawn(process.execPath, [join(RACINE, 'outils/repetition.mjs')], { cwd: RACINE, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, TMPDIR: temporaire } }), fin = new Promise((ok) => p.once('exit', (c, s) => ok(c ?? s)));
    let dit = '', enfants = []; p.stdout.on('data', (x) => { dit += x; }); p.stderr.on('data', (x) => { dit += x; });
    try {
      // Au moins deux serveurs en marche (la source et un miroir), comme dans l'audit.
      for (let i = 0; i < 900 && p.exitCode === null; i += 1) { enfants = execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' }).split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter((m) => m && Number(m[2]) === p.pid && /src\/serveur\.js/.test(m[3])).map((m) => Number(m[1])); if (enfants.length >= 2) break; await attendre(100); }
      assert.ok(enfants.length >= 2, dit);
      p.kill(signal); assert.equal(await fin, code, dit); assert.deepEqual(enfants.filter(vit), [], 'aucun serveur ne reste'); assert.deepEqual(readdirSync(temporaire).filter((x) => x.startsWith('lybertia-repetition')), []); assert.match(dit, /Répétition arrêtée/);
      assert.ok(vit(voisin.pid), 'un serveur qui n’est pas à elle continue');
    } finally { for (const x of enfants) if (vit(x)) process.kill(x, 'SIGKILL'); p.kill('SIGKILL'); voisin.kill('SIGKILL'); }
  }
});

test('verifier-porte : une porte qui répond n’importe quoi est dite menteuse, et n’arrête pas la vérification des autres', async () => {
  const S = 'http://source.example', acte = { id: 1, empreinte: 'e1' }, bon = { acte: 1, racine: 'r1', empreinteJournal: 'e1' };
  const folles = [{ acte: { toString: 1 } }, null, 'x', [], { acte: '1', racine: 'r1' }, { acte: 1.5, racine: 'r1' }, { acte: 1e17, racine: 'r1' }, { acte: -1, racine: 'r1' }, { acte: 1, racine: { a: 1 } }];
  const dit = new Map([[S, bon], ...folles.map((x, i) => [`http://folle${i}.example`, x]), ['http://bonne.example', bon]]);
  const lire = async (u) => { const x = new URL(u); return new Response(JSON.stringify(x.pathname === '/pays/empreinte' ? dit.get(x.origin) : { actes: [acte] })); };
  const { portes } = await comparerPortes({ source: S, portes: [...dit.keys()].slice(1), lire });
  assert.deepEqual(portes.map((p) => p.verdict), [...folles.map(() => 'menteuse'), 'd’accord']);
  assert.notEqual(traduire(portes[0].raisons[0], 'en'), portes[0].raisons[0]);
  await assert.rejects(comparerPortes({ source: 'http://folle0.example', portes: [], lire }), /ne répond pas comme un pays/);
});
