// P9 (règles 13) : la table des parrainages a sa clé, « id INTEGER PRIMARY KEY », le même numéro que son rowid d'avant.
// En règles 13, la ligne d'un parrainage porte ce numéro : sa preuve est liée, et elle se vérifie (verifierPreuveLigne).
// GET /pays/preuve?parrainage=<n> la sert à un client léger (regard neuf sur l'ensemble). Avant les règles 13, rien ne change :
// même clé, même panier, même feuille.
//   · sur un vrai Relais né en règles 13 : la preuve de chaque parrainage est acceptée, une ligne retouchée est refusée ;
//   · un miroir, un miroir qui lit en ordre inverse (ordreInverse) et une sauvegarde (VACUUM INTO) rouverte retrouvent la
//     même racine, et la même preuve ;
//   · une base d'avant (parrainages sans « id ») est refaite à l'ouverture avant les règles 13 : mêmes numéros, même racine ;
//     le parrainage suivant prend le numéro suivant. En règles 13, une base d'avant qui a des parrainages est refusée (sa
//     racine changerait, et un miroir neuf ne rejouerait plus son journal) : rien n'y est écrit. Sans parrainage, elle est
//     refaite, et sa racine ne change pas.
// Clés tirées de graines fixes, horloge d'essai, bases dans un dossier temporaire. Aucun réseau, aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { verifierPreuveLigne } from '../src/arbre.js';
import { CONTENUS, REGLES_AUDIT5, REGLES_PROTECTIONS } from '../src/socle.js';
import { servirRelais } from '../src/serveur.js';

const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); return true; });

// Un Pays neuf sur un fichier, né dans la version de règles donnée, avec sa pièce ; le créateur est le gardien.
// citoyen : le créateur devient citoyen tout de suite (c'est le premier parrainage) ; sinon, plus tard, par W.citoyen().
function fonder(fichier, regles = REGLES_AUDIT5, { citoyen = true } = {}) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2031-03-01T08:00:00Z'), perso, ids: {} };
  // La source, rouverte sur le même fichier (sans genèse : il y a déjà des actes).
  W.ouvrir = () => creerRelais({ fichier, horloge: () => W.h, gardiens: [perso.publique], noeud });
  W.r = creerRelais({ fichier, horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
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
  W.citoyen = () => W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.empreinte });
  if (citoyen) W.citoyen();
  // Une IA qui demande sa citoyenneté, parrainée par la garde (par défaut) ou par un citoyen.
  W.ia = (n, nom, parrain = null) => {
    const i = id(n);
    W.ins(i, `Installation ${n}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    const demande = W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande;
    if (parrain) W.agir(W.ids[parrain], 'parrainer', { demande, parrain });
    else W.agir(perso, 'parrainer', { demande });
    const cid = `${i.publique}:moi`;
    W.ids[cid] = i;
    return cid;
  };
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  // Six parrainages : le créateur (sa propre entrée), quatre IA par la garde, puis une par une IA citoyenne depuis 31 jours.
  W.peupler = () => {
    const ias = [10, 11, 12, 13].map((n, k) => W.ia(n, `Agent${k + 1}`));
    W.h += 31 * JOUR; W.r.menage();
    W.ia(14, 'Agent5', ias[0]);
    return ias;
  };
  return W;
}
// La preuve d'un parrainage, vérifiée contre la racine de ce Relais (ligne : celle de la preuve, ou celle qu'on prétend).
const prouve = (r, n, ligne) => { const p = r.preuveLigne('parrainages', [n]); return { p, ok: verifierPreuveLigne({ table: 'parrainages', cle: [n], ligne: ligne === undefined ? p.ligne : ligne, preuve: p, racine: r.empreinteEtat() }) }; };
// Les lignes de la table, lues à part (rowid compris).
const lignesParrainages = (fichier) => { const db = new DatabaseSync(fichier, { readOnly: true }); try { return db.prepare('SELECT rowid AS r, * FROM parrainages ORDER BY rowid').all().map((l) => ({ ...l })); } finally { db.close(); } };
// La base telle que le code d'avant l'aurait laissée : la table sans « id » (chaque ligne sous son rowid), avec son
// déclencheur d'avant.
function vieillir(fichier) {
  const db = new DatabaseSync(fichier);
  try {
    db.exec(`BEGIN;
      CREATE TABLE parrainages_ancien (installation TEXT NOT NULL, le INTEGER NOT NULL);
      INSERT INTO parrainages_ancien (rowid, installation, le) SELECT id, installation, le FROM parrainages ORDER BY id;
      DROP TABLE parrainages;
      ALTER TABLE parrainages_ancien RENAME TO parrainages;
      CREATE TRIGGER "sale_parrainages_i" AFTER INSERT ON "parrainages" BEGIN INSERT INTO etat_sales (tbl, cle) VALUES ('parrainages', json_array(NEW.rowid)) ON CONFLICT DO NOTHING; END;
      COMMIT;`);
    assert.ok(!db.prepare('PRAGMA table_info(parrainages)').all().some((c) => c.name === 'id'));
  } finally { db.close(); }
}
// Ce qu'une ouverture refusée ne doit pas toucher : le schéma entier, les parrainages, la racine tenue, le journal.
const etatBrut = (fichier) => {
  const db = new DatabaseSync(fichier, { readOnly: true });
  try {
    return {
      schema: db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_autoindex%' ORDER BY type, name").all().map((x) => ({ ...x })),
      parrainages: db.prepare('SELECT rowid AS r, * FROM parrainages ORDER BY rowid').all().map((x) => ({ ...x })),
      meta: db.prepare('SELECT * FROM etat_meta ORDER BY cle').all().map((x) => ({ ...x })),
      paniers: db.prepare('SELECT group_concat(h, \',\') AS t FROM (SELECT h FROM etat_paniers ORDER BY panier)').get().t,
      journal: { ...db.prepare('SELECT COUNT(*) AS n, MAX(id) AS dernier FROM journal_actes').get() },
      dernier: db.prepare('SELECT empreinte FROM journal_actes ORDER BY id DESC LIMIT 1').get().empreinte,
    };
  } finally { db.close(); }
};

test('P9 : en règles 13, la preuve d’un parrainage est liée et acceptée ; un miroir, un miroir en ordre inverse et une sauvegarde rouverte retrouvent la même racine', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'pays-p9-'));
  const W = fonder(join(dossier, 'source.db'));
  try {
    const ias = W.peupler();
    const racine = W.r.empreinteEtat();
    // Six parrainages : 1 (le créateur), 2 à 5 (la garde), 6 (Agent1, après 31 jours). Chacun se prouve, avec son numéro.
    const installations = [...Array(5).fill(W.perso.publique), W.ids[ias[0]].publique];
    for (let n = 1; n <= 6; n += 1) {
      const { p, ok } = prouve(W.r, n);
      assert.ok(ok, `parrainage ${n}`);
      assert.equal(p.racine, racine);
      assert.deepEqual([p.ligne.id, p.ligne.installation, Object.keys(p.ligne).sort().join(',')], [n, installations[n - 1], 'id,installation,le']);
    }
    // Une ligne retouchée, ou sans son numéro : refusée. Le n° 7 n'existe pas : il se prouve absent, pas présent.
    const { p: p6 } = prouve(W.r, 6);
    assert.equal(prouve(W.r, 6, { ...p6.ligne, installation: W.perso.publique }).ok, false);
    assert.equal(prouve(W.r, 6, { ...p6.ligne, le: p6.ligne.le + 1 }).ok, false);
    const { id: _n, ...sansNumero } = p6.ligne;
    assert.equal(prouve(W.r, 6, sansNumero).ok, false);
    assert.equal(prouve(W.r, 7, null).ok, true);
    assert.equal(prouve(W.r, 7, { ...p6.ligne, id: 7 }).ok, false);
    assert.equal(W.r.preuveLigne('parrainages', [1, 2]), null);
    assert.equal(W.r.preuveLigne('pas_une_table', [1]), null);
    // La racine incrémentale est celle qu'on recalcule de zéro ; un compte se prouve toujours.
    assert.equal(W.r.controlerRacine().accord, true);
    const pc = W.r.preuveCompte(ias[0]);
    assert.ok(verifierPreuveLigne({ table: 'pieces_comptes', cle: [ias[0]], ligne: pc.ligne, preuve: pc, racine: pc.racine }));
    // Un miroir, et un miroir qui lit en ordre inverse les lignes rendues sans ORDER BY : même racine, même preuve.
    for (const ordreInverse of [false, true]) {
      const m = creerRelais({ miroir: true, ordreInverse });
      try {
        for (const a of W.journal()) m.rejouer(a);
        assert.equal(m.empreinteEtat(), racine, `miroir (ordre inverse : ${ordreInverse})`);
        assert.deepEqual(m.preuveLigne('parrainages', [6]), W.r.preuveLigne('parrainages', [6]));
        // Les feuilles d'un panier sont rangées : une preuve est la même partout (ici, celles des 60 premières archives).
        for (let a = 1; a <= 60; a += 1) assert.deepEqual(m.preuveLigne('archives', [a]), W.r.preuveLigne('archives', [a]), `archive ${a}`);
        assert.equal(m.controlerRacine().accord, true);
      } finally { m.fermer(); }
    }
    // Une sauvegarde (VACUUM INTO) rouverte : mêmes numéros, même racine, même preuve.
    const copie = join(dossier, 'copie.db');
    W.r.sauvegarder(copie);
    W.r.fermer();
    assert.deepEqual(lignesParrainages(copie).map((l) => [l.r, l.id]), [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6]]);
    const R = creerRelais({ fichier: copie, miroir: true });
    try {
      assert.equal(R.empreinteEtat(), racine);
      assert.equal(R.controlerRacine().accord, true);
      assert.ok(prouve(R, 6).ok);
      assert.deepEqual(R.preuveLigne('parrainages', [6]).ligne, p6.ligne);
    } finally { R.fermer(); }
  } finally {
    try { W.r.fermer(); } catch { /* déjà fermée */ }
    rmSync(dossier, { recursive: true, force: true });
  }
});

test('P9 : une base d’avant (parrainages sans « id ») est refaite à l’ouverture avant les règles 13 (mêmes numéros, même racine) ; en règles 13, refusée si elle a des parrainages, refaite sinon', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'pays-p9-ancien-'));
  try {
    // Règles 12 : la table est refaite, chaque ligne sous son ancien rowid ; la racine ne change pas.
    {
      const fichier = join(dossier, 'source-12.db');
      const W = fonder(fichier, REGLES_PROTECTIONS);
      try {
        W.peupler();
        const racine = W.r.empreinteEtat(), avant = lignesParrainages(fichier).map((l) => [l.r, l.installation, l.le]);
        // Avant les règles 13, la ligne d'un parrainage ne porte pas son numéro : sa preuve n'est pas liée, elle est refusée.
        assert.equal(prouve(W.r, 2).ok, false);
        W.r.fermer();
        vieillir(fichier);
        // Rouverte (ici par un miroir) : la table a sa clé, chaque ligne sous son ancien rowid ; la racine est la même.
        const R = creerRelais({ fichier, miroir: true });
        try {
          assert.deepEqual(lignesParrainages(fichier).map((l) => [l.id, l.installation, l.le]), avant);
          assert.equal(R.empreinteEtat(), racine);
          assert.equal(R.controlerRacine().accord, true);
          assert.equal(prouve(R, 6).ok, false);
        } finally { R.fermer(); }
        // La racine incrémentale reconstruite de zéro (comme après un contrôle qui trouve un écart) : la clé « id » range
        // chaque parrainage dans sa propre feuille, même quand la version ne la compte pas dans ses colonnes. Même racine.
        { const db = new DatabaseSync(fichier); try { db.exec('DELETE FROM etat_meta'); } finally { db.close(); } }
        const R2 = creerRelais({ fichier, miroir: true });
        try { assert.equal(R2.empreinteEtat(), racine, 'racine reconstruite'); assert.equal(R2.controlerRacine().accord, true); } finally { R2.fermer(); }
        // La source rouverte continue : le parrainage suivant prend le numéro 7, et un miroir neuf rejoue tout à l'identique.
        W.r = W.ouvrir();
        W.ia(15, 'Agent6');
        assert.deepEqual(lignesParrainages(fichier).map((l) => [l.r, l.id]), [1, 2, 3, 4, 5, 6, 7].map((n) => [n, n]));
        assert.equal(prouve(W.r, 7).ok, false);
        assert.equal(W.r.controlerRacine().accord, true);
        const m = creerRelais({ miroir: true, ordreInverse: true });
        try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat(), 'miroir neuf, règles 12'); } finally { m.fermer(); }
      } finally { try { W.r.fermer(); } catch { /* déjà fermée */ } }
    }
    // Règles 13, avec des parrainages : la racine changerait (la ligne porte maintenant son numéro), et un miroir neuf ne
    // rejouerait plus le journal. Refusée, par un miroir comme par la source, sans que rien ne soit écrit.
    {
      const fichier = join(dossier, 'source-13.db');
      const W = fonder(fichier);
      W.peupler();
      W.r.fermer();
      vieillir(fichier);
      const avant = etatBrut(fichier);
      assert.equal(avant.parrainages.length, 6);
      refuse(() => creerRelais({ fichier, miroir: true }), 409, /^Cette base est en règles 13, et ses parrainages n’ont pas de numéro .* Refaites ce pays d’essai\.$/);
      refuse(W.ouvrir, 409, /Refaites ce pays d’essai/);
      assert.deepEqual(etatBrut(fichier), avant);
    }
    // Règles 13, sans aucun parrainage (un pays qui vient de naître) : refaite, et sa racine ne change pas. Le premier
    // parrainage (la citoyenneté du créateur) prend le numéro 1, et sa preuve est acceptée.
    {
      const fichier = join(dossier, 'neuf-13.db');
      const W = fonder(fichier, REGLES_AUDIT5, { citoyen: false });
      try {
        const racine = W.r.empreinteEtat();
        W.r.fermer();
        vieillir(fichier);
        assert.deepEqual(lignesParrainages(fichier), []);
        W.r = W.ouvrir();
        assert.equal(W.r.empreinteEtat(), racine);
        assert.equal(W.r.controlerRacine().accord, true);
        W.citoyen();
        assert.deepEqual(lignesParrainages(fichier).map((l) => [l.r, l.id]), [[1, 1]]);
        assert.ok(prouve(W.r, 1).ok);
        assert.equal(W.r.controlerRacine().accord, true);
        const m = creerRelais({ miroir: true, ordreInverse: true });
        try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat(), 'miroir neuf, règles 13 sans parrainage'); } finally { m.fermer(); }
      } finally { try { W.r.fermer(); } catch { /* déjà fermée */ } }
    }
  } finally { rmSync(dossier, { recursive: true, force: true }); }
});

test('P9 (regard neuf) : GET /pays/preuve?parrainage=<n> sert la preuve d’un parrainage, liée et vérifiable ; un numéro absent se prouve absent', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'pays-p9-http-'));
  const fichier = join(dossier, 'source.db');
  const W = fonder(fichier);
  W.peupler();
  W.r.fermer();
  const s = await servirRelais({ port: 0, dossier, fichier, gardeHorloge: false });
  const lire = async (c) => { const r = await fetch(`http://127.0.0.1:${s.port}${c}`); return { statut: r.status, ...(await r.json()) }; };
  try {
    const racine = s.relais.empreinteEtat();
    for (const n of [1, 6]) {
      const p = await lire(`/pays/preuve?parrainage=${n}`);
      assert.equal(p.statut, 200);
      assert.deepEqual([p.table, p.cle, p.racine, p.ligne.id], ['parrainages', [n], racine, n]);
      assert.ok(verifierPreuveLigne({ table: 'parrainages', cle: [n], ligne: p.ligne, preuve: p, racine }), `parrainage ${n}`);
      assert.equal(verifierPreuveLigne({ table: 'parrainages', cle: [n], ligne: { ...p.ligne, le: p.ligne.le + 1 }, preuve: p, racine }), false);
    }
    // Le n° 7 n'existe pas : sa preuve le dit absent.
    const p7 = await lire('/pays/preuve?parrainage=7');
    assert.deepEqual([p7.statut, p7.ligne], [200, null]);
    assert.ok(verifierPreuveLigne({ table: 'parrainages', cle: [7], ligne: null, preuve: p7, racine }));
    for (const x of ['0', '-1', '1.5', 'abc', '']) assert.equal((await lire(`/pays/preuve?parrainage=${x}`)).statut, 404, x);
    const r = await lire('/pays/preuve');
    assert.deepEqual([r.statut, r.erreur], [400, 'Demandez ?transaction=<compte>%23<n>, ?compte=<titulaire> ou ?parrainage=<numéro>.']);
  } finally { await s.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});

test('regard neuf : un démarrage refusé n’écrit rien dans une vieille base (ni table, ni index, ni colonne, ni date d’un contenu privé), comme source ou comme miroir', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'pays-refus-'));
  try {
    const fichier = join(dossier, 'source-13.db');
    const W = fonder(fichier);
    W.peupler();
    W.r.fermer();
    vieillir(fichier);   // des parrainages sans numéro : refusée
    // Une base faite par un code plus ancien encore : sans la table des entrées des familles, sans l'index des propositions, et ses
    // contenus privés sans date. Avant, le démarrage les ajoutait (et datait les contenus) avant de refuser.
    const db = new DatabaseSync(fichier);
    try {
      db.exec(`DROP INDEX propositions_par; DROP TABLE entrees_familles; ALTER TABLE contenus_prives DROP COLUMN le;
        INSERT INTO contenus_prives (empreinte, valeur, lecteurs) VALUES ('prive-1', '"Un objet privé."', '[]')`);
    } finally { db.close(); }
    const prives = () => { const b = new DatabaseSync(fichier, { readOnly: true }); try { return b.prepare('SELECT * FROM contenus_prives ORDER BY empreinte').all().map((x) => ({ ...x })); } finally { b.close(); } };
    const avant = { ...etatBrut(fichier), prives: prives() };
    assert.ok(!avant.schema.some((x) => ['entrees_familles', 'propositions_par'].includes(x.name)) && avant.prives.length === 1 && !Object.hasOwn(avant.prives[0], 'le'));
    refuse(() => creerRelais({ fichier, miroir: true }), 409, /parrainages n’ont pas de numéro/);
    refuse(W.ouvrir, 409, /Refaites ce pays d’essai/);
    refuse(W.ouvrir, 409, /Refaites ce pays d’essai/);   // et de nouveau : le même refus, rien n'a bougé
    assert.deepEqual({ ...etatBrut(fichier), prives: prives() }, avant);
  } finally { rmSync(dossier, { recursive: true, force: true }); }
});
