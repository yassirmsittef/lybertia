// Le site public dans les langues de l'interface (D59). La page se rend en anglais ; chaque phrase est ensuite remplacée par
// sa traduction (src/langues/<langue>.json, partie « site »). Trois garanties :
//   · ce qui vient des citoyens, des réglages ou du journal (tout ce qui passe par h(), les nombres, les dates) est marqué au
//     rendu : c'est un trou de la phrase, jamais traduit, jamais pris pour du texte du site ;
//   · les balises d'une phrase (un lien, un mot en gras) sont remises telles quelles : une traduction n'apporte aucun HTML ;
//   · une phrase sans traduction reste en anglais, et elle le dit (lang="en").
// Clé d'une phrase : « Read <a0>the log</a0>, then <c1>: {0} », où <c1> est un bloc <code> et {0} un trou.
import { INTERFACES } from './guichet/langue.js';

const DEBUT = '\u0001', FIN = '\u0002';
let rendu = null;   // la langue du rendu en cours (le rendu d'une page est synchrone)
export const marquer = (x) => (rendu ? `${DEBUT}${String(x).replaceAll(DEBUT, '').replaceAll(FIN, '')}${FIN}` : x);
// La forme des dates et des nombres du rendu en cours.
export const localeDuSite = (l) => (rendu ? INTERFACES[rendu].locale : l === 'fr' ? 'fr-CH' : 'en-GB');
export const virguleDuSite = (l) => (rendu ? INTERFACES[rendu].virgule : l === 'fr');
export function rendreEn(langue, f) { const avant = rendu; rendu = langue; try { return f(); } finally { rendu = avant; } }

const EN_LIGNE = new Set(['a', 'b', 'i', 'em', 'strong', 'span', 'small', 'sup', 'sub', 'br', 'code', 'input']);
const OPAQUES = new Set(['script', 'style', 'pre']);
const echapper = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const lettres = (t) => /\p{L}{2}/u.test(t);
// html → des morceaux : { balise, nom, ferme, texte }.
function* morceaux(html) {
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|<!DOCTYPE[^>]*>/gi;
  let i = 0;
  for (let m; (m = re.exec(html));) {
    if (m.index > i) yield { texte: html.slice(i, m.index) };
    i = re.lastIndex;
    const nom = (m[2] ?? '').toLowerCase();
    // Un bloc opaque (un script, un style, un exemple de code) ou marqué translate="no" : gardé entier.
    if (!m[1] && (OPAQUES.has(nom) || nom === 'code' || / translate="no"/.test(m[3] ?? ''))) {
      const fin = new RegExp(`</?${nom}\\b[^>]*>`, 'gi'); fin.lastIndex = i;
      let p = 1; for (let x; p && (x = fin.exec(html));) { p += x[0][1] === '/' ? -1 : 1; i = fin.lastIndex; }
      re.lastIndex = i;
      yield { balise: html.slice(m.index, i), nom, entier: true };
      continue;
    }
    yield { balise: m[0], nom, ferme: Boolean(m[1]) };
  }
  if (i < html.length) yield { texte: html.slice(i) };
}
// Une suite de morceaux en ligne → sa clé, et de quoi la remplir.
function phrase(suite) {
  let cle = '';
  const trous = [], balises = new Map(), pile = [];
  let n = 0;
  for (const x of suite) {
    if (x.texte !== undefined) { cle += x.texte.replace(/\u0001([\s\S]*?)\u0002/g, (_, v) => { trous.push(v); return `{${trous.length - 1}}`; }); continue; }
    if (x.entier || x.nom === 'br' || x.nom === 'input') { const k = `<${x.nom === 'code' ? 'c' : x.nom}${n}>`; n += 1; balises.set(k, x.balise); cle += k; continue; }
    if (!x.ferme) { const k = `${x.nom}${n}`; n += 1; pile.push(k); balises.set(`<${k}>`, x.balise); cle += `<${k}>`; continue; }
    const k = pile.pop();
    if (!k) return null;
    balises.set(`</${k}>`, x.balise); cle += `</${k}>`;
  }
  return pile.length ? null : { cle, trous, balises };
}
const ENTITES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': '\u00a0' };
const clair = (t) => t.replace(/&(?:amp|lt|gt|quot|nbsp|#39);/g, (e) => ENTITES[e]);
// La traduction, en HTML : son texte est échappé ; seules les balises et les trous de la phrase d'origine y reviennent, et tous
// doivent y être (une traduction qui perd un lien, ou en invente un, est refusée : la phrase reste en anglais).
function rendre(traduction, p) {
  const vus = new Set(), r = traduction.split(/(<\/?[a-z]+\d+>|\{\d{1,2}\})/).map((x) => {
    if (p.balises.has(x)) { vus.add(x); return p.balises.get(x); }
    const t = /^\{(\d{1,2})\}$/.exec(x);
    return t && Number(t[1]) < p.trous.length ? p.trous[Number(t[1])] : echapper(x);
  }).join('');
  return vus.size === p.balises.size ? r : null;
}
// La phrase entière, sans ce qui ne dit rien au traducteur : une seule balise autour (« <a0>Home</a0> ») ; dans un titre de page,
// le nom du pays qui le suit (« The coin · {0} »).
export function trouver(dico, cle, manque) {
  const nue = /^<([a-z]+0)>((?:(?!<\/?\1>)[\s\S])*)<\/\1>$/.exec(cle), titre = /^([\s\S]+) · \{0\}$/.exec(cle);
  if (nue) { const x = trouver(dico, nue[2], manque); return x === null ? null : `<${nue[1]}>${x}</${nue[1]}>`; }
  if (titre && !/[<{]/.test(titre[1])) { const x = trouver(dico, titre[1], manque); return x === null ? null : `${x} · {0}`; }
  if (!/\p{L}{2}/u.test(cle.replace(/<[^>]*>|\{\d+\}/g, ''))) return cle;
  if (Object.hasOwn(dico, cle)) return dico[cle];
  manque(cle);
  return null;
}
const normale = (t) => clair(t).replace(/[ \t\r\n]+/g, ' ');
// traduireHtml(html, langue, dico, manque) : la page anglaise, dans la langue. manque(clé) : une phrase sans traduction.
export function traduireHtml(html, dico, manque = () => {}) {
  let sortie = '', suite = [];
  const vider = () => {
    if (!suite.length) return;
    const brut = suite.map((x) => x.texte ?? x.balise).join('');
    const [, avant, , apres] = /^(\s*)([\s\S]*?)(\s*)$/.exec(brut);
    // Les blancs du bord restent ; la phrase se cherche sans eux.
    const p = lettres(brut.replace(/\u0001[\s\S]*?\u0002|<[^>]*>/g, '')) ? phrase(suite) : null;
    let r = null, cle = null;
    if (p) {
      cle = normale(p.cle).trim();
      const x = trouver(dico, cle, manque);
      if (x !== null) r = rendre(x, p);
    }
    sortie += r === null ? (p ? `${avant}<span lang="en" dir="ltr">${brut.trim()}</span>${apres}` : brut) : `${avant}${r}${apres}`;
    suite = [];
  };
  let dansTexte = null;   // un élément qui n'accepte aucune balise (title, option, textarea)
  for (const x of morceaux(html)) {
    if (x.texte !== undefined || (EN_LIGNE.has(x.nom) && !dansTexte)) { suite.push(x); continue; }
    if (dansTexte && x.ferme && x.nom === dansTexte) {
      const t = suite.map((y) => y.texte ?? y.balise).join(''), p = phrase([{ texte: t }]), cle = normale(p.cle).trim();
      if (!lettres(cle.replace(/\{\d+\}/g, ''))) sortie += t; else { const y = trouver(dico, cle, manque); sortie += (y === null ? null : rendre(y, p)) ?? t; }
      suite = []; dansTexte = null; sortie += x.balise; continue;
    }
    vider();
    if (!x.ferme && ['title', 'option', 'textarea', 'text'].includes(x.nom)) dansTexte = x.nom;
    sortie += x.balise ?? '';
  }
  vider();
  // Les attributs lus à voix haute ou montrés (aria-label, la description de la page).
  sortie = sortie.replace(/( aria-label="| placeholder="|<meta name="description" content=")([^"]*)"/g, (tout, a, v) => {
    const p = phrase([{ texte: v }]), cle = normale(p.cle).trim();
    if (!lettres(cle.replace(/\{\d+\}/g, ''))) return tout;
    const y = trouver(dico, cle, manque);
    return y === null ? tout : `${a}${(rendre(y, p) ?? v).replace(/"/g, '&quot;')}"`;
  });
  return sortie.replace(/[\u0001\u0002]/g, '');
}
