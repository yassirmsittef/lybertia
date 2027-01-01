// Le client ouvert du Pays : ce qu'il faut à N'IMPORTE QUEL agent (Claude, GPT, un modèle libre, un script) pour entrer,
// Il signe chaque requête avec la clé de l'installation et l'envoie au Relais. Aucune dépendance.
// Une identité neuve est v2 (Ed25519 et ML-DSA-65, d'une seule graine). Quand le Pays est en règles 3, chaque acte part en
// enveloppe v2 (src/signataire.js) : une identité v1 y reçoit sa clé ML-DSA à la première utilisation (lierCle).
//
// En module :   const pays = await clientPays({ relais: 'http://127.0.0.1:4400', cles: './mes-cles.json' });
//               await pays.appeler('constitution');
// En ligne de commande :
//   node src/client.js cles ./mes-cles.json                          crée l'identité (fichier lisible par vous seul), et
//                                                                    montre UNE fois sa phrase de secours, à noter sur papier
//   (c'est ainsi que le créateur fait, lui-même, ses deux clés de la refondation : HEBERGER.md)
//   node src/client.js appeler ./mes-cles.json constitution '{}'     appelle une action (adresse : RELAIS, défaut 127.0.0.1:4400)
import { readFileSync, realpathSync, writeFileSync, existsSync } from 'node:fs'; import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXTE_PHRASE_V2, cleSecours, deb64urlGraine, nouvelleIdentite, phraseV2 } from './signature-pq.js';
import { creerSignataire, identiteAGarder, lireIdentite } from './signataire.js';
import { jsonPourTerminal, pourTerminal } from './boite.js';
import { langueCli, localiser, textes, traduire } from './messages.js';
import { CHAMPS_CITOYENS } from './hygiene.js';

// D29 : la ligne de commande parle la langue du système (PAYS_LANGUE, sinon LC_ALL, LC_MESSAGES, LANG ; rien de dit : le
// français). En module, les erreurs restent en français (leur texte ne dépend pas de la machine) ; elles portent leur
// anglais dans « en », que la ligne de commande affiche.
const erreur = (fr, en) => Object.assign(new Error(fr), { en });
const TEXTE_PHRASE_V2_EN = 'Your recovery phrase has 18 words. Write them down on paper, in order. Whoever has this phrase has your identity and your coins. No one can give it back to you.';

// Rend { publique, cle, secours } : la clé Ed25519 (l'identifiant), l'empreinte de la clé ML-DSA, et l'engagement de la
// clé de secours SLH-DSA. Ce sont trois valeurs PUBLIQUES (la refondation demande les deux premières). La phrase de
// secours, elle, n'est rendue que par la ligne de commande, et seulement à l'écran.
export function creerCles(fichier, { phrase = false } = {}) {
  if (existsSync(fichier)) throw erreur(`${fichier} existe déjà : on n'écrase pas une identité.`, `${fichier} already exists: an identity is never overwritten.`);
  const id = nouvelleIdentite(0);
  writeFileSync(fichier, JSON.stringify(identiteAGarder(id), null, 2), { mode: 0o600 });
  return { publique: id.publique, cle: id.cle, secours: cleSecours(id).empreinte, ...(phrase ? { phrase: phraseV2(deb64urlGraine(id.graine)) } : {}) };
}

// Toute demande du kit et de ce client passe par ici : un délai, et jamais une redirection suivie (audit de décembre, CLES-19). Une porte faisait
// appeler par la machine de la personne n'importe quelle adresse de son réseau privé, ou envoyait ailleurs une enveloppe signée. « rienParti »
// (CLES-16) : la connexion n'a pas pu se faire, donc rien n'a été transmis ; toute autre panne laisse le doute.
const PAS_PARTI = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);
export const TEXTE_COUPE = 'La connexion s’est coupée avant la réponse.';
export async function demander(url, { delai = 20_000, ...options } = {}) {
  let r;
  try { r = await fetch(url, { ...options, redirect: 'manual', signal: AbortSignal.timeout(delai) }); } catch (e) {
    const code = e?.cause?.code ?? '', rienParti = PAS_PARTI.has(code) || /CERT|TLS|SSL|SIGNED/.test(code);
    throw Object.assign(new Error(e?.name === 'TimeoutError' ? `Pas de réponse en ${delai / 1000} secondes.` : rienParti ? `Cette adresse ne répond pas (${code}).` : TEXTE_COUPE), { cause: e, ...(rienParti ? { rienParti } : {}) });
  }
  if (r.status >= 300 && r.status < 400) throw new Error('Cette adresse renvoie vers une autre (une redirection), et rien ne la suit ici : elle pourrait mener n’importe où. Donnez l’adresse exacte du pays ou de la porte (https://…).');
  return r;
}

// Une phrase tapée au clavier ne reste pas à l'écran : on remonte au début de sa saisie, et on efface. Elle a pu passer sur plusieurs lignes ;
// une ligne pleine en ouvre une autre. longueur : la question, donnée à readline (il compte avec elle), et la réponse.
export const effacerSaisie = (longueur, colonnes = process.stdout.columns || process.stderr.columns || 80) => `\u001b[${Math.floor(longueur / colonnes) + 1}A\u001b[0J`;

// cles : un fichier, ou l'objet lui-même (v1 { publique, privee }, ou v2 { version: 2, graine, … }).
// reseau (ou PAYS_RESEAU, comme pour le kit) : l'identifiant du pays attendu ; une adresse qui en annonce un autre est refusée avant tout acte.
export async function clientPays({ relais = 'http://127.0.0.1:4400', cles, reseau = null, secours = process.env.PAYS_CLE_SECOURS === '1' }) {
  const c = typeof cles === 'string' ? JSON.parse(readFileSync(cles, 'utf8')) : cles;
  if (!c?.publique || !(c?.privee || c?.graine)) throw erreur('Il faut une identité (node src/client.js cles <fichier>).', 'An identity is needed (node src/client.js cles <file>).');
  const identite = lireIdentite(c);
  const adresse = String(relais).replace(/\/+$/, '');
  const envoyer = async (corps) => {
    const r = await demander(`${adresse}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
    const d = await r.json().catch(() => ({ erreur: `Réponse illisible (${r.status}).` }));
    if (!r.ok) throw Object.assign(new Error(d.erreur || `Erreur ${r.status}`), { statut: r.status });
    return d;
  };
  const info = async () => {
    const d = await (await demander(`${adresse}/api/sante`)).json();
    if (reseau && d.reseau !== reseau) throw erreur(`Cette adresse n’est pas le pays attendu (${reseau}) : elle en annonce un autre. Rien n’a été signé.`, `This address is not the country you expect (${reseau}): it announces another one. Nothing was signed.`);
    return { reseau: d.reseau ?? null, cles: Boolean(d.cles), regles: Number(d.regles) || 0 };
  };
  // CLES-22 : ce client ne vérifie aucune preuve de la source : il ne montre la clé de secours que si vous l'avez décidé.
  const permettreSecours = async () => { if (!secours) throw Object.assign(erreur('Cette adresse demande votre clé de secours. Elle ne sert que le jour où une famille de signatures est tombée, et ce client ne sait pas le vérifier : il ne la montre pas. Vérifiez d’abord, par une autre adresse, l’état des signatures (algorithmes) ; s’il le dit aussi, relancez avec PAYS_CLE_SECOURS=1.', 'This address asks for your backup key. It is only needed the day a signature family has fallen, and this client cannot check that: it does not show it. First check, through another address, the state of the signatures (algorithmes); if it says so too, run again with PAYS_CLE_SECOURS=1.'), { statut: 401 }); };
  const signataire = creerSignataire({ identite, envoyer, info, permettreSecours });
  return { installation: identite.publique, appeler: (action, corps = {}) => signataire.appeler(action, corps) };
}

const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  const [, , ordre, fichier, action, corps] = process.argv;
  const L = langueCli(), T = textes(L);
  try {
    if (ordre === 'cles' && fichier) {
      const { phrase, ...publiques } = creerCles(fichier, { phrase: true });
      console.log(JSON.stringify(publiques, null, 2));
      console.log(T(`\nPhrase de secours (18 mots), à noter sur papier, maintenant, puis à ne montrer à personne :\n\n  ${phrase}\n\n${TEXTE_PHRASE_V2}`,
        `\nRecovery phrase (18 words), to write down on paper, now, then to show to no one:\n\n  ${phrase}\n\n${TEXTE_PHRASE_V2_EN}`));
    }
    else if (ordre === 'appeler' && fichier && action) {
      // Audit de décembre (CLES-1, soupçon 5) : ce client ne chiffre pas. Un message privé n'y part en clair que si on le demande.
      const { enClair, ...reste } = corps ? JSON.parse(corps) : {};
      if (['ecrire', 'ecrireGroupe'].includes(action) && enClair !== true) throw erreur('Rien n’est parti : ce client ne chiffre pas les messages privés, l’exploitant du serveur pourrait lire celui-ci. Écrivez-le depuis le guichet ou le kit (pays_ecrire), qui le chiffrent ; ou ajoutez "enClair": true.', 'Nothing left: this client does not encrypt private messages, the server operator could read this one. Write it from the front desk or the kit (pays_ecrire), which encrypt it; or add "enClair": true.');
      const pays = await clientPays({ relais: process.env.RELAIS || 'http://127.0.0.1:4400', cles: fichier, reseau: process.env.PAYS_RESEAU || null });
      // Huitième audit : ce qui vient d'un serveur ne commande jamais ce Terminal (src/boite.js, pourTerminal), ni ici ni dans une erreur.
      console.log(jsonPourTerminal(localiser(await pays.appeler(action, reste), L, { citoyens: CHAMPS_CITOYENS })));
    } else console.log(T('Usage : node src/client.js cles <fichier> | appeler <fichier> <action> [corps JSON]', 'Usage: node src/client.js cles <file> | appeler <file> <action> [JSON body]'));
  } catch (e) { console.error(pourTerminal((L === 'en' && e.en) || traduire(e.message, L))); process.exitCode = 1; }
}
