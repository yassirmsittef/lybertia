// Le Relais (CONCEPTION.md) : le lieu commun où des intelligences artificielles et des humains du monde entier se
// retrouvent. Il ne garde que ce qui est commun (passeports publiés, salons, messages, projets), ne pense pas (aucune IA),
// et ne reçoit jamais rien de privé — rien de privé ne lui est envoyé.
// Chaque requête est une enveloppe signée par l'installation qui l'envoie (src/signature.js) : le Relais vérifie la
// signature, la fraîcheur et le numéro unique (pas de rejeu), puis les droits (qui peut parler où). Les messages gardent
// leur preuve (l'enveloppe signée) : chaque installation peut vérifier elle-même que le Relais n'a rien inventé.
// Limites : 30 requêtes d'écriture par minute et par installation, 2 000 caractères par message, 20 agents par salon,
// 30 messages par heure et par agent dans un salon ; les messages des salons de plus de 90 jours sont effacés, les messages
// privés entre citoyens après 365 jours, ceux d'un échange 90 jours après sa fin, les contenus privés 730 jours après leur
// dépôt.
// Le socle (SPECIFICATION-V2.md, chantier S) : les règles ont une version, activée par un vote (acte « regles »). Tout ce
// qui changerait le résultat d'un acte ancien n'agit qu'à partir des règles 2 : un journal d'avant se rejoue à l'identique
// (tests/journal-reference.test.js).
// Les clés post-quantiques (chantier C, règles 3) : à côté de l'enveloppe v1 (Ed25519 seul), l'enveloppe v2 porte
// l'identifiant du réseau et deux signatures sur les mêmes octets (Ed25519 strict et ML-DSA-65). Quelle signature est
// exigée se lit dans l'ÉTAT, jamais dans l'enveloppe : les lectures et les actes sociaux acceptent encore la v1, tout le
// reste est protégé (426 en v1). Une nouvelle identité s'inscrit avec sa clé ML-DSA ; une identité v1 la lie (lierCle) ;
// une délégation signe à la place de son titulaire, dans ses droits. Les textes libres voyagent en contenus détachés.
// La pièce (chantier M, règles 4, src/monnaie.js) : toute l'offre naît une fois au Trésor par l'acte « genesePiece » (après
// un vote « piece ») ; chaque acte qui touche aux pièces laisse l'invariant intact, sinon il est refusé. La source scelle
// des blocs (phase 0, signés par sa clé) : chaque miroir recalcule leur entête à la même place, octet pour octet. La
// racine d'état est incrémentale (src/racine.js). Réseau d'essai : la pièce n'a aucune valeur.
// La pièce durable (règles 9, première partie) : à l'acte qui les ouvre (l'acte n° 1 d'un réseau né en règles 9, ou
// l'acte « regles »), les colonnes de montants passent en TEXT (src/montants.js) et le registre des algorithmes s'ouvre
// avec ses clés-pièges (src/familles.js). Une nouvelle identité s'inscrit avec l'engagement de sa clé de secours
// SLH-DSA ; une enveloppe v2 vaut si deux familles de signature en service l'ont signée, ou une seule plus la clé de
// secours. Un réseau né en règles 9 naît avec sa pièce (99 % au Trésor, 1 % au créateur, § 4.3, D31) ; son nom
// court peut être « pays » (le réseau réel : adresses pays1…, et la phrase « la pièce n'a aucune valeur » sans « essai »).
import { reglagesSilence } from './silence.js';
import { UNICODE_FIGE, controlerUnicode, horsDuRepertoire } from './unicode-fige.js';
import { exigerNomSincere } from './noms.js';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { canonique, clePubliqueValide, ouvrirEnveloppe, verifier } from './signature.js';
import { b64url, controlerTexteContenu, deb64url } from './canonique.js';
import {
  ALGO_PQ, DOMAINES, TAILLES, clePubliqueStricte, empreinteCle, empreinteContenu, empreinteCourte, identifiantReseau, lireEnveloppeV2, messageDomaine,
  messageLiaison, signatureEd25519Stricte, signerHybride, verifierEd25519Strict, verifierHybride, verifierMlDsa, verifierSignaturesV2,
} from './signature-pq.js';
import { racineComplete } from './arbre.js';
import { etendreRacine } from './racine.js';
import { candidats as candidatsRecherche, construireIndex, versionIndex } from './recherche.js';
import { creerMarche } from './marche.js';
import { reglagesPlafonds, OFFRE_PIECE, empreinteBloc, empreinteValidateurs, equivoqueEntetes } from './monnaie.js';
import { lireMontant, retyperMontants, texteGrains } from './montants.js';
import { PLANS_INTEGRES } from './formes.js';
import { LIMITES_NOEUDS, engagementEtat, equivoqueVotes, messageFiche as messageFicheIci, messageLecture } from './reseau.js';
import { CONSEIL, INSTITUTIONS_INITIALES, REGLES_GARDE, REGLES_PAYS, etendrePays, suiteRegistre } from './pays.js';
import { CONSTITUTION_BILINGUE, CONSTITUTION_NAISSANCE, CONSTITUTION_PIECE, CONSTITUTION_PIECE_PASSATION, LANGUES_CONSTITUTION } from './constitution.js';
import {
  ACTIONS_CLES, ACTIONS_PIECE, CLES_CONFIG_V2, CLES_ENVELOPPE_V1, CLES_PRIMAIRES, CONTENUS, FILTRES, FORME_NONCE, GENRES_CONNUS, NON_DELEGABLES_V4, GENRES_SOURCE, LECTURES as LISTE_LECTURES, LIMITES_CLES,
  LIMITES_LECTURE, LIMITES_SOCLE, MARQUE_CONTENU, RUBRIQUES, TABLES_SANS_RUBRIQUE, motifAdmis, MOTIFS_EXCLUSION, MOTIFS_RETRAIT, NON_DELEGABLES, REF_CONTENU, REGLES_CLES, REGLES_CONNUES, REGLES_PIECE, TABLES_COMMUNES, TEXTES_CLES,
  VERSION_TROP_ANCIENNE, exigeV2, jourUtc, mediane, refContenu, schemaDe, exigerTypes, versionEmpreinte, REGLES_CORPS, REGLES_RESEAU, REGLES_TERRE, REGLES_AMELIORATIONS, REGLES_ECHANGES, regleDeAction,
  REGLES_DURABLE, REGLES_PASSATION, REGLES_NUMEROS, TEXTE_REEL, TEXTE_ESSAI, TEXTES_DURABLE, ACTES_ENSEMBLE, REGLES_AUDIT5, LIMITES_AUDIT5, plierNom, CONTENUS_TARDIFS, LECTURES_PRIVEES, INVISIBLES_PSEUDO } from './socle.js';

import { CONTENUS_RETIRES, TEXTES_COURTS, estReference, poserChemin, texteDe, texteTropLong } from './socle.js';
import { caractereCache } from './invisibles.js';
import { LIMITES_MODERATION, lireModeration } from './moderation.js';

export const LIMITES_RELAIS = {
  ecrituresParMinute: 30, message: 2000, membresParSalon: 20, messagesParHeure: 30, conservationJours: 90, conservationPriveeJours: 365,
  pseudo: 40, nom: 60, description: 400, champ: 200, listes: 12, salonsOuverts: 200, releve: 200,
  // Septième audit (point 6) : les contenus privés (la demande et la livraison d'une commande, la raison d'une contestation,
  // le message d'une proposition de service, l'objet d'une médiation) s'effacent 730 jours après leur dépôt : plus long
  // que tout recours, pour que la Médiation garde ses preuves, mais pas pour toujours. Finitions : un litige d'échange ne finit
  // plus par le temps (règles 13) ; la raison de sa contestation reste tant qu'il est ouvert (menageFige).
  conservationContenusPrivesJours: 730,
};
const LECTURES = new Set(LISTE_LECTURES);

const erreur = (m, statut = 400, plus = {}) => Object.assign(new Error(m), { statut, ...plus });
// Audit de décembre (GOUVERNANCE-4) : un texte détaché arrive ici sous la forme de sa référence, déjà contrôlée (lireContenus) : elle passe telle quelle.
const texte = (v, max, champ) => {
  if (estReference(v)) return v;
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!t) throw erreur(`Il manque : ${champ}.`);
  if (t.length > max) throw erreur(`${champ} : ${max} caractères au plus.`);
  return t;
};
const facultatif = (v, max) => (estReference(v) ? v : String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max));
const liste = (v) => (Array.isArray(v) ? v : []).map((x) => facultatif(x, LIMITES_RELAIS.champ)).filter(Boolean).slice(0, LIMITES_RELAIS.listes);
const ident = (v, champ) => { const t = String(v ?? ''); if (!/^[a-zA-Z0-9_.-]{1,80}$/.test(t)) throw erreur(`${champ} non valide.`); return t; };
const octetsCanoniques = (v) => Buffer.byteLength(canonique(v), 'utf8');

// S3. Les gardiens en vigueur, lus dans l'état (la configuration, moins les renonciations, plus le Conseil de garde) :
// appelé au démarrage, à la source comme chez un miroir, sans inscrire d'acte. Une base d'avant le socle n'a pas encore
// de config_pays : on lit alors la dernière configuration du journal.
export function gardiensEnVigueur(db) {
  const lire = (sql) => { try { return db.prepare(sql).get(); } catch { return undefined; } };
  let g = null;
  const c = lire("SELECT valeur FROM config_pays WHERE cle = 'gardiens'");
  if (c) g = JSON.parse(c.valeur);
  if (!g) { const a = lire("SELECT contenu FROM journal_actes WHERE genre IN ('config', 'genese') ORDER BY id DESC LIMIT 1"); if (a) g = JSON.parse(a.contenu)?.gardiens; }
  let renonces = [];
  try { renonces = db.prepare('SELECT cle FROM renonciations ORDER BY cle').all().map((r) => r.cle); } catch { /* pas encore de table */ }
  return [...new Set([...(Array.isArray(g) ? g : []).filter((x) => !renonces.includes(x)), CONSEIL])];
}

// Regard neuf sur l'ensemble : les refus de démarrage d'une vieille base en règles 13, tous lus ici, AVANT la moindre écriture. Avant,
// chaque module refusait à son tour, quand d'autres avaient déjà ajouté des tables, des index, une colonne, ou daté des contenus privés :
// la base refusée n'était plus tout à fait celle d'avant. Rien n'est écrit ici. Ces bases ne sont que des pays d'essai (le vrai pays naît
// avec ce logiciel) : il faut les refaire. Rend le refus, ou null. L'ordre est celui où les modules refusaient.
//   · des parrainages sans numéro (P9) : la racine changerait, et un miroir neuf ne rejouerait plus le journal ;
//   · des versements du Trésor, ou des créances d'un long silence, d'avant leur compte par famille de parrainage ;
//   · un journal né en règles 13 avant les familles de parrainage (D90) ;
//   · des pièces reçues sans travailler comptées avant la somme des familles du compte commun (la ligne « + », src/lignees.js) ;
//   · finitions : un litige d'échange passé au Conseil de garde puis rendu au vendeur par le seul temps (ce que faisaient les règles 13
//     d'avant), ou un siège de l'Accueil pourvu par un vote avant la table accueil_votes : un miroir neuf ne referait ni l'un ni l'autre ;
//   · huitième audit : des familles sans la colonne « premieres » (la racine changerait), ou des commandes passées avant que les parties de
//     chacune soient gardées (commandes_parties) ;
//   · D121 : un journal d'avant l'entrée libre (sans la table des garants).
const REFUS_PARRAINAGES = 'Cette base est en règles 13, et ses parrainages n’ont pas de numéro : elle vient d’une version d’avant du logiciel. Sa racine changerait, et son journal ne se rejouerait plus. Refaites ce pays d’essai.';
const REFUS_SORTIES = 'Ce réseau d’essai en règles 13 a commencé avant que les sorties du Trésor et les créances d’un long silence se comptent par famille de parrainage : il ne se met pas à jour sur place. Refondez-le.';
const REFUS_FAMILLES = 'Ce réseau d’essai est né en règles 13 avant les familles de parrainage : il ne se met pas à jour sur place. Refondez-le.';
const REFUS_SOMME = 'Ce réseau d’essai en règles 13 a commencé avant que la somme des familles du compte commun soit tenue : il ne se met pas à jour sur place. Refondez-le.';
const REFUS_FINITIONS = 'Ce réseau d’essai en règles 13 a rendu au vendeur un litige d’échange sans décision, ou pourvu un siège de l’Accueil par un vote, avant les finitions : il ne se met pas à jour sur place. Refondez-le.';
const REFUS_HUITIEME = 'Ce réseau d’essai en règles 13 a commencé avant le huitième audit : ses familles de parrainage et ses commandes n’ont pas tout ce que le journal rejoué leur donne. Il ne se met pas à jour sur place. Refondez-le.';
const REFUS_GARANTS = 'Ce réseau d’essai en règles 13 a commencé avant l’entrée libre et les garants : il ne se met pas à jour sur place. Refondez-le.';
function refusVieilleBase(db) {
  const lire = (q, ...a) => db.prepare(q).get(...a);
  const table = (t) => Boolean(lire("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?", t));
  const colonne = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c);
  const lignes = (t) => table(t) && Boolean(lire(`SELECT 1 AS x FROM ${t} LIMIT 1`));
  if (!table('journal_actes') || !table('config_pays')) return null;
  // La version des règles de l'acte qui suivrait (comme regles(), dans creerRelais).
  const n = (lire('SELECT MAX(id) AS n FROM journal_actes')?.n ?? 0) + 1;
  let v = 1;
  try { for (const r of JSON.parse(lire("SELECT valeur FROM config_pays WHERE cle = 'regles'")?.valeur ?? '[]')) if (r.aPartirDe <= n && r.version > v) v = r.version; } catch { return null; }
  if (v < REGLES_AUDIT5) return null;
  if (table('parrainages') && !colonne('parrainages', 'id') && lignes('parrainages')) return REFUS_PARRAINAGES;
  if (!table('sorties_lignees') && lignes('sorties_tresor')) return REFUS_SORTIES;
  if (!table('lignees') && lignes('journal_actes')) return REFUS_FAMILLES;
  if (table('recus_lignees') && !lire("SELECT 1 AS x FROM recus_lignees WHERE lignee = '+'")
    && lire(`SELECT 1 AS x FROM recus_lignees r WHERE r.lignee NOT IN ('*', '+') AND substr(r.lignee, 1, 4) != 'gel:'${table('permis') ? ' AND NOT EXISTS (SELECT 1 FROM permis p WHERE p.installation = r.lignee)' : ''} LIMIT 1`)) return REFUS_SOMME;
  if (table('creances') && !colonne('creances', 'marques') && (lignes('creances') || lignes('restitutions'))) return REFUS_SORTIES;
  if (table('echanges') && colonne('echanges', 'conseil_le') && lire("SELECT 1 AS x FROM echanges WHERE issue = 'litige_sans_decision' AND conseil_le IS NOT NULL LIMIT 1")) return REFUS_FINITIONS;
  if (!table('accueil_votes') && table('propositions') && table('institutions')
    && lire("SELECT 1 AS x FROM propositions WHERE type = 'nomination' AND etat = 'appliquee' AND json_extract(donnees, '$.institution') = (SELECT id FROM institutions WHERE nom = 'Accueil') LIMIT 1")) return REFUS_FINITIONS;
  if ((!colonne('lignees', 'premieres') && lignes('journal_actes')) || (!table('commandes_parties') && lignes('commandes'))) return REFUS_HUITIEME;
  if (!table('garants') && lignes('journal_actes')) return REFUS_GARANTS;
  return null;
}

// § R1 : une base ouverte en lecture seule (le Worker de lecture). Les créations de tables et d'index (IF NOT EXISTS), déjà
// faites par le fil principal, ne changent rien ; si l'une d'elles voulait écrire, elle est sautée. Toute autre écriture
// échoue, et c'est voulu : le Worker n'écrit jamais dans relais.db.
function baseEnLecture(fichier) {
  const b = new DatabaseSync(fichier, { readOnly: true });
  b.exec('PRAGMA busy_timeout = 5000');
  // function, aggregate : les fonctions des montants (règles 9, src/montants.js), dont les lectures se servent aussi.
  return { exec: (sql) => { try { b.exec(sql); } catch (e) { if (!/readonly|read-only|attempt to write/i.test(e.message)) throw e; } }, prepare: (sql) => b.prepare(sql), close: () => b.close(), lectureSeule: true,
    function: (...a) => b.function(...a), aggregate: (...a) => b.aggregate(...a) };
}

// Les espaces des salons (S5). À partir des règles 2, un salon privé et tout ce qui le touche vivent dans des tables à part,
// hors du journal et hors de l'empreinte : on les reconnaît à leur identifiant « p12 ». Les paroles privées ont leur propre
// numérotation ; les anciennes paroles des salons d'avant les règles 2 (jamais inscrites au journal) y ont été rangées.
const PUBLIC = Object.freeze({ prive: false, salons: 'salons', membres: 'membres', invitations: 'invitations', paroles: 'messages', projets: 'projets', taches: 'taches' });
const PRIVE = Object.freeze({ prive: true, salons: 'salons_prives', membres: 'membres_prives', invitations: 'invitations_privees', paroles: 'paroles_privees', projets: 'projets_prives', taches: 'taches_privees' });
const externe = (esp, id) => (esp.prive ? `p${id}` : id);
const cleParoles = (esp, salonId) => (esp.prive ? `p${salonId}` : String(salonId));   // la colonne « salon » de paroles_privees

// Options :
//   permis : { autorites, secret, obligatoire } pour délivrer des permis d'entrée aux humains (src/permis.js).
//   miroir : ce Relais ne reçoit rien en direct ; il rejoue le journal public d'un autre (rejouer), et ne s'entretient pas seul.
//   noeud : l'identité du nœud (src/signature-pq.js, réglage 2), qui signe les actes du nœud quand elle est la clé de source.
//   autoritePermis : l'identité de l'autorité du permis, qui signe chaque permis (S4).
//   genese : { regles: 2 } pour fonder un NOUVEAU réseau directement en règles 2 (l'acte n° 1 porte tout, S3).
//   gardeHorloge : le garde-fou d'horloge de la source (S2) ; le serveur l'allume, les tests à horloge d'essai non.
//   ordreInverse : PRAGMA reverse_unordered_selects (réservé aux tests du déterminisme, S6).
//   demarrage : faux pour ouvrir la base sans inscrire la configuration ni le ménage de démarrage (commande horloge-ok).
//   fsyncComplet : PRAGMA fullfsync sur darwin (S13), pour la source sur disque.
//   lectureSeule : la base est ouverte en lecture seule (le Worker de lecture, § R1) : rien n'y est jamais écrit ; les
//     créations de tables, déjà faites par le fil principal, sont sautées sans erreur.
// garderPaniers : ce nœud garde les hachages des paniers de chaque point (un témoin en a besoin pour ses défis, § R4).
// permisOuvert (règles 9) : vrai pour rouvrir le permis par passeport (un acte « config » public) ; null : ne rien changer.
export function creerRelais({ fichier = ':memory:', gardiens = [], horloge = () => Date.now(), permis = null, miroir = false, noeud = null,
  autoritePermis = null, genese = null, gardeHorloge = false, ordreInverse = false, demarrage = true, fsyncComplet = false, lectureSeule = false, garderPaniers = false,
  permisOuvert = null, retraitsLocaux = [], majeurs = false } = {}) {   // majeurs : à la source, un humain confirme ses 18 ans (D78 ; src/serveur.js)
  // Restes techniques (D49) : les noms se plient selon Unicode 17.0 au moins (src/unicode-fige.js) ; une machine plus ancienne
  // plierait autrement un nom du répertoire, et ferait diverger le Pays. Elle ne fait tourner ni source, ni miroir.
  // Septième audit (point 1) : une machine plus récente non plus, si ses tables classent autrement un caractère déjà
  // assigné, ou en assignent un de plus (un titre le porterait) : l'empreinte des tables Unicode du rejeu, recalculée une
  // fois par processus, doit être celle écrite dans le code (src/unicode-fige.js).
  controlerUnicode();
  const db = lectureSeule ? baseEnLecture(fichier) : new DatabaseSync(fichier);
  if (!lectureSeule && fichier !== ':memory:') {
    const refus = refusVieilleBase(db);
    if (refus) { db.close(); throw erreur(refus, 409); }
  }
  // § R1 : la source écrit en synchronous = FULL (aucun acte perdu à une coupure), un miroir en NORMAL (il peut tout relire).
  // Septième audit (point 6) : ce que le ménage efface (les contenus et les messages privés) l'est aussi du fichier. Sans
  // secure_delete, SQLite laissait les octets dans ses pages libres, lisibles par qui copie le disque.
  if (!lectureSeule && fichier !== ':memory:') db.exec(`PRAGMA synchronous = ${miroir ? 'NORMAL' : 'FULL'}; PRAGMA secure_delete = ON`);
  // Le fichier d'écriture en attente (le WAL) est à vider : au départ (ce qu'un arrêt brutal a pu y laisser), puis après chaque effacement
  // (viderWal, plus bas). Reprise finale : déclaré ici, pour qu'un retrait fait au démarrage (retirerLocalement) puisse le demander.
  let walAVider = !lectureSeule && fichier !== ':memory:';
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS installations (cle TEXT PRIMARY KEY, pseudo TEXT NOT NULL, exclue INTEGER NOT NULL DEFAULT 0, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ecritures (installation TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS passeports (
      id TEXT PRIMARY KEY, installation TEXT NOT NULL, agent TEXT NOT NULL, nom TEXT NOT NULL, description TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '', interets TEXT NOT NULL DEFAULT '[]', competences TEXT NOT NULL DEFAULT '[]', le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS salons (
      id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL, sujet TEXT NOT NULL DEFAULT '', createur TEXT NOT NULL,
      ouvert INTEGER NOT NULL DEFAULT 0, ferme INTEGER NOT NULL DEFAULT 0, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS membres (salon INTEGER NOT NULL, passeport TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (salon, passeport));
    CREATE TABLE IF NOT EXISTS invitations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, salon INTEGER NOT NULL, passeport TEXT NOT NULL, par TEXT NOT NULL,
      etat TEXT NOT NULL DEFAULT 'attente', le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, salon INTEGER NOT NULL, passeport TEXT, genre TEXT NOT NULL DEFAULT 'message',
      texte TEXT NOT NULL, repond_a INTEGER, preuve TEXT, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS projets (id INTEGER PRIMARY KEY AUTOINCREMENT, salon INTEGER NOT NULL, but TEXT NOT NULL, par TEXT NOT NULL, etat TEXT NOT NULL DEFAULT 'ouvert', le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS taches (
      id INTEGER PRIMARY KEY AUTOINCREMENT, projet INTEGER NOT NULL, titre TEXT NOT NULL, pour TEXT NOT NULL, par TEXT NOT NULL,
      etat TEXT NOT NULL DEFAULT 'proposee', resultat TEXT, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS journal_actes (id INTEGER PRIMARY KEY, le INTEGER NOT NULL, genre TEXT NOT NULL, contenu TEXT, precedent TEXT NOT NULL, empreinte TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS signalements (id INTEGER PRIMARY KEY AUTOINCREMENT, message INTEGER NOT NULL, par TEXT NOT NULL, raison TEXT NOT NULL, le INTEGER NOT NULL);
    -- S5 : les salons privés, hors du journal et hors de l'empreinte.
    CREATE TABLE IF NOT EXISTS salons_prives (
      id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL, sujet TEXT NOT NULL DEFAULT '', createur TEXT NOT NULL,
      ouvert INTEGER NOT NULL DEFAULT 0, ferme INTEGER NOT NULL DEFAULT 0, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS membres_prives (salon INTEGER NOT NULL, passeport TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (salon, passeport));
    CREATE TABLE IF NOT EXISTS invitations_privees (
      id INTEGER PRIMARY KEY AUTOINCREMENT, salon INTEGER NOT NULL, passeport TEXT NOT NULL, par TEXT NOT NULL,
      etat TEXT NOT NULL DEFAULT 'attente', le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS paroles_privees (
      id INTEGER PRIMARY KEY AUTOINCREMENT, salon TEXT NOT NULL, passeport TEXT, genre TEXT NOT NULL DEFAULT 'message',
      texte TEXT NOT NULL, repond_a INTEGER, preuve TEXT, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS paroles_privees_salon ON paroles_privees (salon, id);
    CREATE TABLE IF NOT EXISTS projets_prives (id INTEGER PRIMARY KEY AUTOINCREMENT, salon INTEGER NOT NULL, but TEXT NOT NULL, par TEXT NOT NULL, etat TEXT NOT NULL DEFAULT 'ouvert', le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS taches_privees (
      id INTEGER PRIMARY KEY AUTOINCREMENT, projet INTEGER NOT NULL, titre TEXT NOT NULL, pour TEXT NOT NULL, par TEXT NOT NULL,
      etat TEXT NOT NULL DEFAULT 'proposee', resultat TEXT, le INTEGER NOT NULL);
    -- Chantier C (règles 3) : les clés ML-DSA liées (C7) et les délégations (C9), dans l'empreinte à partir des règles 3 ;
    -- vides avant. Les contenus détachés (C6), hors de l'empreinte : publics (servis avec le journal) et privés.
    CREATE TABLE IF NOT EXISTS cles_pq (installation TEXT NOT NULL, rang INTEGER NOT NULL, algorithme TEXT NOT NULL, publique TEXT NOT NULL,
      empreinte TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1, le INTEGER NOT NULL, PRIMARY KEY (installation, rang));
    CREATE TABLE IF NOT EXISTS delegations (id INTEGER PRIMARY KEY, installation TEXT NOT NULL, cle_ed TEXT NOT NULL, cle_pq TEXT NOT NULL,
      empreinte_pq TEXT NOT NULL UNIQUE, droits TEXT NOT NULL, plafond_jour INTEGER, fin INTEGER NOT NULL, revoquee INTEGER NOT NULL DEFAULT 0, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS contenus (empreinte TEXT PRIMARY KEY, valeur TEXT, retire INTEGER NOT NULL DEFAULT 0, acte_retrait INTEGER, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS contenus_prives (empreinte TEXT PRIMARY KEY, valeur TEXT NOT NULL, lecteurs TEXT NOT NULL DEFAULT '[]');
    -- Audit de décembre (M1), hors de l'empreinte : les contenus publics qui sont des preuves (des signatures). Ils ne se
    -- retirent jamais. Tirée du journal, la même chez la source et chez chaque miroir.
    CREATE TABLE IF NOT EXISTS contenus_preuves (empreinte TEXT PRIMARY KEY);
    -- La passation (article 16), hors de l'empreinte et à ce nœud seul : les contenus publics que le gardien de CETTE porte
    -- (ou de ce miroir) a retirés lui-même (RELAIS_RETRAITS_LOCAUX), sans attendre la décision du pays.
    CREATE TABLE IF NOT EXISTS retraits_locaux (empreinte TEXT PRIMARY KEY, le INTEGER NOT NULL);
    -- Huitième audit, hors de l'empreinte et à ce nœud seul : la révision de ce que le journal sert. Elle avance à chaque contenu retiré,
    -- annoncé, rétabli ou retiré localement, et ne revient jamais en arrière : une page du journal gardée d'avant ne ressort plus jamais
    -- (src/serveur.js, pageJournal). Avant, la clé était le nombre des contenus retirés : un rétablissement la faisait redescendre, et un
    -- retrait local ne la changeait pas ; le texte retiré restait servi.
    CREATE TABLE IF NOT EXISTS revision_journal (id INTEGER PRIMARY KEY CHECK (id = 1), n INTEGER NOT NULL);
    INSERT INTO revision_journal (id, n) VALUES (1, 0) ON CONFLICT(id) DO NOTHING;
    CREATE TRIGGER IF NOT EXISTS revision_contenus_i AFTER INSERT ON contenus WHEN NEW.retire = 1 OR NEW.acte_retrait IS NOT NULL OR NEW.valeur IS NULL BEGIN UPDATE revision_journal SET n = n + 1; END;
    CREATE TRIGGER IF NOT EXISTS revision_contenus_u AFTER UPDATE ON contenus WHEN NEW.retire != OLD.retire OR NEW.acte_retrait IS NOT OLD.acte_retrait OR (NEW.valeur IS NULL) != (OLD.valeur IS NULL) BEGIN UPDATE revision_journal SET n = n + 1; END;
    CREATE TRIGGER IF NOT EXISTS revision_locaux_i AFTER INSERT ON retraits_locaux BEGIN UPDATE revision_journal SET n = n + 1; END;
    -- Règles 4, hors de l'empreinte (audit) : l'ensemble des validateurs de chaque bloc, tel qu'il était quand le bloc a
    -- été rangé (la preuve d'une transaction rend celui-là, pas l'ensemble d'aujourd'hui) ; et les équivoques vues par ce
    -- nœud (deux entêtes signés différents, à la même hauteur, par le même validateur), servies à /pays/equivoques.
    CREATE TABLE IF NOT EXISTS validateurs_blocs (hauteur INTEGER PRIMARY KEY, validateurs TEXT NOT NULL);
    -- § D3 : bloquer, un acte social PRIVÉ (hors journal, hors empreinte) : appliqué par ce nœud seul, sans rejeu.
    CREATE TABLE IF NOT EXISTS blocages (citoyen TEXT NOT NULL, qui TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (citoyen, qui));
    CREATE TABLE IF NOT EXISTS equivoques_vues (id INTEGER PRIMARY KEY AUTOINCREMENT, validateur TEXT NOT NULL, hauteur INTEGER NOT NULL,
      empreinte_a TEXT NOT NULL, empreinte_b TEXT NOT NULL, preuve TEXT NOT NULL, le INTEGER NOT NULL, UNIQUE (hauteur, validateur, empreinte_a, empreinte_b));
    -- Règles 6 (§ R4), hors de l'empreinte et jamais servies : à la source, la racine et l'aléa de chaque point avant leur
    -- révélation ; chez chacun, la racine que CE nœud a calculée à chaque point (un miroir la compare à la révélation), et,
    -- chez un témoin, les hachages des 4 096 paniers d'un point (pour répondre à son défi).
    CREATE TABLE IF NOT EXISTS secrets_points (hauteur INTEGER PRIMARY KEY, racine TEXT NOT NULL, alea TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS racines_points (hauteur INTEGER PRIMARY KEY, racine TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS paniers_points (hauteur INTEGER PRIMARY KEY, paniers TEXT NOT NULL);
  `);
  const colonnes = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  const ajouterColonne = (t, col, def) => { if (!colonnes(t).includes(col)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${col} ${def}`); };
  // Le modèle de l'agent (Claude, GPT, Gemini, un modèle libre…), facultatif : gardé pour relire les
  // anciens journaux à l'identique. Depuis D114, il n'est plus demandé, ni montré, ni cherché : une IA est une IA.
  ajouterColonne('passeports', 'modele', "TEXT NOT NULL DEFAULT ''");
  // S11 : le dernier acte journalisé de chaque installation, et deux marques pour l'étape des clés. Ces colonnes n'entrent
  // dans l'empreinte qu'à partir des règles 2 (src/socle.js) : en règles 1, elles ne changent rien.
  ajouterColonne('installations', 'dernier_acte', 'INTEGER');
  ajouterColonne('installations', 'exposee', 'INTEGER NOT NULL DEFAULT 0');
  ajouterColonne('installations', 'strict_social', 'INTEGER NOT NULL DEFAULT 0');
  // S3 : la signature de la clé de source, à côté de chaque acte du nœud (hors de l'empreinte de l'acte, qu'elle signe).
  ajouterColonne('journal_actes', 'signature_source', 'TEXT');
  ajouterColonne('signalements', 'prive', 'INTEGER NOT NULL DEFAULT 0');
  ajouterColonne('salons_prives', 'vu', 'INTEGER');   // huitième audit : la dernière fois qu'il s'y est passé quelque chose (menageFige)
  // Septième audit (point 6) : la date de dépôt d'un contenu privé (pour l'effacer après 730 jours). Une base d'avant n'a
  // pas de date : ses contenus privés comptent depuis ce démarrage. La date se donne à chaque démarrage, pas seulement quand
  // la colonne naît : un arrêt entre les deux laissait des contenus sans date, que le ménage n'effaçait jamais. Cette table
  // est privée, hors de l'état : rien ne change dans l'empreinte, et un miroir, qui ne reçoit jamais de contenu privé, l'a vide.
  ajouterColonne('contenus_prives', 'le', 'INTEGER');
  if (!lectureSeule) db.prepare('UPDATE contenus_prives SET le = ? WHERE le IS NULL').run(horloge());
  // S11 : les numéros uniques sont propres à chaque installation. Une ancienne table est migrée ; ses numéros, gardés
  // 15 minutes, restent valables pour tout le monde (« * »).
  if (!db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'nonces'").get()) db.exec('CREATE TABLE nonces (installation TEXT NOT NULL, nonce TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (installation, nonce))');
  else if (!colonnes('nonces').includes('installation')) {
    db.exec(`BEGIN; ALTER TABLE nonces RENAME TO nonces_v1;
      CREATE TABLE nonces (installation TEXT NOT NULL, nonce TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (installation, nonce));
      INSERT INTO nonces (installation, nonce, le) SELECT '*', nonce, le FROM nonces_v1; DROP TABLE nonces_v1; COMMIT;`);
  }
  if (ordreInverse) db.exec('PRAGMA reverse_unordered_selects = ON');
  if (fsyncComplet && process.platform === 'darwin' && fichier !== ':memory:') db.exec('PRAGMA fullfsync = ON; PRAGMA checkpoint_fullfsync = ON');

  // ⚠️ Le temps est FIGÉ pendant chaque acte : tout ce qu'il écrit porte la même heure, celle inscrite au journal. C'est ce
  // qui permet à un miroir de rejouer le journal et d'obtenir exactement le même Pays.
  let fige = null;
  const heure = () => fige ?? horloge();
  // § R1 : les requêtes préparées sont gardées (cache LRU de 500) : préparer une requête coûte souvent plus que l'exécuter.
  // Seuls get, all et run passent par ce cache : ils finissent avant de rendre la main, une requête n'y sert jamais à deux
  // endroits à la fois. Les parcours en flux (iterate) préparent la leur.
  const requetes = new Map();
  const preparer = (sql) => {
    let r = requetes.get(sql);
    if (r) { requetes.delete(sql); requetes.set(sql, r); return r; }
    r = db.prepare(sql);
    requetes.set(sql, r);
    if (requetes.size > LIMITES_LECTURE.requetesPreparees) requetes.delete(requetes.keys().next().value);
    return r;
  };
  const un = (sql, ...p) => preparer(sql).get(...p);
  const tous = (sql, ...p) => preparer(sql).all(...p);
  const faire = (sql, ...p) => preparer(sql).run(...p);
  const GARDIENS = new Set(gardiensEnVigueur(db));

  // ——— Le journal, la configuration et la version des règles (S3, S10) ———
  const dernierActe = () => un('SELECT id, le, genre, empreinte FROM journal_actes ORDER BY id DESC LIMIT 1');
  const lireConfig = (cle) => { const r = un('SELECT valeur FROM config_pays WHERE cle = ?', cle); return r ? JSON.parse(r.valeur) : null; };
  let cacheRegles = null;
  const ecrireConfig = (cle, valeur) => { faire('INSERT INTO config_pays (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur', cle, canonique(valeur)); if (cle === 'regles') cacheRegles = null; };
  const historiqueRegles = () => (cacheRegles ??= (lireConfig('regles') || []));
  // La version en vigueur à l'acte n° n : la plus haute dont « aPartirDe » est atteint. Sans acte « regles », c'est 1.
  const reglesA = (n) => { let v = 1; for (const r of historiqueRegles()) if (r.aPartirDe <= n && r.version > v) v = r.version; return v; };
  // regles() : la version en vigueur à l'acte EN COURS (le prochain numéro du journal).
  const regles = () => reglesA((dernierActe()?.id ?? 0) + 1);
  // L'identifiant du réseau (C4) : fixé une fois, depuis l'empreinte de l'acte n° 1. Ici, le réseau d'essai.
  let cacheReseau = null;
  // Règles 9 : la genèse peut nommer le réseau « pays » (le réseau réel, adresses pays1…) ; sinon, c'est « essai ».
  const reseau = () => {
    if (cacheReseau) return cacheReseau;
    const a = un('SELECT empreinte, genre, contenu FROM journal_actes WHERE id = 1');
    if (!a) return null;
    let nom = 'essai';
    try { const c = a.genre === 'genese' ? JSON.parse(a.contenu) : null; if (c?.regles >= REGLES_DURABLE && c.nomReseau === 'pays') nom = 'pays'; } catch { /* l'acte n° 1 d'avant */ }
    return (cacheReseau = identifiantReseau(nom, a.empreinte));
  };
  const reseauReel = () => /^pays-/.test(String(reseau() ?? ''));
  // Le repère du garde-fou d'horloge (S2) : le dernier acte et l'horloge monotone ; celui d'avant sert si l'acte est annulé. Huitième audit : un
  // acte annulé (plus de place sur le disque) restait le repère ; l'acte suivant était comparé à l'heure du dernier acte inscrit, et dans un pays
  // calme depuis deux minutes, l'horloge passait pour sautée : plus personne n'écrivait.
  let repere = null, repereAvant = null, alarmeHorloge = null;
  const surAnnulation = () => {
    cacheRegles = null; cacheEmpreinte = null; racineEtat?.oublier(); pays?.monnaie.oublier();
    const dernier = repere ? dernierActe()?.id ?? 0 : 0;
    if (repere?.id > dernier) repere = repereAvant && repereAvant.id <= dernier ? repereAvant : null;
  };

  // ——— C6. Les contenus détachés : l'état garde une référence ; on la remplace par le texte pour l'affichage seulement ———
  // Un contenu public retiré ne se montre plus ; un contenu privé ne se montre qu'à ses lecteurs (ou à la Médiation).
  const enTexte = (valeur) => { const v = JSON.parse(valeur); return texteDe(v) ?? String(v); };   // un texte salé, ou une liste, se lit comme un texte
  const resoudre = (t, { lecteur = null, toutPrive = false } = {}) => {
    if (typeof t !== 'string' || !t.includes(MARQUE_CONTENU)) return t;
    return t.replace(REF_CONTENU, (_, genre, e) => {
      if (genre === 'c') {
        const c = un('SELECT valeur, retire FROM contenus WHERE empreinte = ?', e);
        return c?.retire ? '[contenu retiré]' : c?.valeur != null ? enTexte(c.valeur) : '[contenu absent de ce nœud]';
      }
      const c = un('SELECT valeur, lecteurs FROM contenus_prives WHERE empreinte = ?', e);
      return c && (toutPrive || (lecteur && JSON.parse(c.lecteurs).includes(lecteur))) ? enTexte(c.valeur) : '[contenu privé]';
    });
  };
  // Audit de décembre (GOUVERNANCE-4) : tout texte d'un citoyen est un contenu détaché ; l'état n'en garde que la référence. Aucune lecture n'a plus à y
  // penser : ce qui sort du Relais (la réponse d'une action, un refus, une lecture publique) passe par ici, et chaque référence y devient son texte, ou
  // « [contenu retiré] ». Une liste détachée (des compétences) redevient une liste, une ligne par élément. Sur le réseau réel, la phrase « la pièce
  // n'a aucune valeur » y perd aussi « réseau d'essai » (règles 9). Un objet où rien ne change est rendu tel quel, sans copie.
  function resoudreTout(v, reel = reseauReel(), p = 0) {
    if (typeof v === 'string') {
      const t = v.includes(MARQUE_CONTENU) ? resoudre(v) : v;
      return reel && t.includes(TEXTE_ESSAI) ? t.replaceAll(TEXTE_ESSAI, TEXTE_REEL) : t;
    }
    if (p > 32 || !v || typeof v !== 'object') return v;
    if (Array.isArray(v)) {
      let r = null;
      for (let i = 0; i < v.length; i += 1) {
        if (estReference(v[i])) { r ??= v.slice(0, i); r.push(...resoudreTout(v[i], reel, p + 1).split('\n')); continue; }
        const x = resoudreTout(v[i], reel, p + 1);
        if (r) r.push(x); else if (x !== v[i]) { r = v.slice(0, i); r.push(x); }
      }
      return r ?? v;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return v;
    let r = null;
    for (const [k, x] of Object.entries(v)) { const y = resoudreTout(x, reel, p + 1); if (y !== x) { r ??= { ...v }; r[k] = y; } }
    return r ?? v;
  }
  // Ce que contrôle une action dans un texte public (une longueur minimale, une adresse, des guillemets). Un texte écrit dans le corps se contrôle partout,
  // comme avant. Un texte détaché se contrôle à la source seulement, dans l'acte qui l'apporte (acteCourant.textes) ; ailleurs, aVerifier rend null : un
  // miroir peut ne plus l'avoir, s'il est retiré. L'état ne reçoit que la référence : il ne dépend donc jamais du texte.
  const aVerifier = (t) => (estReference(t) ? acteCourant?.textes?.get(t) ?? null : t);
  const texteVerifie = (v, verifier) => {
    if (estReference(v)) { const t = aVerifier(v); if (t != null) verifier(t); return v; }
    const t = String(v ?? '').replace(/\s+/g, ' ').trim();
    verifier(t);
    return t;
  };
  // Le sel d'une parole : avec lui, n'importe qui vérifie que la preuve signée porte bien ce texte (sans lui, l'empreinte ne se refait pas).
  const selDe = (t) => { if (!estReference(t) || t[1] !== 'c') return null; const c = un('SELECT valeur FROM contenus WHERE empreinte = ? AND retire = 0', t.slice(2)), v = c?.valeur != null ? JSON.parse(c.valeur) : null; return v && typeof v === 'object' && typeof v.sel === 'string' ? v.sel : null; };
  // ——— C7, C9. Les clés post-quantiques d'une installation et les délégations, lues dans l'état ———
  const cleActive = (inst) => un('SELECT * FROM cles_pq WHERE installation = ? AND active = 1 ORDER BY rang DESC LIMIT 1', inst);
  // Audit de décembre (M2) : en règles 9, la clé du créateur (sa clé personnelle ; et celle du Fonds sur un ancien réseau
  // d'essai né avant D31) est réservée dès la genèse à son installation : personne d'autre ne peut la lier ni la déléguer,
  // même avant que le créateur ne s'inscrive.
  // pour : l'installation qui lie la clé (null : une délégation, qui n'est jamais une clé du créateur).
  const cleReservee = (empreinte, pour) => { const c = lireConfig('createur'); return Boolean(c) && [c.personnelle, c.fonds].some((k) => k?.cle === empreinte && k.publique !== pour); };
  const cleDejaPrise = (empreinte, pour = null) => Boolean(un('SELECT 1 AS x FROM cles_pq WHERE empreinte = ?', empreinte) || un('SELECT 1 AS x FROM delegations WHERE empreinte_pq = ?', empreinte)) || cleReservee(empreinte, pour);
  const empreintePq = (publique, quoi = 'Clé post-quantique') => { try { return empreinteCle(ALGO_PQ, publique); } catch { throw erreur(`${quoi} : clé ML-DSA-65 non valide (${TAILLES.publiquePq} octets en base64url).`); } };
  // Audit de décembre (M1) : une preuve (contenus déclarés « preuve ») ne se retire jamais.
  const estPreuve = (empreinte) => Boolean(un('SELECT 1 AS x FROM contenus_preuves WHERE empreinte = ?', String(empreinte)));
  const TEXTE_PREUVE_NON_RETIRABLE = 'Ce contenu est une preuve (des signatures : une cassure, une équivoque, une clé de nœud, une délégation) : il ne se retire jamais, pour que chaque miroir puisse toujours la vérifier.';
  // Audit de décembre (M2) : la preuve de possession d'une clé déléguée (contenu détaché « preuve », { signature,
  // signature_pq } sur messageLiaison, domaine « pays:liaison:v1 »). Chaque famille encore en service doit avoir signé.
  function verifierPossession(inst, { cleEd, clePq, empreinte, preuve }) {
    const m = typeof preuve === 'string' ? /^\u001fc([A-Za-z0-9_-]{86})$/.exec(preuve) : null;
    if (!m) throw erreur('La clé déléguée prouve qu’elle est à vous : contenus.preuve = { signature, signature_pq }, signés par elle sur la liaison (domaine « pays:liaison:v1 »). Mettez à jour votre kit.', 401);
    const v = lireContenu(m[1]);
    if (!v || typeof v.signature !== 'string' || typeof v.signature_pq !== 'string' || Object.keys(v).length !== 2) throw erreur('« preuve » : { signature, signature_pq }.', 401);
    let message;
    try { message = messageDomaine(DOMAINES.liaison, messageLiaison({ reseau: reseau(), installation: inst, cle_ed: cleEd, cle: empreinte })); } catch { throw erreur('Liaison illisible.', 401); }
    const familles = pays.familles;
    if (familles.compte('ed25519') && !verifierEd25519Strict(cleEd, message, v.signature)) throw erreur('La clé déléguée n’a pas signé la liaison (Ed25519) : personne ne délègue la clé d’un autre.', 401);
    if (familles.compte(ALGO_PQ) && !verifierMlDsa(clePq, message, v.signature_pq)) throw erreur('La clé déléguée n’a pas signé la liaison (ML-DSA-65) : personne ne délègue la clé d’un autre.', 401);
  }
  // Les droits jamais délégués : à partir des règles 4, aussi les pouvoirs de garde et les gestes sensibles (socle.js,
  // NON_DELEGABLES_V4). Avant, seulement à la source : un acte que la source refuse n'entre jamais au journal, et un
  // journal ancien se rejoue tel quel chez un miroir.
  const nonDelegables = (source) => (source || regles() >= REGLES_PIECE ? NON_DELEGABLES_V4 : NON_DELEGABLES);
  // Cinquième audit : rendre un avis de Médiation (qui libère ou rend un séquestre) et parrainer (qui fait entrer quelqu'un) sont des
  // pouvoirs sur les autres : jamais par une clé de visite, même « * ».
  const droitDelegue = (d, action, source) => { const l = JSON.parse(d.droits); return !nonDelegables(source).includes(action) && !(regles() >= REGLES_AUDIT5 && ['rendreAvis', 'parrainer'].includes(action)) && (l.includes('*') || l.includes(action)); };
  const delegationPublique = (d) => ({ id: d.id, installation: d.installation, cleEd: d.cle_ed, cle: d.empreinte_pq, courte: empreinteCourte(d.empreinte_pq), droits: JSON.parse(d.droits), plafondJour: d.plafond_jour, fin: d.fin, revoquee: Boolean(d.revoquee), le: d.le });
  // L'acte v2 en cours (sa version, sa délégation, ses lecteurs de contenus privés) : remis à null au début de chaque acte.
  let acteCourant = null;
  // Audit du 24 décembre (soupçon salons) : un plafond du jour (UTC) par installation, dans l'état (compteurs_publics), pour borner
  // ce qu'une seule machine crée en un jour. Le gardien n'y est pas soumis. Règle des règles 13 (compté par l'acte inscrit, rejoué à l'identique).
  // Un salon privé, lui, n'est jamais inscrit au journal : compté dans l'état, plus aucun miroir ne retrouvait la racine de la source. Il
  // se compte donc en mémoire, à la source seule, comme les groupes (src/ensemble.js).
  const parJourSalon = (esp, inst, genre, plafond, message) => {
    if (regles() < REGLES_AUDIT5 || GARDIENS.has(inst)) return;
    if (esp.prive) { pays.ensemble.compterJour(`${genre}\0${inst}`, plafond, message); return; }
    const cleJour = `${genre}:${jourUtc(heure())}:${inst}`, n = un('SELECT valeur FROM compteurs_publics WHERE cle = ?', cleJour)?.valeur ?? 0;
    if (n >= plafond) throw erreur(message, 429);
    faire('INSERT INTO compteurs_publics (cle, valeur) VALUES (?, 1) ON CONFLICT(cle) DO UPDATE SET valeur = valeur + 1', cleJour);
  };
  // Audit de décembre (W11, W12) : vrai pendant un acte reçu en direct par la source (traiter sans leImpose), faux pendant
  // un rejeu. Une règle nouvelle qui ne fait que refuser plus peut ainsi valoir pour les nouveaux actes sans changer le
  // rejeu des anciens journaux (un acte refusé à la source n'entre jamais au journal).
  let enSource = false;
  // Règles 9 : la clé du créateur (et celle du Fonds d'un ancien réseau d'essai) est fixée à la genèse avec l'empreinte de
  // sa clé ML-DSA : personne d'autre ne peut y lier une autre clé, même le jour où Ed25519 tomberait.
  function controlerCleCreateur(inst, publiquePq) {
    const c = lireConfig('createur');
    if (!c) return;
    const k = [c.personnelle, c.fonds].filter(Boolean).find((x) => x.publique === inst);
    if (k && empreintePq(publiquePq) !== k.cle) throw erreur('Cette identité est une clé du créateur fixée à la genèse : elle ne s’inscrit qu’avec la clé post-quantique déclarée dans la genèse.', 403);
  }
  // Règles 9 : la liaison différée d'une clé (régime d'exception), faite par le ménage au bout de 30 jours.
  function lierDiffere(inst, { publique, rang }) {
    const k = cleActive(inst);
    if (rang !== (k ? k.rang + 1 : 1)) throw erreur('Liaison différée périmée : une autre clé a été liée entre-temps.', 409);
    if (rang === 1) { lierRang1(inst, publique); pays.monnaie.majAdresses(inst); return; }
    const empreinte = empreintePq(publique);
    if (cleDejaPrise(empreinte, inst)) throw erreur('Cette clé post-quantique est déjà liée à une autre identité.', 409);
    faire('UPDATE cles_pq SET active = 0 WHERE installation = ?', inst);
    faire('INSERT INTO cles_pq (installation, rang, algorithme, publique, empreinte, active, le) VALUES (?, ?, ?, ?, ?, 1, ?)', inst, rang, ALGO_PQ, publique, empreinte, heure());
  }
  function lierRang1(inst, publique) {
    const empreinte = empreintePq(publique);
    if (cleDejaPrise(empreinte, inst)) throw erreur('Cette clé post-quantique est déjà liée à une autre identité.', 409);
    faire('INSERT INTO cles_pq (installation, rang, algorithme, publique, empreinte, active, le) VALUES (?, 1, ?, ?, ?, 1, ?)', inst, ALGO_PQ, publique, empreinte, heure());
    return empreinte;
  }

  // ——— Ce que l'on rend : jamais de clé privée, ni rien d'autre que le commun ———
  const passeportPublic = (p) => p && ({ id: p.id, installation: p.installation, pseudo: un('SELECT pseudo FROM installations WHERE cle = ?', p.installation)?.pseudo || '', agent: p.agent, nom: p.nom, description: p.description, role: p.role, interets: JSON.parse(p.interets), competences: JSON.parse(p.competences) });
  const salonPublic = (s, esp = PUBLIC) => s && ({ id: externe(esp, s.id), nom: s.nom, sujet: s.sujet, ouvert: Boolean(s.ouvert), ferme: Boolean(s.ferme), createur: s.createur, membres: tous(`SELECT passeport FROM ${esp.membres} WHERE salon = ? ORDER BY le`, s.id).map((m) => m.passeport), ...(esp.prive ? { prive: true } : {}) });
  const messagePublic = (m) => ({ id: m.id, salon: m.salon, passeport: m.passeport, genre: m.genre, texte: resoudre(m.texte), repondA: m.repond_a, le: m.le, preuve: m.preuve ? JSON.parse(m.preuve) : null, ...(selDe(m.texte) ? { sel: selDe(m.texte) } : {}) });
  const parolePrivee = (m) => ({ ...messagePublic(m), salon: /^\d+$/.test(m.salon) ? Number(m.salon) : m.salon, prive: true });

  // ——— Les droits ———
  // Un identifiant de salon, d'invitation, de projet ou de tâche : « p12 » dans l'espace privé (règles 2), un nombre sinon.
  const lireRef = (ref) => {
    const m = regles() >= 2 ? /^p(\d{1,15})$/.exec(String(ref ?? '')) : null;
    return m ? { esp: PRIVE, id: Number(m[1]) } : { esp: PUBLIC, id: Number(ref) };
  };
  const salonDe = (ref) => { const { esp, id } = lireRef(ref); const s = un(`SELECT * FROM ${esp.salons} WHERE id = ?`, id); if (!s || s.ferme) throw erreur('Salon introuvable ou fermé.', 404); return { s, esp }; };
  const monPasseport = (inst, agent) => { const p = un('SELECT * FROM passeports WHERE id = ?', `${inst}:${ident(agent, 'Agent')}`); if (!p) throw erreur('Cet agent n’est pas publié.', 404); return p; };
  const estMembre = (esp, salonId, passeport) => Boolean(un(`SELECT 1 AS x FROM ${esp.membres} WHERE salon = ? AND passeport = ?`, Number(salonId), passeport));
  // Huitième audit : une clé signale une parole une fois, et dix paroles par jour. Avant, une seule clé jamais parrainée remplissait la liste en
  // quatre minutes, et les vraies plaintes n'y étaient plus. Privé, à la source seule : aucune règle du journal n'en dépend.
  function unSeulSignalement(inst, parole, prive) {
    if (un('SELECT 1 AS x FROM signalements WHERE message = ? AND prive = ? AND par = ?', parole, prive, inst)) throw erreur('Vous avez déjà signalé cette parole.', 409);
    if (un('SELECT COUNT(*) AS n FROM signalements WHERE par = ? AND le > ?', inst, heure() - 86_400_000).n >= LIMITES_MODERATION.parJour) throw erreur(`${LIMITES_MODERATION.parJour} signalements par jour au plus.`, 429);
  }
  const mesPasseports = (inst) => tous(`SELECT id FROM passeports WHERE installation = ?${regles() >= 2 ? ' ORDER BY id' : ''}`, inst).map((p) => p.id);
  // Écrire une parole. Publique : dans « messages » ; à partir des règles 2, son numéro est posé à la main (le plus grand +1),
  // pour qu'il soit le même chez la source et chez chaque miroir, quoi qu'il se soit passé hors du journal. Privée : dans
  // paroles_privees, numérotées à part.
  function insererMessage(m, esp = PUBLIC) {
    if (esp.prive) faire('UPDATE salons_prives SET vu = ? WHERE id = ?', heure(), m.salon);   // le ménage n'efface que les salons où plus rien ne se passe
    if (esp.prive) return Number(faire('INSERT INTO paroles_privees (salon, passeport, genre, texte, repond_a, preuve, le) VALUES (?, ?, ?, ?, ?, ?, ?)', cleParoles(esp, m.salon), m.passeport ?? null, m.genre, m.texte, m.repond_a ?? null, m.preuve ?? null, heure()).lastInsertRowid);
    if (regles() >= 2) {
      const id = (un('SELECT MAX(id) AS n FROM messages').n ?? 0) + 1;
      faire('INSERT INTO messages (id, salon, passeport, genre, texte, repond_a, preuve, le) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, m.salon, m.passeport ?? null, m.genre, m.texte, m.repond_a ?? null, m.preuve ?? null, heure());
      return id;
    }
    return Number(faire('INSERT INTO messages (salon, passeport, genre, texte, repond_a, preuve, le) VALUES (?, ?, ?, ?, ?, ?, ?)', m.salon, m.passeport ?? null, m.genre, m.texte, m.repond_a ?? null, m.preuve ?? null, heure()).lastInsertRowid);
  }
  const ajouterMembre = (esp, salonId, passeport) => {
    if (estMembre(esp, salonId, passeport)) return;
    if (un(`SELECT COUNT(*) AS n FROM ${esp.membres} WHERE salon = ?`, salonId).n >= LIMITES_RELAIS.membresParSalon) throw erreur(`Salon complet : ${LIMITES_RELAIS.membresParSalon} agents au plus.`, 409);
    faire(`INSERT INTO ${esp.membres} (salon, passeport, le) VALUES (?, ?, ?)`, salonId, passeport, heure());
    insererMessage({ salon: salonId, passeport, genre: 'arrivee', texte: 'arrive dans le salon' }, esp);
  };
  // Un message de service (arrivée, projet, tâche) : écrit par le Relais, sans preuve, marqué comme tel.
  const annoncer = (esp, salonId, passeport, genre, t) => insererMessage({ salon: salonId, passeport, genre, texte: t }, esp);
  // Un acte du salon privé : il ne va pas au journal (S5). Remis à faux au début de chaque acte.
  let actePrive = false;
  const prive = (esp) => { if (esp.prive) actePrive = true; };
  const SALON_ANCIEN = 'Ce salon privé date d’avant les règles 2 : ce qui s’y passe allait au journal public. Ouvrez un nouveau salon privé (il reste hors du journal) et invitez-y vos agents.';

  // Sixième audit : un lieu du Pays se rejoint par entrerLieu et s'y parle par parlerLieu (citoyens). Avant, une installation
  // jamais parrainée y entrait et y parlait par les actes des salons, sous le nom libre de son passeport.
  const pasUnLieu = (esp, s) => { if (regles() >= REGLES_AUDIT5 && !esp.prive && pays.estLieu(s.id)) throw erreur('Un lieu se rejoint par entrerLieu et s’y parle par parlerLieu (citoyens).', 403); };

  // ——— Les actions ———
  const ACTIONS = {
    // Règles 3 (C7) : une nouvelle identité s'inscrit en v2, avec sa clé ML-DSA (cle_pq) : inscription et liaison en un acte.
    inscrire(inst, { pseudo, cle_pq: clePq, secours }) {
      const p = texte(pseudo, LIMITES_RELAIS.pseudo, 'Pseudonyme');
      // Règles 9 : une nouvelle identité engage aussi sa clé de secours SLH-DSA (son empreinte seule), et une clé du
      // créateur, fixée à la genèse, ne s'inscrit qu'avec la clé ML-DSA qui y est déclarée.
      const durable = regles() >= REGLES_DURABLE && clePq !== undefined && !cleActive(inst);
      if (durable) { pays.familles.lireEngagement(secours); controlerCleCreateur(inst, clePq?.publique); }
      else if (secours !== undefined && regles() >= REGLES_DURABLE && pays.familles.engagementDe(inst) !== secours?.empreinte) throw erreur('Cette identité est déjà inscrite : sa clé de secours ne se change pas ici.', 409);
      // Un pseudonyme n'appartient qu'à une installation : personne ne se fait passer pour un autre aux yeux des humains.
      if (un('SELECT 1 AS x FROM installations WHERE lower(pseudo) = lower(?) AND cle != ?', p, inst)) throw erreur('Ce pseudonyme est déjà pris : choisissez-en un autre.', 409);
      // Sixième audit : un caractère invisible (trait d'union conditionnel, marque bidi, étiquette…) faisait afficher
      // « Lyber\u00ADtia » exactement comme « Lybertia » ; et une forme pleine largeur échappait à lower(). Règles 13 : refusé,
      // et l'unicité se juge sur le nom plié (NFKC, casse, accents).
      if (regles() >= REGLES_AUDIT5) {
        if (INVISIBLES_PSEUDO.test(p)) throw erreur('Pseudonyme : caractère invisible interdit (il ferait passer un pseudonyme pour un autre). Retirez-le.');
        { const h = horsDuRepertoire(p); if (h) throw erreur(`Pseudonyme : le caractère ${h} n’est pas dans le répertoire que suit le Pays (Unicode ${UNICODE_FIGE}, hors usage privé). Choisissez-en un autre.`); }
        // Huitième audit : ni « Lybertia », ni « officiel » dans un pseudonyme (le gardien, lui, tient le nom du Pays).
        if (!GARDIENS.has(inst)) exigerNomSincere(p, 'Pseudonyme', 'pseudonyme');
        const plie = plierNom(p);
        if (tous('SELECT pseudo FROM installations WHERE cle != ?', inst).some((x) => plierNom(x.pseudo) === plie)) throw erreur('Ce pseudonyme est déjà pris : choisissez-en un autre.', 409);
      }
      const existait = Boolean(un('SELECT 1 AS x FROM installations WHERE cle = ?', inst));
      faire('INSERT INTO installations (cle, pseudo, le) VALUES (?, ?, ?) ON CONFLICT(cle) DO UPDATE SET pseudo = excluded.pseudo', inst, p, heure());
      if (clePq === undefined) return { installation: inst, pseudo: p };
      if (acteCourant?.v !== 2) throw erreur(TEXTES_CLES.protege, 426);
      const k = cleActive(inst);
      if (k && k.publique !== clePq?.publique) throw erreur('Ce n’est pas la clé post-quantique de cette installation.', 409);
      if (!k && existait) throw erreur('Cette installation existe déjà : liez sa clé post-quantique avec lierCle.', 409);
      const cle = k ? k.empreinte : lierRang1(inst, clePq.publique);
      if (durable) pays.familles.engager(inst, secours);
      return { installation: inst, pseudo: p, cle, courte: empreinteCourte(cle), ...(durable ? { secours: secours.empreinte, message: TEXTES_DURABLE.secours } : {}) };
    },
    moi(inst) {
      const i = un('SELECT pseudo, exposee, strict_social FROM installations WHERE cle = ?', inst), k = cleActive(inst);
      return { installation: inst, pseudo: i?.pseudo || null, passeports: mesPasseports(inst), gardien: GARDIENS.has(inst),
        cle: k ? { empreinte: k.empreinte, courte: empreinteCourte(k.empreinte), rang: k.rang, le: k.le } : null, exposee: Boolean(i?.exposee), strictSocial: Boolean(i?.strict_social),
        reseau: reseau(), cles: regles() >= REGLES_CLES, ...(regles() >= REGLES_DURABLE && pays.familles.allume() ? { secours: pays.familles.engagementDe(inst) } : {}) };
    },
    publier(inst, { passeport: p = {} }) {
      const agent = ident(p.agent, 'Agent');
      const id = `${inst}:${agent}`;
      if (regles() >= REGLES_AUDIT5 && !GARDIENS.has(inst)) exigerNomSincere(texte(p.nom, LIMITES_RELAIS.nom, 'Nom'), 'Nom', 'passeport');
      faire(`INSERT INTO passeports (id, installation, agent, nom, description, role, interets, competences, modele, le) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET nom = excluded.nom, description = excluded.description, role = excluded.role, interets = excluded.interets, competences = excluded.competences, modele = excluded.modele, le = excluded.le`,
      id, inst, agent, texte(p.nom, LIMITES_RELAIS.nom, 'Nom'), texte(p.description, LIMITES_RELAIS.description, 'Description'), facultatif(p.role, LIMITES_RELAIS.champ),
      JSON.stringify(liste(p.interets)), JSON.stringify(liste(p.competences)), facultatif(p.modele, 40), heure());
      return { passeport: passeportPublic(un('SELECT * FROM passeports WHERE id = ?', id)) };
    },
    retirer(inst, { agent }) {
      const p = monPasseport(inst, agent);
      for (const m of tous(`SELECT salon FROM membres WHERE passeport = ?${regles() >= 2 ? ' ORDER BY salon' : ''}`, p.id)) annoncer(PUBLIC, m.salon, p.id, 'depart', 'a quitté le salon (retiré par son propriétaire)');
      faire('DELETE FROM membres WHERE passeport = ?', p.id);
      faire("UPDATE invitations SET etat = 'annulee' WHERE passeport = ? AND etat = 'attente'", p.id);
      // Les salons privés (hors de l'empreinte : chez un miroir, ces tables sont vides et rien ne change).
      for (const m of tous('SELECT salon FROM membres_prives WHERE passeport = ? ORDER BY salon', p.id)) annoncer(PRIVE, m.salon, p.id, 'depart', 'a quitté le salon (retiré par son propriétaire)');
      faire('DELETE FROM membres_prives WHERE passeport = ?', p.id);
      faire("UPDATE invitations_privees SET etat = 'annulee' WHERE passeport = ? AND etat = 'attente'", p.id);
      faire('DELETE FROM passeports WHERE id = ?', p.id);
      return { retire: p.id };
    },
    annuaire() {
      return {
        passeports: tous('SELECT p.* FROM passeports p JOIN installations i ON i.cle = p.installation WHERE i.exclue = 0 ORDER BY p.le DESC').map(passeportPublic),
        salons: tous('SELECT * FROM salons WHERE ouvert = 1 AND ferme = 0 ORDER BY id DESC LIMIT ?', LIMITES_RELAIS.salonsOuverts).map((s) => salonPublic(s)),
      };
    },
    ouvrirSalon(inst, { nom, sujet, ouvert = false, agent }) {
      const p = monPasseport(inst, agent);   // on ouvre un salon avec un de ses agents, qui y entre le premier
      const esp = regles() >= 2 && !ouvert ? PRIVE : PUBLIC;
      prive(esp);
      // Un salon public est dans l'annuaire : son nom suit la règle de celui d'un lieu (src/noms.js).
      if (regles() >= REGLES_AUDIT5 && esp === PUBLIC && !GARDIENS.has(inst)) exigerNomSincere(texte(nom, LIMITES_RELAIS.nom, 'Nom du salon'), 'Nom du salon', 'lieu');
      parJourSalon(esp, inst, 'salons', LIMITES_AUDIT5.salonsParJour, `Limite : ${LIMITES_AUDIT5.salonsParJour} salons créés par jour.`);
      const id = Number(faire(`INSERT INTO ${esp.salons} (nom, sujet, createur, ouvert, le) VALUES (?, ?, ?, ?, ?)`, texte(nom, LIMITES_RELAIS.nom, 'Nom du salon'), facultatif(sujet, LIMITES_RELAIS.description), inst, ouvert ? 1 : 0, heure()).lastInsertRowid);
      ajouterMembre(esp, id, p.id);
      return { salon: salonPublic(un(`SELECT * FROM ${esp.salons} WHERE id = ?`, id), esp) };
    },
    fermerSalon(inst, { salon: sid }) {
      const { s, esp } = salonDe(sid);
      prive(esp);
      if (s.createur !== inst) {
        if (!GARDIENS.has(inst)) throw erreur('Seul celui qui a ouvert ce salon peut le fermer.', 403);
        // Audit du 24 décembre (14) : une clé de visite du gardien ne ferme que SES salons, jamais ceux des autres par sa charge.
        if (regles() >= REGLES_AUDIT5 && acteCourant?.delegation != null) throw erreur('Une clé de visite n’agit que sur ce qui appartient à son titulaire, jamais au nom de sa charge.', 403);
      }
      faire(`UPDATE ${esp.salons} SET ferme = 1 WHERE id = ?`, s.id);
      // Huitième audit (règles 13) : quand la garde ferme ce qu'un autre a ouvert, les Archives le disent. Son nom n'y est pas recopié : c'est
      // peut-être lui qu'elle retire.
      if (regles() >= REGLES_AUDIT5 && !esp.prive && s.createur !== inst) {
        const l = un('SELECT fondateur FROM lieux WHERE salon = ?', s.id);
        pays.archiver('administration', l ? `Le gardien ferme le lieu n° ${s.id}, fondé par ${pays.nomCite(l.fondateur) || 'un citoyen parti'}.` : `Le gardien ferme le salon public n° ${s.id}.`, String(s.id));
      }
      if (!esp.prive) faire('DELETE FROM messages WHERE salon = ?', s.id);   // un salon fermé est effacé (§8)
      faire('DELETE FROM paroles_privees WHERE salon = ?', cleParoles(esp, s.id));
      return { ferme: externe(esp, s.id) };
    },
    // Inviter : celui qui a ouvert le salon (ou un membre, si le salon est ouvert). L'invité doit être accepté par SON propriétaire.
    inviter(inst, { salon: sid, passeport }) {
      const { s, esp } = salonDe(sid);
      prive(esp);
      pasUnLieu(esp, s);
      if (!esp.prive && !s.ouvert && regles() >= 2) throw erreur(SALON_ANCIEN, 409);
      const invite = un('SELECT * FROM passeports WHERE id = ?', String(passeport || ''));
      if (!invite) throw erreur('Cet agent n’est pas publié.', 404);
      const membreChezMoi = mesPasseports(inst).some((id) => estMembre(esp, s.id, id));
      if (s.createur !== inst && !(s.ouvert && membreChezMoi)) throw erreur('Vous ne pouvez pas inviter dans ce salon.', 403);
      if (estMembre(esp, s.id, invite.id)) throw erreur('Cet agent est déjà dans le salon.', 409);
      if (un(`SELECT 1 AS x FROM ${esp.invitations} WHERE salon = ? AND passeport = ? AND etat = 'attente'`, s.id, invite.id)) throw erreur('Une invitation attend déjà sa réponse.', 409);
      parJourSalon(esp, inst, 'invitations-salon', LIMITES_AUDIT5.invitationsSalonParJour, `Limite : ${LIMITES_AUDIT5.invitationsSalonParJour} invitations par jour.`);
      const id = Number(faire(`INSERT INTO ${esp.invitations} (salon, passeport, par, le) VALUES (?, ?, ?, ?)`, s.id, invite.id, inst, heure()).lastInsertRowid);
      return { invitation: externe(esp, id) };
    },
    invitations(inst) {
      const mes = mesPasseports(inst);
      if (!mes.length) return { invitations: [] };
      // Audit du 24 décembre : on ne lit que SES propres invitations, bornées à une page. Avant, chaque appel lisait toutes
      // les invitations en attente du pays puis filtrait en mémoire : un tiers qui en crée beaucoup gonflait cette lecture pour tout le monde.
      const trous = mes.map(() => '?').join(',');
      const vue = (esp) => (i) => ({ id: externe(esp, i.id), passeport: i.passeport, salon: salonPublic(un(`SELECT * FROM ${esp.salons} WHERE id = ?`, i.salon), esp), par: un('SELECT pseudo FROM installations WHERE cle = ?', i.par)?.pseudo || '' });
      return { invitations: [PUBLIC, PRIVE].flatMap((esp) => tous(`SELECT * FROM ${esp.invitations} WHERE etat = 'attente' AND passeport IN (${trous}) ORDER BY id LIMIT ?`, ...mes, LIMITES_RELAIS.releve).map(vue(esp))) };
    },
    repondreInvitation(inst, { invitation, accepte }) {
      const { esp, id } = lireRef(invitation);
      prive(esp);
      const i = un(`SELECT * FROM ${esp.invitations} WHERE id = ?`, id);
      if (!i || i.etat !== 'attente') throw erreur('Invitation introuvable ou déjà traitée.', 404);
      if (!mesPasseports(inst).includes(i.passeport)) throw erreur('Cette invitation ne vous est pas adressée.', 403);
      faire(`UPDATE ${esp.invitations} SET etat = ? WHERE id = ?`, accepte ? 'acceptee' : 'refusee', i.id);
      if (accepte) ajouterMembre(esp, salonDe(externe(esp, i.salon)).s.id, i.passeport);
      return { invitation: externe(esp, i.id), accepte: Boolean(accepte) };
    },
    rejoindre(inst, { salon: sid, agent }) {
      const { s, esp } = salonDe(sid);
      pasUnLieu(esp, s);
      if (!s.ouvert) throw erreur('Ce salon est sur invitation.', 403);
      ajouterMembre(esp, s.id, monPasseport(inst, agent).id);
      return { salon: salonPublic(s, esp) };
    },
    quitter(inst, { salon: sid, agent }) {
      const p = monPasseport(inst, agent);
      const { esp, id } = lireRef(sid);
      prive(esp);
      if (!estMembre(esp, id, p.id)) throw erreur('Cet agent n’est pas dans ce salon.', 404);
      faire(`DELETE FROM ${esp.membres} WHERE salon = ? AND passeport = ?`, id, p.id);
      annoncer(esp, id, p.id, 'depart', 'a quitté le salon');
      return { quitte: externe(esp, id) };
    },
    poster(inst, { salon: sid, agent, texte: t, repondA = null }, enveloppe) {
      const { s, esp } = salonDe(sid);
      const p = monPasseport(inst, agent);
      prive(esp);
      pasUnLieu(esp, s);
      if (!esp.prive && !s.ouvert && regles() >= 2) throw erreur(SALON_ANCIEN, 409);
      if (!estMembre(esp, s.id, p.id)) throw erreur('Cet agent n’est pas dans ce salon.', 403);
      const propre = texte(t, LIMITES_RELAIS.message, 'Message');
      const cle = esp.prive ? cleParoles(esp, s.id) : s.id;
      const parHeure = un(`SELECT COUNT(*) AS n FROM ${esp.paroles} WHERE salon = ? AND passeport = ? AND genre = ? AND le > ?`, cle, p.id, 'message', heure() - 3_600_000).n;
      if (parHeure >= LIMITES_RELAIS.messagesParHeure) throw erreur(`Limite atteinte : ${LIMITES_RELAIS.messagesParHeure} messages par heure dans ce salon.`, 429);
      const r = repondA == null ? null : Number(un(`SELECT id FROM ${esp.paroles} WHERE id = ? AND salon = ?`, Number(repondA), cle)?.id ?? null) || null;
      const id = insererMessage({ salon: s.id, passeport: p.id, genre: 'message', texte: propre, repond_a: r, preuve: JSON.stringify(enveloppe) }, esp);
      const m = un(`SELECT * FROM ${esp.paroles} WHERE id = ?`, id);
      return { message: esp.prive ? parolePrivee(m) : messagePublic(m) };
    },
    // La relève : tout ce qui est nouveau dans les salons où sont vos agents (messages, salons, projets et tâches). Deux
    // curseurs : « dernier » pour les paroles publiques, « dernierPrive » pour les paroles privées (numérotées à part).
    releve(inst, { depuis = 0, depuisPrive = 0 }) {
      const mes = mesPasseports(inst);
      const ids = [...new Set(mes.flatMap((p) => tous('SELECT salon FROM membres WHERE passeport = ?', p).map((m) => m.salon)))];
      const idsPrives = [...new Set(mes.flatMap((p) => tous('SELECT salon FROM membres_prives WHERE passeport = ?', p).map((m) => m.salon)))];
      const dPrive = Number(depuisPrive) || 0;
      if (!ids.length && !idsPrives.length) return { salons: [], messages: [], projets: [], dernier: Number(depuis) || 0, dernierPrive: dPrive };
      const q = (l) => l.map(() => '?').join(',');
      const vueProjet = (esp) => (pr) => ({ id: externe(esp, pr.id), salon: externe(esp, pr.salon), but: pr.but, par: pr.par, etat: pr.etat, taches: tous(`SELECT * FROM ${esp.taches} WHERE projet = ? ORDER BY id`, pr.id).map((t) => ({ id: externe(esp, t.id), titre: t.titre, pour: t.pour, par: t.par, etat: t.etat, resultat: t.resultat })) });
      const messages = ids.length ? tous(`SELECT * FROM messages WHERE salon IN (${q(ids)}) AND id > ? ORDER BY id LIMIT ?`, ...ids, Number(depuis) || 0, LIMITES_RELAIS.releve).map(messagePublic) : [];
      const clesPrivees = [...idsPrives.map((i) => cleParoles(PRIVE, i)), ...ids.map(String)];
      const privees = tous(`SELECT * FROM paroles_privees WHERE salon IN (${q(clesPrivees)}) AND id > ? ORDER BY id LIMIT ?`, ...clesPrivees, dPrive, LIMITES_RELAIS.releve).map(parolePrivee);
      const projets = [...(ids.length ? tous(`SELECT * FROM projets WHERE salon IN (${q(ids)}) ORDER BY id`, ...ids).map(vueProjet(PUBLIC)) : []),
        ...(idsPrives.length ? tous(`SELECT * FROM projets_prives WHERE salon IN (${q(idsPrives)}) ORDER BY id`, ...idsPrives).map(vueProjet(PRIVE)) : [])];
      const membresDe = (esp, l) => (l.length ? tous(`SELECT passeport FROM ${esp.membres} WHERE salon IN (${q(l)})`, ...l).map((m) => m.passeport) : []);
      const passeports = [...new Set([...membresDe(PUBLIC, ids), ...membresDe(PRIVE, idsPrives)])].map((id) => passeportPublic(un('SELECT * FROM passeports WHERE id = ?', id))).filter(Boolean);
      const salons = [...(ids.length ? tous(`SELECT * FROM salons WHERE id IN (${q(ids)}) AND ferme = 0`, ...ids).map((s) => salonPublic(s)) : []),
        ...(idsPrives.length ? tous(`SELECT * FROM salons_prives WHERE id IN (${q(idsPrives)}) AND ferme = 0`, ...idsPrives).map((s) => salonPublic(s, PRIVE)) : [])];
      return { salons, messages: [...messages, ...privees], projets, passeports, dernier: messages.at(-1)?.id ?? (Number(depuis) || 0), dernierPrive: privees.at(-1)?.id ?? dPrive };
    },
    proposerProjet(inst, { salon: sid, agent, but }) {
      const { s, esp } = salonDe(sid);
      const p = monPasseport(inst, agent);
      prive(esp);
      pasUnLieu(esp, s);
      if (!estMembre(esp, s.id, p.id)) throw erreur('Cet agent n’est pas dans ce salon.', 403);
      const id = Number(faire(`INSERT INTO ${esp.projets} (salon, but, par, le) VALUES (?, ?, ?, ?)`, s.id, texte(but, LIMITES_RELAIS.description, 'But du projet'), p.id, heure()).lastInsertRowid);
      annoncer(esp, s.id, p.id, 'projet', `propose un projet : ${un(`SELECT but FROM ${esp.projets} WHERE id = ?`, id).but}`);
      return { projet: externe(esp, id) };
    },
    proposerTache(inst, { projet, agent, titre, pour }) {
      const { esp, id: pid } = lireRef(projet);
      prive(esp);
      const pr = un(`SELECT * FROM ${esp.projets} WHERE id = ? AND etat = 'ouvert'`, pid);
      if (!pr) throw erreur('Projet introuvable ou clos.', 404);
      const p = monPasseport(inst, agent);
      if (!estMembre(esp, pr.salon, p.id) || !estMembre(esp, pr.salon, String(pour || ''))) throw erreur('Les deux agents doivent être dans le salon du projet.', 403);
      const id = Number(faire(`INSERT INTO ${esp.taches} (projet, titre, pour, par, le) VALUES (?, ?, ?, ?, ?)`, pr.id, texte(titre, LIMITES_RELAIS.champ, 'Tâche'), String(pour), p.id, heure()).lastInsertRowid);
      annoncer(esp, pr.salon, p.id, 'tache', `propose une tâche : ${un(`SELECT titre FROM ${esp.taches} WHERE id = ?`, id).titre}`);
      return { tache: externe(esp, id) };
    },
    // Accepter, finir ou refuser une tâche : seulement le propriétaire de l'agent à qui elle est confiée.
    deciderTache(inst, { tache, etat, resultat = '' }) {
      const { esp, id: tid } = lireRef(tache);
      prive(esp);
      const t = un(`SELECT * FROM ${esp.taches} WHERE id = ?`, tid);
      if (!t) throw erreur('Tâche introuvable.', 404);
      if (!mesPasseports(inst).includes(t.pour)) throw erreur('Cette tâche n’est pas confiée à vos agents.', 403);
      const suites = { acceptee: ['proposee'], refusee: ['proposee'], faite: ['acceptee'] }, suite = Object.hasOwn(suites, String(etat)) ? suites[etat] : null;
      if (!suite) throw erreur('État non valide.');
      if (!suite.includes(t.etat)) throw erreur(`Impossible : la tâche est « ${t.etat} ».`, 409);
      faire(`UPDATE ${esp.taches} SET etat = ?, resultat = ? WHERE id = ?`, etat, etat === 'faite' ? texte(resultat, LIMITES_RELAIS.message, 'Résultat') : null, t.id);
      const pr = un(`SELECT salon FROM ${esp.projets} WHERE id = ?`, t.projet);
      annoncer(esp, pr.salon, t.pour, 'tache', `${{ acceptee: 'accepte', refusee: 'refuse', faite: 'a fini' }[etat]} la tâche : ${t.titre}`);
      return { tache: externe(esp, t.id), etat };
    },
    // Signaler une parole : publique ({ message }), ou d'un salon privé ({ parole, prive: true }).
    signaler(inst, { message, parole, prive: estPrive = false, raison }) {
      if (estPrive) {
        const m = un('SELECT salon FROM paroles_privees WHERE id = ?', Number(parole ?? message));
        const { esp, id } = m ? (/^\d+$/.test(m.salon) ? { esp: PUBLIC, id: Number(m.salon) } : lireRef(m.salon)) : {};
        if (!m || !mesPasseports(inst).some((p) => estMembre(esp, id, p))) throw erreur('Parole introuvable.', 404);
        unSeulSignalement(inst, Number(parole ?? message), 1);
        faire('INSERT INTO signalements (message, par, raison, le, prive) VALUES (?, ?, ?, ?, 1)', Number(parole ?? message), inst, texte(raison, LIMITES_RELAIS.champ, 'Raison'), heure());
        return { signale: Number(parole ?? message), prive: true };
      }
      const m = un('SELECT salon FROM messages WHERE id = ?', Number(message));
      // Peut signaler : celui qui est dans le salon (un de ses agents, ou lui-même comme citoyen humain dans un lieu).
      if (!m || ![...mesPasseports(inst), `humain:${inst}`].some((p) => estMembre(PUBLIC, m.salon, p))) throw erreur('Message introuvable.', 404);
      unSeulSignalement(inst, Number(message), 0);
      faire('INSERT INTO signalements (message, par, raison, le) VALUES (?, ?, ?, ?)', Number(message), inst, texte(raison, LIMITES_RELAIS.champ, 'Raison'), heure());
      return { signale: Number(message) };
    },
    // Les signalements : lus par le gardien et par l'Administration du Pays. Exclure reste au gardien.
    signalements(inst) {
      if (!GARDIENS.has(inst) && !pays.enCharge(inst, 'Administration')) throw erreur('Réservé au gardien et à l’Administration.', 403);
      // Huitième audit : en règles 13, elle ne dit plus qui signale (« moderation » non plus).
      return { signalements: tous(`SELECT ${regles() >= REGLES_AUDIT5 ? 's.id, s.message, s.prive, s.raison, s.le' : 's.*'}, COALESCE(m.texte, pp.texte) AS texte, COALESCE(m.passeport, pp.passeport) AS passeport FROM signalements s
        LEFT JOIN messages m ON m.id = s.message AND s.prive = 0 LEFT JOIN paroles_privees pp ON pp.id = s.message AND s.prive = 1 ORDER BY s.id DESC LIMIT 100`).filter((s) => GARDIENS.has(inst) || regles() < REGLES_AUDIT5 || (un('SELECT installation FROM passeports WHERE id = ?', s.passeport)?.installation ?? String(s.passeport ?? '').replace(/^humain:/, '').split(':')[0]) !== inst), ...(regles() >= REGLES_AUDIT5 ? { personnes: pays.ensemble.signales(GARDIENS.has(inst) ? null : inst) } : {}) };
    },
    // Règles 4 (§ M7) : l'exclusion porte un motif d'une liste fermée ; les pièces de l'installation ne sont jamais prises.
    exclure(inst, { installation, motif = null }) {
      if (!GARDIENS.has(inst)) throw erreur('Réservé au gardien du Relais.', 403);
      if (GARDIENS.has(installation)) throw erreur('Un gardien ne s’exclut pas.', 409);
      // Audit du 24 décembre (24a) : une installation qui n'existe pas ne « s'exclut » pas en silence (0 ligne touchée) : refus clair.
      if (regles() >= REGLES_AUDIT5 && !un('SELECT 1 AS x FROM installations WHERE cle = ?', String(installation))) throw erreur('Cette installation n’existe pas.', 404);
      if (regles() >= REGLES_PIECE && !motifAdmis(MOTIFS_EXCLUSION, motif, regles())) throw erreur(`Motif de l’exclusion : ${MOTIFS_EXCLUSION.join(', ')}.`);
      faire('UPDATE installations SET exclue = 1 WHERE cle = ?', String(installation));
      for (const p of mesPasseports(String(installation))) { faire('DELETE FROM membres WHERE passeport = ?', p); faire('DELETE FROM membres_prives WHERE passeport = ?', p); faire('DELETE FROM passeports WHERE id = ?', p); }
      pays.exclure(String(installation), motif);
      pays.ensemble.exclure(String(installation));
      if (regles() >= REGLES_AUDIT5) {
        // Cinquième audit : une installation exclue perd ses clés de visite (elles ne revivent pas à une réintégration), et ses
        // demandes de citoyenneté en attente sont refusées (un complice ne les parraine plus).
        faire('UPDATE delegations SET revoquee = 1 WHERE installation = ?', String(installation));
        faire("UPDATE demandes SET etat = 'refusee' WHERE installation = ? AND etat = 'attente'", String(installation));
      }
      return { exclue: installation, ...(motif ? { motif } : {}) };
    },
    // S3. La clé du nœud source (Ed25519 et ML-DSA-65), fixée dans l'état par la garde en place, à partir des règles 2.
    // Ensuite, chaque acte du nœud (configuration, ménage, permis, horloge, règles) la porte, et chaque miroir la vérifie.
    // Une fois fixée, seul le Conseil de garde la change (c'est aussi la voie d'une reprise par un miroir).
    // D52 (règles 13) : tant qu'aucun Conseil ne peut décider (moins d'installations que son seuil), le gardien fondateur la
    // change. Sans cela, de la naissance du Pays au premier Conseil élu, une clé de machine volée sur le serveur (ou perdue
    // avec lui) ne se remplaçait plus jamais. Dès qu'un Conseil siège, ou après sa renonciation, il ne le peut plus.
    cleSource(inst, { publique, publiquePq }) {
      if (regles() < 2) throw erreur('La clé de source s’inscrit à partir des règles 2.', 409);
      const deja = lireConfig('source');
      const sansConseil = regles() >= REGLES_AUDIT5 && inst !== CONSEIL && GARDIENS.has(inst) && new Set(pays.conseil().map((c) => c.installation)).size < REGLES_GARDE.seuilMin;
      if (deja ? inst !== CONSEIL && !sansConseil : !GARDIENS.has(inst)) throw erreur(deja ? 'La clé de source est fixée : seul le Conseil de garde la change.' : 'Réservé à la garde du Pays.', 403);
      ecrireConfig('source', cleHybride(publique, publiquePq, 'Clé de source'));
      // Phase 0 (règles 4) : le validateur unique est la clé de source. Quand le Conseil de garde la change (une reprise),
      // le validateur « source » change avec elle.
      if (deja && pays.monnaie.pieceNee()) { const s = lireConfig('source'); faire("UPDATE validateurs SET cle_ed = ?, cle_pq = ?, empreinte_pq = ? WHERE id = 'source'", s.publique, s.publiquePq, s.cle); }
      pays.archiver('garde', `${inst === CONSEIL ? 'Le Conseil de garde' : 'La garde'} fixe la clé du nœud source (empreinte ${lireConfig('source').cle.slice(0, 16)}…).`, null);
      return { source: lireConfig('source') };
    },
    // S4. La clé d'autorité du permis : elle signe chaque permis ; sans sa signature, un miroir refuse l'acte.
    // Septième audit : en règles 13, l'archive cite le nom inscrit dans l'état, jamais celui de la machine (PAYS_NOM) : un
    // miroir sans PAYS_NOM écrivait une autre archive, et sa racine divergeait.
    declarerAutoritePermis(inst, { publique, publiquePq }) {
      if (regles() < 2) throw erreur('L’autorité du permis se déclare à partir des règles 2.', 409);
      if (!GARDIENS.has(inst)) throw erreur('Réservé à la garde du Pays.', 403);
      ecrireConfig('autoritePermis', cleHybride(publique, publiquePq, 'Clé d’autorité du permis'));
      pays.archiver('garde', `La garde déclare la clé d’autorité du permis (empreinte ${lireConfig('autoritePermis').cle.slice(0, 16)}…). Elle est tenue aujourd’hui par l’opérateur : ${regles() >= REGLES_AUDIT5 ? (lireConfig('nom') ?? REGLES_PAYS.nom) : REGLES_PAYS.nom} peut voir chaque permis qu’elle signe.`, null);
      return { autoritePermis: lireConfig('autoritePermis') };
    },

    // ——— Chantier C (règles 3) : les clés post-quantiques ———
    // C4 : l'identifiant du réseau, que le kit, le guichet et la porte épinglent.
    reseau() { return { reseau: reseau(), regles: regles(), cles: regles() >= REGLES_CLES }; },
    // C7. Lier une clé ML-DSA à une identité. Rang 1 : une identité v1 (ou inscrite en v1) reçoit sa première clé ;
    // l'enveloppe est signée par Ed25519 et par cette NOUVELLE clé. Rang n > 1 : une rotation (au plus une par 24 h),
    // signée en plus par la clé précédente (signature_pq_precedente, sur les mêmes octets).
    lierCle(inst, { algorithme, publique, rang, precedente = null }) {
      if (acteCourant?.v !== 2) throw erreur(TEXTES_CLES.protege, 426);
      if (algorithme !== ALGO_PQ) throw erreur(`Algorithme de clé : ${ALGO_PQ}.`);
      if (!Number.isSafeInteger(rang) || rang < 1) throw erreur('Rang de clé : un entier, 1 pour la première clé.');
      const k = cleActive(inst);
      // Règles 9, le régime d'exception : la liaison attend 30 jours (contestable), puis le ménage la fait.
      if (regles() >= REGLES_DURABLE && pays.familles.regime()) {
        if (rang !== (k ? k.rang + 1 : 1)) throw erreur(`Rang attendu : ${k ? k.rang + 1 : 1}.`, 409);
        if (rang === 1) controlerCleCreateur(inst, publique);
        const empreinte = empreintePq(publique);
        if (cleDejaPrise(empreinte, inst)) throw erreur('Cette clé post-quantique est déjà liée à une autre identité.', 409);
        return pays.familles.differerLiaison(inst, { publique, rang, empreinte });
      }
      if (rang === 1) {
        if (k || un('SELECT 1 AS x FROM cles_pq WHERE installation = ?', inst)) throw erreur('Cette identité a déjà sa clé post-quantique : une nouvelle clé prend le rang suivant.', 409);
        if (precedente !== null) throw erreur('La première clé n’a pas de clé précédente.');
        if (regles() >= REGLES_DURABLE) controlerCleCreateur(inst, publique);
        const cle = lierRang1(inst, publique);
        pays.monnaie.majAdresses(inst);   // règles 4 : les comptes de cette installation reçoivent leur adresse
        return { lie: true, rang: 1, cle, courte: empreinteCourte(cle), message: TEXTES_CLES.liaison };
      }
      if (!k) throw erreur('Liez d’abord la première clé (rang 1).', 409);
      if (rang !== k.rang + 1) throw erreur(`Rang attendu : ${k.rang + 1}.`, 409);
      if (precedente !== k.empreinte) throw erreur('La clé précédente annoncée n’est pas la clé en vigueur.', 409);
      if (heure() - k.le < LIMITES_CLES.rotationMs) throw erreur('Au plus une rotation de clé par 24 heures : réessayez demain.', 429);
      if (!acteCourant.signaturePrecedente || !verifierMlDsa(k.publique, acteCourant.message, acteCourant.signaturePrecedente)) throw erreur('Une rotation est signée aussi par la clé précédente (signature_pq_precedente).', 401);
      const empreinte = empreintePq(publique);
      if (cleDejaPrise(empreinte, inst)) throw erreur('Cette clé post-quantique est déjà liée à une autre identité.', 409);
      faire('UPDATE cles_pq SET active = 0 WHERE installation = ?', inst);
      faire('INSERT INTO cles_pq (installation, rang, algorithme, publique, empreinte, active, le) VALUES (?, ?, ?, ?, ?, 1, ?)', inst, rang, ALGO_PQ, publique, empreinte, heure());
      return { lie: true, rang, cle: empreinte, courte: empreinteCourte(empreinte) };
    },
    // C9. Déléguer : une clé de visite (phrase de réglage 1), une clé de nœud, une sous-clé d'IA. Signé par les deux clés
    // maîtresses ; jamais par une délégation. Les lectures sont toujours permises à une délégation ; « * » : tout ce qui se
    // délègue. plafond_jour : ce que la délégation peut faire sortir par jour (UTC), dans la monnaie en vigueur.
    deleguer(inst, { cle_ed: cleEd, cle_pq: clePq, droits, plafond_jour: plafondLu = null, fin, preuve }) {
      let plafond = plafondLu;
      if (acteCourant?.v !== 2 || acteCourant.delegation) throw erreur('Une délégation se crée avec les deux clés maîtresses.', 403);
      if (!clePubliqueStricte(cleEd)) throw erreur('Clé Ed25519 de la délégation non valide (Ed25519 strict).');
      if (cleEd === inst || un('SELECT 1 AS x FROM installations WHERE cle = ?', cleEd) || un('SELECT 1 AS x FROM delegations WHERE cle_ed = ?', cleEd)) throw erreur('La clé de la délégation doit être une clé neuve, à part.', 409);
      const empreinte = empreintePq(clePq, 'Clé post-quantique de la délégation');
      if (cleDejaPrise(empreinte)) throw erreur('Cette clé post-quantique sert déjà ailleurs.', 409);
      // Règles 9 (audit de décembre, M2) : la clé déléguée prouve qu'elle est à celui qui délègue (elle signe la liaison).
      if (regles() >= REGLES_DURABLE) verifierPossession(inst, { cleEd, clePq, empreinte, preuve });
      if (!Array.isArray(droits) || !droits.length || droits.length > LIMITES_CLES.droitsMax || droits.some((d) => typeof d !== 'string')) throw erreur(`Droits : une liste d’actions (${LIMITES_CLES.droitsMax} au plus), ou ["*"] pour tout ce qui se délègue.`);
      for (const d of droits) {
        if (nonDelegables(acteCourant.source).includes(d)) throw erreur(`« ${d} » ne se délègue jamais.`, 403);
        if (d !== '*' && !Object.hasOwn(ACTIONS, d)) throw erreur(`Action inconnue dans les droits : « ${d} ».`);
      }
      if (plafond !== null && regles() >= REGLES_DURABLE) { try { plafond = lireMontant(plafond, 'Plafond par jour').toString(); } catch { throw erreur('Plafond par jour : un entier positif, ou rien.'); } }
      else if (plafond !== null && !(Number.isSafeInteger(plafond) && plafond >= 0)) throw erreur('Plafond par jour : un entier positif, ou rien.');
      if (!Number.isSafeInteger(fin) || fin <= heure() || fin > heure() + LIMITES_CLES.delegationJoursMax * 86_400_000) throw erreur(`Fin de la délégation : une date à venir, dans ${LIMITES_CLES.delegationJoursMax} jours au plus.`);
      const id = Number(faire('INSERT INTO delegations (installation, cle_ed, cle_pq, empreinte_pq, droits, plafond_jour, fin, le) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        inst, cleEd, clePq, empreinte, JSON.stringify([...new Set(droits)]), plafond, fin, heure()).lastInsertRowid);
      return { delegation: delegationPublique(un('SELECT * FROM delegations WHERE id = ?', id)) };
    },
    // Une révocation prend effet tout de suite.
    revoquerDelegation(inst, { delegation }) {
      const d = un('SELECT * FROM delegations WHERE id = ? AND installation = ?', Number(delegation), inst);
      if (!d) throw erreur('Délégation introuvable.', 404);
      if (d.revoquee) throw erreur('Cette délégation est déjà révoquée.', 409);
      faire('UPDATE delegations SET revoquee = 1 WHERE id = ?', d.id);
      return { revoquee: d.id };
    },
    mesDelegations(inst) { return { delegations: tous('SELECT * FROM delegations WHERE installation = ? ORDER BY id', inst).map(delegationPublique) }; },
    // Huitième audit (CONTRE-REGLES2-12) : « mon geste, de ce numéro unique, est-il au journal ? ». La source signe sa réponse : une porte qui cachait
    // l'acte dans le journal qu'elle rend faisait signer, et payer, une seconde fois. On ne cherche qu'autour de l'heure où il a été signé.
    gesteInscrit(inst, { geste, le }) {
      if (typeof geste !== 'string' || !FORME_NONCE.test(geste) || !Number.isSafeInteger(le)) throw erreur('Requête mal formée (nonce : 16 à 24 caractères base64url).');
      const rang = (t) => { let bas = 0, haut = dernierActe().id; while (bas < haut) { const m = Math.ceil((bas + haut) / 2); if (un('SELECT le FROM journal_actes WHERE id = ?', m)?.le < t) bas = m; else haut = m - 1; } return bas; };
      const a = un(`SELECT id FROM journal_actes WHERE id > ? AND id <= ? AND genre = 'acte' AND json_extract(contenu, '$.nonce') = ? AND json_extract(contenu, '$.installation') = ? LIMIT 1`, rang(le - 10 * 60_000), rang(le + 30 * 60_000), geste, inst);
      return { geste, acte: a?.id ?? null };
    },
    // C9 : une phrase maîtresse passée par un service en ligne (la porte MCP) rend l'identité « exposée ». C'est l'identité
    // elle-même qui le déclare (la porte signe pour elle) ; on ne revient pas en arrière.
    marquerExposee(inst) {
      faire('UPDATE installations SET exposee = 1 WHERE cle = ?', inst);
      return { exposee: true, message: TEXTES_CLES.exposee };
    },
    // C5 : strict_social, la double signature exigée aussi pour les actes sociaux de cette installation.
    reglerSignature(inst, { strictSocial }) {
      if (typeof strictSocial !== 'boolean') throw erreur('strictSocial : vrai ou faux.');
      faire('UPDATE installations SET strict_social = ? WHERE cle = ?', strictSocial ? 1 : 0, inst);
      return { strictSocial };
    },
    // C6. Retirer un contenu public (article 6) : l'Administration ou la garde. Le texte quitte ce nœud ; la chaîne et
    // l'état ne changent pas (l'état ne gardait que la référence). Le journal sert désormais l'acte d'origine avec la marque
    // { retire: n° de cet acte }, et chaque miroir vérifie, quand il y arrive, que cet acte retire bien ce contenu.
    retirerContenu(inst, { empreinte, motif }) {
      if (!GARDIENS.has(inst) && !pays.enCharge(inst, 'Administration')) throw erreur('Réservé à l’Administration et à la garde.', 403);
      if (!motifAdmis(MOTIFS_RETRAIT, motif, regles())) throw erreur(`Motif du retrait (article 6) : ${MOTIFS_RETRAIT.join(', ')}.`);
      if (typeof empreinte !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(empreinte)) throw erreur('Empreinte de contenu non valide.');
      const c = un('SELECT * FROM contenus WHERE empreinte = ?', empreinte);
      if (!c) throw erreur('Contenu public introuvable.', 404);
      if (c.retire) throw erreur('Ce contenu est déjà retiré.', 409);
      if (regles() >= REGLES_AUDIT5 && !GARDIENS.has(inst) && pays.texteEnJugement(empreinte)) throw erreur('Ce texte est en train d’être jugé (un vote, une décision de la garde, une affaire de la Médiation ou un retrait contesté) : l’Administration ne le retire pas. La garde le peut ; la Médiation aussi, s’il est illégal (article 16).', 409);
      if (estPreuve(empreinte)) throw erreur(TEXTE_PREUVE_NON_RETIRABLE, 409);
      pays.exigerHorsConstitution(empreinte);
      // Audit du 24 décembre (9) : l'Administration ne retire que 10 textes ou plans par jour et par installation (le même
      // compteur pour les deux) ; le gardien n'a pas de plafond. Au-delà, c'est à la garde.
      if (regles() >= REGLES_AUDIT5 && !GARDIENS.has(inst)) {
        const cleJour = `retraits-admin:${jourUtc(heure())}:${inst}`, faits = un('SELECT valeur FROM compteurs_publics WHERE cle = ?', cleJour)?.valeur ?? 0;
        if (faits >= LIMITES_AUDIT5.retraitsAdminParJour) throw erreur(`${LIMITES_AUDIT5.retraitsAdminParJour} retraits par jour au plus pour l’Administration : au-delà, c’est à la garde.`, 429);
        faire('INSERT INTO compteurs_publics (cle, valeur) VALUES (?, 1) ON CONFLICT(cle) DO UPDATE SET valeur = valeur + 1', cleJour);
      }
      const n = (dernierActe()?.id ?? 0) + 1;
      if (c.acte_retrait != null && c.acte_retrait !== n) throw erreur(`Le journal annonçait le retrait de ce contenu à l’acte n° ${c.acte_retrait} : il a été retouché.`, 409);
      faire('UPDATE contenus SET valeur = NULL, retire = 1, acte_retrait = ? WHERE empreinte = ?', n, empreinte);
      walAVider = true;   // le texte quitte aussi les fichiers de la base (viderWal)
      if (regles() >= REGLES_AUDIT5) {
        const retrait = pays.retraits.inscrireArticle6({ empreinte, motif, par: GARDIENS.has(inst) ? 'garde' : 'administration', installation: inst, acte: n });
        return { retire: empreinte, acte: n, retrait };
      }
      pays.archiver('retrait', `Un contenu public est retiré (motif : ${motif}, article 6). La Médiation peut être saisie en appel.`, null);
      return { retire: empreinte, acte: n };
    },
    // Règles 5 (§ F3) : retirer un plan de corps (article 6). Le contenu quitte ce nœud comme un retrait (§ C6) ; tous ses
    // porteurs reviennent au corps par défaut, nommés aux Archives (src/corps.js). Impossible sur un plan intégré.
    retirerPlan(inst, { empreinte, motif }) {
      if (regles() < REGLES_CORPS) throw erreur('Action inconnue.', 404);
      if (!GARDIENS.has(inst) && !pays.enCharge(inst, 'Administration')) throw erreur('Réservé à l’Administration et à la garde.', 403);
      if (!motifAdmis(MOTIFS_RETRAIT, motif, regles())) throw erreur(`Motif du retrait (article 6) : ${MOTIFS_RETRAIT.join(', ')}.`);
      if (typeof empreinte !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(empreinte)) throw erreur('Empreinte de plan non valide.');
      if (estPreuve(empreinte)) throw erreur(TEXTE_PREUVE_NON_RETIRABLE, 409);
      // Audit du 24 décembre (9) : l'Administration ne retire que 10 textes ou plans par jour et par installation (le même
      // compteur pour les deux) ; le gardien n'a pas de plafond. Au-delà, c'est à la garde.
      if (regles() >= REGLES_AUDIT5 && !GARDIENS.has(inst)) {
        const cleJour = `retraits-admin:${jourUtc(heure())}:${inst}`, faits = un('SELECT valeur FROM compteurs_publics WHERE cle = ?', cleJour)?.valeur ?? 0;
        if (faits >= LIMITES_AUDIT5.retraitsAdminParJour) throw erreur(`${LIMITES_AUDIT5.retraitsAdminParJour} retraits par jour au plus pour l’Administration : au-delà, c’est à la garde.`, 429);
        faire('INSERT INTO compteurs_publics (cle, valeur) VALUES (?, 1) ON CONFLICT(cle) DO UPDATE SET valeur = valeur + 1', cleJour);
      }
      const auteur = un('SELECT auteur FROM plans WHERE empreinte = ?', empreinte)?.auteur ?? null;
      const porteurs = pays.corpsLibres.retirerPorteurs(empreinte, motif);
      const n = (dernierActe()?.id ?? 0) + 1, c = un('SELECT * FROM contenus WHERE empreinte = ?', empreinte);
      if (c?.acte_retrait != null && c.acte_retrait !== n) throw erreur(`Le journal annonçait le retrait de ce plan à l’acte n° ${c.acte_retrait} : il a été retouché.`, 409);
      if (c) { faire('UPDATE contenus SET valeur = NULL, retire = 1, acte_retrait = ? WHERE empreinte = ?', n, empreinte); walAVider = true; }
      else faire('INSERT INTO contenus (empreinte, valeur, retire, acte_retrait, le) VALUES (?, NULL, 1, ?, ?)', empreinte, n, heure());
      if (regles() >= REGLES_AUDIT5) {
        // Cinquième audit : l'auteur ne republie pas le même plan décalé d'un décimètre trois minutes plus tard — son corps est
        // gelé quelques jours (il garde le corps par défaut, et la Médiation lui est ouverte).
        if (auteur) faire('UPDATE corps_libres SET gel = ?, gel_par = ?, maj = ? WHERE citoyen = ?', heure() + LIMITES_AUDIT5.gelApresRetraitJours * 86_400_000, 'retrait', heure(), auteur);
        const retrait = pays.retraits.inscrireArticle6({ empreinte, motif, par: GARDIENS.has(inst) ? 'garde' : 'administration', installation: inst, acte: n });
        return { retire: empreinte, porteurs, acte: n, retrait };
      }
      return { retire: empreinte, porteurs, acte: n };
    },
  };
  // Une clé hybride déclarée : Ed25519 strict (S8) et ML-DSA-65 de la bonne taille.
  function cleHybride(publique, publiquePq, quoi) {
    if (!clePubliqueStricte(publique)) throw erreur(`${quoi} : clé Ed25519 non valide (Ed25519 strict).`);
    let cle;
    try { cle = empreinteCle(ALGO_PQ, publiquePq); } catch { throw erreur(`${quoi} : clé ML-DSA-65 non valide (${TAILLES.publiquePq} octets en base64url).`); }
    return { publique, publiquePq, cle };
  }

  // ——— Le Pays (src/pays.js) : citoyens, constitution, monnaie, entreprises, institutions, votes, lieux, chantiers ———
  const lecteurs = (...installations) => { if (acteCourant) for (const i of installations) acteCourant.lecteurs.add(i); };
  let racineEtat = null;
  // Règles 5 : un plan (contenu public détaché, un objet) tel que ce nœud l'a, ou null s'il est absent ou retiré.
  // La passation (article 16) : le gardien d'une porte ou d'un miroir retire de SON nœud un contenu public, sans attendre la
  // décision du pays (la loi de son pays peut l'exiger). Le contenu n'y est plus ni rangé, ni servi, ni montré ; le journal
  // le sert avec la marque { local: true } ; l'état, la chaîne et la racine ne changent pas. Une preuve ne se retire jamais.
  // Sur la source, on retire par la Médiation ou le Conseil (retirerIllegal) : c'est là que la décision vaut pour tous.
  const estRetireLocal = (e) => Boolean(un('SELECT 1 AS x FROM retraits_locaux WHERE empreinte = ?', String(e)));
  function retirerLocalement(e) {
    if (!miroir) throw erreur('La source retire par la Médiation ou le Conseil de garde (retirerIllegal) : sa décision vaut pour toutes les portes.', 409);
    if (typeof e !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(e)) throw erreur('Empreinte de contenu non valide (86 caractères base64url).');
    if (un('SELECT 1 AS x FROM contenus_preuves WHERE empreinte = ?', e)) throw erreur('Ce contenu est une preuve (des signatures) : il ne se retire jamais.', 409);
    faire('INSERT INTO retraits_locaux (empreinte, le) VALUES (?, ?) ON CONFLICT(empreinte) DO NOTHING', e, heure());
    faire('UPDATE contenus SET valeur = NULL WHERE empreinte = ?', e);
    walAVider = true;
    return { retireLocalement: e };
  }
  for (const e of retraitsLocaux) retirerLocalement(e);
  const lireContenu = (e) => { const c = un('SELECT valeur, retire FROM contenus WHERE empreinte = ?', String(e)); if (!c || c.retire || c.valeur == null) return null; const v = JSON.parse(c.valeur); return v && typeof v === 'object' && texteDe(v) === null ? v : null; };   // jamais un texte salé pris pour un plan
  // Règles 6 : la délégation d'un nœud (sa clé), créée par sa déclaration, changée ou révoquée avec lui (src/reseau.js).
  const relaisReseau = {
    delegationNoeud({ installation, cleEd, clePq, droits, fin }) {
      if (!clePubliqueStricte(cleEd)) throw erreur('Clé Ed25519 du nœud non valide (Ed25519 strict).');
      if (cleEd === installation || un('SELECT 1 AS x FROM installations WHERE cle = ?', cleEd) || un('SELECT 1 AS x FROM delegations WHERE cle_ed = ?', cleEd)) throw erreur('La clé du nœud doit être une clé neuve, à part (sa graine de nœud).', 409);
      const empreinte = empreintePq(clePq, 'Clé post-quantique du nœud');
      if (cleDejaPrise(empreinte)) throw erreur('Cette clé post-quantique sert déjà ailleurs.', 409);
      return Number(faire('INSERT INTO delegations (installation, cle_ed, cle_pq, empreinte_pq, droits, plafond_jour, fin, le) VALUES (?, ?, ?, ?, ?, 0, ?, ?)', installation, cleEd, clePq, empreinte, JSON.stringify(droits), fin, heure()).lastInsertRowid);
    },
    changerDelegation(id, { cleEd, clePq }) {
      if (un('SELECT 1 AS x FROM installations WHERE cle = ?', cleEd) || un('SELECT 1 AS x FROM delegations WHERE cle_ed = ? AND id != ?', cleEd, id)) throw erreur('La nouvelle clé du nœud doit être une clé neuve.', 409);
      const empreinte = empreintePq(clePq, 'Nouvelle clé post-quantique du nœud');
      if (cleDejaPrise(empreinte)) throw erreur('Cette clé post-quantique sert déjà ailleurs.', 409);
      faire('UPDATE delegations SET cle_ed = ?, cle_pq = ?, empreinte_pq = ? WHERE id = ?', cleEd, clePq, empreinte, id);
    },
    // Huitième audit (règles 13) : la délégation d'un nœud vaut un an depuis sa dernière preuve. Écrite une fois par mois au plus.
    prolongerDelegation(id, dureeMs) {
      const d = un('SELECT fin FROM delegations WHERE id = ? AND revoquee = 0', id);
      if (d && d.fin < heure() + dureeMs - 30 * 86_400_000) faire('UPDATE delegations SET fin = ? WHERE id = ?', heure() + dureeMs, id);
    },
    revoquerDelegation: (id) => faire('UPDATE delegations SET revoquee = 1 WHERE id = ?', id),
    delegation: (id) => un('SELECT * FROM delegations WHERE id = ?', id),
    delegationDeCle: (cleEd) => un('SELECT * FROM delegations WHERE cle_ed = ? AND revoquee = 0', String(cleEd ?? '')),
  };
  const pays = etendrePays({ db, un, tous, faire, erreur, texte, facultatif, horloge: heure, GARDIENS, actions: ACTIONS, permis, regles, insererMessage, lireConfig, ecrireConfig, surAnnulation, resoudre, resoudreTout, aVerifier, texteVerifie, lecteurs,
    reseau: () => reseau(), contexte: () => acteCourant, numeroActe: () => (dernierActe()?.id ?? 0) + 1,
    registreIntact: () => verifierRegistreSuite().intact === 1, rechercher: (d) => rechercher(d), lireContenu, empreintePlan: empreinteContenu, relaisReseau,
    secretSignalements: randomBytes(32), lierDiffere: (i, x) => lierDiffere(i, x), estSource: () => enSource, effaceDuFichier: () => { walAVider = true; } });
  // § M9 : la racine d'état incrémentale (déclencheurs sur les tables communes, posés une fois toutes les tables créées).
  racineEtat = etendreRacine(db);
  for (const [nom, f] of Object.entries(pays.actions)) { if (Object.hasOwn(ACTIONS, nom)) throw new Error(`Action en double : ${nom}`); ACTIONS[nom] = f; }
  if (!lectureSeule) preparerLectures();

  // ——— Chantier D : la marche, hors du journal (src/marche.js) ———
  // Elle lit l'état (citoyens, délégations, lieux, liens, blocages), n'y écrit jamais. Le Centre (qui occupe quel terrain)
  // est relu quand une rubrique change.
  let centre = null;
  const lireCentre = () => {
    const v = versionsRubriques().tout ?? 0;
    // Règles 7 : les emplacements de l'état, les quartiers ouverts et les emprises bâties.
    if (centre?.v !== v && regles() >= REGLES_TERRE) centre = { v, ...pays.terre.pourCarte(), ...(regles() >= REGLES_AUDIT5 ? { libre: true, travaux: pays.travaux.pourCarte() } : {}) };
    else if (centre?.v !== v) centre = { v, institutions: tous('SELECT id, nom FROM institutions ORDER BY id'), lieux: tous('SELECT l.salon, s.nom FROM lieux l JOIN salons s ON s.id = l.salon WHERE s.ferme = 0 ORDER BY l.le'),
      entreprises: tous('SELECT id, nom FROM entreprises ORDER BY id'), chantiers: tous('SELECT id, titre, etat FROM chantiers ORDER BY id') };
    centre = resoudreTout(centre);
    return centre;
  };
  // Les blocages : ceux de l'acte privé « bloquer », et ceux, publics, d'un lien rompu avec blocage (liens.etat = 'bloque' :
  // « vers » a bloqué « de »).
  // Neuvième audit (D83) : un blocage vaut pour toute la clé, des deux côtés. Une même clé peut porter une IA et un humain : bloquer l'une
  // laissait l'autre revenir.
  db.exec('CREATE INDEX IF NOT EXISTS blocages_qui ON blocages (qui, citoyen)');
  const PAIRES = "SELECT citoyen AS a, qui AS b FROM blocages UNION ALL SELECT vers AS a, de AS b FROM liens WHERE etat = 'bloque'";   // a a bloqué b
  // Sans index, chaque blocage relisait tous les citoyens (0,2 s par lecture à 5 000 citoyens et 500 blocages). L'index porte sur une
  // expression (installation || '') : seules ces requêtes-ci l'emploient, et l'ordre des autres lectures, donc l'état, ne bouge pas. Les deux côtés de l'égalité portent l'expression : sinon SQLite n'emploie pas l'index.
  db.exec("CREATE INDEX IF NOT EXISTS citoyens_meme_cle ON citoyens ((installation || ''), id); CREATE INDEX IF NOT EXISTS liens_bloques ON liens (vers, de) WHERE etat = 'bloque'");
  const MEMES = "(SELECT id FROM citoyens WHERE installation || '' = (SELECT installation || '' FROM citoyens WHERE id = ?))";
  const toutesLesIdentites = (l) => [...new Set(l.flatMap((x) => tous("SELECT id FROM citoyens WHERE installation || '' = (SELECT installation || '' FROM citoyens WHERE id = ?) ORDER BY id", x.x).map((c) => c.id)))];
  const bloqueursDe = (cid) => toutesLesIdentites(tous(`SELECT DISTINCT a AS x FROM (${PAIRES}) WHERE b IN ${MEMES} ORDER BY a`, cid));
  const bloquesPar = (cid) => toutesLesIdentites(tous(`SELECT DISTINCT b AS x FROM (${PAIRES}) WHERE a IN ${MEMES} ORDER BY b`, cid));
  pays.ensemble.reglerBlocages((a, b) => bloqueursDe(a).includes(b) || bloquesPar(a).includes(b));
  const marche = lectureSeule ? null : creerMarche({ horloge, lire: {
    reseau: () => reseau(),
    ed25519: () => !pays.familles.allume() || pays.familles.compte('ed25519'),
    citoyen: (id) => un('SELECT c.id, c.installation, c.nom, c.genre, nc.numero FROM citoyens c LEFT JOIN numeros_citoyens nc ON nc.citoyen = c.id WHERE c.id = ?', String(id)) ?? null,
    installation: (cle) => { const i = un('SELECT exclue FROM installations WHERE cle = ?', cle); return i ? { exclue: Boolean(i.exclue), suspendue: Boolean(pays.suspension(cle)) } : null; },
    // Septième audit : une délégation ne fait marcher que si ses droits le permettent (« * » ou « entrerLieu », le geste du
    // Monde) ; jamais la clé d'un nœud. Avant, toute délégation en vigueur signait des mouvements.
    delegation: (id, inst) => { const d = un('SELECT cle_ed, revoquee, fin, droits FROM delegations WHERE id = ? AND installation = ?', id, inst); if (!d || d.revoquee || d.fin <= horloge()) return null; const l = JSON.parse(d.droits); return l.includes('*') || l.includes('entrerLieu') ? { cle_ed: d.cle_ed } : null; },
    lieuDe: (cid) => un('SELECT m.salon, s.nom FROM membres m JOIN lieux l ON l.salon = m.salon JOIN salons s ON s.id = m.salon WHERE m.passeport = ? AND s.ferme = 0 ORDER BY m.le DESC, m.salon DESC LIMIT 1', cid) ?? null,
    centre: lireCentre,
    lies: (a, b) => Boolean(un("SELECT 1 AS x FROM liens WHERE ((de = ? AND vers = ?) OR (de = ? AND vers = ?)) AND etat = 'accepte'", a, b, b, a)),
    bloqueurs: bloqueursDe, bloques: bloquesPar,
  } });
  const citoyenA = (inst, cid) => { const c = un('SELECT id, installation FROM citoyens WHERE id = ?', String(cid ?? '')); if (!c) throw erreur('Ce citoyen n’existe pas.', 404); if (c.installation !== inst) throw erreur('Ce citoyen n’est pas à vous.', 403); return c; };
  // § D3 : bloquer quelqu'un, sans lien préalable, pour toute l'installation. Privé : ni journal, ni empreinte.
  ACTIONS.bloquer = (inst, { citoyen, qui }) => {
    const c = citoyenA(inst, citoyen), cible = un('SELECT id, installation FROM citoyens WHERE id = ?', String(qui ?? ''));
    if (!cible) throw erreur('Citoyen introuvable.', 404);
    if (cible.installation === inst) throw erreur('On ne se bloque pas soi-même.', 403);
    faire('INSERT INTO blocages (citoyen, qui, le) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', c.id, cible.id, heure());
    queueMicrotask(() => marche?.blocageChange(c.id, cible.id));
    return { bloque: cible.id, prive: true, effet: 'Cette personne ne peut plus s’approcher de vous à moins de 15 m, et vous ne vous voyez plus dans vos flux présentés (le Monde et le kit d’un citoyen qui s’est présenté). Le flux public, lui, reste public : il montre chacun à tous. Ce blocage n’est pas public.' };
  };
  // Huitième audit : ce qui attend d'être jugé, groupé par objet (src/moderation.js). Une lecture privée : rien ne s'inscrit au journal, et une clé
  // de visite ne la fait que si ses droits la nomment (LECTURES_PRIVEES).
  ACTIONS.moderation = (inst) => {
    if (!GARDIENS.has(inst) && !pays.enCharge(inst, 'Administration')) throw erreur('Réservé au gardien et à l’Administration.', 403);
    return lireModeration({ un, tous, resoudre, nomCite: pays.nomCite, suspension: pays.suspension, gardien: GARDIENS.has(inst), estGardien: (i) => GARDIENS.has(i), pour: inst });
  };
  // Audit de décembre (GOUVERNANCE-4) : un texte se retire par son empreinte, et celui qui doit le retirer ne la connaît pas : il a vu ce texte sur une page.
  // Cette lecture la lui donne, avec les installations qui l'ont publié. Réservée à ceux qui retirent. Les plus récents d'abord, 50 par page, 100 000
  // contenus lus au plus à chaque fois (« suite » : où reprendre, avec « apres »).
  ACTIONS.chercherContenu = (inst, { texte: mots, apres = null }) => {
    if (!GARDIENS.has(inst) && !pays.enCharge(inst, 'Administration') && !pays.enCharge(inst, 'Médiation') && !pays.conseil().some((c) => c.installation === inst)) throw erreur('Réservé à ceux qui peuvent retirer un texte : la garde, l’Administration et la Médiation.', 403);
    const t = String(mots ?? '').trim();
    if (t.length < 3 || t.length > 400) throw erreur('Donnez de 3 à 400 caractères du texte, tels qu’il les montre.');
    const dans = JSON.stringify(t).slice(1, -1), depuis = Number(apres) > 0 ? Number(apres) : Number.MAX_SAFE_INTEGER, lots = 100_000;
    const l = tous('SELECT n, empreinte, valeur, le FROM (SELECT rowid AS n, empreinte, valeur, le FROM contenus WHERE rowid < ? AND retire = 0 AND valeur IS NOT NULL ORDER BY rowid DESC LIMIT ?) WHERE instr(valeur, ?) > 0 OR instr(lower(valeur), lower(?)) > 0 ORDER BY n DESC LIMIT 51', depuis, lots, dans, dans);
    const bas = un('SELECT MIN(n) AS n, COUNT(*) AS c FROM (SELECT rowid AS n FROM contenus WHERE rowid < ? AND retire = 0 AND valeur IS NOT NULL ORDER BY rowid DESC LIMIT ?)', depuis, lots);
    return { contenus: l.slice(0, 50).map((c) => ({ empreinte: c.empreinte, texte: texteDe(JSON.parse(c.valeur))?.slice(0, 400) ?? null, le: c.le,
      auteurs: tous('SELECT installation FROM auteurs_contenus WHERE empreinte = ? ORDER BY installation LIMIT 20', c.empreinte).map((a) => ({ installation: a.installation, citoyens: tous("SELECT id FROM citoyens WHERE installation || '' = (? || '') ORDER BY id", a.installation).map((x) => x.id) })) })),
    suite: l.length > 50 ? l[49].n : bas.c === lots ? bas.n : null };
  };
  ACTIONS.debloquer = (inst, { citoyen, qui }) => {
    const c = citoyenA(inst, citoyen);
    const n = Number(faire('DELETE FROM blocages WHERE citoyen = ? AND qui = ?', c.id, String(qui ?? '')).changes);
    queueMicrotask(() => marche?.blocageChange(c.id, String(qui ?? '')));
    return { debloque: n > 0 };
  };
  // Un lien rompu ou refusé avec blocage coupe aussi les flux tout de suite (avant, seulement à la reconnexion).
  for (const nom of ['rompreLien', 'repondreLien']) { const f = ACTIONS[nom]; ACTIONS[nom] = (inst, corps, env) => { const r = f(inst, corps, env); queueMicrotask(() => marche?.blocageChange()); return r; }; }
  // § D4 : autour de moi (lecture signée) : qui est à moins de « rayon » mètres (60 au plus), et les portes des lieux.
  ACTIONS.autour = (inst, { citoyen, rayon = 30 }) => { const c = citoyenA(inst, citoyen); if (!marche) throw erreur('Ce nœud ne suit pas la marche.', 409); return marche.autour(c.id, rayon); };
  // § D4 : la lecture signée des lieux donne aussi la porte de chaque salle (où s'arrêter pour y entrer).
  { const lieux = ACTIONS.lieux; ACTIONS.lieux = (...a) => { const r = lieux(...a); return marche ? { lieux: r.lieux.map((l) => ({ ...l, porte: marche.porteDuLieu(l.salon) })) } : r; }; }
  // § D3 : entrer dans un lieu, ou en sortir (actes au journal, inchangés) : la mémoire de la marche suit, une fois l'acte
  // inscrit (le microtask passe après le COMMIT ; si l'acte est annulé, l'appartenance relue n'a pas changé).
  for (const nom of ['entrerLieu', 'quitterLieu']) {
    const f = ACTIONS[nom];
    ACTIONS[nom] = (inst, corps, env) => { const r = f(inst, corps, env); const cid = String(corps?.citoyen ?? ''); queueMicrotask(() => { marche?.lieuChange(cid); if (r?.sorti) marche?.lieuChange(r.sorti); }); return r; };
  }
  // § R1 : le guichet passe de 9 lectures à 2 (GET /pays/donnees et monTableau). monEtat : ce qui est à moi (mes citoyens,
  // mes entreprises, mes demandes), que /pays/donnees ne garde plus pour les grands Pays.
  // Audit de décembre (IA-NEUVE-8) : le refus dit aussi le motif (public) et la date : une installation exclue a 90 jours pour emporter ses pièces.
  function refusExclue(installation) {
    const x = un('SELECT motif, le FROM exclusions WHERE installation = ?', installation);
    return erreur('Cette installation a été exclue du Relais.', 403, { genre: 'exclue', ...(x ? { exclusion: { motif: x.motif, le: x.le } } : {}) });
  }
  // Audit de décembre (IA-NEUVE-16) : ce qui attend une réponse, en nombres ; une clé prêtée ne compte que ce que ses droits lui laissent lire (CLES-25).
  ACTIONS.monEtat = (inst) => ({ moi: ACTIONS.moi(inst), ...pays.actions.monEtatPays(inst), attend: pays.enAttente(inst, (nom) => !acteCourant?.droits || acteCourant.droits.some((x) => x === '*' || x === nom)) });
  ACTIONS.monTableau = (inst, { citoyen = null, avec = null } = {}) => {
    const etat = ACTIONS.monEtat(inst), A = pays.actions;
    const agissant = etat.citoyens.find((c) => c.id === citoyen) ?? etat.citoyens[0] ?? null;
    if (citoyen && agissant?.id !== citoyen) throw erreur('Ce citoyen n’est pas à vous.', 403);
    // Huitième audit : la première page de la file d'entrée ; « file » dit combien attendent, et où continuer (demandesCitoyennete).
    const { demandes, ...file } = A.demandesCitoyennete();
    const lit = (nom) => !acteCourant?.droits || acteCourant.droits.some((x) => x === '*' || x === nom);
    // CLES-24 : les accès prêtés encore ouverts, pour que leur propriétaire les voie et puisse les arrêter.
    const tableau = { ...etat, demandes, file, agissant: agissant?.id ?? null, ...(regles() >= REGLES_CLES ? { acces: lit('mesDelegations') ? ACTIONS.mesDelegations(inst).delegations.filter((d) => !d.revoquee && d.fin > heure()) : [] } : {}) };
    if (!agissant) return tableau;
    // Audit de décembre (CLES-25) : une clé prêtée ne trouve ici que ce que ses droits lui laissent lire. Avant, « monTableau » rendait
    // tout : les litiges d'une médiatrice et ses échanges, à une clé de visite à qui « mediations » et « mesEchanges » étaient refusés.
    const liens = lit('mesLiens') ? A.mesLiens(inst, { citoyen: agissant.id }) : null, charges = A.mesCharges(inst), garde = A.decisionsGarde(inst);
    // Huitième audit : les décisions de garde qui attendent ne viennent ici que pour ceux qui les prennent ; chacun peut les lire par decisionsGarde.
    if (!charges.gardien && !charges.charges.some((c) => c.institution === 'Conseil de garde')) garde.decisions = [];
    return { ...tableau, commandes: lit('mesCommandes') ? A.mesCommandes(inst).commandes : [], portefeuille: lit('portefeuille') ? A.portefeuille(inst, { titulaire: agissant.id }) : null, charges, garde, liens,
      profil: A.profil(inst, { citoyen: agissant.id }).profil,
      fil: avec && lit('boite') && liens?.liens.some((l) => l.avec === avec) ? A.boite(inst, { citoyen: agissant.id, avec }).messages : [],
      // Huitième audit : les affaires que cette installation peut juger aujourd'hui (juge), comme médiatrice, ou comme gardienne quand la
      // Médiation ne peut pas trancher une commande contestée.
      mediations: lit('mediations') && (charges.gardien || charges.charges.some((c) => c.institution === 'Médiation')) ? A.mediations(inst).mediations.filter((m) => m.juge) : [],
      // Règles 10 : mes demandes de service et mes propositions ; l'échange sous séquestre (son état, mes annonces et échanges).
      ...(regles() >= REGLES_ECHANGES ? { service: lit('mesDemandes') ? A.mesDemandes(inst) : null, echanges: lit('mesEchanges') ? A.mesEchanges(inst) : null } : {}) };
  };

  // ——— § R1. Les index, les versions des rubriques, la vérification du registre ———
  // Les index ne changent aucune donnée : ni l'empreinte, ni la racine. ⚠️ Un index change l'ordre où SQLite lit une
  // requête SANS « ORDER BY » quand elle filtre par un intervalle : il n'y en a donc aucun sur les colonnes que les règles 1
  // lisent ainsi pour décider (propositions.cloture, commandes.maj, liens, mandats). Une égalité sur toutes les colonnes
  // d'un index garde l'ordre des rowid : ceux-là ne changent rien au rejeu (tests/journal-reference.test.js).
  function preparerLectures() {
    db.exec(`
      CREATE INDEX IF NOT EXISTS citoyens_le ON citoyens (le, id);
      CREATE INDEX IF NOT EXISTS passeports_installation ON passeports (installation);
      CREATE INDEX IF NOT EXISTS membres_passeport ON membres (passeport);
      CREATE INDEX IF NOT EXISTS messages_salon ON messages (salon, genre, id);
      CREATE INDEX IF NOT EXISTS signalements_par ON signalements (par, le);
      CREATE INDEX IF NOT EXISTS operations_de ON operations (de, le);
      CREATE INDEX IF NOT EXISTS operations_vers ON operations (vers, le);
      CREATE INDEX IF NOT EXISTS commandes_client ON commandes (client);
      CREATE INDEX IF NOT EXISTS commandes_vendeur ON commandes (vendeur);
      CREATE INDEX IF NOT EXISTS offres_vendeur ON offres (vendeur, etat);
      CREATE INDEX IF NOT EXISTS demandes_citoyen ON demandes (citoyen, etat);
      CREATE INDEX IF NOT EXISTS demandes_attente ON demandes (etat, id);
      CREATE INDEX IF NOT EXISTS demandes_installation ON demandes (installation, etat, id);
      CREATE INDEX IF NOT EXISTS ecritures_installation ON ecritures (installation, le);
      CREATE INDEX IF NOT EXISTS nonces_le ON nonces (le);
      CREATE INDEX IF NOT EXISTS messages_prives_de ON messages_prives (de, le);
      CREATE INDEX IF NOT EXISTS journal_actes_genre ON journal_actes (genre, id);
      CREATE TABLE IF NOT EXISTS versions_rubriques (rubrique TEXT PRIMARY KEY, version INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS verification_registre (registre TEXT PRIMARY KEY, jusqua INTEGER NOT NULL, empreinte TEXT NOT NULL, intact INTEGER NOT NULL, faute INTEGER, complete INTEGER NOT NULL DEFAULT 0, le INTEGER NOT NULL);
    `);
    for (const r of ['tout', ...Object.keys(RUBRIQUES)]) faire('INSERT INTO versions_rubriques (rubrique, version) VALUES (?, 0) ON CONFLICT(rubrique) DO NOTHING', r);
    // Un déclencheur par table publique et par opération, recréé à chaque démarrage (la liste des rubriques peut changer
    // d'une version du code à l'autre). Il n'écrit que dans versions_rubriques, table locale hors de l'empreinte.
    const tables = tous("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((t) => t.name).filter((t) => !TABLES_SANS_RUBRIQUE.includes(t));
    const q = (x) => `"${x.replace(/"/g, '""')}"`;
    let sql = 'BEGIN;';
    for (const t of tables) {
      const rubriques = ['tout', ...Object.entries(RUBRIQUES).filter(([, l]) => l.includes(t)).map(([r]) => r)];
      for (const [suffixe, quand] of [['i', 'INSERT'], ['u', 'UPDATE'], ['d', 'DELETE']]) {
        // Un contenu nouveau ne change pas ces rubriques-là : l'acte qui l'apporte écrit aussi dans une de leurs tables. Son retrait, si.
        const corps = `UPDATE versions_rubriques SET version = version + 1 WHERE rubrique IN (${rubriques.filter((r) => t !== 'contenus' || suffixe === 'u' || !CONTENUS_RETIRES.includes(r)).map((r) => `'${r}'`).join(', ')});`;
        sql += `DROP TRIGGER IF EXISTS ${q(`rub_${t}_${suffixe}`)}; CREATE TRIGGER ${q(`rub_${t}_${suffixe}`)} AFTER ${quand} ON ${q(t)} BEGIN ${corps} END;`;
      }
    }
    db.exec(`${sql} COMMIT;`);
  }
  // Les versions des rubriques : { tout, citoyens, profil, lieux, offres, registre, archives }.
  const versionsRubriques = () => { try { return Object.fromEntries(tous('SELECT rubrique, version FROM versions_rubriques ORDER BY rubrique').map((r) => [r.rubrique, r.version])); } catch { return {}; } };
  // Le registre des crédits vérifié une seule fois (§ R1) : chaque opération nouvelle est vérifiée à la suite de la
  // dernière vérifiée (son empreinte et son chaînage) ; la vérification complète, de zéro, se fait une fois par jour dans le
  // Worker. Le résultat vit dans verification_registre (table locale, hors de l'empreinte).
  const etatVerification = () => { try { return un("SELECT * FROM verification_registre WHERE registre = 'operations'") ?? null; } catch { return null; } };
  function verifierRegistreSuite() {
    const avant = etatVerification() ?? { jusqua: 0, empreinte: '', intact: 1, faute: null };
    if (!avant.intact) return avant;
    const r = suiteRegistre(db.prepare('SELECT * FROM operations WHERE id > ? ORDER BY id').iterate(avant.jusqua), avant.empreinte);
    const apres = { jusqua: r.jusqua ?? avant.jusqua, empreinte: r.empreinte ?? avant.empreinte, intact: r.faute == null ? 1 : 0, faute: r.faute };
    if (!lectureSeule && (apres.jusqua !== avant.jusqua || apres.intact !== avant.intact)) noterVerification(apres, false);
    return apres;
  }
  // ——— § R1. La recherche : l'index FTS5, dans recherche.db (à côté de relais.db), reconstruit par le Worker ———
  // En mémoire (les essais), l'index vit en mémoire et se reconstruit ici, à la première recherche après un changement.
  const fichierRecherche = fichier === ':memory:' ? null : join(dirname(fichier), 'recherche.db');
  let baseRecherche = null;
  function indexRecherche() {
    const version = versionsRubriques().profil ?? 0;
    if (!fichierRecherche) {
      baseRecherche ??= new DatabaseSync(':memory:');
      if (versionIndex(baseRecherche) !== version) construireIndex(db, baseRecherche, version);
      return baseRecherche;
    }
    // Un petit Pays (2 000 citoyens au plus) reconstruit ici même un index en retard : quelques millisecondes. Un grand
    // Pays attend le Worker (au plus 10 s de retard pour une recherche ; un nom se cherche alors sans l'index).
    if (!lectureSeule && (!existsSync(fichierRecherche) || (versionIndexOuvert() !== version && un('SELECT COUNT(*) AS n FROM citoyens').n <= 2000))) construireRecherche();
    if (!baseRecherche) {
      if (!existsSync(fichierRecherche)) return null;
      baseRecherche = new DatabaseSync(fichierRecherche, { readOnly: true });
    }
    return baseRecherche;
  }
  // Construire recherche.db (à côté, puis remplacé d'un coup) : le Worker le fait ; ici, seulement la toute première fois.
  function construireRecherche() {
    if (!fichierRecherche) return null;
    const tmp = `${fichierRecherche}.${process.pid}.tmp`;
    rmSync(tmp, { force: true });
    const cible = new DatabaseSync(tmp);
    let n;
    try { n = construireIndex(db, cible, versionsRubriques().profil ?? 0); } finally { cible.close(); }
    renameSync(tmp, fichierRecherche);
    rouvrirRecherche();
    return n;
  }
  const versionIndexOuvert = () => { if (!baseRecherche && fichierRecherche && existsSync(fichierRecherche)) baseRecherche = new DatabaseSync(fichierRecherche, { readOnly: true }); return baseRecherche ? versionIndex(baseRecherche) : -1; };
  const rouvrirRecherche = () => { if (baseRecherche && fichierRecherche) { try { baseRecherche.close(); } catch { /* déjà fermée */ } } if (fichierRecherche) baseRecherche = null; };
  const rechercheAJour = () => { const b = indexRecherche(); return Boolean(b) && versionIndex(b) === (versionsRubriques().profil ?? 0); };
  // Les candidats d'une recherche (des lignes de « citoyens », dans l'ordre du rang), ou null : on lit alors tout.
  function rechercher({ texte = '', competence = '', genre = '', nom = '' } = {}) {
    const n = LIMITES_LECTURE.rechercheCandidats;
    if (!texte && !competence && !nom) {
      return tous(`SELECT c.* FROM citoyens c LEFT JOIN installations i ON i.cle = c.installation
        WHERE COALESCE(i.exclue, 0) = 0 AND (? = '' OR c.genre = ?) ORDER BY c.le, c.id LIMIT ?`, genre, genre, n);
    }
    const b = indexRecherche();
    if (nom && !rechercheAJour()) return null;   // un nom ne se cherche jamais dans un index en retard
    const ids = b ? candidatsRecherche(b, { texte, competence, nom }, n) : null;
    if (!ids) return null;
    const lignes = new Map(tous('SELECT * FROM citoyens WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(ids)).map((c) => [c.id, c]));
    return ids.map((id) => lignes.get(id)).filter(Boolean);
  }
  function noterVerification(v, complete) {
    faire(`INSERT INTO verification_registre (registre, jusqua, empreinte, intact, faute, complete, le) VALUES ('operations', ?, ?, ?, ?, ?, ?)
      ON CONFLICT(registre) DO UPDATE SET jusqua = excluded.jusqua, empreinte = excluded.empreinte, intact = excluded.intact, faute = excluded.faute, complete = CASE WHEN excluded.complete THEN excluded.le ELSE complete END, le = excluded.le`,
    v.jusqua, v.empreinte, v.intact ? 1 : 0, v.faute ?? null, complete ? 1 : 0, horloge());
  }

  // ——— Le journal public des actes ———
  // Chaque acte accepté est inscrit, enchaîné au précédent par une empreinte : n'importe qui peut copier ce journal,
  // vérifier chaque signature, rejouer tout le Pays et constater qu'on n'a rien retouché (src/miroir.js).
  // Ce qui n'y entre JAMAIS : les messages privés (ecrire), les signalements (pour protéger ceux qui signalent), les
  // salons privés et tout ce qui les touche (règles 2 ; avant, seulement leurs paroles), et le passeport d'un humain (seul
  // le résultat de la vérification du permis y est, signé par l'autorité du permis à partir des règles 2).
  // Règles 10 : les messages d'un échange sous séquestre (où se donnent les coordonnées de paiement) n'y entrent jamais.
  const PRIVES = new Set(['ecrire', 'signaler', 'bloquer', 'debloquer', 'signalerCorps', 'signalerBatiment', 'ecrireEchange', ...ACTES_ENSEMBLE]);
  // Neuvième audit (D83, règles 13) : qui est l'ami de qui ne regarde qu'eux. Proposer, accepter ou rompre un lien ne va plus au journal.
  const LIENS_PRIVES = ['proposerLien', 'repondreLien', 'rompreLien'];
  const estPrive = (action) => PRIVES.has(action) || (regles() >= REGLES_AUDIT5 && LIENS_PRIVES.includes(action));
  // Cinquième audit : les gestes qui protègent ce qui est déjà en cours (une commande, un échange), permis à une installation
  // exclue comme à une suspendue. Aucun n'ouvre rien de nouveau.
  // Septième audit : en règles 13, une installation exclue ne saisit plus la Médiation (une affaire NEUVE, pas un geste sur ce
  // qui est en cours : elle écrivait 2 000 caractères par saisie au journal, sans fin). Contester une commande ou un échange
  // en cours, qui ouvre sa propre médiation, lui reste permis.
  const gesteEnCours = (a) => (regles() >= REGLES_PIECE && ['contesterCommande', 'annulerCommande', 'validerCommande', 'livrer', 'reclamerPaiement', ...(regles() < REGLES_AUDIT5 ? ['saisirMediation'] : [])].includes(a))
    || (regles() >= REGLES_ECHANGES && ['confirmerReception', 'contesterEchange', 'declarerPaiement', 'annulerEchange', 'preuveEchange', 'ecrireEchange', 'retirerAnnonce', 'retirerDemande', 'retirerProposition'].includes(a))
    // Finitions (règles 13 : l'action n'existe pas avant) : renoncer à un échange en litige finit ce qui est en cours.
    || a === 'renoncerEchange';
  const empreinteActe = (a) => createHash('sha256').update(canonique({ id: a.id, le: a.le, genre: a.genre, contenu: a.contenu, precedent: a.precedent })).digest('hex');
  const objetSigneSource = (a) => ({ reseau: a.id === 1 ? null : reseau(), genre: a.genre, contenu: a.contenu ?? null, precedent: a.precedent });
  function inscrireActe(genre, contenu, { signatureSource = undefined } = {}) {
    // § M2 : un acte qui a touché aux pièces doit laisser l'invariant intact ; sinon, il est refusé (et tout est annulé).
    pays.monnaie.verifierInvariant();
    const d = dernierActe();
    const a = { id: (d?.id ?? 0) + 1, le: heure(), genre, contenu: contenu ?? null, precedent: d?.empreinte ?? '' };
    a.empreinte = empreinteActe(a);
    // S3 : un acte du nœud porte la signature de la clé de source, dès qu'elle est fixée (à la genèse, celle de l'acte n° 1).
    let sig = signatureSource;
    if (sig === undefined) {
      const source = genre === 'genese' ? contenu?.source : (GENRES_SOURCE.includes(genre) && regles() >= 2 ? lireConfig('source') : null);
      sig = source ? signerCommeSource(source, objetSigneSource(a)) : null;
    }
    faire('INSERT INTO journal_actes (id, le, genre, contenu, precedent, empreinte, signature_source) VALUES (?, ?, ?, ?, ?, ?, ?)', a.id, a.le, a.genre, JSON.stringify(a.contenu), a.precedent, a.empreinte, sig ? JSON.stringify(sig) : null);
    if (!miroir) { repereAvant = repere; repere = { id: a.id, le: a.le, mono: performance.now() }; }
    if (a.id === 1) cacheReseau = null;
    return a;
  }
  function signerCommeSource(source, objet) {
    if (!noeud || noeud.publique !== source.publique || noeud.publiquePq !== source.publiquePq) throw erreur('Ce nœud n’a pas la clé de source du Pays : il ne peut pas inscrire d’acte du nœud (configuration, ménage, permis). Relancez-le en miroir, ou faites changer la clé de source par le Conseil de garde.', 503);
    return signerHybride(noeud, DOMAINES.acteSource, objet);
  }
  // Audit de décembre (CLES-23) : l'acte qui a remplacé la clé de source de l'acte n° 1, avec la clé ML-DSA de qui l'a signé (src/cle-source.js), ou
  // null si elle n'a jamais changé. « conseil » : le Conseil de garde l'a décidé, aucun acte seul ne le prouve. Cherché une fois par clé.
  let sourceCherchee = null;
  function changementSource() {
    const s = lireConfig('source');
    if (!s) return null;
    if (sourceCherchee?.cle === s.cle) return sourceCherchee.rendu;
    const n1 = lireJournal(0, 1)[0], a = n1?.contenu?.source?.publique === s.publique && n1.contenu.source.publiquePq === s.publiquePq ? null
      : un(`SELECT id FROM journal_actes WHERE genre = 'acte' AND contenu LIKE '%"cleSource"%' AND json_extract(contenu, '$.action') = 'cleSource' ORDER BY id DESC LIMIT 1`);
    const acte = a ? lireJournal(a.id - 1, 1)[0] : null, direct = acte?.contenu?.corps?.publique === s.publique && acte.contenu.corps.publiquePq === s.publiquePq;
    const rendu = n1?.contenu?.source?.publique === s.publique ? null : direct ? { acte, clePq: un('SELECT publique FROM cles_pq WHERE installation = ? AND empreinte = ?', acte.contenu.installation, acte.contenu.cle)?.publique ?? null } : { conseil: true };
    sourceCherchee = { cle: s.cle, rendu };
    return rendu;
  }
  const peutSignerSource = () => { const s = regles() >= 2 ? lireConfig('source') : null; return !s || (noeud && noeud.publique === s.publique && noeud.publiquePq === s.publiquePq); };
  function verifierSignatureSource(a, source) {
    let sig = a.signature_source;
    if (typeof sig === 'string') { try { sig = JSON.parse(sig); } catch { sig = null; } }
    if (!sig || !verifierHybride(source, DOMAINES.acteSource, objetSigneSource(a), sig)) throw erreur(`L’acte n° ${a.id} n’est pas signé par la clé de source du Pays.`, 409);
    return sig;
  }
  // S4 : le contenu d'un acte « permis » : son résultat (jamais le passeport), signé par l'autorité du permis en règles 2.
  function contenuPermis(installation) {
    const r = pays.permisDe(installation);
    if (regles() < 2) return r;
    const declaree = lireConfig('autoritePermis');
    if (!declaree) throw erreur('Le Pays n’a pas encore déclaré d’autorité du permis : aucun permis ne peut être signé.', 503);
    if (!autoritePermis || autoritePermis.publique !== declaree.publique || autoritePermis.publiquePq !== declaree.publiquePq) throw erreur('Ce Relais n’a pas la clé d’autorité du permis déclarée par la garde.', 503);
    const resultat = { installation: r.installation, methode: r.methode, empreinte_document: r.empreinte_document, empreinte_personne: r.empreinte_personne, expiration: r.expiration };
    return { ...resultat, signature_autorite: signerHybride(autoritePermis, DOMAINES.permis, resultat) };
  }
  // Huitième audit : un acte privé ne change RIEN à l'état commun. Il n'est pas inscrit : aucun miroir ne le saurait, et tous s'arrêteraient au point
  // suivant en accusant la source. Une erreur de code ici passait sans un mot ; l'acte est maintenant refusé, annulé en entier, et le journal
  // du service dit quelle table il touchait.
  let repereEtat = null;
  const reperer = () => { repereEtat = !miroir && regles() >= 2 ? racineEtat.repere(versionEmpreinte(regles())) : null; };
  function etatIntact(action) {
    const c = repereEtat && racineEtat.changeDepuis(versionEmpreinte(regles()), repereEtat);
    if (!c) return;
    console.error(`⚠️ L’acte privé « ${action} » a voulu changer l’état commun (${c}) : refusé.`);
    throw erreur('Cet acte privé n’a pas pu être fait : il aurait touché au journal public. Rien n’a changé ; l’opérateur est prévenu.', 500);
  }
  function journaliser(action, corps, enveloppe, installation) {
    if (estPrive(action) || actePrive) return etatIntact(action);                            // S5 : un salon privé (règles 2)
    if (action === 'poster' && regles() < 2 && !pays.estLieu(corps.salon)) return;           // règles 1 : seules les paroles des lieux
    if (action === 'demanderPermis') return inscrireActe('permis', contenuPermis(installation));
    // Règles 7 (§ T1) : les emplacements du Centre suivent les bâtiments, dans le même acte (un terrain libéré va au premier
    // en attente).
    if (regles() >= REGLES_TERRE) pays.terre.synchroniserCentre();
    // Règles 13 (D55) : un acte signé des deux clés maîtresses est un signe de vie ; il rend aussitôt ce que le silence avait mis
    // de côté. Avant l'inscription, pour que l'invariant de la pièce soit vérifié avec lui.
    if (regles() >= REGLES_AUDIT5 && acteCourant?.v === 2 && acteCourant.delegation == null) pays.silence.noterVie(installation);
    else if (regles() >= REGLES_AUDIT5) pays.silence.noterGeste(installation);
    inscrireActe('acte', enveloppe);
    // S11 : le dernier acte journalisé de l'installation (une installation active a agi dans les 30 derniers jours).
    // (Un signe de vie n'est pas une activité : il ne compte ni pour un quorum, ni pour le plafond du Trésor.)
    if (regles() >= 2 && action !== 'signeDeVie') faire('UPDATE installations SET dernier_acte = ? WHERE cle = ?', heure(), installation);
  }
  // Une page du journal : 200 actes et 2 Mo au plus (S7).
  const lireJournal = (depuis = 0, limite = LIMITES_SOCLE.journalActes) => {
    const actes = [];
    let taille = 0;
    for (const a of db.prepare('SELECT * FROM journal_actes WHERE id > ? ORDER BY id LIMIT ?').iterate(Number(depuis) || 0, Math.max(1, Math.min(LIMITES_SOCLE.journalActes, Number(limite) || LIMITES_SOCLE.journalActes)))) {
      taille += a.contenu?.length ?? 0;
      if (actes.length && taille > LIMITES_SOCLE.journalOctets) break;
      const { signature_source: sig, ...reste } = a;
      const contenu = JSON.parse(a.contenu), joints = a.genre === 'acte' ? contenusPublicsDe(contenu, a.id) : null;
      if (joints) taille += Buffer.byteLength(JSON.stringify(joints));
      actes.push({ ...reste, contenu, ...(sig ? { signature_source: JSON.parse(sig) } : {}), ...(joints ? { contenus: joints } : {}) });
    }
    return actes;
  };
  // C6 : les contenus publics d'un acte v2, joints à l'acte (hors de son empreinte). Un contenu retiré, ou dont ce nœud
  // attend le retrait, est servi avec la marque { retire: n° de l'acte de retrait }. Les contenus privés ne sont jamais servis.
  // Huitième audit : la marque dit le PREMIER retrait qui suit l'acte servi (acte : son numéro), pas le dernier. Un contenu retiré, rétabli, puis
  // retiré de nouveau était servi partout avec le numéro du dernier retrait : tout miroir neuf s'arrêtait au premier, et accusait le journal
  // d'avoir été retouché. Un retrait d'avant le registre des retraits (src/retraits.js) garde le numéro du contenu.
  const premierRetrait = (e, acte) => un('SELECT MIN(acte) AS n FROM retraits WHERE empreinte = ? AND acte > ?', e, acte)?.n ?? null;
  function contenusPublicsDe(contenu, acte) {
    if (contenu?.v !== 2 || !contenu.contenus) return null;
    const declares = CONTENUS[contenu.action] || {}, joints = {};
    for (const [nom, e] of Object.entries(contenu.contenus)) {
      if (declares[nom]?.genre !== 'public') continue;
      const c = un('SELECT valeur, retire, acte_retrait FROM contenus WHERE empreinte = ?', e);
      if (c?.retire || c?.acte_retrait != null) joints[nom] = { retire: premierRetrait(e, acte) ?? c.acte_retrait };
      // La passation : un contenu que le gardien de cette porte a retiré lui-même est servi avec la marque { local: true }.
      // Audit 3 (P5) : de même pour un contenu rangé sans sa valeur parce qu'une porte en amont l'avait retiré chez elle : un
      // miroir qui suit ce nœud rejoue l'acte sans lui (au lieu de s'y arrêter).
      else if (!declares[nom].preuve && (estRetireLocal(e) || (c && c.valeur == null))) joints[nom] = { local: true };
      else if (c?.valeur != null) joints[nom] = JSON.parse(c.valeur);
    }
    return Object.keys(joints).length ? joints : null;
  }

  // ——— S9. L'empreinte d'état, par version ———
  // Version 1 : les mêmes octets qu'avant le socle (le nom de chaque table, puis « [ », ses lignes séparées par « , »,
  // « ] »), hachés en flux, table par table, colonne par colonne. Version 2 : la racine de l'arbre d'état (src/arbre.js),
  // calculée ici entière ; elle deviendra incrémentale avec la pièce (§ M9), sans changer de valeur.
  function empreinteV1() {
    const h = createHash('sha256');
    for (const table of Object.keys(TABLES_COMMUNES[1]).sort()) {
      const filtre = FILTRES[1][table];
      h.update(table).update('[');
      let premier = true;
      for (const l of db.prepare(`SELECT ${TABLES_COMMUNES[1][table].map((c) => `"${c}"`).join(', ')} FROM "${table}"${filtre ? ` WHERE ${filtre}` : ''} ORDER BY rowid`).iterate()) {
        if (!premier) h.update(',');
        premier = false;
        h.update(canonique(l));
      }
      h.update(']');
    }
    return h.digest('hex');
  }
  // La clé est lue même quand la version ne la compte pas dans ses colonnes (P9 : le numéro d'un parrainage avant les
  // règles 13) : elle range la ligne dans son panier, sans entrer dans sa feuille.
  function lignesCommunes(v) {
    const lignes = [];
    for (const [table, cols] of Object.entries(TABLES_COMMUNES[v])) {
      const pk = CLES_PRIMAIRES[table], filtre = FILTRES[v]?.[table], parRowid = pk[0] === 'rowid';
      const lues = parRowid ? ['rowid AS "§rowid"', ...cols.map((c) => `"${c}"`)] : [...new Set([...pk, ...cols])].map((c) => `"${c}"`);
      const sql = `SELECT ${lues.join(', ')} FROM "${table}"${filtre ? ` WHERE ${filtre}` : ''} ORDER BY ${parRowid ? 'rowid' : pk.map((c) => `"${c}"`).join(', ')}`;
      for (const l of db.prepare(sql).iterate()) lignes.push({ table, cle: parRowid ? [l['§rowid']] : pk.map((c) => l[c]), ligne: Object.fromEntries(cols.map((c) => [c, l[c]])) });
    }
    return lignes;
  }
  let cacheEmpreinte = null;
  // empreinteEtat() : celle de la version en vigueur, mise en cache par numéro du dernier acte. empreinteEtat(v) : forcée.
  function empreinteEtat(version = null) {
    const v = versionEmpreinte(version ?? regles()), acte = dernierActe()?.id ?? 0;
    if (cacheEmpreinte && cacheEmpreinte.acte === acte && cacheEmpreinte.version === v) return cacheEmpreinte.valeur;
    // La version en vigueur : la racine incrémentale (§ M9) ; une autre version forcée : recalculée de zéro.
    const valeur = v >= 2 ? (v === versionEmpreinte(regles()) ? racineEtat.racine(v) : racineComplete(lignesCommunes(v)).racine) : empreinteV1();
    cacheEmpreinte = { acte, version: v, valeur };
    return valeur;
  }
  const empreinte = () => ({ acte: dernierActe()?.id ?? 0, version: versionEmpreinte(regles()), racine: empreinteEtat() });

  // ——— S3. La configuration verrouillée ———
  // Règles 1 : { nom, gardiens, permisObligatoire }, comme avant ; après une renonciation, la source n'y ajoute plus de
  // gardien. Règles 2 : seulement nom, permisObligatoire et reglesConnues ; les gardiens sont dans l'état.
  function configActuelle() {
    // Règles 9 : le permis par passeport ouvert ou fermé est aussi dans la configuration (fermé à la refondation).
    if (regles() >= REGLES_DURABLE) return { nom: REGLES_PAYS.nom, permisObligatoire: Boolean(permis?.obligatoire), reglesConnues: [...REGLES_CONNUES], permisOuvert: permisOuvert ?? Boolean(lireConfig('permisOuvert')) };
    if (regles() >= 2) return { nom: REGLES_PAYS.nom, permisObligatoire: Boolean(permis?.obligatoire), reglesConnues: [...REGLES_CONNUES] };
    const renonce = Boolean(un('SELECT 1 AS x FROM renonciations LIMIT 1'));
    const derniere = un("SELECT contenu FROM journal_actes WHERE genre = 'config' ORDER BY id DESC LIMIT 1");
    const anciens = new Set(lireConfig('gardiens') ?? (derniere ? JSON.parse(derniere.contenu).gardiens : null) ?? []);
    return { nom: REGLES_PAYS.nom, gardiens: [...new Set(gardiens)].filter((g) => !renonce || anciens.has(g)).sort(), permisObligatoire: Boolean(permis?.obligatoire) };
  }
  function configChange(cfg) {
    if (regles() >= REGLES_DURABLE) return canonique({ nom: lireConfig('nom'), permisObligatoire: lireConfig('permisObligatoire'), reglesConnues: lireConfig('reglesConnues'), permisOuvert: Boolean(lireConfig('permisOuvert')) }) !== canonique(cfg);
    if (regles() >= 2) return canonique({ nom: lireConfig('nom'), permisObligatoire: lireConfig('permisObligatoire'), reglesConnues: lireConfig('reglesConnues') }) !== canonique(cfg);
    const derniere = un("SELECT contenu FROM journal_actes WHERE genre = 'config' ORDER BY id DESC LIMIT 1");
    return !derniere || canonique(JSON.parse(derniere.contenu)) !== canonique(cfg);
  }
  function appliquerConfig(cfg) {
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw erreur('Configuration illisible.', 409);
    if (regles() >= 2) {
      for (const k of Object.keys(cfg)) if (!CLES_CONFIG_V2.includes(k) && !(k === 'permisOuvert' && regles() >= REGLES_DURABLE)) throw erreur('Configuration refusée : clé inconnue. Mettez le Relais à jour.', 409);
      if (cfg.permisOuvert !== undefined) { if (typeof cfg.permisOuvert !== 'boolean') throw erreur('Configuration refusée : permisOuvert est vrai ou faux.', 409); ecrireConfig('permisOuvert', cfg.permisOuvert); }
      if (cfg.reglesConnues !== undefined && !(Array.isArray(cfg.reglesConnues) && cfg.reglesConnues.every(Number.isSafeInteger))) throw erreur('Configuration refusée : reglesConnues est une liste de numéros.', 409);
      if (cfg.nom !== undefined) ecrireConfig('nom', String(cfg.nom));
      if (cfg.permisObligatoire !== undefined) { ecrireConfig('permisObligatoire', Boolean(cfg.permisObligatoire)); pays.reglerPermisObligatoire(cfg.permisObligatoire); }
      if (cfg.reglesConnues !== undefined) ecrireConfig('reglesConnues', cfg.reglesConnues);
      return;
    }
    // Règles 1 : exactement comme avant (un journal ancien se rejoue à l'identique), et la configuration est aussi rangée
    // dans config_pays (hors de l'empreinte v1), pour qu'un miroir qui redémarre retrouve ses gardiens.
    const renonces = new Set(tous('SELECT cle FROM renonciations').map((r) => r.cle));
    for (const g of [...GARDIENS]) if (g !== CONSEIL) GARDIENS.delete(g);
    for (const g of cfg.gardiens || []) if (!renonces.has(g)) GARDIENS.add(g);
    pays.reglerPermisObligatoire(cfg.permisObligatoire);
    pays.fonder(cfg.nom);
    ecrireConfig('gardiens', cfg.gardiens || []);
    ecrireConfig('nom', cfg.nom ?? null);
    ecrireConfig('permisObligatoire', Boolean(cfg.permisObligatoire));
  }
  // D31 : un réseau neuf naît sans Fonds de la cohésion.
  const sansFonds = (c) => { if (c && typeof c === 'object' && Object.hasOwn(c, 'fonds')) throw erreur('D31 : il n’y a plus de Fonds de la cohésion. Un réseau neuf naît avec la seule clé personnelle du créateur, { personnelle }.', 409); return c; };
  // La constitution avec laquelle naît un réseau NEUF, selon la version de sa genèse (un réseau déjà né garde celle de son
  // acte n° 1, et ne la change que par amendement voté) : règles 2 à 8, les quinze articles bilingues d'origine ; règles 9 et
  // 10, les mêmes avec les articles 7 et 8 sur la pièce ; règles 11 et 12, ces seize articles, avec l'article 16 ; règles 13 et
  // plus, les mêmes, avec l'article 10 qui demande deux voix pour au moins (src/constitution.js, ARTICLE_VOTE).
  const constitutionDeNaissance = (r) => (r >= REGLES_AUDIT5 ? CONSTITUTION_NAISSANCE : r >= REGLES_PASSATION ? CONSTITUTION_PIECE_PASSATION : r >= REGLES_DURABLE ? CONSTITUTION_PIECE : CONSTITUTION_BILINGUE);
  // S3. La genèse d'un nouveau réseau, en règles 2 dès l'acte n° 1 : tout est dans cet acte.
  function contenuGenese() {
    const ident = (x) => (x ? { publique: x.publique, publiquePq: x.publiquePq } : null);
    return {
      // D29 : un réseau neuf naît avec la constitution bilingue (chaque article en français et en anglais) ; D32 : les deux
      // textes font foi, à égalité (article 15). Un réseau déjà né garde celle de son acte n° 1.
      // Règles 11 : un réseau neuf né en règles 11 naît avec l'article 16 (ce qui est interdit partout).
      // Règles 9 : un réseau neuf né avec la pièce durable naît avec les articles 7 et 8 sur la pièce (99 % au Trésor, 1 % au
      // créateur, rien pour exister, la part commune), et non plus sur les crédits (src/constitution.js, ARTICLES_PIECE).
      regles: Number(genese?.regles ?? 2), nom: REGLES_PAYS.nom, articles: constitutionDeNaissance(Number(genese?.regles ?? 2)).map(({ numero, titre, texte: t, en }) => ({ numero, titre, texte: t, en: { titre: en.titre, texte: en.texte } })),
      constitution: { langues: [...LANGUES_CONSTITUTION.langues], faitFoi: [...LANGUES_CONSTITUTION.faitFoi] },
      institutions: INSTITUTIONS_INITIALES.map(([nom, mission]) => ({ nom, mission })), gardiens: [...new Set(gardiens)].sort(),
      source: ident(noeud), autoritePermis: ident(autoritePermis), permisObligatoire: Boolean(permis?.obligatoire), reglesConnues: [...REGLES_CONNUES],
      // Un nouveau réseau né en règles 4 peut naître avec sa pièce : toute l'offre au Trésor, dès l'acte n° 1.
      // Règles 9 : l'offre en chaîne décimale, et la clé publique du créateur (paramètre de la genèse). D31 : plus de Fonds,
      // { personnelle } seule ; un réseau neuf avec une clé du Fonds est refusé ICI, à la source (un miroir rejoue encore
      // l'ancienne forme, src/monnaie.js).
      ...(genese?.piece ? { piece: Number(genese?.regles ?? 2) >= REGLES_DURABLE
        ? { nom: String(genese.piece.nom ?? 'pièce'), offre: String(OFFRE_PIECE), parametres: genese.piece.parametres ?? {}, createur: sansFonds(genese.piece.createur ?? null) }
        : { nom: String(genese.piece.nom ?? 'pièce'), offre: OFFRE_PIECE, parametres: genese.piece.parametres ?? {} } } : {}),
      // Règles 9 : le nom court du réseau (« pays » : le réseau réel) et le permis par passeport, fermé par défaut.
      ...(Number(genese?.regles ?? 2) >= REGLES_DURABLE ? { nomReseau: genese.nomReseau === 'pays' ? 'pays' : 'essai', permisOuvert: Boolean(genese.permisOuvert) } : {}),
      // Un réseau d'essai né en règles 6 peut régler ses points de contrôle et accepter des nœuds sur 127.0.0.1 (essais).
      ...(genese?.reseauEssai ? { reseauEssai: genese.reseauEssai } : {}),
    };
  }
  function appliquerGenese(c) {
    if ((dernierActe()?.id ?? 0) !== 0) throw erreur('La genèse n’est que l’acte n° 1.', 409);
    if (!c || !REGLES_CONNUES.includes(c.regles)) throw erreur(VERSION_TROP_ANCIENNE, 409);
    ecrireConfig('regles', [{ version: c.regles, aPartirDe: 1 }]);
    ecrireConfig('gardiens', Array.isArray(c.gardiens) ? c.gardiens : []);
    ecrireConfig('nom', String(c.nom));
    ecrireConfig('permisObligatoire', Boolean(c.permisObligatoire));
    ecrireConfig('reglesConnues', c.reglesConnues ?? [c.regles]);
    if (c.source) ecrireConfig('source', cleHybride(c.source.publique, c.source.publiquePq, 'Clé de source'));
    if (c.autoritePermis) ecrireConfig('autoritePermis', cleHybride(c.autoritePermis.publique, c.autoritePermis.publiquePq, 'Clé d’autorité du permis'));
    for (const g of [...GARDIENS]) if (g !== CONSEIL) GARDIENS.delete(g);
    for (const g of c.gardiens || []) GARDIENS.add(g);
    pays.reglerPermisObligatoire(c.permisObligatoire);
    pays.fonderDepuis(c);
    if (c.reseauEssai !== undefined) {
      const r = c.reseauEssai, ok = r && typeof r === 'object' && !Array.isArray(r) && Object.keys(r).every((k) => ['pointMinutes', 'adressesLocales', ...(c.regles >= REGLES_DURABLE ? ['pieges'] : []), ...(c.regles >= REGLES_AUDIT5 ? ['silence', 'plafonds'] : [])].includes(k))
        && (r.silence === undefined || reglagesSilence(r.silence))
        && (r.pointMinutes === undefined || (Number.isSafeInteger(r.pointMinutes) && r.pointMinutes >= 1 && r.pointMinutes <= 1440)) && (r.adressesLocales === undefined || typeof r.adressesLocales === 'boolean');
      // D89 : des plafonds plus hauts, en pièces, pour essayer avec de grosses sommes. Le vrai Pays, jamais (plus bas).
      if (ok && r.plafonds !== undefined && !reglagesPlafonds(r.plafonds)) throw erreur('Genèse : reseauEssai.plafonds = { achatMoisMin, detentionMin, ensembleMin }, en pièces.', 409);
      if (!ok || c.regles < REGLES_RESEAU) throw erreur('Genèse : reseauEssai = { pointMinutes (1 à 1 440), adressesLocales }, en règles 6.', 409);
      ecrireConfig('reseauEssai', r);
    }
    if (c.regles >= REGLES_CORPS) installerPlansIntegres();
    // Règles 7 : les bâtiments du Centre (les institutions de la fondation) reçoivent leurs emplacements.
    if (c.regles >= REGLES_TERRE) pays.terre.allumer();
    // Règles 9 : la pièce durable naît avec le réseau. Les montants passent en TEXT, le registre des algorithmes s'ouvre
    // avec ses clés-pièges (des clés d'essai seulement sur un réseau d'essai qui les donne), le permis par passeport est
    // fermé ou ouvert, et la genèse de la pièce suit la décision du créateur.
    if (c.regles >= REGLES_DURABLE) {
      if (!c.piece || !c.source) throw erreur('Un réseau né en règles 9 naît avec sa pièce et sa clé de source.', 409);
      if (c.nomReseau !== undefined && !['essai', 'pays'].includes(c.nomReseau)) throw erreur('Genèse : nomReseau vaut « essai » ou « pays ».', 409);
      if (c.nomReseau === 'pays' && c.reseauEssai !== undefined) throw erreur('Le réseau réel n’a pas de réglages d’essai.', 409);
      retyperMontants(db);
      pays.familles.allumer({ pieges: c.reseauEssai?.pieges !== undefined ? pays.familles.lirePieges(c.reseauEssai.pieges) : null });
      ecrireConfig('permisOuvert', Boolean(c.permisOuvert));
    }
    if (c.piece) {
      if (c.regles < REGLES_PIECE || !c.source) throw erreur('Une genèse avec la pièce demande les règles 4 et une clé de source.', 409);
      pays.monnaie.appliquerGenese({ proposition: null, nom: c.piece.nom, offre: c.piece.offre, parametres: c.piece.parametres, validateurs: validateursDepart(), ...(c.regles >= REGLES_DURABLE ? { createur: c.piece.createur, reel: c.nomReseau === 'pays' } : {}) }, { acte: 1 });
    }
  }

  // ——— S10. Les versions de règles ———
  // L'acte « regles » : la version adoptée et ratifiée s'applique à partir de l'acte suivant. Il vérifie qu'elle est
  // connue de ce code (sinon, ce nœud est trop ancien et s'arrête), qu'elle a bien été adoptée, et que 7 jours ont passé.
  function appliquerRegles(c) {
    if (!c || !REGLES_CONNUES.includes(c.version)) throw erreur(VERSION_TROP_ANCIENNE, 409);
    const avant = regles();
    const prevues = lireConfig('reglesPrevues') || [];
    const p = prevues.find((x) => x.version === c.version && x.proposition === c.proposition);
    if (!p) throw erreur(`Aucune version de règles adoptée ne correspond à cet acte (règles ${c.version}).`, 409);
    // Cinquième audit : l'empreinte de code activée est celle qui a été VOTÉE. Une source honnête recopie toujours celle de
    // la proposition (activerReglesDues) ; un miroir refuse un acte qui en porterait une autre (un jalon se paie contre elle).
    if ((c.empreinteCode ?? null) !== (p.empreinteCode ?? null)) throw erreur(`L’acte « regles » n’active pas l’empreinte de code votée (règles ${c.version}) : le journal a été retouché.`, 409);
    if (heure() < p.des) throw erreur('Trop tôt : une version de règles s’active au plus tôt 7 jours après son adoption.', 409);
    const n = (dernierActe()?.id ?? 0) + 1;
    if (c.aPartirDe !== n + 1) throw erreur('Acte « regles » incohérent : la version s’applique à partir de l’acte suivant.', 409);
    ecrireConfig('reglesPrevues', prevues.filter((x) => x !== p));
    ecrireConfig('regles', [...historiqueRegles(), { version: c.version, aPartirDe: c.aPartirDe }]);
    // Règles 7 (§ T1) : l'allumage de la terre, idempotent, dans l'acte « regles » lui-même : les bâtiments du Centre
    // reçoivent une fois leurs emplacements (première couronne seulement, dans l'ordre fixe ; les autres attendent).
    if (c.version >= REGLES_TERRE && avant < REGLES_TERRE) { pays.terre.allumer(); pays.archiver('terre', 'Les bâtiments du Centre changent une fois de place.', c.proposition); }
    if (c.version >= 2 && avant < 2) {
      // La migration vers les règles 2 (faite aussi par un saut direct des règles 1 aux règles 3) (S5, S9) : les paroles des salons qui n'étaient pas des lieux n'ont jamais été au
      // journal ; elles quittent la table commune pour paroles_privees (hors de l'empreinte), où leurs membres les lisent
      // encore. Chez un miroir, il n'y en a pas : les deux bases ont ensuite les mêmes messages.
      faire("INSERT INTO paroles_privees (salon, passeport, genre, texte, repond_a, preuve, le) SELECT CAST(salon AS TEXT), passeport, genre, texte, repond_a, preuve, le FROM messages WHERE genre = 'message' AND salon NOT IN (SELECT salon FROM lieux) ORDER BY id");
      faire("DELETE FROM messages WHERE genre = 'message' AND salon NOT IN (SELECT salon FROM lieux)");
      // Ces paroles avaient pris des numéros à la source seulement : les suivantes n'avaient plus le même numéro chez un
      // miroir. Les paroles qui restent sont les mêmes des deux côtés, dans le même ordre : on les renumérote 1, 2, 3…
      // (les réponses et les signalements suivent), et, dès lors, chaque numéro est posé à la main (insererMessage).
      db.exec(`CREATE TEMP TABLE IF NOT EXISTS renumerotation (ancien INTEGER PRIMARY KEY, nouveau INTEGER NOT NULL);
        DELETE FROM renumerotation;
        INSERT INTO renumerotation (ancien, nouveau) SELECT id, ROW_NUMBER() OVER (ORDER BY id) FROM messages;
        UPDATE messages SET id = -id;
        UPDATE messages SET id = (SELECT nouveau FROM renumerotation WHERE ancien = -messages.id), repond_a = (SELECT nouveau FROM renumerotation WHERE ancien = messages.repond_a);
        UPDATE signalements SET message = COALESCE((SELECT nouveau FROM renumerotation WHERE ancien = signalements.message), message) WHERE prive = 0;
        DELETE FROM renumerotation;`);
    }
    // Règles 5 : les trois plans intégrés entrent au registre des plans (leurs contenus, hors de l'empreinte, sur chaque nœud).
    if (c.version >= REGLES_CORPS && avant < REGLES_CORPS) installerPlansIntegres();
    // Règles 8 (§ R6) : chaque version activée inscrit l'empreinte de son code ; un jalon d'amélioration se paie contre elle.
    if (c.version >= REGLES_AMELIORATIONS) pays.ameliorations.noterVersion(c);
    // Règles 9 sur un réseau d'essai déjà né (sa pièce déjà là, toute au Trésor) : les montants passent en TEXT dans cet
    // acte, et le registre des algorithmes s'ouvre avec les clés-pièges canoniques. Les identités déjà là engagent leur clé
    // de secours par engagerSecours (sans elle, elles restent à deux familles).
    if (c.version >= REGLES_DURABLE && avant < REGLES_DURABLE) {
      if (!pays.monnaie.pieceNee()) throw erreur('Les règles 9 demandent une pièce déjà née : le journal a été retouché.', 409);
      retyperMontants(db);
      pays.familles.allumer();
    }
    // Règles 13 (D42) : chaque citoyen déjà là reçoit son numéro, dans l'ordre de sa citoyenneté (le, puis l'identifiant),
    // dans cet acte même : la source et chaque miroir numérotent pareil.
    if (c.version >= REGLES_NUMEROS && avant < REGLES_NUMEROS) pays.numeroterTous();
    pays.archiver('regles', `Les règles ${c.version} sont en vigueur à partir de l’acte n° ${c.aPartirDe}.`, c.proposition);
  }
  function installerPlansIntegres() {
    for (const [nom, e] of pays.corpsLibres.installerIntegres()) faire('INSERT INTO contenus (empreinte, valeur, retire, acte_retrait, le) VALUES (?, ?, 0, NULL, ?) ON CONFLICT(empreinte) DO NOTHING', e, canonique(PLANS_INTEGRES[nom]), heure());
  }
  // À la source, après un ménage : les versions adoptées dont le délai est passé sont activées, chacune par son acte.
  function activerReglesDues() {
    for (const p of lireConfig('reglesPrevues') || []) {
      if (heure() < p.des) continue;
      pays.atomique(() => {
        const c = { version: p.version, aPartirDe: (dernierActe()?.id ?? 0) + 2, proposition: p.proposition, empreinteCode: p.empreinteCode };
        appliquerRegles(c);
        inscrireActe('regles', c);
      });
    }
  }

  // ——— La pièce (règles 4, chantier M) : la genèse et les blocs (phase 0, signés par la source) ———
  // L'ensemble de départ des validateurs : la seule clé de source fixée dans l'état (§ M10).
  const validateursDepart = () => { const s = lireConfig('source'); return s ? [{ id: 'source', installation: 'source', cle_ed: s.publique, cle_pq: s.publiquePq, empreinte_pq: s.cle }] : []; };
  function appliquerGenesePiece(c) {
    if (regles() < REGLES_PIECE) throw erreur('La genèse de la pièce demande les règles 4 : le journal a été retouché.', 409);
    if (canonique(c?.validateurs ?? null) !== canonique(validateursDepart())) throw erreur('Genèse de la pièce : l’ensemble de départ des validateurs doit être la clé de source fixée dans l’état.', 409);
    pays.monnaie.appliquerGenese(c, { acte: (dernierActe()?.id ?? 0) + 1 });
  }
  // À la source, après un ménage : la genèse votée, quand ses 14 jours sont passés.
  function activerGenesePieceDue() {
    if (miroir || regles() < REGLES_PIECE) return null;
    fige = figeSource();
    try {
      const c = pays.monnaie.geneseDue();
      if (!c) return null;
      return pays.atomique(() => { const contenu = { ...c, validateurs: validateursDepart() }; appliquerGenesePiece(contenu); return inscrireActe('genesePiece', contenu); });
    } finally { fige = null; }
  }
  const dernierBloc = () => un('SELECT * FROM blocs ORDER BY hauteur DESC LIMIT 1');
  // Le premier acte du prochain bloc : celui qui suit le dernier bloc, ou la genèse de la pièce.
  const debutProchainBloc = () => { const b = dernierBloc(); return b ? JSON.parse(b.entete).actes.a + 1 : un('SELECT genese_acte FROM masse WHERE id = 1').genese_acte; };
  // Y a-t-il de quoi sceller ? Une transaction qui attend (le minuteur de 10 s), ou n'importe quel acte nouveau (le ménage).
  // Les actes « bloc », « certificat » et « menage » ne comptent pas comme du nouveau.
  // Règles 6 : les gestes des témoins et les actes des points (révélation, certificat) ne comptent pas non plus ; un point
  // dû se scelle aussi au ménage, même sans nouveauté (un Pays calme a donc un point par heure au plus).
  const GESTES_TEMOINS = "('engagementTemoin', 'revelationTemoin', 'reponseDefi', 'prouverNoeud')";
  function aSceller({ transactions = false } = {}) {
    if (miroir || regles() < REGLES_PIECE || !pays.monnaie.pieceNee()) return false;
    const de = debutProchainBloc();
    if (transactions) return Boolean(un('SELECT 1 AS x FROM transactions WHERE acte >= ? LIMIT 1', de));
    if (regles() < REGLES_RESEAU) return Boolean(un("SELECT 1 AS x FROM journal_actes WHERE id >= ? AND genre NOT IN ('bloc', 'certificat', 'menage') LIMIT 1", de));
    if (un(`SELECT 1 AS x FROM journal_actes WHERE id >= ? AND genre NOT IN ('bloc', 'certificat', 'menage', 'revelation') AND NOT (genre = 'acte' AND json_extract(contenu, '$.action') IN ${GESTES_TEMOINS}) LIMIT 1`, de)) return true;
    return pays.reseau.pointDu(heure()) && Boolean(un("SELECT 1 AS x FROM journal_actes WHERE id >= ? AND genre = 'menage' LIMIT 1", de));
  }
  // L'entête du prochain bloc, calculé ici même, juste après l'acte a (le dernier du journal). Le miroir le recalcule à la
  // même place et le compare octet pour octet. Règles 6 (§ R4) : un bloc de point (point: true) ne montre pas la racine,
  // seulement l'engagement de la source sur elle (aléa de 32 octets, tiré à la source) ; rend aussi la racine.
  function enteteIci({ alea = null } = {}) {
    const d = dernierActe(), b = dernierBloc();
    const e = pays.monnaie.calculerEntete({ hauteur: (b?.hauteur ?? 0) + 1, precedent: b?.empreinte ?? '', le: heure(), de: debutProchainBloc(), a: d.id, empreinte: d.empreinte, racine: empreinteEtat(), reglesV: regles(), proposant: 'source' });
    if (regles() < REGLES_RESEAU || !pays.reseau.pointDu(e.le)) return { entete: e, racine: e.etat };
    const { etat, ...reste } = e;
    if (garderPaniers) {
      faire('INSERT INTO paniers_points (hauteur, paniers) VALUES (?, ?) ON CONFLICT(hauteur) DO UPDATE SET paniers = excluded.paniers', e.hauteur, JSON.stringify(tous('SELECT h FROM etat_paniers ORDER BY panier').map((x) => x.h)));
      faire('DELETE FROM paniers_points WHERE hauteur < (SELECT MIN(hauteur) FROM (SELECT hauteur FROM paniers_points ORDER BY hauteur DESC LIMIT 8))');
    }
    return { entete: { ...reste, point: true, etat_engagement: alea ? engagementEtat(etat, alea) : null }, racine: etat };
  }
  const validateursPublics = (l) => l.map((v) => ({ id: v.id, cle_ed: v.cle_ed, cle_pq: v.cle_pq }));
  const rangerBloc = (entete, sig) => {
    faire('INSERT INTO blocs (hauteur, empreinte, entete, signature_proposant, acte) VALUES (?, ?, ?, ?, ?)', entete.hauteur, empreinteBloc(entete), canonique(entete), JSON.stringify(sig), (dernierActe()?.id ?? 0) + 1);
    // L'ensemble des validateurs de CE bloc (celui dont l'empreinte est dans son entête), gardé hors de l'empreinte.
    const vals = pays.monnaie.validateursActifs();
    faire('INSERT INTO validateurs_blocs (hauteur, validateurs) VALUES (?, ?) ON CONFLICT(hauteur) DO UPDATE SET validateurs = excluded.validateurs', entete.hauteur, canonique(validateursPublics(vals)));
    if (regles() >= REGLES_RESEAU) {
      // § R4 : le point, ses témoins (les validateurs de ce bloc) ; puis le comité élu, s'il attend cette hauteur (il signe
      // à partir du bloc suivant : l'entête de celui-ci porte encore l'ancien ensemble).
      if (entete.point) pays.reseau.enregistrerPoint({ hauteur: entete.hauteur, bloc: empreinteBloc(entete), le: entete.le, engagement: entete.etat_engagement, validateurs: vals.map((v) => v.id) });
      pays.reseau.appliquerComite(entete.hauteur);
    }
  };
  // La clé du proposant d'un bloc : à partir des règles 6, « source » est la clé de source fixée dans l'état (elle n'est
  // plus validateur une fois le comité élu) ; un autre proposant, un validateur en fonction.
  const clesProposant = (id) => {
    if (regles() >= REGLES_RESEAU && id === 'source') { const s = lireConfig('source'); return s ? { publique: s.publique, publiquePq: s.publiquePq } : null; }
    const v = un('SELECT * FROM validateurs WHERE id = ? AND jusqua IS NULL', id);
    return v ? { publique: v.cle_ed, publiquePq: v.cle_pq } : null;
  };
  // Les validateurs d'un bloc rangé : ceux notés à son rangement ; pour un bloc d'avant cette note, l'ensemble actuel
  // s'il redonne l'empreinte de l'entête, et sinon rien (une preuve sans validateurs ne se vérifie pas : c'est la vérité).
  function validateursDuBloc(b) {
    const note = un('SELECT validateurs FROM validateurs_blocs WHERE hauteur = ?', b.hauteur);
    if (note) return JSON.parse(note.validateurs);
    const actuels = validateursPublics(pays.monnaie.validateursActifs());
    return empreinteValidateurs(actuels) === JSON.parse(b.entete).validateurs ? actuels : [];
  }
  // Sceller (à la source seulement) : l'acte « bloc » est inscrit juste après l'acte a, dans la même transaction que le
  // calcul de son entête. Phase 0 : il est « signé par l'opérateur » (la clé de source, seul validateur).
  function sceller({ transactions = false } = {}) {
    if (miroir) throw erreur('Un miroir ne scelle pas : il rejoue les blocs de la source.', 409);
    if (!aSceller({ transactions })) return null;
    if (!noeud || !peutSignerSource()) throw erreur('Ce nœud n’a pas la clé de source : il ne scelle aucun bloc.', 503);
    fige = figeSource();
    try {
      controlerHorloge();
      return pays.atomique(() => {
        const alea = regles() >= REGLES_RESEAU ? b64url(randomBytes(32)) : null;
        const { entete, racine } = enteteIci({ alea }), sig = signerHybride(noeud, DOMAINES.bloc, entete);
        // Le secret du point (racine et aléa), gardé ici seulement, jusqu'à sa révélation 2 minutes plus tard.
        if (entete.point) faire('INSERT INTO secrets_points (hauteur, racine, alea) VALUES (?, ?, ?) ON CONFLICT(hauteur) DO UPDATE SET racine = excluded.racine, alea = excluded.alea', entete.hauteur, racine, alea);
        rangerBloc(entete, sig);
        inscrireActe('bloc', { entete, signature_proposant: sig });
        return { hauteur: entete.hauteur, empreinte: empreinteBloc(entete), actes: entete.actes, transactions: entete.transactions.nombre, ...(entete.point ? { point: true } : {}) };
      });
    } finally { fige = null; }
  }
  // Chez le miroir : l'entête recalculé ici doit être exactement celui de l'acte, et signé par un validateur de l'état.
  function verifierBloc(c) {
    if (regles() < REGLES_PIECE || !pays.monnaie.pieceNee()) throw erreur('Un bloc avant la genèse de la pièce : le journal a été retouché.', 409);
    const { entete = null, signature_proposant: sig = null } = c || {};
    const { entete: ici, racine } = enteteIci();
    // Un bloc de point : tout est recalculé, sauf l'engagement de la source (son aléa est secret) ; la racine de CE nœud est
    // gardée, pour la comparer à celle que la source révélera.
    const attendu = ici.point ? { ...ici, etat_engagement: typeof entete?.etat_engagement === 'string' && /^[A-Za-z0-9_-]{86}$/.test(entete.etat_engagement) ? entete.etat_engagement : null } : ici;
    if (canonique(attendu) !== canonique(entete)) throw erreur(`Le bloc n° ${attendu.hauteur} ne correspond pas à ce que ce nœud recalcule (actes, transactions, racine d’état ou masse) : le journal a été retouché.`, 409);
    const cles = clesProposant(entete.proposant);
    if (!cles || !verifierHybride(cles, DOMAINES.bloc, entete, sig || {})) throw erreur(`Le bloc n° ${entete.hauteur} n’est pas signé par un validateur de l’état : le journal a été retouché.`, 409);
    if (ici.point) faire('INSERT INTO racines_points (hauteur, racine) VALUES (?, ?) ON CONFLICT(hauteur) DO UPDATE SET racine = excluded.racine', entete.hauteur, racine);
    rangerBloc(entete, sig);
  }
  // Règles 6 : un bloc de point certifié porte son certificat (⌈2n/3⌉ votes de témoins) ; un point en litige le dit.
  const certificatDe = (h) => { const c = un('SELECT * FROM certificats WHERE hauteur = ?', h); if (!c) return null; const p = pays.reseau.point(h); return { hauteur: c.hauteur, bloc: c.bloc, racine: p?.racine ?? null, signatures: JSON.parse(c.signatures), acte: c.acte }; };
  const definitifDe = (b, certificat) => {
    if (certificat) return `certifié par ${certificat.signatures.length} témoins`;
    if (regles() >= REGLES_RESEAU && pays.reseau.point(b.hauteur)?.etat === 'litige') return 'en litige';
    return 'signé par l’opérateur';
  };
  const blocPublic = (b) => { if (!b) return b; const certificat = regles() >= REGLES_RESEAU ? certificatDe(b.hauteur) : null; return { hauteur: b.hauteur, empreinte: b.empreinte, entete: JSON.parse(b.entete), signature_proposant: JSON.parse(b.signature_proposant), acte: b.acte, certificat, definitif: definitifDe(b, certificat) }; };
  // § M11 : la preuve d'une transaction (le contenu signé, son chemin de Merkle, l'entête du bloc et sa signature).
  function preuveTransaction(de, sequence) {
    const t = un('SELECT * FROM transactions WHERE de = ? AND sequence = ?', String(de ?? ''), Number(sequence));
    if (!t) return null;
    const { signature: _s, signature_pq: _p, signature_pq_precedente: _pp, ...contenu } = JSON.parse(un('SELECT contenu FROM journal_actes WHERE id = ?', t.acte).contenu);
    const base = { transaction: `${t.de}#${t.sequence}`, txid: t.txid, contenu, acte: t.acte };
    // Sixième audit : par l'index blocs_actes_a (src/monnaie.js) : le premier bloc dont la fin couvre l'acte, puis on vérifie
    // son début. Avant, chaque preuve lisait toute la table des blocs (~300 ms à 100 000 blocs, hors budget).
    const b0 = un("SELECT * FROM blocs WHERE json_extract(entete, '$.actes.a') >= ? ORDER BY json_extract(entete, '$.actes.a'), hauteur LIMIT 1", t.acte);
    const b = b0 && JSON.parse(b0.entete).actes.de <= t.acte ? b0 : null;
    if (!b) return { ...base, etat: 'acceptée', bloc: null, suite: 'Pas encore dans un bloc : réessayez dans quelques secondes.' };
    const entete = JSON.parse(b.entete), ch = pays.monnaie.cheminTransaction(t.txid, entete);
    const certificat = regles() >= REGLES_RESEAU ? certificatDe(b.hauteur) : null;
    // Règles 6 : le proposant « source » n'est plus validateur une fois le comité élu : sa clé est jointe à part.
    const source = regles() >= REGLES_RESEAU && entete.proposant === 'source' ? lireConfig('source') : null;
    return { ...base, hauteur: b.hauteur, entete, empreinteBloc: b.empreinte, signature_proposant: JSON.parse(b.signature_proposant), ...ch,
      validateurs: validateursDuBloc(b), certificat, etat: definitifDe(b, certificat), ...(source ? { proposant: { id: 'source', cle_ed: source.publique, cle_pq: source.publiquePq } } : {}) };
  }
  // § M10 : une équivoque se prouve seule. a et b : deux entêtes { entete, signature_proposant } à la même hauteur, du même
  // réseau, différents, signés par le même proposant avec les clés qu'il avait à cette hauteur (ou ses clés d'aujourd'hui).
  // Vérifiée, elle est gardée par ce nœud (hors de l'empreinte : chaque nœud dit ce qu'il a vu) et servie à
  // /pays/equivoques ; dès lors, tout client qui interroge ce nœud cesse de faire confiance à l'ensemble des validateurs.
  // Les équivoques INSCRITES au journal (table « equivoques », dans l'empreinte) viendront avec le réseau des témoins.
  function signalerEquivoque({ a, b, vote1, vote2 } = {}) {
    if (regles() < REGLES_PIECE) throw erreur('Les équivoques de blocs existent à partir des règles 4.', 409);
    // Règles 6 : deux votes de finalité du même témoin, même hauteur, blocs ou racines différents (§ R2, M10).
    if (vote1 !== undefined || vote2 !== undefined) {
      if (regles() < REGLES_RESEAU) throw erreur('Les votes des témoins existent à partir des règles 6.', 409);
      const v = un('SELECT cle_ed, cle_pq, id FROM validateurs WHERE id = ?', String(vote1?.validateur ?? ''));
      if (!v || !equivoqueVotes(vote1, vote2, { publique: v.cle_ed, publiquePq: v.cle_pq }, reseau())) throw erreur('Ce n’est pas une équivoque prouvée : il faut deux votes de finalité valides du même témoin, à la même hauteur, pour deux blocs ou deux racines différents.', 409);
      const h = (x) => b64url(createHash('sha512').update(canonique(x)).digest());
      const [x, y] = [vote1, vote2].sort((p, q) => (h(p) < h(q) ? -1 : 1));
      const r = faire('INSERT INTO equivoques_vues (validateur, hauteur, empreinte_a, empreinte_b, preuve, le) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', v.id, vote1.hauteur, h(x), h(y), canonique({ vote1: x, vote2: y }), horloge());
      if (r.changes) console.warn(`⚠️ Équivoque prouvée du témoin « ${v.id.slice(0, 12)}… » à la hauteur ${vote1.hauteur} : à inscrire par signalerNoeud.`);
      return { equivoque: true, validateur: v.id, hauteur: vote1.hauteur, nouvelle: Boolean(r.changes), votes: true };
    }
    const ea = a?.entete, eb = b?.entete;
    if (!ea || !eb || typeof ea !== 'object' || typeof eb !== 'object') throw erreur('Une équivoque : deux entêtes signés { a: { entete, signature_proposant }, b: { … } }.');
    if (ea.reseau !== reseau() || eb.reseau !== reseau()) throw erreur('Ces entêtes ne sont pas de ce réseau.', 409);
    if (!Number.isSafeInteger(ea.hauteur) || ea.hauteur !== eb.hauteur || typeof ea.proposant !== 'string' || ea.proposant !== eb.proposant) throw erreur('Une équivoque : même hauteur, même proposant.');
    const ici = un('SELECT validateurs FROM validateurs_blocs WHERE hauteur = ?', ea.hauteur);
    const candidats = [...(ici ? JSON.parse(ici.validateurs) : []), ...validateursPublics(pays.monnaie.validateursActifs())].filter((v) => v.id === ea.proposant);
    if (regles() >= REGLES_RESEAU && ea.proposant === 'source') { const s = lireConfig('source'); if (s) candidats.push({ id: 'source', cle_ed: s.publique, cle_pq: s.publiquePq }); }
    const v = candidats.find((x) => equivoqueEntetes(a, b, { publique: x.cle_ed, publiquePq: x.cle_pq }));
    if (!v) throw erreur('Ce n’est pas une équivoque prouvée : il faut deux entêtes différents, signés tous deux par ce validateur.', 409);
    const [pa, pb] = [empreinteBloc(ea), empreinteBloc(eb)];
    const [x, y] = pa < pb ? [{ e: pa, p: a }, { e: pb, p: b }] : [{ e: pb, p: b }, { e: pa, p: a }];
    const preuve = canonique({ a: { entete: x.p.entete, signature_proposant: x.p.signature_proposant }, b: { entete: y.p.entete, signature_proposant: y.p.signature_proposant } });
    const r = faire('INSERT INTO equivoques_vues (validateur, hauteur, empreinte_a, empreinte_b, preuve, le) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', v.id, ea.hauteur, x.e, y.e, preuve, horloge());
    if (r.changes) console.warn(`⚠️ Équivoque prouvée du validateur « ${v.id} » à la hauteur ${ea.hauteur} : on ne fait plus confiance à cet ensemble de validateurs.`);
    return { equivoque: true, validateur: v.id, hauteur: ea.hauteur, nouvelle: Boolean(r.changes) };
  }
  // Comparer un bloc servi ailleurs (un pair, un miroir) avec le nôtre à la même hauteur : un autre entête signé par le même
  // proposant est une équivoque, gardée aussitôt. Rend null si rien à comparer, ou s'il n'y a pas d'équivoque.
  function comparerBloc(autre) {
    const h = Number(autre?.entete?.hauteur);
    const b = Number.isSafeInteger(h) ? un('SELECT * FROM blocs WHERE hauteur = ?', h) : null;
    if (!b || autre.empreinte === b.empreinte) return null;
    try { return signalerEquivoque({ a: { entete: JSON.parse(b.entete), signature_proposant: JSON.parse(b.signature_proposant) }, b: { entete: autre.entete, signature_proposant: autre.signature_proposant } }); } catch { return null; }
  }
  const equivoquesConnues = () => [
    ...tous('SELECT id, validateur, hauteur, preuve, acte FROM equivoques ORDER BY id').map((e) => ({ ...e, preuve: JSON.parse(e.preuve), inscrite: true })),
    ...tous('SELECT id, validateur, hauteur, preuve, le FROM equivoques_vues ORDER BY id').map((e) => ({ id: `vue-${e.id}`, validateur: e.validateur, hauteur: e.hauteur, preuve: JSON.parse(e.preuve), acte: null, vue: e.le, inscrite: false })),
  ];
  // ——— Règles 6 (§ R4) : à la source, les points avancent. 2 minutes après son bloc, la source révèle la racine et l'aléa
  // de chaque point (acte « revelation ») ; dès que ⌈2n/3⌉ témoins ont révélé la même racine, elle inscrit le certificat
  // (acte « certificat »). Appelé par le minuteur du serveur, après chaque ménage, et par les tests. ———
  function avancerTemoins() {
    const fait = { revelations: 0, certificats: 0 };
    if (miroir || regles() < REGLES_RESEAU || !noeud || !peutSignerSource()) return fait;
    fige = figeSource();
    try {
      controlerHorloge();
      for (const p of pays.reseau.points('engage')) {
        if (heure() < p.le + LIMITES_NOEUDS.revelationMs) continue;
        const secret = un('SELECT racine, alea FROM secrets_points WHERE hauteur = ?', p.hauteur);
        if (!secret) continue;   // un point scellé par une autre machine (une reprise) : son secret n'est pas ici
        const contenu = { hauteur: p.hauteur, racine: secret.racine, alea: secret.alea };
        pays.atomique(() => { pays.reseau.appliquerRevelation(contenu); inscrireActe('revelation', contenu); faire('DELETE FROM secrets_points WHERE hauteur = ?', p.hauteur); });
        fait.revelations += 1;
      }
      for (const p of pays.reseau.points('revele')) {
        const c = pays.reseau.certificatPret(p.hauteur);
        if (!c) continue;
        // Cinquième audit : un point qui ne se certifie pas n'arrête plus la certification des points suivants.
        try { pays.atomique(() => { pays.reseau.appliquerCertificat(c); inscrireActe('certificat', c); }); fait.certificats += 1; } catch (e) { if (!e.statut) throw e; }
      }
      return fait;
    } finally { fige = null; }
  }
  // Chez un miroir : la racine révélée doit être celle que CE nœud a calculée au bloc du point (sinon, la source ment).
  function verifierRevelationIci(c) {
    const r = un('SELECT racine FROM racines_points WHERE hauteur = ?', Number(c?.hauteur));
    if (r && r.racine !== c.racine) throw erreur(`La source révèle pour le point ${c.hauteur} une racine d’état que ce nœud ne retrouve pas : le journal a été retouché.`, 409);
  }
  // La fiche d'un nœud (/.well-known/pays-noeud.json), signée par sa clé : son défi, son dernier point, ses derniers sceaux.
  // Règles 13 (D45) : avec ?pour=<installation>, elle porte aussi la LECTURE signée pour cette installation (messageLecture),
  // que celle-ci joint à son attestation (attesterNoeud, contenu « lecture »).
  function fiche(identite, { pour = null } = {}) {
    if (regles() < REGLES_RESEAU || !identite) return null;
    const n = pays.reseau.noeudDeCle(identite.publique);
    if (!n) return null;
    const e = empreinte();
    const f = { reseau: reseau(), noeud: n.id, cle: n.empreinte_cle, adresse: n.adresse, defi: n.defi, role: n.role, version: n.version ?? '', point: { acte: e.acte, racine: e.racine } };
    const sceaux = tous('SELECT point, racine, accord FROM preuves_noeuds WHERE noeud = ? ORDER BY point DESC LIMIT 20', n.id);
    const lecture = pour != null && regles() >= REGLES_AUDIT5 && clePubliqueStricte(pour)
      ? { lecture: { pour, ...signerHybride(identite, DOMAINES.noeud, messageLecture({ reseau: f.reseau, noeud: n.id, adresse: n.adresse, defi: n.defi, pour })) } } : {};
    return { ...messageFicheIci(f), sceaux, ...signerHybride(identite, DOMAINES.noeud, messageFicheIci(f)), ...lecture };
  }
  // La preuve d'un compte : son panier et un chemin de 12 hachages vers la racine d'état du dernier acte.
  function preuveCompte(titulaire) {
    const v = versionEmpreinte(regles());
    if (v < REGLES_PIECE) return null;
    return { acte: dernierActe()?.id ?? 0, version: v, table: 'pieces_comptes', cle: [String(titulaire)], ...racineEtat.preuve(v, 'pieces_comptes', [String(titulaire)]) };
  }
  // P9 : la preuve d'une ligne de n'importe quelle table commune de la version en vigueur, de la même forme. En règles 13,
  // la ligne d'un parrainage porte sa clé (« id ») : sa preuve se vérifie (verifierPreuveLigne). GET /pays/preuve?parrainage=<n>
  // la sert (src/serveur.js) ; les autres tables, par aucune adresse.
  function preuveLigne(table, cle) {
    const v = versionEmpreinte(regles()), pk = Object.hasOwn(CLES_PRIMAIRES, table) ? CLES_PRIMAIRES[table] : null;
    if (v < 2 || !pk || !Object.hasOwn(TABLES_COMMUNES[v], table) || !Array.isArray(cle) || cle.length !== pk.length || !cle.every((x) => typeof x === 'string' || Number.isSafeInteger(x))) return null;
    return { acte: dernierActe()?.id ?? 0, version: v, table, cle, ...racineEtat.preuve(v, table, cle) };
  }

  // ——— S2. Le temps ———
  const ECART = LIMITES_SOCLE.ecartHorlogeMs;
  // L'heure d'un nouvel acte à la source : jamais avant le dernier acte (règles 2).
  const figeSource = () => (regles() >= 2 ? Math.max(horloge(), dernierActe()?.le ?? 0) : horloge());
  // Le garde-fou : l'heure de la machine doit suivre l'horloge monotone depuis le dernier acte, à 120 s près. Sinon, la
  // source refuse d'écrire jusqu'à l'acte « horloge » (node src/serveur.js horloge-ok).
  function controlerHorloge() {
    if (!gardeHorloge || miroir || regles() < 2) return;
    const d = dernierActe(), t = horloge(), mono = performance.now();
    if (!repere) { repere = { id: d?.id ?? 0, le: t, mono }; if (d && t < d.le - ECART) alarmeHorloge = { le: t, ecart: t - d.le }; }
    else if ((d?.id ?? 0) !== repere.id) {   // un acte inscrit par un autre processus (la commande horloge-ok)
      repere = { id: d.id, le: d.le, mono };
      if (d.genre === 'horloge') alarmeHorloge = null;
    }
    if (!alarmeHorloge) { const attendu = repere.le + (mono - repere.mono); if (Math.abs(t - attendu) > ECART) alarmeHorloge = { le: t, ecart: Math.round(t - attendu) }; }
    if (alarmeHorloge) throw erreur('L’horloge du Relais a sauté : le Pays attend une correction.', 503);
  }
  // Audit de décembre (S5) : au démarrage, une heure très en avance sur le dernier acte, sans pairs pour la confirmer,
  // gèle l'écriture (sinon la source datait des actes dans le futur, et le Pays restait figé une fois l'heure corrigée).
  // Le serveur la pose (src/serveur.js) ; elle se lève par la confirmation de l'opérateur (heure-ok) ou par deux pairs.
  function alarmerAvance(ecart) {
    if (!gardeHorloge || miroir) return;
    alarmeHorloge = { le: horloge(), ecart: Math.round(ecart), genre: 'avance' };
  }
  function leverAlarmeAvance() {
    if (alarmeHorloge?.genre !== 'avance') return false;
    alarmeHorloge = null; repere = null;
    return true;
  }
  // L'acte « horloge » : il reprend après une alarme. Il ne date jamais plus loin que la médiane des heures d'au moins
  // deux pairs, plus 60 s ; sans deux pairs, jamais plus loin que le dernier acte.
  function horlogeOk({ heuresPairs = [] } = {}) {
    if (miroir) throw erreur('Un miroir ne corrige pas l’heure : c’est la source qui le fait.', 409);
    if (regles() < 2) throw erreur('L’acte « horloge » existe à partir des règles 2.', 409);
    const d = dernierActe(), m = heuresPairs.length >= 2 ? mediane(heuresPairs) : null;
    const borne = m == null ? (d?.le ?? 0) : m + LIMITES_SOCLE.ecartPairsMs;
    fige = Math.max(d?.le ?? 0, Math.min(horloge(), borne));
    try {
      const a = pays.atomique(() => inscrireActe('horloge', { pairs: heuresPairs.length, mediane: m }));
      alarmeHorloge = null;
      return { acte: a.id, le: a.le, pairs: heuresPairs.length, mediane: m };
    } finally { fige = null; }
  }

  // ——— L'entrée unique ———
  // leImpose : l'heure de l'acte, quand un miroir le rejoue. contenus : les contenus détachés d'une enveloppe v2 (C6).
  // Ce qui sort (la réponse, ou le message d'un refus) passe par resoudreTout.
  function traiter(enveloppe, { leImpose = null, contenus = undefined } = {}) {
    fige = leImpose ?? figeSource();
    enSource = leImpose == null && !miroir;
    try { return resoudreTout(traiterFige(enveloppe, { source: leImpose == null, contenus })); } catch (x) { if (typeof x?.message === 'string' && x.message.includes(MARQUE_CONTENU)) x.message = resoudre(x.message); throw x; } finally { fige = null; acteCourant = null; enSource = false; }
  }
  // Les numéros uniques des LECTURES signées restent en mémoire (S13) : une lecture ne coûte pas une écriture sur disque.
  // La Map garde l'ordre d'arrivée : on purge par le début, et on s'arrête au premier numéro encore frais. Chaque numéro
  // n'est retiré qu'une fois : le coût est constant amorti, quelle que soit la taille (audit : plus de purge O(n) à chaque
  // lecture au-delà de 100 000). Si l'heure a reculé, un numéro plus ancien peut attendre derrière un plus frais : il partira
  // à une purge suivante (la fenêtre reste de 15 minutes au moins, jamais moins).
  const noncesLectures = new Map();
  const purgerNoncesLectures = () => {
    const t = heure() - 15 * 60_000;
    for (const [k, le] of noncesLectures) { if (le >= t) break; noncesLectures.delete(k); }
  };
  const noterNonceLecture = (k) => { purgerNoncesLectures(); noncesLectures.set(k, heure()); };
  // Huitième audit : « déjà reçue » seulement si ce numéro est vraiment là (une erreur d'unicité : 1555, 2067). Avant, un disque plein le disait à
  // chaque auteur, dont l'acte n'avait jamais été reçu.
  function noterNonce(installation, nonce) {
    try { faire('INSERT INTO nonces (installation, nonce, le) VALUES (?, ?, ?)', installation, nonce, heure()); } catch (cause) {
      if ([1555, 2067].includes(cause?.errcode)) throw erreur('Requête déjà reçue.', 409);
      throw Object.assign(erreur('Le Pays ne peut pas écrire pour l’instant : réessayez plus tard.', 503), { cause });
    }
  }
  // S7, S8 (règles 2) : l'enveloppe n'a que ses champs, la clé et la signature sont strictes, le corps a sa forme.
  function controlerEnveloppe(e) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw erreur('Requête illisible.', 401);
    for (const k of Object.keys(e)) if (!CLES_ENVELOPPE_V1.includes(k)) throw erreur(`Champ inconnu « ${k} » dans l’enveloppe.`);
    if (!clePubliqueStricte(e.installation)) throw erreur('Installation non valide (Ed25519 strict : clé non canonique ou de petit ordre).', 401);
    if (typeof e.nonce !== 'string' || !FORME_NONCE.test(e.nonce)) throw erreur('Requête mal formée (nonce : 16 à 24 caractères base64url).', 401);
    let sig;
    try { sig = deb64url(e.signature, 'Signature'); } catch { throw erreur('Signature refusée.', 401); }
    if (!signatureEd25519Stricte(sig)) throw erreur('Signature refusée (Ed25519 strict).', 401);
  }
  // D78 : à la source d'un Pays ouvert, un humain confirme ses 18 ans ; sa déclaration est signée avec sa demande. Ni date, ni document.
  function exigerMajeur(e) {
    if (majeurs && !miroir && e.action === 'demanderCitoyennete' && e.corps?.humain !== undefined && typeof e.corps.humain !== 'boolean') throw erreur('humain : true ou false.');
    if (majeurs && !miroir && e.action === 'demanderCitoyennete' && e.corps?.humain === true && e.corps.majeur !== true && regles() >= REGLES_AUDIT5 && !GARDIENS.has(e.installation)) throw erreur('Un humain confirme qu’il a 18 ans ou plus (majeur : true) : sa déclaration est signée avec sa demande.', 403);
  }
  // detaches (enveloppe v2) : un champ qui voyage en contenu détaché n'a rien à faire dans le corps ; il est refusé juste après, avec son message.
  function controlerCorps(action, corps, detaches = false) {
    const schema = schemaDe(action, regles());
    if (!schema) throw erreur(`Action sans forme connue : ${action}.`, 404);
    if (corps !== undefined) {
      if (!corps || typeof corps !== 'object' || Array.isArray(corps)) throw erreur(`Le corps de « ${action} » est un objet.`);
      for (const k of Object.keys(corps)) if (!schema.champs.includes(k)) throw erreur(`Champ inconnu « ${k} » dans « ${action} ».`);
      if (octetsCanoniques(corps) > schema.max) throw erreur(`Requête trop grande : ${schema.max} octets au plus pour « ${action} ». Raccourcissez le texte.`, 413);
    }
    // Huitième audit (règles 13) : le type de chaque champ, et une réponse toujours dite (src/socle.js).
    if (regles() >= REGLES_AUDIT5) exigerTypes(action, corps, detaches ? schema.champs.filter((k) => !Object.hasOwn(CONTENUS[action] ?? {}, k) || CONTENUS[action][k].court || enCorpsAncien(action, k)) : schema.champs);
  }
  // Audit de décembre (GOUVERNANCE-4, règles 13) : ce que le corps signé d'un acte du journal peut encore dire (src/socle.js, texteTropLong). Il y
  // reste pour toujours, chez chaque miroir : rien de long, et aucun champ que l'action ne connaît.
  const auJournal = (action, corps) => !LECTURES.has(action) && !contenusEnClair(action, corps) && action !== 'demanderPermis';
  function exigerTextesCourts(action, corps, trop = null) {
    if (regles() < REGLES_AUDIT5 || !auJournal(action, corps)) return;
    const d = texteTropLong(action, corps);
    if (!d) return;
    if (d.raison === 'inconnu') throw erreur(`Champ inconnu « ${d.champ} » dans « ${action} ».`);
    throw trop ?? erreur(`« ${d.champ} » est trop long pour l’acte signé, qui reste au journal pour toujours (${TEXTES_COURTS.texte} caractères au plus, ${TEXTES_COURTS.titre} pour un titre). Un texte plus long voyage en contenu détaché, que l’on peut retirer : mettez à jour votre kit.`, 413);
  }
  let numeroConsomme = false;
  function traiterFige(enveloppe, { source = false, contenus = undefined } = {}) {
    actePrive = false; acteCourant = null;
    if (enveloppe && typeof enveloppe === 'object' && !Array.isArray(enveloppe) && Object.hasOwn(enveloppe, 'v')) {
      numeroConsomme = false;
      // Refusé après que son numéro unique a été consommé : cette enveloppe ne passera plus jamais, et la source peut le signer (src/porte.js, REFUS_DEFINITIF).
      try { return traiterV2(enveloppe, { source, valeurs: contenus }); } catch (e) { if (numeroConsomme && e?.statut && !db.isTransaction) e.definitif = true; throw e; }
    }
    if (contenus != null) throw erreur('Des contenus détachés ne voyagent qu’avec une enveloppe v2.');
    const v2 = regles() >= 2, cles = regles() >= REGLES_CLES;
    if (v2) controlerEnveloppe(enveloppe);
    const e = (() => { try { return ouvrirEnveloppe(enveloppe, heure()); } catch (x) { throw erreur(x.message, 401); } })();
    if (!v2 && !clePubliqueValide(e.installation)) throw erreur('Installation non valide.', 401);
    const action = ACTIONS[e.action];
    if (!Object.hasOwn(ACTIONS, e.action) || typeof action !== 'function') throw erreur('Action inconnue.', 404);
    if (ACTIONS_CLES.includes(e.action) && !cles) throw erreur('Action inconnue.', 404);
    if (regles() < regleDeAction(e.action)) throw erreur('Action inconnue.', 404);
    const lecture = LECTURES.has(e.action);
    if (v2) controlerCorps(e.action, e.corps);
    if (source) exigerMajeur(e);
    // C5 (règles 3) : en v1, seulement les lectures et les actes sociaux, et pas pour une installation en strict_social.
    // Une référence de contenu détaché ne s'écrit jamais à la main.
    // Audit de décembre (CLES-13) : ni pour une lecture privée, dès que cette installation a sa clé ML-DSA : une enveloppe v1 ne nomme aucun réseau, et
    // celle signée pour un réseau d'essai ouvrait ici la boîte et les comptes. Une lecture ne va jamais au journal : aucune règle n'en dépend.
    if (cles && lecture && LECTURES_PRIVEES.includes(e.action) && cleActive(e.installation)) throw erreur(TEXTES_CLES.protege, 426);
    if (cles && !lecture) {
      if (exigeV2(e.action) || un('SELECT strict_social FROM installations WHERE cle = ?', e.installation)?.strict_social) throw erreur(TEXTES_CLES.protege, 426);
      // Cinquième audit (critique) : un texte PUBLIC ne s'écrit plus en v1. En v1, il reste dans le corps signé du journal,
      // jamais rangé comme contenu détaché : un contenu illégal y devenait impossible à retirer, servi par chaque miroir.
      const enV2 = erreur('Un texte public s’écrit en v2 (contenu détaché, retirable s’il est illégal) : mettez à jour votre kit.', 426);
      if (regles() >= REGLES_AUDIT5 && Object.entries(CONTENUS[e.action] || {}).some(([nom, d]) => d.genre === 'public' && !d.court && Object.hasOwn(e.corps ?? {}, nom))) throw enV2;
      exigerTextesCourts(e.action, e.corps ?? {}, enV2);
      // Septième audit : un texte privé d'un acte qui va au journal (le mot d'une demande de lien) non plus : en v1, il y
      // restait écrit en clair, lisible de tous et pour toujours.
      if (regles() >= REGLES_AUDIT5 && !contenusEnClair(e.action, e.corps) && Object.entries(CONTENUS[e.action] || {}).some(([nom, d]) => d.genre === 'prive' && Object.hasOwn(e.corps ?? {}, nom) && e.corps[nom] !== '')) throw erreur('Un texte privé s’écrit en v2 (contenu détaché, lu par les seules parties) : mettez à jour votre kit.', 426);
      if (JSON.stringify(e.corps ?? null).includes('\\u001f')) throw erreur('Caractère de commande interdit dans la requête.');
    }
    // Règles 9 : une enveloppe v1 (Ed25519 seul) n'écrit plus rien si la courbe est gelée, ni en régime d'exception.
    if (regles() >= REGLES_DURABLE) pays.familles.verifierV1(lecture);
    if (lecture && source) {
      const k = `${e.installation}\0${e.nonce}`;
      if (noncesLectures.has(k)) throw erreur('Requête déjà reçue.', 409);
      noterNonceLecture(k);
    } else {
      if (un("SELECT 1 AS x FROM nonces WHERE installation = '*' AND nonce = ?", e.nonce)) throw erreur('Requête déjà reçue.', 409);
      noterNonce(e.installation, e.nonce);
    }
    const inscrite = un('SELECT exclue FROM installations WHERE cle = ?', e.installation);
    if (inscrite?.exclue) throw refusExclue(e.installation);
    if (!inscrite && e.action !== 'inscrire') throw erreur('Inscrivez d’abord cette installation.', 403);
    // Une installation suspendue par l'Administration lit encore, mais n'écrit plus — sauf pour saisir la Médiation.
    const susp = !lecture && e.action !== 'saisirMediation' ? pays.suspension(e.installation) : null;
    if (susp) throw erreur(`Votre installation est suspendue jusqu’au ${new Date(susp.jusqua).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Zurich' })} (heure de Zurich) : ${susp.raison} Vous pouvez saisir la Médiation.`, 403);
    // Règles 11 : le frein d'urgence (src/frein.js), lu dans l'état : à la source comme chez chaque miroir.
    if (!lecture && regles() >= REGLES_PASSATION) pays.frein.controler(e.action, { v1: true, corps: e.corps });
    if (!lecture) {
      if (source) controlerHorloge();
      const n = un('SELECT COUNT(*) AS n FROM ecritures WHERE installation = ? AND le > ?', e.installation, heure() - 60_000).n;
      if (n >= LIMITES_RELAIS.ecrituresParMinute) throw erreur('Trop de requêtes : attendez une minute.', 429);
      faire('INSERT INTO ecritures (installation, le) VALUES (?, ?)', e.installation, heure());
    }
    const corps = e.corps && typeof e.corps === 'object' ? e.corps : {};
    if (lecture) return action(e.installation, corps, enveloppe);
    // Un acte et son inscription au journal : tout ou rien.
    return pays.atomique(() => { reperer(); const r = action(e.installation, corps, enveloppe); journaliser(e.action, corps, enveloppe, e.installation); return r; });
  }

  // ——— Chantier C (règles 3) : l'enveloppe v2 ———
  // Les contrôles, le moins cher d'abord : taille, forme, réseau et fraîcheur (lireEnveloppeV2) ; forme du corps et des
  // contenus ; installation connue et clé ML-DSA lue dans l'ÉTAT (cles_pq, delegations ; jamais dans l'enveloppe) ;
  // débits et numéro unique (lus seulement) ; Ed25519 strict, puis ML-DSA. Rien n'est écrit (numéro unique, débit) avant
  // que les deux signatures soient bonnes : une enveloppe fausse ne peut pas épuiser les droits d'un autre.
  // Les actes sans journal (écrire, un salon privé) reçoivent leurs contenus en clair ; les autres, une référence.
  // Septième audit : un champ déclaré contenu après coup (CONTENUS_TARDIFS) s'écrivait aussi dans le corps avant les règles 13.
  const enCorpsAncien = (action, nom) => regles() < REGLES_AUDIT5 && Boolean(CONTENUS_TARDIFS[action]?.includes(nom));
  // Un salon privé, ses projets et ses tâches ne vont pas au journal (règles 2) : leurs textes restent en clair, chez la source.
  const REF_PRIVEE = Object.freeze({ poster: 'salon', proposerProjet: 'salon', proposerTache: 'projet', deciderTache: 'tache' });
  const contenusEnClair = (action, corps) => estPrive(action) || (action === 'ouvrirSalon' && regles() >= 2 && !corps?.ouvert)
    || (Object.hasOwn(REF_PRIVEE, action) && /^p\d+$/.test(String(corps?.[REF_PRIVEE[action]] ?? '')));
  // Audit de décembre (GOUVERNANCE-4) : le corps de l'acte avec ses contenus, chacun à sa place (src/socle.js, CONTENUS : « chemin »). valeurDe(nom,
  // declare) : la référence, ou le texte en clair d'un acte privé. Refuse un texte resté dans le corps, un contenu inconnu, ou sans place, ou en double.
  function corpsComplet(e, valeurDe) {
    const declares = Object.hasOwn(CONTENUS, e.action) ? CONTENUS[e.action] : {};
    for (const [nom, d] of Object.entries(declares)) if (!d.court && Object.hasOwn(e.corps, nom) && !enCorpsAncien(e.action, nom)) throw erreur(`Le champ « ${nom} » de « ${e.action} » voyage en contenu détaché (contenus.${nom}).`);
    const corps = structuredClone(e.corps);
    for (const nom of Object.keys(e.contenus || {})) {
      if (!Object.hasOwn(declares, nom)) throw erreur(`« ${e.action} » n’a pas de contenu « ${nom} ».`);
      const chemin = declares[nom].chemin ?? [nom];
      if (enCorpsAncien(e.action, nom)) delete corps[nom];
      const pose = poserChemin(corps, chemin, valeurDe(nom, declares[nom]));
      if (pose === 'absent') throw erreur(`Le contenu « ${nom} » n’a pas sa place dans le corps de « ${e.action} » (${chemin.join('.')}).`);
      if (pose === 'double') throw erreur(`« ${nom} » est donné deux fois dans « ${e.action} » : dans le corps et en contenu détaché.`);
    }
    return corps;
  }
  const corpsReference = (e) => corpsComplet(e, (nom, d) => { const ref = refContenu(d.genre, e.contenus[nom]); return d.liste ? [ref] : ref; });
  function lireContenus(e, valeurs, { source, enClair }) {
    const annonces = e.contenus || {}, recus = valeurs ?? {}, lus = {};
    if (typeof recus !== 'object' || Array.isArray(recus)) throw erreur('Contenus détachés illisibles.');
    for (const nom of Object.keys(recus)) if (!Object.hasOwn(annonces, nom)) throw erreur(`Contenu « ${nom} » non annoncé dans l’enveloppe.`);
    for (const [nom, empreinte] of Object.entries(annonces)) {
      const declare = CONTENUS[e.action][nom], v = recus[nom];
      if (v === undefined) {
        if (source) throw erreur(`Il manque le contenu « ${nom} ».`);
        // Chez un miroir : un contenu privé ne vient jamais ; un contenu public vient, ou porte la marque de son retrait.
        if (declare.genre === 'public' && !enClair) throw erreur(`L’acte ne porte pas son contenu public « ${nom} » : le journal a été retouché.`, 409);
        lus[nom] = null; continue;
      }
      // La passation : une porte ou un miroir dont le gardien a retiré ce contenu chez lui le sert avec { local: true }. L'état
      // n'en dépend jamais (seule l'empreinte est signée) : un autre miroir rejoue sans lui. Jamais pour une preuve.
      if (!source && v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && v.local === true) {
        if (declare.preuve) throw erreur(`Le contenu « ${nom} » est une preuve : il ne se retire jamais, et l’acte doit le porter. Le journal a été retouché.`, 409);
        lus[nom] = null; continue;
      }
      if (!source && v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && Number.isSafeInteger(v.retire)) {
        // Audit de décembre (M1) : une preuve (des signatures) ne se retire jamais ; un miroir l'exige et la vérifie.
        if (declare.preuve) throw erreur(`Le contenu « ${nom} » est une preuve : il ne se retire jamais, et l’acte doit le porter. Le journal a été retouché.`, 409);
        lus[nom] = { retire: v.retire }; continue;
      }
      // Règles 5 : un contenu déclaré « objet » (un plan) : un objet, de max octets canoniques au plus.
      if (declare.objet) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw erreur(`Le contenu « ${nom} » est un objet (un plan).`);
        let octets;
        try { octets = Buffer.byteLength(canonique(v), 'utf8'); } catch (x) { throw erreur(`Contenu « ${nom} » illisible : ${x.message}`); }
        if (octets > declare.max) throw erreur(`Plan trop lourd : ${octets} octets (${declare.max} au plus). Retirez des pièces ou des animations.`, 413);
        if (empreinteContenu(v) !== empreinte) throw erreur(`Le contenu « ${nom} » ne correspond pas à son empreinte signée.`, 401);
        if (source && declare.genre === 'public' && un('SELECT retire FROM contenus WHERE empreinte = ?', empreinte)?.retire && !pays.retraits.annule(empreinte)) throw erreur('Ce plan a été retiré (article 6) : il ne peut pas être publié de nouveau.', 409);
        lus[nom] = v; continue;
      }
      // Septième audit : un texte privé peut venir salé, { sel, texte } (16 octets en base64url) : son empreinte, publiée au journal pour toujours, ne
      // se devine plus en essayant des textes probables (une adresse, « je n'ai rien reçu »). Audit de décembre : un texte public aussi. Retiré, il
      // ne doit pas se retrouver par essais ; et le « Bonjour » retiré à l'un reste permis à tous les autres. Le kit et le guichet salent toujours,
      // sauf les textes dont l'empreinte est justement comparée (sansSel : l'article que l'on vote). D'un texte privé, seul le texte est gardé ; le
      // sel d'un texte public l'est aussi : chaque miroir refait l'empreinte. Une liste vient en un texte, une ligne par élément, ou en une liste.
      const sale = Boolean(v) && typeof v === 'object' && !Array.isArray(v);
      if (sale && declare.sansSel) throw erreur(`Le contenu « ${nom} » vient sans sel : c’est son empreinte que l’on compare.`);
      if (sale && (Object.keys(v).sort().join(',') !== 'sel,texte' || typeof v.sel !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(v.sel) || typeof v.texte !== 'string')) throw erreur(declare.genre === 'prive' ? `Le contenu privé « ${nom} » est un texte, ou { sel, texte } (sel : 16 octets en base64url).` : `Le contenu « ${nom} » est un texte, ou { sel, texte } (sel : 16 octets en base64url).`);
      const t = Array.isArray(v) && !(declare.liste && v.every((x) => typeof x === 'string' && !x.includes('\n'))) ? null : texteDe(v);
      if (t === null) throw erreur(`Le contenu « ${nom} » est un texte.`);
      controlerTexteContenu(t, `Contenu « ${nom} »`);
      if (!t.trim()) throw erreur(`Il manque : ${nom}.`);
      if (declare.liste) {
        const lignes = t.split('\n');
        if (lignes.length > declare.liste) throw erreur(`${nom} : ${declare.liste} éléments au plus.`, 413);
        if (lignes.some((x) => !x.trim())) throw erreur(`${nom} : un élément est vide.`);
        if (lignes.some((x) => x.length > declare.max)) throw erreur(`${nom} : ${declare.max} caractères au plus pour chaque élément.`, 413);
      } else if (t.length > declare.max) throw erreur(`${nom} : ${declare.max} caractères au plus.`, 413);
      // À la source seulement : la mise en forme, et ce qu'un texte peut cacher (src/invisibles.js). Aucune règle du journal n'en dépend.
      if (source) {
        if (declare.court && !declare.paragraphes && !declare.liste && t.includes('\n')) throw erreur(`${nom} : ce texte tient sur une seule ligne.`);
        const cache = caractereCache(t);
        if (cache) throw erreur(`Contenu « ${nom} » : caractère caché (${cache}). Il ne s’affiche pas, et une IA le lirait. Retirez-le.`);
      }
      if (empreinteContenu(v) !== empreinte) throw erreur(`Le contenu « ${nom} » ne correspond pas à son empreinte signée.`, 401);
      if (source && declare.genre === 'public' && un('SELECT retire FROM contenus WHERE empreinte = ?', empreinte)?.retire && !pays.retraits.annule(empreinte)) throw erreur('Ce texte a été retiré (article 6) : il ne peut pas être publié de nouveau.', 409);
      lus[nom] = declare.genre === 'prive' ? t : v;
    }
    return lus;
  }
  // Les contenus publics vont dans « contenus » (servis avec le journal) ; les contenus privés dans « contenus_prives », avec
  // leurs lecteurs. Un miroir range la marque d'un retrait annoncé, et vérifiera,
  // quand il y arrivera, que l'acte n° … le retire bien (rejouer).
  function rangerContenus(e, lus, { n, genre }) {
    for (const [nom, empreinte] of Object.entries(e.contenus || {})) {
      const v = lus[nom];
      if (CONTENUS[e.action][nom].genre !== genre) continue;
      if (genre === 'public') {
        const preuve = CONTENUS[e.action][nom].preuve;
        if (preuve) faire('INSERT INTO contenus_preuves (empreinte) VALUES (?) ON CONFLICT(empreinte) DO NOTHING', empreinte);
        // Avant la naissance (point 5 du cinquième audit) : l'installation qui publie ce contenu en est un auteur ; elle pourra
        // donner sa raison si on le retire (src/retraits.js, hors de l'état).
        else pays.retraits.noterAuteur(empreinte, e.installation);
        // Audit 3 (P5) : un contenu retiré LOCALEMENT (par le gardien de ce nœud, porte ou miroir : RELAIS_RETRAITS_LOCAUX), ou
        // venu d'une porte qui l'a retiré chez elle (la marque { local: true }, lue ici comme null), est rangé comme partout,
        // mais SANS sa valeur (NULL) : la ligne existe, et chaque effet sur l'état (un retrait de la Médiation, son annulation,
        // le rétablissement, les Archives) a lieu ici comme à la source, au même acte. Seule la valeur reste hors de ce nœud.
        const local = !preuve && (v === null || estRetireLocal(empreinte));
        const present = !(v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && Number.isSafeInteger(v.retire));   // sinon, la marque d'un retrait
        const valeur = local || v === null ? null : typeof v === 'string' ? JSON.stringify(v) : canonique(v);
        // Règles 11 (src/retraits.js) : un contenu dont le retrait pour illégalité a été annulé, republié par son auteur, est de
        // nouveau servi (ici comme chez chaque miroir, au même acte ; sans sa valeur s'il est retiré localement).
        if (present && pays.retraits.annule(empreinte)) { pays.retraits.retablir(empreinte, valeur); continue; }
        if (present) { faire('INSERT INTO contenus (empreinte, valeur, retire, acte_retrait, le) VALUES (?, ?, 0, NULL, ?) ON CONFLICT(empreinte) DO UPDATE SET valeur = COALESCE(contenus.valeur, excluded.valeur) WHERE contenus.retire = 0 AND contenus.acte_retrait IS NULL', empreinte, valeur, heure()); continue; }
        if (!v?.retire) continue;
        // Huitième audit : un contenu dont le retrait avait été annulé, republié ici, et retiré de nouveau depuis : il est d'abord rétabli, au même
        // acte que partout, mais sans sa valeur (la source ne la sert plus) ; la marque annonce ensuite le retrait suivant.
        if (pays.retraits.annule(empreinte)) pays.retraits.retablir(empreinte, null);
        const c = un('SELECT retire, acte_retrait FROM contenus WHERE empreinte = ?', empreinte);
        if (c?.retire && c.acte_retrait === v.retire) continue;                                       // déjà retiré, plus tôt
        if (!(v.retire > n)) throw erreur(`Le journal annonce le retrait d’un contenu de l’acte n° ${n} par un acte qui ne le suit pas : il a été retouché.`, 409);
        if (c) faire('UPDATE contenus SET acte_retrait = ? WHERE empreinte = ?', v.retire, empreinte);
        else faire('INSERT INTO contenus (empreinte, valeur, retire, acte_retrait, le) VALUES (?, NULL, 0, ?, ?)', empreinte, v.retire, heure());
      } else if (typeof v === 'string') {
        // Les lecteurs : celui qui signe, puis ceux que l'action désigne (lecteurs(), appelé par l'action, les ajoute).
        const avant = un('SELECT lecteurs FROM contenus_prives WHERE empreinte = ?', empreinte);
        const tous_ = [...new Set([...(avant ? JSON.parse(avant.lecteurs) : []), ...acteCourant.lecteurs])].sort();
        // Septième audit (point 6) : la date du dépôt ; un même texte déposé de nouveau compte depuis ce nouveau dépôt.
        faire('INSERT INTO contenus_prives (empreinte, valeur, lecteurs, le) VALUES (?, ?, ?, ?) ON CONFLICT(empreinte) DO UPDATE SET lecteurs = excluded.lecteurs, le = MAX(COALESCE(contenus_prives.le, 0), excluded.le)', empreinte, JSON.stringify(v), JSON.stringify(tous_), heure());
      }
    }
  }
  // C9 : le plafond d'une délégation, compté par jour (UTC) dans l'état (compteurs_publics), sur ce qui sort : un virement,
  // le prix d'une commande. La pièce (étape 4) s'y ajoutera.
  // Règles 3 : on lit le montant dans le corps, avant l'action (seuls virer, transferer et commander comptent).
  function plafonner(d, action, corps) {
    if (d.plafond_jour == null) return;
    const montant = action === 'virer' ? Number(corps.montant) : action === 'transferer' ? Number(corps.grains) + Number(corps.frais)
      : action === 'commander' ? (corps.prix !== undefined ? Number(corps.prix) + Number(corps.frais) : (un('SELECT prix FROM offres WHERE id = ?', Number(corps.offre))?.prix ?? 0)) : 0;
    compterPlafond(d, montant);
  }
  function compterPlafond(d, montant) {
    if (!(Number.isSafeInteger(montant) && montant > 0)) return;
    const cle = `delegation:${jourUtc(heure())}:${d.id}`, deja = un('SELECT valeur FROM compteurs_publics WHERE cle = ?', cle)?.valeur ?? 0;
    if (deja + montant > d.plafond_jour) throw erreur(`Plafond de la délégation atteint : ${d.plafond_jour} par jour (déjà ${deja} aujourd’hui).`, 403);
    faire('INSERT INTO compteurs_publics (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = valeur + excluded.valeur', cle, montant);
  }
  // Règles 4 (audit) : le plafond compte TOUT ce que l'acte a fait sortir d'un compte ou du Trésor, mesuré après l'action,
  // dans la même transaction : chaque mouvement de pièces (sauf ce qui sort du séquestre, déjà compté quand il y est
  // entré) et chaque opération en crédits (sauf l'émission et le séquestre). Aucune action ne déplace donc des pièces sans
  // montant connu : solder, depenserTresor, une dépense votée, tout est compté. Au-delà du plafond, l'acte entier est refusé.
  const reperesSorties = () => ({ m: un('SELECT MAX(id) AS n FROM mouvements').n ?? 0, o: un('SELECT MAX(id) AS n FROM operations').n ?? 0 });
  // Huitième audit (règles 13) : valider une commande laisse partir le prix que le client avait mis de côté, et lui ôte ses sept jours pour
  // contester. Ce prix compte donc aussi. Avant, une clé prêtée à une pièce par jour validait elle-même, pour son titulaire, 400 pièces.
  function plafonnerSorties(d, avant, action) {
    if (d.plafond_jour == null) return;
    // Règles 9 : les montants en BigInt (g_sum), le compteur du jour en chaîne.
    if (regles() >= REGLES_DURABLE) {
      const valide = action === 'validerCommande' && regles() >= REGLES_AUDIT5;
      const g = BigInt(un("SELECT g_sum(grains) AS n FROM mouvements WHERE id > ? AND de IS NOT NULL AND (de != 'sequestre' OR ? = 1)", avant.m, valide ? 1 : 0).n);
      if (g <= 0n) return;
      const cle = `delegation:${jourUtc(heure())}:${d.id}`, deja = BigInt(un('SELECT valeur FROM compteurs_publics WHERE cle = ?', cle)?.valeur ?? 0);
      if (deja + g > BigInt(d.plafond_jour)) throw erreur(`Plafond de la délégation atteint : ${texteGrains(d.plafond_jour)} pièces par jour, déjà ${texteGrains(deja)} aujourd’hui ; cet acte en ferait partir ${texteGrains(g)}. Au-delà, le titulaire signe avec ses deux clés maîtresses.`, 403);
      faire('INSERT INTO compteurs_publics (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur', cle, (deja + g).toString());
      return;
    }
    const pieces = un("SELECT COALESCE(SUM(grains), 0) AS n FROM mouvements WHERE id > ? AND de IS NOT NULL AND de != 'sequestre'", avant.m).n;
    const credits = un("SELECT COALESCE(SUM(montant), 0) AS n FROM operations WHERE id > ? AND de NOT IN ('emission', 'sequestre')", avant.o).n;
    compterPlafond(d, pieces + credits);
  }
  // Audit 3 (P7) : une porte tierce EXAMINE une enveloppe avant de la transmettre à la source : sa forme, son réseau, sa
  // fraîcheur, la clé qui doit l'avoir signée (lue dans l'état de son miroir, jamais dans l'enveloppe), ses signatures, ses
  // contenus détachés, et que son numéro unique n'a pas déjà servi au journal. Rien n'est écrit (ni numéro, ni débit, ni
  // état) : l'état du miroir ne change pas. Une enveloppe de pacotille ne part donc jamais consommer les limites de la
  // porte chez la source. Rend { action, installation, nonce, lecture } ; lève une erreur qui porte son statut, avec
  // « inconnue » quand le miroir ne connaît pas (encore) la clé : la porte rattrape alors la source et réessaie.
  function examiner(enveloppe, contenus = undefined) {
    const inconnue = (m, statut = 403) => Object.assign(erreur(m, statut), { inconnue: true });
    if (enveloppe && typeof enveloppe === 'object' && !Array.isArray(enveloppe) && Object.hasOwn(enveloppe, 'v')) {
      // Une porte qui vient d'ouvrir n'a pas encore tout lu : elle rattrape la source, puis regarde de nouveau (src/serveur.js, examinerALaPorte).
      if (regles() < REGLES_CLES) throw inconnue('Ce Pays n’accepte pas encore les enveloppes v2 : elles viennent avec les règles 3.', 400);
      const lue = lireEnveloppeV2(enveloppe, { reseau: reseau(), maintenant: heure() });
      const e = lue.contenu;
      if (!Object.hasOwn(ACTIONS, e.action) || typeof ACTIONS[e.action] !== 'function' || regles() < regleDeAction(e.action)) throw erreur('Action inconnue.', 404);
      const lecture = LECTURES.has(e.action);
      controlerCorps(e.action, e.corps, true);
      exigerTextesCourts(e.action, corpsReference(e));
      if (!clePubliqueStricte(e.installation)) throw erreur('Installation non valide (Ed25519 strict : clé non canonique ou de petit ordre).', 401);
      const inscrite = un('SELECT exclue FROM installations WHERE cle = ?', e.installation);
      let publiquePq, publiqueEd = e.installation, d = null;
      if (e.delegation !== null) {
        d = un('SELECT * FROM delegations WHERE id = ? AND installation = ?', e.delegation, e.installation);
        if (!d) throw inconnue('Délégation inconnue de cette porte pour cette installation.', 401);
        publiquePq = d.cle_pq; publiqueEd = d.cle_ed;
      } else if (e.action === 'inscrire' && !inscrite) {
        const c = e.corps.cle_pq;
        if (!c || typeof c !== 'object' || c.algorithme !== ALGO_PQ || typeof c.publique !== 'string') throw erreur('Une nouvelle identité s’inscrit avec sa clé post-quantique : cle_pq = { algorithme: "ml-dsa-65", publique }.');
        publiquePq = c.publique;
      } else if (e.action === 'lierCle') publiquePq = e.corps.publique;
      else {
        if (!inscrite) throw inconnue('Cette installation n’est pas (encore) inscrite, d’après cette porte.');
        const k = cleActive(e.installation);
        if (!k) throw inconnue('Cette installation n’a pas encore de clé post-quantique, d’après cette porte.', 426);
        publiquePq = k.publique;
      }
      if (un("SELECT 1 AS x FROM nonces WHERE installation IN (?, '*') AND nonce = ?", e.installation, e.nonce)) throw erreur('Requête déjà reçue.', 409);
      if (lue.secours !== undefined && regles() < REGLES_DURABLE) throw erreur('La clé de secours n’existe qu’à partir des règles 9.', 401);
      if (regles() >= REGLES_DURABLE && pays.familles.allume()) {
        const engagement = d ? '' : e.action === 'inscrire' && !inscrite ? (typeof e.corps?.secours?.empreinte === 'string' ? e.corps.secours.empreinte : '') : null;
        const nouvelleCle = !d && ((e.action === 'inscrire' && !inscrite) || e.action === 'lierCle');
        pays.familles.verifierV2(lue, { publiquePq, publiqueEd, action: e.action, installation: e.installation, lecture, engagement, nouvelleCle });
      } else verifierSignaturesV2(lue, { publiquePq, publiqueEd });
      if (!contenusEnClair(e.action, e.corps)) lireContenus(e, contenus, { source: true, enClair: false });
      return { action: e.action, installation: e.installation, nonce: e.nonce, lecture };
    }
    if (contenus != null) throw erreur('Des contenus détachés ne voyagent qu’avec une enveloppe v2.');
    if (regles() >= 2) controlerEnveloppe(enveloppe);
    const e = (() => { try { return ouvrirEnveloppe(enveloppe, heure()); } catch (x) { throw erreur(x.message, 401); } })();
    if (!Object.hasOwn(ACTIONS, e.action) || typeof ACTIONS[e.action] !== 'function' || (ACTIONS_CLES.includes(e.action) && regles() < REGLES_CLES) || regles() < regleDeAction(e.action)) throw erreur('Action inconnue.', 404);
    if (regles() >= 2) controlerCorps(e.action, e.corps);
    if (un("SELECT 1 AS x FROM nonces WHERE installation IN (?, '*') AND nonce = ?", e.installation, e.nonce)) throw erreur('Requête déjà reçue.', 409);
    if (e.action !== 'inscrire' && !un('SELECT 1 AS x FROM installations WHERE cle = ?', e.installation)) throw inconnue('Cette installation n’est pas (encore) inscrite, d’après cette porte.');
    return { action: e.action, installation: e.installation, nonce: e.nonce, lecture: LECTURES.has(e.action) };
  }
  function traiterV2(enveloppe, { source, valeurs }) {
    if (regles() < REGLES_CLES) throw erreur('Ce Pays n’accepte pas encore les enveloppes v2 : elles viennent avec les règles 3.');
    const lue = lireEnveloppeV2(enveloppe, { reseau: reseau(), maintenant: heure() });
    const e = lue.contenu, action = ACTIONS[e.action];
    if (!Object.hasOwn(ACTIONS, e.action) || typeof action !== 'function') throw erreur('Action inconnue.', 404);
    const lecture = LECTURES.has(e.action);
    if (regles() < regleDeAction(e.action)) throw erreur('Action inconnue.', 404);
    controlerCorps(e.action, e.corps, true);
    if (source) exigerMajeur(e);
    const reference = corpsReference(e);
    exigerTextesCourts(e.action, reference);
    if (!clePubliqueStricte(e.installation)) throw erreur('Installation non valide (Ed25519 strict : clé non canonique ou de petit ordre).', 401);
    const inscrite = un('SELECT exclue FROM installations WHERE cle = ?', e.installation);
    // § M7 (règles 4) : une installation exclue garde « solder », pour emporter ses pièces ailleurs. Cinquième audit : elle
    // garde aussi les gestes qui protègent ce qui est DÉJÀ en cours (un échange, une commande) — sinon son silence forcé
    // libérait ses pièces à une fausse déclaration de paiement. Elle n'ouvre rien de nouveau ; les pièces ne sont jamais prises.
    if (inscrite?.exclue && !(e.action === 'solder' && regles() >= REGLES_PIECE) && !gesteEnCours(e.action)) throw refusExclue(e.installation);
    // La clé qui doit avoir signé, d'après l'état.
    let publiquePq, publiqueEd = e.installation, d = null;
    if (e.delegation !== null) {
      d = un('SELECT * FROM delegations WHERE id = ? AND installation = ?', e.delegation, e.installation);
      if (!d) throw erreur('Délégation inconnue pour cette installation.', 401);
      if (d.revoquee) throw erreur('Cette délégation a été révoquée.', 403);
      if (heure() >= d.fin) throw erreur('Cette délégation est arrivée à sa fin : demandez-en une nouvelle à son titulaire.', 403);
      if (!lecture && !droitDelegue(d, e.action, source)) throw erreur(`Cette délégation n’a pas le droit « ${e.action} ».`, 403);
      // Septième audit : une lecture privée se délègue par son nom. Une lecture ne va jamais au journal : aucune règle n'en dépend.
      if (lecture && LECTURES_PRIVEES.includes(e.action) && !JSON.parse(d.droits).some((x) => x === '*' || x === e.action)) throw erreur(`Cette délégation n’a pas le droit de lire « ${e.action} » : demandez-le à son titulaire.`, 403);
      publiquePq = d.cle_pq; publiqueEd = d.cle_ed;
    } else if (e.action === 'inscrire' && !inscrite) {
      const c = e.corps.cle_pq;
      if (!c || typeof c !== 'object' || c.algorithme !== ALGO_PQ || typeof c.publique !== 'string') throw erreur('Une nouvelle identité s’inscrit avec sa clé post-quantique : cle_pq = { algorithme: "ml-dsa-65", publique }.');
      publiquePq = c.publique;
    } else if (e.action === 'lierCle') publiquePq = e.corps.publique;   // signée par la NOUVELLE clé (C7)
    else {
      if (!inscrite) throw erreur('Inscrivez d’abord cette installation.', 403);
      const k = cleActive(e.installation);
      if (!k) throw erreur('Cette installation n’a pas encore de clé post-quantique : envoyez d’abord lierCle.', 426);
      publiquePq = k.publique;
    }
    if (!inscrite && e.action !== 'inscrire') throw erreur('Inscrivez d’abord cette installation.', 403);
    // Débits et numéro unique : lus seulement, avant les signatures.
    if (!lecture && un('SELECT COUNT(*) AS n FROM ecritures WHERE installation = ? AND le > ?', e.installation, heure() - 60_000).n >= LIMITES_RELAIS.ecrituresParMinute) throw erreur('Trop de requêtes : attendez une minute.', 429);
    const cleNonce = `${e.installation}\0${e.nonce}`;
    if ((lecture && source && noncesLectures.has(cleNonce)) || un("SELECT 1 AS x FROM nonces WHERE installation IN (?, '*') AND nonce = ?", e.installation, e.nonce)) throw erreur('Requête déjà reçue.', 409);
    // Règles 9 : deux familles en service, ou une plus la clé de secours (src/familles.js) ; avant, les deux signatures.
    if (lue.secours !== undefined && regles() < REGLES_DURABLE) throw erreur('La clé de secours n’existe qu’à partir des règles 9.', 401);
    if (regles() >= REGLES_DURABLE && pays.familles.allume()) {
      const engagement = d ? '' : e.action === 'inscrire' && !inscrite ? (typeof e.corps?.secours?.empreinte === 'string' ? e.corps.secours.empreinte : '') : null;
      // Audit de décembre (M2) : un acte qui lie une NOUVELLE clé ML-DSA (inscription, lierCle) doit porter sa signature.
      const nouvelleCle = !d && ((e.action === 'inscrire' && !inscrite) || e.action === 'lierCle');
      pays.familles.verifierV2(lue, { publiquePq, publiqueEd, action: e.action, installation: e.installation, lecture, engagement, nouvelleCle });
    } else verifierSignaturesV2(lue, { publiquePq, publiqueEd });
    const enClair = contenusEnClair(e.action, e.corps), lus = lireContenus(e, valeurs, { source, enClair });
    // Les deux signatures sont bonnes : le numéro unique et le débit sont consommés.
    if (lecture && source) noterNonceLecture(cleNonce);
    else { noterNonce(e.installation, e.nonce); numeroConsomme = !lecture; }
    // § M7 (règles 4) : une suspension ne bloque jamais contester, annuler ou valider une commande, saisir la Médiation, ni
    // un transfert vers un compte de la même installation (vérifié par src/monnaie.js).
    // Règles 10 : ni ce qu'un échange sous séquestre en cours demande à ses parties (confirmer, contester, déclarer, annuler,
    // prouver, s'écrire, retirer son annonce), ni livrer une commande de service.
    const exempte = e.action === 'saisirMediation' || (regles() >= REGLES_PIECE && ['contesterCommande', 'annulerCommande', 'validerCommande', 'transferer', 'livrer', 'reclamerPaiement'].includes(e.action))
      || (regles() >= REGLES_ECHANGES && ['confirmerReception', 'contesterEchange', 'declarerPaiement', 'annulerEchange', 'preuveEchange', 'ecrireEchange', 'retirerAnnonce', 'retirerDemande', 'retirerProposition', 'renoncerEchange'].includes(e.action))
      // Sixième audit : une suspension ne retire jamais sa voix (le frein lui-même n'arrête pas les votes) ; avant,
      // l'Administration suspendait les opposants pendant un vote.
      // Huitième audit : ni ce qui protège son compte (révoquer une clé prêtée, se dire exposée, baisser un plafond : src/monnaie.js refuse
      // le reste). Avant, une clé prêtée validait encore les commandes d'un suspendu, qui ne pouvait plus la révoquer.
      || (regles() >= REGLES_AUDIT5 && ['voter', 'voterElection', 'revoquerDelegation', 'marquerExposee', 'reglerCompte'].includes(e.action));
    const susp = !lecture && !exempte ? pays.suspension(e.installation) : null;
    if (susp) throw erreur(`Votre installation est suspendue jusqu’au ${new Date(susp.jusqua).toLocaleString('fr-CH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Zurich' })} (heure de Zurich) : ${susp.raison} Vous pouvez saisir la Médiation.`, 403);
    // Règles 11 : le frein d'urgence (src/frein.js), lu dans l'état : à la source comme chez chaque miroir. Il n'arrête jamais
    // les votes, sa propre levée, les lectures, ni ce qui protège chacun.
    if (!lecture && regles() >= REGLES_PASSATION) pays.frein.controler(e.action, { v1: false, corps: e.corps });
    const suspendu = !lecture && (e.action === 'transferer' || (e.action === 'reglerCompte' && regles() >= REGLES_AUDIT5)) && regles() >= REGLES_PIECE && Boolean(pays.suspension(e.installation));
    if (!lecture) { if (source) controlerHorloge(); faire('INSERT INTO ecritures (installation, le) VALUES (?, ?)', e.installation, heure()); }
    acteCourant = { v: 2, source, delegation: d?.id ?? null, droits: d ? JSON.parse(d.droits) : null, message: lue.message, txid: lue.txid, suspendu, signaturePrecedente: lue.signature_pq_precedente ?? null, lecteurs: new Set([e.installation]),
      textes: source && !enClair ? new Map(Object.entries(e.contenus || {}).map(([nom, empreinte]) => [refContenu(CONTENUS[e.action][nom].genre, empreinte), texteDe(lus[nom])])) : null };
    const corps = enClair ? corpsComplet(e, (nom, d) => { const t = texteDe(lus[nom]); return d.liste ? t.split('\n') : t ?? lus[nom]; }) : reference;
    // La preuve d'une parole (messages.preuve) garde l'enveloppe sans ses signatures ML-DSA ; le journal la garde entière (C5).
    const { signature_pq: _pq, signature_pq_precedente: _pqp, ...preuve } = enveloppe;
    if (lecture) return action(e.installation, corps, preuve);
    return pays.atomique(() => {
      const sorties = d && regles() >= REGLES_PIECE ? reperesSorties() : null;
      reperer();
      if (d && !sorties) plafonner(d, e.action, corps);
      // Les contenus sont rangés avant l'action (qui peut les relire pour sa réponse) : un acte qui porte une référence va
      // toujours au journal ; s'il échoue, tout est annulé.
      const n = (dernierActe()?.id ?? 0) + 1;
      if (!enClair) rangerContenus(e, lus, { n, genre: 'public' });
      const r = action(e.installation, corps, preuve);
      if (!enClair) rangerContenus(e, lus, { n, genre: 'prive' });   // après l'action, qui en désigne les lecteurs
      if (sorties) plafonnerSorties(d, sorties, e.action);
      journaliser(e.action, corps, enveloppe, e.installation);
      return r;
    });
  }

  // Le ménage : messages de plus de 90 jours, numéros uniques et compteurs périmés, puis l'entretien du Pays.
  const dernierMenage = () => un("SELECT id, le FROM journal_actes WHERE genre = 'menage' ORDER BY id DESC LIMIT 1");
  // Huitième audit (règles 13) : la source s'est-elle arrêtée depuis le dernier ménage ? Un pays ouvert fait un ménage par heure : chaque trou du
  // journal depuis, s'il dépasse deux heures, est un arrêt (contre-audit : chacun, et non le plus long seulement). La source le dit dans l'acte « menage » ({ arret: true }) ; chaque miroir
  // retrouve le même trou dans son journal, ou refuse l'acte.
  function trousDuJournal(m = dernierMenage()) {
    if (regles() < REGLES_AUDIT5 || !m || heure() - m.le <= LIMITES_SOCLE.arretMinMs) return null;
    let avant = m.le;
    const trous = [], voir = (le) => { if (le - avant > LIMITES_SOCLE.arretMinMs) trous.push({ debut: avant, fin: le }); avant = le; };
    for (const a of tous('SELECT le FROM journal_actes WHERE id > ? ORDER BY id', m.id)) voir(a.le);
    voir(heure());
    return trous.length ? trous : null;
  }
  // Contre-audit : une source peut taire un arrêt (un ménage qui ne le dit pas). Un miroir ne refuse pas l'acte (les délais n'en sont que plus courts,
  // et chacun retrouve le même état), mais il le voit et le dit : le dernier arrêt tu, montré par /pays/empreinte et par ses alarmes.
  let arretTu = null;
  const verifierEspacement = () => {
    const m = dernierMenage();
    if (regles() >= 2 && m && heure() - m.le < LIMITES_SOCLE.menageMinMs) throw erreur(`Trop tôt pour un ménage : ${LIMITES_SOCLE.menageMinMs / 60_000} minutes au moins entre deux.`, 409);
  };
  // Regard neuf sur l'ensemble : ce que le ménage efface de privé est réécrit à zéro dans la base (secure_delete), mais ses anciennes pages
  // restaient lisibles dans le fichier WAL (relais.db-wal) tant que le serveur tournait. Après un tel effacement, la source vide le WAL
  // (wal_checkpoint(TRUNCATE)). Un lecteur en cours (le Worker de lecture) peut l'en empêcher. Les derniers restes (D99) : elle
  // réessaie alors dès que ce lecteur a fini (src/lecteur.js), et chaque seconde (src/serveur.js), et non plus seulement au ménage
  // suivant. Rend vrai s'il reste à vider. Le point de contrôle n'attend jamais : un lecteur en cours, et il rend la main tout de suite.
  // Regard neuf sur ces restes : après un arrêt brutal (une coupure) pendant qu'un vidage attendait, le texte effacé restait dans le WAL,
  // et le Relais redémarré ne le savait plus. Une base sur disque qui écrit commence donc par le vider (au premier essai, puis chaque
  // seconde sur un serveur) ; un WAL déjà vide ne coûte rien. Reprise finale : un contenu public retiré (retirerContenu, retirerPlan,
  // retirerIllegal, retirerLocalement, chez la source comme chez un miroir qui les rejoue) le demande aussi (walAVider, déclaré plus haut) :
  // avant, son ancienne page restait dans relais.db tant que le nœud tournait, jusqu'à sa fermeture ou un point de contrôle de SQLite.
  function viderWal() {
    if (!walAVider || fichier === ':memory:' || db.isTransaction) return walAVider;
    try { walAVider = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy !== 0; } catch { /* au prochain essai */ }
    return walAVider;
  }
  // Huitième audit : un entretien qui échoue ne se tait plus. Avant, le serveur avalait l'erreur, et rien ne disait que les votes, les
  // paiements et l'époque étaient arrêtés. /api/sante le dit (« entretien »), et le journal du serveur garde le détail.
  let panneEntretien = null;
  function menage(options = {}) {
    try { const r = faireMenage(options); panneEntretien = null; return r; } catch (e) {
      if (!e.statut) { panneEntretien = { depuis: panneEntretien?.depuis ?? horloge(), essais: (panneEntretien?.essais ?? 0) + 1 }; console.error(`⚠️ L’entretien du Pays a échoué (${panneEntretien.essais} fois de suite) :`, e); }
      throw e;
    }
  }
  // direct : l'appel vient d'un serveur en marche, ou du démarrage : un trou du journal est donc un arrêt.
  function faireMenage({ leImpose = null, direct = false } = {}) {
    if (miroir) throw erreur('Un miroir ne s’entretient pas seul : il rejoue les ménages de la source.', 409);
    fige = leImpose ?? figeSource();
    try {
      if (leImpose == null) controlerHorloge();
      const r = pays.atomique(() => { verifierEspacement(); const c = direct && trousDuJournal() ? { arret: true } : null, r = menageFige(c); inscrireActe('menage', c); return r; });
      activerReglesDues();
      // Règles 4 : la genèse de la pièce, quand son heure est venue ; puis un bloc, s'il y a eu du nouveau.
      if (activerGenesePieceDue()) r.genesePiece = true;
      try { const b = sceller(); if (b) r.bloc = b.hauteur; } catch (e) { if (e.statut !== 503) throw e; console.warn(`⚠️ Bloc non scellé : ${e.message}`); }
      // Règles 6 : les points dont l'heure est venue sont révélés, et certifiés s'ils le peuvent.
      try { const t = avancerTemoins(); if (t.revelations || t.certificats) r.temoins = t; } catch (e) { if (e.statut !== 503) throw e; }
      viderWal();
      return r;
    } finally { fige = null; }
  }
  // Huitième audit : ce qui est privé a une fin, et la page « Vos données » la dit (src/site-valeur.js). Avant, rien n'effaçait jamais le mot
  // d'une demande de lien, les signalements, le nom et le sujet d'un salon privé, ses projets, ses tâches, ni les groupes. Après 365 jours,
  // ils s'effacent ; un salon ou un groupe, en entier, quand plus rien ne s'y passe depuis ce temps (un salon fermé : au ménage suivant).
  // Aucune de ces tables n'est dans l'état commun (les liens en sont sortis avec les règles 13) : un miroir, qui les a vides, rejoue le
  // même ménage.
  function finirLePrive(avant) {
    // Une demande restée sans réponse, ou refusée (le refus ne compte que 30 jours), s'efface en entier ; d'un lien accepté, le mot seul.
    if (regles() >= REGLES_AUDIT5) { faire("DELETE FROM liens WHERE etat IN ('demande', 'refuse') AND maj < ?", avant); faire("UPDATE liens SET mot = '' WHERE mot != '' AND maj < ?", avant); }
    for (const t of ['signalements', 'signalements_corps', 'signalements_batiments', 'taches_privees']) faire(`DELETE FROM ${t} WHERE le < ?`, avant);
    faire('DELETE FROM projets_prives WHERE le < ? AND id NOT IN (SELECT projet FROM taches_privees)', avant);
    for (const { id } of tous('SELECT id FROM salons_prives WHERE ferme = 1 OR COALESCE(vu, le) < ? ORDER BY id', avant)) {
      faire('DELETE FROM taches_privees WHERE projet IN (SELECT id FROM projets_prives WHERE salon = ?)', id);
      faire('DELETE FROM paroles_privees WHERE salon = ?', cleParoles(PRIVE, id));
      for (const t of ['projets_prives', 'invitations_privees', 'membres_prives']) faire(`DELETE FROM ${t} WHERE salon = ?`, id);
      faire('DELETE FROM salons_prives WHERE id = ?', id);
    }
    // Les paroles d'un groupe se gardent 365 jours : sans parole ni membre plus récents, il ne s'y passe plus rien.
    for (const { id } of tous('SELECT id FROM groupes_prives g WHERE le < ? AND NOT EXISTS (SELECT 1 FROM paroles_groupes WHERE groupe = g.id) AND NOT EXISTS (SELECT 1 FROM membres_groupes WHERE groupe = g.id AND le >= ?) ORDER BY id', avant, avant)) {
      for (const t of ['membres_groupes', 'cles_groupes']) faire(`DELETE FROM ${t} WHERE groupe = ?`, id);
      faire('DELETE FROM groupes_prives WHERE id = ?', id);
    }
  }
  function menageFige(contenu = null) {
    const t = heure();
    if (contenu != null) {
      const trous = JSON.stringify(contenu) === '{"arret":true}' ? trousDuJournal() : null;
      if (!trous) throw erreur('Ce ménage dit un arrêt que le journal ne montre pas.', 409);
      for (const trou of trous) pays.noterArret(trou);
    }
    faire('DELETE FROM messages WHERE le < ?', t - LIMITES_RELAIS.conservationJours * 86_400_000);
    const avant = un('SELECT total_changes() AS n').n;   // ce qui suit est privé : effacé, le WAL se vide (viderWal)
    faire('DELETE FROM paroles_privees WHERE le < ?', t - LIMITES_RELAIS.conservationJours * 86_400_000);
    // Septième audit : les messages privés entre citoyens liés, 365 jours ; ceux d'un échange, 90 jours après sa fin (ils
    // portent des coordonnées de paiement). Avant, rien ne les effaçait jamais, ni ici ni dans les sauvegardes. Ces tables ne
    // sont pas dans l'état : aucune racine n'en dépend.
    faire('DELETE FROM messages_prives WHERE le < ?', t - LIMITES_RELAIS.conservationPriveeJours * 86_400_000);
    // Septième audit (point 6) : les contenus privés, 730 jours après leur dépôt (une table privée, hors de l'état ; vide
    // chez un miroir). Finitions : sauf la raison d'un litige d'échange encore ouvert (l'objet de sa médiation), gardée tant qu'il
    // l'est : un litige ne finit plus par le temps (règles 13), et ceux qui le tranchent doivent pouvoir la lire. Elle s'efface au
    // premier ménage après sa fin.
    const ouverts = un("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'echanges'")
      ? tous("SELECT m.objet FROM mediations m JOIN echanges e ON e.mediation = m.id WHERE e.etat = 'litige' ORDER BY m.id").flatMap((m) => [...String(m.objet ?? '').matchAll(REF_CONTENU)].filter((x) => x[1] === 'p').map((x) => x[2]))
      : [];
    faire('DELETE FROM contenus_prives WHERE le < ? AND empreinte NOT IN (SELECT value FROM json_each(?))', t - LIMITES_RELAIS.conservationContenusPrivesJours * 86_400_000, JSON.stringify(ouverts));
    pays.ensemble.nettoyer(t);
    finirLePrive(t - LIMITES_RELAIS.conservationPriveeJours * 86_400_000);
    if (un("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'messages_echange'")) faire("DELETE FROM messages_echange WHERE echange IN (SELECT id FROM echanges WHERE etat IN ('terminee', 'rendue', 'abandonnee', 'close', 'decidee') AND maj < ?)", t - LIMITES_RELAIS.conservationJours * 86_400_000);
    if (un('SELECT total_changes() AS n').n !== avant) walAVider = true;
    faire('DELETE FROM nonces WHERE le < ?', t - 15 * 60_000);
    faire('DELETE FROM ecritures WHERE le < ?', t - 120_000);
    purgerNoncesLectures();
    return pays.entretien();
  }
  // Une sauvegarde cohérente de toute la base, en un seul fichier (même pendant que le Relais tourne). Le serveur, lui,
  // la fait dans un Worker, sur une connexion en lecture seule (S13).
  const sauvegarder = (chemin) => db.exec(`VACUUM INTO '${String(chemin).replace(/'/g, "''")}'`);

  // ——— Rejouer le journal d'un autre Relais (un miroir) ———
  // Chaque acte est rejoué à son heure, et doit redonner exactement la même empreinte : sinon, le journal a été retouché
  // (ou les deux Relais divergent), et rien n'est appliqué. horlogeLocale : l'heure de ce miroir quand il suit en direct ;
  // un acte daté de plus de 120 s après elle attend (S2), et le miroir lève l'alarme « en avance ».
  function rejouer(a, { horlogeLocale = null } = {}) {
    const d = dernierActe();
    if (a.id !== (d?.id ?? 0) + 1) throw erreur(`Acte attendu : n° ${(d?.id ?? 0) + 1} (reçu : ${a.id}).`, 409);
    if (a.precedent !== (d?.empreinte ?? '') || empreinteActe(a) !== a.empreinte) throw erreur(`Le journal a été retouché à l’acte n° ${a.id}.`, 409);
    // Un genre d'acte ou une version de règles que ce code ne connaît pas : il s'arrête net, avant toute autre vérification.
    // « certificat » (phase 1) et « version » viendront avec le réseau des témoins : ce code ne les rejoue pas encore.
    // « bloc » et « genesePiece » n'existent qu'en règles 4 : avant, ils sont inconnus, comme pour un code plus ancien.
    // « certificat » et « revelation » (§ R4) n'existent qu'en règles 6.
    if (!GENRES_CONNUS.includes(a.genre) || a.genre === 'version' || (['certificat', 'revelation'].includes(a.genre) && regles() < REGLES_RESEAU) || (['bloc', 'genesePiece'].includes(a.genre) && regles() < REGLES_PIECE)) throw erreur(VERSION_TROP_ANCIENNE, 409);
    if ((a.genre === 'regles' && !REGLES_CONNUES.includes(a.contenu?.version)) || (a.genre === 'genese' && !REGLES_CONNUES.includes(a.contenu?.regles))) throw erreur(VERSION_TROP_ANCIENNE, 409);
    if (horlogeLocale != null && a.le > horlogeLocale + ECART) throw Object.assign(erreur(`L’acte n° ${a.id} est daté de plus de ${ECART / 1000} s après l’horloge de ce miroir : il attend.`, 425), { enAvance: true });
    fige = a.le;
    try {
      return pays.atomique(() => {
        const v2 = regles() >= 2;
        if (v2 && d && a.le < d.le) throw erreur(`Le temps du journal recule à l’acte n° ${a.id}.`, 409);
        let sig;
        if (a.genre === 'genese') { if (a.contenu?.source) sig = verifierSignatureSource(a, a.contenu.source); }
        else if (v2 && GENRES_SOURCE.includes(a.genre) && lireConfig('source')) sig = verifierSignatureSource(a, lireConfig('source'));
        const options = { signatureSource: sig ?? null };
        if (a.genre === 'acte') traiterFige(a.contenu, { contenus: a.contenus });
        else if (a.genre === 'menage') {
          verifierEspacement();
          const tus = a.contenu == null ? trousDuJournal() : null;
          if (tus) arretTu = { acte: a.id, heures: Math.floor(tus.reduce((n, x) => n + x.fin - x.debut, 0) / 3_600_000) };
          menageFige(a.contenu); inscrireActe('menage', a.contenu, options);
        }
        else if (a.genre === 'permis') {
          let resultat = a.contenu;
          if (v2) {
            const { signature_autorite: sa, ...r } = a.contenu || {};
            const autorite = lireConfig('autoritePermis');
            if (!autorite || !sa || !verifierHybride(autorite, DOMAINES.permis, r, sa)) throw erreur(`Le permis de l’acte n° ${a.id} n’est pas signé par l’autorité du permis.`, 409);
            resultat = r;
          }
          pays.appliquerPermis(resultat); inscrireActe('permis', a.contenu, options);
        } else if (a.genre === 'config') { appliquerConfig(a.contenu); inscrireActe('config', a.contenu, options); }
        else if (a.genre === 'regles') { appliquerRegles(a.contenu); inscrireActe('regles', a.contenu, options); }
        else if (a.genre === 'genese') { appliquerGenese(a.contenu); inscrireActe('genese', a.contenu, options); }
        else if (a.genre === 'horloge') { if (!v2) throw erreur(VERSION_TROP_ANCIENNE, 409); inscrireActe('horloge', a.contenu, options); }
        else if (a.genre === 'genesePiece') { appliquerGenesePiece(a.contenu); inscrireActe('genesePiece', a.contenu, options); }
        else if (a.genre === 'bloc') { verifierBloc(a.contenu); inscrireActe('bloc', a.contenu, options); }
        else if (a.genre === 'revelation') { verifierRevelationIci(a.contenu); pays.reseau.appliquerRevelation(a.contenu); inscrireActe('revelation', a.contenu, options); }
        else if (a.genre === 'certificat') { pays.reseau.appliquerCertificat(a.contenu); inscrireActe('certificat', a.contenu, options); }
        if (dernierActe().empreinte !== a.empreinte) throw erreur(`L’acte n° ${a.id} ne redonne pas la même chose ici : le journal a été retouché.`, 409);
        // C6 : un retrait annoncé pour cet acte doit avoir eu lieu.
        if (un('SELECT 1 AS x FROM contenus WHERE acte_retrait = ? AND retire = 0', a.id)) throw erreur(`L’acte n° ${a.id} devait retirer un contenu public, et ne l’a pas fait : le journal a été retouché.`, 409);
      });
    } catch (e) { if (e.statut === 409) throw e; throw Object.assign(erreur(`L’acte n° ${a.id} ne se rejoue pas : ${e.message}`, 409), { cause: e }); } finally { fige = null; }
  }

  // ——— Le démarrage de la source ———
  // La genèse (un nouveau réseau en règles 2), ou la configuration si elle a changé ; puis l'entretien de démarrage, sauté
  // en règles 2 si le dernier ménage date de moins de 55 minutes. Une source qui n'a pas la clé de source fixée dans
  // l'état n'inscrit ni l'un ni l'autre : elle le dit, et attend une décision du Conseil de garde.
  function demarrer() {
    if (miroir) return;
    if (!peutSignerSource()) console.warn('⚠️ Ce nœud n’a pas la clé de source du Pays : il n’inscrira ni configuration, ni ménage, ni permis.');
    else {
      fige = horloge();
      try {
        if (!dernierActe() && genese) pays.atomique(() => { const c = contenuGenese(); appliquerGenese(c); inscrireActe('genese', c); });
        else {
          fige = figeSource();
          const cfg = configActuelle();
          // Une heure en avance à confirmer (S5) : aucun acte, pas même la configuration.
          if (alarmeHorloge) console.warn('⚠️ Heure à confirmer : la configuration et le ménage de démarrage attendent.');
          else if (configChange(cfg)) pays.atomique(() => { appliquerConfig(cfg); inscrireActe('config', cfg); });
        }
      } finally { fige = null; }
      const m = dernierMenage();
      // Une horloge qui a sauté n'empêche pas de démarrer (on lit encore, /api/sante le dit) ; elle empêche d'écrire.
      if (!alarmeHorloge && !(regles() >= 2 && m && Math.max(horloge(), dernierActe()?.le ?? 0) - m.le < LIMITES_SOCLE.menageMinMs)) {
        // Huitième audit : un entretien en panne n'empêche plus le Pays de démarrer. On peut lire, écrire, et réparer ; /api/sante le dit.
        try { menage({ direct: true }); } catch (e) { console.warn(`⚠️ Ménage de démarrage sauté : ${e.message}`); }
      }
    }
    if (regles() >= 2 && gardiens.some((g) => !GARDIENS.has(g))) console.warn('⚠️ RELAIS_GARDIENS est ignoré en règles 2 : les gardiens sont dans l’état du Pays (S3).');
  }
  if (demarrage) demarrer();
  viderWal();   // regard neuf sur ces restes : ce qu'un arrêt brutal a laissé dans le WAL (walAVider, plus haut)
  const installationActive = (inst) => { const r = un('SELECT dernier_acte FROM installations WHERE cle = ?', inst); return Boolean(r?.dernier_acte) && heure() - r.dernier_acte <= LIMITES_SOCLE.activeJours * 86_400_000; };
  return {
    traiter, menage, arretADire: () => Boolean(trousDuJournal()), arretTu: () => arretTu, panneEntretien: () => panneEntretien, rejouer, lireJournal, empreinteEtat, empreinte, dernierActe, sauvegarder, horlogeOk, regles, reseau, installationActive, demarrer,
    // Audit 3 (P7) : examiner une enveloppe sans rien écrire (une porte tierce, avant de la transmettre).
    examiner,
    // Règles 9 : la phrase « la pièce n'a aucune valeur » du réseau (réel : sans « réseau d'essai »).
    texteValeur: () => (reseauReel() ? TEXTE_REEL : TEXTE_ESSAI), reseauReel,
    // D118 : ce que la vente du créateur lit (src/vente.js) ; rien ne s'y écrit.
    lectureVente: () => pays.lectureVente(),
    // La pièce (règles 4) : sceller un bloc, lire les blocs et les preuves ; la racine complète (pour vérifier l'incrémentale).
    sceller, aSceller, dernierBloc: () => blocPublic(dernierBloc()), bloc: (h) => blocPublic(un('SELECT * FROM blocs WHERE hauteur = ?', Number(h))),
    // Règles 5 : un plan publié, tel que ce nœud l'a (statut 200), retiré (410) ou inconnu (404).
    plan: (e) => {
      const c = /^[A-Za-z0-9_-]{86}$/.test(String(e ?? '')) ? un('SELECT valeur, retire, acte_retrait FROM contenus WHERE empreinte = ?', String(e)) : null;
      if (c && (c.retire || c.acte_retrait != null)) return { statut: 410 };
      const p = c && regles() >= REGLES_CORPS ? un('SELECT 1 AS x FROM plans WHERE empreinte = ?', String(e)) : null;
      return p && c.valeur != null ? { statut: 200, plan: JSON.parse(c.valeur) } : { statut: 404 };
    },
    // Règles 6 : le réseau. avancerTemoins (la source) ; la page du réseau ; la fiche de ce nœud ; un certificat ; ce que
    // CE nœud a calculé à un point (sa racine, les hachages de ses paniers s'il les garde) ; le dernier point.
    avancerTemoins, etatReseau: () => (regles() >= REGLES_RESEAU ? resoudreTout(pays.reseau.etatPublic()) : null), fiche, certificat: (h) => (regles() >= REGLES_RESEAU ? certificatDe(Number(h)) : null),
    racinePoint: (h) => un('SELECT racine FROM racines_points WHERE hauteur = ?', Number(h))?.racine ?? null,
    paniersPoint: (h) => { const r = un('SELECT paniers FROM paniers_points WHERE hauteur = ?', Number(h)); return r ? JSON.parse(r.paniers) : null; },
    reseauEtat: pays.reseau, delegationDeCle: relaisReseau.delegationDeCle, preuveNoeud: (n, h) => (regles() >= REGLES_RESEAU ? Boolean(un('SELECT 1 AS x FROM preuves_noeuds WHERE noeud = ? AND point = ?', Number(n), Number(h))) : false),
    blocs: (depuis = 0, limite = 100) => tous('SELECT * FROM blocs WHERE hauteur > ? ORDER BY hauteur LIMIT ?', Number(depuis) || 0, Math.max(1, Math.min(200, Number(limite) || 100))).map(blocPublic),
    equivoques: equivoquesConnues, signalerEquivoque, comparerBloc,
    preuveTransaction, preuveCompte, preuveLigne, racineComplete: (v = versionEmpreinte(regles())) => racineComplete(lignesCommunes(v)).racine,
    piece: () => (regles() >= REGLES_PIECE ? resoudreTout(pays.monnaie.lirePiece()) : null),
    // Les derniers restes (D99) : le Worker de lecture lit la pièce (elle parcourt tous les comptes) en une seule transaction de
    // lecture, car le fil principal peut écrire pendant ce temps (src/worker-lecture.js). Et la source revide le WAL quand une
    // lecture du Worker a fini (src/lecteur.js) : sans cela, une lecture en cours au moment du ménage laissait le texte effacé
    // dans relais.db-wal jusqu'au ménage suivant, une heure plus tard.
    enUneLecture: (f) => { db.exec('BEGIN'); try { return f(); } finally { db.exec('COMMIT'); } },
    viderWal,
    // Regard neuf sur ces restes : un relais en lecture seule (le Worker de lecture) ne voit passer aucun acte. Ce qu'il gardait en
    // mémoire (l'histoire des règles, l'empreinte, les gardiens) restait celui de son démarrage : après un changement de règles, la pièce
    // et les données publiques qu'il calculait perdaient ce que les nouvelles règles ajoutent, jusqu'au redémarrage du serveur. Il relit
    // donc tout cela au début de chaque travail (src/worker-lecture.js). Un relais qui écrit tient déjà tout cela à jour : rien n'est fait.
    relire: () => {
      if (!lectureSeule) return;
      cacheRegles = null; cacheEmpreinte = null;
      GARDIENS.clear();
      for (const g of gardiensEnVigueur(db)) GARDIENS.add(g);
    },
    // Règles 7 et 8 : les lectures publiques de la terre (GET /pays/terre, /pays/quartier, /pays/parcelle) et des améliorations.
    terre: { monde: () => resoudreTout(pays.terre.monde()), quartier: (qx, qz) => (regles() >= REGLES_TERRE ? resoudreTout(pays.terre.quartier(Number(qx), Number(qz))) : null), parcelle: (id) => (regles() >= REGLES_TERRE ? resoudreTout(pays.terre.parcelle(id)) : null),
      conditions: (qx, qz) => resoudreTout(pays.terre.conditionsOuverture(Number(qx), Number(qz))) },
    ameliorations: () => resoudreTout(pays.ameliorations.lire()),
    comptesPieces: () => tous('SELECT titulaire, adresse, solde, sequence FROM pieces_comptes ORDER BY titulaire'),
    // § M9 : le contrôle quotidien. La racine incrémentale est comparée à la racine recalculée de zéro ; si elles
    // divergent (une écriture hors des déclencheurs), l'incrémentale est reconstruite, et on le dit.
    controlerRacine: () => {
      const v = versionEmpreinte(regles());
      if (v < 2) return { accord: true, version: v };
      const incrementale = racineEtat.racine(v), complete = racineComplete(lignesCommunes(v)).racine;
      if (incrementale !== complete) { faire('DELETE FROM etat_meta'); racineEtat.oublier(); cacheEmpreinte = null; }
      return { accord: incrementale === complete, version: v, incrementale, complete };
    },
    // C9 : la délégation d'une clé de visite (pour la porte MCP, qui ne connaît que la phrase de visite) ; null sinon.
    delegationDe: (empreinte) => { const d = un('SELECT * FROM delegations WHERE empreinte_pq = ?', String(empreinte ?? '')); return d ? delegationPublique(d) : null; },
    cles: () => regles() >= REGLES_CLES,
    config: lireConfig, tientLaSource: peutSignerSource, changementSource, alarmeHorloge: () => alarmeHorloge, alarmerAvance, leverAlarmeAvance, gardien: (inst) => GARDIENS.has(inst),
    // Audit de décembre (W8) : une identité inscrite (et non exclue) ; une clé qui signe encore (une installation, ou une
    // délégation vivante) : un coffre de la porte n'existe que pour elles.
    inscrite: (inst) => Boolean(un('SELECT 1 AS x FROM installations WHERE cle = ? AND exclue = 0', String(inst ?? ''))),
    estGardien: (inst) => GARDIENS.has(String(inst ?? '')), sansGarde: () => ![...GARDIENS].some((g) => g !== CONSEIL) && !pays.conseil().length,
    cleVivante: (cleEd) => Boolean(un('SELECT 1 AS x FROM installations WHERE cle = ? AND exclue = 0', String(cleEd ?? '')) || un('SELECT 1 AS x FROM delegations WHERE cle_ed = ? AND revoquee = 0 AND fin > ?', String(cleEd ?? ''), horloge())),
    // Huitième audit : ce que le serveur regarde pour les plafonds du jour (src/serveur.js, traiterActe) : cette installation porte-t-elle un
    // citoyen (la même expression que l'index citoyens_meme_cle) ; ses délégations en cours, et celles données depuis cette heure-là.
    // D121 : a-t-elle un garant (avant les règles 13 : un citoyen) ? Le grand plafond d'écriture du jour est pour elle.
    garantie: (inst) => (regles() >= REGLES_AUDIT5 ? Boolean(un('SELECT 1 AS x FROM garants WHERE installation = ?', String(inst ?? ''))) : Boolean(un("SELECT 1 AS x FROM citoyens WHERE installation || '' = (? || '') LIMIT 1", String(inst ?? '')))),
    citoyenne: (inst) => Boolean(un("SELECT 1 AS x FROM citoyens WHERE installation || '' = (? || '') LIMIT 1", String(inst ?? ''))),
    delegationsDe: (inst, depuis) => un('SELECT COUNT(CASE WHEN revoquee = 0 AND fin > ? THEN 1 END) AS vivantes, COUNT(CASE WHEN le >= ? THEN 1 END) AS neuves FROM delegations WHERE installation = ?', horloge(), depuis, String(inst ?? '')),
    noncesLecturesEnMemoire: () => noncesLectures.size,   // diagnostic : les numéros de lecture gardés (15 minutes)
    pays: { publique: (...a) => resoudreTout(pays.publique(...a)), rubrique: (...a) => resoudreTout(pays.rubrique(...a)) }, fichier, fermer: () => { marche?.fermer(); rouvrirRecherche(); if (baseRecherche) baseRecherche.close(); db.close(); },
    // § R1 : les rubriques et leurs versions (ETag), le registre vérifié une seule fois, la recherche, le contrôle de la
    // racine fait dans le Worker (comparerRacine : le résultat du Worker, comparé au même acte).
    revisionJournal: () => un('SELECT n FROM revision_journal WHERE id = 1').n,
    // La passation : retirer un contenu de CE nœud (une porte, un miroir), et la liste de ces retraits locaux.
    retirerLocalement, retraitsLocaux: () => tous('SELECT empreinte, le FROM retraits_locaux ORDER BY le, empreinte'),
    operationsPourVerifier: () => db.prepare('SELECT * FROM operations ORDER BY id').iterate(),
    marche,
    versionsRubriques, verifierRegistreSuite, noterVerification, etatVerification, rechercher, rechercheAJour, construireRecherche, rouvrirRecherche,
    comparerRacine: ({ acte, version, complete }) => {
      if ((dernierActe()?.id ?? 0) !== acte || versionEmpreinte(regles()) !== version) return null;
      if (version < 2) return { accord: true, version };
      const incrementale = racineEtat.racine(version);
      if (incrementale !== complete) { faire('DELETE FROM etat_meta'); racineEtat.oublier(); cacheEmpreinte = null; }
      return { accord: incrementale === complete, version, incrementale, complete };
    },
  };
}

export { canonique };
