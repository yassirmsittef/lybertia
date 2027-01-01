// Huitième audit (25 décembre 2026, LENTEURS-4, 5 et 7) : ce qui s'arrête en route ne passe plus pour entier. Une base vide faisait naître en
// silence un autre pays, d'essai ; une fondation coupée laissait un relais.db inachevé ; une copie coupée laissait les messages privés, pour
// toujours, dans un dossier caché ; et une version signée partait sans un fichier effacé, ou avec une modification jamais enregistrée.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copierPublique } from '../outils/copie-publique.mjs';
import { controlerAvant } from '../outils/publier-version.mjs';
import { refonder } from '../outils/refonder.mjs';
import { traduire } from '../src/messages.js';
import { creerRelais } from '../src/relais.js';
import { servirRelais } from '../src/serveur.js';
import { id } from './audit7-rejeu-banc.js';
import { SANS_GIT } from './git-banc.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url)), D = mkdtempSync(join(tmpdir(), 'coupe-')), PERSO = id(3);
test.after(() => rmSync(D, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
let n = 0;
const dossier = () => { const d = join(D, `d${n += 1}`); mkdirSync(d); return d; };
const fonder = (d) => refonder({ dossier: d, nom: 'Pays d’essai', createur: { personnelle: `${PERSO.publique}:${PERSO.cle}` } });
// Un serveur qui part alors qu'il devait refuser se ferme : l'essai échoue, au lieu d'attendre sans fin.
const refuse = (o) => servirRelais({ port: 0, exigerBase: true, gardeHorloge: false, ...o }).then((s) => s.fermer());
const actes = (f) => { const db = new DatabaseSync(f, { readOnly: true }); try { return db.prepare('SELECT count(*) AS n FROM journal_actes').get().n; } finally { db.close(); } };

test('LENTEURS-4 : le service refuse une base vide, ou sans aucun acte, sans rien créer ; RELAIS_CREER=1 reste possible', async () => {
  const vide = dossier(); writeFileSync(join(vide, 'relais.db'), '');
  const sansTable = dossier(); { const db = new DatabaseSync(join(sansTable, 'relais.db')); db.exec('CREATE TABLE autre (x)'); db.close(); }
  const sansActe = dossier(); creerRelais({ fichier: join(sansActe, 'relais.db'), demarrage: false }).fermer();
  assert.equal(actes(join(sansActe, 'relais.db')), 0);
  for (const d of [vide, sansTable, sansActe]) {
    await assert.rejects(refuse({ dossier: d }), (e) => {
      assert.match(e.message, /relais\.db est vide, ou inachevé : il n’a aucun acte.*Rien n’a été créé/);
      assert.match(traduire(e.message, 'en'), /relais\.db is empty, or unfinished: it has no act.*Nothing was created/); return true;
    });
    assert.ok(!existsSync(join(d, 'noeud.json')), 'aucune clé de machine n’est née');
  }
  assert.equal(readFileSync(join(vide, 'relais.db')).length, 0, 'la base vide n’a pas été touchée');
  // Une base abîmée n'est pas dite « vide » : c'est la raison de SQLite qui parle.
  const abime = dossier(); await fonder(abime); truncateSync(join(abime, 'relais.db'), 700_000);
  await assert.rejects(refuse({ dossier: abime }), (e) => !/est vide, ou inachevé/.test(e.message));
  // Un vrai Pays part ; et sans l'exigence (RELAIS_CREER=1, un essai), un Pays neuf naît dans une base vide.
  const vrai = dossier(); const f = await fonder(vrai);
  const s = await servirRelais({ port: 0, dossier: vrai, exigerBase: true, gardeHorloge: false }); try { assert.equal(s.relais.reseau(), f.reseau); } finally { await s.fermer(); }
  const neuf = await servirRelais({ port: 0, dossier: vide, gardeHorloge: false }); await neuf.fermer(); assert.ok(actes(join(vide, 'relais.db')) > 0);
});

test('LENTEURS-4 : une fondation coupée à n’importe quel moment ne laisse jamais un Pays inachevé, et la même commande recommence', async () => {
  const args = [join(RACINE, 'outils/refonder.mjs'), '--nom', 'Pays d’essai', '--personnelle', `${PERSO.publique}:${PERSO.cle}`], env = { ...process.env, PAYS_LANGUE: 'fr' };
  let coupees = 0;
  for (const attente of [0, 1, 3, 10, 30, 80, 160]) {
    const d = dossier();
    // On coupe net, un instant après le premier fichier écrit (le vrai cas : l'ordinateur s'éteint).
    await new Promise((ok) => {
      const p = spawn(process.execPath, [...args, '--dossier', d], { env, stdio: 'ignore' });
      const guet = setInterval(() => { if (!readdirSync(d).length) return; clearInterval(guet); setTimeout(() => p.kill('SIGKILL'), attente); }, 1);
      p.on('close', () => { clearInterval(guet); ok(); });
    });
    const base = join(d, 'relais.db');
    if (existsSync(base)) { assert.ok(actes(base) > 0, `${attente} ms : un relais.db sans acte`); assert.ok(existsSync(join(d, 'noeud.json'))); continue; }
    coupees += 1;
    const r = spawnSync(process.execPath, [...args, '--dossier', d], { env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${attente} ms : ${r.stderr}`); assert.match(r.stdout, /^Une fondation coupée en route était dans ce dossier : elle a été effacée/);
    assert.deepEqual(readdirSync(d).sort(), ['noeud.json', 'relais.db']); assert.ok(actes(base) > 0);
  }
  assert.ok(coupees >= 2, `${coupees} fondation(s) coupée(s) seulement`);
});

test('LENTEURS-4 : la fondation n’efface que son propre reste, et n’en laisse aucun quand elle échoue', async () => {
  // Coupée entre les deux derniers noms : noeud.json est posé, relais.db pas encore.
  const entre = dossier(); await fonder(entre); mkdirSync(join(entre, '.fondation-en-cours')); execFileSync('mv', [join(entre, 'relais.db'), join(entre, '.fondation-en-cours')]);
  assert.equal((await fonder(entre)).reprise, true); assert.deepEqual(readdirSync(entre).sort(), ['noeud.json', 'relais.db']);
  // Un fichier à soi, à côté ou dedans, un noeud.json seul, un lien : ce n'est pas un reste, rien n'est effacé.
  const aSoi = [['mes-notes.txt'], ['.fondation-en-cours/mes-notes.txt'], ['noeud.json'], ['noeud.json', '.fondation-en-cours/noeud.json']];
  for (const fichiers of aSoi) {
    const d = dossier(); mkdirSync(join(d, '.fondation-en-cours')); for (const f of fichiers) writeFileSync(join(d, f), 'à moi');
    await assert.rejects(fonder(d), /n’est pas vide/); for (const f of fichiers) assert.equal(readFileSync(join(d, f), 'utf8'), 'à moi');
  }
  const ailleurs = dossier(), lien = dossier(); writeFileSync(join(ailleurs, 'relais.db'), 'à moi'); symlinkSync(ailleurs, join(lien, '.fondation-en-cours'));
  await assert.rejects(fonder(lien), /n’est pas vide/); assert.equal(readFileSync(join(ailleurs, 'relais.db'), 'utf8'), 'à moi');
  // Un échec (ici, un réseau refusé) : le dossier reste vide.
  const rate = dossier();
  await assert.rejects(refonder({ dossier: rate, nom: 'x', createur: { personnelle: `${PERSO.publique}:${PERSO.cle}` }, horloge: () => { throw new Error('panne'); } }), /panne/); assert.deepEqual(readdirSync(rate), []);
});

test('LENTEURS-5 : une copie coupée n’en laisse rien, un vieux reste s’efface, et une copie incomplète le dit', () => {
  const d = dossier(), outils = join(d, 'outils'), source = join(d, 'source'), vers = join(d, 'mes copies é'); for (const x of [outils, source, vers]) mkdirSync(x);
  const faux = (nom, corps) => { const f = join(outils, nom); writeFileSync(f, `#!/bin/bash\n${corps}\n`); chmodSync(f, 0o755); };
  for (const b of ['relais', 'coffres', 'boite']) { const db = new DatabaseSync(join(source, `${b}-2030-02-01.db`)); db.exec("CREATE TABLE t (x); INSERT INTO t VALUES ('MESSAGE PRIVE'); CREATE TABLE journal_actes (id INTEGER PRIMARY KEY, le INTEGER NOT NULL); INSERT INTO journal_actes VALUES (7, 1)"); db.close(); }
  const S = JSON.stringify(source); faux('uname', 'echo Linux');
  const lancer = (o = {}) => { const r = spawnSync('/bin/bash', [join(RACINE, 'service/rapatrier-sauvegardes.sh'), 'moi@serveur', vers], { env: { ...process.env, PATH: `${outils}:${process.env.PATH}` }, encoding: 'utf8', ...o }); return { code: r.status, dit: r.stdout + r.stderr }; };
  const ici = () => readdirSync(vers).sort();
  // La connexion se coupe au milieu de l'archive ; le serveur ne répond pas ; une base arrive abîmée.
  faux('ssh', `cd ${S} && tar -cf - *.db | head -c 9000`); let r = lancer(); assert.notEqual(r.code, 0); assert.deepEqual(ici(), []);
  faux('ssh', 'exit 255'); r = lancer(); assert.notEqual(r.code, 0); assert.deepEqual(ici(), []);
  faux('ssh', `cd ${S} && head -c 5000 /dev/zero > ../boite-2030-02-01.db && tar -cf - relais-*.db coffres-*.db -C .. boite-2030-02-01.db`); r = lancer(); assert.notEqual(r.code, 0); assert.deepEqual(ici(), []);
  // Ctrl-C (le Terminal l'envoie à tous) pendant que les fichiers arrivent.
  faux('ssh', `cd ${S} && tar -cf - *.db; touch ../arrive; kill -INT $PPID; sleep 1`); r = lancer(); assert.notEqual(r.code, 0); assert.ok(existsSync(join(d, 'arrive'))); assert.deepEqual(ici(), []);
  // Une panne de courant n'a rien laissé finir : le reste est là au passage suivant. À côté, ce qui n'est pas à ce script.
  const autres = ['.en-cours-a-moi', '.en-cours-ABCDEFG', 'en-cours-ABCDEF', '.en-cours-FICHIE', '.en-cours-LIEN12'];
  mkdirSync(join(vers, '.en-cours-aB3dE9')); writeFileSync(join(vers, '.en-cours-aB3dE9', 'relais-2030-02-01.db'), 'MESSAGE PRIVE');
  for (const x of autres.slice(0, 3)) { mkdirSync(join(vers, x)); writeFileSync(join(vers, x, 'x'), 'à moi'); } writeFileSync(join(vers, autres[3]), 'à moi'); symlinkSync(source, join(vers, autres[4]));
  faux('ssh', 'exit 255'); r = lancer(); assert.match(r.dit, /Reste d'une copie coupée, effacé : \.en-cours-aB3dE9/); assert.deepEqual(ici(), [...autres].sort()); assert.equal(readdirSync(source).length, 3);
  // Deux bases sur trois : la copie est gardée, et dite incomplète.
  faux('ssh', `cd ${S} && tar -cf - relais-*.db boite-*.db`); r = lancer(); assert.equal(r.code, 1, r.dit); assert.match(r.dit, /INCOMPLÈTE/); assert.match(r.dit, /Il manque : coffres\./); assert.doesNotMatch(r.dit, /, et vérifiée :/);
  rmSync(join(vers, ici().find((x) => /^\d{4}-/.test(x))), { recursive: true });
  faux('ssh', `cd ${S} && tar -cf - *.db`); r = lancer(); assert.equal(r.code, 0, r.dit); assert.match(r.dit, /, et vérifiée :/); assert.doesNotMatch(r.dit, /INCOMPLÈTE|Il manque/); assert.ok(!ici().some((x) => /^\.en-cours-.{6}$/.test(x) && !autres.includes(x)));
});

test('LENTEURS-7 : ni une modification non enregistrée, ni un fichier effacé, ne partent dans une version signée ou une copie', { skip: SANS_GIT }, () => {
  const d = dossier(), git = (...a) => execFileSync('git', ['-C', d, '-c', 'core.fsmonitor=false', '-c', 'user.name=x', '-c', 'user.email=x@example.org', '-c', 'commit.gpgsign=false', ...a], { stdio: 'pipe' });
  const ecrire = (f, t) => { mkdirSync(join(d, f, '..'), { recursive: true }); writeFileSync(join(d, f), t); };
  for (const [f, t] of [['package.json', '{"version":"0.1.0"}'], ['src/a.js', '1\n'], ['src/été.js', '1\n'], ['protocole-identite/x.md', 'x\n'], ['prive/x.md', 'x\n'], ['LICENSE', 'x\n']]) ecrire(f, t);
  git('init', '-q'); git('add', '.'); git('commit', '-qm', 'x');
  const avant = () => controlerAvant({ source: d, version: '0.1.0', exclure: ['prive'] }), copier = () => { const v = join(D, `copie${n += 1}`); try { return copierPublique({ source: d, vers: v, exclure: ['prive'], courriel: 'public@example.org' }); } finally { assert.equal(existsSync(v), !copier.refuse, 'une copie refusée ne reste pas'); } };
  copier.refuse = false; avant(); copier();
  // Ce qui ne part jamais dans la copie peut changer (une autre personne y travaille) : protocole-identite, et ce qu'on a exclu.
  ecrire('protocole-identite/x.md', 'y\n'); rmSync(join(d, 'prive/x.md')); ecrire('protocole-identite/neuf.md', 'y\n'); avant(); copier();
  // Une modification en cours, puis dans l'index seulement ; un fichier neuf dans l'index.
  for (const etape of [() => ecrire('src/a.js', '2\n'), () => git('add', 'src/a.js')]) { etape(); assert.throws(avant, (e) => /1 changement\(s\).*src\/a\.js\. Enregistrez/.test(e.message) && /1 change\(s\).*git commit/.test(e.en)); }
  git('commit', '-qm', 'y'); avant(); ecrire('src/b.js', ''); assert.throws(avant, /Git ne suit pas encore 1 fichier\(s\).*src\/b\.js/); git('add', 'src/b.js'); assert.throws(avant, /src\/b\.js/); git('commit', '-qm', 'z'); avant();
  // Un fichier suivi effacé par mégarde : nommé, et rien n'est publié.
  rmSync(join(d, 'src/été.js')); assert.throws(avant, /src\/été\.js \(effacé\)/);
  copier.refuse = true; assert.throws(copier, (e) => /Git suit 1 fichier\(s\) absent\(s\) du dossier.*src\/été\.js.*git restore/.test(e.message) && /missing from the folder.*src\/été\.js/.test(e.en));
  mkdirSync(join(d, 'src/été.js')); assert.throws(copier, /src\/été\.js/, 'un dossier à la place du fichier');
  rmSync(join(d, 'src/été.js'), { recursive: true }); git('rm', '-q', '--cached', 'src/été.js'); git('commit', '-qm', 'retiré'); copier.refuse = false; avant(); copier();
});
