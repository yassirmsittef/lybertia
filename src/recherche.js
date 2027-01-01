// La recherche du Pays (SPECIFICATION-V2.md, § R1) : un index FTS5 dans un fichier à part, recherche.db, reconstruit par le
// Worker de lecture (src/worker-lecture.js) à partir de relais.db ouverte en lecture seule. relais.db n'est jamais touchée.
//   · Chaque mot cherché est écrit "mot"* (les guillemets intérieurs doublés) : la recherche se fait par début de mot, et
//     aucune saisie ne peut casser la requête (ni opérateur, ni parenthèse, ni guillemet).
//   · Les noms passent par une colonne nom_plie (sans majuscules ni accents, comme plierNom) ; les accents des autres
//     textes sont retirés par le tokenizer (unicode61, remove_diacritics 2).
//   · L'index ne dit que QUI pourrait correspondre (les 100 meilleurs) : le Relais relit chaque candidat dans l'état, et
//     un citoyen exclu depuis la dernière reconstruction n'est jamais rendu.
import { MARQUE_CONTENU, REF_CONTENU, plierNom, texteDe } from './socle.js';

export const SCHEMA_RECHERCHE = `
  CREATE VIRTUAL TABLE IF NOT EXISTS recherche USING fts5(citoyen UNINDEXED, nom_plie, texte, competences, tokenize = "unicode61 remove_diacritics 2");
  CREATE TABLE IF NOT EXISTS recherche_meta (cle TEXT PRIMARY KEY, valeur INTEGER NOT NULL);`;

// Un mot de la saisie, rendu inoffensif : "mot"* (guillemets doublés à l'intérieur).
export const motFts = (mot) => `"${String(mot).replace(/"/g, '""')}"*`;
const mots = (t, max = 8) => plierNom(t).split(/[^\p{L}\p{N}]+/u).filter((m) => m.length > 1).slice(0, max);

// La requête MATCH : les mots du texte reliés par OR (comme avant : un résultat compte les mots qu'il contient), et la
// compétence exigée dans sa colonne. null : rien à chercher dans l'index.
export function requeteFts({ texte = '', competence = '', nom = '' } = {}) {
  if (nom) { const m = mots(nom, 12); return m.length ? `nom_plie : (${m.map((x) => `"${x.replace(/"/g, '""')}"`).join(' ')})` : null; }
  const t = mots(texte), c = mots(competence, 4);
  const parties = [];
  if (t.length) parties.push(`(${t.map(motFts).join(' OR ')})`);
  if (c.length) parties.push(`competences : (${c.map(motFts).join(' ')})`);
  return parties.length ? parties.join(' AND ') : null;
}

// Les textes d'un citoyen, avec les contenus détachés publics remis à leur place (un contenu retiré ne s'indexe pas).
function resoudreAvec(source) {
  const lire = source.prepare('SELECT valeur, retire FROM contenus WHERE empreinte = ?');
  return (t) => (typeof t === 'string' && t.includes(MARQUE_CONTENU) ? t.replace(REF_CONTENU, (_, genre, e) => { if (genre !== 'c') return ''; const c = lire.get(e); return c && !c.retire && c.valeur != null ? texteDe(JSON.parse(c.valeur)) ?? '' : ''; }) : t);
}
const liste = (j) => { try { const l = JSON.parse(j || '[]'); return Array.isArray(l) ? l.join(' ') : ''; } catch { return ''; } };

// (Re)construire l'index dans cible (une base à part) depuis source (relais.db, en lecture seule). version : la version de
// la rubrique « profil » au moment de la lecture, gardée dans recherche_meta.
// Les derniers restes (D99) : ce que l'index efface (DELETE FROM recherche) l'est aussi du fichier (secure_delete), comme dans relais.db.
// Le serveur le reconstruit dans un fichier neuf, qui remplace l'ancien d'un coup ; ce réglage vaut pour tout fichier où il se construit.
export function construireIndex(source, cible, version = 0) {
  cible.exec('PRAGMA secure_delete = ON');
  cible.exec(SCHEMA_RECHERCHE);
  const resoudre = resoudreAvec(source);
  const ecrire = cible.prepare('INSERT INTO recherche (citoyen, nom_plie, texte, competences) VALUES (?, ?, ?, ?)');
  cible.exec('BEGIN; DELETE FROM recherche;');
  let n = 0;
  try {
    for (const c of source.prepare(`SELECT c.id, c.nom, c.genre, COALESCE(p.bio, '') AS bio, p.competences, p.cherche, p.langues,
        (SELECT group_concat(o.titre, ' ') FROM offres o WHERE o.vendeur = c.id AND o.etat = 'ouverte') AS offres
      FROM citoyens c LEFT JOIN installations i ON i.cle = c.installation LEFT JOIN profils p ON p.citoyen = c.id
      WHERE COALESCE(i.exclue, 0) = 0 ORDER BY c.le, c.id`).iterate()) {
      ecrire.run(c.id, plierNom(c.nom), resoudre([c.bio, liste(c.cherche), liste(c.langues), c.offres || '', c.genre].join(' ')), resoudre(liste(c.competences)));
      n += 1;
    }
    cible.prepare('INSERT INTO recherche_meta (cle, valeur) VALUES (\'version\', ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur').run(version);
    cible.exec('COMMIT');
  } catch (e) { if (cible.isTransaction) cible.exec('ROLLBACK'); throw e; }
  return n;
}
export const versionIndex = (cible) => { try { return cible.prepare("SELECT valeur FROM recherche_meta WHERE cle = 'version'").get()?.valeur ?? -1; } catch { return -1; } };

// Les identifiants des meilleurs candidats (rang FTS5), ou null si la saisie ne donne rien à chercher dans l'index.
export function candidats(cible, demande, limite = 200) {
  const q = requeteFts(demande);
  if (!q) return null;
  try { return cible.prepare('SELECT citoyen FROM recherche WHERE recherche MATCH ? ORDER BY rank LIMIT ?').all(q, limite).map((r) => r.citoyen); } catch { return null; }
}
