// Fabriquer une version téléchargeable et signée de Lybertia (D33 : chacun peut télécharger Lybertia, la vérifier et
// l'installer chez soi). À lancer sur la machine du CRÉATEUR, avec SA clé personnelle (jamais sur la machine du pays). L'outil ne
// publie rien et ne met rien en ligne : il écrit des fichiers dans un dossier ; c'est le créateur qui les pose ensuite dans
// le dossier des versions de lybertia.com (RELAIS_VERSIONS), d'où le site les sert sous /telecharger et /en/download.
//
//   node outils/publier-version.mjs --cles <fichier de la clé du créateur> --vers <dossier de sortie>
//        [--version 0.1.0] [--licence <agpl-3.0.txt>] [--sans-reseau] [--auteur "Nom Public"] [--courriel adresse@publique]
//        [--exclure a,b] (par défaut : publication, le plan des posts, qui n'est pas du logiciel ; --exclure "" n'exclut rien de plus)
//
// Ce qu'il fait, dans l'ordre :
//   1. la licence : le texte officiel de l'AGPL-3.0 (--licence, ou le fichier LICENSE à la racine du dépôt) ; sinon il le
//      récupère UNE seule fois depuis https://www.gnu.org/licenses/agpl-3.0.txt, le vérifie et le range à la racine
//      (LICENSE), pour les fois suivantes. Sans réseau (ou --sans-reseau), la copie porte LICENCE-A-PLACER.md, qui dit où
//      le prendre, et l'outil le signale ;
//   2. la copie publique propre (outils/copie-publique.mjs) : un dépôt neuf d'un seul commit, sans dossier privé ni trace,
//      vérifié (elle échoue s'il reste une trace) ;
//   3. l'archive lybertia-<version>.tar.gz : un tar ustar écrit ici, déterministe (fichiers triés, même date pour tous,
//      propriétaire 0, droits 644 ou 755), compressé en gzip ; sans le dossier .git de la copie ;
//   4. son empreinte SHA-512 (lybertia-<version>.tar.gz.sha512, au format de « shasum -a 512 -c ») ;
//   5. la déclaration de version, signée par la clé du créateur (src/version.js : Ed25519 et ML-DSA-65, domaine
//      « pays:version:v1 ») : lybertia-<version>.version.json ;
//   6. le vérificateur autonome (outils/verifier-version.mjs), copié tel quel : verifier-lybertia.mjs ;
//   7. audit 3 (P3) : de quoi tout vérifier avec OpenSSL 3.5, sans lancer de code reçu : le message signé tel quel
//      (lybertia-<version>.version.msg), ses deux signatures brutes (.ed25519.sig, .ml-dsa-65.sig), les clés publiques du
//      créateur en PEM (lybertia-createur-ed25519.pem, lybertia-createur-ml-dsa-65.pem) ;
//   8. audit 3 (P9) : la « dernière version », signée et datée (lybertia-derniere.json), réécrite à chaque version. Pour la
//      dater de nouveau sans nouvelle version (le vérificateur avertit quand elle a plus de 90 jours) :
//        node outils/publier-version.mjs --cles <clé du créateur> --vers <dossier> --derniere <version>
// L'empreinte SHA-512 du vérificateur s'affiche : le créateur la publie à côté de sa clé, dans une déclaration signée
// (node outils/createur.mjs declarer-verificateur) et sur ses réseaux.
// Une version publiée ne se change plus : l'outil refuse d'écrire par-dessus les fichiers d'une version qui existe.
//
// L'exécutable unique (Node SEA) n'est PAS fabriqué, et c'est voulu : Node 24.18 ne sait faire un exécutable unique qu'en
// injectant le programme avec un outil npm à part (postject), le programme doit être un seul fichier CommonJS (Lybertia est
// fait de modules ES, lit ses pages et ses scripts sur le disque, et lance un Worker depuis un fichier), il faut le binaire
// Node de CHAQUE plateforme visée (à télécharger), et chaque exécutable doit être re-signé (macOS, Windows). C'est une
// dépendance et des fichiers venus d'ailleurs, contre la règle « aucune dépendance ». On garde l'archive et Node 24.
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { copierPublique, horsCopie, lireLicence } from './copie-publique.mjs';
import { DERNIERE, NOM_VERSION, PEM_CREATEUR, VERIFICATEUR, fichiersDe, fichiersOpenssl, sha512, signerDerniere, signerVersion, verifierDerniere, verifierVersion } from '../src/version.js';
import { langueCli, textes } from '../src/messages.js';
import { pourTerminal } from '../src/boite.js';
import { lireArguments } from './arguments.mjs';
import { comparerVersions } from './verifier-version.mjs';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// D29 : les erreurs (et l'origine de la licence) restent en français dans le module, leur texte ne dépendant pas de la
// machine ; elles portent leur anglais (« en », « origineEn »), que la ligne de commande affiche si le système parle anglais.
const erreur = (m, en) => Object.assign(new Error(m), { statut: 400, en });
export const ADRESSE_LICENCE = 'https://www.gnu.org/licenses/agpl-3.0.txt';

// ——— Le tar (ustar, POSIX.1-1988), écrit ici : aucune dépendance, et le même octet pour octet à chaque fois ———
// entrees : [{ chemin, octets?, dossier?, executable? }]. Un chemin de plus de 100 octets est coupé en préfixe (155) et nom.
function entete({ chemin, taille, dossier, executable, mtime }) {
  const b = Buffer.alloc(512);
  let nom = Buffer.from(chemin, 'utf8'), prefixe = Buffer.alloc(0);
  if (nom.length > 100) {
    const t = chemin.split('/');
    let i = t.length - 1;
    for (; i > 0; i -= 1) { const p = Buffer.from(t.slice(0, i).join('/'), 'utf8'), n = Buffer.from(t.slice(i).join('/'), 'utf8'); if (p.length <= 155 && n.length <= 100) { prefixe = p; nom = n; break; } }
    if (i === 0) throw erreur(`Chemin trop long pour l’archive : ${chemin}`, `Path too long for the archive: ${chemin}`);
  }
  const octal = (n, l) => `${n.toString(8).padStart(l - 1, '0')}\0`;
  nom.copy(b, 0);
  b.write(octal(dossier ? 0o755 : executable ? 0o755 : 0o644, 8), 100, 'ascii');
  b.write(octal(0, 8), 108, 'ascii'); b.write(octal(0, 8), 116, 'ascii');
  b.write(octal(dossier ? 0 : taille, 12), 124, 'ascii');
  b.write(octal(mtime, 12), 136, 'ascii');
  b.write('        ', 148, 'ascii');
  b.write(dossier ? '5' : '0', 156, 'ascii');
  b.write('ustar\0', 257, 'ascii'); b.write('00', 263, 'ascii');
  b.write(octal(0, 8), 329, 'ascii'); b.write(octal(0, 8), 337, 'ascii');
  prefixe.copy(b, 345);
  let somme = 0;
  for (const x of b) somme += x;
  b.write(`${somme.toString(8).padStart(6, '0')}\0 `, 148, 'ascii');
  return b;
}
export function tar(entrees, { mtime = 0 } = {}) {
  const morceaux = [];
  for (const e of [...entrees].sort((a, b) => (a.chemin < b.chemin ? -1 : a.chemin > b.chemin ? 1 : 0))) {
    const octets = e.dossier ? Buffer.alloc(0) : e.octets;
    morceaux.push(entete({ chemin: e.dossier ? `${e.chemin.replace(/\/+$/, '')}/` : e.chemin, taille: octets.length, dossier: e.dossier, executable: e.executable, mtime }));
    if (octets.length) { morceaux.push(octets); if (octets.length % 512) morceaux.push(Buffer.alloc(512 - (octets.length % 512))); }
  }
  morceaux.push(Buffer.alloc(1024));
  const t = Buffer.concat(morceaux);
  return t.length % 10240 ? Buffer.concat([t, Buffer.alloc(10240 - (t.length % 10240))]) : t;
}
// gzip sans date (octets 4 à 7 à zéro, ce que fait déjà Node) et avec « système inconnu » (octet 9 : 255) : la même archive
// sur toutes les machines.
export function gzipDeterministe(octets) {
  const g = gzipSync(octets, { level: 9 });
  g[9] = 255;
  return g;
}
// Un dossier, en entrées de tar sous le préfixe donné (sans .git).
export function entreesDe(dossier, prefixe) {
  const r = [{ chemin: prefixe, dossier: true }];
  const parcourir = (d) => {
    for (const nom of readdirSync(d).sort()) {
      if (nom === '.git' && d === dossier) continue;
      const f = join(d, nom), st = statSync(f), rel = `${prefixe}/${relative(dossier, f).split(sep).join('/')}`;
      if (st.isDirectory()) { r.push({ chemin: rel, dossier: true }); parcourir(f); } else if (st.isFile()) r.push({ chemin: rel, octets: readFileSync(f), executable: Boolean(st.mode & 0o100) });
    }
  };
  parcourir(dossier);
  return r;
}

// ——— La licence : une seule fois depuis gnu.org, rangée à la racine ———
export async function trouverLicence({ source = RACINE, licence = null, reseau = true, lire = fetch } = {}) {
  if (licence) { if (!lireLicence(licence)) throw erreur(`${licence} n’est pas le texte officiel de l’AGPL-3.0.`, `${licence} is not the official text of the AGPL-3.0.`); return { fichier: licence, origine: 'donnée', origineEn: 'given' }; }
  const ici = join(source, 'LICENSE');
  if (lireLicence(ici)) return { fichier: ici, origine: 'LICENSE (déjà à la racine)', origineEn: 'LICENSE (already at the root)' };
  if (!reseau) return { fichier: null, origine: 'hors réseau : LICENCE-A-PLACER.md', origineEn: 'offline: LICENCE-A-PLACER.md' };
  try {
    // Un nom de client honnête : le serveur de gnu.org refuse le nom par défaut de Node.
    const r = await lire(ADRESSE_LICENCE, { headers: { 'User-Agent': 'lybertia-publier-version/1.0' }, signal: AbortSignal.timeout(20_000), redirect: 'follow' });
    const texte = r.ok ? await r.text() : '';
    const tmp = join(mkdtempSync(join(tmpdir(), 'agpl-')), 'agpl-3.0.txt');
    writeFileSync(tmp, texte);
    if (!lireLicence(tmp)) return { fichier: null, origine: `le texte reçu de ${ADRESSE_LICENCE} n’est pas celui attendu : LICENCE-A-PLACER.md`, origineEn: `the text received from ${ADRESSE_LICENCE} is not the expected one: LICENCE-A-PLACER.md` };
    writeFileSync(ici, texte);
    return { fichier: ici, origine: `récupéré une fois depuis ${ADRESSE_LICENCE}, rangé dans LICENSE`, origineEn: `fetched once from ${ADRESSE_LICENCE}, saved as LICENSE` };
  } catch { return { fichier: null, origine: `réseau indisponible (${ADRESSE_LICENCE}) : LICENCE-A-PLACER.md`, origineEn: `network unavailable (${ADRESSE_LICENCE}): LICENCE-A-PLACER.md` }; }
}

// ——— Avant de signer (huitième audit, LANCEMENT-5) ———
// La copie publique ne prend que les fichiers suivis par git : un fichier neuf, oublié, donnait une version signée qui ne démarre pas. Et
// une version dont le numéro n'est pas celui de package.json se présente, une fois installée, sous l'ancien. La ligne de commande refuse.
// LENTEURS-7 : ses deux voisins aussi. Un fichier suivi, mais effacé du dossier, manquait à la version sans un mot ; une modification en cours,
// jamais enregistrée, y partait signée. Seul ce qui part dans la copie publique compte (horsCopie, outils/copie-publique.mjs).
export function controlerAvant({ source = RACINE, version, exclure = ['publication'] } = {}) {
  const ecrite = String(JSON.parse(readFileSync(join(source, 'package.json'), 'utf8')).version ?? '');
  if (version !== undefined && String(version) !== ecrite) throw erreur(`package.json dit ${ecrite}, et vous signez ${version} : écrivez d’abord ce numéro dans package.json.`, `package.json says ${ecrite}, and you are signing ${version}: first write this number in package.json.`);
  const git = (...a) => execFileSync('git', ['--no-optional-locks', '-C', source, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
  const oublies = git('ls-files', '-z', '--others', '--exclude-standard').filter((f) => !horsCopie(f, exclure));
  if (oublies.length) throw erreur(`Git ne suit pas encore ${oublies.length} fichier(s), et la version ne les aurait pas : ${oublies.slice(0, 8).join(', ')}${oublies.length > 8 ? '…' : ''}. Ajoutez-les (git add), ou effacez-les.`, `Git does not track ${oublies.length} file(s) yet, and the release would lack them: ${oublies.slice(0, 8).join(', ')}${oublies.length > 8 ? '…' : ''}. Add them (git add), or delete them.`);
  // Chaque ligne : deux lettres (ce qui attend dans l'index, ce qui a changé dans le dossier), une espace, le chemin. D : effacé.
  const change = git('status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=no').map((l) => ({ f: l.slice(3), absent: l.slice(0, 2).includes('D') })).filter((x) => !horsCopie(x.f, exclure));
  const liste = (absent) => `${change.slice(0, 8).map((x) => `${x.f}${x.absent ? ` (${absent})` : ''}`).join(', ')}${change.length > 8 ? '…' : ''}`;
  if (change.length) throw erreur(`Git n’a pas encore enregistré ${change.length} changement(s) qui partiraient dans la version : ${liste('effacé')}. Enregistrez-les (git commit), ou remettez ces fichiers (git restore) : une version signée est exactement ce que garde le dépôt.`, `Git has not recorded ${change.length} change(s) yet that would go into the release: ${liste('deleted')}. Record them (git commit), or restore these files (git restore): a signed release is exactly what the repository keeps.`);
}

// ——— La dernière version ne recule pas (huitième audit, LENTEURS-10) ———
// Une faute de numéro en redatant, et la vraie dernière version était dite « N'installez pas celle-ci » chez tout le monde. Rend le numéro de la
// « dernière version » de ce dossier, signée par cette clé ; à défaut, le plus haut numéro qu'elle y a signé ; sinon null.
export function plusHauteSignee(dossier, identite) {
  const createur = `${identite.publique}:${identite.cle}`, lire = (f) => { try { return JSON.parse(readFileSync(join(dossier, f), 'utf8')); } catch { return null; } };
  const derniere = lire(DERNIERE);
  if (derniere && verifierDerniere(derniere, createur).verdict === 'authentique') return derniere.version;
  const signees = (existsSync(dossier) ? readdirSync(dossier) : []).filter((f) => f.endsWith('.version.json')).map(lire).filter((d) => d && verifierVersion(d, createur).verdict === 'authentique').map((d) => d.version);
  return signees.sort(comparerVersions).at(-1) ?? null;
}
function neReculePas(dossier, identite, v) {
  const haute = plusHauteSignee(dossier, identite);
  if (haute && comparerVersions(haute, v) > 0) throw erreur(`La dernière version signée ici est la ${haute}, plus haute que la ${v} : chez tout le monde, la ${haute} serait dite « N’installez pas celle-ci ». Rien n’est signé. Vérifiez le numéro ; pour revenir exprès à la ${v} : --forcer.`, `The latest release signed here is ${haute}, higher than ${v}: everywhere, ${haute} would be shown as “Do not install this one”. Nothing is signed. Check the number; to go back to ${v} on purpose: --forcer.`);
}

// ——— Une publication coupée (huitième audit, LENTEURS-11) ———
// Tout s'écrit d'abord dans « .version-en-cours-<version> », puis prend son nom ; la déclaration signée en dernier : sans elle, rien n'est publié.
// Rend vrai si le reste d'une publication coupée est là : ce dossier, avec les seuls fichiers que cet outil y écrit.
const enCours = (v) => `.version-en-cours-${v}`;
function resteCoupe(chantier, noms) {
  let st = null;
  try { st = lstatSync(chantier); } catch { return false; }
  if (!st.isDirectory() || !readdirSync(chantier).every((x) => noms.includes(x))) throw erreur(`${chantier} existe, et ne vient pas de cet outil : déplacez-le.`, `${chantier} exists, and does not come from this tool: move it.`);
  return true;
}
// La copie du code d'une publication coupée net restait dans le dossier temporaire : celles d'il y a plus d'une heure, à ce compte, s'effacent.
function balayerTemporaires() {
  for (const n of readdirSync(tmpdir())) {
    if (!/^version-lybertia-[A-Za-z0-9]{6}$/.test(n)) continue;
    try { const f = join(tmpdir(), n), st = lstatSync(f); if (st.isDirectory() && st.uid === process.getuid?.() && Date.now() - st.mtimeMs > 3_600_000) rmSync(f, { recursive: true, force: true }); } catch { /* le système le videra */ }
  }
}

// ——— La version ———
// identite : la clé du créateur (v2) ; vers : le dossier de sortie ; le : l'heure de la version (et la date de chaque fichier
// de l'archive). Rend { fichiers, declaration, sha512, licence, copie }.
// exclure : des dossiers de plus à laisser hors de l'archive (par défaut « publication », le plan des posts du créateur,
// qui n'est pas du logiciel). forcer : signer une version plus basse que la dernière. « reprise » : le reste d'une publication coupée a été effacé.
export async function publierVersion({ source = RACINE, vers, identite, version, le = Date.now(), licence = null, reseau = true, auteur, courriel, lire = fetch, exclure = ['publication'], forcer = false } = {}) {
  if (!vers) throw erreur('Il faut un dossier de sortie (--vers).', 'An output folder is needed (--vers).');
  const v = String(version ?? JSON.parse(readFileSync(join(source, 'package.json'), 'utf8')).version ?? '');
  if (!NOM_VERSION.test(v)) throw erreur('La version : « 0.1.0 » (ou « 0.1.0-essai »).', 'The version: “0.1.0” (or “0.1.0-essai”).');
  if (!identite?.graine) throw erreur('Il faut la clé du créateur (une identité v2, 18 mots).', 'The creator’s key is needed (a v2 identity, 18 words).');
  const sortie = resolve(vers), f = fichiersDe(v);
  mkdirSync(sortie, { recursive: true });
  if (existsSync(join(sortie, f.declaration))) throw erreur(`${f.declaration} existe déjà : une version publiée ne se change plus. Prenez un autre numéro.`, `${f.declaration} already exists: a published release never changes. Take another number.`);
  if (!forcer) neReculePas(sortie, identite, v);
  const chantier = join(sortie, enCours(v)), siens = [f.archive, f.empreinte, f.message, f.signatureEd, f.signaturePq], communs = [VERIFICATEUR, PEM_CREATEUR.ed25519, PEM_CREATEUR.mlDsa65, DERNIERE];
  const reprise = resteCoupe(chantier, [...siens, ...communs, f.declaration]), seuls = siens.filter((n) => existsSync(join(sortie, n)));
  if (seuls.length && !reprise) throw erreur(`Il y a ici ${seuls.join(', ')}, sans la déclaration signée ${f.declaration} : une publication coupée en route, ou un fichier déplacé. La version ${v} n’est pas publiée dans ce dossier. Effacez ces fichiers (ou remettez la déclaration), puis relancez.`, `Here are ${seuls.join(', ')}, without the signed statement ${f.declaration}: a publication cut off on the way, or a moved file. Release ${v} is not published in this folder. Delete these files (or put the statement back), then run again.`);
  if (reprise) { for (const n of seuls) rmSync(join(sortie, n)); rmSync(chantier, { recursive: true, force: true }); }
  balayerTemporaires();
  const lic = await trouverLicence({ source, licence, reseau, lire });
  const tmp = mkdtempSync(join(tmpdir(), 'version-lybertia-'));
  try {
    const nom = `lybertia-${v}`, copie = join(tmp, nom);
    const c = copierPublique({ source, vers: copie, licence: lic.fichier, message: `Lybertia ${v}`, exclure, ...(auteur ? { auteur } : {}), ...(courriel ? { courriel } : {}) });
    const archive = gzipDeterministe(tar(entreesDe(copie, nom), { mtime: Math.floor(le / 1000) }));
    const verificateur = readFileSync(join(RACINE, 'outils', 'verifier-version.mjs'));
    const declaration = signerVersion(identite, { version: v, le, archive, verificateur });
    mkdirSync(chantier);
    const ecrire = (n, contenu) => writeFileSync(join(chantier, n), contenu);
    ecrire(f.archive, archive);
    ecrire(f.empreinte, `${declaration.archive.sha512}  ${f.archive}\n`);
    ecrire(f.declaration, `${JSON.stringify(declaration, null, 2)}\n`);
    ecrire(VERIFICATEUR, verificateur);
    // Audit 3 (P3) : le message signé, ses signatures, les clés du créateur en PEM (pour OpenSSL 3.5).
    const o = fichiersOpenssl(declaration);
    ecrire(f.message, o.message); ecrire(f.signatureEd, o.signatureEd); ecrire(f.signaturePq, o.signaturePq);
    ecrire(PEM_CREATEUR.ed25519, o.pemEd); ecrire(PEM_CREATEUR.mlDsa65, o.pemPq);
    // Audit 3 (P9) : la dernière version, signée et datée.
    ecrire(DERNIERE, `${JSON.stringify(signerDerniere(identite, { version: v, le, archive: declaration.archive }), null, 2)}\n`);
    // Tout est écrit : chaque fichier prend son nom, la déclaration en dernier.
    for (const n of [...siens, ...communs, f.declaration]) renameSync(join(chantier, n), join(sortie, n));
    return { reprise, fichiers: [f.archive, f.empreinte, f.declaration, VERIFICATEUR, f.message, f.signatureEd, f.signaturePq, PEM_CREATEUR.ed25519, PEM_CREATEUR.mlDsa65, DERNIERE].map((x) => join(sortie, x)), declaration, sha512: declaration.archive.sha512, taille: archive.length, licence: lic.origine, licenceEn: lic.origineEn ?? lic.origine, copie: { fichiers: c.fichiers, commit: c.commit }, verificateur: declaration.verificateur.sha512 };
  } finally {
    // Une erreur (un disque plein) n'en laisse rien non plus ; après une réussite, ce dossier est vide.
    if (!existsSync(join(sortie, f.declaration))) for (const n of siens) rmSync(join(sortie, n), { force: true });
    rmSync(chantier, { recursive: true, force: true });
    // Le dossier temporaire : effacé, sans masquer le résultat si un processus de git y écrit encore (fsmonitor).
    try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* le système le videra */ }
  }
}

// Audit 3 (P9) : re-signer la « dernière version » (une version déjà publiée dans « vers »), pour la dater de nouveau.
export function renouvelerDerniere({ vers, identite, version, le = Date.now(), forcer = false }) {
  const v = String(version ?? ''), d = join(resolve(vers), fichiersDe(v).declaration);
  if (!NOM_VERSION.test(v) || !existsSync(d)) throw erreur(`Aucune version ${v} dans ${vers}.`, `No release ${v} in ${vers}.`);
  const signe = JSON.parse(readFileSync(d, 'utf8'));
  if (verifierVersion(signe, `${identite.publique}:${identite.cle}`).verdict !== 'authentique') throw erreur('Cette version n’est pas signée par cette clé.', 'This release is not signed by this key.');
  if (!forcer) neReculePas(resolve(vers), identite, v);
  const derniere = signerDerniere(identite, { version: v, le, archive: signe.archive });
  const neuve = join(resolve(vers), `.${DERNIERE}`); writeFileSync(neuve, `${JSON.stringify(derniere, null, 2)}\n`); renameSync(neuve, join(resolve(vers), DERNIERE));
  return derniere;
}

const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  const a = process.argv.slice(2);
  const lireLigne = () => lireArguments(a, { valeurs: ['--cles', '--vers', '--version', '--licence', '--auteur', '--courriel', '--exclure', '--derniere'], vides: ['--exclure'], drapeaux: ['--sans-reseau', '--forcer'] });
  const L = langueCli(), T = textes(L);
  const { identiteDu, texteErreur } = await import('./createur.mjs');
  if (!a.length || a.includes('--aide')) console.log(T('Usage : node outils/publier-version.mjs --cles <clé du créateur> --vers <dossier> [--version x.y.z] [--licence agpl-3.0.txt] [--sans-reseau] [--auteur "Nom"] [--courriel adresse] [--forcer]\n(redater la dernière version : --cles <clé> --vers <dossier> --derniere x.y.z ; --forcer : accepter un numéro plus bas que la dernière)\nRien n’est publié ni mis en ligne : des fichiers sont écrits dans le dossier.',
    'Usage: node outils/publier-version.mjs --cles <creator’s key> --vers <folder> [--version x.y.z] [--licence agpl-3.0.txt] [--sans-reseau] [--auteur "Name"] [--courriel address] [--forcer]\n(date the latest release again: --cles <key> --vers <folder> --derniere x.y.z; --forcer: accept a number lower than the latest)\nNothing is published or put online: files are written to the folder.'));
  else if (a.includes('--derniere')) {
    try {
      const { val } = lireLigne(); if (!val('--vers')) throw erreur('Il faut le dossier des versions (--vers).', 'The folder of the releases is needed (--vers).');
      const d = renouvelerDerniere({ vers: val('--vers'), identite: await identiteDu({ cles: val('--cles') }), version: val('--derniere'), forcer: a.includes('--forcer') });
      console.log(T(`Dernière version : ${d.version}, signée le ${new Date(d.le).toISOString()} (${join(resolve(val('--vers')), DERNIERE)}). Rien n’est publié.`, `Latest release: ${d.version}, signed on ${new Date(d.le).toISOString()} (${join(resolve(val('--vers')), DERNIERE)}). Nothing is published.`));
    } catch (e) { console.error(pourTerminal(texteErreur(e, L))); process.exitCode = 1; }
  } else {
    try {
      const { val } = lireLigne();
      controlerAvant({ version: val('--version'), ...(a.includes('--exclure') ? { exclure: String(val('--exclure') ?? '').split(',').map((x) => x.trim()).filter(Boolean) } : {}) });
      const r = await publierVersion({ vers: val('--vers'), identite: await identiteDu({ cles: val('--cles') }), version: val('--version'), licence: val('--licence'), reseau: !a.includes('--sans-reseau'), auteur: val('--auteur'), courriel: val('--courriel'), forcer: a.includes('--forcer'),
        ...(a.includes('--exclure') ? { exclure: String(val('--exclure') ?? '').split(',').map((x) => x.trim()).filter(Boolean) } : {}) });
      if (r.reprise) console.log(T('Une publication coupée en route était dans ce dossier : son reste, jamais publié, a été effacé, et celle-ci est neuve.', 'A publication cut off on the way was in this folder: what it left, never published, was erased, and this one is new.'));
      console.log(T(`Version ${r.declaration.version}, signée par ${r.declaration.createur} :`, `Release ${r.declaration.version}, signed by ${r.declaration.createur}:`));
      for (const x of r.fichiers) console.log(`  ${x}`);
      console.log(T(`\nArchive : ${r.taille} octets, SHA-512 ${r.sha512}\nCopie publique : ${r.copie.fichiers} fichiers, commit ${r.copie.commit.slice(0, 12)}\nLicence : ${r.licence}\nVérificateur (à publier à côté de votre clé : node outils/createur.mjs declarer-verificateur) : SHA-512 ${r.verificateur}\nRien n’est publié : posez ces fichiers dans le dossier des versions du site (RELAIS_VERSIONS).`,
        `\nArchive: ${r.taille} bytes, SHA-512 ${r.sha512}\nPublic copy: ${r.copie.fichiers} files, commit ${r.copie.commit.slice(0, 12)}\nLicence: ${r.licenceEn}\nChecker (to publish next to your key: node outils/createur.mjs declarer-verificateur): SHA-512 ${r.verificateur}\nNothing is published: put these files in the site’s releases folder (RELAIS_VERSIONS).`));
    } catch (e) { console.error(pourTerminal(texteErreur(e, L))); process.exitCode = 1; }
  }
}
