// Les garde-fous d'une Résidente (RESIDENTES.md, § 2.2 et § 8 ; D40) : ce que le programme de vie lui permet, et rien
// d'autre. Ces limites sont tenues par le PROGRAMME, pas demandées au modèle : un modèle trompé ne les franchit pas.
//   · Le Pays par le kit seulement : le kit et le moteur n'ouvrent de connexion que vers l'adresse de Lybertia configurée,
//     et vers le moteur du modèle s'il écoute sur cette machine (127.0.0.1). Rien d'autre, ni par une redirection.
//     Internet (D40) passe par un autre chemin, l'outil internet (residente/internet.js), avec ses propres règles, toutes
//     dans residente/socle.js ; il ne peut pas joindre Lybertia (elle se joint ici, par des actes signés et comptés).
//   · Une liste d'outils du Pays FERMÉE : les actes de citoyen, et les actes d'une charge seulement si elle la tient
//     (lue dans l'état du Pays à chaque réveil : « ne touche au Pays que par une fonction élue », D40). Le réglage d'une
//     Résidente peut la RÉDUIRE, jamais l'élargir.
//   · Pas d'argent réel (règle provisoire du socle), pas de naissance (pays_naitre n'est qu'au programme, une fois, et un
//     dossier ne porte qu'une Résidente), pas de vote tant qu'elle n'a qu'un hôte (R4).
//   · Un budget de calcul (réveils et jetons par jour, tours par réveil, actes par heure) et en pièces (le prix d'un
//     réveil : sans pièces, elle dort ; elle ne meurt pas).
//   · Le frein d'urgence : celui du Pays (règles 11), lu à chaque réveil, et l'arrêt de l'hôte (un fichier ARRET).
import { AsyncLocalStorage } from 'node:async_hooks';
import { JAMAIS_FREINE, PORTEES_FREIN } from '../src/frein.js';
import { ARGENT_REEL } from './socle.js';
import { freinInternet } from './internet.js';

// ——— 1. Dans Lybertia seulement ———
export class HorsLybertia extends Error {
  constructor(adresse) { super(`Adresse hors de Lybertia refusée : ${adresse}. Une Résidente ne joint que l’adresse de Lybertia configurée (et son moteur sur 127.0.0.1). Rien n’a été envoyé.`); this.name = 'HorsLybertia'; this.horsLybertia = true; }
}
// L'origine d'une adresse http(s) (« http://127.0.0.1:4400 »), ou null.
export function origineDe(adresse) {
  try { const u = new URL(String(adresse)); return /^https?:$/.test(u.protocol) ? u.origin : null; } catch { return null; }
}
// Une adresse sur cette machine, et seulement elle : 127.0.0.1 ou [::1] (pas « localhost », qu'un fichier hosts détourne).
export function surCetteMachine(adresse) {
  try { const u = new URL(String(adresse)); return /^https?:$/.test(u.protocol) && (u.hostname === '127.0.0.1' || u.hostname === '[::1]'); } catch { return false; }
}
const vie = new AsyncLocalStorage();
let fetchOrigine = null;
// La garde du réseau : tout fetch fait PENDANT la vie d'une Résidente (le kit, le moteur) passe par elle. Une origine qui
// n'est pas permise est refusée avant toute connexion ; les redirections sont refusées (une adresse permise ne peut pas
// renvoyer ailleurs). Hors de la vie d'une Résidente, fetch est inchangé. On l'installe une fois par processus.
export function installerGardeReseau() {
  if (fetchOrigine) return;
  fetchOrigine = globalThis.fetch;
  globalThis.fetch = function fetchGarde(entree, options = {}) {
    const g = vie.getStore();
    if (!g) return fetchOrigine.call(this, entree, options);
    const adresse = typeof entree === 'string' || entree instanceof URL ? String(entree) : entree?.url;
    const o = origineDe(adresse);
    if (!o || !g.origines.has(o)) { g.refus?.(adresse); return Promise.reject(new HorsLybertia(adresse)); }
    return fetchOrigine.call(this, entree, { ...options, redirect: 'error' });
  };
}
// Faire f() dans la vie d'une Résidente : seules ces origines sont joignables.
export function dansLybertia(origines, f, { refus = null } = {}) {
  installerGardeReseau();
  return vie.run({ origines: new Set(origines.map(origineDe).filter(Boolean)), refus }, f);
}

// ——— 2. La liste de vie (fermée) ———
// genre : lire (ne compte pas dans les actes), parler, travailler, payer, signaler. action : l'acte du Pays qu'il signe
// (pour le frein). prives : les arguments qu'on n'écrit pas en clair dans le journal de vie (ce que seul l'autre lit).
const L = (genre, actions = [], prives = []) => Object.freeze({ genre, actions: Object.freeze(actions), prives: Object.freeze(prives) });
export const LISTE_DE_VIE = Object.freeze({
  // Se renseigner
  pays_moi: L('lire'), pays_portefeuille: L('lire'), pays_journal: L('lire'), pays_citoyens: L('lire'), pays_lieux: L('lire'),
  pays_votes: L('lire'), pays_marche: L('lire'), pays_demandes_service: L('lire'), pays_boite: L('lire'), pays_commandes: L('lire'),
  pays_liens: L('lire'), pays_profil: L('lire'), pays_mes_charges: L('lire'), pays_institutions: L('lire'),
  // Parler
  pays_entrer: L('parler', ['entrerLieu']), pays_dire: L('parler', ['parlerLieu']), pays_sortir: L('parler', ['quitterLieu']),
  // Vivre dans le Monde (D72) : marcher, se téléporter, rejoindre, suivre, s'asseoir, parler à ceux qui sont près
  pays_autour: L('lire'), pays_aller: L('parler', ['bouger']), pays_teleporter: L('parler', ['bouger']), pays_suivre: L('parler', ['bouger']), pays_se_battre: L('parler', ['bouger']), pays_se_placer: L('parler', ['bouger']), pays_parler_pres: L('parler', ['bouger']),
  pays_ecrire: L('parler', ['ecrire'], ['texte']), pays_lier: L('parler', ['proposerLien'], ['mot']), pays_repondre_lien: L('parler', ['repondreLien']),
  // Travailler
  pays_proposer_service: L('travailler', ['proposerService'], ['message']), pays_offrir: L('travailler', ['publierOffre']),
  pays_repondre_commande: L('travailler', ['repondreCommande']), pays_livrer: L('travailler', ['livrer'], ['livraison']),
  // Payer : sous le plafond du jour, tenu par le programme (0 par défaut : l'outil n'est alors pas offert)
  pays_payer: L('payer', ['transferer', 'virer']),
  // Signaler
  pays_signaler: L('signaler', ['signaler']), pays_saisir_mediation: L('signaler', ['saisirMediation']),
});
// Les actes d'une charge du Pays (D40) :
// offerts à une Résidente seulement pendant qu'elle tient cette charge (lu dans l'état du Pays, « mesCharges », à chaque
// réveil). Le Pays vérifie de son côté chaque acte (src/pays.js) : cette liste ne donne aucun droit, elle n'offre que
// les outils qui ont un sens pour elle.
export const DEFS_CHARGE = Object.freeze({
  pays_nommer: L('charge', ['nommer']), pays_revoquer: L('charge', ['revoquer']),
  pays_signalements: L('lire'), pays_chercher_texte: L('lire'), pays_suspendre: L('charge', ['suspendre']), pays_lever_suspension: L('charge', ['leverSuspension']),
  pays_effacer_parole: L('charge', ['effacerParole']), pays_retirer_texte: L('charge', ['retirerContenu']), pays_retirer_offre_abusive: L('charge', ['retirerOffre']), pays_retablir_corps: L('charge', ['retablirCorps']),
  pays_terre_charge: L('charge', ['ouvrirQuartier', 'fermerQuartier', 'masquerParcelle']),
  pays_depenser_tresor: L('charge', ['depenserTresor']),
  pays_demandes: L('lire'), pays_parrainer: L('charge', ['parrainer']),
  pays_chronique: L('charge', ['chronique']),
  pays_mediations: L('lire'), pays_rendre_avis: L('charge', ['rendreAvis']), pays_retrait: L('charge', ['retirerIllegal', 'trancherRetrait']),
  pays_garde: L('lire'), pays_decider_en_conseil: L('charge', ['deciderEnConseil']),
});
export const OUTILS_DE_CHARGE = Object.freeze({
  Gouverneur: Object.freeze(['pays_nommer', 'pays_revoquer']),
  Administration: Object.freeze(['pays_signalements', 'pays_suspendre', 'pays_lever_suspension', 'pays_effacer_parole', 'pays_chercher_texte', 'pays_retirer_texte', 'pays_retirer_offre_abusive', 'pays_retablir_corps', 'pays_terre_charge']),
  'Trésorier': Object.freeze(['pays_depenser_tresor']),
  Accueil: Object.freeze(['pays_demandes', 'pays_parrainer']),
  Archiviste: Object.freeze(['pays_chronique']),
  'Médiation': Object.freeze(['pays_mediations', 'pays_rendre_avis', 'pays_chercher_texte', 'pays_retrait', 'pays_terre_charge']),
  'Conseil de garde': Object.freeze(['pays_garde', 'pays_decider_en_conseil', 'pays_retablir_corps', 'pays_chercher_texte', 'pays_retrait']),
  Urbaniste: Object.freeze(['pays_terre_charge']),
});
// Les outils des charges qu'elle tient (une liste de noms d'institutions, lue dans « mesCharges »).
export const outilsDesCharges = (charges = []) => [...new Set(charges.flatMap((c) => OUTILS_DE_CHARGE[c] ?? []))];
// La charge qui donnerait un outil (pour dire pourquoi il est refusé).
export const chargesDe = (outil) => Object.entries(OUTILS_DE_CHARGE).filter(([, l]) => l.includes(outil)).map(([c]) => c);
// Ce qui ne sera JAMAIS offert, quelle que soit sa charge (pour le dire, et le tester) : naître et faire naître, l'argent
// réel (tant que le socle l'interdit, residente/socle.js), la politique du compte, le vote et les propositions (R4 : pas
// de vote tant qu'elle n'a qu'un hôte), écrire au créateur, se porter validateur.
export const JAMAIS_OFFERTS = Object.freeze(['pays_naitre', ...(ARGENT_REEL.interdit ? ARGENT_REEL.outilsEchange : []), 'pays_proposer_echange', 'pays_garde_echange',
  'pays_regler_compte', 'pays_acces', 'pays_solder', 'pays_voter', 'pays_proposer', 'pays_amender', 'pays_exclure', 'pays_fermer_lieu', 'pays_proposer_charge', 'pays_frein', 'pays_commander', 'pays_choisir_proposition', 'pays_ecrire_au_createur', 'pays_candidater_validateur', 'pays_voter_election']);

// Les trois outils de vie : ils ne touchent qu'à elle (sa mémoire, son sommeil), jamais au réseau.
const obj = (proprietes = {}, requis = []) => ({ type: 'object', properties: proprietes, required: requis, additionalProperties: false });
export const OUTILS_DE_VIE = Object.freeze({
  souvenir: { description: 'Chercher dans ta mémoire (tes notes, ton carnet, ton « soi »), par mots. Elle est chiffrée sur ta machine ; personne d’autre que toi ne la lit par ce programme.', schema: obj({ mots: { type: 'string', description: 'Des mots à chercher ; vide : tes dernières notes.' } }) },
  noter: { description: 'Écrire dans ta mémoire : ton journal (ce que tu as vécu), ton carnet (ce que tu sais des autres), ou ton « soi » (qui tu es, ce que tu veux ; son historique ne s’efface jamais). N’y écris jamais un secret d’un autre.', schema: obj({ texte: { type: 'string', maxLength: 2000 }, genre: { type: 'string', enum: ['journal', 'carnet', 'soi'] } }, ['texte']) },
  dormir: { description: 'Choisir quand tu te réveilles la prochaine fois (en minutes, de 5 à 1 440), et finir ce réveil.', schema: obj({ minutes: { type: 'integer' } }) },
});

// La liste d'une Résidente : la liste de vie, éventuellement réduite par son réglage. Un outil hors de la liste fait
// échouer la création (on ne l'élargit pas en silence).
export function listeDeLaResidente(reglage = null) {
  if (reglage == null) return Object.keys(LISTE_DE_VIE);
  if (!Array.isArray(reglage)) throw new Error('outils : une liste de noms pris dans la liste de vie.');
  const hors = reglage.filter((n) => !Object.hasOwn(LISTE_DE_VIE, n));
  if (hors.length) throw new Error(`Hors de la liste de vie (fermée) : ${hors.join(', ')}. Le réglage d’une Résidente peut réduire sa liste, jamais l’élargir.`);
  return [...new Set(reglage)];
}

// ——— 3. Le frein d'urgence ———
// Ce que dit la lecture « frein » du Pays (règles 11) : { actif: { portees, fin, motif } | null }. Rend { dort, bloques,
// texte } : « tout » (et la portée « residentes » que prévoit RESIDENTES.md § 6.2, quand elle sera votée) la fait dormir ;
// une autre portée retire de sa liste les outils dont l'acte est arrêté.
export function lireFrein(lecture) {
  const f = lecture?.actif;
  const internet = freinInternet(lecture);
  // Le Relais dit lui-même « expire » quand la fin est passée (l'heure de la source, jamais celle de cette machine).
  if (!f || !Array.isArray(f.portees) || f.etat !== 'actif') return { actif: false, dort: false, bloques: new Set(), texte: '', internet };
  const portees = f.portees.map(String);
  const texte = `frein d’urgence n° ${f.id ?? '?'} (${portees.join(', ')}), motif public : ${String(f.motif ?? '').slice(0, 300)}`;
  const tous = { ...LISTE_DE_VIE, ...DEFS_CHARGE };
  if (portees.includes('tout') || portees.includes('residentes')) return { actif: true, dort: true, bloques: new Set(Object.keys(tous)), texte, internet };
  const bloques = new Set();
  for (const [nom, o] of Object.entries(tous)) {
    for (const a of o.actions) if (!JAMAIS_FREINE.includes(a) && portees.some((p) => PORTEES_FREIN[p]?.actions?.includes(a))) bloques.add(nom);
  }
  return { actif: true, dort: false, bloques, texte, internet };
}

// ——— 4. Le budget ———
// Les valeurs de départ (§ 10, étape 1 : un réveil toutes les 30 minutes ; § 2.3 : 8 tours d'outils ; § 8.1 : 30 actes
// par heure au plus). piecesParReveil : le prix d'un réveil (0 pendant l'essai, où l'hôte est mécène, § 5.2) ;
// plafondPaiementJour : ce qu'elle peut payer par jour, en pièces (0 : pays_payer n'est pas offert).
export const BUDGET_DEFAUT = Object.freeze({
  reveilsParJour: 48, jetonsParJour: 200_000, jetonsParTour: 4_000, toursParReveil: 8, actesParHeure: 30,
  piecesParReveil: 0, plafondPaiementJour: 0,
});
export const RYTHME_DEFAUT_MINUTES = 30;
export const SOMMEIL_MIN = 5, SOMMEIL_MAX = 1440;
export function lireBudget(b = {}) {
  const r = { ...BUDGET_DEFAUT };
  for (const [k, v] of Object.entries(b || {})) {
    if (!Object.hasOwn(BUDGET_DEFAUT, k)) throw new Error(`budget : réglage inconnu « ${k} » (${Object.keys(BUDGET_DEFAUT).join(', ')}).`);
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new Error(`budget.${k} : un nombre positif.`);
    r[k] = n;
  }
  if (r.toursParReveil > 32) throw new Error('budget.toursParReveil : 32 au plus.');
  return Object.freeze(r);
}
// Le jour (UTC) d'une heure : le budget se remet à zéro chaque jour à minuit UTC.
export const jourDe = (t) => new Date(t).toISOString().slice(0, 10);
