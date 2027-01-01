// Vérifier une ou plusieurs portes de Lybertia (D33), sans les croire : leur empreinte d'état comparée à celle de la source
// au même acte, la même naissance, la même histoire (l'empreinte de l'acte annoncé), et, avec --rejouer, tout le calcul
// refait ici depuis le journal que sert chaque porte (src/porte.js, comparerPortes).
//
//   node outils/verifier-porte.mjs <porte> [<autre porte>…] --source <adresse de la source> [--rejouer]
//
// Verdicts : « d’accord », « menteuse » (une preuve de mensonge : autre naissance, autre histoire, autre état au même acte,
// ou un journal qui ne redonne pas la racine annoncée), « en retard » (pas encore au même acte : rien de prouvé, relancez),
// « injoignable ». Rend 1 si une porte ment. Il ne fait que lire.
// Huitième audit (LENTEURS-1) : une porte écrit ce qu'elle veut dans ce qu'elle sert (un numéro d'acte, une racine), et une raison le
// recopie. Tout ce qui vient d'elle passe donc par « montrer » avant l'écran, et le bilan vient à la fin.
import { resolve } from 'node:path'; import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { comparerPortes } from '../src/porte.js';
import { langueCli, textes, traduire } from '../src/messages.js';
import { montrer } from './verifier-version.mjs';
import { lireArguments } from './arguments.mjs';

// D29 : l'outil parle la langue du système (PAYS_LANGUE, sinon LC_ALL, LC_MESSAGES, LANG ; rien de dit : le français). Les
// verdicts restent des valeurs françaises dans le résultat (src/porte.js) ; seul leur affichage change.
const L = langueCli(), T = textes(L);
const VERDICTS_EN = { 'd’accord': 'agrees', menteuse: 'lying', 'en retard': 'behind', injoignable: 'unreachable' };
const verdict = (v) => (L === 'en' ? VERDICTS_EN[v] ?? v : v);
// Une raison peut être très longue (elle recopie ce que sert la porte) : coupée avant d'être traduite, puis rendue visible.
const raison = (x) => montrer(traduire(String(x).slice(0, 2000), L), 600);
// Ce que voit la personne, ligne par ligne.
export function rapport(r) {
  const l = [T(`Source ${montrer(r.source.adresse)} : acte n° ${montrer(r.source.acte)}, racine ${montrer(r.source.racine, 24)}`, `Source ${montrer(r.source.adresse)}: act no. ${montrer(r.source.acte)}, root ${montrer(r.source.racine, 24)}`)];
  for (const p of r.portes) {
    const marque = p.verdict === 'menteuse' ? '✗' : p.verdict === 'd’accord' ? '✓' : '·', acte = p.acte != null ? montrer(p.acte) : null, retard = p.retard > 0 ? T(`, ${montrer(p.retard)} de retard`, `, ${montrer(p.retard)} behind`) : '';
    l.push(T(`${marque} ${montrer(p.adresse)} : ${p.verdict}${acte ? ` (acte n° ${acte}${retard})` : ''}${p.rejeu ? ` ; ${raison(p.rejeu)}` : ''}`,
      `${marque} ${montrer(p.adresse)}: ${verdict(p.verdict)}${acte ? ` (act no. ${acte}${retard})` : ''}${p.rejeu ? `; ${raison(p.rejeu)}` : ''}`));
    for (const x of p.raisons) l.push(`    - ${raison(x)}`);
  }
  const mentent = r.portes.filter((p) => p.verdict === 'menteuse').length, accord = r.portes.filter((p) => p.verdict === 'd’accord').length, n = r.portes.length;
  l.push(mentent ? T(`✗ Bilan : ${mentent} porte(s) sur ${n} mentent. Ne vous en servez pas.`, `✗ Summary: ${mentent} door(s) out of ${n} are lying. Do not use them.`)
    : accord === n ? T(`✓ Bilan : ${n} porte(s) sur ${n} d’accord avec la source.`, `✓ Summary: ${n} door(s) out of ${n} agree with the source.`)
      : T(`· Bilan : ${accord} porte(s) sur ${n} d’accord ; pour les autres, rien n’est prouvé.`, `· Summary: ${accord} door(s) out of ${n} agree; for the others, nothing is proven.`));
  return l;
}

const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  const a = process.argv.slice(2), n = a.findIndex((x) => x.startsWith('--')), portes = n < 0 ? a : a.slice(0, n);
  let source = null, rejouer = false, refus = null;
  try { const o = lireArguments(a.slice(portes.length), { valeurs: ['--source'], drapeaux: ['--rejouer'] }); source = o.val('--source'); rejouer = o.a('--rejouer'); } catch (e) { refus = e; }
  if (refus) { console.error(montrer(T(refus.message, refus.en ?? refus.message), 600)); process.exitCode = 1; } else if (!source || !portes.length) {
    console.log(T('Usage : node outils/verifier-porte.mjs <porte> [<autre porte>…] --source <adresse de la source> [--rejouer]', 'Usage: node outils/verifier-porte.mjs <door> [<other door>…] --source <source address> [--rejouer]'));
    process.exitCode = 1;
  } else {
    try {
      const r = await comparerPortes({ source, portes, rejouer });
      for (const x of rapport(r)) console.log(x);
      if (r.portes.some((p) => p.verdict === 'menteuse')) process.exitCode = 1;
    } catch (e) { console.error(T(`Vérification impossible : ${raison(e.message)}`, `Could not check: ${raison(e.message)}`)); process.exitCode = 1; }
  }
}
