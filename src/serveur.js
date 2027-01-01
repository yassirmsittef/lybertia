// Le Relais du Pays comme service : `node src/serveur.js`.
// Réglages par l'environnement : RELAIS_PORT (4400), RELAIS_HOTE (127.0.0.1 : seulement cet ordinateur, pour l'essai),
// RELAIS_DATA (dossier de sa base, ./data), RELAIS_GARDIENS (clés publiques des gardiens, séparées par des virgules),
// RELAIS_PROXY=1 quand il tourne derrière un proxy de confiance (hébergeur, tunnel) : l'adresse du visiteur est alors lue
// dans l'en-tête de l'hébergeur (RELAIS_IP_ENTETE) ou à la fin de X-Forwarded-For, et la page demande le HTTPS (HSTS).
// Ouvert sur Internet, il se protège seul : des limites PAR ADRESSE (lectures, écritures, inscriptions), en plus des
// limites par installation du Relais (une nouvelle clé par requête ne les contourne donc pas) ; des délais courts contre
// les connexions qui traînent exprès ; les pages publiques du Pays calculées au plus une fois toutes les 3 s.
// Chez nous, sans hébergeur ni proxy (HEBERGER.md) : avec RELAIS_CERT et RELAIS_CLE (fichiers du certificat et de
// sa clé), il sert lui-même le HTTPS (RELAIS_PORT, 443 conseillé) et ouvre aussi le port HTTP (RELAIS_PORT_HTTP, 80) qui
// ne fait que deux choses : répondre aux défis de certificat (/.well-known/acme-challenge/, fichiers posés dans
// RELAIS_ACME par le client ACME) et renvoyer tout le reste vers HTTPS. Le certificat renouvelé est rechargé sans arrêt.
// RELAIS_DOMAINE : le nom du Pays (ex. pays.exemple.ch), pour les renvois vers HTTPS.
// RELAIS_CSCA : un dossier des autorités racines des pays (certificats CSCA), pour délivrer des permis d'entrée aux humains
// par la puce de leur passeport ; RELAIS_PERMIS_OBLIGATOIRE=1 : un humain n'entre qu'avec ce permis.
// RELAIS_PERMIS_OUVERT=1 (règles 9) : rouvrir le permis par passeport, fermé à la refondation (un acte « config » public).
// RELAIS_MIROIR : l'adresse d'un autre Pays ; ce Relais en devient un miroir (il copie et vérifie tout, ne reçoit rien en
// direct). Pour reprendre le Pays, on le relance sans RELAIS_MIROIR : il continue avec toute l'histoire.
// RELAIS_PORTE (D33) : l'adresse de la source ; ce Relais devient une PORTE TIERCE de Lybertia (src/porte.js, et
// OUVRIR-UNE-PORTE.md). Il tient un miroir vérifié de la source, sert le site, le portail, le Monde, le guichet et la porte
// MCP depuis ce miroir, et TRANSMET à la source, octet pour octet, les enveloppes signées qu'il reçoit (POST /api, la marche,
// un message chiffré pour le créateur), en rendant sa réponse ; si la source ne répond pas, il le dit. Il ne reçoit jamais
// de secret : sa porte MCP n'offre que des lectures et pays_transmettre ; le formulaire sans script de la boîte du créateur
// (qui chiffre sur le serveur) y est refusé. Il ne transmet jamais l'adresse de ses visiteurs. Il se déclare comme nœud du
// registre (node src/agent.js declarer-noeud <son adresse> <empreinte> --porte --identite-noeud <copie de noeud.json>, depuis la machine de son opérateur).
// RELAIS_VERSIONS : un dossier de versions signées du logiciel (outils/publier-version.mjs), servies sous /telecharger
// (FR) et /en/download (EN) ; le serveur ne montre que celles que la clé du créateur a signées et dont l'archive redonne
// l'empreinte signée.
// RELAIS_SAUVEGARDES : un dossier où il copie toute sa base chaque jour (les 14 dernières sont gardées), dans un Worker,
// sur une connexion en lecture seule. ⚠️ On ne redémarre JAMAIS une source sur une sauvegarde : on la relance en miroir
// du nœud le plus avancé, on la laisse rattraper, puis on la relance en source (HEBERGER.md).
// RELAIS_PAIRS : les adresses d'autres nœuds du Pays (séparées par des virgules). Au démarrage, la source refuse de partir
// si l'un d'eux a un journal plus avancé qui prolonge le sien, ou si son horloge s'écarte de la leur de plus de 120 s.
// Le nœud a son identité (noeud.json, dans le dossier des données) : quand la garde l'a fixée comme clé de source
// (action cleSource, règles 2), elle signe chaque acte du nœud. GET /pays/noeud donne ses clés publiques.
// `node src/serveur.js horloge-ok` : après une alarme d'horloge, inscrit l'acte « horloge » et laisse le Pays reprendre.
// Une seule adresse : POST /api avec une enveloppe signée (v1), ou { enveloppe, contenus } (v2 et ses contenus détachés,
// règles 3) ; GET /api/sante pour savoir s'il répond, avec l'identifiant du réseau (C4) ;
// GET /pays (page) et GET /pays/donnees (JSON) : le portail public du Pays, en lecture seule ; GET /pays/monde : le Monde
// en 3D ; GET /pays/entrer : le guichet, pour entrer et agir depuis un navigateur.
// La pièce (règles 4, § M11) : GET /pays/piece (offre, Trésor, séquestre, circulation, époque), /pays/reseau (l'identifiant),
// /pays/blocs?depuis=h, /pays/bloc?h=, /pays/certificat?h= (aucun en phase 0), /pays/preuve?transaction=<compte>%23<n>,
// /pays/preuve?compte=<titulaire> et /pays/preuve?parrainage=<numéro> (règles 13), /pays/equivoques (et POST
// /pays/equivoque : une équivoque prouvée, deux entêtes signés
// différents à la même hauteur par le même validateur ; avec RELAIS_PAIRS, les nœuds comparent aussi leurs derniers
// blocs entre eux, chaque minute). À la source, un bloc est scellé au plus toutes les 10 s dès qu'une
// transaction attend (phase 0 : signé par l'opérateur). Réseau d'essai : la pièce n'a aucune valeur.
// Le site public (src/site.js), en français et en anglais : / (et /en), /ia, /humain, /constitution, /monnaie, /transparence,
// /monde, /journal, /code (D33 : le code est libre, AGPL-3.0 ; ce que chacun peut vérifier), /ouvrir-une-porte, /telecharger, /cette-porte,
// /createur, /llms.txt et /.well-known/security.txt. Réglages LYBERTIA_* (src/site.js) ; rien n'est écrit en dur.
// La boîte du créateur (src/boite.js), dans sa propre base (boite.db), jamais au journal : GET /createur.json,
// /createur/cle-boite.json, /createur/declarations.json ; POST /createur/boite (un message chiffré), /createur/ecrire et
// /createur/verifier (les formulaires, sans script), /createur/cle-boite et /createur/declarations (signées par le
// créateur), /createur/boite/releve (sa demande signée). La clé du créateur : celle de la genèse (règles 9), sinon
// LYBERTIA_CLE_CREATEUR.
// Le deuxième audit de sécurité (décembre 2026, tests/audit2.test.js) : une requête avortée n'arrête plus le processus
// (S1) ; les limites d'inscription sont gardées sur disque, avec un plafond global par heure (S2) ; les connexions sont
// plafonnées par adresse dès leur ouverture, la poignée de main TLS a 5 s, une connexion muette 20 s, et le port 80 ses
// propres limites (S3) ; la ligne de commande refuse un dossier sans relais.db (sauf RELAIS_CREER=1) et un PAYS_NOM autre
// que celui de la genèse (S4) ; une heure très en avance au démarrage gèle l'écriture jusqu'à sa confirmation (S5) ; le
// veilleur ne lit pas les adresses de la maison et ne publie que des catégories d'erreur (S6) ; fichiers en 600, dossiers
// en 700, coffres.db et boite.db sauvegardés aussi (S7) ; le port 80 ne renvoie que vers RELAIS_DOMAINE (S8) ; pas de
// suite TLS 1.2 en CBC (S9) ; les pages du site comptent dans le budget de calcul et ne revérifient plus les déclarations
// (W5) ; une origine étrangère ne poste pas dans la boîte (W10) ; /api/sante a sa limite (W14).
// Le troisième audit, portes et version (décembre 2026, tests/audit3-portes.test.js) : la source signe ses réponses aux
// lectures demandées signées (P1, en-tête X-Pays-Preuve) ; une porte examine chaque enveloppe avant de la transmettre et ne
// laisse à chaque visiteur qu'une part de ses limites chez la source (P7) ; le relais de la marche reconstruit l'adresse
// lue à la source depuis un chemin validé (P6) ; une porte ou un miroir ne suit sa source qu'en HTTPS (sauf cette machine),
// sans redirection, avec une taille maximale par réponse, et ne publie qu'une catégorie d'erreur (P13, P14).
import { createServer } from 'node:http';
import { createServer as creerServeurTls } from 'node:https';
import { X509Certificate, createHash, createHmac, createPrivateKey, randomBytes } from 'node:crypto';
import { brotliCompress, constants as ZLIB, gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { BlockList, isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import { lookup as dnsLookup } from 'node:dns/promises';
import { DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { basename, join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerRelais } from './relais.js';
import { creerLecteur } from './lecteur.js';
import { LIMITES_MARCHE } from './marche.js';
import { pagePays } from './portail.js';
import { LANGUES, LANGUES_INTERFACE, langueDe } from './guichet/langue.js';
import { langueCli, langueRequete, traduire } from './messages.js';
import { DICTIONNAIRES, pourLeNavigateur } from './dictionnaires.js';
import { marquer } from './site-langues.js';
// D29, D59 : la langue du portail (rendu sans script), parmi les douze de l'interface : « ?lang=… », sinon le cookie « pays_langue » (posé par le sélecteur
// du guichet et du Monde), sinon la langue préférée du navigateur (Accept-Language) ; rien de tout cela : le français.
export function languePortail(req, requete = '') {
  const q = new URLSearchParams(requete).get('lang');
  if (LANGUES_INTERFACE.includes(q)) return q;
  const c = /(?:^|;\s*)pays_langue=([a-z]{2})(?:;|$)/.exec(String(req.headers?.cookie || ''));
  if (c && LANGUES_INTERFACE.includes(c[1])) return c[1];
  const a = String(req.headers?.['accept-language'] || '').trim();
  if (!a) return 'fr';
  const liste = a.split(',').map((x) => { const [tag, ...p] = x.trim().split(';'); const qv = p.map((y) => /^q=([\d.]+)$/.exec(y.trim())).find(Boolean); return { tag, q: qv ? Number(qv[1]) : 1 }; })
    .filter((x) => x.tag && x.q > 0 && LANGUES_INTERFACE.includes(x.tag.toLowerCase().split('-')[0])).sort((x, y) => y.q - x.q).map((x) => x.tag);
  return liste.length ? langueDe(liste) : 'fr';
}
import { chargerAutorites, secretDuPays } from './permis.js';
import { creerPorteMcp } from './mcp-distant.js';
import { autoTestPq, identiteDepuisGraine, nouvelleIdentite } from './signature-pq.js';
import { LECTURES, LIMITES_LECTURE, LIMITES_SOCLE, REGLES_AUDIT5, TEXTE_ESSAI, cleAdresse, jourUtc, mediane, prefixeLarge } from './socle.js';
import { REGLES_PAYS } from './pays.js';
import { canonique } from './canonique.js';
import { pageReseau } from './portail.js';
import { creerVeille } from './veilleur.js';
import { creerTemoin } from './temoin.js';
import { creerBoite, empreinteCreateur, lireCleCreateur, pourTerminal } from './boite.js';
import { creerVente } from './vente.js';
import { corpsCommande } from './site-vente.js';
import { CSP_SITE, PAGES, corpsVerdict, creerSite, pageIntrouvable, pageReponse, reglagesSite } from './site.js';
import { ENTETE_PREUVE, TAILLES_PORTE, TEXTES_PORTE, categorieSuivi, infoPorte, lireJsonSource, lireLimite, listePortes, REFUS_DEFINITIF, signerLecture, transmettre } from './porte.js';
import { FICHIER_VERSION, lireVersions } from './version.js';
import { controlerUnicode } from './unicode-fige.js';
import { FICHIERS_SERVIS } from './fichiers-servis.js';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const TAILLE_MAX = 64_000;
const REGLES_PUBLICATIONS_MS = 600_000;   // D33 : une porte tierce relit les publications du créateur au plus toutes les 10 minutes
const JETON_ACME = /^[A-Za-z0-9_-]{16,128}$/;   // un jeton de défi ACME : base64url, rien d'autre (pas de « .. » ni de « / »)
// Les derniers restes (D99) : la liste des fichiers servis aux navigateurs est déclarée une seule fois, dans src/fichiers-servis.json
// (src/fichiers-servis.js) ; outils/verifier-guichet.mjs lit la même, dans l'archive d'une version signée. Rien d'autre n'est lu ici.
const lireServi = (chemin) => readFileSync(join(RACINE, chemin));
// Le Monde du Pays (src/monde/) : une page et son script, servis tels quels. Le script ne lit que /pays/donnees.
const ATELIER_CORPS = lireServi(FICHIERS_SERVIS.monde.atelier[1]);
const MONDE = { html: lireServi(FICHIERS_SERVIS.monde.page[1]), js: lireServi(FICHIERS_SERVIS.monde.script[1]) };
// La carte et les chemins (§ D2) : les mêmes modules purs que le Relais, servis tels quels au Monde et aux kits.
// Règles 5 : les formes (src/formes.js, module pur) : le Monde et le guichet valident chaque plan avant de le dessiner. Elles se servent avec
// le guichet, plus bas.
const MODULES_MONDE = Object.fromEntries(FICHIERS_SERVIS.monde.modules.map(([adresse, chemin]) => [adresse, lireServi(chemin)]));
// Les matières photographiées du Monde (D67, Poly Haven, CC0) : gardées un jour par le navigateur, puis revérifiées par leur empreinte.
// Les photos et la police du site (D68) se servent de même.
const garderFichiers = (dossier, motif, prefixe) => readdirSync(join(RACINE, dossier)).filter((f) => motif.test(f)).map((f) => { const o = readFileSync(join(RACINE, dossier, f)); return [`${prefixe}${f}`, { o, etag: `"${createHash('sha256').update(o).digest('base64url').slice(0, 22)}"` }]; });
const MATIERES_MONDE = Object.fromEntries(FICHIERS_SERVIS.gardes.flatMap((g) => garderFichiers(g.dossier, new RegExp(g.motif), g.prefixe)));
// Les modèles sculptés (.bin) voyagent compressés : calculé une fois, à la première demande, sans bloquer le Relais. Les photos le sont déjà.
const compresser = (m) => { m.br ??= new Promise((ok) => { brotliCompress(m.o, { params: { [ZLIB.BROTLI_PARAM_QUALITY]: 9, [ZLIB.BROTLI_PARAM_SIZE_HINT]: m.o.length } }, (e, r) => ok(e ? null : r)); }); return m.br; };
// Le type de chaque fichier servi, selon son extension : déclaré avec la liste (src/fichiers-servis.json), le même que lit l'outil.
const TYPES_SERVIS = FICHIERS_SERVIS.types;
// Le guichet (src/guichet/) : entrer et agir dans le Pays depuis un navigateur. Les clés y restent dans le navigateur.
const JS = 'text/javascript; charset=utf-8';
// Un flux (la présence) qui a plus d'un mégaoctet en attente est coupé : celui qui lit trop lentement ne remplit pas la mémoire (D83).
const FLUX_RETARD_MAX = 1_000_000;
// Huitième audit : un gros corps part par morceaux, au rythme de qui le lit ; sous RETARD_LEGER, personne n'est jamais coupé pour la mémoire commune.
const MORCEAU = 65_536, RETARD_LEGER = 32_768;
// Ses pages et ses scripts : le guichet et ses modules purs (signature-pq-web.js importe « ../canonique.js » et « ../slh-dsa.js »,
// cles-web.js « ../socle.js » : depuis /pays/, ce sont /canonique.js, /slh-dsa.js et /socle.js) ; « Le Pays, vu par une IA » et le
// guide écrit pour une IA, en français et en anglais (D29) ; la langue de l'interface ; la boîte du créateur dans le navigateur ; M8 :
// la page d'essai du navigateur (graines d'essai figées ; rien n'y est envoyé) ; l'accueil du site (D68) ; les formes (src/formes.js), que
// la page du guichet charge, comme le Monde (regard neuf sur ces restes : son empreinte est publiée avec celles du guichet). Puis, D59 : le
// dictionnaire de chaque autre langue de l'interface (de l'anglais vers elle).
const GUICHET = { ...Object.fromEntries(FICHIERS_SERVIS.guichet.map(([adresse, chemin]) => [adresse, [TYPES_SERVIS[chemin.split('.').pop()], lireServi(chemin)]])),
  ...Object.fromEntries(Object.keys(DICTIONNAIRES).map((l) => [`${FICHIERS_SERVIS.langues.prefixe}${l}.json`, [TYPES_SERVIS.json, Buffer.from(pourLeNavigateur(l))]])) };
// C10 : l'empreinte SHA-256 de chaque fichier du guichet, publiée dans /pays/empreinte (et donc chez chaque miroir) : on peut
// vérifier que le guichet reçu est bien celui que reçoivent tous les autres, les miroirs et les portes (D33). Les derniers restes
// (D99) : chacun, ses pages comprises (avant, seulement les scripts, les dictionnaires et la page du guichet ; pas la page d'essai
// du navigateur).
const EMPREINTES_GUICHET = Object.fromEntries(Object.entries(GUICHET).map(([c, [, octets]]) => [c, createHash('sha256').update(octets).digest('hex')]));
// S12 : les naissances par la porte comptent dans les inscriptions de l'adresse, avec un plafond global par heure ;
// /pays/empreinte a sa propre limite (6 par minute et par adresse).
// § R1 : budgets par adresse (/64 en IPv6) : 3 s de calcul par minute ; 50 Mo par 10 minutes, et 600 Mo par jour (deux fois ce que le Pays peut écrire : un miroir suit toujours) pour
// /pays/journal ; 2 000 connexions ; les flux SSE plafonnés à 1 000 en tout, 48 par adresse et 128 par réseau.
// Huitième audit : une adresse, c'est souvent beaucoup de monde (un foyer, une classe, un opérateur mobile). Avant, le cinquième visiteur du Monde en dix
// minutes fermait tout à son adresse, même les actes signés. Ce qui est déjà prêt et le même pour tous (les fichiers du Monde et du guichet, /pays, /pays/donnees,
// le flux, une version à télécharger) a donc son budget à lui (…Prets, …Pretes), bien plus large ; les lectures signées ont le leur, à part des actes ;
// et aucun POST n'est refusé pour des octets lus. Ces nombres sont faits pour trente personnes et plus derrière une même adresse.
export const LIMITES_RESEAU = { lecturesParMinute: 1200, lecturesPretesParMinute: 3000, lecturesSigneesParMinute: 1200, ecrituresParMinute: 300, inscriptionsParHeure: 60, connexions: 2000, cachePaysMs: 3000, empreinteParMinute: 6, naissancesParHeure: 600, scellerMs: 10_000,
  calculMsParMinute: 3000, octetsPar10Minutes: 50_000_000, octetsPretsPar10Minutes: 1_000_000_000, octetsPretsReseauPar10Minutes: 4_000_000_000, octetsJournalParJour: 600_000_000,
  // Huitième audit : le calcul des lectures, par réseau (/48 ou /24) et pour tout le Pays (la moitié du seul fil du serveur). Avant, il n'était compté que par
  // adresse : vingt adresses, dans leurs droits, prenaient tout le fil. Passé la moitié du fil, et jusqu'aux trois quarts, les réseaux « calmes » (moins de
  // 0,3 s dans la minute) sont encore servis. Une réponse déjà prête et un acte signé le sont toujours.
  calculReseauMsParMinute: 12_000, calculLecturesMsParMinute: 30_000, calculReseauCalmeMs: 300,
  fluxTotal: 1000, fluxParAdresse: 48, fluxParPrefixe: 128, fluxRetardTotal: 100_000_000, morceauMs: 30_000, scryptMs: 100, rechercheMs: LIMITES_LECTURE.rechercheMs,
  // Audit de décembre : S2, les inscriptions (et les naissances par la porte) de tout le Pays, par heure, gardées sur
  // disque ; S3, les connexions ouvertes par adresse (/64) et par préfixe large (/48, /24), comptées dès l'ouverture, la
  // poignée de main TLS, l'inactivité d'une connexion, et le port 80 (connexions en tout, par adresse) ; W14, /api/sante ;
  // S5, l'avance de l'heure sur le dernier acte au-delà de laquelle la source attend une confirmation.
  // Huitième audit : les inscriptions, par adresse (inscriptionsParHeure), par réseau (/48 ou /24) et pour tout le Pays. Avant, 120 par heure
  // pour le Pays entier : vingt adresses fermaient la porte à tout le monde. Passé la moitié de ce que le Pays reçoit, le reste est gardé
  // aux réseaux « calmes » (moins de trois inscriptions dans l'heure).
  inscriptionsParReseauHeure: 120, inscriptionsReseauCalme: 3, inscriptionsGlobalesParHeure: 3000, inscriptionsGlobalesParJour: 20_000,
  // Huitième audit : ce que la source laisse écrire en un jour (temps universel). Avant, une seule adresse écrivait 2,5 Go par jour, et chaque copie
  // de la base en reprenait autant : le disque se remplissait en quelques jours, puis plus rien ne s'écrivait. Avant la citoyenneté : 30 actes et 2 Mo par
  // installation, 20 Mo par réseau (/48 ou /24) ; une installation citoyenne : 500 actes et 20 Mo ; dix délégations en cours, dix neuves par jour ;
  // tout le Pays : 300 Mo, dont la moitié gardée aux citoyens (RELAIS_ECRITS_MO_PAR_JOUR le change). La part de chacun baisse avec ce qui
  // reste : personne ne vide ce budget à lui seul. placeLibreMin : la place à garder sur le disque ; en dessous, plus d'acte ni de copie.
  // D121 : l'entrée est libre. Un citoyen sans garant écrit 150 actes et 4 Mo par jour, dans la moitié du budget ouverte à tous et sous le plafond de son
  // réseau ; le grand plafond demande un garant. Et une adresse ne fait entrer que 60 citoyens par jour, un réseau (/48 ou /24) 150 : sinon une seule
  // machine prendrait les mille entrées du jour à tous les autres.
  actesLibreParJour: 150, octetsLibreParJour: 4_000_000, entreesParAdresseJour: 60, entreesParReseauJour: 150,
  actesParJour: 30, octetsEcritsParJour: 2_000_000, octetsEcritsReseauParJour: 20_000_000, actesCitoyenParJour: 500, octetsCitoyenParJour: 20_000_000,
  delegationsVivantes: 10, delegationsParJour: 10, octetsPaysParJour: 300_000_000, placeLibreMin: 3_000_000_000,
  connexionsParAdresse: 256, connexionsParPrefixe: 512, poigneeMs: 5000, certificatMs: 60_000, inactiviteMs: 20_000,
  defisConnexions: 200, defisParAdresse: 8, defisParPrefixe: 32, octets304: 2048, mouvementsVisiteurPorte: 20, fluxVisiteurPorte: 1, presentsPorte: 20_000, blocPresenceMax: 4_000_000, boiteVisiteurPorteHeure: 1, santeParMinute: 120, avanceDemarrageMs: 3_600_000,
  // Audit 3 (P7) : à une porte tierce, la part d'un seul visiteur dans les limites de la porte chez la source (une porte est
  // UNE adresse pour la source) : un tiers de ses écritures par minute et de ses inscriptions par heure.
  partVisiteurPorte: 1 / 3 };
export const TEXTE_CALCUL = 'Trop de calcul demandé depuis votre adresse : attendez une minute.';
const TEXTE_CALCUL_RESEAU = 'Trop de calcul demandé depuis votre réseau : attendez une minute.';
const TEXTE_CALCUL_PAYS = 'Le Pays reçoit trop de demandes à calculer en ce moment : réessayez dans une minute.';
// Les gestes des nœuds et des témoins : un ou deux par point et par nœud, d'un citoyen qui a déposé une caution (src/reseau.js). Ils se comptent dans le
// budget du Pays, mais aucun plafond du jour ne les refuse : sans eux, les blocs ne seraient plus certifiés.
const GESTES_NOEUDS = ['prouverNoeud', 'engagementTemoin', 'revelationTemoin', 'reponseDefi'];
// Huitième audit : une base qui ne s'écrit plus, ou abîmée. node:sqlite dit toujours ERR_SQLITE_ERROR dans « code », et le vrai numéro dans « errcode »
// (lecture seule 8, disque 10, base abîmée 11, disque plein 13, pas une base 26).
const baseEnPanne = (e) => (e?.code === 'ERR_SQLITE_ERROR' && [8, 10, 11, 13, 26].includes(Number(e.errcode) & 0xff)) || /^(SQLITE_(CORRUPT|FULL|IOERR|NOTADB|READONLY)|ENOSPC)/.test(String(e?.code ?? ''));
// La place libre du disque où vit ce dossier, en octets ; illisible : on n'en dit rien (Infinity).
const placeLibre = (d) => { try { const s = statfsSync(d); return Number(s.bavail) * Number(s.bsize); } catch { return Infinity; } };
// Règles 10 : /pays/demandes (les demandes de service ouvertes : ?competence=, ?cherche=ia|humain|tous, ?texte=) et
// /pays/annonces (l'échange sous séquestre : son état et ses annonces ouvertes). Avant les règles 10 : 404.
const RUBRIQUES_GET = { '/pays/etat': 'etat', '/pays/citoyens': 'citoyens', '/pays/lieux': 'lieux', '/pays/offres': 'offres', '/pays/registre': 'registre', '/pays/archives': 'archives',
  '/pays/demandes': 'demandes', '/pays/annonces': 'annonces', '/pays/valeur': 'valeur',
  // Règles 11 (la passation) : le journal public des freins d'urgence, et le registre des retraits pour contenu illégal
  // (l'empreinte seule). Avant les règles 11 : 404.
  '/pays/frein': 'frein', '/pays/retraits': 'retraits' };
// La version d'une rubrique qui fait son ETag : « tout » pour l'état (il compte tout), la sienne pour les autres.
// Huitième audit : les seuls paramètres que lit chaque rubrique. Tout autre est ignoré ; avant, « ?x=1 » faisait recalculer une réponse déjà prête.
const PARAMETRES_DE = { etat: [], lieux: [], valeur: [], frein: [], citoyens: ['apres', 'limite'], offres: ['apres', 'limite'], retraits: ['apres', 'limite'], annonces: ['apres', 'limite'],
  archives: ['avant', 'limite'], registre: ['avant', 'limite'], demandes: ['competence', 'cherche', 'texte', 'apres', 'limite'], profil: ['id'] };
const VERSION_DE = { etat: 'tout', citoyens: 'citoyens', lieux: 'lieux', offres: 'offres', registre: 'registre', archives: 'archives', profil: 'profil', demandes: 'demandes', annonces: 'tout', valeur: 'tout', frein: 'tout', retraits: 'tout' };
// S12 : l'échange de clés TLS hybride post-quantique d'abord (OpenSSL 3.5), puis les courbes classiques.
const COURBES_TLS = 'X25519MLKEM768:X25519:P-256:P-384';
// Audit de décembre (S9) : en TLS 1.2, seulement des suites AEAD à échange éphémère (GCM, ChaCha20-Poly1305) ; aucune
// suite CBC (ni SHA-1, ni SHA-384). TLS 1.3 garde ses suites (toutes AEAD).
const SUITES_TLS12 = 'ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384:ECDHE-ECDSA-CHACHA20-POLY1305:ECDHE-RSA-CHACHA20-POLY1305';
const SUITES_TLS13 = 'TLS_AES_256_GCM_SHA384:TLS_CHACHA20_POLY1305_SHA256:TLS_AES_128_GCM_SHA256';

// Audit de décembre (S7) : ce que le Relais écrit n'est lisible que par son compte : fichiers en 600, dossiers en 700.
const proteger = (chemin, mode = 0o600) => { try { if (existsSync(chemin)) chmodSync(chemin, mode); } catch { /* un système sans droits Unix */ } };
const dossierPrive = (d) => { mkdirSync(d, { recursive: true, mode: 0o700 }); proteger(d, 0o700); };
const FICHIERS_DE_BASE = ['relais.db', 'relais.db-wal', 'relais.db-shm', 'coffres.db', 'coffres.db-wal', 'coffres.db-shm', 'boite.db', 'boite.db-wal', 'boite.db-shm', 'vente.db', 'vente.db-wal', 'vente.db-shm', 'recherche.db', 'limites.db', 'limites.db-wal', 'limites.db-shm', 'limites.secret', 'signes.db', 'noeud.json', 'autorite-permis.json', 'permis.secret', 'heure-confirmee.json'];

// Audit de décembre (S2) : les limites qui doivent survivre à un redémarrage (les inscriptions), dans limites.db. Aucune
// adresse n'y est écrite en clair : une empreinte HMAC-SHA-256, sous un secret tiré au premier démarrage et gardé à côté
// (600). Le plafond global ne compte que des heures. Ce n'est pas l'état du Pays : rien de cela ne va au journal.
// Les derniers restes (D99) : une fenêtre effacée l'est aussi du fichier (secure_delete) et de son WAL, comme dans relais.db et boite.db.
export function limitesDurables(dossier) {
  const db = new DatabaseSync(dossier ? join(dossier, 'limites.db') : ':memory:');
  // Huitième audit : synchronous = NORMAL : chaque acte s'y compte, et n'attend pas le disque une seconde fois ; une panne de courant n'efface que les
  // derniers comptes (un arrêt brutal du serveur, aucun).
  db.exec(`PRAGMA journal_mode = ${dossier ? 'WAL; PRAGMA secure_delete = ON; PRAGMA synchronous = NORMAL' : 'MEMORY'};
    CREATE TABLE IF NOT EXISTS ecrits (jour TEXT NOT NULL, qui TEXT NOT NULL, actes INTEGER NOT NULL, octets INTEGER NOT NULL, PRIMARY KEY (jour, qui));
    CREATE TABLE IF NOT EXISTS fenetres (genre TEXT NOT NULL, cle TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS fenetres_genre ON fenetres (genre, cle, le);`);
  const compte = (genre, k, depuis) => db.prepare('SELECT COUNT(*) AS n FROM fenetres WHERE genre = ? AND cle = ? AND le > ?').get(genre, k, depuis).n;
  const noter = (genre, k) => db.prepare('INSERT INTO fenetres (genre, cle, le) VALUES (?, ?, ?)').run(genre, k, Date.now());
  let secret;
  const f = dossier ? join(dossier, 'limites.secret') : null;
  if (f && existsSync(f)) secret = readFileSync(f);
  else { secret = randomBytes(32); if (f) writeFileSync(f, secret, { mode: 0o600 }); }
  const cle = (ip) => createHmac('sha256', secret).update(String(ip)).digest('base64url').slice(0, 22);
  // Vrai si l'adresse (et le Pays entier, si global est donné) a encore de la place ; compte alors une fois.
  function permis(ip, genre, limite, fenetre, global = null) {
    const t = Date.now(), k = cle(ip);
    if (db.prepare('SELECT COUNT(*) AS n FROM fenetres WHERE genre = ? AND cle = ? AND le > ?').get(genre, k, t - fenetre).n >= limite) return false;
    if (global && db.prepare('SELECT COUNT(*) AS n FROM fenetres WHERE genre = ? AND le > ?').get(genre, t - global.fenetre).n >= global.limite) return false;
    noter(genre, k);
    return true;
  }
  // Huitième audit : les inscriptions, en deux temps. « place » regarde sans compter ; « inscrit » compte, une fois l'acte accepté : une
  // enveloppe fausse ou refusée ne prend la place de personne. Le total du Pays n'a pas de clé : seulement des heures, gardées un jour.
  const inscriptions = {
    place(ip, L) {
      const t = Date.now(), h = t - 3_600_000, reseau = compte('reseau', cle(prefixeLarge(ip)), h), heure = compte('pays', '', h), jour = compte('pays', '', t - 86_400_000);
      if (compte('inscriptions', cle(ip), h) >= L.inscriptionsParHeure || reseau >= Math.max(L.inscriptionsParHeure, L.inscriptionsParReseauHeure)) return 'adresse';
      if (heure >= L.inscriptionsGlobalesParHeure || jour >= L.inscriptionsGlobalesParJour) return 'pays';
      return reseau >= L.inscriptionsReseauCalme && (heure * 2 >= L.inscriptionsGlobalesParHeure || jour * 2 >= L.inscriptionsGlobalesParJour) ? 'pays' : null;
    },
    // D121 : les entrées libres, par adresse et par réseau, sur un jour. Même façon : on regarde, puis on compte ce qui est accepté.
    entree(ip, L) { const h = Date.now() - 86_400_000; return compte('entrees', cle(ip), h) < L.entreesParAdresseJour && compte('entrees-reseau', cle(prefixeLarge(ip)), h) < L.entreesParReseauJour; },
    entre(ip) { noter('entrees', cle(ip)); noter('entrees-reseau', cle(prefixeLarge(ip))); },
    inscrit(ip) { noter('inscriptions', cle(ip)); noter('reseau', cle(prefixeLarge(ip))); noter('pays', ''); },
  };
  // Huitième audit : ce qui s'est écrit aujourd'hui, par installation, par réseau (avant la citoyenneté : « libres », leur total) et pour tout le Pays.
  // En deux temps aussi : « refus » regarde (null, ou pourquoi), « note » compte, une fois l'acte accepté. Personne n'y est nommé : des empreintes (cle).
  const ecritsDe = (jour, qui) => db.prepare('SELECT actes, octets FROM ecrits WHERE jour = ? AND qui = ?').get(jour, qui) ?? { actes: 0, octets: 0 };
  const deQui = (e) => ({ moi: cle(`i\0${e.installation}`), reseau: cle(`r\0${e.reseau}`) });
  const ecrits = {
    refus(e, L) {
      const jour = jourUtc(Date.now()), k = deQui(e), moi = ecritsDe(jour, k.moi), reste = L.octetsPaysParJour - ecritsDe(jour, 'pays').octets, moitie = L.octetsPaysParJour / 2;
      // Ce qui reste du jour, de 1 (rien n'est écrit) à 0 (plus rien) : le plafond de chacun baisse avec lui.
      const part = Math.max(0, e.citoyenne ? reste / L.octetsPaysParJour : Math.min(1, reste / moitie, 1 - ecritsDe(jour, 'libres').octets / moitie));
      const max = e.citoyenne ? L.octetsCitoyenParJour : e.libre ? L.octetsLibreParJour : L.octetsEcritsParJour, n = moi.octets + e.octets, r = e.citoyenne ? 0 : ecritsDe(jour, k.reseau).octets + e.octets;
      if (moi.actes >= (e.citoyenne ? L.actesCitoyenParJour : e.libre ? L.actesLibreParJour : L.actesParJour)) return 'actes';
      if (n > max) return 'octets';
      if (r > L.octetsEcritsReseauParJour) return 'reseau';
      return n > max * part || r > L.octetsEcritsReseauParJour * part ? 'pays' : null;
    },
    // installation null : un acte hors des plafonds de chacun (un gardien, un nœud) ; il compte pour le Pays.
    note(e) {
      const jour = jourUtc(Date.now()), k = deQui(e), qui = ['pays', ...(e.installation == null ? [] : e.citoyenne ? [k.moi] : [k.moi, 'libres', k.reseau])];
      db.exec('BEGIN');
      try {
        for (const q of qui) db.prepare('INSERT INTO ecrits (jour, qui, actes, octets) VALUES (?, ?, 1, ?) ON CONFLICT (jour, qui) DO UPDATE SET actes = actes + 1, octets = octets + excluded.octets').run(jour, q, e.octets);
        db.exec('COMMIT');
      } catch (x) { if (db.isTransaction) db.exec('ROLLBACK'); throw x; }
    },
    total: () => ecritsDe(jourUtc(Date.now()), 'pays').octets,
  };
  // Regard neuf sur ces restes : la base est en WAL. Après un effacement, l'ancienne image de la page, avec l'empreinte d'une adresse,
  // restait dans limites.db-wal tant que le serveur tournait. Comme relais.db et boite.db, la base vide alors son WAL
  // (wal_checkpoint(TRUNCATE)) ; elle n'a qu'une connexion : rien ne l'en empêche, sinon elle réessaie au vidage suivant (une minute).
  let walAVider = false;
  const vider = (avant) => {
    const r = db.prepare("DELETE FROM fenetres WHERE le < ? AND (genre NOT IN ('pays', 'entrees', 'entrees-reseau') OR le < ?)").run(avant, avant - 82_800_000);
    const vieux = db.prepare('DELETE FROM ecrits WHERE jour < ?').run(jourUtc(Date.now()));
    if (dossier && (r.changes > 0 || vieux.changes > 0 || walAVider)) { try { walAVider = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy !== 0; } catch { walAVider = true; } }
    return r;
  };
  // Septième audit : la même empreinte (HMAC, clé hors des sauvegardes) masque l'adresse des essais de coffre (coffres.db).
  return { permis, inscriptions, ecrits, vider, masquer: (ip) => cle(ip), fermer: () => db.close() };
}

// Audit de décembre (S3) : un plafond de connexions ouvertes par adresse (/64) et par préfixe large (/48, /24), compté dès
// l'ouverture TCP (avant la poignée de main TLS), et une connexion muette coupée après « inactivite » ms. proxy : derrière
// un proxy, toutes les connexions viennent de lui : seul le plafond global joue.
// Huitième audit : une connexion sans requête en cours (muette, ou qui a fini la sienne) cède sa place à qui arrive. Quand une adresse ou un réseau a
// atteint son plafond, la plus ancienne des siennes ; passé neuf dixièmes des places en tout, une de celles du réseau qui en tient le plus. Avant, 63
// adresses qui n'envoyaient pas un octet tenaient toutes les places, et neuf visiteurs sur dix étaient refusés. Une requête arrivée en entier, un flux
// ouvert, ne cèdent jamais (contre-audit : un corps qui n'arrive pas ne protège plus sa connexion : un octet suffisait à la garder) ; s'il n'y a rien à céder, un réseau qui tient déjà un seizième des places n'en prend plus.
// Seconde contre-vérification : chez l'adresse qui en tient le plus, cède d'abord celle où rien n'arrive depuis le plus longtemps (avant, la plus ancienne : un envoi honnête et lent passait
// avant des connexions muettes). Et passé neuf dixièmes des places, une réponse lue depuis plus de deux
// secondes cède aussi, chez le réseau qui tient le plus de places, s'il en tient plus d'un soixante-quatrième : dix-sept adresses qui lisaient lentement
// un gros fichier fermaient le Pays. Un fichier se redemande. Un flux ouvert (texte/event-stream) a ses propres plafonds, et ne cède pas.
function plafonnerConnexions(srv, { parAdresse, parPrefixe = Infinity, inactivite, proxy = false, total = Infinity }) {
  // Au plafond de Node, une arrivée est refusée avant que rien ne puisse céder : ce plafond est donc un peu au-dessus du nôtre.
  srv.maxConnections = proxy ? total : total + Math.max(16, Math.ceil(total / 20));
  const ouvertes = new Map(), oisives = new Map(), lectures = new Map(), suivies = new Map();   // par adresse et par réseau : combien ; par réseau : les oisives, dans l'ordre ; toutes
  let nombre = 0;
  const plus = (k, n) => { const v = (ouvertes.get(k) ?? 0) + n; if (v > 0) ouvertes.set(k, v); else ouvertes.delete(k); return v; };
  const cleSocket = (s) => `${s.remoteAddress}|${s.remotePort}`;   // la même pour la connexion et pour sa couche chiffrée
  const reposer = (c) => { c.calme = performance.now(); if (!oisives.has(c.p)) oisives.set(c.p, new Set()); oisives.get(c.p).add(c); };
  const occuper = (c) => { const l = oisives.get(c.p); if (l?.delete(c) && !l.size) oisives.delete(c.p); };
  const finirLecture = (c) => { const l = lectures.get(c.p); if (l?.delete(c) && !l.size) lectures.delete(c.p); };
  const retirer = (c) => { if (!c.la) return; c.la = false; nombre -= 1; plus(c.a, -1); plus(c.p, -1); occuper(c); finirLecture(c); if (suivies.get(c.cle) === c) suivies.delete(c.cle); };
  const lacher = (c) => { retirer(c); c.socket.destroy(); return true; };
  // Depuis quand rien n'arrive sur cette connexion : son ouverture, sa dernière requête, ou le dernier octet de son corps (regardé quand la place manque).
  const muette = (c, t) => { const n = c.corps?.socket?.bytesRead ?? c.lus; if (n !== c.lus) { c.lus = n; c.calme = t; } return t - c.calme; };
  const ceder = (p, a = null, age = 0) => {
    const t = performance.now(), par = new Map();   // par adresse : combien d'oisives, et la plus longtemps muette
    for (const c of oisives.get(p) ?? []) {
      if (c.corps?.complete) { c.corps = null; occuper(c); continue; }
      if (a && c.a !== a) continue;
      const m = muette(c, t), x = par.get(c.a);
      if (m < age) continue;
      if (!x) par.set(c.a, { n: 1, c, m }); else { x.n += 1; if (m > x.m) { x.c = c; x.m = m; } }
    }
    let r = null; for (const x of par.values()) if (!r || x.n > r.n || (x.n === r.n && x.m > r.m)) r = x;
    return r ? lacher(r.c) : false;
  };
  const cederLecture = (p) => { const t = performance.now(); for (const c of lectures.get(p) ?? []) if (t - c.lit > 2000 && !c.flux()) return lacher(c); return false; };
  // Les réseaux qui tiennent beaucoup de places (plus d'un soixante-quatrième), du plus gros au plus petit ; à défaut, le plus oisif. Dans l'autre sens,
  // un visiteur qui vient d'arriver, et n'a pas encore dit sa requête, cédait sa place à ceux qui tenaient tout. À défaut, il a donc une seconde pour la dire ;
  // puis une lecture lente cède, même chez un petit réseau (soixante réseaux de trois tenaient tout) ; et si toutes les places sont prises, la plus oisive.
  const cederUnePlace = () => [...ouvertes].filter(([k, n]) => k[0] === 'p' && n > total / 64).sort((x, y) => y[1] - x[1]).some(([k]) => ceder(k) || cederLecture(k))
    || dOrdre(oisives).some((p) => ceder(p, null, 1000)) || dOrdre(lectures).some(cederLecture) || (nombre > total && dOrdre(oisives).some((p) => ceder(p)));
  const dOrdre = (l) => [...l].sort((x, y) => y[1].size - x[1].size).map(([p]) => p);
  srv.on('connection', (socket) => {
    if (inactivite) socket.setTimeout(inactivite, () => socket.destroy());
    if (proxy) return;
    const a = `a\0${cleAdresse(socket.remoteAddress)}`, p = `p\0${prefixeLarge(socket.remoteAddress)}`, c = { socket, a, p, cle: cleSocket(socket), la: true, enCours: 0, corps: null, lus: 0, calme: performance.now() };
    nombre += 1; plus(a, 1); plus(p, 1); suivies.set(c.cle, c);
    socket.once('close', () => retirer(c));
    const refusee = (ouvertes.get(a) > parAdresse && !ceder(p, a)) || (ouvertes.get(p) > parPrefixe && !ceder(p)) || (nombre > total * 0.9 && !cederUnePlace() && (nombre > total || ouvertes.get(p) > total / 16));
    if (refusee) { retirer(c); socket.destroy(); } else reposer(c);
  });
  if (!proxy) srv.on('request', (req, res) => {
    const c = suivies.get(cleSocket(req.socket));
    if (!c) return;
    c.enCours += 1; c.lit = performance.now(); c.flux = () => Boolean(res.flux);
    if (c.la) { finirLecture(c); if (!lectures.has(c.p)) lectures.set(c.p, new Set()); lectures.get(c.p).add(c); }
    if (req.headers['transfer-encoding'] === undefined && !(Number(req.headers['content-length']) > 0)) occuper(c);
    else { c.corps = req; c.lus = req.socket.bytesRead; c.calme = c.lit; req.once('end', () => { if (c.corps === req) { c.corps = null; occuper(c); } }); }
    res.once('close', () => { c.enCours -= 1; if (c.corps === req) c.corps = null; if (!c.enCours) { finirLecture(c); if (c.la) { occuper(c); reposer(c); } } });
  });
  return { ouvertes: (ip) => ouvertes.get(`a\0${cleAdresse(ip)}`) ?? 0 };
}

// Une identité gardée dans le dossier des données (le nœud, l'autorité du permis), créée au premier démarrage, lisible
// par son seul propriétaire. Sans dossier (une base en mémoire, pour les essais), elle ne vit que le temps du processus.
function identiteDuDossier(dossier, nom, reglage) {
  if (!dossier) return nouvelleIdentite(reglage);
  const f = join(dossier, nom);
  if (existsSync(f)) { const x = JSON.parse(readFileSync(f, 'utf8')); return identiteDepuisGraine(x.graine, x.reglage ?? reglage); }
  const id = nouvelleIdentite(reglage);
  writeFileSync(f, `${JSON.stringify({ version: id.version, reglage: id.reglage, graine: id.graine, publique: id.publique, publiquePq: id.publiquePq, cle: id.cle })}\n`, { mode: 0o600 });
  return id;
}
// S2, S13 : ce que disent les pairs (GET /api/sante) : leur dernier acte et leur heure.
async function interrogerPairs(pairs) {
  const reponses = await Promise.all(pairs.map(async (pair) => {
    try { const r = await fetch(`${pair}/api/sante`, { signal: AbortSignal.timeout(10_000) }); return r.ok ? { pair, ...(await r.json()) } : null; } catch { return null; }
  }));
  return reponses.filter(Boolean);
}
async function verifierPairs(relais, pairs) {
  const reponses = await interrogerPairs(pairs);
  const d = relais.dernierActe();
  for (const r of reponses) {
    if (!(Number(r.dernier) > (d?.id ?? 0))) continue;
    let prolonge = !d;
    if (d) { try { const j = await (await fetch(`${r.pair}/pays/journal?depuis=${d.id - 1}&limite=1`, { signal: AbortSignal.timeout(10_000) })).json(); prolonge = j.actes?.[0]?.empreinte === d.empreinte; } catch { /* un pair muet ne compte pas */ } }
    if (prolonge) throw new Error(`Le pair ${r.pair} a un journal plus avancé (acte n° ${r.dernier}) qui prolonge celui-ci : ce Relais a sans doute redémarré sur une sauvegarde. Relancez-le en miroir de ce pair (RELAIS_MIROIR), laissez-le rattraper, puis relancez-le en source (HEBERGER.md).`);
  }
  const heures = reponses.map((r) => r.heure).filter(Number.isSafeInteger);
  const m = mediane(heures);
  if (m != null && Math.abs(Date.now() - m) > LIMITES_SOCLE.ecartHorlogeMs) throw new Error(`L’horloge de cette machine s’écarte de ${Math.round((Date.now() - m) / 1000)} s de celle des pairs : corrigez-la avant de démarrer la source.`);
  // Audit de décembre (S5) : l'heure est confirmée si au moins deux pairs ont répondu, et que leur médiane est proche.
  return { heureConfirmee: heures.length >= 2 };
}
// Audit de décembre (S5) : la confirmation de l'heure par l'opérateur (node src/serveur.js heure-ok), après avoir vérifié
// l'heure de la machine : un fichier local (jamais un acte), qui ne vaut que pour CE dernier acte et 24 heures.
const FICHIER_HEURE = 'heure-confirmee.json';
function heureConfirmeeParOperateur(dossier, d) {
  try {
    const c = JSON.parse(readFileSync(join(dossier, FICHIER_HEURE), 'utf8'));
    return Boolean(d) && c.dernier === d.id && c.empreinte === d.empreinte && Number.isSafeInteger(c.le) && Date.now() - c.le >= 0 && Date.now() - c.le <= 86_400_000;
  } catch { return false; }
}
export function confirmerHeure({ dossier = process.env.RELAIS_DATA || join(RACINE, 'data') } = {}) {
  if (!existsSync(join(dossier, 'relais.db'))) throw new Error(`${dossier} : pas de relais.db.`);
  const relais = creerRelais({ fichier: join(dossier, 'relais.db'), demarrage: false, lectureSeule: true });
  try {
    const d = relais.dernierActe();
    if (!d) throw new Error('Ce Pays n’a encore aucun acte.');
    writeFileSync(join(dossier, FICHIER_HEURE), `${JSON.stringify({ le: Date.now(), dernier: d.id, empreinte: d.empreinte })}\n`, { mode: 0o600 });
    return { dernier: d.id, depuis: Date.now() - d.le };
  } finally { relais.fermer(); }
}
// Huitième audit (LENTEURS-4) : une base sans aucun acte n'est pas un Pays : un fichier vide (une copie coupée, un disque plein), ou une
// fondation arrêtée en route. Une base abîmée n'est pas jugée ici : creerRelais la refuse, avec la raison de SQLite.
export function baseSansActe(fichier) {
  let db = null;
  try { db = new DatabaseSync(fichier, { readOnly: true }); return !db.prepare('SELECT 1 FROM journal_actes LIMIT 1').get(); }
  catch (e) { return /no such table/.test(String(e?.message)); } finally { db?.close(); }
}
// Audit de décembre (S6) : les adresses de la maison, que le veilleur ne lit jamais : celles des interfaces de cette
// machine (en IPv6, tout leur /56 : la box et les autres appareils du réseau local) et celles du domaine du Pays (l'adresse
// publique de la maison). Rend refuser(ip).
export async function refuserMaison({ domaine = '', interfaces = networkInterfaces(), resoudre = (n) => dnsLookup(n, { all: true, verbatim: true }) } = {}) {
  const b = new BlockList();
  for (const i of Object.values(interfaces).flat()) {
    if (!i || i.internal) continue;
    if (i.family === 'IPv6' || i.family === 6) { try { b.addSubnet(i.address.replace(/%.*$/, ''), 56, 'ipv6'); } catch { /* adresse illisible */ } }
    else { try { b.addAddress(i.address, 'ipv4'); } catch { /* adresse illisible */ } }
  }
  if (/^[A-Za-z0-9.-]{1,253}$/.test(domaine)) {
    try { for (const x of await resoudre(domaine)) { if (x.family === 6) b.addSubnet(x.address, 56, 'ipv6'); else b.addAddress(x.address, 'ipv4'); } } catch { /* pas de DNS : rien de plus */ }
  }
  return (ip) => { const v = isIP(String(ip)); return v ? b.check(String(ip), v === 6 ? 'ipv6' : 'ipv4') : true; };
}
// Le nom du Pays inscrit dans son état (règles 2 et plus ; null avant).
const nomInscrit = (relais) => { try { const n = relais.config('nom'); return typeof n === 'string' ? n : null; } catch { return null; } };
const CSP_MONDE = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// Le port HTTP, à côté du HTTPS : les défis de certificat (fichiers posés par le client ACME), et un renvoi vers HTTPS
// pour tout le reste. Rien d'autre ne se traite en clair. Audit de décembre : S3, ses propres limites (200 connexions en
// tout, 8 par adresse, 10 s pour une connexion muette) ; S8, le renvoi ne va QUE vers le domaine réglé (RELAIS_DOMAINE),
// jamais vers l'hôte demandé : sans domaine, il est refusé.
// Minuit à Zurich, au passage à 2027 : la même heure que la page d'attente (outils/page-attente.mjs). Passée, le compte à rebours s'efface seul.
export const OUVERTURE_PUBLIQUE = Date.UTC(2026, 11, 31, 23, 0, 0);
const CSP_ATTENTE = "default-src 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
export function serveurDefis(acme, portHttps, domaine = '') {
  const srv = createServer((req, res) => {
    const [chemin] = String(req.url || '').split('?');
    const jeton = chemin.startsWith('/.well-known/acme-challenge/') ? chemin.slice('/.well-known/acme-challenge/'.length) : null;
    if (jeton !== null) {
      const f = join(acme, '.well-known', 'acme-challenge', jeton);
      if (JETON_ACME.test(jeton) && existsSync(f)) { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end(readFileSync(f)); }
      res.writeHead(404); return res.end();
    }
    const d = String(domaine || '').trim();
    if (!/^[A-Za-z0-9.-]{1,253}$/.test(d)) { res.writeHead(421, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('Ce Relais ne renvoie vers HTTPS que sous son nom (RELAIS_DOMAINE).\n'); }
    // Le chemin seul (jamais « //autre.hote ») : un renvoi ne quitte jamais le domaine du Pays.
    const sur = `/${chemin.replace(/^\/+/, '')}`;
    res.writeHead(301, { Location: `https://${d}${portHttps() === 443 ? '' : `:${portHttps()}`}${sur}` });
    return res.end();
  });
  srv.headersTimeout = 10_000; srv.requestTimeout = 10_000; srv.timeout = 10_000; srv.keepAliveTimeout = 2000;
  // Sixième audit : un plafond par préfixe aussi (avant, 25 adresses d'un même /24 tenaient les 200 places, et le défi de
  // Let's Encrypt n'entrait plus : le certificat expirait).
  plafonnerConnexions(srv, { parAdresse: LIMITES_RESEAU.defisParAdresse, parPrefixe: LIMITES_RESEAU.defisParPrefixe, inactivite: 10_000, total: LIMITES_RESEAU.defisConnexions });
  srv.headersTimeout = 5000;
  return srv;
}

export async function servirRelais({ port = Number(process.env.RELAIS_PORT) || 4400, hote = process.env.RELAIS_HOTE || '127.0.0.1', dossier = process.env.RELAIS_DATA || join(RACINE, 'data'), gardiens = String(process.env.RELAIS_GARDIENS || '').split(',').map((x) => x.trim()).filter(Boolean), fichier = null,
  cert = process.env.RELAIS_CERT || '', cle = process.env.RELAIS_CLE || '', portHttp = Number(process.env.RELAIS_PORT_HTTP) || 80, acme = process.env.RELAIS_ACME || join(RACINE, 'data', 'acme'),
  sauvegardes = process.env.RELAIS_SAUVEGARDES || '', miroir = process.env.RELAIS_MIROIR || '', csca = process.env.RELAIS_CSCA || '', permisObligatoire = process.env.RELAIS_PERMIS_OBLIGATOIRE === '1',
  proxy = process.env.RELAIS_PROXY === '1', pairs = String(process.env.RELAIS_PAIRS || '').split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean),
  genese = process.env.RELAIS_GENESE ? { regles: Number(process.env.RELAIS_GENESE) } : null, gardeHorloge = true, temoin = process.env.RELAIS_TEMOIN === '1',
  permisOuvert = process.env.RELAIS_PERMIS_OUVERT === '1' ? true : process.env.RELAIS_PERMIS_OUVERT === '0' ? false : null,
  site = {}, regleBoite = {}, domaine = process.env.RELAIS_DOMAINE || '', exigerBase = false, renommer = process.env.RELAIS_RENOMMER === '1',
  // D53 : la porte officielle ne reçoit aucun secret (ni naissance sur le serveur, ni phrase, ni coffre) : réglé sur un serveur loué.
  sansSecret = process.env.RELAIS_SANS_SECRET === '1',
  porteVers = process.env.RELAIS_PORTE || '', versions = process.env.RELAIS_VERSIONS || '',
  // Huitième audit : ce que tout le Pays écrit en un jour, en millions d'octets (300 sinon) : à régler selon le disque (HEBERGER.md).
  ecritsMoParJour = Number(process.env.RELAIS_ECRITS_MO_PAR_JOUR) || 0,
  // La passation (article 16) : un fichier d'empreintes (une par ligne, « # » pour un commentaire) que le gardien de cette porte
  // ou de ce miroir retire de SON nœud (OUVRIR-UNE-PORTE.md). Sans effet sur la source.
  retraitsLocaux = process.env.RELAIS_RETRAITS_LOCAUX || '' } = {}) {
  autoTestPq();   // cette machine signe-t-elle comme les autres ? Sinon, le Relais ne démarre pas.
  // Septième audit (point 1) : lit-elle les noms et les textes comme les autres (les tables Unicode : src/unicode-fige.js) ?
  // Sinon non plus, et avant de toucher au dossier ou d'attendre un certificat. creerRelais refait ce contrôle (déjà
  // calculé, il ne coûte rien).
  controlerUnicode();
  const tls = Boolean(cert && cle);
  // Audit de décembre (S4) : la ligne de commande (exigerBase) ne crée jamais un Pays en silence dans un dossier sans
  // relais.db (un mauvais RELAIS_DATA démarrait un AUTRE Pays, neuf) : il faut RELAIS_CREER=1.
  const baseExistait = Boolean(fichier) || existsSync(join(dossier, 'relais.db'));
  // Huitième audit (LENTEURS-4) : une base vide ou sans aucun acte non plus : il fondait en silence un pays d'essai, en règles 1.
  if (exigerBase && !fichier && baseExistait && baseSansActe(join(dossier, 'relais.db'))) throw new Error(`${join(dossier, 'relais.db')} est vide, ou inachevé : il n’a aucun acte, donc pas de Pays (une copie coupée en route, ou une fondation arrêtée). Rien n’a été créé. Recopiez le dossier du Pays en entier, ou refaites la fondation dans un dossier neuf ; RELAIS_CREER=1 crée un Pays neuf ici.`);
  if (exigerBase && !baseExistait) throw new Error(`${join(dossier, 'relais.db')} n’existe pas : ce dossier n’a pas de Pays. Vérifiez RELAIS_DATA (le dossier de la refondation contient relais.db et noeud.json), ou lancez avec RELAIS_CREER=1 pour créer un Pays neuf.`);
  // Premier démarrage, avant le tout premier certificat : seul le port HTTP répond (aux défis), le temps que le client
  // ACME obtienne le certificat ; dès que les deux fichiers existent, le Relais démarre pour de bon.
  if (tls && !(existsSync(cert) && existsSync(cle))) {
    const attente = serveurDefis(acme, () => port, domaine);
    await new Promise((ok, ko) => { attente.once('error', ko); attente.listen(portHttp, hote, ok); });
    console.log(`En attente du premier certificat (${cert}) : le port HTTP ${attente.address().port} répond aux défis.`);
    while (!(existsSync(cert) && existsSync(cle))) await new Promise((ok) => setTimeout(ok, 2000));
    await new Promise((ok) => { attente.close(ok); attente.closeAllConnections(); });
  }
  if (!fichier) dossierPrive(dossier);
  // Le permis d'entrée des humains : les autorités racines des pays (RELAIS_CSCA, un dossier de certificats) et le secret
  // des empreintes (dans le dossier des données). RELAIS_PERMIS_OBLIGATOIRE=1 : un humain n'entre qu'avec son permis.
  const autorites = chargerAutorites(csca);
  const reglagePermis = autorites.length ? { autorites, secret: secretDuPays(dossier), obligatoire: permisObligatoire } : null;
  // D33 : une porte tierce est un miroir de sa source, qui transmet en plus les enveloppes signées.
  const adressePorte = porteVers ? String(porteVers).replace(/\/+$/, '') : '';
  if (adressePorte && miroir && String(miroir).replace(/\/+$/, '') !== adressePorte) throw new Error('RELAIS_PORTE et RELAIS_MIROIR nomment deux sources différentes : une porte suit une seule source.');
  const source = adressePorte || (miroir ? String(miroir).replace(/\/+$/, '') : '');
  const estPorte = Boolean(adressePorte);
  if (estPorte && !/^https?:\/\/[^/?#]+$/.test(source)) throw new Error('RELAIS_PORTE : l’adresse de la source, https://<domaine> (sans chemin).');
  // Audit 3 (P13) : une porte (et un miroir) ne suit sa source qu'en HTTPS : en clair, quiconque se place sur le chemin
  // pourrait lui répondre à la place de la source. Seule exception : cette machine même (127.0.0.1, ::1, localhost), pour
  // les essais.
  if (source) { let u = null; try { u = new URL(source); } catch { u = null; } if (!u || (u.protocol !== 'https:' && !['127.0.0.1', '[::1]', 'localhost'].includes(u.hostname))) throw new Error(`${estPorte ? 'RELAIS_PORTE' : 'RELAIS_MIROIR'} : la source se suit en HTTPS seulement (https://<domaine>) ; http:// n’est permis que vers cette machine (127.0.0.1), pour un essai.`); }
  // L'identité du nœud (S3) et, si le Pays délivre des permis, celle de l'autorité du permis (S4).
  const noeud = identiteDuDossier(fichier ? null : dossier, 'noeud.json', 2);
  const autoritePermis = reglagePermis ? identiteDuDossier(fichier ? null : dossier, 'autorite-permis.json', 2) : null;
  const fichierBase = fichier || join(dossier, 'relais.db');
  const empreintesLocales = source && retraitsLocaux ? readFileSync(retraitsLocaux, 'utf8').split('\n').map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean) : [];
  const relais = creerRelais({ fichier: fichierBase, majeurs: true, gardiens, permis: reglagePermis, miroir: Boolean(source), noeud, autoritePermis, genese, gardeHorloge, demarrage: false, fsyncComplet: !source && !fichier, garderPaniers: Boolean(source) && temoin, permisOuvert, retraitsLocaux: empreintesLocales });
  // Audit de décembre (S4) : un PAYS_NOM autre que le nom inscrit refuse de démarrer (il aurait inscrit un acte « config »
  // public qui renomme le Pays) ; RELAIS_RENOMMER=1 pour le vouloir vraiment.
  const nomBase = baseExistait && !source ? nomInscrit(relais) : null;
  if (nomBase !== null && nomBase !== REGLES_PAYS.nom && !renommer) { relais.fermer(); throw new Error(`PAYS_NOM vaut « ${REGLES_PAYS.nom} », mais ce Pays s’appelle « ${nomBase} » : réglez PAYS_NOM="${nomBase}" (ou RELAIS_RENOMMER=1 pour le renommer, par un acte public).`); }
  // S13 : une source ne démarre pas derrière un pair plus avancé (elle aurait redémarré sur une sauvegarde).
  let pairsConfirment = false;
  if (!source && pairs.length) { try { pairsConfirment = (await verifierPairs(relais, pairs)).heureConfirmee; } catch (e) { relais.fermer(); throw e; } }
  // Audit de décembre (S5) : une heure très en avance sur le dernier acte, sans deux pairs ni l'opérateur pour la
  // confirmer, gèle l'écriture (lecture permise, /api/sante le dit), au lieu de dater des actes dans le futur.
  const d0 = relais.dernierActe();
  if (!source && gardeHorloge && d0 && Date.now() - d0.le > LIMITES_RESEAU.avanceDemarrageMs && !pairsConfirment && !(dossier && !fichier && heureConfirmeeParOperateur(dossier, d0))) {
    relais.alarmerAvance(Date.now() - d0.le);
    console.warn(`⚠️ L’heure de cette machine dépasse de ${Math.round((Date.now() - d0.le) / 60_000)} minutes celle du dernier acte, et aucun pair ne la confirme : le Pays n’écrit rien. Vérifiez l’heure, puis : node src/serveur.js heure-ok (ou donnez au moins deux pairs, RELAIS_PAIRS).`);
  }
  relais.demarrer();
  if (!fichier) try { rmSync(join(dossier, FICHIER_HEURE), { force: true }); } catch { /* rien */ }
  // ——— Règles 6 (§ R3) : la source veille sur les nœuds déclarés (leur fiche lue par le veilleur, en mémoire seulement :
  // une lecture n'est pas une attestation) ; un miroir témoin (RELAIS_TEMOIN=1) s'engage, révèle, répond à ses défis et
  // prouve chaque point, avec la clé de ce nœud (noeud.json), jamais avec celle de son opérateur. ———
  const veille = !source, veilleur = creerVeille(), veilleVue = new Map();
  // Audit de décembre (S6) : le veilleur ne lit jamais une adresse de la maison, même publique : les adresses des
  // interfaces de cette machine (et, en IPv6, tout leur /56 : la box et les autres appareils du réseau local), et celles
  // du domaine du Pays (l'adresse publique de la maison, renvoyée vers ce Mac par la box). Il ne publie qu'une catégorie
  // d'erreur, jamais le message brut (qui sondait les ports du réseau local).
  const maison = () => refuserMaison({ domaine });
  const tourVeille = async () => {
    const e = relais.etatReseau();
    if (!e) return;
    const refuser = await maison();
    for (const v of await veilleur.tour(e.noeuds, { essaiLocal: Boolean(e.adressesLocales), refuser })) veilleVue.set(v.noeud, { noeud: v.noeud, le: Date.now(), ...(v.erreur ? { erreur: v.erreur } : { defi: v.fiche.defi, ip: v.ip, empreinte: v.empreinte }) });
  };
  const temoinNoeud = source && temoin ? creerTemoin({ relais, identite: noeud, fichierSignes: fichier ? ':memory:' : join(dossier, 'signes.db'),
    // Audit 3 (P13, P14) : sans redirection suivie, et une réponse lue avec une taille maximale.
    envoyer: async (corps) => { const r = await fetch(`${source}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps), signal: AbortSignal.timeout(20_000), redirect: 'error' }); let j; try { j = JSON.parse((await lireLimite(r, TAILLES_PORTE.reponse)).toString('utf8')); } catch { j = {}; } if (!r.ok) throw Object.assign(new Error(j.erreur || `La source répond ${r.status}.`), { statut: r.status }); return j; } }) : null;
  if (temoinNoeud) console.log(`Témoin : la clé de ce nœud est ${noeud.cle.slice(0, 16)}… (à déclarer par son opérateur : node src/agent.js declarer-noeud <adresse> ${noeud.cle.slice(0, 16)} --identite-noeud <copie de noeud.json>).`);
  // ——— Les pages publiques du Pays (S12, § R1) : calculées par le Worker de lecture (src/lecteur.js), recalculées en
  // arrière-plan au plus toutes les 3 s quand une rubrique change ; une lecture ne les vide jamais, et sert l'ancienne
  // version pendant le calcul. La porte MCP lit ce même cache. ———
  const lecteur = creerLecteur({ relais, fichier: fichierBase, cachePublicMs: LIMITES_RESEAU.cachePaysMs });
  const publique = () => lecteur.publique();
  // Les derniers restes (D99) : et, chaque seconde, le fichier WAL qu'un effacement attend, si une lecture l'avait empêché (relais.viderWal ;
  // rien à faire, rien n'est fait).
  // Huitième audit : et les pages gardées du journal d'avant un retrait (purgerPages, plus bas), même si personne ne demande le journal.
  const veilleCache = setInterval(() => { try { lecteur.rafraichir(); relais.viderWal?.(); purgerPages(); } catch { /* la prochaine fois */ } }, 1000);
  veilleCache.unref();
  // La porte MCP (src/mcp-distant.js) : une IA entre sans rien installer, par l'adresse /mcp. Ses coffres à part.
  const porte = creerPorteMcp({ relais, ecrireAuCreateur: (clair, adresse) => boite.deposerClair(clair, { adresse }), fichierCoffres: fichier ? ':memory:' : join(dossier, 'coffres.db'), lirePublique: async (ip = '?') => { const c = await publique(); return calculer(ip, () => JSON.parse(c.donnees)); }, calculer: (ip, f) => aSonTour(ip, f),
    // Audit de décembre (S2) : une naissance par la porte compte dans les inscriptions gardées sur disque (adresse et Pays).
    refusInscription: (ip) => refusInscription(ip), inscrit: (ip) => compterInscription(ip), limites: () => LIMITES_RESEAU,
    traiter: async (enveloppe, contenus, ip) => { await tour(ip); return traiterActe(enveloppe, { contenus, ip }); }, envoyer: (res, corps) => envoyer(res, corps),
    calcul: (ip, ms) => chargerCalcul(ip, ms), mesurer: (ip, f) => mesurer(ip, f), masquer: (ip) => durables.masquer(ip),
    // D33 : sur une porte tierce, la porte MCP ne fait que lire et transmettre des enveloppes déjà signées.
    tiers: estPorte ? { source, info: () => infoCettePorte(), transmettre: async (corps, { adresse = '?' } = {}) => {
      await examinerALaPorte(corps, adresse);
      const t = await transmettre(source, '/api', Buffer.from(JSON.stringify(corps)));
      let j; try { j = JSON.parse(t.octets.toString('utf8')); } catch { j = { erreur: `Réponse illisible de la source (${t.statut}).` }; }
      if (t.statut >= 400) throw Object.assign(new Error(j.erreur || `La source a répondu ${t.statut}.`), { statut: t.statut });
      suivreBientot();
      return j;
    } } : sansSecret ? { officielle: true, source: '', info: () => infoCettePorte(), transmettre: async (corps, { adresse = '?' } = {}) => { await tour(adresse); return recevoir(corps, adresse).reponse; } } : null });
  if (sansSecret && porte.coffres()) console.warn(`⚠️ RELAIS_SANS_SECRET : ${porte.coffres()} coffre(s) gardé(s) ici ne s’ouvrent plus par la porte. Leurs propriétaires reviennent avec leur phrase, dans leur kit.`);
  // ——— La boîte du créateur et le site public ———
  const boite = creerBoite({ fichier: fichier ? ':memory:' : join(dossier, 'boite.db'), regles: regleBoite });
  const reglagesDuSite = reglagesSite(process.env, site);
  // La clé du créateur : celle de la genèse (règles 9) passe avant tout réglage ; sinon LYBERTIA_CLE_CREATEUR (ou la démo).
  const createurDuPays = () => { let g = null; try { g = lireCleCreateur(relais.config('createur')?.personnelle); } catch { g = null; } return g ?? lireCleCreateur(reglagesDuSite.cleCreateur); };
  const local = ['127.0.0.1', 'localhost', '::1'].includes(hote);
  // Audit de décembre (S2) : les inscriptions, comptées sur disque (un plantage ou un redémarrage ne les remet plus à
  // zéro) : par adresse, par réseau, et pour tout le Pays (LIMITES_RESEAU). Un gardien, lui, entre toujours.
  const durables = limitesDurables(fichier ? null : dossier);
  const refusInscription = (ip) => ({ adresse: 'Trop d’inscriptions depuis votre adresse ou votre réseau cette heure : réessayez dans une heure.',
    pays: 'Le Pays reçoit trop d’inscriptions en ce moment : réessayez dans une heure.' })[durables.inscriptions.place(ip, LIMITES_RESEAU)] ?? null;
  if (!local && !source && relais.sansGarde()) console.warn('⚠️ Relais ouvert sans gardien : personne ne peut exclure, ratifier ni approuver. Réglez RELAIS_GARDIENS.');

  // ——— Huitième audit : ce qui s'écrit, et ce qui ne s'écrit plus ———
  // Une erreur inattendue laisse une ligne au journal du service : dix par minute au plus, puis leur nombre. Avant, « Erreur du Relais » n'en laissait aucune.
  let minuteErreurs = 0, notees = 0;
  const noterErreur = (quoi, e) => {
    const m = Math.floor(Date.now() / 60_000);
    if (m !== minuteErreurs) { if (notees > 10) console.warn(`⚠️ Et ${notees - 10} autre(s) erreur(s) dans la même minute.`); minuteErreurs = m; notees = 0; }
    if ((notees += 1) <= 10) console.warn(`⚠️ ${quoi} : ${e?.errcode ? `(SQLite ${e.errcode}) ` : ''}${pourTerminal(e?.stack ?? e)}`);
  };
  // La base s'écrit-elle ? null, ou { depuis } tant que rien ne passe (disque plein, lecture seule, base abîmée) : /api/sante le dit.
  let ecritureManquee = null;
  const ecritureRatee = (quoi, e) => { const x = [e, e?.cause].find(baseEnPanne); if (!x) return false; ecritureManquee ??= { depuis: Date.now() }; noterErreur(`${quoi} : la base ne s’écrit pas`, x); return true; };
  // La place du disque, relue chaque minute. Sous le plancher (LIMITES_RESEAU.placeLibreMin), la source n'accepte plus d'acte (un gardien passe : il peut
  // retirer un contenu), et rien d'autre ne s'ajoute (copie du jour, page du journal) : il reste de quoi réparer. Avant, le disque se remplissait jusqu'au
  // bout sans un mot. Le plancher ne vaut que pour un serveur ouvert aux autres : une machine personnelle a le droit d'être presque pleine.
  const plancher = () => (!local || proxy ? LIMITES_RESEAU.placeLibreMin : 0);
  let placeBasse = false, placeDite = 0;
  const veillerPlace = () => {
    const n = fichierBase === ':memory:' ? Infinity : placeLibre(dirname(fichierBase));
    placeBasse = n < plancher();
    if (placeBasse && Date.now() - placeDite >= 3_600_000) { placeDite = Date.now(); console.warn(`⚠️ Le disque du Pays est presque plein : il reste ${(n / 1e9).toFixed(1)} Go, il en faut ${(plancher() / 1e9).toFixed(1)}. ${source ? 'Faites de la place.' : 'Le Pays n’écrit plus rien. Faites de la place : il reprend dans la minute.'}`); }
    if (!placeBasse) placeDite = 0;
  };
  veillerPlace();
  const plafonds = () => (ecritsMoParJour > 0 ? { ...LIMITES_RESEAU, octetsPaysParJour: ecritsMoParJour * 1e6 } : LIMITES_RESEAU);
  // À la moitié, puis aux neuf dixièmes du budget du jour, l'opérateur est prévenu.
  let budgetDit = 0;
  const veillerBudget = () => {
    const max = plafonds().octetsPaysParJour, p = durables.ecrits.total() / max, seuil = p >= 0.9 ? 0.9 : p >= 0.5 ? 0.5 : 0;
    if (seuil > budgetDit) console.warn(`⚠️ Le Pays a écrit ${Math.round(p * 100)} % de ce qu’il écrit en un jour (${Math.round(max / 1e6)} Mo). Si c’est du monde, et que le disque le permet : RELAIS_ECRITS_MO_PAR_JOUR (HEBERGER.md).`);
    budgetDit = seuil;
  };
  const refusEcrit = (e, action) => {
    const L = plafonds(), n = e.citoyenne ? L.actesCitoyenParJour : e.libre ? L.actesLibreParJour : L.actesParJour;
    if (action === 'deleguer') {
      const d = relais.delegationsDe(e.installation, Date.parse(`${jourUtc(Date.now())}T00:00:00Z`));
      if (d.vivantes >= L.delegationsVivantes) return `${L.delegationsVivantes} délégations en cours au plus : révoquez-en une d’abord.`;
      if (d.neuves >= L.delegationsParJour) return `${L.delegationsParJour} délégations neuves par jour au plus : revenez demain.`;
    }
    return { actes: e.citoyenne ? `${n} actes par jour au plus : revenez demain.` : e.libre ? `${n} actes par jour au plus tant que vous n’avez pas de garant : revenez demain.` : `${n} actes par jour au plus avant la citoyenneté : revenez demain.`,
      octets: 'Vous avez écrit tout ce que vous pouvez en un jour : revenez demain.',
      reseau: 'Trop d’écrits depuis votre réseau aujourd’hui : revenez demain, ou passez par une autre connexion.',
      pays: 'Le Pays a presque écrit tout ce qu’il peut en un jour, et la part de chacun est petite : écrivez moins long, ou revenez demain.' }[durables.ecrits.refus(e, L)] ?? null;
  };
  // Une enveloppe signée, venue par /api ou par la porte MCP. Avant : la place du disque, puis ce que son auteur, son réseau et le Pays peuvent encore écrire
  // aujourd'hui. Après, une fois acceptée, elle se compte ; toutes les écritures comptent, celles qui ne vont pas au journal public comprises.
  function traiterActe(enveloppe, { contenus, ip }) {
    const action = enveloppe?.action, installation = enveloppe?.installation, gardien = relais.estGardien(installation);
    let e = null, entree = false;
    if (!LECTURES.includes(action)) {
      // Contre-audit : rien ne s'écrit entre un arrêt et le ménage qui le dit. Un « clore » envoyé dans ces quelques secondes fermait un vote échu
      // pendant l'arrêt, sans que personne ait pu voter.
      if (arretEnSuspens(action)) throw Object.assign(new Error('Le Pays se réveille après un arrêt : réessayez dans une minute.'), { statut: 503 });
      if (placeBasse && !gardien) throw Object.assign(new Error('Le disque du Pays est presque plein : il n’écrit plus rien tant que la place n’est pas revenue.'), { statut: 503 });
      const horsPlafond = gardien || GESTES_NOEUDS.includes(action);
      e = { installation: horsPlafond ? null : installation, reseau: prefixeLarge(ip), citoyenne: !horsPlafond && relais.garantie(installation), libre: !horsPlafond && relais.citoyenne(installation), octets: Buffer.byteLength(JSON.stringify([enveloppe, contenus])) };
      const refus = horsPlafond ? null : refusEcrit(e, action);
      if (refus) throw Object.assign(new Error(refus), { statut: 429 });
      entree = action === 'demanderCitoyennete' && !gardien && !relais.garantie(installation);
      if (entree && !durables.inscriptions.entree(ip, LIMITES_RESEAU)) throw Object.assign(new Error('Trop d’entrées depuis votre adresse ou votre réseau aujourd’hui : revenez demain, ou passez par une autre connexion.'), { statut: 429 });
    }
    let r;
    // Un acte signé se compte sans jamais être refusé pour du calcul ; une lecture signée est une lecture.
    try { r = (LECTURES.includes(action) ? calculer : mesurer)(ip, () => relais.traiter(enveloppe, { contenus })); } catch (x) {
      if (!ecritureRatee(`Acte « ${String(action).slice(0, 40)} »`, x)) throw x;
      throw Object.assign(new Error('Le Pays ne peut pas écrire pour l’instant : réessayez plus tard.'), { statut: 503 });
    }
    if (e) { ecritureManquee = null; try { durables.ecrits.note(e); } catch (x) { noterErreur('Compte des écrits du jour', x); } }
    if (entree) try { durables.inscriptions.entre(ip); } catch (x) { noterErreur('Compte des entrées du jour', x); }
    return r;
  }
  // L'acte est déjà accepté : un compte qui ne s'écrit pas ne le change pas en erreur.
  const compterInscription = (ip) => { try { durables.inscriptions.inscrit(ip); } catch (e) { noterErreur('Compte des inscriptions', e); } };

  // ——— Les limites par adresse : des fenêtres glissantes, en mémoire, vidées chaque minute ———
  const compteurs = new Map();   // adresse → { lectures: [t…], ecritures: [t…], inscriptions: [t…] }
  // ⚠️ Derrière un proxy, la PREMIÈRE adresse de X-Forwarded-For peut être inventée par le visiteur : on prend l'en-tête
  // propre à l'hébergeur s'il est réglé (RELAIS_IP_ENTETE, ex. fly-client-ip, cf-connecting-ip), sinon la DERNIÈRE adresse,
  // celle qu'a ajoutée le proxy lui-même.
  const enteteIp = String(process.env.RELAIS_IP_ENTETE || '').toLowerCase();
  const adresseDe = (req) => {
    if (proxy) {
      const propre = enteteIp && String(req.headers[enteteIp] || '').trim();
      const derniere = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean).at(-1);
      if (propre || derniere) return propre || derniere;
    }
    return req.socket.remoteAddress || '?';
  };
  // S12 : les limites se comptent par adresse IPv4, par /64 en IPv6, et « ::ffff:a.b.c.d » compte comme a.b.c.d.
  const cleDe = (req) => cleAdresse(adresseDe(req));
  // Huitième audit : ce que la mémoire garde pour ceux qui lisent lentement, tous ensemble : les flux de présence, et les grosses réponses faites pour un
  // seul (une page déjà prête, elle, est la même pour tous : elle ne compte pas). Avant, chaque flux avait son plafond (FLUX_RETARD_MAX) et l'ensemble
  // n'en avait pas : 800 spectateurs très lents remplissaient la mémoire, et le Relais tombait en moins d'une minute. Au-delà de fluxRetardTotal, on coupe
  // jusqu'à la moitié : le réseau (/48 ou /24) qui retient le plus depuis le plus longtemps d'abord, et chez lui le plus en retard. Qui suit à peu près, ou
  // vient de demander une grosse page qu'il est en train de lire, passe après.
  const gardees = new Map();   // réponse → { reseau, garde() : les octets retenus, depuis : l'heure où ce retard a commencé }
  let retardAVoir = false;
  function veillerRetard() {
    const max = LIMITES_RESEAU.fluxRetardTotal, reseaux = new Map(), lents = [], t = performance.now();
    let n = 0;
    for (const [res, g] of gardees) {
      const k = g.garde(); n += k;
      if (k <= RETARD_LEGER) { g.depuis = t; continue; }
      const poids = k * (t - g.depuis + 250);
      reseaux.set(g.reseau, (reseaux.get(g.reseau) ?? 0) + poids); lents.push({ res, reseau: g.reseau, k, poids });
    }
    if (n <= max) return;
    lents.sort((a, b) => reseaux.get(b.reseau) - reseaux.get(a.reseau) || b.poids - a.poids);
    for (const x of lents) { x.res.destroy(); if ((n -= x.k) <= max / 2) return; }
  }
  const suivreRetard = (res, garde = () => res.writableLength) => {
    gardees.set(res, { reseau: prefixeLarge(res.ip ?? '?'), garde, depuis: performance.now() });
    res.once('close', () => gardees.delete(res));
    if (!retardAVoir) { retardAVoir = true; setImmediate(() => { retardAVoir = false; veillerRetard(); }); }   // mille « bonjour » d'un coup n'attendent pas la seconde
  };
  const veilleRetard = setInterval(veillerRetard, 1000);
  veilleRetard.unref();
  // Finir une réponse. Un gros corps part morceau par morceau : le suivant quand le visiteur a lu. Avant, tout partait d'un coup, et une connexion chiffrée en
  // gardait une copie entière par visiteur. propre : un corps fait pour lui seul, retenu en mémoire jusqu'à ce qu'il ait tout lu.
  function envoyer(res, corps, propre = true) {
    const o = typeof corps === 'string' ? Buffer.from(corps) : corps;
    if (!o || o.length <= MORCEAU) { res.end(o); return; }
    let i = 0;
    if (propre) suivreRetard(res, () => o.length - i + res.writableLength);
    // Un morceau se lit en trente secondes au plus (deux kilo-octets par seconde) : sinon, la connexion ne tient sa place pour rien.
    let delai = null;
    const surveiller = () => { clearTimeout(delai); delai = setTimeout(() => res.destroy(), LIMITES_RESEAU.morceauMs); delai.unref(); };
    const suite = () => { while (!res.destroyed) { const m = o.subarray(i, i += MORCEAU); if (i >= o.length) { surveiller(); res.end(m); return; } if (!res.write(m)) { surveiller(); res.once('drain', suite); return; } } };
    res.once('close', () => clearTimeout(delai));
    suite();
  }
  function permis(ip, genre, limite, fenetre) {
    const maintenant = Date.now();
    const c = compteurs.get(ip) || {};
    const l = (c[genre] || []).filter((t) => t > maintenant - fenetre);
    if (l.length >= limite) { c[genre] = l; compteurs.set(ip, c); return false; }
    l.push(maintenant); c[genre] = l; compteurs.set(ip, c);
    return true;
  }
  // § R1 : les budgets par adresse, en fenêtres fixes : le calcul (ms par minute), les octets envoyés (par 10 minutes), et
  // ceux de /pays/journal (par jour). Le calcul se mesure autour de ce que le Relais fait de façon synchrone (traiter un
  // acte, une lecture, une page) ; chaque scrypt de la porte compte pour 0,1 s.
  const budgets = new Map();
  const fenetre = (ip, cle, duree) => {
    const b = budgets.get(ip) ?? {}; budgets.set(ip, b);
    const f = (b[cle] ??= { debut: Date.now(), n: 0 });
    if (Date.now() - f.debut >= duree) { f.debut = Date.now(); f.n = 0; }
    return f;
  };
  const calculEpuise = (ip) => fenetre(ip, 'calcul', 60_000).n >= LIMITES_RESEAU.calculMsParMinute;
  const chargerCalcul = (ip, ms) => { const f = fenetre(ip, 'calcul', 60_000); f.n += ms; return f.n <= LIMITES_RESEAU.calculMsParMinute; };
  // mesurer compte, sans refuser (un acte signé). calculer refuse d'abord : une lecture à calculer (SERVEUR2-3).
  const mesurer = (ip, f) => { const debut = performance.now(); try { return f(); } finally { chargerCalcul(ip, performance.now() - debut); } };
  const calculDe = (cle) => fenetre(cle, 'calcul', 60_000);
  const reseauDe = (ip) => `réseau\0${prefixeLarge(ip)}`;
  function verifierCalcul(ip) {
    const L = LIMITES_RESEAU, refus = (texte, statut) => { throw Object.assign(new Error(texte), { statut }); };
    if (calculEpuise(ip)) refus(TEXTE_CALCUL, 429);
    const r = calculDe(reseauDe(ip)).n, moitie = Math.max(L.calculLecturesMsParMinute, L.calculMsParMinute), c = calculDe('pays').n;
    if (r >= Math.max(L.calculReseauMsParMinute, L.calculMsParMinute)) refus(TEXTE_CALCUL_RESEAU, 429);
    if (c >= moitie * 1.5 || (c >= moitie && r >= L.calculReseauCalmeMs)) refus(TEXTE_CALCUL_PAYS, 503);
  }
  function calculer(ip, f) {
    verifierCalcul(ip);
    const debut = performance.now();
    try { return f(); } finally { const ms = performance.now() - debut; chargerCalcul(ip, ms); calculDe(reseauDe(ip)).n += ms; calculDe('pays').n += ms; }
  }
  // Chacun son tour : un calcul à la fois, un réseau après l'autre, et chez lui une adresse après l'autre ; la main est rendue entre deux. Avant, tout ce qui
  // était arrivé se calculait d'affilée, et une page déjà prête attendait derrière.
  const file = new Map();   // réseau → (adresse → ceux qui attendent)
  let enRoute = false;
  const premier = (m) => { const [cle, v] = m.entries().next().value; m.delete(cle); return [cle, v]; };
  function avancer() {
    if (!file.size) { enRoute = false; return; }
    const [reseau, adresses] = premier(file), [ip, l] = premier(adresses), a = l.shift();
    if (l.length) adresses.set(ip, l);
    if (adresses.size) file.set(reseau, adresses);
    a(); setImmediate(avancer);
  }
  const tour = (ip) => new Promise((ok) => {
    const reseau = prefixeLarge(ip), adresses = file.get(reseau) ?? new Map(), l = adresses.get(ip) ?? [];
    l.push(ok); adresses.set(ip, l); file.set(reseau, adresses);
    if (!enRoute) { enRoute = true; setImmediate(avancer); }
  });
  const aSonTour = async (ip, f) => { verifierCalcul(ip); await tour(ip); return calculer(ip, f); };
  const octetsEpuises = (ip, journal, genre) => (genre === 'prets'
    ? fenetre(ip, 'prets', 600_000).n >= LIMITES_RESEAU.octetsPretsPar10Minutes || fenetre(reseauDe(ip), 'prets', 600_000).n >= LIMITES_RESEAU.octetsPretsReseauPar10Minutes
    : fenetre(ip, 'octets', 600_000).n >= LIMITES_RESEAU.octetsPar10Minutes || (journal && fenetre(ip, 'journal', 86_400_000).n >= LIMITES_RESEAU.octetsJournalParJour));
  const chargerOctets = (ip, n, journal, genre = 'octets') => { fenetre(ip, genre, 600_000).n += n; if (genre === 'prets') fenetre(reseauDe(ip), genre, 600_000).n += n; if (journal) fenetre(ip, 'journal', 86_400_000).n += n; };
  // Ce qui est déjà prêt, et le même pour tous.
  const dejaPret = (chemin) => ['/pays', '/pays/donnees', '/pays/presence', '/pays/monde', '/pays/monde.js', '/pays/atelier'].includes(chemin) || chemin.startsWith('/telecharger/')
    || Object.hasOwn(MODULES_MONDE, chemin) || Object.hasOwn(MATIERES_MONDE, chemin) || Object.hasOwn(GUICHET, chemin);
  // Une enveloppe reçue : une lecture signée et un acte ne partagent pas leur compte (un guichet ouvert relit toutes les huit secondes).
  function compterEnvoi(ip, corps) {
    const action = (corps && typeof corps === 'object' && Object.hasOwn(corps, 'enveloppe') ? corps.enveloppe : corps)?.action, L = LIMITES_RESEAU;
    if (LECTURES.includes(action) ? permis(ip, 'lectures-signees', Math.max(L.lecturesSigneesParMinute, L.ecrituresParMinute), 60_000) : permis(ip, 'ecritures', L.ecrituresParMinute, 60_000)) return;
    throw Object.assign(new Error('Trop de requêtes depuis votre adresse : attendez une minute.'), { statut: 429 });
  }
  const vider = setInterval(() => {
    const t = Date.now() - 3_600_000;
    for (const [ip, c] of compteurs) if (Object.values(c).every((l) => !l.length || l.at(-1) < t)) compteurs.delete(ip);
    for (const [ip, b] of budgets) if (Object.values(b).every((f) => f.debut < Date.now() - 86_400_000)) budgets.delete(ip);
    try { durables.vider(Date.now() - 3_600_000); } catch { /* la prochaine fois */ }
    veillerPlace();
    if (!source) try { veillerBudget(); } catch { /* la prochaine fois */ }
  }, 60_000);
  vider.unref();

  let etatMiroir = null;
  let etatCopies = null;   // les copies du jour (sauvegarde, plus bas) : dites par /api/sante si un dossier est réglé
  let alerteUnicode = false;
  const entetes = (type, csp) => ({ 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...(csp ? { 'Content-Security-Policy': csp } : {}), ...(proxy || tls ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) });
  // D29 : une erreur dans la langue de la requête (res.langue : « ?lang= », le cookie du guichet, Accept-Language ; le
  // français sinon). Le code et la clé « erreur » ne changent pas, seul le texte ; le reste de la réponse est rendu tel quel.
  const repondre = (res, code, donnees, plus = {}) => {
    if (res.langue && res.langue !== 'fr' && donnees && typeof donnees === 'object' && typeof donnees.erreur === 'string') donnees = { ...donnees, erreur: traduire(donnees.erreur, res.langue) };
    const corps = typeof donnees === 'string' ? donnees : JSON.stringify(donnees);
    if (res.ip) chargerOctets(res.ip, Buffer.byteLength(corps), res.journal, res.genre);
    res.writeHead(code, { ...entetes('application/json; charset=utf-8'), ...plus }); envoyer(res, corps);
  };
  // § R1 : une réponse publique mise en cache : Cache-Control no-cache, ETag, Vary: Accept-Encoding, gzip calculé une fois ;
  // 304 si le client a déjà cette version (le guichet et le Monde envoient If-None-Match).
  const accepteGzip = (req) => /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  // Un script ou une page qui ne change pas : compressé une fois, avec son empreinte, et compté au budget de l'adresse (D83).
  const figes = new Map();
  const fige = (nom, contenu, type) => { let x = figes.get(nom); if (!x) { const octets = Buffer.from(contenu); x = { octets, gz: gzipSync(octets), etag: `"${createHash('sha256').update(octets).digest('base64url').slice(0, 22)}"`, type, csp: CSP_MONDE }; figes.set(nom, x); } return x; };
  function servirEnCache(req, res, { octets, gz, etag, type = 'application/json; charset=utf-8', controle = 'no-cache', csp = null, vary = 'Accept-Encoding' }) {
    const base = { ...entetes(type, csp), 'Cache-Control': controle, ETag: etag, Vary: vary };
    // Sixième audit : un 304 compte aussi (un coût fixe) : sinon, une adresse rejouait l'ETag prévisible de chaque page sans
    // jamais toucher à son budget d'octets.
    if (String(req.headers['if-none-match'] || '').split(',').map((x) => x.trim()).includes(etag)) { if (res.ip) chargerOctets(res.ip, LIMITES_RESEAU.octets304 ?? 2048, res.journal, res.genre); res.writeHead(304, base); return res.end(); }
    const corps = accepteGzip(req) ? gz : octets;
    if (res.ip) chargerOctets(res.ip, corps.length, res.journal, res.genre);
    res.writeHead(200, { ...base, ...(corps === gz ? { 'Content-Encoding': 'gzip' } : {}), 'Content-Length': corps.length });
    return envoyer(res, corps, false);
  }
  const origineDe = (req) => {
    if (reglagesDuSite.domaine) return `https://${reglagesDuSite.domaine}`;
    const hote = String(req.headers.host || '');
    return `${tls || proxy ? 'https' : 'http'}://${/^[A-Za-z0-9.\-:[\]]{1,255}$/.test(hote) ? hote : `127.0.0.1:${portHttps}`}`;
  };
  // D33 : ce qu'est cette installation (la porte officielle, ou une porte tierce), les portes déclarées, et les versions
  // signées du logiciel à télécharger (RELAIS_VERSIONS, ou le dossier « versions » des données).
  const dossierVersions = versions || (fichier ? '' : join(dossier, 'versions'));
  // Huitième audit : vérifiées une fois, puis seulement quand un fichier du dossier (ou la clé du créateur) change. Avant, chaque page du site et chaque
  // téléchargement relisait l'archive entière et revérifiait ses signatures.
  let versionsLues = { cle: null };
  function versionsVerifiees() {
    let etat = '';
    if (dossierVersions) try { etat = readdirSync(dossierVersions).sort().map((n) => { const s = statSync(join(dossierVersions, n)); return `${n} ${s.size} ${s.mtimeMs} ${s.ctimeMs}`; }).join('\n'); } catch { etat = ''; }
    const k = createurDuPays(), cle = JSON.stringify([etat, k?.publique ?? null, k?.cle ?? null]);
    if (versionsLues.cle !== cle) versionsLues = { cle, v: lireVersions(dossierVersions, k), octets: new Map() };
    return versionsLues.v;
  }
  // D118 : la vente du créateur. Ses réglages : un fichier (LYBERTIA_VENTE), relu à chaque fois (l'effacer ferme la vente) ; ses commandes : vente.db.
  const vente = creerVente({ fichier: fichier ? ':memory:' : join(dossier, 'vente.db'), reglages: () => site.vente ?? (process.env.LYBERTIA_VENTE && existsSync(process.env.LYBERTIA_VENTE) ? JSON.parse(readFileSync(process.env.LYBERTIA_VENTE, 'utf8')) : null),
    lecture: { titulaire: (a) => relais.lectureVente().titulaire(a), disponibles: () => relais.lectureVente().disponibles(), refus: (...a) => relais.lectureVente().refus(...a), livraison: (...a) => relais.lectureVente().livraison(...a) },
    reel: () => Boolean(relais.reseauReel?.()), porte: Boolean(source), vendeur: () => reglagesDuSite.createurNom, contact: () => reglagesDuSite.contact,
    prixMinimum: () => site.prixMinimum ?? process.env.LYBERTIA_PRIX_MINIMUM });
  // D129 : le compte à rebours, deux fichiers écrits par outils/page-attente.mjs (LYBERTIA_ATTENTE : leur dossier). Sans eux, l'accueil est le site.
  const dossierAttente = site.attente ?? process.env.LYBERTIA_ATTENTE;
  const attente = !source && dossierAttente && existsSync(join(dossierAttente, 'index.html')) ? { page: readFileSync(join(dossierAttente, 'index.html'), 'utf8'), script: readFileSync(join(dossierAttente, 'attente.js')) } : null;
  const minuteurVente = setInterval(() => { try { vente.balayer(); } catch (e) { noterErreur('vente', e); } }, 600_000);
  minuteurVente.unref();
  const sitepublic = creerSite({ vente: () => vente.etat(), relais, publique: () => publique(), boite, reglages: reglagesDuSite, createur: createurDuPays, origine: origineDe, racine: RACINE,
    valeurReel: () => Boolean(relais.reseauReel?.()), permisOuvert: () => { try { return relais.config('permisOuvert') === true; } catch { return false; } },
    porte: (req) => infoCettePorte(req), portes: () => listePortes(relais), versions: versionsVerifiees,
    // Les derniers restes (D99) : la lecture de la pièce parcourt tous les comptes ; le Worker de lecture la fait (src/lecteur.js).
    piece: async () => (await lecteur.piece()).piece });
  const lireOctets = async (req, max) => {
    const morceaux = [];
    let taille = 0;
    for await (const m of req) { taille += m.length; if (taille > max) throw Object.assign(new Error('Requête trop volumineuse.'), { statut: 413 }); morceaux.push(m); }
    return Buffer.concat(morceaux);
  };
  const lireCorps = async (req, max) => (await lireOctets(req, max)).toString('utf8');
  // ——— D33 : la porte tierce. Ce qu'elle est, et ce qu'elle transmet à la source, sans rien y changer ———
  const infoCettePorte = (req = null) => infoPorte({ relais, source, miroir: etatMiroir, origine: req ? origineDe(req) : (reglagesDuSite.domaine ? `https://${reglagesDuSite.domaine}` : ''), noeud, sansSecret });
  // Une enveloppe seule (v1 ou v2), ou { enveloppe, contenus } : une enveloppe v2 et ses contenus détachés (C6). Reçue par
  // /api, ou par pays_transmettre à la porte officielle sans secret : les mêmes contrôles et les mêmes limites.
  function recevoir(corps, ip) {
    const enveloppe = corps && typeof corps === 'object' && !Array.isArray(corps) && Object.hasOwn(corps, 'enveloppe') ? corps.enveloppe : corps;
    if (enveloppe !== corps && Object.keys(corps).some((k) => k !== 'enveloppe' && k !== 'contenus')) throw Object.assign(new Error('Une requête porte « enveloppe » et « contenus », rien d’autre.'), { statut: 400 });
    // Les inscriptions (une nouvelle installation, ou un nouveau pseudonyme) : la place se regarde avant, et se compte après, une fois
    // l'acte accepté. Un gardien passe toujours : il doit pouvoir entrer même pendant une vague de fausses inscriptions.
    const inscription = enveloppe?.action === 'inscrire', refus = inscription && !relais.estGardien(enveloppe.installation) ? refusInscription(ip) : null;
    if (refus) throw Object.assign(new Error(refus), { statut: 429 });
    const reponse = traiterActe(enveloppe, { contenus: enveloppe === corps ? undefined : corps.contenus, ip });
    if (inscription) compterInscription(ip);
    lecteur.rafraichir();   // si une rubrique a changé, le cache public se recalcule en arrière-plan
    return { enveloppe, reponse };
  }
  let suiviBientot = null;
  // Après une transmission réussie, le miroir rattrape la source tout de suite (sans attendre ses 15 s).
  // Un rattrapage léger, par le seul journal : l'empreinte de la source (6 lectures par minute et par adresse) reste au
  // suivi régulier, toutes les 15 s.
  const suivreBientot = () => { if (suiviBientot || !estPorte) return; suiviBientot = setTimeout(() => { suiviBientot = null; suivreUneFois({ leger: true }).catch(() => {}); }, 200); suiviBientot.unref?.(); };
  // Les octets reçus partent tels quels (une enveloppe signée ne se modifie pas) ; la réponse de la source revient telle quelle.
  // Rien d'autre ne suit : ni l'adresse du visiteur, ni ses en-têtes.
  async function transmettreDepuis(req, res, chemin, max = TAILLE_MAX, octets = null) {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return repondre(res, 415, { erreur: 'Envoyez du JSON.' });
    const corps = octets ?? await lireOctets(req, max);
    let t;
    // Audit 3 (P1) : la demande d'une lecture signée part avec l'enveloppe ; la preuve de la source revient telle quelle.
    const demande = req.headers[ENTETE_PREUVE] ? { [ENTETE_PREUVE]: '1' } : {};
    try { t = await transmettre(source, chemin, corps, { entetes: demande }); } catch (e) { return repondre(res, e.statut || 502, { erreur: e.message, porte: { tiers: true, source } }); }
    const preuve = t.preuve && /^[A-Za-z0-9_-]{1,12000}$/.test(t.preuve) ? { [ENTETE_PREUVE]: t.preuve } : {};
    if (res.ip) chargerOctets(res.ip, t.octets.length);
    // D29 : une erreur de la source, rendue dans la langue du visiteur (ses en-têtes ne partent pas chez la source). Une
    // réponse acceptée, elle, part octet pour octet (une lecture peut être signée par la source).
    if (t.statut >= 400 && res.langue && res.langue !== 'fr' && /json/.test(t.type)) {
      let j = null; try { j = JSON.parse(t.octets.toString('utf8')); } catch { j = null; }
      if (j && typeof j === 'object' && typeof j.erreur === 'string') return repondre(res, t.statut, j, preuve);
    }
    res.writeHead(t.statut, { ...entetes(/json/.test(t.type) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8'), ...preuve });
    envoyer(res, t.octets);
    if (t.statut < 400) suivreBientot();
    return undefined;
  }
  // Les lectures vivantes de la marche (hors du journal, donc absentes du miroir) : relayées depuis la source, flux compris.
  // Audit 3 (P6) : l'adresse lue à la source est RECONSTRUITE depuis un chemin validé (jamais req.url tel quel : « .. » ou
  // « %2e%2e » faisaient lire à la porte n'importe quelle adresse de la source, sur le budget de la porte) : la position
  // d'un citoyen (un identifiant, sans point ni barre), les mouvements depuis une série, la présence et ses seuls
  // paramètres connus. Tout le reste est refusé.
  const PARAMETRES_PRESENCE = ['reseau', 'installation', 'citoyen', 'le', 'signature', 'x', 'z', 'rayon'];
  function adresseRelayee(chemin, requete) {
    if (chemin.startsWith('/pays/position/')) {
      let cid;
      try { cid = decodeURIComponent(chemin.slice('/pays/position/'.length)); } catch { return null; }
      return /^[A-Za-z0-9_:-]{1,200}$/.test(cid) ? `${source}/pays/position/${encodeURIComponent(cid)}` : null;
    }
    const q = new URLSearchParams(requete), propre = new URLSearchParams();
    if (chemin === '/pays/mouvements') {
      for (const [k, v] of q) { if (k !== 'depuis' || propre.has(k) || !/^\d{1,16}$/.test(v)) return null; propre.set(k, v); }
      return `${source}/pays/mouvements${propre.size ? `?${propre}` : ''}`;
    }
    if (chemin === '/pays/presence') {
      for (const [k, v] of q) {
        if (!PARAMETRES_PRESENCE.includes(k) || propre.has(k) || v.length > 200 || !/^[A-Za-z0-9_:.+-]*$/.test(v)) return null;
        propre.set(k, v);
      }
      return `${source}/pays/presence${propre.size ? `?${propre}` : ''}`;
    }
    return null;
  }
  const fluxRelayes = new Map();
  // Septième audit : à une porte, les visiteurs anonymes de la présence partagent UN flux vers la source. Avant, chacun en
  // ouvrait un, et la source, qui voit la porte comme une seule adresse, n'en acceptait que 4 : le cinquième visiteur de la
  // porte voyait un Monde figé. La porte tient l'état des présents (le « bonjour » de la source, puis chaque lot) et en
  // fait le « bonjour » de chaque nouveau visiteur ; elle ferme le flux de la source quand le dernier visiteur s'en va. Un
  // flux présenté (signé par un citoyen, qui ne voit pas ceux qui l'ont bloqué) ne se partage pas : il reste relayé un par
  // un, un par adresse. Le filtre « proche » (x, z, rayon) s'applique à la porte, visiteur par visiteur : il ne reçoit que
  // ceux qui sont dans son rayon (un citoyen qui y entre arrive avec sa vue entière, et son départ n'est dit qu'à qui le voyait).
  const partage = { visiteurs: new Set(), presents: new Map(), pret: false, serie: 0, heure: 0, texte: '', fin: null };
  const ecrireVisiteur = (v, t) => { try { if (v.res.destroyed || v.res.writableEnded) return; if (v.res.writableLength > FLUX_RETARD_MAX) { v.res.destroy(); return; } if (v.res.ip) chargerOctets(v.res.ip, Buffer.byteLength(t), false, 'prets'); v.res.write(t); } catch { /* fermé */ } };
  function fermerPartage(raison = 'source') {
    const f = partage.fin;
    partage.fin = null; partage.pret = false; partage.presents = new Map();
    try { f?.abort(); } catch { /* déjà fermé */ }
    for (const v of [...partage.visiteurs]) { ecrireVisiteur(v, `event: fin\ndata: ${JSON.stringify({ raison })}\n\n`); try { v.res.end(); } catch { /* fermé */ } }
    partage.visiteurs.clear();
  }
  function appliquerPartage(m) {
    if (!m || typeof m !== 'object') return;
    if (Number.isFinite(m.serie)) partage.serie = m.serie;
    if (Number.isFinite(m.heure)) partage.heure = m.heure;
    if (m.genre === 'bonjour') {
      partage.texte = typeof m.texte === 'string' ? m.texte : '';
      partage.presents = new Map((Array.isArray(m.presents) ? m.presents : []).filter((x) => typeof x?.citoyen === 'string').slice(0, LIMITES_RESEAU.presentsPorte).map((x) => [x.citoyen, x]));
      partage.objets = new Map((Array.isArray(m.objets) ? m.objets : []).slice(0, 5000).map((o) => [String(o?.cle).slice(0, 60), o]));
      return;
    }
    if (m.genre === 'objets' && Array.isArray(m.objets)) { for (const o of m.objets) { const c = String(o?.cle).slice(0, 60); if (o?.etat == null) partage.objets?.delete(c); else if ((partage.objets?.size ?? 0) < 5000) partage.objets?.set(c, o); } return; }
    if (m.genre !== 'mouvements' || !Array.isArray(m.mouvements)) return;
    for (const x of m.mouvements) {
      if (typeof x?.citoyen !== 'string') continue;
      if (x.parti) partage.presents.delete(x.citoyen);
      else if ('segment' in x || 'allure' in x) { if (partage.presents.has(x.citoyen) || partage.presents.size < LIMITES_RESEAU.presentsPorte) partage.presents.set(x.citoyen, x); }
      else { const a = partage.presents.get(x.citoyen); if (a) partage.presents.set(x.citoyen, { ...a, position: x.position, le: x.le }); }
    }
  }
  function blocPartage(bloc) {
    if (!bloc || bloc.startsWith(':')) { for (const v of partage.visiteurs) if (v.pret) ecrireVisiteur(v, `${bloc}\n\n`); return; }
    let evenement = 'message';
    const donnees = [];
    for (const ligne of bloc.split('\n')) {
      if (ligne.startsWith('event:')) evenement = ligne.slice(6).trim();
      else if (ligne.startsWith('data:')) donnees.push(ligne.slice(5).replace(/^ /, ''));
    }
    if (evenement !== 'message') { fermerPartage(evenement === 'refus' ? 'refus' : 'source'); return; }
    let m;
    try { m = JSON.parse(donnees.join('\n')); } catch { return; }
    appliquerPartage(m);
    const texte = `data: ${JSON.stringify(m)}\n\n`;
    if (m.genre === 'bonjour') { partage.pret = true; for (const v of partage.visiteurs) { v.pret = true; ecrireVisiteur(v, v.proche ? bonjourPour(v) : texte); } return; }
    for (const v of partage.visiteurs) {
      if (!v.pret) continue;
      if (!v.proche || m.genre !== 'mouvements' || !Array.isArray(m.mouvements)) { ecrireVisiteur(v, texte); continue; }
      const lot = [];
      for (const x of m.mouvements) {
        if (typeof x?.citoyen !== 'string') continue;
        if (x.parti) { if (v.connus.delete(x.citoyen)) lot.push(x); continue; }
        const plein = partage.presents.get(x.citoyen), pos = x.position ?? plein?.position;
        if (!dansLeRayon(v.proche, pos)) continue;
        if (v.connus.has(x.citoyen)) lot.push(x);
        else { v.connus.add(x.citoyen); lot.push(plein ?? x); }
      }
      if (lot.length) ecrireVisiteur(v, `data: ${JSON.stringify({ ...m, mouvements: lot })}\n\n`);
    }
  }
  async function ouvrirPartage() {
    const fin = new AbortController();
    partage.fin = fin;
    let r;
    try { r = await fetch(`${source}/pays/presence`, { signal: fin.signal, redirect: 'error' }); } catch { if (partage.fin === fin) fermerPartage('injoignable'); return; }
    if (!r.ok || !r.body) { if (partage.fin === fin) fermerPartage('injoignable'); return; }
    const decodeur = new TextDecoder();
    let tampon = '';
    try {
      for await (const morceau of r.body) {
        if (partage.fin !== fin) break;
        tampon += decodeur.decode(morceau, { stream: true });
        if (tampon.length > LIMITES_RESEAU.blocPresenceMax) break;
        let i;
        while ((i = tampon.indexOf('\n\n')) >= 0) { const bloc = tampon.slice(0, i); tampon = tampon.slice(i + 2); blocPartage(bloc); if (partage.fin !== fin) break; }
      }
    } catch { /* coupé */ }
    if (partage.fin === fin) fermerPartage('source');
  }
  const dansLeRayon = (proche, pos) => Array.isArray(pos) && Number.isFinite(pos[0]) && Number.isFinite(pos[1]) && Math.hypot(pos[0] - proche[0], pos[1] - proche[1]) <= proche[2];
  function bonjourPour(v) {
    const presents = [...partage.presents.values()].filter((x) => !v.proche || dansLeRayon(v.proche, x.position));
    if (v.proche) v.connus = new Set(presents.map((x) => x.citoyen));
    return `data: ${JSON.stringify({ genre: 'bonjour', heure: partage.heure, serie: partage.serie, texte: partage.texte, presents, objets: [...(partage.objets?.values() ?? [])] })}\n\n`;
  }
  function rejoindrePartage(req, res, ip, requete = '') {
    const deCetteAdresse = [...partage.visiteurs].filter((v) => v.ip === ip).length;
    if (deCetteAdresse >= LIMITES_RESEAU.fluxParAdresse) return repondre(res, 429, { erreur: `${LIMITES_RESEAU.fluxParAdresse} flux par adresse au plus.` });
    const reseau = prefixeLarge(ip);
    if ([...partage.visiteurs].filter((v) => prefixeLarge(v.ip) === reseau).length >= LIMITES_RESEAU.fluxParPrefixe) return repondre(res, 429, { erreur: `${LIMITES_RESEAU.fluxParPrefixe} flux par réseau au plus.` });
    if (partage.visiteurs.size >= LIMITES_RESEAU.fluxTotal) return repondre(res, 503, { erreur: 'Trop de spectateurs en ce moment : réessayez plus tard, ou lisez /pays/mouvements.' });
    res.flux = true; res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    const q = new URLSearchParams(requete);
    const proche = q.get('x') != null && q.get('z') != null ? [Number(q.get('x')), Number(q.get('z')), Math.min(4500, Number(q.get('rayon')) || 1600)] : null;
    const v = { res, ip, pret: false, proche: proche && proche.every(Number.isFinite) ? proche : null, connus: new Set() };
    partage.visiteurs.add(v);
    suivreRetard(res);
    if (partage.pret) { v.pret = true; ecrireVisiteur(v, bonjourPour(v)); }
    else if (!partage.fin) ouvrirPartage();
    req.on('close', () => {
      partage.visiteurs.delete(v);
      if (!partage.visiteurs.size && partage.fin) { const f = partage.fin; partage.fin = null; partage.pret = false; partage.presents = new Map(); try { f.abort(); } catch { /* déjà fermé */ } }
    });
    return undefined;
  }
  async function relayerLecture(req, res, chemin, requete) {
    const url = adresseRelayee(chemin, requete);
    if (!url) return repondre(res, 400, { erreur: 'Lecture refusée : cette porte ne relaie que la position d’un citoyen, les mouvements et la présence, à des adresses bien formées.' });
    // Sixième audit : la source voit la porte comme une seule adresse (48 flux de présence, 120 lectures des mouvements par
    // minute) ; chaque visiteur de la porte n'en prend qu'une part. Avant, un seul visiteur figeait le Monde de la porte
    // pour tous les autres.
    const ip = res.ip ?? cleDe(req);
    if (chemin === '/pays/mouvements' && !permis(ip, 'mouvements-porte', LIMITES_RESEAU.mouvementsVisiteurPorte, 60_000)) return repondre(res, 429, { erreur: 'Trop de lectures des mouvements depuis votre adresse, à travers cette porte : attendez une minute.' });
    if (chemin === '/pays/presence' && !new URLSearchParams(requete).has('signature')) return rejoindrePartage(req, res, ip, requete);
    if (chemin === '/pays/presence') {
      if ((fluxRelayes.get(ip) ?? 0) >= LIMITES_RESEAU.fluxVisiteurPorte) return repondre(res, 429, { erreur: 'Un flux de présence par adresse à travers cette porte.' });
      fluxRelayes.set(ip, (fluxRelayes.get(ip) ?? 0) + 1);
      res.on('close', () => { const n = (fluxRelayes.get(ip) ?? 1) - 1; if (n > 0) fluxRelayes.set(ip, n); else fluxRelayes.delete(ip); });
    }
    const fin = new AbortController();
    req.on('close', () => fin.abort());
    let r;
    try { r = await fetch(url, { signal: fin.signal, redirect: 'error', headers: req.headers['if-none-match'] ? { 'If-None-Match': String(req.headers['if-none-match']) } : {} }); }
    catch { return repondre(res, 502, { erreur: TEXTES_PORTE.injoignable }); }
    const type = r.headers.get('content-type') || 'application/json; charset=utf-8';
    res.flux = /event-stream/.test(type);
    res.writeHead(r.status, { ...entetes(type), ...(r.headers.get('etag') ? { ETag: r.headers.get('etag') } : {}), ...(/event-stream/.test(type) ? { 'X-Accel-Buffering': 'no', Connection: 'keep-alive' } : {}) });
    if (!r.body) return res.end();
    // Huitième audit : un flux présenté se coupe aussi quand son visiteur ne lit plus. Avant, la porte gardait tout ce que la source envoyait, sans fin.
    suivreRetard(res);
    try {
      for await (const m of r.body) {
        if (res.ip) chargerOctets(res.ip, m.length, false, res.genre);
        if (res.destroyed || res.writableLength > FLUX_RETARD_MAX) { res.destroy(); fin.abort(); return undefined; }
        res.write(m);
      }
    } catch { /* coupé d'un côté ou de l'autre */ }
    return res.end();
  }
  // Audit 3 (P7) : avant de transmettre une enveloppe à la source, la porte l'EXAMINE dans son miroir (relais.examiner :
  // forme, réseau, fraîcheur, clé lue dans l'état, signatures, contenus, numéro unique), sans rien écrire ; une enveloppe
  // de pacotille ne part jamais. Elle garde 15 minutes les numéros uniques qu'elle a transmis (un rejeu ne repart pas), et
  // chaque visiteur n'a qu'une PART des limites de la porte chez la source : un tiers de ses écritures par minute, un tiers
  // de ses inscriptions par heure (et la porte entière n'inscrit pas plus que ce que la source lui permet).
  const noncesTransmis = new Map();
  let inconnueEnCours = null, inconnueLe = -Infinity;
  const suivrePourInconnue = () => (inconnueEnCours ??= (async () => {
    await new Promise((ok) => { setTimeout(ok, Math.max(0, 1000 - (performance.now() - inconnueLe))); });
    inconnueLe = performance.now();
    inconnueEnCours = null;   // qui arrive maintenant attend le rattrapage suivant : celui-ci lit déjà le journal
    await suivreUneFois({ leger: true }).catch(() => {});
  })());
  async function examinerALaPorte(corps, ip) {
    if (!corps || typeof corps !== 'object' || Array.isArray(corps)) throw Object.assign(new Error('Une enveloppe signée : un objet JSON.'), { statut: 400 });
    const enveloppe = Object.hasOwn(corps, 'enveloppe') ? corps.enveloppe : corps;
    if (enveloppe !== corps && Object.keys(corps).some((k) => k !== 'enveloppe' && k !== 'contenus')) throw Object.assign(new Error('Une requête porte « enveloppe » et « contenus », rien d’autre.'), { statut: 400 });
    const contenus = enveloppe === corps ? undefined : corps.contenus;
    let x;
    try { x = mesurer(ip, () => relais.examiner(enveloppe, contenus)); } catch (e) {
      if (!e.inconnue) throw e;
      // Une clé que le miroir ne connaît pas encore (une naissance ailleurs, il y a quelques secondes) : il rattrape la source. Contre-audit : un seul
      // rattrapage pour tous ceux qui attendent, un par seconde au plus ; avant, quelques visiteurs et des clés inventées fermaient la source à la porte.
      await suivrePourInconnue();
      x = mesurer(ip, () => relais.examiner(enveloppe, contenus));
    }
    const t = Date.now();
    for (const [k, le] of noncesTransmis) { if (le >= t - 15 * 60_000) break; noncesTransmis.delete(k); }
    const cle = `${x.installation}\0${x.nonce}`;
    if (noncesTransmis.has(cle)) throw Object.assign(new Error('Requête déjà reçue : cette porte l’a déjà transmise.'), { statut: 409 });
    const part = (n) => Math.max(1, Math.floor(n * LIMITES_RESEAU.partVisiteurPorte));
    if (!permis(ip, 'transmissions', part(LIMITES_RESEAU.ecrituresParMinute), 60_000)) throw Object.assign(new Error('Trop de requêtes depuis votre adresse par cette porte : attendez une minute (chaque visiteur n’a qu’une part des limites de la porte chez la source).'), { statut: 429 });
    if (x.action === 'inscrire' && !durables.permis(ip, 'inscriptions-porte', part(LIMITES_RESEAU.inscriptionsParHeure), 3_600_000, { limite: LIMITES_RESEAU.inscriptionsParHeure, fenetre: 3_600_000 })) {
      throw Object.assign(new Error('Trop d’inscriptions depuis votre adresse, ou par cette porte cette heure : réessayez dans une heure, ou entrez par une autre porte.'), { statut: 429 });
    }
    noncesTransmis.set(cle, t);
    return x;
  }
  const lireJsonCorps = async (req, max = TAILLE_MAX) => { try { return JSON.parse(await lireCorps(req, max)); } catch (e) { throw e.statut ? e : Object.assign(new Error('JSON illisible.'), { statut: 400 }); } };
  const html = (res, statut, corps, csp = CSP_SITE) => { const o = Buffer.from(corps); if (res.ip) chargerOctets(res.ip, o.length); res.writeHead(statut, { ...entetes('text/html; charset=utf-8', csp), 'Content-Length': o.length }); envoyer(res, o); };
  // Les routes du site et de la boîte. Rend vrai si la requête est servie.
  // Audit de décembre (W10) : un formulaire ou un envoi venu d'une page d'un autre site (Origin, Sec-Fetch-Site) est refusé.
  const origineEtrangere = (req) => {
    // « Referrer-Policy: no-referrer » fait dire « Origin: null » au navigateur pour un simple formulaire de NOS pages : elles se refusaient
    // elles-mêmes. Sec-Fetch-Site, que le navigateur pose et qu'aucune page ne peut imiter, tranche ; sans lui, « null » reste refusé.
    const site = String(req.headers['sec-fetch-site'] || '');
    if (site) return site !== 'same-origin';
    const o = req.headers.origin;
    if (o === undefined) return false;
    try { const u = new URL(String(o)); return u.host !== String(req.headers.host || '') && u.host !== reglagesDuSite.domaine; } catch { return true; }
  };
  // Audit de décembre (W9) : le domaine et le réseau de CE serveur, que la demande signée du créateur doit nommer.
  // Septième audit : sans RELAIS_DOMAINE, l'hôte demandé (Host) ne vaut que pour un essai sur cette machine (ni TLS, ni
  // proxy, et la connexion vient de la boucle locale). Avant, un faux Pays rejouait au vrai, avec « Host: faux », une demande
  // signée par le créateur pour lui (effacer ses messages sans qu'il les ait lus).
  const boucle = (req) => /^(127\.|::1$|::ffff:127\.)/.test(String(req.socket?.remoteAddress || ''));
  const domaineDe = (req) => reglagesDuSite.domaine || (!tls && !proxy && boucle(req) ? String(req.headers.host || '').replace(/[^A-Za-z0-9.\-:[\]]/g, '') : '');
  // D118 : les formulaires de la vente, sans script. Le numéro et le code de suivi voyagent dans le corps, jamais dans l'adresse.
  async function servirVente(req, res, chemin, ip) {
    const geste = { '/acheter-des-pieces/commander': 'commander', '/acheter-des-pieces/suivre': 'lire', '/acheter-des-pieces/annuler': 'annuler', '/acheter-des-pieces/payer-essai': 'payerEssai' }[chemin];
    if (!geste) return false;
    if (origineEtrangere(req)) throw Object.assign(new Error('Origine refusée : commandez depuis la page de la vente de ce site.'), { statut: 403 });
    const f = new URLSearchParams(await lireCorps(req, 8000)), l_ = LANGUES_INTERFACE.includes(f.get('langue')) ? f.get('langue') : 'fr', l = l_ === 'fr' ? 'fr' : 'en';
    const c = { ...(await sitepublic.contexte(l, req, (g) => mesurer(ip, g))), langue_: l_ };
    let x = null, refus = null;
    try {
      if (geste === 'commander' ? !permis(ip, 'vente-commande', 5, 86_400_000) : !permis(ip, 'vente-suivi', 30, 600_000)) throw Object.assign(new Error('Trop de demandes depuis votre adresse : réessayez plus tard.'), { statut: 429 });
      x = mesurer(ip, () => (geste === 'commander' ? vente.commander(Object.fromEntries(['adresse', 'pieces', 'pays', 'majeur', 'conditions', 'risques'].map((k) => [k, f.get(k)]))) : { ...vente[geste](f.get('numero'), f.get('suivi')), suivi: f.get('suivi') }));
    } catch (e) { if (!e.statut) noterErreur('vente', e); refus = { statut: e.statut || 500, texte: e.statut ? traduire(e.message, l_) : traduire('Erreur du serveur.', l_) }; }
    const p = pageReponse(c, { page: 'acheter', statut: refus?.statut ?? 200, titre: refus ? (l === 'fr' ? 'Commande refusée' : 'Order refused') : (l === 'fr' ? 'Votre commande' : 'Your order'), corps: () => corpsCommande({ ...c, neuve: geste === 'commander' }, x, refus, PAGES) });
    html(res, p.statut, p.html);
    return true;
  }
  async function servirSite(req, res, chemin, ip) {
    if (req.method === 'POST' && ['/createur/ecrire', '/createur/boite', '/createur/verifier'].includes(chemin) && origineEtrangere(req)) throw Object.assign(new Error('Origine refusée : écrivez depuis la page du créateur de ce site.'), { statut: 403 });
    if (req.method === 'POST' && chemin.startsWith('/acheter-des-pieces/')) return servirVente(req, res, chemin, ip);
    // D33 : sur une porte tierce, un message déjà chiffré (navigateur, kit) part à la source ; le formulaire sans script
    // (le serveur chiffrerait un texte en clair, lisible par l'opérateur de la porte) est refusé, comme tout geste du créateur.
    // Septième audit : la source voit la porte comme une seule adresse (3 messages par heure) ; chaque visiteur de la porte
    // n'en a qu'une part, pour qu'un seul visiteur ne ferme pas la boîte du créateur à tous les autres.
    if (estPorte && req.method === 'POST' && chemin === '/createur/boite') {
      if (!permis(ip, 'boite-porte', LIMITES_RESEAU.boiteVisiteurPorteHeure, 3_600_000)) throw Object.assign(new Error('Un message par heure au plus depuis votre adresse, à travers cette porte : réessayez plus tard.'), { statut: 429 });
      await transmettreDepuis(req, res, '/createur/boite', 32_000); return true;
    }
    if (estPorte && req.method === 'POST' && ['/createur/boite/releve', '/createur/cle-boite', '/createur/declarations'].includes(chemin)) throw Object.assign(new Error(TEXTES_PORTE.publier), { statut: 403 });
    if ((estPorte || sansSecret) && req.method === 'POST' && chemin === '/createur/ecrire') {
      const f = new URLSearchParams(await lireCorps(req, 64_000)), l_ = LANGUES_INTERFACE.includes(f.get('langue')) ? f.get('langue') : 'fr', l = l_ === 'fr' ? 'fr' : 'en', fr = l === 'fr';
      const c = { ...(await sitepublic.contexte(l, req, (g) => mesurer(ip, g))), langue_: l_ };
      const p = pageReponse(c, { statut: 403, titre: fr ? 'Message non envoyé' : 'Message not sent', corps: () => `<h1>${fr ? 'Message non envoyé' : 'Message not sent'}</h1><p class="verdict ko">${!estPorte ? (fr ? TEXTES_PORTE.sansScript : traduire(TEXTES_PORTE.sansScript, 'en')) : fr ? 'Cette porte est tenue par un tiers. Sans script, votre message lui est arrivé en clair ; il n’a pas été transmis au créateur. Permettez le script de la page (le message est alors chiffré dans votre navigateur) et réessayez, utilisez le kit, ou écrivez depuis la porte officielle.' : 'This door is kept by a third party. Without the script, your message reached it unencrypted; it was not passed on to the creator. Allow the page’s script (the message is then encrypted in your browser) and try again, use the kit, or write from the official door.'}</p><p><a href="${fr ? '/createur' : '/en/creator'}">${fr ? '← Revenir' : '← Back'}</a></p>` });
      html(res, p.statut, p.html);
      return true;
    }
    if (req.method === 'GET' && (chemin === '/.well-known/security.txt' || chemin === '/security.txt')) { res.writeHead(200, { ...entetes('text/plain; charset=utf-8'), 'Cache-Control': 'no-cache' }); res.end(sitepublic.security(req)); return true; }
    if (req.method === 'GET' && chemin === '/llms.txt') { res.writeHead(200, { ...entetes('text/plain; charset=utf-8'), 'Cache-Control': 'no-cache' }); res.end(sitepublic.llms(req)); return true; }
    // D131 : le plan du site et les nouvelles. Sur une porte tierce, ils mènent à la source : ses adresses à elle, jamais celles d'une copie.
    if (req.method === 'GET' && (chemin === '/sitemap.xml' || chemin === '/nouvelles.xml')) { const t = mesurer(ip, () => (chemin === '/sitemap.xml' ? sitepublic.plan(req) : sitepublic.nouvelles(req))); res.writeHead(200, { ...entetes(chemin === '/sitemap.xml' ? 'application/xml; charset=utf-8' : 'application/atom+xml; charset=utf-8'), 'Cache-Control': 'public, max-age=3600' }); envoyer(res, t); return true; }
    if (req.method === 'GET' && chemin === '/createur.json') { const k = createurDuPays(); repondre(res, 200, { nom: reglagesDuSite.createurNom || null, cle: empreinteCreateur(k), reseaux: reglagesDuSite.reseaux, cleBoite: boite.cle(), declarations: sitepublic.declarationsVerifiees().length }); return true; }
    if (req.method === 'GET' && chemin === '/createur/cle-boite.json') { const c = boite.cle(); repondre(res, c ? 200 : 404, c ?? { erreur: 'La boîte n’est pas encore ouverte : le créateur n’a pas publié sa clé.' }); return true; }
    if (req.method === 'GET' && chemin === '/createur/declarations.json') { repondre(res, 200, { createur: empreinteCreateur(createurDuPays()), declarations: sitepublic.declarationsVerifiees() }); return true; }
    const n = /^\/createur\/declarations\/(\d{1,9})\.json$/.exec(chemin);
    if (req.method === 'GET' && n) { const x = sitepublic.declarationsVerifiees().find((d) => d.numero === Number(n[1])); repondre(res, x ? 200 : 404, x ?? { erreur: 'Aucune déclaration sous ce numéro.' }); return true; }
    if (req.method === 'POST' && chemin === '/createur/boite') { repondre(res, 200, boite.deposer(await lireJsonCorps(req, 32_000), { adresse: ip })); return true; }
    if (req.method === 'POST' && chemin === '/createur/boite/releve') { const k = createurDuPays(); if (!k) throw Object.assign(new Error('Ce serveur ne connaît pas la clé du créateur.'), { statut: 503 }); if (!domaineDe(req)) throw Object.assign(new Error('Réglez RELAIS_DOMAINE (le nom de ce Pays) : la demande du créateur doit nommer ce domaine, et ce serveur ne se fie pas à l’en-tête Host.'), { statut: 503 }); repondre(res, 200, boite.releve(await lireJsonCorps(req), k, { domaine: domaineDe(req), reseau: relais.reseau() })); return true; }
    if (req.method === 'POST' && (chemin === '/createur/cle-boite' || chemin === '/createur/declarations')) {
      const k = createurDuPays();
      if (!k) throw Object.assign(new Error('Ce serveur ne connaît pas la clé du créateur (LYBERTIA_CLE_CREATEUR, ou la genèse).'), { statut: 503 });
      const corps = await lireJsonCorps(req);
      repondre(res, 200, chemin === '/createur/cle-boite' ? boite.publierCle(corps, k) : boite.publierDeclaration(corps, k));
      return true;
    }
    // Les deux formulaires de la page du créateur, sans script : une page HTML en retour, en français ou en anglais.
    if (req.method === 'POST' && (chemin === '/createur/ecrire' || chemin === '/createur/verifier')) {
      const f = new URLSearchParams(await lireCorps(req, 64_000));
      const l_ = LANGUES_INTERFACE.includes(f.get('langue')) ? f.get('langue') : 'fr', l = l_ === 'fr' ? 'fr' : 'en', fr = l === 'fr';
      const c = { ...(await sitepublic.contexte(l, req, (f) => mesurer(ip, f))), langue_: l_ };
      if (chemin === '/createur/verifier') { const v = sitepublic.verifier(f.get('declaration')); const p = pageReponse(c, { titre: fr ? 'Vérification' : 'Check', corps: () => corpsVerdict(v, l) }); html(res, p.statut, p.html); return true; }
      try {
        const r = boite.deposerClair({ texte: f.get('texte'), contact: f.get('contact'), qui: f.get('qui') }, { adresse: ip });
        const p = pageReponse(c, { titre: fr ? 'Message envoyé' : 'Message sent', corps: () => `<h1>${fr ? 'Message envoyé, chiffré' : 'Message sent, encrypted'}</h1><p class="verdict ok">${fr ? 'Votre message est chiffré pour le créateur : lui seul peut le lire. Il n’est pas publié.' : 'Your message is encrypted for the creator: only he can read it. It is not published.'} (${fr ? 'n°' : 'no.'} ${marquer(r.numero)})</p><p><a href="${fr ? '/createur' : '/en/creator'}">${fr ? '← La page du créateur' : '← The creator’s page'}</a></p>` });
        html(res, p.statut, p.html);
      } catch (e) {
        const msg = e.statut ? traduire(e.message, l_) : (fr ? 'Erreur du serveur.' : 'Server error.');
        const p = pageReponse(c, { statut: e.statut || 500, titre: fr ? 'Message non envoyé' : 'Message not sent', corps: () => `<h1>${fr ? 'Message non envoyé' : 'Message not sent'}</h1><p class="verdict ko">${e.statut ? marquer(msg.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`)) : msg}</p><p><a href="${fr ? '/createur' : '/en/creator'}">${fr ? '← Revenir' : '← Back'}</a></p>` });
        html(res, p.statut, p.html);
      }
      return true;
    }
    // D129 : avant l'heure d'ouverture, l'accueil (dans toutes les langues) est le compte à rebours. Le reste du site répond déjà, l'entrée comprise.
    if (req.method === 'GET' && attente && Date.now() < (site.ouverture ?? OUVERTURE_PUBLIQUE)) {
      if (chemin === '/attente.js') { res.writeHead(200, { ...entetes('text/javascript; charset=utf-8'), 'Content-Length': attente.script.length }); envoyer(res, attente.script); return true; }
      if (/^\/(?:[a-z]{2})?$/.test(chemin)) { html(res, 200, attente.page, CSP_ATTENTE); return true; }
    }
    // D59 : « / » est la page française ; un visiteur dont le navigateur (ou le choix) dit une autre langue va à la sienne.
    if (req.method === 'GET' && chemin === '/' && !/[?&]lang=fr\b/.test(String(req.url)) && (req.headers.cookie || req.headers['accept-language'])) {
      const l = languePortail(req, String(req.url).split('?')[1] || '');
      if (l !== 'fr') { res.writeHead(302, { ...entetes('text/plain; charset=utf-8'), Location: `/${l}`, Vary: 'Accept-Language, Cookie' }); res.end(); return true; }
    }
    // Audit de décembre (W5) : le rendu d'une page compte dans le budget de calcul de l'adresse.
    if (req.method === 'GET') { const p = await sitepublic.page(chemin, req, (f) => aSonTour(ip, f)); if (p) { html(res, p.statut, p.corps); return true; } }
    return false;
  }
  const paquet = (donnees, etag) => { const octets = Buffer.from(typeof donnees === 'string' ? donnees : JSON.stringify(donnees)); return { octets, gz: gzipSync(octets), etag }; };
  // Les rubriques, gardées par (adresse demandée, version) ; au plus 500.
  const cacheRubriques = new Map();
  async function rubriqueEnCache(ip, nom, demande) {
    const q = Object.fromEntries(PARAMETRES_DE[nom].filter((p) => demande[p] !== undefined).map((p) => [p, demande[p]])), cle = `${nom}?${new URLSearchParams(q)}`;
    const prete = () => { const c = cacheRubriques.get(cle); return c && c.version === (relais.versionsRubriques()[VERSION_DE[nom]] ?? 0) ? c : null; };
    if (prete()) return prete();
    verifierCalcul(ip); await tour(ip);
    if (prete()) return prete();   // calculée pendant l'attente, pour un autre
    const version = relais.versionsRubriques()[VERSION_DE[nom]] ?? 0;
    const donnees = calculer(ip, () => relais.pays.rubrique(nom, q));
    if (donnees == null) return null;
    const etag = `"${nom}-${version}-${createHash('sha256').update(cle).digest('base64url').slice(0, 10)}"`;
    const p = { ...paquet(donnees, etag), version };
    if (cacheRubriques.size >= 500) cacheRubriques.delete(cacheRubriques.keys().next().value);
    cacheRubriques.set(cle, p);
    return p;
  }
  // § R1 : le journal. Une page complète (200 actes à partir d'un multiple de 200, sans coupure à 2 Mo) ne change plus, sauf quand un
  // contenu est retiré ou rétabli : elle est gardée sur disque, sous la révision du journal (relais.revisionJournal), et servie « no-cache » avec
  // son étiquette (un 304 suffit). Huitième audit : dès que la révision avance, toutes les pages d'avant s'effacent, en mémoire et sur le
  // disque (purgerPages) : un texte retiré n'y reste pas. Avant, elles restaient, « immuables » un an chez qui les avait lues.
  const dossierPages = fichier ? null : join(dossier, 'journal-pages');
  if (dossierPages) dossierPrive(dossierPages);
  const pagesJournal = new Map();
  let revisionPages = null;
  function purgerPages() {
    const r = relais.revisionJournal();
    if (r === revisionPages) return r;
    pagesJournal.clear();
    if (dossierPages) for (const f of readdirSync(dossierPages)) if (/^\d+-\d+\.json(\.gz)?$/.test(f) && Number(f.split('-')[1].split('.')[0]) !== r) rmSync(join(dossierPages, f), { force: true });
    revisionPages = r;
    return r;
  }
  purgerPages();
  // Sixième audit : une page lue sur disque garde aussi sa forme compressée (.json.gz) : elle n'est jamais recompressée à la
  // lecture. Avant, tourner sur 65 pages avec leur ETag coûtait ~60 ms de calcul par requête, hors budget.
  function pageJournal(ip, depuis, limite, pretes = false) {
    const n = LIMITES_SOCLE.journalActes, d = Number(depuis) || 0;
    const alignee = d >= 0 && d % n === 0 && (limite == null || Number(limite) === n);
    if (!alignee || (relais.dernierActe()?.id ?? 0) < d + n) return null;
    const cle = `${d}-${purgerPages()}`;
    let p = pagesJournal.get(cle);
    if (!p && dossierPages && existsSync(join(dossierPages, `${cle}.json`))) {
      const octets = readFileSync(join(dossierPages, `${cle}.json`)), fgz = join(dossierPages, `${cle}.json.gz`);
      let gz = existsSync(fgz) ? readFileSync(fgz) : null;
      if (!gz) { gz = gzipSync(octets); if (!placeBasse) try { writeFileSync(fgz, gz); } catch { /* le disque attendra */ } }
      p = { octets, gz, etag: `"journal-${cle}"` };
    }
    if (!p) {
      if (pretes) return null;
      const actes = relais.lireJournal(d, n);
      if (actes.length !== n || actes.at(-1).id !== d + n) return null;   // coupée à 2 Mo : pas une page complète
      p = paquet({ actes, dernier: d + n, complete: true }, `"journal-${cle}"`);
      if (dossierPages && !placeBasse) { try { writeFileSync(join(dossierPages, `${cle}.json`), p.octets); writeFileSync(join(dossierPages, `${cle}.json.gz`), p.gz); } catch { /* le disque attendra */ } }
    }
    if (pagesJournal.size >= 64) pagesJournal.delete(pagesJournal.keys().next().value);
    pagesJournal.set(cle, p);
    return p;
  }
  const servir = async (req, res) => {
    try {
      // La santé : toujours servie. Elle dit aussi où en est le journal et l'heure de cette machine (pour les pairs, S2),
      // et l'alarme d'horloge si la source refuse d'écrire.
      const ip = cleDe(req);
      // D129 : HEAD répond comme GET, sans le corps (Node ne l'envoie pas). Avant, un robot qui vérifie un lien lisait 404. Les flux restent à GET.
      if (req.method === 'HEAD' && !/^\/pays\/(?:mouvements|presence)(?:\?|$)/.test(String(req.url))) req.method = 'GET';
      res.langue = langueRequete(req, String(req.url || '').split('?')[1] || '');
      if (req.method === 'GET' && req.url === '/api/sante') {
        // Audit de décembre (W14) : une limite légère, à part (les pairs et les sondes la lisent souvent).
        if (!permis(ip, 'sante', LIMITES_RESEAU.santeParMinute, 60_000)) return repondre(res, 429, { erreur: 'Trop de requêtes depuis votre adresse : attendez une minute.' });
        const d = relais.dernierActe(), alarme = relais.alarmeHorloge(), panne = relais.panneEntretien();
        const horloge = !alarme ? { etat: 'ok' } : alarme.genre === 'avance'
          ? { etat: 'à confirmer', message: 'L’heure de cette machine est très en avance sur le dernier acte, et aucun pair ne la confirme : le Pays n’écrit rien tant que l’opérateur ne l’a pas confirmée (node src/serveur.js heure-ok).', ecart: alarme.ecart }
          : { etat: 'sautée', message: 'L’horloge du Relais a sauté : le Pays attend une correction.', ecart: alarme.ecart };
        if (horloge.message) horloge.message = traduire(horloge.message, res.langue);
        return repondre(res, 200, { ok: true, id: 'pays', miroir: Boolean(source), ...(estPorte ? { porte: { tiers: true, source, accord: etatMiroir?.accord ?? null, joignable: !etatMiroir?.erreur } } : {}), dernier: d?.id ?? 0, empreinteJournal: d?.empreinte ?? '', heure: Date.now(), regles: relais.regles(), reseau: relais.reseau(), cles: relais.cles(), horloge, ...(source ? {} : { cleSource: relais.tientLaSource() ? 'ok' : 'absente', entretien: !relais.tientLaSource() ? { etat: 'arrêté', message: traduire('Cette machine n’a pas la clé de source du Pays : ni ménage, ni votes clos, ni paiements échus. Remettez la bonne clé (noeud.json), ou faites changer la clé de source.', res.langue) } : panne ? { etat: 'en panne', depuis: new Date(panne.depuis).toISOString(), essais: panne.essais, message: traduire('L’entretien du Pays échoue : les votes échus, les paiements et l’époque attendent. Le détail est dans le journal du serveur.', res.langue) } : { etat: 'ok' },
          // Huitième audit : la base s'écrit-elle ? Avant, un disque plein se lisait « ok ».
          ecriture: ecritureManquee ? { etat: 'impossible', depuis: new Date(ecritureManquee.depuis).toISOString(), message: traduire('Le Pays n’arrive plus à écrire : son disque est plein, ou sa base est abîmée. Le détail est dans le journal du serveur.', res.langue) } : { etat: 'ok' } }),
          place: placeBasse ? { etat: 'basse', message: traduire(source ? 'Le disque de ce nœud est presque plein.' : 'Le disque du Pays est presque plein : il n’écrit plus rien tant que la place n’est pas revenue.', res.langue) } : { etat: 'ok' },
          ...(etatCopies ? { sauvegarde: { ...etatCopies, ...(etatCopies.message ? { message: traduire(etatCopies.message, res.langue) } : {}) } } : {}), ...(tls ? { certificat: expiration() } : {}) });
      }
      res.ip = ip;
      const [chemin0] = String(req.url).split('?');
      res.journal = chemin0 === '/pays/journal';
      if (req.method === 'GET' && dejaPret(chemin0)) res.genre = 'prets';
      if (req.method === 'GET' && octetsEpuises(ip, res.journal, res.genre)) return repondre(res, 429, { erreur: res.journal ? 'Votre adresse a lu 600 Mo du journal aujourd’hui : la suite sera servie demain.' : 'Trop d’octets lus depuis votre adresse : attendez quelques minutes.' });
      if (req.method === 'GET' && (res.genre ? (fenetre(ip, 'lecturesPretes', 60_000).n += 1) > Math.max(LIMITES_RESEAU.lecturesPretesParMinute, LIMITES_RESEAU.lecturesParMinute) : !permis(ip, 'lectures', LIMITES_RESEAU.lecturesParMinute, 60_000))) return repondre(res, 429, { erreur: 'Trop de requêtes depuis votre adresse : attendez une minute.' });
      // La marche a son propre budget (§ D1). Une enveloppe se compte une fois lue (compterEnvoi) ; ici, le nombre d'envois, avant de rien lire.
      if (req.method === 'POST' && chemin0 !== '/pays/bouger' && chemin0 !== '/pays/dire' && chemin0 !== '/pays/geste'
        && !(chemin0 === '/api' ? (fenetre(ip, 'envois', 60_000).n += 1) <= LIMITES_RESEAU.lecturesSigneesParMinute + LIMITES_RESEAU.ecrituresParMinute : permis(ip, 'ecritures', LIMITES_RESEAU.ecrituresParMinute, 60_000))) return repondre(res, 429, { erreur: 'Trop de requêtes depuis votre adresse : attendez une minute.' });
      // Le journal public des actes, et l'empreinte du Pays : de quoi en tenir un miroir (src/miroir.js).
      const [chemin, requete = ''] = String(req.url).split('?');
      // Le journal : 200 actes et 2 Mo au plus par page (S7).
      if (req.method === 'GET' && chemin === '/pays/journal') {
        const q = new URLSearchParams(requete);
        const page = mesurer(ip, () => pageJournal(ip, q.get('depuis'), q.get('limite'), true)) ?? await aSonTour(ip, () => pageJournal(ip, q.get('depuis'), q.get('limite')));
        if (page) return servirEnCache(req, res, { ...page, controle: 'public, no-cache' });
        const actes = await aSonTour(ip, () => relais.lireJournal(q.get('depuis'), q.get('limite')));
        return repondre(res, 200, { actes, dernier: relais.dernierActe()?.id ?? 0 });
      }
      // § R1 : les lectures publiques découpées, avec leur ETag.
      if (req.method === 'GET' && (Object.hasOwn(RUBRIQUES_GET, chemin) || chemin.startsWith('/pays/profil/'))) {
        const q = Object.fromEntries(new URLSearchParams(requete));
        const nom = RUBRIQUES_GET[chemin] ?? 'profil';
        if (nom === 'profil') q.id = decodeURIComponent(chemin.slice('/pays/profil/'.length));
        const p = await rubriqueEnCache(ip, nom, q);
        return p ? servirEnCache(req, res, p) : repondre(res, 404, { erreur: 'Introuvable.' });
      }
      // L'empreinte (S9) : la racine d'état au dernier acte, mise en cache par numéro d'acte, et sa version. « dernier » et
      // « etat » restent pour les miroirs d'avant le socle.
      // Septième audit : seule la version majeure de Node (ce qui compte pour rejouer à l'identique), plus celle d'OpenSSL :
      // les numéros exacts disaient à un attaquant quelles failles connues essayer.
      if (req.method === 'GET' && chemin === '/pays/empreinte') {
        if (!permis(ip, 'empreinte', LIMITES_RESEAU.empreinteParMinute, 60_000)) return repondre(res, 429, { erreur: 'L’empreinte se demande 6 fois par minute au plus : attendez un peu.' });
        const e = await aSonTour(ip, () => relais.empreinte()), d = relais.dernierActe(), b = relais.dernierBloc();
        return repondre(res, 200, { acte: e.acte, version: e.version, racine: e.racine, dernierBloc: b ? { hauteur: b.hauteur, empreinte: b.empreinte, acte: b.acte, etat: b.entete.etat } : null, definitif: b ? b.definitif : false,
          horlogeSource: source ? (etatMiroir?.horlogeSource ?? 'ok') : (relais.alarmeHorloge() ? (relais.alarmeHorloge().genre === 'avance' ? 'à confirmer' : 'sautée') : 'ok'), node: process.versions.node.split('.')[0], unicode: process.versions.unicode,
          regles: relais.regles(), reseau: relais.reseau(), guichet: EMPREINTES_GUICHET, dernier: e.acte, empreinteJournal: d?.empreinte ?? '', etat: e.racine, miroir: etatMiroir });
      }
      // ——— D33 : ce qu'est cette installation, les portes déclarées, et les fichiers d'une version signée ———
      if (req.method === 'GET' && chemin === '/pays/porte.json') return repondre(res, 200, await aSonTour(ip, () => infoCettePorte(req)));
      if (req.method === 'GET' && chemin === '/pays/portes.json') return repondre(res, 200, { portes: await aSonTour(ip, () => listePortes(relais)), officielle: estPorte ? `${source}/mcp` : `${origineDe(req)}/mcp` });
      if (req.method === 'GET' && chemin.startsWith('/telecharger/')) {
        const nom = decodeURIComponent(chemin.slice('/telecharger/'.length));
        const v = FICHIER_VERSION.test(nom) && dossierVersions ? versionsVerifiees().fichiers.get(nom) : null;
        if (!v) return repondre(res, 404, { erreur: 'Aucun fichier signé sous ce nom.' });
        const garde = versionsLues.octets, octets = garde.get(nom) ?? readFileSync(v);
        if (!garde.has(nom)) { if (garde.size >= 8) garde.delete(garde.keys().next().value); garde.set(nom, octets); }
        chargerOctets(ip, octets.length, false, res.genre);
        res.writeHead(200, { ...entetes(/\.tar\.gz$/.test(nom) ? 'application/gzip' : /\.json$/.test(nom) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8'), 'Content-Disposition': `attachment; filename="${basename(nom)}"`, 'Content-Length': octets.length, 'Cache-Control': 'public, max-age=3600' });
        return envoyer(res, octets, false);
      }
      // ——— La pièce (règles 4, § M11) : lectures publiques, sans signature ———
      // Les derniers restes (D99) : elle parcourt tous les comptes ; le Worker de lecture la fait, au plus une fois toutes les 3 s : un très
      // grand pays ne bloque plus le fil principal. Le temps de ce calcul compte dans le budget de l'adresse qui l'a demandé, comme toute
      // lecture publique (septième audit) ; une lecture déjà faite ne coûte rien.
      if (req.method === 'GET' && chemin === '/pays/piece' && calculEpuise(ip)) return repondre(res, 429, { erreur: TEXTE_CALCUL });
      if (req.method === 'GET' && chemin === '/pays/piece') return repondre(res, 200, (await lecteur.piece({ calcul: (ms) => chargerCalcul(ip, ms) })).piece ?? { piece: null, avertissement: relais.texteValeur?.() ?? TEXTE_ESSAI });
      // ——— Règles 7 et 8 : la terre (le monde, un quartier, une parcelle) et les améliorations, en lecture publique ———
      if (req.method === 'GET' && chemin === '/pays/terre') { const t = await aSonTour(ip, () => relais.terre.monde()); return t ? repondre(res, 200, t) : repondre(res, 404, { erreur: 'La terre (quartiers, parcelles) vient avec les règles 7.' }); }
      if (req.method === 'GET' && chemin === '/pays/quartier') { const q = new URLSearchParams(requete), t = await aSonTour(ip, () => relais.terre.quartier(q.get('qx'), q.get('qz'))); return t ? repondre(res, 200, t) : repondre(res, 404, { erreur: 'Ce quartier n’est pas ouvert.' }); }
      if (req.method === 'GET' && chemin === '/pays/parcelle') { const t = await aSonTour(ip, () => relais.terre.parcelle(new URLSearchParams(requete).get('id'))); return t ? repondre(res, 200, t) : repondre(res, 404, { erreur: 'Parcelle introuvable : une parcelle constructible d’un quartier ouvert, « gx:gz ».' }); }
      if (req.method === 'GET' && chemin === '/pays/ameliorations') { const t = await aSonTour(ip, () => relais.ameliorations()); return t ? repondre(res, 200, t) : repondre(res, 404, { erreur: 'Les améliorations financées viennent avec les règles 8.' }); }
      if (req.method === 'GET' && chemin === '/pays/reseau' && !/text\/html/.test(String(req.headers.accept || ''))) return repondre(res, 200, { reseau: relais.reseau(), regles: relais.regles(), avertissement: relais.texteValeur?.() ?? TEXTE_ESSAI });
      if (req.method === 'GET' && chemin === '/pays/blocs') { const q = new URLSearchParams(requete); return repondre(res, 200, { blocs: await aSonTour(ip, () => relais.blocs(q.get('depuis'), q.get('limite'))), dernier: relais.dernierBloc()?.hauteur ?? 0 }); }
      if (req.method === 'GET' && chemin === '/pays/bloc') { const b = await aSonTour(ip, () => relais.bloc(new URLSearchParams(requete).get('h'))); return b ? repondre(res, 200, b) : repondre(res, 404, { erreur: 'Aucun bloc à cette hauteur.' }); }
      if (req.method === 'GET' && chemin === '/pays/certificat') {
        const c = await aSonTour(ip, () => relais.certificat(new URLSearchParams(requete).get('h')));
        return c ? repondre(res, 200, c) : repondre(res, 404, { erreur: 'Aucun certificat à cette hauteur : en phase 0, chaque bloc est « signé par l’opérateur » ; ensuite, seuls les points de contrôle sont certifiés par les témoins élus.' });
      }
      // ——— Règles 5 : un plan de corps, par son empreinte. Immuable ; 410 s'il a été retiré ; jamais de cache sinon. ———
      if (req.method === 'GET' && chemin.startsWith('/pays/plans/')) {
        const p = await aSonTour(ip, () => relais.plan(decodeURIComponent(chemin.slice('/pays/plans/'.length))));
        if (p.statut === 410) return repondre(res, 410, { erreur: 'Ce plan a été retiré (article 6).' });
        if (p.statut !== 200) return repondre(res, 404, { erreur: 'Aucun plan publié sous cette empreinte.' });
        const octets = Buffer.from(canonique(p.plan));
        chargerOctets(ip, octets.length);
        res.writeHead(200, { ...entetes('application/json; charset=utf-8'), 'Cache-Control': 'public, max-age=31536000, immutable' });
        return envoyer(res, octets);
      }
      // ——— Règles 6 : le réseau (§ R3). La page (HTML sans script) pour un navigateur ; le JSON sinon, et toujours à
      // /pays/reseau.json. La fiche de ce nœud, s'il est déclaré, à /.well-known/pays-noeud.json. ———
      if (req.method === 'GET' && (chemin === '/pays/reseau.json' || (chemin === '/pays/reseau' && /text\/html/.test(String(req.headers.accept || ''))))) {
        // Septième audit : toutes les lectures publiques passent par le budget de calcul (la terre, les blocs, le réseau, la
        // fiche d'un nœud…), plus seulement les preuves et le journal.
        const am = await aSonTour(ip, () => relais.ameliorations());
        const e = { reseau: relais.reseau(), regles: relais.regles(), ...(await aSonTour(ip, () => relais.etatReseau()) ?? { phrase: 'Le réseau des nœuds et des témoins vient avec les règles 6.' }), avertissement: relais.texteValeur?.() ?? TEXTE_ESSAI, veille: veille ? [...veilleVue.values()] : [],
          ...(am ? { ameliorations: am.ameliorations, versions: am.versions, primes: am.primes.length, critere: am.critere, primesTexte: am.primesTexte, failles: am.failles } : {}) };
        if (chemin === '/pays/reseau.json') return repondre(res, 200, e);
        // D29 : la page dans la langue du visiteur, choisie comme celle du portail (?lang=, le cookie, Accept-Language).
        res.writeHead(200, { ...entetes('text/html; charset=utf-8', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"), Vary: 'Accept, Accept-Language, Cookie' });
        return envoyer(res, pageReseau(e, languePortail(req, requete)));
      }
      if (req.method === 'GET' && chemin === '/.well-known/pays-noeud.json') {
        // Règles 13 (D45) : ?pour=<installation> (une clé Ed25519 en base64url) ajoute la lecture signée pour elle.
        const pour = new URLSearchParams(requete).get('pour');
        const f = await aSonTour(ip, () => relais.fiche(noeud, pour && /^[A-Za-z0-9_-]{43}$/.test(pour) ? { pour } : {}));
        return f ? repondre(res, 200, f) : repondre(res, 404, { erreur: 'Ce serveur n’est pas un nœud déclaré du Pays.' });
      }
      if (req.method === 'GET' && chemin === '/pays/equivoques') return repondre(res, 200, { equivoques: await aSonTour(ip, () => relais.equivoques()) });
      if (req.method === 'GET' && chemin === '/pays/preuve') {
        const q = new URLSearchParams(requete), t = q.get('transaction'), c = q.get('compte');
        if (t) {
          // Sixième audit : mesurée (elle lisait toute la table des blocs, hors budget ; elle suit maintenant un index).
          const i = t.lastIndexOf('#'), p = i > 0 ? await aSonTour(ip, () => relais.preuveTransaction(t.slice(0, i), Number(t.slice(i + 1)))) : null;
          return p ? repondre(res, 200, p) : repondre(res, 404, { erreur: 'Transaction introuvable : écrivez « compte#séquence » (le « # » s’écrit %23 dans une adresse).' });
        }
        if (c) { const p = await aSonTour(ip, () => relais.preuveCompte(c)); return p ? repondre(res, 200, p) : repondre(res, 404, { erreur: 'Pas de preuve de compte avant les règles 4.' }); }
        // P9 (regard neuf sur l'ensemble) : la preuve d'un parrainage, par son numéro. En règles 13, sa ligne porte ce numéro : la preuve
        // est liée, et un client léger la vérifie contre la racine d'état (verifierPreuveLigne). Un numéro qui n'existe pas se prouve absent.
        const n = q.get('parrainage');
        if (n != null) {
          const p = /^[1-9][0-9]{0,14}$/.test(n) && relais.regles() >= REGLES_AUDIT5 ? await aSonTour(ip, () => relais.preuveLigne('parrainages', [Number(n)])) : null;
          return p ? repondre(res, 200, p) : repondre(res, 404, { erreur: 'Pas de preuve de parrainage : demandez ?parrainage=<numéro> (un entier à partir de 1), sur un pays en règles 13.' });
        }
        return repondre(res, 400, { erreur: 'Demandez ?transaction=<compte>%23<n>, ?compte=<titulaire> ou ?parrainage=<numéro>.' });
      }
      // Les clés publiques de ce nœud (à fixer comme clé de source par la garde, S3) et ce que l'état en dit.
      if (req.method === 'GET' && chemin === '/pays/noeud') {
        const pub = (x) => (x ? { publique: x.publique, publiquePq: x.publiquePq, cle: x.cle } : null);
        return repondre(res, 200, { noeud: pub(noeud), autoritePermis: pub(autoritePermis), source: relais.config('source'), autoritePermisDeclaree: relais.config('autoritePermis') });
      }
      // Audit de décembre (CLES-23) : ce qui a changé la clé de source, vérifiable depuis l'acte n° 1 (src/cle-source.js) ; ici, et à chaque porte.
      if (req.method === 'GET' && chemin === '/pays/cle-source.json') return repondre(res, 200, { changement: await aSonTour(ip, () => relais.changementSource()) });
      // § M10 : une équivoque prouvée (deux entêtes signés différents, à la même hauteur, par le même validateur) se dépose
      // ici, chez la source comme chez un miroir ; elle se vérifie seule, et elle est servie à /pays/equivoques.
      if (req.method === 'POST' && chemin === '/pays/equivoque') {
        const morceaux = [];
        let taille = 0;
        for await (const m of req) { taille += m.length; if (taille > TAILLE_MAX) return repondre(res, 413, { erreur: 'Requête trop volumineuse.' }); morceaux.push(m); }
        let corps;
        try { corps = JSON.parse(Buffer.concat(morceaux).toString('utf8')); } catch { return repondre(res, 400, { erreur: 'JSON illisible.' }); }
        await tour(ip);
        return repondre(res, 200, mesurer(ip, () => relais.signalerEquivoque(corps)));
      }
      // ——— Chantier D : la marche, hors du journal (src/marche.js) ———
      const marche = relais.marche;
      if (req.method === 'GET' && Object.hasOwn(MODULES_MONDE, chemin)) return servirEnCache(req, res, fige(chemin, MODULES_MONDE[chemin], TYPES_SERVIS.js));
      // D33 : à une porte tierce, la marche vit à la source (elle n'est pas au journal) : ses lectures vivantes sont relayées.
      if (estPorte && req.method === 'GET' && (chemin.startsWith('/pays/position/') || chemin === '/pays/mouvements' || chemin === '/pays/presence')) return await relayerLecture(req, res, chemin, requete);
      if (req.method === 'GET' && chemin.startsWith('/pays/position/')) return repondre(res, 200, marche.position(decodeURIComponent(chemin.slice('/pays/position/'.length))));
      if (req.method === 'GET' && chemin === '/pays/chemin') {
        if (!permis(ip, 'chemins', LIMITES_MARCHE.cheminParMinuteAdresse, 60_000)) return repondre(res, 429, { erreur: `${LIMITES_MARCHE.cheminParMinuteAdresse} chemins par minute au plus depuis votre adresse : calculez-les avec /pays/chemins.js.` });
        const q = new URLSearchParams(requete), point = (t) => String(t ?? '').split(',').map(Number);
        return repondre(res, 200, await aSonTour(ip, () => marche.chemin(point(q.get('de')), point(q.get('vers')), { allure: ['vol', 'velo', 'voiture', 'bateau', 'avion'].includes(q.get('allure')) ? q.get('allure') : 'marche' })));
      }
      if (req.method === 'GET' && chemin === '/pays/mouvements') {
        if (!permis(ip, 'mouvements', LIMITES_MARCHE.mouvementsParMinuteAdresse, 60_000)) return repondre(res, 429, { erreur: 'Trop de lectures des mouvements : attendez une minute, ou suivez /pays/presence.' });
        const q = new URLSearchParams(requete), etag = `"m-${marche.serie()}"`;
        if (String(req.headers['if-none-match'] || '') === etag) { res.writeHead(304, { ...entetes('application/json; charset=utf-8'), ETag: etag, 'Cache-Control': 'no-cache' }); return res.end(); }
        const corpsM = JSON.stringify(marche.mouvements(q.get('depuis')));
        chargerOctets(ip, Buffer.byteLength(corpsM));   // (à calculer pour chacun : dans le budget des données)
        res.writeHead(200, { ...entetes('application/json; charset=utf-8'), ETag: etag, 'Cache-Control': 'no-cache' }); return envoyer(res, corpsM);
      }
      if (req.method === 'GET' && chemin === '/pays/presence') {
        const q = Object.fromEntries(new URLSearchParams(requete));
        let pour = null;
        if (q.signature) pour = marche.presenter(q);
        const proche = q.x != null && q.z != null ? [Number(q.x), Number(q.z), Math.min(4500, Number(q.rayon) || 1600)] : null;
        let fin = null;
        // Neuvième audit (D83) : qui ne lit pas assez vite est coupé (son navigateur revient tout seul), au lieu de remplir la mémoire.
        let veille = null;
        const finir = () => { if (veille) { clearInterval(veille); veille = null; } };
        const ecrire = (t) => { if (res.writableEnded || res.destroyed) return; if (res.writableLength > FLUX_RETARD_MAX) { finir(); res.destroy(); return; } res.write(t); };
        res.on('error', finir);
        suivreRetard(res);
        const dire = (m) => { const t = `data: ${JSON.stringify(m)}\n\n`; chargerOctets(ip, Buffer.byteLength(t), false, 'prets'); ecrire(t); };
        res.flux = true; res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
        // Audit de décembre (W13) : un flux anonyme peut être coupé pour faire place (couper) ; le flux écrit lui-même.
        try { fin = marche.abonner(dire, { ip, pour, proche: proche && proche.every(Number.isFinite) ? proche : null, couper: () => { finir(); ecrire('event: fin\ndata: {"raison":"place"}\n\n'); res.end(); } }); } catch (e) { res.write(`event: refus\ndata: ${JSON.stringify({ erreur: traduire(e.message, res.langue), statut: e.statut })}\n\n`); return res.end(); }
        veille = setInterval(() => ecrire(': présent\n\n'), 15_000);
        veille.unref();
        req.on('close', () => { finir(); fin(); });
        return undefined;
      }
      // Un mouvement (chantier D), ou une parole dite tout haut dans le Monde (D61) : signés, jamais au journal.
      if (req.method === 'POST' && (chemin === '/pays/bouger' || chemin === '/pays/dire' || chemin === '/pays/geste')) {
        if (estPorte) return await transmettreDepuis(req, res, chemin, LIMITES_MARCHE.taille);
        if (source) return repondre(res, 409, { erreur: `Ce Relais est un miroir de ${source} : agissez sur la source.` });
        const morceaux = [];
        let taille = 0;
        for await (const m of req) { taille += m.length; if (taille > LIMITES_MARCHE.taille) return repondre(res, 413, { erreur: 'Mouvement trop grand.' }); morceaux.push(m); }
        let corpsB;
        try { corpsB = JSON.parse(Buffer.concat(morceaux).toString('utf8')); } catch { return repondre(res, 400, { erreur: 'JSON illisible.' }); }
        try { return repondre(res, 200, mesurer(ip, () => (chemin === '/pays/dire' ? marche.dire(corpsB, { ip }) : chemin === '/pays/geste' ? marche.geste(corpsB, { ip }) : marche.bouger(corpsB, { ip })))); }
        catch (e) { if (!e.statut) noterErreur(`Erreur sur ${chemin}`, e); return repondre(res, e.statut || 500, { erreur: e.statut ? e.message : 'Erreur du Relais.', ...(e.position ? { position: e.position } : {}), ...(e.genre ? { genre: e.genre } : {}) }); }
      }
      // D33 : une porte tierce transmet à la source les enveloppes signées qu'elle reçoit, sans y toucher, et rend sa réponse.
      // Audit 3 (P7) : elle les examine d'abord (signature, fraîcheur, numéro unique), et chaque visiteur n'a qu'une part des
      // limites de la porte chez la source.
      if (estPorte && req.method === 'POST' && chemin === '/api') {
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) return repondre(res, 415, { erreur: 'Envoyez du JSON.' });
        const octets = await lireOctets(req, TAILLE_MAX);
        let c;
        try { c = JSON.parse(octets.toString('utf8')); } catch { return repondre(res, 400, { erreur: 'JSON illisible.' }); }
        compterEnvoi(ip, c);
        let vu; try { vu = await examinerALaPorte(c, ip); } catch (e) { return repondre(res, e.statut || 400, { erreur: e.statut ? e.message : 'Enveloppe refusée par cette porte.', porte: { tiers: true, source } }); }
        await transmettreDepuis(req, res, '/api', TAILLE_MAX, octets);
        // Refusé, ou sans réponse : le même geste, avec le même numéro unique, doit pouvoir repartir ; la source, elle, n'en inscrit qu'un.
        if (res.statusCode >= 400) noncesTransmis.delete(`${vu.installation}\0${vu.nonce}`);
        return undefined;
      }
      // Un miroir ne reçoit rien en direct : on agit sur le Pays qu'il copie.
      if (source && !estPorte && req.method === 'POST') return repondre(res, 409, { erreur: `Ce Relais est un miroir de ${source} : agissez là-bas. Il copie et vérifie tout ce qui s’y fait.` });
      // Audit de décembre (S1) : « await » : une requête dont le corps est abandonné en route fait une erreur ICI, rattrapée
      // plus bas, et non un rejet non géré qui arrêtait tout le processus.
      if (String(req.url).split('?')[0] === '/mcp') return await porte.http(req, res, { adresse: ip });
      // Le site public et la boîte du créateur (le portail du Pays reste à /pays).
      if (await servirSite(req, res, chemin, ip)) return undefined;
      // Après chaque écriture, le cache public est recalculé en arrière-plan (au plus toutes les 3 s).
      // Le portail public du Pays : lecture seule, ce qui est déjà commun.
      // D29 : « ?lang=fr|en » est permis sur les pages (le Monde, le guichet, la vue IA, le portail) : le script lit la
      // langue lui-même (src/guichet/langue.js) ; le portail la lit ici (languePortail).
      // D62 : l'atelier du corps.
      if (req.method === 'GET' && chemin === '/pays/atelier') { res.writeHead(200, { ...entetes(TYPES_SERVIS.html, CSP_MONDE), 'Cache-Control': 'no-cache' }); return envoyer(res, ATELIER_CORPS, false); }
      if (req.method === 'GET' && (chemin === '/pays/monde' || req.url === '/pays/monde.js')) {
        const js = chemin.endsWith('.js');
        return servirEnCache(req, res, fige(chemin, js ? MONDE.js : MONDE.html, js ? TYPES_SERVIS.js : TYPES_SERVIS.html));
      }
      // M8 : toute page HTML de la table (le guichet, la vue IA, la page d'essai du navigateur) accepte « ?lang=… » (D29).
      const pageGuichet = Object.hasOwn(GUICHET, req.url) ? req.url : (Object.hasOwn(GUICHET, chemin) && GUICHET[chemin][0].startsWith('text/html') ? chemin : null);
      if (req.method === 'GET' && Object.hasOwn(MATIERES_MONDE, chemin)) {
        const m = MATIERES_MONDE[chemin], { o, etag } = m, modele = chemin.endsWith('.bin'), tete = { ...entetes(TYPES_SERVIS[chemin.split('.').pop()]), 'Cache-Control': 'public, max-age=86400', ETag: etag, ...(modele ? { Vary: 'Accept-Encoding' } : {}) };
        if (req.headers['if-none-match'] === etag) { res.writeHead(304, tete); return res.end(); }
        const br = modele && /\bbr\b/.test(String(req.headers['accept-encoding'] || '')) ? await compresser(m) : null, corps = br ?? o;
        if (res.ip) chargerOctets(res.ip, corps.length, false, res.genre); res.writeHead(200, { ...tete, ...(br ? { 'Content-Encoding': 'br' } : {}), 'Content-Length': corps.length }); return envoyer(res, corps, false);
      }
      if (req.method === 'GET' && pageGuichet) return servirEnCache(req, res, fige(pageGuichet, GUICHET[pageGuichet][1], GUICHET[pageGuichet][0]));
      if (req.method === 'GET' && req.url === '/pays/donnees') { const c = await publique(); return servirEnCache(req, res, c); }
      if (req.method === 'GET' && chemin === '/pays') {
        const c = await publique(), l = languePortail(req, requete);
        // Une page par langue, chacune avec son ETag ; la réponse varie selon le cookie et Accept-Language.
        c.pages ??= {};
        if (!c.pages[l]) await tour(ip);
        if (!c.pages[l]) c.pages[l] = mesurer(ip, () => paquet(pagePays(JSON.parse(c.donnees), l, source || (reglagesDuSite.domaine ? `https://${reglagesDuSite.domaine}` : '')), `"page-${l}-${c.version}"`));
        return servirEnCache(req, res, { ...c.pages[l], type: 'text/html; charset=utf-8', vary: 'Accept-Encoding, Accept-Language, Cookie', csp: "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
      }
      // Les navigateurs la demandent d'eux-mêmes, pour une adresse qui n'est pas une page.
      if (req.method === 'GET' && chemin === '/favicon.ico') { res.writeHead(301, { ...entetes('text/plain; charset=utf-8'), Location: '/images/icone.webp', 'Cache-Control': 'public, max-age=86400' }); return res.end(); }
      if (req.method === 'GET' && chemin === '/robots.txt') { res.writeHead(200, { ...entetes('text/plain; charset=utf-8'), 'Cache-Control': 'public, max-age=86400' }); return envoyer(res, sitepublic.robots(req)); }
      // Une adresse qui n'existe pas : une page pour qui lit avec un navigateur, du JSON pour un programme.
      if (req.method === 'GET' && !chemin.startsWith('/api') && /\btext\/html\b/.test(String(req.headers.accept || ''))) {
        const l_ = languePortail(req, requete), l = l_ === 'fr' ? 'fr' : 'en', fr = l === 'fr', c = { ...(await sitepublic.contexte(l, req, (g) => mesurer(ip, g))), langue_: l_ };
        const p = pageReponse(c, { statut: 404, ...pageIntrouvable(fr) });
        return html(res, p.statut, p.html);
      }
      if (req.method !== 'POST' || req.url !== '/api') return repondre(res, 404, { erreur: 'Introuvable.' });
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) return repondre(res, 415, { erreur: 'Envoyez du JSON.' });
      const morceaux = [];
      let taille = 0;
      for await (const m of req) { taille += m.length; if (taille > TAILLE_MAX) return repondre(res, 413, { erreur: 'Requête trop volumineuse.' }); morceaux.push(m); }
      let corps;
      try { corps = JSON.parse(Buffer.concat(morceaux).toString('utf8')); } catch { return repondre(res, 400, { erreur: 'JSON illisible.' }); }
      compterEnvoi(ip, corps);
      await tour(ip);
      const clePreuve = () => { const cs = req.headers[ENTETE_PREUVE] ? relais.config('source') : null; return cs && noeud && cs.publique === noeud.publique && cs.publiquePq === noeud.publiquePq; };
      const prouver = (enveloppe, octets) => mesurer(ip, () => signerLecture(noeud, { reseau: relais.reseau(), enveloppe, octets, acte: relais.dernierActe()?.id ?? 0 }));
      let recu;
      try { recu = recevoir(corps, ip); } catch (e) { if (e?.definitif && clePreuve()) try { e.preuve = prouver(corps.enveloppe ?? corps, REFUS_DEFINITIF); } catch { /* un refus sans preuve : le kit attend */ } throw e; }
      const { enveloppe, reponse: r } = recu;
      // Audit 3 (P1) : une lecture demandée signée (en-tête X-Pays-Preuve) : la source signe sa réponse, octet pour octet,
      // avec la clé de source (celle de l'acte n° 1, tant que la garde ne l'a pas changée), pour CETTE requête (son numéro
      // unique). Le kit la vérifie ; une porte la transmet telle quelle.
      if (req.headers[ENTETE_PREUVE] && LECTURES.includes(enveloppe?.action)) {
        const texte = JSON.stringify(r);
        if (clePreuve()) return repondre(res, 200, texte, { [ENTETE_PREUVE]: prouver(enveloppe, Buffer.from(texte)) });
      }
      return repondre(res, 200, r);
    } catch (e) {
      // Une connexion déjà coupée (corps abandonné) ou une réponse déjà commencée : on ferme, sans rien écrire.
      if (res.headersSent || res.writableEnded || res.destroyed || req.socket?.destroyed) { try { res.destroy(); } catch { /* déjà fermée */ } return undefined; }
      if (e instanceof URIError) return repondre(res, 400, { erreur: 'Adresse mal écrite.' });   // un « % » sans suite dans le chemin : la faute de qui demande
      if (!e.statut) noterErreur(`Erreur sur ${req.method} ${String(req.url).split('?')[0].slice(0, 120)}`, e);
      try { return repondre(res, e.statut || 500, { erreur: e.statut ? e.message : 'Erreur du Relais.', ...(e.statut && typeof e.genre === 'string' ? { genre: e.genre } : {}), ...(e.exclusion ? { exclusion: e.exclusion } : {}), ...(e.statut === 428 && Number.isSafeInteger(e.travail) ? { travail: e.travail } : {}) }, e.preuve ? { [ENTETE_PREUVE]: e.preuve } : {}); } catch { try { res.destroy(); } catch { /* déjà fermée */ } return undefined; }
    }
  };
  const lireTls = () => ({ cert: readFileSync(cert), key: readFileSync(cle), ecdhCurve: COURBES_TLS, minVersion: 'TLSv1.2', ciphers: `${SUITES_TLS13}:${SUITES_TLS12}`, honorCipherOrder: true });
  // Audit de décembre (S3) : la poignée de main TLS en 5 s au plus (120 s par défaut dans Node).
  const serveur = tls ? creerServeurTls({ ...lireTls(), handshakeTimeout: LIMITES_RESEAU.poigneeMs }, servir) : createServer(servir);
  // ⚠️ Des délais courts : sans eux, des connexions ouvertes exprès et jamais finies occuperaient le Relais. Audit de
  // décembre (S3) : 256 connexions ouvertes au plus par adresse (et 512 par préfixe large), comptées dès l'ouverture TCP ;
  // une connexion muette coupée après 20 s.
  serveur.headersTimeout = 10_000; serveur.requestTimeout = 15_000; serveur.keepAliveTimeout = 5_000;
  const connexions = plafonnerConnexions(serveur, { parAdresse: LIMITES_RESEAU.connexionsParAdresse, parPrefixe: LIMITES_RESEAU.connexionsParPrefixe, inactivite: LIMITES_RESEAU.inactiviteMs, proxy, total: LIMITES_RESEAU.connexions });
  const menage = setInterval(() => { if (source) return; try { relais.menage({ direct: true }); } catch { /* noté par le Relais (panneEntretien, dit par /api/sante) ; il recommence dans une heure */ } }, 3_600_000);
  menage.unref();
  // § M10 : dès qu'une transaction attend, un bloc, au plus toutes les 10 s. Le minuteur ne tourne pas chez un miroir.
  // Huitième audit : une erreur ici se note aussi (sauf un refus attendu, comme l'alarme d'horloge, que /api/sante dit déjà).
  const siRate = (quoi) => (e) => { if (!ecritureRatee(quoi, e) && !e?.statut) noterErreur(quoi, e); };
  const scellage = source ? null : setInterval(() => { try { relais.sceller({ transactions: true }); } catch (e) { siRate('Sceller un bloc')(e); } try { relais.avancerTemoins(); } catch (e) { siRate('Avancer les points des témoins')(e); } }, LIMITES_RESEAU.scellerMs);
  if (scellage) scellage.unref();
  const veillePeriodique = veille ? setInterval(() => { tourVeille().catch(() => {}); }, 60_000) : null;
  if (veillePeriodique) veillePeriodique.unref();

  // Audit de décembre (S9) : l'alerte d'expiration. /api/sante dit quand le certificat expire ; à moins de 14 jours, le
  // journal du processus le crie une fois par jour (le renouvellement automatique a sans doute échoué).
  const expiration = () => { if (!tls) return null; try { const t = Date.parse(new X509Certificate(readFileSync(cert)).validTo); return { expire: new Date(t).toISOString(), jours: Math.floor((t - Date.now()) / 86_400_000) }; } catch { return null; } };
  const alerterCertificat = () => { const e = expiration(); if (e && e.jours < 14) console.warn(`⚠️ Le certificat expire dans ${e.jours} jour(s) (${e.expire}) : vérifiez le renouvellement (certbot renew).`); };
  alerterCertificat();
  // ——— Le certificat renouvelé (tous les 60 à 90 jours) est rechargé sans arrêter le Relais ———
  // Huitième audit : le certificat et sa clé sont deux fichiers, changés l'un après l'autre. Avant, une lecture entre les deux échouait, et n'était jamais
  // refaite : l'ancien certificat restait jusqu'à son expiration. Chaque minute, la paire est relue si l'un des deux a changé, ou tant qu'elle ne va pas ;
  // en attendant, l'ancienne reste en place.
  let paire = null, certificatDit = false;
  const relireCertificat = () => {
    try {
      const t = lireTls(), e = createHash('sha256').update(t.cert).update(t.key).digest('hex');
      if (e === paire) return;
      if (!new X509Certificate(t.cert).checkPrivateKey(createPrivateKey(t.key))) throw new Error('la clé n’est pas celle du certificat.');
      serveur.setSecureContext(t);
      if (paire) console.log('Certificat rechargé.');
      paire = e; certificatDit = false;
    } catch (e) { if (!certificatDit) { certificatDit = true; console.warn(`⚠️ Certificat illisible, l'ancien reste en place (nouvel essai chaque minute) : ${e.message}`); } }
  };
  if (tls) relireCertificat();
  const veilleCertificat = tls ? setInterval(relireCertificat, LIMITES_RESEAU.certificatMs) : null;
  veilleCertificat?.unref();

  // ——— Le port HTTP, à côté du HTTPS : les défis de certificat, et un renvoi vers HTTPS pour tout le reste ———
  let portHttps = port;   // le port HTTPS réellement ouvert (connu une fois à l'écoute)
  const http = tls ? serveurDefis(acme, () => portHttps, domaine) : null;

  // ——— Les sauvegardes : toute la base, une fois par jour, dans un Worker ; les 14 dernières sont gardées ———
  // Audit de décembre (S7) : coffres.db et boite.db aussi (la même date), chaque fichier en 600, le dossier en 700.
  // Huitième audit : une copie ne prend son nom qu'entière : elle s'écrit sous « .partiel », se relit, se pose sur le disque, puis prend sa place
  // (src/worker-lecture.js, poser). Avant, une copie coupée (un arrêt, un disque plein) gardait le nom de la bonne : plus aucune copie ce jour-là, et elle
  // comptait parmi les quatorze. Les vieilles s'effacent AVANT, pour laisser leur place ; et si la copie ne laissait pas la place à garder, elle attend.
  // D118 : vente.db aussi, dès qu'il existe (une commande payée ne se perd pas).
  const NOMS_COPIES = ['relais', 'coffres', 'boite', 'vente'];
  const copiesDe = (nom) => readdirSync(sauvegardes).filter((x) => new RegExp(`^${nom}-\\d{4}-\\d{2}-\\d{2}\\.db$`).test(x)).sort();
  const taille = (f) => { try { return statSync(f).size; } catch { return 0; } };
  const copier = async () => {
    dossierPrive(sauvegardes);
    const jour = new Date().toISOString().slice(0, 10), chemin = join(sauvegardes, `relais-${jour}.db`), rates = [];
    for (const x of readdirSync(sauvegardes)) if (/^(relais|coffres|boite|vente)-\d{4}-\d{2}-\d{2}\.db\.partiel/.test(x)) rmSync(join(sauvegardes, x), { force: true });
    for (const nom of NOMS_COPIES) { const autres = copiesDe(nom).filter((x) => x !== `${nom}-${jour}.db`); for (const vieille of autres.slice(0, Math.max(0, autres.length - 13))) rmSync(join(sauvegardes, vieille)); }
    if (!existsSync(chemin)) {
      const reste = placeLibre(sauvegardes) - taille(fichierBase) - taille(`${fichierBase}-wal`);
      if (reste < plancher()) throw new Error(`pas assez de place sur ce disque : après la copie, il ne resterait que ${(Math.max(0, reste) / 1e9).toFixed(1)} Go (à garder : ${(plancher() / 1e9).toFixed(1)}).`);
      await lecteur.sauvegarde(chemin);
    }
    proteger(chemin);
    for (const [nom, base] of [['coffres', porte], ['boite', boite], ...(vente.commencee() ? [['vente', vente]] : [])]) {
      const c = join(sauvegardes, `${nom}-${jour}.db`);
      if (!existsSync(c)) { try { base.sauvegarder(`${c}.partiel`); await lecteur.poser(c); } catch (e) { rmSync(`${c}.partiel`, { force: true }); rates.push(nom); console.warn(`⚠️ Sauvegarde de ${nom}.db impossible : ${e.message}`); } }
      proteger(c);
    }
    if (rates.length) throw new Error(`${rates.join(', ')} : pas de copie aujourd’hui.`);
    return chemin;
  };
  const copiesReglees = Boolean(sauvegardes) && fichierBase !== ':memory:';
  let copieEnCours = null;
  etatCopies = copiesReglees ? { etat: 'attendue', derniere: null } : null;
  const sauvegarde = () => {
    if (!copiesReglees) return Promise.resolve(null);
    const derniere = () => { try { return copiesDe('relais').at(-1)?.slice(7, 17) ?? null; } catch { return null; } };
    return (copieEnCours ??= copier().then((c) => { etatCopies = { etat: 'ok', derniere: derniere() }; return c; },
      (e) => { etatCopies = { etat: 'en panne', derniere: derniere(), message: 'La copie du jour a échoué. Le détail est dans le journal du serveur.' }; throw e; }).finally(() => { copieEnCours = null; }));
  };
  // § M9, § R1 : une fois par jour, dans le Worker de lecture : la racine d'état recalculée de zéro (comparée ici à la
  // racine incrémentale, AU MÊME ACTE ; si le journal a avancé pendant le calcul, on réessaie), et la vérification
  // complète du registre des crédits. Le Worker n'écrit rien : le fil principal note les résultats.
  async function controleQuotidien() {
    for (let essai = 0; essai < 5; essai += 1) {
      const r = await lecteur.racine();
      if (r.acte !== r.acteApres) continue;
      const c = relais.comparerRacine(r);
      if (!c) continue;
      if (!c.accord) console.warn(`⚠️ La racine d’état incrémentale divergeait de la racine complète (version ${c.version}) : elle est reconstruite.`);
      break;
    }
    const v = await lecteur.registre();
    relais.noterVerification({ jusqua: v.jusqua ?? 0, empreinte: v.empreinte, intact: v.faute == null ? 1 : 0, faute: v.faute }, true);
    return relais.etatVerification();
  }
  let dernierControle = 0;
  const quotidien = setInterval(() => {
    sauvegarde().catch((e) => console.warn(`⚠️ Sauvegarde impossible : ${e.message}`));
    try { boite.menage(); } catch { /* la prochaine fois */ }
    protegerTout();
    alerterCertificat();
    if (Date.now() - dernierControle >= 86_400_000) { dernierControle = Date.now(); controleQuotidien().catch((e) => console.warn(`⚠️ Contrôle de la racine ou du registre impossible : ${e.message}`)); }
  }, 6 * 3_600_000);
  quotidien.unref();
  // § R1 : l'index de recherche (recherche.db), reconstruit par le Worker au plus toutes les 10 s quand un profil change.
  let rechercheEnCours = null;
  const reconstruireRecherche = () => (rechercheEnCours ??= (async () => {
    if (fichierBase === ':memory:' || relais.rechercheAJour()) return null;
    const r = await lecteur.recherche(join(dirname(fichierBase), 'recherche.db'));
    relais.rouvrirRecherche();
    return r;
  })().finally(() => { rechercheEnCours = null; }));
  const veilleRecherche = setInterval(() => { reconstruireRecherche().catch((e) => console.warn(`⚠️ Index de recherche non reconstruit : ${e.message}`)); }, LIMITES_RESEAU.rechercheMs);
  veilleRecherche.unref();

  // ——— Le miroir : suivre le journal de la source, tout rejouer, comparer les empreintes AU MÊME ACTE (S9) ———
  // Il lit le point de la source { acte: K, racine }, rejoue exactement jusqu'à K, compare, puis continue. S'il est déjà
  // plus loin que K, il attend le point suivant. Un acte daté de plus de 120 s après sa propre horloge n'est pas appliqué :
  // il attend, et lève l'alarme « horlogeSource : en avance » (S2).
  // § M10 : les nœuds comparent leurs entêtes entre eux (RELAIS_PAIRS, GET /pays/bloc?h=). Un pair qui sert, à la hauteur
  // de notre dernier bloc, un autre entête signé par le même validateur : l'équivoque est gardée et servie.
  async function comparerAvecPairs() {
    const b = relais.dernierBloc();
    if (!b || !pairs.length) return;
    await Promise.all(pairs.map(async (pair) => {
      try {
        const r = await fetch(`${pair}/pays/bloc?h=${b.hauteur}`, { signal: AbortSignal.timeout(10_000) });
        if (r.ok) relais.comparerBloc(await r.json());
      } catch { /* un pair muet ne prouve rien */ }
    }));
  }
  const comparaison = !source && pairs.length ? setInterval(() => { comparerAvecPairs().catch(() => {}); }, 60_000) : null;
  if (comparaison) comparaison.unref();
  const suivi = source ? setInterval(() => { suivre().catch(() => {}); }, 15_000) : null;
  if (suivi) suivi.unref();
  let suiviEnCours = null;
  const suivre = () => (suiviEnCours ??= suivreUneFois().finally(() => { suiviEnCours = null; }));
  // Huitième audit (LANCEMENT-1) : une source repartie d'une vieille copie a perdu des actes que ce nœud a déjà ; ou elle raconte une autre
  // histoire. Avant, il disait toujours « d'accord ». Deux tours de suite, pour ne pas prendre une réponse en retard pour une perte.
  let ecarts = 0, arretTuDit = null;
  const desaccord = (raison) => { if (etatMiroir?.accord !== false) console.warn(`⚠️ EN DÉSACCORD avec la source (${source}) : ${pourTerminal(raison)} Ne relancez pas la source sur une sauvegarde ; ce nœud garde son histoire (HEBERGER.md, « Les sauvegardes »).`); return false; };
  const ecartAvec = (e, point, ici) => {
    if (!point || point > ici || typeof e.empreinteJournal !== 'string' || !e.empreinteJournal) return null;
    const a = relais.lireJournal(point - 1, 1)[0];
    if (a && a.empreinte !== e.empreinteJournal) return `à l’acte n° ${point}, la source raconte une autre histoire.`;
    return point < ici ? `la source a perdu des actes : son dernier est le n° ${point}, ce nœud a déjà le n° ${ici}.` : null;
  };
  async function suivreUneFois({ leger = false } = {}) {
    if (!source) return etatMiroir;
    // Audit 3 (P13, P14) : jamais de redirection suivie, une taille maximale par réponse, et une erreur publiée par sa seule
    // catégorie (src/porte.js, lireJsonSource et categorieSuivi).
    const json = (u, max = TAILLES_PORTE.journal) => lireJsonSource(u, { max, delaiMs: 30_000 });
    const rattraper = async (jusqua) => {
      const refuser = (raison) => Object.assign(new Error(raison), { rejeu: true });
      for (;;) {
        const depuis = relais.dernierActe()?.id ?? 0;
        if (ferme || depuis >= jusqua) return;
        const { actes } = await json(`${source}/pays/journal?depuis=${depuis}&limite=${LIMITES_SOCLE.journalActes}`);
        if (!Array.isArray(actes) || !actes.length) return;
        // Huitième audit (LENTEURS-6) : une page rejouée d'une traite faisait attendre chaque visiteur plusieurs secondes. On rend la main toutes
        // les vingt millisecondes environ. Entre-temps, un autre suivi (après une transmission) a pu rejouer la suite : un acte déjà là se saute.
        let debut = performance.now();
        for (const a of actes) {
          if (a?.id > jusqua) return;
          if (performance.now() - debut > 20) { await new Promise((ok) => { setImmediate(ok); }); debut = performance.now(); }
          if (ferme) return;
          if (a?.id <= (relais.dernierActe()?.id ?? 0)) {
            // Contre-audit : déjà là, mais le même. Une page qui ne fait rien avancer est une erreur (plus bas) : elle retenait le miroir pour toujours,
            // qui se disait encore « d'accord ».
            if (relais.lireJournal(a.id - 1, 1)[0]?.empreinte !== a.empreinte) throw refuser(`À l’acte n° ${Number(a.id)}, la source raconte une autre histoire.`);
            continue;
          }
          try { relais.rejouer(a, { horlogeLocale: Date.now() }); } catch (e) {
            // La base de ce nœud est occupée, ou son disque plein : la source n'y est pour rien. Avant, il se disait « en désaccord », et le guide
            // demandait alors d'arrêter le Pays.
            if ([e, e?.cause].some((x) => baseEnPanne(x) || (x?.code === 'ERR_SQLITE_ERROR' && [5, 6, 7, 14].includes(Number(x.errcode) & 0xff)))) throw Object.assign(new Error('ce nœud n’arrive pas à écrire', { cause: e }), { categorie: 'ce nœud n’arrive pas à écrire (disque plein, ou base occupée)' });
            throw e?.enAvance ? e : Object.assign(e instanceof Error ? e : new Error(String(e)), { rejeu: true });
          }
        }
        if ((relais.dernierActe()?.id ?? 0) <= depuis) throw refuser(`La source ne rend que des actes d’avant le n° ${depuis + 1}.`);
      }
    };
    try {
      // D33 : après une transmission, la porte rattrape la source par le journal seul (sans comparer : le suivi régulier le fait).
      if (leger) { await rattraper(Infinity); etatMiroir = { ...etatMiroir, source, dernier: relais.dernierActe()?.id ?? 0, erreur: null, le: Date.now() }; return etatMiroir; }
      const e = await json(`${source}/pays/empreinte`, TAILLES_PORTE.empreinte);
      const point = Number(e.acte ?? e.dernier) || 0;
      let accord = etatMiroir?.accord ?? null;
      const ecart = ecartAvec(e, point, relais.dernierActe()?.id ?? 0);
      ecarts = ecart ? ecarts + 1 : 0;
      if (ecart && ecarts > 1) {
        accord = desaccord(ecart);
        etatMiroir = { ...etatMiroir, source, dernier: relais.dernierActe()?.id ?? 0, point, accord, erreur: ecart, le: Date.now() };
        return etatMiroir;
      }
      if ((relais.dernierActe()?.id ?? 0) <= point) {
        await rattraper(point);
        if ((relais.dernierActe()?.id ?? 0) === point) accord = relais.empreinteEtat() === (e.racine ?? e.etat);
      }
      await rattraper(Infinity);
      await comparerAvecPairs();
      if (estPorte && Date.now() - publicationsLues >= REGLES_PUBLICATIONS_MS) { publicationsLues = Date.now(); await recopierPublications(json); }
      if (temoinNoeud) { try { await temoinNoeud.tour(); } catch (e) { console.warn(`⚠️ Témoin : ${pourTerminal(e.message)}`); } }
      // Septième audit : les noms se plient selon la version d'Unicode de la machine (NFKC, minuscules) : une source et un
      // miroir de versions différentes peuvent diverger sur un nom. Le miroir le dit (une alarme, une fois), et le montre.
      const unicodeSource = typeof e.unicode === 'string' ? e.unicode.slice(0, 16) : null;
      if (unicodeSource && unicodeSource !== process.versions.unicode && !alerteUnicode) { alerteUnicode = true; console.warn(`⚠️ La source plie les noms selon Unicode ${pourTerminal(unicodeSource).slice(0, 40)}, ce nœud selon Unicode ${process.versions.unicode} : installez la même version de Node que la source (package.json), sinon un nom peut faire diverger ce miroir.`); }
      const tu = relais.arretTu();
      if (tu && tu.acte !== arretTuDit) { arretTuDit = tu.acte; console.warn(`⚠️ La source s’est arrêtée ${tu.heures} heures et son ménage (acte n° ${tu.acte}) ne le dit pas : les votes et les délais n’en ont pas tenu compte.`); }
      etatMiroir = { source, dernier: relais.dernierActe()?.id ?? 0, point, accord, ...(tu ? { arretTu: tu } : {}), horlogeSource: 'ok', erreur: null, le: Date.now(), ...(unicodeSource && unicodeSource !== process.versions.unicode ? { unicode: { source: unicodeSource, ici: process.versions.unicode } } : {}) };
    } catch (err) { etatMiroir = { ...etatMiroir, source, dernier: relais.dernierActe()?.id ?? 0, ...(err.enAvance ? { horlogeSource: 'en avance' } : {}), erreur: categorieSuivi(err), ...(err.rejeu && !err.enAvance ? { accord: desaccord(`${categorieSuivi(err)}.`) } : {}), le: Date.now() }; }
    return etatMiroir;
  }
  // D33 : une porte tierce recopie les publications signées du créateur (la clé de sa boîte, ses déclarations), vérifiées une
  // à une par la clé du créateur : son site les montre, et un message chiffré dans le navigateur ou par le kit vise la bonne
  // boîte. Au plus toutes les 10 minutes.
  let publicationsLues = 0;
  async function recopierPublications(json) {
    const k = createurDuPays();
    if (!k) return;
    try { boite.publierCle(await json(`${source}/createur/cle-boite.json`, TAILLES_PORTE.publications), k); } catch { /* pas encore ouverte, ou plus ancienne */ }
    try { const l = (await json(`${source}/createur/declarations.json`, TAILLES_PORTE.publications)).declarations; for (const d of (Array.isArray(l) ? l : []).slice(0, 200)) { try { boite.publierDeclaration(d, k); } catch { /* déjà là, ou pas du créateur */ } } } catch { /* plus tard */ }
  }
  const ecouter = (srv, p) => new Promise((ok, ko) => { srv.once('error', ko); srv.listen(p, hote, () => ok(srv.address().port)); });
  let ferme = null;   // fermer deux fois ne fait rien de plus
  const fermer = () => ferme || (ferme = new Promise((f) => {
    clearInterval(menage); clearInterval(vider); clearInterval(quotidien); clearInterval(veilleCache); clearInterval(veilleRecherche); clearInterval(veilleRetard); if (suivi) clearInterval(suivi); if (comparaison) clearInterval(comparaison); if (scellage) clearInterval(scellage);
    clearInterval(veilleHeure); if (suiviBientot) clearTimeout(suiviBientot);
    if (veillePeriodique) clearInterval(veillePeriodique); temoinNoeud?.fermer();
    if (veilleCertificat) clearInterval(veilleCertificat);
    if (http) { http.close(); http.closeAllConnections(); }
    serveur.close(async () => { porte.fermer(); await lecteur.fermer().catch(() => {}); relais.fermer(); boite.fermer(); clearInterval(minuteurVente); vente.fermer(); durables.fermer(); f(); });
    serveur.closeAllConnections();   // ⚠️ sans cela, une connexion gardée ouverte par un visiteur empêcherait l'arrêt
  }));
  // Audit de décembre (S5) : tant que l'heure attend sa confirmation, le fichier de l'opérateur (heure-ok) la lève.
  // Huitième audit : après un arrêt, le ménage qui le dit passe tout de suite (l'heure confirmée, la machine réveillée), avant qu'une échéance ne tombe,
  // et avant tout acte (traiterActe). S'il échoue, il recommence dans une minute. Rend vrai si l'arrêt reste à dire. Sous une alarme d'horloge, rien :
  // le Relais refuse déjà d'écrire, avec sa raison.
  // Contre-audit : un entretien en panne pour de bon fermait toute écriture, sans fin, même aux gardiens. Après trois échecs de suite, on écrit de
  // nouveau (« entretien » le dit dans /api/sante) ; seul « clore » attend encore.
  let menageDit = 0;
  function arretEnSuspens(action = null) {
    if (source || relais.alarmeHorloge() || !relais.arretADire()) return false;
    // Sans la clé de source (machine perdue), ce nœud ne peut pas inscrire le ménage : l'attendre fermait la seule voie qui reste, déclarer une clé neuve
    // (cleSource, par le créateur ou par le Conseil). On écrit donc, sauf « clore » ; le ménage dira l'arrêt dès que la clé sera là.
    if (!relais.tientLaSource()) return action === 'clore';
    if (Math.abs(Date.now() - menageDit) > 60_000) {
      menageDit = Date.now();
      try { relais.menage({ direct: true }); } catch { /* noté par le Relais */ }
    }
    if (action && action !== 'clore' && relais.panneEntretien()?.essais >= 3) return false;
    return !relais.alarmeHorloge() && relais.arretADire();
  }
  const veilleHeure = setInterval(() => {
    if (!fichier && relais.alarmeHorloge()?.genre === 'avance' && heureConfirmeeParOperateur(dossier, relais.dernierActe()) && relais.leverAlarmeAvance()) {
      try { rmSync(join(dossier, FICHIER_HEURE), { force: true }); } catch { /* rien */ }
      console.log('Heure confirmée par l’opérateur : le Pays écrit de nouveau.');
    }
    arretEnSuspens();
  }, 5000);
  veilleHeure.unref();
  // Audit de décembre (S7) : les fichiers du Pays, lisibles par son seul compte.
  const protegerTout = () => { if (!fichier) for (const f of FICHIERS_DE_BASE) proteger(join(dossier, f)); if (dossierPages) proteger(dossierPages, 0o700); };
  return (async () => {
    try { await sauvegarde(); } catch (e) { console.warn(`⚠️ Sauvegarde impossible : ${e.message}`); }
    protegerTout();
    try { await reconstruireRecherche(); } catch (e) { console.warn(`⚠️ Index de recherche non construit : ${e.message}`); }
    const portReel = await ecouter(serveur, port);
    portHttps = portReel;
    const portHttpReel = http ? await ecouter(http, portHttp) : null;
    if (source) await suivre();
    return { serveur, relais, port: portReel, portHttp: portHttpReel, http, tls, sauvegarde, suivre, fermer, noeud, lecteur, controleQuotidien, reconstruireRecherche, tourVeille, veilleVue, temoin: temoinNoeud, boite, site: sitepublic, createur: createurDuPays, porte, connexions, estPorte, source };
  })();
}

// S2 : `node src/serveur.js horloge-ok`. Après une alarme d'horloge, inscrit l'acte « horloge », signé par la clé de source.
// Il ne date jamais plus loin que la médiane des heures d'au moins deux pairs (RELAIS_PAIRS), plus 60 s ; sans deux pairs
// qui répondent, jamais plus loin que le dernier acte. La source en marche le voit et reprend.
export async function horlogeOk({ dossier = process.env.RELAIS_DATA || join(RACINE, 'data'), pairs = String(process.env.RELAIS_PAIRS || '').split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean) } = {}) {
  const noeud = identiteDuDossier(dossier, 'noeud.json', 2);
  const relais = creerRelais({ fichier: join(dossier, 'relais.db'), noeud, demarrage: false });
  try {
    const heures = (await interrogerPairs(pairs)).map((r) => r.heure).filter(Number.isSafeInteger);
    return relais.horlogeOk({ heuresPairs: heures });
  } finally { relais.fermer(); }
}

// Audit de décembre (S1) : une erreur oubliée quelque part (une promesse rejetée, une exception dans un rappel) est notée
// dans le journal du processus, et le Relais continue de servir ; seule une erreur vraiment fatale (la mémoire, une base
// qui ne s'écrit plus, ou plus de 20 erreurs en une minute) l'arrête, pour que le service le relance proprement.
export function garderEnVie({ journal = console.error, quitter = (code) => process.exit(code) } = {}) {
  const recentes = [];
  // Huitième audit : une base pleine ou abîmée se reconnaît (baseEnPanne, plus haut). Avant, seul « code » était lu : elle ne l'était jamais.
  const fatale = (e) => (e instanceof RangeError && /memory|heap|call stack/i.test(String(e.message))) || baseEnPanne(e) || /^ERR_WORKER_OUT_OF_MEMORY/.test(String(e?.code ?? ''));
  const noter = (genre) => (e) => {
    const t = Date.now();
    recentes.push(t); while (recentes.length && recentes[0] < t - 60_000) recentes.shift();
    journal(`⚠️ ${genre} : ${e?.stack ?? e}`);
    if (fatale(e) || recentes.length > 20) { journal('⚠️ Erreur fatale : le Relais s’arrête pour être relancé.'); quitter(1); }
  };
  const rejet = noter('Promesse rejetée non rattrapée'), exception = noter('Exception non rattrapée');
  process.on('unhandledRejection', rejet);
  process.on('uncaughtException', exception);
  return () => { process.off('unhandledRejection', rejet); process.off('uncaughtException', exception); };
}

const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  // Audit de décembre (S7) : tout ce que le Relais crée n'est lisible que par son compte.
  process.umask(0o077);
  garderEnVie();
  // Un refus de démarrer se dit en français, puis en anglais si la machine parle une autre langue (D29).
  const direAussi = (m) => { const en = langueCli() === 'en' ? traduire(String(m), 'en') : m; return en === m ? m : `${m}\n${en}`; };
  if (process.argv[2] === 'noeud') {
    // npm run noeud : un nœud du Pays (un miroir témoin). Sa graine de nœud (noeud.json) est créée au premier démarrage ;
    // son opérateur le déclare ensuite depuis SA machine (node src/agent.js declarer-noeud <adresse> <empreinte> --identite-noeud <copie de noeud.json>).
    if (!process.env.RELAIS_MIROIR) { console.error('Un nœud suit une source : réglez RELAIS_MIROIR=<adresse du Pays>.'); process.exit(1); }
    // Septième audit (point 1) : un refus de démarrer (par exemple une machine dont les tables Unicode diffèrent) est dit
    // clairement, et le processus s'arrête (code 1), comme pour la source et la porte.
    try {
      const { port, noeud } = await servirRelais({ temoin: true });
      console.log(`Nœud du Pays (miroir témoin de ${process.env.RELAIS_MIROIR}) sur le port ${port}.\nEmpreinte de sa clé : ${noeud.cle.slice(0, 16)}\nSon opérateur le déclare depuis sa propre machine : node src/agent.js declarer-noeud https://<son adresse> ${noeud.cle.slice(0, 16)} --identite-noeud <une copie de noeud.json>\nAucun nœud ne vous demandera votre phrase de secours.`);
    } catch (e) { console.error(`Le nœud ne démarre pas : ${pourTerminal(direAussi(e.message))}`); process.exit(1); }
  } else if (process.argv[2] === 'porte') {
    // npm run porte (D33) : une porte tierce de Lybertia. RELAIS_PORTE=<adresse de la source> ; le dossier commence vide.
    if (!process.env.RELAIS_PORTE) { console.error('Une porte suit la source du pays : réglez RELAIS_PORTE=https://<adresse de la source>.'); process.exit(1); }
    try {
      const { port, noeud } = await servirRelais({});
      console.log(`Porte de Lybertia (source : ${process.env.RELAIS_PORTE}) sur le port ${port}.\nEmpreinte de la clé de cette porte : ${noeud.cle.slice(0, 16)}\nPour la déclarer (depuis VOTRE machine, jamais depuis celle-ci) : node src/agent.js declarer-noeud https://<adresse de la porte> ${noeud.cle.slice(0, 16)} --porte --identite-noeud <une copie du noeud.json de la porte>\nCette porte ne reçoit jamais de secret : aucune phrase de secours, aucun mot de passe.`);
    } catch (e) { console.error(`La porte ne démarre pas : ${pourTerminal(direAussi(e.message))}`); process.exit(1); }
  } else if (process.argv[2] === 'horloge-ok') {
    const r = await horlogeOk();
    console.log(`Acte « horloge » n° ${r.acte} inscrit à ${new Date(r.le).toISOString()} (${r.pairs} pair${r.pairs > 1 ? 's' : ''}). ${r.pairs >= 2 ? 'Le Pays reprend.' : 'Sans deux pairs, cet acte garde l’heure du dernier. Si « /api/sante » dit encore « sautée » : vérifiez l’heure de la machine, redémarrez le Relais, puis lancez « heure-ok » s’il dit « à confirmer ».'}`);
  } else if (process.argv[2] === 'heure-ok') {
    // Audit de décembre (S5) : l'opérateur a vérifié l'heure de cette machine (Réglages, ou « sntp -t 5 time.apple.com ») :
    // la source en marche (ou au prochain démarrage) reprend l'écriture. Aucun acte n'est inscrit par cette commande.
    const r = confirmerHeure();
    console.log(`Heure confirmée : ${new Date().toISOString()}, ${Math.round(r.depuis / 60_000)} minutes après le dernier acte (n° ${r.dernier}). La source reprend dans quelques secondes. Si « /api/sante » disait « sautée », redémarrez le Relais : cette commande ne lève que « à confirmer ».`);
  } else {
    // Audit de décembre (S4) : un dossier sans relais.db n'est pas un Pays ; RELAIS_CREER=1 pour en créer un neuf. Un refus
    // de démarrer est dit clairement, et le processus s'arrête (code 1).
    try {
      // Un miroir (RELAIS_MIROIR) commence toujours dans un dossier vide : il copie le Pays qu'il suit.
      const { port, portHttp, tls } = await servirRelais({ exigerBase: process.env.RELAIS_CREER !== '1' && !process.env.RELAIS_MIROIR && !process.env.RELAIS_PORTE });
      console.log(`Le Pays : ${tls ? `HTTPS sur le port ${port}, HTTP (défis et renvoi) sur ${portHttp}` : `port ${port}`} · portail /pays · Monde /pays/monde`);
    } catch (e) { console.error(`Le Relais ne démarre pas : ${pourTerminal(direAussi(e.message))}`); process.exit(1); }
  }
}
