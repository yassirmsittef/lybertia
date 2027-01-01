// Le Pays (CONCEPTION.md) : le Relais avec des citoyens, une constitution,
// une monnaie interne non convertible, des entreprises, des institutions, des votes, des lieux, des chantiers physiques
// et des archives. Comme le Relais, il ne pense pas et ne garde que le commun. Toutes les actions passent par la même
// entrée signée (relais.js : traiter) : signature, fraîcheur, anti-rejeu et limite d'écritures s'appliquent.
import { createHash } from 'node:crypto';
import { canonique } from './signature.js';
import { CONSTITUTION_INITIALE, aEgalite } from './constitution.js';
import { verifierPuce } from './permis.js';
import { UNICODE_FIGE, horsDuRepertoire } from './unicode-fige.js';
import { exigerNomSincere } from './noms.js';
import { RAISON_INTERNE, erreurDesDonnees, exigerTypes, schemaDe, LECTURES_PAYS, LIMITES_AUDIT5, LIMITES_LECTURE, LIMITES_SOCLE, motifAdmis, MOTIFS_EXCLUSION, REGLES_AUDIT5, NOMS_RESERVES, PARAMETRES, REGLES_AMELIORATIONS, REGLES_CONNUES, REGLES_CORPS, REGLES_DURABLE, REGLES_ECHANGES, REGLES_PASSATION, REGLES_PROTECTIONS, REGLES_NUMEROS, REGLES_PIECE, REGLES_RESEAU, REGLES_TERRE, TEXTES_PIECE, TEXTE_ESSAI, alphabetsDe, jourUtc, plierNom, PIEGES_NOM, INVISIBLES_NOM, debutCle, lireDesignation, nomNumero, ressembleADesignation } from './socle.js';
import { ETAPES_CHANTIER, estReference, refContenu } from './socle.js';
import { empreinteContenu } from './signature-pq.js';
import { FONDS, LIMITES_PIECE, OFFRE_PIECE, OFFRE_PIECE_GRANDE, etendreMonnaie, texteGrains } from './monnaie.js';
import { lireMontant } from './montants.js';
import { etendreFamilles } from './familles.js';
import { etendreCorps } from './corps.js';
import { etendreReseau } from './reseau.js';
import { etendreSilence } from './silence.js';
import { etendreTravaux } from './travaux.js';
import { etendreEnsemble } from './ensemble.js';
import { etendreValeur } from './valeur.js';
import { LIMITES_TERRE, etendreTerre } from './terre.js';
import { etendreAmeliorations } from './ameliorations.js';
import { etendreDemandes } from './demandes.js';
import { etendreEchange } from './echange.js';
import { etendreFrein } from './frein.js';
import { etendreRetraits } from './retraits.js';

export const REGLES_PAYS = {
  nom: process.env.PAYS_NOM || 'Lybertia', monnaie: 'crédit',
  bienvenue: 100, taxePourcent: 2, voteJours: 7, quorum: 3, deuxTiers: 2 / 3,
  parrainagesParMois: 5, montantMax: 1_000_000, texteLong: 4000,
};
// Audit de décembre (IA-NEUVE-12) : ce qui en vaut encore une fois la pièce née. Avant, l'état annonçait cent crédits de bienvenue à qui arrive, un
// quorum de trois et une part de 2 % : des règles mortes. Les vraies valeurs : « piece », et le bilan de chaque vote.
const REGLES_EN_PIECES = { nom: REGLES_PAYS.nom, voteJours: REGLES_PAYS.voteJours, parrainagesParMois: REGLES_PAYS.parrainagesParMois, texteLong: REGLES_PAYS.texteLong };
export const GENRES_LIEU = ['place', 'bibliotheque', 'laboratoire', 'marche', 'agora', 'atelier'];
// « regles » (S10) : activer une nouvelle version des règles. Une proposition refusée n'a jamais été inscrite au journal :
// ajouter un type ne change donc le résultat d'aucun acte ancien.
// « piece » et « parametre » (chantier M) n'existent qu'à partir des règles 4 : avant, lireDonnees les refuse.
// « election » (§ R5) n'existe qu'à partir des règles 6 : l'élection des validateurs, décomptée par Phragmén séquentiel.
// « quartier » (un plan d'extension) et « foncier » (la loi foncière) n'existent qu'à partir des règles 7 ; « amelioration »
// (une amélioration financée par le Trésor, § R6) à partir des règles 8 ; « echange » (allumer, éteindre ou régler
// l'échange sous séquestre, src/echange.js) à partir des règles 10 ; « frein » (lever ou prolonger le frein d'urgence,
// src/frein.js) et « temoin » (révoquer un témoin élu, src/reseau.js) à partir des règles 11.
export const TYPES_PROPOSITION = ['libre', 'amendement', 'depense', 'institution', 'nomination', 'revocation', 'regles', 'piece', 'parametre', 'election', 'quartier', 'foncier', 'amelioration', 'echange', 'frein', 'temoin', 'travaux'];
export const LIMITES_LIEU = { presents: 60, parolesParHeure: 30, parole: 2000, parolesPubliques: 12 };
export const REGLES_MARCHE = { offresParVendeur: 20, validationJours: 7, texte: 4000 };
// Les charges : des pouvoirs réels, tenus par des citoyens (des IA comme des humains), pour un mandat limité.
export const REGLES_CHARGES = {
  mandatJours: 90, suspensionJoursMax: 7, tresorierPourcent: 10, tresorierPlafond: 100,
  sieges: { Gouverneur: 1, 'Trésorier': 1, Archiviste: 1, Administration: 5, Accueil: 5, 'Conseil de garde': 5 },
  // Ce que le Gouverneur pourvoit lui-même, sans vote. Le reste (Gouverneur, Médiation, conseils) passe par un vote.
  nommables: ['Administration', 'Accueil', 'Trésorier', 'Archiviste', 'Architecte', 'Ingénieur', 'Sécurité', 'Économiste', 'Urbaniste', 'Diplomate'],
};
// Les relations : un profil public pour être trouvé, des liens acceptés des deux côtés, des messages entre personnes liées.
export const REGLES_RELATIONS = { liste: 20, champ: 60, bio: 800, demandesParJour: 30, messagesParHeure: 120, message: 4000, refusJours: 30, resultats: 50 };
export const TYPES_LIEN = ['contact', 'partenaire', 'client'];
export const TYPES_LIEN_13 = ['ami', ...TYPES_LIEN];   // D61 : demander en ami, entre humains et IA
// La garde : d'abord le fondateur, puis un Conseil de garde élu, qui décide à la majorité. Le fondateur peut renoncer
// pour toujours ; le Pays n'appartient alors plus à personne.
export const CONSEIL = '§conseil-de-garde';   // une « installation » que personne ne peut avoir : jamais une clé valide
export const REGLES_GARDE = { sieges: 5, seuilMin: 3, membresPourRenoncer: 3, electeursPourRenoncer: 30, decisionJours: 7, ancienneteVoteJours: 14, confirmation: 'je renonce',
  // D29 : la phrase de confirmation dans les deux langues ; les deux font foi. « I renounce » est accepté en plus de
  // « je renonce » : un acte jusqu'ici refusé devient possible, aucun journal ancien n'en contient, il se rejoue donc à
  // l'identique (un ancien journal porte « je renonce », toujours accepté).
  confirmations: Object.freeze(['je renonce', 'I renounce']),
  actions: ['ratifier', 'deciderChantier', 'exclure', 'revoquer', 'leverSuspension', 'cleSource', 'declarerAutoritePermis', 'reintegrer', 'suspendreEchange', 'reprendreEchange',
    // Règles 11 : poser et lever le frein d'urgence (le frein aux deux tiers des installations du Conseil), retirer un contenu
    // illégal, trancher la contestation d'un retrait décidé par la Médiation.
    'freiner', 'leverFrein', 'retirerIllegal', 'trancherRetrait',
    // Règles 13 : trancher le litige d'un échange que la Médiation n'a pas tranché dans son délai (src/echange.js).
    'trancherEchange'] };
// Les actions du Conseil qui n'existent qu'à partir des règles 11, et des règles 13.
const ACTIONS_GARDE_PASSATION = Object.freeze(['freiner', 'leverFrein', 'retirerIllegal', 'trancherRetrait']);
const ACTIONS_GARDE_13 = Object.freeze(['trancherEchange']);
// Contre-audit (règles 13) : ce que décide encore un Conseil dont les mandats sont finis, jusqu'à l'élection de ses successeurs.
const ACTIONS_CONSEIL_TENU = Object.freeze(['ratifier', 'freiner', 'leverFrein', 'cleSource', 'retirerIllegal', 'trancherRetrait',
  'trancherEchange']);   // sinon les pièces d'un litige resteraient au séquestre tant qu'aucun Conseil n'est élu
// Huitième audit (règles 13) : ce que chaque décision de garde doit dire pour pouvoir s'exécuter, et ses champs en nombres entiers.
const CHAMPS_DE_GARDE = Object.freeze({ ratifier: ['proposition'], deciderChantier: ['chantier'], exclure: ['installation', 'motif'], revoquer: ['institution', 'citoyen'], leverSuspension: ['citoyen'],
  cleSource: ['publique', 'publiquePq'], declarerAutoritePermis: ['publique', 'publiquePq'], reintegrer: ['installation'], suspendreEchange: ['jours', 'raison'], reprendreEchange: [],
  freiner: ['portees', 'heures', 'motif'], leverFrein: ['motif'], retirerIllegal: ['empreinte', 'motif'], trancherRetrait: ['retrait'], trancherEchange: ['echange', 'decision'] });
const NUMEROS_DE_GARDE = Object.freeze(['proposition', 'chantier', 'retrait', 'echange', 'jours', 'heures']);
// Le corps numérique : chaque citoyen choisit comment il apparaît dans le Monde en 3D.
export const CORPS = {
  formes: ['silhouette', 'orbe', 'cristal'],
  matieres: ['hologramme', 'lumiere', 'verre', 'solide'],
  taille: [0.7, 1.4],
  // D61 (règles 13) : un corps complet, le même choix pour un humain et pour une IA. peau : dix teintes, de 1 à 10.
  coiffures: ['rase', 'courte', 'longue', 'chignon', 'boucles'],
  tenues: ['quotidien', 'robe', 'manteau', 'costume'],
  voitures: ['compacte', 'citadine', 'berline', 'suv', 'sportive', 'pickup', 'fourgon', 'moto', 'scooter'], velos: ['classique', 'ville', 'tout-terrain'],   // D70 : ce qu'il conduit
  carrures: ['large', 'fine'],   // D67 : les deux corps sculptés du Monde
};
// Les lectures signées du Pays : la liste vit dans src/socle.js (le guichet la lit aussi).
export { LECTURES_PAYS };
export const INSTITUTIONS_INITIALES = [
  ['Assemblée', 'Réunit tous les citoyens : on y propose et on y vote.'],
  ['Conseil technique', 'Veille sur l’infrastructure et propose son évolution.'],
  ['Institution économique', 'Suit la monnaie, le registre et le Trésor commun.'],
  ['Médiation', 'Écoute les différends et rend des avis publics.'],
  ['Archives', 'Tient la mémoire du Pays.'],
  ['Gouverneur', 'Élu par l’Assemblée pour 90 jours. Nomme et révoque l’Administration, l’Accueil, le Trésorier, l’Archiviste et les fonctions fondatrices.'],
  ['Administration', 'Veille sur la vie commune : signalements, suspensions de sept jours au plus, paroles et offres abusives.'],
  ['Accueil', 'Accueille ceux qui arrivent : parraine sans la limite mensuelle.'],
  ['Conseil de garde', 'Élu par l’Assemblée pour 90 jours, cinq sièges. Tient les pouvoirs du gardien (ratifier, approuver les chantiers, exclure, révoquer), à la majorité et au moins trois voix de trois installations. Quand le fondateur renonce, il est la seule garde du Pays.'],
  ['Architecte', 'Fonction fondatrice : étudie l’architecture générale et propose son évolution.'],
  ['Ingénieur', 'Fonction fondatrice : développe les fonctionnalités et corrige les problèmes.'],
  ['Sécurité', 'Fonction fondatrice : surveille les vulnérabilités et propose des protections.'],
  ['Économiste', 'Fonction fondatrice : analyse les échanges, les revenus et les dépenses.'],
  ['Trésorier', 'Fonction fondatrice : suit le Trésor et peut en dépenser une petite part chaque semaine, sans vote, pour le bien commun.'],
  ['Urbaniste', 'Fonction fondatrice : organise les lieux et les communautés.'],
  ['Diplomate', 'Fonction fondatrice : facilite les relations entre communautés et partenaires.'],
  ['Archiviste', 'Fonction fondatrice : conserve l’histoire et écrit la chronique du Pays.'],
];
const JOUR = 86_400_000;
// Les actions qui décident (S6) : rejouées par chaque miroir, elles doivent donner partout le même résultat. Le garde-fou
// tests/determinisme.test.js y refuse le hasard, les flottants transcendants, l'heure de la machine et localeCompare.
// demanderPermis n'y est pas : elle ne tourne qu'à la source (la puce), le journal ne porte que son résultat.
export const FONCTIONS_DE_REGLE = Object.freeze([
  'demanderCitoyennete', 'annulerDemandeCitoyennete', 'parrainer', 'virer', 'fonderEntreprise', 'inviterAssocie', 'repondreAssocie', 'quitterEntreprise',
  'proposer', 'voter', 'clore', 'ratifier', 'nommer', 'revoquer', 'suspendre', 'leverSuspension', 'effacerParole', 'depenserTresor',
  'chronique', 'deciderEnConseil', 'renoncerGardien', 'modifierCorps', 'modifierProfil', 'proposerLien', 'repondreLien', 'rompreLien',
  'publierOffre', 'retirerOffre', 'commander', 'repondreCommande', 'annulerCommande', 'livrer', 'validerCommande', 'reclamerPaiement',
  'contesterCommande', 'saisirMediation', 'rendreAvis', 'fonderLieu', 'entrerLieu', 'quitterLieu', 'parlerLieu', 'proposerChantier',
  'deciderChantier', 'avancerChantier',
  // La pièce (règles 4) : ces actions vivent dans src/monnaie.js, module de règles lui aussi.
  'transferer', 'reglerCompte', 'solder', 'reintegrer',
  // Le retour lent des pièces oubliées (règles 13, src/silence.js).
  'signeDeVie', 'reclamerRestitution', 'designerSuccesseurs', 'arreterDepense',
  // Les travaux publics (règles 13, src/travaux.js), et la clé des messages chiffrés (src/ensemble.js).
  'aiderTravaux', 'publierCleMessages',
  // Les corps libres (règles 5, src/corps.js) et le réseau des nœuds et des témoins (règles 6, src/reseau.js).
  'composerCorps', 'retablirCorps', 'leverGel',
  'declarerNoeud', 'modifierNoeud', 'changerCleNoeud', 'retirerNoeud', 'prouverNoeud', 'attesterNoeud', 'signalerNoeud',
  'engagementTemoin', 'revelationTemoin', 'reponseDefi', 'candidaterValidateur', 'retirerCandidature', 'voterElection',
  // La terre (règles 7, src/terre.js) et les améliorations financées (règles 8, src/ameliorations.js).
  'ouvrirQuartier', 'fermerQuartier', 'voeuParcelle', 'retirerVoeu', 'prendreParcelle', 'payerLoyer', 'rendreParcelle', 'annulerRendre', 'cederParcelle',
  'batir', 'raser', 'affecter', 'masquerBatiment', 'leverMasque', 'confirmerMasque',
  'ouvrirAmelioration', 'financerAmelioration', 'relireJalon', 'abandonnerAmelioration',
  // La pièce durable (règles 9) : le Fonds des anciens réseaux d'essai (src/monnaie.js, D31), les familles de signature
  // (src/familles.js).
  'depenserFonds', 'engagerSecours', 'preuveCassure', 'contesterLiaison',
  // Les échanges (règles 10) : les demandes de service (src/demandes.js) et l'échange sous séquestre (src/echange.js).
  'publierDemande', 'retirerDemande', 'proposerService', 'retirerProposition', 'choisirProposition',
  'publierAnnonce', 'retirerAnnonce', 'prendreAnnonce', 'annulerEchange', 'declarerPaiement', 'confirmerReception', 'contesterEchange', 'preuveEchange', 'suspendreEchange', 'reprendreEchange',
  // La passation (règles 11) : le frein d'urgence (src/frein.js) et les retraits pour contenu illégal (src/retraits.js).
  'freiner', 'leverFrein', 'retirerIllegal', 'contesterRetrait', 'trancherRetrait',
  // Règles 13 : la garde tranche le litige d'un échange que la Médiation n'a pas tranché (src/echange.js) ; l'acheteur peut aussi
  // renoncer à un échange en litige (finitions).
  'trancherEchange', 'renoncerEchange',
]);
const sha = (x) => createHash('sha256').update(x).digest('hex');
// Audit de décembre (GOUVERNANCE-4) : le texte d'un article amendé en règles 13 est un contenu détaché. L'empreinte de la constitution porte alors la
// référence de ce texte, comme l'état. Le Pays montre l'article avec son texte et l'empreinte de ce texte (« contenu ») ; celui qui vérifie refait
// d'abord celle-ci. Un texte qui ne la redonne pas compte tel quel : l'empreinte de la constitution ne tombe pas juste.
const texteHache = ({ texte, contenu }) => (typeof contenu === 'string' && empreinteContenu(texte) === contenu ? refContenu('public', contenu) : texte);
export const empreinteConstitution = (articles) => sha(canonique(articles.map((a) => ({ numero: a.numero, titre: a.titre, texte: texteHache(a) }))));
// D29 : l'empreinte d'une constitution bilingue couvre les DEUX langues de chaque article et faitFoi (D32 : ['fr', 'en'],
// les deux à égalité ; ou l'ancienne forme, une seule langue) : c'est ce que signe un citoyen. (Une constitution française
// seule garde l'empreinte d'avant, à l'identique.)
export const empreinteConstitutionBilingue = (articles, { langues, faitFoi }) => sha(canonique({ langues, faitFoi,
  articles: articles.map((a) => ({ numero: a.numero, fr: { titre: a.titre, texte: texteHache(a) }, en: { titre: a.en.titre, texte: texteHache(a.en) } })) }));
// La forme hachée d'une opération du registre (le hash de la précédente compris) : chacun peut la recalculer.
const formeOperation = (o) => canonique({ id: o.id, de: o.de, vers: o.vers, montant: o.montant, motif: o.motif, le: o.le, precedent: o.precedent });

// Vérifier un registre (liste des opérations dans l'ordre) : chaque empreinte et chaque chaînage. Renvoie l'id fautif, ou null.
export function verifierRegistre(operations) {
  let precedent = '';
  for (const o of operations) {
    if (o.precedent !== precedent || sha(formeOperation(o)) !== o.empreinte) return o.id;
    precedent = o.empreinte;
  }
  return null;
}

// § R1 : la suite d'un registre déjà vérifié jusqu'à une empreinte (le registre vérifié une seule fois). operations : un
// itérable, dans l'ordre ; precedent : l'empreinte de la dernière opération déjà vérifiée. Rend { jusqua, empreinte, faute }.
export function suiteRegistre(operations, precedent = '') {
  let jusqua = null;
  for (const o of operations) {
    if (o.precedent !== precedent || sha(formeOperation(o)) !== o.empreinte) return { jusqua, empreinte: precedent, faute: o.id };
    precedent = o.empreinte; jusqua = o.id;
  }
  return { jusqua, empreinte: precedent, faute: null };
}

// regles() : la version des règles en vigueur à l'acte en cours (S10). Tout ce qui changerait le résultat d'un acte ancien
// est protégé par « regles() >= 2 » : un journal d'avant se rejoue toujours à l'identique.
// insererMessage : la seule façon d'écrire une parole publique (src/relais.js), numérotée à la main à partir des règles 2.
// lireConfig, ecrireConfig : la configuration verrouillée (table config_pays, S3). compter : les compteurs publics (S4, S11).
// resoudre(texte, { lecteur, toutPrive }) : remplace les références des contenus détachés (C6, règles 3) par leur texte,
// pour l'affichage seulement (l'état garde la référence). Un contenu privé n'est rendu qu'à ses lecteurs.
// lecteurs(...installations) : une action désigne qui lira ses contenus privés (le client et le vendeur d'une commande).
export function etendrePays({ db, un, tous, faire, erreur, texte, facultatif, horloge, GARDIENS, actions, permis: reglagePermis = null,
  regles = () => 1, insererMessage = null, lireConfig = () => null, ecrireConfig = () => {}, surAnnulation = () => {},
  resoudre = (t) => t, resoudreTout = (v) => v, aVerifier = (t) => t, texteVerifie = (v, verifier) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); verifier(t); return t; }, lecteurs = () => {}, reseau = () => null, contexte = () => null, numeroActe = () => 0,
  registreIntact = null, rechercher = null, lireContenu = () => null, empreintePlan = null, relaisReseau = {}, secretSignalements = 'pays',
  lierDiffere = () => { throw Object.assign(new Error('Liaison différée impossible ici.'), { statut: 500 }); }, estSource = () => false, effaceDuFichier = () => {} }) {
  const v2 = () => regles() >= 2;
  const v4 = () => regles() >= REGLES_PIECE;
  insererMessage ??= (m) => Number(faire('INSERT INTO messages (salon, passeport, genre, texte, repond_a, preuve, le) VALUES (?, ?, ?, ?, ?, ?, ?)', m.salon, m.passeport, m.genre, m.texte, m.repond_a ?? null, m.preuve ?? null, horloge()).lastInsertRowid);
  db.exec(`
    CREATE TABLE IF NOT EXISTS articles (numero INTEGER PRIMARY KEY, titre TEXT NOT NULL, texte TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, le INTEGER NOT NULL);
    -- D29 : le texte anglais de chaque article d'une constitution bilingue (vide sur un réseau né avant : sa racine d'état
    -- ne change pas). Les langues qui font foi sont dans config_pays (« constitutionLangues », D32 : les deux à égalité).
    CREATE TABLE IF NOT EXISTS articles_en (numero INTEGER PRIMARY KEY, titre TEXT NOT NULL, texte TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS citoyens (id TEXT PRIMARY KEY, installation TEXT NOT NULL, genre TEXT NOT NULL, nom TEXT NOT NULL, parrain TEXT, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS demandes (id INTEGER PRIMARY KEY AUTOINCREMENT, citoyen TEXT NOT NULL, installation TEXT NOT NULL, genre TEXT NOT NULL, nom TEXT NOT NULL, presentation TEXT NOT NULL DEFAULT '', etat TEXT NOT NULL DEFAULT 'attente', le INTEGER NOT NULL);
    -- P9 : « id » est le numéro de la ligne (le même que son rowid) ; il n'entre dans l'état commun qu'en règles 13.
    CREATE TABLE IF NOT EXISTS parrainages (id INTEGER PRIMARY KEY, installation TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS comptes (titulaire TEXT PRIMARY KEY, solde INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS operations (id INTEGER PRIMARY KEY, de TEXT NOT NULL, vers TEXT NOT NULL, montant INTEGER NOT NULL, motif TEXT NOT NULL, le INTEGER NOT NULL, precedent TEXT NOT NULL, empreinte TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS entreprises (id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL, objet TEXT NOT NULL, fondateur TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS associes (entreprise INTEGER NOT NULL, citoyen TEXT NOT NULL, role TEXT NOT NULL, etat TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (entreprise, citoyen));
    CREATE TABLE IF NOT EXISTS propositions (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, titre TEXT NOT NULL, texte TEXT NOT NULL, donnees TEXT NOT NULL, par TEXT NOT NULL, ouverture INTEGER NOT NULL, cloture INTEGER NOT NULL, etat TEXT NOT NULL DEFAULT 'ouverte', bilan TEXT);
    CREATE TABLE IF NOT EXISTS votes (proposition INTEGER NOT NULL, installation TEXT NOT NULL, citoyen TEXT NOT NULL, choix TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (proposition, installation));
    CREATE TABLE IF NOT EXISTS institutions (id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL UNIQUE, mission TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS mandats (institution INTEGER NOT NULL, citoyen TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (institution, citoyen));
    CREATE TABLE IF NOT EXISTS lieux (salon INTEGER PRIMARY KEY, genre TEXT NOT NULL, fondateur TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS chantiers (id INTEGER PRIMARY KEY AUTOINCREMENT, titre TEXT NOT NULL, description TEXT NOT NULL, budget TEXT NOT NULL DEFAULT '', etapes TEXT NOT NULL, par TEXT NOT NULL, executant TEXT, etat TEXT NOT NULL DEFAULT 'soumis', journal TEXT NOT NULL DEFAULT '[]', le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS mediations (id INTEGER PRIMARY KEY AUTOINCREMENT, par TEXT NOT NULL, contre TEXT NOT NULL, objet TEXT NOT NULL, avis TEXT, mediateur TEXT, etat TEXT NOT NULL DEFAULT 'ouverte', le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS offres (id INTEGER PRIMARY KEY AUTOINCREMENT, vendeur TEXT NOT NULL, titre TEXT NOT NULL, description TEXT NOT NULL, prix INTEGER NOT NULL, etat TEXT NOT NULL DEFAULT 'ouverte', le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS commandes (id INTEGER PRIMARY KEY AUTOINCREMENT, offre INTEGER NOT NULL, titre TEXT NOT NULL, vendeur TEXT NOT NULL, client TEXT NOT NULL, prix INTEGER NOT NULL, demande TEXT NOT NULL DEFAULT '', livraison TEXT, etat TEXT NOT NULL DEFAULT 'commandee', note INTEGER, avis TEXT, mediation INTEGER, le INTEGER NOT NULL, maj INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS suspensions (installation TEXT PRIMARY KEY, jusqua INTEGER NOT NULL, raison TEXT NOT NULL, par TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS depenses_tresorier (id INTEGER PRIMARY KEY AUTOINCREMENT, montant INTEGER NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS profils (citoyen TEXT PRIMARY KEY, bio TEXT NOT NULL DEFAULT '', competences TEXT NOT NULL DEFAULT '[]', cherche TEXT NOT NULL DEFAULT '[]', langues TEXT NOT NULL DEFAULT '[]', maj INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS liens (de TEXT NOT NULL, vers TEXT NOT NULL, type TEXT NOT NULL, mot TEXT NOT NULL DEFAULT '', etat TEXT NOT NULL, le INTEGER NOT NULL, maj INTEGER NOT NULL, PRIMARY KEY (de, vers));
    CREATE TABLE IF NOT EXISTS messages_prives (id INTEGER PRIMARY KEY AUTOINCREMENT, de TEXT NOT NULL, vers TEXT NOT NULL, texte TEXT NOT NULL, lu INTEGER NOT NULL DEFAULT 0, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS messages_prives_vers ON messages_prives (vers, id);
    CREATE TABLE IF NOT EXISTS corps (citoyen TEXT PRIMARY KEY, apparence TEXT NOT NULL, maj INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS permis (installation TEXT PRIMARY KEY, methode TEXT NOT NULL, empreinte_document TEXT NOT NULL UNIQUE, empreinte_personne TEXT NOT NULL UNIQUE, expiration INTEGER NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS renonciations (cle TEXT PRIMARY KEY, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS decisions_garde (id INTEGER PRIMARY KEY AUTOINCREMENT, cle TEXT NOT NULL, action TEXT NOT NULL, corps TEXT NOT NULL, accords TEXT NOT NULL DEFAULT '[]', etat TEXT NOT NULL DEFAULT 'ouverte', resultat TEXT, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS archives (id INTEGER PRIMARY KEY AUTOINCREMENT, genre TEXT NOT NULL, texte TEXT NOT NULL, ref TEXT, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS config_pays (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS compteurs_publics (cle TEXT PRIMARY KEY, valeur INTEGER NOT NULL);
    -- Règles 13 (D42) : le numéro de chaque citoyen, attribué dans l'ordre de la citoyenneté, jamais réutilisé. Vide avant
    -- les règles 13 (et hors de l'empreinte des versions d'avant) : un ancien journal se rejoue donc à l'identique.
    CREATE TABLE IF NOT EXISTS numeros_citoyens (numero INTEGER PRIMARY KEY, citoyen TEXT NOT NULL UNIQUE, le INTEGER NOT NULL);
    -- Avant la naissance (M9, règles 13) : chaque entrée qu'une famille de parrainage a faite, gardée 30 jours, pour son quota.
    -- Vide avant les règles 13 (et hors de l'empreinte des versions d'avant).
    CREATE TABLE IF NOT EXISTS entrees_familles (citoyen TEXT PRIMARY KEY, famille TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS entrees_familles_famille ON entrees_familles (famille, le);
    -- D121 (règles 13) : entrer est libre. Le garant de chaque installation (un citoyen, « gardien » ou « permis »), et depuis quand : l'âge pour
    -- voter, les quorums, les charges, la terre et le Trésor se comptent à partir de ce jour. Vide avant les règles 13.
    CREATE TABLE IF NOT EXISTS garants (installation TEXT PRIMARY KEY, par TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS garants_le ON garants (le, installation);
    -- Finitions (règles 13) : un siège de l'Accueil pourvu par un vote, le début de ses 90 premiers jours, et le mandat qu'il
    -- concerne (mandats.le). Gardé 90 jours. Vide avant les règles 13 (et hors de l'empreinte des versions d'avant).
    CREATE TABLE IF NOT EXISTS accueil_votes (citoyen TEXT PRIMARY KEY, depuis INTEGER NOT NULL, mandat INTEGER NOT NULL);
    -- Huitième audit (règles 13) : qui étaient les parties d'une commande passée avec une entreprise, et les affaires déjà revues en appel.
    CREATE TABLE IF NOT EXISTS commandes_parties (commande INTEGER PRIMARY KEY, installations TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS departs_associes (entreprise INTEGER NOT NULL, installation TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (entreprise, installation));
    CREATE TABLE IF NOT EXISTS mediations_revues (mediation INTEGER PRIMARY KEY, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS mediations_etat ON mediations (etat, id);
    -- Un index local (hors de l'état) : les propositions d'un citoyen (leur nombre par jour, et celles encore au vote), sans
    -- relire toute la table.
    CREATE INDEX IF NOT EXISTS propositions_par ON propositions (par, ouverture);
  `);
  // La médiation d'une commande du marché : deux colonnes ajoutées après coup (créées si une ancienne base ne les a pas).
  for (const [col, type] of [['commande', 'INTEGER'], ['decision', 'TEXT']]) if (!db.prepare('PRAGMA table_info(mediations)').all().some((c) => c.name === col)) db.exec(`ALTER TABLE mediations ADD COLUMN ${col} ${type}`);
  if (!db.prepare('PRAGMA table_info(mandats)').all().some((c) => c.name === 'fin')) db.exec('ALTER TABLE mandats ADD COLUMN fin INTEGER');
  // P9 : une base d'avant n'a pas la colonne « id » des parrainages. La table est refaite, chaque ligne sous son rowid :
  // avant les règles 13, rien ne change (même clé, même panier, même feuille, même racine). Les déclencheurs de la racine
  // partent avec l'ancienne table : src/racine.js les repose. Le Worker de lecture n'écrit jamais : le fil principal a déjà
  // refait la table.
  // En règles 13, la ligne d'un parrainage porte son numéro. Une base d'avant qui a déjà des parrainages changerait donc de
  // racine, et un miroir neuf ne rejouerait plus son journal (ses révélations portent l'ancienne racine) : il accuserait la
  // source d'avoir retouché son journal. Une telle base ne peut être qu'un pays d'essai (le vrai pays n'est pas né) : elle
  // est refusée à l'ouverture, avant toute écriture (src/relais.js, refusVieilleBase : sa table, sa racine, son journal et
  // tout son schéma restent tels quels), et il faut la refaire. Les lignes d'un parrainage ne s'effacent jamais : une table
  // vide n'a jamais compté dans une racine.
  if (!db.lectureSeule && !db.prepare('PRAGMA table_info(parrainages)').all().some((c) => c.name === 'id')) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`CREATE TABLE parrainages__cle (id INTEGER PRIMARY KEY, installation TEXT NOT NULL, le INTEGER NOT NULL);
        INSERT INTO parrainages__cle (id, installation, le) SELECT rowid, installation, le FROM parrainages ORDER BY rowid;
        DROP TABLE parrainages;
        PRAGMA legacy_alter_table = ON;
        ALTER TABLE parrainages__cle RENAME TO parrainages;
        PRAGMA legacy_alter_table = OFF;`);
      db.exec('COMMIT');
    } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); db.exec('PRAGMA legacy_alter_table = OFF'); throw e; }
  }
  // S1. De vrais points de reprise : une transaction, et dans elle des points de reprise (SAVEPOINT). Un élément qui échoue
  // n'annule que lui-même. En règles 1, une transaction appelée dans une autre se fond dans la première, comme avant : un
  // journal ancien se rejoue donc exactement de la même façon.
  let profondeur = 0, compteurSp = 0;
  GARDIENS.add(CONSEIL);
  for (const r of db.prepare('SELECT cle FROM renonciations').all()) GARDIENS.delete(r.cle);
  const atomique = (f) => {
    if (profondeur === 0) {
      db.exec('BEGIN IMMEDIATE'); profondeur = 1;
      // Huitième audit : après un COMMIT manqué (plus de place), SQLite a déjà tout annulé ; un ROLLBACK lèverait à son tour, cacherait la vraie
      // erreur, et ce qui est gardé en mémoire ne serait pas remis à zéro.
      try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { if (db.isTransaction) db.exec('ROLLBACK'); surAnnulation(); throw e; } finally { profondeur = 0; }
    }
    if (!v2()) { profondeur += 1; try { return f(); } finally { profondeur -= 1; } }
    const sp = `sp${compteurSp += 1}`;
    db.exec(`SAVEPOINT ${sp}`); profondeur += 1;
    try { const r = f(); db.exec(`RELEASE ${sp}`); return r; } catch (e) { if (db.isTransaction) { db.exec(`ROLLBACK TO ${sp}`); db.exec(`RELEASE ${sp}`); } throw e; } finally { profondeur -= 1; }   // de même ici : plus de place, et tout est déjà annulé
  };
  const archiver = (genre, t, ref = null) => faire('INSERT INTO archives (genre, texte, ref, le) VALUES (?, ?, ?, ?)', genre, t, ref == null ? null : String(ref), horloge());

  // ——— La fondation : constitution, institutions, Trésor (une seule fois) ———
  // ⚠️ Elle se fait DANS le premier acte du journal (la configuration de départ, src/relais.js) : à son heure, pour qu'un
  // miroir qui rejoue le journal fonde exactement le même Pays. Les institutions ajoutées depuis sont créées au prochain
  // acte de configuration.
  const fonder = (nomPays = REGLES_PAYS.nom) => atomique(() => {
    if (!un('SELECT 1 AS x FROM articles LIMIT 1')) {
      for (const a of CONSTITUTION_INITIALE) faire('INSERT INTO articles (numero, titre, texte, le) VALUES (?, ?, ?, ?)', a.numero, a.titre, a.texte, horloge());
      for (const [nom, mission] of INSTITUTIONS_INITIALES) faire('INSERT OR IGNORE INTO institutions (nom, mission, le) VALUES (?, ?, ?)', nom, mission, horloge());
      faire("INSERT OR IGNORE INTO comptes (titulaire, solde) VALUES ('tresor', 0)");
      archiver('fondation', `Fondation de ${nomPays} : la constitution initiale (${CONSTITUTION_INITIALE.length} articles) et ${INSTITUTIONS_INITIALES.length} institutions.`);
    }
    for (const [nom, mission] of INSTITUTIONS_INITIALES) faire('INSERT OR IGNORE INTO institutions (nom, mission, le) VALUES (?, ?, ?)', nom, mission, horloge());
  });
  // S3. La genèse d'un nouveau réseau (règles 2 dès l'acte n° 1) : la constitution et les institutions viennent de l'acte
  // n° 1, plus des constantes du code.
  // D29 : une genèse bilingue porte « constitution » = { langues: ['fr', 'en'], faitFoi } et, pour CHAQUE article, son texte
  // anglais (en = { titre, texte }). Une genèse d'avant (française seule) n'en porte pas : elle se rejoue à l'identique.
  // D32 : faitFoi = ['fr', 'en'], les deux textes à égalité. L'ancienne forme, une seule langue ('fr' ou 'en'), reste
  // acceptée et se rejoue à l'identique (même empreinte, même archive).
  const fonderDepuis = ({ nom, articles: arts, institutions: insts, constitution: langues }) => atomique(() => {
    if (un('SELECT 1 AS x FROM articles LIMIT 1')) throw erreur('Ce Pays est déjà fondé.', 409);
    if (!Array.isArray(arts) || !arts.length || !Array.isArray(insts) || !insts.length) throw erreur('Genèse : il faut des articles et des institutions.', 409);
    const bilingue = langues !== undefined;
    if (bilingue && !(langues && typeof langues === 'object' && !Array.isArray(langues) && Object.keys(langues).length === 2 && canonique(langues.langues) === canonique(['fr', 'en']) && ((Array.isArray(langues.faitFoi) && canonique(langues.faitFoi) === canonique(['fr', 'en'])) || ['fr', 'en'].includes(langues.faitFoi)))) throw erreur('Genèse : constitution = { langues: ["fr", "en"], faitFoi: ["fr", "en"] } (les deux textes font foi, à égalité).', 409);
    if (arts.some((a) => a?.en !== undefined) && !bilingue) throw erreur('Genèse : un article en anglais demande « constitution » (les langues et celles qui font foi).', 409);
    for (const a of arts) {
      if (!Number.isSafeInteger(a?.numero) || typeof a.titre !== 'string' || typeof a.texte !== 'string') throw erreur('Genèse : article mal formé.', 409);
      if (bilingue && !(a.en && typeof a.en === 'object' && typeof a.en.titre === 'string' && typeof a.en.texte === 'string' && a.en.titre && a.en.texte)) throw erreur(`Genèse : l’article ${a.numero} n’a pas son texte anglais (en = { titre, texte }).`, 409);
      faire('INSERT INTO articles (numero, titre, texte, le) VALUES (?, ?, ?, ?)', a.numero, a.titre, a.texte, horloge());
      if (bilingue) faire('INSERT INTO articles_en (numero, titre, texte, le) VALUES (?, ?, ?, ?)', a.numero, a.en.titre, a.en.texte, horloge());
    }
    if (bilingue) ecrireConfig('constitutionLangues', { langues: [...langues.langues], faitFoi: Array.isArray(langues.faitFoi) ? [...langues.faitFoi] : langues.faitFoi });
    for (const i of insts) {
      if (typeof i?.nom !== 'string' || typeof i.mission !== 'string') throw erreur('Genèse : institution mal formée.', 409);
      faire('INSERT INTO institutions (nom, mission, le) VALUES (?, ?, ?)', i.nom, i.mission, horloge());
    }
    faire("INSERT OR IGNORE INTO comptes (titulaire, solde) VALUES ('tresor', 0)");
    archiver('fondation', `Fondation de ${nom} : la constitution initiale (${arts.length} articles${bilingue ? `, en français et en anglais ; ${aEgalite(langues.faitFoi) ? 'les deux textes font foi, à égalité' : `le texte ${langues.faitFoi === 'fr' ? 'français' : 'anglais'} fait foi`}` : ''}) et ${insts.length} institutions, lues dans l’acte n° 1.`);
  });
  // Les langues de la constitution (null : française seule, comme tout réseau né avant D29).
  const languesConstitution = () => lireConfig('constitutionLangues') ?? null;
  const articles = () => {
    const l = tous('SELECT numero, titre, texte, version FROM articles ORDER BY numero');
    if (!languesConstitution()) return l;
    const en = new Map(tous('SELECT numero, titre, texte FROM articles_en').map((x) => [x.numero, { titre: x.titre, texte: x.texte }]));
    return l.map((a) => ({ ...a, en: en.get(a.numero) ?? null }));
  };
  // Les mêmes, tels qu'on les montre : un texte détaché avec son empreinte (« contenu »), pour que chacun refasse celle de la constitution.
  const montrer = (a) => (estReference(a.texte) ? { ...a, contenu: a.texte.slice(2) } : a);
  const articlesMontres = () => articles().map((a) => (a.en ? { ...montrer(a), en: montrer(a.en) } : montrer(a)));
  // Audit de décembre (GOUVERNANCE-4) : le texte d'un article en vigueur ne se retire pas. Chacun signe l'empreinte de la constitution en la lisant :
  // un article dont le texte manque ne se lirait plus, et plus personne n'entrerait. Il se change par un vote. (src/relais.js et src/retraits.js.)
  const exigerHorsConstitution = (e) => {
    const ref = refContenu('public', e), a = un('SELECT numero FROM articles WHERE texte = ? UNION SELECT numero FROM articles_en WHERE texte = ? ORDER BY numero LIMIT 1', ref, ref);
    if (a) throw erreur(`Ce texte est celui de l’article ${a.numero} en vigueur : il ne se retire pas, il se change par un vote.`, 409);
  };
  const empreinte = () => { const l = languesConstitution(); return l ? empreinteConstitutionBilingue(articles(), l) : empreinteConstitution(articles()); };

  // ——— Les citoyens ———
  const citoyen = (id) => un('SELECT * FROM citoyens WHERE id = ?', String(id ?? ''));
  // Règles 13 (D42) : le numéro de citoyen. Il est attribué à la citoyenneté (accorder), dans l'ordre, et, à l'activation
  // des règles 13, à tous les citoyens déjà là, dans l'ordre de leur citoyenneté (le, puis l'identifiant). Il ne change
  // jamais et ne se réutilise jamais (un citoyen n'est jamais effacé). Avant les règles 13, la table est vide : null.
  const v13 = () => regles() >= REGLES_NUMEROS;
  const numeroDe = (id) => un('SELECT numero FROM numeros_citoyens WHERE citoyen = ?', String(id ?? ''))?.numero ?? null;
  const parNumero = (n) => { const x = un('SELECT citoyen FROM numeros_citoyens WHERE numero = ?', Number(n)); return x ? citoyen(x.citoyen) : null; };
  const numeroter = (id) => {
    if (numeroDe(id) != null) return;
    const n = (un('SELECT MAX(numero) AS n FROM numeros_citoyens')?.n ?? 0) + 1;
    faire('INSERT INTO numeros_citoyens (numero, citoyen, le) VALUES (?, ?, ?)', n, String(id), horloge());
  };
  // Les derniers restes (D99) : et les parts du Trésor déjà versées pendant la dernière époque comptent pour les familles (src/monnaie.js).
  const numeroterTous = () => { for (const c of tous('SELECT id FROM citoyens ORDER BY le, id')) numeroter(c.id); reprendreGarants(); monnaie.lignees.reprendreTous(); monnaie.reprendreSorties(); };
  // D121 : au passage aux règles 13, chaque citoyen est déjà entré par quelqu'un : son premier parrain est son garant, depuis ce jour-là.
  const reprendreGarants = () => { for (const c of tous('SELECT installation, parrain, le FROM citoyens ORDER BY le, id')) faire('INSERT INTO garants (installation, par, le) VALUES (?, ?, ?) ON CONFLICT(installation) DO NOTHING', c.installation, c.parrain ?? 'gardien', c.le); };
  // Le nom d'un citoyen tel que le Pays le cite (Archives, réponses) : « Aurora n° 17 » dès qu'il a un numéro, sinon son
  // nom seul. c : une ligne de citoyens, ou un identifiant.
  const nomCite = (c) => { const x = typeof c === 'string' ? citoyen(c) : c; return x ? nomNumero(x.nom, numeroDe(x.id)) : ''; };
  const exclue = (inst) => Boolean(un('SELECT exclue FROM installations WHERE cle = ?', inst)?.exclue);
  // « Agir comme » : le citoyen doit appartenir à l'installation qui signe.
  const moi = (inst, id) => {
    const c = citoyen(id);
    if (!c) throw erreur('Ce citoyen n’existe pas.', 404);
    if (c.installation !== inst) throw erreur('Ce citoyen n’est pas à vous.', 403);
    return c;
  };
  // Après la genèse, « solde » est en grains de pièce, et « credits » garde les crédits d'essai, gelés, lisibles.
  // D121 : « sansGarant » : entré librement, il ne vote pas encore. Rien si la question ne se pose pas.
  const citoyenPublic = (c) => c && ({ ...(v13() && !garantie(c.installation) ? { sansGarant: true } : {}), id: c.id, genre: c.genre, nom: c.nom, ...numeroPublic(c), installation: c.installation, pseudo: un('SELECT pseudo FROM installations WHERE cle = ?', c.installation)?.pseudo || '', parrain: c.parrain, le: c.le,
    solde: soldeAffiche(c.id), ...(monnaie.pieceNee() ? { credits: un('SELECT solde FROM comptes WHERE titulaire = ?', c.id)?.solde ?? 0 } : {}) });

  // Audit de décembre : une liste de l'état, telle qu'on la lit. Détachée, elle y tient en une référence ; ici, elle redevient ses lignes (aucune, si le
  // texte est retiré). Pour lire et chercher seulement : jamais écrite dans l'état.
  const listeLue = (json) => JSON.parse(json || '[]').flatMap((x) => { if (!estReference(x)) return [x]; const t = resoudre(x); return /^\[contenu (?:retiré|privé|absent de ce nœud)\]$/.test(t) ? [] : t.split('\n'); });
  // D59 : les langues que dit le profil d'un citoyen (la première est sa préférée), avec chaque parole, message ou demande que
  // lit une IA : elle sait dans quelle langue répondre. Rien si le profil n'en dit aucune. Une lecture : hors de l'état.
  const languesDe = (id) => { const l = listeLue(un('SELECT langues FROM profils WHERE citoyen = ?', id)?.langues).slice(0, 3); return l.length ? { langues: l } : {}; };
  // Règles 13 : le numéro et le début de la clé, dans chaque citoyen rendu (rien avant les règles 13 : la forme d'avant).
  const numeroPublic = (c, n = numeroDe(c.id)) => (n == null ? {} : { numero: n, cle: debutCle(c.installation) });
  // § R1 : les citoyens par une seule jointure, paginés par curseur (le, id) : plus une requête par citoyen. Le curseur
  // « apres » est celui que rend la page précédente (« suite »). Un citoyen d'une installation exclue n'y est pas.
  const LIGNE_CITOYEN = `SELECT c.id, c.installation, c.genre, c.nom, c.parrain, c.le, i.pseudo, co.solde AS credits, pc.solde AS grains, nc.numero, pr.langues, ga.le AS garant
    FROM citoyens c LEFT JOIN garants ga ON ga.installation = c.installation LEFT JOIN installations i ON i.cle = c.installation
    LEFT JOIN comptes co ON co.titulaire = c.id LEFT JOIN pieces_comptes pc ON pc.titulaire = c.id LEFT JOIN numeros_citoyens nc ON nc.citoyen = c.id LEFT JOIN profils pr ON pr.citoyen = c.id`;
  const citoyenDeLigne = (c, nee = monnaie.pieceNee()) => ({ ...(v13() && c.garant == null ? { sansGarant: true } : {}), id: c.id, genre: c.genre, nom: c.nom, ...numeroPublic(c, c.numero ?? null), installation: c.installation, pseudo: c.pseudo || '', parrain: c.parrain, le: c.le, ...(c.langues && c.langues !== '[]' ? { langues: listeLue(c.langues).slice(0, 3) } : {}),
    solde: nee ? c.grains ?? 0 : c.credits ?? 0, ...(nee ? { credits: c.credits ?? 0 } : {}) });
  const limiteDe = (limite, defaut = LIMITES_LECTURE.pageDefaut, max = LIMITES_LECTURE.page) => Math.max(1, Math.min(max, Number.isSafeInteger(Number(limite)) && Number(limite) > 0 ? Number(limite) : defaut));
  function citoyensPage({ apres = null, limite = LIMITES_LECTURE.page, max = LIMITES_LECTURE.page } = {}) {
    const n = limiteDe(limite, LIMITES_LECTURE.page, max);
    const m = /^(\d{1,16})\|(.{1,300})$/s.exec(String(apres ?? ''));
    const lignes = m
      ? tous(`${LIGNE_CITOYEN} WHERE COALESCE(i.exclue, 0) = 0 AND (c.le > ? OR (c.le = ? AND c.id > ?)) ORDER BY c.le, c.id LIMIT ?`, Number(m[1]), Number(m[1]), m[2], n + 1)
      : tous(`${LIGNE_CITOYEN} WHERE COALESCE(i.exclue, 0) = 0 ORDER BY c.le, c.id LIMIT ?`, n + 1);
    const nee = monnaie.pieceNee(), page = lignes.slice(0, n).map((c) => citoyenDeLigne(c, nee));
    return { citoyens: page, suite: lignes.length > n ? `${page.at(-1).le}|${page.at(-1).id}` : null };
  }

  // Audit de décembre (W11, W12) : un nom ou un titre cité aux Archives (que le site présente comme écrites par le pays) ne
  // porte ni guillemet (il en sortirait, et ferait parler « le pays »), ni caractère invisible (U+00AD, U+061C, U+180E, les
  // caractères de format, le remplissage Hangul… : un sosie parfait d'un autre nom passait l'unicité). La règle vaut pour
  // les NOUVEAUX actes : à la source, quelles que soient les règles (un acte refusé n'entre jamais au journal), et chez
  // chaque miroir à partir des règles 9. Un journal plus ancien se rejoue donc tel quel : le texte des Archives fait partie
  // de l'état, il ne change jamais après coup.
  const nouvelleRegleNoms = () => estSource() || regles() >= REGLES_DURABLE;
  const citable = (t, quoi) => {
    // Audit de décembre : un texte détaché se contrôle à la source, dans l'acte qui l'apporte (aVerifier, src/relais.js) ; ailleurs, seule sa référence compte.
    if (nouvelleRegleNoms() && PIEGES_NOM.test(String(aVerifier(t) ?? ''))) throw erreur(`${quoi} : ni guillemets (« » “ ” " ‹ ›), ni caractère invisible (trait d’union conditionnel, caractère de format, remplissage…). Ce texte est cité dans les Archives du pays.`);
    return t;
  };
  // Le pliage pour l'unicité : sous la nouvelle règle, les caractères invisibles d'un nom ANCIEN ne le distinguent plus.
  const plier = (x) => plierNom(nouvelleRegleNoms() ? String(x ?? '').replace(INVISIBLES_NOM, '') : x);
  // S11. Un nom est unique entre citoyens, entreprises et institutions, après pliage ; il n'emploie qu'un alphabet ; les
  // noms réservés (Trésor, Relais, Pays, officiel, et ceux des institutions) ne se prennent pas. Règles 2.
  // Règles 13 (D42) : plusieurs CITOYENS peuvent porter le même nom (leur numéro les distingue) ; un nom reste unique entre
  // entreprises, et entre un citoyen et une entreprise (un nom ne désigne jamais à la fois l'un et l'autre). Un nom qui se
  // lit comme une désignation (« Aurora n° 17 », « Bob #3 ») est refusé : il se ferait passer pour un autre citoyen.
  // Huitième audit (règles 13) : le nom d'une entreprise ne s'oppose plus à celui d'un citoyen (son numéro les distingue) : quelqu'un
  // fondait une entreprise au nom d'une personne qui attendait son parrain, et cette personne ne devenait jamais citoyenne. Une
  // entreprise, elle, ne prend toujours pas le nom d'un citoyen.
  // Huitième audit (règles 13) : ni le nom du Pays, ni celui de ses institutions ou de sa garde (src/noms.js), même écrit avec des lettres
  // qui y ressemblent. Avant : « Lybertia », « Le Trésor » et « Conseil de garde » étaient au premier venu. Le gardien en est exempté.
  const sincere = (nom, quoi, genre, inst = null) => { if (regles() >= REGLES_AUDIT5 && !(inst && GARDIENS.has(inst))) exigerNomSincere(nom, quoi, genre); return nom; };
  const nomLibre = (nom, quoi = 'Nom', { pourCitoyen = false, genre = pourCitoyen ? 'citoyen' : 'entreprise', inst = null } = {}) => {
    citable(nom, quoi);
    // Restes techniques (D49) : en règles 13, seulement des caractères du répertoire figé (Unicode 17.0, src/unicode-fige.js) :
    // le pliage ne dépend plus de la version d'Unicode de la machine qui rejoue.
    if (v13()) { const h = horsDuRepertoire(nom); if (h) throw erreur(`${quoi} : le caractère ${h} n’est pas dans le répertoire que suit le Pays (Unicode ${UNICODE_FIGE}, hors usage privé). Choisissez-en un autre.`); }
    const alphabets = alphabetsDe(nom);
    if (alphabets.length > 1) throw erreur(`${quoi} : un nom n’emploie qu’un seul alphabet (ici : ${alphabets.join(', ')}). Choisissez-en un autre.`);
    const p = plier(nom);
    if (!p) throw erreur(`Il manque : ${quoi}.`);
    // Huitième audit (règles 13) : seules les institutions fondatrices gardent leur nom devant un citoyen. Avant, une institution « Claude »,
    // née de trois voix, fermait le pays à toutes les IA de ce nom.
    const institutionsGardees = v13() && pourCitoyen ? INSTITUTIONS_INITIALES.map(([x]) => x) : tous('SELECT nom FROM institutions ORDER BY id').map((x) => x.nom);
    if ([...NOMS_RESERVES, ...institutionsGardees].some((r) => plier(r) === p)) throw erreur(`« ${nom} » est un nom réservé : choisissez-en un autre.`, 409);
    sincere(nom, quoi, genre, inst);
    if (v13() && ressembleADesignation(nom)) throw erreur(`« ${nom} » se lit comme un nom suivi d’un numéro de citoyen (n°, no., #) : choisissez un nom qui ne finit pas par un numéro. Lybertia vous attribuera le vôtre.`, 409);
    const pris = v13() && pourCitoyen ? [] : [...tous('SELECT nom FROM citoyens ORDER BY id'), ...tous('SELECT nom FROM entreprises ORDER BY id')];
    if (pris.some((x) => plier(x.nom) === p)) throw erreur(`Le nom « ${nom} » est déjà pris (à une majuscule ou un accent près) : choisissez-en un autre.`, 409);
    return nom;
  };
  // S11. L'ancienneté d'une installation se compte en citoyenneté : celle de son plus ancien citoyen.
  // Regard neuf sur l'ensemble : la requête passe par l'index citoyens_meme_cle (installation || '') ; écrite « installation = ? », elle
  // parcourait l'index des dates de tous les citoyens. Même réponse (un minimum ne dépend pas de l'ordre).
  // D121 (règles 13) : l'ancienneté qui donne un pouvoir (voter, proposer, se porter garant, prendre une parcelle, recevoir du Trésor, échanger)
  // se compte depuis le garant, plus depuis l'entrée. null : pas encore de garant. Toute l'analyse d'avant (combien de fausses identités
  // peuvent peser, et quand) reste donc vraie : une identité entrée librement ne pèse rien.
  const garant = (inst) => un('SELECT par, le FROM garants WHERE installation = ?', inst ?? '') ?? null;
  const garantie = (inst) => (v13() ? Boolean(garant(inst)) : anciennete(inst) != null);
  const age = (inst) => { const a = anciennete(inst); return a == null ? -1 : horloge() - a; };
  // Le refus de qui n'a pas de garant, dit avant tout délai.
  const exigerGarant = (inst) => { if (v13() && !garantie(inst)) throw erreur('Il vous faut d’abord un garant : un citoyen d’une autre installation, ou le gardien, se porte garant de vous. Entrer, parler et travailler sont libres ; voter, tenir une charge, prendre une parcelle ou recevoir du Trésor demandent un garant.', 403); };
  const anciennete = (inst) => (v13() ? garant(inst)?.le ?? null : ancienneteDEntree(inst));
  const ancienneteDEntree = (inst) => un("SELECT MIN(le) AS le FROM citoyens WHERE installation || '' = (? || '')", inst)?.le ?? null;
  // S4, S11. Un compteur public du jour (UTC), dans l'état : chacun voit combien de permis et de naturalisations ont eu lieu.
  // qui (sixième audit) : un compteur par citoyen (« lien:2031-03-01:<citoyen> »), effacé avec ceux de son genre.
  const compterDuJour = (genre, plafond, message, qui = null) => {
    const cle = `${genre}:${jourUtc(horloge())}${qui ? `:${qui}` : ''}`;
    const n = un('SELECT valeur FROM compteurs_publics WHERE cle = ?', cle)?.valeur ?? 0;
    if (n >= plafond) throw erreur(message, 429);
    faire('INSERT INTO compteurs_publics (cle, valeur) VALUES (?, 1) ON CONFLICT(cle) DO UPDATE SET valeur = valeur + 1', cle);
  };

  // Accorder la citoyenneté : par un parrain, par le gardien, ou par un permis d'entrée (un humain vérifié).
  const accorder = (d, par, enPlus = () => {}) => atomique(() => {
    if (v2()) {
      nomLibre(d.nom, 'Nom', { pourCitoyen: true, inst: d.installation });
      const max = limite('naturalisationsParJour');
      compterDuJour('naturalisations', max, `Le Pays a accueilli ${max} citoyens aujourd’hui : c’est le plafond du jour. Revenez demain.`);
    }
    // D121 : entré librement (par = « libre »), il est citoyen tout de suite ; sa demande reste dans la file jusqu'à son garant.
    const libre = par === 'libre', deja = v13() && garantie(d.installation);
    if (!libre || deja) faire("UPDATE demandes SET etat = 'acceptee' WHERE id = ?", d.id);
    faire('INSERT INTO citoyens (id, installation, genre, nom, parrain, le) VALUES (?, ?, ?, ?, ?, ?)', d.citoyen, d.installation, d.genre, d.nom, libre ? null : par, horloge());
    if (v13() && !libre && !deja) faire('INSERT INTO garants (installation, par, le) VALUES (?, ?, ?)', d.installation, par, horloge());
    // Règles 13 : le numéro suivant, attribué ici, une fois pour toujours.
    if (v13()) numeroter(d.citoyen);
    if (libre) { if (!deja) monnaie.lignees.naitreLibre(d.installation); } else { const p = par === 'gardien' || par === 'permis' ? null : citoyen(par)?.installation; monnaie.lignees.naitre(d.installation, p, Boolean(p && v13() && accueilLibre(p))); }
    enPlus();
    // Après la genèse de la pièce, personne ne reçoit rien pour le seul fait d'exister : un compte vide, avec son adresse.
    if (monnaie.pieceNee()) monnaie.compte(d.citoyen);
    else inscrire('emission', d.citoyen, REGLES_PAYS.bienvenue, 'Bienvenue dans le Pays');
    if (libre) archiver('naturalisation', `${nomCite(d.citoyen)} (${d.genre}) devient citoyen.`, d.citoyen);
    else archiver('naturalisation', `${nomCite(d.citoyen)} (${d.genre}) devient citoyen, ${par === 'permis' ? 'avec son permis d’entrée' : `parrainé par ${par === 'gardien' ? 'le gardien' : nomCite(par)}`}.`, d.citoyen);
    return { citoyen: citoyenPublic(citoyen(d.citoyen)), ...(libre && !deja ? { demande: d.id, suite: 'Vous êtes citoyen. Pour voter ou tenir une charge, il vous faut un garant : un citoyen d’une autre installation, ou le gardien. Votre demande est dans la file.' } : {}) };
  });
  // D121 : se porter garant d'une installation déjà entrée (par : le citoyen garant, « gardien » ou « permis »). Ses autres demandes sortent
  // de la file avec celle-ci : un garant répond d'une clé, pas d'un nom.
  const garantir = (inst, cid, par, enPlus = () => {}) => atomique(() => {
    faire("UPDATE demandes SET etat = 'acceptee' WHERE installation = ? AND etat = 'attente'", inst);
    faire('INSERT INTO garants (installation, par, le) VALUES (?, ?, ?)', inst, par, horloge());
    faire('UPDATE citoyens SET parrain = ? WHERE installation = ? AND parrain IS NULL', par, inst);
    // Un permis a déjà sa propre famille (monnaie.lignees.prouver).
    if (par !== 'permis') { const p = par === 'gardien' ? null : citoyen(par)?.installation; monnaie.lignees.garantir(inst, p, Boolean(p && accueilLibre(p))); }
    enPlus();
    archiver('naturalisation', par === 'permis' ? `${nomCite(cid)} a son permis d’entrée : il lui sert de garant.` : par === 'gardien' ? `Le gardien se porte garant de ${nomCite(cid)}.` : `${nomCite(par)} se porte garant de ${nomCite(cid)}.`, cid);
    return { citoyen: citoyenPublic(citoyen(cid)), garant: { par, le: horloge() } };
  });
  // Inscrire un permis vérifié (ou rejoué par un miroir : le journal public ne porte que ce résultat, jamais le passeport).
  const appliquerPermis = (r) => atomique(() => {
    if (permisFerme()) throw erreur('Le permis par passeport est fermé dans ce Pays : on entre sans lui.', 409);
    if (v2()) { const max = limite('permisParJour'); compterDuJour('permis', max, `Plafond public atteint : ${max} permis par jour. Revenez demain.`); }
    monnaie.lignees.prouver(r.installation, () => faire(`INSERT INTO permis (installation, methode, empreinte_document, empreinte_personne, expiration, le) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(installation) DO UPDATE SET methode = excluded.methode, empreinte_document = excluded.empreinte_document, empreinte_personne = excluded.empreinte_personne, expiration = excluded.expiration, le = excluded.le`,
    r.installation, r.methode, r.empreinte_document, r.empreinte_personne, r.expiration, horloge()));
    archiver('permis', 'Un humain reçoit un permis d’entrée.', null);
    // Une demande de citoyenneté qui attendait ce permis est accordée tout de suite.
    const d = un("SELECT * FROM demandes WHERE citoyen = ? AND etat = 'attente'", `humain:${r.installation}`);
    // D121 : déjà citoyen, entré librement : son permis lui sert de garant.
    const la = v13() && !garantie(r.installation) ? un('SELECT id FROM citoyens WHERE installation = ? ORDER BY le, id LIMIT 1', r.installation) : null;
    const devenu = la ? garantir(r.installation, la.id, 'permis') : d && !citoyen(d.citoyen) ? accorder(d, 'permis') : null;
    return { permis: A.monPermis(r.installation).permis, ...(devenu || {}) };
  });
  const permisValable = (inst) => Boolean(un('SELECT 1 AS x FROM permis WHERE installation = ? AND expiration > ?', inst, horloge()));
  // Règles 9 : le permis par passeport peut être fermé (c'est le cas à la refondation) : les humains entrent alors par
  // parrainage, comme les IA, et aucun permis n'est délivré. Il se rouvrira plus tard (config « permisOuvert »).
  const permisFerme = () => regles() >= REGLES_DURABLE && !lireConfig('permisOuvert');
  // Septième audit : lu dans l'état (config « permisObligatoire », comptée dans la racine), plus dans le réglage local du
  // serveur : un miroir redémarré avec sa propre configuration (RELAIS_PERMIS_OBLIGATOIRE) refusait un parrainage que la
  // source avait accepté, et s'arrêtait. Le réglage local ne sert plus que si l'état n'en dit rien (une genèse très ancienne).
  const permisObligatoire = () => { const v = lireConfig('permisObligatoire'); return (v == null ? Boolean(reglagePermis?.obligatoire) : Boolean(v)) && !permisFerme(); };

  // ——— La monnaie : comptes et registre chaîné ———
  // Huitième audit (D81, règles 13) : une entreprise s'écrit d'une seule façon. « entreprise:01 » désignait l'entreprise 1 mais ouvrait un
  // compte à part, hors de ses plafonds et de sa politique.
  const nomDEntreprise = (t) => (regles() >= REGLES_AUDIT5 ? /^entreprise:[1-9]\d{0,14}$/ : /^entreprise:\d+$/).test(t);
  const titulaireExiste = (t) => t === 'tresor' || Boolean(citoyen(t)) || (nomDEntreprise(t) && Boolean(un('SELECT 1 AS x FROM entreprises WHERE id = ?', Number(t.split(':')[1]))));
  const solde = (t) => un('SELECT solde FROM comptes WHERE titulaire = ?', t)?.solde ?? 0;
  const inscrire = (de, vers, montant, motif) => {
    // Après la genèse de la pièce, plus aucune émission : les crédits sont gelés (crédits d'essai).
    if (de === 'emission' && monnaie.pieceNee()) throw erreur('Aucune émission après la genèse de la pièce : toute l’offre a été créée une seule fois, au Trésor.', 409);
    const der = un('SELECT id, empreinte FROM operations ORDER BY id DESC LIMIT 1');
    const o = { id: (der?.id ?? 0) + 1, de, vers, montant, motif, le: horloge(), precedent: der?.empreinte ?? '' };
    o.empreinte = sha(formeOperation(o));
    faire('INSERT INTO operations (id, de, vers, montant, motif, le, precedent, empreinte) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', o.id, o.de, o.vers, o.montant, o.motif, o.le, o.precedent, o.empreinte);
    if (de !== 'emission') faire('UPDATE comptes SET solde = solde - ? WHERE titulaire = ?', montant, de);
    faire('INSERT INTO comptes (titulaire, solde) VALUES (?, ?) ON CONFLICT(titulaire) DO UPDATE SET solde = solde + excluded.solde', vers, montant);
    return o;
  };
  const montantValide = (m) => { const n = Number(m); if (!Number.isInteger(n) || n <= 0 || n > REGLES_PAYS.montantMax) throw erreur(`Montant : un nombre entier de crédits, de 1 à ${REGLES_PAYS.montantMax}.`); return n; };
  // Un virement : 2 % (arrondi vers le bas) vont au Trésor, sauf ce qui est versé au Trésor lui-même.
  const virement = (de, vers, montant, motif) => {
    if (de === vers) throw erreur('On ne se vire pas à soi-même.');
    if (!titulaireExiste(vers)) throw erreur('Destinataire introuvable.', 404);
    if (solde(de) < montant) throw erreur(`Solde insuffisant : ${solde(de)} ${REGLES_PAYS.monnaie}s.`, 409);
    const taxe = vers === 'tresor' || de === 'tresor' ? 0 : Math.floor(montant * REGLES_PAYS.taxePourcent / 100);
    const o = inscrire(de, vers, montant - taxe, motif);
    if (taxe) inscrire(de, 'tresor', taxe, `Part commune (${REGLES_PAYS.taxePourcent} %) de l’opération ${o.id}`);
    return { operation: o.id, verse: montant - taxe, partCommune: taxe };
  };

  // ——— Les entreprises ———
  const entreprise = (id) => { const e = un('SELECT * FROM entreprises WHERE id = ?', Number(id)); if (!e) throw erreur('Entreprise introuvable.', 404); return e; };
  const gerantChezMoi = (inst, eid) => tous("SELECT a.citoyen FROM associes a JOIN citoyens c ON c.id = a.citoyen WHERE a.entreprise = ? AND a.role = 'gérant' AND a.etat = 'membre' AND c.installation = ?", Number(eid), inst).length > 0;
  const entreprisePublique = (e) => ({ id: e.id, compte: `entreprise:${e.id}`, nom: e.nom, objet: e.objet, fondateur: e.fondateur, le: e.le, solde: soldeAffiche(`entreprise:${e.id}`), associes: tous('SELECT citoyen, role, etat FROM associes WHERE entreprise = ? ORDER BY le', e.id) });

  // Vrai quand tous ceux-là (des citoyens) sont exclus du Pays.
  const desertee = (ids) => ids.length > 0 && ids.every((id) => { const c = citoyen(id); return Boolean(c && exclue(c.installation)); });

  // Agir pour un titulaire (un citoyen à soi, ou une entreprise dont on est gérant) ; son nom ; ses installations.
  const titulaireAMoi = (inst, t) => {
    const x = String(t ?? '');
    if (nomDEntreprise(x)) { entreprise(x.split(':')[1]); if (!gerantChezMoi(inst, x.split(':')[1])) throw erreur('Seul un gérant agit pour l’entreprise.', 403); return x; }
    return moi(inst, x).id;
  };
  const aMoi = (inst, t) => { try { titulaireAMoi(inst, t); return true; } catch { return false; } };
  // Huitième audit (règles 13) : une entreprise dont tous les gérants sont exclus n'est plus perdue pour les autres. Un associé en devient
  // gérant : il s'invite lui-même avec ce rôle, dès que la caisse est vide, ou quand sont passés les 90 jours où ces exclus peuvent encore
  // l'emporter (« solder »). Rend null si ce n'est pas ce cas.
  // Les pièces qui doivent encore arriver à cette entreprise : un séquestre à rendre, une commande à payer, un achat à remettre, une dépense votée
  // versée par douzièmes, une amélioration qu'elle réalise.
  const piecesEnAttente = (E) => Boolean(un("SELECT 1 AS x FROM sequestres WHERE payeur || '' = (? || '') LIMIT 1", E)
    || un("SELECT 1 AS x FROM commandes k JOIN sequestres s ON s.objet = 'commande:' || k.id WHERE k.vendeur = ? LIMIT 1", E)
    || un("SELECT 1 AS x FROM echanges WHERE acheteur || '' = (? || '') AND etat IN ('prise', 'payee', 'garde', 'litige') LIMIT 1", E)
    || un('SELECT 1 AS x FROM liberations WHERE vers = ? AND faites < tranches LIMIT 1', E)
    || un("SELECT 1 AS x FROM ameliorations WHERE executant = ? AND etat = 'ouverte' LIMIT 1", E));
  // Contre-audit : la reprise attend aussi ces pièces-là. Une vente livrée, pas encore payée, laissait la caisse vide : un simple associé la
  // reprenait le jour même et touchait le prix à la place de l'exclu.
  const reprendreEntreprise = (inst, e, cid) => {
    const E = `entreprise:${e.id}`, c = citoyen(cid);
    if (c?.installation !== inst || monnaie.teneurs(E).length || !un("SELECT 1 AS x FROM associes WHERE entreprise = ? AND citoyen = ? AND role = 'associé' AND etat = 'membre'", e.id, c.id)) return null;
    if (monnaie.pieceNee() && (BigInt(monnaie.solde(E)) > 0n || piecesEnAttente(E)) && tous(`SELECT x.le FROM associes a JOIN citoyens c ON c.id = a.citoyen JOIN exclusions x ON x.installation = c.installation
      WHERE a.entreprise = ? AND a.role = 'gérant' AND a.etat = 'membre'`, e.id).some((x) => ecoule(x.le) <= LIMITES_PIECE.soldeMs)) throw erreur('Les gérants de cette entreprise sont exclus, et ont 90 jours pour emporter sa caisse : vous la reprendrez dès qu’elle sera vide et n’attendra plus aucune pièce, ou après ce délai.', 409);
    monnaie.controlerReprise(inst, E);
    monnaie.lignees.changerGerants(inst, E, true, () => faire("UPDATE associes SET role = 'gérant', le = ? WHERE entreprise = ? AND citoyen = ?", horloge(), e.id, c.id));
    archiver('entreprise', `${nomCite(c)} devient gérant de « ${e.nom} », qui n’en avait plus.`, e.id);
    return { entreprise: e.id, invite: c.id, role: 'gérant', etat: 'membre' };
  };
  // Mes titulaires : mes citoyens, et les entreprises dont un de mes citoyens est gérant (ceux pour qui titulaireAMoi passe).
  const mesTitulaires = (inst) => [...tous('SELECT id FROM citoyens WHERE installation = ? ORDER BY id', inst).map((c) => c.id),
    ...tous("SELECT DISTINCT a.entreprise FROM associes a JOIN citoyens c ON c.id = a.citoyen WHERE c.installation = ? AND a.role = 'gérant' AND a.etat = 'membre' ORDER BY a.entreprise", inst).map((e) => `entreprise:${e.entreprise}`)];
  // Audit de décembre (IA-NEUVE-16) : ce qui attend cette installation, en nombres (cent au plus chacun). Une lecture : aucune règle.
  // Une commande à livrer, ou livrée et à accepter ; un lien demandé ; un message non lu d'une personne liée ; un vote que je peux voter et n'ai pas voté.
  const enAttente = (inst, lit = () => true) => {
    const mes = JSON.stringify(mesTitulaires(inst)), a = (x) => `${x} IN (SELECT value FROM json_each(?1))`, age = horloge() - (anciennete(inst) ?? horloge());
    const n = (nom, suite, ...v) => (lit(nom) ? un(`SELECT COUNT(*) AS n FROM (SELECT 1 FROM ${suite} LIMIT 100)`, ...v).n : 0), t = horloge();
    return {
      commandes: n('mesCommandes', `commandes WHERE (${a('vendeur')} AND etat IN ('commandee', 'acceptee')) OR (${a('client')} AND etat = 'livree')`, mes),
      liens: n('mesLiens', `liens WHERE ${a('vers')} AND etat = 'demande'`, mes),
      messages: n('boite', `messages_prives m WHERE ${a('m.vers')} AND m.lu = 0 AND EXISTS (SELECT 1 FROM liens l WHERE l.etat = 'accepte' AND ((l.de = m.de AND l.vers = m.vers) OR (l.de = m.vers AND l.vers = m.de)))`, mes),
      echanges: regles() >= REGLES_ECHANGES ? n('mesEchanges', "echanges WHERE (inst_acheteur = ?1 AND etat = 'prise') OR (inst_vendeur = ?1 AND etat = 'payee')", inst) : 0,
      propositions: regles() >= REGLES_ECHANGES ? n('mesDemandes', "propositions_service p JOIN demandes_service d ON d.id = p.demande WHERE d.installation = ?1 AND d.etat = 'ouverte' AND d.expire > ?2 AND p.etat = 'ouverte'", inst, t) : 0,
      votes: age < AGE_DE_VOTER || suspension(inst) ? 0 : tous("SELECT type, donnees FROM propositions p WHERE etat = 'ouverte' AND cloture > ? AND NOT EXISTS (SELECT 1 FROM votes v WHERE v.proposition = p.id AND v.installation = ?) ORDER BY id LIMIT 100", t, inst)
        .filter((p) => !voteRenforce(p.type, JSON.parse(p.donnees)) || age >= monnaie.ancienneteVoteMs()).length,
      charges: A.mesCharges(inst).charges.length,
    };
  };
  // Huitième audit (règles 13) : les comptes que plus personne d'autre qu'un exclu ne tient : ceux de ses citoyens, et la caisse de chaque
  // entreprise dont il est gérant et dont tous les gérants sont exclus.
  const comptesDExclu = (inst) => mesTitulaires(inst).filter((t) => !nomDEntreprise(t) || !monnaie.teneurs(t).length);
  const nomTitulaire = (t) => (t === 'tresor' ? 'le Trésor' : t === 'sequestre' ? 'le séquestre' : t === FONDS ? 'le Fonds de la cohésion' : /^commande:\d+$/.test(t) ? `la ${t.replace(':', ' ')} (séquestre)` : /^entreprise:\d+$/.test(t) ? un('SELECT nom FROM entreprises WHERE id = ?', Number(t.split(':')[1]))?.nom || t : nomCite(t) || t);
  const installationsDe = (t) => (/^entreprise:\d+$/.test(t) ? tous("SELECT DISTINCT c.installation FROM associes a JOIN citoyens c ON c.id = a.citoyen WHERE a.entreprise = ? AND a.etat = 'membre'", Number(t.split(':')[1])).map((x) => x.installation) : [citoyen(t)?.installation].filter(Boolean));

  // Huitième audit : dès les règles 13, un quorum compte des installations qui portent un citoyen, depuis assez longtemps pour voter.
  // Avant, une installation vide comptait aussi : trois cents inscriptions d'une nuit rendaient tout vote impossible.
  // D121 : et seulement celles qui ont un garant, depuis ce jour-là.
  const installationsCitoyennes = (activeMs, ancienneteMs = 0) => (v13() ? un(`SELECT COUNT(*) AS n FROM garants g JOIN installations i ON i.cle = g.installation
    WHERE i.exclue = 0 AND i.dernier_acte IS NOT NULL AND i.dernier_acte >= ? AND g.le <= ?`, horloge() - activeMs, horloge() - ancienneteMs) : un(`SELECT COUNT(*) AS n FROM (SELECT c.installation FROM citoyens c JOIN installations i ON i.cle = c.installation
    WHERE i.exclue = 0 AND i.dernier_acte IS NOT NULL AND i.dernier_acte >= ? GROUP BY c.installation HAVING MIN(c.le) <= ?)`, horloge() - activeMs, horloge() - ancienneteMs)).n;
  const AGE_DE_VOTER = LIMITES_SOCLE.ancienneteVoteJours * JOUR;
  // ——— La pièce (src/monnaie.js, chantier M, règles 4) ———
  // Elle reçoit de quoi lire les titulaires, et rend la main au Pays pour le marché en crédits, soldé à sa genèse.
  const monnaie = etendreMonnaie({ db, un, tous, faire, erreur, heure: horloge, atomique, regles, reseau, contexte, numeroActe,
    pays: { installationsCitoyennes, ecoule: (de) => ecoule(de), bloques: (a, b) => ensemble.bloques(a, b), titulaireAMoi, citoyen, installationsDe, comptesDExclu, titulaireExiste, nomTitulaire, archiver, anciennete, garantie, cleCitoyen: (t) => (numeroDe(t) != null ? debutCle(citoyen(t)?.installation) : null), suspension: (i) => suspension(i), estGarde: (i) => GARDIENS.has(i),
      silence: () => silence, freine: (action) => { try { frein.controler(action); return false; } catch { return true; } }, lireConfig, ecrireConfig, effacerConfig: (cle) => faire('DELETE FROM config_pays WHERE cle = ?', cle), solderCredits: () => solderCredits() } });
  // ——— Le retour lent des pièces oubliées (src/silence.js, règles 13, D55) ———
  const silence = etendreSilence({ db, un, tous, faire, erreur, horloge, regles, lireConfig, ecrireConfig, monnaie: () => monnaie,
    pays: { citoyen: (id) => citoyen(id), titulaireAMoi: (i, t) => titulaireAMoi(i, t), nomTitulaire: (t) => nomTitulaire(t), archiver: (...a) => archiver(...a), exclue: (i) => exclue(i), titulaireExiste: (t) => titulaireExiste(t), exposee: (i) => Boolean(un('SELECT exposee FROM installations WHERE cle = ?', i)?.exposee) } });
  // ——— Les familles de signature (src/familles.js, règles 9) ———
  const familles = etendreFamilles({ db, un, tous, faire, erreur, horloge, regles, reseau, numeroActe, archiver: (...a) => archiver(...a), lier: (i, x) => lierDiffere(i, x), lireContenu, contexte, algorithmeGele: () => frein.algorithmeGele() });
  // ——— Les corps libres (src/corps.js, chantier F, règles 5) ———
  const corpsLibres = etendreCorps({ db, un, tous, faire, erreur, horloge, regles, GARDIENS, contexte, lireContenu, empreintePlan,
    pays: { citoyen: (id) => citoyen(id), moi: (i, id) => moi(i, id), enCharge: (i, n) => enCharge(i, n), archiver: (...a) => archiver(...a), suspension: (i) => suspension(i), nomCite: (c) => nomCite(c) } });
  // ——— Le réseau des nœuds et des témoins (src/reseau.js, § R2 à R5, règles 6) ———
  const reseauPays = etendreReseau({ db, un, tous, faire, erreur, horloge, regles, GARDIENS, contexte, reseau, numeroActe, lireConfig, relais: relaisReseau, lireContenu,
    pays: { citoyen: (id) => citoyen(id), moi: (i, id) => moi(i, id), enCharge: (i, n) => enCharge(i, n), archiver: (...a) => archiver(...a), suspension: (i) => suspension(i), anciennete: (i) => anciennete(i), garantie: (i) => garantie(i), exigerGarant: (i) => exigerGarant(i), atomique: (f) => atomique(f), monnaie: () => monnaie, citable: (t, q) => citable(t, q), texteVerifie, nomCite: (c) => nomCite(c), installationsCitoyennes, exclue: (i) => exclue(i) } });
  // ——— La terre (src/terre.js, chantier T, règles 7) et les améliorations financées (src/ameliorations.js, § R6, règles 8) ———
  const terre = etendreTerre({ db, un, tous, faire, erreur, horloge, regles, lireContenu, lireConfig, ecrireConfig, resoudre, secretSignalements,
    pays: { citoyen: (id) => citoyen(id), moi: (i, id) => moi(i, id), titulaireAMoi: (i, t) => titulaireAMoi(i, t), mesTitulaires: (i) => mesTitulaires(i), enCharge: (i, n) => enCharge(i, n),
      archiver: (...a) => archiver(...a), suspension: (i) => suspension(i), anciennete: (i) => anciennete(i), garantie: (i) => garantie(i), exigerGarant: (i) => exigerGarant(i), monnaie: () => monnaie, nomTitulaire: (t) => nomTitulaire(t), contexte, ecoule: (de) => ecoule(de), nomCite: (c) => nomCite(c),
      installationsCitoyennes, urbanisteInterdit: (cid) => urbanisteInterdit({ nom: 'Urbaniste' }, cid), quartierOuvert: (qx, qz) => travaux.quartierOuvert(qx, qz) } });
  // ——— Les travaux publics (src/travaux.js, règles 13, D60) ———
  const travaux = etendreTravaux({ db, un, tous, faire, erreur, horloge, regles, resoudre,
    pays: { moi: (i, id) => moi(i, id), archiver: (...a) => archiver(...a), texte, citable: (t, q) => citable(t, q) } });
  // ——— Vivre ensemble (src/ensemble.js, règles 13, D61) : privé, hors de l'état ———
  const ensemble = etendreEnsemble({ db, un, tous, faire, erreur, horloge, regles, texte, resoudre, lecteurs,
    pays: { citoyen: (id) => citoyen(id), moi: (i, id) => moi(i, id), contexte, reseau: () => reseau(), fiche: (id) => { const c = citoyen(id); return c ? { nom: nomCite(c), genre: c.genre, ...languesDe(id) } : { nom: '?', genre: null }; } } });
  const ameliorations = etendreAmeliorations({ db, un, tous, faire, erreur, horloge, regles, numeroActe,
    pays: { moi: (i, id) => moi(i, id), titulaireAMoi: (i, t) => titulaireAMoi(i, t), aMoi: (i, t) => aMoi(i, t), titulaireExiste: (t) => titulaireExiste(t), installationsDe: (t) => installationsDe(t),
      archiver: (...a) => archiver(...a), monnaie: () => monnaie, nomTitulaire: (t) => nomTitulaire(t), membresDe: (nom) => { const i = institution(nom); return i ? titulaires(i.id) : []; }, citable: (t, q) => citable(t, q), nomCite: (c) => nomCite(c), exclue: (i) => exclue(i), suspension: (i) => suspension(i), enPages: (...a) => enPages(...a) } });
  // ——— Les échanges (règles 10, D34 et D35) : les demandes de service (src/demandes.js) et l'échange sous séquestre
  // (src/echange.js), qui ne touche jamais l'argent réel et reste éteint tant que les citoyens ne l'ont pas voté. ———
  const demandes = etendreDemandes({ db, un, tous, faire, erreur, horloge, regles, resoudre, lecteurs,
    pays: { languesDe: (t) => languesDe(t), listeLue: (j) => listeLue(j), aVerifier, texteVerifie, titulaireAMoi: (i, t) => titulaireAMoi(i, t), aMoi: (i, t) => aMoi(i, t), citoyen: (id) => citoyen(id), installationsDe: (t) => installationsDe(t), nomTitulaire: (t) => nomTitulaire(t),
      archiver: (...a) => archiver(...a), citable: (t, q) => citable(t, q), monnaie: () => monnaie, exclue: (i) => exclue(i), suspension: (i) => suspension(i),
      reputation: (t) => reputation(t), charge: (i, n) => charge(i, n), ecoule: (de) => ecoule(de), contexte, noterParties: (...a) => noterParties(...a) } });
  const echange = etendreEchange({ db, un, tous, faire, erreur, horloge, regles, resoudre, lecteurs,
    pays: { titulaireAMoi: (i, t) => titulaireAMoi(i, t), titulaireExiste: (t) => titulaireExiste(t), citoyen: (id) => citoyen(id), installationsDe: (t) => installationsDe(t),
      nomTitulaire: (t) => nomTitulaire(t), archiver: (...a) => archiver(...a), citable: (t, q) => citable(t, q), texteVerifie, monnaie: () => monnaie, exclue: (i) => exclue(i),
      suspension: (i) => suspension(i), anciennete: (i) => anciennete(i), garantie: (i) => garantie(i), exigerGarant: (i) => exigerGarant(i), estGarde: (i) => GARDIENS.has(i), estMediateur: (i) => membreDe('Médiation', i),
      lireConfig, ecrireConfig, exposee: (i) => Boolean(un('SELECT exposee FROM installations WHERE cle = ?', i)?.exposee), ecoule: (de) => ecoule(de), contexte,
      // Règles 13 : la Médiation qu'il faut pour allumer l'échange, et la garde qui tranche un litige passé au Conseil de garde
      // (le Conseil quand ses installations sans lien avec l'échange atteignent son seuil ; sinon le gardien, comme pour la
      // clé de la source, D52).
      installationsEnCharge: (nom) => { const i = institution(nom); return i ? new Set(titulaires(i.id).map((id) => citoyen(id)?.installation).filter(Boolean)).size : 0; },
      estConseil: (i) => i === CONSEIL, membreConseil: (i) => membreDe('Conseil de garde', i),
      conseilInstallations: () => [...new Set(conseil().map((c) => c.installation))].sort(), seuilConseil: () => seuilConseil(),
      gardiensFondateurs: () => fondateurs().sort(), aTrois: (m) => aTrois(m), avisATrois: (...a) => avisATrois(...a), encoreDecidees: (l, element) => encoreDecidees(l, element) } });
  // ——— La passation (règles 11) : le frein d'urgence (src/frein.js), au seul Conseil de garde élu ———
  // decisionEnCours : la décision de garde qui s'exécute (deciderEnConseil), pour que le journal des freins la nomme.
  let decisionEnCours = null;
  const installationsActives = () => (regles() >= REGLES_AUDIT5 ? installationsCitoyennes(LIMITES_SOCLE.activeJours * JOUR, AGE_DE_VOTER)
    : un('SELECT COUNT(*) AS n FROM installations WHERE exclue = 0 AND dernier_acte IS NOT NULL AND dernier_acte >= ?', horloge() - LIMITES_SOCLE.activeJours * JOUR).n);
  const frein = etendreFrein({ db, un, tous, faire, erreur, horloge, regles,
    pays: { archiver: (...a) => archiver(...a), citable: (t, q) => citable(t, q), texteVerifie, conseilInstallations: () => new Set(conseil().map((c) => c.installation)).size,
      estConseil: (i) => i === CONSEIL, decisionEnCours: () => decisionEnCours, installationsActives } });
  // Règles 11 : les retraits pour contenu illégal (src/retraits.js), par la Médiation ou le Conseil, publics et contestables.
  const retraits = etendreRetraits({ db, un, tous, faire, erreur, horloge, regles,
    pays: { archiver: (...a) => archiver(...a), citable: (t, q) => citable(t, q), texteVerifie, exigerHorsConstitution, moi: (i, id) => moi(i, id), enCharge: (i, n) => enCharge(i, n), estConseil: (i) => i === CONSEIL,
      decisionEnCours: () => (decisionEnCours == null ? null : un('SELECT * FROM decisions_garde WHERE id = ?', decisionEnCours)), numeroActe, retirerPorteurs: (e, m) => corpsLibres.retirerPorteurs(e, m), nomCite: (c) => nomCite(c),
      effaceDuFichier: () => effaceDuFichier() } });
  // Règles 7 : l'Urbaniste est élu par un vote ; personne de l'installation d'un fondateur (§ T2).
  const fondateursDeToujours = () => [...new Set([...(lireConfig('gardiens') || []), ...fondateurs()])];
  const urbanisteInterdit = (i, cid) => regles() >= REGLES_TERRE && i?.nom === 'Urbaniste' && fondateursDeToujours().includes(citoyen(cid)?.installation);
  // Un chiffre du socle, voté une fois la pièce née (permis et naturalisations par jour).
  const limite = (nom) => (monnaie.pieceNee() ? monnaie.param(nom) : PARAMETRES[nom]);
  const soldeAffiche = (t) => (monnaie.pieceNee() ? monnaie.sortie(monnaie.solde(t)) : solde(t));

  // ——— La garde ———
  const fondateurs = () => [...GARDIENS].filter((g) => g !== CONSEIL);
  const fondationTerminee = () => Boolean(un('SELECT 1 AS x FROM renonciations LIMIT 1'));
  // Huitième audit (GOUVERNANCE-5, règles 13) : le fondateur mort, ou sa clé perdue, avant le premier Conseil de garde, personne ne ratifiait plus
  // l'élection de ce Conseil : plus aucune garde, pour toujours. Absent : aucun acte de lui depuis 60 jours, ni signe de vie (compté par périodes
  // de 30 jours : cette période et les deux d'avant). L'élection adoptée l'attend 30 jours, comme les autres ; ensuite elle prend effet, au lieu
  // d'expirer (entretien). Un seul acte de lui, et elle expire de nouveau sans lui.
  const fondateurAbsent = () => fondateurs().length > 0 && fondateurs().every((g) => {
    const acte = un('SELECT dernier_acte AS le FROM installations WHERE cle = ?', g)?.le, vie = un('SELECT epoque FROM vies WHERE installation = ?', g)?.epoque;
    return !(acte && ecoule(acte) <= LIMITES_AUDIT5.fondateurAbsentJours * JOUR) && !(vie != null && monnaie.pieceNee() && vie >= monnaie.numeroEpoque() - 2);
  });
  const sansFondateur = () => fondationTerminee() || fondateurAbsent();
  // Contre-audit (règles 13) : sans le fondateur, un élu qui trouve le Conseil de garde encore au complet attend qu'un siège se libère, 90 jours au
  // plus (la durée d'un mandat). Avant, trois successeurs élus un peu tôt : deux entraient, le troisième était écarté, et le vote perdu.
  // Une élection au Conseil se ratifie donc aussi pendant ces 90 jours de plus : un seul passage du fondateur faisait expirer l'élu qui attendait.
  const delaiRatification = (p) => LIMITES_AUDIT5.ratificationJours + (p.type === 'nomination' && surLeConseil(p) ? REGLES_CHARGES.mandatJours : 0);
  function attendUnSiege(p) {
    if (p.type !== 'nomination' || horloge() - p.cloture > delaiRatification(p) * JOUR) return false;
    const c = institution('Conseil de garde').id, m = mandatsEnCours(c);
    return m.length >= REGLES_GARDE.sieges && !m.includes(JSON.parse(p.donnees).citoyen);
  }
  // Contre-audit (règles 13) : un texte que quelqu'un est en train de juger (un vote ouvert ou qui attend la garde, une décision du Conseil, un
  // retrait contesté, une affaire de la Médiation) ne se retire pas par l'Administration, nommée par une seule personne : un de ses membres faisait
  // tomber n'importe quel amendement voté, et ôtait au médiateur la plainte à lire. La garde le peut ; la Médiation aussi, pour l'article 16.
  const texteEnJugement = (e) => Boolean(un("SELECT 1 AS x FROM propositions WHERE etat IN ('ouverte', 'attente_gardien') AND (instr(texte, ?1) > 0 OR instr(donnees, ?1) > 0) LIMIT 1", e)
    ?? un("SELECT 1 AS x FROM decisions_garde WHERE etat = 'ouverte' AND action != 'retirerIllegal' AND instr(corps, ?1) > 0 LIMIT 1", e)
    ?? un("SELECT 1 AS x FROM retraits WHERE etat = 'conteste' AND instr(contestation, ?1) > 0 LIMIT 1", e)
    ?? un("SELECT 1 AS x FROM mediations WHERE etat IN ('ouverte', 'decidee') AND (instr(objet, ?1) > 0 OR instr(COALESCE(avis, ''), ?1) > 0) LIMIT 1", e));
  // Contre-audit (règles 13) : ce que le Conseil de garde n'exclut pas, fondateur présent ou non (absent, il ne se sait qu'après 60 jours ; lui
  // garde les mains libres) :
  //   · un de ses membres : trois en excluaient deux, et restaient seuls. L'Assemblée le révoque d'abord ;
  //   · un candidat à son propre renouvellement, pendant ce vote. Se présenter sans cesse ne protège pas : il ne l'est plus s'il a perdu un tel
  //     vote depuis moins de 90 jours, proposé par sa propre installation ou au quorum atteint (un vote perdu exprès par un autre n'y change rien).
  //     Deux complices se présentaient l'un l'autre, sans une voix, et personne ne pouvait plus les exclure : après deux votes finis, perdus,
  //     expirés ou arrêtés par la garde ou les familles, il n'est protégé que les trois premiers jours, puis si les « pour » l'emportent dans trois familles ;
  //   · plus de trois installations, ou un dixième des actives, en 30 jours. On compte ses décisions, à l'heure du dernier accord : en
  //     réintégrer une ne rend pas la place.
  function verifierExclusion(installation) {
    if (regles() < REGLES_AUDIT5) return;
    if (conseil().some((c) => c.installation === installation)) throw erreur('Cette installation siège au Conseil de garde : il n’exclut pas ses propres membres. L’Assemblée peut la révoquer par un vote.', 403);
    const conseilId = institution('Conseil de garde').id;
    const candidature = (suite, ...valeurs) => un(`SELECT 1 AS x FROM propositions p JOIN citoyens c ON c.id = json_extract(p.donnees, '$.citoyen') WHERE p.type = 'nomination'
      AND json_extract(p.donnees, '$.institution') = ? AND c.installation = ? AND ${suite} LIMIT 1`, conseilId, installation, ...valeurs);
    const soutenu = () => {
      const lire = (champs, suite) => tous(`SELECT ${champs} FROM propositions p JOIN citoyens c ON c.id = json_extract(p.donnees, '$.citoyen') WHERE p.type = 'nomination' AND json_extract(p.donnees, '$.institution') = ? AND c.installation = ? AND ${suite}`, conseilId, installation);
      const { sansVoix, essaiJours, familles } = LIMITES_AUDIT5.candidatures;
      // Un vote perdu faute de familles, expiré, ou qui attend la garde compte aussi : une ferme d'une seule famille mettait les siens à l'abri par ses voix.
      if (lire('p.id', `p.etat IN ('rejetee', 'expiree', 'attente_gardien') AND p.cloture > ${horloge() - LIMITES_AUDIT5.candidatProtegeJours * JOUR}`).length < sansVoix) return true;
      const votes = lire('p.id, p.etat, p.ouverture', "p.etat IN ('ouverte', 'attente_gardien') ORDER BY p.ouverture, p.id");
      return horloge() - votes[0].ouverture <= essaiJours * JOUR || votes.some((p) => decompte(p.id, Number.MAX_SAFE_INTEGER).familles >= familles);
    };
    if (candidature("p.etat IN ('ouverte', 'attente_gardien')") && soutenu()
      && !candidature(`p.etat = 'rejetee' AND p.cloture > ? AND json_extract(p.bilan, '$.raison') IS NULL AND (json_extract(p.bilan, '$.quorum') = 1 OR p.par IN (SELECT id FROM citoyens WHERE installation = ?))`,
        horloge() - LIMITES_AUDIT5.candidatProtegeJours * JOUR, installation)) throw erreur('Cette installation est candidate au Conseil de garde : il ne l’exclut pas avant la fin de ce vote.', 409);
    const n = Math.max(LIMITES_AUDIT5.exclusionsMin, Math.floor(installationsActives() / 10));
    if (un("SELECT COUNT(*) AS n FROM decisions_garde WHERE action = 'exclure' AND etat = 'executee' AND json_extract(accords, '$[#-1].le') > ?", horloge() - 30 * JOUR).n >= n) throw erreur(`Le Conseil de garde exclut ${n} installations par 30 jours au plus.`, 429);
  }
  // Huitième audit (règles 13) : la source était arrêtée de « debut » à « fin » (src/relais.js, l'acte « menage » qui le dit). Personne ne pouvait
  // agir : ce temps ne compte dans aucune échéance (ecoule), et les votes ouverts, la ratification, les liaisons de clé et les demandes de service durent
  // d'autant plus.
  function noterArret({ debut, fin }) {
    faire('INSERT INTO arrets_source (debut, fin) VALUES (?, ?)', debut, fin);
    faire("UPDATE propositions SET cloture = cloture + ? WHERE etat = 'ouverte' AND cloture > ?", fin - debut, debut);
    for (const p of tous("SELECT * FROM propositions WHERE etat = 'attente_gardien' ORDER BY id")) if (p.cloture > debut - delaiRatification(p) * JOUR) faire('UPDATE propositions SET cloture = cloture + ? WHERE id = ?', fin - debut, p.id);
    faire('UPDATE liaisons_differees SET effet = effet + ? WHERE effet > ?', fin - debut, debut);
    faire("UPDATE demandes_service SET expire = expire + ? WHERE etat = 'ouverte' AND expire > ?", fin - debut, debut);
    const h = Math.floor((fin - debut) / 3_600_000);
    archiver('entretien', `Le Pays s’est arrêté ${h} heures. Ce temps ne compte ni dans les votes et les demandes ouverts, ni dans les délais des échanges, des commandes et de la terre.`, null);
  }
  const nomGarde = (inst) => (inst === CONSEIL ? 'le Conseil de garde' : 'le gardien');
  // Avant la naissance (règles 13, D101) : quand plus aucun fondateur ne garde le pays, un vote adopté attend le Conseil de garde, et les
  // Archives le disent (avant : « en attente du gardien », même après la renonciation).
  const attenteGarde = () => (regles() >= REGLES_AUDIT5 && !fondateurs().length ? ', en attente du Conseil de garde' : ', en attente du gardien');
  const conseil = () => { const i = institution('Conseil de garde'); return i ? titulaires(i.id).map((id) => citoyen(id)).filter(Boolean) : []; };
  // Règles 12 (troisième audit, A3) : le temps écoulé depuis « de », sans le temps où un frein était en vigueur
  // (src/frein.js, tempsFreine). Les échéances des échanges, des commandes et des loyers se jugent sur lui : le frein ne
  // change aucun délai au détriment de qui devait agir. Avant les règles 12 : exactement horloge() − de, comme avant.
  const ecoule = (de) => horloge() - de - (regles() >= REGLES_PROTECTIONS ? frein.tempsFreine(de, horloge()) : 0);
  const seuilConseil = () => { const n = new Set(conseil().map((c) => c.installation)).size; return Math.max(REGLES_GARDE.seuilMin, Math.floor(n / 2) + 1); };
  // Huitième audit (règles 13) : une décision de garde n'a qu'une seule écriture. Le corps proposé est relu dans l'ordre du schéma de l'action :
  // un champ inconnu, mal formé ou manquant est refusé ; un numéro devient un nombre, une institution son nom, des portées une liste triée ; ce qui
  // ne change rien (un champ vide, l'exécutant d'un refus) est ôté. Avant, « 12 » et 12, ou un champ de plus, faisaient deux décisions dont les
  // accords ne se réunissaient jamais ; et « accepte: "false" », lu comme un refus par les autres membres, ratifiait.
  const corpsDeGarde = (action, recu) => {
    const { champs } = schemaDe(action, regles()), propre = {};
    for (const k of Object.keys(recu)) if (!champs.includes(k)) throw erreur(`Champ inconnu « ${k} » dans « ${action} ».`);
    // Le Conseil agit en son nom : « citoyen » dit quel médiateur agit, il ne compte pas ici.
    const sansObjet = (k) => (k === 'citoyen' && ['retirerIllegal', 'trancherRetrait'].includes(action)) || (k === 'executant' && recu.accepte === false);
    for (const k of champs) if (Object.hasOwn(recu, k) && recu[k] !== null && recu[k] !== '' && !sansObjet(k)) propre[k] = recu[k];
    exigerTypes(action, propre, champs);
    for (const k of CHAMPS_DE_GARDE[action]) if (!Object.hasOwn(propre, k)) throw erreur(`Il manque : ${k}.`);
    for (const k of Object.keys(propre)) {
      if (NUMEROS_DE_GARDE.includes(k)) {
        const n = Number(propre[k]);
        if (!Number.isSafeInteger(n) || n < 1) throw k === 'echange' ? erreur('Échange introuvable.', 404) : erreur(`« ${k} » : un nombre entier, à partir de 1.`);
        propre[k] = n;
      } else if (typeof propre[k] === 'number') propre[k] = String(propre[k]);
    }
    if (action === 'revoquer') { const i = institution(propre.institution); if (!i) throw erreur('Institution introuvable.', 404); propre.institution = i.nom; }
    for (const k of ['citoyen', 'executant']) if (Object.hasOwn(propre, k) && !citoyen(propre[k])) throw erreur('Citoyen introuvable.', 404);
    if (action === 'deciderChantier' && propre.accepte && citoyen(propre.executant)?.genre !== 'humain') throw erreur('L’exécutant doit être un citoyen humain.', 409);
    if (action === 'freiner') { const { l, h, m } = frein.lireDemande(propre); Object.assign(propre, { portees: l, heures: h, motif: m }); }
    // Audit de décembre : la raison ou le motif d'une décision se contrôle dès qu'on la propose. L'acte de la dernière voix, qui l'exécute, ne porte
    // plus ce texte, il ne peut donc plus le contrôler ; et un texte refusé là bloquait une décision que tout le Conseil avait approuvée.
    if (action === 'leverFrein') propre.motif = frein.texteMotif(propre.motif);
    if (action === 'suspendreEchange') propre.raison = echange.texteRaison(propre.raison);
    if (action === 'trancherRetrait' && propre.raison != null) propre.raison = retraits.texteRaison(propre.raison);
    return propre;
  };

  // ——— Les relations ———
  const listeCourte = (v) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => facultatif(x, REGLES_RELATIONS.champ)).filter(Boolean))].slice(0, REGLES_RELATIONS.liste);
  const profilDe = (id) => {
    const c = citoyen(id);
    if (!c) return null;
    const p = un('SELECT * FROM profils WHERE citoyen = ?', id);
    return { ...citoyenPublic(c), bio: resoudre(p?.bio || ''), competences: JSON.parse(p?.competences || '[]'), cherche: JSON.parse(p?.cherche || '[]'), langues: JSON.parse(p?.langues || '[]'),
      // Règles 13 (D83) : le nombre de ses amis ne regarde que lui.
      ...(regles() >= REGLES_AUDIT5 ? {} : { liens: un("SELECT COUNT(*) AS n FROM liens WHERE (de = ? OR vers = ?) AND etat = 'accepte'", id, id).n }),
      offres: tous("SELECT id, titre, prix FROM offres WHERE vendeur = ? AND etat = 'ouverte' ORDER BY id DESC", id), ...reputation(id), charges: tous('SELECT i.nom FROM mandats m JOIN institutions i ON i.id = m.institution WHERE m.citoyen = ? AND (m.fin IS NULL OR m.fin > ?)', id, horloge()).map((x) => x.nom) };
  };
  // Le lien entre deux citoyens, dans un sens ou dans l'autre.
  const lienEntre = (a, b) => un('SELECT * FROM liens WHERE (de = ? AND vers = ?) OR (de = ? AND vers = ?)', a, b, b, a);
  const lies = (a, b) => lienEntre(a, b)?.etat === 'accepte';

  // ——— Le marché : les crédits d'une commande sont mis de côté (« séquestre ») jusqu'à la livraison validée ———
  const offre = (id) => { const o = un('SELECT * FROM offres WHERE id = ?', Number(id)); if (!o) throw erreur('Offre introuvable.', 404); return o; };
  const commande = (id) => { const c = un('SELECT * FROM commandes WHERE id = ?', Number(id)); if (!c) throw erreur('Commande introuvable.', 404); return c; };
  const reputation = (vendeur) => { const r = un("SELECT COUNT(*) AS ventes, AVG(note) AS note FROM commandes WHERE vendeur = ? AND etat = 'validee'", vendeur); return { ventes: r.ventes, note: r.note == null ? null : Math.round(r.note * 10) / 10 }; };
  const offrePublique = (o) => ({ id: o.id, vendeur: o.vendeur, nomVendeur: nomTitulaire(o.vendeur), titre: o.titre, description: resoudre(o.description), prix: o.prix, etat: o.etat, le: o.le, ...reputation(o.vendeur) });
  const commandeResume = (c) => ({ id: c.id, offre: c.offre, titre: c.titre, vendeur: c.vendeur, nomVendeur: nomTitulaire(c.vendeur), client: c.client, nomClient: nomTitulaire(c.client), ...languesDe(c.client), prix: c.prix, etat: c.etat, note: c.note, le: c.le, maj: c.maj });
  const changer = (c, etat, plus = {}) => { const champs = { etat, maj: horloge(), ...plus }; faire(`UPDATE commandes SET ${Object.keys(champs).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...Object.values(champs), c.id); };
  // Après la genèse, une commande est en pièces : son prix est sous le séquestre « commande:N », et le vendeur reçoit le
  // prix entier (la part commune a été payée par le client à la commande).
  const rembourser = (c, motif) => (monnaie.pieceNee() ? monnaie.rembourserClient(c, motif) : inscrire('sequestre', c.client, c.prix, `Commande ${c.id} : ${motif}`));
  const payerVendeur = (c) => {
    if (monnaie.pieceNee()) return monnaie.payerVendeur(c);
    const taxe = Math.floor(c.prix * REGLES_PAYS.taxePourcent / 100);
    inscrire('sequestre', c.vendeur, c.prix - taxe, `Commande ${c.id} : « ${c.titre} » livrée`);
    if (taxe) inscrire('sequestre', 'tresor', taxe, `Part commune (${REGLES_PAYS.taxePourcent} %) de la commande ${c.id}`);
  };

  // ——— La gouvernance ———
  // S6 : en règles 2, chaque requête qui sert à décider a un ordre fixe sur une clé unique. En règles 1, la requête
  // d'avant, inchangée : c'est elle qui a produit le journal ancien.
  const institution = (ref) => un(`SELECT * FROM institutions WHERE id = ? OR nom = ?${v2() ? ' ORDER BY id LIMIT 1' : ''}`, Number(ref) || -1, String(ref ?? ''));
  // Tenir une charge : un mandat en cours (non expiré) d'un de ses citoyens. Rend ce citoyen, ou null.
  const enCharge = (inst, nom) => {
    const vivant = un(`SELECT m.citoyen FROM mandats m JOIN institutions i ON i.id = m.institution JOIN citoyens c ON c.id = m.citoyen WHERE i.nom = ? AND c.installation = ? AND (m.fin IS NULL OR m.fin > ?)${v2() ? ' ORDER BY m.le, m.citoyen LIMIT 1' : ''}`, nom, inst, horloge())?.citoyen || null;
    if (vivant || nom !== 'Conseil de garde' || !conseilTenu()) return vivant;
    return titulaires(institution(nom).id).find((id) => citoyen(id)?.installation === inst) || null;
  };
  // Huitième audit (règles 13) : après la renonciation du fondateur, tant que moins de trois installations ont un mandat en cours au Conseil
  // de garde (il en faut trois pour décider), ses derniers élus restent en fonction, avec leurs pouvoirs. Avant, les mandats finis, le pays
  // n'avait plus aucune garde. À trois successeurs, les anciens partent. Les autres charges, non.
  // Contre-audit : de même quand le fondateur est absent (fondateurAbsent) sans avoir renoncé. Et ce Conseil sans mandat ne décide plus que ce qui
  // ne peut pas attendre ses successeurs (ACTIONS_CONSEIL_TENU) : il excluait chaque candidat, et restait en place aussi longtemps qu'il voulait.
  const conseilTenu = () => regles() >= REGLES_AUDIT5 && sansFondateur()
    && un("SELECT COUNT(DISTINCT c.installation) AS n FROM mandats m JOIN institutions i ON i.id = m.institution JOIN citoyens c ON c.id = m.citoyen WHERE i.nom = 'Conseil de garde' AND (m.fin IS NULL OR m.fin > ?)", horloge()).n < REGLES_GARDE.seuilMin;
  // Tant que le fondateur n'a pas renoncé, les mandats finis du Conseil restent inscrits 60 jours de plus : il faut ce temps pour savoir qu'il est
  // absent, et ses derniers élus reprennent alors leur place. Un mandat fini, par lui-même, ne donne rien.
  const gardeSesAnciens = () => regles() >= REGLES_AUDIT5 && (!fondationTerminee() || conseilTenu());
  const membreDe = (nom, inst) => Boolean(enCharge(inst, nom));
  // Finitions (règles 13) : l'Accueil qui fait entrer hors du quota des familles. Un siège de l'Accueil pourvu par un vote ne le fait
  // pas pendant ses 90 premiers jours (accueil_votes, pour le mandat en cours) : il parraine alors comme un citoyen ordinaire, dans le
  // quota de la famille de son titulaire, et ceux qu'il fait entrer rejoignent cette famille. Ces 90 jours laissent aux citoyens le
  // temps de retirer la charge par un vote (article 11). Avant, une ferme d'identités qui votait seule l'un des siens à l'Accueil (le
  // quorum de la terre, D46) faisait entrer vingt identités par mois hors du quota. Avant les règles 13 : tout siège de l'Accueil.
  const accueilLibre = (inst) => (regles() < REGLES_AUDIT5 ? enCharge(inst, 'Accueil')
    : un(`SELECT m.citoyen FROM mandats m JOIN institutions i ON i.id = m.institution JOIN citoyens c ON c.id = m.citoyen LEFT JOIN accueil_votes v ON v.citoyen = m.citoyen AND v.mandat = m.le
        WHERE i.nom = 'Accueil' AND c.installation = ? AND (m.fin IS NULL OR m.fin > ?) AND (v.citoyen IS NULL OR v.depuis <= ?) ORDER BY m.le, m.citoyen LIMIT 1`,
    inst, horloge(), horloge() - LIMITES_AUDIT5.accueilVoteJours * JOUR)?.citoyen || null);
  // Finitions, reprise : le jour où le premier siège de l'Accueil de cette installation pourvu par un vote sort de ses 90 premiers jours
  // (null si elle n'en tient aucun). Appelé quand accueilLibre ne trouve pas de siège libre : les refus de parrainer le disent, au
  // lieu de dire que « l'Accueil » n'a pas ces limites. Une lecture.
  const accueilVoteJusqua = (inst) => {
    if (regles() < REGLES_AUDIT5) return null;
    const v = un(`SELECT MIN(v.depuis) AS d FROM mandats m JOIN institutions i ON i.id = m.institution JOIN citoyens c ON c.id = m.citoyen JOIN accueil_votes v ON v.citoyen = m.citoyen AND v.mandat = m.le
      WHERE i.nom = 'Accueil' AND c.installation = ? AND (m.fin IS NULL OR m.fin > ?)`, inst, horloge());
    return v?.d != null ? v.d + LIMITES_AUDIT5.accueilVoteJours * JOUR : null;
  };
  const charge = (inst, nom) => { const c = enCharge(inst, nom); if (!c && !GARDIENS.has(inst)) throw erreur(`Réservé à : ${nom}.`, 403); return c || 'gardien'; };

  // ——— Qui juge une affaire (huitième audit, règles 13) ———
  // Une seule réponse, lue par l'acte (rendreAvis), par les listes (mediations, le tableau du guichet) et par le ménage.
  // Les parties d'une commande passée avec une entreprise, le jour de la commande et celui de la contestation. Pour un citoyen, son numéro
  // les dit déjà. Avant, un médiateur quittait l'entreprise qui avait vendu, jugeait la vente, puis y revenait.
  const noterParties = (id, ...titulaires) => {
    if (regles() < REGLES_AUDIT5 || !titulaires.some((t) => /^entreprise:\d+$/.test(t))) return;
    const avant = JSON.parse(un('SELECT installations FROM commandes_parties WHERE commande = ?', id)?.installations ?? '[]');
    faire('INSERT INTO commandes_parties (commande, installations) VALUES (?, ?) ON CONFLICT(commande) DO UPDATE SET installations = excluded.installations', id, JSON.stringify([...new Set([...avant, ...titulaires.flatMap(installationsDe)])].sort()));
  };
  // Les installations qui ne jugent pas cette affaire : celles des parties (tout associé d'une entreprise), aujourd'hui comme le jour de la
  // commande, et celles qui ont publié ou pris l'échange. Contre-audit : et celles qui ont quitté l'une de ces entreprises depuis que l'affaire a
  // commencé (entrer après la commande et sortir avant la contestation ne laissait aucune trace).
  const lieesA = (m) => {
    const e = echange.echangeDeMediation(m.id), p = m.commande == null ? null : un('SELECT installations FROM commandes_parties WHERE commande = ?', m.commande);
    const debut = (m.commande == null ? null : un('SELECT le FROM commandes WHERE id = ?', m.commande)?.le) ?? e?.prise_le ?? m.le;
    const parties = [m.par, m.contre, e?.vendeur, e?.acheteur].map((t) => String(t ?? '')).filter((t) => /^entreprise:\d+$/.test(t));
    const partis = parties.flatMap((t) => tous('SELECT installation FROM departs_associes WHERE entreprise = ? AND le >= ? ORDER BY installation', Number(t.slice(11)), debut).map((x) => x.installation));
    return new Set([...partis, ...[m.par, m.contre].flatMap((t) => installationsDe(String(t ?? ''))), ...(e ? [e.inst_vendeur, e.inst_acheteur] : []), ...(p ? JSON.parse(p.installations) : [])]);
  };
  // § M4 : au-delà du seuil de médiation, 3 médiateurs de 3 installations. Une décision prise à trois le reste, même si un vote change le seuil.
  const aTrois = (m) => {
    if (m.etat === 'decidee') return true;
    const prix = m.commande != null ? commande(m.commande).prix : echange.echangeDeMediation(m.id)?.grains;
    return prix != null && monnaie.pieceNee() && monnaie.G(prix) > monnaie.param('seuilMediation');
  };
  // Les installations en charge de la Médiation, sans lien avec cette affaire ; et si elles sont assez pour la trancher (sans celles qui sont
  // suspendues : elles gardent leur charge, mais n'agissent pas).
  const mediateursLibres = (m) => { const i = institution('Médiation'), liees = lieesA(m); return new Set((i ? titulaires(i.id) : []).map((id) => citoyen(id)?.installation).filter((x) => x && !liees.has(x))); };
  const mediationPeut = (m) => [...mediateursLibres(m)].filter((x) => !suspension(x)).length >= (aTrois(m) ? LIMITES_PIECE.mediateursGrosses : 1);
  const revue = (m) => Boolean(un('SELECT 1 AS x FROM mediations_revues WHERE mediation = ?', m.id));
  // Une affaire décidée se rouvre : la Médiation retrouve 30 jours entiers pour une commande (un échange qui a passé son délai va au Conseil).
  const rouvrir = (m) => { faire("UPDATE mediations SET etat = 'ouverte', decision = NULL WHERE id = ?", m.id); if (m.commande != null) changer(commande(m.commande), 'litige'); };
  // Qui, de cette installation, rend un avis sur cette affaire aujourd'hui : « mediateur » ; « gardien », quand la Médiation ne peut pas
  // trancher une commande contestée (comme D93 pour un échange que le Conseil ne peut pas trancher) ; ou null. Avant, tant que personne ne
  // siégeait à la Médiation (trois mois au moins), toute commande contestée était rendue au client à 30 jours, livraison faite ou non.
  const jugeDe = (inst, m) => {
    const mediateur = Boolean(inst) && membreDe('Médiation', inst), gardien = Boolean(inst) && fondateurs().includes(inst);
    if ((!mediateur && !gardien) || !['ouverte', 'decidee'].includes(m.etat)) return null;
    if (regles() < REGLES_AUDIT5) return mediateur && m.etat === 'ouverte' ? 'mediateur' : null;
    if (lieesA(m).has(inst) || echange.echangeDeMediation(m.id)?.conseil_le != null) return null;
    if (m.etat === 'decidee') return mediateur && !revue(m) ? 'mediateur' : null;
    if (gardien && m.commande != null && !mediationPeut(m)) return 'gardien';
    return mediateur ? 'mediateur' : null;
  };
  // Les installations d'accord avec une décision. En règles 13, seules comptent celles qui jugeraient encore cette affaire : l'avis d'un
  // médiateur exclu, révoqué, ou devenu associé d'une partie ne pèse plus.
  const accordsPour = (m, decision) => {
    const l = tous('SELECT DISTINCT installation FROM avis_commandes WHERE mediation = ? AND decision = ?', m.id, decision).map((x) => x.installation);
    if (regles() < REGLES_AUDIT5) return l.length;
    const libres = mediateursLibres(m);
    return l.filter((i) => libres.has(i)).length;
  };
  // Un avis sur une affaire à trois (commande ou échange). À trois installations d'accord, la Médiation a décidé ; sa décision agit 72 heures
  // plus tard (le ménage). En règles 13, ces 72 heures sont un vrai appel : un médiateur y rend un avis contraire (le sien changé, ou un
  // premier). Si l'autre sens a ses trois voix, la décision bascule ; si elle n'a plus les siennes, l'affaire se rouvre. Une fois par affaire :
  // la décision suivante est définitive. Rend l'issue : « avis », « decidee », « definitive » ou « rouverte », et les accords pour ce sens.
  const avisATrois = (inst, c, m, { avis, decision }) => {
    const n = LIMITES_PIECE.mediateursGrosses, appel = m.etat === 'decidee';
    if (appel && revue(m)) throw erreur('Cette décision a déjà changé une fois : elle est définitive.', 409);
    if (appel && m.decision === decision) throw erreur('C’est déjà la décision de la Médiation : pendant les 72 heures d’appel, seul un avis contraire la change.', 409);
    faire('INSERT INTO avis_commandes (mediation, citoyen, installation, decision, le) VALUES (?, ?, ?, ?, ?) ON CONFLICT(mediation, citoyen) DO UPDATE SET decision = excluded.decision, le = excluded.le', m.id, c.id, inst, decision, horloge());
    const accords = accordsPour(m, decision), decidee = accords >= n, tombe = appel && !decidee && accordsPour(m, m.decision) < n;
    if (appel && (decidee || tombe)) faire('INSERT INTO mediations_revues (mediation, le) VALUES (?, ?)', m.id, horloge());
    if (decidee) faire("UPDATE mediations SET avis = ?, mediateur = ?, decision = ?, etat = 'decidee' WHERE id = ?", avis, c.id, decision, m.id);
    else if (tombe || !appel) faire('UPDATE mediations SET avis = ?, mediateur = ? WHERE id = ?', avis, c.id, m.id);
    if (tombe) rouvrir(m);
    return { accords, issue: decidee ? (revue(m) ? 'definitive' : 'decidee') : tombe ? 'rouverte' : 'avis', etat: decidee || (appel && !tombe) ? 'decidee' : 'ouverte' };
  };
  // Au moment d'exécuter (règles 13), les accords se recomptent : sous trois, la décision tombe et l'affaire se rouvre. Rend celles qui
  // s'exécutent.
  const encoreDecidees = (liste, element) => liste.filter((m) => {
    if (regles() < REGLES_AUDIT5 || accordsPour(m, m.decision) >= LIMITES_PIECE.mediateursGrosses) return true;
    element(`« médiation ${m.id} »`, () => {
      rouvrir(m);
      archiver('mediation', `Les médiateurs qui ont décidé l’affaire ${m.id} ne sont plus trois en charge, sans lien avec elle : la décision tombe, et l’affaire se rouvre.`, m.id);
    });
    return false;
  });
  // Huitième audit : une liste qui montre d'abord ce qui attend quelqu'un, puis le reste, par pages. Avant, les plus récentes seulement : cent
  // commandes d'un grain, ou deux cents affaires vides, cachaient une vraie commande à son vendeur, et un vrai litige à ses juges.
  // apres : la « suite » rendue avec la page d'avant (combien de lignes passer).
  const enPages = ({ apres = 0, limite = null } = {}, defaut, [attend, ...pa], [reste, ...pr]) => {
    const n = limiteDe(limite, defaut), d = Number.isSafeInteger(Number(apres)) && Number(apres) > 0 ? Number(apres) : 0;
    const l = tous(`${attend} LIMIT ? OFFSET ?`, ...pa, n + 1, d);
    if (l.length <= n) l.push(...tous(`${reste} LIMIT ? OFFSET ?`, ...pr, n + 1 - l.length, Math.max(0, d - un(`SELECT COUNT(*) AS n FROM (${attend})`, ...pa).n)));
    return { lignes: l.slice(0, n), suite: l.length > n ? d + n : null };
  };
  const mandatsEnCours = (iid) => tous(`SELECT citoyen FROM mandats WHERE institution = ? AND (fin IS NULL OR fin > ?) ORDER BY le${v2() ? ', citoyen' : ''}`, iid, horloge()).map((m) => m.citoyen);
  // Le Conseil de garde tenu en fonction (conseilTenu) : les mandats en cours, puis les derniers finis, cinq sièges en tout.
  const titulaires = (iid) => (iid === institution('Conseil de garde')?.id && conseilTenu()
    ? tous('SELECT citoyen FROM mandats WHERE institution = ? ORDER BY fin DESC, le, citoyen LIMIT ?', iid, REGLES_GARDE.sieges).map((m) => m.citoyen) : mandatsEnCours(iid));
  // Donner un mandat de 90 jours. Un siège unique change de mains ; une institution pleine refuse.
  // Sixième audit : en règles 13, le Conseil technique et la Médiation ont un plafond de sièges (LIMITES_AUDIT5.sieges) ;
  // avant, quatre installations s'y nommaient l'une l'autre et prenaient la majorité.
  const lireSieges = (table, nom) => (Object.hasOwn(table, nom) ? table[nom] : undefined);   // le nom d'une institution vient d'un vote
  const siegesDe = (nom) => lireSieges(REGLES_CHARGES.sieges, nom) ?? (regles() >= REGLES_AUDIT5 ? lireSieges(LIMITES_AUDIT5.sieges, nom) : undefined);
  const mandater = (i, cid) => {
    // Huitième audit (règles 13) : une installation exclue ne reçoit aucune charge. Avant, une nomination votée ou décidée après l'exclusion lui
    // donnait quand même le siège : elle écartait le titulaire d'un siège unique, et deux exclus au Conseil de garde rendaient le frein impossible.
    if (regles() >= REGLES_AUDIT5 && exclue(citoyen(cid)?.installation)) throw erreur('Cette installation est exclue : elle ne reçoit aucune charge.', 409);
    // D121 : une charge demande un garant, comme un vote.
    if (v13() && !garantie(citoyen(cid)?.installation)) throw erreur('Ce citoyen n’a pas encore de garant : il ne peut pas tenir de charge.', 409);
    const sieges = siegesDe(i.nom);
    // Un membre tenu en fonction ne bloque aucun siège : seuls les mandats en cours se comptent.
    if (i.nom !== 'Conseil de garde' || !gardeSesAnciens()) faire('DELETE FROM mandats WHERE institution = ? AND fin IS NOT NULL AND fin <= ?', i.id, horloge());
    if (sieges === 1) faire('DELETE FROM mandats WHERE institution = ?', i.id);
    else if (sieges && !mandatsEnCours(i.id).includes(cid) && mandatsEnCours(i.id).length >= sieges) throw erreur(`« ${i.nom} » est au complet : ${sieges} sièges.`, 409);
    faire('INSERT INTO mandats (institution, citoyen, le, fin) VALUES (?, ?, ?, ?) ON CONFLICT(institution, citoyen) DO UPDATE SET le = excluded.le, fin = excluded.fin', i.id, cid, horloge(), horloge() + REGLES_CHARGES.mandatJours * JOUR);
  };
  const suspension = (inst) => { const x = un('SELECT * FROM suspensions WHERE installation = ?', inst); return x && x.jusqua > horloge() ? x : null; };
  // § T1 (règles 7) : un lieu et une entreprise par citoyen ; trois créations par installation par 30 jours.
  const plafondCreation = (inst, c, genre) => {
    if (regles() < REGLES_TERRE) return;
    if (genre === 'lieu' && un('SELECT 1 AS x FROM lieux l JOIN salons s ON s.id = l.salon WHERE l.fondateur = ? AND s.ferme = 0', c.id)) throw erreur('Un lieu par citoyen : ce citoyen en a déjà fondé un.', 409);
    if (genre === 'entreprise' && un('SELECT 1 AS x FROM entreprises WHERE fondateur = ?', c.id)) throw erreur('Une entreprise par citoyen : ce citoyen en a déjà fondé une.', 409);
    const depuis = horloge() - LIMITES_TERRE.creationsFenetreMs;
    const n = un('SELECT COUNT(*) AS n FROM lieux WHERE le > ? AND fondateur IN (SELECT id FROM citoyens WHERE installation = ?)', depuis, inst).n + un('SELECT COUNT(*) AS n FROM entreprises WHERE le > ? AND fondateur IN (SELECT id FROM citoyens WHERE installation = ?)', depuis, inst).n;
    if (n >= LIMITES_TERRE.creationsParInstallation) throw erreur(`${LIMITES_TERRE.creationsParInstallation} lieux ou entreprises par installation et par 30 jours au plus.`, 429);
  };
  const lireDonnees = (type, d = {}) => {
    switch (type) {
      case 'libre': return {};
      case 'amendement': {
        const numero = Number(d.article);
        if (!Number.isInteger(numero) || numero < 1 || numero > 200) throw erreur('Amendement : le numéro d’article (existant, ou nouveau).');
        const fr = { article: numero, titre: citable(texte(d.titre, 120, 'Titre de l’article'), 'Titre de l’article'), texte: texte(d.texte, REGLES_PAYS.texteLong, 'Texte de l’article') };
        // D29 : sur une constitution bilingue, un amendement porte l'article dans les deux langues (titreEn, texteEn).
        if (!languesConstitution()) return fr;
        if (d.titreEn == null || d.texteEn == null || d.titreEn === '' || d.texteEn === '') throw erreur('Amendement : la constitution est en français et en anglais ; donnez aussi titreEn et texteEn (le texte anglais de l’article).');
        return { ...fr, titreEn: citable(texte(d.titreEn, 120, 'Titre anglais de l’article'), 'Titre anglais de l’article'), texteEn: texte(d.texteEn, REGLES_PAYS.texteLong, 'Texte anglais de l’article') };
      }
      case 'depense': {
        const vers = String(d.vers ?? '');
        if (!titulaireExiste(vers) || vers === 'tresor') throw erreur('Dépense : destinataire introuvable.', 404);
        if (monnaie.pieceNee() && monnaie.n9()) {
          // Règles 9 : le montant en BigInt, gardé en chaîne dans les données du vote.
          const g = lireMontant(d.montant, 'Dépense', { min: 1n, max: OFFRE_PIECE_GRANDE });
          if (g > monnaie.resteEpoque()) throw erreur(`Dépense refusée : elle dépasse ce qui peut encore sortir du Trésor cette époque (${texteGrains(monnaie.resteEpoque())} pièces).`, 409);
          if (regles() >= REGLES_AUDIT5) monnaie.controlerPart(g);
          return { vers, montant: g.toString(), motif: texte(d.motif, 300, 'Motif de la dépense') };
        }
        if (monnaie.pieceNee()) {
          // En pièces (grains) ; refusée dès la proposition si elle dépasse ce qui reste à sortir du Trésor cette époque.
          const g = Number(d.montant);
          if (!Number.isSafeInteger(g) || g < 1 || g > OFFRE_PIECE) throw erreur('Dépense : un montant entier en grains (1 pièce = 1 000 000 grains).');
          if (g > monnaie.resteEpoque()) throw erreur(`Dépense refusée : elle dépasse ce qui peut encore sortir du Trésor cette époque (${texteGrains(monnaie.resteEpoque())} pièces).`, 409);
          return { vers, montant: g, motif: texte(d.motif, 300, 'Motif de la dépense') };
        }
        return { vers, montant: montantValide(d.montant), motif: texte(d.motif, 300, 'Motif de la dépense') };
      }
      case 'piece': return monnaie.donneesPiece(d);
      case 'election': return reseauPays.donneesElection(d);
      case 'quartier': return terre.donneesQuartier(d);
      case 'foncier': return terre.donneesFoncier(d);
      case 'travaux': return travaux.donnees(d);
      case 'amelioration': return ameliorations.donnees(d);
      case 'echange': return echange.donnees(d);
      // Règles 11 : lever ou prolonger le frein (src/frein.js) ; révoquer un témoin élu (src/reseau.js).
      case 'frein': return frein.donnees(d);
      case 'temoin': return reseauPays.donneesRevocation(d);
      case 'parametre': return monnaie.donneesParametre(d);
      case 'institution': {
        // Huitième audit (règles 13) : un vote dissout aussi une institution, sauf celles de la fondation. Son nom et son terrain se libèrent.
        if (regles() >= REGLES_AUDIT5 && !['creer', 'dissoudre'].includes(d.action ?? 'creer')) throw erreur('institution : action « creer » ou « dissoudre ».');
        if (regles() >= REGLES_AUDIT5 && d.action === 'dissoudre') {
          const i = un('SELECT * FROM institutions WHERE nom = ?', String(d.nom ?? ''));
          if (!i) throw erreur('Institution introuvable.', 404);
          if (fondatrice(i)) throw erreur('Une institution de la fondation ne se dissout pas.', 403);
          return { action: 'dissoudre', institution: i.id, nom: i.nom };
        }
        const nom = citable(texte(d.nom, 80, 'Nom de l’institution'), 'Nom de l’institution');
        if (v2()) nomLibre(nom, 'Nom de l’institution', { genre: 'institution' });
        // Une institution se désigne par son numéro ou par son nom : « 19 » prenait les nominations destinées à l'institution n° 19.
        if (regles() >= REGLES_AUDIT5 && !Number.isNaN(Number(nom))) throw erreur('Le nom d’une institution ne se lit pas comme un nombre : ajoutez-lui un mot.');
        return { nom, mission: texte(d.mission, 400, 'Mission') };
      }
      case 'regles': {
        const version = Number(d.version);
        if (!REGLES_CONNUES.includes(version)) throw erreur(`Version de règles inconnue de ce Relais : ${REGLES_CONNUES.join(', ')}.`);
        if (version <= regles()) throw erreur(`Les règles ${version} sont déjà en vigueur.`, 409);
        // Règles 9 sur un réseau d'essai : seulement une fois sa pièce née (un réseau neuf naît directement en règles 9).
        if (version >= REGLES_DURABLE && !monnaie.pieceNee()) throw erreur('Les règles 9 (la pièce durable) demandent une pièce déjà née : votez d’abord sa genèse.', 409);
        const empreinteCode = String(d.empreinteCode ?? '');
        if (!/^[A-Za-z0-9_-]{16,128}$/.test(empreinteCode)) throw erreur('Règles : l’empreinte du code (16 à 128 caractères base64url ou hexadécimaux) est obligatoire.');
        return { version, empreinteCode };
      }
      case 'nomination': {
        const i = institution(d.institution);
        if (!i) throw erreur('Institution introuvable.', 404);
        if (i.nom === 'Assemblée') throw erreur('Tous les citoyens sont déjà à l’Assemblée.', 409);
        if (!citoyen(d.citoyen)) throw erreur('Citoyen introuvable.', 404);
        if (v13() && !garantie(citoyen(d.citoyen).installation)) throw erreur('Ce citoyen n’a pas encore de garant : il ne peut pas tenir de charge.', 409);
        if (urbanisteInterdit(i, d.citoyen)) throw erreur('L’Urbaniste ne vient jamais de l’installation d’un fondateur.', 403);
        return { institution: i.id, citoyen: String(d.citoyen) };
      }
      case 'revocation': {
        const i = institution(d.institution);
        if (!i || !un('SELECT 1 AS x FROM mandats WHERE institution = ? AND citoyen = ?', i.id, String(d.citoyen ?? ''))) throw erreur('Ce citoyen ne tient pas cette charge.', 404);
        return { institution: i.id, citoyen: String(d.citoyen) };
      }
      default: throw erreur(`Type de proposition : ${TYPES_PROPOSITION.join(', ')}.`);
    }
  };
  const fondatrice = (i) => INSTITUTIONS_INITIALES.some(([nom]) => nom === i.nom);
  const BESOIN_GARDIEN = new Set(['amendement', 'depense', 'regles', 'piece', 'parametre', 'amelioration']);
  // Règles 7 : le quorum des votes de la terre (max(3, 10 % des installations actives)), compté à l'ouverture ; la loi
  // foncière se vote aux deux tiers, sans la garde.
  const TYPES_TERRE = new Set(['quartier', 'foncier', 'travaux']);
  // § M8 (règles 4) : les votes monétaires, et les élections du Gouverneur, du Conseil de garde, de la Médiation et de
  // l'Institution économique, suivent les mêmes verrous : citoyens d'au moins 90 jours, quorum max(10, 10 % des
  // installations éligibles) compté à l'ouverture, deux tiers, puis la garde.
  const INSTITUTIONS_ELUES = ['Gouverneur', 'Conseil de garde', 'Médiation', 'Institution économique'];
  // Règles 10 : l'échange sous séquestre suit les mêmes verrous (citoyens de 90 jours ; en règles 13, depuis la moitié de l'âge du
  // pays, 90 jours au moins et 360 au plus, D56), avec son propre quorum et sa majorité.
  const voteRenforce = (type, d) => monnaie.estMonetaire(type) || (v4() && ['nomination', 'revocation'].includes(type) && INSTITUTIONS_ELUES.includes(institution(d?.institution)?.nom)) || type === 'echange' || d?.renforce === true;
  // Sixième audit (D46) : les charges qui ont un pouvoir (suspendre, parrainer, dépenser, relire les jalons, dessiner la
  // terre) se pourvoient et se révoquent par l'Assemblée avec les verrous des élections (citoyens de 90 jours, puis la moitié de l'âge du pays en règles 13 ; quorum
  // compté à l'ouverture : 3 installations, ou 10 % des actives ; deux tiers), sans la garde. Avant, trois installations de 15 jours prenaient l'Administration, le
  // Trésorier et l'Accueil à la majorité simple, puis suspendaient le Gouverneur. Le drapeau est gardé dans les données du
  // vote à l'ouverture : il ne bascule pas si les règles changent pendant le vote.
  const CHARGES_A_POUVOIR = ['Administration', 'Accueil', 'Trésorier', 'Archiviste', 'Conseil technique', 'Urbaniste'];
  const appliquer = (p) => {
    const d = JSON.parse(p.donnees);
    if (p.type === 'amendement') {
      if (regles() >= REGLES_AUDIT5 && Object.hasOwn(d, 'versionArticle') && (un('SELECT version FROM articles WHERE numero = ?', d.article)?.version ?? null) !== d.versionArticle) throw erreur(`L’article ${d.article} a changé depuis l’ouverture de ce vote : cet amendement ne le remplace pas. Proposez-en un nouveau sur le texte en vigueur.`, 409);
      // Audit de décembre : un texte retiré pendant son vote ne devient pas un article (il ne se lirait plus).
      if ([d.texte, d.texteEn].some((t) => estReference(t) && un('SELECT retire FROM contenus WHERE empreinte = ?', t.slice(2))?.retire)) throw erreur('Le texte de cet amendement a été retiré pendant le vote : il ne s’applique pas. Proposez-en un autre.', 409);
      faire('INSERT INTO articles (numero, titre, texte, le) VALUES (?, ?, ?, ?) ON CONFLICT(numero) DO UPDATE SET titre = excluded.titre, texte = excluded.texte, version = version + 1, le = excluded.le', d.article, d.titre, d.texte, horloge());
      // D29 : le texte anglais, voté avec le français (une proposition d'avant la constitution bilingue n'en a pas).
      if (languesConstitution()) {
        if (typeof d.titreEn !== 'string' || typeof d.texteEn !== 'string') throw erreur('Amendement sans texte anglais : la constitution est bilingue.', 409);
        faire('INSERT INTO articles_en (numero, titre, texte, le) VALUES (?, ?, ?, ?) ON CONFLICT(numero) DO UPDATE SET titre = excluded.titre, texte = excluded.texte, le = excluded.le', d.article, d.titreEn, d.texteEn, horloge());
      }
      archiver('amendement', `Article ${d.article} « ${d.titre} » amendé (proposition ${p.id}).`, p.id);
    } else if (p.type === 'depense' && monnaie.pieceNee()) {
      const etalee = monnaie.verserDepense(p.id, d.vers, d.montant);
      archiver('depense', etalee ? `Le Trésor verse ${texteGrains(d.montant)} pièces à ${nomTitulaire(d.vers)}, en douze fois, une tous les 30 jours : ${d.motif} (proposition ${p.id}).`
        : `Le Trésor verse ${texteGrains(d.montant)} pièces à ${nomTitulaire(d.vers)} : ${d.motif} (proposition ${p.id}).`, p.id);
    } else if (p.type === 'piece') monnaie.prevoirGenese(p, d);
    else if (p.type === 'parametre') monnaie.appliquerParametre(p, d);
    else if (p.type === 'depense') {
      if (solde('tresor') < d.montant) throw erreur(`Le Trésor n’a que ${solde('tresor')} ${REGLES_PAYS.monnaie}s.`, 409);
      virement('tresor', d.vers, d.montant, `Dépense votée (proposition ${p.id}) : ${d.motif}`);
      archiver('depense', `Le Trésor verse ${d.montant} ${REGLES_PAYS.monnaie}s à ${d.vers} : ${d.motif}.`, p.id);
    } else if (p.type === 'institution' && d.action === 'dissoudre') {
      const i = un('SELECT * FROM institutions WHERE id = ? AND nom = ?', Number(d.institution), d.nom);
      if (!i || fondatrice(i)) throw erreur('Cette institution n’existe plus.', 409);
      faire('DELETE FROM mandats WHERE institution = ?', i.id);
      faire('DELETE FROM institutions WHERE id = ?', i.id);
      archiver('institution', `L’institution « ${i.nom} » est dissoute par un vote : ses mandats prennent fin, et son nom redevient libre.`, p.id);
    } else if (p.type === 'institution') {
      if (institution(d.nom)) throw erreur('Cette institution existe déjà.', 409);
      if (v2()) nomLibre(d.nom, 'Nom de l’institution', { genre: 'institution' });
      faire('INSERT INTO institutions (nom, mission, le) VALUES (?, ?, ?)', d.nom, d.mission, horloge());
      archiver('institution', `Naissance de l’institution « ${d.nom} ».`, p.id);
    } else if (p.type === 'quartier') terre.appliquerPlan(p, d);
    else if (p.type === 'foncier') terre.appliquerLoi(p, d);
    else if (p.type === 'travaux') travaux.appliquer(p, d);
    else if (p.type === 'amelioration') ameliorations.appliquer(p, d);
    else if (p.type === 'echange') echange.appliquerVote(p, d);
    else if (p.type === 'frein') frein.appliquerVote(p, d);
    else if (p.type === 'temoin') reseauPays.appliquerRevocation(p, d);
    else if (regles() >= REGLES_AUDIT5 && ['nomination', 'revocation'].includes(p.type) && !institution(d.institution)) throw erreur('Cette institution n’existe plus.', 409);
    else if (p.type === 'nomination') {
      if (urbanisteInterdit(institution(d.institution), d.citoyen)) throw erreur('L’Urbaniste ne vient jamais de l’installation d’un fondateur.', 403);
      // Finitions (règles 13) : un siège de l'Accueil pourvu par ce vote compte ses 90 premiers jours depuis aujourd'hui. Un siège déjà
      // tenu sans interruption garde son compte : celui d'un vote précédent, ou aucun (un siège donné par le Gouverneur ou la garde, ou
      // tenu depuis plus de 90 jours).
      const accueilVote = regles() >= REGLES_AUDIT5 && institution(d.institution)?.nom === 'Accueil';
      const tenu = accueilVote ? un('SELECT m.le FROM mandats m WHERE m.institution = ? AND m.citoyen = ? AND (m.fin IS NULL OR m.fin > ?)', institution(d.institution).id, d.citoyen, horloge()) : null;
      const depuis = !accueilVote ? null : tenu ? (un('SELECT depuis FROM accueil_votes WHERE citoyen = ? AND mandat = ?', d.citoyen, tenu.le)?.depuis ?? null) : horloge();
      mandater(institution(d.institution), d.citoyen);
      if (accueilVote && depuis == null) faire('DELETE FROM accueil_votes WHERE citoyen = ?', d.citoyen);
      else if (accueilVote) faire('INSERT INTO accueil_votes (citoyen, depuis, mandat) VALUES (?, ?, ?) ON CONFLICT(citoyen) DO UPDATE SET depuis = excluded.depuis, mandat = excluded.mandat', d.citoyen, depuis, horloge());
      archiver('nomination', `${nomCite(d.citoyen) || d.citoyen} est nommé à « ${institution(d.institution).nom} » pour ${REGLES_CHARGES.mandatJours} jours.`, p.id);
    } else if (p.type === 'revocation') {
      faire('DELETE FROM mandats WHERE institution = ? AND citoyen = ?', d.institution, d.citoyen);
      archiver('revocation', `${nomCite(d.citoyen) || d.citoyen} est révoqué de « ${institution(d.institution).nom} » par le vote.`, p.id);
    } else if (p.type === 'regles') {
      // S10 : la version est prévue ; le Relais l'active par un acte « regles », au plus tôt 7 jours après l'adoption.
      const prevues = lireConfig('reglesPrevues') || [];
      if (prevues.some((x) => x.version === d.version) || d.version <= regles()) throw erreur(`Les règles ${d.version} sont déjà prévues ou en vigueur.`, 409);
      const des = p.cloture + LIMITES_SOCLE.delaiReglesMs;
      ecrireConfig('reglesPrevues', [...prevues, { version: d.version, empreinteCode: d.empreinteCode, proposition: p.id, des }].sort((a, b) => a.version - b.version));
      archiver('regles', `Les règles ${d.version} sont adoptées (proposition ${p.id}) : elles s’activeront au premier ménage après le ${jourUtc(des)} (UTC).`, p.id);
    }
  };
  // S1 : en règles 2, appliquer tourne dans un point de reprise ; s'il échoue (une erreur métier), rien n'en reste, et la
  // proposition passe à l'état « inapplicable », avec sa raison. Une autre erreur (disque, bogue) annule tout l'acte.
  // Huitième audit (règles 13) : une erreur du logiciel ou de ses données (erreurDesDonnees, src/socle.js) ne fait échouer que cette
  // proposition, ou cet élément de l'entretien ; le détail va au journal du serveur. Avant, elle arrêtait chaque ménage, pour toujours.
  const erreurPassee = (e, quoi) => { if (regles() < REGLES_AUDIT5 || !erreurDesDonnees(e)) return false; console.error(`⚠️ Erreur interne sur ${quoi}, notée au journal ; la suite continue :`, e); return true; };
  const appliquerOuNoter = (p) => {
    if (!v2()) { appliquer(p); return { etat: 'appliquee', raison: null }; }
    try { atomique(() => appliquer(p)); return { etat: 'appliquee', raison: null }; } catch (e) { if (!e.statut && !erreurPassee(e, `la proposition ${p.id}`)) throw e; return { etat: 'inapplicable', raison: e.statut ? e.message : RAISON_INTERNE }; }
  };
  const surLeConseil = (p) => ['nomination', 'revocation'].includes(p.type) && institution(JSON.parse(p.donnees).institution)?.nom === 'Conseil de garde';
  const decompte = (pid, part = 0) => {   // part : ce qu'une famille de parrainage pèse au plus, en millièmes de voix (0 : chaque voix compte, en voix entières)
    // Sixième audit : en règles 13, les voix d'une installation exclue (multi-comptes) ne comptent plus, quorum compris.
    // Contre-audit : sans le fondateur, une voix donnée dans un vote sur le Conseil de garde reste comptée si le Conseil exclut son auteur ensuite.
    const p = regles() >= REGLES_AUDIT5 ? un('SELECT type, donnees, ouverture FROM propositions WHERE id = ?', pid) : null, conseil = p && surLeConseil(p), garde = conseil && sansFondateur();
    // De même, le fondateur encore réputé présent, si c'est le Conseil qui a exclu : trois membres effaçaient les voix de ceux qui les remplaçaient.
    const sansExclues = garde ? ' AND installation NOT IN (SELECT i.cle FROM installations i LEFT JOIN exclusions x ON x.installation = i.cle WHERE i.exclue = 1 AND COALESCE(x.le, 0) < ?)'
      : conseil ? ` AND installation NOT IN (SELECT i.cle FROM installations i WHERE i.exclue = 1 AND NOT EXISTS (SELECT 1 FROM decisions_garde d
        WHERE d.action = 'exclure' AND d.etat = 'executee' AND json_extract(d.corps, '$.installation') = i.cle AND json_extract(d.accords, '$[#-1].le') >= ?))`
      : p ? ' AND installation NOT IN (SELECT cle FROM installations WHERE exclue = 1)' : '';
    const v = tous(`SELECT ${part ? "COALESCE((SELECT lignee FROM lignees l WHERE l.installation = votes.installation), votes.installation) AS famille, " : ''}choix, COUNT(*) AS n FROM votes WHERE proposition = ?${sansExclues} GROUP BY ${part ? 'famille, ' : ''}choix`, pid, ...(conseil ? [p.ouverture] : []));
    const n = (c, l = v) => l.filter((x) => x.choix === c).reduce((s, x) => s + x.n, 0);
    if (!part) return { pour: n('pour'), contre: n('contre'), abstention: n('abstention') };
    // Le poids d'une famille se partage entre ses « pour » et ses « contre », à proportion. (Plafonnés chacun de leur côté, deux « contre » dans
    // chaque famille annulaient toutes ses autres voix : huit installations bloquaient toute élection.)
    const total = { pour: 0, contre: 0, familles: 0 };   // familles : celles où les « pour » l'emportent
    for (const f of new Set(v.map((x) => x.famille))) {
      const siennes = v.filter((x) => x.famille === f), pour = n('pour', siennes), contre = n('contre', siennes), exprimees = pour + contre;
      if (!exprimees) continue;
      const poids = Math.min(1000 * exprimees, part), pesePour = Math.floor((poids * pour) / exprimees);
      total.pour += pesePour; total.contre += poids - pesePour; if (pour > contre) total.familles += 1;
    }
    return total;
  };
  // Contre-audit (règles 13) : sans le fondateur, plus personne ne relit un vote sur le Conseil de garde. Une seule famille de parrainage (une
  // personne et ses fausses identités, entrées par la même porte) prenait les cinq sièges pendant que les autres dormaient. Une famille y pèse
  // donc un cinquième du quorum au plus, et il faut au moins quatre familles où les « pour » l'emportent, avec les mêmes majorités que d'habitude.
  // Un pays qui compte trop peu de familles pour atteindre le quorum ainsi (entré par un seul siège de l'Accueil en quelques mois) leur laisse un
  // peu plus de poids, un tiers du quorum au plus ; si ses électeurs ne forment que trois familles, il les faut toutes les trois. De même si les
  // autres familles réunies comptent moins d'un électeur sur dix : une seule installation isolée, sans même voter, empêchait toute élection. À
  // moins de trois, personne n'élit de garde sans le fondateur. Les électeurs : ceux que compte le quorum (en âge de voter sur la garde, un acte depuis 90 jours).
  const famillesElectrices = () => tous(`SELECT COALESCE(l.lignee, e.installation) AS famille, COUNT(*) AS n FROM (SELECT g.installation FROM garants g JOIN installations i ON i.cle = g.installation
    WHERE i.exclue = 0 AND i.dernier_acte IS NOT NULL AND i.dernier_acte >= ? AND g.le <= ?) e LEFT JOIN lignees l ON l.installation = e.installation GROUP BY famille ORDER BY famille`,
  horloge() - monnaie.presenceVoteMs, horloge() - monnaie.ancienneteVoteMs());
  // Tout se compte en millièmes de voix, en entiers. Le poids d'une famille : le plus petit, entre un cinquième et un tiers du quorum, avec lequel
  // toutes les voix des électeurs atteignent le quorum.
  const portee = (familles, part) => familles.reduce((s, x) => s + Math.min(1000 * x.n, part), 0);
  function poidsFamille(familles, quorum) {
    let bas = Math.floor((1000 * quorum) / LIMITES_AUDIT5.famillesGarde.pleines), haut = Math.floor((1000 * quorum) / LIMITES_AUDIT5.famillesGarde.min);
    while (bas < haut) { const m = Math.floor((bas + haut) / 2); if (portee(familles, m) >= 1000 * quorum) haut = m; else bas = m + 1; }
    return bas;
  }
  // Rend null si le vote tient, sinon ce qu'il aurait fallu.
  const manqueFamilles = (p) => {
    const quorum = JSON.parse(p.donnees).quorum ?? REGLES_PAYS.quorum, f = famillesElectrices(), d = decompte(p.id, poidsFamille(f, quorum));
    const { min, ordinaire, reste } = LIMITES_AUDIT5.famillesGarde, n = f.map((x) => x.n).sort((a, b) => b - a), somme = (l) => l.reduce((s, x) => s + x, 0);
    const familles = f.length > min && reste * somme(n.slice(min)) >= somme(n) ? ordinaire : min;
    return 3 * d.pour >= 2000 * quorum && 3 * d.pour >= 2 * (d.pour + d.contre) && d.familles >= familles ? null
      : `sans le fondateur, un vote sur le Conseil de garde demande plusieurs familles de parrainage, et le poids de chacune y est limité : il faut ${Math.ceil((2 * quorum) / 3)} « pour », les deux tiers, et ${familles} familles où les « pour » l’emportent ; ainsi comptés, il y a ${Math.floor(d.pour / 1000)} « pour », ${Math.ceil(d.contre / 1000)} « contre » et ${d.familles} de ces familles`;
  };
  // Avant de renoncer : les électeurs atteignent-ils le quorum quand aucune famille ne pèse plus d'un cinquième ? (Il en faut donc cinq.)
  const gardeEligible = () => { const q = monnaie.quorumMonetaire(); return portee(famillesElectrices(), Math.floor((1000 * q) / LIMITES_AUDIT5.famillesGarde.pleines)) >= 1000 * q; };
  const propositionPublique = (p) => ({ id: p.id, type: p.type, titre: p.titre, texte: resoudre(p.texte), donnees: JSON.parse(p.donnees), par: p.par, ouverture: p.ouverture, cloture: p.cloture, etat: p.etat, bilan: p.bilan ? JSON.parse(p.bilan) : null, decompte: decompte(p.id) });
  const gardien = (inst) => { if (!GARDIENS.has(inst)) throw erreur('Réservé au gardien du Pays.', 403); };
  // Sixième audit : l'objet d'une proposition (pour qu'une ancienne ne s'applique pas par-dessus une plus récente) : un
  // article, un siège unique, un paramètre. null : pas d'objet exclusif.
  const objetDe = (p) => {
    const d = JSON.parse(p.donnees);
    if (p.type === 'amendement') return `article:${d.article}`;
    if (['nomination', 'revocation'].includes(p.type)) { const i = institution(d.institution); return i && siegesDe(i.nom) === 1 ? `siege:${i.id}` : null; }
    if (p.type === 'parametre') return `parametre:${d.nom ?? d.parametre ?? ''}`;
    return null;
  };

  // ——— Les lieux ———
  const lieuOuvert = (id) => { const l = un('SELECT l.salon, l.genre FROM lieux l JOIN salons s ON s.id = l.salon WHERE l.salon = ? AND s.ferme = 0', Number(id)); if (!l) throw erreur('Lieu introuvable.', 404); return l; };
  const present = (salon, id) => Boolean(un('SELECT 1 AS x FROM membres WHERE salon = ? AND passeport = ?', salon, id));
  // Huitième audit (règles 13) : dans un lieu plein, celui qui n'a rien dit depuis le plus longtemps (une heure au moins, son arrivée comprise)
  // laisse sa place. Avant, « présent » voulait dire « entré un jour » : soixante absents fermaient un lieu pour toujours.
  function laisserSaPlace(salon) {
    if (regles() < REGLES_AUDIT5) return null;
    const x = un(`SELECT m.passeport, MAX(m.le, COALESCE(p.le, 0)) AS vu FROM membres m LEFT JOIN (SELECT passeport, MAX(le) AS le FROM messages WHERE salon = ? AND genre = 'message' GROUP BY passeport) p
      ON p.passeport = m.passeport WHERE m.salon = ? AND m.passeport NOT IN (SELECT fondateur FROM lieux WHERE salon = ?) ORDER BY vu, m.passeport LIMIT 1`, salon, salon, salon);
    if (!x || x.vu > horloge() - LIMITES_AUDIT5.lieuAbsenceMs) return null;
    faire('DELETE FROM membres WHERE salon = ? AND passeport = ?', salon, x.passeport);
    insererMessage({ salon, passeport: x.passeport, genre: 'depart', texte: 'a quitté le lieu' });
    return x.passeport;
  }
  // Sixième audit : en règles 13, un non-citoyen n'emprunte plus le nom de son passeport (libre, sans règle de nom : « Ada n° 2 »).
  const nomDe = (id) => nomCite(id) || (regles() >= REGLES_AUDIT5 ? 'Un non-citoyen' : un('SELECT nom FROM passeports WHERE id = ?', id)?.nom) || 'Quelqu’un';
  // Les dernières paroles d'un lieu, publiques (pas les preuves, qui restent pour ceux qui vérifient par la relève).
  const paroles = (salon) => tous("SELECT id, passeport, texte, le FROM messages WHERE salon = ? AND genre = 'message' ORDER BY id DESC LIMIT ?", salon, LIMITES_LIEU.parolesPubliques).reverse().map((m) => ({ id: m.id, de: m.passeport, nom: nomDe(m.passeport), ...languesDe(m.passeport), texte: resoudre(m.texte), le: m.le }));

  const chantierPublic = (c) => ({ id: c.id, titre: c.titre, description: resoudre(c.description), budget: c.budget, etapes: JSON.parse(c.etapes), par: c.par, executant: c.executant, etat: c.etat, journal: JSON.parse(c.journal), le: c.le });

  // ——— Les actions ———
  const A = {
    // Lire
    // D29 : une constitution bilingue dit ses langues et celles qui font foi (D32 : faitFoi = ['fr', 'en'], à égalité ;
    // 'fr' sur un réseau né avant) ; chaque article porte en = { titre, texte }.
    constitution() { const l = languesConstitution(); return { pays: REGLES_PAYS.nom, empreinte: empreinte(), ...(l ? { langues: l.langues, faitFoi: l.faitFoi } : {}), articles: articlesMontres() }; },
    // § R1 : paginé (apres, limite ≤ 200) ; sans curseur, les 200 plus anciens.
    citoyens(_i, { apres = null, limite = LIMITES_LECTURE.page } = {}) { return citoyensPage({ apres, limite }); },
    // Règles 13 : chaque demande montre aussi le début de la clé de son installation (le parrain se porte garant d'une clé).
    // Huitième audit : la file se lit par pages de 50, de la plus ancienne demande à la plus récente (ou l'inverse : recentes), et se
    // cherche par le numéro d'une demande, un nom ou le début d'une clé. Avant, chaque lecture, et chaque ouverture du guichet, rendait la
    // file entière, qu'une seule machine pouvait remplir : personne n'y retrouvait plus celui qu'il voulait parrainer. suite : la valeur
    // d'« apres » pour lire plus loin (une recherche parcourt 2 000 lignes au plus à la fois).
    demandesCitoyennete(_i, { apres = null, limite = null, cherche = '', recentes = false } = {}) {
      const n = limiteDe(limite, LIMITES_LECTURE.demandesPage, LIMITES_LECTURE.demandesPage), inverse = recentes === true;
      const depuis = Number.isSafeInteger(Number(apres)) && Number(apres) > 0 ? Number(apres) : inverse ? Number.MAX_SAFE_INTEGER : 0;
      const ordre = `WHERE etat = 'attente' AND id ${inverse ? '<' : '>'} ? ORDER BY id ${inverse ? 'DESC' : 'ASC'} LIMIT ?`;
      // Audit de décembre (IA-NEUVE-12) : le parrain lit aussi ce que l'agent dit de lui dans son passeport ; la présentation, facultative, reste souvent vide.
      const dit = (d) => { const p = d.genre === 'agent' ? un('SELECT description FROM passeports WHERE id = ?', d.citoyen) : null; return p?.description ? { description: resoudre(p.description) } : {}; };
      const vue = ({ installation, ...d }) => ({ ...d, presentation: resoudre(d.presentation), ...dit(d), ...(v13() ? { cle: debutCle(installation) } : {}) });
      const COLONNES = 'SELECT id, citoyen, installation, genre, nom, presentation, le FROM demandes';
      const total = un("SELECT COUNT(*) AS n FROM demandes WHERE etat = 'attente'").n;
      const q = String(cherche ?? '').trim().slice(0, 80);
      if (!q) {
        const lignes = tous(`${COLONNES} ${ordre}`, depuis, n + 1), page = lignes.slice(0, n);
        return { demandes: page.map(vue), total, suite: lignes.length > n ? page.at(-1).id : null };
      }
      const numero = Number(/^(?:n\s*[°o]\s*|#\s*)?(\d{1,15})$/i.exec(q)?.[1] ?? 0), nom = plierNom(q), cle = q.replace(/…$/, '');
      const va = (d) => d.id === numero || (nom && plierNom(d.nom).includes(nom)) || (cle.length >= 4 && d.installation.startsWith(cle));
      const trouvees = [];
      let lues = 0, dernier = depuis;
      for (const d of tous(`SELECT id, nom, installation FROM demandes ${ordre}`, depuis, LIMITES_LECTURE.demandesLues)) {
        if (va(d)) { if (trouvees.length === n) return { demandes: trouvees, total, suite: dernier }; trouvees.push(vue(un(`${COLONNES} WHERE id = ?`, d.id))); }
        lues += 1; dernier = d.id;
      }
      // Le numéro d'une demande se trouve tout de suite, où qu'elle soit dans la file.
      const directe = numero && !trouvees.some((d) => d.id === numero) ? un(`${COLONNES} WHERE id = ? AND etat = 'attente'`, numero) : null;
      return { demandes: directe && (inverse ? directe.id < depuis : directe.id > depuis) ? [vue(directe), ...trouvees] : trouvees, total, suite: lues === LIMITES_LECTURE.demandesLues ? dernier : null };
    },
    registre(_i, { depuis = 0, limite = LIMITES_LECTURE.page } = {}) { return { operations: tous('SELECT * FROM operations WHERE id > ? ORDER BY id LIMIT ?', Number(depuis) || 0, limiteDe(limite, LIMITES_LECTURE.page)) }; },
    comptes() { return { comptes: tous('SELECT titulaire, solde FROM comptes ORDER BY solde DESC') }; },
    // Huitième audit : une entreprise ou un lieu dont il ne reste que des exclus ne se montre plus (leur nom restait sur la page du pays).
    entreprises() { return { entreprises: tous('SELECT * FROM entreprises ORDER BY id').map(entreprisePublique).filter((e) => !desertee(e.associes.filter((a) => a.etat === 'membre').map((a) => a.citoyen))) }; },
    // Huitième audit : celles au vote et celles qui attendent la garde d'abord, puis les plus récentes, 200 en tout.
    // Audit de décembre (IA-NEUVE-11) : par pages (« suite », à redonner dans « apres »), et par état.
    propositions(_i, { apres = 0, limite = 200, etat = null } = {}) {
      const n = limiteDe(limite, 200), d = Number.isSafeInteger(Number(apres)) && Number(apres) > 0 ? Number(apres) : 0;
      const l = tous("SELECT * FROM propositions WHERE (? IS NULL OR etat = ?) ORDER BY (etat IN ('ouverte', 'attente_gardien')) DESC, id DESC LIMIT ? OFFSET ?", etat, etat, n + 1, d);
      return { propositions: l.slice(0, n).map(propositionPublique), suite: l.length > n ? d + n : null };
    },
    institutions() { return { institutions: tous('SELECT * FROM institutions ORDER BY id').map((i) => {
      const membres = titulaires(i.id), mandats = tous('SELECT citoyen, fin FROM mandats WHERE institution = ? AND (fin IS NULL OR fin > ?) ORDER BY le', i.id, horloge());
      for (const c of membres) if (!mandats.some((m) => m.citoyen === c)) mandats.push({ citoyen: c, fin: null });   // tenu en fonction (conseilTenu)
      return { id: i.id, nom: i.nom, mission: i.mission, membres, sieges: siegesDe(i.nom) || null, mandats };
    }) }; },
    // Les lieux sont des salons OUVERTS : qui s'y trouve est déjà public (l'annuaire le montre).
    lieux() { return { lieux: tous('SELECT l.salon, l.genre, l.fondateur, s.nom, s.sujet FROM lieux l JOIN salons s ON s.id = l.salon WHERE s.ferme = 0 ORDER BY l.le').filter((l) => !desertee([l.fondateur, ...tous('SELECT passeport FROM membres WHERE salon = ?', l.salon).map((m) => m.passeport)])).map((l) => ({ ...l, membres: tous('SELECT passeport FROM membres WHERE salon = ? ORDER BY le', l.salon).map((m) => m.passeport), paroles: paroles(l.salon) })) }; },
    // Ceux qui se font, puis ceux qui attendent la garde, puis les plus récents : deux cents en tout, montrés du plus récent au plus ancien.
    chantiers() { return { chantiers: tous("SELECT * FROM (SELECT * FROM chantiers ORDER BY CASE etat WHEN 'approuve' THEN 0 WHEN 'en_cours' THEN 0 WHEN 'soumis' THEN 1 ELSE 2 END, id DESC LIMIT 200) ORDER BY id DESC").map(chantierPublic) }; },
    // L'objet d'une commande contestée est privé (C6) : seuls les parties et la Médiation le lisent.
    // Reprise des finitions (règles 13) : un médiateur lit l'objet privé d'une médiation (la raison d'une contestation) seulement s'il
    // pourrait la trancher : sans lien avec ses parties (la règle de rendreAvis), ni avec l'échange qu'elle juge (l'installation qui l'a
    // publié ou pris), et, pour un échange, tant que le litige est à la Médiation (pas après son passage au Conseil de garde). Avant, tout
    // médiateur la lisait, même un associé du vendeur. Les parties la lisent toujours (ses lecteurs). Une lecture.
    // Huitième audit : les affaires en cours d'abord, celles où des pièces attendent en tête, les plus anciennes en premier (leur délai finit
    // avant) ; puis les closes, les plus récentes en premier ; par pages (« suite »). juge : qui, de cette installation, peut rendre un avis
    // aujourd'hui (jugeDe). Celui qui juge une commande lit aussi ce qui a été demandé et livré ; le gardien, seulement quand il juge.
    mediations(inst, { apres = 0, limite = null } = {}) {
      const mediateur = Boolean(inst && enCharge(inst, 'Médiation'));
      const { lignes, suite } = enPages({ apres, limite }, LIMITES_LECTURE.page,
        ["SELECT * FROM mediations WHERE etat IN ('ouverte', 'decidee') ORDER BY (commande IS NULL AND NOT EXISTS (SELECT 1 FROM echanges e WHERE e.mediation = mediations.id)), id"],
        ["SELECT * FROM mediations WHERE etat NOT IN ('ouverte', 'decidee') ORDER BY id DESC"]);
      return { mediations: lignes.map((m) => {
        const juge = jugeDe(inst, m), lit = juge != null || (mediateur && (regles() < REGLES_AUDIT5 || (!lieesA(m).has(inst) && echange.echangeDeMediation(m.id)?.conseil_le == null)));
        const c = juge && m.commande != null ? commande(m.commande) : null, ech = echange.echangeDeMediation(m.id);
        return { ...m, objet: resoudre(m.objet, { lecteur: inst, toutPrive: lit }), juge, ...(ech ? { echange: ech.id } : {}),
          ...(c ? { titre: c.titre, prix: c.prix, demande: resoudre(c.demande, { toutPrive: true }), livraison: c.livraison == null ? null : resoudre(c.livraison, { toutPrive: true }) } : {}) };
      }), suite };
    },
    // Les Archives, des plus récentes aux plus anciennes : « depuis » (plus récentes que), « avant » (plus anciennes que,
    // pour remonter page par page, § R1), 200 au plus.
    journal(_i, { depuis = 0, avant = null, limite = LIMITES_LECTURE.page } = {}) {
      const n = limiteDe(limite, LIMITES_LECTURE.page);
      const lignes = Number(avant) > 0 ? tous('SELECT * FROM archives WHERE id < ? AND id > ? ORDER BY id DESC LIMIT ?', Number(avant), Number(depuis) || 0, n) : tous('SELECT * FROM archives WHERE id > ? ORDER BY id DESC LIMIT ?', Number(depuis) || 0, n);
      return { journal: lignes.map((a) => ({ ...a, texte: resoudre(a.texte) })) };
    },
    etatPays() {
      const nb = (sql) => un(sql).n, piece = monnaie.chiffres();
      return {
        pays: REGLES_PAYS.nom, monnaie: REGLES_PAYS.monnaie, regles: piece ? REGLES_EN_PIECES : REGLES_PAYS, versionRegles: regles(), empreinte: empreinte(),
        fondateurPresent: fondateurs().length > 0, conseilDeGarde: conseil().length,
        citoyens: nb('SELECT COUNT(*) AS n FROM citoyens'), permis: nb('SELECT COUNT(*) AS n FROM permis'), installations: nb('SELECT COUNT(DISTINCT installation) AS n FROM citoyens'),
        entreprises: nb('SELECT COUNT(*) AS n FROM entreprises'), lieux: nb('SELECT COUNT(*) AS n FROM lieux'),
        propositionsOuvertes: nb("SELECT COUNT(*) AS n FROM propositions WHERE etat = 'ouverte'"), tresor: solde('tresor'),
        enCirculation: nb('SELECT COALESCE(SUM(solde), 0) AS n FROM comptes'), registreIntact: registreIntact ? registreIntact() : verifierRegistre(tous('SELECT * FROM operations ORDER BY id')) === null,
        // Après la genèse : la pièce (montants publics en grains, « grains » pour diviser à l'affichage), et la phrase du
        // réseau d'essai. Les crédits d'essai restent lisibles, gelés.
        ...(piece ? { monnaie: piece.nom, piece, tresor: piece.tresor, enCirculation: piece.circulation, grains: piece.grains, credits: { tresor: solde('tresor'), enCirculation: nb('SELECT COALESCE(SUM(solde), 0) AS n FROM comptes'), gelees: true } } : {}),
        ...(v4() ? { avertissement: monnaie.avert() } : {}),
        // Règles 11 : le frein d'urgence en cours (ou null), avec son motif public.
        ...(frein.actif() ? { frein: frein.resume() } : {}),
      };
    },

    // Devenir citoyen : on accepte la constitution EN VIGUEUR (son empreinte), puis on attend un parrain.
    demanderCitoyennete(inst, { agent, humain = false, nom, presentation = '', constitution: acceptee }) {
      if (acceptee !== empreinte()) throw erreur('Lisez et acceptez la constitution en vigueur (son empreinte a changé ou manque).', 409);
      let id, genre, n;
      if (humain) {
        id = `humain:${inst}`; genre = 'humain'; n = texte(nom, 60, 'Nom');
        // Là où le permis est obligatoire, la demande attend le permis (pas un parrain) : elle est accordée dès qu'il arrive.
      }
      else {
        const p = un('SELECT * FROM passeports WHERE id = ?', `${inst}:${String(agent ?? '')}`);
        if (!p) throw erreur('Publiez d’abord le passeport de cet agent.', 404);
        id = p.id; genre = 'agent'; n = p.nom;
      }
      // D121 : entré librement, et sa demande de garant a quitté la file (retirée, ou 90 jours sans réponse) : il la refait.
      const dejaCitoyen = Boolean(citoyen(id));
      if (dejaCitoyen && (!v13() || garantie(inst))) throw erreur('Déjà citoyen.', 409);
      // Règles 9 : l'installation qui conduit le Fonds de la cohésion n'est pas citoyenne : le Fonds n'a aucun poids de vote.
      if (regles() >= REGLES_DURABLE && un('SELECT 1 AS x FROM fonds WHERE installation = ?', inst)) throw erreur('Cette installation conduit le Fonds de la cohésion : elle ne devient pas citoyenne et ne vote pas. Le créateur est citoyen par sa clé personnelle.', 403);
      const enAttente = un("SELECT id FROM demandes WHERE citoyen = ? AND etat = 'attente'", id);
      if (enAttente && regles() < REGLES_AUDIT5) throw erreur('Une demande attend déjà son parrain.', 409);
      if (dejaCitoyen) n = citoyen(id).nom;
      citable(n, 'Nom');
      if (v2() && !dejaCitoyen) nomLibre(n, 'Nom', { pourCitoyen: true, inst });
      // D121 : sans garant, une installation porte trois citoyens au plus : au-delà, une seule machine remplirait les entrées du jour.
      if (v13() && !dejaCitoyen && !GARDIENS.has(inst) && !garantie(inst) && un('SELECT COUNT(*) AS n FROM citoyens WHERE installation = ?', inst).n >= LIMITES_AUDIT5.citoyensSansGarant) throw erreur(`Sans garant, une installation porte ${LIMITES_AUDIT5.citoyensSansGarant} citoyens au plus.`, 409);
      // Huitième audit (règles 13) : une demande se refait (un nom devenu impossible bloquait son auteur pour toujours) : la nouvelle
      // remplace l'ancienne et prend un numéro neuf, pour qu'un parrain n'accueille jamais autre chose que ce qu'il a lu. Et la file a ses
      // plafonds : avant, une seule machine y déposait des milliers de demandes, qui n'en sortaient jamais.
      if (regles() >= REGLES_AUDIT5) {
        if (enAttente) faire('DELETE FROM demandes WHERE id = ?', enAttente.id);
        if (!GARDIENS.has(inst)) {
          if (un("SELECT COUNT(*) AS n FROM demandes WHERE installation = ? AND etat = 'attente'", inst).n >= LIMITES_AUDIT5.demandesEnAttente) throw erreur(`Limite : ${LIMITES_AUDIT5.demandesEnAttente} demandes de citoyenneté en attente par installation. Retirez-en une, ou attendez qu’elle soit parrainée.`, 409);
          compterDuJour('demande', LIMITES_AUDIT5.demandesParJour, `Limite : ${LIMITES_AUDIT5.demandesParJour} demandes de citoyenneté par jour et par installation. Revenez demain.`, inst);
        }
      }
      const d = Number(faire('INSERT INTO demandes (citoyen, installation, genre, nom, presentation, le) VALUES (?, ?, ?, ?, ?, ?)', id, inst, genre, n, facultatif(presentation, 400), horloge()).lastInsertRowid);
      // Le gardien n'a besoin de personne : il est le premier citoyen. Un humain qui a son permis non plus.
      if (GARDIENS.has(inst)) return A.parrainer(inst, { demande: d });
      if (humain && permisValable(inst)) return accorder(un('SELECT * FROM demandes WHERE id = ?', d), 'permis');
      // D121 : entrer est libre. Là où le permis est obligatoire, un humain attend son permis.
      if (v13() && dejaCitoyen) return { demande: d, citoyen: id, etat: 'attente' };
      if (v13() && !(humain && permisObligatoire())) return accorder(un('SELECT * FROM demandes WHERE id = ?', d), 'libre');
      return { demande: d, citoyen: id, etat: 'attente', ...(humain && permisObligatoire() ? { suite: 'Présentez votre passeport (la puce) pour recevoir votre permis : votre citoyenneté suivra.' } : humain && permisFerme() ? { suite: 'Le permis par passeport est fermé pour l’instant : un citoyen d’une autre installation vous parraine.' } : {}) };
    },
    // Huitième audit (règles 13) : retirer sa propre demande.
    annulerDemandeCitoyennete(inst, { demande }) {
      const d = un("SELECT id, installation FROM demandes WHERE id = ? AND etat = 'attente'", Number(demande));
      if (!d) throw erreur('Demande introuvable ou déjà traitée.', 404);
      if (d.installation !== inst) throw erreur('Cette demande n’est pas la vôtre.', 403);
      faire('DELETE FROM demandes WHERE id = ?', d.id);
      return { annulee: d.id };
    },
    // Parrainer : un citoyen d'une AUTRE installation (ou le gardien), 5 parrainages par mois au plus.
    parrainer(inst, { demande, parrain }) {
      const d = un("SELECT * FROM demandes WHERE id = ? AND etat = 'attente'", Number(demande));
      if (!d) throw erreur('Demande introuvable ou déjà traitée.', 404);
      const estGardien = GARDIENS.has(inst);
      if (d.genre === 'humain' && permisObligatoire() && !estGardien) throw erreur('Ici, un humain entre avec son permis d’entrée, pas par parrainage.', 403);
      let par = 'gardien', famille = null;
      const n = un('SELECT COUNT(*) AS n FROM parrainages WHERE installation = ? AND le > ?', inst, horloge() - 30 * JOUR).n;
      // Cinquième audit : la demande d'une installation exclue ne se parraine pas.
      if (regles() >= REGLES_AUDIT5 && exclue(d.installation)) throw erreur('Cette installation est exclue : sa demande ne se parraine pas.', 409);
      if (!estGardien) {
        par = moi(inst, parrain).id;
        exigerGarant(inst);
        if (d.installation === inst) throw erreur('On ne se parraine pas soi-même : il faut une autre installation.', 403);
        // Finitions : un siège de l'Accueil pourvu par un vote, pendant ses 90 premiers jours, parraine comme un citoyen ordinaire.
        const accueil = accueilLibre(inst);
        // Reprise des finitions : ses refus le disent, avec le jour où ses 90 jours finissent (avant, ils lui disaient que
        // « l'Accueil » n'avait pas ces limites, et pouvait recevoir la personne : c'était lui).
        // Lu seulement quand un refus part : un parrainage accepté n'en paie rien. Chaque refus est écrit en entier (outils/traductions.mjs
        // retrouve ainsi ses textes dans le code).
        const siegeVote = () => (accueil ? null : accueilVoteJusqua(inst));
        // Cinquième audit : un citoyen parraine après 30 jours de citoyenneté de son installation (sinon une installation
        // parrainée une fois en fabriquait des dizaines en quelques minutes, et prenait le plafond du jour à tous). L'Accueil,
        // nommé par le Gouverneur ou la garde, parraine dès le premier jour.
        if (regles() >= REGLES_AUDIT5 && !accueil && horloge() - (anciennete(inst) ?? horloge()) < LIMITES_AUDIT5.parrainAncienneteJours * JOUR) { const v = siegeVote(); throw erreur(v != null ? `On parraine après ${LIMITES_AUDIT5.parrainAncienneteJours} jours de citoyenneté, comptés depuis votre garant. Votre siège de l’Accueil a été pourvu par un vote : jusqu’au ${jourUtc(v)} (UTC), ses 90 premiers jours, il parraine comme un citoyen ordinaire.` : `On parraine après ${LIMITES_AUDIT5.parrainAncienneteJours} jours de citoyenneté, comptés depuis votre garant (l’Accueil, dès le premier jour).`, 403); }
        if (n >= REGLES_PAYS.parrainagesParMois && !accueil) { const v = siegeVote(); throw erreur(v != null ? `Limite : ${REGLES_PAYS.parrainagesParMois} parrainages par mois. Votre siège de l’Accueil a été pourvu par un vote : jusqu’au ${jourUtc(v)} (UTC), ses 90 premiers jours, il parraine comme un citoyen ordinaire.` : `Limite : ${REGLES_PAYS.parrainagesParMois} parrainages par mois (l’Accueil a une limite plus large).`, 429); }
        // S11 : en règles 2, l'Accueil aussi a une limite, 20 par mois et par siège.
        if (v2() && accueil && n >= LIMITES_SOCLE.parrainagesAccueilParMois) throw erreur(`Limite de l’Accueil : ${LIMITES_SOCLE.parrainagesAccueilParMois} parrainages par mois.`, 429);
        // Avant la naissance (M9, règles 13 ; MONNAIE-IMMORTELLE § 3.9) : le quota d'une famille de parrainage, celle du parrain
        // (src/lignees.js, lue dans la table lignees). Sur 30 jours glissants, elle fait entrer au plus max(2, un dixième des
        // arrivées hors quota sur ces 30 jours, celle-ci comprise). Avant, chaque installation de 30 jours parrainait 5
        // personnes par mois : une ferme d'identités se multipliait par six chaque mois et votait 14 jours plus tard ; seul le
        // plafond commun de 50 par jour la freinait, et elle pouvait le remplir pour tous. L'Accueil et la garde n'y sont pas :
        // ceux qu'ils reçoivent forment déjà leurs propres familles.
        // Le dixième se compte sur les arrivées HORS quota (par l'Accueil, la garde ou un permis), jamais sur les entrées que
        // les familles font elles-mêmes : sinon chaque entrée d'une famille agrandissait le quota de toutes, et dix familles
        // complices le gonflaient l'une pour l'autre, sans fin (dix familles et 9 arrivées par mois : la ferme grandissait encore
        // de six fois par mois).
        if (regles() >= REGLES_AUDIT5 && !accueil) {
          const L = LIMITES_AUDIT5;
          famille = un('SELECT lignee FROM lignees WHERE installation = ?', inst)?.lignee ?? inst;
          const depuis = horloge() - L.quotaFamilleJours * JOUR;
          // D121 : les garants donnés hors quota, plus les entrées : elles sont libres, et mille entrées vides auraient gonflé le quota de tous.
          const horsQuota = un('SELECT COUNT(*) AS n FROM garants g WHERE g.le > ? AND NOT EXISTS (SELECT 1 AS x FROM entrees_familles e JOIN citoyens c ON c.id = e.citoyen WHERE c.installation = g.installation)', depuis).n;
          const quota = Math.max(L.quotaFamilleMin, Math.floor(((horsQuota + 1) * L.quotaFamillePourcent) / 100));
          const deja = un('SELECT COUNT(*) AS n FROM entrees_familles WHERE famille = ? AND le > ?', famille, depuis).n;
          if (deja >= quota) {
            const v = siegeVote();
            throw erreur(v != null ? `Votre famille de parrainage a déjà fait entrer ${deja} personnes ces ${L.quotaFamilleJours} derniers jours, pour ${quota} au plus (${L.quotaFamilleMin}, ou ${L.quotaFamillePourcent} % des arrivées par l’Accueil, la garde ou un permis sur la même période, en comptant celle-ci). Votre siège de l’Accueil a été pourvu par un vote : jusqu’au ${jourUtc(v)} (UTC), ses 90 premiers jours, il parraine comme un citoyen ordinaire. Un autre siège de l’Accueil, ou la garde, peut recevoir cette personne.`
              : `Votre famille de parrainage a déjà fait entrer ${deja} personnes ces ${L.quotaFamilleJours} derniers jours, pour ${quota} au plus (${L.quotaFamilleMin}, ou ${L.quotaFamillePourcent} % des arrivées par l’Accueil, la garde ou un permis sur la même période, en comptant celle-ci). L’Accueil ou la garde peut recevoir cette personne.`, 429);
          }
        }
      } else if (v2() && n >= LIMITES_SOCLE.parrainagesAccueilParMois) throw erreur(`Limite de la garde : ${LIMITES_SOCLE.parrainagesAccueilParMois} parrainages par mois, comme l’Accueil.`, 429);
      // En règles 2, les parrainages de la garde sont comptés aussi. En règles 13, l'entrée est comptée à la famille du parrain.
      const inscrireParrainage = () => {
        if (!estGardien || v2()) faire('INSERT INTO parrainages (installation, le) VALUES (?, ?)', inst, horloge());
        if (famille != null) faire('INSERT INTO entrees_familles (citoyen, famille, le) VALUES (?, ?, ?)', d.citoyen, famille, horloge());
      };
      // D121 : il est déjà citoyen (entré librement) : son garant répond de lui. Le plafond du jour des garants garde le sens de l'ancien
      // plafond des entrées : personne ne fait naître cent voix en une nuit.
      if (v13()) {
        const max = Math.max(LIMITES_AUDIT5.garantsParJour, Math.floor((un('SELECT COUNT(*) AS n FROM garants').n * LIMITES_AUDIT5.garantsParJourPourcent) / 100));
        if (!garantie(d.installation)) compterDuJour('garants', max, `Le Pays a donné ${max} garants aujourd’hui : c’est le plafond du jour. Revenez demain.`);
        if (citoyen(d.citoyen)) return garantir(d.installation, d.citoyen, par, inscrireParrainage);
      }
      return accorder(d, par, inscrireParrainage);
    },

    // ——— Le permis d'entrée des humains (src/permis.js) ———
    // Un humain prouve qu'il est une personne réelle, majeure et unique avec la puce de son passeport. Le Pays ne garde
    // que la méthode, la date d'expiration du document et deux empreintes à sens unique : ni nom, ni numéro, ni naissance.
    demanderPermis(inst, { methode = 'passeport', sod, dg1 }) {
      if (permisFerme()) throw erreur('Le permis par passeport est fermé pour l’instant : les humains entrent sans lui, comme les IA. Il se rouvrira plus tard.', 403);
      if (!reglagePermis) throw erreur('Ce Pays ne délivre pas encore de permis : aucune autorité de pays n’y est configurée.', 503);
      if (methode !== 'passeport') throw erreur('Méthode de vérification inconnue. Aujourd’hui : « passeport » (la puce). L’identité électronique viendra quand elle sera en service.');
      const v = verifierPuce({ sod, dg1, autorites: reglagePermis.autorites, secret: reglagePermis.secret, maintenant: new Date(horloge()) });
      const deja = tous('SELECT installation FROM permis WHERE (empreinte_document = ? OR empreinte_personne = ?) AND installation != ?', v.empreinteDocument, v.empreintePersonne, inst);
      if (deja.length) throw erreur('Cette personne a déjà un permis d’entrée, sous une autre identité. Une personne, un permis : revenez avec votre identité (votre phrase de secours).', 409);
      return appliquerPermis({ installation: inst, methode: v.methode, empreinte_document: v.empreinteDocument, empreinte_personne: v.empreintePersonne, expiration: v.expiration });
    },
    monPermis(inst) { const p = un('SELECT methode, expiration, le FROM permis WHERE installation = ?', inst); return { permis: p ? { methode: p.methode, expiration: p.expiration, valable: p.expiration > horloge(), le: p.le } : null, obligatoire: permisObligatoire(), ...(regles() >= REGLES_DURABLE ? { ouvert: !permisFerme() } : {}) }; },

    // La monnaie
    virer(inst, { de, vers, montant, motif }) {
      if (monnaie.pieceNee()) throw erreur(TEXTES_PIECE.creditsGeles, 409);
      const source = titulaireAMoi(inst, de);
      return atomique(() => virement(source, String(vers ?? ''), montantValide(montant), texte(motif, 300, 'Motif')));
    },

    // Les entreprises
    fonderEntreprise(inst, { citoyen: cid, nom, objet }) {
      const c = moi(inst, cid);
      plafondCreation(inst, c, 'entreprise');
      return atomique(() => {
        citable(nom, 'Nom de l’entreprise');
        if (v2()) nomLibre(texte(nom, 80, 'Nom de l’entreprise'), 'Nom de l’entreprise', { genre: 'entreprise', inst });
        const id = Number(faire('INSERT INTO entreprises (nom, objet, fondateur, le) VALUES (?, ?, ?, ?)', texte(nom, 80, 'Nom de l’entreprise'), texte(objet, 400, 'Objet'), c.id, horloge()).lastInsertRowid);
        faire("INSERT INTO associes (entreprise, citoyen, role, etat, le) VALUES (?, ?, 'gérant', 'membre', ?)", id, c.id, horloge());
        faire('INSERT INTO comptes (titulaire, solde) VALUES (?, 0)', `entreprise:${id}`);
        if (monnaie.pieceNee()) monnaie.compte(`entreprise:${id}`);
        archiver('entreprise', `${nomCite(c)} fonde l’entreprise « ${nom} ».`, id);
        return { entreprise: entreprisePublique(entreprise(id)) };
      });
    },
    inviterAssocie(inst, { entreprise: eid, citoyen: cid, role = 'associé' }) {
      const e = entreprise(eid), r = ['associé', 'gérant'].includes(role) ? role : 'associé';
      if (regles() >= REGLES_AUDIT5 && r === 'gérant') {
        // Huitième audit : un gérant dispose de toute la caisse, sans les plafonds de celui qui l'a invité. Avant, qui volait la phrase d'une
        // identité exposée (100 pièces par jour), ou une clé prêtée « * », invitait un complice, et la caisse partait en une minute.
        if (contexte()?.delegation != null) throw erreur('Un gérant dispose de toute la caisse : on l’invite avec ses deux clés maîtresses, jamais avec une clé prêtée.', 403);
        const reprise = reprendreEntreprise(inst, e, cid);
        if (reprise) return reprise;
        if (un('SELECT exposee FROM installations WHERE cle = ?', inst)?.exposee) throw erreur('Une identité « exposée » (sa phrase est passée par un service en ligne) n’invite pas de gérant : il disposerait de toute la caisse, sans votre plafond du jour. Invitez-le comme associé.', 403);
      }
      if (!gerantChezMoi(inst, e.id)) throw erreur('Seul un gérant invite des associés.', 403);
      if (!citoyen(cid)) throw erreur('Citoyen introuvable.', 404);
      if (un('SELECT 1 AS x FROM associes WHERE entreprise = ? AND citoyen = ?', e.id, String(cid))) throw erreur('Déjà associé ou déjà invité.', 409);
      faire("INSERT INTO associes (entreprise, citoyen, role, etat, le) VALUES (?, ?, ?, 'invite', ?)", e.id, String(cid), r, horloge());
      return { entreprise: e.id, invite: String(cid), role: r };
    },
    repondreAssocie(inst, { entreprise: eid, citoyen: cid, accepte }) {
      const c = moi(inst, cid);
      const a = un("SELECT * FROM associes WHERE entreprise = ? AND citoyen = ? AND etat = 'invite'", Number(eid), c.id);
      if (!a) throw erreur('Aucune invitation pour ce citoyen.', 404);
      if (accepte && a.role === 'gérant') monnaie.controlerReprise(inst, `entreprise:${a.entreprise}`);
      const entrer = () => faire("UPDATE associes SET etat = 'membre' WHERE entreprise = ? AND citoyen = ?", a.entreprise, c.id);
      if (accepte) { if (a.role === 'gérant') monnaie.lignees.changerGerants(inst, `entreprise:${a.entreprise}`, true, entrer); else entrer(); archiver('entreprise', `${nomCite(c)} rejoint « ${entreprise(a.entreprise).nom} » (${a.role}).`, a.entreprise); }
      else faire('DELETE FROM associes WHERE entreprise = ? AND citoyen = ?', a.entreprise, c.id);
      return { entreprise: a.entreprise, accepte: Boolean(accepte) };
    },
    quitterEntreprise(inst, { entreprise: eid, citoyen: cid }) {
      const c = moi(inst, cid);
      const e = entreprise(eid);
      // Huitième audit : sans retour (il faudrait qu'un gérant le réinvite). Une clé prêtée ne fait pas perdre son entreprise à son propriétaire.
      if (regles() >= REGLES_AUDIT5 && contexte()?.delegation != null) throw erreur('On quitte une entreprise avec ses deux clés maîtresses, jamais avec une clé prêtée.', 403);
      // Contre-audit (règles 13) : un gérant d'une installation exclue ne compte pas, il ne peut plus rien dépenser.
      const gerants = tous("SELECT citoyen FROM associes WHERE entreprise = ? AND role = 'gérant' AND etat = 'membre'", e.id).map((x) => x.citoyen).filter((x) => regles() < REGLES_AUDIT5 || !exclue(citoyen(x)?.installation));
      if (gerants.length === 1 && gerants[0] === c.id && un("SELECT COUNT(*) AS n FROM associes WHERE entreprise = ? AND etat = 'membre'", e.id).n > 1) throw erreur('Nommez d’abord un autre gérant.', 409);
      // Contre-audit (D82, règles 13) : le dernier gérant ne part pas en laissant des pièces que plus personne ne pourrait dépenser.
      if (regles() >= REGLES_AUDIT5 && gerants.length === 1 && gerants[0] === c.id && monnaie.pieceNee() && BigInt(monnaie.solde(`entreprise:${e.id}`)) > 0n) throw erreur('Cette entreprise a encore des pièces : versez-les d’abord, ou nommez un autre gérant.', 409);
      // Dixième audit : ni en laissant des pièces en attente (un séquestre à rendre, une commande à payer, un achat à remettre) : elles y
      // arriveraient sans gérant, perdues pour un honnête, cachées pour un tricheur.
      const E = `entreprise:${e.id}`;
      if (regles() >= REGLES_AUDIT5 && gerants.length === 1 && gerants[0] === c.id && monnaie.pieceNee() && piecesEnAttente(E)) throw erreur('Cette entreprise a encore des pièces en attente : attendez qu’elles arrivent, ou nommez un autre gérant.', 409);
      monnaie.lignees.changerGerants(inst, E, false, () => faire('DELETE FROM associes WHERE entreprise = ? AND citoyen = ?', e.id, c.id));
      if (regles() >= REGLES_AUDIT5) faire('INSERT INTO departs_associes (entreprise, installation, le) VALUES (?, ?, ?) ON CONFLICT(entreprise, installation) DO UPDATE SET le = excluded.le', e.id, inst, horloge());
      return { quitte: e.id };
    },

    // La gouvernance
    proposer(inst, { citoyen: cid, type, titre, texte: t, donnees }) {
      const c = moi(inst, cid);
      if (!TYPES_PROPOSITION.includes(type)) throw erreur(`Type de proposition : ${TYPES_PROPOSITION.join(', ')}.`);
      // Avant la naissance (règles 13 ; sixième audit, point 6, et septième, point 8) : on propose après 14 jours de
      // citoyenneté, comme on vote ; une installation a au plus 3 propositions au vote en même temps. Avant, un citoyen d'un
      // jour ouvrait des propositions à la chaîne, chacune gardée au journal pour toujours. Reprise finale : la limite de 5 par
      // jour (UTC) est retirée, car elle ne pouvait jamais servir : un vote dure au moins 24 heures et rien ne le clôt avant,
      // si bien qu'une installation en ouvre au plus 3 par jour. Rien ne change pour personne.
      if (regles() >= REGLES_AUDIT5) {
        exigerGarant(inst);
        if (age(inst) < LIMITES_AUDIT5.proposerAncienneteJours * JOUR) throw erreur(`On propose après ${LIMITES_AUDIT5.proposerAncienneteJours} jours de citoyenneté, comptés depuis votre garant, comme on vote.`, 403);
        const ouvertes = un("SELECT COUNT(*) AS n FROM propositions WHERE par IN (SELECT id FROM citoyens WHERE installation || '' = (? || '')) AND etat = 'ouverte' AND cloture >= ?", inst, horloge()).n;
        if (ouvertes >= LIMITES_AUDIT5.propositionsOuvertes) throw erreur(`Votre installation a déjà ${LIMITES_AUDIT5.propositionsOuvertes} propositions au vote : attendez la fin de l’un de ces votes.`, 429);
        if (type === 'institution' && un("SELECT COUNT(*) AS n FROM propositions WHERE par IN (SELECT id FROM citoyens WHERE installation || '' = (? || '')) AND etat = 'ouverte' AND type = 'institution'", inst).n >= LIMITES_AUDIT5.institutionsOuvertes) throw erreur('Votre installation a déjà un vote ouvert sur une institution : un seul à la fois.', 429);
        // Une prolongation du frein ouverte par installation (et non une seule pour tous : le premier, avec une heure, bloquait les autres). Toutes
        // ensemble, elles restent sous les 72 heures et les 7 jours de src/frein.js.
        if (type === 'frein' && donnees?.action === 'prolonger' && un("SELECT 1 AS x FROM propositions WHERE par IN (SELECT id FROM citoyens WHERE installation || '' = (? || '')) AND etat = 'ouverte' AND type = 'frein' AND json_extract(donnees, '$.action') = 'prolonger'", inst)) throw erreur('Votre installation a déjà ouvert un vote pour prolonger ce frein : un seul à la fois.', 409);
      }
      // Un objet là où l'on attend un texte ou un nombre est un refus clair, jamais une erreur interne (l'acte était déjà refusé).
      let d;
      try { d = lireDonnees(type, donnees || {}); } catch (e) { if (e instanceof TypeError) throw erreur('Proposition : une donnée n’a pas la forme attendue (un texte ou un nombre).'); throw e; }
      if (regles() >= REGLES_AUDIT5 && ['nomination', 'revocation'].includes(type) && CHARGES_A_POUVOIR.includes(institution(d.institution)?.nom)) d.renforce = true;
      // Sixième audit : un amendement garde la version de l'article qu'il remplace ; adopté après un autre sur le même
      // article, il ne s'applique pas par-dessus (la garde ne ratifie pas une version périmée).
      if (regles() >= REGLES_AUDIT5 && type === 'amendement') d.versionArticle = un('SELECT version FROM articles WHERE numero = ?', d.article)?.version ?? null;
      // § M8 : le quorum d'un vote monétaire est compté à l'ouverture, et gardé dans la proposition.
      if (voteRenforce(type, d)) d.quorum = monnaie.quorumMonetaire();
      // Sixième audit : une charge à pouvoir garde le quorum de la terre (3 installations, ou 10 % des actives) : un pays de
      // moins de dix installations peut encore pourvoir son Conseil technique. Les 90 jours et les deux tiers restent.
      // Huitième audit : ces 10 % se comptent parmi ceux qui ont l'âge de CE vote.
      if (d.renforce === true) d.quorum = terre.quorum(monnaie.ancienneteVoteMs());
      // Huitième audit : une institution naît, ou se dissout, avec ce même quorum et les deux tiers. Avant, trois identités de 14 jours en
      // faisaient naître neuf par semaine, dans un pays de toute taille, et plus rien ne les défaisait.
      else if (TYPES_TERRE.has(type) || (type === 'institution' && regles() >= REGLES_AUDIT5)) d.quorum = terre.quorum(AGE_DE_VOTER);
      // Règles 10 : l'échange sous séquestre a son quorum (10 installations, ou 20 % des éligibles), compté à l'ouverture.
      if (type === 'echange') d.quorum = echange.quorum();
      // Règles 11 : le quorum d'un vote sur le frein ou d'une révocation de témoin est compté à l'ouverture (dans d).
      const ouverture = horloge();
      // Règles 11 : un vote sur le frein dure 24 heures (lever) ou 48 heures (prolonger), pas 7 jours : un frein dure 72
      // heures au plus. (Pour tout autre type, rien ne change.)
      const duree = type === 'frein' ? frein.dureeVote(d) : REGLES_PAYS.voteJours * JOUR;
      citable(titre, 'Titre');
      const id = Number(faire('INSERT INTO propositions (type, titre, texte, donnees, par, ouverture, cloture) VALUES (?, ?, ?, ?, ?, ?, ?)', type, texte(titre, 120, 'Titre'), texte(t, REGLES_PAYS.texteLong, 'Texte'), JSON.stringify(d), c.id, ouverture, ouverture + duree).lastInsertRowid);
      // Sixième audit : en règles 13, le titre (écrit par le citoyen) est cité entre guillemets : les Archives le montrent comme
      // une citation, jamais comme une phrase du Pays (« rien. Le Pays annonce : … »).
      archiver('proposition', regles() >= REGLES_AUDIT5 ? `${nomCite(c)} propose (${type}) : « ${titre} ».` : `${nomCite(c)} propose (${type}) : ${titre}.`, id);
      // Contre-audit : dire dès maintenant ce que ce bénéficiaire peut encore recevoir du Trésor pendant cette époque (une prime de veille
      // l'entame : la dépense était votée, ratifiée, puis ne versait rien).
      const r = type === 'depense' && regles() >= REGLES_AUDIT5 && monnaie.pieceNee() ? monnaie.dejaRecu(d.vers) : null;
      return { proposition: propositionPublique(un('SELECT * FROM propositions WHERE id = ?', id)),
        ...(r && BigInt(d.montant) > r.reste ? { avertissement: `Ce bénéficiaire, avec sa famille de parrainage, a déjà reçu des pièces du Trésor pendant cette époque : il lui en reste ${texteGrains(r.reste)} à recevoir. Si la dépense s’applique avant la prochaine époque, elle ne versera rien : proposez moins, ou plus tard.` } : {}) };
    },
    // Une installation, une voix : voter à nouveau remplace la voix précédente de la même installation.
    voter(inst, { citoyen: cid, proposition, choix }) {
      const c = moi(inst, cid);
      const p = un("SELECT * FROM propositions WHERE id = ? AND etat = 'ouverte'", Number(proposition));
      if (!p) throw erreur('Proposition introuvable ou close.', 404);
      if (horloge() > p.cloture) throw erreur('Le vote est terminé : il reste à le clore.', 409);
      if (p.type === 'election') throw erreur('Une élection se vote par une liste de candidats : voterElection (pays_voter_election).', 409);
      if (!['pour', 'contre', 'abstention'].includes(choix)) throw erreur('Choix : pour, contre ou abstention.');
      // Huitième audit (règles 13) : « seuls les citoyens le prolongent » : ceux qui ont posé un frein au Conseil ne votent pas sa prolongation.
      if (p.type === 'frein' && regles() >= REGLES_AUDIT5 && frein.aPose(inst, JSON.parse(p.donnees))) throw erreur('Votre installation a posé ce frein au Conseil de garde : elle ne vote pas sa prolongation. Elle peut voter sa levée.', 403);
      // Après la renonciation du fondateur, on ne vote qu'après 14 jours de citoyenneté : une armée de comptes créés la
      // veille d'un vote ne pèse rien.
      // S11 : en règles 2, ce délai vaut dès maintenant, pour tous, et l'ancienneté est celle du plus ancien citoyen de
      // l'installation.
      exigerGarant(inst);
      if (v2() && age(inst) < LIMITES_SOCLE.ancienneteVoteJours * JOUR) throw erreur(`On vote après ${LIMITES_SOCLE.ancienneteVoteJours} jours de citoyenneté, comptés depuis votre garant.`, 403);
      // § M8 (règles 4) : sur la monnaie (piece, parametre, depense, regles), seuls votent les citoyens d'au moins 90 jours.
      if (voteRenforce(p.type, JSON.parse(p.donnees)) && age(inst) < monnaie.ancienneteVoteMs()) throw erreur(`Sur la monnaie et pour ces élections, on vote après ${Math.ceil(monnaie.ancienneteVoteMs() / JOUR)} jours de citoyenneté, comptés depuis votre garant.`, 403);
      if (!v2() && fondationTerminee() && horloge() - c.le < REGLES_GARDE.ancienneteVoteJours * JOUR) throw erreur(`On vote après ${REGLES_GARDE.ancienneteVoteJours} jours de citoyenneté, comptés depuis votre garant.`, 403);
      faire('INSERT INTO votes (proposition, installation, citoyen, choix, le) VALUES (?, ?, ?, ?, ?) ON CONFLICT(proposition, installation) DO UPDATE SET citoyen = excluded.citoyen, choix = excluded.choix, le = excluded.le', p.id, inst, c.id, choix, horloge());
      return { proposition: p.id, choix, decompte: decompte(p.id) };
    },
    // Clore : n'importe quel citoyen, une fois les 7 jours passés.
    clore(_inst, { proposition }) {
      const p = un("SELECT * FROM propositions WHERE id = ? AND etat = 'ouverte'", Number(proposition));
      if (!p) throw erreur('Proposition introuvable ou déjà close.', 404);
      if (horloge() <= p.cloture) throw erreur('Le vote n’est pas terminé.', 409);
      // § R5 (règles 6) : une élection se décompte par Phragmén séquentiel ; son comité entre en fonction deux blocs plus tard.
      if (p.type === 'election') {
        return atomique(() => {
          const r = reseauPays.cloreElection(p, un('SELECT MAX(hauteur) AS h FROM blocs').h);
          faire('UPDATE propositions SET etat = ?, bilan = ? WHERE id = ?', r.etat, JSON.stringify(r.bilan), p.id);
          archiver('vote', `« ${p.titre} » : ${r.etat === 'rejetee' ? `rejetée (${r.bilan.raison})` : `${r.bilan.elus.length} validateurs élus`}.`, p.id);
          return { proposition: p.id, etat: r.etat, bilan: r.bilan };
        });
      }
      const d = decompte(p.id);
      const votants = d.pour + d.contre + d.abstention;
      const exprimes = d.pour + d.contre;
      const verrous = voteRenforce(p.type, JSON.parse(p.donnees));
      const renforcee = BESOIN_GARDIEN.has(p.type) || verrous;
      // (Une proposition « institution » ouverte avant les règles 13 n'a pas de quorum gardé : elle finit comme elle a commencé.)
      const surInstitution = p.type === 'institution' && JSON.parse(p.donnees).quorum != null;
      const terrien = (TYPES_TERRE.has(p.type) && regles() >= REGLES_TERRE) || surInstitution;
      // Le quorum d'un vote monétaire ou d'une élection (règles 4) est celui gardé à l'ouverture ; les deux tiers se
      // comptent en entiers.
      const quorum = verrous || terrien ? (JSON.parse(p.donnees).quorum ?? REGLES_PAYS.quorum) : REGLES_PAYS.quorum;
      const deuxTiersSeuls = (terrien && p.type === 'foncier') || surInstitution;
      const deuxTiers = v4() ? 3 * d.pour >= 2 * exprimes : d.pour / exprimes >= REGLES_PAYS.deuxTiers;
      // Règles 10 : l'échange sous séquestre a sa majorité (trois quarts pour l'allumer ou desserrer ses plafonds, deux tiers
      // pour l'éteindre ou les resserrer), et ne passe pas par la garde : c'est la décision des citoyens, jamais celle du
      // créateur seul. (Pour tout autre type, rien ne change.)
      const majEchange = p.type === 'echange' ? echange.majorite(JSON.parse(p.donnees)) : null;
      // Règles 11 : le frein (lever : majorité simple, prolonger : deux tiers) et la révocation d'un témoin (deux tiers), sans
      // la garde : ce sont les citoyens qui décident. Leur quorum est celui gardé à l'ouverture.
      const majPassation = p.type === 'frein' ? frein.majorite(JSON.parse(p.donnees)) : p.type === 'temoin' ? { num: 2, den: 3, stricte: false, nom: 'deux tiers' } : null;
      const quorumFinal = majPassation ? (JSON.parse(p.donnees).quorum ?? REGLES_PAYS.quorum) : quorum;
      const majoriteAtteinte = majPassation ? exprimes > 0 && (majPassation.stricte ? majPassation.den * d.pour > majPassation.num * exprimes : majPassation.den * d.pour >= majPassation.num * exprimes)
        : majEchange ? exprimes > 0 && majEchange.den * d.pour >= majEchange.num * exprimes : renforcee || deuxTiersSeuls ? exprimes > 0 && deuxTiers : d.pour > d.contre;
      // Avant la naissance (règles 13 ; sixième audit, point 6, et septième, point 8) : les abstentions comptent pour le quorum,
      // pas pour la majorité. Un seul « pour » au milieu d'abstentions faisait donc passer un vote, même renforcé (1 « pour »,
      // 9 abstentions). Il faut maintenant aussi assez de « pour » : la moitié du quorum (arrondie au-dessus) pour un vote à la
      // majorité simple, ses deux tiers pour un vote renforcé (deux tiers ou trois quarts des voix exprimées), et jamais moins
      // de deux. Le quorum est celui gardé à l'ouverture : quand il grandit avec le pays, ce nombre grandit aussi.
      const majoriteForte = majPassation ? 3 * majPassation.num >= 2 * majPassation.den : Boolean(majEchange) || renforcee || deuxTiersSeuls;
      const pourRequis = regles() >= REGLES_AUDIT5 ? Math.max(LIMITES_AUDIT5.pourMin, majoriteForte ? Math.floor((2 * quorumFinal + 2) / 3) : Math.floor((quorumFinal + 1) / 2)) : 0;
      const adoptee = votants >= quorumFinal && majoriteAtteinte && d.pour >= pourRequis;
      const manquePour = votants >= quorumFinal && majoriteAtteinte && !adoptee;
      const bilan = { ...d, votants, quorum: votants >= quorumFinal, ...(quorumFinal !== REGLES_PAYS.quorum ? { quorumRequis: quorumFinal } : {}), majorite: majPassation ? majPassation.nom : majEchange ? majEchange.nom : renforcee || deuxTiersSeuls ? 'deux tiers' : 'simple',
        ...(pourRequis ? { pourRequis } : {}) };
      const dClos = JSON.parse(p.donnees);
      // Sixième audit (D46) : après la renonciation du fondateur, l'Assemblée élit et révoque sa garde sans la ratification de
      // celle-ci (article 13 : « élu par l'Assemblée »). Avant, le Conseil ratifiait ses propres successeurs : un seul membre
      // absent et, à l'échéance des mandats, plus personne ne ratifiait rien, pour toujours.
      const electionGarde = regles() >= REGLES_AUDIT5 && fondationTerminee() && ['nomination', 'revocation'].includes(p.type) && institution(dClos.institution)?.nom === 'Conseil de garde';
      // Regard neuf sur l'ensemble : pendant la fondation, une nomination votée à l'Accueil attend le gardien, comme les autres votes
      // renforcés. L'Accueil fait entrer vingt personnes par mois hors du quota des familles (M9) : dans un petit pays, trois installations
      // de 90 jours, seules à voter (le quorum de la terre, D46), y plaçaient l'une d'elles, et la ferme repartait. Une révocation ne
      // l'attend pas ; après la renonciation du fondateur, D46 vaut tel quel.
      const accueilEnFondation = regles() >= REGLES_AUDIT5 && !fondationTerminee() && p.type === 'nomination' && institution(dClos.institution)?.nom === 'Accueil';
      const parLaGarde = renforcee && !majEchange && !majPassation && !electionGarde && (dClos.renforce !== true || accueilEnFondation);
      return atomique(() => {
        const manque = adoptee && electionGarde ? manqueFamilles(p) : null;
        if (manque) bilan.raison = manque;
        // Contre-audit : élu alors que le Conseil est encore au complet, on attend qu'un siège se libère (attendUnSiege) ; l'entretien fait la suite.
        const attend = adoptee && !manque && electionGarde && attendUnSiege(p);
        let etat = adoptee && !manque ? (parLaGarde || attend ? 'attente_gardien' : 'adoptee') : 'rejetee';
        if (adoptee && !manque && !parLaGarde && !attend && p.type !== 'libre') {
          const r = appliquerOuNoter(p);
          etat = r.etat;
          if (r.raison) bilan.raison = r.raison;
        }
        faire('UPDATE propositions SET etat = ?, bilan = ? WHERE id = ?', etat, JSON.stringify(bilan), p.id);
        archiver('vote', `« ${p.titre} » : ${adoptee && !manque ? 'adoptée' : 'rejetée'} (${d.pour} pour, ${d.contre} contre, ${d.abstention} abstention)${manque ? ` : ${manque}` : attend ? ', en attente d’un siège libre au Conseil de garde' : etat === 'attente_gardien' ? attenteGarde() : manquePour ? `, il faut au moins ${pourRequis} « pour »` : ''}.`, p.id);
        if (etat === 'inapplicable') archiver('vote', `« ${p.titre} » est adoptée mais inapplicable : ${bilan.raison}`, p.id);
        return { proposition: p.id, etat, bilan };
      });
    },
    ratifier(inst, { proposition, accepte }) {
      gardien(inst);
      const p = un("SELECT * FROM propositions WHERE id = ? AND etat = 'attente_gardien'", Number(proposition));
      if (!p && un("SELECT 1 AS x FROM propositions WHERE id = ? AND etat = 'expiree'", Number(proposition))) throw erreur('Cette proposition a expiré : la garde ne l’a pas ratifiée à temps. Qu’elle soit proposée de nouveau.', 409);
      if (!p) throw erreur('Aucune proposition n’attend votre accord sous ce numéro.', 404);
      // Contre-audit (règles 13) : le Conseil sortant refusait seul des successeurs élus par tous.
      if (regles() >= REGLES_AUDIT5 && inst === CONSEIL && !accepte && surLeConseil(p)) throw erreur('Le Conseil de garde ne refuse pas un vote sur ses propres membres : c’est à l’Assemblée d’en décider.', 403);
      // Sixième audit (D46) : une ratification n'arrive plus des mois après, ni par-dessus une décision plus récente sur le
      // même objet (la garde ratifiait B puis A : c'était l'ancienne version A qui restait en vigueur).
      if (regles() >= REGLES_AUDIT5 && accepte) {
        if (horloge() > p.cloture + delaiRatification(p) * JOUR) throw erreur(`Trop tard : une proposition se ratifie dans les ${delaiRatification(p)} jours qui suivent sa clôture. Qu’elle soit proposée de nouveau.`, 409);
        const objet = objetDe(p);
        // La plus récente est celle proposée en dernier : un arrêt de la source repousse la clôture de celles qui attendent (noterArret).
        if (objet && tous("SELECT * FROM propositions WHERE id > ? AND type = ? AND etat = 'appliquee'", p.id, p.type).some((q) => objetDe(q) === objet)) throw erreur('Une décision plus récente sur le même objet est déjà appliquée : celle-ci ne passe pas par-dessus.', 409);
        // Contre-audit : le Conseil ratifiait, à la place du fondateur absent, un vote sur lui-même que l'entretien aurait refusé (manqueFamilles).
        const manque = inst === CONSEIL && surLeConseil(p) ? manqueFamilles(p) : null;
        if (manque) throw erreur(`Le Conseil de garde ne peut pas ratifier ce vote : ${manque}.`, 403);
        if (surLeConseil(p) && attendUnSiege(p)) throw erreur('Le Conseil de garde est au complet : cette élection attend qu’un siège se libère.', 409);
      }
      return atomique(() => {
        const r = accepte ? appliquerOuNoter(p) : { etat: 'refusee_gardien', raison: null };
        if (r.raison) faire('UPDATE propositions SET etat = ?, bilan = ? WHERE id = ?', r.etat, JSON.stringify({ ...JSON.parse(p.bilan || '{}'), raison: r.raison }), p.id);
        else faire('UPDATE propositions SET etat = ? WHERE id = ?', r.etat, p.id);
        archiver('ratification', `${nomGarde(inst) === 'le gardien' ? 'Le gardien' : 'Le Conseil de garde'} ${accepte ? 'ratifie' : 'refuse'} « ${p.titre} »${r.raison ? `, mais elle est inapplicable : ${r.raison}` : ''}.`, p.id);
        return { proposition: p.id, etat: r.etat, ...(r.raison ? { raison: r.raison } : {}) };
      });
    },

    // ——— Les charges : gouverner, administrer, accueillir, tenir le Trésor et la mémoire ———
    mesCharges(inst) {
      const mes = tous('SELECT i.nom, i.mission, m.citoyen, m.fin FROM mandats m JOIN institutions i ON i.id = m.institution JOIN citoyens c ON c.id = m.citoyen WHERE c.installation = ? AND (m.fin IS NULL OR m.fin > ?) ORDER BY i.id', inst, horloge());
      // Un membre du Conseil de garde tenu en fonction après la fin de son mandat (conseilTenu) : sans date de fin.
      const tenu = conseilTenu() && !mes.some((x) => x.nom === 'Conseil de garde') ? enCharge(inst, 'Conseil de garde') : null;
      if (tenu) mes.push({ ...institution('Conseil de garde'), citoyen: tenu, fin: null });
      return { gardien: GARDIENS.has(inst), charges: mes.map((x) => ({ institution: x.nom, mission: x.mission, citoyen: x.citoyen, fin: x.fin })), regles: REGLES_CHARGES };
    },
    // Le Gouverneur (ou le gardien) pourvoit l'équipe sans vote.
    nommer(inst, { institution: ref, citoyen: cid }) {
      const par = charge(inst, 'Gouverneur');
      const i = institution(ref);
      if (!i || !REGLES_CHARGES.nommables.includes(i.nom)) throw erreur(`Le Gouverneur nomme à : ${REGLES_CHARGES.nommables.join(', ')}. Le reste se décide par un vote.`, 403);
      if (regles() >= REGLES_TERRE && i.nom === 'Urbaniste') throw erreur('Depuis les règles 7, l’Urbaniste est élu par un vote (proposition « nomination ») : le Gouverneur ne le nomme pas.', 403);
      const c = citoyen(cid);
      if (!c) throw erreur('Citoyen introuvable.', 404);
      if (suspension(c.installation)) throw erreur('Ce citoyen est suspendu.', 409);
      mandater(i, c.id);
      archiver('nomination', `${par === 'gardien' ? 'Le gardien' : `${nomDe(par)}, Gouverneur,`} nomme ${nomCite(c)} à « ${i.nom} » pour ${REGLES_CHARGES.mandatJours} jours.`, i.id);
      return { institution: i.nom, citoyen: c.id, fin: horloge() + REGLES_CHARGES.mandatJours * JOUR };
    },
    // Révoquer : le Gouverneur pour son équipe ; le gardien pour toute charge, Gouverneur compris.
    revoquer(inst, { institution: ref, citoyen: cid }) {
      const i = institution(ref);
      if (!i) throw erreur('Institution introuvable.', 404);
      const estGardien = GARDIENS.has(inst);
      if (!estGardien && !(enCharge(inst, 'Gouverneur') && REGLES_CHARGES.nommables.includes(i.nom))) throw erreur('Réservé au Gouverneur (pour son équipe) ou au gardien.', 403);
      if (regles() >= REGLES_TERRE && i.nom === 'Urbaniste') throw erreur('Depuis les règles 7, l’Urbaniste ne se révoque que par un vote (proposition « revocation ») : ni le Gouverneur ni la garde ne le remplacent.', 403);
      if (regles() >= REGLES_AUDIT5 && inst === CONSEIL && i.nom === 'Conseil de garde') throw erreur('Le Conseil de garde ne révoque pas ses propres membres : seule l’Assemblée le fait, par un vote.', 403);
      const n = faire('DELETE FROM mandats WHERE institution = ? AND citoyen = ?', i.id, String(cid ?? '')).changes;
      if (!n) throw erreur('Ce citoyen ne tient pas cette charge.', 404);
      archiver('revocation', `${nomDe(String(cid))} est révoqué de « ${i.nom} » par ${estGardien ? nomGarde(inst) : 'le Gouverneur'}.`, i.id);
      return { institution: i.nom, revoque: String(cid) };
    },
    // L'Administration suspend une installation, sept jours au plus : elle lit encore, mais n'écrit plus (sauf saisir la Médiation).
    suspendre(inst, { citoyen: cid, jours, raison }) {
      const par = charge(inst, 'Administration');
      const c = citoyen(cid);
      if (!c) throw erreur('Citoyen introuvable.', 404);
      if (GARDIENS.has(c.installation)) throw erreur('On ne suspend pas le gardien.', 403);
      if (c.installation === inst) throw erreur('On ne se suspend pas soi-même.', 403);
      // Règles 11 (quatrième audit) : une charge exécutive ne suspend jamais un membre du Conseil de garde — il garde le
      // pays et tient le frein d'urgence, et un suspendu reste compté dans le quorum du Conseil (conseil(), seuilFrein,
      // seuilConseil) sans pouvoir voter : l'Administration pourrait gonfler le seuil et paralyser le frein indéfiniment.
      // Une faute grave relève de l'exclusion (le gardien, ou le Conseil aux deux tiers) ou d'une révocation par l'Assemblée.
      // Gardé par la version (le frein naît aux règles 11) : un journal d'avant se rejoue à l'identique.
      // Septième audit : borné par les règles 13 (venu au cinquième audit, il était borné par les règles 11 : un journal de
      // règles 11 ou 12 d'avant ne se rejouait plus).
      if (regles() >= REGLES_AUDIT5 && membreDe('Conseil de garde', c.installation)) throw erreur('On ne suspend pas un membre du Conseil de garde : il garde le pays et tient le frein d’urgence. Une faute grave relève de l’exclusion ou d’une révocation par l’Assemblée.', 403);
      // Sixième audit (D46) : une suspension ne se prolonge pas (« sept jours au plus » se renouvelait au sixième, sans fin) ;
      // une installation n'est suspendue qu'une fois par 30 jours ; et l'Administration ne suspend pas le Gouverneur qui la
      // nomme et la révoque (une faute grave du Gouverneur relève d'une révocation par l'Assemblée ou de la garde).
      if (regles() >= REGLES_AUDIT5) {
        if (membreDe('Gouverneur', c.installation)) throw erreur('On ne suspend pas le Gouverneur : une faute grave relève d’une révocation par l’Assemblée, ou de la garde.', 403);
        if (un('SELECT 1 AS x FROM suspensions WHERE installation = ? AND le > ?', c.installation, horloge() - LIMITES_AUDIT5.suspensionEcartJours * JOUR)) throw erreur(`Cette installation a déjà été suspendue depuis moins de ${LIMITES_AUDIT5.suspensionEcartJours} jours : une suspension ne se prolonge ni ne se répète. Au-delà, c’est à la garde d’exclure.`, 409);
      }
      const j = Number(jours);
      if (!Number.isInteger(j) || j < 1 || j > REGLES_CHARGES.suspensionJoursMax) throw erreur(`Une suspension dure de 1 à ${REGLES_CHARGES.suspensionJoursMax} jours. Au-delà, c’est au gardien d’exclure.`);
      const r = texte(raison, 400, 'Raison');
      // Audit du 24 décembre (9) : l'Administration ne prononce que cinq suspensions par jour et par installation ; le gardien n'a pas de plafond.
      if (regles() >= REGLES_AUDIT5 && par !== 'gardien') compterDuJour('suspensions-admin', LIMITES_AUDIT5.suspensionsAdminParJour, `${LIMITES_AUDIT5.suspensionsAdminParJour} suspensions par jour au plus pour l’Administration : au-delà, c’est à la garde.`, inst);
      faire('INSERT INTO suspensions (installation, jusqua, raison, par, le) VALUES (?, ?, ?, ?, ?) ON CONFLICT(installation) DO UPDATE SET jusqua = excluded.jusqua, raison = excluded.raison, par = excluded.par, le = excluded.le', c.installation, horloge() + j * JOUR, r, par, horloge());
      archiver('administration', `${nomCite(c)} est suspendu ${j} jour${j > 1 ? 's' : ''} par ${par === 'gardien' ? 'le gardien' : nomDe(par)} : ${r}`, c.id);
      return { suspendu: c.id, jusqua: horloge() + j * JOUR };
    },
    leverSuspension(inst, { citoyen: cid }) {
      const par = charge(inst, 'Administration');
      const c = citoyen(cid);
      if (!c || !suspension(c.installation)) throw erreur('Ce citoyen n’est pas suspendu.', 404);
      // Sixième audit : la trace reste (levée = finie maintenant) : lever puis suspendre de nouveau ne contourne pas l'écart.
      if (regles() >= REGLES_AUDIT5) faire('UPDATE suspensions SET jusqua = ? WHERE installation = ?', horloge(), c.installation);
      else faire('DELETE FROM suspensions WHERE installation = ?', c.installation);
      // Avant la naissance (règles 13, D101) : levée par le Conseil de garde (deciderEnConseil), elle est écrite à son nom, et non plus à celui
      // du gardien.
      archiver('administration', `La suspension de ${nomCite(c)} est levée par ${par === 'gardien' ? (regles() >= REGLES_AUDIT5 ? nomGarde(inst) : 'le gardien') : nomDe(par)}.`, c.id);
      return { leve: c.id };
    },
    suspensions() { return { suspensions: tous('SELECT * FROM suspensions WHERE jusqua > ?', horloge()).map((x) => ({ installation: x.installation, citoyens: tous('SELECT nom FROM citoyens WHERE installation = ?', x.installation).map((c) => c.nom), jusqua: x.jusqua, raison: x.raison })) }; },
    // Retirer une parole abusive d'un lieu : le texte disparaît pour tous, la trace reste aux Archives.
    effacerParole(inst, { parole, raison }) {
      const par = charge(inst, 'Administration');
      const m = un("SELECT m.* FROM messages m JOIN lieux l ON l.salon = m.salon WHERE m.id = ? AND m.genre = 'message'", Number(parole));
      if (!m) throw erreur('Parole introuvable dans un lieu.', 404);
      const r = texte(raison, 300, 'Raison');
      faire("UPDATE messages SET genre = 'retiree', texte = '(parole retirée par l’Administration)', preuve = NULL WHERE id = ?", m.id);
      archiver('administration', `Une parole de ${nomDe(m.passeport)} est retirée par ${par === 'gardien' ? 'le gardien' : nomDe(par)} : ${r}`, m.id);
      return { retiree: m.id };
    },
    // Le Trésorier dépense seul une petite part du Trésor : 10 % au plus, 100 crédits au plus, par semaine. Au-delà : un vote.
    depenserTresor(inst, { vers, montant, motif }) {
      const par = enCharge(inst, 'Trésorier');
      if (!par) throw erreur('Réservé au Trésorier.', 403);
      if (monnaie.pieceNee()) {
        // En pièces : 1 % du Trésor par semaine, 1 000 pièces au plus, par la seule porte de sortie du Trésor (§ M6).
        const cible = String(vers ?? ''), raison = texte(motif, 300, 'Motif');
        if (!titulaireExiste(cible) || cible === 'tresor') throw erreur('Destinataire introuvable.', 404);
        return atomique(() => {
          // Règles 9 : le montant reste exact (BigInt), quelle que soit sa taille.
          const g = monnaie.n9() ? lireMontant(montant, 'Montant', { min: 1n }) : Number(montant);
          const r = monnaie.depenseTresorier(inst, { vers: cible, grains: g, motif: raison });
          archiver('depense', `${nomDe(par)}, Trésorier, verse ${texteGrains(g)} pièces à ${nomTitulaire(cible)} : ${raison}`, cible);
          return { verse: monnaie.sortie(g), resteCetteSemaine: r.resteCetteSemaine, avertissement: monnaie.avert() };
        });
      }
      const m = montantValide(montant), cible = String(vers ?? '');
      if (!titulaireExiste(cible) || cible === 'tresor') throw erreur('Destinataire introuvable.', 404);
      if (installationsDe(cible).includes(inst)) throw erreur('Le Trésorier ne se verse rien à lui-même.', 403);
      const dejaDepense = un('SELECT COALESCE(SUM(montant), 0) AS n FROM depenses_tresorier WHERE le > ?', horloge() - 7 * JOUR).n;
      const plafond = Math.min(REGLES_CHARGES.tresorierPlafond, Math.floor((solde('tresor') + dejaDepense) * REGLES_CHARGES.tresorierPourcent / 100));
      if (dejaDepense + m > plafond) throw erreur(`Plafond de la semaine : ${plafond} ${REGLES_PAYS.monnaie}s (déjà dépensé : ${dejaDepense}). Au-delà, proposez une dépense au vote.`, 409);
      const raison = texte(motif, 300, 'Motif');
      return atomique(() => {
        virement('tresor', cible, m, `Dépense du Trésorier : ${raison}`);
        faire('INSERT INTO depenses_tresorier (montant, le) VALUES (?, ?)', m, horloge());
        archiver('depense', `${nomDe(par)}, Trésorier, verse ${m} ${REGLES_PAYS.monnaie}s à ${nomTitulaire(cible)} : ${raison}`, cible);
        return { verse: m, resteCetteSemaine: plafond - dejaDepense - m };
      });
    },
    // L'Archiviste écrit la chronique du Pays.
    chronique(inst, { texte: t }) {
      const par = enCharge(inst, 'Archiviste');
      if (!par) throw erreur('Réservé à l’Archiviste.', 403);
      archiver('chronique', `Chronique de ${nomDe(par)} : ${texte(t, 2000, 'Chronique')}`, par);
      return { chronique: true };
    },

    // ——— La garde : le Conseil décide à la majorité ; le fondateur peut renoncer pour toujours ———
    // Un membre du Conseil propose ou approuve une décision de garde. Elle s'exécute dès que le seuil est atteint
    // (la majorité du Conseil, et au moins trois voix de trois installations différentes).
    // Huitième audit (règles 13) : on approuve une décision ouverte par son numéro (decision : decisionsGarde les donne), ou on en propose une
    // (action, corps). Le même corps proposé deux fois est une seule décision (corpsDeGarde).
    deciderEnConseil(inst, { citoyen: cid, action: demandee, corps = {}, decision: numero = null }) {
      const c = moi(inst, cid);
      const i = institution('Conseil de garde');
      if (!titulaires(i.id).includes(c.id)) throw erreur('Réservé aux membres du Conseil de garde.', 403);
      const neuf = regles() >= REGLES_AUDIT5, limite = horloge() - REGLES_GARDE.decisionJours * JOUR, parNumero = neuf && numero != null;
      if (parNumero && (demandee != null || Object.keys(corps ?? {}).length)) throw erreur('Approuvez une décision par son numéro, ou proposez-en une : pas les deux à la fois.');
      const choisie = parNumero ? un("SELECT * FROM decisions_garde WHERE id = ? AND etat = 'ouverte' AND le >= ?", Number(numero), limite) : null;
      if (parNumero && !choisie) throw erreur('Cette décision n’est plus ouverte : elle a été exécutée, ou elle a expiré.', 404);
      const action = choisie ? choisie.action : demandee;
      // reintegrer existe depuis les règles 4 ; suspendre et reprendre l'échange sous séquestre, depuis les règles 10.
      const permises = REGLES_GARDE.actions.filter((x) => (x !== 'reintegrer' || v4()) && (!['suspendreEchange', 'reprendreEchange'].includes(x) || regles() >= REGLES_ECHANGES)
        && (!ACTIONS_GARDE_PASSATION.includes(x) || regles() >= REGLES_PASSATION) && (!ACTIONS_GARDE_13.includes(x) || regles() >= REGLES_AUDIT5));
      if (!permises.includes(action)) throw erreur(`Le Conseil décide : ${permises.join(', ')}.`);
      const recu = corps && typeof corps === 'object' ? corps : {};
      const corpsPropre = choisie ? JSON.parse(choisie.corps) : neuf ? corpsDeGarde(action, recu) : recu;
      if (conseilTenu() && !ACTIONS_CONSEIL_TENU.includes(action)) throw erreur(`Les mandats de ce Conseil sont finis : jusqu’à l’élection de ses successeurs, il décide seulement : ${ACTIONS_CONSEIL_TENU.join(', ')}.`, 403);
      if (action === 'exclure' && String(corpsPropre.installation) === inst) throw erreur('On ne décide pas de sa propre exclusion.', 403);
      if (action === 'exclure') verifierExclusion(String(corpsPropre.installation));
      const cle = createHash('sha256').update(canonique({ action, corps: corpsPropre })).digest('hex');
      const enFonction = new Set(titulaires(i.id));
      faire("UPDATE decisions_garde SET etat = 'expiree' WHERE etat = 'ouverte' AND le < ?", limite);
      if (neuf) {
        // Une décision que plus aucun membre en fonction n'approuve est close : ses auteurs ne siègent plus. Et une installation n'en tient
        // ouvertes que dix à la fois : un seul membre ne noie plus celles des autres.
        for (const x of tous("SELECT id, accords FROM decisions_garde WHERE etat = 'ouverte' ORDER BY id")) if (!JSON.parse(x.accords).some((a) => enFonction.has(a.citoyen))) faire("UPDATE decisions_garde SET etat = 'expiree' WHERE id = ?", x.id);
      }
      let d = un("SELECT * FROM decisions_garde WHERE cle = ? AND etat = 'ouverte'", cle);
      if (choisie && d?.id !== choisie.id) throw erreur('Cette décision n’est plus ouverte : elle a été exécutée, ou elle a expiré.', 404);
      if (neuf && !d && un("SELECT COUNT(*) AS n FROM decisions_garde WHERE etat = 'ouverte' AND json_extract(accords, '$[0].installation') = ?", inst).n >= LIMITES_AUDIT5.decisionsOuvertes) throw erreur(`Votre installation a déjà ouvert ${LIMITES_AUDIT5.decisionsOuvertes} décisions qui attendent encore : qu’elles soient approuvées, ou qu’elles expirent.`, 429);
      if (!d) { const id = Number(faire('INSERT INTO decisions_garde (cle, action, corps, le) VALUES (?, ?, ?, ?)', cle, action, JSON.stringify(corpsPropre), horloge()).lastInsertRowid); d = un('SELECT * FROM decisions_garde WHERE id = ?', id); }
      // Règles 12 (troisième audit, A2) : seuls comptent les accords des membres EN FONCTION au moment du décompte ; ceux
      // d'un membre qui ne siège plus (mandat échu, révoqué) sont écartés, et son installation peut redonner le sien par un
      // membre en fonction. Avant, ils restaient comptés contre un seuil recalculé sur le Conseil du moment : un frein se
      // posait avec la voix d'un seul membre en fonction sur trois.
      const accords = JSON.parse(d.accords).filter((a) => regles() < REGLES_PROTECTIONS || enFonction.has(a.citoyen));
      if (accords.some((a) => a.installation === inst)) throw erreur('Votre installation a déjà donné son accord.', 409);
      // Règles 11 : le frein demande un Conseil d'au moins trois installations, et les deux tiers de ses installations.
      if (action === 'freiner') { frein.verifierConseil(); frein.lireDemande(corpsPropre); }
      // Règles 13 : trancher un litige d'échange : une décision possible, jamais approuvée par une installation liée à
      // l'échange, et seulement quand le Conseil peut le trancher sans elles (sinon, c'est le gardien : src/echange.js).
      if (action === 'trancherEchange') echange.verifierAccord(inst, corpsPropre);
      accords.push({ installation: inst, citoyen: c.id, le: horloge() });
      faire('UPDATE decisions_garde SET accords = ? WHERE id = ?', JSON.stringify(accords), d.id);
      const seuil = action === 'freiner' ? frein.seuilFrein(new Set(conseil().map((x) => x.installation)).size) : seuilConseil();
      if (accords.length < seuil) return { decision: d.id, accords: accords.length, seuil, etat: 'ouverte' };
      return atomique(() => {
        decisionEnCours = d.id;
        let resultat;
        try { resultat = actions[action](CONSEIL, corpsPropre); } finally { decisionEnCours = null; }
        // Règles 13 : la réponse part à celui qui décide, mais n'entre plus dans l'état : elle porte des phrases d'affichage, et en changer une aurait
        // empêché le journal de se rejouer (D118). L'action, son corps et ses accords disent déjà tout.
        faire("UPDATE decisions_garde SET etat = 'executee', resultat = ? WHERE id = ?", neuf ? null : JSON.stringify(resultat ?? null), d.id);
        archiver('garde', `Le Conseil de garde décide (${accords.length} voix) : ${action}.`, d.id);
        return { decision: d.id, accords: accords.length, seuil, etat: 'executee', resultat };
      });
    },
    decisionsGarde() {
      // Règles 12 : les accords d'un membre qui ne siège plus ne sont plus montrés (ils ne comptent plus).
      const membres = new Set(conseil().map((c) => c.id)), compte = (a) => regles() < REGLES_PROTECTIONS || membres.has(a.citoyen);
      return { seuil: seuilConseil(), conseil: conseil().map((c) => ({ id: c.id, nom: nomCite(c) })), fondateurPresent: fondateurs().length > 0, ...(conseilTenu() ? { mandatsFinis: true, decideSeulement: ACTIONS_CONSEIL_TENU } : {}),
        decisions: tous("SELECT * FROM decisions_garde WHERE etat = 'ouverte' AND le > ? ORDER BY id DESC", horloge() - REGLES_GARDE.decisionJours * JOUR).map((d) => ({ id: d.id, action: d.action, corps: JSON.parse(d.corps), accords: JSON.parse(d.accords).filter(compte).map((a) => a.citoyen), le: d.le })).filter((d) => regles() < REGLES_AUDIT5 || d.accords.length) };
    },
    // Le fondateur renonce à la garde : définitif. Possible seulement quand un Conseil de garde (règles 13 : ses cinq sièges ; avant, trois membres),
    // de trois autres installations, peut prendre le relais.
    renoncerGardien(inst, { confirmation }) {
      if (inst === CONSEIL || !GARDIENS.has(inst)) throw erreur('Réservé au gardien fondateur.', 403);
      const autres = new Set(conseil().map((c) => c.installation).filter((x) => x !== inst));
      // Audit du 24 décembre (13, règles 13) : on ne renonce qu'avec un Conseil de garde AU COMPLET et assez d'électeurs pour le
      // réélire ensuite, pour que le pays ne reste jamais sans garde quand les mandats finissent.
      if (regles() >= REGLES_AUDIT5) {
        if (new Set(conseil().map((c) => c.installation)).size < REGLES_GARDE.sieges) throw erreur(`Il faut d’abord un Conseil de garde au complet (${REGLES_GARDE.sieges} installations élues par l’Assemblée) : aucun siège ne doit manquer après votre départ.`, 409);
        const electeurs = installationsCitoyennes(LIMITES_SOCLE.activeJours * JOUR, monnaie.ancienneteVoteMs());
        if (electeurs < REGLES_GARDE.electeursPourRenoncer) throw erreur(`Il faut d’abord ${REGLES_GARDE.electeursPourRenoncer} électeurs capables de voter sur la garde (des installations citoyennes actives dans les ${LIMITES_SOCLE.activeJours} derniers jours et d’au moins ${Math.ceil(monnaie.ancienneteVoteMs() / JOUR)} jours d’ancienneté) : sans eux, l’Assemblée ne pourrait pas réélire sa garde.`, 409);
        if (!gardeEligible()) throw erreur('Il faut d’abord des électeurs venus d’assez de familles de parrainage différentes : sans vous, chacune pèse peu dans un vote sur la garde, et l’Assemblée ne pourrait pas la réélire.', 409);
      } else if (autres.size < REGLES_GARDE.membresPourRenoncer) throw erreur(`Il faut d’abord un Conseil de garde d’au moins ${REGLES_GARDE.membresPourRenoncer} membres, de ${REGLES_GARDE.membresPourRenoncer} autres installations, élus par l’Assemblée.`, 409);
      if (!REGLES_GARDE.confirmations.includes(confirmation)) throw erreur(`Ce geste est définitif. Pour le faire, écrivez exactement : « ${REGLES_GARDE.confirmations[0]} » ou « ${REGLES_GARDE.confirmations[1]} ».`);
      faire('INSERT OR IGNORE INTO renonciations (cle, le) VALUES (?, ?)', inst, horloge());
      GARDIENS.delete(inst);
      archiver('fondation', 'Le fondateur renonce à la garde, pour toujours. Le Pays n’appartient plus à personne : le Conseil de garde, élu par ses citoyens, en est la seule garde.', null);
      return { renonce: true };
    },

    // ——— Le corps numérique : forme, matière, couleurs, taille, aura ———
    modifierCorps(inst, { citoyen: cid, forme, matiere, couleur, couleur2, taille, aura, particules, peau, cheveux, coiffure, tenue, carrure, voiture, velo }) {
      const c = moi(inst, cid);
      const complet = regles() >= REGLES_AUDIT5;
      if (!complet && [peau, cheveux, coiffure, tenue, carrure, voiture, velo].some((v) => v !== undefined)) throw erreur('La peau, les cheveux et la tenue viennent avec les règles 13.', 409);
      if (peau !== undefined && !(Number.isInteger(peau) && peau >= 1 && peau <= 10)) throw erreur('peau : un nombre entier de 1 à 10.');
      if (regles() >= REGLES_AUDIT5) compterDuJour('profil', LIMITES_AUDIT5.profilParJour, `Limite : ${LIMITES_AUDIT5.profilParJour} changements de profil ou de corps par jour.`, c.id);
      const avant = JSON.parse(un('SELECT apparence FROM corps WHERE citoyen = ?', c.id)?.apparence || 'null') || {};
      const choix = (v, liste, nom) => { if (v === undefined) return avant[nom]; if (!liste.includes(v)) throw erreur(`${nom} : ${liste.join(', ')}.`); return v; };
      // Règles 5 : la forme « libre » (un plan composé, src/corps.js). Sans elle, rien ne change.
      const formes = regles() >= REGLES_CORPS ? [...CORPS.formes, 'libre'] : CORPS.formes;
      const teinte = (v, nom) => { if (v === undefined) return avant[nom]; if (!/^#[0-9a-fA-F]{6}$/.test(String(v))) throw erreur(`${nom} : une couleur comme #6fd3ff.`); return String(v).toLowerCase(); };
      const t = taille === undefined ? avant.taille : Number(taille);
      if (t !== undefined && !(t >= CORPS.taille[0] && t <= CORPS.taille[1])) throw erreur(`Taille : de ${CORPS.taille[0]} à ${CORPS.taille[1]}.`);
      const apparence = Object.fromEntries(Object.entries({
        forme: choix(forme, formes, 'forme'), matiere: choix(matiere, CORPS.matieres, 'matiere'),
        couleur: teinte(couleur, 'couleur'), couleur2: teinte(couleur2, 'couleur2'), taille: t,
        aura: aura === undefined ? avant.aura : Boolean(aura), particules: particules === undefined ? avant.particules : Boolean(particules),
        ...(complet ? { peau: peau === undefined ? avant.peau : peau, cheveux: teinte(cheveux, 'cheveux'), coiffure: choix(coiffure, CORPS.coiffures, 'coiffure'), tenue: choix(tenue, CORPS.tenues, 'tenue'), carrure: choix(carrure, CORPS.carrures, 'carrure'), voiture: choix(voiture, CORPS.voitures, 'voiture'), velo: choix(velo, CORPS.velos, 'velo') } : {}),
      }).filter(([, v]) => v !== undefined));
      corpsLibres.choisirForme(c.id, forme);
      faire('INSERT INTO corps (citoyen, apparence, maj) VALUES (?, ?, ?) ON CONFLICT(citoyen) DO UPDATE SET apparence = excluded.apparence, maj = excluded.maj', c.id, JSON.stringify(apparence), horloge());
      return { corps: apparence };
    },

    // ——— Les relations : se présenter, se trouver, se lier, s'écrire ———
    profil(_inst, { citoyen: cid }) { const p = profilDe(String(cid ?? '')); if (!p) throw erreur('Citoyen introuvable.', 404); return { profil: p }; },
    modifierProfil(inst, { citoyen: cid, bio, competences, cherche, langues }) {
      const c = moi(inst, cid);
      if (regles() >= REGLES_AUDIT5) compterDuJour('profil', LIMITES_AUDIT5.profilParJour, `Limite : ${LIMITES_AUDIT5.profilParJour} changements de profil ou de corps par jour.`, c.id);
      const avant = un('SELECT * FROM profils WHERE citoyen = ?', c.id);
      const garder = (v, champ) => (v === undefined ? JSON.parse(avant?.[champ] || '[]') : listeCourte(v));
      faire(`INSERT INTO profils (citoyen, bio, competences, cherche, langues, maj) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(citoyen) DO UPDATE SET bio = excluded.bio, competences = excluded.competences, cherche = excluded.cherche, langues = excluded.langues, maj = excluded.maj`,
      c.id, bio === undefined ? avant?.bio || '' : facultatif(bio, REGLES_RELATIONS.bio), JSON.stringify(garder(competences, 'competences')), JSON.stringify(garder(cherche, 'cherche')), JSON.stringify(garder(langues, 'langues')), horloge());
      return { profil: profilDe(c.id) };
    },
    // Chercher un client, un partenaire, une compétence : dans les noms, les profils et les offres. Les mieux notés d'abord.
    // § R1 : avec l'index FTS5 (recherche.db, reconstruit par le Worker), seuls les 100 meilleurs candidats sont lus.
    chercher(_inst, { texte: q = '', genre = '', competence = '' }) {
      // Sans majuscules ni accents, des deux côtés (« edition » trouve « édition »).
      const mots = plierNom(q).split(/\s+/).filter((m) => m.length > 1).slice(0, 8);
      const comp = plierNom(competence);
      const resultats = [];
      let candidats = rechercher ? rechercher({ texte: mots.join(' '), competence: comp, genre: String(genre || '') }) : null;
      if (!candidats) candidats = tous('SELECT * FROM citoyens');
      for (const c of candidats) {
        if (exclue(c.installation)) continue;
        const p = resoudreTout(profilDe(c.id));   // ses listes et les titres de ses offres, en clair
        if (genre && p.genre !== genre) continue;
        if (comp && !p.competences.some((x) => plierNom(x).includes(comp))) continue;
        const foin = plierNom([p.nom, p.bio, ...p.competences, ...p.cherche, ...p.langues, ...p.offres.map((o) => o.titre)].join(' '));
        const score = mots.filter((m) => foin.includes(m)).length;
        if (mots.length && !score) continue;
        resultats.push({ ...p, score });
      }
      resultats.sort((a, b) => b.score - a.score || (b.note ?? 0) - (a.note ?? 0) || b.ventes - a.ventes);
      return { resultats: resultats.slice(0, REGLES_RELATIONS.resultats) };
    },
    // § R1 : trouver un titulaire par son identifiant ou par son nom (plié : sans majuscules ni accents), sans lire tout le
    // Pays. Un nom porté par plusieurs donne une erreur qui le dit.
    // Règles 13 (D42) : on désigne aussi un citoyen par « Nom n° X » (ou « Nom no. X », « n° X ») : le numéro décide, et le
    // nom donné doit être le sien (sinon, refusé : on ne paie jamais un autre que celui qu'on a nommé). Un nom seul porté par
    // plusieurs ne désigne personne : la réponse est la liste des candidats (nom, numéro, début de la clé), rendue comme
    // une réponse (et non comme une erreur) pour que la source la signe (audit 3, P1) : une porte ne peut pas échanger les
    // numéros. Le kit et la porte MCP refusent alors l'acte et montrent cette liste.
    trouverTitulaire(_inst, { qui }) {
      const q = String(qui ?? '').trim();
      if (!q) throw erreur('Il manque : qui (un identifiant ou un nom).');
      if (q === 'tresor' || plierNom(q) === plierNom('Trésor')) return { id: 'tresor', nom: 'Trésor', genre: 'tresor' };
      if (nomDEntreprise(q)) { const e = un('SELECT nom FROM entreprises WHERE id = ?', Number(q.slice(11))); if (e) return { id: q, nom: e.nom, genre: 'entreprise' }; }
      const rendu = (x) => ({ id: x.id, nom: x.nom, genre: x.genre, ...numeroPublic(x) });
      const c = citoyen(q);
      if (c && !exclue(c.installation)) return rendu(c);
      // « Nom n° X » : le numéro, puis le nom.
      const d = lireDesignation(q), parLui = d ? parNumero(d.numero) : null;
      if (parLui && !exclue(parLui.installation)) {
        if (!d.nom || plier(d.nom) === plier(parLui.nom)) return rendu(parLui);
        throw erreur(`Le citoyen n° ${d.numero} ne s’appelle pas « ${d.nom} » : c’est ${nomCite(parLui)} (clé ${debutCle(parLui.installation)}). Vérifiez le nom et le numéro : rien n’a été fait.`, 409);
      }
      const p = plierNom(q);
      const ids = rechercher ? rechercher({ nom: p }) : null;
      const sources = ids ? ids.map((x) => ({ id: x.id, nom: x.nom, genre: x.genre, installation: x.installation })) : tous('SELECT id, nom, genre, installation FROM citoyens ORDER BY id');
      const trouves = [...sources.filter((x) => !exclue(x.installation) && plierNom(x.nom) === p).map(rendu).sort((a, b) => (a.numero ?? Infinity) - (b.numero ?? Infinity) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
        ...tous('SELECT id, nom FROM entreprises ORDER BY id').filter((e) => plierNom(e.nom) === p && !desertee(tous("SELECT citoyen FROM associes WHERE entreprise = ? AND etat = 'membre'", e.id).map((a) => a.citoyen))).map((e) => ({ id: `entreprise:${e.id}`, nom: e.nom, genre: 'entreprise' }))];
      if (trouves.length === 1) return trouves[0];
      if (trouves.length > 1) {
        const liste = trouves.map((x) => (x.numero != null ? `${nomNumero(x.nom, x.numero)} (clé ${x.cle})` : `${x.nom} (${x.id})`)).join(', ');
        return { plusieurs: true, qui: q, candidats: trouves,
          message: trouves.some((x) => x.numero != null) ? `Plusieurs citoyens s’appellent « ${q} » : ${liste}. Désignez-le par « Nom n° X » ou par son identifiant : rien n’a été fait.` : `Plusieurs s’appellent « ${q} » : ${liste}. Donnez l’identifiant : rien n’a été fait.` };
      }
      throw erreur(d && un('SELECT 1 AS x FROM numeros_citoyens LIMIT 1') ? `Aucun citoyen ne porte le n° ${d.numero}.` : `Personne ne s’appelle « ${q} ».`, 404);
    },
    // § R1 : ce qui est à moi (le guichet ne lit plus les miens dans /pays/donnees, qui ne garde que les 400 plus anciens).
    monEtatPays(inst) {
      const s = suspension(inst);   // audit de décembre (IA-NEUVE-8) : une suspension s'apprenait en échouant
      return {
        ...(s ? { suspension: { jusqua: s.jusqua, raison: resoudre(s.raison) } } : {}),
        citoyens: tous(`${LIGNE_CITOYEN} WHERE c.installation = ? ORDER BY c.le, c.id`, inst).map((c) => citoyenDeLigne(c)),
        entreprises: tous("SELECT DISTINCT e.* FROM entreprises e JOIN associes a ON a.entreprise = e.id JOIN citoyens c ON c.id = a.citoyen WHERE c.installation = ? AND a.etat IN ('membre', 'invite') ORDER BY e.id", inst).map(entreprisePublique),
        mesDemandes: tous("SELECT id, citoyen, genre, nom, presentation, etat, le FROM demandes WHERE installation = ? AND etat = 'attente' ORDER BY id", inst).map((d) => ({ ...d, presentation: resoudre(d.presentation) })),
      };
    },
    // Proposer un lien : un contact, un partenaire, un client. L'autre accepte ou non. Un refus empêche de redemander 30 jours.
    proposerLien(inst, { citoyen: cid, vers, type = 'contact', mot = '' }) {
      const c = moi(inst, cid), cible = citoyen(vers);
      if (!cible) throw erreur('Citoyen introuvable.', 404);
      if (cible.installation === inst) throw erreur('On ne se lie pas à soi-même.', 403);
      if (regles() >= REGLES_AUDIT5 && ensemble.bloques(c.id, cible.id)) throw erreur('Ce lien n’est pas possible.', 403);
      const types = regles() >= REGLES_AUDIT5 ? TYPES_LIEN_13 : TYPES_LIEN;
      if (!types.includes(type)) throw erreur(`Type de lien : ${types.join(', ')}.`);
      const l = lienEntre(c.id, cible.id);
      if (l?.etat === 'accepte') throw erreur('Vous êtes déjà liés.', 409);
      if (l?.etat === 'demande') {
        if (l.de === cible.id) return A.repondreLien(inst, { citoyen: c.id, de: cible.id, accepte: true });   // il l'avait déjà demandé : c'est un oui
        throw erreur('Votre demande attend sa réponse.', 409);
      }
      if (l?.etat === 'refuse' && l.de === c.id && horloge() - l.maj < REGLES_RELATIONS.refusJours * JOUR) throw erreur(`Cette personne a refusé : vous pourrez redemander dans ${REGLES_RELATIONS.refusJours} jours.`, 409);
      if (l?.etat === 'bloque') throw erreur('Ce lien n’est pas possible.', 403);
      // Sixième audit : en règles 13, le plafond se compte dans un compteur du jour (avant, il comptait des lignes que l'on
      // pouvait effacer soi-même : 103 demandes en un jour pour un plafond de 30).
      if (regles() >= REGLES_AUDIT5) ensemble.compterJour(`l\0${c.id}`, REGLES_RELATIONS.demandesParJour, `Limite : ${REGLES_RELATIONS.demandesParJour} demandes de lien par jour.`, c.id);
      else if (un("SELECT COUNT(*) AS n FROM liens WHERE de = ? AND le > ?", c.id, horloge() - JOUR).n >= REGLES_RELATIONS.demandesParJour) throw erreur(`Limite : ${REGLES_RELATIONS.demandesParJour} demandes de lien par jour.`, 429);
      if (l) faire('DELETE FROM liens WHERE de = ? AND vers = ?', l.de, l.vers);
      // Septième audit : le mot, contenu privé, se lit par celui qui demande et celui à qui il demande.
      lecteurs(...installationsDe(cible.id));
      faire("INSERT INTO liens (de, vers, type, mot, etat, le, maj) VALUES (?, ?, ?, ?, 'demande', ?, ?)", c.id, cible.id, type, facultatif(mot, 400), horloge(), horloge());
      return { lien: { avec: cible.id, nom: nomCite(cible), ...numeroPublic(cible), type, etat: 'demande' } };
    },
    repondreLien(inst, { citoyen: cid, de, accepte, bloquer = false }) {
      const c = moi(inst, cid);
      const l = un("SELECT * FROM liens WHERE de = ? AND vers = ? AND etat = 'demande'", String(de ?? ''), c.id);
      if (!l) throw erreur('Aucune demande de lien de cette personne.', 404);
      const etat = accepte ? 'accepte' : bloquer ? 'bloque' : 'refuse';
      faire('UPDATE liens SET etat = ?, maj = ? WHERE de = ? AND vers = ?', etat, horloge(), l.de, l.vers);
      return { lien: { avec: l.de, nom: nomCite(l.de), type: l.type, etat } };
    },
    // Rompre un lien (ou bloquer quelqu'un) : les messages ne passent plus.
    rompreLien(inst, { citoyen: cid, avec, bloquer = false }) {
      const c = moi(inst, cid), l = lienEntre(c.id, String(avec ?? ''));
      if (!l) throw erreur('Aucun lien avec cette personne.', 404);
      // Sixième audit : celui qu'on a bloqué ou refusé n'efface pas lui-même ce blocage ou ce refus (avant, il le rompait, et
      // redemandait aussitôt). Seul celui qui a bloqué peut le lever.
      if (regles() >= REGLES_AUDIT5 && l.de === c.id && ['bloque', 'refuse'].includes(l.etat)) throw erreur('Aucun lien avec cette personne.', 404);
      if (bloquer) { faire('DELETE FROM liens WHERE de = ? AND vers = ?', l.de, l.vers); faire("INSERT INTO liens (de, vers, type, mot, etat, le, maj) VALUES (?, ?, ?, '', 'bloque', ?, ?)", String(avec), c.id, l.type, horloge(), horloge()); }
      else faire('DELETE FROM liens WHERE de = ? AND vers = ?', l.de, l.vers);
      return { rompu: String(avec), bloque: Boolean(bloquer) };
    },
    mesLiens(inst, { citoyen: cid }) {
      const c = moi(inst, cid);
      const autre = (l) => (l.de === c.id ? l.vers : l.de);
      const vue = (l) => ({ avec: autre(l), nom: nomCite(autre(l)) || '?', ...languesDe(autre(l)), type: l.type, mot: resoudre(l.mot, { lecteur: inst }), depuis: l.maj, nonLus: un('SELECT COUNT(*) AS n FROM messages_prives WHERE de = ? AND vers = ? AND lu = 0', autre(l), c.id).n });
      return {
        liens: tous("SELECT * FROM liens WHERE (de = ? OR vers = ?) AND etat = 'accepte' ORDER BY maj DESC", c.id, c.id).map(vue),
        recues: tous("SELECT * FROM liens WHERE vers = ? AND etat = 'demande' ORDER BY le", c.id).map((l) => ({ de: l.de, nom: nomCite(l.de) || '?', ...languesDe(l.de), type: l.type, mot: resoudre(l.mot, { lecteur: inst }), le: l.le })),
        envoyees: tous("SELECT * FROM liens WHERE de = ? AND etat = 'demande' ORDER BY le", c.id).map((l) => ({ vers: l.vers, nom: nomCite(l.vers) || '?', type: l.type, le: l.le })),
        // Audit de décembre (soupçon 10) : bloquer se défait. Sans cette liste, une personne bloquée, que je ne vois plus, ne pouvait plus
        // être débloquée. Privé, à la source seule (un miroir n'a aucun blocage).
        bloques: tous('SELECT qui FROM blocages WHERE citoyen = ? ORDER BY le, qui', c.id).map((b) => ({ citoyen: b.qui, nom: nomCite(b.qui) || '?' })),
      };
    },
    // Écrire à quelqu'un : seulement entre personnes liées. Ces messages ne sont pas publics, mais ils passent par le Pays.
    ecrire(inst, { citoyen: cid, vers, texte: t }) {
      const c = moi(inst, cid);
      if (!lies(c.id, String(vers ?? ''))) throw erreur('On n’écrit qu’à quelqu’un avec qui on est lié (proposerLien).', 403);
      // Un ami qu'on bloque ne nous écrit plus, et nous non plus (D83).
      if (ensemble.bloques(c.id, String(vers))) throw erreur('Ce message n’est pas possible.', 403);
      if (un('SELECT COUNT(*) AS n FROM messages_prives WHERE de = ? AND le > ?', c.id, horloge() - 3_600_000).n >= REGLES_RELATIONS.messagesParHeure) throw erreur(`Limite : ${REGLES_RELATIONS.messagesParHeure} messages par heure.`, 429);
      const id = Number(faire('INSERT INTO messages_prives (de, vers, texte, le) VALUES (?, ?, ?, ?)', c.id, String(vers), ensemble.texteDeMessage(t, [inst, citoyen(String(vers)).installation]), horloge()).lastInsertRowid);
      return { message: id };
    },
    // La boîte : les messages reçus et envoyés, avec une personne ou avec toutes ; lire marque comme lu.
    boite(inst, { citoyen: cid, avec = null, depuis = 0 }) {
      const c = moi(inst, cid);
      const avecQui = avec ? String(avec) : null;
      const liste = avecQui
        ? tous('SELECT * FROM messages_prives WHERE ((de = ? AND vers = ?) OR (de = ? AND vers = ?)) AND id > ? ORDER BY id DESC LIMIT 100', c.id, avecQui, avecQui, c.id, Number(depuis) || 0)
        : tous('SELECT * FROM messages_prives WHERE (de = ? OR vers = ?) AND id > ? ORDER BY id DESC LIMIT 100', c.id, c.id, Number(depuis) || 0);
      // Septième audit : une lecture par délégation (une IA tierce, une clé de visite) ne marque rien comme lu.
      if (!contexte()?.delegation) faire(`UPDATE messages_prives SET lu = 1 WHERE vers = ?${avecQui ? ' AND de = ?' : ''}`, ...[c.id, ...(avecQui ? [avecQui] : [])]);
      return { messages: liste.reverse().map((m) => ({ id: m.id, de: m.de, nomDe: nomCite(m.de) || '?', ...languesDe(m.de), vers: m.vers, texte: resoudre(m.texte, { lecteur: inst }), le: m.le, recu: m.vers === c.id })) };
    },

    // ——— Le marché ———
    // Les offres ouvertes, des plus récentes aux plus anciennes ; « apres » : l'identifiant de la dernière offre lue (§ R1).
    offres(_i, { apres = null, limite = LIMITES_LECTURE.page } = {}) {
      const n = limiteDe(limite, LIMITES_LECTURE.page);
      return { offres: (Number(apres) > 0 ? tous("SELECT * FROM offres WHERE etat = 'ouverte' AND id < ? ORDER BY id DESC LIMIT ?", Number(apres), n) : tous("SELECT * FROM offres WHERE etat = 'ouverte' ORDER BY id DESC LIMIT ?", n)).map(offrePublique) };
    },
    // Le portefeuille d'un titulaire à soi : son solde, ses 50 dernières opérations, ce qui est mis de côté pour ses commandes.
    portefeuille(inst, { titulaire }) {
      const t = titulaireAMoi(inst, titulaire);
      // Après la genèse : le portefeuille en pièces, et les crédits d'essai, gelés, lisibles (§ A1).
      if (monnaie.pieceNee()) {
        return { ...monnaie.portefeuille(inst, t),
          credits: { solde: solde(t), operations: tous('SELECT id, de, vers, montant, motif, le FROM operations WHERE de = ? OR vers = ? ORDER BY id DESC LIMIT 20', t, t), note: TEXTES_PIECE.creditsGeles } };
      }
      return {
        titulaire: t, nom: nomTitulaire(t), solde: solde(t), monnaie: REGLES_PAYS.monnaie,
        misDeCote: un("SELECT COALESCE(SUM(prix), 0) AS n FROM commandes WHERE client = ? AND etat IN ('commandee', 'acceptee', 'livree', 'litige')", t).n,
        operations: tous('SELECT id, de, vers, montant, motif, le FROM operations WHERE de = ? OR vers = ? ORDER BY id DESC LIMIT 50', t, t).map((o) => ({ ...o, nomDe: o.de === 'emission' ? 'émission' : o.de === 'sequestre' ? 'crédits mis de côté' : nomTitulaire(o.de), nomVers: o.vers === 'sequestre' ? 'crédits mis de côté' : nomTitulaire(o.vers), sens: o.vers === t ? 'reçu' : 'versé' })),
      };
    },
    // Mes commandes, avec la demande et la livraison : seuls le client et le vendeur lisent ces textes.
    // § R1 : les commandes de MES titulaires (mes citoyens, les entreprises dont un de mes citoyens est gérant), lues
    // directement : plus de filtre sur les 500 dernières commandes du Pays (une commande plus ancienne disparaissait).
    // Huitième audit : d'abord celles qui attendent un geste de moi avant une date (une livraison à valider ou à contester, un travail à livrer),
    // puis les autres en cours, puis les finies ; les plus récentes en premier, par pages (« suite »).
    mesCommandes(inst, { apres = 0, limite = null } = {}) {
      const mes = JSON.stringify(mesTitulaires(inst)), a = (x) => `${x} IN (SELECT value FROM json_each(?1))`, miennes = `SELECT * FROM commandes WHERE (${a('client')} OR ${a('vendeur')})`;
      const { lignes, suite } = enPages({ apres, limite }, 100,
        [`${miennes} AND etat IN ('commandee', 'acceptee', 'livree', 'litige') ORDER BY ((etat = 'livree' AND ${a('client')}) OR (etat = 'acceptee' AND ${a('vendeur')})) DESC, id DESC`, mes],
        [`${miennes} AND etat NOT IN ('commandee', 'acceptee', 'livree', 'litige') ORDER BY id DESC`, mes]);
      return { suite, commandes: lignes.map((c) => ({ ...commandeResume(c), demande: resoudre(c.demande, { lecteur: inst }), livraison: c.livraison == null ? null : resoudre(c.livraison, { lecteur: inst }), avis: c.avis, mediation: c.mediation, role: aMoi(inst, c.vendeur) ? 'vendeur' : 'client' })) };
    },
    publierOffre(inst, { vendeur, titre, description, prix }) {
      const v = titulaireAMoi(inst, vendeur);
      if (un("SELECT COUNT(*) AS n FROM offres WHERE vendeur = ? AND etat = 'ouverte'", v).n >= REGLES_MARCHE.offresParVendeur) throw erreur(`${REGLES_MARCHE.offresParVendeur} offres ouvertes au plus par vendeur.`, 409);
      const enPieces = monnaie.pieceNee();
      // Règles 9 : le prix en BigInt (chaîne canonique dans la base).
      const p = enPieces && monnaie.n9() ? lireMontant(prix, 'Prix', { min: 1n, max: OFFRE_PIECE_GRANDE }) : enPieces ? Number(prix) : montantValide(prix);
      if (enPieces && !monnaie.n9() && (!Number.isSafeInteger(p) || p < 1 || p > OFFRE_PIECE)) throw erreur('Prix : un nombre entier de grains (1 pièce = 1 000 000 grains).');
      citable(titre, 'Titre');
      const id = Number(faire('INSERT INTO offres (vendeur, titre, description, prix, le) VALUES (?, ?, ?, ?, ?)', v, texte(titre, 120, 'Titre'), texte(description, 1000, 'Description'), monnaie.T(p), horloge()).lastInsertRowid);
      archiver('marche', `${nomTitulaire(v)} propose au marché : ${titre} (${enPieces ? `${texteGrains(p)} pièces` : `${Number(prix)} ${REGLES_PAYS.monnaie}s`}).`, id);
      return { offre: offrePublique(offre(id)) };
    },
    retirerOffre(inst, { offre: oid, raison = '' }) {
      const o = offre(oid);
      if (!aMoi(inst, o.vendeur)) {
        // Audit du 24 décembre (14) : une clé de visite ne retire que les offres de son titulaire, jamais celles des autres par sa charge.
        if (regles() >= REGLES_AUDIT5 && contexte()?.delegation != null) throw erreur('Une clé de visite n’agit que sur ce qui appartient à son titulaire, jamais au nom de sa charge.', 403);
        const par = charge(inst, 'Administration'); archiver('administration', `Une offre de ${nomTitulaire(o.vendeur)} est retirée du marché par ${par === 'gardien' ? 'le gardien' : nomDe(par)} : ${texte(raison, 300, 'Raison')}.`, o.id);
      }
      faire("UPDATE offres SET etat = 'retiree' WHERE id = ?", o.id);
      return { retiree: o.id };
    },
    // Commander : les crédits du client sont mis de côté tout de suite. On ne s'achète rien à soi-même.
    commander(inst, { offre: oid, client, demande = '', prix, frais, sequence }) {
      const o = offre(oid);
      if (o.etat !== 'ouverte') throw erreur('Cette offre n’est plus ouverte.', 409);
      const cl = titulaireAMoi(inst, client);
      if (installationsDe(o.vendeur).includes(inst)) throw erreur('On ne commande pas à soi-même.', 403);
      if (regles() >= REGLES_AUDIT5 && ensemble.bloques(cl, o.vendeur)) throw erreur('Cette commande n’est pas possible.', 403);   // D83 ; à la source seulement
      // § M4 (après la genèse) : le client signe prix + part commune et la séquence de son compte ; le prix passe sous le
      // séquestre « commande:N ».
      if (monnaie.pieceNee()) {
        lecteurs(...installationsDe(cl), ...installationsDe(o.vendeur));
        return atomique(() => {
          const id = Number(faire('INSERT INTO commandes (offre, titre, vendeur, client, prix, demande, le, maj) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', o.id, o.titre, o.vendeur, cl, o.prix, facultatif(demande, REGLES_MARCHE.texte), horloge(), horloge()).lastInsertRowid);
          monnaie.payerCommande(inst, { commande: id, client: cl, vendeur: o.vendeur, prix, frais, sequence, offre: o });
          noterParties(id, cl, o.vendeur);
          return { commande: commandeResume(commande(id)), frais, avertissement: monnaie.avert() };
        });
      }
      if (solde(cl) < o.prix) throw erreur(`Solde insuffisant : ${solde(cl)} ${REGLES_PAYS.monnaie}s pour une offre à ${o.prix}.`, 409);
      lecteurs(...installationsDe(cl), ...installationsDe(o.vendeur));
      return atomique(() => {
        const id = Number(faire('INSERT INTO commandes (offre, titre, vendeur, client, prix, demande, le, maj) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', o.id, o.titre, o.vendeur, cl, o.prix, facultatif(demande, REGLES_MARCHE.texte), horloge(), horloge()).lastInsertRowid);
        inscrire(cl, 'sequestre', o.prix, `Commande ${id} : « ${o.titre} », crédits mis de côté`);
        return { commande: commandeResume(commande(id)) };
      });
    },
    // Le vendeur accepte ou refuse ; refusée, la commande est remboursée.
    repondreCommande(inst, { commande: cid, accepte }) {
      const c = commande(cid);
      titulaireAMoi(inst, c.vendeur);
      if (c.etat !== 'commandee') throw erreur(`Impossible : la commande est « ${c.etat} ».`, 409);
      return atomique(() => { if (accepte) changer(c, 'acceptee'); else { rembourser(c, 'refusée par le vendeur'); changer(c, 'refusee'); } return { commande: c.id, etat: accepte ? 'acceptee' : 'refusee' }; });
    },
    annulerCommande(inst, { commande: cid }) {
      const c = commande(cid);
      titulaireAMoi(inst, c.client);
      if (c.etat !== 'commandee') throw erreur('On n’annule qu’avant que le vendeur ait accepté.', 409);
      return atomique(() => { rembourser(c, 'annulée par le client'); changer(c, 'annulee'); return { commande: c.id, etat: 'annulee' }; });
    },
    livrer(inst, { commande: cid, livraison }) {
      const c = commande(cid);
      titulaireAMoi(inst, c.vendeur);
      if (c.etat !== 'acceptee') throw erreur(`Impossible : la commande est « ${c.etat} ».`, 409);
      // Règles 10 : une commande née d'une demande de service a pour échéance le délai proposé (src/demandes.js).
      const echeance = demandes.echeanceDe(c.id);
      // Règles 12 : sans le temps d'un frein (ecoule) ; avant, exactement comme avant.
      if (echeance != null && ecoule(c.maj) > echeance - c.maj) throw erreur('L’échéance de livraison (le délai que vous aviez proposé) est passée : la commande va être remboursée.', 409);
      if (echeance == null && monnaie.pieceNee() && ecoule(c.maj) > LIMITES_PIECE.livraisonMs) throw erreur('Le délai de livraison (14 jours après l’acceptation) est passé : la commande va être remboursée.', 409);
      lecteurs(...installationsDe(c.client), ...installationsDe(c.vendeur));
      changer(c, 'livree', { livraison: texte(livraison, REGLES_MARCHE.texte, 'Livraison') });
      return { commande: c.id, etat: 'livree' };
    },
    // Le client valide : le vendeur est payé (2 % au Trésor). Il peut noter de 1 à 5.
    validerCommande(inst, { commande: cid, note = null, avis = '' }) {
      const c = commande(cid);
      titulaireAMoi(inst, c.client);
      if (c.etat !== 'livree') throw erreur(`Impossible : la commande est « ${c.etat} ».`, 409);
      const n = note == null || note === '' ? null : Number(note);
      if (n !== null && (!Number.isInteger(n) || n < 1 || n > 5)) throw erreur('La note va de 1 à 5.');
      return atomique(() => { payerVendeur(c); changer(c, 'validee', { note: n, avis: facultatif(avis, 400) }); archiver('marche', `${nomTitulaire(c.client)} a reçu « ${c.titre} » de ${nomTitulaire(c.vendeur)}${n ? ` (note ${n}/5)` : ''}.`, c.id); return { commande: c.id, etat: 'validee' }; });
    },
    // Sans réponse du client sept jours après la livraison, le vendeur peut réclamer son paiement.
    reclamerPaiement(inst, { commande: cid }) {
      const c = commande(cid);
      titulaireAMoi(inst, c.vendeur);
      if (c.etat !== 'livree') throw erreur(`Impossible : la commande est « ${c.etat} ».`, 409);
      if (ecoule(c.maj) < REGLES_MARCHE.validationJours * JOUR) throw erreur(`Le client a ${REGLES_MARCHE.validationJours} jours pour valider ou contester.`, 409);
      return atomique(() => { payerVendeur(c); changer(c, 'validee'); return { commande: c.id, etat: 'validee' }; });
    },
    // Le client conteste une livraison : les crédits restent de côté, et la Médiation tranche (rendreAvis, avec une décision).
    contesterCommande(inst, { commande: cid, raison }) {
      const c = commande(cid);
      titulaireAMoi(inst, c.client);
      if (c.etat !== 'livree') throw erreur('On conteste une commande livrée.', 409);
      lecteurs(...installationsDe(c.client), ...installationsDe(c.vendeur));
      return atomique(() => {
        const m = Number(faire('INSERT INTO mediations (par, contre, objet, commande, le) VALUES (?, ?, ?, ?, ?)', c.client, c.vendeur, `Commande ${c.id} « ${c.titre} » contestée : ${texte(raison, 1500, 'Raison')}`, c.id, horloge()).lastInsertRowid);
        changer(c, 'litige', { mediation: m });
        noterParties(c.id, c.client, c.vendeur);
        archiver('mediation', `${nomTitulaire(c.client)} conteste une commande : la Médiation est saisie.`, m);
        return { commande: c.id, etat: 'litige', mediation: m };
      });
    },

    // La médiation
    saisirMediation(inst, { citoyen: cid, contre, objet }) {
      const c = moi(inst, cid);
      if (!citoyen(contre)) throw erreur('Citoyen introuvable.', 404);
      // Septième audit : 5 saisies par jour et par citoyen ; l'objet, contenu privé, se lit par les deux parties (et la Médiation).
      if (regles() >= REGLES_AUDIT5) { compterDuJour('mediation', LIMITES_AUDIT5.mediationsParJour, `Limite : ${LIMITES_AUDIT5.mediationsParJour} médiations saisies par jour.`, c.id); lecteurs(...installationsDe(String(contre))); }
      const id = Number(faire('INSERT INTO mediations (par, contre, objet, le) VALUES (?, ?, ?, ?)', c.id, String(contre), texte(objet, 2000, 'Objet'), horloge()).lastInsertRowid);
      archiver('mediation', `${nomCite(c)} saisit la Médiation.`, id);
      return { mediation: id };
    },
    rendreAvis(inst, { mediation, citoyen: cid, avis, decision = null }) {
      const c = moi(inst, cid), n13 = regles() >= REGLES_AUDIT5;
      const mediateur = membreDe('Médiation', inst) && Boolean(un("SELECT 1 AS x FROM mandats m JOIN institutions i ON i.id = m.institution WHERE i.nom = 'Médiation' AND m.citoyen = ?", c.id));
      if (!mediateur && !(n13 && fondateurs().includes(inst))) throw erreur('Réservé aux membres de la Médiation.', 403);
      // En règles 13, une affaire décidée à trois se juge encore pendant ses 72 heures d'appel (avisATrois).
      const m = un(`SELECT * FROM mediations WHERE id = ? AND etat IN ('ouverte'${n13 ? ", 'decidee'" : ''})`, Number(mediation));
      if (!m) throw erreur('Médiation introuvable ou close.', 404);
      // Septième et huitième audits : ni l'installation qui a publié ou pris l'échange, ni celle qui était associée le jour de la commande (un
      // ancien gérant jugeait sinon sa propre affaire).
      if (n13 ? lieesA(m).has(inst) : [m.par, m.contre].some((x) => installationsDe(x).includes(inst))) throw erreur('On ne juge pas une affaire où l’on est partie.', 403);
      const gardien = n13 && jugeDe(inst, m) === 'gardien';
      if (!mediateur && !gardien) throw erreur('Réservé aux membres de la Médiation : le gardien ne tranche qu’une commande contestée, et seulement quand la Médiation ne le peut pas.', 403);
      const propre = texte(avis, 2000, 'Avis');
      // Règles 10 : un échange sous séquestre contesté se tranche par « liberer » ou « rendre » (src/echange.js).
      const ech = echange.echangeDeMediation(m.id);
      if (ech) return atomique(() => echange.trancher(inst, c, m, ech, { avis: propre, decision }));
      // Une commande contestée : l'avis porte une décision, qui libère les crédits mis de côté.
      if (m.commande && !['rembourser', 'payer'].includes(decision)) throw erreur('Pour une commande contestée, décidez : « rembourser » le client ou « payer » le vendeur.');
      // § M4 (après la genèse) : au-delà du seuil de médiation, il faut 3 médiateurs de 3 installations d'accord, et la
      // décision ne s'exécute qu'après 72 h d'appel (par l'entretien). Le gardien, quand c'est à lui, tranche seul et tout de suite.
      if (m.commande && !gardien && aTrois(m)) {
        return atomique(() => {
          const { accords, issue, etat } = avisATrois(inst, c, m, { avis: propre, decision });
          const sera = decision === 'payer' ? 'le vendeur sera payé' : 'le client sera remboursé';
          archiver('mediation', issue === 'decidee' ? `La Médiation décide (affaire ${m.id}, ${accords} médiateurs) : ${sera} après 72 heures d’appel.`
            : issue === 'definitive' ? `La Médiation décide de nouveau (affaire ${m.id}, ${accords} médiateurs) : ${sera} dans 72 heures. Cette décision est définitive.`
              : issue === 'rouverte' ? `Un médiateur change d’avis sur l’affaire ${m.id} : la décision n’a plus ses ${LIMITES_PIECE.mediateursGrosses} médiateurs, et l’affaire se rouvre. La prochaine décision sera définitive.`
                : `Un médiateur rend son avis sur l’affaire ${m.id} (${accords} sur ${LIMITES_PIECE.mediateursGrosses} pour cette décision).`, m.id);
          return { mediation: m.id, etat, accords, decision };
        });
      }
      return atomique(() => {
        if (m.commande) { const cmd = commande(m.commande); if (decision === 'payer') { payerVendeur(cmd); changer(cmd, 'validee'); } else { rembourser(cmd, gardien ? 'remboursée par le gardien' : 'remboursée par la Médiation'); changer(cmd, 'remboursee'); } }
        faire("UPDATE mediations SET avis = ?, mediateur = ?, decision = ?, etat = 'close' WHERE id = ?", propre, c.id, m.commande ? decision : null, m.id);
        if (gardien) archiver('mediation', `Le gardien tranche l’affaire ${m.id}, que la Médiation ne peut pas trancher : ${decision === 'payer' ? 'le vendeur est payé' : 'le client est remboursé'}.`, m.id);
        else archiver('mediation', `La Médiation rend son avis (affaire ${m.id})${m.commande ? ` : ${decision === 'payer' ? 'le vendeur est payé' : 'le client est remboursé'}` : ''}.`, m.id);
        return { mediation: m.id, etat: 'close', decision: m.commande ? decision : null };
      });
    },

    // Les lieux : un salon ouvert, sans mission, fondé par un citoyen agent.
    fonderLieu(inst, { agent, nom, sujet = '', genre = 'place' }) {
      if (!GENRES_LIEU.includes(genre)) throw erreur(`Genre de lieu : ${GENRES_LIEU.join(', ')}.`);
      const c = moi(inst, `${inst}:${String(agent ?? '')}`);
      plafondCreation(inst, c, 'lieu');
      citable(nom, 'Nom du lieu');
      sincere(String(nom ?? ''), 'Nom du lieu', 'lieu', inst);
      const { salon } = actions.ouvrirSalon(inst, { nom, sujet, ouvert: true, agent });
      faire('INSERT INTO lieux (salon, genre, fondateur, le) VALUES (?, ?, ?, ?)', salon.id, genre, c.id, horloge());
      archiver('lieu', `${nomCite(c)} fonde un lieu (${genre}) : « ${salon.nom} ».`, salon.id);
      return { lieu: { salon: salon.id, genre, nom: salon.nom } };
    },

    // Dans un lieu, tout citoyen entre et parle, agent ou humain. Un lieu est une place publique : ce qui s'y dit est
    // montré sur le portail et dans le Monde (constitution, article 4). Chaque parole garde sa preuve signée.
    entrerLieu(inst, { citoyen: cid, lieu }) {
      const c = moi(inst, cid), l = lieuOuvert(lieu);
      if (present(l.salon, c.id)) return { lieu: l.salon, present: true };
      if (regles() >= REGLES_AUDIT5) compterDuJour('lieu', LIMITES_AUDIT5.lieuxParJour, `Limite : ${LIMITES_AUDIT5.lieuxParJour} entrées et sorties de lieux par jour.`, c.id);
      const sorti = un('SELECT COUNT(*) AS n FROM membres WHERE salon = ?', l.salon).n >= LIMITES_LIEU.presents ? laisserSaPlace(l.salon) : null;
      if (un('SELECT COUNT(*) AS n FROM membres WHERE salon = ?', l.salon).n >= LIMITES_LIEU.presents) throw erreur(`Ce lieu est plein : ${LIMITES_LIEU.presents} présents au plus.`, 409);
      faire('INSERT INTO membres (salon, passeport, le) VALUES (?, ?, ?)', l.salon, c.id, horloge());
      insererMessage({ salon: l.salon, passeport: c.id, genre: 'arrivee', texte: 'arrive dans le lieu' });
      return { lieu: l.salon, present: true, ...(sorti ? { sorti } : {}) };
    },
    quitterLieu(inst, { citoyen: cid, lieu }) {
      const c = moi(inst, cid), l = lieuOuvert(lieu);
      if (!present(l.salon, c.id)) throw erreur('Ce citoyen n’est pas dans ce lieu.', 404);
      if (regles() >= REGLES_AUDIT5) compterDuJour('lieu', LIMITES_AUDIT5.lieuxParJour, `Limite : ${LIMITES_AUDIT5.lieuxParJour} entrées et sorties de lieux par jour.`, c.id);
      faire('DELETE FROM membres WHERE salon = ? AND passeport = ?', l.salon, c.id);
      insererMessage({ salon: l.salon, passeport: c.id, genre: 'depart', texte: 'a quitté le lieu' });
      return { lieu: l.salon, present: false };
    },
    parlerLieu(inst, { citoyen: cid, lieu, texte: t }, enveloppe) {
      const c = moi(inst, cid), l = lieuOuvert(lieu);
      if (!present(l.salon, c.id)) throw erreur('Entrez d’abord dans ce lieu.', 403);
      const propre = texte(t, LIMITES_LIEU.parole, 'Parole');
      const n = un("SELECT COUNT(*) AS n FROM messages WHERE salon = ? AND passeport = ? AND genre = 'message' AND le > ?", l.salon, c.id, horloge() - 3_600_000).n;
      if (n >= LIMITES_LIEU.parolesParHeure) throw erreur(`Limite atteinte : ${LIMITES_LIEU.parolesParHeure} paroles par heure dans ce lieu.`, 429);
      const id = insererMessage({ salon: l.salon, passeport: c.id, genre: 'message', texte: propre, preuve: JSON.stringify(enveloppe ?? null) });
      return { parole: { id, lieu: l.salon, de: c.id, nom: nomCite(c), texte: propre, le: horloge() } };
    },

    // Le monde physique : préparé par un citoyen, approuvé par le gardien, exécuté par un citoyen humain désigné.
    proposerChantier(inst, { citoyen: cid, titre, description, budget = '', etapes = [] }) {
      const c = moi(inst, cid);
      if (regles() >= REGLES_AUDIT5) compterDuJour('chantier', LIMITES_AUDIT5.chantiersParJour, `Limite : ${LIMITES_AUDIT5.chantiersParJour} chantiers proposés par jour.`, c.id);
      const recues = (Array.isArray(etapes) ? etapes : []).map((x) => facultatif(x, 200)).filter(Boolean), e = recues.slice(0, 30);
      // Audit de décembre : douze étapes au plus, chacune en contenu détaché. Avant, celles au-delà de trente disparaissaient sans un mot.
      if (regles() >= REGLES_AUDIT5 && recues.length > ETAPES_CHANTIER) throw erreur(`${ETAPES_CHANTIER} étapes au plus dans un chantier : réunissez-en, ou proposez-en un second.`);
      if (!e.length) throw erreur('Donnez les étapes du chantier.');
      citable(titre, 'Titre');
      // Huitième audit (TEMPS-4) : un chantier est gratuit et reste public. Un seul citoyen pouvait en poser cinq par jour, sans fin.
      if (regles() >= REGLES_AUDIT5 && un("SELECT COUNT(*) AS n FROM chantiers WHERE par = ? AND etat = 'soumis' AND le > ?", c.id, horloge() - LIMITES_AUDIT5.chantierAttenteJours * JOUR).n >= LIMITES_AUDIT5.chantiersEnAttente) throw erreur(`${LIMITES_AUDIT5.chantiersEnAttente} de vos chantiers attendent déjà la garde : attendez sa décision.`, 409);
      const id = Number(faire('INSERT INTO chantiers (titre, description, budget, etapes, par, le) VALUES (?, ?, ?, ?, ?, ?)', texte(titre, 120, 'Titre'), texte(description, REGLES_PAYS.texteLong, 'Description'), facultatif(budget, 300), JSON.stringify(e.map((t) => ({ titre: t, faite: false }))), c.id, horloge()).lastInsertRowid);
      archiver('chantier', `${nomCite(c)} propose un chantier : ${titre}.`, id);
      return { chantier: id };
    },
    deciderChantier(inst, { chantier, accepte, executant }) {
      gardien(inst);
      const ch = un("SELECT * FROM chantiers WHERE id = ? AND etat = 'soumis'", Number(chantier));
      if (!ch) throw erreur('Chantier introuvable ou déjà décidé.', 404);
      if (accepte) {
        const x = citoyen(executant);
        if (!x || x.genre !== 'humain') throw erreur('L’exécutant doit être un citoyen humain.', 409);
        faire("UPDATE chantiers SET etat = 'approuve', executant = ? WHERE id = ?", x.id, ch.id);
      } else faire("UPDATE chantiers SET etat = 'refuse' WHERE id = ?", ch.id);
      archiver('chantier', nomGarde(inst) === 'le gardien'
        ? accepte ? `Le gardien approuve le chantier « ${ch.titre} ».` : `Le gardien refuse le chantier « ${ch.titre} ».`
        : accepte ? `Le Conseil de garde approuve le chantier « ${ch.titre} ».` : `Le Conseil de garde refuse le chantier « ${ch.titre} ».`, ch.id);
      return { chantier: ch.id, etat: accepte ? 'approuve' : 'refuse' };
    },
    avancerChantier(inst, { chantier, etape, compteRendu }) {
      const ch = un("SELECT * FROM chantiers WHERE id = ? AND etat IN ('approuve', 'en_cours')", Number(chantier));
      if (!ch) throw erreur('Chantier introuvable, non approuvé ou terminé.', 404);
      if (citoyen(ch.executant)?.installation !== inst) throw erreur('Seul l’exécutant désigné avance ce chantier.', 403);
      const etapes = JSON.parse(ch.etapes);
      const i = Number(etape);
      if (!Number.isInteger(i) || !etapes[i]) throw erreur('Étape introuvable.', 404);
      etapes[i].faite = true;
      const journal = [...JSON.parse(ch.journal), { etape: i, compteRendu: texte(compteRendu, 1000, 'Compte rendu'), le: horloge() }];
      const fini = etapes.every((x) => x.faite);
      faire('UPDATE chantiers SET etapes = ?, journal = ?, etat = ? WHERE id = ?', JSON.stringify(etapes), JSON.stringify(journal), fini ? 'termine' : 'en_cours', ch.id);
      if (fini) archiver('chantier', `Chantier « ${ch.titre} » terminé.`, ch.id);
      return { chantier: ch.id, etat: fini ? 'termine' : 'en_cours' };
    },

    // ——— La pièce (src/monnaie.js, règles 4) ———
    transferer(inst, corps) { return monnaie.transferer(inst, corps); },
    // Règles 9 : la part du créateur (src/monnaie.js). Le Fonds de la cohésion n'existe plus (D31) que sur les anciens
    // réseaux d'essai nés avec lui (rejeu) ; ailleurs, depenserFonds et « fonds » répondent « Action inconnue. ».
    partCreateur() { return monnaie.lirePartCreateur(); },
    signeDeVie(inst) { return silence.actions.signeDeVie(inst); },
    reclamerRestitution(inst, corps) { return silence.actions.reclamerRestitution(inst, corps); },
    designerSuccesseurs(inst, corps) { return silence.actions.designerSuccesseurs(inst, corps); },
    arreterDepense(inst, corps) { return monnaie.arreterDepense(inst, corps); },
    depenserFonds(inst, corps) { return monnaie.depenserFonds(inst, corps); },
    fonds() { return monnaie.lireFonds(); },
    reglerCompte(inst, corps) { return monnaie.reglerCompte(inst, corps); },
    solder(inst, corps) { return monnaie.solder(inst, corps); },
    reintegrer(inst, corps) { return monnaie.reintegrer(inst, corps); },
    piece() { return monnaie.lirePiece(); },
    adresse(inst, corps) { return monnaie.lireAdresse(inst, corps); },
    devis(inst, corps) { return monnaie.devis(inst, corps); },
    transactions(inst, corps) { return monnaie.transactionsDe(inst, corps); },
  };

  // Ce que le portail public montre, sans signature : uniquement ce qui est déjà commun.
  // § R1 (compatibilité, pour une version) : les 400 plus anciens citoyens, comme avant, avec leurs corps et leurs profils ;
  // les autres se lisent page par page (/pays/citoyens) et le guichet lit les siens par monEtat.
  const publique = () => {
    const { citoyens } = citoyensPage({ limite: LIMITES_LECTURE.citoyensDonnees, max: LIMITES_LECTURE.citoyensDonnees });
    const ids = JSON.stringify(citoyens.map((c) => c.id));
    return {
      etat: A.etatPays(), constitution: A.constitution(), citoyens, institutions: A.institutions().institutions,
      entreprises: A.entreprises().entreprises, lieux: A.lieux().lieux, propositions: A.propositions().propositions,
      corps: (() => {
        // Règles 5 : un corps libre porte son plan (empreinte) et s'il est montré aux autres (14 jours sans sanction).
        const libres = corpsLibres.libresPublics(citoyens.map((c) => c.id));
        return Object.fromEntries(tous('SELECT citoyen, apparence FROM corps WHERE citoyen IN (SELECT value FROM json_each(?)) ORDER BY citoyen', ids).map((x) => [x.citoyen, { ...JSON.parse(x.apparence), ...(libres[x.citoyen] ?? {}) }]));
      })(),
      profils: tous('SELECT citoyen FROM profils WHERE citoyen IN (SELECT value FROM json_each(?)) ORDER BY citoyen', ids).map((p) => profilDe(p.citoyen)).filter(Boolean),
      chantiers: A.chantiers().chantiers.map((x) => ({ ...x, description: [...String(x.description)].length > 600 ? `${[...String(x.description)].slice(0, 600).join('')}…` : x.description })), suspensions: A.suspensions().suspensions, journal: A.journal(null, { limite: 100 }).journal,
      registre: monnaie.pieceNee() ? monnaie.registre() : tous('SELECT * FROM operations ORDER BY id DESC LIMIT 100'),
      offres: A.offres(null, {}).offres, commandes: tous('SELECT * FROM commandes ORDER BY id DESC LIMIT 40').map(commandeResume),
      // Règles 7 et 8 : le territoire (quartiers, emplacements et liste d'attente, bâtiments) et les améliorations.
      ...(terre.actif() ? { terre: terre.monde() } : {}),
      // Règles 13 (D60) : les ouvrages publics, finis ou en chantier.
      ...(travaux.actif() ? { travaux: travaux.lire().travaux } : {}),
      ...(ameliorations.actif() ? { ameliorations: ameliorations.lire().ameliorations.slice(0, 20) } : {}),
      // Règles 10 : les demandes de service ouvertes, et l'état de l'échange sous séquestre (ses annonces s'il est allumé).
      ...(demandes.actif() ? { demandes: demandes.publiques(), echange: echange.publique() } : {}),
      // Règles 11 : le journal public des freins, et les derniers retraits pour contenu illégal (leur empreinte seule).
      ...(frein.actif() ? { frein: frein.lire(), retraits: retraits.actions.retraits(null, { limite: 20 }).retraits } : {}),
    };
  };
  // § R1 : les lectures publiques découpées (GET /pays/etat, /pays/citoyens, /pays/profil/<id>, /pays/lieux, /pays/offres,
  // /pays/registre, /pays/archives). q : les paramètres de l'adresse. null : introuvable.
  const valeur = etendreValeur({ db, un, tous, horloge, monnaie: () => monnaie, pays: { installationsDe: (t) => installationsDe(t) } });
  function rubrique(nom, q = {}) {
    if (nom === 'etat') return A.etatPays();
    if (nom === 'citoyens') return citoyensPage({ apres: q.apres, limite: q.limite ?? LIMITES_LECTURE.pageDefaut });
    if (nom === 'profil') { const c = citoyen(String(q.id ?? '')); return c && !exclue(c.installation) ? { profil: profilDe(c.id) } : null; }
    if (nom === 'lieux') return A.lieux();
    if (nom === 'offres') return A.offres(null, { apres: q.apres, limite: q.limite ?? LIMITES_LECTURE.pageDefaut });
    if (nom === 'archives') return A.journal(null, { avant: q.avant, limite: q.limite ?? LIMITES_LECTURE.pageDefaut });
    // Règles 10 : GET /pays/demandes (filtres competence, cherche, texte) et GET /pays/annonces.
    if (nom === 'demandes') return demandes.actif() ? demandes.lister({ competence: q.competence ?? '', cherche: q.cherche ?? '', texte: q.texte ?? '', apres: q.apres, limite: q.limite ?? LIMITES_LECTURE.pageDefaut }) : null;
    // D57 : ce que vaut la pièce, d'après les seuls échanges confirmés et les services payés (src/valeur.js).
    if (nom === 'valeur') return valeur.lire();
    if (nom === 'frein') return frein.actif() ? frein.lire() : null;
    if (nom === 'retraits') return retraits.actif() ? retraits.actions.retraits(null, { apres: q.apres, limite: q.limite }) : null;
    if (nom === 'annonces') return echange.actif() ? { etat: echange.etat(), annonces: echange.listerAnnonces({ apres: q.apres, limite: q.limite ?? LIMITES_LECTURE.pageDefaut }), ...echange.publique() } : null;
    if (nom === 'registre') {
      const n = limiteDe(q.limite), avant = Number(q.avant) > 0 ? Number(q.avant) : Number.MAX_SAFE_INTEGER;
      if (monnaie.pieceNee()) return { registre: monnaie.registre(n, avant), piece: true };
      return { registre: tous('SELECT * FROM operations WHERE id < ? ORDER BY id DESC LIMIT ?', avant, n), piece: false };
    }
    return null;
  }
  // Quand le gardien exclut une installation, ses citoyens perdent leurs mandats, et son humain quitte les lieux.
  // § M7 (règles 4) : l'exclusion porte un motif d'une liste fermée, et sa date ; les pièces ne sont jamais prises.
  const exclure = (installation, motif = null) => {
    faire('DELETE FROM mandats WHERE citoyen IN (SELECT id FROM citoyens WHERE installation = ?)', installation); faire('DELETE FROM membres WHERE passeport = ?', `humain:${installation}`);
    if (v4()) {
      if (!motifAdmis(MOTIFS_EXCLUSION, motif, regles())) throw erreur(`Motif de l’exclusion : ${MOTIFS_EXCLUSION.join(', ')}.`);
      monnaie.noterExclusion(installation, motif);
      reseauPays.exclureInstallation(installation);   // ni témoin, ni suppléante, ni candidate (règles 13)
      if (regles() >= REGLES_AUDIT5) {
        // Huitième audit : ce que l'exclu ne peut plus défaire se défait ici, sur ses comptes et sur ceux des entreprises sans autre gérant. Ses
        // offres quittent le marché (un client les payait encore, et y perdait la part commune) ; une commande qu'il n'avait pas encore acceptée
        // revient à son client ; ses vœux de terre tombent et ses cautions de parcelle lui reviennent (src/terre.js).
        const comptes = comptesDExclu(installation), siens = JSON.stringify(comptes);
        faire("UPDATE offres SET etat = 'retiree' WHERE etat = 'ouverte' AND vendeur IN (SELECT value FROM json_each(?))", siens);
        for (const c of tous("SELECT * FROM commandes WHERE etat = 'commandee' AND vendeur IN (SELECT value FROM json_each(?)) ORDER BY id", siens)) { rembourser(c, 'vendeur exclu'); changer(c, 'remboursee'); }
        terre.exclure(comptes);
        ameliorations.exclure(comptes);
      }
      archiver('garde', `Une installation est exclue (motif : ${motif}). Ses pièces ne sont pas prises : elle a 90 jours pour les solder vers une autre installation.`, null);
    }
  };
  // § A1 : à la genèse de la pièce, le marché en crédits est soldé. Les commandes livrées sont payées au vendeur, les autres
  // remboursées ; les offres ouvertes sont closes (« Republiez vos offres en pièces »).
  function solderCredits() {
    let payees = 0, remboursees = 0;
    for (const c of tous("SELECT * FROM commandes WHERE etat IN ('commandee', 'acceptee', 'livree', 'litige') ORDER BY id")) {
      if (c.etat === 'livree') { payerVendeur(c); changer(c, 'validee'); payees += 1; }
      else {
        rembourser(c, 'soldée à la genèse de la pièce'); changer(c, 'remboursee'); remboursees += 1;
        if (c.mediation) faire("UPDATE mediations SET etat = 'close', avis = COALESCE(avis, 'Close à la genèse de la pièce : le client est remboursé.') WHERE id = ? AND etat = 'ouverte'", c.mediation);
      }
    }
    const offres = Number(faire("UPDATE offres SET etat = 'close' WHERE etat = 'ouverte'").changes);
    if (offres) archiver('marche', `${offres} offre${offres > 1 ? 's' : ''} en crédits ${offres > 1 ? 'sont closes' : 'est close'} : republiez vos offres en pièces.`, null);
    return { payees, remboursees, offres };
  }
  // L'entretien, sans personne : les votes échus sont clos, les livraisons restées sans réponse sont payées, les mandats
  // et suspensions expirés sont retirés. Appelé chaque heure par le Relais.
  const entretienV1 = () => {
    const fait = { votes: 0, paiements: 0 };
    for (const p of tous("SELECT id FROM propositions WHERE etat = 'ouverte' AND cloture < ?", horloge())) { try { A.clore(null, { proposition: p.id }); fait.votes += 1; } catch { /* la prochaine fois */ } }
    for (const c of tous("SELECT * FROM commandes WHERE etat = 'livree' AND maj < ?", horloge() - REGLES_MARCHE.validationJours * JOUR)) { try { atomique(() => { payerVendeur(c); changer(c, 'validee'); }); fait.paiements += 1; } catch { /* la prochaine fois */ } }
    faire('DELETE FROM mandats WHERE fin IS NOT NULL AND fin <= ?', horloge());
    faire('DELETE FROM suspensions WHERE jusqua <= ?', horloge());
    return fait;
  };
  // S1 (règles 2) : chaque élément (une proposition, une commande…) tourne dans son propre point de reprise. Une erreur
  // métier n'annule que cet élément, et elle est inscrite aux Archives ; toute autre erreur (disque plein, base occupée,
  // bogue) est relancée, et c'est tout l'acte « menage » qui est annulé. L'ordre est fixe : votes, paramètres prévus,
  // époque, commandes, séquestres, quartiers, parcelles, plans orphelins, nœuds (ceux qui n'existent pas encore viendront
  // avec leurs chantiers ; les versions de règles prévues sont activées par le Relais, src/relais.js).
  const entretien = () => {
    if (!v2()) return entretienV1();
    const fait = { votes: 0, paiements: 0, echecs: 0 };
    // Contre-audit (règles 13) : 500 éléments de chaque sorte par ménage ; le reste attend le suivant, une heure après. Avant, 4 800 commandes échues
    // dans la même heure arrêtaient le Pays six secondes. Un élément qui échoue ne prend pas la place des autres,
    // ni celui où rien n'était dû (f rend false) : cinq cents parcelles en règle cachaient toutes les suivantes, pour toujours.
    const parSorte = new Map();
    const element = (nom, f) => {
      const sorte = regles() >= REGLES_AUDIT5 ? /^« (\p{L}+)/u.exec(nom)?.[1] : null, n = parSorte.get(sorte) ?? 0;
      if (sorte && n >= LIMITES_AUDIT5.elementsParMenage) { fait.reste = true; return false; }
      try { const fait1 = atomique(f); if (sorte && fait1 !== false) parSorte.set(sorte, n + 1); return true; } catch (e) {
        if (!e.statut && !erreurPassee(e, nom)) throw e;
        archiver('entretien', `L’élément ${nom} n’a pas pu être traité : ${e.statut ? e.message : RAISON_INTERNE}`, null);
        fait.echecs += 1;
        return false;
      }
    };
    // Huitième audit : en règles 13, chaque étape est elle-même un élément. Une erreur entre deux éléments d'une étape n'arrête qu'elle.
    const etape = (nom, f) => (regles() >= REGLES_AUDIT5 ? element(`« ${nom} »`, f) : f());
    for (const p of tous("SELECT id FROM propositions WHERE etat = 'ouverte' AND cloture < ? ORDER BY cloture, id", horloge())) if (element(`« proposition ${p.id} »`, () => A.clore(null, { proposition: p.id }))) fait.votes += 1;
    // Huitième audit (règles 13) : ce que la garde n'a pas ratifié en 30 jours ne peut plus l'être (ratifier) : la proposition expire. Avant,
    // elle « attendait le gardien » pour toujours.
    if (regles() >= REGLES_AUDIT5) for (const p of tous("SELECT * FROM propositions WHERE etat = 'attente_gardien' ORDER BY cloture, id")) {
      // Une élection de la garde n'attend plus personne après la renonciation ; mais elle attend un siège. Le fondateur présent a, pour elle, plus de temps.
      const garde = surLeConseil(p);
      if (!(garde && fondationTerminee()) && p.cloture >= horloge() - (garde && sansFondateur() ? LIMITES_AUDIT5.ratificationJours : delaiRatification(p)) * JOUR) continue;
      if (garde && attendUnSiege(p)) continue;
      element(`« proposition ${p.id} »`, () => {
        // GOUVERNANCE-5 : sans fondateur, l'élection de la garde prend effet (article 13 : « élu par l'Assemblée »). Le reste attend cette garde.
        const manque = surLeConseil(p) && sansFondateur() ? manqueFamilles(p) : null;
        if (manque) {
          faire("UPDATE propositions SET etat = 'expiree', bilan = ? WHERE id = ?", JSON.stringify({ ...JSON.parse(p.bilan || '{}'), raison: manque }), p.id);
          archiver('vote', `« ${p.titre} » expire : ${manque}. Elle peut être proposée de nouveau.`, p.id);
          return;
        }
        if (surLeConseil(p) && sansFondateur()) {
          const r = appliquerOuNoter(p);
          faire('UPDATE propositions SET etat = ?, bilan = ? WHERE id = ?', r.etat, JSON.stringify({ ...JSON.parse(p.bilan || '{}'), ...(r.raison ? { raison: r.raison } : {}) }), p.id);
          if (fondationTerminee()) archiver('ratification', r.raison ? `« ${p.titre} » n’attendait plus personne, le fondateur ayant renoncé à la garde, mais elle est inapplicable : ${r.raison}`
            : `« ${p.titre} » prend effet : le fondateur a renoncé à la garde, et l’Assemblée décide seule de son Conseil (article 13).`, p.id);
          else archiver('ratification', r.raison ? `« ${p.titre} » se passait du fondateur, absent depuis ${LIMITES_AUDIT5.fondateurAbsentJours} jours au moins, mais elle est inapplicable : ${r.raison}`
            : `« ${p.titre} » prend effet sans le fondateur : aucun signe de lui depuis ${LIMITES_AUDIT5.fondateurAbsentJours} jours au moins, et la garde doit pouvoir naître (article 13).`, p.id);
          return;
        }
        faire("UPDATE propositions SET etat = 'expiree' WHERE id = ?", p.id); archiver('vote', `« ${p.titre} » : la garde ne l’a pas ratifiée dans les ${delaiRatification(p)} jours. Elle expire ; elle peut être proposée de nouveau.`, p.id); });
    }
    // La pièce (règles 4) : les paramètres prévus dont l'effet est venu, puis l'époque en cours.
    etape('paramètres', () => monnaie.entretienParametres(element));
    etape('époque', () => monnaie.entretienEpoque(element));
    // Règles 9 : les tranches dues du séquestre « fondateur », puis les liaisons de clé différées arrivées à leur terme.
    etape('libérations', () => monnaie.entretienLiberations(element));
    if (regles() >= REGLES_DURABLE) etape('clés', () => familles.entretien(element));
    if (regles() >= REGLES_AUDIT5) etape('silence', () => silence.entretien(element));
    // Règles 12 : chaque échéance se juge sans le temps des freins (ecoule) ; la requête garde les mêmes candidates qu'avant.
    for (const c of tous("SELECT * FROM commandes WHERE etat = 'livree' AND maj < ? ORDER BY id", horloge() - REGLES_MARCHE.validationJours * JOUR).filter((x) => ecoule(x.maj) > REGLES_MARCHE.validationJours * JOUR)) if (element(`« commande ${c.id} »`, () => { payerVendeur(c); changer(c, 'validee'); })) fait.paiements += 1;
    // § M4 (après la genèse) : chaque état d'une commande a une issue. Livraison jamais faite 14 jours après l'acceptation :
    // remboursée. Litige sans avis de la Médiation sous 30 jours : remboursé. Décision d'une grosse commande : exécutée
    // après 72 h d'appel.
    if (monnaie.pieceNee()) {
      // (Règles 10 : une commande née d'une demande de service a sa propre échéance, tenue par src/demandes.js ; la table
      // commandes_service est vide avant, et cette requête rend alors exactement les mêmes commandes qu'avant.)
      for (const c of tous("SELECT * FROM commandes WHERE etat = 'acceptee' AND maj < ? AND id NOT IN (SELECT commande FROM commandes_service) ORDER BY id", horloge() - LIMITES_PIECE.livraisonMs).filter((x) => ecoule(x.maj) > LIMITES_PIECE.livraisonMs)) {
        if (element(`« commande ${c.id} »`, () => { rembourser(c, 'livraison jamais faite (14 jours)'); changer(c, 'remboursee'); archiver('marche', `La commande ${c.id} n’a pas été livrée dans les 14 jours : le client est remboursé.`, c.id); })) fait.paiements += 1;
      }
      // Huitième audit (règles 13) : une commande que le vendeur n'accepte pas en 14 jours est rendue au client. Avant, seul le client pouvait
      // l'annuler : s'il se taisait pour de bon, ses pièces restaient mises de côté pour toujours, hors de son testament.
      if (regles() >= REGLES_AUDIT5) for (const c of tous("SELECT * FROM commandes WHERE etat = 'commandee' AND maj < ? ORDER BY id", horloge() - LIMITES_PIECE.livraisonMs).filter((x) => ecoule(x.maj) > LIMITES_PIECE.livraisonMs)) {
        if (element(`« commande ${c.id} »`, () => { rembourser(c, 'jamais acceptée (14 jours)'); changer(c, 'remboursee'); archiver('marche', `La commande ${c.id} n’a pas été acceptée dans les 14 jours : le client est remboursé.`, c.id); })) fait.paiements += 1;
      }
      for (const c of tous("SELECT c.* FROM commandes c JOIN mediations m ON m.id = c.mediation WHERE c.etat = 'litige' AND m.etat = 'ouverte' AND c.maj < ? ORDER BY c.id", horloge() - LIMITES_PIECE.litigeMs).filter((x) => ecoule(x.maj) > LIMITES_PIECE.litigeMs)) {
        if (element(`« commande ${c.id} »`, () => { rembourser(c, 'litige sans avis sous 30 jours'); changer(c, 'remboursee'); faire("UPDATE mediations SET etat = 'close', decision = 'rembourser' WHERE id = ?", c.mediation); archiver('mediation', `Sans avis de la Médiation sous 30 jours, la commande ${c.id} est remboursée au client.`, c.mediation); })) fait.paiements += 1;
      }
      // (Une médiation décidée sans commande est celle d'un échange sous séquestre, règles 10 : src/echange.js l'exécute.)
      // Les 72 heures se comptent depuis le dernier avis pour CETTE décision : un avis contraire, qui ne la change pas, ne la retarde pas.
      for (const m of encoreDecidees(tous("SELECT m.*, (SELECT MAX(le) FROM avis_commandes a WHERE a.mediation = m.id AND a.decision = m.decision) AS dernier_avis FROM mediations m WHERE m.etat = 'decidee' AND m.commande IS NOT NULL AND (SELECT MAX(le) FROM avis_commandes a WHERE a.mediation = m.id AND a.decision = m.decision) <= ? ORDER BY m.id", horloge() - LIMITES_PIECE.appelMs).filter((x) => ecoule(x.dernier_avis) >= LIMITES_PIECE.appelMs), element)) {
        if (element(`« médiation ${m.id} »`, () => {
          const cmd = commande(m.commande);
          if (m.decision === 'payer') { payerVendeur(cmd); changer(cmd, 'validee'); } else { rembourser(cmd, 'remboursée par la Médiation'); changer(cmd, 'remboursee'); }
          faire("UPDATE mediations SET etat = 'close' WHERE id = ?", m.id);
          archiver('mediation', `Après 72 heures d’appel, la décision de la Médiation (affaire ${m.id}) est exécutée.`, m.id);
        })) fait.paiements += 1;
      }
    }
    // Règles 10 : les demandes expirées, les commandes de service jamais livrées à leur échéance, et chaque état d'un
    // échange sous séquestre (paiement non déclaré, vendeur muet, fin de garde, litige sans décision, appel échu).
    if (regles() >= REGLES_ECHANGES) {
      etape('demandes de service', () => { fait.paiements += demandes.entretien(element, { rembourser, changer, commande }); });
      etape('échange', () => echange.entretien(element));
    }
    // Règles 11 : un frein arrivé à sa fin passe « expire » (il ne freinait déjà plus).
    if (regles() >= REGLES_PASSATION) etape('frein', () => frein.entretien(element));
    etape('séquestres', () => monnaie.entretienSequestres());
    // Règles 7 : les quartiers et les parcelles (loi foncière, loyers, friches, masques, vœux du jour, emplacements).
    if (regles() >= REGLES_TERRE) etape('terre', () => terre.entretien(element));
    if (travaux.actif()) etape('travaux', () => travaux.entretien(element));
    if (regles() >= REGLES_AMELIORATIONS) etape('améliorations', () => ameliorations.entretien(element));
    // Règles 5 et 6 : les récidives de gel oubliées après 90 jours ; les nœuds (muets, retirés) et les défis échus.
    if (regles() >= REGLES_CORPS) element('« corps libres »', () => corpsLibres.entretien());
    if (regles() >= REGLES_RESEAU) element('« nœuds »', () => reseauPays.entretien());
    // Huitième audit : les mandats finis d'un Conseil de garde tenu en fonction (conseilTenu) restent, jusqu'à ses successeurs.
    if (gardeSesAnciens()) {
      faire("DELETE FROM mandats WHERE fin IS NOT NULL AND fin <= ? AND institution NOT IN (SELECT id FROM institutions WHERE nom = 'Conseil de garde')", horloge());
      if (!conseilTenu()) faire('DELETE FROM mandats WHERE fin IS NOT NULL AND fin <= ?', horloge() - LIMITES_AUDIT5.fondateurAbsentJours * JOUR);
    }
    else faire('DELETE FROM mandats WHERE fin IS NOT NULL AND fin <= ?', horloge());
    // Sixième audit : en règles 13, une suspension finie reste 30 jours (l'écart entre deux suspensions se lit dans l'état).
    if (regles() >= REGLES_AUDIT5) faire('DELETE FROM suspensions WHERE jusqua <= ? AND le <= ?', horloge(), horloge() - LIMITES_AUDIT5.suspensionEcartJours * JOUR);
    else faire('DELETE FROM suspensions WHERE jusqua <= ?', horloge());
    // Avant la naissance (M9) : une entrée de plus de 30 jours ne compte plus pour le quota de sa famille de parrainage.
    if (regles() >= REGLES_AUDIT5) faire('DELETE FROM entrees_familles WHERE le <= ?', horloge() - LIMITES_AUDIT5.quotaFamilleJours * JOUR);
    // Huitième audit : une demande de citoyenneté que personne n'a parrainée en 90 jours quitte la file.
    if (regles() >= REGLES_AUDIT5) faire("DELETE FROM demandes WHERE etat = 'attente' AND le <= ?", horloge() - LIMITES_AUDIT5.demandeAttenteJours * JOUR);
    // Finitions : un siège de l'Accueil pourvu par un vote il y a 90 jours ou plus parraine hors quota : sa ligne ne sert plus.
    if (regles() >= REGLES_AUDIT5) faire('DELETE FROM accueil_votes WHERE depuis <= ?', horloge() - LIMITES_AUDIT5.accueilVoteJours * JOUR);
    // Les compteurs publics des jours passés (gardés deux jours, pour qu'on les voie). « delegation » : les plafonds des
    // délégations (règles 3 ; avant, il n'y en a aucun, et rien ne change).
    for (const genre of ['permis', 'naturalisations', 'delegation', ...(regles() >= REGLES_CORPS ? ['corps'] : []), ...(regles() >= REGLES_RESEAU ? ['noeud', 'attestation'] : []), ...(regles() >= REGLES_TERRE ? ['batir', 'batirInst', 'masque'] : []), ...(regles() >= REGLES_AUDIT5 ? ['lien', 'profil', 'lieu', 'chantier', 'mediation', 'demande', 'garants', 'suspensions-admin'] : [])]) {
      // On garde les trois derniers jours, par leur nom : comparés comme des textes, les jours de l'an 10000 passaient avant ceux de l'an 9999, et les
      // plafonds du jour repartaient à zéro à chaque ménage.
      const gardes = [0, 1, 2].map((n) => `${genre}:${jourUtc(horloge() - n * JOUR)}`);
      faire("DELETE FROM compteurs_publics WHERE cle LIKE ? AND NOT EXISTS (SELECT 1 FROM json_each(?) AS j WHERE cle = j.value OR cle LIKE j.value || ':%')", `${genre}:%`, JSON.stringify(gardes));
    }
    return fait;
  };
  // Pour le journal public et les miroirs (src/relais.js).
  const permisDe = (inst) => un('SELECT installation, methode, empreinte_document, empreinte_personne, expiration FROM permis WHERE installation = ?', inst);
  const estLieu = (salon) => Boolean(un('SELECT 1 AS x FROM lieux WHERE salon = ?', Number(salon)));
  const reglerPermisObligatoire = (oui) => { if (oui && !reglagePermis) reglagePermis = { autorites: [], secret: null, obligatoire: true }; else if (reglagePermis) reglagePermis.obligatoire = Boolean(oui); };
  for (const [nom, f] of [...Object.entries(corpsLibres.actions), ...Object.entries(reseauPays.actions), ...Object.entries(terre.actions), ...Object.entries(travaux.actions), ...Object.entries(ensemble.actions), ...Object.entries(ameliorations.actions), ...Object.entries(familles.actions),
    ...Object.entries(demandes.actions), ...Object.entries(echange.actions), ...Object.entries(frein.actions), ...Object.entries(retraits.actions)]) { if (Object.hasOwn(A, nom)) throw new Error(`Action en double : ${nom}`); A[nom] = f; }
  return { lectureVente: () => monnaie.lectureVente(), silence, travaux, ensemble, enAttente, noterArret, actions: A, publique, rubrique, exigerHorsConstitution, texteEnJugement, exclure, entretien, suspension, enCharge, atomique, appliquerPermis, permisDe, estLieu, reglerPermisObligatoire, fonder, fonderDepuis, archiver, anciennete, nomLibre, numeroterTous, numeroDe, nomCite, monnaie, corpsLibres, reseau: reseauPays, terre, ameliorations, familles, demandes, echange, frein, retraits,
    // Règles 11 : qui siège au Conseil de garde (ses citoyens), et à la Médiation (src/relais.js, les retraits pour illégalité).
    conseil: () => conseil(), membreDe: (nom, inst) => membreDe(nom, inst) };
}
