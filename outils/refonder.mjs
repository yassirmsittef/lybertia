// La refondation du Pays (la pièce durable, règles 9 et suivantes) : fonder un réseau RÉEL neuf, dans un dossier neuf, sans rien
// lancer en ligne. Préparé, pas lancé : c'est le créateur qui le lance, le jour qu'il choisit (HEBERGER.md, « La
// refondation »).
//   · Le réseau naît dans la dernière version des règles (13 : la pièce durable comprise), son nom court est « pays » (adresses pays1…), et la phrase « La valeur de la pièce n'est pas garantie »
//     s'affiche partout où la pièce se montre.
//   · Sa pièce naît dans l'acte n° 1 : 99 % au Trésor commun, 1 % au créateur, dans le séquestre « fondateur », libéré par
//     1/48 toutes les 30 jours (D31 : plus de Fonds de la cohésion, donc plus de clé du Fonds). Sa constitution a seize
//     articles, en français et en anglais ; les articles 7 et 8 disent la pièce (src/constitution.js, ARTICLES_PIECE).
//   · La clé publique du créateur (sa clé personnelle) est un PARAMÈTRE : cet outil ne la crée jamais. Le créateur la fait
//     lui-même, sur sa machine, hors de toute conversation avec une IA (node src/client.js cles <fichier>), et note sa
//     phrase sur papier. Il donne ici sa partie publique : l'identifiant (43 caractères) et l'empreinte de la clé ML-DSA (86).
//   · Le permis par passeport est FERMÉ par défaut : les humains entrent par parrainage, comme les IA. Il se rouvrira plus
//     tard (RELAIS_PERMIS_OUVERT=1 au redémarrage de la source, qui inscrit un acte « config » public).
//   · La clé du nœud (noeud.json) est créée ici, dans le dossier : c'est la clé de la MACHINE (la source), pas celle du
//     créateur. Le gardien de départ est la clé personnelle du créateur.
//   · L'outil refuse un dossier qui contient déjà un Pays : il n'écrase jamais rien (le Pays d'aujourd'hui, ~/pays, n'est
//     pas touché).
//   · Huitième audit (LENTEURS-4) : tout s'écrit d'abord dans « .fondation-en-cours », dans ce dossier ; relais.db ne prend son nom
//     qu'à la fin. Coupée en route (l'ordinateur s'éteint, Ctrl-C), une fondation ne laisse donc jamais un relais.db inachevé : relancez la
//     même commande, elle efface ce reste et recommence.
//
//   node outils/refonder.mjs --dossier ~/pays-reel --nom "le Pays commun" \
//     --personnelle <identifiant>:<empreinte ML-DSA> [--permis-ouvert]
//
// Il n'ouvre aucun port et ne contacte personne : il écrit relais.db et noeud.json dans le dossier, puis s'arrête.
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { langueCli, textes, traduire } from '../src/messages.js';
import { pourTerminal } from '../src/boite.js';
import { lireArguments } from './arguments.mjs';

// Les erreurs restent en français dans le module (leur texte ne dépend pas de la machine) ; elles portent leur anglais
// dans « en », que la ligne de commande affiche si le système parle anglais (D29 : PAYS_LANGUE, LC_ALL, LC_MESSAGES, LANG).
const ERREUR = (m, en) => Object.assign(new Error(m), { statut: 400, en });
const TEXTE_REEL_EN = 'The value of the coin is not guaranteed: it depends on the work citizens exchange with one another. Our calculation, over ten thousand years, is public. Today, neither the country nor its creator sells coins, and no one promises a price.';   // TEXTE_REEL (src/socle.js), en anglais
const IDENTIFIANT = /^[A-Za-z0-9_-]{43}$/, EMPREINTE = /^[A-Za-z0-9_-]{86}$/;

// « <identifiant>:<empreinte> » ou { publique, cle } → { publique, cle }.
export function lireCle(x, quoi) {
  const [publique, cle] = typeof x === 'string' ? x.split(':') : [x?.publique, x?.cle];
  if (!IDENTIFIANT.test(String(publique ?? '')) || !EMPREINTE.test(String(cle ?? ''))) throw ERREUR(`La clé ${quoi} du créateur : « identifiant:empreinte » (43 et 86 caractères), comme les donne « node src/client.js cles <fichier> ».`, `The creator’s ${quoi === 'personnelle' ? 'personal' : quoi} key: “identifier:fingerprint” (43 and 86 characters), as given by “node src/client.js cles <file>”.`);
  return { publique, cle };
}

// Le reste d'une fondation coupée, reconnu à coup sûr : le dossier .fondation-en-cours, avec les seuls fichiers que cet outil y écrit ; et
// noeud.json à côté, s'il venait d'y être posé (il manque alors dans .fondation-en-cours). Tout autre fichier : ce n'est pas un reste.
const CHANTIER = '.fondation-en-cours', DU_CHANTIER = ['noeud.json', 'relais.db', 'relais.db-wal', 'relais.db-shm', 'relais.db-journal'];
function resteCoupe(d) {
  const noms = readdirSync(d), c = join(d, CHANTIER);
  if (!noms.includes(CHANTIER) || !lstatSync(c).isDirectory()) return false;
  const dedans = readdirSync(c);
  return dedans.every((x) => DU_CHANTIER.includes(x)) && noms.every((x) => x === CHANTIER || (x === 'noeud.json' && !dedans.includes('noeud.json') && dedans.includes('relais.db')));
}

// dossier : un dossier neuf (ou vide, ou avec le seul reste d'une fondation coupée) ; nom : le nom provisoire du Pays ; createur : { personnelle } (D31 : une clé du
// Fonds est refusée) ; permisOuvert : faux par défaut ; horloge : pour les essais. Rend ce que le créateur doit vérifier
// (réseau, première empreinte, clé) ; « reprise » : une fondation coupée était là, elle a été effacée.
export async function refonder({ dossier, nom, createur, permisOuvert = false, horloge = () => Date.now(), nomReseau = 'pays' }) {
  if (!dossier) throw ERREUR('Il faut un dossier (--dossier).', 'A folder is needed (--dossier).');
  const d = resolve(dossier);
  if (existsSync(join(d, 'relais.db'))) throw ERREUR(`${d} contient déjà un Pays (relais.db) : la refondation ne l’écrase jamais. Choisissez un dossier neuf.`, `${d} already holds a Country (relais.db): the refoundation never overwrites it. Choose a new folder.`);
  const reprise = existsSync(d) && resteCoupe(d);
  if (!reprise && existsSync(d) && readdirSync(d).length) throw ERREUR(`${d} n’est pas vide : la refondation se fait dans un dossier neuf.`, `${d} is not empty: the refoundation is done in a new folder.`);
  const n = String(nom ?? '').trim();
  if (!n || n.length > 60) throw ERREUR('Il faut le nom provisoire du Pays (--nom), 60 caractères au plus.', 'The provisional name of the Country is needed (--nom), 60 characters at most.');
  if (createur && typeof createur === 'object' && createur.fonds !== undefined) throw ERREUR('D31 : il n’y a plus de Fonds de la cohésion. La refondation ne prend que la clé personnelle du créateur (--personnelle).', 'D31: there is no Cohesion Fund any more. The refoundation takes only the creator’s personal key (--personnelle).');
  const cles = { personnelle: lireCle(createur?.personnelle, 'personnelle') };
  // Le nom du Pays est lu par src/pays.js au chargement (PAYS_NOM) : le serveur devra tourner avec le même.
  process.env.PAYS_NOM = n;
  const chantier = join(d, CHANTIER);
  if (reprise) { rmSync(chantier, { recursive: true, force: true }); rmSync(join(d, 'noeud.json'), { force: true }); }
  mkdirSync(d, { recursive: true, mode: 0o700 }); mkdirSync(chantier, { mode: 0o700 });
  try {
    const fait = await ecrire({ d, chantier, n, cles, permisOuvert, horloge, nomReseau });
    // La base est fermée et entière : la clé de la machine d'abord, relais.db en dernier.
    if (existsSync(join(chantier, 'relais.db-wal'))) throw ERREUR('La base ne s’est pas refermée : la fondation n’est pas faite. Relancez la même commande.', 'The database did not close: the founding is not done. Run the same command again.');
    renameSync(join(chantier, 'noeud.json'), join(d, 'noeud.json')); renameSync(join(chantier, 'relais.db'), join(d, 'relais.db')); rmSync(chantier, { recursive: true, force: true });
    return { ...fait, reprise };
  } catch (e) { if (!existsSync(join(d, 'relais.db'))) { rmSync(join(d, 'noeud.json'), { force: true }); rmSync(chantier, { recursive: true, force: true }); } throw e; }
}
// L'écriture elle-même, dans le dossier provisoire.
async function ecrire({ d, chantier, n, cles, permisOuvert, horloge, nomReseau }) {
  const { creerRelais } = await import('../src/relais.js');
  const { nouvelleIdentite } = await import('../src/signature-pq.js');
  const { REGLES_DERNIERES, TEXTE_REEL } = await import('../src/socle.js');                   // le vrai pays naît dans la dernière version : règles 13
  const noeud = nouvelleIdentite(2);
  writeFileSync(join(chantier, 'noeud.json'), `${JSON.stringify({ version: noeud.version, reglage: noeud.reglage, graine: noeud.graine, publique: noeud.publique, publiquePq: noeud.publiquePq, cle: noeud.cle })}\n`, { mode: 0o600 });
  const r = creerRelais({ fichier: join(chantier, 'relais.db'), gardiens: [cles.personnelle.publique], horloge, noeud, demarrage: false,
    genese: { regles: REGLES_DERNIERES, nomReseau, permisOuvert: Boolean(permisOuvert), piece: { createur: cles } } });
  try {
    r.demarrer();
    const acte1 = r.lireJournal(0)[0];
    return {
      dossier: d, nom: n, reseau: r.reseau(), regles: r.regles(), acte1: acte1.empreinte, noeud: { publique: noeud.publique, cle: noeud.cle },
      createur: cles, permisOuvert: Boolean(permisOuvert), piece: r.piece(), avertissement: TEXTE_REEL,
    };
  } finally { r.fermer(); }
}

const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  const a = process.argv.slice(2);
  const L = langueCli(), T = textes(L);
  if (a.includes('--aide') || !a.length) {
    console.log(T('Usage : node outils/refonder.mjs --dossier <dossier neuf> --nom "<nom provisoire>" --personnelle <identifiant>:<empreinte> [--permis-ouvert]\nLa clé : celle que le créateur a faite lui-même (node src/client.js cles <fichier>). Rien n’est lancé en ligne.',
      'Usage: node outils/refonder.mjs --dossier <new folder> --nom "<provisional name>" --personnelle <identifier>:<fingerprint> [--permis-ouvert]\nThe key: the one the creator made himself (node src/client.js cles <file>). Nothing is launched online.'));
  } else {
    try {
      if (a.includes('--fonds')) throw ERREUR('D31 : il n’y a plus de Fonds de la cohésion : --fonds n’existe plus. Donnez seulement --personnelle.', 'D31: there is no Cohesion Fund any more: --fonds no longer exists. Give only --personnelle.');
      const { val } = lireArguments(a, { valeurs: ['--dossier', '--nom', '--personnelle'], drapeaux: ['--permis-ouvert'] });
      const r = await refonder({ dossier: val('--dossier'), nom: val('--nom'), createur: { personnelle: val('--personnelle') }, permisOuvert: a.includes('--permis-ouvert') });
      if (r.reprise) console.log(T('Une fondation coupée en route était dans ce dossier : elle a été effacée, celle-ci est neuve.', 'A founding cut off on the way was in this folder: it was erased, this one is new.'));
      console.log(T(`Le Pays « ${r.nom} » est fondé dans ${r.dossier} (rien n’est en ligne).
Réseau : ${r.reseau} (règles ${r.regles}) · empreinte de l’acte n° 1 : ${r.acte1}
Pièce : ${r.piece.piece.offre} grains — Trésor ${r.piece.piece.tresor} (99 %), séquestre du créateur ${r.piece.piece.sequestre} (1 %, libéré sur 4 ans).
Clé personnelle (gardien) : ${r.createur.personnelle.publique}
Clé de la machine (noeud.json, à garder comme une identité) : ${r.noeud.publique}
Permis par passeport : ${r.permisOuvert ? 'ouvert' : 'fermé (les humains entrent par parrainage)'}.
${r.avertissement}
Suite : HEBERGER.md, « La refondation », étape 5 (servir ce dossier avec PAYS_NOM="${r.nom}").`,
      `The Country “${r.nom}” is founded in ${r.dossier} (nothing is online).
Network: ${r.reseau} (rules ${r.regles}) · fingerprint of act no. 1: ${r.acte1}
Coin: ${r.piece.piece.offre} grains — Treasury ${r.piece.piece.tresor} (99 %), creator’s escrow ${r.piece.piece.sequestre} (1 %, released over 4 years).
Personal key (guardian): ${r.createur.personnelle.publique}
Machine key (noeud.json, to keep like an identity): ${r.noeud.publique}
Passport permit: ${r.permisOuvert ? 'open' : 'closed (humans enter by sponsorship)'}.
${TEXTE_REEL_EN}
Next: HEBERGER.md, “La refondation”, step 5 (serve this folder with PAYS_NOM="${r.nom}").`));
    } catch (e) { console.error(pourTerminal((L === 'en' && e.en) || traduire(e.message, L))); process.exitCode = 1; }
  }
}
