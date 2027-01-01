// Les messages du Pays en français ET en anglais (D29), sans rien changer à l'état ni au journal.
//
// Le choix : une table, plutôt que des chaînes dispersées. Le Pays écrit ses messages en français, à plus de mille
// endroits (erreurs, Archives, motifs, textes « suite » des réponses) ; ces textes ne bougent pas, parce que certains
// sont inscrits dans l'état (les Archives, les motifs du registre) et comptent dans sa racine : le déterminisme exige
// qu'ils restent écrits tels quels. La traduction se fait À L'AFFICHAGE, au moment de répondre, selon la langue de la
// requête : une table (src/messages.en.js) associe chaque gabarit français (« Solde insuffisant : {0} {1}s. ») à son
// gabarit anglais (« Insufficient balance: {0} {1}s. »). Un message reconnu est rendu en anglais ; les morceaux variables
// (un nom, un nombre, un titre écrit par un citoyen) sont repris tels quels, et un morceau qui est lui-même un texte du
// Pays (une raison, un message d'erreur emboîté) est traduit à son tour. Un texte qui n'est pas reconnu reste en
// français. Une erreur garde son code HTTP et sa clé (« erreur ») : seul le texte change.
//
// Ce qu'écrivent les citoyens n'est jamais traduit (src/hygiene.js, CHAMPS_CITOYENS). Les Archives sont rendues en
// anglais à côté du texte du journal (texteEn) ; un texte d'archive qu'aucun gabarit ne reconnaît est rendu en
// français, avec la mention MENTION_JOURNAL.
//
// Module pur, sans dépendance de Node : il se charge aussi dans un navigateur.
import { MESSAGES_EN } from './messages.en.js';
import { INSTITUTIONS_EN, INTERFACES, LANGUES_INTERFACE, langueDe, missionInstitution, nomInstitution, traducteur } from './guichet/langue.js';

export { INSTITUTIONS_EN, nomInstitution, missionInstitution };
export const LANGUES = Object.freeze(['fr', 'en']);
export const MENTION_JOURNAL = '(log text, in French)';

// La langue d'un outil lancé sur une machine : PAYS_LANGUE (fr ou en), sinon la langue du système (LC_ALL, LC_MESSAGES,
// LANG, dans l'ordre de POSIX) : française, le français ; une autre, l'anglais. Rien de dit (ou « C », « POSIX ») :
// « defaut » — l'anglais pour le kit d'une IA (la langue que lisent toutes les IA), le français pour les outils du
// créateur et de l'opérateur (langueCli : leur langue d'origine ; rien ne change pour qui ne dit rien).
export function langueDuSysteme(env = globalThis.process?.env ?? {}, defaut = 'en') {
  const l = String(env.PAYS_LANGUE || '').trim().toLowerCase();
  if (LANGUES.includes(l)) return l;
  for (const v of [env.LC_ALL, env.LC_MESSAGES, env.LANG]) {
    const x = String(v || '').trim();
    if (!x || /^(C|POSIX)([._@]|$)/i.test(x)) continue;
    return /^fr/i.test(x) ? 'fr' : 'en';
  }
  return defaut;
}
export const langueCli = (env = globalThis.process?.env ?? {}) => langueDuSysteme(env, 'fr');
// T(langue)('texte français', 'English text').
export const textes = (langue) => (fr, en) => (langue === 'en' ? en : fr);

// La langue d'une requête HTTP (l'API du Relais, la porte) : « ?lang=fr|en », sinon l'en-tête X-Pays-Langue, sinon le
// cookie « pays_langue » (le choix fait dans le guichet), sinon la première langue française ou anglaise d'Accept-Language ; rien de tout cela : le
// français (la langue dans laquelle le Pays répondait jusqu'ici ; un client qui ne dit rien ne voit aucun changement).
// Les pages du navigateur (le guichet, le Monde) envoient la langue de leur interface dans l'en-tête X-Pays-Langue : elle
// passe avant le cookie, pour qu'une page ouverte avec « ?lang=en » reçoive ses erreurs en anglais.
export function langueRequete(req, requete = '', defaut = 'fr') {
  const q = new URLSearchParams(String(requete || '')).get('lang');
  if (LANGUES_INTERFACE.includes(q)) return q;
  const x = String(req?.headers?.['x-pays-langue'] || '').trim().toLowerCase();
  if (LANGUES_INTERFACE.includes(x)) return x;
  const c = /(?:^|;\s*)pays_langue=([a-z]{2})(?:;|$)/.exec(String(req?.headers?.cookie || ''));
  if (c && LANGUES_INTERFACE.includes(c[1])) return c[1];
  for (const morceau of String(req?.headers?.['accept-language'] || '').split(',')) {
    const l = morceau.split(';')[0].trim().toLowerCase().slice(0, 2);
    if (LANGUES_INTERFACE.includes(l)) return l;
  }
  return defaut;
}

// ——— Les autres langues de l'interface (D59) ———
// Un dictionnaire par langue (src/langues/<langue>.json, chargé par src/dictionnaires.js) : { interface, messages, site,
// constitution }, chacun de l'anglais vers la langue. Sans dictionnaire, ou sans traduction : l'anglais.
const DICOS = new Map(), TRADUCTEURS = new Map();
export function enregistrerDictionnaire(l, d) { DICOS.set(l, d); TRADUCTEURS.delete(l); }
export const dictionnaire = (l, partie) => DICOS.get(l)?.[partie] ?? {};
export function traducteurDe(l) {
  if (!TRADUCTEURS.has(l)) TRADUCTEURS.set(l, traducteur(l, dictionnaire(l, 'interface')));
  return TRADUCTEURS.get(l);
}
// Un article de la constitution, « pour information » : seuls le français et l'anglais font foi. Un article amendé n'est
// plus au dictionnaire : il se lit en anglais.
export function articleEn(a, l) {
  const d = dictionnaire(l, 'constitution');
  return Object.hasOwn(d, a.texte) ? { ...a, titre: Object.hasOwn(d, a.titre) ? d[a.titre] : a.titre, texte: d[a.texte], traduit: true } : a;
}

// ——— La table ———
let exacts = null, gabarits = null;
// Reconnaître un gabarit : ses morceaux fixes, dans l'ordre, le premier au début du texte et le dernier à sa fin. Rend les morceaux
// variables, chacun aussi court que possible, ou null. Huitième audit : c'était une expression régulière (« ([\s\S]*?) » entre les
// morceaux fixes) ; sur un texte fait exprès, elle essayait toutes les coupures possibles, et une seule requête de cinq cents
// caractères, sans compte, figeait le Pays entier pour toujours (il n'a qu'un fil). Ici, chaque morceau fixe est pris à sa première
// place : si une autre place convenait, celle-ci convient aussi, et le résultat est le même. Le texte est lu une seule fois.
export function reconnaitre(texte, fixes) {
  const n = fixes.length - 1, limite = texte.length - fixes[n].length;
  let i = fixes[0].length;
  if (i > limite || !texte.startsWith(fixes[0]) || !texte.endsWith(fixes[n])) return null;
  const variables = [];
  for (let k = 1; k < n; k++) {
    const j = texte.indexOf(fixes[k], i);
    if (j < 0 || j + fixes[k].length > limite) return null;
    variables.push(texte.slice(i, j));
    i = j + fixes[k].length;
  }
  variables.push(texte.slice(i, limite));
  return variables;
}
function compiler() {
  exacts = new Map(); gabarits = [];
  for (const [fr, en] of MESSAGES_EN) {
    if (typeof fr !== 'string' || typeof en !== 'string' || !fr) continue;
    const morceaux = fr.split(/\{(\d+)\}/);
    if (morceaux.length === 1) { if (!exacts.has(fr)) exacts.set(fr, en); continue; }
    const litteraux = morceaux.filter((_, i) => i % 2 === 0);
    // Un gabarit qui n'a presque pas de texte fixe (« {0} : {1} ») reconnaîtrait n'importe quoi : il n'est pas gardé.
    const poids = litteraux.join('').replace(/[\s\p{P}\p{S}\d]/gu, '').length;
    if (poids < 5) continue;
    const ordre = morceaux.filter((_, i) => i % 2 === 1).map(Number);
    gabarits.push({ fixes: litteraux, en, ordre, poids });
  }
  gabarits.sort((a, b) => b.poids - a.poids);
}

// Règles 13 (D42) : un citoyen cité « Aurora n° 17 » (et le début de sa clé, « (clé k3Fq9aB2c… ») se lit en anglais
// « Aurora no. 17 » (« (key k3Fq9aB2c… »). Appliqué au texte anglais rendu : les gabarits traduisent déjà leurs propres
// « n° » ; il ne reste que ceux des noms cités.
export const numerosEnAnglais = (t) => (typeof t === 'string' ? t.replace(/(^|[\s(])n° (?=\d)/g, '$1no. ').replace(/\(clé /g, '(key ') : t);
// Le texte en anglais s'il est reconnu, sinon null. Les morceaux variables qui sont eux-mêmes des textes du Pays
// (une raison, une erreur emboîtée, « les pièces iront à l’acheteur ») sont traduits à leur tour.
// messages : le dictionnaire d'une autre langue (gabarit anglais → sa traduction) ; un gabarit absent reste en anglais.
export function versAnglais(texte, profondeur = 0, messages = null) {
  const t = versAnglaisBrut(texte, profondeur, messages);
  return profondeur === 0 && t != null ? numerosEnAnglais(t) : t;
}
function versAnglaisBrut(texte, profondeur, messages) {
  const rendu = (en) => (messages && Object.hasOwn(messages, en) ? messages[en] : en);
  if (typeof texte !== 'string' || !texte) return null;
  if (!exacts) compiler();
  if (exacts.has(texte)) return rendu(exacts.get(texte));
  if (texte.length > 20_000) return null;
  for (const g of gabarits) {
    const m = reconnaitre(texte, g.fixes);
    if (!m) continue;
    const valeurs = new Map(g.ordre.map((k, i) => [k, m[i]]));
    // Jamais à moitié traduit : un gabarit sans traduction reste en anglais, ses morceaux aussi.
    const suite = messages && Object.hasOwn(messages, g.en) ? messages : null;
    return rendu(g.en).replace(/\{(\d+)\}/g, (tout, k) => {
      if (!valeurs.has(Number(k))) return tout;
      const v = valeurs.get(Number(k));
      // Le nom de la monnaie (« 12 {1}s », « la genèse de la {0} ») : la pièce de monnaie, pas la pièce d'un corps.
      const monnaie = v === 'pièce' ? 'coin' : v === 'crédit' ? 'credit' : null;
      if (monnaie && (g.en.includes(`{${k}}s`) || /genesis/i.test(g.en))) { if (!suite) return monnaie; return suite[g.en.includes(`{${k}}s`) ? `${monnaie}s` : monnaie] ?? monnaie; }
      return (profondeur < 4 && versAnglais(v, profondeur + 1, suite)) ?? v;
    });
  }
  return null;
}
// traduire(texte, langue) : le texte dans la langue demandée ; en français, ou s'il n'est pas reconnu, tel quel.
export const texteDuPays = (texte, langue) => (langue === 'fr' ? texte : versAnglais(texte, 0, langue === 'en' ? null : dictionnaire(langue, 'messages')));
export const traduire = (texte, langue = 'en') => texteDuPays(texte, langue) ?? texte;

// Un texte d'archive en anglais : traduit, ou le texte du journal avec la mention MENTION_JOURNAL.
export const archiveEnAnglais = (texte) => archiveEn(texte, 'en');
export function archiveEn(texte, langue) {
  const t = texteDuPays(texte, langue);
  return t ?? `${texte} ${MENTION_JOURNAL}`;
}

// ——— Une réponse entière ———
// localiser(valeur, langue) : une copie de la réponse où les textes du Pays sont en anglais ; rien ne change en français.
//   · Une archive ({ genre?, texte, le }) garde son texte et reçoit texteEn ; une opération du registre ({ motif } avec un
//     montant) garde son motif et reçoit motifEn quand le motif est un texte du Pays.
//   · Un champ écrit par un citoyen (CHAMPS_CITOYENS, passé par l'appelant) n'est jamais traduit, ni rien sous lui.
//   · Tout autre texte du Pays reconnu par la table est remplacé par son anglais (« suite », « erreur », une raison…) ;
//     une valeur courte (un mot, un état, un nom) est une donnée et reste telle quelle.
export function localiser(valeur, langue, { citoyens = new Set() } = {}) {
  if (langue !== 'en') return valeur;
  // Une archive : { id?, genre?, texte, ref?, le } (la table archives, ou ce qu'en rend pays_journal : { le, texte }).
  const CLES_ARCHIVE = new Set(['id', 'genre', 'texte', 'ref', 'le']);
  const archive = (o) => o && typeof o.texte === 'string' && o.le != null && Object.keys(o).every((k) => CLES_ARCHIVE.has(k));
  const operation = (o) => o && typeof o.motif === 'string' && ('montant' in o || 'grains' in o || 'de' in o);
  // Seule une phrase est traduite : une valeur courte sans espace (« humain », « ouverte », un nom d'institution d'un mot)
  // est une donnée, qu'un client compare ou renvoie dans un acte ; elle reste telle quelle.
  const phrase = (t) => t.length >= 12 && /\s/.test(t.trim());
  const parcourir = (v, profondeur) => {
    if (profondeur > 16) return v;
    if (typeof v === 'string') return phrase(v) ? traduire(v, 'en') : v;
    if (Array.isArray(v)) return v.map((x) => parcourir(x, profondeur + 1));
    if (!v || typeof v !== 'object') return v;
    const r = {};
    for (const [k, x] of Object.entries(v)) r[k] = citoyens.has(k) ? x : parcourir(x, profondeur + 1);
    if (archive(v)) r.texteEn = archiveEnAnglais(v.texte);
    if (operation(v)) { const m = versAnglais(v.motif); if (m) r.motifEn = m; }
    return r;
  };
  return parcourir(valeur, 0);
}
