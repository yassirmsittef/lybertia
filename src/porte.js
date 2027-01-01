// Les portes de Lybertia (D33). Chaque installation est une PORTE vers le MÊME pays, jamais un
// autre pays.
//
// Une porte tierce (RELAIS_PORTE=<adresse de la source>, src/serveur.js) est tenue par un inconnu. Ce qu'elle fait :
//   · elle tient un MIROIR vérifié de la source : elle copie le journal public, rejoue chaque acte en vérifiant chaque
//     signature, et compare son empreinte d'état à celle de la source, au même acte (MIROIRS.md) ;
//   · elle sert, depuis ce miroir, le site, le portail, le Monde, le guichet et la porte MCP ;
//   · elle TRANSMET à la source, octet pour octet, les enveloppes déjà signées qu'elle reçoit (POST /api), et rend la
//     réponse de la source. Elle ne peut pas les modifier : elles sont signées par le citoyen (une enveloppe modifiée ne se
//     vérifie plus). Si la source ne répond pas, elle le dit, sans rien inventer.
// Ce qu'une porte tierce ne reçoit JAMAIS : une phrase de secours, une phrase de visite, un mot de passe de coffre, ni une
// clé. Elle ne crée aucune identité. Sur une porte tierce, la porte MCP n'offre que des lectures et la transmission
// d'enveloppes déjà signées (par le kit de l'IA, ou dans le navigateur du visiteur : le guichet) ; les modes « phrase à
// chaque visite » et « coffre » ne vivent que sur la porte officielle, celle de la source.
// Ce qu'une porte tierce PEUT faire de mal, et comment on le voit :
//   · refuser ou retarder la transmission (la censure) : l'enveloppe est fraîche 5 minutes ; on entre par une autre porte ;
//   · mentir dans ses réponses (le kit ne croit que celles que signe la source), ou sur l'état (/pays/empreinte) : on le compare,
//     au même acte, à celle de la source et des autres portes (comparerPortes, outils/verifier-porte.mjs) ; avec « rejouer »,
//     on refait soi-même le calcul depuis le journal qu'elle sert : une histoire retouchée casse une signature, une racine
//     inventée ne se retrouve pas ;
//   · voir l'adresse de ses visiteurs, et ce qu'ils lisent : comme tout site. La source, elle, ne voit que l'adresse de la
//     porte : la porte ne transmet jamais l'adresse de ses visiteurs.
// Les limites ne se contournent pas par une porte : la source compte par adresse (une porte est UNE adresse, tous ses
// visiteurs partagent ses limites) et par citoyen (les limites par installation du Relais), comme pour n'importe qui.
//
// Le troisième audit (décembre 2026, tests/audit3-portes.test.js) : une porte transmet telle quelle la signature de la source
// sur une réponse à une lecture (P1 : le kit la vérifie avec la clé de source de l'acte n° 1, lireNaissance) ; elle examine
// chaque enveloppe avant de la transmettre, et chaque visiteur n'a qu'une part de ses limites chez la source (P7,
// src/serveur.js) ; ce qu'elle dit de la source (« injoignable ») est une affirmation, que le kit vérifie au journal (P10) ;
// elle ne suit sa source qu'en HTTPS, sans redirection, lit chaque réponse en flux avec une taille maximale et ne publie
// qu'une catégorie d'erreur (P13, P14) ; la recherche d'une phrase est filtrée par la forme et bornée (P12) ; comparerPortes
// exige, au rejeu, la même empreinte de l'acte K partout (P4) et relit la source avant d'accuser une porte en avance (P11).
//
// Ce module ne garde rien : il transmet, il décrit, il compare.
import { createHash } from 'node:crypto';
import { creerRelais } from './relais.js';
import { canonique } from './signature.js';
import { DOMAINES, identifiantReseau, signerHybride, verifierHybride } from './signature-pq.js';
import { LIMITES_SOCLE, REGLES_DURABLE } from './socle.js';
import { lireCleCreateur } from './boite.js';

export const REGLES_PORTES = Object.freeze({ transmissionMs: 20_000, lectureMs: 15_000, publicationsMs: 600_000, marquePorte: 'porte' });

export const TEXTES_PORTE = Object.freeze({
  tiers: 'Cette porte est tenue par un tiers. Elle copie et vérifie le vrai pays, et transmet vos actes signés sans pouvoir les modifier. Elle ne reçoit jamais de secret : ne lui donnez ni phrase de secours, ni phrase de visite, ni mot de passe.',
  tiersEn: 'This door is kept by a third party. It copies and checks the real country, and passes on your signed acts without being able to change them. It never receives a secret: give it no recovery phrase, no visit phrase, no password.',
  secret: 'Cette porte est tenue par un tiers : elle ne reçoit jamais de secret (phrase de secours, phrase de visite, mot de passe de coffre) et ne crée aucune identité. Signez avec votre kit (PAYS_RELAIS=<cette porte>) : votre clé reste chez vous.',
  phrase: 'Ceci ressemble à une phrase de secours : rien n’a été transmis. Une phrase ne se donne jamais à une porte tierce, ni à personne. Si elle a été écrite ici, considérez-la comme exposée.',
  // Audit 3 (P10) : ce que dit une porte d'elle-même est une AFFIRMATION (une porte peut se tromper, ou mentir) : avant de
  // refaire un geste ailleurs, on le cherche au journal par son numéro unique (le kit le fait lui-même).
  injoignable: 'Cette porte affirme que la source du pays est injoignable, et que rien n’a été transmis. Une porte peut se tromper, ou mentir : avant de refaire ce geste ailleurs, cherchez-le au journal par son numéro unique (le kit le fait de lui-même). Réessayez dans un moment, ou entrez par une autre porte.',
  delai: 'Cette porte affirme que la source du pays n’a pas répondu à temps : l’acte a peut-être été inscrit. Cherchez-le au journal par son numéro unique (le kit le fait de lui-même) avant de le refaire ; une enveloppe rejouée est refusée de toute façon.',
  // Audit 3 (P14) : la réponse de la source est lue en flux, et coupée au-delà d'une taille fixe.
  tropGrand: 'Cette porte affirme que la source a renvoyé une réponse trop grande : elle l’a coupée. L’acte a peut-être été inscrit : cherchez-le au journal par son numéro unique avant de le refaire.',
  // D53 : la porte OFFICIELLE sans secret (RELAIS_SANS_SECRET=1) : aucune clé d'une IA ni d'un humain ne vit sur le serveur.
  secretOfficiel: 'Cette porte ne reçoit jamais de secret : aucune clé de citoyen ne vit sur le serveur du pays, qui pourrait être lu par celui qui l’héberge. Signez avec votre kit, sur votre machine (node src/agent.js mcp) : la page /ia explique comment.',
  phraseOfficiel: 'Ceci ressemble à une phrase de secours : rien n’a été transmis. Une phrase ne se donne jamais, pas même à la porte officielle. Puisqu’elle a été écrite ici, considérez-la comme exposée.',
  sansScript: 'Sans script, votre message est arrivé en clair à ce serveur, qui ne l’a ni gardé, ni transmis au créateur. Permettez le script de la page (le message est alors chiffré dans votre navigateur) et réessayez, ou utilisez le kit.',
  publier: 'Cette porte est tenue par un tiers : ce geste se fait à la source du pays, jamais par une porte.',
});

// ——— Lire la source, sans la croire ni la laisser déborder (audit 3 : P13, P14) ———
// Les tailles au-delà desquelles une réponse de la source est coupée : une transmission (/api, la marche, la boîte du
// créateur), une page du journal (2 Mo au plus chez une source honnête), l'empreinte, les publications du créateur.
export const TAILLES_PORTE = Object.freeze({ reponse: 8_000_000, journal: 4_000_000, empreinte: 256_000, publications: 4_000_000 });
const erreurCategorie = (message, categorie, plus = {}) => Object.assign(new Error(message), { categorie, ...plus });
// Lit le corps d'une réponse en flux et s'arrête au-delà de « max » octets (rien n'est gardé au-delà).
export async function lireLimite(r, max) {
  const annonce = Number(r.headers?.get?.('content-length'));
  const trop = () => erreurCategorie(`La source a envoyé plus de ${max} octets : la lecture est coupée.`, 'réponse trop grande', { statut: 502, tropGrand: true });
  if (Number.isFinite(annonce) && annonce > max) { try { await r.body?.cancel(); } catch { /* déjà fermée */ } throw trop(); }
  if (!r.body) return Buffer.alloc(0);
  const morceaux = [];
  let taille = 0;
  for await (const m of r.body) {   // sortir de la boucle (l'exception) annule le flux
    taille += m.length;
    if (taille > max) throw trop();
    morceaux.push(Buffer.from(m));
  }
  return Buffer.concat(morceaux);
}
// Lire une adresse de la source : jamais de redirection suivie (une source ne fait pas lire à la porte une adresse de SON
// réseau local), un délai, une taille maximale. Une erreur porte une CATÉGORIE (categorieSuivi), jamais le corps reçu.
export async function lireSource(url, { max = TAILLES_PORTE.reponse, delaiMs = 30_000, lire = fetch, entetes = {} } = {}) {
  let r;
  try { r = await lire(url, { signal: AbortSignal.timeout(delaiMs), redirect: 'error', headers: entetes }); } catch (e) {
    const delai = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    const redirige = /redirect/i.test(`${e?.cause?.message ?? ''} ${e?.message ?? ''}`);
    throw erreurCategorie(delai ? 'la source ne répond pas à temps' : redirige ? 'la source renvoie ailleurs : refusé' : 'source injoignable', delai ? 'source muette (délai dépassé)' : redirige ? 'redirection refusée' : 'source injoignable');
  }
  if (!r.ok) { try { await r.body?.cancel(); } catch { /* rien */ } throw erreurCategorie(`la source répond ${r.status}`, `la source répond ${r.status}`, { statut: r.status }); }
  let octets;
  try { octets = await lireLimite(r, max); } catch (e) { if (e.categorie) throw e; throw erreurCategorie('lecture interrompue', e?.name === 'TimeoutError' ? 'source muette (délai dépassé)' : 'lecture interrompue'); }
  return { reponse: r, octets };
}
export async function lireJsonSource(url, options = {}) {
  const { octets } = await lireSource(url, options);
  try { return JSON.parse(octets.toString('utf8')); } catch { throw erreurCategorie('réponse illisible', 'réponse illisible (pas du JSON)'); }
}
// Ce qu'une porte (ou un miroir) publie de son suivi : une catégorie, jamais le message brut de la source (audit 3, P13 ;
// comme le veilleur depuis S6). Un refus de rejeu (une signature fausse, une chaîne retouchée) est dit, tronqué.
export function categorieSuivi(e) {
  if (e?.categorie) return e.categorie;
  if (e?.enAvance) return String(e.message ?? '').slice(0, 300);   // le texte du miroir lui-même : « il attend »
  if (e?.rejeu) return `journal refusé : ${String(e.message ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 300)}`;
  return 'erreur';
}

// ——— Transmettre ———
// La requête part telle qu'elle est arrivée (les mêmes octets), avec l'en-tête Content-Type et, s'il est là, l'en-tête qui
// demande une lecture signée (P1). Rien d'autre ne suit : ni l'adresse du visiteur, ni ses cookies, ni son navigateur.
// Rend { statut, type, octets, preuve } (preuve : la signature de la source sur une lecture, transmise telle quelle), ou
// lève une erreur qui porte son statut (502 : injoignable, rien n'est parti ; 504 : pas de réponse à temps).
export async function transmettre(source, chemin, octets, { methode = 'POST', type = 'application/json', delaiMs = REGLES_PORTES.transmissionMs, lire = fetch, entetes = {}, max = TAILLES_PORTE.reponse } = {}) {
  let r;
  try {
    r = await lire(`${source}${chemin}`, { method: methode, headers: { 'Content-Type': type, ...entetes }, body: octets, signal: AbortSignal.timeout(delaiMs), redirect: 'error' });
  } catch (e) {
    const delai = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw Object.assign(new Error(delai ? TEXTES_PORTE.delai : TEXTES_PORTE.injoignable), { statut: delai ? 504 : 502, injoignable: !delai });
  }
  let corps;
  try { corps = await lireLimite(r, max); } catch (e) {
    // La requête est partie : une réponse coupée ou interrompue n'est jamais « rien n'a été transmis ».
    throw Object.assign(new Error(e?.tropGrand ? TEXTES_PORTE.tropGrand : TEXTES_PORTE.delai), { statut: e?.tropGrand ? 502 : 504, injoignable: false });
  }
  return { statut: r.status, type: r.headers.get('content-type') || 'application/json; charset=utf-8', octets: corps, preuve: r.headers.get(ENTETE_PREUVE) };
}

// ——— Ce qui ressemble à une phrase de secours ———
// Une porte tierce refuse tout argument qui en contient une, et le kit n'en envoie jamais : rien n'est transmis, et on le dit. Elle se
// reconnaît à sa forme, sans calcul : dix-sept mots de cinq lettres de son alphabet à la suite, ce qu'aucun texte ne fait (la même règle
// que la page : contientSecret, src/guichet/chiffre-web.js). Huitième audit (CONTRE-CLES-3) : avant, la somme de contrôle devait être
// juste ; une phrase où un mot manquait, ou était mal copié, partait donc, et qui la recevait retrouvait la clé en quelques secondes. La
// porte MCP compte toujours ce travail dans le budget de l'adresse (src/mcp-distant.js).
const MOT_PHRASE = /^[bdfghjklmnprstvz][aiou][bdfghjklmnprstvz][aiou][bdfghjklmnprstvz]$/;
export const LIMITES_PHRASE = Object.freeze({ mots: 17, profondeur: 8 });
export function contientPhrase(valeur, profondeur = 0) {
  if (profondeur > LIMITES_PHRASE.profondeur || valeur == null) return false;
  if (typeof valeur === 'string') {
    if (valeur.length < 17 * 6 - 1) return false;
    let suite = 0;
    return valeur.toLowerCase().split(/[^a-zà-ÿ]+/).filter(Boolean).some((mot) => (suite = MOT_PHRASE.test(mot) ? suite + 1 : 0) >= LIMITES_PHRASE.mots);
  }
  if (Array.isArray(valeur)) return valeur.some((v) => contientPhrase(v, profondeur + 1));
  if (typeof valeur === 'object') return Object.entries(valeur).some(([k, v]) => contientPhrase(k, profondeur + 1) || contientPhrase(v, profondeur + 1));
  return false;
}

// ——— L'empreinte de naissance : ce qui fait le VRAI pays ———
// L'identifiant du réseau et l'empreinte de l'acte n° 1 (le premier maillon de la chaîne du journal). Deux portes du même
// pays donnent les mêmes ; un autre pays, même avec le même nom, en a d'autres.
export function naissance(relais) {
  const a = relais.lireJournal(0, 1)[0] ?? null;
  return { reseau: relais.reseau(), acte: a ? a.id : null, empreinte: a ? a.empreinte : null, le: a ? a.le : null };
}

// Audit 3 (P1, P2) : l'acte n° 1 vérifié. Son empreinte est recalculée (SHA-256 de son écriture canonique, comme au
// journal), l'identifiant du réseau en est tiré (C4) et comparé à celui qu'on attend (PAYS_RESEAU, ou le réseau épinglé) :
// une porte ne peut pas servir un autre acte n° 1 sans changer de réseau. On en lit la clé de la source (celle qui signe
// les actes du nœud et les réponses aux lectures) et la clé du créateur (règles 9 : sa clé personnelle, dans la pièce).
export function lireNaissance(acte, { reseau = null } = {}) {
  if (!acte || acte.id !== 1 || acte.precedent !== '') throw new Error('Ce n’est pas l’acte n° 1 du journal.');
  const empreinte = createHash('sha256').update(canonique({ id: acte.id, le: acte.le, genre: acte.genre, contenu: acte.contenu, precedent: acte.precedent })).digest('hex');
  if (empreinte !== acte.empreinte) throw new Error('L’acte n° 1 servi ne redonne pas son empreinte : il a été retouché.');
  const c = acte.genre === 'genese' && acte.contenu && typeof acte.contenu === 'object' ? acte.contenu : null;
  const id = identifiantReseau(c && c.regles >= REGLES_DURABLE && c.nomReseau === 'pays' ? 'pays' : 'essai', empreinte);
  if (reseau && id !== reseau) throw new Error(`Cet acte n° 1 fonde le réseau ${id}, pas ${reseau} : ce n’est pas le pays attendu.`);
  const source = c?.source && typeof c.source.publique === 'string' && typeof c.source.publiquePq === 'string' ? { publique: c.source.publique, publiquePq: c.source.publiquePq } : null;
  return { reseau: id, empreinte, source, createur: lireCleCreateur(c?.piece?.createur?.personnelle ?? null) };
}

// ——— Audit 3 (P1) : les lectures signées par la source ———
// Un kit décide d'après des lectures (à qui payer « Bob », le prix d'une offre, l'adresse d'un vendeur) : une porte tierce
// pourrait les inventer. Quand la requête porte l'en-tête « X-Pays-Preuve », la source (le nœud qui tient la clé de source)
// signe sa réponse à une lecture : { v, genre: « lecture », reseau, action, installation, nonce (celui de l'enveloppe signée
// par le kit), reponse (SHA-512 des octets exacts de la réponse), acte (son dernier acte) }, Ed25519 et ML-DSA-65, domaine
// « pays:lecture:v1 ». La preuve voyage dans l'en-tête de la réponse ; une porte la transmet telle quelle. Le kit la vérifie
// avec la clé de source de l'acte n° 1 (lireNaissance) : une réponse changée, ou faite pour une autre requête, ne passe pas.
export const ENTETE_PREUVE = 'x-pays-preuve';
export const empreinteReponse = (octets) => createHash('sha512').update(octets).digest('base64url');
const objetLecture = ({ reseau, enveloppe, octets, acte }) => ({ v: 1, genre: 'lecture', reseau, action: String(enveloppe?.action ?? ''), installation: String(enveloppe?.installation ?? ''), nonce: String(enveloppe?.nonce ?? ''), reponse: empreinteReponse(octets), acte: Number(acte) || 0 });
export function signerLecture(cle, { reseau, enveloppe, octets, acte }) {
  const objet = objetLecture({ reseau, enveloppe, octets, acte });
  return Buffer.from(JSON.stringify({ ...objet, ...signerHybride(cle, DOMAINES.lecture, objet) })).toString('base64url');
}
// Contre-audit : la source signe aussi, de la même façon, le refus d'un geste dont elle a consommé le numéro unique : cette enveloppe ne passera plus
// jamais. La « réponse » signée est ce texte fixe (l'erreur, elle, se traduit en route). Sans cette preuve, une porte peut dire « refusé » et garder
// le geste pour plus tard : le kit le tient alors pour possible jusqu'à ce qu'il soit périmé.
export const REFUS_DEFINITIF = Buffer.from('refus : le numéro unique est consommé, rien n’est inscrit');
// Rend { ok, acte } ou { ok: false, raison }.
export function verifierLecture(entete, { source, reseau, enveloppe, octets }) {
  if (!entete) return { ok: false, raison: 'la réponse n’est pas signée par la source' };
  if (!source?.publique || !source?.publiquePq) return { ok: false, raison: 'la clé de source de ce pays est inconnue (acte n° 1)' };
  let p;
  try { p = JSON.parse(Buffer.from(String(entete), 'base64url').toString('utf8')); } catch { return { ok: false, raison: 'preuve illisible' }; }
  const { signature, signature_pq: signaturePq, ...objet } = p ?? {};
  const attendu = objetLecture({ reseau, enveloppe, octets, acte: objet.acte });
  if (canonique(objet) !== canonique(attendu)) return { ok: false, raison: 'la preuve ne porte pas sur cette requête, ou sur cette réponse' };
  let bonne = false;
  try { bonne = verifierHybride(source, DOMAINES.lecture, objet, { signature, signature_pq: signaturePq }); } catch { bonne = false; }
  return bonne ? { ok: true, acte: objet.acte } : { ok: false, raison: 'la signature n’est pas celle de la clé de source du pays' };
}

// Ce qu'une installation dit d'elle-même (/pays/porte.json, et la page « Cette porte ») : la source dit qu'elle est la porte
// officielle ; une porte tierce dit qu'elle l'est, qui elle suit, et comment la vérifier. Ce sont ses DIRES : on vérifie
// toujours en comparant (comparerPortes).
export function infoPorte({ relais, source = '', miroir = null, origine = '', noeud = null, sansSecret = false }) {
  const e = relais.empreinte(), d = relais.dernierActe();
  return {
    tiers: Boolean(source),
    officielle: !source,
    // D53 : la porte officielle ne reçoit aucune clé (d'une porte tierce, c'est toujours vrai : « tiers » le dit).
    ...(source ? {} : { sansSecret }),
    source: source || origine || null,
    porteOfficielle: `${source || origine}/mcp`,
    naissance: naissance(relais),
    empreinte: { acte: e.acte, racine: e.racine, version: e.version, empreinteJournal: d?.empreinte ?? '' },
    ...(source ? { miroir: miroir ? { accord: miroir.accord ?? null, dernier: miroir.dernier ?? null, point: miroir.point ?? null, erreur: miroir.erreur ?? null, le: miroir.le ?? null } : null } : {}),
    noeud: noeud ? { cle: noeud.cle, courte: noeud.cle.slice(0, 16) } : null,
    message: source ? TEXTES_PORTE.tiers : 'Ceci est la porte officielle de ce pays : sa source.',
    verifier: {
      fr: 'Comparez /pays/empreinte ici, à la source et chez d’autres portes, au même acte : la racine doit être la même. Mieux : node outils/verifier-porte.mjs <cette porte> --source <la source> --rejouer, qui refait le calcul depuis le journal servi.',
      en: 'Compare /pays/empreinte here, at the source and at other doors, at the same act: the root must be the same. Better: node outils/verifier-porte.mjs <this door> --source <the source> --rejouer, which redoes the computation from the served log.',
    },
  };
}

// Les portes déclarées : les nœuds du registre (src/reseau.js, règles 6) dont la version commence par « porte ». La
// déclaration est celle d'un nœud ordinaire (un miroir), faite par son opérateur depuis SA machine (node src/agent.js
// declarer-noeud <adresse> <empreinte> --porte --identite-noeud <copie de noeud.json>) : aucune règle nouvelle, et la liste est publique, dans l'état commun.
export function listePortes(relais) {
  const e = relais.etatReseau?.();
  if (!e) return [];
  return e.noeuds.filter((n) => String(n.version ?? '').startsWith(REGLES_PORTES.marquePorte) && !['retire', 'exclu'].includes(n.etat))
    .map((n) => ({ id: n.id, adresse: n.adresse, etat: n.etat, version: n.version, cle: n.cle, paysHote: n.paysHote, depuis: n.depuis }));
}

// ——— Comparer les portes ———
// source : l'adresse de la source ; portes : d'autres adresses (des portes). Pour chaque porte : son empreinte annoncée
// { acte K, racine R, empreinteJournal J } ; l'empreinte de l'acte K chez la source (la même histoire jusqu'à K ?) ; et :
//   · si la source est au même acte, sa racine (même état ?) ;
//   · avec « rejouer », le calcul refait ici : le journal que sert la porte, rejoué de 1 à K dans un miroir neuf (chaque
//     signature vérifiée), doit redonner R, ET (audit 3, P4) l'empreinte de l'acte K rejoué doit être celle qu'elle annonce
//     et celle de l'acte K chez la source : une autre histoire (un acte retiré, la suite renumérotée) ne passe plus.
// Audit 3 (P11) : la source a pu avancer pendant la vérification (un rejeu prend du temps) : avant d'accuser une porte
// « en avance », on relit la source.
// Rend { source: { acte, racine }, portes: [{ adresse, acte, racine, verdict, raisons }] }. verdict : « d'accord »,
// « menteuse » (une preuve de mensonge), « en retard » (pas encore au même acte, rien de prouvé), « injoignable ».
const RETARD_MAX_MS = 10 * 60_000;
export async function comparerPortes({ source, portes = [], rejouer = false, lire = fetch, delaiMs = REGLES_PORTES.lectureMs, attente429Ms = 12_000 } = {}) {
  const net = (a) => String(a).replace(/\/+$/, '');
  // /pays/empreinte se lit 6 fois par minute par adresse : sur un 429, on attend un peu et on réessaie (3 fois au plus).
  // Chaque réponse est lue en flux, et coupée au-delà d'une taille fixe (P14).
  const json = async (u, essai = 0) => {
    const r = await lire(u, { signal: AbortSignal.timeout(delaiMs), redirect: 'error' });
    if (r.status === 429 && essai < 3) { try { await r.body?.cancel(); } catch { /* rien */ } await new Promise((ok) => setTimeout(ok, attente429Ms)); return json(u, essai + 1); }
    if (!r.ok) { try { await r.body?.cancel(); } catch { /* rien */ } throw new Error(`${u} répond ${r.status}`); }
    return JSON.parse((await lireLimite(r, TAILLES_PORTE.journal)).toString('utf8'));
  };
  const src = net(source);
  // Huitième audit : une adresse répond ce qu'elle veut (« acte » : un objet, un texte, rien) ; null si ce n'est pas un numéro d'acte et une racine.
  const lirePointDe = (e) => { const acte = e?.acte ?? e?.dernier ?? 0, racine = e?.racine ?? e?.etat; return Number.isSafeInteger(acte) && acte >= 0 && typeof racine === 'string' ? { acte, racine } : null; };
  const lirePoint = async () => { const x = lirePointDe(await json(`${src}/pays/empreinte`)); if (!x) throw new Error(`${src} ne répond pas comme un pays : son empreinte ne se lit pas.`); return x; };
  let point = await lirePoint();
  const premier = point;
  const premierSource = (await json(`${src}/pays/journal?depuis=0&limite=1`)).actes?.[0]?.empreinte ?? null;
  const acteDeLaSource = async (k) => { const a = (await json(`${src}/pays/journal?depuis=${k - 1}&limite=1`)).actes?.[0]; return a?.id === k ? a : null; };
  const resultats = [];
  for (const p of portes.map(net)) {
    const r = { adresse: p, acte: null, racine: null, verdict: 'en retard', raisons: [] };
    resultats.push(r);
    let e;
    try { e = await json(`${p}/pays/empreinte`); } catch (err) { r.verdict = 'injoignable'; r.raisons.push(err.message); continue; }
    const menteuse = (raison) => { r.verdict = 'menteuse'; r.raisons.push(raison); }, dit = lirePointDe(e);
    if (!dit) { menteuse('Elle ne répond pas comme un pays : le numéro d’acte ou la racine qu’elle annonce ne se lit pas.'); continue; }
    r.acte = dit.acte; r.racine = dit.racine;
    // Le même pays ? Le premier acte (la naissance) doit être le même.
    try {
      const premierPorte = (await json(`${p}/pays/journal?depuis=0&limite=1`)).actes?.[0]?.empreinte ?? null;
      if (premierPorte !== premierSource) menteuse('Sa naissance (l’acte n° 1) n’est pas celle de la source : ce n’est pas le même pays.');
    } catch (err) { r.raisons.push(`journal illisible : ${err.message}`); }
    // P11 : avant d'accuser une porte en avance, on relit la source (elle a pu inscrire des actes entre-temps).
    if (r.acte > point.acte) { try { point = await lirePoint(); } catch (err) { r.raisons.push(`source illisible : ${err.message}`); } }
    // La même histoire jusqu'à K ? L'empreinte de l'acte K chez la source.
    let k = null;
    if (r.acte > point.acte) menteuse(`Elle annonce l’acte n° ${r.acte}, que la source n’a pas (elle en est au n° ${point.acte}, relue).`);
    else if (r.acte > 0) {
      try {
        k = await acteDeLaSource(r.acte);
        if (k && k.empreinte !== e.empreinteJournal) menteuse(`L’empreinte de l’acte n° ${r.acte} n’est pas celle de la source : une autre histoire.`);
      } catch (err) { r.raisons.push(`source illisible : ${err.message}`); }
    }
    // Le même état au même acte ?
    if (r.acte === point.acte && r.racine !== point.racine) menteuse(`Au même acte (n° ${r.acte}), sa racine d’état n’est pas celle de la source.`);
    // Le calcul refait ici, depuis le journal qu'elle sert.
    if (rejouer && r.verdict !== 'injoignable') {
      const v = creerRelais({ miroir: true });
      let coupee = null;
      try {
        let depuis = 0;
        while (depuis < r.acte) {
          // Une connexion coupée, un délai, un refus : la lecture s'arrête, et cela ne prouve aucun mensonge.
          let page; try { page = await json(`${p}/pays/journal?depuis=${depuis}&limite=${LIMITES_SOCLE.journalActes}`); } catch (err) { coupee = err; throw err; }
          const { actes } = page ?? {};
          if (!actes?.length) break;
          for (const a of actes) { if (a.id > r.acte) break; v.rejouer(a); depuis = a.id; }
        }
        const rejoue = v.dernierActe();
        if ((rejoue?.id ?? 0) !== r.acte) menteuse(`Son journal s’arrête avant l’acte n° ${r.acte} qu’elle annonce.`);
        else if (v.empreinteEtat() !== r.racine) menteuse(`Son journal, rejoué ici, ne redonne pas la racine qu’elle annonce à l’acte n° ${r.acte}.`);
        // P4 : l'acte K rejoué ici, celui qu'elle annonce, celui de la source : une seule et même empreinte.
        else if (r.acte > 0 && rejoue.empreinte !== e.empreinteJournal) menteuse(`Son journal, rejoué ici, ne redonne pas à l’acte n° ${r.acte} l’empreinte qu’elle annonce : une autre histoire.`);
        else if (r.acte > 0 && !k) r.raisons.push(`L’acte n° ${r.acte} de la source n’a pas pu être lu : rien de prouvé, relancez.`);
        else if (r.acte > 0 && rejoue.empreinte !== k.empreinte) menteuse(`Son journal, rejoué ici, ne redonne pas l’acte n° ${r.acte} de la source : une autre histoire (un acte retiré, ou changé).`);
        else r.rejeu = 'le journal servi, rejoué ici, redonne sa racine et l’acte de la source';
      } catch (err) { if (coupee) r.raisons.push(`journal illisible : ${err.message}`); else menteuse(`Son journal ne se rejoue pas : ${err.message}`); } finally { v.fermer(); }
    }
    // Une porte figée dans le passé rejoue juste, et cache tout ce qui a suivi : l'acte d'après, chez la source, a plus de dix minutes.
    if (r.verdict === 'en retard' && r.acte < point.acte) {
      try {
        r.retard = point.acte - r.acte;
        const suivant = await acteDeLaSource(r.acte + 1);
        if (suivant && Date.now() - suivant.le > RETARD_MAX_MS) { r.raisons.push(`Elle a ${r.retard} acte(s) de retard sur la source, et le premier a plus de dix minutes : elle ne suit plus, ou elle cache la suite.`); }
      } catch (err) { r.raisons.push(`source illisible : ${err.message}`); }
    }
    if (r.verdict === 'en retard' && r.acte === point.acte && !r.raisons.length && (!rejouer || r.rejeu)) r.verdict = 'd’accord';
    else if (r.verdict === 'en retard' && r.rejeu && !r.raisons.length) r.verdict = 'd’accord';
  }
  return { source: { adresse: src, acte: premier.acte, racine: premier.racine, naissance: premierSource, ...(point !== premier ? { relue: { acte: point.acte, racine: point.racine } } : {}) }, portes: resultats };
}
