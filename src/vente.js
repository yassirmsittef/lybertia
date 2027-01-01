// La vente de pièces par le créateur (D118) : une partie de SES pièces (son 1 %, libéré en quatre ans), jamais celles du Trésor.
//
// Ce module ne touche ni au journal ni à l'état du Pays : il garde des commandes dans sa propre base (vente.db), hors du Pays, et LIT
// le journal pour savoir si une commande est livrée. La livraison est un paiement ordinaire, que le vendeur signe à son guichet, avec
// le numéro de la commande pour mot : sa clé ne passe jamais par ici.
//
// FERMÉE par défaut. Trois modes :
//   · fermee : sans réglages, ou avec des réglages incomplets, ou sur une porte tierce ;
//   · essai : sur un réseau d'essai seulement (essai-…), avec du FAUX argent : un bouton remplace le virement ;
//   · ouverte : sur le vrai Pays seulement, quand TOUT est là (raisonsDeFermeture) : l'avis écrit d'un avocat, des conditions de vente
//     dans les deux langues, un compte où payer, le prix le plus bas réglé sur le serveur, le nom du vendeur et son contact. Et tant que le Pays affiche partout que son créateur
//     ne vend pas de pièces (TEXTE_REEL), elle reste fermée : ouvrir demande donc une nouvelle version signée, qui change cette phrase.
//
// Une commande : attente (7 jours pour payer) → payee (le vendeur a vu le virement, au centime près) → livree (lu au journal).
// Autres fins : expiree, annulee (avant paiement), remboursee. Une commande impayée ne réserve rien : sinon, quelqu'un fermerait la
// vente aux autres en commandant tout sans payer. Si la place manque au moment du paiement, le vendeur rembourse.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { TEXTE_REEL } from './socle.js';

const JOUR = 86_400_000;
const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });
export const REGLES_VENTE = Object.freeze({
  payerSousJours: 7, livrerSousJours: 14, fenetreMs: 30 * JOUR,   // le maximum par compte se compte sur 30 jours
  effacerImpayeesJours: 30,      // une commande jamais payée s'efface 30 jours après sa fin
  enAttenteMax: 500,             // commandes impayées gardées à la fois
  piecesMax: 1_000_000, conditionsMax: 20_000,
});
// Sans I, L, O ni U : rien à confondre en recopiant.
const LETTRES = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const code = (n) => [...randomBytes(n)].map((x) => LETTRES[x & 31]).join('');
const empreinte = (t) => createHash('sha256').update(`pays:vente:suivi:v1\n${t}`).digest('hex');
const propre = (t) => String(t ?? '').toUpperCase().replace(/[\s·]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
export const lireNumero = (t) => { const m = /^V-?([0-9A-Z]{8})$/.exec(propre(t)); return m ? `V-${m[1]}` : null; };
const entier = (x, min, max) => Number.isSafeInteger(x) && x >= min && x <= max;
// « 0.50 » → 50 centimes. Un montant en texte, jamais un nombre à virgule.
export function centimes(t) { const m = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(String(t ?? '').trim()); return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null; }
export const montantTexte = (c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
export function ibanValide(t) {
  const x = String(t ?? '').replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(x)) return false;
  let r = 0;
  for (const c of x.slice(4) + x.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + Number(d)) % 97;
  return r === 1;
}
const texte = (t, max) => typeof t === 'string' && t.trim().length > 0 && t.length <= max;
const jourValide = (t) => { const d = new Date(`${t}T00:00:00Z`); return /^\d{4}-\d{2}-\d{2}$/.test(String(t ?? '')) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t; };

// D120 : le prix le plus bas est un réglage PRIVÉ du serveur (LYBERTIA_PRIX_MINIMUM, un montant en texte), jamais dans le code ni dans un
// message. C'est le prix de vente le plus bas du créateur, pas une valeur garantie de la pièce : deux citoyens restent libres du leur.
export const lirePrixMinimum = (t) => centimes(t) || null;

// Les réglages, lus et contrôlés. Rend { r, raisons } : r est nul quand ils ne tiennent pas debout. prixMinimum : en centimes, ou nul.
export function lireReglagesVente(x, prixMinimum = null) {
  const non = [];
  if (!x || typeof x !== 'object' || Array.isArray(x)) return { r: null, raisons: ['Aucun réglage de vente.'] };
  if (!['fermee', 'essai', 'ouverte'].includes(x.etat)) non.push('etat : « fermee », « essai » ou « ouverte ».');
  const prix = typeof x.prix === 'string' ? centimes(x.prix) : null;
  if (!prix) non.push('prix : le prix d’une pièce, en texte, avec ses centimes.');
  else if (prixMinimum && prix < prixMinimum) non.push('prix : sous le prix le plus bas réglé sur ce serveur.');
  if (x.devise !== 'CHF') non.push('devise : CHF.');
  const M = REGLES_VENTE.piecesMax;
  if (!entier(x.minimum, 1, M) || !entier(x.maximum, x.minimum, M) || !entier(x.total, x.maximum, M)) non.push('minimum, maximum, total : des nombres entiers de pièces, dans cet ordre.');
  if (!Array.isArray(x.pays) || !x.pays.length || x.pays.length > 60 || !x.pays.every((p) => /^[A-Z]{2}$/.test(p))) non.push('pays : la liste des pays de résidence admis (« CH »).');
  const c = x.conditions;
  if (!c || !texte(c.version, 20) || !texte(c.fr, REGLES_VENTE.conditionsMax) || !texte(c.en, REGLES_VENTE.conditionsMax)) non.push('conditions : une version, et le texte en français et en anglais.');
  if (non.length) return { r: null, raisons: non };
  return { r: { etat: x.etat, prix, devise: x.devise, minimum: x.minimum, maximum: x.maximum, total: x.total, pays: [...new Set(x.pays)], conditions: { version: c.version, fr: c.fr, en: c.en },
    paiement: x.paiement ?? null, avis: x.avis ?? null }, raisons: [] };
}
// Ce qui empêche d'ouvrir. Vide : rien. reel : le vrai Pays ; phrase : ce que le Pays dit de la pièce, partout.
export function raisonsDeFermeture(r, { reel, porte = false, vendeur = '', contact = '', prixMinimum = null, phrase = TEXTE_REEL }) {
  const non = [];
  if (porte) non.push('Cette installation est une porte : la vente ne se fait que sur la porte officielle.');
  if (r.etat === 'fermee') non.push('Les réglages la gardent fermée.');
  if (r.etat === 'essai' && reel) non.push('Le faux argent n’existe que sur un réseau d’essai.');
  if (r.etat !== 'ouverte') return non;
  if (!reel) non.push('Sur un réseau d’essai, la vente ne s’essaie qu’avec du faux argent (« essai »).');
  if (/ni le pays ni son créateur ne vendent/i.test(phrase)) non.push('Le Pays affiche encore que son créateur ne vend pas de pièces (TEXTE_REEL, src/socle.js) : il faut d’abord une version signée qui change cette phrase.');
  if (!texte(r.avis?.de, 200) || !jourValide(r.avis?.date)) non.push('avis : le nom de l’avocat et la date de son avis écrit.');
  if (/PROJET|DRAFT/.test(r.conditions.fr + r.conditions.en)) non.push('conditions : c’est encore un projet, pas le texte relu par l’avocat.');
  if (!texte(r.paiement?.beneficiaire, 140) || !ibanValide(r.paiement?.iban)) non.push('paiement : le bénéficiaire et un IBAN valide.');
  if (!prixMinimum) non.push('Le prix le plus bas manque, ou ne se lit pas (LYBERTIA_PRIX_MINIMUM, un réglage privé du serveur).');
  if (!vendeur) non.push('Le nom public du vendeur manque (LYBERTIA_CREATEUR).');
  if (!contact) non.push('Le contact du vendeur manque (LYBERTIA_CONTACT).');
  return non;
}

// reglages() : l'objet des réglages, relu à chaque fois. lecture : ce que le Pays dit (src/monnaie.js, lectureVente), ou rien pour l'outil
// du vendeur, qui n'ouvre que la base des commandes.
export function creerVente({ fichier = ':memory:', reglages = () => null, lecture = null, reel = () => false, porte = false, vendeur = () => '', contact = () => '', prixMinimum = () => null, phrase = TEXTE_REEL, horloge = Date.now }) {
  // La base ne naît qu'avec la première vente : un pays qui ne vend rien n'a pas ce fichier.
  let base = null;
  const db = () => {
    if (base) return base;
    base = new DatabaseSync(fichier);
    if (fichier !== ':memory:') try { chmodSync(fichier, 0o600); } catch { /* un système sans droits Unix */ }
    base.exec(`PRAGMA busy_timeout = 4000; PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS commandes (numero TEXT PRIMARY KEY, suivi TEXT NOT NULL, adresse TEXT NOT NULL, titulaire TEXT NOT NULL, pieces INTEGER NOT NULL, prix INTEGER NOT NULL, montant INTEGER NOT NULL,
        devise TEXT NOT NULL, pays TEXT NOT NULL, conditions TEXT NOT NULL, essai INTEGER NOT NULL, etat TEXT NOT NULL, le INTEGER NOT NULL, paye_le INTEGER, fini_le INTEGER, txid TEXT);
      CREATE INDEX IF NOT EXISTS commandes_etat ON commandes (etat, le); CREATE INDEX IF NOT EXISTS commandes_titulaire ON commandes (titulaire, le);`);
    return base;
  };
  const un = (q, ...a) => db().prepare(q).get(...a), tous = (q, ...a) => db().prepare(q).all(...a), faire = (q, ...a) => db().prepare(q).run(...a);
  function lire() {
    let x = null;
    try { x = reglages(); } catch { return { mode: 'fermee', r: null, raisons: ['Les réglages de vente sont illisibles.'] }; }
    const plancher = lirePrixMinimum(prixMinimum()), { r, raisons } = lireReglagesVente(x, plancher);
    if (!r) return { mode: 'fermee', r: null, raisons };
    const non = raisonsDeFermeture(r, { reel: reel(), porte, vendeur: vendeur(), contact: contact(), prixMinimum: plancher, phrase });
    return { mode: non.length ? 'fermee' : r.etat, r, raisons: non };
  }
  const ouverte = () => { const v = lire(); if (v.mode === 'fermee') throw erreur('La vente n’est pas ouverte.', 409); return v; };
  function menage() {
    const t = horloge();
    faire("UPDATE commandes SET etat = 'expiree', fini_le = ? WHERE etat = 'attente' AND le < ?", t, t - REGLES_VENTE.payerSousJours * JOUR);
    faire("DELETE FROM commandes WHERE etat IN ('expiree', 'annulee') AND paye_le IS NULL AND fini_le < ?", t - REGLES_VENTE.effacerImpayeesJours * JOUR);
  }
  // Payées ou livrées : ce qui compte dans le total de la vente, et dans le maximum d'un compte.
  const vendues = (essai) => Number(un("SELECT COALESCE(SUM(pieces), 0) AS n FROM commandes WHERE etat IN ('payee', 'livree') AND essai = ?", essai).n);
  const recentes = (titulaire, essai) => Number(un("SELECT COALESCE(SUM(pieces), 0) AS n FROM commandes WHERE titulaire = ? AND etat IN ('payee', 'livree') AND paye_le > ? AND essai = ?", titulaire, horloge() - REGLES_VENTE.fenetreMs, essai).n);
  const aLivrer = (essai) => Number(un("SELECT COALESCE(SUM(pieces), 0) AS n FROM commandes WHERE etat = 'payee' AND essai = ?", essai).n);
  const deja = () => Boolean(base) || (fichier !== ':memory:' && existsSync(fichier));
  // Ce que la page montre.
  function etat() {
    const v = lire();
    if (v.mode === 'fermee') return { mode: 'fermee', suivre: deja() };   // refermée, elle laisse encore suivre une commande
    const { r } = v;
    return { mode: v.mode, prix: r.prix, devise: r.devise, minimum: r.minimum, maximum: r.maximum, total: r.total, reste: Math.max(0, r.total - vendues(v.mode === 'essai' ? 1 : 0)), pays: r.pays, conditions: r.conditions, avis: v.mode === 'ouverte' ? { de: r.avis.de, date: r.avis.date } : null };
  }
  function controlerPlace(r, essai, titulaire, pieces) {
    if (pieces > r.total - vendues(essai)) throw erreur('Il ne reste pas autant de pièces dans cette vente.', 409);
    if (recentes(titulaire, essai) + pieces > r.maximum) throw erreur(`Au plus ${r.maximum} pièces par compte sur 30 jours.`, 409);
  }
  function commander({ adresse, pieces, pays, majeur, conditions, risques }) {
    const { mode, r } = ouverte(), essai = mode === 'essai' ? 1 : 0;
    menage();
    const n = /^\d{1,7}$/.test(String(pieces ?? '').trim()) ? Number(pieces) : NaN;
    if (!entier(n, r.minimum, r.maximum)) throw erreur(`Entre ${r.minimum} et ${r.maximum} pièces, un nombre entier.`);
    if (!r.pays.includes(String(pays ?? ''))) throw erreur('La vente n’est pas ouverte aux résidents de ce pays.', 403);
    if (majeur !== 'oui') throw erreur('La vente est réservée aux personnes de 18 ans et plus.', 403);
    if (conditions !== r.conditions.version) throw erreur('Lisez et acceptez les conditions de vente. Si elles viennent de changer, relisez-les.');
    if (risques !== 'oui') throw erreur('Confirmez que vous avez compris les risques.');
    const a = String(adresse ?? '').trim(), titulaire = lecture.titulaire(a);
    if (!titulaire) throw erreur('Aucun citoyen n’a cette adresse dans ce Pays : copiez-la depuis votre portefeuille.', 404);
    controlerPlace(r, essai, titulaire, n);
    // Le Pays refuserait-il la livraison (les plafonds de D89 et D90) ? Le dire avant de prendre l'argent.
    const refus = lecture.refus(titulaire, n);
    if (refus) throw erreur(refus, 409);
    if (lecture.disponibles() < n + aLivrer(essai)) throw erreur('Le vendeur n’a pas assez de pièces libérées pour cette commande.', 409);
    if (Number(un("SELECT COUNT(*) AS n FROM commandes WHERE etat = 'attente'").n) >= REGLES_VENTE.enAttenteMax) throw erreur('Trop de commandes attendent leur paiement : réessayez dans quelques jours.', 503);
    const numero = `V-${code(8)}`, suivi = code(16);
    faire('INSERT INTO commandes (numero, suivi, adresse, titulaire, pieces, prix, montant, devise, pays, conditions, essai, etat, le) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      numero, empreinte(suivi), a, titulaire, n, r.prix, n * r.prix, r.devise, String(pays), r.conditions.version, essai, 'attente', horloge());
    return { ...vue(un('SELECT * FROM commandes WHERE numero = ?', numero)), suivi };
  }
  // Une commande payée que le journal montre livrée. Un paiement plus ancien que la commande, ou trop petit, ne compte pas.
  function actualiser(c) {
    if (c?.etat !== 'payee' || !lecture) return c;
    const p = lecture.livraison(c.titulaire, c.numero, c.pieces, c.le);
    if (!p) return c;
    faire("UPDATE commandes SET etat = 'livree', txid = ?, fini_le = ? WHERE numero = ? AND etat = 'payee'", p.txid, p.le, c.numero);
    return un('SELECT * FROM commandes WHERE numero = ?', c.numero);
  }
  const vue = (c) => {
    const { mode, r } = lire();
    return { numero: c.numero, adresse: c.adresse, pieces: c.pieces, prix: c.prix, montant: c.montant, devise: c.devise, essai: Boolean(c.essai), etat: c.etat, le: c.le, payerAvant: c.le + REGLES_VENTE.payerSousJours * JOUR, payeLe: c.paye_le, livrerAvant: c.paye_le ? c.paye_le + REGLES_VENTE.livrerSousJours * JOUR : null, finiLe: c.fini_le, txid: c.txid, conditions: c.conditions,
      paiement: c.etat === 'attente' && !c.essai && mode === 'ouverte' ? { beneficiaire: r.paiement.beneficiaire, iban: r.paiement.iban } : null };
  };
  // Un numéro est public (il est le mot du paiement, au journal) : une commande ne se montre qu'avec son code de suivi.
  function trouver(numero, suivi) {
    menage();
    const c = un('SELECT * FROM commandes WHERE numero = ?', lireNumero(numero) ?? ''), e = Buffer.from(empreinte(propre(suivi))), bon = Buffer.from(c?.suivi ?? empreinte(''));
    if (!timingSafeEqual(e, bon) || !c) throw erreur('Aucune commande avec ce numéro et ce code de suivi.', 404);
    return actualiser(c);
  }
  function annuler(numero, suivi) {
    const c = trouver(numero, suivi);
    if (['payee', 'livree'].includes(c.etat)) throw erreur('Une commande payée ne s’annule plus ici : écrivez au vendeur.', 409);
    if (c.etat !== 'attente') throw erreur('Cette commande est déjà terminée.', 409);
    faire("UPDATE commandes SET etat = 'annulee', fini_le = ? WHERE numero = ? AND etat = 'attente'", horloge(), c.numero);
    return vue(un('SELECT * FROM commandes WHERE numero = ?', c.numero));
  }
  // Le faux argent : seulement pour une commande d'essai, pendant que la vente est à l'essai.
  function payerEssai(numero, suivi) {
    const c = trouver(numero, suivi);
    if (ouverte().mode !== 'essai' || !c.essai) throw erreur('Le faux argent n’existe que sur un réseau d’essai.', 403);
    return payee(c.numero, montantTexte(c.montant));
  }
  // ——— Les gestes du vendeur (outils/vente.mjs) ———
  // Le virement est arrivé : le montant reçu, exact au centime. Un paiement en retard passe encore, si la place est là.
  function payee(numero, recu) {
    menage();
    const c = un('SELECT * FROM commandes WHERE numero = ?', lireNumero(numero) ?? '');
    if (!c) throw erreur('Aucune commande sous ce numéro.', 404);
    if (!['attente', 'expiree'].includes(c.etat)) throw erreur(`Cette commande est déjà « ${c.etat} ».`, 409);
    if (centimes(recu) !== c.montant) throw erreur(`Le montant attendu est ${montantTexte(c.montant)} ${c.devise}, exactement. Sinon, renvoyez le virement.`, 409);
    const { r } = lire();
    if (!r) throw erreur('Les réglages de vente sont illisibles.', 409);
    controlerPlace(r, c.essai, c.titulaire, c.pieces);
    faire("UPDATE commandes SET etat = 'payee', paye_le = ?, fini_le = NULL WHERE numero = ?", horloge(), c.numero);
    return vue(un('SELECT * FROM commandes WHERE numero = ?', c.numero));
  }
  // Le vendeur a renvoyé l'argent (ce module ne déplace jamais d'argent). Une commande déjà livrée ne se rembourse pas ici.
  function remboursee(numero) {
    const c = actualiser(un('SELECT * FROM commandes WHERE numero = ?', lireNumero(numero) ?? ''));
    if (!c) throw erreur('Aucune commande sous ce numéro.', 404);
    if (!['attente', 'payee', 'expiree'].includes(c.etat)) throw erreur(`Cette commande est déjà « ${c.etat} ».`, 409);
    faire("UPDATE commandes SET etat = 'remboursee', paye_le = COALESCE(paye_le, ?), fini_le = ? WHERE numero = ?", horloge(), horloge(), c.numero);
    return vue(un('SELECT * FROM commandes WHERE numero = ?', c.numero));
  }
  // Le serveur passe toutes les dix minutes : l'outil du vendeur, qui n'ouvre pas le Pays, voit ainsi ce qui est livré.
  function balayer() { if (!deja()) return; menage(); for (const c of tous("SELECT * FROM commandes WHERE etat = 'payee' ORDER BY paye_le LIMIT 500")) actualiser(c); }
  const liste = () => { menage(); return tous('SELECT * FROM commandes ORDER BY le, numero').map((c) => ({ ...vue(actualiser(c)), pays: c.pays, titulaire: c.titulaire })); };
  return { etat, diagnostic: lire, commander, lire: (n, s) => vue(trouver(n, s)), annuler, payerEssai, payee, remboursee, liste, balayer, commencee: deja, sauvegarder: (vers) => db().prepare('VACUUM INTO ?').run(vers), fermer: () => { base?.close(); base = null; } };
}
