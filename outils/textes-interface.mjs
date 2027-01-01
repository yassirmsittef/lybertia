// Les textes de l'interface, lus dans le code (D59) : chaque appel t('français', 'English') — ou T(…) dans le portail — et
// chaque tr('English'). Sert aux essais (tests/douze-langues.test.js : chaque texte est traduit dans chaque langue) et à
// préparer une langue nouvelle (outils/traductions.mjs).
import { readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(fileURLToPath(new URL('.', import.meta.url)), '..');
// La fin d'un littéral (chaîne ou gabarit) qui commence en i.
export function finLitteral(s, i) {
  const q = s[i];
  for (let k = i + 1; k < s.length; k += 1) {
    if (s[k] === '\\') { k += 1; continue; }
    if (s[k] === q) return k + 1;
    if (q === '`' && s[k] === '$' && s[k + 1] === '{') k = finBloc(s, k + 1) - 1;
  }
  throw new Error(`Littéral sans fin : ${s.slice(i, i + 80)}`);
}
// La fin d'un bloc (…), […] ou {…} qui commence en i.
export function finBloc(s, i) {
  let p = 0;
  for (let k = i; k < s.length; k += 1) {
    const c = s[k];
    if (c === "'" || c === '"' || c === '`') { k = finLitteral(s, k) - 1; continue; }
    if (c === '/' && s[k + 1] === '/') { k = s.indexOf('\n', k); continue; }
    if (c === '/' && s[k + 1] === '*') { k = s.indexOf('*/', k) + 1; continue; }
    if (c === '/' && /[(,=:[!&|?{};]\s*$/.test(s.slice(Math.max(0, k - 3), k))) { let cl = false; for (k += 1; k < s.length; k += 1) { if (s[k] === '\\') { k += 1; continue; } if (s[k] === '[') cl = true; if (s[k] === ']') cl = false; if (s[k] === '/' && !cl) break; } continue; }
    if ('([{'.includes(c)) p += 1;
    if (')]}'.includes(c)) { p -= 1; if (p === 0) return k + 1; }
  }
  throw new Error(`Bloc sans fin : ${s.slice(i, i + 80)}`);
}
// Les arguments d'un appel dont la parenthèse ouvre en i : [{ debut, fin }].
export function argumentsDe(s, i) {
  const fin = finBloc(s, i), l = [];
  let d = i + 1;
  for (let k = d; k < fin - 1; k += 1) {
    const c = s[k];
    if (c === "'" || c === '"' || c === '`') { k = finLitteral(s, k) - 1; continue; }
    if ('([{'.includes(c)) { k = finBloc(s, k) - 1; continue; }
    if (c === ',') { l.push({ debut: d, fin: k }); d = k + 1; }
  }
  l.push({ debut: d, fin: fin - 1 });
  return l.filter((a) => s.slice(a.debut, a.fin).trim());
}
// Les littéraux de premier niveau d'un argument (les branches d'un « a ? b : c » comprises).
export function litteraux(s, { debut, fin }) {
  const l = [];
  for (let k = debut; k < fin; k += 1) {
    const c = s[k];
    if (c === "'" || c === '"' || c === '`') { const f = finLitteral(s, k); l.push({ debut: k, fin: f }); k = f - 1; } else if ('([{'.includes(c)) k = finBloc(s, k) - 1;
  }
  return l;
}
// Le texte clé d'un littéral : un gabarit donne « Word no. {0} ».
export function cleDe(s, { debut, fin }) {
  const brut = s.slice(debut, fin);
  // eslint-disable-next-line no-new-func
  const lire = (x) => Function(`"use strict"; return ${x}`)();
  if (brut[0] !== '`') return lire(brut);
  let r = '', n = 0;
  for (let k = 1; k < brut.length - 1; k += 1) {
    if (brut[k] === '\\') { r += lire(`\`${brut.slice(k, k + 2)}\``); k += 1; continue; }
    if (brut[k] === '$' && brut[k + 1] === '{') { k = finBloc(brut, k + 1) - 1; r += `{${n}}`; n += 1; continue; }
    r += brut[k];
  }
  return r;
}
export function appels(s, noms) {
  const l = [], re = new RegExp(`(^|[^\\w$.'’])(${noms.join('|')})\\(`, 'g');
  for (let m; (m = re.exec(s));) {
    const ligne = s.slice(s.lastIndexOf('\n', m.index) + 1, m.index);
    if (/^\s*\/\//.test(ligne) || /const $/.test(s.slice(m.index - 6, m.index + m[1].length))) continue;
    const p = m.index + m[0].length - 1;
    l.push({ nom: m[2], debut: m.index + m[1].length, args: argumentsDe(s, p) });
  }
  return l;
}
export const FICHIERS = Object.freeze({ 'src/guichet/guichet.js': ['t', 'tr'], 'src/guichet/langue.js': ['tr'], 'src/guichet/boite-web.js': ['t', 'tr'], 'src/guichet/vue-ia.js': ['t', 'tr'], 'src/guichet/cles-web.js': ['t', 'tr'], 'src/guichet/essai-navigateur.js': ['t', 'tr'], 'src/monde/monde.js': ['t', 'tr'], 'src/monde/vivre.js': ['t', 'tr'], 'src/monde/atelier.js': ['t', 'tr'], 'src/portail.js': ['T', 'tr'] });
// Les valeurs d'un objet ou d'un tableau écrit en dur : ses textes.
// eslint-disable-next-line no-new-func
const evaluer = (x) => { try { return Function(`"use strict"; return (${x})`)(); } catch { return null; } };
const plats = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(plats) : []);
// Les tables [français, anglais] : seul le second se traduit.
const PAIRES = ['ETATS_DEMANDE', 'ETATS_ECHANGE', 'COMMANDES', 'VERDICTS', 'MOTIFS_DITS', 'GENRES_TRAVAUX', 'CHAMPS_VOTE'];
// Rend Map(texte anglais → { fichiers, trous }) ; trous : l'expression de chaque {i}, pour le traducteur. Un pluriel : « sale|sales ».
export function textesDuCode() {
  const r = new Map();
  const garder = (k, f, trous = []) => { if (!/\p{L}{2}/u.test(k.replace(/\{\d+\}/g, '')) ) return; if (!r.has(k)) r.set(k, { fichiers: new Set(), trous }); r.get(k).fichiers.add(f); };
  for (const [f, noms] of Object.entries(FICHIERS)) {
    const s = readFileSync(join(RACINE, f), 'utf8');
    const litteral = (x) => { const b = s.slice(x.debut, x.fin), trous = []; if (b[0] === '`') for (let k = 1; k < b.length; k += 1) if (b[k] === '$' && b[k + 1] === '{') { const e = finBloc(b, k + 1); trous.push(b.slice(k + 2, e - 1)); k = e - 1; } garder(cleDe(s, x), f, trous); };
    for (const a of f.endsWith('langue.js') ? [] : appels(s, noms)) { const arg = a.nom === 'tr' ? a.args[0] : a.args[1]; if (arg) for (const x of litteraux(s, arg)) litteral(x); }
    for (const a of appels(s, ['pluriel', 'pl'])) {
      const l = a.args.slice(1).map((g) => litteraux(s, g)[0]).filter(Boolean).map((x) => cleDe(s, x));
      if (l.length === 2) garder(f.endsWith('portail.js') && a.nom === 'pl' ? `${l[1]}|${l[1] === 'present' ? l[1] : `${l[1]}s`}` : l.join('|'), f);
    }
    for (const m of s.matchAll(new RegExp(`(\\w+_EN|${PAIRES.join('|')}) = (?:Object\\.freeze\\()?(?=[[{'])`, 'g'))) {
      const d = m.index + m[0].length, brut = s.slice(d, s[d] === "'" ? finLitteral(s, d) : finBloc(s, d)), v = evaluer(brut);
      if (m[1] === 'INSTITUTIONS_EN') for (const [nom, , mission] of Object.values(v)) { garder(nom, f); garder(mission, f); }
      else if (PAIRES.includes(m[1])) for (const x of Object.values(v)) garder(x[1], f);
      else if (v) for (const x of plats(v)) garder(x, f);
      else for (const x of brut.matchAll(/=> (?:mt)?(?=['`])/g)) { const k = d + x.index + x[0].length; litteral({ debut: k, fin: finLitteral(s, k) }); }
    }
    for (const m of s.matchAll(/\b(?:en|EN)\s+\? (?=[[{])/g)) { const d = m.index + m[0].length; for (const x of plats(evaluer(s.slice(d, finBloc(s, d))))) garder(x, f); }
  }
  return r;
}
const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  console.log(JSON.stringify([...textesDuCode()].map(([k, x]) => [k, x.trous, [...x.fichiers]]), null, 1));
}
