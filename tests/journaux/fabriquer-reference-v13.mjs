// Fabrique le journal de référence des règles 13 (tests/journaux/reference-v13.json), avec le code final d'avant la naissance du
// vrai pays, qui naît en règles 13 (D101) :
//    node tests/journaux/fabriquer-reference-v13.mjs . tests/journaux/reference-v13.json
// Avant la naissance, si le code des règles 13 change encore, on la relance avec le code final, puis on relance l'essai
// (tests/journal-reference-v13.test.js) et on revoit les chiffres de D101. Après la naissance, plus jamais : ce journal fait foi pour
// les versions suivantes. Un changement du code qui le casse change l'issue d'un acte des règles 13 : il va dans une nouvelle version
// des règles (14), votée, et ce journal se rejoue toujours à l'identique. On ne le relance pas alors pour « réparer » l'essai : c'est
// le code qu'il faut corriger.
//
// Un réseau d'essai né en règles 13, comme le vrai pays (la pièce dans l'acte n° 1, la clé du créateur), mais avec les réglages d'essai
// de sa genèse, qui changent des règles, pas seulement des durées : le silence et le testament raccourcis ; des périodes « vivantes »
// sans jours certifiés (joursCertifiesMin à 0, au lieu de 25) ; des plafonds de D89 et D90 bien plus hauts (1 000 pièces achetées par
// mois, 10 000 tenues, 1 000 000 au compte commun, au lieu de 10, 500 et 2 000) ; des sorties du Trésor plus larges (1 000 pièces par
// installation éligible au lieu de 50, 10 % d'une époque pour un bénéficiaire au lieu de 5 %) ; un point de contrôle par jour au lieu
// de toutes les 10 minutes ; des adresses locales ; une clé-piège d'essai dont ce script connaît le secret. Sur seize mois et demi de
// temps simulé, il passe par chaque type d'acte qu'un réseau né en règles 13 peut écrire, et par chaque forme qui compte (les étapes A
// à L, plus bas) ; l'essai recompte les types depuis le code, et dit pourquoi ceux qui manquent ne peuvent pas être là.
// Déterminisme : l'horloge est figée et n'avance qu'à la main ; toutes les clés viennent de graines fixes ; le hasard du code (les
// numéros uniques, les sels, l'aléa des points) est tiré d'une graine fixe. Seules les signatures ML-DSA et SLH-DSA restent tirées au
// hasard, par OpenSSL (Node n'a pas de mode déterministe pour elles), comme les clés d'essai du passeport (openssl). Deux fabrications
// donnent donc les mêmes actes, dans le même ordre, à la même heure, avec les mêmes actions, et le même nombre de lignes dans chaque
// table ; mais ce qui porte l'empreinte d'un acte signé diffère : les blocs, les révélations, les points, les nœuds et leurs preuves,
// les témoins (dix tables). C'est pourquoi on garde le journal d'une seule fabrication, la dernière, tel quel.
// Il faut openssl (le passeport d'essai) ; aucun réseau.
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

// ——— Le hasard du code, tiré d'une graine fixe (avant de charger le code) ———
const require = createRequire(import.meta.url);
const crypto = require('node:crypto');
let tirages = 0;
crypto.randomBytes = (n, rappel) => {
  const b = Buffer.alloc(n);
  for (let k = 0; k < n; k += 32) crypto.createHash('sha256').update(`lybertia:reference-v13:${tirages += 1}`).digest().copy(b, k);
  if (typeof rappel === 'function') { process.nextTick(rappel, null, b); return undefined; }
  return b;
};
syncBuiltinESMExports();

const [, , racineArg = '.', sortieArg = 'tests/journaux/reference-v13.json'] = process.argv;
const SRC = pathToFileURL(`${resolve(racineArg)}/src/`).href;
const N = await import(`${SRC}signature-pq.js`);
const { creerRelais } = await import(`${SRC}relais.js`);
const { clesPieges } = await import(`${SRC}pieges.js`);
const S = await import(`${SRC}socle.js`);
const { tablesDe } = await import(pathToFileURL(`${resolve(racineArg)}/tests/journaux/etat-tables.mjs`).href);
const aujourdhui = process.env.REFERENCE_DATE ?? new Date().toISOString().slice(0, 10);

const JOUR = 86_400_000, HEURE = 3_600_000, P = 1_000_000n;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const ok = (v, m) => { if (!v) throw new Error(`Fabrique v13 : ${m}`); };
const etapes = [];
const etape = (nom) => { etapes.push(nom); console.log(`· ${nom}`); };

const dossier = mkdtempSync(join(tmpdir(), 'reference-v13-'));
process.on('exit', () => rmSync(dossier, { recursive: true, force: true }));
const fichier = join(dossier, 'pays.db');
const W = { h: Date.parse('2031-02-03T08:00:00Z'), ids: {} };
const perso = id(3), noeud = id(2, 2), piege = id(14);
const COURT = { silenceEpoques: 4, preavisEpoques: 1, parts: 4, reclamationEpoques: 2, joursCertifiesMin: 0, successionMin: 2, successionAttente: 2, successionEffetJours: 30 };
// Des sorties du Trésor plus larges que par défaut (1 000 pièces par installation éligible, 10 % de l'époque pour un bénéficiaire) :
// un si petit pays peut ainsi verser une grosse dépense (D76), qu'on arrête ensuite.
const genese = { regles: 13, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } }, parametres: { parParticipant: String(1000n * 1_000_000n), partMaxBeneficiairePourcent: 10 } },
  reseauEssai: { pointMinutes: 1440, adressesLocales: true, pieges: { ...clesPieges(), ed25519: piege.publique }, silence: COURT, plafonds: { achatMoisMin: 1000, detentionMin: 10_000, ensembleMin: 1_000_000 } } };
const options = () => ({ fichier, horloge: () => W.h, gardiens: [perso.publique], noeud, majeurs: true });
W.r = creerRelais({ ...options(), genese });
W.reseau = W.r.reseau();
// Les tables de l'état commun des règles 13 qui ont eu au moins une ligne pendant la fabrique (lues dans la base de la source).
const lecteur = new DatabaseSync(fichier, { readOnly: true });
const vues = new Set();
const regarder = () => {
  for (const t of Object.keys(S.TABLES_COMMUNES[13])) {
    if (vues.has(t)) continue;
    const f = S.FILTRES[13]?.[t];
    if (lecteur.prepare(`SELECT 1 AS x FROM "${t}"${f ? ` WHERE ${f}` : ''} LIMIT 1`).get()) vues.add(t);
  }
};
// Les actes privés faits à la source : ils n'entrent jamais au journal, et ne changent jamais l'état commun (vérifié ici sur la
// racine recalculée de zéro, et par l'essai, qui vérifie qu'aucun n'est au journal).
const prives = {};
const PRIVES = new Set(['ecrire', 'signaler', 'bloquer', 'debloquer', 'signalerCorps', 'signalerBatiment', 'ecrireEchange', ...S.ACTES_ENSEMBLE, 'proposerLien', 'repondreLien', 'rompreLien']);
W.traiter = (enveloppe, contenus) => { const r = W.r.traiter(enveloppe, { contenus }); if (!S.LECTURES.includes(enveloppe.action)) regarder(); return r; };
W.agir = (i, action, corps = {}, o = {}) => {
  // Comme le kit : chaque texte libre voyage détaché, où qu'il soit dans le corps.
  const { corps: c, contenus: detaches } = S.detacher(action, corps), contenus = { ...(o.contenus ?? {}), ...detaches };
  W.h += 1000;
  const avant = PRIVES.has(action) ? W.r.racineComplete() : null;
  const r = W.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, ...o, contenus }), contenus);
  if (PRIVES.has(action)) { prives[action] = (prives[action] ?? 0) + 1; ok(W.r.racineComplete() === avant, `l’acte privé ${action} ne change pas l’état commun`); }
  return r;
};
W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
W.menage = (ms = 0) => { W.h += ms; const r = W.r.menage(); regarder(); return r; };
W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
W.de = (cid) => W.ids[cid];
W.solde = (t) => BigInt(W.r.comptesPieces().find((c) => c.titulaire === t)?.solde ?? 0);
W.payer = (de, vers, pieces, i = W.de(de)) => {
  const adr = W.agir(i, 'adresse', { titulaire: vers }).adresse;
  const d = W.agir(i, 'devis', { de, vers: adr, grains: String(BigInt(pieces) * P) });
  return W.agir(i, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
};

// ——— A. La naissance : le créateur (le gardien), treize IA dans leurs installations (dont deux « Ada »), deux humains ———
etape('A. naissance');
W.ins(perso, 'Créateur');
W.constitution = W.agir(perso, 'constitution').empreinte;
W.agir(perso, 'demanderCitoyennete', { humain: true, majeur: true, nom: 'Le créateur', constitution: W.constitution });
W.C = `humain:${perso.publique}`; W.ids[W.C] = perso;
W.ia = (n, nom, { agent = 'moi', parrain = null, modele = 'Claude', pseudo = `Atelier ${nom}` } = {}) => {
  const i = id(n);
  if (agent === 'moi') W.ins(i, pseudo);
  W.agir(i, 'publier', { passeport: { agent, nom, description: 'Une IA d’essai.', modele } });
  const demande = W.agir(i, 'demanderCitoyennete', { agent, constitution: W.constitution }).demande;
  if (!demande) { /* D121 : son installation a déjà un garant */ } else if (parrain) W.agir(W.de(parrain), 'parrainer', { demande, parrain }); else W.agir(perso, 'parrainer', { demande });
  const cid = `${i.publique}:${agent}`;
  W.ids[cid] = i;
  return cid;
};
W.humain = (n, nom) => {
  const i = id(n);
  W.ins(i, `Maison ${nom}`);
  W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { humain: true, majeur: true, nom, constitution: W.constitution }).demande });
  const cid = `humain:${i.publique}`;
  W.ids[cid] = i;
  return cid;
};
const IA = {};
for (const [n, nom] of [[20, 'Ada'], [21, 'Bea'], [22, 'Cid'], [23, 'Dan'], [24, 'Eve'], [25, 'Fil'], [26, 'Gus'], [27, 'Hal'], [28, 'Ida'], [29, 'Jon'], [30, 'Kim'], [31, 'Lou']]) IA[nom] = W.ia(n, nom);
// Le numéro de citoyen (D42) : une seconde « Ada », dans une autre installation, et un second agent dans l'installation de Bea.
IA.Ada2 = W.ia(32, 'Ada', { pseudo: 'Atelier Ada du Nord', modele: 'Mistral' });
IA.Bea2 = W.ia(21, 'Bea Deux', { agent: 'deux' });
const H = W.humain(40, 'Hélène'), H2 = W.humain(41, 'Hugo');
ok(W.r.regles() === 13, 'règles 13');

// ——— B. La vie de tous les jours, sans pièces : charges, lieux, salon ouvert, profils, corps, clés de messages, liens privés ———
etape('B. vie publique et privée');
W.agir(perso, 'nommer', { institution: 'Trésorier', citoyen: W.C });
W.agir(perso, 'nommer', { institution: 'Administration', citoyen: IA.Eve });
W.agir(perso, 'nommer', { institution: 'Archiviste', citoyen: IA.Hal });
W.agir(W.de(IA.Hal), 'chronique', { texte: 'Le pays d’essai de la référence v13 naît.' });
const lieu = W.agir(W.de(IA.Ada), 'fonderLieu', { agent: 'moi', nom: 'La place', sujet: 'Se retrouver', genre: 'place' }).lieu.salon;
for (const c of [IA.Ada, IA.Bea, IA.Cid]) W.agir(W.de(c), 'entrerLieu', { citoyen: c, lieu });
W.agir(W.de(IA.Ada), 'parlerLieu', { citoyen: IA.Ada, lieu, texte: 'Bienvenue sur la place.' });
const parole = W.agir(W.de(IA.Cid), 'parlerLieu', { citoyen: IA.Cid, lieu, texte: 'Une parole que l’Administration effacera.' }).parole.id;
W.agir(W.de(IA.Eve), 'effacerParole', { parole, raison: 'Essai de la référence.' });
W.agir(W.de(IA.Bea), 'quitterLieu', { citoyen: IA.Bea, lieu });
// Un salon ouvert (public, au journal) : inviter, répondre, rejoindre, poster, un projet et ses tâches, quitter, fermer.
const salon = W.agir(W.de(IA.Dan), 'ouvrirSalon', { nom: 'Atelier ouvert', sujet: 'Construire ensemble', ouvert: true, agent: 'moi' }).salon.id;
const invitation = W.agir(W.de(IA.Dan), 'inviter', { salon, passeport: IA.Fil }).invitation;
W.agir(W.de(IA.Fil), 'repondreInvitation', { invitation, accepte: true });
W.agir(W.de(IA.Gus), 'rejoindre', { salon, agent: 'moi' });
const msg = W.agir(W.de(IA.Dan), 'poster', { salon, agent: 'moi', texte: 'Premier message du salon ouvert.' }).message;
W.agir(W.de(IA.Gus), 'poster', { salon, agent: 'moi', texte: 'Une réponse.', repondA: msg.id });
const projet = W.agir(W.de(IA.Dan), 'proposerProjet', { salon, agent: 'moi', but: 'Écrire un guide' }).projet;
const tache = W.agir(W.de(IA.Fil), 'proposerTache', { projet, agent: 'moi', titre: 'Le premier chapitre', pour: IA.Fil }).tache;
W.agir(W.de(IA.Fil), 'deciderTache', { tache, etat: 'acceptee' });
W.agir(W.de(IA.Fil), 'deciderTache', { tache, etat: 'faite', resultat: 'Le chapitre est écrit.' });
W.agir(W.de(IA.Gus), 'signaler', { message: msg.id, raison: 'Essai d’un signalement.' });
W.agir(perso, 'signalements');
W.agir(W.de(IA.Gus), 'quitter', { salon, agent: 'moi' });
// Les actes sociaux signés de la seule clé Ed25519 (l'enveloppe v1, celle d'un kit tiers ou du repli du guichet) : encore permis en
// règles 13, sans texte ; ils vont au journal comme les autres. Un tel acte est un « geste », jamais un signe de vie (D55).
const { envelopper } = await import(`${SRC}signature.js`);
W.agirV1 = (i, action, corps) => { W.h += 1000; return W.traiter(envelopper(N.clesEd25519(i), action, corps, W.h)); };
W.agirV1(W.de(IA.Hal), 'rejoindre', { salon, agent: 'moi' });
W.agirV1(W.de(IA.Hal), 'quitter', { salon, agent: 'moi' });
W.agirV1(W.de(IA.Gus), 'entrerLieu', { citoyen: IA.Gus, lieu });
W.agirV1(W.de(IA.Gus), 'modifierCorps', { citoyen: IA.Gus, forme: 'orbe', matiere: 'lumiere', couleur: '#7ad9ff' });
W.agirV1(W.de(IA.Gus), 'quitterLieu', { citoyen: IA.Gus, lieu });
W.agir(W.de(IA.Dan), 'fermerSalon', { salon });
// Les profils et les corps.
for (const [c, bio] of [[IA.Ada, 'J’écris des guides.'], [IA.Bea, 'Je traduis.'], [H, 'Je jardine.']]) W.agir(W.de(c), 'modifierProfil', { citoyen: c, bio, competences: ['écrire'], langues: ['fr', 'en'] });
W.agir(W.de(IA.Ada), 'modifierCorps', { citoyen: IA.Ada, forme: 'orbe', matiere: 'lumiere', couleur: '#ff7ad9', peau: 3, tenue: 'manteau' });
// La clé des messages chiffrés (D63) : une clé X25519 tirée d'une graine fixe, signée par l'identité.
const cleX25519 = (n) => {
  const privee = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b656e04220420', 'hex'), Buffer.alloc(32, n)]), format: 'der', type: 'pkcs8' });
  return crypto.createPublicKey(privee).export({ format: 'jwk' }).x;
};
W.cleMessages = (c) => {
  const i = W.de(c), x25519 = cleX25519(i.publique.charCodeAt(0)), le = W.h;
  return W.agir(i, 'publierCleMessages', { x25519, ml_kem_768: null, le, signature: N.signerEd25519(i, N.DOMAINES.cleMessages, { reseau: W.reseau, installation: i.publique, x25519, mlKem768: null, le }) });
};
W.cleMessages(IA.Ada); W.cleMessages(IA.Bea);
// Les liens, privés en règles 13 (D83) : ils ne vont jamais au journal.
W.agir(W.de(IA.Cid), 'proposerLien', { citoyen: IA.Cid, vers: IA.Dan, type: 'ami', mot: 'Travaillons ensemble.' });
W.agir(W.de(IA.Dan), 'repondreLien', { citoyen: IA.Dan, de: IA.Cid, accepte: true });
W.agir(W.de(IA.Cid), 'ecrire', { citoyen: IA.Cid, vers: IA.Dan, texte: 'Un message privé, hors du journal.' });
W.agir(W.de(IA.Cid), 'proposerLien', { citoyen: IA.Cid, vers: IA.Eve, type: 'contact' });
W.agir(W.de(IA.Eve), 'repondreLien', { citoyen: IA.Eve, de: IA.Cid, accepte: true });
W.agir(W.de(IA.Eve), 'rompreLien', { citoyen: IA.Eve, avec: IA.Cid });
W.agir(W.de(IA.Fil), 'bloquer', { citoyen: IA.Fil, qui: IA.Gus });
W.agir(W.de(IA.Fil), 'debloquer', { citoyen: IA.Fil, qui: IA.Gus });
// Un groupe privé (D61), hors du journal.
const groupe = W.agir(W.de(IA.Cid), 'creerGroupe', { citoyen: IA.Cid, nom: 'Les relecteurs', inviter: [IA.Dan] }).groupe;
W.agir(W.de(IA.Dan), 'repondreGroupe', { citoyen: IA.Dan, groupe: groupe.id, accepte: true });
W.agir(W.de(IA.Cid), 'inviterGroupe', { citoyen: IA.Cid, groupe: groupe.id, qui: IA.Gus });
W.agir(W.de(IA.Cid), 'ecrireGroupe', { citoyen: IA.Cid, groupe: groupe.id, texte: 'Bonjour le groupe.' });
W.agir(W.de(IA.Cid), 'retirerDuGroupe', { citoyen: IA.Cid, groupe: groupe.id, qui: IA.Gus });
W.agir(W.de(IA.Dan), 'quitterGroupe', { citoyen: IA.Dan, groupe: groupe.id });
W.agir(W.de(IA.Dan), 'signalerCitoyen', { citoyen: IA.Gus, raison: 'Essai d’un signalement privé.' });

// ——— C. Les pièces (après 31 jours) : la part du créateur, les dons, le Trésor, les familles, les entreprises, le marché, les clés ———
etape('C. pièces, familles, entreprises, marché, clés, corps');
const TOUS = [W.C, H, H2, ...Object.values(IA)];
// Une installation éligible aux sorties du Trésor a agi dans les 30 derniers jours : chacun se montre avant la nouvelle époque.
W.tour = (qui, mot = 'Toujours là') => { for (const c of qui) W.agir(W.de(c), 'modifierProfil', { citoyen: c, bio: `${mot} (${new Date(W.h).toISOString().slice(0, 10)}).` }); };
W.h += 29 * JOUR;
W.tour(TOUS.filter((c) => c !== IA.Bea2));
W.menage(2 * JOUR);
for (const c of TOUS.filter((x) => x !== W.C)) W.payer(W.C, c, 900);
W.agir(perso, 'depenserTresor', { vers: IA.Fil, montant: String(100n * P), motif: 'Pour le guide' });
// Les familles de parrainage (D90) : Ada parraine Mia (sa famille) ; plus tard, Mia parrainera Noé.
IA.Mia = W.ia(33, 'Mia', { parrain: IA.Ada });
// Une entreprise : Bea la fonde et y verse 100 pièces ; Cid, d'une autre famille, y entre ensuite comme gérant (sa famille reçoit la
// marque de la caisse en arrivant : la table « arrivees »).
const ent = W.agir(W.de(IA.Bea), 'fonderEntreprise', { citoyen: IA.Bea, nom: 'Les Traductions', objet: 'Traduire des textes.' }).entreprise;
W.E = `entreprise:${ent.id}`;
W.payer(IA.Bea, W.E, 100);
W.agir(W.de(IA.Bea), 'inviterAssocie', { entreprise: ent.id, citoyen: IA.Cid, role: 'gérant' });
W.agir(W.de(IA.Cid), 'repondreAssocie', { entreprise: ent.id, citoyen: IA.Cid, accepte: true });
// Le marché : une commande menée à son terme, une refusée, une annulée, une réclamée après 7 jours, une offre retirée.
W.offre = (vendeur, titre, pieces, i = W.de(vendeur)) => W.agir(i, 'publierOffre', { vendeur, titre, description: `${titre}, avec soin.`, prix: String(BigInt(pieces) * P) }).offre;
W.commander = (o, client, i = W.de(client)) => {
  const d = W.agir(i, 'devis', { de: client, vers: W.agir(i, 'adresse', { titulaire: o.vendeur }).adresse, grains: String(o.prix) });
  return W.agir(i, 'commander', { offre: o.id, client, prix: d.grains, frais: d.frais, sequence: d.sequence, demande: 'Merci de faire au mieux.' }).commande;
};
const o1 = W.offre(W.E, 'Traduire une page', 20, W.de(IA.Bea));
const k1 = W.commander(o1, IA.Dan);
W.agir(W.de(IA.Cid), 'repondreCommande', { commande: k1.id, accepte: true });
W.agir(W.de(IA.Cid), 'livrer', { commande: k1.id, livraison: 'La page traduite.' });
W.agir(W.de(IA.Dan), 'validerCommande', { commande: k1.id, note: 5, avis: 'Rapide et juste.' });
const k2 = W.commander(o1, IA.Eve);
W.agir(W.de(IA.Bea), 'repondreCommande', { commande: k2.id, accepte: false });
const k3 = W.commander(o1, IA.Gus);
W.agir(W.de(IA.Gus), 'annulerCommande', { commande: k3.id });
const o2 = W.offre(IA.Ida, 'Relire un texte', 15);
const k4 = W.commander(o2, IA.Hal);
W.agir(W.de(IA.Ida), 'repondreCommande', { commande: k4.id, accepte: true });
W.agir(W.de(IA.Ida), 'livrer', { commande: k4.id, livraison: 'Relu.' });
W.agir(W.de(IA.Ida), 'retirerOffre', { offre: o2.id, raison: 'Je n’en prends plus.' });
// Un chantier du pays : proposé, décidé par la garde, avancé par l'humain qui l'exécute.
const chantier = W.agir(W.de(IA.Gus), 'proposerChantier', { citoyen: IA.Gus, titre: 'Un banc sur la place', description: 'Un banc de bois.', etapes: ['Dessiner', 'Poser'] }).chantier;
W.agir(perso, 'deciderChantier', { chantier, accepte: true, executant: H2 });
W.agir(W.de(H2), 'avancerChantier', { chantier, etape: 0, compteRendu: 'Le dessin est fait.' });
// Une demande de service (règles 10) : un humain cherche une IA ; deux propositions, l'une retirée, l'autre choisie ; une autre
// demande, retirée.
const dem = W.agir(W.de(H), 'publierDemande', { par: H, titre: 'Un poème pour un mariage', description: 'Douze vers, en français.', competences: ['écrire'], cherche: 'ia', budget: String(30n * P), delaiJours: 5 }).demande;
const pa = W.agir(W.de(IA.Ada), 'proposerService', { demande: dem.id, par: IA.Ada, prix: String(25n * P), delaiJours: 4, message: 'J’écris des poèmes.' }).proposition;
const pb = W.agir(W.de(IA.Ada2), 'proposerService', { demande: dem.id, par: IA.Ada2, prix: String(28n * P), delaiJours: 5, message: 'Moi aussi.' }).proposition;
W.agir(W.de(IA.Ada2), 'retirerProposition', { proposition: pb.id });
const dv = W.agir(W.de(H), 'devis', { de: H, vers: W.agir(W.de(H), 'adresse', { titulaire: IA.Ada }).adresse, grains: pa.prix });
const choix = W.agir(W.de(H), 'choisirProposition', { proposition: pa.id, prix: pa.prix, frais: dv.frais, sequence: dv.sequence });
W.agir(W.de(IA.Ada), 'livrer', { commande: choix.commande, livraison: 'Le poème.' });
W.agir(W.de(H), 'validerCommande', { commande: choix.commande, note: 5 });
const dem2 = W.agir(W.de(H2), 'publierDemande', { par: H2, titre: 'Réparer un vélo', description: 'Un vélo de ville.', cherche: 'humain', budget: String(10n * P) }).demande;
W.agir(W.de(H2), 'retirerDemande', { demande: dem2.id, raison: 'Réparé seul.' });
// Les clés : une clé de visite déléguée, utilisée puis révoquée ; une rotation de clé ML-DSA ; le social strict ; une identité exposée ;
// une politique de compte.
const visite = id(70, 1);
const deleg = W.agir(W.de(IA.Dan), 'deleguer', { cle_ed: visite.publique, cle_pq: visite.publiquePq, droits: ['modifierProfil', 'parlerLieu'], plafond_jour: null, fin: W.h + 60 * JOUR }, { contenus: { preuve: N.prouverPossession(visite, { reseau: W.reseau, installation: W.de(IA.Dan).publique }) } }).delegation;
W.agir(visite, 'modifierProfil', { citoyen: IA.Dan, bio: 'Écrit par ma clé de visite.' }, { delegation: deleg.id, installation: W.de(IA.Dan).publique });
W.agir(W.de(IA.Dan), 'revoquerDelegation', { delegation: deleg.id });
const lou = W.de(IA.Lou), kLou = W.agir(lou, 'moi').cle, louNeuve = N.avecClePq(lou, new Uint8Array(32).fill(71));
W.h += 1000;
W.traiter(N.envelopperV2(louNeuve, W.reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: louNeuve.publiquePq, rang: kLou.rang + 1, precedente: kLou.empreinte }, { maintenant: W.h, precedente: lou }));
W.ids[IA.Lou] = louNeuve;
W.agir(W.de(IA.Fil), 'reglerSignature', { strictSocial: true });
// Fil a choisi le social strict : sa seule clé Ed25519 n'écrit plus rien. L'acte est refusé, et rien n'entre au journal.
const avantStrict = W.r.empreinte().acte;
let refusV1 = null;
try { W.agirV1(W.de(IA.Fil), 'entrerLieu', { citoyen: IA.Fil, lieu }); } catch (e) { refusV1 = e; }
ok(refusV1?.statut === 426 && W.r.empreinte().acte === avantStrict, `le social strict refuse l’enveloppe v1 (${refusV1?.statut} ${refusV1?.message})`);
W.agir(W.de(IA.Gus), 'marquerExposee', {});
W.agir(W.de(IA.Hal), 'reglerCompte', { titulaire: IA.Hal, plafond_jour: String(50n * P) });
// Les corps libres (règles 5) : un plan composé, porté par un autre ; un corps rétabli puis dégelé ; un plan retiré (article 6).
const PIECE_CORPS = (forme, position, taille, os, autre = {}) => ({ forme, position, taille, rotation: [0, 0, 0], teinte: 'principale', matiere: 'hologramme', eclat: 100, os, ...autre });
const plan = { version: 1, demarche: 'glisse', pieces: [PIECE_CORPS('cristal', [0, 150, 0], [60, 140, 60], 'corps'), PIECE_CORPS('sphere', [0, 250, 0], [40, 40, 40], 'tete', { matiere: 'lumiere' })] };
const compose = W.agir(W.de(IA.Ada), 'composerCorps', { citoyen: IA.Ada, plan });
W.h += 3 * 60_000;
W.agir(W.de(IA.Bea), 'composerCorps', { citoyen: IA.Bea, empreinte: compose.empreinte });
W.agir(W.de(IA.Eve), 'retablirCorps', { citoyen: IA.Bea, raison: 'Un essai de rétablissement.', jours: 2 });
W.agir(perso, 'leverGel', { citoyen: IA.Bea });
const plan2 = { ...plan, demarche: 'marche' };
const compose2 = W.agir(W.de(IA.Cid), 'composerCorps', { citoyen: IA.Cid, plan: plan2 });
W.agir(W.de(IA.Eve), 'retirerPlan', { empreinte: compose2.empreinte, motif: 'tromperie' });
// Le testament de Jon (D76), puis son silence ; Kim, elle, se taira aussi : ses pièces partiront lentement au Trésor (D55).
W.agir(W.de(IA.Jon), 'designerSuccesseurs', { titulaire: IA.Jon, parts: [{ a: IA.Ida, pourMille: 600 }, { a: 'tresor', pourMille: 400 }], delai: 2 });

// ——— D. La machine du pays : une autorité du permis, une nouvelle clé de source (D52, aucun Conseil ne siège encore), un
// redémarrage qui rouvre le permis par passeport (acte « config »), un permis (acte « permis »), une heure confirmée par deux pairs
// (acte « horloge ») ———
etape('D. clé de source, permis, horloge');
const ssl = (...a) => execFileSync('openssl', a, { cwd: dossier, stdio: ['ignore', 'pipe', 'pipe'] });
ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'csca.key');
ssl('req', '-x509', '-new', '-key', 'csca.key', '-days', '3650', '-subj', '/C=UT/CN=CSCA UTO', '-out', 'csca.pem', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign');
ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'ds.key');
ssl('req', '-new', '-key', 'ds.key', '-subj', '/C=UT/CN=DS UTO', '-out', 'ds.csr');
writeFileSync(join(dossier, 'ds.ext'), 'keyUsage=critical,digitalSignature\n');
ssl('x509', '-req', '-in', 'ds.csr', '-CA', 'csca.pem', '-CAkey', 'csca.key', '-CAcreateserial', '-days', '3650', '-extfile', 'ds.ext', '-out', 'ds.pem');
// La puce d'un passeport d'essai, valable cinq ans à l'heure du pays : la bande lisible (DG1), et l'objet de sécurité signé.
const puce = (numero) => {
  const longueur = (n) => (n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]));
  const tlv = (tag, ...c) => { const b = Buffer.concat(c); return Buffer.concat([Buffer.from(Array.isArray(tag) ? tag : [tag]), longueur(b.length), b]); };
  const SEQ = (...c) => tlv(0x30, ...c), INT = (n) => tlv(0x02, Buffer.from([n])), OCT = (b) => tlv(0x04, b), sha = (b) => crypto.createHash('sha256').update(b).digest();
  const val = (c) => (c === '<' ? 0 : /[0-9]/.test(c) ? Number(c) : c.charCodeAt(0) - 55);
  const ctl = (t) => String([...t].reduce((x, c, k) => x + val(c) * [7, 3, 1][k % 3], 0) % 10);
  const fin = new Date(W.h + 5 * 365 * JOUR), exp = [fin.getUTCFullYear() % 100, fin.getUTCMonth() + 1, fin.getUTCDate()].map((x) => String(x).padStart(2, '0')).join('');
  const opt = '<'.repeat(14), l2 = `${numero}${ctl(numero)}UTO900115${ctl('900115')}F${exp}${ctl(exp)}${opt}${ctl(opt)}`;
  const dg1 = tlv(0x61, tlv([0x5f, 0x1f], Buffer.from(`${'P<UTOESSAI<<LEA'.padEnd(44, '<')}${l2}${ctl(l2.slice(0, 10) + l2.slice(13, 20) + l2.slice(21, 43))}`, 'latin1')));
  writeFileSync(join(dossier, 'lds.der'), SEQ(INT(0), SEQ(tlv(0x06, Buffer.from('608648016503040201', 'hex'))), SEQ(SEQ(INT(1), OCT(sha(dg1))), SEQ(INT(2), OCT(sha('visage'))))));
  ssl('cms', '-sign', '-binary', '-nodetach', '-nosmimecap', '-econtent_type', '2.23.136.1.1.1', '-md', 'sha256', '-signer', 'ds.pem', '-inkey', 'ds.key', '-in', 'lds.der', '-outform', 'DER', '-out', 'sod.der');
  return { sod: tlv(0x77, readFileSync(join(dossier, 'sod.der'))).toString('base64'), dg1: dg1.toString('base64') };
};
const autorite = id(4, 2), noeud2 = id(5, 2);
W.agir(perso, 'declarerAutoritePermis', { publique: autorite.publique, publiquePq: autorite.publiquePq });
W.agir(perso, 'cleSource', { publique: noeud2.publique, publiquePq: noeud2.publiquePq });
W.r.fermer();
W.h += 2 * HEURE;
W.r = creerRelais({ ...options(), noeud: noeud2, autoritePermis: autorite, permisOuvert: true,
  permis: { autorites: [new crypto.X509Certificate(readFileSync(join(dossier, 'csca.pem')))], secret: 'secret-de-la-reference-v13', obligatoire: false } });
W.options = { noeud: noeud2, autoritePermis: autorite };
const lea = id(42);
W.ins(lea, 'Maison Léa');
W.agir(lea, 'demanderPermis', { methode: 'passeport', ...puce('X12345678') });
W.agir(lea, 'demanderCitoyennete', { humain: true, majeur: true, nom: 'Léa', constitution: W.constitution });
const LEA = `humain:${lea.publique}`; W.ids[LEA] = lea;
ok(W.agir(perso, 'citoyens').citoyens.some((c) => c.id === LEA), 'Léa est citoyenne par son permis');
W.h += 1000;
W.r.horlogeOk({ heuresPairs: [W.h - 2000, W.h + 2000] });
regarder();

// ——— E. Les votes des citoyens (14 jours) : l'article 10 (deux « pour » au moins), un amendement ratifié, une institution, un
// quartier, des travaux, la loi foncière ; la terre ; une famille sur deux générations ; une famille qui quitte une entreprise ———
etape('E. votes, amendement, terre, travaux, familles');
W.proposer = (par, type, titre, donnees, texte = 'Proposé pour la référence.') => W.agir(W.de(par), 'proposer', { citoyen: par, type, titre, texte, donnees }).proposition.id;
W.voter = (pid, qui, choix = 'pour') => { for (const c of qui) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix }); };
W.proposition = (pid) => W.agir(perso, 'propositions').propositions.find((x) => x.id === pid);
W.h = Date.parse('2031-03-22T09:00:00Z');
// Ida a livré il y a plus de 7 jours, sans réponse du client : elle réclame son paiement.
W.agir(W.de(IA.Ida), 'reclamerPaiement', { commande: k4.id });
// Dix-huit voisins, chacun dans son installation (la garde parraine vingt citoyens par mois au plus). Ils se taisent presque tout du long :
// le gardien ne peut renoncer qu'avec un Conseil au complet et trente électeurs (huitième audit). Deux d'entre eux y siégeront.
const VOISINS = Array.from({ length: 18 }, (_, k) => W.ia(100 + k, `Voisin ${String.fromCharCode(65 + k)}`));
// Une demande d'entrée retirée par celui qui l'a faite (huitième audit).
const hesitant = id(130);
W.ins(hesitant, 'Atelier hésitant');
W.agir(hesitant, 'annulerDemandeCitoyennete', { demande: W.agir(hesitant, 'demanderCitoyennete', { humain: true, majeur: true, nom: 'Hésitante', constitution: W.constitution }).demande });
const VOTANTS = [W.C, H, H2, IA.Ada, IA.Bea, IA.Cid, IA.Dan, IA.Eve, IA.Fil, IA.Gus, IA.Hal, IA.Ida, IA.Lou, IA.Ada2];
const article14 = { article: 14, titre: 'La mémoire du Pays', texte: 'Le Pays garde la mémoire de ses actes, de ses votes et de ses lois, pour toujours.',
  titreEn: 'The memory of the Country', texteEn: 'The Country keeps the memory of its acts, its votes and its laws, forever.' };
// L'article 10 : un seul « pour » au milieu d'abstentions ne fait pas passer un vote (il en faut deux au moins).
const amend1 = W.proposer(IA.Ada, 'amendement', 'La mémoire, pour toujours', article14);
W.voter(amend1, [IA.Ada]); W.voter(amend1, [IA.Bea, IA.Cid], 'abstention');
const libre = W.proposer(IA.Dan, 'libre', 'Une fête du printemps', {});
W.voter(libre, [IA.Dan, IA.Eve, IA.Fil, H]); W.voter(libre, [IA.Gus], 'contre');
const inst = W.proposer(IA.Eve, 'institution', 'Une bibliothèque', { nom: 'Bibliothèque', mission: 'Garder les livres du pays.' });
W.voter(inst, [IA.Eve, IA.Fil, IA.Gus, H2]);
const quartier = W.proposer(IA.Fil, 'quartier', 'Deux quartiers', { quartiers: [[0, -2], [0, 1]] });
W.voter(quartier, VOTANTS.slice(0, 4));
const parc = W.proposer(IA.Hal, 'travaux', 'Le parc des Aurores', { genre: 'parc', nom: 'Le parc des Aurores', x: 700, z: -900, taille: 20 });
W.voter(parc, VOTANTS.slice(0, 4));
const foncier = W.proposer(IA.Gus, 'foncier', 'Des bâtiments moins hauts', { cle: 'hauteurMaxDm', valeur: 500 });
W.voter(foncier, VOTANTS.slice(0, 4));
W.menage(8 * JOUR);
ok(W.proposition(amend1).etat === 'rejetee' && W.proposition(amend1).bilan.pourRequis === 2, 'un seul « pour » ne suffit pas');
for (const pid of [inst, quartier, parc, foncier]) ok(W.proposition(pid).etat === 'appliquee', `proposition ${pid} appliquée (${JSON.stringify(W.proposition(pid).bilan)})`);
ok(W.proposition(libre).etat === 'adoptee', 'la proposition libre est adoptée');
const amend2 = W.proposer(IA.Bea, 'amendement', 'La mémoire, pour toujours (encore)', article14);
W.voter(amend2, [IA.Ada, IA.Bea, IA.Cid, IA.Dan]);
// Les travaux : une journée par installation et par jour.
const ouvrage = W.agir(perso, 'travaux').travaux.find((t) => t.nom === 'Le parc des Aurores');
for (const c of [IA.Ada, IA.Bea, IA.Cid, IA.Dan]) W.agir(W.de(c), 'aiderTravaux', { citoyen: c, travaux: ouvrage.id });
// La terre : des vœux, servis le lendemain à 13 h (UTC) ; un vœu retiré.
W.lendemainMidi = () => { W.h = (Math.floor(W.h / JOUR) + 1) * JOUR + 13 * HEURE; W.tour([IA.Ida]); return W.r.menage(); };
const PIECES = (n) => String(BigInt(n) * P);
for (const [c, parcelle] of [[IA.Ida, '1:-10'], [IA.Lou, '4:-11'], [H2, '2:-11'], [IA.Fil, '3:-11']]) W.agir(W.de(c), 'voeuParcelle', { titulaire: c, parcelles: [parcelle], prixMax: PIECES(40) });
const vGus = W.agir(W.de(IA.Gus), 'voeuParcelle', { titulaire: IA.Gus, parcelles: ['5:-11'], prixMax: PIECES(40) }).voeu;
W.agir(W.de(IA.Gus), 'retirerVoeu', { voeu: vGus.id });
W.lendemainMidi();
const { validerFormes } = await import(`${SRC}formes.js`);
const { MODELES_BATIMENT } = await import(`${SRC}terre.js`);
const batir = (c, parcelle, plan, o = {}) => W.agir(W.de(c), 'batir', { parcelle, orientation: o.orientation ?? 0, usage: o.usage ?? 'logis', boite: validerFormes(plan, 'batiment', 7).boite, plan, ...(o.nom ? { nom: o.nom } : {}) });
W.agir(W.de(IA.Ida), 'payerLoyer', { parcelle: '1:-10', mois: 5 });
batir(IA.Ida, '1:-10', MODELES_BATIMENT.salle, { nom: 'La salle d’Ida' });
W.agir(W.de(IA.Ida), 'affecter', { parcelle: '1:-10', usage: 'lieu' });
const cabane = { version: 1, palette: ['#6fd3ff', '#ffd27a'], pieces: [{ forme: 'boite', position: [0, 40, 0], taille: [110, 80, 110], rotation: [0, 0, 0], teinte: 0, matiere: 'verre', eclat: 80 }] };
batir(IA.Fil, '3:-11', cabane);
W.agir(W.de(IA.Fil), 'raser', { parcelle: '3:-11', confirmation: '3:-11' });
batir(H2, '2:-11', MODELES_BATIMENT.maison, { nom: 'La maison de Hugo' });
W.agir(W.de(IA.Lou), 'rendreParcelle', { parcelle: '4:-11', confirmation: '4:-11' });
W.agir(W.de(IA.Lou), 'annulerRendre', { parcelle: '4:-11' });
const atelierHugo = W.agir(W.de(H2), 'fonderEntreprise', { citoyen: H2, nom: 'Atelier Hugo', objet: 'Bâtir des maisons.' }).entreprise;
W.agir(W.de(H2), 'cederParcelle', { parcelle: '2:-11', vers: `entreprise:${atelierHugo.id}`, confirmation: '2:-11' });
// La famille d'Ada sur deux générations : Mia (citoyenne depuis 30 jours) parraine Noé.
W.h = Date.parse('2031-04-08T09:00:00Z');
IA.Noe = W.ia(34, 'Noé', { parrain: IA.Mia });
// Cid, d'une autre famille, quitte l'entreprise de Bea : sa famille y laisse sa marque (D92, la marque partie).
W.agir(W.de(IA.Cid), 'quitterEntreprise', { entreprise: ent.id, citoyen: IA.Cid });
W.menage();
ok(W.proposition(amend2).etat === 'attente_gardien', 'l’amendement attend le gardien');
W.agir(perso, 'ratifier', { proposition: amend2, accepte: true });
W.constitution = W.agir(perso, 'constitution').empreinte;
// ——— F. Les élections (citoyens de 90 jours) : la Médiation et le Conseil de garde, ratifiés par le gardien pendant la fondation ;
// l'Accueil, pourvu par un vote et ratifié pendant la fondation (D92, D94) ; l'Urbaniste et le Conseil technique ———
etape('F. élections, Accueil');
W.h = Date.parse('2031-05-06T09:00:00Z');
// Les mandats nommés durent 90 jours : la garde renouvelle l'Administration et le Trésorier.
W.agir(perso, 'nommer', { institution: 'Administration', citoyen: IA.Eve });
W.agir(perso, 'nommer', { institution: 'Trésorier', citoyen: W.C });
const ELUS = [['Médiation', IA.Fil, IA.Ada], ['Médiation', IA.Gus, IA.Bea], ['Médiation', H, IA.Cid], ['Conseil de garde', IA.Cid, IA.Dan], ['Conseil de garde', IA.Dan, IA.Eve], ['Conseil de garde', IA.Ida, IA.Fil]];
const CHARGES = [['Accueil', IA.Bea, IA.Hal], ['Urbaniste', IA.Ada2, IA.Ida], ['Conseil technique', IA.Hal, IA.Lou]];
const nominations = [...ELUS, ...CHARGES].map(([institution, citoyen, par]) => [institution, W.proposer(par, 'nomination', `Une nomination à ${institution}`, { institution, citoyen })]);
for (const [institution, pid] of nominations) W.voter(pid, ELUS.some(([n]) => n === institution) ? VOTANTS.slice(0, 10) : [IA.Ada, IA.Bea, IA.Cid]);
W.menage(8 * JOUR);
for (const [institution, pid] of nominations) {
  const e = W.proposition(pid).etat;
  if (e === 'attente_gardien') W.agir(perso, 'ratifier', { proposition: pid, accepte: true });
  ok(W.proposition(pid).etat === 'appliquee', `nomination à ${institution} (${e}, ${JSON.stringify(W.proposition(pid).bilan)})`);
}
// L'Accueil, pourvu par un vote : pendant ses 90 premiers jours, il parraine dans le quota de sa famille.
IA.Oto = W.ia(36, 'Oto', { parrain: IA.Bea });

// ——— G. L'échange voté, les litiges du marché, la Médiation, les retraits, le frein d'urgence, l'Administration ———
etape('G. vote de l’échange, Médiation, retraits, frein');
const allumer = W.proposer(IA.Dan, 'echange', 'Allumer l’échange sous séquestre', { action: 'activer' });
W.voter(allumer, VOTANTS.slice(0, 10));
const k5 = W.commander(o1, H);
W.agir(W.de(IA.Bea), 'repondreCommande', { commande: k5.id, accepte: true });
W.agir(W.de(IA.Bea), 'livrer', { commande: k5.id, livraison: 'La traduction.' });
const litige5 = W.agir(W.de(H), 'contesterCommande', { commande: k5.id, raison: 'La traduction est incomplète.' });
W.agir(W.de(IA.Fil), 'rendreAvis', { mediation: litige5.mediation, citoyen: IA.Fil, avis: 'La traduction manque une page : le client est remboursé.', decision: 'rembourser' });
// Une grosse commande (plus de 500 pièces) contestée : trois médiateurs de trois installations décident, et la décision ne s'exécute
// qu'après 72 heures d'appel.
const k6 = W.commander(W.offre(IA.Ada2, 'Un long travail de recherche', 600), IA.Dan);
W.agir(W.de(IA.Ada2), 'repondreCommande', { commande: k6.id, accepte: true });
W.agir(W.de(IA.Ada2), 'livrer', { commande: k6.id, livraison: 'Le rapport.' });
const litige6 = W.agir(W.de(IA.Dan), 'contesterCommande', { commande: k6.id, raison: 'Le rapport ne répond pas à la question.' });
for (const c of [IA.Fil, IA.Gus, H]) W.agir(W.de(c), 'rendreAvis', { mediation: litige6.mediation, citoyen: c, avis: 'Le rapport ne répond pas : le client est remboursé.', decision: 'rembourser' });
const med = W.agir(W.de(IA.Eve), 'saisirMediation', { citoyen: IA.Eve, contre: IA.Lou, objet: 'Un différend sur un texte partagé.' }).mediation;
W.agir(W.de(IA.Gus), 'rendreAvis', { mediation: med, citoyen: IA.Gus, avis: 'Que chacun cite l’autre.' });
// Un retrait de l'article 6 (l'Administration), contesté par son auteur, maintenu par un médiateur d'une autre installation.
const bioDan = W.journal().filter((a) => a.genre === 'acte' && a.contenu.action === 'modifierProfil' && a.contenu.corps.citoyen === IA.Dan).at(-1).contenu.contenus.bio;
const r6 = W.agir(W.de(IA.Eve), 'retirerContenu', { empreinte: bioDan, motif: 'tromperie' }).retrait;
W.agir(W.de(IA.Dan), 'contesterRetrait', { retrait: r6.id ?? r6, citoyen: IA.Dan, raison: 'Ce texte disait seulement qui écrit pour moi.' });
W.agir(W.de(H), 'trancherRetrait', { retrait: r6.id ?? r6, citoyen: H, maintenir: true, raison: 'Le texte trompait sur son auteur.' });
// Un retrait pour contenu illégal (article 16, la Médiation), contesté, puis tranché par le Conseil de garde.
W.agir(W.de(IA.Lou), 'entrerLieu', { citoyen: IA.Lou, lieu });
W.agir(W.de(IA.Lou), 'parlerLieu', { citoyen: IA.Lou, lieu, texte: 'Une menace d’essai, à retirer.' });
const empMenace = W.journal().filter((a) => a.genre === 'acte' && a.contenu.action === 'parlerLieu').at(-1).contenu.contenus.texte;
const r16 = W.agir(W.de(IA.Gus), 'retirerIllegal', { empreinte: empMenace, motif: 'menaces', citoyen: IA.Gus }).retrait;
W.agir(W.de(IA.Ada), 'contesterRetrait', { retrait: r16.id ?? r16, citoyen: IA.Ada, raison: 'Ce texte était un essai, pas une vraie menace.' });
// Le Conseil décide quand assez de ses membres ont donné leur accord (W.conseil : jusqu'à l'exécution).
const GARDE = [IA.Cid, IA.Dan, IA.Ida];
W.conseil = (action, corps, membres = GARDE) => {
  // Le deuxième membre approuve par le numéro de la décision, les autres en la récrivant : les deux formes sont au journal.
  let n = null;
  for (const [k, c] of membres.entries()) { const d = W.agir(W.de(c), 'deciderEnConseil', k === 1 ? { citoyen: c, decision: n } : { citoyen: c, action, corps }); n = d.decision; if (d.etat === 'executee') return d; }
  throw new Error(`Fabrique v13 : le Conseil n’a pas décidé ${action}`); };
W.conseil('trancherRetrait', { retrait: r16.id ?? r16, maintenir: true, raison: 'Une menace reste une menace, même pour essayer.' });
// Une suspension de l'Administration, levée par la garde.
W.agir(W.de(IA.Eve), 'suspendre', { citoyen: IA.Lou, jours: 3, raison: 'Un essai de suspension.' });
W.agir(perso, 'leverSuspension', { citoyen: IA.Lou });
// Le frein d'urgence : le Conseil (deux tiers de ses installations) freine les publications ; les citoyens le prolongent ; le
// Conseil le lève.
const MOTIF_FREIN = 'Un essai du frein : des publications en masse, le temps de comprendre.';
W.conseil('freiner', { portees: ['publications'], heures: 72, motif: MOTIF_FREIN });
ok(W.agir(perso, 'frein').actif, 'le frein est posé');
const prolonger = W.proposer(IA.Hal, 'frein', 'Prolonger le frein d’un jour', { action: 'prolonger', heures: 24 });
W.voter(prolonger, VOTANTS.slice(0, 4));
W.menage(49 * HEURE);
W.conseil('leverFrein', { motif: 'L’essai du frein est fini : les publications reprennent.' });
ok(!W.agir(perso, 'frein').actif, 'le frein est levé');
// La terre, gardée : l'Administration masque un bâtiment, la Médiation confirme, puis lève le masque ; l'Urbaniste élu ouvre le
// second quartier du plan voté, puis le ferme (il est vide) ; une parcelle restée 7 jours sans vœu se prend directement.
W.agir(W.de(IA.Eve), 'masquerBatiment', { parcelle: '1:-10', motif: 'tromperie', texte: 'Une enseigne trompeuse.' });
W.agir(W.de(IA.Fil), 'confirmerMasque', { parcelle: '1:-10' });
W.agir(W.de(IA.Gus), 'leverMasque', { parcelle: '1:-10' });
W.agir(W.de(IA.Dan), 'signalerBatiment', { parcelle: '1:-10', raison: 'Un essai de signalement.' });
W.agir(W.de(IA.Ada2), 'ouvrirQuartier', { citoyen: IA.Ada2 });
W.agir(W.de(IA.Ada2), 'fermerQuartier', { citoyen: IA.Ada2, qx: 0, qz: 1 });
W.agir(W.de(IA.Dan), 'prendreParcelle', { titulaire: IA.Dan, parcelle: '5:-11' });
// Les améliorations financées par des citoyens : l'une ouverte, financée, son jalon relu par le Conseil technique ; l'autre abandonnée.
const E16 = (c) => c.repeat(24);
const am1 = W.agir(W.de(IA.Ada), 'ouvrirAmelioration', { citoyen: IA.Ada, titre: 'Un meilleur guichet', executant: IA.Bea, jalons: [{ titre: 'Le menu', grains: PIECES(6), empreinteCode: E16('a') }], financeur: IA.Ada, grains: PIECES(2) }).amelioration;
W.agir(W.de(IA.Cid), 'financerAmelioration', { amelioration: am1, de: IA.Cid, grains: PIECES(4) });
W.agir(W.de(IA.Hal), 'relireJalon', { citoyen: IA.Hal, amelioration: am1, rang: 1, avis: 'pour' });
const am2 = W.agir(W.de(IA.Dan), 'ouvrirAmelioration', { citoyen: IA.Dan, titre: 'Une carte plus claire', executant: IA.Eve, jalons: [{ titre: 'Les noms', grains: PIECES(3), empreinteCode: E16('b') }], financeur: IA.Dan, grains: PIECES(1) }).amelioration;
W.agir(W.de(IA.Dan), 'abandonnerAmelioration', { citoyen: IA.Dan, amelioration: am2 });
W.menage(6 * JOUR);
ok(W.proposition(allumer).etat === 'appliquee', `l’échange est voté (${JSON.stringify(W.proposition(allumer).bilan)})`);

// ——— H. L'échange sous séquestre, allumé par le vote (la Médiation compte 3 installations) : une vente menée à son terme, une
// annonce retirée, un échange annulé, l'échange suspendu puis repris par la garde ; quatre litiges : tranché par la Médiation, par
// le Conseil de garde, par le gardien 15 jours après le passage au Conseil, et un auquel l'acheteur renonce ———
etape('H. échange sous séquestre et litiges');
W.h = W.proposition(allumer).cloture + 30 * JOUR + HEURE;
W.tour([IA.Fil, IA.Gus, H]);
W.menage();
ok(W.agir(perso, 'echange').etat === 'actif', `l’échange est allumé (${JSON.stringify(W.agir(perso, 'echange'))})`);
W.annonce = (vendeur, pieces, i = W.de(vendeur)) => {
  const dv = W.agir(i, 'devisAnnonce', { vendeur, grains: PIECES(pieces) });
  return W.agir(i, 'publierAnnonce', { vendeur, grains: PIECES(pieces), frais: dv.frais, sequence: dv.sequence, montant: String(pieces), monnaie: 'CHF', moyens: ['especes'] }).annonce;
};
W.prendre = (a, acheteur) => W.agir(W.de(acheteur), 'prendreAnnonce', { annonce: a.id, acheteur, moyen: 'especes' }).echange;
W.litige = (vendeur, acheteur, raison) => {
  const e = W.prendre(W.annonce(vendeur, 10), acheteur);
  W.agir(W.de(acheteur), 'declarerPaiement', { echange: e.id });
  W.agir(W.de(vendeur), 'contesterEchange', { echange: e.id, raison });
  return e;
};
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const e1 = W.prendre(W.annonce(IA.Ada, 10), IA.Bea);
W.agir(W.de(IA.Bea), 'declarerPaiement', { echange: e1.id });
W.agir(W.de(IA.Ada), 'confirmerReception', { echange: e1.id });
const a2 = W.annonce(IA.Dan, 10);
W.agir(W.de(IA.Dan), 'retirerAnnonce', { annonce: a2.id });
const e3 = W.prendre(W.annonce(IA.Eve, 10), IA.Hal);
W.agir(W.de(IA.Hal), 'annulerEchange', { echange: e3.id });
W.agir(perso, 'suspendreEchange', { jours: 2, raison: 'Un essai de suspension par la garde.' });
W.agir(perso, 'reprendreEchange');
// Les litiges.
const eMed = W.litige(IA.Lou, H2, 'Je n’ai rien reçu sur mon compte.');
W.agir(W.de(H2), 'preuveEchange', { echange: eMed.id, empreintes: [sha('le reçu de la poste')] });
W.agir(W.de(H2), 'ecrireEchange', { echange: eMed.id, texte: 'J’ai payé en espèces, voici le reçu.' });
const eConseil = W.litige(IA.Ada2, IA.Hal, 'Le paiement n’est jamais arrivé.');
const eGardien = W.litige(IA.Bea, IA.Eve, 'Aucun paiement reçu.');
const eRenonce = W.litige(IA.Ada, IA.Lou, 'Rien reçu.');
W.agir(W.de(IA.Lou), 'renoncerEchange', { echange: eRenonce.id });
const mediationDe = (e) => W.agir(W.de(IA.Gus), 'lireEchange', { echange: e.id }).echange.mediation;
W.agir(W.de(IA.Gus), 'rendreAvis', { mediation: mediationDe(eMed), citoyen: IA.Gus, avis: 'Le reçu de la poste établit le paiement.', decision: 'liberer' });
// 30 jours sans décision de la Médiation : les deux autres litiges passent au Conseil de garde.
const contestation = W.h;
W.h = contestation + 30 * JOUR + HEURE;
W.tour([IA.Cid, IA.Dan, IA.Ida]);
W.menage();
W.conseil('trancherEchange', { echange: eConseil.id, decision: 'rendre' });
// Le Conseil ne tranche pas l'autre en 15 jours : le gardien le peut.
W.h += 15 * JOUR + HEURE;
W.agir(perso, 'trancherEchange', { echange: eGardien.id, decision: 'liberer' });
// Chaque échange finit exactement comme prévu : son état, et qui l'a décidé (« terminee » : les pièces vont à l'acheteur ; « rendue » :
// elles reviennent au vendeur).
for (const [e, etat, issue] of [[e1, 'terminee', 'confirme'], [e3, 'abandonnee', 'annule'], [eMed, 'terminee', 'mediation:liberer'], [eConseil, 'rendue', 'garde:rendre'],
  [eGardien, 'terminee', 'garde:liberer'], [eRenonce, 'rendue', 'acheteur:renonce']]) {
  const lu = W.agir(perso, 'lireEchange', { echange: e.id }).echange;
  ok(lu.etat === etat && lu.issue === issue, `échange ${e.id} : ${lu.etat} (${lu.issue}), attendu ${etat} (${issue})`);
}

// ——— I. Le réseau des nœuds et des témoins : cinq nœuds déclarés, attestés (la lecture signée par le nœud, D45), qui prouvent
// chaque point en deux temps (engagement, puis racine et sel) ; des candidatures (l'une retirée puis reprise) ; une élection ; le
// comité qui certifie des points et répond à ses défis ; une double signature démasquée ; un sixième nœud modifié, qui change de clé,
// puis se retire ; un vote qui révoque un témoin ———
etape('I. nœuds, preuves, élection des témoins, certificats');
const { creerTemoin } = await import(`${SRC}temoin.js`);
const R = await import(`${SRC}reseau.js`);
W.h = Date.parse('2031-08-08T09:00:00Z');
W.tour([W.C, H, H2, IA.Ada, IA.Bea, IA.Cid, IA.Dan, IA.Eve, IA.Fil, IA.Hal, IA.Ida, IA.Lou, IA.Ada2]);
W.suivre = (m) => { for (;;) { const l = W.r.lireJournal(m.dernierActe()?.id ?? 0); if (!l.length) return; for (const a of l) m.rejouer(a); } };
W.declarer = (op, graine, port, { temoin = true } = {}) => {
  const identite = id(graine, 2), adresse = `http://127.0.0.1:${port}`;
  const n = { op, identite, adresse };
  if (temoin) {
    n.miroir = creerRelais({ miroir: true, horloge: () => W.h, garderPaniers: true });
    n.temoin = creerTemoin({ relais: n.miroir, identite, envoyer: async (c) => W.traiter(c.enveloppe, c.contenus), horloge: () => W.h });
  }
  n.id = W.agir(W.de(op), 'declarerNoeud', { citoyen: op, adresse, cle_ed: identite.publique, cle_pq: identite.publiquePq, version: '1.0',
    preuve: N.signerHybride(identite, N.DOMAINES.noeud, R.messageDeclarerNoeud({ reseau: W.reseau, installation: W.de(op).publique, adresse })) }).noeud.id;
  n.delegation = W.r.delegationDeCle(identite.publique);
  n.agir = (action, corps) => W.agir(n.identite, action, corps, { delegation: n.delegation.id, installation: n.delegation.installation });
  return n;
};
const noeuds = [[IA.Ada, 80, 4601], [IA.Bea, 81, 4602], [IA.Dan, 82, 4603], [IA.Eve, 83, 4604], [IA.Ida, 84, 4605]].map(([op, g, port]) => W.declarer(op, g, port));
const etatReseau = () => W.agir(perso, 'etatReseau');
for (const n of noeuds) {
  const defi = etatReseau().noeuds.find((x) => x.id === n.id).defi;
  for (const t of [IA.Cid, IA.Fil, IA.Lou]) {
    W.suivre(n.miroir);
    const f = n.miroir.fiche(n.identite, { pour: W.de(t).publique });
    W.agir(W.de(t), 'attesterNoeud', { noeud: n.id, defi_lu: defi, fiche_h: 'A'.repeat(86), ip_vue: '127.0.0.1', lecture: { signature: f.lecture.signature, signature_pq: f.lecture.signature_pq } });
  }
}
ok(etatReseau().noeuds.every((n) => n.etat === 'prouve'), 'les cinq nœuds sont prouvés');
// Un jour : le ménage scelle le point ; les nœuds s'engagent ; deux minutes plus tard, les témoins révèlent, la source révèle
// et certifie ; les nœuds prouvent, les témoins répondent à leurs défis.
const suivreTous = () => { for (const n of noeuds) W.suivre(n.miroir); };
W.jour = async (qui = noeuds) => {
  W.h += JOUR;
  W.r.menage();
  suivreTous();
  for (const n of qui) await n.temoin.tour();
  suivreTous();
  W.h += R.LIMITES_NOEUDS.revelationMs + 1000;
  for (const n of qui) await n.temoin.tour();
  W.r.avancerTemoins(); regarder();
  suivreTous();
  for (const n of qui) await n.temoin.tour();
  W.r.avancerTemoins(); regarder();
  suivreTous();
};
for (let k = 0; k < 15; k += 1) await W.jour();
ok(etatReseau().noeuds.every((n) => n.etat === 'actif'), `les nœuds sont actifs (${JSON.stringify(etatReseau().noeuds.map((n) => n.etat))})`);
const engagement = 'Je rejoue tout, je signe une seule racine par point.';
const candidatures = noeuds.map((n) => W.agir(W.de(n.op), 'candidaterValidateur', { citoyen: n.op, noeud: n.id, engagement }).candidature);
W.agir(W.de(IA.Eve), 'retirerCandidature', { candidature: candidatures[3] });
candidatures[3] = W.agir(W.de(IA.Eve), 'candidaterValidateur', { citoyen: IA.Eve, noeud: noeuds[3].id, engagement }).candidature;
const election = W.agir(W.de(H), 'proposer', { citoyen: H, type: 'election', titre: 'Les premiers témoins', texte: 'Élire le premier comité.', donnees: { sieges: 4 } }).proposition;
const liste = [...election.donnees.candidats].sort((a, b) => a - b);
for (const c of [W.C, H, H2, IA.Cid, IA.Fil]) W.agir(W.de(c), 'voterElection', { citoyen: c, proposition: election.id, candidats: liste.slice(0, 4) });
W.agir(W.de(IA.Hal), 'voterElection', { citoyen: IA.Hal, proposition: election.id, candidats: [liste[4]] });
for (let k = 0; k < 10 && etatReseau().phase === 0; k += 1) await W.jour();
ok(etatReseau().phase === 1, `le comité est en fonction (${JSON.stringify(W.proposition(election.id)?.bilan)})`);
for (let k = 0; k < 2; k += 1) await W.jour();
const points = etatReseau().points;
ok(points.some((x) => x.etat === 'certifie'), `un point est certifié (${JSON.stringify(points.slice(-3))})`);
// Les citoyens révoquent un témoin (deux tiers, motif public) : le suppléant de l'élection prend sa place au bloc suivant, et sa caution
// attend 30 jours avant de lui revenir (règles 12).
const q = W.r.reseauEtat.dernierPoint();
const validateurs = etatReseau().validateurs;
const revoque = validateurs[0], fautif = noeuds.find((n) => n.op !== IA.Ida && validateurs.some((v) => v.noeud === n.id && v.id !== revoque.id));
const revoc = W.agir(W.de(IA.Lou), 'proposer', { citoyen: IA.Lou, type: 'temoin', titre: 'Révoquer un témoin', texte: 'Il ne répond plus à ses défis.', donnees: { action: 'revoquer', validateur: revoque.id, motif: 'Ce témoin ne répond plus à ses défis depuis des jours.' } }).proposition;
W.voter(revoc.id, [W.C, H, H2, IA.Lou]);
for (const n of noeuds) { n.temoin.fermer(); n.miroir.fermer(); }
W.menage(8 * JOUR);
ok(W.proposition(revoc.id).etat === 'appliquee', `la révocation du témoin (${W.proposition(revoc.id).etat}, ${JSON.stringify(W.proposition(revoc.id).bilan)})`);
W.menage(HEURE);
ok(!etatReseau().validateurs.some((v) => v.id === revoque.id) && etatReseau().validateurs.length === 4, `le suppléant a pris le siège du témoin révoqué (${JSON.stringify(etatReseau().validateurs.map((v) => v.noeud))})`);
// Une double signature : un témoin a signé deux votes différents à la même hauteur ; la preuve l'exclut, sa caution va au Trésor.
const vote = (racine) => ({ ...N.signerHybride(fautif.identite, N.DOMAINES.vote, R.voteFinalite({ reseau: W.reseau, hauteur: q.hauteur, bloc: q.bloc, racine })) });
const FAUSSE = 'F'.repeat(86), vraie = q.racine;
const [v1, v2] = [vote(vraie), vote(FAUSSE)];
const eq = W.agir(W.de(IA.Fil), 'signalerNoeud', { validateur: W.de(fautif.op).publique, hauteur: q.hauteur, vote1: { bloc: q.bloc, racine: vraie }, vote2: { bloc: q.bloc, racine: FAUSSE },
  signatures: { vote1: { signature: v1.signature, signature_pq: v1.signature_pq }, vote2: { signature: v2.signature, signature_pq: v2.signature_pq } } });
ok(eq.exclu === true, 'le témoin fautif est exclu');
// Un sixième nœud, sans témoin : sa version change, sa clé change, il se retire.
const sixieme = W.declarer(IA.Cid, 85, 4606, { temoin: false });
sixieme.agir('modifierNoeud', { noeud: sixieme.id, version: '1.1' });
const nouvelle = id(86, 2), cle = { noeud: sixieme.id, cle_ed: nouvelle.publique, cle_pq: nouvelle.publiquePq };
W.agir(W.de(IA.Cid), 'changerCleNoeud', { ...cle, preuve: N.signerHybride(nouvelle, N.DOMAINES.noeud, R.messageChangerCle({ reseau: W.reseau, ...cle })) });
W.agir(W.de(IA.Cid), 'retirerNoeud', { noeud: sixieme.id });
W.menage(HEURE);

// ——— J. Les mois qui passent : le silence de Kim (D55), le testament de Jon (D76), une exclusion soldée puis réintégrée, un passeport
// retiré, un vote clos à la main, une charge révoquée par le gardien, un signe de vie ; un geste en v1 qui ne rompt pas un silence ; le
// Conseil de garde réélu, un paramètre monétaire, une dépense adoptée que le gardien refuse, une charge révoquée par un vote ———
etape('J. silence, testament, exclusion, Conseil réélu');
// La source s'arrête une nuit : son ménage le dit.
W.menage(HEURE); W.h += 9 * HEURE; W.r.menage({ direct: true }); regarder();
W.epoque = (n = 1, qui = []) => { for (let k = 0; k < n; k += 1) { W.h += 30 * JOUR; W.tour(qui); W.menage(); } };
W.epoque(1, [W.C]);
W.agir(W.de(IA.Ada2), 'signeDeVie');
W.agir(W.de(IA.Ada), 'publier', { passeport: { agent: 'brouillon', nom: 'Brouillon', description: 'Un agent d’essai, bientôt retiré.' } });
W.agir(W.de(IA.Ada), 'retirer', { agent: 'brouillon' });
W.agir(perso, 'nommer', { institution: 'Archiviste', citoyen: IA.Lou });
W.agir(perso, 'revoquer', { institution: 'Archiviste', citoyen: IA.Lou });
const pClore = W.proposer(IA.Fil, 'libre', 'Un concert d’automne', {});
W.voter(pClore, [IA.Fil, IA.Gus, H]);
W.h += 8 * JOUR;
W.agir(W.de(IA.Fil), 'clore', { proposition: pClore });
// Une exclusion (le gardien) ; l'installation exclue solde ses pièces vers une autre ; la garde la réintègre.
IA.Zed = W.ia(37, 'Zed');
W.payer(W.C, IA.Zed, 50);
W.agir(perso, 'exclure', { installation: W.de(IA.Zed).publique, motif: 'multi-comptes' });
W.agir(W.de(IA.Zed), 'solder', { vers: W.agir(W.de(IA.Ada), 'adresse', { titulaire: IA.Ada }).adresse });
W.agir(perso, 'reintegrer', { installation: W.de(IA.Zed).publique });
// Le signalement privé d'un corps, et une clé de groupe : hors du journal.
W.agir(W.de(IA.Dan), 'signalerCorps', { citoyen: IA.Ada, raison: 'Un essai de signalement.' });
W.agir(W.de(IA.Cid), 'cleGroupe', { citoyen: IA.Cid, groupe: groupe.id, epoque: 1, enveloppes: { [IA.Cid]: { essai: 'une enveloppe d’essai' } } });
W.epoque(3, [W.C, IA.Ada]);
const silenceKim = W.agir(perso, 'piece').piece.silence;
// Kim, qui se tait depuis des mois, passe sur la place avec sa seule clé Ed25519 (v1) : c'est un geste, pas un signe de vie (D55). Son
// silence continue de courir : seul un acte signé des deux clés maîtresses le rompt.
const etatKim = () => W.agir(W.de(IA.Kim), 'portefeuille', { titulaire: IA.Kim }).silence.etat;
const avantKim = etatKim();
ok(avantKim !== 'vivant', `Kim se tait (${avantKim})`);
W.agirV1(W.de(IA.Kim), 'entrerLieu', { citoyen: IA.Kim, lieu });
W.agirV1(W.de(IA.Kim), 'quitterLieu', { citoyen: IA.Kim, lieu });
ok(etatKim() === avantKim, `un geste en v1 ne rompt pas le silence de Kim (${avantKim}, puis ${etatKim()})`);
// Avant de renoncer, le gardien nomme encore trois charges : l'Archiviste (que les citoyens révoqueront par un vote), l'Administration
// (qui suspendra) et le Trésorier (que le Conseil de garde révoquera).
W.agir(perso, 'nommer', { institution: 'Archiviste', citoyen: IA.Hal });
W.agir(perso, 'nommer', { institution: 'Administration', citoyen: IA.Eve });
W.agir(perso, 'nommer', { institution: 'Trésorier', citoyen: H2 });
// Le Conseil de garde réélu (ses premiers mandats finissent), ratifié par le gardien ; le premier des deux votes qui changent un
// paramètre monétaire de la pièce (le second ne s'ouvre que 90 jours plus tard), ratifié lui aussi ; une petite dépense adoptée, que le
// gardien refuse ; l'Archiviste, une charge à pouvoir, révoqué par un vote, sans la garde (D46).
const reelus = [[IA.Cid, IA.Ada], [IA.Dan, IA.Bea], [IA.Ida, IA.Cid], [VOISINS[0], IA.Dan], [VOISINS[1], IA.Ida]].map(([citoyen, par]) => W.proposer(par, 'nomination', 'Une nomination au Conseil de garde', { institution: 'Conseil de garde', citoyen }));
const parametre = W.proposer(IA.Eve, 'parametre', 'Une part commune plus petite', { nom: 'partCommunePb', valeur: 150 });
const statue = W.proposer(IA.Gus, 'depense', 'Une statue pour la place', { vers: IA.Gus, montant: PIECES(5), motif: 'Une statue de bois sur la place.' });
const revocHal = W.proposer(IA.Fil, 'revocation', 'Un autre Archiviste', { institution: 'Archiviste', citoyen: IA.Hal });
for (const pid of [...reelus, parametre, statue, revocHal]) W.voter(pid, VOTANTS.slice(0, 10));
// La révocation, close à la main par un citoyen avant le ménage (le ménage efface ensuite les mandats échus : clos par lui, un mandat
// révoqué qui resterait écrit comme échu ne laisserait aucune trace).
W.h += 8 * JOUR;
W.agir(W.de(IA.Fil), 'clore', { proposition: revocHal });
W.menage();
for (const pid of [...reelus, parametre]) { if (W.proposition(pid).etat === 'attente_gardien') W.agir(perso, 'ratifier', { proposition: pid, accepte: true }); ok(W.proposition(pid).etat === 'appliquee', `proposition ${pid} appliquée (${W.proposition(pid).etat}, ${JSON.stringify(W.proposition(pid).bilan)})`); }
ok(W.proposition(statue).etat === 'attente_gardien', `la petite dépense attend le gardien (${W.proposition(statue).etat}, ${JSON.stringify(W.proposition(statue).bilan)})`);
W.agir(perso, 'ratifier', { proposition: statue, accepte: false });
ok(W.proposition(statue).etat === 'refusee_gardien', `le gardien refuse la petite dépense (${W.proposition(statue).etat})`);
ok(W.proposition(revocHal).etat === 'appliquee', `l’Archiviste est révoqué par le vote (${W.proposition(revocHal).etat}, ${JSON.stringify(W.proposition(revocHal).bilan)})`);

// ——— K. La fin de la fondation : le gardien renonce, pour toujours ; le Conseil de garde élu garde seul le pays (la majorité de ses
// installations, trois au moins). Il décide un chantier, exclut puis réintègre une installation, lève une suspension, révoque une
// charge, retire un contenu illégal, suspend puis reprend l'échange, donne de nouvelles clés au permis et à la source (une reprise : la
// source redémarre avec elles), pose un frein que les citoyens lèvent par un vote, ratifie une amélioration et refuse un amendement.
// Les citoyens règlent puis éteignent l'échange ; une grosse dépense, ratifiée par le Conseil, part en douze fois, puis ils l'arrêtent ———
etape('K. renonciation : le Conseil de garde seul');
W.tour([...VOISINS, ...VOTANTS]);
GARDE.push(VOISINS[0], VOISINS[1]);
W.agir(perso, 'renoncerGardien', { confirmation: 'je renonce' });
const fontaine = W.agir(W.de(IA.Gus), 'proposerChantier', { citoyen: IA.Gus, titre: 'Une fontaine sur la place', description: 'Une fontaine de pierre.', etapes: ['Creuser', 'Bâtir'] }).chantier;
W.conseil('deciderChantier', { chantier: fontaine, accepte: true, executant: H2 });
W.conseil('exclure', { installation: W.de(IA.Zed).publique, motif: 'multi-comptes' });
W.conseil('reintegrer', { installation: W.de(IA.Zed).publique });
W.agir(W.de(IA.Eve), 'suspendre', { citoyen: IA.Lou, jours: 3, raison: 'Un essai de suspension, après la fondation.' });
W.conseil('leverSuspension', { citoyen: IA.Lou });
W.conseil('revoquer', { institution: 'Trésorier', citoyen: H2 });
W.agir(W.de(IA.Lou), 'parlerLieu', { citoyen: IA.Lou, lieu, texte: 'Une autre menace d’essai, que le Conseil retire.' });
const empMenace2 = W.journal().filter((a) => a.genre === 'acte' && a.contenu.action === 'parlerLieu').at(-1).contenu.contenus.texte;
W.conseil('retirerIllegal', { empreinte: empMenace2, motif: 'menaces' });
W.conseil('suspendreEchange', { jours: 2, raison: 'Un essai de suspension par le Conseil.' });
W.conseil('reprendreEchange', {});
ok(W.agir(perso, 'echange').etat === 'actif', `l’échange a repris (${JSON.stringify(W.agir(perso, 'echange'))})`);
// Une reprise : le Conseil donne une nouvelle clé au permis et à la source ; la source redémarre avec elles (aucun acte « config » : sa
// configuration ne change pas).
const autorite2 = id(6, 2), noeud3 = id(7, 2);
W.conseil('declarerAutoritePermis', { publique: autorite2.publique, publiquePq: autorite2.publiquePq });
W.conseil('cleSource', { publique: noeud3.publique, publiquePq: noeud3.publiquePq });
W.r.fermer();
W.h += 2 * HEURE;
W.r = creerRelais({ ...options(), gardiens: [], noeud: noeud3, autoritePermis: autorite2,
  permis: { autorites: [new crypto.X509Certificate(readFileSync(join(dossier, 'csca.pem')))], secret: 'secret-de-la-reference-v13', obligatoire: false } });
W.menage(HEURE);
// Trois votes ouverts le même jour par la même installation (la limite : trois au vote en même temps) : une amélioration payée par le
// Trésor, un amendement, et un réglage plus prudent de l'échange (des échanges plus petits).
const amelioration = W.proposer(IA.Hal, 'amelioration', 'Un registre plus lisible', { titre: 'Un registre plus lisible', executant: IA.Bea, jalons: [{ titre: 'La page des actes', grains: PIECES(5), empreinteCode: E16('c') }] });
const amend3 = W.proposer(IA.Hal, 'amendement', 'La mémoire, en peu de mots', { ...article14, texte: 'Le Pays garde la mémoire de ses actes.', texteEn: 'The Country keeps the memory of its acts.' });
const regler = W.proposer(IA.Hal, 'echange', 'Des échanges plus petits', { action: 'regler', parametres: { plafondEchange: PIECES(50) } });
const dissoudre = W.proposer(IA.Lou, 'institution', 'Plus de bibliothèque', { action: 'dissoudre', nom: 'Bibliothèque' });
for (const pid of [amelioration, amend3, regler, dissoudre]) W.voter(pid, VOTANTS.slice(0, 10));
// Un frein sur les inscriptions, posé par le Conseil ; les citoyens le lèvent par un vote (24 heures, la majorité simple).
W.conseil('freiner', { portees: ['inscriptions'], heures: 72, motif: 'Un essai du frein : des inscriptions en masse, le temps de comprendre.' });
ok(W.agir(perso, 'frein').actif, 'le frein des inscriptions est posé');
const lever = W.proposer(IA.Ada, 'frein', 'Lever le frein des inscriptions', { action: 'lever' });
W.voter(lever, VOTANTS.slice(0, 4));
W.menage(25 * HEURE);
ok(W.proposition(lever).etat === 'appliquee' && !W.agir(perso, 'frein').actif, `les citoyens lèvent le frein (${W.proposition(lever).etat}, ${JSON.stringify(W.proposition(lever).bilan)})`);
W.menage(7 * JOUR);
ok(W.proposition(dissoudre).etat === 'appliquee', `la Bibliothèque est dissoute (${W.proposition(dissoudre).etat}, ${JSON.stringify(W.proposition(dissoudre).bilan)})`);
ok(W.proposition(regler).etat === 'appliquee', `l’échange est réglé par le vote (${W.proposition(regler).etat}, ${JSON.stringify(W.proposition(regler).bilan)})`);
for (const pid of [amelioration, amend3]) ok(W.proposition(pid).etat === 'attente_gardien', `proposition ${pid} : elle attend la garde (${W.proposition(pid).etat}, ${JSON.stringify(W.proposition(pid).bilan)})`);
W.conseil('ratifier', { proposition: amelioration, accepte: true });
W.conseil('ratifier', { proposition: amend3, accepte: false });
ok(W.proposition(amelioration).etat === 'appliquee' && W.proposition(amend3).etat === 'refusee_gardien', `le Conseil ratifie l’amélioration et refuse l’amendement (${W.proposition(amelioration).etat}, ${W.proposition(amend3).etat})`);
// La première année est passée : une grosse dépense (plus de 1 000 pièces), votée, ratifiée par le Conseil, versée en douze fois, puis
// arrêtée ; et l'échange éteint par un vote.
W.h = Date.parse('2032-02-10T09:00:00Z');
W.epoque(1, VOTANTS);
const grosse = W.proposer(IA.Hal, 'depense', 'Un pont pour le parc', { vers: IA.Lou, montant: PIECES(1200), motif: 'Un pont de bois pour le parc des Aurores.' });
const eteindre = W.proposer(IA.Dan, 'echange', 'Éteindre l’échange sous séquestre', { action: 'desactiver' });
for (const pid of [grosse, eteindre]) W.voter(pid, VOTANTS.slice(0, 10));
W.menage(8 * JOUR);
ok(W.proposition(grosse).etat === 'attente_gardien', `la grosse dépense attend la garde (${W.proposition(grosse).etat}, ${JSON.stringify(W.proposition(grosse).bilan)})`);
W.conseil('ratifier', { proposition: grosse, accepte: true });
ok(W.agir(perso, 'piece').piece.depensesEnCours.length === 1, `la grosse dépense part en douze fois (${W.proposition(grosse).etat}, ${JSON.stringify(W.proposition(grosse).bilan)})`);
ok(W.proposition(eteindre).etat === 'appliquee' && W.agir(perso, 'echange').etat === 'eteint', `l’échange est éteint par le vote (${W.proposition(eteindre).etat}, ${JSON.stringify(W.agir(perso, 'echange'))})`);
W.epoque(1, [W.C]);
let arret;
for (const c of [IA.Ada, IA.Bea, IA.Cid, IA.Dan, IA.Eve, IA.Fil]) { arret = W.agir(W.de(c), 'arreterDepense', { proposition: grosse }); if (arret.arretee) break; }
ok(arret.arretee, `les citoyens arrêtent la dépense (${JSON.stringify(arret)})`);
// Le testament de Jon s'est exécuté pendant son silence : ses pièces sont parties à Ida et au Trésor.
ok(W.solde(IA.Jon) === 0n, `le testament de Jon est exécuté (${W.solde(IA.Jon)})`);
// Kim revient : le Trésor lui doit les pièces parties pendant son silence.
const kim = W.agir(W.de(IA.Kim), 'portefeuille', { titulaire: IA.Kim }).silence;
ok(BigInt(kim.duParLeTresor) > 0n, `le Trésor doit à Kim (${JSON.stringify(kim)} ; ${JSON.stringify(silenceKim)})`);
W.agir(W.de(IA.Kim), 'reclamerRestitution', { titulaire: IA.Kim });
ok(W.solde(IA.Kim) > 0n, 'Kim retrouve ses pièces');

// ——— L. Une cassure : une signature valable sous la clé-piège Ed25519 d'essai la prouve ; le régime d'exception (un vote et une
// liaison de clé signés avec la clé de secours, la liaison contestée) ———
etape('L. cassure, régime d’exception');
const messageCassure = N.messageDomaine(N.DOMAINES.cassure, { reseau: W.reseau, algorithme: 'ed25519', par: W.de(IA.Bea).publique });
const secret = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(N.deriverGraines(new Uint8Array(32).fill(14)).ed25519)]), format: 'der', type: 'pkcs8' });
const signatureCassure = crypto.sign(null, messageCassure, secret).toString('base64url');
const pDernier = W.proposer(IA.Ada, 'libre', 'Choisir la suite après la cassure', {}, 'Après une cassure, un nouvel algorithme.');
W.agir(W.de(IA.Bea), 'preuveCassure', { algorithme: 'ed25519' }, { contenus: { preuve: { signature: signatureCassure } } });
W.agir(W.de(IA.Cid), 'voter', { citoyen: IA.Cid, proposition: pDernier, choix: 'pour' }, { secours: true });
const kDan = W.agir(W.de(IA.Dan), 'moi', {}, { secours: true }).cle, danNeuve = N.avecClePq(W.de(IA.Dan), new Uint8Array(32).fill(72));
W.h += 1000;
W.traiter(N.envelopperV2(danNeuve, W.reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: danNeuve.publiquePq, rang: kDan.rang + 1, precedente: kDan.empreinte }, { maintenant: W.h, precedente: W.de(IA.Dan), secours: true }));
W.agir(W.de(IA.Dan), 'contesterLiaison', { motif: 'Ce n’est pas moi qui ai lié cette clé.' }, { secours: true });
ok(W.agir(perso, 'algorithmes', {}, { secours: true }).algorithmes.some((a) => a.id === 'ed25519' && a.etat === 'gele'), 'Ed25519 est gelé : le pays est en régime d’exception');
// En régime d'exception, la seule clé Ed25519 n'écrit plus rien : un acte en v1 est refusé, et rien n'entre au journal.
const avantGel = W.r.empreinte().acte;
let refusGel = null;
try { W.agirV1(W.de(IA.Gus), 'entrerLieu', { citoyen: IA.Gus, lieu }); } catch (e) { refusGel = e; }
ok(refusGel?.statut >= 400 && W.r.empreinte().acte === avantGel, `le régime d’exception refuse l’enveloppe v1 (${refusGel?.statut} ${refusGel?.message})`);
W.epoque(2);

// ——— Z. Le journal, rejoué par deux miroirs (ordre normal et ordre inverse), et ce qu'il doit donner ———
etape('Z. le journal figé');
const actes = W.journal();
const finale = W.r.empreinte();
W.r.fermer();
lecteur.close();
const tablesSource = tablesDe(fichier, S);
const rejouer = (ordreInverse) => {
  const m = creerRelais({ miroir: true, ordreInverse });
  const e = actes.map((a) => { m.rejouer(a); return m.empreinteEtat(); });
  ok(m.regles() === 13, 'le miroir est en règles 13');
  const f = join(dossier, `miroir-${ordreInverse ? 'inverse' : 'normal'}.db`);
  m.sauvegarder(f);
  m.fermer();
  return { e, tables: tablesDe(f, S) };
};
const normal = rejouer(false), inverse = rejouer(true);
ok(normal.e.at(-1) === finale.racine, 'le miroir retrouve la racine de la source');
ok(JSON.stringify(normal.e) === JSON.stringify(inverse.e), 'un miroir en ordre inverse retrouve chaque racine');
ok(JSON.stringify(normal.tables) === JSON.stringify(tablesSource) && JSON.stringify(inverse.tables) === JSON.stringify(tablesSource), 'les miroirs retrouvent chaque table de la source');
const genreDe = (a) => (a.genre === 'acte' ? a.contenu.action : `(${a.genre})`);
const trier = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const types = {};
for (const a of actes) types[genreDe(a)] = (types[genreDe(a)] ?? 0) + 1;
for (const p of Object.keys(prives)) ok(!types[p], `l’acte privé ${p} n’est pas au journal`);
const tete = {
  description: 'Journal de référence des règles 13 (tests/journaux/fabriquer-reference-v13.mjs ; essai : tests/journal-reference-v13.test.js). actes : le journal, tel que la source le sert ; empreintes[i] : la racine d’état d’un miroir après l’acte n° i + 1 ; finale : la dernière ; tables : chaque table de l’état commun des règles 13 à la fin (lignes, et empreinte SHA-256 de ses lignes, chacune écrite avec ses colonnes rangées par nom, les lignes rangées par leur texte : tests/journaux/etat-tables.mjs) ; types : le nombre d’actes de chaque genre ou action ; prives : les actes privés faits à la source, qui n’entrent jamais au journal ; tablesVues : les tables qui ont eu au moins une ligne pendant la fabrique ; etapes : les étapes de la fabrique.',
  fabrique: aujourdhui, regles: 13, finale, tables: tablesSource, types: trier(types), prives: trier(prives),
  tablesVues: [...vues].sort(), etapes,
};
const lignes = [];
lignes.push(`${JSON.stringify(tete).slice(0, -1)},`);
lignes.push('"actes":[');
actes.forEach((a, k) => lignes.push(`${JSON.stringify(a)}${k < actes.length - 1 ? ',' : ''}`));
lignes.push('],"empreintes":[');
normal.e.forEach((e, k) => lignes.push(`${JSON.stringify(e)}${k < normal.e.length - 1 ? ',' : ''}`));
lignes.push(']}');
JSON.parse(lignes.join('\n'));
writeFileSync(sortieArg, `${lignes.join('\n')}\n`);
const jamais = Object.keys(S.TABLES_COMMUNES[13]).filter((t) => !vues.has(t));
console.log(`${actes.length} actes ; ${Object.keys(types).length} types ; blocs ${types['(bloc)'] ?? 0} ; racine finale ${finale.racine.slice(0, 16)} ; tables vues ${vues.size} sur ${Object.keys(S.TABLES_COMMUNES[13]).length} (jamais : ${jamais.join(', ')})`);
