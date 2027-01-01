// La racine d'état incrémentale, tenue dans SQLite (SPECIFICATION-V2.md, § M9). Les calculs purs sont dans src/arbre.js :
// une feuille par ligne d'une table commune (projetée selon TABLES_COMMUNES[v]), rangée dans l'un des 4 096 paniers
// d'après sa clé primaire ; la racine est le MTH (RFC 6962, SHA-512) des 4 096 paniers. Elle a toujours la même valeur
// que la racine complète (racineComplete), mais ne recalcule que ce qui a changé :
//   · des déclencheurs, trois par table commune (insertion, mise à jour, effacement), notent la clé de chaque ligne touchée
//     dans etat_sales. Ils écrivent « ON CONFLICT DO NOTHING », jamais « INSERT OR IGNORE » (qui casserait les insertions
//     avec mise à jour en cas de conflit). sqlite_sequence ne peut pas porter de déclencheur : ses quelques lignes sont
//     relues à chaque calcul ;
//   · au calcul, chaque ligne notée est relue, sa feuille rehachée (etat_feuilles), et seuls ses paniers (etat_paniers) et
//     leurs 12 nœuds sont recalculés ;
//   · un changement de version des règles (les tables et les colonnes changent) reconstruit tout, une fois.
// Ces tables sont locales, hors de l'empreinte. Elles suivent les transactions : un acte annulé annule aussi ses notes.
import { CLES_PRIMAIRES, FILTRES, TABLES_COMMUNES } from './socle.js';
import { PANIERS, creerArbrePaniers, hacherLigne, hacherPanier, panierDe, racineComplete } from './arbre.js';

const q = (n) => `"${n}"`;

export function etendreRacine(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS etat_sales (tbl TEXT NOT NULL, cle TEXT NOT NULL, PRIMARY KEY (tbl, cle));
    CREATE TABLE IF NOT EXISTS etat_feuilles (tbl TEXT NOT NULL, cle TEXT NOT NULL, panier INTEGER NOT NULL, h TEXT NOT NULL, PRIMARY KEY (tbl, cle));
    CREATE INDEX IF NOT EXISTS etat_feuilles_panier ON etat_feuilles (panier);
    CREATE TABLE IF NOT EXISTS etat_paniers (panier INTEGER PRIMARY KEY, h TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS etat_meta (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
  `);
  // Les déclencheurs : pour chaque table commune d'au moins une version (sauf sqlite_sequence), qui existe dans cette base.
  const existe = (t) => Boolean(db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?").get(t));
  const tables = new Set();
  for (const v of Object.keys(TABLES_COMMUNES)) for (const t of Object.keys(TABLES_COMMUNES[v])) if (t !== 'sqlite_sequence') tables.add(t);
  for (const t of [...tables].sort()) {
    if (!existe(t)) continue;
    const pk = CLES_PRIMAIRES[t];
    const cle = (x) => `json_array(${pk.map((c) => (c === 'rowid' ? `${x}.rowid` : `${x}.${q(c)}`)).join(', ')})`;
    const noter = (x) => `INSERT INTO etat_sales (tbl, cle) VALUES ('${t}', ${cle(x)}) ON CONFLICT DO NOTHING;`;
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS ${q(`sale_${t}_i`)} AFTER INSERT ON ${q(t)} BEGIN ${noter('NEW')} END;
      CREATE TRIGGER IF NOT EXISTS ${q(`sale_${t}_u`)} AFTER UPDATE ON ${q(t)} BEGIN ${noter('OLD')} ${noter('NEW')} END;
      CREATE TRIGGER IF NOT EXISTS ${q(`sale_${t}_d`)} AFTER DELETE ON ${q(t)} BEGIN ${noter('OLD')} END;
    `);
  }

  let arbre = null;
  const lireMeta = (cle) => db.prepare('SELECT valeur FROM etat_meta WHERE cle = ?').get(cle)?.valeur ?? null;
  const ecrireMeta = (cle, valeur) => db.prepare('INSERT INTO etat_meta (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur').run(cle, valeur);
  const projeter = (cols, l) => Object.fromEntries(cols.map((c) => [c, l[c]]));
  // Toutes les lignes communes d'une version, comme la racine complète les lit. La clé est lue même quand la version ne la
  // compte pas dans ses colonnes (le numéro d'un parrainage avant les règles 13) : elle range la ligne, hors de sa feuille.
  // seule : une seule table à lire (huitième audit : le calcul relisait tout le pays, à chaque bloc et à chaque preuve, pour les quelques
  // lignes de sqlite_sequence).
  function* lignes(v, seule = null) {
    for (const [table, cols] of Object.entries(TABLES_COMMUNES[v])) {
      if (seule && table !== seule) continue;
      const pk = CLES_PRIMAIRES[table], filtre = FILTRES[v]?.[table], parRowid = pk[0] === 'rowid';
      const lues = parRowid ? ['rowid AS "§rowid"', ...cols.map(q)] : [...new Set([...pk, ...cols])].map(q);
      const sql = `SELECT ${lues.join(', ')} FROM ${q(table)}${filtre ? ` WHERE ${filtre}` : ''} ORDER BY ${parRowid ? 'rowid' : pk.map(q).join(', ')}`;
      for (const l of db.prepare(sql).iterate()) yield { table, cle: parRowid ? [l['§rowid']] : pk.map((c) => l[c]), ligne: projeter(cols, l) };
    }
  }
  // Une ligne par sa clé primaire (ou null si elle n'existe plus, ou si le filtre de la version l'écarte).
  function ligneDe(v, table, cle) {
    const cols = TABLES_COMMUNES[v][table], pk = CLES_PRIMAIRES[table], filtre = FILTRES[v]?.[table];
    const where = pk[0] === 'rowid' ? 'rowid = ?' : pk.map((c) => `${q(c)} = ?`).join(' AND ');
    const l = db.prepare(`SELECT ${cols.map(q).join(', ')} FROM ${q(table)} WHERE ${where}${filtre ? ` AND (${filtre})` : ''}`).get(...cle);
    return l ? projeter(cols, l) : null;
  }
  // Rangées par (table, clé) : une preuve est la même chez chaque nœud, même chez un miroir qui lit en ordre inverse.
  const feuillesDuPanier = (p) => db.prepare('SELECT tbl, cle, h FROM etat_feuilles WHERE panier = ? ORDER BY tbl, cle').all(p).map((f) => ({ table: f.tbl, cle: JSON.parse(f.cle), h: f.h }));
  const poserFeuille = db.prepare('INSERT INTO etat_feuilles (tbl, cle, panier, h) VALUES (?, ?, ?, ?) ON CONFLICT(tbl, cle) DO UPDATE SET panier = excluded.panier, h = excluded.h');
  const ecrirePanier = db.prepare('INSERT INTO etat_paniers (panier, h) VALUES (?, ?) ON CONFLICT(panier) DO UPDATE SET h = excluded.h');

  // Tout reconstruire pour la version v (au premier calcul, ou quand la version change).
  function reconstruire(v) {
    db.exec('DELETE FROM etat_sales; DELETE FROM etat_feuilles; DELETE FROM etat_paniers;');
    const contenu = Array.from({ length: PANIERS }, () => []);
    for (const { table, cle, ligne } of lignes(v)) {
      const p = panierDe(table, cle), h = hacherLigne(table, ligne);
      poserFeuille.run(table, JSON.stringify(cle), p, h);
      contenu[p].push({ table, cle, h });
    }
    const paniers = contenu.map(hacherPanier);
    paniers.forEach((h, i) => ecrirePanier.run(i, h));
    ecrireMeta('version', String(v));
    arbre = creerArbrePaniers(paniers);
  }
  // Mettre à jour une feuille ; rend les paniers touchés.
  function majFeuille(v, table, cle, touches) {
    const k = JSON.stringify(cle), avant = db.prepare('SELECT panier FROM etat_feuilles WHERE tbl = ? AND cle = ?').get(table, k);
    const ligne = ligneDe(v, table, cle);
    if (ligne) { const p = panierDe(table, cle); poserFeuille.run(table, k, p, hacherLigne(table, ligne)); touches.add(p); if (avant && avant.panier !== p) touches.add(avant.panier); }
    else if (avant) { db.prepare('DELETE FROM etat_feuilles WHERE tbl = ? AND cle = ?').run(table, k); touches.add(avant.panier); }
  }
  function calculer(v) {
    if (lireMeta('version') !== String(v)) { reconstruire(v); return arbre.racine(); }
    if (!arbre) arbre = creerArbrePaniers(db.prepare('SELECT h FROM etat_paniers ORDER BY panier').all().map((r) => r.h));
    const communes = TABLES_COMMUNES[v], touches = new Set();
    for (const s of db.prepare('SELECT tbl, cle FROM etat_sales ORDER BY tbl, cle').all()) if (communes[s.tbl]) majFeuille(v, s.tbl, JSON.parse(s.cle), touches);
    db.exec('DELETE FROM etat_sales');
    // sqlite_sequence : sans déclencheur possible, ses lignes (une par table à compteur) sont relues à chaque fois.
    if (communes.sqlite_sequence) {
      const vues = new Set();
      for (const { table, cle } of lignes(v, 'sqlite_sequence')) { vues.add(JSON.stringify(cle)); majFeuille(v, table, cle, touches); }
      for (const f of db.prepare("SELECT cle, panier FROM etat_feuilles WHERE tbl = 'sqlite_sequence'").all()) if (!vues.has(f.cle)) { db.prepare("DELETE FROM etat_feuilles WHERE tbl = 'sqlite_sequence' AND cle = ?").run(f.cle); touches.add(f.panier); }
    }
    for (const p of [...touches].sort((a, b) => a - b)) {
      const h = hacherPanier(feuillesDuPanier(p));
      ecrirePanier.run(p, h);
      arbre.mettreAJour(p, h);
    }
    return arbre.racine();
  }
  // La racine de la version v (v ≥ 2). Hors d'une transaction, le calcul se fait dans la sienne ; dans une transaction en
  // cours (un bloc se scelle), il en fait partie et s'annule avec elle (oublier() remet l'arbre en mémoire à zéro).
  function racine(v) {
    if (db.isTransaction) return calculer(v);
    db.exec('BEGIN IMMEDIATE');
    // Après un COMMIT manqué (plus de place), SQLite a déjà tout annulé : un ROLLBACK lèverait à son tour, et cacherait la vraie erreur.
    try { const r = calculer(v); db.exec('COMMIT'); return r; } catch (e) { arbre = null; if (db.isTransaction) db.exec('ROLLBACK'); throw e; }
  }
  // Huitième audit : ce qui a changé dans l'état commun depuis un repère, pour refuser un acte privé qui y toucherait (src/relais.js). Une ligne
  // notée depuis le repère ne l'était pas avant : sa feuille rangée est donc celle d'avant l'acte. Une colonne hors de l'état note aussi sa
  // ligne : seule une feuille différente compte. Les compteurs (sqlite_sequence, sans déclencheur possible) se comparent en entier.
  const compteurs = (v) => (TABLES_COMMUNES[v]?.sqlite_sequence ? JSON.stringify([...lignes(v, 'sqlite_sequence')].map((l) => l.ligne)) : '');
  const repere = (v) => ({ rang: db.prepare('SELECT COALESCE(MAX(rowid), 0) AS n FROM etat_sales').get().n, compteurs: compteurs(v) });
  function changeDepuis(v, r) {
    if (compteurs(v) !== r.compteurs) return 'sqlite_sequence';
    if (lireMeta('version') !== String(v)) return null;   // aucune racine encore calculée dans cette version : rien à comparer
    for (const s of db.prepare('SELECT tbl, cle FROM etat_sales WHERE rowid > ? ORDER BY rowid').all(r.rang)) {
      if (!TABLES_COMMUNES[v][s.tbl]) continue;
      const cle = JSON.parse(s.cle), l = ligneDe(v, s.tbl, cle), avant = db.prepare('SELECT h FROM etat_feuilles WHERE tbl = ? AND cle = ?').get(s.tbl, JSON.stringify(cle))?.h ?? null;
      if ((l ? hacherLigne(s.tbl, l) : null) !== avant) return s.tbl;
    }
    return null;
  }
  // La racine complète, recalculée de zéro (le contrôle quotidien, et la référence des tests).
  const complete = (v) => racineComplete([...lignes(v)]).racine;
  // La preuve d'un compte (§ M9) : le contenu de son panier et un chemin de 12 hachages.
  function preuve(v, table, cle) {
    const r = racine(v);
    const p = panierDe(table, cle);
    // Sixième audit : chaque feuille porte sa ligne (verifierPreuveLigne lie ainsi chaque étiquette à son contenu).
    return { racine: r, panier: p, feuilles: feuillesDuPanier(p).map((f) => ({ ...f, ligne: ligneDe(v, f.table, f.cle) })), chemin: arbre.chemin(p), ligne: ligneDe(v, table, cle) };
  }
  return { racine, complete, preuve, repere, changeDepuis, oublier: () => { arbre = null; } };
}
