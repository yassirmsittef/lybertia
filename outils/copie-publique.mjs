// La copie publique du code (D28 : construire en public ; D33 : le logiciel est publié sous AGPL-3.0, distribué depuis le
// site du pays et signé par le créateur ; GitHub n'en porte qu'une copie, pour les miroirs, D130). C'est la première étape de chaque version
// (outils/publier-version.mjs). Elle fabrique, dans un dossier neuf, une copie du dépôt dans un NOUVEAU dépôt git d'UN SEUL
// commit : l'historique privé (qui contient le dossier juridique) ne la suit jamais. Elle ne pousse rien nulle part et ne
// contacte personne.
//   · Les fichiers : ceux que git SUIT seulement (git ls-files --cached ; audit 3, P8 : un fichier non suivi, comme une clé
//     faite à la racine, ne part jamais), SAUF le dossier juridique, les dossiers de données (data*), .claude, medias,
//     node_modules, publication (le plan des posts), protocole-identite (un travail à part), documentation-projets (les
//     textes de la documentation des quatre projets, qui nomment les autres projets du créateur) et relectures (des notes
//     de relecture), SAUF aussi l'outil de la documentation et celui de la page d'attente, avec leurs essais (ils disent
//     les autres projets du créateur) — et --exclure a,b,… en plus.
//     Chaque fichier est lu par lstat : un lien symbolique est REFUSÉ (il ferait entrer le contenu d'un fichier hors du
//     dépôt), et la copie échoue.
//   · Audit 3 (P8) : une recherche de SECRETS fait échouer la copie (et sa vérification) : une graine (« graine » de 43
//     caractères), une clé privée (PEM, ou « privee » en JSON), une phrase de secours (17 ou 18 mots valides, src/porte.js).
//     Le secret est nommé, jamais recopié.
//   · Chaque texte est nettoyé (src/nettoyage.js) : le nom des autres projets du créateur, les chemins de sa machine, son
//     nom d'utilisateur, l'e-mail de l'auteur des commits privés, les renvois au dossier juridique. La liste de ce qui a
//     été retiré, fichier par fichier, est rendue. Un lien d'un document vers un fichier qui ne part pas devient du texte
//     (« … (dossier privé) »), et la vérification refuse un document qui garde un lien relatif vers un fichier absent.
//   · La licence AGPL-3.0, dans la copie seulement, et UN SEUL fichier de licence : le texte officiel si on le donne
//     (--licence <fichier>, vérifié), sinon celui du dépôt (LICENSE, s'il est le texte officiel) ; sinon un fichier
//     LICENCE-A-PLACER.md qui dit où le prendre et où le mettre. package.json reçoit « license ».
//   · Le commit est signé du nom public du créateur (--auteur, ou LYBERTIA_CREATEUR) et d'une adresse choisie pour le
//     public (--courriel, ou LYBERTIA_COURRIEL) : jamais celle de la configuration git de cette machine.
//   · Pour finir, une VÉRIFICATION : elle échoue (code de sortie 1) si une trace reste, dans un fichier ou dans le commit,
//     ou si un dossier exclu est présent. D86 : une parole rapportée du créateur est une trace, sous toutes les formes que
//     connaît src/nettoyage.js : une citation qui lui est attribuée, une forme courante (le créateur comme sujet d'un verbe
//     de parole, ou nommé après « selon »), et une citation glissée dans une ligne du registre. Elle ne se retire pas
//     d'elle-même : la copie est refusée, et le texte se réécrit avec nos mots. (Avant le 21 décembre 2026, seule la
//     documentation cherchait les formes courantes : la copie publique aurait refusé État et limites, qui en portait
//     encore une.) Ces exemples ne sont pas écrits ici en toutes lettres : ce fichier part lui aussi dans la copie.
//
//   node outils/copie-publique.mjs --vers <dossier neuf> [--auteur "Nom Public"] [--courriel adresse@publique]
//                                  [--licence <agpl-3.0.txt>] [--exclure dossier,fichier]
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { dirname, join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { motifsPrives, nettoyerTexte, traces } from '../src/nettoyage.js';
import { contientPhrase } from '../src/porte.js';
import { langueCli, textes, traduire } from '../src/messages.js';
import { pourTerminal } from '../src/boite.js';
import { lireArguments } from './arguments.mjs';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NOM_RESERVE = 'publication/nom-reserve.txt';
// D29 : les erreurs restent en français dans le module (leur texte ne dépend pas de la machine) ; elles portent leur anglais
// dans « en », que la ligne de commande affiche si le système parle anglais (PAYS_LANGUE, LC_ALL, LC_MESSAGES, LANG).
const erreur = (m, en) => Object.assign(new Error(m), { statut: 400, en });
// Une trace (un problème de la copie), en anglais : celles de ce fichier, sinon la table du Pays (src/messages.js).
const SECRETS_EN = Object.freeze({
  'une graine (clé privée d’une identité)': 'a seed (the private key of an identity)', 'une clé privée (PEM)': 'a private key (PEM)',
  'une clé privée (JSON)': 'a private key (JSON)', 'une phrase de secours (17 ou 18 mots valides)': 'a recovery phrase (17 or 18 valid words)',
});
const TRACES_EN = Object.freeze({
  'un lien symbolique (il ferait publier un fichier hors du dépôt)': 'a symbolic link (it would publish a file from outside the repository)',
  'un dossier qui ne doit jamais être publié': 'a folder that must never be published',
  'un fichier qui ne doit jamais être publié': 'a file that must never be published',
  'deux fichiers de licence (un seul attendu)': 'two licence files (only one expected)',
  'pas de dépôt git': 'no git repository',
  'un lien vers un fichier absent de la copie': 'a link to a file that is not in the copy',
  'une adresse d’auteur qui n’est pas celle choisie pour le public': 'an author address that is not the one chosen for the public',
});
export function traceEnAnglais(trace) {
  const t = String(trace);
  if (t.startsWith('un secret : ')) return `a secret: ${SECRETS_EN[t.slice(12)] ?? t.slice(12)}`;
  const c = /^(\d+) commits \(un seul attendu/.exec(t);
  if (c) return `${c[1]} commits (only one expected: the private history must not follow)`;
  return TRACES_EN[t] ?? traduire(t, 'en');
}
// Une trace de src/nettoyage.js porte son anglais (en) : la liste anglaise le prend.
const listeEn = (problemes) => problemes.map((p) => `${p.fichier} (${p.en ?? traceEnAnglais(p.trace)})`).join('; ');
const git = (dossier, args, env = {}) => execFileSync('git', ['-C', dossier, ...args], { encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
// Les dossiers qui ne vont jamais dans la copie (un segment du chemin). Le nom du dossier juridique est écrit par morceaux :
// ce fichier, copié lui aussi, ne doit pas contenir la trace qu'il cherche.
const JURIDIQUE = ['juri', 'dique'].join('');
export const EXCLUS = Object.freeze([JURIDIQUE, '.claude', '.git', 'node_modules', 'medias']);
// Audit 3 (P8) : des dossiers du dépôt qui ne sont pas le logiciel publié : le plan des posts du créateur, un travail à part
// (le protocole d'identité), les textes de la documentation des quatre projets (outils/site-documentation.mjs : ils nomment
// les autres projets du créateur, et se publient dans le site de la documentation seulement) et les notes de relecture.
// Exclus de la copie publique elle-même (et pas seulement de l'archive d'une version).
export const EXCLUS_RACINE = Object.freeze(['publication', 'protocole-identite', 'documentation-projets', 'relectures']);
// Audit du 24 décembre (TEXTES-6, 21) : l'outil de la documentation des quatre projets et celui de la page d'attente nomment les autres projets
// du créateur, ou disent ce qui doit se taire. Le pays n'en a pas besoin pour tourner : ils restent chez lui, avec leurs essais.
export const EXCLUS_FICHIERS = Object.freeze(['outils/site-documentation.mjs', 'tests/site-documentation.test.js', 'outils/page-attente.mjs', 'outils/attente-langues.json', 'tests/page-attente.test.js']);
// Les documents anglais dont le nom ne finit pas par « .en.md ».
const EN_ANGLAIS = /(?:\.en\.md|(?:^|\/)(?:LAUNCH|OPEN-A-DOOR|RESIDENTS)\.md)$/;
// Les liens relatifs d'un document : [texte, destination, le fichier visé depuis la racine]. Le code entre accents graves n'en est pas un.
const LIEN = /\[([^\]\n]*)\]\(\s*([^)\s]+)[^)\n]*\)/g;
function vise(rel, destination) {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(destination)) return null;
  let d = destination.split('#')[0]; try { d = decodeURIComponent(d); } catch { /* tel quel */ }
  return posix.normalize(posix.join(posix.dirname(rel), d)).replace(/\/$/, '');
}
// Les noms d'un fichier de licence : la copie n'en garde qu'un (celui qu'elle écrit).
const LICENCES = ['LICENSE', 'LICENCE-A-PLACER.md'];
// Audit 3 (P8) : ce qui est un secret, à ne jamais publier. Rend la liste des secrets trouvés dans un texte (leur nom seul).
export function secretsDans(texte) {
  const t = String(texte), trouves = [];
  if (/"graine"\s*:\s*"[A-Za-z0-9_-]{43}"/.test(t)) trouves.push('une graine (clé privée d’une identité)');
  if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(t)) trouves.push('une clé privée (PEM)');
  if (/"priv(?:ee|ate|ateKey)"\s*:\s*"[A-Za-z0-9_+/=-]{40,}"/.test(t)) trouves.push('une clé privée (JSON)');
  if (contientPhrase(t)) trouves.push('une phrase de secours (17 ou 18 mots valides)');
  return trouves;
}
// Rend vrai si ce fichier du dépôt ne part jamais dans la copie (« autres » : --exclure).
export function horsCopie(chemin, autres = []) {
  const segments = chemin.split('/');
  return segments.slice(0, -1).some((s) => EXCLUS.includes(s) || /^data/.test(s)) || EXCLUS.includes(segments[0]) || EXCLUS_FICHIERS.includes(chemin) || [...EXCLUS_RACINE, ...autres].some((x) => chemin === x || chemin.startsWith(`${x.replace(/\/+$/, '')}/`));
}
// Un texte : pas d'octet nul, et de l'UTF-8 valide.
const estTexte = (o) => !o.subarray(0, 8000).includes(0) && (() => { try { new TextDecoder('utf-8', { fatal: true }).decode(o); return true; } catch { return false; } })();

// Ce qui est privé sur CETTE machine, lu au moment de copier (rien n'est écrit en dur) : le nom d'utilisateur, le dossier
// personnel, et les e-mails des auteurs et des committeurs du dépôt privé (jamais affichés).
export function privesDe(source) {
  let courriels = [];
  try { courriels = git(source, ['log', '--all', '--format=%ae%n%ce']).split('\n'); } catch { courriels = []; }
  try { courriels.push(git(source, ['config', 'user.email']).trim()); } catch { /* pas réglé */ }
  // D132 : un nom qui attend son annonce, dans un dossier qui ne part jamais. Le jour de l'annonce, ce fichier s'efface.
  let nomReserve = '';
  try { nomReserve = readFileSync(join(source, NOM_RESERVE), 'utf8').trim(); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (nomReserve && !/^[\p{L}\d-]{4,60}$/u.test(nomReserve)) throw erreur(`${NOM_RESERVE} : un seul mot est attendu.`, `${NOM_RESERVE}: a single word is expected.`);
  return { nomReserve, utilisateur: userInfo().username, maison: homedir(), courriels: [...new Set(courriels.map((x) => x.trim()).filter((x) => /@/.test(x)))] };
}

// La vérification : rend { ok, problemes: [{ fichier, trace }] }. Une trace est nommée, jamais recopiée.
export function verifierCopie(dossier, { prives = { courriels: [] }, auteursPermis = [] } = {}) {
  const extra = motifsPrives(prives).map((x) => ({ nom: x.nom, en: x.en, motif: new RegExp(x.motif.source, x.motif.flags.replace('g', '')) }));
  const motifs = traces(extra, { nomReserve: prives.nomReserve });
  const trace = (fichier, m) => ({ fichier, trace: m.nom, ...(m.en ? { en: m.en } : {}) });
  const problemes = [];
  const parcourir = (d) => {
    for (const nom of readdirSync(d)) {
      const f = join(d, nom), rel = relative(dossier, f).split(sep).join('/');
      if (rel === '.git') continue;
      const st = lstatSync(f);
      if (st.isSymbolicLink()) { problemes.push({ fichier: rel, trace: 'un lien symbolique (il ferait publier un fichier hors du dépôt)' }); continue; }
      if (st.isDirectory()) {
        if (EXCLUS.includes(nom) || /^data/.test(nom) || (d === dossier && EXCLUS_RACINE.includes(nom))) problemes.push({ fichier: rel, trace: 'un dossier qui ne doit jamais être publié' });
        parcourir(f);
        continue;
      }
      const o = readFileSync(f), texte = estTexte(o) ? o.toString('utf8') : o.toString('latin1');
      if (EXCLUS_FICHIERS.includes(rel)) problemes.push({ fichier: rel, trace: 'un fichier qui ne doit jamais être publié' });
      for (const m of motifs) if (m.motif.test(texte)) problemes.push(trace(rel, m));
      // Audit du 24 décembre (TEXTES-20) : 28 liens menaient à des dossiers que la copie n'a pas.
      if (/\.md$/.test(rel) && [...texte.matchAll(LIEN)].some((x) => { const c = vise(rel, x[2]); return c !== null && (c.startsWith('..') || !existsSync(join(dossier, c))); })) problemes.push({ fichier: rel, trace: 'un lien vers un fichier absent de la copie' });
      for (const x of secretsDans(texte)) problemes.push({ fichier: rel, trace: `un secret : ${x}` });
    }
  };
  parcourir(dossier);
  if (LICENCES.filter((n) => existsSync(join(dossier, n))).length > 1) problemes.push({ fichier: LICENCES.join(', '), trace: 'deux fichiers de licence (un seul attendu)' });
  // Le dépôt git de la copie : un seul commit, et aucune trace dans ses auteurs.
  if (existsSync(join(dossier, '.git'))) {
    const commits = Number(git(dossier, ['rev-list', '--count', '--all']).trim());
    if (commits !== 1) problemes.push({ fichier: '.git', trace: `${commits} commits (un seul attendu : l’historique privé ne doit pas suivre)` });
    const meta = git(dossier, ['log', '--all', '--format=%an%n%ae%n%cn%n%ce%n%B']);
    for (const m of motifs) if (m.motif.test(meta)) problemes.push(trace('.git (commit)', m));
    const auteurs = git(dossier, ['log', '--all', '--format=%ae%n%ce']).split('\n').map((x) => x.trim()).filter(Boolean);
    if (auteursPermis.length && auteurs.some((a) => !auteursPermis.includes(a))) problemes.push({ fichier: '.git (commit)', trace: 'une adresse d’auteur qui n’est pas celle choisie pour le public' });
  } else problemes.push({ fichier: '.git', trace: 'pas de dépôt git' });
  return { ok: problemes.length === 0, problemes };
}

// Le texte officiel de l'AGPL-3.0, vérifié (en-tête, fin des conditions, longueur), ou null.
export function lireLicence(fichier) {
  if (!fichier || !existsSync(fichier)) return null;
  const t = readFileSync(fichier, 'utf8');
  const ok = /^\s*GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3, 19 November 2007/.test(t) && t.includes('END OF TERMS AND CONDITIONS') && t.includes('How to Apply These Terms to Your New Programs') && t.split('\n').length > 600;
  return ok ? t : null;
}
const LICENCE_A_PLACER = `# La licence : AGPL-3.0

Ce code est publié sous la **GNU Affero General Public License, version 3** (AGPL-3.0).

Le texte officiel n'était pas disponible hors réseau au moment de fabriquer cette copie. Pour le placer :

1. le télécharger depuis la source officielle : https://www.gnu.org/licenses/agpl-3.0.txt ;
2. l'enregistrer, tel quel, à la racine du dépôt sous le nom \`LICENSE\` ;
3. supprimer ce fichier.

Ou relancer \`node outils/copie-publique.mjs\` avec \`--licence <le fichier téléchargé>\` : l'outil vérifie le texte et le place lui-même.

---

This code is published under the **GNU Affero General Public License, version 3** (AGPL-3.0). The official text could not be fetched offline: download https://www.gnu.org/licenses/agpl-3.0.txt and save it as \`LICENSE\` at the root of the repository.
`;

export function copierPublique({ source = RACINE, vers, auteur = process.env.LYBERTIA_CREATEUR || 'Lybertia', courriel = process.env.LYBERTIA_COURRIEL || 'createur@lybertia.invalid', licence = null, exclure = [], message = 'Lybertia : le code, publié (copie publique, un seul commit)' } = {}) {
  if (!vers) throw erreur('Il faut un dossier de destination (--vers).', 'A destination folder is needed (--vers).');
  const src = resolve(source), dst = resolve(vers);
  if (dst === src || dst.startsWith(`${src}${sep}`)) throw erreur('La copie se fait hors du dépôt privé.', 'The copy is made outside the private repository.');
  if (existsSync(dst) && readdirSync(dst).length) throw erreur(`${dst} n’est pas vide : la copie publique se fait dans un dossier neuf.`, `${dst} is not empty: the public copy is made in a new folder.`);
  if (!/@/.test(courriel)) throw erreur('--courriel : une adresse e-mail choisie pour le public.', '--courriel: an e-mail address chosen for the public.');
  const prives = privesDe(src);
  if (prives.courriels.some((c) => c.toLowerCase() === courriel.toLowerCase())) throw erreur('Cette adresse est celle des commits privés : choisissez une adresse pour le public (--courriel).', 'This address is the one of the private commits: choose an address for the public (--courriel).');
  const extra = motifsPrives(prives);
  // 1. Les fichiers : ceux que git SUIT, et rien d'autre (audit 3, P8). Un lien symbolique est refusé ; un secret aussi.
  const liste = git(src, ['ls-files', '-z', '--cached']).split('\0').filter(Boolean);
  const exclus = [], retraits = {}, refus = [], absents = [];
  // La licence : celle qu'on donne, sinon celle du dépôt si c'est le texte officiel. Un seul fichier de licence dans la copie.
  const texteLicence = lireLicence(licence) ?? (licence ? null : lireLicence(join(src, 'LICENSE')));
  if (licence && !texteLicence) throw erreur(`${licence} n’est pas le texte officiel de l’AGPL-3.0 (en-tête, conditions, « How to Apply… »).`, `${licence} is not the official text of the AGPL-3.0 (header, conditions, “How to Apply…”).`);
  let copies = 0;
  mkdirSync(dst, { recursive: true });
  for (const rel of [...new Set(liste)].sort()) {
    const f = join(src, rel);
    if (horsCopie(rel, exclure)) { exclus.push(rel); continue; }
    // Huitième audit (LENTEURS-7) : un fichier suivi, mais absent du dossier (effacé par mégarde), était sauté sans un mot : la copie, et la version
    // signée, ne démarraient pas.
    let st = null;
    try { st = lstatSync(f); } catch { st = null; }
    if (!st || st.isDirectory()) { absents.push(rel); continue; }
    if (LICENCES.includes(rel)) continue;   // écrite plus bas, une seule
    if (st.isSymbolicLink()) { refus.push({ fichier: rel, trace: 'un lien symbolique (il ferait publier un fichier hors du dépôt)' }); continue; }
    if (!st.isFile()) continue;
    const o = readFileSync(f);
    for (const x of secretsDans(estTexte(o) ? o.toString('utf8') : o.toString('latin1'))) refus.push({ fichier: rel, trace: `un secret : ${x}` });
    if (refus.length || absents.length) continue;
    const cible = join(dst, rel);
    mkdirSync(dirname(cible), { recursive: true });
    if (estTexte(o)) {
      const langue = EN_ANGLAIS.test(rel) ? 'en' : 'fr', r = nettoyerTexte(o.toString('utf8'), { extra, langue, nomReserve: prives.nomReserve });
      // Un lien vers ce qui ne part pas : son texte reste, et dit que le dossier est privé.
      if (/\.md$/.test(rel)) r.texte = r.texte.replace(LIEN, (tout, texte, destination) => { const c = vise(rel, destination); if (!c || !horsCopie(c, exclure) && !horsCopie(`${c}/x`, exclure)) return tout; r.retraits.liens = (r.retraits.liens || 0) + 1; return `${texte} (${langue === 'en' ? 'private folder' : 'dossier privé'})`; });
      writeFileSync(cible, r.texte);
      if (Object.keys(r.retraits).length) retraits[rel] = r.retraits;
    } else copyFileSync(f, cible);
    chmodSync(cible, st.mode & 0o777);
    copies += 1;
  }
  if (refus.length) {
    rmSync(dst, { recursive: true, force: true });
    throw Object.assign(erreur(`La copie publique est refusée : ${refus.map((p) => `${p.fichier} (${p.trace})`).join(' ; ')}. Retirez-le du dépôt (ou de git) : rien n’est publié.`,
      `The public copy is refused: ${listeEn(refus)}. Remove it from the repository (or from git): nothing is published.`), { resultat: { refus } });
  }
  if (absents.length) {
    rmSync(dst, { recursive: true, force: true });
    const noms = `${absents.slice(0, 8).join(', ')}${absents.length > 8 ? '…' : ''}`;
    throw Object.assign(erreur(`Git suit ${absents.length} fichier(s) absent(s) du dossier, et la copie ne les aurait pas : ${noms}. Remettez-les (git restore), ou retirez-les de git (git rm) : rien n’est publié.`,
      `Git tracks ${absents.length} file(s) missing from the folder, and the copy would lack them: ${noms}. Restore them (git restore), or remove them from git (git rm): nothing is published.`), { resultat: { absents } });
  }
  // 2. La licence, dans la copie seulement.
  if (texteLicence) writeFileSync(join(dst, 'LICENSE'), texteLicence); else writeFileSync(join(dst, 'LICENCE-A-PLACER.md'), LICENCE_A_PLACER);
  const pj = join(dst, 'package.json');
  if (existsSync(pj)) { const p = JSON.parse(readFileSync(pj, 'utf8')); writeFileSync(pj, `${JSON.stringify({ ...p, license: 'AGPL-3.0-only' }, null, 2)}\n`); }
  const lisez = join(dst, 'README.md');
  if (existsSync(lisez)) writeFileSync(lisez, `${readFileSync(lisez, 'utf8').trimEnd()}\n\n## Licence\n\nAGPL-3.0 (GNU Affero General Public License, version 3) : ${texteLicence ? 'le fichier `LICENSE`' : 'voir `LICENCE-A-PLACER.md`'}.\n`);
  // 3. Un nouveau dépôt, un seul commit, sans les crochets ni la configuration de cette machine.
  const vide = mkdtempSync(join(tmpdir(), 'modele-git-'));
  const env = { GIT_AUTHOR_NAME: auteur, GIT_AUTHOR_EMAIL: courriel, GIT_COMMITTER_NAME: auteur, GIT_COMMITTER_EMAIL: courriel };
  try {
    git(dst, ['init', '-q', '-b', 'main', `--template=${vide}`]);
    git(dst, ['add', '-A']);
    git(dst, ['-c', `user.name=${auteur}`, '-c', `user.email=${courriel}`, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--no-verify', '-m', message], env);
  } finally { rmSync(vide, { recursive: true, force: true }); }
  const commit = git(dst, ['rev-parse', 'HEAD']).trim();
  // 4. La vérification.
  const verification = verifierCopie(dst, { prives, auteursPermis: [courriel] });
  const r = { vers: dst, fichiers: copies, exclus, retraits, licence: texteLicence ? 'LICENSE (texte officiel, vérifié)' : 'LICENCE-A-PLACER.md (texte officiel indisponible hors réseau)', commit, verification };
  if (!verification.ok) throw Object.assign(erreur(`La vérification de la copie publique a échoué : ${verification.problemes.map((p) => `${p.fichier} (${p.trace})`).join(' ; ')}. Rien n’est publié.`,
    `The check of the public copy failed: ${listeEn(verification.problemes)}. Nothing is published.`), { resultat: r });
  return r;
}

const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  const a = process.argv.slice(2);
  const L = langueCli(), T = textes(L);
  if (!a.length || a.includes('--aide')) console.log(T('Usage : node outils/copie-publique.mjs --vers <dossier neuf> [--auteur "Nom Public"] [--courriel adresse] [--licence <agpl-3.0.txt>] [--exclure a,b]\nRien n’est poussé nulle part.', 'Usage: node outils/copie-publique.mjs --vers <new folder> [--auteur "Public Name"] [--courriel address] [--licence <agpl-3.0.txt>] [--exclure a,b]\nNothing is pushed anywhere.'));
  else {
    try {
      const { val } = lireArguments(a, { valeurs: ['--vers', '--auteur', '--courriel', '--licence', '--exclure'], vides: ['--exclure'] });
      const r = copierPublique({ vers: val('--vers'), auteur: val('--auteur'), courriel: val('--courriel'), licence: val('--licence'), exclure: String(val('--exclure') ?? '').split(',').map((x) => x.trim()).filter(Boolean) });
      const groupes = {};
      for (const x of r.exclus) { const g = x.includes('/') ? `${x.split('/')[0]}/` : x; groupes[g] = (groupes[g] || 0) + 1; }
      console.log(T(`Copie publique : ${r.vers}\n${r.fichiers} fichiers, un seul commit (${r.commit.slice(0, 12)}), rien n’est poussé.\n\nExclus :`, `Public copy: ${r.vers}\n${r.fichiers} files, a single commit (${r.commit.slice(0, 12)}), nothing is pushed.\n\nExcluded:`));
      for (const [g, n] of Object.entries(groupes)) console.log(T(`  ${g} (${n} fichier${n > 1 ? 's' : ''})`, `  ${g} (${n} file${n > 1 ? 's' : ''})`));
      console.log(T('\nRetiré des textes :', '\nRemoved from the texts:'));
      if (!Object.keys(r.retraits).length) console.log(T('  rien', '  nothing'));
      for (const [f, x] of Object.entries(r.retraits)) console.log(T(`  ${f} : ${Object.entries(x).map(([k, n]) => `${k} ×${n}`).join(', ')}`, `  ${f}: ${Object.entries(x).map(([k, n]) => `${k} ×${n}`).join(', ')}`));
      const licence = { 'LICENSE (texte officiel, vérifié)': 'LICENSE (official text, checked)', 'LICENCE-A-PLACER.md (texte officiel indisponible hors réseau)': 'LICENCE-A-PLACER.md (official text unavailable offline)' }[r.licence] ?? r.licence;
      console.log(T(`\nLicence : ${r.licence}\nVérification : réussie (aucune trace dans les fichiers ni dans le commit).`, `\nLicence: ${licence}\nCheck: passed (no trace in the files or in the commit).`));
    } catch (e) {
      console.error(pourTerminal((L === 'en' && e.en) || traduire(e.message, L)));
      process.exitCode = 1;
    }
  }
}
