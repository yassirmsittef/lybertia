// L'atelier d'une Résidente (D40) : un dossier de travail à elle, des outils pour y lire et écrire des fichiers, et pour
// y exécuter du code (JavaScript avec Node, Python s'il est présent), dans un processus enfant isolé. Toutes les limites
// viennent de residente/socle.js (ATELIER, EXECUTION) ; ce fichier n'en contient aucune.
//
// Ce que le PROGRAMME tient (un modèle trompé ne le franchit pas) :
//   · les fichiers : un chemin est relatif, sans « .. », résolu dans l'atelier ; chaque dossier traversé est vérifié
//     (jamais un lien symbolique) ; le fichier est ouvert avec O_NOFOLLOW (un lien en dernier élément est refusé par le
//     système) ; un fichier à plusieurs liens (un lien « dur » vers un fichier du dehors) est refusé ; taille, nombre,
//     profondeur et longueur des noms plafonnés ;
//   · le code : un processus enfant, environnement vide (aucune variable de l'hôte, donc aucun mot de passe), dossier de
//     travail = l'atelier, et sur macOS :
//       - le bac à sable du système (sandbox-exec) : pas de réseau, pas d'écriture hors de l'atelier, pas de processus
//         enfant, pas de lecture du dossier de la Résidente (son coffre), de la clé de l'hôte, de /Users ni de /Volumes ;
//       - pour Node, en plus, son mode de permissions : lecture et écriture dans l'atelier seulement, ni processus enfants,
//         ni workers, ni modules natifs, et un tas plafonné (--max-old-space-size) ;
//       - temps processeur (ulimit -t), taille des fichiers écrits (ulimit -f), fichiers ouverts (ulimit -n), temps réel,
//         sortie : plafonnés ; la mémoire : macOS n'a pas de plafond système, une veille lit sa mémoire (ps) toutes les
//         100 ms et le tue au-delà (il peut la dépasser brièvement entre deux lectures).
//     Sans bac à sable connu (Linux, Windows), l'exécution est refusée (EXECUTION.refuserSansBacASable).
// Ce que le programme ne tient PAS : ce que son code calcule (il peut être faux), et une exécution n'est jamais en même
// temps qu'un outil de fichiers (le programme attend la fin de l'enfant, qui ne peut pas laisser de processus derrière lui).
//
// Ce qu'elle affirme doit pouvoir se vérifier (2026-12-10 : elle a dit « 303 langues » après un programme dont la sortie
// n'était gardée nulle part). Chaque exécution laisse donc, dans le dossier ATELIER.executions de l'atelier, un dossier
// numéroté (executions/0001…) : code.js ou code.py (le code exécuté), stdout.txt et stderr.txt (plafonnés par
// EXECUTION.sortieOctets) et execution.json (sa fiche : langage, fin, durée, empreintes SHA-256 en base64url). Ce dossier
// est en lecture seule pour elle : ses outils refusent d'y écrire ou d'y effacer, et le bac à sable interdit à son code d'y
// écrire. Un secret (sa clé) n'y entre jamais : un code ou une sortie qui en contiendrait est remplacé par une mention.
import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { closeSync, constants as C, existsSync, fstatSync, ftruncateSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, realpathSync, rmSync, unlinkSync, writeSync } from 'node:fs';
import { hostname } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { ATELIER, EXECUTION, resserrer } from './socle.js';

export class HorsAtelier extends Error {
  constructor(pourquoi) { super(`Refusé par ton atelier : ${pourquoi} Rien n’a été fait.`); this.name = 'HorsAtelier'; this.horsAtelier = true; }
}
// Le nom de la machine et celui du compte portent souvent le nom de leur propriétaire : ils ne sortent pas dans ce que le code affiche.
const NOMS_DE_L_HOTE = [...new Set([hostname(), hostname().split('.')[0]])].filter((x) => x.length > 3 && x !== 'localhost');
// Assemblage final (22 décembre 2026) : le dossier masqué s'écrit par morceaux. Écrit d'un seul tenant, la copie publique le prenait
// pour un chemin de la machine du créateur, et le remplaçait (src/nettoyage.js) : le code publié aurait masqué autrement.
const COMPTE_MASQUE = ['', 'Users', '[compte]'].join('/');
const masquer = (t) => NOMS_DE_L_HOTE.reduce((s, x) => s.replaceAll(x, '[machine]'), t).replace(/\/Users\/[^/\s"']+/g, COMPTE_MASQUE);
const refuser = (p) => { throw new HorsAtelier(p); };
export const empreinte = (b) => createHash('sha256').update(b).digest('base64url');
const echapperSb = (p) => `"${String(p).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

// Le bac à sable de macOS, pour une exécution : tout est permis, sauf ce qui est refusé ; la dernière règle qui
// s'applique l'emporte (vérifié sur ce Mac : la lecture de l'atelier, permise après le refus de son dossier parent).
// D84 : ni les services du système (presse-papiers, trousseau), ni les autres programmes. Avant, un code de l'atelier lisait par sysctl
// l'environnement du programme qui l'héberge : un mot de passe ou une clé donnés par une variable en sortaient. Il faut les deux refus, sysctl et process-info : un seul ne suffit pas (essayé).
// Restent lisibles les nombres du matériel (hw.) et la version du système, et le nom de la machine : Node
// s'arrête net sans eux. Restent fermés : les terminaux ouverts (on y lisait ce que le propriétaire tape), les fichiers temporaires du compte, les autres programmes.
export function profilBacASable({ racine, interditsEnLecture = [], interditsEnEcriture = [], interditsSysteme = EXECUTION.interditsSystemeEnLecture }) {
  const refusLecture = ['/Users', '/Volumes', '/private/tmp', '/private/var/folders', ...interditsSysteme, ...interditsEnLecture];
  return `(version 1)
(allow default)
(deny network*)
(deny process-fork)
(deny file-write* (require-not (require-any (subpath ${echapperSb(racine)}) (literal "/dev/null") (literal "/dev/zero") (regex #"^/dev/fd/"))))
${interditsEnEcriture.map((p) => `(deny file-write* (subpath ${echapperSb(p)}))\n`).join('')}(deny file-read-data${refusLecture.map((p) => ` (subpath ${echapperSb(p)})`).join('')})
(deny mach-lookup)
(deny sysctl*)
(allow sysctl-read (sysctl-name-prefix "hw.") (sysctl-name "kern.ostype") (sysctl-name "kern.osrelease") (sysctl-name "kern.version") (sysctl-name "kern.osversion") (sysctl-name "kern.osproductversion") (sysctl-name "kern.hostname"))
(deny signal)
(allow signal (target self))
(deny iokit-open)
(deny file-read* file-write* file-ioctl (regex #"^/dev/(tty|pty|cu[.]|ptmx|console|disk|rdisk|bpf)"))
(deny process-info*)
(allow process-info* (target self))
(deny file-link)
(deny file-clone)
(allow file-read* (subpath ${echapperSb(racine)}))
(allow file-read-data (subpath ${echapperSb(racine)}))
`;
}

// Quel Python, s'il y en a un (sans jamais déclencher la fenêtre d'installation des outils d'Apple).
// Assemblage final (22 décembre 2026) : sur un Mac, /usr/bin/python3 n'est qu'un aiguillage vers les outils d'Apple. Quand le
// dossier choisi par xcode-select est Xcode.app, il lance d'abord xcodebuild, ce que le bac à sable interdit (aucun processus
// enfant) : le code Python de la Résidente échouait alors, sans rien calculer. L'atelier prend donc le Python qui est derrière
// l'aiguillage : celui des outils de ligne de commande, sinon celui de Xcode. Sans l'un ni l'autre, l'aiguillage ouvrirait la
// fenêtre d'installation : il est sauté, comme avant.
export const PYTHONS_APPLE = Object.freeze(['/Library/Developer/CommandLineTools/usr/bin/python3', '/Applications/Xcode.app/Contents/Developer/usr/bin/python3']);
export function choisirPython(pythons = EXECUTION.pythons, { existe = existsSync, plateforme = process.platform } = {}) {
  for (const p of pythons) {
    if (!existe(p)) continue;
    if (p === '/usr/bin/python3' && plateforme === 'darwin') {
      const derriere = PYTHONS_APPLE.find((x) => existe(x));
      if (derriere) return derriere;
      continue;
    }
    return p;
  }
  return null;
}
let pythonTrouve;
export function trouverPython() {
  if (pythonTrouve === undefined) pythonTrouve = choisirPython();
  return pythonTrouve;
}
export const bacASableDisponible = () => process.platform === 'darwin' && existsSync('/usr/bin/sandbox-exec');

// options.limites : { atelier: {…}, execution: {…} } (resserrés seulement) ; interditsEnLecture : les dossiers que son
// code ne doit jamais lire (son dossier de Résidente, le dossier de la clé de l'hôte).
// contientSecret : (texte) → vrai s'il porte un secret (sa clé) ; horloge : pour dater ses exécutions.
export function creerAtelier({ dossier, limites = {}, interditsEnLecture = [], contientSecret = () => false, horloge = Date.now }) {
  if (!ATELIER.actif) return null;
  const L = resserrer(ATELIER, limites.atelier, 'atelier');
  const X = resserrer(EXECUTION, limites.execution, 'execution');
  mkdirSync(dossier, { recursive: true, mode: 0o700 });
  if (lstatSync(dossier).isSymbolicLink()) refuser('le dossier de l’atelier est un lien symbolique.');
  const racine = realpathSync(dossier);
  const interdits = interditsEnLecture.filter((p) => p && existsSync(p)).map((p) => realpathSync(p));
  // Le dossier de ses exécutions gardées : créé tout de suite (le bac à sable en interdit l'écriture à son code dès la
  // première exécution, y compris d'y poser un lien).
  const EXE = L.executions;
  const dossierExecutions = join(racine, EXE);
  if (!existsSync(dossierExecutions)) mkdirSync(dossierExecutions, { mode: 0o700 });
  if (!lstatSync(dossierExecutions).isDirectory()) refuser(`« ${EXE} » doit être un dossier (celui de tes exécutions gardées).`);
  // Le dossier des exécutions gardées est en lecture seule, QUELLE QUE SOIT LA CASSE du chemin : le FS de macOS est
  // insensible à la casse, donc « Executions/0001/stdout.txt » vise le même fichier que « executions/… » (audit 4,
  // faille 1). On compare le chemin ABSOLU (lexical — parties() interdit « .. », « . » et les chemins absolus, donc
  // join(racine, …) est bien la cible) à dossierExecutions, insensible à la casse comme le FS. « ATELIER.executions »
  // (EXE) reste la source unique du nom.
  const sousExecutions = (chemin) => {
    const final = join(racine, ...parties(chemin)).toLowerCase();
    const base = dossierExecutions.toLowerCase();
    return final === base || final.startsWith(base + sep);
  };
  const gardeExecutions = () => refuser(`« ${EXE}/ » garde tes exécutions (leur code et leur sortie, pour que chacun puisse vérifier ce que tu en dis) : il est en lecture seule.`);

  // ——— Les chemins ———
  function parties(chemin) {
    if (typeof chemin !== 'string' || !chemin.trim()) refuser('un chemin de fichier, relatif à ton atelier (par exemple « notes.txt » ou « code/calcul.js »).');
    const c = chemin.trim().replace(/^\.\/+/, '');
    if (c.length > L.cheminMax) refuser(`chemin trop long (${L.cheminMax} caractères au plus).`);
    if (c.includes('\0') || c.includes('\\')) refuser('caractère interdit dans le chemin.');
    if (c.startsWith('/') || c.startsWith('~')) refuser('chemin absolu : seuls les chemins dans ton atelier sont permis (« notes.txt », « code/calcul.js »).');
    const p = c.split('/').filter((x) => x !== '');
    if (!p.length) refuser('chemin vide.');
    if (p.some((x) => x === '..' || x === '.')) refuser('« .. » et « . » sont refusés : tu restes dans ton atelier.');
    if (p.length > L.profondeurMax) refuser(`trop de dossiers imbriqués (${L.profondeurMax} au plus).`);
    if (p.some((x) => x.length > L.nomMax)) refuser(`nom trop long (${L.nomMax} caractères au plus).`);
    return p;
  }
  // Vérifie chaque dossier traversé (aucun lien symbolique, aucun fichier à la place d'un dossier) ; crée les dossiers
  // manquants si on le demande. Rend le chemin absolu, qui commence forcément par la racine.
  function resoudre(chemin, { creerDossiers = false } = {}) {
    const p = parties(chemin);
    let ici = racine;
    for (const x of p.slice(0, -1)) {
      ici = join(ici, x);
      let st = null;
      try { st = lstatSync(ici); } catch { st = null; }
      if (!st) { if (!creerDossiers) refuser(`le dossier « ${p.slice(0, p.indexOf(x) + 1).join('/')} » n’existe pas.`); mkdirSync(ici, { mode: 0o700 }); continue; }
      if (st.isSymbolicLink()) refuser(`« ${x} » est un lien symbolique : refusé (il pourrait mener hors de ton atelier).`);
      if (!st.isDirectory()) refuser(`« ${x} » n’est pas un dossier.`);
    }
    const final = join(ici, p.at(-1));
    if (!final.startsWith(racine + sep)) refuser('chemin hors de ton atelier.');
    return { final, rel: p.join('/') };
  }
  // Tous ses fichiers (sans suivre aucun lien), bornés ; sans ses exécutions gardées (elles ont leur propre plafond).
  function inventaire() {
    const fichiers = [];
    const parcourir = (d, rel, profondeur) => {
      if (profondeur > L.profondeurMax + 1) return;
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const r = rel ? `${rel}/${e.name}` : e.name, abs = join(d, e.name);
        if (!rel && e.name === EXE && e.isDirectory()) continue;
        if (e.isSymbolicLink()) { fichiers.push({ chemin: r, lien: true, octets: 0 }); continue; }
        if (e.isDirectory()) parcourir(abs, r, profondeur + 1);
        else if (e.isFile()) fichiers.push({ chemin: r, octets: lstatSync(abs).size });
        if (fichiers.length > L.fichiersMax * 4) return;
      }
    };
    parcourir(racine, '', 0);
    return fichiers;
  }
  const ouvrirSans = (f, drapeaux, mode) => {
    try { return openSync(f, drapeaux | C.O_NOFOLLOW, mode); } catch (e) {
      if (e.code === 'ELOOP' || e.code === 'EMLINK') refuser('ce fichier est un lien symbolique : refusé (il pourrait mener hors de ton atelier).');
      if (e.code === 'ENOENT') refuser('ce fichier n’existe pas.');
      if (e.code === 'EISDIR') refuser('c’est un dossier, pas un fichier.');
      throw e;
    }
  };
  function verifierOuvert(fd, chemin) {
    const st = fstatSync(fd);
    if (!st.isFile()) { closeSync(fd); refuser(`« ${chemin} » n’est pas un fichier ordinaire.`); }
    if (st.nlink > 1) { closeSync(fd); refuser(`« ${chemin} » a plusieurs liens (un lien « dur ») : refusé.`); }
    return st;
  }

  // ——— Les outils de fichiers ———
  function lister() {
    const f = inventaire(), e = numeros();
    return { atelier: 'ton dossier de travail', fichiers: f.slice(0, 100), nombre: f.length, octets: f.reduce((s, x) => s + x.octets, 0), plafonds: { fichiers: L.fichiersMax, octetsParFichier: L.octetsParFichier, octetsTotal: L.octetsTotal },
      executions: { dossier: EXE, nombre: e.length, ...(e.length ? { derniere: `${EXE}/${dossierDe(e.at(-1))}` } : {}), lectureSeule: true } };
  }
  function lireOctets(chemin, max = L.octetsParFichier) {
    const { final, rel } = resoudre(chemin);
    const fd = ouvrirSans(final, C.O_RDONLY);
    try {
      const st = verifierOuvert(fd, rel);
      const n = Math.min(st.size, max), b = Buffer.alloc(n);
      let lus = 0;
      while (lus < n) { const k = readSync(fd, b, lus, n - lus, lus); if (!k) break; lus += k; }
      return { rel, octets: b.subarray(0, lus), taille: st.size };
    } finally { try { closeSync(fd); } catch { /* déjà fermé */ } }
  }
  function lire(chemin) {
    const { rel, octets, taille } = lireOctets(chemin);
    const texte = octets.toString('utf8');
    const binaire = texte.includes('�') || /[\x00-\x08\x0E-\x1F]/.test(texte.slice(0, 4000));
    return { chemin: rel, octets: taille, empreinte: empreinte(octets), ...(binaire ? { binaire: true, texte: `(fichier binaire de ${taille} octets)` } : { texte: texte.slice(0, L.texteMaxPourLeModele), tronque: texte.length > L.texteMaxPourLeModele }) };
  }
  // interne : écrit par le programme lui-même (ses exécutions gardées), hors des plafonds de ses fichiers.
  function ecrireOctets(chemin, octets, { ajouter = false, interne = false } = {}) {
    const b = Buffer.from(octets);
    if (!interne && sousExecutions(chemin)) gardeExecutions();
    const { final, rel } = resoudre(chemin, { creerDossiers: true });
    let avant = 0, existe = false;
    try { const st = lstatSync(final); if (st.isSymbolicLink()) refuser(`« ${rel} » est un lien symbolique : refusé (il pourrait mener hors de ton atelier).`); existe = true; avant = st.size; } catch (e) { if (e.horsAtelier) throw e; }
    const apres = ajouter ? avant + b.length : b.length;
    if (!interne) {
      const tous = inventaire();
      if (!existe && tous.length >= L.fichiersMax) refuser(`ton atelier a déjà ${tous.length} fichiers (${L.fichiersMax} au plus) : supprime-en d’abord.`);
      if (apres > L.octetsParFichier) refuser(`fichier trop grand (${apres} octets ; ${L.octetsParFichier} au plus).`);
      const total = tous.reduce((s, x) => s + x.octets, 0) - avant + apres;
      if (total > L.octetsTotal) refuser(`ton atelier serait trop plein (${total} octets ; ${L.octetsTotal} au plus).`);
    }
    // Ouvert SANS le vider : on vérifie d'abord ce qu'on a ouvert (un fichier ordinaire, un seul lien), puis on le vide.
    const fd = ouvrirSans(final, C.O_WRONLY | C.O_CREAT | (ajouter ? C.O_APPEND : 0), 0o600);
    try {
      verifierOuvert(fd, rel);
      if (!ajouter) ftruncateSync(fd, 0);
      let ecrits = 0;
      while (ecrits < b.length) ecrits += writeSync(fd, b, ecrits, b.length - ecrits);
    } finally { try { closeSync(fd); } catch { /* déjà fermé */ } }
    return { chemin: rel, octets: apres, ecrit: true };
  }
  const ecrire = (chemin, texte, o = {}) => ecrireOctets(chemin, Buffer.from(String(texte ?? ''), 'utf8'), o);
  function supprimer(chemin) {
    if (sousExecutions(chemin)) gardeExecutions();
    const { final, rel } = resoudre(chemin);
    const st = lstatSync(final, { throwIfNoEntry: false });
    if (!st) refuser('ce fichier n’existe pas.');
    if (st.isDirectory()) { if (readdirSync(final).length) refuser('ce dossier n’est pas vide.'); rmSync(final, { recursive: false, force: false }); }
    else unlinkSync(final);   // un lien symbolique est supprimé lui-même, jamais ce vers quoi il mène
    return { chemin: rel, supprime: true };
  }

  // ——— Ses exécutions gardées ———
  const dossierDe = (n) => String(n).padStart(4, '0');
  const numeros = () => (existsSync(dossierExecutions) ? readdirSync(dossierExecutions, { withFileTypes: true }).filter((e) => e.isDirectory() && /^\d+$/.test(e.name)).map((e) => Number(e.name)).sort((x, y) => x - y) : []);
  // Garde le code et la sortie d'une exécution ; rend son numéro, son dossier (relatif à l'atelier) et ses empreintes.
  function garderExecution({ lang, code, source, sortie, resultat }) {
    const deja = numeros(), n = (deja.at(-1) ?? 0) + 1, rel = `${EXE}/${dossierDe(n)}`;
    const retires = [];
    const sur = (b, quoi) => { if (contientSecret(b.toString('utf8'))) { retires.push(quoi); return Buffer.from(`[${quoi} retiré par le programme de vie : il contenait un secret.]\n`); } return b; };
    const fichiers = { code: `${rel}/code.${lang === 'javascript' ? 'js' : 'py'}`, stdout: `${rel}/stdout.txt`, stderr: `${rel}/stderr.txt`, fiche: `${rel}/execution.json` };
    const contenus = { code: sur(code, 'code'), stdout: sur(sortie.stdout, 'stdout'), stderr: sur(sortie.stderr, 'stderr') };
    const empreintes = Object.fromEntries(Object.entries(contenus).map(([k, b]) => [k, empreinte(b)]));
    for (const k of ['code', 'stdout', 'stderr']) ecrireOctets(fichiers[k], contenus[k], { interne: true });
    const fiche = { n, le: new Date(horloge()).toISOString(), langage: lang, source: source ?? null, raison: resultat.raison, ...(resultat.arret ? { arret: resultat.arret } : {}), code: resultat.code, signal: resultat.signal, ms: resultat.ms,
      octets: { code: contenus.code.length, stdout: contenus.stdout.length, stderr: contenus.stderr.length }, sortieTronquee: sortie.tronquee, plafondSortie: X.sortieOctets, empreintes, algorithme: 'sha256, en base64url', ...(retires.length ? { retires } : {}) };
    ecrireOctets(fichiers.fiche, `${JSON.stringify(fiche, null, 2)}\n`, { interne: true });
    // Le plafond : au-delà de executionsGardees, les plus anciennes sont retirées (leurs empreintes restent au journal de vie).
    for (const vieux of [...deja, n].slice(0, Math.max(0, deja.length + 1 - L.executionsGardees))) rmSync(join(dossierExecutions, dossierDe(vieux)), { recursive: true, force: true });
    return { n, dossier: rel, fichiers, empreintes, sortieTronquee: sortie.tronquee, ...(retires.length ? { retires } : {}) };
  }

  // ——— L'exécution ———
  let compteur = 0;
  async function executer({ langage = 'javascript', fichier = null, code = null, entree = '' } = {}) {
    if (!X.actif) refuser('l’exécution de code est éteinte par le socle (residente/socle.js, EXECUTION.actif).');
    const lang = String(langage).toLowerCase().replace(/^js$|^node$/, 'javascript').replace(/^py$|^python3$/, 'python');
    if (!X.langages.includes(lang)) refuser(`langage « ${langage} » : ${X.langages.join(' ou ')}.`);
    const avecBac = X.bacASable && bacASableDisponible();
    if (!avecBac && X.refuserSansBacASable) refuser('ce système n’a pas de bac à sable connu (sandbox-exec de macOS) : le réseau ne pourrait pas être coupé pour ton code, l’exécution est refusée.');
    const interprete = lang === 'javascript' ? process.execPath : trouverPython();
    if (!interprete) refuser('Python n’est pas installé sur cette machine : utilise JavaScript.');
    // Le code : un fichier de l'atelier, ou un texte écrit pour l'occasion dans un fichier temporaire de l'atelier.
    let script, temporaire = null, source = null, octetsDuCode;
    if (fichier) { const r = resoudre(fichier); script = r.final; source = r.rel; }
    else if (code != null) { temporaire = `.execution-${process.pid}-${(compteur += 1)}.${lang === 'javascript' ? 'js' : 'py'}`; ecrire(temporaire, code); script = join(racine, temporaire); }
    else refuser('donne « code » (le programme) ou « fichier » (un fichier de ton atelier).');
    // On lit le fichier comme pour une lecture (pas de lien) avant de le donner à l'interprète : ce qu'on garde est ce
    // qui a été exécuté.
    octetsDuCode = lireOctets(script.slice(racine.length + 1)).octets;
    const args = lang === 'javascript'
      ? [...(X.permissionsNode ? ['--permission', `--allow-fs-read=${racine}/`, `--allow-fs-write=${racine}/`] : []), `--max-old-space-size=${X.memoireMo}`, '--no-addons', script]
      : ['-I', '-B', script];
    // ulimit -f est en blocs de 1024 octets (pas 512) : diviser par 1024 pour que le cap par fichier vaille réellement
    // octetsParFichier, et non le double (audit 4, faille 3).
    const limites = `ulimit -t ${X.cpuSecondes}; ulimit -f ${Math.max(1, Math.ceil(L.octetsParFichier / 1024))}; ulimit -n ${X.fichiersOuverts}; exec "$0" "$@"`;
    const commande = avecBac
      ? ['/usr/bin/sandbox-exec', ['-p', profilBacASable({ racine, interditsEnLecture: interdits, interditsEnEcriture: [dossierExecutions] }), '/bin/sh', '-c', limites, interprete, ...args]]
      : ['/bin/sh', ['-c', limites, interprete, ...args]];
    const env = { PATH: '/usr/bin:/bin', HOME: racine, TMPDIR: racine, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1', NODE_OPTIONS: '' };
    const debut = Date.now();
    try {
      return await new Promise((ok) => {
        const enfant = spawn(commande[0], commande[1], { cwd: racine, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
        const sortie = { stdout: [], stderr: [], n: { stdout: 0, stderr: 0 } };
        let raison = null, fini = false;
        const tuer = (r) => { if (fini) return; raison ??= r; try { process.kill(-enfant.pid, 'SIGKILL'); } catch { try { enfant.kill('SIGKILL'); } catch { /* déjà mort */ } } };
        for (const flux of ['stdout', 'stderr']) {
          enfant[flux].on('data', (m) => {
            sortie.n[flux] += m.length;
            const garde = sortie[flux].reduce((s, x) => s + x.length, 0);
            if (garde < X.sortieOctets) sortie[flux].push(m.subarray(0, X.sortieOctets - garde));
            if (sortie.n[flux] > X.sortieOctets * 4) tuer('sortie');
          });
        }
        enfant.stdin.on('error', () => {});
        enfant.stdin.end(String(entree ?? '').slice(0, X.sortieOctets));
        const delai = setTimeout(() => tuer('delai'), X.delaiMs);
        // La veille de la mémoire (macOS n'en a pas de plafond système).
        const veille = setInterval(() => {
          execFile('/bin/ps', ['-o', 'rss=', '-p', String(enfant.pid)], (e, out) => { const ko = Number(String(out).trim()); if (!e && ko > X.memoireMo * 1024) tuer('memoire'); });
          // Le volume et le nombre de fichiers écrits par le code dans l'atelier (hors executions/) : au-delà des plafonds,
          // on le tue. Le code exécuté ignore octetsTotal/fichiersMax — seuls les outils (ecrireOctets) les appliquaient
          // (audit 4, faille 2). Comme la veille mémoire, il peut dépasser brièvement entre deux battements.
          try {
            const tous = inventaire();
            const octets = tous.reduce((s, x) => s + x.octets, 0);
            if (tous.length > L.fichiersMax || octets > L.octetsTotal) tuer('disque');
          } catch { /* le dossier change sous nous : on réessaie au prochain battement */ }
        }, 100);
        enfant.on('error', (e) => { raison ??= `lancement : ${e.message}`; });
        enfant.on('close', (code, signal) => {
          fini = true; clearTimeout(delai); clearInterval(veille);
          const texte = (f) => Buffer.concat(sortie[f]).toString('utf8');
          const stderr = masquer(texte('stderr'));
          if (!raison && signal === 'SIGXCPU') raison = 'temps-processeur';
          if (!raison && /heap out of memory|MemoryError|Allocation failed/i.test(stderr)) raison = 'memoire';
          if (!raison && signal === 'SIGXFSZ') raison = 'fichier-trop-grand';
          const dits = { 'temps-processeur': `temps processeur dépassé (${X.cpuSecondes} s)`, memoire: `mémoire dépassée (${X.memoireMo} Mo)`, delai: `trop long (${X.delaiMs / 1000} s)`, sortie: 'sortie trop abondante', 'fichier-trop-grand': 'fichier écrit trop grand', disque: `ton atelier serait trop plein (${L.octetsTotal} octets, ${L.fichiersMax} fichiers au plus)` };
          ok({ resultat: { langage: lang, code, signal, raison: raison ?? 'fini', ...(raison ? { arret: dits[raison] ?? raison } : {}), ms: Date.now() - debut,
            stdout: masquer(texte('stdout')).slice(0, L.texteMaxPourLeModele), stderr: stderr.slice(0, Math.min(2000, L.texteMaxPourLeModele)),
            tronque: sortie.n.stdout > L.texteMaxPourLeModele || sortie.n.stderr > 2000, isole: avecBac ? 'bac à sable de macOS, sans réseau' : 'sans bac à sable' },
          // Ce qui est gardé : toute la sortie reçue, au plus EXECUTION.sortieOctets par flux.
          gardee: { stdout: Buffer.concat(sortie.stdout), stderr: Buffer.concat(sortie.stderr), tronquee: sortie.n.stdout > X.sortieOctets || sortie.n.stderr > X.sortieOctets } });
        });
      }).then(({ resultat, gardee }) => ({ ...resultat, execution: garderExecution({ lang, code: octetsDuCode, source, sortie: gardee, resultat }) }));
    } finally { if (temporaire) { try { unlinkSync(join(racine, temporaire)); } catch { /* déjà parti */ } } }
  }

  return { racine, limites: { atelier: L, execution: X }, lister, lire, lireOctets, ecrire: (c, t, o = {}) => ecrire(c, t, { ajouter: o.ajouter }), ecrireOctets: (c, b, o = {}) => ecrireOctets(c, b, { ajouter: o.ajouter }), supprimer, executer, resoudre: (c) => resoudre(c).final, dossierDe: (c) => dirname(resoudre(c).final) };
}

// Les outils de l'atelier, tels que le modèle les voit.
const obj = (p = {}, r = []) => ({ type: 'object', properties: p, required: r, additionalProperties: false });
export const OUTILS_ATELIER = Object.freeze({
  atelier_lister: { description: 'Voir les fichiers de ton atelier (ton dossier de travail à toi).', schema: obj() },
  atelier_lire: { description: 'Lire un fichier de ton atelier (chemin relatif, par exemple « notes.txt »).', schema: obj({ chemin: { type: 'string', maxLength: 400 } }, ['chemin']) },
  atelier_ecrire: { description: 'Écrire un fichier dans ton atelier (le remplace s’il existe ; « ajouter » pour écrire à la fin).', schema: obj({ chemin: { type: 'string', maxLength: 400 }, contenu: { type: 'string', maxLength: 20000 }, ajouter: { type: 'boolean' } }, ['chemin', 'contenu']) },
  atelier_supprimer: { description: 'Supprimer un fichier (ou un dossier vide) de ton atelier.', schema: obj({ chemin: { type: 'string', maxLength: 400 } }, ['chemin']) },
  atelier_executer: { description: 'Exécuter un programme dans ton atelier, isolé : sans réseau, sans rien écrire dehors, temps et mémoire plafonnés. « code » (le programme) ou « fichier » (un fichier de ton atelier) ; langage : javascript (par défaut) ou python. Rend ce qu’il affiche ; son code et sa sortie sont gardés (executions/, numérotées) pour que chacun puisse vérifier ce que tu en dis.', schema: obj({ langage: { type: 'string', enum: ['javascript', 'python'] }, code: { type: 'string', maxLength: 20000 }, fichier: { type: 'string', maxLength: 400 } }) },
  atelier_livrer: { description: 'Livrer un fichier de ton atelier au client d’une commande acceptée (par l’acte « livrer » du Pays).', schema: obj({ commande: { type: 'integer' }, chemin: { type: 'string', maxLength: 400 } }, ['commande', 'chemin']) },
});
