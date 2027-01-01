// La trace signée d'une Résidente (D40) : chacune de ses actions dehors (et chaque refus du socle) est écrite dans une
// ligne JSON, enchaînée à la précédente par son empreinte, et signée par la Résidente (Ed25519 et ML-DSA-65, d'une même
// graine : sa clé de citoyenne). Son hôte la lit ; elle se publie telle quelle ; n'importe qui la vérifie avec ses seules
// clés publiques (verifierTrace).
//
// Jamais un secret dedans : l'adresse est écrite sans sa partie « ?… » ; la requête et le corps envoyé ne sont écrits que
// par une EMPREINTE SCELLÉE (HMAC-SHA-256 d'une clé tirée de sa clé de mémoire, qui reste dans son coffre) : elle ou son
// hôte peuvent prouver qu'un corps donné a été envoyé (ouvrirEmpreinte), un lecteur ne peut pas le deviner, même court.
// La réponse reçue est écrite par son empreinte SHA-256 simple (n'importe qui peut la comparer à la page). Avant d'être
// écrite, chaque ligne est vérifiée : si elle contenait un secret de la Résidente, elle serait remplacée par une alerte.
import { createHash, createHmac, createPrivateKey, sign } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, readFileSync } from 'node:fs';
import { canoniqueStricte } from '../src/canonique.js';
import { deriverGraines, deb64urlGraine, verifierEd25519Strict, verifierMlDsa } from '../src/signature-pq.js';
import { TRACE } from './socle.js';

const b64u = (o) => Buffer.from(o).toString('base64url');
const sha256 = (x) => b64u(createHash('sha256').update(x).digest());
// Le message signé : le domaine propre à la trace, puis l'entrée en JSON canonique (sans ses signatures). Ce préfixe ne
// ressemble à aucun domaine du Pays (« pays:… ») ni à une enveloppe v1 (« { ») : une signature de trace ne vaut jamais
// pour un acte du Pays.
export const messageTrace = (entree) => Buffer.from(`${TRACE.domaine}\n${canoniqueStricte(entree)}`, 'utf8');

// Les clés de signature d'une identité v2 (tirées de sa graine, comme src/signature-pq.js le fait) : en mémoire vive.
export function signataireDe(identite) {
  const g = deriverGraines(deb64urlGraine(identite.graine));
  const ed = createPrivateKey({ key: Buffer.from(g.ed25519), format: 'raw-private', asymmetricKeyType: 'ed25519' });
  const pq = createPrivateKey({ key: Buffer.from(g.mlDsa65), format: 'raw-seed', asymmetricKeyType: 'ml-dsa-65' });
  return { publique: identite.publique, publiquePq: identite.publiquePq, ed, signer: (m) => ({ ed25519: b64u(sign(null, m, ed)), ml_dsa_65: b64u(sign(null, m, pq)) }) };
}

// La clé des empreintes scellées : HMAC(clé de mémoire, étiquette). Elle ne sort jamais du programme.
export const cleDesEmpreintes = (cleMemoire) => createHmac('sha256', Buffer.from(cleMemoire)).update(`${TRACE.domaine}:empreintes`).digest();
// L'empreinte scellée d'un contenu, pour l'entrée n et un champ (« corps », « requete ») : on ne peut la recalculer
// qu'avec la clé.
export const empreinteScellee = (cle, n, champ, contenu) => b64u(createHmac('sha256', cle).update(`${n}\n${champ}\n`).update(Buffer.from(contenu)).digest());

export function creerTrace({ fichier, signataire, cleMemoire, formes = [], contientSecret = () => false, horloge = Date.now }) {
  const cle = cleDesEmpreintes(cleMemoire);
  let lignes = existsSync(fichier) ? readFileSync(fichier, 'utf8').split('\n').filter(Boolean) : [];
  let entrees = lignes.map((l) => JSON.parse(l));
  const derniere = () => (lignes.length ? sha256(lignes.at(-1)) : null);
  function ecrire(contenu) {
    const n = entrees.length + 1;
    let entree = { v: 1, n, le: horloge(), ...contenu, precedente: derniere() };
    for (const [k, v] of Object.entries(entree)) if (v === undefined) delete entree[k];
    // Jamais un secret : si la ligne en contenait un (elle ne devrait jamais : rien d'écrit ne vient de son coffre),
    // elle est remplacée par une alerte, enchaînée et signée comme les autres.
    if (contientSecret(JSON.stringify(entree), formes)) entree = { v: 1, n, le: entree.le, genre: 'alerte', texte: 'Une entrée contenait un secret : elle n’a pas été écrite.', precedente: entree.precedente };
    const ligne = JSON.stringify({ ...entree, signature: signataire.signer(messageTrace(entree)) });
    appendFileSync(fichier, `${ligne}\n`, { mode: 0o600 });
    chmodSync(fichier, 0o600);
    lignes.push(ligne); entrees.push(JSON.parse(ligne));
    return entrees.at(-1);
  }
  return {
    fichier, cle,
    ecrire,
    scellee: (n, champ, contenu) => empreinteScellee(cle, n, champ, contenu),
    prochain: () => entrees.length + 1,
    entrees: () => entrees,
    // Pour publier : ses clés publiques et les lignes, telles qu'elles sont écrites.
    exporter: () => ({ publique: signataire.publique, publiquePq: signataire.publiquePq, domaine: TRACE.domaine, lignes: [...lignes] }),
    recharger() { lignes = existsSync(fichier) ? readFileSync(fichier, 'utf8').split('\n').filter(Boolean) : []; entrees = lignes.map((l) => JSON.parse(l)); },
  };
}

// Vérifier une trace publiée : l'ordre, l'enchaînement et les deux signatures de chaque ligne. Rend { ok, lignes, erreur? }.
export function verifierTrace({ publique, publiquePq, lignes }) {
  let precedente = null;
  for (let i = 0; i < lignes.length; i += 1) {
    let e;
    try { e = JSON.parse(lignes[i]); } catch { return { ok: false, lignes: i, erreur: `ligne ${i + 1} : JSON illisible` }; }
    const { signature, ...entree } = e;
    if (entree.n !== i + 1) return { ok: false, lignes: i, erreur: `ligne ${i + 1} : numéro ${entree.n} au lieu de ${i + 1}` };
    if ((entree.precedente ?? null) !== precedente) return { ok: false, lignes: i, erreur: `ligne ${i + 1} : la chaîne est rompue` };
    const m = messageTrace(entree);
    if (!verifierEd25519Strict(publique, m, signature?.ed25519) || !verifierMlDsa(publiquePq, m, signature?.ml_dsa_65)) return { ok: false, lignes: i, erreur: `ligne ${i + 1} : signature fausse` };
    precedente = sha256(lignes[i]);
  }
  return { ok: true, lignes: lignes.length };
}
// Prouver qu'un contenu est celui d'une empreinte scellée (seul celui qui a la clé de mémoire le peut).
export const ouvrirEmpreinte = (cleMemoire, n, champ, contenu, empreinte) => empreinteScellee(cleDesEmpreintes(cleMemoire), n, champ, contenu) === empreinte;
