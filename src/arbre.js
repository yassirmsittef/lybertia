// L'arbre de Merkle du Pays (SPECIFICATION-V2.md, § M9 et § M10) : l'arbre de la RFC 6962, mais en SHA-512.
//   · une feuille vaut H(0x00 ‖ donnée), un nœud H(0x01 ‖ gauche ‖ droite) ; un arbre vide vaut H() ; on coupe à la plus
//     grande puissance de 2 strictement inférieure au nombre de feuilles, et AUCUNE feuille n'est dupliquée (pas le piège
//     de Bitcoin, où [a, b, c] et [a, b, c, c] ont la même racine) ;
//   · une preuve d'inclusion est le chemin de la RFC (les voisins, de la feuille vers la racine), vérifié par l'algorithme
//     de la RFC 9162 (§ 2.1.3.2), qui refuse un indice, une taille ou une longueur de chemin qui ne collent pas.
// Ce module sert à deux choses :
//   1. la racine des transactions d'un bloc (MTH des txid) ;
//   2. la racine d'état, unique et INCRÉMENTALE : chaque ligne d'une table commune devient une feuille, rangée dans l'un
//      des 4 096 « paniers » d'après sa clé primaire ; le hachage d'un panier ne dépend que de ses feuilles, et la racine
//      est le MTH des 4 096 paniers. Changer une ligne ne recalcule que son panier et 12 nœuds. La preuve d'un compte est
//      le contenu de son panier et un chemin de 12 hachages.
// Pas de cryptographie maison : seulement SHA-512 (node:crypto), assemblé comme la RFC le dit.
// Les hachages sortent en base64url sans « = » (§ 0.3) ; on les accepte aussi en octets bruts.
import { createHash } from 'node:crypto';
import { canonique } from './signature.js';
import { CLES_PRIMAIRES } from './socle.js';

const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });

export const HACHAGE = 'sha512';
export const OCTETS_HACHAGE = 64;
export const BITS_PANIER = 12;
export const PANIERS = 4096;                     // 2^12 : l'arbre des paniers est complet, de hauteur 12
export const PREFIXES = {
  feuille: 'pays:feuille:v1\0', cle: 'pays:cle:v1\0', panier: 'pays:panier:v1\0',
};

const b64 = (b) => Buffer.from(b).toString('base64url');
// Une donnée de feuille : des octets, ou un texte (pris en UTF-8).
function donneeEnOctets(d) {
  if (d instanceof Uint8Array) return d;
  if (typeof d === 'string') return Buffer.from(d, 'utf8');
  throw erreur('Une feuille de l’arbre est faite d’octets ou de texte.');
}
// Un hachage reçu : 64 octets bruts, ou leur écriture base64url exacte (aucune autre écriture du même hachage n'est admise).
function lireHachage(h, taille = OCTETS_HACHAGE) {
  if (h instanceof Uint8Array) { if (h.length !== taille) return null; return Buffer.from(h); }
  if (typeof h !== 'string' || !/^[A-Za-z0-9_-]*$/.test(h)) return null;
  const b = Buffer.from(h, 'base64url');
  return b.length === taille && b.toString('base64url') === h ? b : null;
}

// ——— L'arbre de la RFC 6962, pour une fonction de hachage donnée ———
// Le Pays n'utilise que SHA-512. Le paramètre n'existe que pour rejouer les vecteurs publiés de la RFC (SHA-256).
const plusGrandePuissanceDeDeuxSous = (n) => { let k = 1; while (k * 2 < n) k *= 2; return k; };

export function arbreMerkle(hachage = HACHAGE) {
  const taille = createHash(hachage).digest().length;
  const H = (...parties) => { const h = createHash(hachage); for (const p of parties) h.update(p); return h.digest(); };
  const F = (d) => H(Buffer.from([0x00]), d);
  const N = (g, d) => H(Buffer.from([0x01]), g, d);

  // MTH sur les hachages de feuilles f[debut..fin[.
  function mth(f, debut, fin) {
    const n = fin - debut;
    if (n === 1) return f[debut];
    const k = plusGrandePuissanceDeDeuxSous(n);
    return N(mth(f, debut, debut + k), mth(f, debut + k, fin));
  }
  // PATH(m, D[debut..fin[) de la RFC 6962 (§ 2.1.1) : les voisins, du plus profond au plus haut.
  function chemin(f, m, debut, fin) {
    const n = fin - debut;
    if (n === 1) return [];
    const k = plusGrandePuissanceDeDeuxSous(n);
    return m < debut + k ? [...chemin(f, m, debut, debut + k), mth(f, debut + k, fin)] : [...chemin(f, m, debut + k, fin), mth(f, debut, debut + k)];
  }
  const feuilles = (donnees) => {
    if (!Array.isArray(donnees)) throw erreur('Il faut une liste de feuilles.');
    return donnees.map((d) => F(donneeEnOctets(d)));
  };
  const indiceValide = (i, n) => Number.isSafeInteger(i) && i >= 0 && i < n;

  return {
    taille,
    feuille: (d) => b64(F(donneeEnOctets(d))),
    noeud: (g, d) => {
      const a = lireHachage(g, taille), b = lireHachage(d, taille);
      if (!a || !b) throw erreur('Un nœud de l’arbre se fait de deux hachages.');
      return b64(N(a, b));
    },
    // La racine (MTH) d'une liste de données. Une liste vide vaut H() : le hachage de rien.
    racine(donnees) {
      const f = feuilles(donnees);
      return b64(f.length ? mth(f, 0, f.length) : H());
    },
    // Le chemin d'inclusion de la feuille n° indice (à partir de 0).
    chemin(donnees, indice) {
      const f = feuilles(donnees);
      if (!indiceValide(indice, f.length)) throw erreur(`Pas de feuille n° ${indice} dans un arbre de ${f.length} feuilles.`);
      return chemin(f, indice, 0, f.length).map(b64);
    },
    // Vérifie qu'une donnée est la feuille n° indice d'un arbre de « tailleArbre » feuilles de racine donnée.
    // RFC 9162, § 2.1.3.2. Ne lève jamais : une preuve illisible ou fausse rend false.
    verifier(donnee, indice, tailleArbre, chemin, racine) {
      try {
        if (!indiceValide(indice, tailleArbre) || !Array.isArray(chemin)) return false;
        const attendue = lireHachage(racine, taille);
        if (!attendue) return false;
        let fn = indice, sn = tailleArbre - 1, r = F(donneeEnOctets(donnee));
        for (const brut of chemin) {
          const p = lireHachage(brut, taille);
          if (!p || sn === 0) return false;
          if (fn % 2 === 1 || fn === sn) {
            r = N(p, r);
            if (fn % 2 === 0) while (fn % 2 === 0 && fn !== 0) { fn = Math.floor(fn / 2); sn = Math.floor(sn / 2); }
          } else r = N(r, p);
          fn = Math.floor(fn / 2); sn = Math.floor(sn / 2);
        }
        return sn === 0 && r.equals(attendue);
      } catch { return false; }
    },
  };
}

// L'arbre du Pays : SHA-512.
const ARBRE = arbreMerkle(HACHAGE);
export const hacherFeuille = ARBRE.feuille;
export const hacherNoeud = ARBRE.noeud;
export const racineMerkle = ARBRE.racine;
export const cheminInclusion = ARBRE.chemin;
export const verifierInclusion = ARBRE.verifier;

// ——— Les paniers de l'état (§ M9) ———
const sha512 = (...parties) => { const h = createHash(HACHAGE); for (const p of parties) h.update(p); return h.digest(); };
const SEPARATEUR = Buffer.from([0]);
function nomDeTable(table) {
  if (typeof table !== 'string' || !table || table.includes('\0') || !table.isWellFormed()) throw erreur('Nom de table non valide pour l’arbre d’état.');
  return Buffer.from(table, 'utf8');
}
// La clé primaire d'une ligne : toujours une liste de valeurs, comme json_array(pk1, …) dans les déclencheurs.
function cleEnOctets(cle) {
  if (!Array.isArray(cle) || !cle.length) throw erreur('La clé primaire d’une ligne est une liste non vide de valeurs (comme json_array(pk1, …)).');
  return Buffer.from(canonique(cle), 'utf8');
}

// Le hachage d'une ligne (une feuille de l'état) : SHA-512("pays:feuille:v1\0" ‖ table ‖ "\0" ‖ canonique(ligne projetée)).
// La projection (TABLES_COMMUNES[v]) est faite par l'appelant : ce module hache ce qu'on lui donne.
export function hacherLigne(table, ligne) {
  if (ligne === null || typeof ligne !== 'object') throw erreur('Une ligne de l’état est un objet ou une liste.');
  return b64(sha512(Buffer.from(PREFIXES.feuille), nomDeTable(table), SEPARATEUR, Buffer.from(canonique(ligne), 'utf8')));
}
// Le panier d'une ligne : les 12 premiers bits de SHA-512("pays:cle:v1\0" ‖ table ‖ "\0" ‖ canonique(clé primaire)).
export function panierDe(table, cle) {
  const h = sha512(Buffer.from(PREFIXES.cle), nomDeTable(table), SEPARATEUR, cleEnOctets(cle));
  return (h[0] << 4) | (h[1] >> 4);
}

// Range les feuilles d'un panier par (table, clé), comparées en octets ; refuse un doublon. Rend une nouvelle liste.
function trierFeuilles(feuilles) {
  if (!Array.isArray(feuilles)) throw erreur('Le contenu d’un panier est une liste de feuilles.');
  const rangees = feuilles.map((f) => {
    if (!f || typeof f !== 'object') throw erreur('Feuille de panier illisible.');
    const h = lireHachage(f.h);
    if (!h) throw erreur('Feuille de panier sans hachage valide.');
    return { table: f.table, cle: f.cle, h, t: nomDeTable(f.table), k: cleEnOctets(f.cle) };
  });
  rangees.sort((a, b) => Buffer.compare(a.t, b.t) || Buffer.compare(a.k, b.k));
  for (let i = 1; i < rangees.length; i += 1) {
    if (!Buffer.compare(rangees[i - 1].t, rangees[i].t) && !Buffer.compare(rangees[i - 1].k, rangees[i].k)) throw erreur(`Deux feuilles pour la même ligne (${rangees[i].table} ${canonique(rangees[i].cle)}).`);
  }
  return rangees;
}
const hachagePanierBrut = (rangees) => sha512(Buffer.from(PREFIXES.panier), ...rangees.map((f) => f.h));
// Le hachage d'un panier : SHA-512("pays:panier:v1\0" ‖ hachages des feuilles triés par (table, clé) en octets).
// feuilles : [{ table, cle: [..], h }], dans n'importe quel ordre. Un panier vide vaut SHA-512("pays:panier:v1\0").
export const hacherPanier = (feuilles) => b64(hachagePanierBrut(trierFeuilles(feuilles)));
export const PANIER_VIDE = hacherPanier([]);

// La racine des paniers, calculée de zéro par le MTH de la RFC sur les 4 096 hachages de paniers (en octets).
export function racinePaniers(hachages) {
  if (!Array.isArray(hachages) || hachages.length !== PANIERS) throw erreur(`Il faut exactement ${PANIERS} hachages de paniers.`);
  return racineMerkle(hachages.map((h) => { const b = lireHachage(h); if (!b) throw erreur('Hachage de panier non valide.'); return b; }));
}

// La racine complète de l'état, recalculée de zéro (le contrôle quotidien du Worker, et la référence des tests).
// lignes : [{ table, cle: [..], ligne }]. Rend { racine, paniers: [4 096 hachages] }.
export function racineComplete(lignes) {
  const contenu = Array.from({ length: PANIERS }, () => []);
  for (const { table, cle, ligne } of lignes) contenu[panierDe(table, cle)].push({ table, cle, h: hacherLigne(table, ligne) });
  const paniers = contenu.map(hacherPanier);
  return { racine: racinePaniers(paniers), paniers };
}

// ——— L'arbre des paniers, tenu à jour ———
// 4 096 feuilles (les hachages de paniers), 12 niveaux. Changer un panier recalcule 12 nœuds. On peut le créer depuis la
// table etat_paniers (4 096 hachages dans l'ordre), ou vide.
export function creerArbrePaniers(hachages = null) {
  const depart = hachages ?? Array(PANIERS).fill(PANIER_VIDE);
  if (!Array.isArray(depart) || depart.length !== PANIERS) throw erreur(`Il faut exactement ${PANIERS} hachages de paniers.`);
  const paniers = depart.map((h) => { const b = lireHachage(h); if (!b) throw erreur('Hachage de panier non valide.'); return b; });
  // niveaux[0] : les feuilles H(0x00 ‖ panier) ; niveaux[12] : la racine.
  const niveaux = [paniers.map((p) => sha512(Buffer.from([0x00]), p))];
  for (let n = 1; n <= BITS_PANIER; n += 1) {
    const dessous = niveaux[n - 1], ici = [];
    for (let i = 0; i < dessous.length; i += 2) ici.push(sha512(Buffer.from([0x01]), dessous[i], dessous[i + 1]));
    niveaux.push(ici);
  }
  const indice = (i) => { if (!Number.isSafeInteger(i) || i < 0 || i >= PANIERS) throw erreur(`Pas de panier n° ${i} (de 0 à ${PANIERS - 1}).`); return i; };
  return {
    // Remplace le hachage du panier n° i et remonte jusqu'à la racine (12 nœuds).
    mettreAJour(i, h) {
      indice(i);
      const b = lireHachage(h);
      if (!b) throw erreur('Hachage de panier non valide.');
      paniers[i] = b;
      niveaux[0][i] = sha512(Buffer.from([0x00]), b);
      for (let n = 1, j = i; n <= BITS_PANIER; n += 1) {
        j = Math.floor(j / 2);
        niveaux[n][j] = sha512(Buffer.from([0x01]), niveaux[n - 1][2 * j], niveaux[n - 1][2 * j + 1]);
      }
    },
    panier: (i) => b64(paniers[indice(i)]),
    paniers: () => paniers.map(b64),
    racine: () => b64(niveaux[BITS_PANIER][0]),
    // Le chemin du panier n° i : ses 12 voisins, du bas vers le haut (le même que cheminInclusion sur les 4 096 paniers).
    chemin(i) {
      indice(i);
      const c = [];
      for (let n = 0, j = i; n < BITS_PANIER; n += 1, j = Math.floor(j / 2)) c.push(b64(niveaux[n][j ^ 1]));
      return c;
    },
  };
}

// ——— L'état incrémental, en mémoire ———
// Le même mécanisme que les tables etat_sales / etat_feuilles / etat_paniers : on pose ou retire des lignes (les « sales »),
// et la racine ne recalcule que les paniers touchés. Sert au miroir léger, aux outils et aux tests ; le Relais tiendra les
// mêmes calculs dans SQLite (hacherLigne, panierDe, hacherPanier, creerArbrePaniers).
export function creerEtatIncremental() {
  const parPanier = Array.from({ length: PANIERS }, () => new Map());   // panier → (clé de rangement → feuille)
  const sales = new Set();
  const arbre = creerArbrePaniers();
  const rangement = (table, cle) => `${table}\0${canonique(cle)}`;
  const vider = () => {
    for (const p of [...sales].sort((a, b) => a - b)) arbre.mettreAJour(p, hacherPanier([...parPanier[p].values()]));
    sales.clear();
  };
  return {
    // Pose une ligne (ou la retire si ligne === null).
    poser(table, cle, ligne) {
      const p = panierDe(table, cle), k = rangement(table, cle);
      if (ligne === null) parPanier[p].delete(k);
      else parPanier[p].set(k, { table, cle: structuredClone(cle), h: hacherLigne(table, ligne), ligne: structuredClone(ligne) });
      sales.add(p);
    },
    racine() { vider(); return arbre.racine(); },
    // La preuve d'une ligne (présente ou absente) : son panier, le contenu du panier et le chemin de 12 hachages.
    preuve(table, cle) {
      vider();
      const p = panierDe(table, cle);
      const lignes = new Map([...parPanier[p].values()].map((f) => [rangement(f.table, f.cle), f.ligne]));
      const feuilles = trierFeuilles([...parPanier[p].values()]).map(({ table: t, cle: c, h }) => ({ table: t, cle: c, h: b64(h), ligne: lignes.get(rangement(t, c)) }));
      return { panier: p, feuilles, chemin: arbre.chemin(p) };
    },
  };
}

// Vérifie la preuve d'une ligne contre une racine d'état : le panier est le bon, la feuille y est (ou n'y est pas, si
// ligne === null : preuve d'absence), le panier se rehache à l'identique, et son chemin mène à la racine.
// Ne lève jamais : rend true ou false.
// Sixième audit : chaque feuille porte sa ligne, qui doit redonner son hachage, et dont les colonnes de clé primaire doivent
// redonner son étiquette (table, clé). Le hachage d'un panier ne contient que les hachages des feuilles : sans ce lien, un
// relais menteur renommait une feuille (même rang de tri) et prouvait qu'un compte existant n'existe pas, ou qu'il porte
// la ligne d'un autre. Une feuille n'est liée que si sa ligne porte toute sa clé. Les tables rangées par rowid n'ont pas de
// clé dans leur ligne ; P9 : la ligne d'un parrainage ne porte son numéro (« id ») qu'en règles 13. Une feuille non liée
// ne compte que par son hachage, et sa propre preuve est refusée. En règles 13, la preuve d'un parrainage est liée, et
// acceptée. Un relais menteur ne peut pas délier une feuille : une ligne sans sa clé ne redonne pas le hachage d'une
// feuille où la clé est écrite. clesPrimaires : celles du Pays (src/socle.js), ou celles d'un état d'essai.
export function verifierPreuveLigne({ table, cle, ligne, preuve, racine, clesPrimaires = CLES_PRIMAIRES }) {
  try {
    const { panier, feuilles, chemin } = preuve || {};
    if (!Number.isSafeInteger(panier) || panierDe(table, cle) !== panier || !Array.isArray(chemin) || chemin.length !== BITS_PANIER) return false;
    if (!Array.isArray(feuilles)) return false;
    const liee = (pk, l) => pk[0] !== 'rowid' && pk.every((c) => Object.hasOwn(l, c));
    for (const f of feuilles) {
      const pk = Object.hasOwn(clesPrimaires, String(f?.table)) ? clesPrimaires[f.table] : null;
      if (!pk || !f.ligne || typeof f.ligne !== 'object' || hacherLigne(f.table, f.ligne) !== f.h) return false;
      if (!liee(pk, f.ligne)) { if (f.table === table) return false; continue; }
      if (!Array.isArray(f.cle) || canonique(pk.map((c) => f.ligne[c])) !== canonique(f.cle)) return false;
    }
    const pkTable = Object.hasOwn(clesPrimaires, String(table)) ? clesPrimaires[table] : undefined;
    if (pkTable?.[0] === 'rowid' || (pkTable && ligne !== null && !liee(pkTable, ligne))) return false;
    const rangees = trierFeuilles(feuilles);
    if (rangees.some((f) => panierDe(f.table, f.cle) !== panier)) return false;
    const t = nomDeTable(table), k = cleEnOctets(cle);
    const trouvee = rangees.find((f) => !Buffer.compare(f.t, t) && !Buffer.compare(f.k, k));
    if (ligne === null ? trouvee : !trouvee || b64(trouvee.h) !== hacherLigne(table, ligne)) return false;
    return verifierInclusion(hachagePanierBrut(rangees), panier, PANIERS, chemin, racine);
  } catch { return false; }
}
