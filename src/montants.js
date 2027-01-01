// Les montants sans limite (règles 9, « la pièce durable », § 3.3 de MONNAIE-IMMORTELLE.md). Module pur : aucun import,
// aucune horloge, aucun hasard ; il tourne tel quel dans Node et dans le navigateur.
//   · Jusqu'aux règles 8, un montant est un nombre JavaScript entier, sous 2⁵³ (l'offre, 10¹⁵ grains, en est à 1/9) : une
//     redénomination (tous les montants multipliés par 10^k) serait impossible. Ces règles se rejouent à l'identique.
//   · À partir des règles 9, un montant est un BigInt dans le code, une CHAÎNE DÉCIMALE CANONIQUE dans le JSON (« 0 », ou un
//     chiffre de 1 à 9 suivi de chiffres : ni signe, ni espace, ni zéro devant, ni exposant) et du TEXT dans SQLite. Toute
//     somme et toute comparaison passent par BigInt, jamais par les nombres de SQLite (ses entiers s'arrêtent à 2⁶³, et un
//     TEXT comparé à un nombre s'y compare comme un texte).
//   · À l'entrée (le corps d'un acte signé), un nombre JSON entier sûr est encore accepté pour les anciens kits ; tout ce
//     que le Pays écrit (état, données des propositions, réponses, entêtes des blocs) est en chaîne canonique.
// ⚠️ SQLite lie un nombre JavaScript comme un réel : écrit dans une colonne TEXT, 5 devient « 5.0 ». En règles 9, on
// n'écrit donc jamais un montant autrement qu'en chaîne (texteMontant) ; une chaîne « 5.0 » relue serait refusée par
// versGrains, jamais lue de travers.

export const FORME_MONTANT = /^(0|[1-9][0-9]*)$/;
// Le filet de sûreté : un BigInt qui sortirait par mégarde dans du JSON (une réponse) s'y écrit comme sa chaîne
// canonique, comme dans canonique(), au lieu de faire échouer JSON.stringify. Avant les règles 9, il n'y en a jamais.
if (typeof BigInt.prototype.toJSON !== 'function') Object.defineProperty(BigInt.prototype, 'toJSON', { value() { return this.toString(); }, writable: true, configurable: true });
// Une borne de longueur, contre un « montant » de mille chiffres qui ferait travailler BigInt pour rien : 10⁷⁸ grains,
// c'est 10⁶³ fois l'offre d'aujourd'hui (assez pour toutes les redénominations imaginables).
export const CHIFFRES_MAX = 78;
const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });

// Un montant écrit par le Pays (chaîne canonique, BigInt, ou entier sûr) → BigInt. Lève une erreur sur toute autre forme.
export function versGrains(x) {
  if (typeof x === 'bigint') return x;
  if (typeof x === 'number' && Number.isSafeInteger(x)) return BigInt(x);
  if (typeof x === 'string' && x.length <= CHIFFRES_MAX && FORME_MONTANT.test(x)) return BigInt(x);
  if (typeof x === 'string' && x.length <= CHIFFRES_MAX + 1 && /^-[1-9][0-9]*$/.test(x)) return BigInt(x);   // un solde négatif n'existe pas, mais une différence peut l'être
  throw erreur(`Montant illisible : ${typeof x === 'string' ? `« ${x.slice(0, 20)} »` : typeof x}.`, 500);
}
// La chaîne canonique d'un montant (pour le JSON et pour SQLite).
export const texteMontant = (g) => versGrains(g).toString();
// Un montant reçu dans le corps d'un acte (règles 9) : chaîne canonique, ou nombre entier sûr. min, max : BigInt ou nombres.
export function lireMontant(v, champ = 'Montant', { min = 0n, max = null } = {}) {
  let g;
  if (typeof v === 'string') {
    if (v.length > CHIFFRES_MAX || !FORME_MONTANT.test(v)) throw erreur(`${champ} : un nombre entier de grains, écrit en chiffres (« 1500000 »), sans signe, sans espace ni zéro devant.`);
    g = BigInt(v);
  } else if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) g = BigInt(v);
  else if (typeof v === 'bigint' && v >= 0n) g = v;
  else throw erreur(`${champ} : un nombre entier de grains, de préférence en chaîne décimale (« 1500000 »).`);
  if (g < BigInt(min)) throw erreur(`${champ} : ${BigInt(min) === 1n ? 'au moins 1 grain' : `au moins ${min} grains`}.`);
  if (max != null && g > BigInt(max)) throw erreur(`${champ} : ${max} grains au plus.`);
  return g;
}
export const mini = (a, b) => (a < b ? a : b);
export const maxi = (a, b) => (a > b ? a : b);
export const somme = (l) => l.reduce((s, x) => s + versGrains(x), 0n);
// ⌊a × b / c⌋, exact.
export const quotientGrand = (a, b, c) => (versGrains(a) * versGrains(b)) / versGrains(c);

// grains → « 1 234,5 » (l'affichage), pour un nombre, un BigInt ou une chaîne canonique. parPiece : 1 000 000.
export function texteGrains(grains, parPiece = 1_000_000) {
  let g;
  try { g = typeof grains === 'number' ? BigInt(Math.trunc(Number.isFinite(grains) ? grains : 0)) : versGrains(grains ?? 0); } catch { g = 0n; }
  const p = BigInt(parPiece), signe = g < 0n ? '−' : '', a = g < 0n ? -g : g;
  const ent = (a / p).toString(), frac = (a % p).toString().padStart(String(parPiece).length - 1, '0').replace(/0+$/, '');
  return `${signe}${ent.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${frac ? `,${frac}` : ''}`;
}
// « 1,5 » (ou « 1.5 », ou 3) pièces → grains, en BigInt. Six décimales au plus ; la partie entière n'a pas de limite fixe
// (CHIFFRES_MAX). max : le plus grand montant permis (l'offre).
export function grainsDepuisTexteGrand(montant, { parPiece = 1_000_000, max = null } = {}) {
  const t = typeof montant === 'number' ? (Number.isSafeInteger(montant) ? String(montant) : '') : typeof montant === 'bigint' ? montant.toString() : String(montant ?? '').trim().replace(/[\s  ]/g, '');
  const d = String(parPiece).length - 1;
  const m = new RegExp(`^(\\d{1,${CHIFFRES_MAX - d}})(?:[.,](\\d{1,${d}}))?$`).exec(t);
  if (!m) throw erreur(`Montant : un nombre de pièces, comme « 1,5 » (${d} décimales au plus).`);
  const g = BigInt(m[1]) * BigInt(parPiece) + BigInt((m[2] || '').padEnd(d, '0') || '0');
  if (g < 1n || (max != null && g > BigInt(max))) throw erreur('Montant : au moins 1 grain (0,000001 pièce), et jamais plus que l’offre.');
  return g;
}

// ——— Les fonctions SQLite des montants (règles 9) ———
// Elles lisent des chaînes canoniques (ou des entiers) et rendent des chaînes canoniques : une somme, une différence, un
// produit ou une comparaison ne passent jamais par les entiers de SQLite. Déterministes, sans état : chaque nœud calcule
// pareil. NULL donne NULL (g_sum d'aucune ligne : « 0 »).
const lu = (x) => {
  if (typeof x === 'bigint') return x;
  if (typeof x === 'number') { if (!Number.isSafeInteger(x)) throw new Error('Montant non entier dans la base.'); return BigInt(x); }
  if (typeof x === 'string' && FORME_MONTANT.test(x)) return BigInt(x);
  if (typeof x === 'string' && /^-[1-9][0-9]*$/.test(x)) return BigInt(x);
  throw new Error(`Montant illisible dans la base : « ${String(x).slice(0, 20)} ».`);
};
export function installerFonctionsMontants(db) {
  const f = (nom, n, fn) => db.function(nom, { deterministic: true, useBigIntArguments: true, varargs: false }, fn);
  const nul = (...a) => a.some((x) => x === null || x === undefined);
  f('g_add', 2, (a, b) => (nul(a, b) ? null : (lu(a) + lu(b)).toString()));
  f('g_sub', 2, (a, b) => (nul(a, b) ? null : (lu(a) - lu(b)).toString()));
  f('g_mul', 2, (a, b) => (nul(a, b) ? null : (lu(a) * lu(b)).toString()));
  f('g_cmp', 2, (a, b) => (nul(a, b) ? null : (lu(a) < lu(b) ? -1 : lu(a) > lu(b) ? 1 : 0)));
  db.aggregate('g_sum', { start: () => 0n, step: (s, x) => (x === null || x === undefined ? s : s + lu(x)), result: (s) => s.toString(), deterministic: true, useBigIntArguments: true });
}

// ——— Le passage des montants en TEXT (au début des règles 9) ———
// Les colonnes de montants de chaque table de la pièce (et des modules qui en tiennent). Les tables neuves des règles 9
// (fonds, depenses_fonds, liberations) naissent déjà en TEXT. La loi foncière (lois_foncieres) garde ses entiers : elle
// mêle des montants et des nombres de jours ou de parcelles, et ses bornes dures (10 000 pièces au plus) la tiennent loin
// de 2⁵³ ; une redénomination la convertira avec sa propre version des règles.
export const TABLES_MONTANTS = Object.freeze({
  pieces_comptes: ['solde'], masse: ['offre'], sequestres: ['grains'], epoques: ['solde_debut', 'plafond', 'sorti'], sorties_tresor: ['grains'],
  parametres: ['valeur'], parametres_prevus: ['valeur'], politiques_comptes: ['plafond_jour', 'prochain_plafond'], depenses_jour: ['grains'],
  mouvements: ['grains'], transactions: ['grains', 'frais'], offres: ['prix'], commandes: ['prix'], delegations: ['plafond_jour'],
  parcelles: ['loyer_mois'], voeux: ['prix_max'],
  ameliorations: ['budget'], jalons: ['grains'], contributions: ['grains', 'reste'], primes_defis: ['grains'],
});
// Reconstruit chaque table dont une colonne de montant n'est pas encore TEXT : même définition (le type INTEGER de ces
// colonnes devient TEXT, leur « DEFAULT 0 » devient « DEFAULT '0' », leur « CHECK (… >= 0) » disparaît : le contrôle
// est dans mouvement()), mêmes lignes (CAST en TEXT : 5 devient « 5 »), mêmes index, mêmes déclencheurs, même compteur
// AUTOINCREMENT. Dans la transaction de l'acte qui ouvre les règles 9 (sa genèse, ou son acte « regles ») : à la source
// comme chez chaque miroir, au même acte, avec le même résultat. Une table déjà passée n'est pas touchée (idempotent).
export function retyperMontants(db, tables = TABLES_MONTANTS) {
  const q = (n) => `"${String(n).replace(/"/g, '""')}"`;
  const faits = [];
  for (const [t, colonnes] of Object.entries(tables)) {
    const def = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
    if (!def) continue;
    const infos = db.prepare(`PRAGMA table_info(${q(t)})`).all();
    const aChanger = colonnes.filter((c) => { const i = infos.find((x) => x.name === c); return i && String(i.type).toUpperCase() !== 'TEXT'; });
    if (!aChanger.length) continue;
    let sql = def.sql;
    for (const c of aChanger) {
      const re = new RegExp(`((?:^|[(,\\s])"?${c}"?\\s+)INTEGER((?:\\s+NOT\\s+NULL)?)(\\s+DEFAULT\\s+0)?(?:\\s+CHECK\\s*\\(\\s*${c}\\s*>=\\s*0\\s*\\))?`, 'i');
      if (!re.test(sql)) throw new Error(`Passage des montants en texte : la colonne ${t}.${c} n’a pas la forme attendue.`);
      sql = sql.replace(re, (_, avant, nn, defaut) => `${avant}TEXT${nn}${defaut ? " DEFAULT '0'" : ''}`);
    }
    const nouveau = `${t}__texte`;
    const corps = sql.slice(sql.indexOf('('));
    const index = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL ORDER BY name").all(t).map((x) => x.sql);
    const declencheurs = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ? ORDER BY name").all(t).map((x) => x.sql);
    const seq = db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'").get()
      ? db.prepare('SELECT seq FROM sqlite_sequence WHERE name = ?').get(t)?.seq ?? null : null;
    const noms = infos.map((i) => i.name);
    db.exec(`CREATE TABLE ${q(nouveau)} ${corps}`);
    db.exec(`INSERT INTO ${q(nouveau)} (${noms.map(q).join(', ')}) SELECT ${noms.map((n) => (aChanger.includes(n) ? `CAST(${q(n)} AS TEXT)` : q(n))).join(', ')} FROM ${q(t)} ORDER BY rowid`);
    db.exec(`DROP TABLE ${q(t)}`);
    // legacy_alter_table : le renommage ne relit pas tout le schéma (des centaines de déclencheurs) ; ceux de cette table
    // ont disparu avec elle et sont recréés juste après, tels qu'ils étaient.
    db.exec('PRAGMA legacy_alter_table = ON');
    try { db.exec(`ALTER TABLE ${q(nouveau)} RENAME TO ${q(t)}`); } finally { db.exec('PRAGMA legacy_alter_table = OFF'); }
    for (const s of index) db.exec(s);
    for (const s of declencheurs) db.exec(s);
    if (seq !== null) db.prepare('UPDATE sqlite_sequence SET seq = ? WHERE name = ?').run(seq, t);
    faits.push(t);
  }
  return faits;
}
