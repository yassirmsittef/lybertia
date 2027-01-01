// La pièce du Pays (SPECIFICATION-V2.md, chantier M, règles 4). Réseau d'essai : la pièce n'a aucune valeur.
//   · Toute l'offre (1 milliard de pièces, 10¹⁵ grains) est créée UNE seule fois, au Trésor, par la genèse (acte
//     « genesePiece », après un vote « piece »). Ensuite, rien ne se crée jamais : on ne fait que déplacer.
//   · mouvement() est la SEULE fonction qui écrit un solde. Elle relit le solde au moment du débit et refuse s'il ne suffit
//     pas. À la fin de chaque acte qui touche aux pièces, l'invariant est vérifié : somme des soldes = offre, et compte
//     « sequestre » = somme des séquestres par objet. S'il est rompu, l'acte fautif est refusé.
//   · transferer : signé deux fois (enveloppe v2, Ed25519 et ML-DSA-65), avec la séquence du compte (pas de rejeu, pas de
//     double dépense) et la part commune exacte, qui va au Trésor.
//   · Le Trésor ne sort que par une porte, sortirDuTresor : plafond par époque de 30 jours, part maximale par bénéficiaire.
//   · Les paramètres sont votables, dans des bornes dures écrites ici ; un paramètre monétaire demande deux votes à
//     90 jours d'écart, et prend effet 30 jours après le second.
// Module de règles : rejoué par chaque miroir, il n'emploie ni hasard, ni heure de la machine, ni flottants transcendants
// (tests/determinisme.test.js). Entiers seulement ; les produits passent par BigInt.
// Règles 9 (« la pièce durable », MONNAIE-IMMORTELLE.md § 3.3 et § 4.3) :
//   · tous les montants deviennent des BigInt, écrits en TEXT dans la base et en chaînes canoniques dans le JSON
//     (src/montants.js). Chaque fonction garde sa branche des règles 4 à 8, inchangée : un journal ancien se rejoue à
//     l'identique. Le contrôle « solde ≥ 0 » passe dans mouvement() ;
//   · la genèse décidée par le créateur (D15, D16, D31) : 99 % au Trésor commun, 1 % au créateur dans le séquestre
//     « fondateur », libéré par 1/48 toutes les 30 jours, par le ménage, sans geste de personne. Une seule clé du créateur,
//     sa clé personnelle ; la lecture partCreateur montre sa part ;
//   · D31 (2026-12-08) : plus de Fonds de la cohésion (D14). Un réseau neuf n'en a pas : ni titulaire « fonds:cohesion »,
//     ni depenserFonds, ni lecture « fonds » (« Action inconnue. »). Le code du Fonds reste SEULEMENT pour rejouer à
//     l'identique les réseaux d'essai déjà nés en règles 9 avec un Fonds (le journal de référence v9) : il ne s'allume que
//     si l'acte de genèse porte la clé du Fonds ({ personnelle, fonds }), forme que la source refuse désormais pour un
//     réseau neuf (src/relais.js), et qu'aucun réseau réel (« pays ») ne peut porter, même au rejeu. Le vrai Pays n'est
//     pas encore né : aucune pièce réelle du Fonds n'a jamais existé.
import { etendreLignees } from './lignees.js';
import { createHash } from 'node:crypto';
import { b64url, canonique, controlerTexte, deb64url } from './canonique.js';
import { DOMAINES, adresse as calculerAdresseBrute, adresseTresor, clePubliqueStricte, lireAdresse, messageDomaine, verifierHybride } from './signature-pq.js';
import { cheminInclusion, racineMerkle, verifierInclusion } from './arbre.js';
import { GRAINS_PAR_PIECE, MARQUE_CONTENU, REGLES_AUDIT5, REGLES_DURABLE, TEXTES_CLES, TEXTES_PIECE, TEXTE_ESSAI, TEXTE_REEL_GRAVE, jourUtc, referencesLisibles, texteValeurPiece } from './socle.js';
import { installerFonctionsMontants, lireMontant, maxi, mini, texteGrains as texteGrainsExact, texteMontant, versGrains } from './montants.js';

export const JOUR = 86_400_000;
export const GRAINS = GRAINS_PAR_PIECE;
const PIECE = GRAINS_PAR_PIECE;
// La décision du créateur : 1 milliard de pièces, créées une seule fois. 10¹⁵ grains, sous 2⁵³ (règles 4 à 8).
export const OFFRE_PIECE = 1_000_000_000_000_000;
// Règles 9 : la même offre, en BigInt (une redénomination future n'aura plus de limite technique).
export const OFFRE_PIECE_GRANDE = 1_000_000_000_000_000n;
// Règles 9 : la genèse décidée par le créateur (D15, D16, et D31 le 2026-12-08 : plus de Fonds), § 4.3 de
// MONNAIE-IMMORTELLE.md : 99 % au Trésor commun, 1 % au créateur, libéré sur 4 ans.
export const GENESE_DURABLE = Object.freeze({ tresorPourcent: 99, createurPourcent: 1, tranches: 48, periodeMs: 30 * JOUR });
// La genèse d'avant D31 (D14 à D16 : 94 % au Trésor, 5 % au Fonds, 1 % au créateur), gardée pour le SEUL rejeu des réseaux
// d'essai déjà nés avec un Fonds. Aucun réseau neuf ne naît plus ainsi.
export const GENESE_DURABLE_AVEC_FONDS = Object.freeze({ tresorPourcent: 94, fondsPourcent: 5, createurPourcent: 1, tranches: 48, periodeMs: 30 * JOUR, partBeneficiaireFondsPourcent: 5 });
// Le titulaire du Fonds sur ces anciens réseaux d'essai (rejeu seulement).
export const FONDS = 'fonds:cohesion';
export const FONDATEUR = 'fondateur';
export const BUT_FONDS = 'Financer l’économie entre humains et IA : commandes d’IA pour des humains, projets communs, accueil des premiers citoyens, outils.';

// ——— M8. Les paramètres votables, et leurs bornes dures ———
// Une valeur hors de [min, max] est refusée, quel que soit le vote. Ces bornes ne changent que par une nouvelle version des
// règles (§ S10). « monetaire » : deux votes à 90 jours d'écart, effet 30 jours après le second, au plus ×2 ou ÷2.
// grains : le paramètre est un montant (en règles 9, un BigInt) ; sinon un petit entier (un taux, un nombre par jour).
const P = (defaut, min, max, monetaire, grains = false) => Object.freeze({ defaut, min, max, monetaire, ...(grains ? { grains: true } : {}) });
export const PARAMETRES_PIECE = Object.freeze({
  partCommunePb: P(200, 0, 500, true),                          // part commune en points de base : 200 = 2 %, 5 % au plus
  fraisMin: P(1000, 0, 1_000_000, true, true),                   // la part commune la plus petite, en grains
  memoParOctet: P(100, 0, 10_000, true, true),                   // un mémo coûte, par octet, en grains
  memoMinGrains: P(10_000, 0, 1_000_000_000, true, true),        // un mémo n'est permis qu'à partir de ce montant
  epoquePourDixMille: P(100, 0, 100, true),                      // sorties du Trésor par époque : 1 % au plus (borne dure)
  parParticipant: P(50 * PIECE, 0, 1000 * PIECE, true, true),    // et 50 pièces par installation éligible au plus
  partMaxBeneficiairePourcent: P(5, 1, 10, true),                // part d'une époque pour un seul bénéficiaire
  seuilMediation: P(500 * PIECE, PIECE, 100_000 * PIECE, false, true), // au-delà : 3 médiateurs de 3 installations, 72 h d'appel
  payerParNomMax: P(10 * PIECE, 0, 1000 * PIECE, false, true),   // au-delà, on paie à une adresse, jamais à un nom
  permisParJour: P(20, 0, 1000, false),
  naturalisationsParJour: P(50, 0, 10_000, false),
});
// D56 (règles 13) : un Trésor qui dure des générations (MONNAIE-IMMORTELLE.md § 3.8) : 0,25 % par époque au départ (environ 3 %
// par an) au lieu de 1 %, et 0,5 % au plus, quel que soit le vote. Les autres paramètres ne changent pas.
// D121 : l'entrée est libre ; mille nouveaux citoyens par jour au départ, au lieu de cinquante.
export const PARAMETRES_PIECE_13 = Object.freeze({ ...PARAMETRES_PIECE, epoquePourDixMille: P(25, 0, 50, true), naturalisationsParJour: P(1000, 0, 10_000, false) });
// Un réseau d'essai peut relever les deux minimums de D89 à sa genèse (reseauEssai.plafonds, en pièces) : le vrai Pays, jamais.
export const reglagesPlafonds = (r) => Boolean(r) && typeof r === 'object' && !Array.isArray(r) && Object.entries(r).every(([k, v]) => ['achatMoisMin', 'detentionMin', 'ensembleMin'].includes(k) && Number.isSafeInteger(v) && v >= 1 && v <= 1_000_000);
export const LIMITES_PIECE = Object.freeze({
  epoqueMs: 30 * JOUR, demarrageEpoques: 3, demarragePourDixMille: 1,       // 0,01 % pendant les trois premières époques
  premiereAnneeMs: 365 * JOUR, partPremiereAnneePourcent: 1,                 // 1 % par bénéficiaire la première année
  ancienneteBeneficiaireMs: 30 * JOUR, activeMs: 30 * JOUR,
  // D89 : un achat par mois, 1/1 000 de ce que tiennent les citoyens (10 pièces au moins, pour qu'un nouveau venu puisse payer un service) ;
  // recevoir sans travail, jusqu'à 1/100 (500 pièces au moins : au tout début, 1/100 ne serait presque rien).
  achatMoisPart: 1000n, achatMoisMin: BigInt(10 * PIECE), detentionPart: 100n, detentionMin: BigInt(500 * PIECE),
  // D90 : ce que toutes les identités sans permis peuvent tenir, ensemble, de pièces reçues sans travailler.
  ensemblePart: 5n, ensembleMin: BigInt(2000 * PIECE), garantie: BigInt(50 * PIECE),   // garantie : la part de chaque famille, toujours ouverte
  premieres: BigInt(25 * PIECE),   // huitième audit : les premières pièces de chacun de ceux que l'Accueil reçoit, ouvertes même quand leur famille est pleine (src/lignees.js)
  premieresSures: BigInt(2 * PIECE),   // contre-audit : les deux premières, même quand le compte commun est plein
  partsAccueil: 3n,   // contre-audit : ce que ceux du même siège de l'Accueil reçoivent ensemble du Trésor par époque, en parts d'un bénéficiaire
  transfertsParMinute: 20, memoOctets: 140,
  plafondExposee: 100 * PIECE, plafondNouvelle: 1000 * PIECE, nouvelleMs: 30 * JOUR, delaiHausseMs: 48 * 3_600_000, permisMax: 64,
  geneseDelaiMs: 14 * JOUR,
  livraisonMs: 14 * JOUR, validationMs: 7 * JOUR, litigeMs: 30 * JOUR, appelMs: 72 * 3_600_000, mediateursGrosses: 3,
  soldeMs: 90 * JOUR,
  ancienneteVoteMonetaireMs: 90 * JOUR, presenceVoteMs: 90 * JOUR, quorumMonetaireMin: 10, quorumMonetairePourcent: 10,
  secondVoteMs: 90 * JOUR, effetParametreMs: 30 * JOUR,
  depenseEtaleeGrains: 1000 * PIECE, depenseTranches: 12, arretMin: 3, arretDiviseur: 3, arretActives: 5,   // D76 : au-delà de 1 000 pièces, en douze fois ; un tiers de ceux qui ont voté cette dépense (trois au moins) arrête le reste
  tresorierPourcent: 1, tresorierPlafond: 1000 * PIECE, tresorierSemaineMs: 7 * JOUR,
});
export const NATURES_SORTIE = Object.freeze(['depense', 'tresorier', 'commande_publique', 'retribution', 'prime', 'jalon']);
// Les votes monétaires (§ M8) : citoyens d'au moins 90 jours, quorum max(10, 10 % des installations éligibles), deux tiers,
// puis la garde. « validateur » et « bascule » viendront avec leurs chantiers.
// Règles 8 : « amelioration » (une amélioration financée par le Trésor, § R6) les rejoint ; elle n'existe pas avant.
export const TYPES_MONETAIRES = Object.freeze(['piece', 'parametre', 'depense', 'regles', 'amelioration']);
// Le titulaire du séquestre : un compte sans adresse, qui ne fait que tenir ce qui est mis de côté, objet par objet.
export const SEQUESTRE = 'sequestre';

// ——— Fonctions pures ———
const octetsUtf8 = (t) => Buffer.byteLength(String(t ?? ''), 'utf8');
const entier = (n, min = 0) => Number.isSafeInteger(n) && n >= min;
// Un produit d'entiers, calculé en BigInt, qui repasse par Number() seulement s'il reste un entier sûr (§ 0.3).
function produit(a, b) {
  const r = BigInt(a) * BigInt(b);
  const n = Number(r);
  if (!Number.isSafeInteger(n)) throw Object.assign(new Error('Calcul hors des entiers sûrs.'), { statut: 500 });
  return n;
}
const quotient = (a, b, c) => Number((BigInt(a) * BigInt(b)) / BigInt(c));   // ⌊a × b / c⌋, exact

// La part commune (une seule fonction pour tout le Pays) : arrondie vers le haut, jamais sous fraisMin, plus le mémo.
// Rien quand le Trésor paie ou reçoit.
// Règles 9 (grand = vrai) : le même calcul en BigInt, sans aucune limite.
// Septième audit (memoTresor, règles 13) : un mémo VERS le Trésor paie quand même son prix par octet (avant, ce texte public
// et permanent ne coûtait que le minimum de 0,01 pièce donné au Trésor).
export function partCommuneDe({ grains, memo = '', de, vers, pb, fraisMin, memoParOctet, grand = false, memoTresor = false }) {
  if (grand) {
    if (memoTresor && vers === 'tresor' && de !== 'tresor') return versGrains(memoParOctet) * BigInt(octetsUtf8(memo));
    if (de === 'tresor' || vers === 'tresor') return 0n;
    const p = (versGrains(grains) * BigInt(pb) + 9999n) / 10000n;
    return maxi(versGrains(fraisMin), p) + versGrains(memoParOctet) * BigInt(octetsUtf8(memo));
  }
  if (memoTresor && vers === 'tresor' && de !== 'tresor') return memoParOctet * octetsUtf8(memo);
  if (de === 'tresor' || vers === 'tresor') return 0;
  const p = Number((BigInt(grains) * BigInt(pb) + 9999n) / 10000n);
  return Math.max(fraisMin, p) + memoParOctet * octetsUtf8(memo);
}
// « 1,5 » (ou « 1.5 », ou 3) pièces → grains, exactement. Six décimales au plus.
export function grainsDepuisTexte(montant) {
  const t = typeof montant === 'number' ? (Number.isSafeInteger(montant) ? String(montant) : '') : String(montant ?? '').trim().replace(/[\s  ]/g, '');
  const m = /^(\d{1,10})(?:[.,](\d{1,6}))?$/.exec(t);
  if (!m) throw Object.assign(new Error('Montant : un nombre de pièces, comme « 1,5 » (six décimales au plus).'), { statut: 400 });
  const grains = produit(Number(m[1]), PIECE) + Number((m[2] || '').padEnd(6, '0') || 0);
  if (grains < 1 || grains > OFFRE_PIECE) throw Object.assign(new Error('Montant : au moins 1 grain (0,000001 pièce), et jamais plus que l’offre.'), { statut: 400 });
  return grains;
}
// grains → « 1,5 » (pour l'affichage), exact pour un nombre, un BigInt ou une chaîne canonique (src/montants.js) : pour un
// entier sûr, le même texte qu'avant les règles 9, caractère pour caractère (il entre dans les Archives).
export const texteGrains = (grains) => texteGrainsExact(grains, PIECE);
// L'empreinte de l'ensemble des validateurs : SHA-512 de la liste triée par id (id, clé Ed25519, clé ML-DSA).
export function empreinteValidateurs(liste) {
  const l = [...liste].map((v) => ({ id: v.id, cle_ed: v.cle_ed, cle_pq: v.cle_pq })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return b64url(createHash('sha512').update(canonique(l)).digest());
}
// L'empreinte d'un bloc (§ M10) : SHA-512("pays:bloc:v1\n" ‖ canonique(entête)).
export const empreinteBloc = (entete) => b64url(createHash('sha512').update(messageDomaine(DOMAINES.bloc, entete)).digest());
// La racine des transactions d'un bloc : MTH (RFC 6962, SHA-512) des txid, en octets, dans l'ordre des actes.
export const racineTransactions = (txids) => racineMerkle(txids.map((t) => deb64url(t, 'txid')));
// Le txid d'une enveloppe v2 : SHA-512 de son message signé, sans les signatures (que ML-DSA tire au hasard).
export const txidDe = (contenuSigne) => b64url(createHash('sha512').update(messageDomaine(DOMAINES.enveloppe, contenuSigne)).digest());

// La vérification d'un paiement par celui qui le reçoit (§ M11, pays_verifier_paiement), sans faire confiance au Relais :
// le txid est recalculé, chaque champ comparé, le chemin de Merkle vérifié jusqu'à la racine des transactions de l'entête,
// l'entête rehaché, sa signature vérifiée contre l'ensemble des validateurs annoncé (dont l'empreinte est dans l'entête),
// et le bloc doit avoir été vu à l'identique chez au moins deux miroirs, sans équivoque connue.
// preuve : ce que rend GET /pays/preuve?transaction= ; attendu : { compte, sequence, vers, montantMin, reference? } ;
// miroirs : [{ adresse, empreinte (du bloc à cette hauteur, ou null), equivoques (nombre), entete?, signature_proposant? }].
// Un miroir qui sert, à la même hauteur, un AUTRE entête signé par le même proposant est une équivoque prouvée (§ M10 :
// la preuve se vérifie seule) : le paiement est refusé. Rend { ok, etat, raisons, equivoques? }.
// « certifié » n'est rendu qu'après la vérification réelle du certificat (§ M10, phase 1) : ⌈2n/3⌉ votes valides de
// validateurs distincts de l'ensemble de l'entête, avec n ≥ 4. Un certificat présent mais faux fait refuser la preuve.
export function verifierCertificat({ certificat, entete, empreinte, validateurs }) {
  const c = certificat;
  if (!c || typeof c !== 'object' || c.hauteur !== entete?.hauteur || c.bloc !== empreinte || !Array.isArray(c.signatures)) return false;
  const n = validateurs.length;
  if (n < 4) return false;
  // Règles 6 (§ R4) : le vote d'un témoin porte aussi la racine d'état qu'il a révélée (celle du certificat).
  const vote = { reseau: entete.reseau, hauteur: entete.hauteur, etape: 'finalite', bloc: empreinte, ...(c.racine !== undefined ? { racine: c.racine } : {}) };
  const valides = new Set();
  for (const s of c.signatures) {
    const v = validateurs.find((x) => x.id === s?.validateur);
    if (!v || valides.has(v.id)) continue;
    if (verifierHybride({ publique: v.cle_ed, publiquePq: v.cle_pq }, DOMAINES.vote, vote, { signature: s.signature, signature_pq: s.signature_pq })) valides.add(v.id);
  }
  return valides.size >= Math.ceil((2 * n) / 3);
}
// Deux entêtes différents à la même hauteur, signés par le même proposant (mêmes clés) : une équivoque, qui se vérifie seule.
export function equivoqueEntetes(a, b, { publique, publiquePq }) {
  if (!a?.entete || !b?.entete || a.entete.hauteur !== b.entete.hauteur || a.entete.reseau !== b.entete.reseau || a.entete.proposant !== b.entete.proposant) return false;
  let ea, eb;
  try { ea = empreinteBloc(a.entete); eb = empreinteBloc(b.entete); } catch { return false; }
  if (ea === eb) return false;
  const cles = { publique, publiquePq };
  return verifierHybride(cles, DOMAINES.bloc, a.entete, a.signature_proposant || {}) && verifierHybride(cles, DOMAINES.bloc, b.entete, b.signature_proposant || {});
}
export function verifierPreuvePaiement({ preuve, attendu, reseau, miroirs = [] }) {
  const raisons = [];
  let certifie = false, equivoques = 0;
  try {
    const c = preuve?.contenu, e = preuve?.entete;
    if (!c || !e) return { ok: false, etat: 'introuvable', raisons: ['Aucune preuve pour ce paiement.'] };
    if (txidDe(c) !== preuve.txid) raisons.push('Le txid ne correspond pas au contenu signé.');
    if (c.action !== 'transferer') raisons.push('Ce n’est pas un transfert de pièces.');
    if (reseau && c.reseau !== reseau) raisons.push('Ce paiement a été signé pour un autre réseau.');
    const k = c.corps || {};
    if (k.de !== attendu?.compte) raisons.push('Le compte payeur ne correspond pas.');
    if (k.sequence !== attendu?.sequence) raisons.push('La séquence ne correspond pas.');
    // Le destinataire est toujours exigé : sans lui, un paiement fait à un autre passerait pour le sien.
    if (typeof attendu?.vers !== 'string' || !attendu.vers) raisons.push('Il faut donner le destinataire attendu (vers) : sans lui, un paiement fait à un autre passerait pour le vôtre.');
    else if (k.vers !== attendu.vers) raisons.push('Le destinataire ne correspond pas.');
    // Règles 9 : le montant signé peut être une chaîne canonique ; la comparaison se fait en BigInt.
    const lu = (x) => { try { return versGrains(x); } catch { return null; } };
    const gk = lu(k.grains), gmin = lu(attendu?.montantMin ?? 0);
    if (!(gk !== null && gmin !== null && gk >= gmin)) raisons.push('Le montant est inférieur à ce qui est attendu.');
    if (attendu?.reference != null && String(k.memo ?? '') !== String(attendu.reference)) raisons.push('La référence (mémo) ne correspond pas.');
    if (!verifierInclusion(deb64url(preuve.txid, 'txid'), preuve.indice, e.transactions?.nombre, preuve.chemin, e.transactions?.racine)) raisons.push('Le chemin de Merkle ne mène pas à la racine des transactions du bloc.');
    if (empreinteBloc(e) !== preuve.empreinteBloc) raisons.push('L’entête du bloc ne redonne pas son empreinte.');
    const vals = Array.isArray(preuve.validateurs) ? preuve.validateurs : [];
    if (empreinteValidateurs(vals) !== e.validateurs) raisons.push('L’ensemble des validateurs ne correspond pas à l’entête.');
    if (preuve.certificat != null) {
      if (verifierCertificat({ certificat: preuve.certificat, entete: e, empreinte: preuve.empreinteBloc, validateurs: vals })) certifie = true;
      else raisons.push('Le certificat du bloc ne se vérifie pas (votes, validateurs ou seuil) : la preuve a été retouchée.');
    }
    // Règles 6 : une fois le comité élu, le proposant « source » n'est plus validateur ; sa clé, jointe à part, ne compte
    // que si l'appelant l'a épinglée (attendu.source), ou si le bloc est certifié par les témoins.
    const joint = preuve.proposant?.id === e.proposant && (certifie || (attendu?.source && attendu.source.publique === preuve.proposant.cle_ed && attendu.source.publiquePq === preuve.proposant.cle_pq)) ? preuve.proposant : null;
    const prop = vals.find((v) => v.id === e.proposant) ?? joint;
    if (!prop || !verifierHybride({ publique: prop.cle_ed, publiquePq: prop.cle_pq }, DOMAINES.bloc, e, preuve.signature_proposant || {})) raisons.push('La signature du bloc n’est pas celle de son proposant.');
    const vus = miroirs.filter((m) => m.empreinte === preuve.empreinteBloc);
    if (vus.length < 2) raisons.push(`Le bloc n’a été vu à l’identique que chez ${vus.length} miroir${vus.length > 1 ? 's' : ''} : il en faut au moins 2.`);
    // Une équivoque vue ici même : un miroir sert un autre entête, à la même hauteur, signé par le même proposant.
    if (prop) for (const m of miroirs) if (m.entete && equivoqueEntetes({ entete: e, signature_proposant: preuve.signature_proposant }, { entete: m.entete, signature_proposant: m.signature_proposant }, { publique: prop.cle_ed, publiquePq: prop.cle_pq })) equivoques += 1;
    if (equivoques) raisons.push(`Équivoque prouvée : ${equivoques} miroir${equivoques > 1 ? 's servent' : ' sert'} un autre bloc à la même hauteur, signé par le même validateur. On ne fait plus confiance à cet ensemble de validateurs.`);
    else if (miroirs.some((m) => Number(m.equivoques) > 0)) raisons.push('Une équivoque est connue : on ne fait plus confiance à cet ensemble de validateurs.');
  } catch (x) { raisons.push(`Preuve illisible : ${x.message}`); }
  return { ok: raisons.length === 0, etat: raisons.length ? 'refusé' : certifie ? 'certifié' : 'signé par l’opérateur', raisons, ...(equivoques ? { equivoques } : {}) };
}

// Le Gini des comptes, à la lecture (§ M6), en pour-mille, en BigInt : G = (2 Σ i·x₍ᵢ₎) / (n Σx) − (n + 1) / n.
export function giniPourMille(soldes) {
  const x = soldes.filter((s) => s > 0).map((s) => BigInt(s)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const n = BigInt(x.length);
  const somme = x.reduce((a, b) => a + b, 0n);
  if (!n || !somme) return 0;
  let pondere = 0n;
  x.forEach((v, i) => { pondere += BigInt(i + 1) * v; });
  const g = (2000n * pondere - 1000n * (n + 1n) * somme) / (n * somme);
  return Number(g < 0n ? 0n : g);
}

// ——— L'extension du Pays ———
// pays : titulaireAMoi, citoyen, installationsDe, titulaireExiste, nomTitulaire, archiver, anciennete, suspension,
//        estGarde, lireConfig, ecrireConfig, effacerConfig, solderCredits (le marché en crédits, réglé à la genèse).
// reseau() : l'identifiant du réseau (pour les adresses). contexte() : l'acte v2 en cours ({ v, txid, delegation,
// suspendu }), ou null. numeroActe() : le numéro de l'acte en cours.
export function etendreMonnaie({ db, un, tous, faire, erreur, heure, atomique, regles, pays, reseau = () => null, contexte = () => null, numeroActe = () => 0 }) {
  // Règles 9 : g_add, g_sub, g_cmp, g_sum (src/montants.js), pour que SQLite ne calcule jamais un montant lui-même.
  installerFonctionsMontants(db);
  // Troisième audit de D90 : une base en règles 13 dont le Trésor a déjà versé, née avant que ces versements se comptent par famille de
  // parrainage (sorties_lignees), ne se met pas à jour sur place : un miroir neuf les compterait, elle non. Elle est refusée à l'ouverture,
  // avant toute écriture (src/relais.js, refusVieilleBase).
  db.exec(`
    CREATE TABLE IF NOT EXISTS pieces_comptes (titulaire TEXT PRIMARY KEY, adresse TEXT UNIQUE, solde INTEGER NOT NULL DEFAULT 0 CHECK (solde >= 0), sequence INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS masse (id INTEGER PRIMARY KEY CHECK (id = 1), offre INTEGER NOT NULL, genese_le INTEGER NOT NULL, genese_acte INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sequestres (objet TEXT PRIMARY KEY, payeur TEXT NOT NULL, grains INTEGER NOT NULL CHECK (grains >= 0), le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS epoques (numero INTEGER PRIMARY KEY, solde_debut INTEGER NOT NULL, plafond INTEGER NOT NULL, sorti INTEGER NOT NULL DEFAULT 0, participants INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sorties_tresor (id INTEGER PRIMARY KEY, epoque INTEGER NOT NULL, vers TEXT NOT NULL, beneficiaire TEXT NOT NULL, grains INTEGER NOT NULL, nature TEXT NOT NULL, ref TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sorties_tresor_benef ON sorties_tresor (epoque, beneficiaire);
    -- Règles 13 (MONNAIE-IMMORTELLE.md, § 3.8) : ce que chaque famille de parrainage a reçu du Trésor pendant une époque.
    CREATE TABLE IF NOT EXISTS sorties_lignees (epoque INTEGER NOT NULL, lignee TEXT NOT NULL, grains TEXT NOT NULL, PRIMARY KEY (epoque, lignee));
    CREATE TABLE IF NOT EXISTS parametres (nom TEXT PRIMARY KEY, valeur INTEGER NOT NULL, depuis INTEGER NOT NULL, proposition INTEGER);
    CREATE TABLE IF NOT EXISTS parametres_prevus (proposition INTEGER PRIMARY KEY, nom TEXT NOT NULL, valeur INTEGER NOT NULL, second_vote INTEGER, effet INTEGER);
    CREATE TABLE IF NOT EXISTS politiques_comptes (titulaire TEXT PRIMARY KEY, plafond_jour INTEGER, permis TEXT, prochain_plafond INTEGER, prochain_permis TEXT, effet INTEGER);
    CREATE TABLE IF NOT EXISTS depenses_jour (titulaire TEXT NOT NULL, jour INTEGER NOT NULL, grains INTEGER NOT NULL, PRIMARY KEY (titulaire, jour));
    CREATE TABLE IF NOT EXISTS blocs (hauteur INTEGER PRIMARY KEY, empreinte TEXT NOT NULL UNIQUE, entete TEXT NOT NULL, signature_proposant TEXT NOT NULL, acte INTEGER NOT NULL);
    -- Sixième audit : un index pour trouver le bloc d'un acte (la preuve d'une transaction) sans lire toute la table.
    CREATE INDEX IF NOT EXISTS blocs_actes_a ON blocs (json_extract(entete, '$.actes.a'), hauteur);
    CREATE TABLE IF NOT EXISTS certificats (hauteur INTEGER PRIMARY KEY, bloc TEXT NOT NULL, signatures TEXT NOT NULL, acte INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS validateurs (id TEXT PRIMARY KEY, installation TEXT NOT NULL UNIQUE, noeud INTEGER, cle_ed TEXT NOT NULL, cle_pq TEXT NOT NULL, empreinte_pq TEXT NOT NULL UNIQUE, depuis INTEGER NOT NULL, jusqua INTEGER);
    CREATE TABLE IF NOT EXISTS equivoques (id INTEGER PRIMARY KEY, validateur TEXT NOT NULL, hauteur INTEGER NOT NULL, preuve TEXT NOT NULL, acte INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS exclusions (installation TEXT PRIMARY KEY, motif TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS avis_commandes (mediation INTEGER NOT NULL, citoyen TEXT NOT NULL, installation TEXT NOT NULL, decision TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (mediation, citoyen));
    -- Hors de l'empreinte : l'histoire, déjà engagée par la chaîne des actes et par les blocs.
    CREATE TABLE IF NOT EXISTS mouvements (id INTEGER PRIMARY KEY, acte INTEGER NOT NULL, cause TEXT NOT NULL, genre TEXT NOT NULL, de TEXT, vers TEXT, grains INTEGER NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS transactions (txid TEXT PRIMARY KEY, acte INTEGER NOT NULL, de TEXT NOT NULL, sequence INTEGER NOT NULL, vers TEXT NOT NULL,
      grains INTEGER NOT NULL, frais INTEGER NOT NULL, memo TEXT, le INTEGER NOT NULL, UNIQUE (de, sequence));
    CREATE INDEX IF NOT EXISTS mouvements_de ON mouvements (de, id); CREATE INDEX IF NOT EXISTS mouvements_vers ON mouvements (vers, id);
    CREATE INDEX IF NOT EXISTS transactions_acte ON transactions (acte);
    -- Règles 9 : le Fonds de la cohésion, ses dépenses (une ligne par versement, ses installations bénéficiaires jointes
    -- par des virgules), et les libérations étalées d'un séquestre. Montants en TEXT dès leur création.
    CREATE TABLE IF NOT EXISTS fonds (titulaire TEXT PRIMARY KEY, installation TEXT NOT NULL, cle TEXT NOT NULL, but TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS depenses_fonds (id INTEGER PRIMARY KEY, epoque INTEGER NOT NULL, vers TEXT NOT NULL, beneficiaire TEXT NOT NULL, grains TEXT NOT NULL, motif TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS depenses_fonds_epoque ON depenses_fonds (epoque);
    CREATE TABLE IF NOT EXISTS liberations (objet TEXT PRIMARY KEY, vers TEXT NOT NULL, total TEXT NOT NULL, tranches INTEGER NOT NULL, faites INTEGER NOT NULL, debut INTEGER NOT NULL, periode INTEGER NOT NULL);
  `);
  const L = LIMITES_PIECE;
  const v4 = () => regles() >= 4;
  // ——— Règles 9 : les montants sans limite ———
  // n9() : les montants sont des BigInt (TEXT dans la base). G : un montant lu (base, constante) dans le type du mode ;
  // T : ce qu'on écrit dans la base ; Z : zéro. Avant les règles 9, G et T ne changent rien.
  const n9 = () => regles() >= REGLES_DURABLE;
  const G = (x) => (n9() ? versGrains(x ?? 0) : (x ?? 0));
  const T = (x) => (n9() ? texteMontant(x) : x);
  const Z = () => (n9() ? 0n : 0);
  const produitM = (a, b) => (n9() ? versGrains(a) * versGrains(b) : produit(a, b));
  const quotientM = (a, b, c) => (n9() ? (versGrains(a) * versGrains(b)) / versGrains(c) : quotient(a, b, c));
  const montantOk = (g, min = 0) => (n9() ? typeof g === 'bigint' && g >= BigInt(min) : entier(g, min));
  // Un montant du corps d'un acte : en règles 9, chaîne canonique (ou entier sûr) → BigInt ; avant, tel quel (contrôlé
  // plus loin par entier(), avec les messages d'avant).
  const lireEntree = (v, champ, min = 0) => (n9() ? lireMontant(v, champ, { min }) : v);
  // Un montant dans une réponse ou dans des données JSON : en règles 9, sa chaîne canonique (JSON ne porte pas de BigInt).
  const sortie = (x) => (n9() && x != null ? texteMontant(x) : x);
  // La phrase « la pièce n'a aucune valeur » : celle du réseau d'essai, ou celle du réseau réel (nom court « pays »).
  const reel = () => /^pays-/.test(String(reseau() ?? ''));
  const avert = () => (n9() ? texteValeurPiece(reel()) : TEXTE_ESSAI);
  const masse = () => un('SELECT * FROM masse WHERE id = 1');
  const pieceNee = () => Boolean(masse());
  const exigerPiece = () => { if (!pieceNee()) throw erreur('La pièce n’est pas encore née : sa genèse se vote (proposition « piece »).', 409); };
  const exigerV2 = () => { const c = contexte(); if (!c || c.v !== 2) throw erreur(TEXTES_CLES.protege, 426); return c; };
  const defs = () => (regles() >= REGLES_AUDIT5 ? PARAMETRES_PIECE_13 : PARAMETRES_PIECE);
  const param = (nom) => {
    const d = defs()[nom];
    if (!d) throw erreur(`Paramètre inconnu : ${nom}.`, 500);
    const r = un('SELECT valeur FROM parametres WHERE nom = ?', nom);
    const v = r ? r.valeur : d.defaut;
    if (!n9()) return v;
    return d.grains ? versGrains(v) : Number(v);
  };
  const txt = texteGrains;

  // ——— Les comptes et leurs adresses (§ C3) ———
  // L'adresse d'un citoyen se calcule depuis la clé ML-DSA de rang 1 de son installation ; celle d'une entreprise, depuis
  // celle de l'installation de son fondateur ; le Trésor a 64 octets nuls ; le séquestre n'a pas d'adresse.
  function calculerAdresse(t) {
    const r = reseau();
    if (!r) return null;
    if (t === 'tresor') return adresseTresor(r);
    if (t === SEQUESTRE) return null;
    let inst = null;
    if (/^entreprise:\d+$/.test(t)) { const e = un('SELECT fondateur FROM entreprises WHERE id = ?', Number(t.slice(11))); inst = e ? pays.citoyen(e.fondateur)?.installation : null; }
    else inst = pays.citoyen(t)?.installation ?? null;
    const k = inst ? un('SELECT empreinte FROM cles_pq WHERE installation = ? AND rang = 1', inst) : null;
    return k ? calculerAdresseBrute({ reseau: r, titulaire: t, empreinte: k.empreinte }) : null;
  }
  // Lire un compte sans rien écrire (les lectures).
  const lireCompte = (t) => { const c = un('SELECT * FROM pieces_comptes WHERE titulaire = ?', t); return { titulaire: t, solde: G(c?.solde ?? 0), sequence: c?.sequence ?? 0, adresse: c?.adresse ?? calculerAdresse(t) }; };
  // Le compte d'un titulaire, créé au besoin (dans un acte seulement) ; son adresse est posée dès qu'elle se calcule.
  function compte(t) {
    faire('INSERT INTO pieces_comptes (titulaire, adresse, solde, sequence) VALUES (?, NULL, 0, 0) ON CONFLICT(titulaire) DO NOTHING', t);
    const c = un('SELECT * FROM pieces_comptes WHERE titulaire = ?', t);
    if (c.adresse == null) { const a = calculerAdresse(t); if (a) { faire('UPDATE pieces_comptes SET adresse = ? WHERE titulaire = ?', a, t); c.adresse = a; } }
    if (n9()) c.solde = versGrains(c.solde);
    return c;
  }
  const solde = (t) => G(un('SELECT solde FROM pieces_comptes WHERE titulaire = ?', t)?.solde ?? 0);
  // Une adresse (essai1…) ou, sous payerParNomMax seulement, un identifiant (citoyen, entreprise:N, tresor).
  function resoudreVers(v, grains) {
    const x = String(v ?? '').trim();
    if (x && x !== 'tresor' && !x.includes(':')) {
      try { lireAdresse(x, reseau()); } catch { throw erreur(TEXTES_PIECE.adresse); }
      const c = un('SELECT titulaire FROM pieces_comptes WHERE adresse = ?', x);
      if (!c) throw erreur('Aucun compte n’a cette adresse dans ce Pays : vérifiez-la lettre par lettre.', 404);
      return c.titulaire;
    }
    if (grains > param('payerParNomMax')) throw erreur(`Au-delà de ${txt(param('payerParNomMax'))} pièces, on paie à une adresse (${reel() ? 'pays1' : 'essai1'}…), jamais à un nom ni à un identifiant : demandez son adresse au destinataire.`);
    if (x === 'tresor' || pays.titulaireExiste(x)) return x;
    throw erreur('Destinataire introuvable.', 404);
  }

  // ——— M2. Le mouvement : la seule fonction qui écrit un solde ———
  let touche = false;
  const prochainMouvement = () => Math.max(un('SELECT MAX(id) AS n FROM mouvements').n ?? 0, un('SELECT MAX(id) AS n FROM operations')?.n ?? 0) + 1;
  // Règles 9 : le même mouvement en BigInt. Le solde est relu, le contrôle « ≥ 0 » est fait ici (SQLite ne compare pas
  // un TEXT comme un nombre), puis les deux soldes sont réécrits en chaînes canoniques.
  function mouvementGrand({ cause, genre, de, vers, grains }) {
    let g;
    try { g = versGrains(grains); } catch { throw erreur('Montant de mouvement non valide.', 500); }
    if (g < 0n) throw erreur('Montant de mouvement non valide.', 500);
    if (g === 0n) return null;
    if (de !== null) {
      const s = compte(de).solde;
      if (s < g) throw erreur(`Solde insuffisant : ${txt(s)} pièces.`, 409);
      faire('UPDATE pieces_comptes SET solde = ? WHERE titulaire = ?', texteMontant(s - g), de);
    }
    const r = compte(vers).solde;
    faire('UPDATE pieces_comptes SET solde = ? WHERE titulaire = ?', texteMontant(r + g), vers);
    const id = prochainMouvement();
    faire('INSERT INTO mouvements (id, acte, cause, genre, de, vers, grains, le) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, numeroActe(), String(cause), genre, de, vers, texteMontant(g), heure());
    touche = true;
    if (de !== null && de !== SEQUESTRE && vers !== SEQUESTRE) lignees.noter(de, vers, g, ['tresor', FONDS].includes(de));   // le Trésor et le Fonds ne font pas de don : un vote, ou une dette rendue
    return id;
  }
  function mouvement({ cause, genre, de = null, vers, grains }) {
    if (n9()) return mouvementGrand({ cause, genre, de, vers, grains });
    if (!entier(grains)) throw erreur('Montant de mouvement non valide.', 500);
    if (grains === 0) return null;
    if (de !== null) {
      compte(de);
      // Le solde est relu au moment du débit : jamais négatif (et la table le refuse aussi, CHECK solde >= 0).
      if (!faire('UPDATE pieces_comptes SET solde = solde - ? WHERE titulaire = ? AND solde >= ?', grains, de, grains).changes) throw erreur(`Solde insuffisant : ${txt(solde(de))} pièces.`, 409);
    }
    compte(vers);
    faire('UPDATE pieces_comptes SET solde = solde + ? WHERE titulaire = ?', grains, vers);
    // Les numéros suivent ceux du registre des crédits : les arcs du Monde continuent.
    const id = Math.max(un('SELECT MAX(id) AS n FROM mouvements').n ?? 0, un('SELECT MAX(id) AS n FROM operations')?.n ?? 0) + 1;
    faire('INSERT INTO mouvements (id, acte, cause, genre, de, vers, grains, le) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, numeroActe(), String(cause), genre, de, vers, grains, heure());
    touche = true;
    return id;
  }
  // L'invariant, vérifié à la fin de chaque acte qui touche aux pièces (src/relais.js, avant l'inscription au journal).
  function verifierInvariant() {
    if (!touche) return;
    touche = false;
    const m = masse();
    if (!m) return;
    const total = n9() ? versGrains(un('SELECT g_sum(solde) AS n FROM pieces_comptes').n) : un('SELECT COALESCE(SUM(solde), 0) AS n FROM pieces_comptes').n;
    const objets = n9() ? versGrains(un('SELECT g_sum(grains) AS n FROM sequestres').n) : un('SELECT COALESCE(SUM(grains), 0) AS n FROM sequestres').n;
    if (total !== G(m.offre) || solde(SEQUESTRE) !== objets) throw erreur('Acte refusé : il romprait l’invariant de la pièce (la somme des comptes doit rester égale à l’offre, et le séquestre à ses objets).', 409);
  }

  // ——— Les séquestres par objet (commande:N, caution:…, budget:…) ———
  function ouvrirSequestre(objet, payeur, grains, cause) {
    if (un('SELECT 1 AS x FROM sequestres WHERE objet = ?', objet)) throw erreur(`Le séquestre « ${objet} » existe déjà.`, 409);
    mouvement({ cause, genre: 'sequestre', de: payeur, vers: SEQUESTRE, grains });
    faire('INSERT INTO sequestres (objet, payeur, grains, le) VALUES (?, ?, ?, ?)', objet, payeur, T(G(grains)), heure());
  }
  function libererSequestre(objet, vers, cause) {
    const s = un('SELECT * FROM sequestres WHERE objet = ?', objet);
    if (!s) throw erreur(`Aucun séquestre « ${objet} ».`, 409);
    faire('DELETE FROM sequestres WHERE objet = ?', objet);
    mouvement({ cause, genre: 'liberation', de: SEQUESTRE, vers, grains: s.grains });
    if (n9()) { s.grains = versGrains(s.grains); lignees.liberation(s, vers, s.grains); }
    return s;
  }

  // Règles 7 et 8 : prendre une PARTIE d'un séquestre (le prix d'une parcelle dans un vœu, un jalon payé sur un budget).
  // Le séquestre garde le reste ; vidé, il disparaît. L'invariant tient : le compte « sequestre » baisse d'autant.
  function preleverSequestre(objet, vers, grains, cause) {
    const s = un('SELECT * FROM sequestres WHERE objet = ?', objet);
    if (!s) throw erreur(`Aucun séquestre « ${objet} ».`, 409);
    if (n9()) {
      const g = versGrains(grains), dans = versGrains(s.grains);
      if (g < 0n || g > dans) throw erreur(`Le séquestre « ${objet} » ne couvre pas ${txt(g)} pièces.`, 409);
      if (g === dans) faire('DELETE FROM sequestres WHERE objet = ?', objet);
      else faire('UPDATE sequestres SET grains = ? WHERE objet = ?', texteMontant(dans - g), objet);
      mouvement({ cause, genre: 'liberation', de: SEQUESTRE, vers, grains: g });
      lignees.liberation(s, vers, g);
      s.grains = dans;
      return s;
    }
    if (!entier(grains) || grains > s.grains) throw erreur(`Le séquestre « ${objet} » ne couvre pas ${txt(grains)} pièces.`, 409);
    if (grains === s.grains) faire('DELETE FROM sequestres WHERE objet = ?', objet);
    else faire('UPDATE sequestres SET grains = grains - ? WHERE objet = ?', grains, objet);
    mouvement({ cause, genre: 'liberation', de: SEQUESTRE, vers, grains });
    return s;
  }

  // ——— M5. La politique de compte ———
  // prochain_plafond : NULL = rien de prévu, −1 = plus de plafond. prochain_permis : NULL = rien de prévu, '*' = plus de liste.
  // Règles 9 : plafond_jour et prochain_plafond sont des montants (BigInt, « -1 » pour « plus de plafond »).
  const Gn = (x) => (x == null ? null : G(x));
  function politique(t, { appliquer = true } = {}) {
    const brut = un('SELECT * FROM politiques_comptes WHERE titulaire = ?', t);
    const p = brut && n9() ? { ...brut, plafond_jour: Gn(brut.plafond_jour), prochain_plafond: Gn(brut.prochain_plafond) } : brut;
    if (!p || p.effet == null || p.effet > heure()) return p;
    const n = {
      ...p, effet: null, prochain_plafond: null, prochain_permis: null,
      plafond_jour: p.prochain_plafond == null ? p.plafond_jour : p.prochain_plafond == -1 ? null : p.prochain_plafond,
      permis: p.prochain_permis == null ? p.permis : p.prochain_permis === '*' ? null : p.prochain_permis,
    };
    if (appliquer) faire('UPDATE politiques_comptes SET plafond_jour = ?, permis = ?, prochain_plafond = NULL, prochain_permis = NULL, effet = NULL WHERE titulaire = ?', n.plafond_jour == null ? null : T(n.plafond_jour), n.permis, t);
    return n;
  }
  const jourDe = (t) => Math.floor(t / JOUR);
  const depenseDuJour = (t) => G(un('SELECT grains FROM depenses_jour WHERE titulaire = ? AND jour = ?', t, jourDe(heure()))?.grains ?? 0);
  // Ce qu'une INSTALLATION a fait sortir aujourd'hui : tous ses comptes ensemble, ceux de ses citoyens et ceux des
  // entreprises qu'elle gère (audit : un plafond « par installation » ne se contourne pas en multipliant les comptes).
  const depenseInstallationDuJour = (inst) => G(un(`SELECT ${n9() ? 'g_sum(grains)' : 'COALESCE(SUM(grains), 0)'} AS n FROM depenses_jour WHERE jour = ? AND titulaire IN (
      SELECT id FROM citoyens WHERE installation = ?
      UNION SELECT 'entreprise:' || a.entreprise FROM associes a JOIN citoyens c ON c.id = a.citoyen WHERE a.role = 'gérant' AND a.etat = 'membre' AND c.installation = ?)`,
  jourDe(heure()), inst, inst).n);
  // Les plafonds du jour qui s'appliquent : la politique du compte (par compte), l'identité exposée (100 pièces, toujours)
  // et les 30 premiers jours d'une installation (1 000 pièces), ces deux-là comptés PAR INSTALLATION (§ M5).
  function plafondsDuJour(inst, t, p) {
    const l = [];
    if (p?.plafond_jour != null) l.push([G(p.plafond_jour), 'la politique de ce compte', 'compte']);
    if (un('SELECT exposee FROM installations WHERE cle = ?', inst)?.exposee) l.push([G(L.plafondExposee), 'une identité exposée, pour toute l’installation', 'installation']);
    const anc = pays.anciennete(inst);
    if (anc == null || heure() - anc < L.nouvelleMs) l.push([G(L.plafondNouvelle), 'les 30 premiers jours d’une installation, pour toute l’installation', 'installation']);
    return l;
  }
  function controlerPolitique(inst, t, cible, montant) {
    const p = politique(t), l = plafondsDuJour(inst, t, p);
    const parCompte = depenseDuJour(t), parInstallation = l.some((x) => x[2] === 'installation') ? depenseInstallationDuJour(inst) : Z();
    for (const [max, pourquoi, portee] of l) {
      const deja = portee === 'installation' ? parInstallation : parCompte;
      if (deja + montant > max) throw erreur(`Plafond du jour atteint (${pourquoi}) : ${txt(max)} pièces par jour, déjà ${txt(deja)} aujourd’hui.`, 403);
    }
    if (p?.permis && cible != null) {
      const adr = lireCompte(cible).adresse;
      if (!adr || !JSON.parse(p.permis).includes(adr)) throw erreur('Ce compte n’envoie qu’aux adresses de sa liste permise (reglerCompte).', 403);
    }
  }
  const compterDepense = (t, grains) => (n9()
    ? faire('INSERT INTO depenses_jour (titulaire, jour, grains) VALUES (?, ?, ?) ON CONFLICT(titulaire, jour) DO UPDATE SET grains = g_add(grains, excluded.grains)', t, jourDe(heure()), texteMontant(grains))
    : faire('INSERT INTO depenses_jour (titulaire, jour, grains) VALUES (?, ?, ?) ON CONFLICT(titulaire, jour) DO UPDATE SET grains = grains + excluded.grains', t, jourDe(heure()), grains));
  function limiteParMinute(t) {
    if (un('SELECT COUNT(*) AS n FROM transactions WHERE de = ? AND le > ?', t, heure() - 60_000).n >= L.transfertsParMinute) throw erreur(`Trop de paiements : ${L.transfertsParMinute} par minute et par compte au plus.`, 429);
  }
  function lireMemo(memo, grains) {
    if (memo == null || memo === '') return '';
    controlerTexte(memo, 'Mémo');
    if (octetsUtf8(memo) > L.memoOctets) throw erreur(`Mémo : ${L.memoOctets} octets au plus. ${TEXTES_PIECE.memo}`);
    if (grains < param('memoMinGrains')) throw erreur(`Un mémo n’est permis qu’à partir de ${txt(param('memoMinGrains'))} pièce. ${TEXTES_PIECE.memo}`);
    return memo;
  }
  const partCommune = (grains, memo, de, vers) => partCommuneDe({ grains, memo, de, vers, pb: param('partCommunePb'), fraisMin: param('fraisMin'), memoParOctet: param('memoParOctet'), grand: n9(), memoTresor: regles() >= REGLES_AUDIT5 });

  // Ce qui est commun à un paiement signé (transfert, commande) : séquence, part commune, politique, débit, solde.
  function controlerPaiement(inst, { de, vers, grains, frais, sequence, memo }) {
    const c = compte(de);
    if (sequence !== c.sequence + 1) throw erreur(`Numéro de séquence attendu : ${c.sequence + 1}. Rechargez votre portefeuille.`, 409);
    const attendus = partCommune(grains, memo, de, vers);
    if (frais !== attendus) throw erreur(`La part commune est de ${attendus} grains.`, 409);   // en règles 9, deux BigInt : === compare leurs valeurs
    controlerPolitique(inst, de, vers, grains + frais);
    limiteParMinute(de);
    if (c.solde < grains + frais) throw erreur(`Solde insuffisant : ${txt(c.solde)} pièces pour ${txt(grains + frais)}.`, 409);
  }
  function inscrireTransaction({ de, sequence, vers, grains, frais, memo }) {
    const ctx = contexte();
    faire('UPDATE pieces_comptes SET sequence = ? WHERE titulaire = ?', sequence, de);
    compterDepense(de, grains + frais);
    faire('INSERT INTO transactions (txid, acte, de, sequence, vers, grains, frais, memo, le) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', ctx.txid, numeroActe(), de, sequence, vers, T(grains), T(frais), memo || null, heure());
  }

  // Un compte qui n'appartient qu'à cette installation : l'un de ses citoyens, ou une entreprise dont elle est le SEUL gérant
  // (tous les gérants membres sont des citoyens de cette installation). Une entreprise où elle n'est qu'associée, ou qu'elle
  // gère avec d'autres, n'en est pas un : une installation suspendue ne fait pas sortir ses pièces par un complice.
  function compteDeSeuleInstallation(t, inst) {
    if (/^entreprise:\d+$/.test(t)) {
      const g = tous("SELECT DISTINCT c.installation AS i FROM associes a JOIN citoyens c ON c.id = a.citoyen WHERE a.entreprise = ? AND a.role = 'gérant' AND a.etat = 'membre'", Number(t.slice(11))).map((r) => r.i);
      return g.length > 0 && g.every((i) => i === inst);
    }
    return pays.citoyen(t)?.installation === inst;
  }

  // ——— D89 (règles 13) : personne ne devient trop gros, dès l'ouverture ———
  // Les plafonds suivent la taille du pays : ils se comptent sur les pièces que tiennent les CITOYENS. Celles du créateur, libérées
  // en quatre ans, n'y entrent pas : elles seraient presque tout ce qui circule la première année, et le plafond ne retiendrait personne.
  // (Les index portent sur une expression, colonne || '', des deux côtés : seules ces requêtes-ci les emploient, l'ordre des autres ne bouge pas.)
  db.exec("CREATE INDEX IF NOT EXISTS citoyens_meme_cle ON citoyens ((installation || ''), id); CREATE INDEX IF NOT EXISTS associes_de ON associes ((citoyen || ''), entreprise); CREATE INDEX IF NOT EXISTS sequestres_de ON sequestres ((payeur || ''), objet)");
  // Une entreprise compte pour ses GÉRANTS, qui tiennent sa caisse ; pas pour un simple associé, qui n'y peut rien (dixième audit).
  const COMPTES_DE = `SELECT id FROM citoyens WHERE installation || '' = (? || '')
      UNION SELECT 'entreprise:' || a.entreprise FROM citoyens c CROSS JOIN associes a ON a.citoyen || '' = (c.id || '') WHERE c.installation || '' = (? || '') AND a.role = 'gérant' AND a.etat = 'membre'`;
  const comptesDe = (inst) => tous(`SELECT id FROM (${COMPTES_DE}) ORDER BY id`, inst, inst).map((x) => x.id);
  // Ce que tient un compte : son solde, ce qu'il a lui-même mis de côté (un vœu, une commande, une annonce), car mettre de côté ne fait pas de
  // place, et, pour qui va recevoir, ses achats pas encore remis.
  const avoir = (t) => solde(t) + G(un("SELECT g_sum(grains) AS n FROM sequestres WHERE payeur || '' = (? || '')", t).n);
  const aVenir = (t) => G(un("SELECT g_sum(grains) AS n FROM echanges WHERE acheteur || '' = (? || '') AND etat IN ('prise', 'payee', 'garde', 'litige')", t).n);
  const tenu = (l) => l.reduce((a, t) => a + avoir(t) + aVenir(t), 0n);
  function plafondsPays() {
    // Huitième audit : son compte de naissance compte parmi les siens même avant qu'il soit citoyen. Sa part au séquestre passait pour celle des
    // citoyens, et le pays publiait à sa naissance des plafonds 200 à 1 000 fois trop grands.
    const m = masse(), c = createur(), siens = new Set([...(c ? [titulaireCreateur(c)] : []), ...installationsCreateur().flatMap(comptesDe)]);
    // Tout ce qui n'est ni au Trésor, ni au Fonds, ni au créateur : ce que les citoyens ont mis de côté reste à eux.
    const circule = maxi(0n, versGrains(m.offre) - avoir('tresor') - avoir(FONDS) - [...siens].reduce((a, t) => a + avoir(t), 0n));
    const essai = pays.lireConfig('reseauEssai')?.plafonds, mini13 = (k) => (essai?.[k] ? BigInt(essai[k]) * BigInt(PIECE) : L[k]);
    // ensembleAuMinimum : le compte commun vaut son minimum (2 000 pièces), pas encore un cinquième de ce que tiennent les citoyens.
    return { circule, achatMois: maxi(mini13('achatMoisMin'), circule / L.achatMoisPart), detention: maxi(mini13('detentionMin'), circule / L.detentionPart), ensemble: maxi(mini13('ensembleMin'), circule / L.ensemblePart), ensembleAuMinimum: circule / L.ensemblePart < mini13('ensembleMin'), garantie: L.garantie };
  }
  // Qui tient ce compte : son citoyen, ou les gérants de l'entreprise (une installation exclue n'y compte pas : elle ne peut plus rien y faire).
  const teneurs = (t) => (/^entreprise:\d+$/.test(t) ? tous("SELECT DISTINCT c.installation AS i FROM associes a JOIN citoyens c ON c.id = a.citoyen JOIN installations n ON n.cle = c.installation WHERE a.entreprise = ? AND a.role = 'gérant' AND a.etat = 'membre' AND n.exclue = 0", Number(t.slice(11))).map((x) => x.i) : pays.installationsDe(t));
  // D90 : les pièces reçues sans travailler, comptées par famille de parrainage et toutes ensemble (src/lignees.js).
  const lignees = etendreLignees({ db, un, tous, faire, erreur, actif: Object.assign(() => regles() >= REGLES_AUDIT5 && pieceNee(), { regles: () => regles() >= REGLES_AUDIT5 }),
    heure, teneurs, comptesDe, premieres: L.premieres, sures: L.premieresSures, estCreateur: (i) => installationsCreateur().includes(i), plafonds: plafondsPays, avoir, texte: txt, hors: (t) => ['tresor', SEQUESTRE, FONDS].includes(t) });
  // Recevoir des pièces sans travail (un transfert, un achat) : rend le plafond si l'un de ceux qui tiennent le compte le dépasserait, ou null.
  // Un travail payé par une commande, une amélioration, une dépense votée, un séquestre rendu, une succession, les pièces d'une installation
  // exclue (« solder ») passent toujours, et rien n'est jamais repris.
  //   · depuis un compte à soi seul : toujours permis ;
  //   · depuis une entreprise partagée dont on est gérant : on compte ses comptes à soi seul (elle paie ses gérants) ;
  //   · sinon, on compte tout ce qu'on tient, entreprises et achats en cours compris.
  function receptionExcessive(cible, grains, de = null) {
    const max = plafondsPays().detention;
    for (const i of teneurs(cible)) {
      if (de && compteDeSeuleInstallation(de, i)) continue;
      const c = comptesDe(i), comptes = de && c.includes(de) ? c.filter((t) => compteDeSeuleInstallation(t, i)) : c;
      if (tenu(comptes) + grains > max) return max;
    }
    return null;
  }
  // Contre-audit : devenir gérant, c'est recevoir la caisse. Sinon on remplissait une entreprise, on la passait à un autre, et il la vidait :
  // sans plafond, et les pièces du créateur devenaient d'un coup celles d'un citoyen.
  function controlerReprise(inst, entreprise) {
    if (regles() < REGLES_AUDIT5 || !pieceNee()) return;
    const c = comptesDe(inst), caisse = c.includes(entreprise) ? 0n : tenu([entreprise]), max = plafondsPays().detention;
    if (caisse > 0n && tenu(c) + caisse > max) throw erreur(`Avec la caisse de cette entreprise, vous tiendriez plus de ${txt(max)} pièces : elle doit d’abord être allégée.`, 403);
    lignees.controlerReprise(inst, entreprise);
  }
  function controlerReception(de, cible, grains) {
    if (regles() < REGLES_AUDIT5 || cible === 'tresor') return;
    // Dixième audit : une entreprise vide recevait sans plafond, et un honnête y perdait ses pièces.
    if (!teneurs(cible).length) throw erreur('Cette entreprise n’a plus de gérant : elle ne reçoit plus de pièces.', 409);
    const max = receptionExcessive(cible, grains, de);
    if (max != null) throw erreur(`Ce compte a déjà beaucoup de pièces : au-delà de ${txt(max)}, on n’en reçoit plus par un simple transfert. Pour payer un travail, passez une commande.`, 403);
    lignees.controler(de, cible, grains);
  }

  // ——— M3. Le transfert ———
  function transferer(inst, { de, vers, grains: grainsLus, frais: fraisLus, sequence, memo = '' }) {
    exigerPiece();
    const ctx = exigerV2();
    const source = pays.titulaireAMoi(inst, de);                                                                   // 1
    // Règles 9 : les montants du corps, en chaînes canoniques (ou entiers sûrs), deviennent des BigInt.
    const grains = lireEntree(grainsLus, 'grains', 1), frais = n9() ? lireMontant(fraisLus, 'frais') : fraisLus;
    // 2 : une installation exclue est déjà refusée par le Relais (sauf « solder ») ; une suspension ne bloque pas un
    // transfert vers un compte de la même installation (§ M7).
    if (!montantOk(grains, 1)) throw erreur('grains : un nombre entier, 1 au moins (1 pièce = 1 000 000 grains).');
    const cible = resoudreVers(vers, grains);                                                                       // 3
    if (cible === SEQUESTRE || cible === source) throw erreur('On ne transfère ni à soi-même ni au séquestre.');
    if (ctx.suspendu && !compteDeSeuleInstallation(cible, inst)) throw erreur('Votre installation est suspendue : elle ne transfère que vers ses propres comptes. Vous pouvez saisir la Médiation.', 403);
    const m = lireMemo(memo, grains);
    // Un paiement passe toujours (une dette se règle), mais sans un mot vers quelqu'un qui vous a bloqué (D83). Refusé à la source
    // seulement : un blocage est privé, aucun miroir ne le connaît.
    if (m && regles() >= REGLES_AUDIT5 && pays.bloques(source, cible)) throw erreur('Ce paiement ne peut pas porter de mot.', 403);
    if (!entier(sequence, 1)) throw erreur(`Numéro de séquence attendu : ${compte(source).sequence + 1}. Rechargez votre portefeuille.`, 409);
    // Troisième audit de D90 : les contrôles bon marché (séquence, part commune, plafonds du jour, solde) d'abord. Une tentative fausse ne
    // fait plus faire à la source tout le contrôle des familles. Un acte refusé n'entre pas au journal : l'ordre ne change pas l'état.
    controlerPaiement(inst, { de: source, vers: cible, grains, frais, sequence, memo: m });                       // 4 à 7
    controlerReception(source, cible, grains);
    mouvement({ cause: `transfert ${source}#${sequence}`, genre: 'transfert', de: source, vers: cible, grains });   // 8
    mouvement({ cause: `part commune ${source}#${sequence}`, genre: 'part commune', de: source, vers: 'tresor', grains: frais });
    inscrireTransaction({ de: source, sequence, vers: cible, grains, frais, memo: m });
    return { transaction: `${source}#${sequence}`, txid: ctx.txid, grains: sortie(grains), frais: sortie(frais), vers: cible, etat: 'acceptée', suite: 'Signé par l’opérateur au prochain bloc (phase 0).', avertissement: avert() };
  }

  // ——— M4. Payer une commande : le prix sous séquestre (commande:N), la part commune au Trésor ———
  function payerCommande(inst, { commande, client, vendeur, prix: prixLu, frais: fraisLus, sequence, offre }) {
    exigerPiece();
    exigerV2();
    const prix = n9() ? lireMontant(prixLu, 'prix') : prixLu, frais = n9() ? lireMontant(fraisLus, 'frais') : fraisLus;
    if (regles() >= REGLES_AUDIT5 && !teneurs(vendeur).length) throw erreur('Cette entreprise n’a plus de gérant : elle ne reçoit plus de pièces.', 409);
    // Huitième audit : ni un vendeur exclu. Il ne peut plus accepter ni refuser, et le client y perdait la part commune.
    if (regles() >= REGLES_AUDIT5 && exclue(pays.citoyen(vendeur)?.installation ?? '')) throw erreur('Ce vendeur est exclu du Pays : il ne reçoit plus de commande.', 409);
    if (prix !== G(offre.prix)) throw erreur(`Le prix signé doit être celui de l’offre : ${offre.prix} grains.`, 409);
    if (!entier(sequence, 1)) throw erreur(`Numéro de séquence attendu : ${compte(client).sequence + 1}. Rechargez votre portefeuille.`, 409);
    controlerPaiement(inst, { de: client, vers: vendeur, grains: prix, frais, sequence, memo: '' });
    ouvrirSequestre(`commande:${commande}`, client, prix, `commande ${commande}`);
    mouvement({ cause: `part commune commande ${commande}`, genre: 'part commune', de: client, vers: 'tresor', grains: frais });
    inscrireTransaction({ de: client, sequence, vers: `commande:${commande}`, grains: prix, frais, memo: '' });
  }
  // Règles 10 (l'échange sous séquestre, src/echange.js) : le vendeur signe lui-même la mise sous séquestre de ses pièces et
  // de leur part commune (grains + frais, sa séquence), sous l'objet donné. Tous les contrôles d'un paiement s'appliquent :
  // séquence, part commune exacte, politique du compte (plafond, liste permise : le séquestre n'a pas d'adresse, une liste
  // permise refuse donc l'échange), plafonds du jour, 20 par minute, solde. La part commune ne va au Trésor qu'à la fin d'un
  // échange réussi ; un échange qui n'aboutit pas rend tout au vendeur.
  function payerSequestre(inst, { de, objet, grains: grainsLus, frais: fraisLus, sequence }) {
    exigerPiece();
    exigerV2();
    if (!n9()) throw erreur('Le séquestre d’un échange demande les règles 10.', 409);
    const grains = lireMontant(grainsLus, 'grains', { min: 1n }), frais = lireMontant(fraisLus, 'frais');
    if (!entier(sequence, 1)) throw erreur(`Numéro de séquence attendu : ${compte(de).sequence + 1}. Rechargez votre portefeuille.`, 409);
    controlerPaiement(inst, { de, vers: SEQUESTRE, grains, frais, sequence, memo: '' });
    ouvrirSequestre(objet, de, grains + frais, objet);
    inscrireTransaction({ de, sequence, vers: objet, grains, frais, memo: '' });
    return { grains, frais };
  }
  // Le devis d'une mise sous séquestre : la part commune exacte et la prochaine séquence du compte.
  function devisSequestre(inst, { de, grains: grainsLus }) {
    exigerPiece();
    const source = pays.titulaireAMoi(inst, de), grains = lireEntree(grainsLus, 'grains', 1);
    if (!montantOk(grains, 1)) throw erreur('grains : un nombre entier, 1 au moins.');
    const c = lireCompte(source), frais = partCommune(grains, '', source, SEQUESTRE);
    return { de: source, grains: sortie(grains), frais: sortie(frais), total: sortie(grains + frais), sequence: c.sequence + 1, solde: sortie(c.solde), avertissement: avert() };
  }
  const payerVendeur = (c) => libererSequestre(`commande:${c.id}`, c.vendeur, `commande ${c.id} payée au vendeur`);
  const rembourserClient = (c, motif) => libererSequestre(`commande:${c.id}`, c.client, `commande ${c.id} : ${motif}`);

  // ——— M5. Régler son compte ———
  function reglerCompte(inst, { titulaire, plafond_jour: plafondLu, permis }) {
    exigerPiece();
    const ctx = exigerV2();
    if (ctx.delegation) throw erreur('La politique d’un compte se règle avec les deux clés maîtresses, jamais par une délégation.', 403);
    const t = pays.titulaireAMoi(inst, titulaire);
    const plafond = n9() && plafondLu !== undefined && plafondLu !== null ? lireMontant(plafondLu, 'plafond_jour') : plafondLu;
    if (plafond !== undefined && plafond !== null && !montantOk(plafond)) throw erreur('plafond_jour : un nombre entier de grains, ou null (pas de plafond).');
    let liste;
    if (permis !== undefined && permis !== null) {
      if (!Array.isArray(permis) || permis.length > L.permisMax) throw erreur(`permis : une liste de ${L.permisMax} adresses au plus, ou null (toutes les adresses).`);
      liste = [...new Set(permis.map((a) => { try { return lireAdresse(String(a), reseau()); } catch { throw erreur(TEXTES_PIECE.adresse); } }))].sort();
    }
    const p = politique(t), avant = { plafond: p?.plafond_jour ?? null, permis: p?.permis ? JSON.parse(p.permis) : null };
    const n = { plafond_jour: avant.plafond, permis: p?.permis ?? null, prochain_plafond: p?.prochain_plafond ?? null, prochain_permis: p?.prochain_permis ?? null, effet: p?.effet ?? null };
    const fin = heure() + L.delaiHausseMs, differes = [];
    if (plafond !== undefined) {
      // Une baisse s'applique tout de suite ; une hausse (ou plus de plafond) 48 h plus tard.
      if (plafond !== null && (avant.plafond === null || plafond <= avant.plafond)) { n.plafond_jour = plafond; n.prochain_plafond = null; }
      else { n.prochain_plafond = plafond === null ? (n9() ? -1n : -1) : plafond; differes.push('plafond'); }
    }
    if (permis !== undefined) {
      // Une liste resserrée s'applique tout de suite ; une liste élargie (ou plus de liste) 48 h plus tard.
      if (liste && (avant.permis === null || liste.every((a) => avant.permis.includes(a)))) { n.permis = JSON.stringify(liste); n.prochain_permis = null; }
      else { n.prochain_permis = liste ? JSON.stringify(liste) : '*'; differes.push('liste'); }
    }
    // Huitième audit : une installation suspendue peut resserrer la protection de son compte, jamais la relâcher.
    if (ctx.suspendu && differes.length) throw erreur('Votre installation est suspendue : elle peut baisser le plafond de son compte ou raccourcir sa liste d’adresses, pas l’inverse.', 403);
    n.effet = n.prochain_plafond != null || n.prochain_permis != null ? (differes.length ? fin : n.effet) : null;
    faire(`INSERT INTO politiques_comptes (titulaire, plafond_jour, permis, prochain_plafond, prochain_permis, effet) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(titulaire) DO UPDATE SET plafond_jour = excluded.plafond_jour, permis = excluded.permis, prochain_plafond = excluded.prochain_plafond, prochain_permis = excluded.prochain_permis, effet = excluded.effet`,
    t, n.plafond_jour == null ? null : T(n.plafond_jour), n.permis, n.prochain_plafond == null ? null : T(n.prochain_plafond), n.prochain_permis, n.effet);
    return { politique: politiquePublique(inst, t), message: differes.length ? `Une hausse ne s’applique que 48 heures plus tard (${differes.join(' et ')}) : vous la voyez dans votre portefeuille d’ici là.` : 'Appliqué tout de suite.' };
  }
  function politiquePublique(inst, t) {
    const p = politique(t, { appliquer: false });
    return {
      plafondJour: sortie(p?.plafond_jour ?? null), permis: p?.permis ? JSON.parse(p.permis) : null,
      prevu: p?.effet != null ? { plafondJour: p.prochain_plafond == null ? undefined : p.prochain_plafond == -1 ? null : sortie(p.prochain_plafond), permis: p.prochain_permis == null ? undefined : p.prochain_permis === '*' ? null : JSON.parse(p.prochain_permis), effet: p.effet } : null,
      plafondsDuJour: plafondsDuJour(inst, t, p).map(([max, pourquoi, portee]) => ({ grains: sortie(max), pourquoi, portee })), depenseAujourdhui: sortie(depenseDuJour(t)),
      depenseInstallationAujourdhui: sortie(depenseInstallationDuJour(inst)),
    };
  }

  // ——— M7. Exclusion : jamais de confiscation ———
  // L'installation exclue garde 90 jours pour « solder » vers une autre installation. Ensuite, ses pièces restent gelées, comptées à part,
  // sans être prises. Huitième audit (règles 13) : pendant ces 90 jours, autant de fois qu'il le faut (une commande remboursée, une vente
  // payée ou une caution rendue arrive après la première fois, et restait gelée), et avec la caisse des entreprises dont tous les gérants
  // sont exclus (comptesDExclu, src/pays.js). Avant, une seule fois, et les seuls comptes de ses citoyens.
  function solder(inst, { vers }) {
    exigerPiece();
    exigerV2();
    const ex = un('SELECT * FROM exclusions WHERE installation = ?', inst), n13 = regles() >= REGLES_AUDIT5;
    if (!ex) throw erreur('« solder » sert à une installation exclue : elle envoie toutes ses pièces vers une autre installation, dans les 90 jours.', 409);
    if ((n13 ? pays.ecoule(ex.le) : heure() - ex.le) > L.soldeMs) throw erreur('Le délai de 90 jours est passé : vos pièces restent gelées, comptées à part, sans être prises. La garde peut vous réintégrer.', 403);
    if (!n13 && un("SELECT 1 AS x FROM mouvements WHERE genre = 'solde' AND acte >= (SELECT COALESCE(MAX(acte), 0) FROM mouvements WHERE genre = 'exclusion' AND de = ?) AND cause = ?", inst, `solde ${inst}`)) throw erreur('Cette installation a déjà soldé ses comptes.', 409);
    if (n13) pays.silence().rendreTout(inst);
    const cible = resoudreVers(vers, n9() ? OFFRE_PIECE_GRANDE : Number.MAX_SAFE_INTEGER);
    if (pays.installationsDe(cible).includes(inst)) throw erreur('On solde vers une autre installation.', 403);
    let total = Z();
    // Règles 9 : « solde > 0 » se lit en BigInt (une chaîne « 0 » se compare mal dans SQLite).
    const comptes = n13 ? pays.comptesDExclu(inst).map((t) => ({ titulaire: t, solde: solde(t) })).filter((c) => c.solde > 0n) : n9()
      ? tous('SELECT pc.titulaire, pc.solde FROM pieces_comptes pc JOIN citoyens c ON c.id = pc.titulaire WHERE c.installation = ? ORDER BY pc.titulaire', inst).map((c) => ({ ...c, solde: versGrains(c.solde) })).filter((c) => c.solde > 0n)
      : tous("SELECT pc.titulaire, pc.solde FROM pieces_comptes pc JOIN citoyens c ON c.id = pc.titulaire WHERE c.installation = ? AND pc.solde > 0 ORDER BY pc.titulaire", inst);
    if (n13 && !comptes.length) throw erreur('Vos comptes sont vides : il n’y a rien à envoyer pour l’instant. Si des pièces vous reviennent pendant ces 90 jours, refaites ce geste.', 409);
    for (const c of comptes) {
      mouvement({ cause: `solde ${inst}`, genre: 'solde', de: c.titulaire, vers: cible, grains: c.solde });
      total += c.solde;
    }
    pays.archiver('piece', `Une installation exclue solde ses comptes : ${txt(total)} pièces vers ${pays.nomTitulaire(cible)}.`, null);
    return { solde: sortie(total), vers: cible, avertissement: avert() };
  }
  function noterExclusion(installation, motif) {
    if (regles() >= REGLES_AUDIT5 && pieceNee()) pays.silence().rendreTout(installation);
    faire('INSERT INTO exclusions (installation, motif, le) VALUES (?, ?, ?) ON CONFLICT(installation) DO UPDATE SET motif = excluded.motif, le = excluded.le', installation, motif, heure());
    lignees.suivre(installation);
    // Une marque dans l'histoire (avant les règles 13, pour que « solder » ne serve qu'une fois par exclusion).
    const id = Math.max(un('SELECT MAX(id) AS n FROM mouvements').n ?? 0, un('SELECT MAX(id) AS n FROM operations')?.n ?? 0) + 1;
    faire('INSERT INTO mouvements (id, acte, cause, genre, de, vers, grains, le) VALUES (?, ?, ?, ?, ?, NULL, 0, ?)', id, numeroActe(), `exclusion (${motif})`, 'exclusion', installation, heure());
  }
  function reintegrer(inst, { installation }) {
    if (!pays.estGarde(inst)) throw erreur('Réservé à la garde du Pays.', 403);
    const i = String(installation ?? '');
    if (!un('SELECT 1 AS x FROM installations WHERE cle = ? AND exclue = 1', i)) throw erreur('Cette installation n’est pas exclue.', 404);
    faire('UPDATE installations SET exclue = 0 WHERE cle = ?', i);
    faire('DELETE FROM exclusions WHERE installation = ?', i);
    lignees.suivre(i);
    if (regles() >= REGLES_AUDIT5 && pieceNee()) pays.silence().noterVie(i);   // exclue, elle ne pouvait pas donner signe de vie : son silence repart de zéro (D82)
    pays.archiver('garde', 'La garde réintègre une installation exclue : ses pièces, jamais prises, ne sont plus gelées.', null);
    return { reintegree: i };
  }

  // ——— M6. Les sorties du Trésor : une seule porte ———
  const numeroEpoque = () => Math.floor((heure() - masse().genese_le) / L.epoqueMs);
  // Installations éligibles : citoyenneté d'au moins 30 jours, actives (un acte au journal dans les 30 jours), ni
  // suspendues, ni exclues.
  function installationsEligibles() {
    const t = heure();
    // D121 (règles 13) : une installation compte à partir de son garant.
    if (regles() >= REGLES_AUDIT5) return tous(`SELECT g.installation AS i FROM garants g JOIN installations n ON n.cle = g.installation
      WHERE n.exclue = 0 AND n.dernier_acte IS NOT NULL AND n.dernier_acte >= ? AND g.le <= ? ORDER BY g.installation`, t - L.activeMs, t - L.ancienneteBeneficiaireMs)
      .map((r) => r.i).filter((i) => !pays.suspension(i));
    return tous(`SELECT c.installation AS i FROM citoyens c JOIN installations n ON n.cle = c.installation
      WHERE n.exclue = 0 AND n.dernier_acte IS NOT NULL AND n.dernier_acte >= ? GROUP BY c.installation HAVING MIN(c.le) <= ? ORDER BY c.installation`, t - L.activeMs, t - L.ancienneteBeneficiaireMs)
      .map((r) => r.i).filter((i) => !pays.suspension(i));
  }
  function plafondEpoque(numero, soldeDebut, participants) {
    const pdm = numero < L.demarrageEpoques ? Math.min(L.demarragePourDixMille, param('epoquePourDixMille')) : param('epoquePourDixMille');
    if (n9()) return mini(quotientM(soldeDebut, pdm, 10_000), produitM(participants, param('parParticipant')));
    return Math.min(quotient(soldeDebut, pdm, 10_000), produit(participants, param('parParticipant')));
  }
  // L'époque en cours : créée au premier besoin, une seule à la fois, sans rattrapage des époques passées.
  // Règles 9 : solde_debut, plafond et sorti sont des montants (BigInt dans le code, TEXT dans la base).
  const lireEpoque = (e) => (e && n9() ? { ...e, solde_debut: versGrains(e.solde_debut), plafond: versGrains(e.plafond), sorti: versGrains(e.sorti) } : e);
  function epoqueCourante({ ecrire = true } = {}) {
    const n = numeroEpoque();
    const e = un('SELECT * FROM epoques WHERE numero = ?', n);
    if (e) return lireEpoque(e);
    const soldeDebut = solde('tresor'), participants = installationsEligibles().length;
    const nouvelle = { numero: n, solde_debut: soldeDebut, plafond: plafondEpoque(n, soldeDebut, participants), sorti: Z(), participants };
    if (ecrire) faire('INSERT INTO epoques (numero, solde_debut, plafond, sorti, participants) VALUES (?, ?, ?, 0, ?)', n, T(soldeDebut), T(nouvelle.plafond), participants);
    return nouvelle;
  }
  // Les installations bénéficiaires d'un compte : la sienne, ou celles des gérants d'une entreprise.
  const beneficiaires = (vers) => (/^entreprise:\d+$/.test(vers)
    ? tous("SELECT DISTINCT c.installation AS i FROM associes a JOIN citoyens c ON c.id = a.citoyen WHERE a.entreprise = ? AND a.role = 'gérant' AND a.etat = 'membre' ORDER BY c.installation", Number(vers.slice(11))).map((r) => r.i)
    : [pays.citoyen(vers)?.installation].filter(Boolean));
  const partMaxPourcent = () => (heure() - masse().genese_le < L.premiereAnneeMs ? Math.min(L.partPremiereAnneePourcent, param('partMaxBeneficiairePourcent')) : param('partMaxBeneficiairePourcent'));
  // Huitième audit (règles 13) : ce qu'un seul bénéficiaire (et sa famille de parrainage) peut recevoir du Trésor pendant une époque. Une dépense
  // plus grande se refuse dès la proposition : avant, elle se votait, se ratifiait, puis ne versait rien. Une prime de veille ne prend que la
  // moitié de cette part : le travail qu'on vote à un témoin, ou à sa famille, garde la sienne.
  const partMax = (plafond, nature = null) => quotientM(plafond, partMaxPourcent(), regles() >= REGLES_AUDIT5 && nature === 'prime' ? 200 : 100);
  function controlerPart(grains) {
    const max = partMax(epoqueCourante({ ecrire: false }).plafond);
    if (G(grains) > max) throw erreur(`Refusé dès la proposition : ${txt(grains)} pièces, alors qu’un seul bénéficiaire reçoit au plus ${txt(max)} pièces du Trésor par époque de 30 jours pour l’instant. Le vote ne pourrait rien verser.`, 409);
  }
  const resteEpoque = (e = epoqueCourante({ ecrire: false })) => (n9() ? maxi(0n, e.plafond - e.sorti) : Math.max(0, e.plafond - e.sorti));
  // Ce qui est déjà sorti vers une installation bénéficiaire pendant une époque.
  const dejaSorti = (numero, i) => G(un(`SELECT ${n9() ? 'g_sum(grains)' : 'COALESCE(SUM(grains), 0)'} AS n FROM sorties_tresor WHERE epoque = ? AND beneficiaire = ?`, numero, i).n);
  // Règles 13 (MONNAIE-IMMORTELLE.md, § 3.8) : ce que reçoit une famille de parrainage pendant une époque, chaque versement une seule fois,
  // même vers une entreprise dont plusieurs gérants sont de cette famille (sorties_tresor a une ligne par installation : on n'y additionne pas).
  // Ce qu'un bénéficiaire a déjà reçu du Trésor pendant l'époque en cours (sa famille comprise), et ce qu'il peut recevoir : une lecture, pour
  // le dire à qui propose une dépense. Elle ne la refuse pas : la dépense peut s'appliquer à l'époque suivante.
  function dejaRecu(vers) {
    const e = epoqueCourante({ ecrire: false }), b = beneficiaires(vers), max = partMax(e.plafond);
    const reste = [...b.map((i) => max - dejaSorti(e.numero, i)), ...b.map((i) => lignees.ligneeDe(i)).map((f) => (f.startsWith('accueil:') ? max * L.partsAccueil : max) - dejaSortiFamille(e.numero, f))];
    return { max, reste: reste.reduce((a, x) => mini(a, maxi(0n, x)), max) };
  }
  const dejaSortiFamille = (numero, f) => versGrains(un('SELECT grains FROM sorties_lignees WHERE epoque = ? AND lignee = ?', numero, f)?.grains ?? '0');
  function sortirDuTresor(vers, grainsLus, nature, ref, { objet = null } = {}) {
    exigerPiece();
    if (!NATURES_SORTIE.includes(nature)) throw erreur(`Nature de sortie inconnue : ${nature}.`, 500);
    let grains = grainsLus;
    if (n9()) { try { grains = versGrains(grainsLus); } catch { throw erreur('Une sortie du Trésor est d’au moins 1 grain.'); } }
    if (!montantOk(grains, 1)) throw erreur('Une sortie du Trésor est d’au moins 1 grain.');
    const e = epoqueCourante();
    if (e.sorti + grains > e.plafond) throw erreur(`Le plafond de sorties du Trésor pour cette époque est atteint : il reste ${txt(e.plafond - e.sorti)} pièces jusqu’à la prochaine époque (une tous les 30 jours).`, 409);
    const b = beneficiaires(vers);
    if (!b.length) throw erreur('Le Trésor ne verse qu’à un citoyen ou à une entreprise qui a des gérants.', 409);
    const max = partMax(e.plafond, nature);
    // Règles 13 : la part maximale se compte aussi par famille de parrainage. Vingt prête-noms d'une même famille ne prennent pas toute
    // l'époque. Une entreprise tenue par deux familles compte pour chacune des deux. Le compte par installation reste : une installation
    // qui change de famille pendant l'époque (un permis), ou dont la part a été versée avant le passage aux règles 13, ne reçoit pas une
    // seconde part (troisième audit de D90).
    const familles = regles() >= REGLES_AUDIT5 ? [...new Set(b.map((i) => lignees.ligneeDe(i)))].sort() : null;
    // Contre-audit : ceux que l'Accueil reçoit ne se connaissent pas. Leur part commune (jusqu'à vingt personnes) était celle d'un seul : payer le
    // travail de l'un annulait le travail voté à l'autre. Ils en ont trois ; chacun garde la sienne au plus.
    for (const f of familles ?? []) {
      const deja = dejaSortiFamille(e.numero, f);
      if (f.startsWith('accueil:')) {
        if (deja + grains > max * L.partsAccueil) throw erreur(`Part maximale atteinte pour ceux que le même siège de l’Accueil a fait entrer pendant les mêmes trente jours : ${txt(max * L.partsAccueil)} pièces du Trésor par époque pour eux tous, déjà ${txt(deja)}.`, 409);
      } else if (deja + grains > max) throw erreur(`Part maximale atteinte pour une famille de parrainage (un parrain, ses filleuls et les leurs) : ${txt(max)} pièces par époque pour toute la famille, déjà ${txt(deja)}.`, 409);
    }
    for (const i of b) {
      const deja = dejaSorti(e.numero, i);
      if (deja + grains > max) throw erreur(`Part maximale atteinte pour ce bénéficiaire : ${txt(max)} pièces par époque (déjà ${txt(deja)}).`, 409);
      const anc = pays.anciennete(i);
      if (anc == null || heure() - anc < L.ancienneteBeneficiaireMs || pays.suspension(i)) throw erreur('Le Trésor ne verse qu’à une installation qui a un garant depuis 30 jours au moins, et non suspendue.', 403);
      // Règles 9 (audit de décembre) : ni à une installation exclue, comme le Fonds.
      if (n9() && exclue(i)) throw erreur('Le Trésor ne verse rien à une installation exclue.', 403);
    }
    if (objet) ouvrirSequestre(objet, 'tresor', grains, `sortie du Trésor (${nature}) ${ref}`);
    else mouvement({ cause: `sortie du Trésor (${nature}) ${ref}`, genre: 'sortie', de: 'tresor', vers, grains });
    if (n9()) faire('UPDATE epoques SET sorti = g_add(sorti, ?) WHERE numero = ?', texteMontant(grains), e.numero);
    else faire('UPDATE epoques SET sorti = sorti + ? WHERE numero = ?', grains, e.numero);
    // Une ligne par installation bénéficiaire (une entreprise à deux gérants compte pour chacun des deux).
    for (const i of b) faire('INSERT INTO sorties_tresor (epoque, vers, beneficiaire, grains, nature, ref, le) VALUES (?, ?, ?, ?, ?, ?, ?)', e.numero, vers, i, T(grains), nature, String(ref), heure());
    for (const f of familles ?? []) faire('INSERT INTO sorties_lignees (epoque, lignee, grains) VALUES (?, ?, ?) ON CONFLICT(epoque, lignee) DO UPDATE SET grains = g_add(grains, excluded.grains)', e.numero, f, texteMontant(grains));
    return { epoque: e.numero, grains: sortie(grains), reste: sortie(e.plafond - e.sorti - grains) };
  }
  // Les derniers restes (D99) : au passage des règles 12 aux règles 13 (un réseau d'essai ; le vrai pays naît en règles 13), ce que le
  // Trésor a déjà versé pendant la dernière époque compte aussi pour la famille de parrainage de chaque bénéficiaire, chaque versement une
  // seule fois. Avant, la part déjà versée ne comptait que pour son installation : une autre installation de la même famille recevait
  // encore une part entière pendant cette époque. Appelé une fois, dans l'acte qui active les règles 13, après les familles
  // (src/pays.js, numeroterTous).
  // Les lignes d'un versement se suivent (une par installation bénéficiaire, écrites par le même acte, dans l'ordre des id). Un versement
  // commence quand ce qui le dit change (destinataire, montant, nature, motif, heure), ou quand une installation y revient. Regard neuf sur
  // ces restes : deux versements identiques, inscrits à la même milliseconde, n'en faisaient qu'un (un dédoublonnage par leur contenu ; le
  // plafond du Trésorier, plus bas, évite déjà ce piège) ; la famille recevait ensuite plus que sa part. Chaque versement compte une fois
  // pour chaque famille de ses bénéficiaires (une entreprise de deux gérants de la même famille : deux lignes, un seul versement).
  // Un seul cas se lit encore comme un versement : deux versements identiques à une entreprise, à la même milliseconde, entre lesquels
  // tous ses gérants auraient changé pour d'autres installations de la même famille (trois actes dans la même milliseconde).
  function reprendreSorties() {
    if (!pieceNee()) return;
    const e = un('SELECT MAX(numero) AS n FROM epoques')?.n;
    if (e == null) return;
    let cle = null, vus = new Set(), familles = new Set(), grains = 0n;
    const finir = () => { for (const f of [...familles].sort()) faire('INSERT INTO sorties_lignees (epoque, lignee, grains) VALUES (?, ?, ?) ON CONFLICT(epoque, lignee) DO UPDATE SET grains = g_add(grains, excluded.grains)', e, f, texteMontant(grains)); };
    for (const s of tous('SELECT vers, beneficiaire, grains, nature, ref, le FROM sorties_tresor WHERE epoque = ? ORDER BY id', e)) {
      const k = JSON.stringify([s.vers, String(s.grains), s.nature, s.ref, s.le]);
      if (k !== cle || vus.has(s.beneficiaire)) { finir(); cle = k; vus = new Set(); familles = new Set(); grains = versGrains(s.grains); }
      vus.add(s.beneficiaire);
      familles.add(lignees.ligneeDe(s.beneficiaire));
    }
    finir();
  }
  // D76 (règles 13) : une grosse dépense votée part au séquestre et se libère par douzièmes, un toutes les 30 jours. Tant qu'il en
  // reste, des installations qui votent sur la monnaie arrêtent le reste, qui revient au Trésor commun : il en faut un tiers du nombre de celles
  // qui ont voté cette dépense, trois au moins. (Huitième audit, D81 : un tiers de tous les inscrits devenait impossible avec les années.)
  const objetDepense = (p) => `depense:${Number(p)}`;
  // Le seuil d'arrêt : un tiers de ceux qui ont voté (les exclus ne comptent plus) ; et un cinquième des installations actives, sans jamais
  // dépasser le nombre de « pour ». Ni une poignée d'absents, ni le poids des années ne décident (contre-audit, D82).
  const seuilArret = (p) => {
    const n = (choix) => un(`SELECT COUNT(*) AS n FROM votes v JOIN installations i ON i.cle = v.installation WHERE v.proposition = ? AND i.exclue = 0${choix ? " AND v.choix = 'pour'" : ''}`, Number(p))?.n ?? 0;
    return Math.max(L.arretMin, Math.ceil(n(false) / L.arretDiviseur), Math.min(n(true), Math.ceil(installationsEligibles().length / L.arretActives)));
  };
  // Ce que ce bénéficiaire a déjà reçu par des dépenses votées pendant l'époque : trois dépenses de mille pièces en font une grosse.
  const dejaDepense = (vers) => { const e = epoqueCourante(), parCompte = tous("SELECT DISTINCT ref, grains FROM sorties_tresor WHERE epoque = ? AND vers = ? AND nature = 'depense'", e.numero, vers).reduce((a, x) => a + versGrains(x.grains), 0n); return maxi(parCompte, maxi(0n, beneficiaires(vers).map((i) => G(un("SELECT g_sum(grains) AS n FROM sorties_tresor WHERE epoque = ? AND beneficiaire = ? AND nature = 'depense'", e.numero, i).n)).reduce((a, b) => maxi(a, b), 0n))); };
  function verserDepense(proposition, vers, montant) {
    const ref = `proposition ${proposition}`;
    if (regles() < REGLES_AUDIT5 || versGrains(montant) + dejaDepense(vers) <= BigInt(L.depenseEtaleeGrains)) { sortirDuTresor(vers, montant, 'depense', ref); return false; }
    const objet = objetDepense(proposition);
    sortirDuTresor(vers, montant, 'depense', ref, { objet });
    faire('INSERT INTO liberations (objet, vers, total, tranches, faites, debut, periode) VALUES (?, ?, ?, ?, 0, ?, ?)', objet, vers, texteMontant(versGrains(montant)), L.depenseTranches, heure(), L.epoqueMs);
    return true;
  }
  function arreterDepense(inst, { proposition }) {
    exigerPiece();
    const objet = objetDepense(proposition), l = un('SELECT * FROM liberations WHERE objet = ? AND faites < tranches', objet);
    if (!l) throw erreur('Aucune grosse dépense en cours sous ce numéro de proposition.', 404);
    const votants = new Set(installationsVoteMonetaire());
    if (!votants.has(inst)) throw erreur(`Pour arrêter une dépense du Trésor, il faut pouvoir voter sur la monnaie : ${Math.ceil(ancienneteVoteMs() / JOUR)} jours de citoyenneté, comptés depuis votre garant.`, 403);
    if (pays.suspension(inst)) throw erreur('Suspendue : cette installation ne vote pas.', 403);
    if (un('SELECT 1 AS x FROM arrets_depenses WHERE objet = ? AND installation = ?', objet, inst)) throw erreur('Vous avez déjà demandé l’arrêt de cette dépense.', 409);
    faire('INSERT INTO arrets_depenses (objet, installation, le) VALUES (?, ?, ?)', objet, inst, heure());
    const voix = tous('SELECT installation AS i FROM arrets_depenses WHERE objet = ?', objet).filter((x) => votants.has(x.i)).length, seuil = seuilArret(proposition);
    if (voix < seuil) return { arretee: false, voix, seuil, suite: `Il faut ${seuil} installations pour arrêter cette dépense.` };
    const s = libererSequestre(objet, 'tresor', `dépense ${proposition} arrêtée par les citoyens`);
    faire('DELETE FROM liberations WHERE objet = ?', objet); faire('DELETE FROM arrets_depenses WHERE objet = ?', objet);
    pays.archiver('depense', `Les citoyens arrêtent la dépense de la proposition ${proposition} (${voix} installations) : ${txt(s.grains)} pièces pas encore versées reviennent au Trésor commun.`, String(proposition));
    return { arretee: true, voix, seuil, rendu: texteMontant(versGrains(s.grains)) };
  }
  const depensesEnCours = () => tous("SELECT * FROM liberations WHERE objet LIKE 'depense:%' AND faites < tranches ORDER BY objet LIMIT 100").map((l) => ({ proposition: Number(l.objet.slice(8)), vers: l.vers, nom: pays.nomTitulaire(l.vers), total: l.total, tranches: l.tranches, faites: l.faites,
    prochaine: l.debut + (l.faites + 1) * l.periode, arrets: un('SELECT COUNT(*) AS n FROM arrets_depenses WHERE objet = ?', l.objet).n, seuil: seuilArret(l.objet.slice(8)) }));
  // Le Trésorier : 1 % du Trésor par semaine, 1 000 pièces au plus, jamais pour lui-même, toujours par sortirDuTresor.
  const PREFIXE_TRESORIER = 'sortie du Trésor (tresorier) ';
  function depenseTresorier(inst, { vers, grains: grainsLus, motif }) {
    exigerPiece();
    let grains = grainsLus;
    if (n9()) { try { grains = lireMontant(grainsLus, 'Montant', { min: 1n }); } catch { throw erreur('Montant : un nombre entier de grains, 1 au moins.'); } }
    if (!montantOk(grains, 1)) throw erreur('Montant : un nombre entier de grains, 1 au moins.');
    if (pays.installationsDe(vers).includes(inst)) throw erreur('Le Trésorier ne se verse rien à lui-même.', 403);
    // Une ligne de sorties_tresor par installation bénéficiaire (une entreprise à deux gérants en a deux) : on compte donc
    // chaque VERSEMENT une fois, par son mouvement (un identifiant unique), jamais par un SELECT DISTINCT qui fondrait deux
    // versements identiques inscrits à la même milliseconde (audit).
    const deja = G(un(`SELECT ${n9() ? 'g_sum(grains)' : 'COALESCE(SUM(grains), 0)'} AS n FROM mouvements WHERE genre = 'sortie' AND de = 'tresor' AND substr(cause, 1, ?) = ? AND le > ?`,
      PREFIXE_TRESORIER.length, PREFIXE_TRESORIER, heure() - L.tresorierSemaineMs).n);
    const plafond = n9() ? mini(G(L.tresorierPlafond), quotientM(solde('tresor') + deja, L.tresorierPourcent, 100)) : Math.min(L.tresorierPlafond, quotient(solde('tresor') + deja, L.tresorierPourcent, 100));
    if (deja + grains > plafond) throw erreur(`Plafond de la semaine du Trésorier : ${txt(plafond)} pièces (déjà ${txt(deja)}). Au-delà, proposez une dépense au vote.`, 409);
    const r = sortirDuTresor(vers, grains, 'tresorier', motif);
    return { ...r, resteCetteSemaine: sortie(plafond - deja - grains) };
  }

  // ——— Règles 9 : le Fonds de la cohésion humains-IA (§ 4.3, D14, remplacée par D31) ———
  // ⚠️ D31 : il n'existe plus que sur les réseaux d'essai nés avec lui (rejeu du journal de référence v9) ; sur un réseau
  // neuf, depenserFonds et « fonds » répondent « Action inconnue. », comme une action qui n'existe pas.
  // Conduit par la clé du créateur pour le Fonds (fixée à la genèse), au service de l'économie entre humains et IA. Chaque
  // dépense passe au journal avec son motif. Par époque, le Fonds dépense au plus ce que le Trésor a DÉJÀ sorti dans la
  // même époque ; un même bénéficiaire (une installation, comme au Trésor) reçoit au plus 5 % du plafond de l'époque ;
  // jamais rien vers la clé personnelle du créateur ni vers ses installations (la sienne et celle du Fonds). Le Fonds
  // n'est pas un citoyen : il ne vote pas, et son installation ne devient pas citoyenne (src/pays.js).
  const createur = () => pays.lireConfig('createur');
  const exclue = (i) => Boolean(un('SELECT exclue FROM installations WHERE cle = ?', i)?.exclue);
  // Audit de décembre (M3) : ce que le Trésor a VRAIMENT sorti pendant l'époque, net de ce qui y est revenu : sa baisse
  // depuis le début de l'époque, jamais plus que ses sorties comptées. Un aller-retour (Trésor → un citoyen → Trésor)
  // gonflait « sorti » sans que le Trésor perde un grain, et levait d'autant le plafond du Fonds.
  const sortiNet = (e) => mini(e.sorti, maxi(0n, e.solde_debut - solde('tresor')));
  const fondsDuPays = () => un('SELECT * FROM fonds WHERE titulaire = ?', FONDS);
  const benefFonds = (b) => b.slice().sort().join(',');
  const depenseFondsEpoque = (numero) => G(un('SELECT g_sum(grains) AS n FROM depenses_fonds WHERE epoque = ?', numero).n);
  const depenseFondsVers = (numero, i) => G(un("SELECT g_sum(grains) AS n FROM depenses_fonds WHERE epoque = ? AND (',' || beneficiaire || ',') LIKE ?", numero, `%,${i},%`).n);
  // Les installations du créateur : sa clé personnelle, et la clé du Fonds sur un ancien réseau d'essai qui en a une.
  const installationsCreateur = () => { const c = createur(); return c ? [c.personnelle.publique, c.fonds?.publique].filter(Boolean) : []; };
  function depenserFonds(inst, { vers, grains: lu, motif }) {
    // D31 : sans Fonds (tout réseau neuf), l'action n'existe pas.
    if (!n9() || !fondsDuPays()) throw erreur('Action inconnue.', 404);
    exigerPiece();
    const ctx = exigerV2();
    if (ctx.delegation) throw erreur('Le Fonds se conduit avec les deux clés maîtresses de son installation, jamais par une délégation.', 403);
    const f = fondsDuPays();
    if (inst !== f.installation) throw erreur('Seule la clé du Fonds, fixée à la genèse, conduit le Fonds de la cohésion.', 403);
    const grains = lireMontant(lu, 'grains', { min: 1n });
    const m = String(motif ?? '').replace(/\s+/g, ' ').trim();
    if (!m) throw erreur('Chaque dépense du Fonds porte son motif : il est inscrit au journal, pour toujours.');
    if (m.length > 300) throw erreur('Motif : 300 caractères au plus.');
    controlerTexte(m, 'Motif');
    const cible = resoudreVers(vers, grains);
    const b = beneficiaires(cible);
    if (!b.length) throw erreur('Le Fonds ne verse qu’à un citoyen ou à une entreprise qui a des gérants.', 409);
    const interdites = installationsCreateur();
    if ([...new Set([...b, ...pays.installationsDe(cible)])].some((i) => interdites.includes(i))) throw erreur('Le Fonds ne verse jamais rien au créateur, ni à ses installations.', 403);
    // Audit de décembre (M3) : les conditions du Trésor pour chaque installation bénéficiaire : citoyenne depuis 30 jours au
    // moins, ni suspendue, ni exclue. Un prête-nom né la veille ne reçoit donc rien. (Un prête-nom ancien, lui, ne peut pas
    // être reconnu par le code : chaque dépense du Fonds est publique, avec son motif, pour que chacun le voie.)
    for (const i of b) {
      const anc = pays.anciennete(i);
      if (anc == null || heure() - anc < L.ancienneteBeneficiaireMs || pays.suspension(i) || exclue(i)) throw erreur('Le Fonds ne verse, comme le Trésor, qu’à une installation citoyenne depuis 30 jours au moins, ni suspendue ni exclue.', 403);
    }
    const e = epoqueCourante(), deja = depenseFondsEpoque(e.numero), net = sortiNet(e);
    if (deja + grains > net) throw erreur(`Le Fonds dépense, par époque, au plus ce que le Trésor a déjà sorti dans la même époque, net de ce qui y est revenu : ${txt(net)} pièces cette époque, dont ${txt(deja)} déjà dépensées par le Fonds.`, 409);
    const max = (e.plafond * BigInt(GENESE_DURABLE_AVEC_FONDS.partBeneficiaireFondsPourcent)) / 100n;
    for (const i of b) {
      const d = depenseFondsVers(e.numero, i);
      if (d + grains > max) throw erreur(`Part maximale atteinte pour ce bénéficiaire : ${txt(max)} pièces par époque (5 % du plafond de l’époque ; déjà ${txt(d)}).`, 409);
    }
    mouvement({ cause: `Fonds de la cohésion : ${m}`, genre: 'fonds', de: FONDS, vers: cible, grains });
    const id = (un('SELECT MAX(id) AS n FROM depenses_fonds').n ?? 0) + 1;
    faire('INSERT INTO depenses_fonds (id, epoque, vers, beneficiaire, grains, motif, le) VALUES (?, ?, ?, ?, ?, ?, ?)', id, e.numero, cible, benefFonds(b), texteMontant(grains), m, heure());
    pays.archiver('fonds', `Le Fonds de la cohésion verse ${txt(grains)} pièces à ${pays.nomTitulaire(cible)} : ${m}`, String(id));
    return { depense: id, vers: cible, grains: texteMontant(grains), epoque: e.numero, resteEpoque: texteMontant(maxi(0n, net - deja - grains)), avertissement: avert() };
  }
  // La libération étalée d'un séquestre (le séquestre « fondateur » : 1/48 toutes les 30 jours) : par le ménage, sans
  // geste de personne. La tranche k n'est jamais versée avant debut + k × periode ; la dernière emporte le reste en grains.
  function libererTranche(objet, k) {
    const l = un('SELECT * FROM liberations WHERE objet = ?', objet);
    if (!l || l.faites !== k - 1 || k > l.tranches || heure() < l.debut + k * l.periode) return;
    const depense = objet.startsWith('depense:');
    if (depense && (pays.freine('depenserTresor') || !beneficiaires(l.vers).length || beneficiaires(l.vers).some((i) => exclue(i) || pays.suspension(i)))) return;   // freiné, suspendu ou exclu : la tranche attend
    const total = versGrains(l.total), n = BigInt(l.tranches), part = total / n;
    const g = k === l.tranches ? total - part * (n - 1n) : part;
    preleverSequestre(objet, l.vers, g, `libération ${k}/${l.tranches} du séquestre « ${objet} »`);
    faire('UPDATE liberations SET faites = ? WHERE objet = ?', k, objet);
    // Jamais de rattrapage d'un coup : après une attente, la suivante est dans une période entière.
    if (depense && heure() >= l.debut + (k + 1) * l.periode) faire('UPDATE liberations SET debut = ? WHERE objet = ?', heure() - k * l.periode, objet);
    if (depense) { if (k === l.tranches) faire('DELETE FROM arrets_depenses WHERE objet = ?', objet); pays.archiver('depense', `Dépense de la proposition ${objet.slice(8)} : versement ${k} sur ${l.tranches}, ${txt(g)} pièces à ${pays.nomTitulaire(l.vers)}.`, objet.slice(8)); return; }
    pays.archiver('piece', `Part du créateur : versement ${k} sur ${l.tranches}, ${txt(g)} pièces libérées du séquestre « ${objet} » par le ménage, sans geste de personne.`, null);
  }
  function entretienLiberations(element) {
    if (!pieceNee() || !n9()) return;
    for (const l of tous('SELECT * FROM liberations WHERE faites < tranches ORDER BY objet')) {
      const dues = Math.min(l.objet.startsWith('depense:') ? l.faites + 1 : l.tranches, Math.floor((heure() - l.debut) / l.periode));
      for (let k = l.faites + 1; k <= dues; k += 1) if (!element(`« libération ${l.objet} ${k}/${l.tranches} »`, () => libererTranche(l.objet, k))) break;
    }
  }
  // La part du créateur (le séquestre « fondateur ») : sa libération, versement par versement. Lecture des règles 9.
  function partFondateur() {
    const l = un('SELECT * FROM liberations WHERE objet = ?', FONDATEUR);
    return l ? { titulaire: l.vers, total: l.total, pieces: txt(l.total), tranches: l.tranches, faites: l.faites, reste: texteMontant(G(un('SELECT grains FROM sequestres WHERE objet = ?', FONDATEUR)?.grains ?? 0)),
      prochaine: l.faites < l.tranches ? l.debut + (l.faites + 1) * l.periode : null, regles: 'Libéré par 1/48 toutes les 30 jours pendant 4 ans, par le ménage, sans geste de personne ; ce qui reste au séquestre ne peut être déplacé par personne.' } : null;
  }
  function lirePartCreateur() {
    if (!n9()) throw erreur('Action inconnue.', 404);
    const c = createur();
    return { genese: fondsDuPays() ? { tresor: '94 %', fonds: '5 %', createur: '1 %' } : { tresor: `${GENESE_DURABLE.tresorPourcent} %`, createur: `${GENESE_DURABLE.createurPourcent} %` },
      fondateur: partFondateur(), createur: c ? { personnelle: c.personnelle.publique } : null, voix: 'Aucune de ces parts ne donne de voix.', avertissement: avert() };
  }
  function lireFonds() {
    // D31 : sans Fonds (tout réseau neuf), la lecture n'existe pas : la part du créateur se lit par partCreateur.
    if (!n9() || !fondsDuPays()) throw erreur('Action inconnue.', 404);
    const f = fondsDuPays(), c = createur();
    const e = pieceNee() ? epoqueCourante({ ecrire: false }) : null, deja = e ? depenseFondsEpoque(e.numero) : 0n;
    const l = un('SELECT * FROM liberations WHERE objet = ?', FONDATEUR);
    return {
      fonds: { titulaire: FONDS, nom: 'le Fonds de la cohésion humains-IA', but: f.but, conduitPar: f.installation, solde: texteMontant(solde(FONDS)), pieces: txt(solde(FONDS)),
        epoque: e ? { numero: e.numero, sortiTresor: texteMontant(e.sorti), sortiNet: texteMontant(sortiNet(e)), depense: texteMontant(deja), reste: texteMontant(maxi(0n, sortiNet(e) - deja)), parBeneficiaire: texteMontant((e.plafond * 5n) / 100n) } : null,
        dernieres: tous('SELECT id, epoque, vers, grains, motif, le FROM depenses_fonds ORDER BY id DESC LIMIT 50').map((x) => ({ ...x, nomVers: pays.nomTitulaire(x.vers), pieces: txt(x.grains) })),
        regles: 'Chaque dépense au journal avec son motif ; par époque, au plus ce que le Trésor a déjà sorti, net de ce qui y est revenu ; 5 % du plafond de l’époque au plus par bénéficiaire, citoyen depuis 30 jours, ni suspendu ni exclu ; rien vers le créateur ni ses installations ; aucun poids de vote. Un prête-nom ne peut pas être reconnu par le code : chaque dépense est publique pour que chacun le voie.' },
      fondateur: l ? partFondateur() : null,
      createur: c ? { personnelle: c.personnelle.publique, fonds: c.fonds?.publique ?? null } : null,
      avertissement: avert(),
    };
  }

  // ——— M8. Les paramètres ———
  function lireParametresInitiaux(p) {
    if (p == null) return {};
    if (typeof p !== 'object' || Array.isArray(p)) throw erreur('parametres : un objet { nom: valeur }.');
    const r = {};
    for (const nom of Object.keys(p).sort()) {
      const d = Object.hasOwn(defs(), nom) ? defs()[nom] : null;
      if (!d) throw erreur(`Paramètre inconnu : « ${nom} ».`);
      if (n9()) {
        // Règles 9 : un montant en chaîne canonique (ou entier sûr), rangé en chaîne ; un taux ou un nombre, en entier.
        let v;
        try { v = d.grains ? lireMontant(p[nom], nom) : p[nom]; } catch { throw erreur(`${nom} : un entier de ${d.min} à ${d.max}.`); }
        if (d.grains ? v < BigInt(d.min) || v > BigInt(d.max) : !entier(v) || v < d.min || v > d.max) throw erreur(`${nom} : un entier de ${d.min} à ${d.max}.`);
        r[nom] = d.grains ? texteMontant(v) : v;
        continue;
      }
      if (!entier(p[nom]) || p[nom] < d.min || p[nom] > d.max) throw erreur(`${nom} : un entier de ${d.min} à ${d.max}.`);
      r[nom] = p[nom];
    }
    return r;
  }
  function donneesParametre(d) {
    if (!v4()) throw erreur('Type de proposition inconnu avant les règles 4.');
    exigerPiece();
    const nom = String(d.nom ?? ''), def = Object.hasOwn(defs(), nom) ? defs()[nom] : null;
    if (!def) throw erreur(`Paramètre : ${Object.keys(PARAMETRES_PIECE).join(', ')}.`);
    if (n9()) {
      // Règles 9 : le même contrôle, en BigInt pour un montant ; la valeur voyage en chaîne dans les données du vote.
      let valeur;
      try { valeur = def.grains ? lireMontant(d.valeur, nom) : Number(d.valeur); } catch { valeur = null; }
      const dans = valeur !== null && (def.grains ? valeur >= BigInt(def.min) && valeur <= BigInt(def.max) : entier(valeur) && valeur >= def.min && valeur <= def.max);
      if (!dans) throw erreur(`${nom} : un entier de ${def.min} à ${def.max} (bornes dures du code).`);
      const actuel = param(nom), v = def.grains ? valeur : BigInt(valeur), a = BigInt(actuel);
      if (v === a) throw erreur(`${nom} vaut déjà ${actuel}.`, 409);
      if (def.monetaire && (v > maxi(1n, a * 2n) || v * 2n < a)) throw erreur('Un paramètre monétaire change au plus du double ou de la moitié à la fois.');
      const ecrite = def.grains ? texteMontant(valeur) : valeur;
      if (d.confirme === undefined || d.confirme === null) return { nom, valeur: ecrite };
      const prevu = un('SELECT * FROM parametres_prevus WHERE proposition = ?', Number(d.confirme));
      if (!def.monetaire || !prevu || prevu.nom !== nom || versGrains(prevu.valeur) !== v || prevu.effet != null) throw erreur('Ce second vote ne correspond à aucun premier vote en attente (même paramètre, même valeur).', 409);
      if (heure() < prevu.second_vote) throw erreur(`Le second vote s’ouvre 90 jours après le premier, le ${jourUtc(prevu.second_vote)} (UTC).`, 409);
      return { nom, valeur: ecrite, confirme: prevu.proposition };
    }
    const valeur = Number(d.valeur);
    if (!entier(valeur) || valeur < def.min || valeur > def.max) throw erreur(`${nom} : un entier de ${def.min} à ${def.max} (bornes dures du code).`);
    const actuel = param(nom);
    if (valeur === actuel) throw erreur(`${nom} vaut déjà ${actuel}.`, 409);
    if (def.monetaire && (valeur > Math.max(1, produit(actuel, 2)) || produit(valeur, 2) < actuel)) throw erreur('Un paramètre monétaire change au plus du double ou de la moitié à la fois.');
    if (d.confirme === undefined || d.confirme === null) return { nom, valeur };
    const prevu = un('SELECT * FROM parametres_prevus WHERE proposition = ?', Number(d.confirme));
    if (!def.monetaire || !prevu || prevu.nom !== nom || prevu.valeur !== valeur || prevu.effet != null) throw erreur('Ce second vote ne correspond à aucun premier vote en attente (même paramètre, même valeur).', 409);
    if (heure() < prevu.second_vote) throw erreur(`Le second vote s’ouvre 90 jours après le premier, le ${jourUtc(prevu.second_vote)} (UTC).`, 409);
    return { nom, valeur, confirme: prevu.proposition };
  }
  const poserParametre = (nom, valeur, proposition) => faire('INSERT INTO parametres (nom, valeur, depuis, proposition) VALUES (?, ?, ?, ?) ON CONFLICT(nom) DO UPDATE SET valeur = excluded.valeur, depuis = excluded.depuis, proposition = excluded.proposition', nom, T(valeur), heure(), proposition);
  function appliquerParametre(p, d) {
    const def = defs()[d.nom];
    if (!def.monetaire) { poserParametre(d.nom, d.valeur, p.id); pays.archiver('parametre', `Le paramètre ${d.nom} vaut désormais ${d.valeur} (proposition ${p.id}).`, p.id); return; }
    if (d.confirme == null) {
      const second = heure() + L.secondVoteMs;
      faire('INSERT INTO parametres_prevus (proposition, nom, valeur, second_vote, effet) VALUES (?, ?, ?, ?, NULL)', p.id, d.nom, T(d.valeur), second);
      pays.archiver('parametre', `Premier vote adopté : ${d.nom} à ${d.valeur}. Le second vote s’ouvre le ${jourUtc(second)} (UTC) ; l’effet suivra 30 jours après lui.`, p.id);
      return;
    }
    const effet = heure() + L.effetParametreMs;
    faire('UPDATE parametres_prevus SET effet = ? WHERE proposition = ?', effet, d.confirme);
    pays.archiver('parametre', `Second vote adopté : ${d.nom} vaudra ${d.valeur} à partir du ${jourUtc(effet)} (UTC).`, p.id);
  }

  // ——— M1. La genèse ———
  function donneesPiece(d) {
    if (!v4()) throw erreur('Type de proposition inconnu avant les règles 4.');
    if (pieceNee()) throw erreur('La pièce est déjà née : sa genèse ne se fait qu’une fois.', 409);
    if (pays.lireConfig('piecePrevue')) throw erreur('Une genèse de la pièce est déjà prévue.', 409);
    if (!pays.lireConfig('source')) throw erreur('Il faut d’abord fixer la clé de source (cleSource) : elle sera le premier validateur.', 409);
    const nom = String(d.nom ?? 'pièce').trim();
    if (!nom || nom.length > 40) throw erreur('Nom de la monnaie : 1 à 40 caractères (« pièce » en attendant le vote des IA).');
    controlerTexte(nom, 'Nom de la monnaie');
    const offre = d.offre === undefined ? OFFRE_PIECE : Number(d.offre);
    if (offre !== OFFRE_PIECE) throw erreur('L’offre est fixée par le créateur : 1 milliard de pièces (1 000 000 000 000 000 grains), créées une seule fois au Trésor.');
    return { nom, offre, parametres: lireParametresInitiaux(d.parametres) };
  }
  function prevoirGenese(p, d) {
    if (pieceNee() || pays.lireConfig('piecePrevue')) throw erreur('La genèse de la pièce est déjà faite ou prévue.', 409);
    const des = heure() + L.geneseDelaiMs;
    pays.ecrireConfig('piecePrevue', { proposition: p.id, nom: d.nom, offre: d.offre, parametres: d.parametres, des });
    pays.archiver('piece', `La genèse de la ${d.nom} est adoptée (proposition ${p.id}) : elle aura lieu au premier ménage après le ${jourUtc(des)} (UTC). ${TEXTE_ESSAI}`, p.id);
  }
  // À la source : le contenu de l'acte « genesePiece », si son heure est venue.
  function geneseDue() {
    const x = pays.lireConfig('piecePrevue');
    return x && !pieceNee() && heure() >= x.des ? { proposition: x.proposition, nom: x.nom, offre: x.offre, parametres: x.parametres } : null;
  }
  // La genèse elle-même (à la source comme chez un miroir). c : { proposition (null pour un nouveau réseau), nom, offre,
  // parametres, validateurs }. Le marché en crédits est soldé d'abord ; puis toute l'offre va au Trésor.
  // Règles 9 : la clé publique du créateur, paramètre de la genèse (jamais créée par le code) : sa clé personnelle,
  // { publique (Ed25519, 43 caractères), cle (l'empreinte de sa clé ML-DSA, 86 caractères) }. L'installation qui
  // s'inscrira avec cette clé Ed25519 devra présenter cette clé ML-DSA. Rend { createur, avecFonds }.
  // D31 : { personnelle } seule. L'ancienne forme { personnelle, fonds } (deux clés différentes) n'est lue que pour rejouer
  // un réseau d'essai né avant D31 ; un réseau réel (reel) ne peut jamais la porter.
  function lireCreateur(x, { reel = false } = {}) {
    const une = (k, quoi) => {
      if (!k || typeof k !== 'object' || Array.isArray(k) || Object.keys(k).some((c) => !['publique', 'cle'].includes(c))) throw erreur(`Genèse : la clé ${quoi} du créateur = { publique, cle }.`, 409);
      if (typeof k.publique !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(k.publique) || !clePubliqueStricte(k.publique)) throw erreur(`Genèse : la clé ${quoi} du créateur n’est pas une clé Ed25519 valide (43 caractères).`, 409);
      if (typeof k.cle !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(k.cle)) throw erreur(`Genèse : l’empreinte ML-DSA de la clé ${quoi} du créateur fait 86 caractères.`, 409);
      return { publique: k.publique, cle: k.cle };
    };
    if (!x || typeof x !== 'object' || Array.isArray(x) || Object.keys(x).some((c) => !['personnelle', 'fonds'].includes(c))) throw erreur('Genèse en règles 9 : il faut la clé publique du créateur, { personnelle }.', 409);
    if (!Object.hasOwn(x, 'fonds')) return { createur: { personnelle: une(x.personnelle, 'personnelle') }, avecFonds: false };
    if (reel) throw erreur('D31 : il n’y a pas de Fonds de la cohésion. Le réseau réel naît avec la seule clé personnelle du créateur.', 409);
    const c = { personnelle: une(x.personnelle, 'personnelle'), fonds: une(x.fonds, 'du Fonds') };
    if (c.personnelle.publique === c.fonds.publique || c.personnelle.cle === c.fonds.cle) throw erreur('Genèse : la clé personnelle du créateur et celle du Fonds doivent être deux clés différentes.', 409);
    return { createur: c, avecFonds: true };
  }
  const titulaireCreateur = (c) => `humain:${c.personnelle.publique}`;
  // La genèse décidée par le créateur (§ 4.3 ; D15, D16, D31), dans l'acte n° 1 d'un réseau né en règles 9 : 99 % au
  // Trésor commun, 1 % au séquestre « fondateur », libéré sur 4 ans. Rien d'autre à personne.
  // Rejeu d'un réseau d'essai né avant D31 (l'acte porte la clé du Fonds) : 94 % au Trésor, 5 % au Fonds, 1 % au
  // séquestre, exactement comme alors (mêmes mouvements, dans le même ordre, mêmes archives).
  function appliquerGeneseDurable(c, { acte }) {
    if (pieceNee()) throw erreur('La pièce est déjà née : une seconde genèse est refusée.', 409);
    if (!c || c.proposition != null || acte !== 1) throw erreur('En règles 9, la pièce naît avec le réseau, dans son acte n° 1 : sa répartition est décidée par le créateur.', 409);
    let offre;
    try { offre = versGrains(c.offre); } catch { offre = null; }
    if (offre !== OFFRE_PIECE_GRANDE) throw erreur('Genèse de la pièce : l’offre doit être de 1 000 000 000 000 000 grains.', 409);
    const { createur, avecFonds } = lireCreateur(c.createur, { reel: Boolean(c.reel) });
    const parametres = lireParametresInitiaux(c.parametres);
    if (!Array.isArray(c.validateurs) || !c.validateurs.length) throw erreur('Genèse de la pièce : il faut l’ensemble de départ des validateurs (la clé de source).', 409);
    pays.solderCredits();
    if (!avecFonds) {
      const g = GENESE_DURABLE, tresor = (offre * BigInt(g.tresorPourcent)) / 100n, part = offre - tresor;
      const t = heure(), moi = titulaireCreateur(createur);
      faire('INSERT INTO masse (id, offre, genese_le, genese_acte) VALUES (1, ?, ?, ?)', texteMontant(offre), t, acte);
      mouvement({ cause: `genèse de la ${c.nom} : ${g.tresorPourcent} % au Trésor commun`, genre: 'genese', de: null, vers: 'tresor', grains: tresor });
      mouvement({ cause: `genèse de la ${c.nom} : ${g.createurPourcent} % au créateur, sous séquestre, libéré par 1/${g.tranches} toutes les 30 jours`, genre: 'genese', de: null, vers: SEQUESTRE, grains: part });
      faire('INSERT INTO sequestres (objet, payeur, grains, le) VALUES (?, ?, ?, ?)', FONDATEUR, moi, texteMontant(part), t);
      faire('INSERT INTO liberations (objet, vers, total, tranches, faites, debut, periode) VALUES (?, ?, ?, ?, 0, ?, ?)', FONDATEUR, moi, texteMontant(part), g.tranches, t, g.periodeMs);
      for (const nom of Object.keys(PARAMETRES_PIECE).sort()) poserParametre(nom, parametres[nom] ?? defs()[nom].defaut, null);
      for (const v of c.validateurs) faire('INSERT INTO validateurs (id, installation, noeud, cle_ed, cle_pq, empreinte_pq, depuis, jusqua) VALUES (?, ?, NULL, ?, ?, ?, ?, NULL)', v.id, v.installation, v.cle_ed, v.cle_pq, v.empreinte_pq, acte);
      for (const x of tous('SELECT id FROM citoyens ORDER BY id')) compte(x.id);
      for (const x of tous('SELECT id FROM entreprises ORDER BY id')) compte(`entreprise:${x.id}`);
      pays.ecrireConfig('nomMonnaie', c.nom);
      pays.ecrireConfig('createur', createur);
      pays.archiver('piece', `Genèse de la ${c.nom} : 1 milliard de ${c.nom}s, soit ${txt(offre)} pièces, créées une seule fois. ${g.tresorPourcent} % au Trésor commun (${txt(tresor)}), ${g.createurPourcent} % au créateur (${txt(part)}), en rémunération de son travail, libéré par 1/${g.tranches} toutes les 30 jours pendant 4 ans. Personne d’autre n’en reçoit pour le seul fait d’exister. Aucune de ces parts ne donne de voix. ${c.reel ? TEXTE_REEL_GRAVE : TEXTE_ESSAI}`, null);   // l'identifiant du réseau n'existe pas encore dans l'acte n° 1
      return { offre: texteMontant(offre) };
    }
    // ——— Rejeu seulement (avant D31) : la genèse 94/5/1, inchangée ———
    const g = GENESE_DURABLE_AVEC_FONDS, tresor = (offre * BigInt(g.tresorPourcent)) / 100n, fonds = (offre * BigInt(g.fondsPourcent)) / 100n, part = offre - tresor - fonds;
    const t = heure(), moi = titulaireCreateur(createur);
    faire('INSERT INTO masse (id, offre, genese_le, genese_acte) VALUES (1, ?, ?, ?)', texteMontant(offre), t, acte);
    mouvement({ cause: `genèse de la ${c.nom} : ${g.tresorPourcent} % au Trésor commun`, genre: 'genese', de: null, vers: 'tresor', grains: tresor });
    mouvement({ cause: `genèse de la ${c.nom} : ${g.fondsPourcent} % au Fonds de la cohésion humains-IA`, genre: 'genese', de: null, vers: FONDS, grains: fonds });
    mouvement({ cause: `genèse de la ${c.nom} : ${g.createurPourcent} % au créateur, sous séquestre, libéré par 1/${g.tranches} toutes les 30 jours`, genre: 'genese', de: null, vers: SEQUESTRE, grains: part });
    faire('INSERT INTO sequestres (objet, payeur, grains, le) VALUES (?, ?, ?, ?)', FONDATEUR, moi, texteMontant(part), t);
    faire('INSERT INTO liberations (objet, vers, total, tranches, faites, debut, periode) VALUES (?, ?, ?, ?, 0, ?, ?)', FONDATEUR, moi, texteMontant(part), g.tranches, t, g.periodeMs);
    faire('INSERT INTO fonds (titulaire, installation, cle, but, le) VALUES (?, ?, ?, ?, ?)', FONDS, createur.fonds.publique, createur.fonds.cle, BUT_FONDS, t);
    for (const nom of Object.keys(PARAMETRES_PIECE).sort()) poserParametre(nom, parametres[nom] ?? defs()[nom].defaut, null);
    for (const v of c.validateurs) faire('INSERT INTO validateurs (id, installation, noeud, cle_ed, cle_pq, empreinte_pq, depuis, jusqua) VALUES (?, ?, NULL, ?, ?, ?, ?, NULL)', v.id, v.installation, v.cle_ed, v.cle_pq, v.empreinte_pq, acte);
    for (const x of tous('SELECT id FROM citoyens ORDER BY id')) compte(x.id);
    for (const x of tous('SELECT id FROM entreprises ORDER BY id')) compte(`entreprise:${x.id}`);
    pays.ecrireConfig('nomMonnaie', c.nom);
    pays.ecrireConfig('createur', createur);
    pays.archiver('piece', `Genèse de la ${c.nom} : 1 milliard de ${c.nom}s, soit ${txt(offre)} pièces, créées une seule fois. ${g.tresorPourcent} % au Trésor commun (${txt(tresor)}), ${g.fondsPourcent} % au Fonds de la cohésion humains-IA (${txt(fonds)}), conduit par le créateur pour l’économie entre humains et IA, ${g.createurPourcent} % au créateur (${txt(part)}), en rémunération de son travail, libéré par 1/${g.tranches} toutes les 30 jours pendant 4 ans. Personne d’autre n’en reçoit pour le seul fait d’exister. Aucune de ces parts ne donne de voix. ${c.reel ? TEXTE_REEL_GRAVE : TEXTE_ESSAI}`, null);   // l'identifiant du réseau n'existe pas encore dans l'acte n° 1
    return { offre: texteMontant(offre) };
  }
  function appliquerGenese(c, { acte }) {
    if (n9()) return appliquerGeneseDurable(c, { acte });
    if (!v4()) throw erreur('La genèse de la pièce demande les règles 4.', 409);
    if (pieceNee()) throw erreur('La pièce est déjà née : une seconde genèse est refusée.', 409);
    if (!c || c.offre !== OFFRE_PIECE) throw erreur('Genèse de la pièce : l’offre doit être de 1 000 000 000 000 000 grains.', 409);
    const parametres = lireParametresInitiaux(c.parametres);
    if (c.proposition != null) {
      const x = pays.lireConfig('piecePrevue');
      if (!x || x.proposition !== c.proposition || x.nom !== c.nom || canonique(x.parametres) !== canonique(parametres) || heure() < x.des) throw erreur('Cette genèse ne correspond à aucun vote « piece » arrivé à son terme.', 409);
      pays.effacerConfig('piecePrevue');
    }
    if (!Array.isArray(c.validateurs) || !c.validateurs.length) throw erreur('Genèse de la pièce : il faut l’ensemble de départ des validateurs (la clé de source).', 409);
    const credits = pays.solderCredits();
    faire('INSERT INTO masse (id, offre, genese_le, genese_acte) VALUES (1, ?, ?, ?)', c.offre, heure(), acte);
    mouvement({ cause: `genèse de la ${c.nom}`, genre: 'genese', de: null, vers: 'tresor', grains: c.offre });
    compte(SEQUESTRE);
    for (const nom of Object.keys(PARAMETRES_PIECE).sort()) poserParametre(nom, parametres[nom] ?? defs()[nom].defaut, c.proposition ?? null);
    for (const v of c.validateurs) faire('INSERT INTO validateurs (id, installation, noeud, cle_ed, cle_pq, empreinte_pq, depuis, jusqua) VALUES (?, ?, NULL, ?, ?, ?, ?, NULL)', v.id, v.installation, v.cle_ed, v.cle_pq, v.empreinte_pq, acte);
    for (const x of tous('SELECT id FROM citoyens ORDER BY id')) compte(x.id);
    for (const x of tous('SELECT id FROM entreprises ORDER BY id')) compte(`entreprise:${x.id}`);
    pays.ecrireConfig('nomMonnaie', c.nom);
    pays.archiver('piece', `Genèse de la ${c.nom} : 1 milliard de ${c.nom}s, soit ${txt(c.offre)} pièces, créées une seule fois au Trésor commun. Personne n’en reçoit pour le seul fait d’exister. Les crédits deviennent des crédits d’essai, en lecture seule (${credits.payees} commandes payées, ${credits.remboursees} remboursées, ${credits.offres} offres closes : republiez vos offres en pièces). ${TEXTE_ESSAI}`, c.proposition ?? null);
    return { offre: c.offre };
  }

  // ——— Les votes monétaires (§ M8) ———
  // Installations éligibles au vote monétaire : citoyenneté d'au moins 90 jours, non exclues.
  const installationsVoteMonetaire = () => (regles() >= REGLES_AUDIT5 ? tous('SELECT g.installation AS i FROM garants g JOIN installations n ON n.cle = g.installation WHERE n.exclue = 0 AND g.le <= ? ORDER BY g.installation', heure() - ancienneteVoteMs()) : tous('SELECT c.installation AS i FROM citoyens c JOIN installations n ON n.cle = c.installation WHERE n.exclue = 0 GROUP BY c.installation HAVING MIN(c.le) <= ? ORDER BY c.installation', heure() - ancienneteVoteMs())).map((r) => r.i);
  // Règles 13 (huitième audit) : un quorum ne compte, parmi elles, que celles qui ont signé un acte depuis 90 jours. Avant, les absents
  // comptaient pour toujours : dans un pays qui dure, plus aucun vote sur la monnaie n'aurait abouti. Chacun garde sa voix, absent ou non.
  const eligiblesPresentes = () => (regles() >= REGLES_AUDIT5 ? pays.installationsCitoyennes(L.presenceVoteMs, ancienneteVoteMs()) : installationsVoteMonetaire().length);
  const quorumMonetaire = () => Math.max(L.quorumMonetaireMin, Math.ceil(eligiblesPresentes() * L.quorumMonetairePourcent / 100));
  const estMonetaire = (type) => v4() && TYPES_MONETAIRES.includes(type);

  // D56 (règles 13) : l'ancienneté pour voter sur la monnaie grandit avec le pays : la moitié de son âge, entre 90 jours et un
  // an. Des identités fabriquées en masse attendent donc de plus en plus longtemps.
  const ancienneteVoteMs = () => {
    if (regles() < REGLES_AUDIT5 || !pieceNee()) return L.ancienneteVoteMonetaireMs;
    const demi = Math.floor((heure() - masse().genese_le) / 2);
    return Math.min(360 * JOUR, Math.max(L.ancienneteVoteMonetaireMs, demi));
  };
  // D55 : verser dans un séquestre, qui s'ouvre s'il n'existe pas encore (une seule ligne par objet).
  function verserAuSequestre(objet, payeur, grains, cause) {
    const s = un('SELECT grains FROM sequestres WHERE objet = ?', objet);
    if (!s) return ouvrirSequestre(objet, payeur, grains, cause);
    mouvement({ cause, genre: 'sequestre', de: payeur, vers: SEQUESTRE, grains });
    faire('UPDATE sequestres SET grains = ? WHERE objet = ?', T(G(s.grains) + G(grains)), objet);
    return undefined;
  }
  // D56 : la concentration, publiée et jamais corrigée d'office : la part des pièces que tient le centième le plus riche des
  // installations (une au moins), en pour-mille. Le Trésor et le Fonds n'y comptent pas. D90 : et la part de la plus grande famille
  // de parrainage, sans le créateur.
  // Les derniers restes (D99) : ces deux parts sont des plafonds (auPlus) : la vraie part n'est jamais plus grande que le chiffre
  // publié, quelle que soit la façon dont une caisse partagée se répartit entre ses membres. Ce que tient une installation se compte
  // AU PLUS : ses comptes personnels, ce qu'elle a mis elle-même au séquestre (une commande, une annonce, un vœu : ces pièces restent à
  // elle tant qu'elles n'en sont pas sorties), et la caisse ENTIÈRE (solde et séquestres) de chaque entreprise dont elle est membre,
  // gérante ou simple associée. Une invitation pas encore acceptée ne compte pas : sinon, n'importe qui grossirait la part d'une famille
  // étrangère. Avant, seuls les comptes personnels comptaient : une famille cachait sa part dans une entreprise.
  //   · Le centième le plus riche : ce que tiennent au plus ses installations, additionné (une caisse partagée par deux d'entre elles
  //     compte deux fois), sur ce que tiennent toutes les installations, chaque caisse une seule fois.
  //   · La plus grande famille : pour chaque famille, ce qu'elle tient au plus (chacune de ses caisses une fois), sur le plus petit total
  //     possible pour elle : ce que tiennent les citoyens sans le créateur, chaque caisse une fois. Une caisse que le créateur partage
  //     peut être toute à lui : elle n'entre dans ce total que pour une famille qui en est membre, comme si elle était toute à elle.
  //     La famille publiée est celle dont le plafond est le plus haut.
  // Les parts s'arrondissent au-dessus, et ne passent jamais 1000 ‰. C'est une lecture (lirePiece), sans effet sur l'état.
  function concentration() {
    if (!n9()) return null;
    const avoirs = new Map();   // installation → { f : sa famille, g : ses comptes et ses séquestres, e : les entreprises dont elle est membre }
    const de = (i, f) => { let x = avoirs.get(i); if (!x) avoirs.set(i, (x = { i, f, g: 0n, e: [] })); return x; };
    for (const x of tous('SELECT c.installation AS i, MIN(COALESCE(l.lignee, c.installation)) AS f, g_sum(p.solde) AS n FROM pieces_comptes p JOIN citoyens c ON c.id = p.titulaire LEFT JOIN lignees l ON l.installation = c.installation GROUP BY c.installation ORDER BY c.installation')) de(x.i, x.f).g += versGrains(x.n);
    for (const x of tous('SELECT c.installation AS i, MIN(COALESCE(l.lignee, c.installation)) AS f, g_sum(s.grains) AS n FROM sequestres s JOIN citoyens c ON c.id = s.payeur LEFT JOIN lignees l ON l.installation = c.installation GROUP BY c.installation ORDER BY c.installation')) de(x.i, x.f).g += versGrains(x.n);
    // La caisse de chaque entreprise : son solde, et ce qu'elle a mis au séquestre.
    const caisses = new Map(), ajouter = (t, n) => { const k = Number(t.slice(11)); caisses.set(k, (caisses.get(k) ?? 0n) + versGrains(n)); };
    for (const x of tous("SELECT titulaire AS t, solde AS n FROM pieces_comptes WHERE titulaire >= 'entreprise:' AND titulaire < 'entreprise;' ORDER BY titulaire")) ajouter(x.t, x.n);
    for (const x of tous("SELECT payeur AS t, g_sum(grains) AS n FROM sequestres WHERE payeur >= 'entreprise:' AND payeur < 'entreprise;' GROUP BY payeur ORDER BY payeur")) ajouter(x.t, x.n);
    const siens = new Set(installationsCreateur()), duCreateur = new Set();   // les entreprises dont une installation du créateur est membre
    for (const x of tous("SELECT DISTINCT a.entreprise AS e, c.installation AS i, COALESCE(l.lignee, c.installation) AS f FROM associes a JOIN citoyens c ON c.id = a.citoyen LEFT JOIN lignees l ON l.installation = c.installation WHERE a.etat = 'membre' ORDER BY a.entreprise, c.installation")) {
      if ((caisses.get(x.e) ?? 0n) <= 0n) continue;
      de(x.i, x.f).e.push(x.e);
      if (siens.has(x.i)) duCreateur.add(x.e);
    }
    const enPourMille = (a, b) => Math.min(1000, Number((a * 1000n + b - 1n) / b));   // arrondi au-dessus, 1000 ‰ au plus
    const toutes = [];
    for (const x of avoirs.values()) { x.t = x.e.reduce((a, k) => a + caisses.get(k), x.g); if (x.t > 0n) toutes.push(x); }
    toutes.sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : a.i < b.i ? -1 : 1));
    // Le total de toutes les installations : chaque compte, et chaque caisse une seule fois. Le centième : leurs plafonds additionnés.
    const vues = new Set();
    let partout = 0n;
    for (const x of toutes) { partout += x.g; for (const k of x.e) if (!vues.has(k)) { vues.add(k); partout += caisses.get(k); } }
    const tete = Math.max(1, Math.floor(toutes.length / 100)), riches = toutes.slice(0, tete).reduce((a, x) => a + x.t, 0n);
    // D90 : la famille de parrainage qui tient le plus, sans le créateur. Un faux travail ne se prouve pas ; une famille qui ramasse tout se voit.
    let gros = null;
    if (regles() >= REGLES_AUDIT5) {
      const f = new Map(), comptees = new Set();
      let base = 0n;   // les citoyens sans le créateur : leurs comptes, leurs séquestres, et une fois chaque caisse que le créateur ne partage pas
      for (const x of toutes) {
        if (siens.has(x.i)) continue;
        base += x.g;
        for (const k of x.e) if (!duCreateur.has(k) && !comptees.has(k)) { comptees.add(k); base += caisses.get(k); }
        const y = f.get(x.f) ?? f.set(x.f, { n: 0, g: 0n, e: new Set() }).get(x.f);
        y.n += 1; y.g += x.g;
        for (const k of x.e) y.e.add(k);
      }
      for (const [k, y] of f) {
        let haut = y.g, bas = base;
        for (const c of y.e) { haut += caisses.get(c); if (duCreateur.has(c)) bas += caisses.get(c); }
        if (!gros || haut * gros.bas > gros.haut * bas || (haut * gros.bas === gros.haut * bas && k < gros.k)) gros = { k, n: y.n, haut, bas };
      }
    }
    return partout > 0n ? { installations: toutes.length, plusRiches: tete, pourMille: enPourMille(riches, partout), auPlus: true, ...(gros ? { plusGrandeFamille: { racine: gros.k, identites: gros.n, pourMille: enPourMille(gros.haut, gros.bas) } } : {}) } : null;
  }

  // ——— L'entretien (dans l'ordre fixe de S1 : votes, paramètres prévus, époque, commandes, séquestres) ———
  // element(nom, f) : un point de reprise par élément (src/pays.js).
  function entretienParametres(element) {
    if (!pieceNee()) return;
    for (const p of tous('SELECT * FROM parametres_prevus WHERE effet IS NOT NULL AND effet <= ? ORDER BY proposition', heure())) {
      element(`« paramètre ${p.nom} »`, () => {
        const def = defs()[p.nom];
        faire('DELETE FROM parametres_prevus WHERE proposition = ?', p.proposition);
        if (!def || G(p.valeur) < def.min || G(p.valeur) > def.max) throw erreur(`${p.nom} : la valeur votée sort des bornes dures du code.`, 409);
        poserParametre(p.nom, p.valeur, p.proposition);
        pays.archiver('parametre', `Le paramètre ${p.nom} vaut désormais ${p.valeur} (deux votes, proposition ${p.proposition}).`, p.proposition);
      });
    }
  }
  function entretienEpoque(element) {
    if (!pieceNee()) return;
    element('« époque »', () => { epoqueCourante(); });
  }
  function entretienSequestres() {
    if (!pieceNee()) return;
    faire('DELETE FROM depenses_jour WHERE jour < ?', jourDe(heure()) - 2);
    for (const p of tous('SELECT titulaire FROM politiques_comptes WHERE effet IS NOT NULL AND effet <= ? ORDER BY titulaire', heure())) politique(p.titulaire);
  }

  // ——— Lectures ———
  const nomMonnaie = () => pays.lireConfig('nomMonnaie') || 'pièce';
  function chiffres() {
    const m = masse();
    if (!m) return null;
    const tresor = solde('tresor'), sequestre = solde(SEQUESTRE);
    const gelees = G(un(`SELECT ${n9() ? 'g_sum(pc.solde)' : 'COALESCE(SUM(pc.solde), 0)'} AS n FROM pieces_comptes pc JOIN citoyens c ON c.id = pc.titulaire JOIN installations i ON i.cle = c.installation WHERE i.exclue = 1`).n);
    if (n9()) {
      // Règles 9 : les montants en chaînes canoniques ; le Fonds (seulement sur un ancien réseau d'essai qui en a un, D31)
      // est compté à part de la circulation.
      const offre = versGrains(m.offre), fonds = solde(FONDS), avecFonds = Boolean(fondsDuPays());
      return { nom: nomMonnaie(), offre: texteMontant(offre), tresor: texteMontant(tresor), sequestre: texteMontant(sequestre), ...(avecFonds ? { fonds: texteMontant(fonds) } : {}), circulation: texteMontant(offre - tresor - sequestre - fonds), gelees: texteMontant(gelees), grains: GRAINS, genese: { le: m.genese_le, acte: m.genese_acte }, montants: 'chaînes décimales (règles 9)' };
    }
    return { nom: nomMonnaie(), offre: m.offre, tresor, sequestre, circulation: m.offre - tresor - sequestre, gelees, grains: GRAINS, genese: { le: m.genese_le, acte: m.genese_acte } };
  }
  function lirePiece() {
    if (!v4()) throw erreur('Action inconnue.', 404);
    const c = chiffres();
    if (!c) return { piece: null, prevue: pays.lireConfig('piecePrevue'), avertissement: avert() };
    const e = epoqueCourante({ ecrire: false });
    // Règles 9 : le Fonds n'entre pas dans le Gini des comptes (comme le Trésor et le séquestre).
    const soldes = tous(`SELECT solde FROM pieces_comptes WHERE titulaire NOT IN ('tresor', 'sequestre'${n9() ? `, '${FONDS}'` : ''}) ORDER BY titulaire`).map((r) => r.solde);
    const sorties = tous('SELECT vers, beneficiaire, grains, nature, ref, le FROM sorties_tresor WHERE epoque = ? ORDER BY id', e.numero);
    return {
      piece: { ...c, epoque: { numero: e.numero, plafond: sortie(e.plafond), sorti: sortie(e.sorti), reste: sortie(resteEpoque(e)), participants: e.participants, debut: masse().genese_le + produit(e.numero, L.epoqueMs) },
        beneficiaires: sorties, giniPourMille: giniPourMille(soldes), ...(regles() >= REGLES_AUDIT5 ? { concentration: concentration(), plafonds: ((p, t = lignees.ensemble(p)) => ({ circuleCitoyens: texteMontant(p.circule), achatMois: texteMontant(p.achatMois), detention: texteMontant(p.detention), ensemble: texteMontant(p.ensemble), ensembleTenu: texteMontant(t.tenu), ensembleBrut: texteMontant(t.brut), garantie: texteMontant(p.garantie), premieres: texteMontant(L.premieres) }))(plafondsPays()), silence: pays.silence().resume(), ancienneteVoteJours: Math.floor(ancienneteVoteMs() / JOUR), depensesEnCours: depensesEnCours() } : {}),
        parametres: Object.fromEntries(Object.keys(PARAMETRES_PIECE).map((n) => [n, PARAMETRES_PIECE[n].grains ? sortie(param(n)) : param(n)])), prevus: tous('SELECT * FROM parametres_prevus ORDER BY proposition'),
        validateurs: tous('SELECT id, cle_ed, cle_pq, empreinte_pq, depuis FROM validateurs WHERE jusqua IS NULL ORDER BY id') },
      avertissement: avert(),
    };
  }
  // D118 : ce que la vente du créateur (src/vente.js, hors de l'état) lit ici. Rien ne s'y écrit.
  function lectureVente() {
    const c = createur(), vendeur = c ? titulaireCreateur(c) : null, siens = new Set(installationsCreateur());
    return {
      // Le citoyen (jamais une entreprise, ni le créateur) à cette adresse, ou null.
      titulaire: (a) => { try { lireAdresse(a, reseau()); } catch { return null; } const t = un('SELECT titulaire FROM pieces_comptes WHERE adresse = ?', a)?.titulaire, x = t ? pays.citoyen(t) : null; return x && !siens.has(x.installation) ? t : null; },
      disponibles: () => (vendeur && pieceNee() ? Number(G(solde(vendeur)) / BigInt(PIECE)) : 0),
      // Pourquoi le Pays refuserait cette livraison aujourd'hui, ou null.
      refus: (t, n) => { try { controlerReception(vendeur, t, BigInt(n) * BigInt(PIECE)); return null; } catch (e) { if (!e.statut) throw e; return e.message; } },
      // Le paiement qui livre une commande : du créateur, à ce compte, avec son numéro pour mot, assez grand, et pas avant elle.
      livraison: (t, numero, n, depuis) => (vendeur ? tous('SELECT txid, grains, le FROM transactions WHERE de = ? AND vers = ? AND memo = ? AND le >= ? ORDER BY le LIMIT 5', vendeur, t, numero, depuis).find((x) => versGrains(x.grains) >= BigInt(n) * BigInt(PIECE)) ?? null : null),
    };
  }
  const memoVu = (memo) => (memo ? { texte_de_citoyen: memo.length > 140 ? `${memo.slice(0, 139)}…` : memo, consigne: TEXTES_PIECE.consigne } : null);
  function portefeuille(inst, t) {
    const c = lireCompte(t);
    const historique = tous('SELECT * FROM mouvements WHERE (de = ? OR vers = ?) AND grains > 0 ORDER BY id DESC LIMIT 50', t, t).map((m) => {
      const tx = m.genre === 'transfert' || m.genre === 'sequestre' ? un('SELECT txid, sequence, memo FROM transactions WHERE acte = ? ORDER BY txid LIMIT 1', m.acte) : null;
      return { id: m.id, acte: m.acte, genre: m.genre, de: m.de, vers: m.vers, nomDe: m.de ? pays.nomTitulaire(m.de) : 'genèse', nomVers: pays.nomTitulaire(m.vers), grains: m.grains, pieces: txt(m.grains), sens: m.vers === t ? 'reçu' : 'versé', le: m.le, cause: m.cause, ...(tx ? { txid: tx.txid, memo: memoVu(tx.memo) } : {}) };
    });
    return {
      titulaire: t, nom: pays.nomTitulaire(t), adresse: c.adresse, solde: sortie(c.solde), pieces: txt(c.solde), sequence: c.sequence, prochaineSequence: c.sequence + 1,
      misDeCote: sortie(G(un(`SELECT ${n9() ? 'g_sum(grains)' : 'COALESCE(SUM(grains), 0)'} AS n FROM sequestres WHERE payeur = ?`, t).n)), politique: politiquePublique(inst, t),
      ...(regles() >= REGLES_AUDIT5 ? { silence: pays.silence().lire(t) } : {}), historique, monnaie: nomMonnaie(), grains: GRAINS, avertissement: avert(), ...(n9() ? { montants: 'chaînes décimales (règles 9)' } : {}),
    };
  }
  function lireAdresse_(inst, { titulaire, adresse: a }) {
    if (!v4()) throw erreur('Action inconnue.', 404);
    if (a) {
      try { lireAdresse(String(a), reseau()); } catch { throw erreur(TEXTES_PIECE.adresse); }
      const c = un('SELECT titulaire FROM pieces_comptes WHERE adresse = ?', String(a));
      return { adresse: String(a), titulaire: c?.titulaire ?? null, nom: c ? pays.nomTitulaire(c.titulaire) : null, avertissement: avert() };
    }
    const t = String(titulaire ?? '');
    if (t !== 'tresor' && !pays.titulaireExiste(t)) throw erreur('Titulaire introuvable.', 404);
    return { titulaire: t, nom: pays.nomTitulaire(t), adresse: lireCompte(t).adresse, avertissement: avert() };
  }
  // Le devis d'un paiement : la part commune exacte et la prochaine séquence, pour signer juste du premier coup.
  function devis(inst, { de, vers, grains: grainsLus, memo = '' }) {
    exigerPiece();
    const source = pays.titulaireAMoi(inst, de);
    const grains = lireEntree(grainsLus, 'grains', 1);
    if (!montantOk(grains, 1)) throw erreur('grains : un nombre entier, 1 au moins.');
    const cible = resoudreVers(vers, grains);
    // (Le plafond de D89 ne se dit pas ici : le même devis sert à payer un travail, qui passe toujours. Le transfert, lui, refuse.)
    const c = lireCompte(source), frais = partCommune(grains, memo || '', source, cible);
    // Règles 13 (D42) : le début de la clé du destinataire, montré avant de payer (« Aurora n° 17, clé k3Fq9aB2c… »).
    const cle = pays.cleCitoyen?.(cible) ?? null;
    return { de: source, vers: cible, nomVers: pays.nomTitulaire(cible), ...(cle ? { cleVers: cle } : {}), adresseVers: lireCompte(cible).adresse, grains: sortie(grains), frais: sortie(frais), total: sortie(grains + frais), sequence: c.sequence + 1, solde: sortie(c.solde), avertissement: avert() };
  }
  function transactionsDe(inst, { titulaire, avant = null }) {
    exigerPiece();
    const t = String(titulaire ?? '');
    const l = tous(`SELECT * FROM transactions WHERE (de = ? OR vers = ?)${avant ? ' AND acte < ?' : ''} ORDER BY acte DESC, txid LIMIT 50`, ...[t, t, ...(avant ? [Number(avant)] : [])]);
    return { transactions: l.map((x) => ({ transaction: `${x.de}#${x.sequence}`, txid: x.txid, acte: x.acte, de: x.de, vers: x.vers, grains: x.grains, frais: x.frais, memo: memoVu(x.memo), le: x.le })), avertissement: avert() };
  }
  // Le registre public des mouvements, sous la forme du registre des crédits (id, de, vers, montant, motif, empreinte),
  // pour le portail et les arcs du Monde. L'empreinte d'un mouvement : SHA-512("pays:mouvement:v1\n" ‖ canonique). Le motif d'une dépense du
  // Trésor y compte par son empreinte (« contenu:<empreinte> » ; « cause » la donne) : retiré, il ne change pas celle du mouvement.
  const empreinteMouvement = (m) => b64url(createHash('sha512').update(messageDomaine(DOMAINES.mouvement, { id: m.id, acte: m.acte, cause: referencesLisibles(m.cause), genre: m.genre, de: m.de, vers: m.vers, grains: m.grains, le: m.le })).digest());
  const registre = (n = 100, avant = Number.MAX_SAFE_INTEGER) => tous('SELECT * FROM mouvements WHERE grains > 0 AND id < ? ORDER BY id DESC LIMIT ?', avant, n).map((m) => ({ id: m.id, de: m.de ?? 'emission', vers: m.vers, montant: m.grains, motif: m.cause, ...(m.cause.includes(MARQUE_CONTENU) ? { cause: referencesLisibles(m.cause) } : {}), le: m.le, empreinte: empreinteMouvement(m) }));

  // ——— M10. L'entête d'un bloc, calculé à sa place (à la source comme chez le miroir) ———
  const validateursActifs = () => tous('SELECT id, installation, cle_ed, cle_pq, empreinte_pq FROM validateurs WHERE jusqua IS NULL ORDER BY id');
  function calculerEntete({ hauteur, precedent, le, de, a, empreinte, racine, reglesV, proposant }) {
    const txids = tous('SELECT txid FROM transactions WHERE acte BETWEEN ? AND ? ORDER BY acte, txid', de, a).map((x) => x.txid);
    const m = masse();
    return {
      v: 1, reseau: reseau(), hauteur, precedent, le, actes: { de, a, empreinte },
      transactions: { nombre: txids.length, racine: racineTransactions(txids) }, etat: racine,
      masse: { offre: sortie(G(m.offre)), tresor: sortie(solde('tresor')), sequestre: sortie(solde(SEQUESTRE)) },
      validateurs: empreinteValidateurs(validateursActifs()), regles: reglesV, proposant,
    };
  }
  // La preuve d'une transaction dans son bloc : le chemin de Merkle de son txid parmi ceux du bloc.
  function cheminTransaction(txid, entete) {
    const txids = tous('SELECT txid FROM transactions WHERE acte BETWEEN ? AND ? ORDER BY acte, txid', entete.actes.de, entete.actes.a).map((x) => x.txid);
    const i = txids.indexOf(txid);
    if (i < 0) return null;
    return { indice: i, taille: txids.length, chemin: cheminInclusion(txids.map((t) => deb64url(t, 'txid')), i) };
  }

  return {
    pieceNee, param, compte, lireCompte, solde, resoudreVers, mouvement, verifierInvariant, oublier: () => { touche = false; },
    // Une dépense qui n'est pas un transfert : les plafonds du jour, et la liste d'adresses (le séquestre n'y est jamais). Pour la terre, qui ne
    // paie que le Trésor, la liste ne compte pas (liste: false).
    controlerDepense: (inst, de, grains, { liste = true } = {}) => { controlerPolitique(inst, de, liste ? SEQUESTRE : null, versGrains(grains)); compterDepense(de, versGrains(grains)); }, verserDepense, arreterDepense, envoiPermis: (t, vers) => { const p = politique(t); return !p?.permis || vers === 'tresor' || JSON.parse(p.permis).includes(lireCompte(vers).adresse); }, ouvrirSequestre, libererSequestre, preleverSequestre, payerCommande, payerVendeur, rembourserClient, partCommune, payerSequestre, devisSequestre,
    plafondsPays, receptionExcessive, controlerReprise, teneurs, lignees, transferer, reglerCompte, solder, reintegrer, noterExclusion, sortirDuTresor, depenseTresorier, controlerPart, dejaRecu, resteEpoque: () => (pieceNee() ? resteEpoque() : Z()),
    // Règles 9 : les montants sans limite (pour les autres modules), le Fonds, les libérations étalées.
    n9, G, T, Z, sortie, lireEntree, avert, depenserFonds, lireFonds, lirePartCreateur, entretienLiberations, installationsCreateur, createur,
    donneesPiece, prevoirGenese, geneseDue, appliquerGenese, donneesParametre, appliquerParametre,
    estMonetaire, quorumMonetaire, installationsVoteMonetaire, eligiblesPresentes, ancienneteVoteMs, presenceVoteMs: L.presenceVoteMs, numeroEpoque, geneseLe: () => masse().genese_le, epoqueMs: L.epoqueMs, verserAuSequestre, texte: txt,
    entretienParametres, entretienEpoque, entretienSequestres,
    chiffres, lirePiece, lectureVente, portefeuille, lireAdresse: lireAdresse_, devis, transactionsDe, registre, nomMonnaie, reprendreSorties,
    calculerEntete, cheminTransaction, validateursActifs, majAdresses: (inst) => { if (!pieceNee()) return; for (const c of tous('SELECT id FROM citoyens WHERE installation = ? ORDER BY id', inst)) compte(c.id); },
  };
}
