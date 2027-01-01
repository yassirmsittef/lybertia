// Avant de changer de Node sur un nœud (la source, un miroir, une porte, un témoin) : ce Node lit-il les noms et les textes comme le
// Pays ? Les derniers restes (D99). L'outil calcule l'empreinte des tables Unicode dont se sert le rejeu (src/unicode-fige.js), la
// même que chaque nœud calcule à son démarrage, et la compare à celle qui est écrite dans le code.
// Before changing Node on a node: does this Node read names and texts as the Country does? It computes the fingerprint of the
// Unicode tables used by replay, as every node does at startup, and compares it with the one written in the code.
//
//   <le nouveau node> outils/verifier-unicode.mjs        (dans le dossier de Lybertia ; par exemple ~/node-24.25.0/bin/node)
//
// Il rend 0 et dit « identique » si un nœud peut tourner avec ce Node ; il rend 1 et dit « différente » (ou « trop ancien »)
// sinon : un nœud lancé avec ce Node refuserait de démarrer. Il n'écrit rien et n'envoie rien.
// Regard neuf sur ces restes : il regarde aussi la version de ce Node. Hors de la plage que demande Lybertia (package.json, « engines » :
// les versions de Node 24 d'avant 24.24.0 ont des failles de sécurité connues), il rend 1 et dit « hors de la plage », même si ses tables
// Unicode donnent la bonne empreinte. Et il répond aussi lancé par un lien symbolique (/usr/local/lybertia, posé par
// service/installer-serveur.sh, en est un) : avant, il ne disait alors rien, et rendait 0.
// D29 : il parle la langue du système (PAYS_LANGUE=fr|en, sinon LC_ALL, LC_MESSAGES, LANG ; rien de dit : le français).
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EMPREINTE_NOMS, ICU_EMPREINTE, NODE_EMPREINTE, UNICODE_FIGE, empreinteNoms, unicodeSuffisant } from '../src/unicode-fige.js';
import { langueCli, textes } from '../src/messages.js';

// La plage de versions de Node que demande Lybertia (package.json, « engines »).
export const PLAGE_NODE = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).engines.node;
// Vrai si la version v (« 24.24.0 ») tient dans la plage p, des bornes séparées par des espaces (« >=24.24.0 <25 »), toutes vraies.
// Une version qui ne se lit pas (« 25.0.0-pre ») n'y tient pas.
export function dansLaPlage(v, p = PLAGE_NODE) {
  const nombre = (x) => { const [a, b = '0', c = '0', ...reste] = String(x).split('.'); return reste.length || ![a, b, c].every((y) => /^\d{1,3}$/.test(y)) ? NaN : Number(a) * 1e6 + Number(b) * 1e3 + Number(c); };
  const x = nombre(v);
  return String(p).trim().split(/\s+/).every((borne) => {
    const m = /^(>=|<=|>|<|=)?(.+)$/.exec(borne), y = nombre(m[2]);
    if (Number.isNaN(x) || Number.isNaN(y)) return false;
    return { '>=': x >= y, '<=': x <= y, '>': x > y, '<': x < y }[m[1]] ?? x === y;
  });
}

// Le verdict : « identique », « differente », « ancien » (une version d'Unicode plus ancienne que celle du répertoire figé) ou « plage »
// (une version de Node hors de la plage de package.json). Les versions et l'empreinte sont celles de ce Node ; un essai peut en donner
// d'autres.
export function verifierUnicode({ node = process.versions.node, icu = process.versions.icu, unicode = process.versions.unicode, empreinte = null, plage = PLAGE_NODE } = {}) {
  const r = { node, icu, unicode, attendue: EMPREINTE_NOMS, plage };
  if (!dansLaPlage(node, plage)) return { ...r, ok: false, verdict: 'plage', empreinte: null };
  if (!unicodeSuffisant(unicode)) return { ...r, ok: false, verdict: 'ancien', empreinte: null };
  const ici = empreinte ?? empreinteNoms();
  return { ...r, ok: ici === EMPREINTE_NOMS, verdict: ici === EMPREINTE_NOMS ? 'identique' : 'differente', empreinte: ici };
}

export function rapportUnicode(r, langue = 'fr') {
  const T = textes(langue), qui = `Node ${r.node} (ICU ${r.icu}, Unicode ${r.unicode})`;
  if (r.verdict === 'identique') return T(`✓ Identique : ${qui} lit les noms et les textes comme le Pays (empreinte ${r.empreinte}). Un nœud peut tourner avec ce Node.`, `✓ Identical: ${qui} reads names and texts as the Country does (fingerprint ${r.empreinte}). A node can run with this Node.`);
  const garder = T(`Gardez Node ${NODE_EMPREINTE} (ICU ${ICU_EMPREINTE}), la version de service/installer-serveur.sh.`, `Keep Node ${NODE_EMPREINTE} (ICU ${ICU_EMPREINTE}), the version of service/installer-serveur.sh.`);
  if (r.verdict === 'plage') return T(`✗ Hors de la plage : ${qui} n’est pas dans la plage de versions que demande Lybertia (${r.plage}, package.json). N’installez pas ce Node sur un nœud. ${garder}`, `✗ Out of range: ${qui} is not in the range of versions Lybertia asks for (${r.plage}, package.json). Do not install this Node on a node. ${garder}`);
  if (r.verdict === 'ancien') return T(`✗ Trop ancien : ${qui} ne connaît pas encore Unicode ${UNICODE_FIGE}. Un nœud lancé avec ce Node refuserait de démarrer. ${garder}`, `✗ Too old: ${qui} does not know Unicode ${UNICODE_FIGE} yet. A node started with this Node would refuse to start. ${garder}`);
  return T(`✗ Différente : ${qui} donne l’empreinte ${r.empreinte}, le Pays attend ${r.attendue}. Un nœud lancé avec ce Node refuserait de démarrer : n’installez pas ce Node sur un nœud. ${garder}`, `✗ Different: ${qui} gives the fingerprint ${r.empreinte}, the Country expects ${r.attendue}. A node started with this Node would refuse to start: do not install this Node on a node. ${garder}`);
}

// La ligne de commande : le rapport, et le code de sortie (0 : identique ; 1 : sinon).
export function principal({ langue = langueCli(), r = verifierUnicode(), ecrire = (x) => console.log(x) } = {}) {
  ecrire(rapportUnicode(r, langue));
  return r.ok ? 0 : 1;
}

// Lancé, et non importé : comparé par les chemins réels (outils/verifier-version.mjs fait de même), pour un lancement par un lien.
const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && lance()) {
  const L = langueCli(), T = textes(L);
  if (process.argv.slice(2).some((a) => ['--aide', '--help', '-h'].includes(a))) {
    console.log(T('Usage : <le nouveau node> outils/verifier-unicode.mjs (dans le dossier de Lybertia). Rend 0 si un nœud peut tourner avec ce Node, 1 sinon. Rien n’est écrit ni envoyé.',
      'Usage: <the new node> outils/verifier-unicode.mjs (in the Lybertia folder). Returns 0 if a node can run with this Node, 1 otherwise. Nothing is written or sent.'));
  } else process.exitCode = principal({ langue: L });
}
