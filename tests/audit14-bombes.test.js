// Huitième audit (24 décembre 2026), premier point : aucun nom envoyé de l'extérieur n'arrête le Pays ni ses miroirs.
//   1. « constructor », « toString » ou « __proto__ » existent dans tout objet de JavaScript. Une loi foncière votée sous ce nom
//      arrêtait chaque ménage, donc chaque redémarrage ; un contenu joint sous ce nom passait à la source, et plus aucun miroir, aucune
//      porte, aucun témoin ne rejouait le journal ensuite.
//   2. Une erreur du logiciel ou de ses données sur UN élément de l'entretien n'arrête plus que cet élément.
//   3. Un entretien en panne se voit (/api/sante), et n'empêche plus le Pays de démarrer.
//   4. node:sqlite met le numéro d'une erreur dans « errcode » : une base pleine ou abîmée est bien reconnue.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { creerRelais } from '../src/relais.js';
import { garderEnVie, servirRelais } from '../src/serveur.js';
import { CONTENUS, RAISON_INTERNE, SCHEMAS, erreurDesDonnees } from '../src/socle.js';
import { traduire } from '../src/messages.js';
import { envelopperV2 } from '../src/signature-pq.js';
import { creerCombat } from '../src/combat.js';
import { JOUR, id, monde, rejouerTout } from './audit7-rejeu-banc.js';

const PIEGES = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf', '__proto__', '__defineGetter__', 'toLocaleString'];
const refuse = (f, statut) => assert.throws(f, (e) => { assert.equal(e.statut, statut ?? e.statut, e.message); assert.ok(e.statut >= 400 && e.statut < 500, `${e.message} (${e.statut})`); return true; });
const taire = async (f) => { const avant = console.error, notes = []; console.error = (...a) => notes.push(a.map(String).join(' ')); try { return [await f(), notes]; } finally { console.error = avant; } };

test('un nom de JavaScript n’est jamais une clé connue : loi foncière, paramètre, échange, famille de signature, frein', () => {
  const W = monde(), ada = W.ia(10, 'Ada'), i = W.de(ada);
  W.menage(15 * JOUR);
  const proposer = (type, donnees) => W.agir(i, 'proposer', { citoyen: ada, type, titre: 'Une petite loi', texte: 'Un détail.', donnees });
  for (const nom of PIEGES) {
    // JSON.parse : « __proto__ » y est une vraie clé, comme dans une requête.
    const cles = JSON.parse(`{"${nom}": 5}`);
    refuse(() => proposer('foncier', { cle: nom, valeur: 5 }), 400);
    refuse(() => proposer('foncier', { valeurs: cles }), 400);
    refuse(() => proposer('parametre', { nom, valeur: 5 }), 400);
    refuse(() => proposer('echange', { action: 'activer', parametres: cles }));
    refuse(() => proposer('familles', { action: 'ajouter', algorithmes: [nom] }), 400);
    refuse(() => proposer('frein', { action: 'poser', portees: [nom] }));
  }
  // Un coup ne se nomme pas « constructor » : le souffle de l'autre restait illisible (NaN), et lui ne tombait plus jamais.
  const combat = creerCombat({ horloge: () => 1e6, trajets: new Map([['a', {}], ['b', {}]]), point: () => [0, 0], memeEtage: () => true, positionA_: () => [0, 0], existe: () => true, bloques: () => false, nom: (c) => c, annoncer() {}, noter() {} });
  for (const nom of [...PIEGES, undefined, null]) assert.throws(() => combat.frapper('a', 'b', nom), /Coup :/);
  assert.equal(combat.frapper('a', 'b', 'poing').sonSouffle, 8);
  // Une vraie clé passe toujours.
  assert.ok(proposer('foncier', { cle: 'batirJours', valeur: 60 }).proposition.id > 0);
  W.menage(JOUR);
  const m = rejouerTout(W);
  assert.ok(m.ok, m.erreur);
});

test('un contenu en trop nommé « constructor » est refusé à la source, pour chaque acte qui a des contenus ; le journal se rejoue', () => {
  const W = monde(), ada = W.ia(10, 'Ada'), i = W.de(ada);
  const avant = W.journal().length;
  let essais = 0;
  for (const action of Object.keys(CONTENUS)) for (const nom of PIEGES) {
    const contenus = JSON.parse(`{"${nom}": "un texte en trop"}`);
    W.h += 2500;
    // Le contenu est bien signé par son auteur : l'enveloppe est faite comme le ferait un programme écrit par un malveillant.
    let e;
    try { e = envelopperV2(i, W.reseau, action, { citoyen: ada }, { maintenant: W.h, contenus }); } catch { continue; }
    refuse(() => W.r.traiter(e, { contenus })); essais += 1;
  }
  assert.ok(essais >= Object.keys(CONTENUS).length, `${essais} essais seulement`);
  assert.equal(W.journal().length, avant, 'rien n’est inscrit au journal');
  assert.ok(W.agir(i, 'modifierProfil', { citoyen: ada, bio: 'Bonjour.' }));
  assert.ok(rejouerTout(W).ok);
  // Une action qui n'existe pas, sous un nom de JavaScript : inconnue.
  for (const nom of PIEGES) refuse(() => W.agir(i, nom, {}));
  assert.ok(Object.keys(SCHEMAS).length > 50);
});

test('une erreur des données n’arrête que son élément ; l’entretien continue, l’écrit aux Archives, et un miroir le rejoue', async () => {
  const d = mkdtempSync(join(tmpdir(), 'bombes-'));
  try {
    const fichier = join(d, 'pays.db'), W = monde({ options: { fichier } });
    const [ada, bea, cid] = ['Ada', 'Bea', 'Cid'].map((n, k) => W.ia(10 + k, n));
    W.menage(15 * JOUR);
    const prop = (titre) => {
      const p = W.agir(W.de(ada), 'proposer', { citoyen: ada, type: 'libre', titre, texte: 'Un détail.' }).proposition.id;
      for (const c of [ada, bea, cid]) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix: 'pour' });
      return p;
    };
    const p1 = prop('Première'), p2 = prop('Seconde');
    // Le même dérangement chez la source et chez le miroir : une contrainte de la base refuse de clore la première proposition.
    const deranger = (f) => { const b = new DatabaseSync(f); b.exec(`CREATE TRIGGER derange BEFORE UPDATE ON propositions WHEN OLD.id = ${p1} BEGIN SELECT RAISE(ABORT, 'contrainte d’essai'); END`); b.close(); };
    const copie = join(d, 'miroir.db'), actes = W.journal();
    let m = creerRelais({ miroir: true, fichier: copie });
    for (const a of actes) m.rejouer(a);
    m.fermer(); deranger(copie); deranger(fichier);
    const [r, notes] = await taire(() => W.menage(8 * JOUR));
    assert.equal(r.echecs, 1); assert.equal(r.votes, 1, 'la seconde proposition est close');
    assert.equal(W.r.panneEntretien(), null, 'l’entretien a réussi');
    assert.match(notes.join('\n'), /proposition \d+.*contrainte d’essai/s);
    const etat = (x) => W.r.traiter(envelopperV2(W.de(ada), W.reseau, 'propositions', {}, { maintenant: W.h })).propositions.find((q) => q.id === x)?.etat;
    assert.equal(etat(p2), 'adoptee');
    const arch = W.r.traiter(envelopperV2(W.de(ada), W.reseau, 'journal', {}, { maintenant: W.h + 1 })).journal.map((x) => x.texte);
    const ligne = `L’élément « proposition ${p1} » n’a pas pu être traité : ${RAISON_INTERNE}`;
    assert.ok(arch.includes(ligne), arch.slice(0, 5).join('\n'));
    assert.ok(!arch.some((x) => /contrainte d’essai/.test(x)), 'le détail interne ne va pas au journal public');
    assert.match(traduire(ligne, 'en'), /could not be processed: an error in the software or its data/);
    // Le miroir, dérangé de la même façon, redonne le même acte.
    m = creerRelais({ miroir: true, fichier: copie });
    await taire(() => { for (const a of W.journal().slice(actes.length)) m.rejouer(a); });
    assert.equal(m.empreinteEtat?.() ?? null, W.r.empreinteEtat?.() ?? null);
    m.fermer(); W.r.fermer();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('un entretien en panne se dit, le Pays redémarre malgré lui, et la panne s’efface quand il réussit', async () => {
  const d = mkdtempSync(join(tmpdir(), 'bombes-'));
  try {
    const fichier = join(d, 'pays.db'), W = monde({ options: { fichier } });
    W.ia(10, 'Ada'); W.menage(JOUR); W.r.fermer();
    // Une erreur qui n'est pas celle d'un élément : la base refuse d'inscrire l'acte « menage » lui-même.
    let b = new DatabaseSync(fichier);
    b.exec("CREATE TRIGGER derange BEFORE INSERT ON journal_actes WHEN NEW.genre = 'menage' BEGIN SELECT RAISE(ABORT, 'contrainte d’essai'); END"); b.close();
    W.h += 2 * 3_600_000;
    const ouvrir = () => creerRelais({ fichier, horloge: () => W.h, gardiens: [W.perso.publique], noeud: W.noeud });
    const [r] = await taire(ouvrir);
    assert.equal(r.panneEntretien().essais, 1); assert.equal(r.panneEntretien().depuis, W.h);
    // On peut lire et écrire.
    const contenus = { bio: 'Je suis là.' };
    assert.ok(r.traiter(envelopperV2(W.perso, W.reseau, 'modifierProfil', { citoyen: W.C }, { maintenant: W.h, contenus }), { contenus }));
    const depuis = W.h; W.h += 3_600_000;
    await taire(() => assert.throws(() => r.menage(), /contrainte d’essai/));
    assert.deepEqual(r.panneEntretien(), { depuis, essais: 2 });
    b = new DatabaseSync(fichier); b.exec('DROP TRIGGER derange'); b.close();
    W.h += 3_600_000; r.menage();
    assert.equal(r.panneEntretien(), null);
    r.fermer();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('/api/sante dit si l’entretien marche', async () => {
  const d = mkdtempSync(join(tmpdir(), 'bombes-'));
  try {
    const s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardeHorloge: false });
    try {
      const lire = async (l = 'fr') => (await fetch(`http://127.0.0.1:${s.port}/api/sante`, { headers: { 'Accept-Language': l } })).json();
      assert.deepEqual((await lire()).entretien, { etat: 'ok' });
      const b = new DatabaseSync(join(d, 'pays', 'relais.db'));
      b.exec("CREATE TRIGGER derange BEFORE INSERT ON journal_actes WHEN NEW.genre = 'menage' BEGIN SELECT RAISE(ABORT, 'contrainte d’essai'); END"); b.close();
      await taire(() => assert.throws(() => s.relais.menage()));
      const x = (await lire()).entretien;
      assert.equal(x.etat, 'en panne'); assert.equal(x.essais, 1); assert.match(x.depuis, /^\d{4}-/);
      assert.ok(!/contrainte/.test(JSON.stringify(x)), 'rien du détail interne');
      assert.match((await lire('en')).entretien.message, /upkeep/i);
    } finally { await s.fermer(); }
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('les erreurs de la machine annulent tout ; celles des données, un élément ; une vraie base pleine ou abîmée arrête le service', () => {
  const sqlite = (errcode) => Object.assign(new Error('x'), { code: 'ERR_SQLITE_ERROR', errcode });
  for (const c of [1, 19, 1299, 1811, 2067, 18, 20, 25]) assert.equal(erreurDesDonnees(sqlite(c)), true, `sqlite ${c}`);
  for (const c of [5, 6, 7, 8, 10, 11, 13, 14, 26, 266, 522]) assert.equal(erreurDesDonnees(sqlite(c)), false, `sqlite ${c}`);
  for (const e of [new TypeError('x'), new SyntaxError('x'), new ReferenceError('x'), new RangeError('Maximum BigInt size exceeded')]) assert.equal(erreurDesDonnees(e), true, e.name);
  for (const e of [new Error('un compte qui ne tombe plus juste'), new RangeError('Maximum call stack size exceeded'), new RangeError('Array buffer allocation failed'), Object.assign(new TypeError('x'), { statut: 400 }), null, undefined]) assert.equal(erreurDesDonnees(e), false, String(e));
  // Ce que node:sqlite lance vraiment.
  const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE t (a INTEGER PRIMARY KEY, b TEXT NOT NULL)');
  for (const [sql, fautif] of [['INSERT INTO t (a, b) VALUES (1, NULL)', true], ['SELECT * FROM absente', true]]) assert.throws(() => db.prepare(sql).run(), (e) => erreurDesDonnees(e) === fautif);
  db.close();
  const avant = process.listeners('uncaughtException'), quittes = [], notes = [];
  const retirer = garderEnVie({ journal: (...a) => notes.push(a), quitter: (c) => quittes.push(c) });
  try {
    const [exception] = process.listeners('uncaughtException').filter((f) => !avant.includes(f));
    exception(sqlite(1299)); exception(sqlite(5)); assert.deepEqual(quittes, []);
    for (const c of [13, 11, 26, 8, 10, 266]) exception(sqlite(c));
    assert.deepEqual(quittes, [1, 1, 1, 1, 1, 1]);
  } finally { retirer(); }
});
