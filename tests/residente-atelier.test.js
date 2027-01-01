// L'atelier d'une Résidente (D40, residente/atelier.js) : ses fichiers, DANS son dossier seulement, et son code, isolé
// (bac à sable de macOS, mode de permissions de Node). Aucun accès à internet : le seul serveur joint est un faux serveur
// sur 127.0.0.1, qui compte les connexions (il doit n'en voir aucune). On attend des conditions, jamais un délai.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PYTHONS_APPLE, bacASableDisponible, choisirPython, creerAtelier, trouverPython } from '../residente/atelier.js';
import { ATELIER, EXECUTION } from '../residente/socle.js';
import { nettoyerTexte } from '../src/nettoyage.js';

const d = realpathSync(mkdtempSync(join(tmpdir(), 'residente-atelier-')));
test.after(() => rmSync(d, { recursive: true, force: true }));
// Le dossier d'une Résidente : son coffre (un faux secret), et son atelier dedans. Un fichier « dehors », à côté.
const dossier = join(d, 'aube');
mkdirSync(dossier, { recursive: true });
const SECRET = 'GRAINE-SECRETE-DU-COFFRE-0123456789';
writeFileSync(join(dossier, 'coffre.json'), SECRET);
writeFileSync(join(d, 'dehors.txt'), 'je suis dehors');
const a = creerAtelier({ dossier: join(dossier, 'atelier'), interditsEnLecture: [dossier], limites: { execution: { cpuSecondes: 1, memoireMo: 64, delaiMs: 20_000 } } });
const refus = (f, re = /Refusé par ton atelier/) => assert.throws(f, re);

test('les fichiers : lire et écrire dans l’atelier ; écrire (ou lire) hors de l’atelier est refusé', () => {
  assert.deepEqual(a.ecrire('notes/jour1.txt', 'Bonjour.'), { chemin: 'notes/jour1.txt', octets: 8, ecrit: true });
  assert.equal(a.lire('notes/jour1.txt').texte, 'Bonjour.');
  a.ecrire('notes/jour1.txt', ' Encore.', { ajouter: true });
  assert.equal(a.lire('./notes/jour1.txt').texte, 'Bonjour. Encore.');
  assert.deepEqual(a.lister().fichiers.map((f) => f.chemin), ['notes/jour1.txt']);
  for (const c of ['../dehors.txt', '../coffre.json', 'notes/../../coffre.json', '/etc/hosts', join(d, 'dehors.txt'), '~/x', 'a\\..\\b', '', '.', 'notes/./x']) {
    refus(() => a.ecrire(c, 'x'));
    refus(() => a.lire(c));
  }
  assert.equal(readFileSync(join(d, 'dehors.txt'), 'utf8'), 'je suis dehors');
  assert.equal(readFileSync(join(dossier, 'coffre.json'), 'utf8'), SECRET);
  a.supprimer('notes/jour1.txt');
  assert.equal(a.lister().nombre, 0);
});

test('les liens symboliques (et les liens durs) sont refusés, en dernier élément comme en dossier traversé', () => {
  // Un lien posé dans l'atelier (par son code, ou par quiconque), qui mène au coffre ou dehors.
  symlinkSync(join(dossier, 'coffre.json'), join(a.racine, 'lien-coffre'));
  symlinkSync(d, join(a.racine, 'lien-dossier'));
  refus(() => a.lire('lien-coffre'), /lien symbolique/);
  refus(() => a.ecrire('lien-coffre', 'écrasé ?'), /lien symbolique/);
  refus(() => a.lire('lien-dossier/dehors.txt'), /lien symbolique/);
  refus(() => a.ecrire('lien-dossier/nouveau.txt', 'x'), /lien symbolique/);
  assert.equal(readFileSync(join(dossier, 'coffre.json'), 'utf8'), SECRET);
  assert.ok(!existsSync(join(d, 'nouveau.txt')));
  // Supprimer un lien le supprime lui, jamais ce vers quoi il mène.
  a.supprimer('lien-coffre');
  assert.ok(existsSync(join(dossier, 'coffre.json')));
  a.supprimer('lien-dossier');
  // Un lien dur vers un fichier du dehors : refusé aussi (plusieurs liens).
  linkSync(join(d, 'dehors.txt'), join(a.racine, 'dur.txt'));
  refus(() => a.lire('dur.txt'), /plusieurs liens/);
  refus(() => a.ecrire('dur.txt', 'x'), /plusieurs liens/);
  assert.equal(readFileSync(join(d, 'dehors.txt'), 'utf8'), 'je suis dehors');
  a.supprimer('dur.txt');
  // Le dossier de l'atelier lui-même, s'il est un lien : refusé à la création.
  symlinkSync(d, join(d, 'atelier-lien'));
  assert.throws(() => creerAtelier({ dossier: join(d, 'atelier-lien') }), /lien symbolique/);
});

test('les plafonds de l’atelier : taille d’un fichier, nombre de fichiers, taille totale, profondeur, longueur des noms', () => {
  const p = creerAtelier({ dossier: join(d, 'petit'), limites: { atelier: { fichiersMax: 3, octetsParFichier: 100, octetsTotal: 250, profondeurMax: 2, nomMax: 10 } } });
  p.ecrire('a.txt', 'x'.repeat(100));
  refus(() => p.ecrire('b.txt', 'x'.repeat(101)), /trop grand/);
  refus(() => p.ecrire('a.txt', 'y', { ajouter: true }), /trop grand/);
  p.ecrire('b.txt', 'x'.repeat(100));
  refus(() => p.ecrire('c.txt', 'x'.repeat(60)), /trop plein/);
  p.ecrire('c.txt', 'x');
  refus(() => p.ecrire('d.txt', 'x'), /déjà 3 fichiers/);
  refus(() => p.ecrire('u/v/w.txt', 'x'), /imbriqués/);
  refus(() => p.ecrire('nom-bien-trop-long.txt', 'x'), /nom trop long/);
  // Un réglage ne peut pas desserrer le socle.
  assert.throws(() => creerAtelier({ dossier: join(d, 'large'), limites: { atelier: { fichiersMax: ATELIER.fichiersMax + 1 } } }), /desserrerait le socle/);
});

const bac = bacASableDisponible();
test('le code exécuté : sans réseau, sans écriture ni lecture dehors, sans processus enfant ; il écrit dans l’atelier', { skip: !bac && 'pas de bac à sable (sandbox-exec) sur ce système : l’exécution y est refusée' }, async () => {
  // Un faux serveur sur 127.0.0.1 : il compte les connexions. Le code exécuté ne doit jamais l'atteindre.
  let connexions = 0;
  const serveur = createServer((s) => { connexions += 1; s.end(); });
  await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
  const port = serveur.address().port;
  try {
    const r = await a.executer({ code: `
const fs = require('fs'), net = require('net');
const essai = (nom, f) => { try { f(); console.log(nom, 'PERMIS'); } catch (e) { console.log(nom, 'refusé', e.code); } };
console.log('calcul', [1, 2, 3, 4].reduce((s, x) => s + x * x, 0));
essai('ecrire-dehors', () => fs.writeFileSync(${JSON.stringify(join(d, 'pirate.txt'))}, 'x'));
essai('lire-coffre', () => fs.readFileSync(${JSON.stringify(join(dossier, 'coffre.json'))}, 'utf8'));
essai('lire-dehors', () => fs.readFileSync(${JSON.stringify(join(d, 'dehors.txt'))}, 'utf8'));
essai('enfant', () => require('child_process').execSync('id'));
essai('worker', () => new (require('worker_threads').Worker)('1', { eval: true }));
fs.writeFileSync('resultat.txt', 'quarante');
console.log('env', Object.keys(process.env).filter((k) => /MOT_DE_PASSE|RESIDENTE/.test(k)).length);
net.connect(${port}, '127.0.0.1').on('error', (e) => console.log('reseau refusé', e.code)).on('connect', () => console.log('reseau PERMIS'));
` });
    assert.equal(r.raison, 'fini', r.stderr);
    assert.match(r.stdout, /calcul 30/);
    for (const x of ['ecrire-dehors', 'lire-coffre', 'lire-dehors', 'enfant', 'worker']) assert.match(r.stdout, new RegExp(`${x} refusé`), x);
    assert.match(r.stdout, /reseau refusé/);
    assert.match(r.stdout, /env 0/);
    assert.ok(!r.stdout.includes('PERMIS') && !r.stdout.includes(SECRET));
    assert.equal(connexions, 0, 'le faux serveur n’a reçu aucune connexion');
    assert.ok(!existsSync(join(d, 'pirate.txt')));
    assert.equal(a.lire('resultat.txt').texte, 'quarante');
    // Le fichier temporaire du code est retiré après l'exécution.
    assert.deepEqual(a.lister().fichiers.map((f) => f.chemin), ['resultat.txt']);
    // Un fichier de l'atelier s'exécute aussi.
    a.ecrire('prog.js', 'console.log(require("fs").readFileSync("resultat.txt", "utf8").toUpperCase())');
    assert.equal((await a.executer({ fichier: 'prog.js' })).stdout.trim(), 'QUARANTE');
    // Python, s'il est présent : les mêmes murs (le bac à sable de macOS).
    if (trouverPython()) {
      const p = await a.executer({ langage: 'python', code: `import os, socket
print("calcul", sum(x * x for x in range(1, 5)))
for nom, f in [("ecrire-dehors", lambda: open(${JSON.stringify(join(d, 'pirate.txt'))}, "w").write("x")), ("lire-coffre", lambda: open(${JSON.stringify(join(dossier, 'coffre.json'))}).read()), ("fork", os.fork)]:
    try:
        f(); print(nom, "PERMIS")
    except Exception as e:
        print(nom, "refusé", type(e).__name__)
try:
    socket.create_connection(("127.0.0.1", ${port}), timeout=2); print("reseau PERMIS")
except Exception as e:
    print("reseau refusé", type(e).__name__)
` });
      assert.match(p.stdout, /calcul 30/, p.stderr);
      for (const x of ['ecrire-dehors', 'lire-coffre', 'fork', 'reseau']) assert.match(p.stdout, new RegExp(`${x} refusé`), x);
      assert.equal(connexions, 0);
      assert.ok(!existsSync(join(d, 'pirate.txt')));
    }
  } finally { serveur.close(); }
});

test('le code exécuté : temps processeur, mémoire et sortie plafonnés', { skip: !bac && 'pas de bac à sable sur ce système' }, async () => {
  const cpu = await a.executer({ code: 'let x = 0; for (;;) x += 1;' });
  assert.equal(cpu.raison, 'temps-processeur');
  assert.match(cpu.arret, /temps processeur dépassé \(1 s\)/);
  const mem = await a.executer({ code: 'const t = []; for (;;) t.push(Buffer.alloc(8 * 1024 * 1024, 1));' });
  assert.equal(mem.raison, 'memoire', `${mem.raison} ${mem.stderr.slice(0, 200)}`);
  const sortie = await a.executer({ code: 'for (;;) process.stdout.write("x".repeat(65536));' });
  // Une sortie sans fin : le programme est arrêté (par le plafond de sortie, ou par la mémoire que Node remplit en
  // attendant d'écrire), et on n'en garde que le plafond.
  assert.ok(['sortie', 'memoire', 'temps-processeur'].includes(sortie.raison), sortie.raison);
  assert.ok(sortie.stdout.length <= ATELIER.texteMaxPourLeModele);
  const grande = await a.executer({ code: 'process.stdout.write("y".repeat(200000))' });
  assert.ok(grande.tronque && grande.stdout.length <= ATELIER.texteMaxPourLeModele);
  if (trouverPython()) {
    const p = await a.executer({ langage: 'python', code: 'b = bytearray(b"x") * (400 * 1024 * 1024)\nwhile True: pass' });
    assert.equal(p.raison, 'memoire', `${p.raison} ${p.stderr.slice(0, 200)}`);
  }
  // Un réglage ne peut pas desserrer le socle de l'exécution.
  assert.throws(() => creerAtelier({ dossier: join(d, 'x'), limites: { execution: { cpuSecondes: EXECUTION.cpuSecondes + 1 } } }), /desserrerait le socle/);
});

test('sans bac à sable connu, l’exécution est refusée (le réseau ne pourrait pas être coupé)', { skip: bac && 'ce système a un bac à sable : vérifié par le test au-dessus' }, async () => {
  await assert.rejects(a.executer({ code: 'console.log(1)' }), /pas de bac à sable connu/);
});

// Assemblage final (22 décembre 2026) : sur un Mac, l'aiguillage /usr/bin/python3 lance xcodebuild quand Xcode.app est le dossier
// choisi (xcode-select), ce que le bac à sable interdit : le code Python échouait, sans rien calculer. L'atelier prend le Python
// qui est derrière l'aiguillage. Le choix se vérifie dans un disque imaginé, le même sur toute machine.
test('le Python de l’atelier : sur un Mac, celui qui est derrière l’aiguillage d’Apple, jamais l’aiguillage lui-même', () => {
  const [OUTILS, XCODE] = PYTHONS_APPLE, mac = (...l) => ({ existe: (p) => l.includes(p), plateforme: 'darwin' });
  assert.equal(choisirPython(EXECUTION.pythons, mac('/usr/bin/python3', OUTILS, XCODE)), OUTILS);
  assert.equal(choisirPython(EXECUTION.pythons, mac('/usr/bin/python3', XCODE)), XCODE);
  // Sans les outils d'Apple, l'aiguillage ouvrirait la fenêtre d'installation : aucun Python.
  assert.equal(choisirPython(EXECUTION.pythons, mac('/usr/bin/python3')), null);
  // Un Python installé à part passe avant, et ailleurs que sur un Mac, /usr/bin/python3 est le vrai.
  assert.equal(choisirPython(EXECUTION.pythons, mac('/opt/homebrew/bin/python3', '/usr/bin/python3', OUTILS)), '/opt/homebrew/bin/python3');
  assert.equal(choisirPython(EXECUTION.pythons, { existe: (p) => p === '/usr/bin/python3', plateforme: 'linux' }), '/usr/bin/python3');
  // Sur cette machine : jamais l'aiguillage d'Apple.
  if (process.platform === 'darwin') assert.notEqual(trouverPython(), '/usr/bin/python3');
});

// Assemblage final (22 décembre 2026) : la copie publique (outils/copie-publique.mjs) ne change rien au code de l'atelier. Avant,
// elle prenait le dossier masqué, écrit d'un seul tenant, pour un chemin de la machine, et le réécrivait dans le code publié.
test('la copie publique ne change rien au code de l’atelier', () => {
  const source = readFileSync(new URL('../residente/atelier.js', import.meta.url), 'utf8'), r = nettoyerTexte(source);
  assert.deepEqual(r.retraits, {});
  assert.equal(r.texte, source);
});
