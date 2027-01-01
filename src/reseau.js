// Le réseau des nœuds et des témoins du Pays (SPECIFICATION-V2.md, § R2, R4, R5 ; règles 6). Réseau d'essai : la pièce
// n'a aucune valeur. Ce module tient la part du réseau qui est dans l'ÉTAT commun (rejouée par chaque miroir) :
//   · le registre des nœuds (§ R2) : déclarer un nœud (signé par son opérateur, depuis sa machine ; il reçoit une
//     délégation, la clé du nœud, qui ne porte que les gestes du nœud), le prouver (3 attestations de 3 autres
//     installations qui ont lu sa fiche et son défi), ses preuves de suivi (la racine d'état de chaque point), ses fautes ;
//     une caution de 20 pièces, 3 nœuds par installation, une déclaration par jour, 14 jours de citoyenneté ;
//   · les points de contrôle et les témoins (§ R4) : le bloc de point ne montre qu'un ENGAGEMENT sur la racine d'état ;
//     chaque témoin rejoue, s'engage (sa propre racine, cachée par un sel), puis, 2 minutes après le bloc, révèle et signe
//     son vote de finalité ; la source révèle la racine et l'aléa. ⌈2n/3⌉ révélations concordantes avec la source font un
//     certificat ; ⌊n/3⌋ + 1 discordantes, un LITIGE (pas de finalité, aucune pénalité automatique). L'heure témoin est la
//     médiane des heures signées par les témoins du dernier point certifié. Les défis tirés après la révélation (un panier
//     de l'état et son chemin) démasquent un témoin qui recopie la racine sans tenir l'état ;
//   · l'élection des validateurs (§ R5) : candidatures (30 jours de citoyenneté, un nœud actif depuis 14 jours qui a prouvé
//     95 % des points, aucune faute depuis un an, une par installation, caution de 200 pièces), vote par liste sans doublon,
//     décompte par Phragmén séquentiel en fractions exactes (BigInt), quorum, et le comité qui entre en fonction deux blocs
//     plus tard. La table « validateurs » n'est écrite QUE par la clôture d'une élection ou par une faute prouvée ;
//   · les équivoques des témoins : deux votes signés du même validateur, à la même hauteur, pour deux blocs ou deux racines
//     différents. La preuve se vérifie seule ; inscrite, elle exclut le validateur (sa caution va au Trésor, un an sans se
//     présenter). Un simple miroir n'est que marqué.
//   · Règles 11 (la passation) : les MANDATS des témoins. Un comité élu en entier reçoit des mandats échelonnés (90, 60
//     et 30 jours, par tiers, dans l'ordre de Phragmén), puis chaque siège se renouvelle pour 90 jours par une élection
//     partielle : le comité se renouvelle par tiers, jamais d'un coup. Un comité ne descend jamais sous 4 membres : un
//     mandat échu est prolongé tant que son départ ferait passer le comité sous 4, jusqu'à l'entrée de son successeur. Les
//     citoyens révoquent un témoin par un vote aux deux tiers, avec un motif public ; il est remplacé par le premier
//     suppléant de la dernière élection (l'ordre de Phragmén), sinon il part si le comité garde 4 membres, sinon il reste
//     « en sursis » jusqu'à l'élection partielle de son successeur. Une révocation n'est pas une faute prouvée : la caution
//     est rendue. Seule une équivoque prouvée (une faute, vérifiable par tous) prend la caution et exclut aussitôt, même si
//     le comité passe sous 4 (la source signe alors seule, jusqu'au suppléant ou à l'élection partielle).
// Ce qui n'est pas dans l'état vit ailleurs : le veilleur (src/veilleur.js : DNS, adresses interdites, fiche), le logiciel
// du témoin (src/temoin.js : son registre local des racines signées), les secrets d'un point à la source (src/relais.js).
// Module de règles : ni hasard, ni heure de la machine, ni flottants transcendants, ni localeCompare
// (tests/determinisme.test.js). Le hasard des points (l'aléa de la source, le sel d'un témoin) est tiré HORS d'ici.
import { createHash } from 'node:crypto';
import { b64url, canonique, deb64url } from './canonique.js';
import { ALGO_PQ, DOMAINES, clePubliqueStricte, empreinteCle, verifierHybride } from './signature-pq.js';
import { PANIERS, verifierInclusion } from './arbre.js';
import { GRAINS_PAR_PIECE, REGLES_AUDIT5, REGLES_PASSATION, REGLES_PROTECTIONS, REGLES_RESEAU, TEXTE_ESSAI, jourUtc, mediane } from './socle.js';

const JOUR = 86_400_000;
const PIECE = GRAINS_PAR_PIECE;
export const LIMITES_NOEUDS = Object.freeze({
  noeudsParInstallation: 3, declarationsParJour: 1, ancienneteJours: 14, caution: 20 * PIECE,
  attestationsRequises: 3, attestationsParJour: 10, muetMs: 48 * 3_600_000, retireJours: 30,
  pointMinutes: 10,                 // un point de contrôle toutes les 10 minutes (réglable à la genèse d'un réseau d'essai)
  revelationMs: 120_000,            // les révélations viennent 2 minutes après le bloc de point ; les engagements avant
  preuveMs: 10 * 60_000,            // un nœud prouve un point dans les 10 minutes qui suivent sa révélation par la source
  defiMs: 10 * 60_000,              // un témoin répond à son défi dans les 10 minutes
  candidatureJours: 30, noeudActifJours: 14, pointsProuvesPourMille: 950, fauteJours: 365, cautionValidateur: 200 * PIECE,
  installationsActivesMin: 10, candidatsMin: 4, sieges: Object.freeze([4, 7, 21]), mandatJours: 90, comiteMin: 4,
  installationsActivesJours: 30, quorumElection: 3, quorumElection13: 4, quorumPourcent13: 10, ancienneteVoteJours: 14, engagementTexte: 300,
});
// Règles 11 : les mandats des témoins. tiersJours : la durée du premier mandat selon le rang de Phragmén (rang 0, 3, 6… :
// 90 jours ; 1, 4, 7… : 60 ; 2, 5, 8… : 30) ; ensuite, chaque mandat dure 90 jours. avanceJours : une élection partielle
// pourvoit aussi les sièges qui finissent dans les 14 jours. La révocation : deux tiers des voix exprimées, motif public.
// cautionJours (règles 12, troisième audit) : la caution d'un témoin qui part n'est rendue que 30 jours après son départ ; une
// équivoque signée pendant son mandat et prouvée d'ici là la prend encore.
export const LIMITES_MANDATS = Object.freeze({ mandatJours: 90, tiersJours: Object.freeze([90, 60, 30]), comiteMin: 4, avanceJours: 14, motifMin: 20, motifMax: 600, cautionJours: 30 });
export const ROLES_NOEUD = Object.freeze(['miroir', 'archive', 'presence']);
export const ETATS_NOEUD = Object.freeze(['declare', 'prouve', 'actif', 'en_desaccord', 'muet', 'retire', 'exclu']);
// Les gestes de la clé d'un nœud (sa délégation) : jamais rien d'autre. modifierNoeud ne lui permet que « version ».
export const DROITS_NOEUD = Object.freeze(['prouverNoeud', 'modifierNoeud', 'engagementTemoin', 'revelationTemoin', 'reponseDefi']);
export const TEXTES_RESEAU = Object.freeze({
  phrase: 'Aucun nœud ne vous demandera votre phrase de secours.',
  phase0: 'Phase 0 : le registre est tenu par une seule machine, la source. Chaque bloc est « signé par l’opérateur ». Les miroirs vérifient tout ; les témoins élus viendront dès qu’il y aura 10 installations actives et 4 candidats.',
  phase1: 'Phase 1 : un comité de témoins élus certifie les points de contrôle (⌈2n/3⌉ témoins). La source propose encore les blocs ; elle peut refuser ou retarder un acte, mais plus réécrire l’histoire sans être démasquée.',
  litige: 'Un point est en LITIGE : des témoins ne retrouvent pas la racine annoncée par la source. Rien n’est définitif sur ce point tant qu’il n’est pas éclairci.',
});

// ——— Les formes pures (exportées : le témoin, le veilleur, le kit et les tests les recalculent) ———
// L'adresse d'un nœud : HTTPS sur le port 443, un nom de domaine (ni IP, ni nom local, ni « xn-- »). Un réseau d'essai né
// avec « adressesLocales » (tests, démo) accepte aussi http://127.0.0.1:<port>.
export const ADRESSE_NOEUD = /^https:\/\/([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;
export const ADRESSE_LOCALE = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/;
export function verifierAdresseNoeud(adresse, { locales = false } = {}) {
  const a = String(adresse ?? '');
  if (locales && ADRESSE_LOCALE.test(a) && Number(ADRESSE_LOCALE.exec(a)[1]) <= 65535) return a;
  if (a.length > 253 + 8 || !ADRESSE_NOEUD.test(a)) throw Object.assign(new Error('Adresse du nœud : https://nom.domaine (port 443, sans chemin, sans adresse IP ni nom local).'), { statut: 400 });
  if (a.includes('xn--')) throw Object.assign(new Error('Adresse du nœud : les noms internationalisés (xn--) sont refusés, ils servent à imiter un autre nom.'), { statut: 400 });
  if (/\.(local|localhost|internal|lan|home|test|invalid|example|onion)$/.test(a)) throw Object.assign(new Error('Adresse du nœud : un nom public, pas un nom local.'), { statut: 400 });
  return a;
}
const sha512 = (...parties) => { const h = createHash('sha512'); for (const p of parties) h.update(p); return h.digest(); };
const SEP = Buffer.from([0]);
const texteOctets = (t) => Buffer.from(String(t), 'utf8');
// L'engagement de la source sur la racine d'un point : SHA-512("pays:engagement-etat:v1\0" ‖ racine ‖ aléa de 32 octets).
export const engagementEtat = (racine, alea) => b64url(sha512(texteOctets('pays:engagement-etat:v1\0'), texteOctets(racine), deb64url(alea, 'Aléa')));
// L'engagement d'un témoin : SHA-512("pays:temoin:v1\0" ‖ hauteur ‖ 0 ‖ racine ‖ 0 ‖ id ‖ 0 ‖ sel de 32 octets).
export const engagementTemoin = ({ hauteur, racine, validateur, sel }) => b64url(sha512(texteOctets('pays:temoin:v1\0'), texteOctets(hauteur), SEP, texteOctets(racine), SEP, texteOctets(validateur), SEP, deb64url(sel, 'Sel')));
// Règles 13 (D45) : l'engagement d'un NŒUD sur la racine d'un point, posé AVANT la révélation par la source, et révélé
// seulement après : SHA-512("pays:preuve-noeud:v1\0" ‖ hauteur ‖ 0 ‖ racine ‖ 0 ‖ numéro du nœud ‖ 0 ‖ sel de 32 octets).
// Lié au nœud et à la hauteur : l'engagement d'un autre nœud, ou d'un autre point, ne s'ouvre pas sur la même racine.
export const engagementNoeud = ({ hauteur, racine, noeud, sel }) => b64url(sha512(texteOctets('pays:preuve-noeud:v1\0'), texteOctets(hauteur), SEP, texteOctets(racine), SEP, texteOctets(noeud), SEP, deb64url(sel, 'Sel')));
// Le défi d'un témoin : le panier (0 à 4 095) tiré de l'aléa révélé et de son identifiant.
export const panierDefi = (alea, validateur) => { const h = sha512(texteOctets('pays:defi:v1\0'), deb64url(alea, 'Aléa'), texteOctets(validateur)); return ((h[0] << 4) | (h[1] >> 4)) % PANIERS; };
// Ce que signe un témoin : son engagement (domaine « pays:noeud:v1 ») et son vote de finalité (« pays:vote:v1 »).
export const messageEngagement = ({ reseau, hauteur, validateur, engagement, heure }) => ({ genre: 'engagement', reseau, hauteur, validateur, engagement, heure });
export const voteFinalite = ({ reseau, hauteur, bloc, racine }) => ({ reseau, hauteur, etape: 'finalite', bloc, racine });
// Ce que signe la nouvelle clé d'un nœud quand son opérateur la change (changerCleNoeud).
export const messageChangerCle = ({ reseau, noeud, cle_ed: cleEd, cle_pq: clePq }) => ({ genre: 'changerCle', reseau, noeud, cle_ed: cleEd, cle_pq: clePq });
// Cinquième audit : la preuve, signée par la clé du nœud, qu'il est bien à l'installation qui le déclare, à cette adresse.
export const messageDeclarerNoeud = ({ reseau, installation, adresse }) => ({ genre: 'declarerNoeud', reseau, installation, adresse });
// La fiche d'un nœud (/.well-known/pays-noeud.json) : le même message que prouverNoeud, signé par la clé du nœud.
export const messageFiche = (f) => ({ but: 'pays-noeud', reseau: f.reseau, noeud: f.noeud, cle: f.cle, adresse: f.adresse, defi: f.defi, role: f.role, protocole: 1, version: f.version ?? '', point: f.point ?? null });
export function verifierFiche(fiche, cles) {
  try { return verifierHybride(cles, DOMAINES.noeud, messageFiche(fiche), { signature: fiche?.signature, signature_pq: fiche?.signature_pq }); } catch { return false; }
}
// Règles 13 (D45) : la lecture de la fiche d'un nœud, signée par la clé du nœud POUR l'installation qui l'atteste (servie à
// /.well-known/pays-noeud.json?pour=<installation>). Le défi est public (c'est l'empreinte de la déclaration) : seule cette
// signature, faite pour un seul lecteur, dit qu'on a eu affaire au nœud lui-même.
export const messageLecture = ({ reseau, noeud, adresse, defi, pour }) => ({ genre: 'lectureFiche', reseau, noeud, adresse, defi, pour });
export function verifierLecture(lecture, cles, attendu) {
  try { return verifierHybride(cles, DOMAINES.noeud, messageLecture(attendu), { signature: lecture?.signature, signature_pq: lecture?.signature_pq }); } catch { return false; }
}
// Deux votes du même validateur, au même réseau et à la même hauteur, pour deux blocs (ou deux racines) différents : une
// équivoque, qui se vérifie seule. cles : les clés de ce validateur. Rend true ou false, ne lève jamais.
export function equivoqueVotes(v1, v2, cles, reseau) {
  try {
    if (!v1 || !v2 || v1.validateur !== v2.validateur || v1.hauteur !== v2.hauteur || !Number.isSafeInteger(v1.hauteur)) return false;
    if (v1.bloc === v2.bloc && v1.racine === v2.racine) return false;
    const ok = (v) => verifierHybride(cles, DOMAINES.vote, voteFinalite({ reseau, hauteur: v.hauteur, bloc: v.bloc, racine: v.racine }), { signature: v.signature, signature_pq: v.signature_pq });
    return ok(v1) && ok(v2);
  } catch { return false; }
}
// ⌈2n/3⌉ et ⌊n/3⌋ + 1, en entiers.
export const seuilCertificat = (n) => Math.floor((2 * n + 2) / 3);
export const seuilLitige = (n) => Math.floor(n / 3) + 1;

// ——— § R5. Phragmén séquentiel, en fractions exactes ———
// bulletins : listes d'identifiants de candidats (sans doublon) ; candidats : dans l'ordre d'inscription (départage) ;
// sieges : combien en élire. charge(v) = 0 ; tant qu'il reste des sièges, chaque candidat non élu c a le score
// (1 + Σ charge(v), v ∈ soutiens de c) / |soutiens| ; le plus petit est élu (le premier inscrit en cas d'égalité), et la
// charge de chacun de ses soutiens devient ce score.
const pgcd = (a, b) => { let x = a < 0n ? -a : a, y = b < 0n ? -b : b; while (y) [x, y] = [y, x % y]; return x || 1n; };
const reduire = ([n, d]) => { const g = pgcd(n, d); return [n / g, d / g]; };
export function phragmen(bulletins, candidats, sieges) {
  const charge = bulletins.map(() => [0n, 1n]);
  const elus = [];
  while (elus.length < sieges) {
    let meilleur = null;
    for (const c of candidats) {
      if (elus.includes(c)) continue;
      const soutiens = [];
      bulletins.forEach((b, i) => { if (b.includes(c)) soutiens.push(i); });
      if (!soutiens.length) continue;
      let somme = [1n, 1n];
      for (const v of soutiens) somme = reduire([somme[0] * charge[v][1] + charge[v][0] * somme[1], somme[1] * charge[v][1]]);
      const score = reduire([somme[0], somme[1] * BigInt(soutiens.length)]);
      if (!meilleur || score[0] * meilleur.score[1] < meilleur.score[0] * score[1]) meilleur = { c, score, soutiens };
    }
    if (!meilleur) break;
    elus.push(meilleur.c);
    for (const v of meilleur.soutiens) charge[v] = meilleur.score;
  }
  return elus;
}

// ——— L'état ———
// relais : ce que seul le Relais sait faire (créer, changer ou révoquer la délégation d'un nœud ; le dernier bloc).
// pays : { citoyen, moi, enCharge, archiver, suspension, anciennete, atomique, monnaie() }.
// lireContenu(empreinte) : un contenu détaché (objet) rangé sur ce nœud, ou null s'il est absent ou retiré.
export function etendreReseau({ db, un, tous, faire, erreur, horloge, regles, GARDIENS, contexte = () => null, reseau = () => null, numeroActe = () => 0, lireConfig = () => null, relais = {}, pays, lireContenu = () => null }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS noeuds (id INTEGER PRIMARY KEY, installation TEXT NOT NULL, operateur TEXT NOT NULL, adresse TEXT NOT NULL, cle_pq TEXT NOT NULL,
      empreinte_cle TEXT NOT NULL UNIQUE, delegation INTEGER NOT NULL, role TEXT NOT NULL, etat TEXT NOT NULL, pays_hote TEXT, reseau_hote TEXT, version TEXT,
      defi TEXT NOT NULL, dernier_point INTEGER, depuis INTEGER NOT NULL, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS noeuds_adresse ON noeuds (adresse, etat);
    CREATE TABLE IF NOT EXISTS cles_noeuds (noeud INTEGER NOT NULL, cle_pq TEXT NOT NULL, debut INTEGER NOT NULL, fin INTEGER, PRIMARY KEY (noeud, debut));
    CREATE TABLE IF NOT EXISTS attestations_noeuds (id INTEGER PRIMARY KEY, noeud INTEGER NOT NULL, installation TEXT NOT NULL, defi_lu TEXT NOT NULL, fiche_h TEXT NOT NULL, ip_vue TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS preuves_noeuds (noeud INTEGER NOT NULL, point INTEGER NOT NULL, racine TEXT NOT NULL, accord INTEGER NOT NULL, acte INTEGER NOT NULL, PRIMARY KEY (noeud, point));
    CREATE TABLE IF NOT EXISTS fautes_noeuds (id INTEGER PRIMARY KEY, noeud INTEGER NOT NULL, genre TEXT NOT NULL, point INTEGER NOT NULL, acte INTEGER NOT NULL);
    -- Règles 13 (D45) : les engagements des nœuds sur la racine d'un point, posés avant sa révélation par la source.
    CREATE TABLE IF NOT EXISTS engagements_noeuds (noeud INTEGER NOT NULL, point INTEGER NOT NULL, engagement TEXT NOT NULL, acte INTEGER NOT NULL, PRIMARY KEY (noeud, point));
    CREATE TABLE IF NOT EXISTS points (hauteur INTEGER PRIMARY KEY, bloc TEXT NOT NULL, le INTEGER NOT NULL, engagement TEXT NOT NULL, racine TEXT, alea TEXT, revele INTEGER,
      etat TEXT NOT NULL, validateurs TEXT NOT NULL, heure_temoin INTEGER, acte INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS engagements_temoins (hauteur INTEGER NOT NULL, validateur TEXT NOT NULL, engagement TEXT NOT NULL, heure INTEGER NOT NULL, acte INTEGER NOT NULL, PRIMARY KEY (hauteur, validateur));
    CREATE TABLE IF NOT EXISTS revelations_temoins (hauteur INTEGER NOT NULL, validateur TEXT NOT NULL, racine TEXT NOT NULL, sel TEXT NOT NULL, vote TEXT NOT NULL, accord INTEGER, acte INTEGER NOT NULL, PRIMARY KEY (hauteur, validateur));
    CREATE TABLE IF NOT EXISTS defis (hauteur INTEGER NOT NULL, validateur TEXT NOT NULL, panier INTEGER NOT NULL, etat TEXT NOT NULL, echeance INTEGER NOT NULL, acte INTEGER NOT NULL, PRIMARY KEY (hauteur, validateur));
    CREATE TABLE IF NOT EXISTS candidatures (id INTEGER PRIMARY KEY, citoyen TEXT NOT NULL, installation TEXT NOT NULL, noeud INTEGER NOT NULL, engagement TEXT NOT NULL, etat TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS comite_prevu (hauteur INTEGER PRIMARY KEY, election INTEGER NOT NULL, liste TEXT NOT NULL);
    -- Règles 11 : les mandats des témoins, les suppléants de chaque élection (ordre de Phragmén), les entrées prévues.
    CREATE TABLE IF NOT EXISTS mandats_temoins (validateur TEXT PRIMARY KEY, election INTEGER, candidature INTEGER, tiers INTEGER NOT NULL, debut INTEGER NOT NULL, fin INTEGER NOT NULL,
      etat TEXT NOT NULL, motif TEXT, maj INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS suppleants_temoins (election INTEGER NOT NULL, rang INTEGER NOT NULL, candidature INTEGER NOT NULL, etat TEXT NOT NULL, PRIMARY KEY (election, rang));
    CREATE TABLE IF NOT EXISTS entrees_temoins (id INTEGER PRIMARY KEY, hauteur INTEGER NOT NULL, election INTEGER, liste TEXT NOT NULL, sortants TEXT NOT NULL);
    -- Règles 12 : les cautions des témoins partis, rendues 30 jours après leur départ (ou prises par une équivoque prouvée).
    CREATE TABLE IF NOT EXISTS cautions_temoins (candidature INTEGER PRIMARY KEY, citoyen TEXT NOT NULL, rendue_le INTEGER NOT NULL, etat TEXT NOT NULL, maj INTEGER NOT NULL);
  `);
  const L = LIMITES_NOEUDS;
  const actif = () => regles() >= REGLES_RESEAU;
  const exiger = () => { if (!actif()) throw erreur('Action inconnue.', 404); };
  const essai = () => lireConfig('reseauEssai') || {};
  const pointMs = () => (Number.isSafeInteger(essai().pointMinutes) && essai().pointMinutes > 0 ? essai().pointMinutes : L.pointMinutes) * 60_000;
  const acte = () => numeroActe();
  const ctx = () => contexte() || {};
  const noeud = (id) => { const n = un('SELECT * FROM noeuds WHERE id = ?', Number(id)); if (!n) throw erreur('Nœud introuvable.', 404); return n; };
  const point = (h) => { const p = un('SELECT * FROM points WHERE hauteur = ?', Number(h)); if (!p) throw erreur('Point de contrôle introuvable à cette hauteur.', 404); return p; };
  const monnaie = () => pays.monnaie();
  const validateursDe = (p) => JSON.parse(p.validateurs);
  const clesValidateur = (id) => { const v = un('SELECT cle_ed, cle_pq FROM validateurs WHERE id = ?', String(id)); return v ? { publique: v.cle_ed, publiquePq: v.cle_pq } : null; };
  const textesCourts = (v, max, nom) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); if (t.length > max) throw erreur(`${nom} : ${max} caractères au plus.`); return t; };
  const b64 = (v, n, nom) => { if (typeof v !== 'string' || !new RegExp(`^[A-Za-z0-9_-]{${n}}$`).test(v)) throw erreur(`${nom} : ${n} caractères base64url.`); return v; };
  const signe = (cles, domaine, objet, s, quoi) => { if (!cles || !verifierHybride(cles, domaine, objet, { signature: s.signature, signature_pq: s.signature_pq })) throw erreur(`${quoi} : signature non valide (les deux signatures sont exigées).`, 401); };
  const parDelegation = (n) => ctx().delegation != null && ctx().delegation === n.delegation;
  // Les signatures d'un nœud voyagent en contenu détaché : le corps porte sa référence. Audit de décembre (M1) : ce sont
  // des preuves, qui ne se retirent jamais (src/socle.js, CONTENUS : « preuve ») ; elles doivent être là partout, chez
  // chaque miroir aussi, et elles y sont vérifiées. Avant, un miroir sautait la vérification d'une signature « retirée » :
  // une source malhonnête pouvait changer la clé d'un nœud ou confisquer une caution sans aucune preuve.
  const REF = /^\u001fc([A-Za-z0-9_-]{86})$/;
  const empreinteDe = (ref, nom) => { const m = typeof ref === 'string' ? REF.exec(ref) : null; if (!m) throw erreur(`« ${nom} » voyage en contenu détaché (contenus.${nom}), dans une enveloppe v2.`, 400); return m[1]; };
  const signatureJointe = (ref, nom) => {
    const v = lireContenu(empreinteDe(ref, nom));
    if (!v) throw erreur(`Il manque le contenu « ${nom} » : une signature se vérifie partout, toujours.`, 409);
    if (typeof v.signature !== 'string' || typeof v.signature_pq !== 'string' || Object.keys(v).length !== 2) throw erreur(`« ${nom} » : { signature, signature_pq }.`);
    return v;
  };
  const parOperateur = (inst, n) => { if (n.installation !== inst || ctx().delegation != null) throw erreur('Réservé à l’opérateur du nœud, avec ses deux clés maîtresses.', 403); };
  const estValidateur = (inst) => Boolean(un('SELECT 1 AS x FROM validateurs WHERE installation = ? AND jusqua IS NULL', inst));
  const compterDuJour = (cle, plafond, message) => {
    const n = un('SELECT valeur FROM compteurs_publics WHERE cle = ?', cle)?.valeur ?? 0;
    if (n >= plafond) throw erreur(message, 429);
    faire('INSERT INTO compteurs_publics (cle, valeur) VALUES (?, 1) ON CONFLICT(cle) DO UPDATE SET valeur = valeur + 1', cle);
  };
  // Huitième audit (règles 13) : un nœud qui prouve garde sa clé ; elle finit un an après sa dernière preuve. Avant, elle mourait un an après la
  // déclaration, même changée, et un témoin en fonction n'y pouvait rien : les témoins de l'ouverture se seraient tus presque ensemble.
  const prolonger = (n) => { if (regles() >= REGLES_AUDIT5 && n) relais.prolongerDelegation(n.delegation, 365 * JOUR); };
  const changerEtat = (n, etat) => { if (n.etat !== etat) faire('UPDATE noeuds SET etat = ?, depuis = ? WHERE id = ?', etat, horloge(), n.id); };
  const noeudPublic = (n) => ({ id: n.id, operateur: n.operateur, adresse: n.adresse, cle: n.empreinte_cle, role: n.role, etat: n.etat, paysHote: n.pays_hote, reseauHote: n.reseau_hote, version: n.version,
    defi: n.defi, dernierPoint: n.dernier_point, depuis: n.depuis, le: n.le, revendiquee: un("SELECT COUNT(*) AS n FROM noeuds WHERE adresse = ? AND etat NOT IN ('retire', 'exclu')", n.adresse).n,
    attestations: un('SELECT COUNT(DISTINCT installation) AS n FROM attestations_noeuds WHERE noeud = ? AND defi_lu = ?', n.id, n.defi).n,
    preuves: un('SELECT COUNT(*) AS n FROM preuves_noeuds WHERE noeud = ? AND accord = 1', n.id).n, fautes: un('SELECT COUNT(*) AS n FROM fautes_noeuds WHERE noeud = ?', n.id).n });

  // ——— Les points de contrôle (appelés par src/relais.js, à la source comme chez un miroir, dans l'acte « bloc ») ———
  // Le prochain bloc est-il un point ? Le premier bloc des règles 6, puis le premier bloc scellé pointMinutes après le dernier.
  const dernierPoint = () => un('SELECT * FROM points ORDER BY hauteur DESC LIMIT 1');
  const pointDu = (le) => { if (!actif()) return false; const d = dernierPoint(); return !d || le >= d.le + pointMs(); };
  function enregistrerPoint({ hauteur, bloc, le, engagement, validateurs }) {
    faire('INSERT INTO points (hauteur, bloc, le, engagement, racine, alea, revele, etat, validateurs, heure_temoin, acte) VALUES (?, ?, ?, ?, NULL, NULL, NULL, ?, ?, NULL, ?)',
      hauteur, bloc, le, engagement, 'engage', JSON.stringify(validateurs), acte());
  }
  // La révélation de la source (acte « revelation ») : la racine et l'aléa doivent redonner l'engagement du bloc.
  function appliquerRevelation({ hauteur, racine, alea } = {}) {
    const p = point(hauteur);
    if (p.etat !== 'engage') throw erreur(`Le point ${hauteur} est déjà révélé : le journal a été retouché.`, 409);
    if (horloge() < p.le + L.revelationMs) throw erreur('Trop tôt : la source révèle un point 2 minutes après son bloc.', 409);
    if (typeof racine !== 'string' || engagementEtat(racine, alea) !== p.engagement) throw erreur(`La racine révélée du point ${hauteur} ne redonne pas l’engagement de son bloc : le journal a été retouché.`, 409);
    faire("UPDATE points SET racine = ?, alea = ?, revele = ?, etat = 'revele' WHERE hauteur = ?", racine, alea, horloge(), p.hauteur);
    faire('UPDATE revelations_temoins SET accord = (racine = ?) WHERE hauteur = ?', racine, p.hauteur);
    faire('UPDATE preuves_noeuds SET accord = (racine = ?) WHERE point = ?', racine, p.hauteur);
    verifierLitige(p.hauteur);
  }
  // ⌊n/3⌋ + 1 révélations discordantes : le point passe en litige (affiché en tête de la page ; aucune pénalité).
  function verifierLitige(h) {
    const p = point(h), n = validateursDe(p).length;
    if (p.etat !== 'revele' || n < L.comiteMin) return;
    const contre = un('SELECT COUNT(*) AS n FROM revelations_temoins WHERE hauteur = ? AND accord = 0', h).n;
    if (contre >= seuilLitige(n)) {
      faire("UPDATE points SET etat = 'litige' WHERE hauteur = ?", h);
      pays.archiver('reseau', `Le point de contrôle ${h} est en litige : ${contre} témoins sur ${n} ne retrouvent pas la racine de la source. Rien n’est définitif sur ce point ; aucune pénalité n’est automatique.`, String(h));
    }
  }
  // Le certificat d'un point, préparé par la source : les votes des révélations concordantes, triés par validateur.
  function certificatPret(h) {
    const p = point(h), ids = validateursDe(p), n = ids.length;
    if (p.etat !== 'revele' || n < L.comiteMin) return null;
    // Cinquième audit : seulement les votes qui se revérifient avec les clés en vigueur (un témoin revenu avec une autre clé
    // faisait échouer le certificat à chaque essai, et arrêtait la certification de tous les points suivants).
    const vote = voteFinalite({ reseau: reseau(), hauteur: p.hauteur, bloc: p.bloc, racine: p.racine });
    const valide = (r) => { try { signe(clesValidateur(r.validateur), DOMAINES.vote, vote, r.sig, 'Vote'); return true; } catch { return false; } };
    const accords = tous('SELECT validateur, vote FROM revelations_temoins WHERE hauteur = ? AND accord = 1 ORDER BY validateur', h)
      .map((r) => ({ validateur: r.validateur, sig: lireContenu(r.vote) })).filter((r) => r.sig && valide(r));
    if (accords.length < seuilCertificat(n)) return null;
    return { hauteur: h, bloc: p.bloc, racine: p.racine, signatures: accords.map((r) => ({ validateur: r.validateur, signature: r.sig.signature, signature_pq: r.sig.signature_pq })) };
  }
  // L'acte « certificat », vérifié vote par vote contre les validateurs du point (à la source comme chez un miroir).
  function appliquerCertificat(c) {
    const p = point(c?.hauteur);
    if (p.etat !== 'revele') throw erreur(`Le point ${p.hauteur} ne peut pas être certifié (${p.etat}) : le journal a été retouché.`, 409);
    if (c.bloc !== p.bloc || c.racine !== p.racine || !Array.isArray(c.signatures)) throw erreur('Certificat incohérent avec son point : le journal a été retouché.', 409);
    const ids = validateursDe(p), vus = new Set();
    const vote = voteFinalite({ reseau: reseau(), hauteur: p.hauteur, bloc: p.bloc, racine: p.racine });
    let precedent = '';
    for (const s of c.signatures) {
      if (typeof s?.validateur !== 'string' || !ids.includes(s.validateur) || vus.has(s.validateur) || !(s.validateur > precedent)) throw erreur('Certificat : validateurs inconnus, en double ou mal rangés.', 409);
      signe(clesValidateur(s.validateur), DOMAINES.vote, vote, s, `Certificat, vote de ${s.validateur.slice(0, 12)}…`);
      vus.add(s.validateur); precedent = s.validateur;
    }
    if (vus.size < seuilCertificat(ids.length) || ids.length < L.comiteMin) throw erreur(`Un certificat demande ${seuilCertificat(ids.length)} votes de témoins sur ${ids.length} (et 4 témoins au moins).`, 409);
    const heures = tous('SELECT heure FROM engagements_temoins WHERE hauteur = ? ORDER BY validateur', p.hauteur).map((x) => x.heure);
    faire('INSERT INTO certificats (hauteur, bloc, signatures, acte) VALUES (?, ?, ?, ?)', p.hauteur, p.bloc, canonique(c.signatures), acte());
    faire("UPDATE points SET etat = 'certifie', heure_temoin = ? WHERE hauteur = ?", mediane(heures), p.hauteur);
    // § R4 (paresse) : un défi par témoin qui a concordé : un panier de l'état et son chemin vers la racine du point.
    for (const s of c.signatures) faire("INSERT INTO defis (hauteur, validateur, panier, etat, echeance, acte) VALUES (?, ?, ?, 'ouvert', ?, ?)", p.hauteur, s.validateur, panierDefi(p.alea, s.validateur), horloge() + L.defiMs, acte());
    pays.archiver('reseau', `Le point de contrôle ${p.hauteur} est certifié par ${vus.size} témoins sur ${ids.length}.`, String(p.hauteur));
  }
  // Le comité élu entre en fonction : après le calcul de l'entête du bloc de sa hauteur (il signe à partir du suivant).
  function appliquerComite(hauteur) {
    if (!actif()) return null;
    const c = un('SELECT * FROM comite_prevu WHERE hauteur <= ? ORDER BY hauteur LIMIT 1', hauteur);
    let n = null;
    // Huitième audit (règles 13) : n'entre en fonction qu'une candidature encore ouverte (une installation exclue entre la clôture du vote et ce
    // bloc n'entre pas). S'il en reste moins de quatre, ce comité n'entre pas en fonction : une autre élection peut s'ouvrir.
    const elus = c ? JSON.parse(c.liste) : [], liste = regles() >= REGLES_AUDIT5 ? elus.filter((x) => un('SELECT etat FROM candidatures WHERE id = ?', x.candidature)?.etat === 'ouverte') : elus;
    if (c && regles() >= REGLES_AUDIT5 && liste.length < L.comiteMin) {
      const raison = `élus restants : ${liste.length} ; une installation a été exclue avant l’entrée en fonction, et un comité compte au moins ${L.comiteMin} témoins`;
      const p = un('SELECT titre, bilan FROM propositions WHERE id = ?', c.election);
      faire("UPDATE propositions SET etat = 'inapplicable', bilan = ? WHERE id = ?", JSON.stringify({ ...JSON.parse(p?.bilan || '{}'), raison }), c.election);
      faire('DELETE FROM comite_prevu WHERE hauteur = ?', c.hauteur);
      pays.archiver('vote', `« ${p?.titre} » est adoptée mais inapplicable : ${raison}`, c.election);
    } else if (c) {
      // Règles 11 : les membres sortants d'un comité remplacé en entier finissent leur mandat (caution rendue).
      if (v11()) for (const v of comite()) finirMandat(v, 'fini');
      faire('UPDATE validateurs SET jusqua = ? WHERE jusqua IS NULL', acte());
      for (const v of liste) {
        faire(`INSERT INTO validateurs (id, installation, noeud, cle_ed, cle_pq, empreinte_pq, depuis, jusqua) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
          ON CONFLICT(id) DO UPDATE SET noeud = excluded.noeud, cle_ed = excluded.cle_ed, cle_pq = excluded.cle_pq, empreinte_pq = excluded.empreinte_pq, depuis = excluded.depuis, jusqua = NULL`,
        v.id, v.installation, v.noeud, v.cle_ed, v.cle_pq, v.empreinte_pq, acte());
        faire("UPDATE candidatures SET etat = 'elue' WHERE id = ?", v.candidature);
        // Règles 11 : un mandat échelonné, selon le tiers (le rang de Phragmén) gardé dans la liste.
        if (v11()) poserMandat(v, c.election, Number.isSafeInteger(v.tiers) ? v.tiers : 0);
      }
      faire('DELETE FROM comite_prevu WHERE hauteur = ?', c.hauteur);
      pays.archiver('reseau', `Le comité de ${liste.length} témoins élus entre en fonction (élection ${c.election}) : il certifie les points à partir du bloc ${hauteur + 1}. La machine de la source n’est plus validateur.${v11() ? ' Leurs mandats sont échelonnés (90, 60 et 30 jours) : le comité se renouvellera par tiers.' : ''}`, String(c.election));
      n = liste.length;
    }
    // Règles 11 : les mandats (ceux d'un comité élu avant), les entrées prévues (élection partielle, remplacement), puis les
    // mandats échus, dans cet ordre fixe, à chaque bloc.
    if (v11()) { assurerMandats(); appliquerEntrees(hauteur); expirerMandats(); }
    // Règles 12 : les cautions des témoins partis depuis 30 jours sont rendues.
    if (v12()) rendreCautions();
    return n;
  }

  // ——— Règles 11 : les mandats des témoins ———
  const v11 = () => regles() >= REGLES_PASSATION;
  const v12 = () => regles() >= REGLES_PROTECTIONS;
  const LM = LIMITES_MANDATS;
  // Le comité en fonction : les validateurs élus (un nœud), sans la clé de la source.
  const comite = () => tous('SELECT * FROM validateurs WHERE jusqua IS NULL AND noeud IS NOT NULL ORDER BY id');
  const mandatDe = (id) => un('SELECT * FROM mandats_temoins WHERE validateur = ?', String(id));
  const candidatureElue = (inst) => un("SELECT * FROM candidatures WHERE installation = ? AND etat = 'elue' ORDER BY id DESC LIMIT 1", inst);
  function poserMandat(v, election, tiers) {
    const t = horloge(), cand = v.candidature ?? candidatureElue(v.installation)?.id ?? null;
    faire(`INSERT INTO mandats_temoins (validateur, election, candidature, tiers, debut, fin, etat, motif, maj) VALUES (?, ?, ?, ?, ?, ?, 'en_cours', NULL, ?)
      ON CONFLICT(validateur) DO UPDATE SET election = excluded.election, candidature = excluded.candidature, tiers = excluded.tiers, debut = excluded.debut, fin = excluded.fin, etat = 'en_cours', motif = NULL, maj = excluded.maj`,
    v.id, election ?? null, cand, tiers, t, t + LM.tiersJours[tiers] * JOUR, t);
  }
  // Un témoin quitte le comité : son siège finit (fini, revoque, remplace…), sa candidature est terminée, sa caution
  // rendue (ce n'est pas une faute prouvée), et il peut se présenter de nouveau.
  // Règles 12 (troisième audit, A4) : la caution n'est rendue que 30 jours après le départ (cautions_temoins, rendue par
  // rendreCautions au premier bloc qui suit l'échéance). Avant, elle revenait au bloc même du départ : une équivoque signée
  // pendant le mandat, prouvée un jour plus tard, excluait le témoin sans rien lui prendre.
  function finirMandat(v, etat, motif = null) {
    faire('UPDATE validateurs SET jusqua = ? WHERE id = ? AND jusqua IS NULL', acte(), v.id);
    const m = mandatDe(v.id);
    if (m) faire('UPDATE mandats_temoins SET etat = ?, motif = COALESCE(?, motif), maj = ? WHERE validateur = ?', etat, motif, horloge(), v.id);
    const cand = (m?.candidature != null ? un("SELECT * FROM candidatures WHERE id = ? AND etat = 'elue'", m.candidature) : null) ?? candidatureElue(v.installation);
    if (cand) {
      faire("UPDATE candidatures SET etat = 'terminee' WHERE id = ?", cand.id);
      if (!un('SELECT 1 AS x FROM sequestres WHERE objet = ?', `caution:validateur:${cand.id}`)) return;
      if (v12()) faire("INSERT INTO cautions_temoins (candidature, citoyen, rendue_le, etat, maj) VALUES (?, ?, ?, 'attente', ?) ON CONFLICT(candidature) DO NOTHING", cand.id, cand.citoyen, horloge() + LM.cautionJours * JOUR, horloge());
      else monnaie().libererSequestre(`caution:validateur:${cand.id}`, cand.citoyen, `caution du validateur ${cand.id}, rendue à la fin de son mandat`);
    }
  }
  // Règles 12 : les cautions qui ont attendu leurs 30 jours sans équivoque prouvée reviennent à leur citoyen.
  function rendreCautions() {
    for (const c of tous("SELECT * FROM cautions_temoins WHERE etat = 'attente' AND rendue_le <= ? ORDER BY candidature", horloge())) {
      if (un('SELECT 1 AS x FROM sequestres WHERE objet = ?', `caution:validateur:${c.candidature}`)) monnaie().libererSequestre(`caution:validateur:${c.candidature}`, c.citoyen, `caution du validateur ${c.candidature}, rendue ${LM.cautionJours} jours après la fin de son mandat`);
      faire("UPDATE cautions_temoins SET etat = 'rendue', maj = ? WHERE candidature = ?", horloge(), c.candidature);
    }
  }
  // Règles 12 : une candidature dont l'entrée au comité est déjà prévue (remplacement ou élection partielle) n'est ni
  // suppléante disponible, ni candidate d'une autre élection, tant que cette entrée n'est pas faite.
  const entreePrevue = (cid) => tous('SELECT liste FROM entrees_temoins ORDER BY id').some((e) => JSON.parse(e.liste).some((x) => x.candidature === cid));
  // Un comité élu avant les règles 11 reçoit ses mandats au premier bloc des règles 11 : échelonnés dans l'ordre des
  // identifiants (sans hasard), à partir de ce bloc.
  function assurerMandats() {
    comite().filter((v) => !mandatDe(v.id)).forEach((v, i) => poserMandat(v, null, i % 3));
  }
  // Le premier suppléant disponible : celui de la dernière élection, dans l'ordre de Phragmén, toujours éligible, pas déjà
  // en fonction ni déjà prévu.
  function premierSuppleant() {
    const assis = new Set(comite().map((v) => v.installation));
    for (const s of tous("SELECT s.election, s.rang, s.candidature FROM suppleants_temoins s JOIN candidatures c ON c.id = s.candidature WHERE s.etat = 'attente' AND c.etat = 'ouverte' ORDER BY s.election DESC, s.rang")) {
      const c = un('SELECT * FROM candidatures WHERE id = ?', s.candidature);
      if (!assis.has(c.installation) && !raisonInegible(c) && !(v12() && entreePrevue(c.id))) return { ...s, c };
    }
    return null;
  }
  // L'entrée d'une candidature au comité (comme la liste d'une élection).
  function entreeDe(cid, tiers = 0) {
    const c = un('SELECT * FROM candidatures WHERE id = ?', cid), n = un('SELECT * FROM noeuds WHERE id = ?', c.noeud), del = relais.delegation(n.delegation);
    return { id: c.installation, installation: c.installation, noeud: n.id, cle_ed: del.cle_ed, cle_pq: del.cle_pq, empreinte_pq: del.empreinte_pq, candidature: c.id, tiers };
  }
  const prochainBloc = () => (un('SELECT MAX(hauteur) AS h FROM blocs').h ?? 0) + 1;
  function prevoirEntree({ election = null, liste, sortants, hauteur = prochainBloc() }) {
    const id = (un('SELECT MAX(id) AS n FROM entrees_temoins').n ?? 0) + 1;
    faire('INSERT INTO entrees_temoins (id, hauteur, election, liste, sortants) VALUES (?, ?, ?, ?, ?)', id, hauteur, election, canonique(liste), canonique(sortants));
    return { id, hauteur };
  }
  // Les entrées prévues : les sortants partent, les entrants arrivent (mandat de 90 jours), au bloc prévu.
  // Règles 12 (troisième audit, A6) : un entrant qui siège déjà n'entre pas une seconde fois et ne fait sortir personne ;
  // un sortant sans entrant pour lui ne part que si le comité garde 4 membres (sinon, il reste en sursis). Avant, une
  // révocation et une élection partielle closes entre deux blocs faisaient entrer deux fois le même suppléant, et sortir
  // deux témoins : le comité tombait à 3 sans aucune équivoque prouvée.
  function appliquerEntrees(hauteur) {
    for (const e of tous('SELECT * FROM entrees_temoins WHERE hauteur <= ? ORDER BY id', hauteur)) {
      const prevus = JSON.parse(e.liste), sortants = JSON.parse(e.sortants);
      const liste0 = v12() ? prevus.filter((x) => !un('SELECT 1 AS x FROM validateurs WHERE id = ? AND jusqua IS NULL', x.id)) : prevus;
      // Cinquième audit : n'entre qu'une candidature encore ouverte (un témoin exclu entre-temps — équivoque prouvée — n'entre
      // pas, sans caution en jeu).
      const liste = regles() >= REGLES_AUDIT5 ? liste0.filter((x) => un('SELECT etat FROM candidatures WHERE id = ?', x.candidature)?.etat === 'ouverte') : liste0;
      sortants.forEach((id, rang) => {
        const v = un('SELECT * FROM validateurs WHERE id = ? AND jusqua IS NULL', id);
        if (!v) return;
        const m = mandatDe(id), revoque = ['sursis', 'revocation'].includes(m?.etat);
        // Sans entrant pour lui, il ne part que si le comité garde 4 membres ; sinon, il reste en sursis.
        const sansEntrant = v12() ? rang >= liste.length : !liste.length;
        if (sansEntrant && comite().length - 1 < LM.comiteMin) { faire("UPDATE mandats_temoins SET etat = 'sursis', maj = ? WHERE validateur = ?", horloge(), id); return; }
        finirMandat(v, revoque ? 'revoque' : 'remplace');
      });
      for (const x of liste) {
        // Cinquième audit : le comité ne dépasse jamais sa taille élue (un entrant sans sortant n'entre que dans un siège vacant).
        if (regles() >= REGLES_AUDIT5 && comite().length >= tailleComite()) continue;
        faire(`INSERT INTO validateurs (id, installation, noeud, cle_ed, cle_pq, empreinte_pq, depuis, jusqua) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
          ON CONFLICT(id) DO UPDATE SET noeud = excluded.noeud, cle_ed = excluded.cle_ed, cle_pq = excluded.cle_pq, empreinte_pq = excluded.empreinte_pq, depuis = excluded.depuis, jusqua = NULL`,
        x.id, x.installation, x.noeud, x.cle_ed, x.cle_pq, x.empreinte_pq, acte());
        faire("UPDATE candidatures SET etat = 'elue' WHERE id = ?", x.candidature);
        faire("UPDATE suppleants_temoins SET etat = 'entre' WHERE candidature = ? AND etat IN ('attente', 'prevu')", x.candidature);
        poserMandat(x, e.election, 0);
      }
      faire('DELETE FROM entrees_temoins WHERE id = ?', e.id);
      if (liste.length || sortants.length) pays.archiver('reseau', `Le comité des témoins change au bloc ${hauteur} : ${liste.length} entrée${liste.length > 1 ? 's' : ''} (mandat de ${LM.mandatJours} jours), ${sortants.length} départ${sortants.length > 1 ? 's' : ''}. Il compte ${comite().length} témoins.`, e.election == null ? null : String(e.election));
    }
  }
  // Les mandats échus : le témoin part si le comité garde 4 membres ; sinon, son mandat est prolongé jusqu'à l'entrée de
  // son successeur (une élection partielle).
  function expirerMandats() {
    for (const m of tous("SELECT * FROM mandats_temoins WHERE etat = 'en_cours' AND fin <= ? ORDER BY fin, validateur", horloge())) {
      const v = un('SELECT * FROM validateurs WHERE id = ? AND jusqua IS NULL', m.validateur);
      if (!v) { faire("UPDATE mandats_temoins SET etat = 'fini', maj = ? WHERE validateur = ?", horloge(), m.validateur); continue; }
      if (comite().length - 1 >= LM.comiteMin) {
        finirMandat(v, 'fini');
        pays.archiver('reseau', `Le mandat du témoin ${v.id.slice(0, 12)}… est arrivé à son terme : il quitte le comité (${comite().length} témoins). ${v12() ? `Sa caution lui sera rendue dans ${LM.cautionJours} jours.` : 'Sa caution est rendue.'}`, null);
      } else {
        faire("UPDATE mandats_temoins SET etat = 'prolonge', maj = ? WHERE validateur = ?", horloge(), v.id);
        pays.archiver('reseau', `Le mandat du témoin ${v.id.slice(0, 12)}… est arrivé à son terme, mais son départ ferait passer le comité sous ${LM.comiteMin} membres : il est prolongé jusqu’à l’entrée de son successeur (une élection partielle).`, null);
      }
    }
  }
  // Les sièges à pourvoir par une élection partielle, dans l'ordre : les témoins révoqués en sursis, les mandats prolongés,
  // les sièges vacants (le comité sous sa taille élue), puis les mandats qui finissent dans les 14 jours.
  function tailleComite() {
    for (const p of tous("SELECT donnees FROM propositions WHERE type = 'election' AND etat = 'appliquee' ORDER BY id DESC")) { const d = JSON.parse(p.donnees); if (!d.partielle) return d.sieges; }
    return comite().length;
  }
  function placesAPourvoir() {
    const membres = comite(), places = [];
    const par = (etat) => membres.filter((v) => mandatDe(v.id)?.etat === etat).map((v) => ({ validateur: v.id, fin: mandatDe(v.id).fin }));
    places.push(...par('sursis'), ...par('prolonge'));
    for (let i = membres.length; i < tailleComite(); i += 1) places.push({ validateur: null, fin: null });
    places.push(...membres.map((v) => ({ v, m: mandatDe(v.id) })).filter(({ m }) => m?.etat === 'en_cours' && m.fin <= horloge() + LM.avanceJours * JOUR)
      .sort((a, b) => a.m.fin - b.m.fin || (a.v.id < b.v.id ? -1 : 1)).map(({ v, m }) => ({ validateur: v.id, fin: m.fin })));
    return places;
  }
  // Huitième audit (règles 13) : les bulletins d'une installation exclue ne comptent plus, quorum compris, comme dans tout autre vote (D46).
  const sansExclues = () => (regles() >= REGLES_AUDIT5 ? ' AND installation NOT IN (SELECT cle FROM installations WHERE exclue = 1)' : '');
  const quorumElection = () => {
    const votants = new Set();
    for (const e of tous("SELECT id FROM propositions WHERE type = 'election' AND etat != 'ouverte' ORDER BY id DESC LIMIT 3")) for (const v of tous(`SELECT installation FROM votes WHERE proposition = ?${sansExclues()} ORDER BY installation`, e.id)) votants.add(v.installation);
    const parVotants = Math.max(L.quorumElection, Math.ceil(votants.size / 2));
    if (regles() < REGLES_AUDIT5) return parVotants;
    // Huitième audit (règles 13) : quatre bulletins au moins, et un dixième des installations actives en âge de voter, comme pour la terre.
    // Avant, trois bulletins, dans un pays de toute taille, choisissaient le premier comité, et ses suppléants.
    const enAge = pays.installationsCitoyennes(L.installationsActivesJours * JOUR, L.ancienneteVoteJours * JOUR);
    return Math.max(L.quorumElection13, parVotants, Math.ceil((enAge * L.quorumPourcent13) / 100));
  };
  // Un témoin révoqué (vote) ou exclu (faute) est remplacé par le premier suppléant ; sans suppléant, il part si le comité
  // garde 4 membres, sinon il reste en sursis jusqu'à l'élection partielle de son successeur.
  function remplacer(v, cause) {
    const s = premierSuppleant();
    if (s) {
      faire("UPDATE suppleants_temoins SET etat = 'prevu' WHERE election = ? AND rang = ?", s.election, s.rang);
      const { hauteur } = prevoirEntree({ election: s.election, liste: [entreeDe(s.candidature)], sortants: [v.id] });
      return { remplacant: s.c.installation, candidature: s.candidature, hauteur, texte: `remplacé au bloc ${hauteur} par le premier suppléant de l’élection ${s.election} (candidature ${s.candidature})` };
    }
    if (comite().length - 1 >= LM.comiteMin) { const { hauteur } = prevoirEntree({ liste: [], sortants: [v.id] }); return { remplacant: null, hauteur, texte: `il quitte le comité au bloc ${hauteur} (aucun suppléant ; le comité garde ${comite().length - 1} membres)` }; }
    faire("UPDATE mandats_temoins SET etat = 'sursis', maj = ? WHERE validateur = ?", horloge(), v.id);
    return { remplacant: null, sursis: true, texte: `aucun suppléant, et le comité ne descend jamais sous ${LM.comiteMin} membres : il reste en sursis jusqu’à l’élection partielle de son successeur, qui peut s’ouvrir aussitôt (${cause})` };
  }
  // Huitième audit (règles 13) : la garde exclut une installation (src/pays.js, exclure). Elle n'est plus ni candidate, ni suppléante, ni témoin.
  // Avant, un témoin exclu gardait son siège sans pouvoir signer un seul point. Ce n'est pas une faute prouvée : ses cautions lui reviennent
  // (celle d'un témoin, 30 jours après son départ : une équivoque de son mandat reste prouvable d'ici là).
  function exclureInstallation(installation) {
    if (regles() < REGLES_AUDIT5) return;
    for (const c of tous("SELECT * FROM candidatures WHERE installation = ? AND etat = 'ouverte' ORDER BY id", installation)) {
      faire("UPDATE candidatures SET etat = 'retiree' WHERE id = ?", c.id);
      faire("UPDATE suppleants_temoins SET etat = 'retire' WHERE candidature = ? AND etat IN ('attente', 'prevu')", c.id);
      if (un('SELECT 1 AS x FROM sequestres WHERE objet = ?', `caution:validateur:${c.id}`)) monnaie().libererSequestre(`caution:validateur:${c.id}`, c.citoyen, `caution du candidat validateur ${c.id}, rendue`);
    }
    const v = comite().find((x) => x.installation === installation);
    if (!v || ['revocation', 'sursis'].includes(mandatDe(v.id)?.etat)) return;   // déjà sur le départ
    faire("UPDATE mandats_temoins SET etat = 'revocation', motif = 'installation exclue', maj = ? WHERE validateur = ?", horloge(), v.id);
    const r = remplacer(v, 'installation exclue');
    pays.archiver('reseau', `Le témoin ${v.id.slice(0, 12)}… est exclu du Pays par la garde : ${suite(r)}. Ce n’est pas une faute prouvée : sa caution lui est rendue ${LM.cautionJours} jours après son départ.`, null);
  }
  function donneesRevocation(d = {}) {
    if (!v11()) throw erreur(`Type de proposition inconnu avant les règles ${REGLES_PASSATION}.`);
    if (String(d.action ?? 'revoquer') !== 'revoquer') throw erreur('temoin : action « revoquer ».');
    const id = String(d.validateur ?? '');
    if (!comite().some((v) => v.id === id)) throw erreur('Ce témoin n’est pas en fonction.', 404);
    if (['revocation', 'sursis'].includes(mandatDe(id)?.etat)) throw erreur('Ce témoin est déjà révoqué : il attend son successeur.', 409);
    if (tous("SELECT donnees FROM propositions WHERE type = 'temoin' AND etat = 'ouverte' ORDER BY id").some((p) => JSON.parse(p.donnees).validateur === id)) throw erreur('Une révocation de ce témoin est déjà au vote.', 409);
    const motif = pays.texteVerifie(d.motif, (t) => {
      if (t.length < LM.motifMin || t.length > LM.motifMax) throw erreur(`Le motif d’une révocation est public et obligatoire : de ${LM.motifMin} à ${LM.motifMax} caractères.`);
      pays.citable(t, 'Motif');
    });
    return { action: 'revoquer', validateur: id, motif, quorum: quorumElection() };
  }
  const suite = (r) => (r.remplacant ? `il est ${r.texte}` : r.texte);   // « il est remplacé au bloc… », « il quitte le comité… », « aucun suppléant… »
  function appliquerRevocation(p, d) {
    const v = comite().find((x) => x.id === d.validateur);
    if (!v) throw erreur('Ce témoin n’est plus en fonction.', 409);
    faire("UPDATE mandats_temoins SET etat = 'revocation', motif = ?, maj = ? WHERE validateur = ?", d.motif, horloge(), v.id);
    const r = remplacer(v, `proposition ${p.id}`);
    pays.archiver('reseau', regles() >= REGLES_AUDIT5 ? `Les citoyens révoquent le témoin ${v.id.slice(0, 12)}… aux deux tiers (proposition ${p.id}) : ${suite(r)}. Ce n’est pas une faute prouvée : sa caution lui est rendue ${LM.cautionJours} jours après son départ. Motif : ${d.motif}`
      : `Les citoyens révoquent le témoin ${v.id.slice(0, 12)}… aux deux tiers (proposition ${p.id}). Motif : ${d.motif} Il est ${r.texte}. Ce n’est pas une faute prouvée : sa caution lui est rendue${v12() ? ` ${LM.cautionJours} jours après son départ` : ''}.`, String(p.id));
    return r;
  }

  // ——— Éligibilité (§ R5) ———
  // Règles 13 (huitième audit) : seulement celles qui portent un citoyen (dix inscriptions vides ouvraient l'élection).
  const installationsActives = () => (regles() >= REGLES_AUDIT5 ? pays.installationsCitoyennes(L.installationsActivesJours * JOUR)
    : un('SELECT COUNT(*) AS n FROM installations WHERE exclue = 0 AND dernier_acte IS NOT NULL AND dernier_acte >= ?', horloge() - L.installationsActivesJours * JOUR).n);
  function partProuvee(n) {
    // Les points révélés depuis que le nœud est actif, et ceux qu'il a prouvés avec la bonne racine (en pour-mille).
    const total = un("SELECT COUNT(*) AS n FROM points WHERE le >= ? AND etat != 'engage'", n.depuis).n;
    const bons = un("SELECT COUNT(*) AS n FROM preuves_noeuds p JOIN points q ON q.hauteur = p.point WHERE p.noeud = ? AND p.accord = 1 AND q.le >= ?", n.id, n.depuis).n;
    return total ? Math.floor((bons * 1000) / total) : 0;
  }
  function raisonInegible(c) {
    if (regles() >= REGLES_AUDIT5 && pays.exclue(c.installation)) return 'son installation est exclue';
    const n = un('SELECT * FROM noeuds WHERE id = ?', c.noeud);
    if (!n || n.etat !== 'actif') return 'son nœud n’est pas actif';
    if (horloge() - n.depuis < L.noeudActifJours * JOUR) return `son nœud est actif depuis moins de ${L.noeudActifJours} jours`;
    if (partProuvee(n) < L.pointsProuvesPourMille) return `son nœud a prouvé moins de ${L.pointsProuvesPourMille / 10} % des points`;
    if (fauteRecente(c.installation)) return 'une faute prouvée depuis moins d’un an';
    return null;
  }
  // Une faute prouvée (une double signature) depuis moins d'un an, comptée à l'heure de son point.
  const fauteRecente = (inst) => Boolean(un("SELECT 1 AS x FROM fautes_noeuds f JOIN noeuds m ON m.id = f.noeud JOIN points q ON q.hauteur = f.point WHERE m.installation = ? AND f.genre = 'double_signature' AND q.le >= ? LIMIT 1", inst, horloge() - L.fauteJours * JOUR));
  // Sixième audit : une clé ML-DSA qui a servi à un nœud exclu (double signature) ne sert plus à aucun nœud. Sinon, revenue
  // un an plus tard sur un nœud neuf, elle faisait vérifier les vieux votes : une autre équivoque de la même époque prenait la
  // caution d'un mandat nouveau et honnête (une deuxième sanction pour la même faute).
  const cleBrulee = (clePq) => Boolean(un("SELECT 1 AS x FROM cles_noeuds k JOIN noeuds m ON m.id = k.noeud WHERE m.etat = 'exclu' AND k.cle_pq = ? LIMIT 1", String(clePq ?? '')));
  // Huitième audit : une clé qui a servi au nœud d'une installation, même un jour, ne sert plus jamais à celui d'une autre. Un témoin
  // changeait la clé de son nœud, et un complice mettait l'ancienne sur le sien ; élu à son tour, son entrée au comité échouait (la clé
  // d'un validateur est unique, pour toujours), et avec elle chaque bloc suivant : plus aucun paiement n'était définitif, et aucun vote
  // ne pouvait en sortir.
  const cleDUnAutre = (clePq, inst) => Boolean(un('SELECT 1 AS x FROM cles_noeuds k JOIN noeuds m ON m.id = k.noeud WHERE k.cle_pq = ? AND m.installation != ? LIMIT 1', String(clePq ?? ''), inst));
  const candidatsEligibles = () => tous("SELECT * FROM candidatures WHERE etat = 'ouverte' ORDER BY id").filter((c) => !raisonInegible(c) && !(v12() && entreePrevue(c.id)));

  // ——— Les actions ———
  const A = {
    // § R2 : déclarer un nœud, depuis la machine de son opérateur. Il reçoit une délégation (la clé du nœud), qui ne
    // porte que les gestes du nœud. L'identité de l'opérateur ne va jamais sur le nœud.
    declarerNoeud(inst, { citoyen: cid, adresse, cle_ed: cleEd, cle_pq: clePq, role = 'miroir', pays_hote: paysHote = '', reseau_hote: reseauHote = '', version = '', preuve }) {
      exiger();
      if (ctx().v !== 2 || ctx().delegation != null) throw erreur('Un nœud se déclare avec les deux clés maîtresses de son opérateur, depuis sa propre machine (node src/agent.js declarer-noeud).', 403);
      const c = pays.moi(inst, cid);
      pays.exigerGarant(inst);
      if (horloge() - (regles() >= REGLES_AUDIT5 ? pays.anciennete(inst) : c.le) < L.ancienneteJours * JOUR) throw erreur(`On déclare un nœud après ${L.ancienneteJours} jours de citoyenneté, comptés depuis votre garant.`, 403);
      if (role === 'source') throw erreur('Le rôle « source » vient seulement de la configuration du Pays : un nœud déclaré est un miroir, une archive ou une présence.', 403);
      if (!ROLES_NOEUD.includes(role)) throw erreur(`Rôle du nœud : ${ROLES_NOEUD.join(', ')}.`);
      const a = verifierAdresseNoeud(adresse, { locales: Boolean(essai().adressesLocales) });
      if (!clePubliqueStricte(cleEd)) throw erreur('Clé Ed25519 du nœud non valide (Ed25519 strict).');
      let empreinte;
      try { empreinte = empreinteCle(ALGO_PQ, clePq); } catch { throw erreur('Clé ML-DSA-65 du nœud non valide.'); }
      // Cinquième audit : la clé du nœud signe elle-même sa déclaration (pour CETTE installation, à CETTE adresse). Sinon, on
      // déclarait le nœud d'un autre avec sa clé publique (lue à son adresse) : son logiciel de témoin travaillait pour l'intrus.
      if (regles() >= REGLES_AUDIT5) {
        if (preuve === undefined) throw erreur('Prouvez que la clé du nœud est à vous : node src/agent.js declarer-noeud <adresse> <empreinte> --identite-noeud <dossier du nœud>/noeud.json (le kit la fait signer par le nœud, sur cette machine).', 409);
        signe({ publique: cleEd, publiquePq: clePq }, DOMAINES.noeud, messageDeclarerNoeud({ reseau: reseau(), installation: inst, adresse: String(adresse ?? '') }), signatureJointe(preuve, 'preuve'), 'La clé du nœud (sa déclaration)');
      }
      if (regles() >= REGLES_AUDIT5 && cleBrulee(clePq)) throw erreur('Cette clé a servi à un nœud exclu pour une double signature : elle ne sert plus. Créez une clé neuve pour ce nœud.', 409);
      if (regles() >= REGLES_AUDIT5 && cleDUnAutre(clePq, inst)) throw erreur('Cette clé a déjà servi au nœud d’une autre installation : créez une clé neuve pour ce nœud.', 409);
      if (un("SELECT COUNT(*) AS n FROM noeuds WHERE installation = ? AND etat NOT IN ('retire', 'exclu')", inst).n >= L.noeudsParInstallation) throw erreur(`${L.noeudsParInstallation} nœuds par installation au plus.`, 409);
      if (!monnaie().pieceNee()) throw erreur('La caution d’un nœud est de 20 pièces : attendez la genèse de la pièce.', 409);
      compterDuJour(`noeud:${jourUtc(horloge())}:${inst}`, L.declarationsParJour, 'Une déclaration de nœud par jour au plus : revenez demain.');
      const id = (un('SELECT MAX(id) AS n FROM noeuds').n ?? 0) + 1;
      // La délégation du nœud : sa clé, ses seuls gestes, un an. En règles 13, chaque preuve juste la prolonge (prolonger).
      const delegation = relais.delegationNoeud({ installation: inst, cleEd, clePq, droits: [...DROITS_NOEUD], fin: horloge() + 365 * JOUR });
      monnaie().ouvrirSequestre(`caution:noeud:${id}`, c.id, L.caution, `caution du nœud ${id}`);
      // Le défi : l'empreinte de l'acte de déclaration (son txid), à servir sur la fiche du nœud.
      const defi = ctx().txid;
      faire('INSERT INTO noeuds (id, installation, operateur, adresse, cle_pq, empreinte_cle, delegation, role, etat, pays_hote, reseau_hote, version, defi, dernier_point, depuis, le) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)',
        id, inst, c.id, a, clePq, empreinte, delegation, role, 'declare', textesCourts(paysHote, 60, 'Pays de l’hébergement'), textesCourts(reseauHote, 60, 'Réseau de l’hébergement'), textesCourts(version, 40, 'Version'), defi, horloge(), horloge());
      faire('INSERT INTO cles_noeuds (noeud, cle_pq, debut, fin) VALUES (?, ?, ?, NULL)', id, clePq, horloge());
      pays.archiver('reseau', `${(pays.nomCite ? pays.nomCite(c) : c.nom)} déclare un nœud (${role}) à ${a}. Il sera prouvé par 3 attestations de 3 autres installations qui lisent sa fiche.`, String(id));
      return { noeud: noeudPublic(noeud(id)), delegation, fiche: `${a}/.well-known/pays-noeud.json`, suite: 'Servez la fiche du nœud (avec son défi) ; trois autres installations l’attestent (pays_attester_noeud). Aucun nœud ne vous demandera votre phrase de secours.' };
    },
    // Changer l'adresse, le rôle ou l'hébergement (l'opérateur) ; la version seulement (la clé du nœud).
    modifierNoeud(inst, { noeud: id, adresse, role, pays_hote: paysHote, reseau_hote: reseauHote, version }) {
      exiger();
      const n = noeud(id);
      if (parDelegation(n)) { if ([adresse, role, paysHote, reseauHote].some((x) => x !== undefined)) throw erreur('La clé du nœud ne change que sa version.', 403); }
      else parOperateur(inst, n);
      if (['retire', 'exclu'].includes(n.etat)) throw erreur('Ce nœud est retiré ou exclu.', 409);
      const champs = {};
      if (version !== undefined) champs.version = textesCourts(version, 40, 'Version');
      if (paysHote !== undefined) champs.pays_hote = textesCourts(paysHote, 60, 'Pays de l’hébergement');
      if (reseauHote !== undefined) champs.reseau_hote = textesCourts(reseauHote, 60, 'Réseau de l’hébergement');
      if (role !== undefined) { if (!ROLES_NOEUD.includes(role)) throw erreur(`Rôle du nœud : ${ROLES_NOEUD.join(', ')}.`); champs.role = role; }
      if (adresse !== undefined && adresse !== n.adresse) {
        // Une nouvelle adresse se prouve de nouveau : un nouveau défi, de nouvelles attestations.
        champs.adresse = verifierAdresseNoeud(adresse, { locales: Boolean(essai().adressesLocales) });
        champs.defi = ctx().txid; champs.etat = 'declare'; champs.depuis = horloge();
      }
      if (Object.keys(champs).length) faire(`UPDATE noeuds SET ${Object.keys(champs).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...Object.values(champs), n.id);
      return { noeud: noeudPublic(noeud(n.id)) };
    },
    // Changer la clé du nœud : l'opérateur (ses deux clés maîtresses) et la NOUVELLE clé signent. L'histoire est gardée.
    changerCleNoeud(inst, { noeud: id, cle_ed: cleEd, cle_pq: clePq, preuve }) {
      exiger();
      const n = noeud(id);
      parOperateur(inst, n);
      if (estValidateur(inst) && un('SELECT 1 AS x FROM validateurs WHERE noeud = ? AND jusqua IS NULL', n.id)) throw erreur('Ce nœud porte un siège de validateur : sa clé ne change qu’à la prochaine élection.', 409);
      if (!clePubliqueStricte(cleEd)) throw erreur('Nouvelle clé Ed25519 non valide (Ed25519 strict).');
      let empreinte;
      try { empreinte = empreinteCle(ALGO_PQ, clePq); } catch { throw erreur('Nouvelle clé ML-DSA-65 non valide.'); }
      if (regles() >= REGLES_AUDIT5 && n.etat === 'exclu') throw erreur('Ce nœud est retiré ou exclu.', 409);
      if (regles() >= REGLES_AUDIT5 && cleBrulee(clePq)) throw erreur('Cette clé a servi à un nœud exclu pour une double signature : elle ne sert plus. Créez une clé neuve pour ce nœud.', 409);
      if (regles() >= REGLES_AUDIT5 && cleDUnAutre(clePq, inst)) throw erreur('Cette clé a déjà servi au nœud d’une autre installation : créez une clé neuve pour ce nœud.', 409);
      const sig = signatureJointe(preuve, 'preuve');
      if (sig) signe({ publique: cleEd, publiquePq: clePq }, DOMAINES.noeud, messageChangerCle({ reseau: reseau(), noeud: n.id, cle_ed: cleEd, cle_pq: clePq }), sig, 'La nouvelle clé du nœud');
      relais.changerDelegation(n.delegation, { cleEd, clePq });
      prolonger(n);
      faire('UPDATE cles_noeuds SET fin = ? WHERE noeud = ? AND fin IS NULL', horloge(), n.id);
      faire('INSERT INTO cles_noeuds (noeud, cle_pq, debut, fin) VALUES (?, ?, ?, NULL) ON CONFLICT(noeud, debut) DO UPDATE SET cle_pq = excluded.cle_pq, fin = NULL', n.id, clePq, horloge());
      faire('UPDATE noeuds SET cle_pq = ?, empreinte_cle = ? WHERE id = ?', clePq, empreinte, n.id);
      return { noeud: noeudPublic(noeud(n.id)) };
    },
    // Retirer son nœud : sa clé est révoquée, sa caution rendue (sauf faute).
    retirerNoeud(inst, { noeud: id }) {
      exiger();
      const n = noeud(id);
      parOperateur(inst, n);
      if (['retire', 'exclu'].includes(n.etat)) throw erreur('Ce nœud est déjà retiré ou exclu.', 409);
      if (un('SELECT 1 AS x FROM validateurs WHERE noeud = ? AND jusqua IS NULL', n.id)) throw erreur('Ce nœud porte un siège de validateur : il le garde jusqu’à l’arrivée de son successeur.', 409);
      liberer(n, 'retire');
      return { noeud: noeudPublic(noeud(n.id)) };
    },
    // Prouver qu'on suit : la racine d'état d'un point, après sa révélation par la source (dans les 10 minutes). Signé
    // par la clé du nœud seule (sa délégation).
    // Règles 13 (D45) : en deux temps, comme les témoins. Avant la révélation (dans les 2 minutes qui suivent le bloc du
    // point), le nœud s'engage : { noeud, point, engagement } (engagementNoeud : sa racine, cachée par un sel). Après, il
    // révèle : { noeud, point, racine, sel }. Une preuve sans engagement préalable ne compte pas : la racine révélée par la
    // source est publique (/pays/reseau.json, l'acte « revelation »), et la recopier ne prouvait pas qu'on rejoue le journal.
    prouverNoeud(inst, { noeud: id, point: h, racine, sel, engagement }) {
      exiger();
      const n = noeud(id);
      if (!parDelegation(n)) throw erreur('Une preuve de nœud est signée par la clé du nœud (sa délégation).', 403);
      if (['retire', 'exclu'].includes(n.etat)) throw erreur('Ce nœud est retiré ou exclu.', 409);
      const p = point(h);
      const r13 = regles() >= REGLES_AUDIT5;
      if (r13 && engagement !== undefined) {
        if (racine !== undefined || sel !== undefined) throw erreur('Un engagement de nœud ne porte ni la racine ni le sel : ils viennent après la révélation du point.');
        if (p.etat !== 'engage' || horloge() >= p.le + L.revelationMs) throw erreur('Les engagements de ce point sont clos (2 minutes après son bloc).', 409);
        b64(engagement, 86, 'Engagement');
        if (un('SELECT 1 AS x FROM engagements_noeuds WHERE noeud = ? AND point = ?', n.id, p.hauteur)) throw erreur('Ce nœud s’est déjà engagé sur ce point.', 409);
        faire('INSERT INTO engagements_noeuds (noeud, point, engagement, acte) VALUES (?, ?, ?, ?)', n.id, p.hauteur, engagement, acte());
        return { noeud: n.id, point: p.hauteur, engage: true };
      }
      if (p.etat === 'engage') throw erreur('Ce point n’est pas encore révélé : prouvez-le après sa révélation.', 409);
      if (horloge() > p.revele + L.preuveMs) throw erreur('Trop tard pour prouver ce point (10 minutes après sa révélation).', 409);
      b64(racine, 86, 'Racine');
      if (un('SELECT 1 AS x FROM preuves_noeuds WHERE noeud = ? AND point = ?', n.id, p.hauteur)) throw erreur('Ce nœud a déjà prouvé ce point.', 409);
      if (r13) {
        const e = un('SELECT engagement FROM engagements_noeuds WHERE noeud = ? AND point = ?', n.id, p.hauteur);
        if (!e) throw erreur('Ce nœud ne s’est pas engagé sur ce point avant sa révélation : sa preuve ne compte pas (la racine révélée est publique).', 409);
        b64(sel, 43, 'Sel');
        if (engagementNoeud({ hauteur: p.hauteur, racine, noeud: n.id, sel }) !== e.engagement) throw erreur('La racine et le sel révélés ne redonnent pas l’engagement du nœud.', 409);
      } else if (sel !== undefined || engagement !== undefined) throw erreur(`L’engagement des nœuds existe à partir des règles ${REGLES_AUDIT5}.`);
      const accord = racine === p.racine ? 1 : 0;
      faire('INSERT INTO preuves_noeuds (noeud, point, racine, accord, acte) VALUES (?, ?, ?, ?, ?)', n.id, p.hauteur, racine, accord, acte());
      if (accord) {
        faire('UPDATE noeuds SET dernier_point = ? WHERE id = ?', p.hauteur, n.id);
        prolonger(n);
        if (['prouve', 'muet', 'en_desaccord'].includes(n.etat)) changerEtat(n, 'actif');
      } else if (n.etat === 'actif') {
        changerEtat(n, 'en_desaccord');
        pays.archiver('reseau', `Le nœud ${n.id} ne retrouve pas la racine du point ${p.hauteur} : il est en désaccord. Aucune pénalité automatique.`, String(n.id));
      }
      return { noeud: n.id, point: p.hauteur, accord: Boolean(accord) };
    },
    // Attester un nœud : une installation qui a lu sa fiche (src/veilleur.js) dit ce qu'elle a vu. Trois installations,
    // autres que celle de l'opérateur, qui ont lu le bon défi : le nœud est prouvé (et un autre nœud qui revendiquait la
    // même adresse est évincé).
    // Règles 13 (D45) : le défi est public (l'empreinte de la déclaration, sur /pays/reseau.json) ; le lire ne prouvait rien.
    // L'attestation porte désormais la LECTURE signée par la clé du nœud pour cette installation (messageLecture, contenu
    // détaché « lecture »), vérifiée ici comme chez chaque miroir : sans le nœud lui-même, personne ne l'atteste.
    attesterNoeud(inst, { noeud: id, defi_lu: defiLu, fiche_h: ficheH, ip_vue: ipVue, lecture }) {
      exiger();
      const n = noeud(id);
      if (n.installation === inst) throw erreur('On n’atteste pas son propre nœud.', 403);
      if (['retire', 'exclu'].includes(n.etat)) throw erreur('Ce nœud est retiré ou exclu.', 409);
      if (typeof defiLu !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(defiLu)) throw erreur('defi_lu : le défi lu sur la fiche du nœud.');
      b64(ficheH, 86, 'fiche_h (l’empreinte SHA-512 de la fiche lue)');
      const ip = textesCourts(ipVue, 64, 'ip_vue');
      if (!ip) throw erreur('Il manque : ip_vue (l’adresse IP où la fiche a été lue).');
      if (un('SELECT 1 AS x FROM attestations_noeuds WHERE noeud = ? AND installation = ? AND defi_lu = ?', n.id, inst, defiLu)) throw erreur('Vous avez déjà attesté ce défi de ce nœud.', 409);
      if (regles() >= REGLES_AUDIT5) {
        if (defiLu !== n.defi) throw erreur('Ce n’est pas le défi de ce nœud : relisez sa fiche.', 409);
        if (lecture === undefined) throw erreur('Il manque la lecture de la fiche signée par le nœud pour vous (contenus.lecture) : l’outil pays_attester_noeud la demande à son adresse (/.well-known/pays-noeud.json?pour=<votre installation>).', 409);
        const d = relais.delegation(n.delegation);
        signe(d ? { publique: d.cle_ed, publiquePq: d.cle_pq } : null, DOMAINES.noeud, messageLecture({ reseau: reseau(), noeud: n.id, adresse: n.adresse, defi: n.defi, pour: inst }), signatureJointe(lecture, 'lecture'), 'La lecture de la fiche (signée par le nœud pour vous)');
      } else if (lecture !== undefined) throw erreur(`La lecture signée d’une fiche existe à partir des règles ${REGLES_AUDIT5}.`);
      compterDuJour(`attestation:${jourUtc(horloge())}:${n.id}`, L.attestationsParJour, 'Ce nœud a reçu 10 attestations aujourd’hui : revenez demain.');
      const aid = (un('SELECT MAX(id) AS n FROM attestations_noeuds').n ?? 0) + 1;
      faire('INSERT INTO attestations_noeuds (id, noeud, installation, defi_lu, fiche_h, ip_vue, le) VALUES (?, ?, ?, ?, ?, ?, ?)', aid, n.id, inst, defiLu, ficheH, ip, horloge());
      const bonnes = un('SELECT COUNT(DISTINCT installation) AS n FROM attestations_noeuds WHERE noeud = ? AND defi_lu = ?', n.id, n.defi).n;
      if (n.etat === 'declare' && bonnes >= L.attestationsRequises) {
        changerEtat(n, 'prouve');
        // Un nœud qui prouvait déjà les points (avant d'être attesté) devient actif tout de suite.
        const dernier = n.dernier_point != null ? un('SELECT revele FROM points WHERE hauteur = ?', n.dernier_point)?.revele : null;
        if (dernier != null && horloge() - dernier <= L.muetMs) changerEtat(noeud(n.id), 'actif');
        for (const autre of tous("SELECT id FROM noeuds WHERE adresse = ? AND id != ? AND etat IN ('prouve', 'actif', 'muet', 'en_desaccord') ORDER BY id", n.adresse, n.id)) {
          faire("UPDATE noeuds SET etat = 'declare', depuis = ? WHERE id = ?", horloge(), autre.id);
          pays.archiver('reseau', `Le nœud ${autre.id} est évincé de ${n.adresse} : le nœud ${n.id} y a prouvé son défi.`, String(autre.id));
        }
        pays.archiver('reseau', `Le nœud ${n.id} (${n.adresse}) est prouvé : trois installations ont lu son défi sur sa fiche.`, String(n.id));
      }
      return { noeud: noeudPublic(noeud(n.id)), compte: defiLu === n.defi };
    },
    // Signaler une équivoque : deux votes du même validateur, même hauteur, blocs ou racines différents. Elle se vérifie
    // seule ; inscrite, elle exclut le validateur (sa caution va au Trésor ; un an sans se présenter).
    signalerNoeud(_inst, { validateur, hauteur: h, vote1: x1, vote2: x2, signatures: ref }) {
      exiger();
      const id = String(validateur ?? '');
      const cles = clesValidateur(id);
      if (!cles) throw erreur('Validateur inconnu.', 404);
      const lire = (x) => ({ bloc: String(x?.bloc ?? ''), racine: String(x?.racine ?? '') });
      const [a, b] = [lire(x1), lire(x2)];
      // La preuve (les deux signatures) est exigée et vérifiée partout, chez chaque miroir aussi : une caution n'est
      // jamais confisquée sur la foi de la source (audit de décembre, M1).
      const sigs = lireContenu(empreinteDe(ref, 'signatures'));
      if (!sigs) throw erreur('Il manque le contenu « signatures » (les deux signatures des votes).', 409);
      // Cinquième audit : la preuve ne porte que les deux signatures attendues (pas de texte libre glissé dans une preuve qui ne se
      // retire jamais), et elles se posent APRÈS les champs vérifiés, sans pouvoir les écraser.
      const forme = (x) => x && typeof x === 'object' && typeof x.signature === 'string' && typeof x.signature_pq === 'string' && Object.keys(x).length === 2;
      if (regles() >= REGLES_AUDIT5 && (typeof sigs !== 'object' || Object.keys(sigs).sort().join(',') !== 'vote1,vote2' || !forme(sigs.vote1) || !forme(sigs.vote2))) throw erreur('« signatures » : { vote1: { signature, signature_pq }, vote2: { signature, signature_pq } }, rien d’autre.');
      const v1 = regles() >= REGLES_AUDIT5 ? { validateur: id, hauteur: h, ...a, signature: sigs.vote1.signature, signature_pq: sigs.vote1.signature_pq } : { validateur: id, hauteur: h, ...a, ...(sigs.vote1 || {}) };
      const v2 = regles() >= REGLES_AUDIT5 ? { validateur: id, hauteur: h, ...b, signature: sigs.vote2.signature, signature_pq: sigs.vote2.signature_pq } : { validateur: id, hauteur: h, ...b, ...(sigs.vote2 || {}) };
      if (!equivoqueVotes(v1, v2, cles, reseau())) throw erreur('Ce n’est pas une équivoque prouvée : il faut deux votes de finalité valides du même validateur, à la même hauteur, pour deux blocs ou deux racines différents.', 409);
      if (!Number.isSafeInteger(h) || (a.bloc === b.bloc && a.racine === b.racine)) throw erreur('Une équivoque : deux votes différents à la même hauteur.', 409);
      if (un('SELECT 1 AS x FROM equivoques WHERE validateur = ? AND hauteur = ?', id, h)) throw erreur('Cette équivoque est déjà inscrite.', 409);
      // La preuve, dans l'état : les deux votes (bloc, racine), rangés, et l'empreinte de leurs signatures (contenu détaché).
      const [p1, p2] = canonique(a) < canonique(b) ? [a, b] : [b, a];
      const preuve = canonique({ validateur: id, hauteur: h, vote1: p1, vote2: p2, signatures: empreinteDe(ref, 'signatures') });
      const eid = (un('SELECT MAX(id) AS n FROM equivoques').n ?? 0) + 1;
      faire('INSERT INTO equivoques (id, validateur, hauteur, preuve, acte) VALUES (?, ?, ?, ?, ?)', eid, id, h, preuve, acte());
      const v = un('SELECT * FROM validateurs WHERE id = ?', id);
      if (v.jusqua == null) faire('UPDATE validateurs SET jusqua = ? WHERE id = ?', acte(), id);
      const n = v.noeud != null ? un('SELECT * FROM noeuds WHERE id = ?', v.noeud) : null;
      if (n) {
        faire('INSERT INTO fautes_noeuds (id, noeud, genre, point, acte) VALUES (?, ?, ?, ?, ?)', (un('SELECT MAX(id) AS n FROM fautes_noeuds').n ?? 0) + 1, n.id, 'double_signature', h, acte());
        faire("UPDATE noeuds SET etat = 'exclu', depuis = ? WHERE id = ?", horloge(), n.id);
        relais.revoquerDelegation(n.delegation);
        // Sixième audit : la caution du nœud exclu va au Trésor (elle restait bloquée en séquestre pour toujours).
        if (regles() >= REGLES_AUDIT5 && un('SELECT 1 AS x FROM sequestres WHERE objet = ?', `caution:noeud:${n.id}`)) monnaie().libererSequestre(`caution:noeud:${n.id}`, 'tresor', `caution du nœud ${n.id}, prise pour une double signature`);
      }
      // Règles 12 (troisième audit, A4) : aussi les candidatures terminées dont la caution attend encore ses 30 jours (un
      // témoin parti depuis moins de 30 jours répond toujours d'une équivoque signée pendant son mandat), et toutes celles
      // de l'installation, pas seulement la dernière.
      const cands = v12()
        ? tous("SELECT * FROM candidatures WHERE installation = ? AND (etat IN ('ouverte', 'elue') OR id IN (SELECT candidature FROM cautions_temoins WHERE etat = 'attente')) ORDER BY id", v.installation)
        : [un("SELECT * FROM candidatures WHERE installation = ? AND etat IN ('ouverte', 'elue') ORDER BY id DESC LIMIT 1", v.installation)].filter(Boolean);
      for (const cand of cands) {
        faire("UPDATE candidatures SET etat = 'exclue' WHERE id = ?", cand.id);
        if (un('SELECT 1 AS x FROM sequestres WHERE objet = ?', `caution:validateur:${cand.id}`)) monnaie().libererSequestre(`caution:validateur:${cand.id}`, 'tresor', `caution du validateur ${cand.id}, prise pour une double signature`);
        if (v12()) faire("UPDATE cautions_temoins SET etat = 'prise', maj = ? WHERE candidature = ?", horloge(), cand.id);
      }
      pays.archiver('reseau', `Équivoque prouvée : le validateur ${id.slice(0, 12)}… a signé deux votes différents à la hauteur ${h}. Il est exclu du comité ; sa caution va au Trésor, et il ne peut pas se présenter pendant un an.`, String(eid));
      // Règles 11 : son mandat finit (« exclu »), et le premier suppléant de la dernière élection prend son siège.
      if (v11() && v.noeud != null) {
        faire("UPDATE mandats_temoins SET etat = 'exclu', motif = 'équivoque prouvée', maj = ? WHERE validateur = ?", horloge(), id);
        // Règles 12 : un témoin déjà parti n'a pas de siège à rendre : aucun suppléant n'entre à sa place.
        const s = v12() && v.jusqua != null ? null : premierSuppleant();
        if (s) {
          faire("UPDATE suppleants_temoins SET etat = 'prevu' WHERE election = ? AND rang = ?", s.election, s.rang);
          const { hauteur } = prevoirEntree({ election: s.election, liste: [entreeDe(s.candidature)], sortants: [] });
          pays.archiver('reseau', `Le premier suppléant de l’élection ${s.election} (candidature ${s.candidature}) prend le siège du validateur exclu au bloc ${hauteur}.`, String(eid));
        }
      }
      return { equivoque: eid, validateur: id, hauteur: h, exclu: true };
    },
    // § R4 : l'engagement d'un témoin, porté par n'importe qui (la signature du nœud suffit), avant la révélation.
    engagementTemoin(_inst, { hauteur: h, validateur, engagement, heure, signature: ref }) {
      exiger();
      const p = point(h);
      if (p.etat !== 'engage' || horloge() >= p.le + L.revelationMs) throw erreur('Les engagements de ce point sont clos (2 minutes après son bloc).', 409);
      if (!validateursDe(p).includes(validateur)) throw erreur('Ce validateur n’est pas témoin de ce point.', 403);
      b64(engagement, 86, 'Engagement');
      if (!Number.isSafeInteger(heure) || heure < 0) throw erreur('Heure du témoin : un entier (millisecondes).');
      if (un('SELECT 1 AS x FROM engagements_temoins WHERE hauteur = ? AND validateur = ?', p.hauteur, validateur)) throw erreur('Ce témoin s’est déjà engagé sur ce point.', 409);
      const sig = signatureJointe(ref, 'signature');
      if (sig) signe(clesValidateur(validateur), DOMAINES.noeud, messageEngagement({ reseau: reseau(), hauteur: p.hauteur, validateur, engagement, heure }), sig, 'Engagement du témoin');
      faire('INSERT INTO engagements_temoins (hauteur, validateur, engagement, heure, acte) VALUES (?, ?, ?, ?, ?)', p.hauteur, validateur, engagement, heure, acte());
      return { hauteur: p.hauteur, validateur, engage: true };
    },
    // § R4 : la révélation d'un témoin (2 minutes après le bloc) : sa racine, son sel, et son vote de finalité signé.
    revelationTemoin(_inst, { hauteur: h, validateur, racine, sel, vote: ref }) {
      exiger();
      const p = point(h);
      if (horloge() < p.le + L.revelationMs) throw erreur('Trop tôt : on révèle 2 minutes après le bloc du point.', 409);
      if (!['engage', 'revele'].includes(p.etat)) throw erreur(`Ce point est déjà ${p.etat === 'certifie' ? 'certifié' : 'en litige'}.`, 409);
      const e = un('SELECT * FROM engagements_temoins WHERE hauteur = ? AND validateur = ?', p.hauteur, validateur);
      if (!e) throw erreur('Ce témoin ne s’est pas engagé sur ce point à temps.', 409);
      if (un('SELECT 1 AS x FROM revelations_temoins WHERE hauteur = ? AND validateur = ?', p.hauteur, validateur)) throw erreur('Ce témoin a déjà révélé.', 409);
      b64(racine, 86, 'Racine'); b64(sel, 43, 'Sel');
      if (engagementTemoin({ hauteur: p.hauteur, racine, validateur, sel }) !== e.engagement) throw erreur('La racine et le sel révélés ne redonnent pas l’engagement du témoin.', 409);
      const vote = voteFinalite({ reseau: reseau(), hauteur: p.hauteur, bloc: p.bloc, racine });
      const sig = signatureJointe(ref, 'vote');
      if (sig) signe(clesValidateur(validateur), DOMAINES.vote, vote, sig, 'Vote du témoin');
      const accord = p.racine == null ? null : racine === p.racine ? 1 : 0;
      // L'état garde l'empreinte du vote (son contenu détaché) ; le certificat, lui, porte les signatures entières.
      faire('INSERT INTO revelations_temoins (hauteur, validateur, racine, sel, vote, accord, acte) VALUES (?, ?, ?, ?, ?, ?, ?)', p.hauteur, validateur, racine, sel, empreinteDe(ref, 'vote'), accord, acte());
      if (accord !== 0) prolonger(un('SELECT n.* FROM noeuds n JOIN validateurs v ON v.noeud = n.id WHERE v.id = ?', validateur));
      verifierLitige(p.hauteur);
      return { hauteur: p.hauteur, validateur, revele: true, accord: accord == null ? null : Boolean(accord) };
    },
    // § R4 (paresse) : la réponse d'un témoin à son défi : le hachage du panier tiré et son chemin vers la racine du point.
    // Règles 13 (P10) : la réponse vient du témoin lui-même, c'est-à-dire de son installation : ses deux clés maîtresses, ou
    // une délégation qu'elle a donnée avec le droit « reponseDefi » (« * » compris), comme la clé de son nœud (DROITS_NOEUD).
    // Avant, n'importe quelle installation pouvait répondre à sa place : un témoin qui ne tient pas l'état réussissait ses
    // défis (et gagnait sa prime de veille). Un complice peut toujours lui souffler la réponse, ou lui donner ses paniers
    // (limite de D45).
    reponseDefi(inst, { hauteur: h, validateur, hachage, chemin }) {
      exiger();
      const d = un('SELECT * FROM defis WHERE hauteur = ? AND validateur = ?', Number(h), String(validateur ?? ''));
      if (!d) throw erreur('Aucun défi pour ce témoin à cette hauteur.', 404);
      if (regles() >= REGLES_AUDIT5) {
        // Les derniers restes (D99) : un seul test. La clé du nœud signe par la délégation que son installation a donnée en le déclarant
        // (declarerNoeud) ; le Relais n'accepte une délégation que nommée avec cette installation (src/relais.js), si bien que l'acte
        // arrive au nom de l'installation du nœud ; c'est celle du témoin, car candidaterValidateur l'exige et rien ne change ensuite
        // l'installation d'un nœud ni celle d'un témoin (changerCleNoeud garde la délégation). L'ancien « ou par la délégation du nœud »
        // ne faisait que redire ce test.
        const v = un('SELECT installation FROM validateurs WHERE id = ?', d.validateur);
        if (!v || inst !== v.installation) throw erreur('Seul le témoin répond à son défi : depuis son installation, ou avec la clé de son nœud.', 403);
      }
      if (d.etat !== 'ouvert') throw erreur(`Ce défi est déjà ${d.etat === 'reussi' ? 'réussi' : 'échoué'}.`, 409);
      if (horloge() > d.echeance) throw erreur('Trop tard : ce défi est échu.', 409);
      const p = point(h);
      let ok = false;
      try { ok = Array.isArray(chemin) && verifierInclusion(deb64url(hachage, 'Hachage'), d.panier, PANIERS, chemin, p.racine); } catch { ok = false; }
      if (!ok) throw erreur('Réponse fausse : ce hachage de panier et ce chemin ne mènent pas à la racine du point.', 409);
      faire("UPDATE defis SET etat = 'reussi' WHERE hauteur = ? AND validateur = ?", d.hauteur, d.validateur);
      return { hauteur: d.hauteur, validateur: d.validateur, reussi: true };
    },
    // § R5 : se porter candidat validateur.
    candidaterValidateur(inst, { citoyen: cid, noeud: id, engagement }) {
      exiger();
      if (ctx().delegation != null) throw erreur('Une candidature se signe avec les deux clés maîtresses.', 403);
      const c = pays.moi(inst, cid), n = noeud(id);
      if (n.installation !== inst) throw erreur('Ce nœud n’est pas à vous.', 403);
      pays.exigerGarant(inst);
      if (horloge() - (regles() >= REGLES_AUDIT5 ? pays.anciennete(inst) : c.le) < L.candidatureJours * JOUR) throw erreur(`On se présente après ${L.candidatureJours} jours de citoyenneté, comptés depuis votre garant.`, 403);
      const texte = textesCourts(engagement, L.engagementTexte, 'Engagement');
      if (!texte) throw erreur('Il manque : votre engagement (ce que vous promettez de tenir).');
      if (un("SELECT 1 AS x FROM candidatures WHERE installation = ? AND etat IN ('ouverte', 'elue')", inst)) throw erreur('Une candidature par installation.', 409);
      // Cinquième audit : un témoin parti se représente après le retour de sa caution (30 jours). Sinon il revenait avec la clé
      // d'un autre nœud : son équivoque, signée de l'ancienne, ne se prouvait plus, et sa caution lui revenait.
      if (regles() >= REGLES_AUDIT5 && un("SELECT 1 AS x FROM cautions_temoins t JOIN candidatures c ON c.id = t.candidature WHERE c.installation = ? AND t.etat = 'attente'", inst)) throw erreur('Votre caution de témoin attend encore ses 30 jours : vous vous représentez après (une équivoque de votre mandat doit rester prouvable).', 409);
      if (un("SELECT 1 AS x FROM candidatures WHERE installation = ? AND etat = 'exclue' AND le > ?", inst, horloge() - L.fauteJours * JOUR) || fauteRecente(inst)) throw erreur('Une faute prouvée depuis moins d’un an : pas de candidature.', 403);
      const cand = { noeud: n.id, installation: inst };
      const raison = raisonInegible(cand);
      if (raison) throw erreur(`Candidature refusée : ${raison}.`, 409);
      const cidat = (un('SELECT MAX(id) AS n FROM candidatures').n ?? 0) + 1;
      monnaie().ouvrirSequestre(`caution:validateur:${cidat}`, c.id, L.cautionValidateur, `caution du candidat validateur ${cidat}`);
      faire("INSERT INTO candidatures (id, citoyen, installation, noeud, engagement, etat, le) VALUES (?, ?, ?, ?, ?, 'ouverte', ?)", cidat, c.id, inst, n.id, texte, horloge());
      pays.archiver('reseau', `${(pays.nomCite ? pays.nomCite(c) : c.nom)} se porte candidat validateur avec le nœud ${n.id}.`, String(cidat));
      return { candidature: cidat, noeud: n.id, caution: L.cautionValidateur };
    },
    retirerCandidature(inst, { candidature }) {
      exiger();
      const c = un("SELECT * FROM candidatures WHERE id = ? AND installation = ? AND etat = 'ouverte'", Number(candidature), inst);
      if (!c) throw erreur('Aucune candidature ouverte de votre installation sous ce numéro.', 404);
      if (un('SELECT 1 AS x FROM comite_prevu WHERE liste LIKE ?', `%"candidature":${c.id},%`)) throw erreur('Cette candidature est élue : elle entre bientôt en fonction.', 409);
      if (v11() && un('SELECT 1 AS x FROM entrees_temoins WHERE liste LIKE ?', `%"candidature":${c.id},%`)) throw erreur('Cette candidature est élue : elle entre bientôt en fonction.', 409);
      faire("UPDATE candidatures SET etat = 'retiree' WHERE id = ?", c.id);
      if (v11()) faire("UPDATE suppleants_temoins SET etat = 'retire' WHERE candidature = ? AND etat = 'attente'", c.id);
      monnaie().libererSequestre(`caution:validateur:${c.id}`, c.citoyen, `caution du candidat validateur ${c.id}, rendue`);
      return { candidature: c.id, retiree: true };
    },
    // § R5 : voter à une élection : une liste de candidats sans doublon, rangée dans l'ordre croissant, k au plus.
    voterElection(inst, { citoyen: cid, proposition, candidats }) {
      exiger();
      const c = pays.moi(inst, cid);
      const p = un("SELECT * FROM propositions WHERE id = ? AND etat = 'ouverte' AND type = 'election'", Number(proposition));
      if (!p) throw erreur('Élection introuvable ou close.', 404);
      if (horloge() > p.cloture) throw erreur('Le vote est terminé : il reste à le clore.', 409);
      pays.exigerGarant(inst);
      if (horloge() - pays.anciennete(inst) < 14 * JOUR) throw erreur('On vote après 14 jours de citoyenneté, comptés depuis votre garant.', 403);
      const d = JSON.parse(p.donnees);
      if (!Array.isArray(candidats) || !candidats.length || candidats.length > d.sieges) throw erreur(`Bulletin : une liste de 1 à ${d.sieges} candidats.`);
      if (candidats.some((x) => !Number.isSafeInteger(x) || !d.candidats.includes(x))) throw erreur('Bulletin : seulement des numéros de candidature de cette élection.');
      if (new Set(candidats).size !== candidats.length) throw erreur('Bulletin refusé : un candidat y figure deux fois.');
      for (let i = 1; i < candidats.length; i += 1) if (candidats[i - 1] > candidats[i]) throw erreur('Bulletin refusé : rangez les candidats dans l’ordre croissant (on refuse, on ne corrige jamais un bulletin signé).');
      faire('INSERT INTO votes (proposition, installation, citoyen, choix, le) VALUES (?, ?, ?, ?, ?) ON CONFLICT(proposition, installation) DO UPDATE SET citoyen = excluded.citoyen, choix = excluded.choix, le = excluded.le', p.id, inst, c.id, canonique(candidats), horloge());
      return { proposition: p.id, candidats };
    },
    // ——— Lectures ———
    noeuds(_inst, { apres = 0, limite = 100 } = {}) {
      exiger();
      return { noeuds: tous('SELECT * FROM noeuds WHERE id > ? ORDER BY id LIMIT ?', Number(apres) || 0, Math.max(1, Math.min(200, Number(limite) || 100))).map(noeudPublic) };
    },
    etatReseau() { exiger(); return etatPublic(); },
  };
  // Rendre la caution et révoquer la clé d'un nœud qui part (retiré par son opérateur, ou après 30 jours de silence).
  function liberer(n, etat) {
    changerEtat(n, etat);
    relais.revoquerDelegation(n.delegation);
    if (un('SELECT 1 AS x FROM sequestres WHERE objet = ?', `caution:noeud:${n.id}`)) monnaie().libererSequestre(`caution:noeud:${n.id}`, n.operateur, `caution du nœud ${n.id}, rendue`);
  }

  // ——— L'élection (proposition « election », src/pays.js) ———
  // À l'ouverture : 10 installations actives et 4 candidats éligibles au moins ; les sièges : 4, 7 ou 21, pas plus que de
  // candidats. La liste des candidats (dans l'ordre d'inscription) et le quorum sont gardés dans la proposition.
  function donneesElection(d = {}) {
    if (!actif()) throw erreur('L’élection des validateurs existe à partir des règles 6.');
    // Règles 11 : l'élection partielle pourvoit les sièges à pourvoir (sursis, prolongés, vacants, finissant dans 14 jours).
    if (d.partielle !== undefined && !v11()) throw erreur(`L’élection partielle des témoins existe à partir des règles ${REGLES_PASSATION}.`);
    // Cinquième audit : une élection des témoins à la fois (des partielles empilées sur le même siège faisaient entrer leurs
    // élus sans faire sortir personne : le comité grossissait jusqu'à une majorité d'attaquants).
    if (regles() >= REGLES_AUDIT5 && un("SELECT 1 AS x FROM propositions WHERE type = 'election' AND etat = 'ouverte'")) throw erreur('Une élection des témoins est déjà au vote : une à la fois.', 409);
    // Cinquième audit : un comité qui siège se renouvelle par tiers (partielles) et par révocation, jamais d'un coup.
    if (regles() >= REGLES_AUDIT5 && v11() && !d.partielle && comite().length >= L.comiteMin) throw erreur('Un comité de témoins siège : il se renouvelle par tiers (élections partielles) et par révocation, jamais d’un coup.', 409);
    if (d.partielle) {
      const places = placesAPourvoir(), eligibles = candidatsEligibles().filter((c) => !comite().some((v) => v.installation === c.installation));
      if (!places.length) throw erreur('Aucun siège de témoin à pourvoir : ni sursis, ni mandat prolongé, ni siège vacant, ni mandat qui finit dans les 14 jours.', 409);
      const sieges = Number(d.sieges ?? places.length);
      if (!Number.isSafeInteger(sieges) || sieges < 1 || sieges > places.length) throw erreur(`Sièges : de 1 à ${places.length} (les sièges à pourvoir).`);
      if (eligibles.length < sieges) throw erreur(`Pas assez de candidats éligibles pour ${sieges} siège${sieges > 1 ? 's' : ''} (aujourd’hui : ${eligibles.length}).`, 409);
      return { sieges, partielle: true, candidats: eligibles.map((c) => c.id), quorum: quorumElection() };
    }
    const sieges = Number(d.sieges ?? L.sieges[0]);
    const actives = installationsActives(), eligibles = candidatsEligibles();
    if (actives < L.installationsActivesMin || eligibles.length < L.candidatsMin) throw erreur(`Pas encore d’élection : il faut ${L.installationsActivesMin} installations actives et ${L.candidatsMin} candidats éligibles (aujourd’hui : ${actives} et ${eligibles.length}). D’ici là, la source signe seule, et la page du réseau le dit.`, 409);
    if (!L.sieges.includes(sieges) || sieges > eligibles.length) throw erreur(`Sièges : ${L.sieges.join(', ')} au plus, et pas plus que de candidats éligibles (${eligibles.length}).`);
    return { sieges, candidats: eligibles.map((c) => c.id), quorum: quorumElection() };
  }
  // La clôture : Phragmén séquentiel sur les bulletins ; le comité élu entre en fonction au prochain bloc (h + 2).
  function cloreElection(p, dernierBloc) {
    const d = JSON.parse(p.donnees);
    const bulletins = tous(`SELECT choix FROM votes WHERE proposition = ?${sansExclues()} ORDER BY installation`, p.id).map((v) => JSON.parse(v.choix)).filter(Array.isArray);
    const encore = new Set(candidatsEligibles().map((c) => c.id));
    const candidats = d.candidats.filter((c) => encore.has(c));
    // Règles 11 : Phragmén va jusqu'au bout de la liste : les élus d'abord, puis les suppléants, dans l'ordre du décompte.
    const ordre = v11() ? phragmen(bulletins, candidats, candidats.length) : null;
    const elus = ordre ? ordre.slice(0, d.sieges) : phragmen(bulletins, candidats, d.sieges);
    const suppleants = ordre ? ordre.slice(d.sieges) : [];
    const bilan = { votants: bulletins.length, quorum: bulletins.length >= d.quorum, quorumRequis: d.quorum, sieges: d.sieges, elus, majorite: 'Phragmén séquentiel', ...(ordre ? { suppleants, partielle: Boolean(d.partielle) } : {}) };
    if (bulletins.length < d.quorum || elus.length < (d.partielle ? 1 : L.comiteMin)) return { etat: 'rejetee', bilan: { ...bilan, raison: bulletins.length < d.quorum ? 'quorum non atteint' : d.partielle ? 'aucun élu' : 'moins de 4 élus' } };
    const enEntree = (cid, rang) => ({ ...entreeDe(cid, rang % 3) });
    suppleants.forEach((cid, i) => faire("INSERT INTO suppleants_temoins (election, rang, candidature, etat) VALUES (?, ?, ?, 'attente') ON CONFLICT(election, rang) DO NOTHING", p.id, i + 1, cid));
    // Règles 11 : une élection partielle pourvoit les sièges à pourvoir, dans leur ordre ; ses élus entrent au prochain bloc,
    // pour 90 jours, et les témoins qu'ils remplacent partent au même bloc.
    if (d.partielle) {
      const places = placesAPourvoir(), h = (dernierBloc ?? 0) + 1;
      // Cinquième audit : pas plus d'entrants que de sièges à pourvoir au moment de la clôture.
      const liste = (regles() >= REGLES_AUDIT5 ? elus.slice(0, places.length) : elus).map((cid) => ({ ...entreeDe(cid, 0) }));
      const sortants = places.slice(0, liste.length).map((x) => x.validateur).filter(Boolean);
      prevoirEntree({ election: p.id, liste, sortants, hauteur: h });
      pays.archiver('reseau', `Élection partielle des témoins (proposition ${p.id}) : ${elus.length} élu${elus.length > 1 ? 's' : ''} pour ${LIMITES_MANDATS.mandatJours} jours, par ${bulletins.length} votants ; ${suppleants.length} suppléant${suppleants.length > 1 ? 's' : ''}. Ils entrent en fonction au bloc ${h}.`, String(p.id));
      return { etat: 'appliquee', bilan: { ...bilan, entreeEnFonction: h, sortants } };
    }
    const liste = elus.map((cid, rang) => (ordre ? enEntree(cid, rang) : (() => {
      const c = un('SELECT * FROM candidatures WHERE id = ?', cid), n = un('SELECT * FROM noeuds WHERE id = ?', c.noeud), del = relais.delegation(n.delegation);
      return { id: c.installation, installation: c.installation, noeud: n.id, cle_ed: del.cle_ed, cle_pq: del.cle_pq, empreinte_pq: del.empreinte_pq, candidature: c.id };
    })())).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const h = (dernierBloc ?? 0) + 1;
    faire('INSERT INTO comite_prevu (hauteur, election, liste) VALUES (?, ?, ?) ON CONFLICT(hauteur) DO UPDATE SET election = excluded.election, liste = excluded.liste', h, p.id, canonique(liste));
    pays.archiver('reseau', `Élection des validateurs (proposition ${p.id}) : ${elus.length} élus sur ${candidats.length} candidats, par ${bulletins.length} votants. Le comité entre en fonction au bloc ${h}.`, String(p.id));
    return { etat: 'appliquee', bilan: { ...bilan, entreeEnFonction: h } };
  }

  // ——— L'entretien (dernier de l'ordre fixe, § S1) : nœuds muets, nœuds retirés, défis échus ———
  function entretien() {
    if (!actif()) return;
    for (const d of tous("SELECT hauteur, validateur FROM defis WHERE etat = 'ouvert' AND echeance < ? ORDER BY hauteur, validateur", horloge())) faire("UPDATE defis SET etat = 'echoue' WHERE hauteur = ? AND validateur = ?", d.hauteur, d.validateur);
    for (const n of tous("SELECT * FROM noeuds WHERE etat IN ('actif', 'prouve', 'en_desaccord', 'muet') ORDER BY id")) {
      const dernier = n.dernier_point != null ? un('SELECT revele FROM points WHERE hauteur = ?', n.dernier_point)?.revele ?? n.depuis : n.depuis;
      const validateur = Boolean(un('SELECT 1 AS x FROM validateurs WHERE noeud = ? AND jusqua IS NULL', n.id));
      if (n.etat !== 'muet' && horloge() - dernier > L.muetMs) changerEtat(n, 'muet');
      // Avant les reçus signés (P3), aucun retrait automatique d'un validateur : son absence est affichée, son retrait se vote.
      else if (n.etat === 'muet' && !validateur && horloge() - n.depuis > L.retireJours * JOUR) {
        liberer(n, 'retire');
        pays.archiver('reseau', `Le nœud ${n.id} est retiré après ${L.retireJours} jours de silence ; sa caution est rendue.`, String(n.id));
      }
    }
  }

  // ——— La page du réseau (/pays/reseau, /pays/reseau.json) et la fiche d'un nœud ———
  function etatPublic() {
    const validateurs = tous('SELECT id, installation, noeud, depuis FROM validateurs WHERE jusqua IS NULL ORDER BY id');
    const phase = validateurs.some((v) => v.noeud != null) ? 1 : 0;
    const points = tous('SELECT * FROM points ORDER BY hauteur DESC LIMIT 20').map((p) => ({ hauteur: p.hauteur, bloc: p.bloc, le: p.le, etat: p.etat, racine: p.racine, temoins: validateursDe(p).length,
      engagements: un('SELECT COUNT(*) AS n FROM engagements_temoins WHERE hauteur = ?', p.hauteur).n, revelations: un('SELECT COUNT(*) AS n FROM revelations_temoins WHERE hauteur = ?', p.hauteur).n, heureTemoin: p.heure_temoin }));
    const litiges = tous("SELECT hauteur FROM points WHERE etat = 'litige' ORDER BY hauteur DESC LIMIT 20").map((p) => p.hauteur);
    const certifie = un("SELECT hauteur, heure_temoin FROM points WHERE etat = 'certifie' ORDER BY hauteur DESC LIMIT 1");
    return {
      phase, phrase: phase ? TEXTES_RESEAU.phase1 : TEXTES_RESEAU.phase0, secours: TEXTES_RESEAU.phrase, avertissement: pays.monnaie().avert(), litiges, ...(litiges.length ? { alerte: TEXTES_RESEAU.litige } : {}),
      noeuds: tous('SELECT * FROM noeuds ORDER BY id LIMIT 200').map(noeudPublic), points,
      // Les absences d'un témoin élu : les points révélés dont il était témoin, sans sa révélation (la source n'en a pas).
      validateurs: validateurs.map((v) => ({ ...v, absences: v.noeud == null ? null : un("SELECT COUNT(*) AS n FROM points p WHERE p.validateurs LIKE ? AND p.etat != 'engage' AND NOT EXISTS (SELECT 1 FROM revelations_temoins r WHERE r.hauteur = p.hauteur AND r.validateur = ?)", `%"${v.id}"%`, v.id).n })),
      candidatures: tous("SELECT id, citoyen, installation, noeud, engagement, etat, le FROM candidatures WHERE etat IN ('ouverte', 'elue') ORDER BY id").map((c) => ({ ...c, eligible: !raisonInegible(c) && c.etat === 'ouverte' })),
      conditions: { installationsActives: installationsActives(), candidatsEligibles: candidatsEligibles().length, requis: { installations: L.installationsActivesMin, candidats: L.candidatsMin } },
      heureTemoin: certifie?.heure_temoin ?? null, dernierCertifie: certifie?.hauteur ?? null,
      equivoques: tous('SELECT id, validateur, hauteur, acte FROM equivoques ORDER BY id DESC LIMIT 50'),
      defis: { reussis: un("SELECT COUNT(*) AS n FROM defis WHERE etat = 'reussi'").n, echoues: un("SELECT COUNT(*) AS n FROM defis WHERE etat = 'echoue'").n, ouverts: un("SELECT COUNT(*) AS n FROM defis WHERE etat = 'ouvert'").n },
      pointMinutes: pointMs() / 60_000, adressesLocales: Boolean(essai().adressesLocales),
      // Règles 11 : les mandats (début, fin, tiers, état), les suppléants, les sièges à pourvoir et les entrées prévues.
      ...(v11() ? { mandats: tous('SELECT * FROM mandats_temoins ORDER BY validateur').map((m) => ({ validateur: m.validateur, election: m.election, candidature: m.candidature, tiers: m.tiers, debut: m.debut, fin: m.fin, etat: m.etat, motif: m.motif })),
        suppleants: tous("SELECT election, rang, candidature, etat FROM suppleants_temoins WHERE etat IN ('attente', 'prevu') ORDER BY election DESC, rang"),
        placesAPourvoir: placesAPourvoir(), tailleComite: tailleComite(), entreesPrevues: tous('SELECT * FROM entrees_temoins ORDER BY id').map((e) => ({ id: e.id, hauteur: e.hauteur, election: e.election, entrants: JSON.parse(e.liste).map((x) => x.id), sortants: JSON.parse(e.sortants) })),
        reglesMandats: { ...LIMITES_MANDATS, revocation: 'deux tiers des voix exprimées, motif public, quorum des élections ; remplacement par le premier suppléant, sinon élection partielle ; jamais moins de 4 témoins' } } : {}),
      // Règles 12 : les cautions des témoins partis, qui attendent leurs 30 jours (une équivoque prouvée d'ici là les prend).
      ...(v12() ? { cautionsEnAttente: tous("SELECT candidature, citoyen, rendue_le AS rendueLe FROM cautions_temoins WHERE etat = 'attente' ORDER BY candidature") } : {}),
    };
  }
  // Le nœud de ce serveur (d'après la clé de sa délégation), pour sa fiche.
  const noeudDeCle = (cleEd) => { const d = relais.delegationDeCle?.(cleEd); return d ? un("SELECT * FROM noeuds WHERE delegation = ? AND etat NOT IN ('retire', 'exclu') ORDER BY id DESC LIMIT 1", d.id) ?? null : null; };

  return { actions: A, pointDu, enregistrerPoint, appliquerRevelation, certificatPret, appliquerCertificat, appliquerComite, donneesElection, cloreElection, entretien, etatPublic,
    donneesRevocation, appliquerRevocation, exclureInstallation, placesAPourvoir, comite,
    noeudPublic, noeudDeCle, dernierPoint, points: (etat) => tous('SELECT * FROM points WHERE etat = ? ORDER BY hauteur', etat), point: (h) => un('SELECT * FROM points WHERE hauteur = ?', Number(h)) ?? null,
    revelationsDe: (h) => tous('SELECT * FROM revelations_temoins WHERE hauteur = ? ORDER BY validateur', Number(h)), engagementsDe: (h) => tous('SELECT * FROM engagements_temoins WHERE hauteur = ? ORDER BY validateur', Number(h)),
    engagementNoeudDe: (n, h) => un('SELECT * FROM engagements_noeuds WHERE noeud = ? AND point = ?', Number(n), Number(h)) ?? null,
    defisOuverts: (validateur) => tous("SELECT * FROM defis WHERE etat = 'ouvert' AND validateur = ? ORDER BY hauteur", String(validateur)), pointMs, actif };
}
