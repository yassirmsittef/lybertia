// Ce que tient l'état commun d'une base, table par table (les colonnes d'une version de règles, src/socle.js : TABLES_COMMUNES) :
// le nombre de lignes de chaque table, et l'empreinte SHA-256 de ses lignes. Chaque ligne s'écrit avec ses colonnes nommées, rangées
// par nom, et les lignes se rangent par leur texte : l'empreinte ne dépend que de ce que la table contient, ni de l'ordre des
// colonnes déclarées, ni de celui des tables, ni de la clé de tri. Pour le journal de référence des règles 13 : quand la racine
// d'état change, l'essai dit aussi quelles tables ont changé.
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const texte = (v) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x instanceof Uint8Array ? Buffer.from(x).toString('base64') : x));

export function tablesDe(fichier, { TABLES_COMMUNES, FILTRES }, version = 13) {
  const db = new DatabaseSync(fichier, { readOnly: true, readBigInts: true });
  try {
    const r = {};
    for (const t of Object.keys(TABLES_COMMUNES[version]).sort()) {
      const colonnes = [...TABLES_COMMUNES[version][t]].sort();
      const filtre = FILTRES[version]?.[t] ? ` WHERE ${FILTRES[version][t]}` : '';
      const lignes = db.prepare(`SELECT ${colonnes.map((c) => `"${c}"`).join(', ')} FROM "${t}"${filtre}`).all()
        .map((l) => texte(Object.fromEntries(colonnes.map((c) => [c, l[c]])))).sort();
      const h = createHash('sha256');
      for (const l of lignes) h.update(`${l}\n`);
      r[t] = { lignes: lignes.length, empreinte: h.digest('hex') };
    }
    return r;
  } finally { db.close(); }
}
