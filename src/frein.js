// Le frein d'urgence (règles 11, la passation ; D24 ; D33 : Lybertia
// s'installe partout). Avant de rendre les clés, il faut que les citoyens puissent arrêter une attaque sans donner à
// personne le pouvoir d'arrêter le pays pour soi.
//   · QUI : le Conseil de garde élu, et lui seul, par deciderEnConseil (« freiner », « leverFrein »). Ni le gardien
//     fondateur (même avant sa renonciation), ni le créateur, ni une charge n'a de pouvoir propre sur le frein.
//   · COMMENT : une majorité QUALIFIÉE du Conseil (les deux tiers de ses installations, trois au moins), des voix venues
//     d'installations différentes (une installation, une voix ; un Conseil qui n'en compte pas trois ne freine pas), un
//     MOTIF PUBLIC obligatoire, inscrit au journal public des freins et aux Archives.
//   · CE QU'IL BLOQUE : une PORTÉE choisie dans une liste fermée (les nouvelles inscriptions, les nouveaux mouvements de
//     pièces, les échanges et le marché, les publications, les signatures Ed25519 seules, une famille de signature, ou
//     tout), et rien d'autre. Comme une suspension (§ M7), rien de nouveau ne s'ouvre, ce qui est en cours va à son terme.
//   · CE QU'IL NE TOUCHE JAMAIS : les votes (proposer, voter, clore, ratifier), le vote qui le lève, les décisions du
//     Conseil, les lectures, ce qui protège chacun (contester, annuler, valider, saisir la Médiation, payer son loyer,
//     solder, révoquer une clé…), le réseau des témoins qui vérifie la source, le retrait de ce qui est illégal. Il ne
//     déplace aucune pièce, ne change aucun solde, ne touche à aucune proposition, et ne change aucun délai au détriment de
//     qui devait agir : le ménage continue, et, depuis les règles 12 (troisième audit), le temps du frein ne court pas
//     contre les échéances des échanges, des commandes et des loyers (tempsFreine).
//   · COMBIEN DE TEMPS : 72 heures au plus. Seul un vote des citoyens le prolonge (deux tiers, 72 heures de plus par vote) ;
//     un vote des citoyens le lève à tout moment (majorité simple, 24 heures de vote) ; le Conseil peut aussi le lever.
//   · COMBIEN DE FOIS : un frein à la fois ; deux freins du Conseil par 30 jours au plus ; et pendant 7 jours après une levée
//     par les citoyens, le Conseil ne freine plus.
// Il remplace le frein que prévoyait la spécification (freinQuantique, § C7 ; freinCrypto, MONNAIE-IMMORTELLE.md § 3.7) :
// ce sont deux de ses portées (« quantique », « crypto »), avec les mêmes garde-fous. Rien de tout cela n'existe avant les
// règles 11 : un journal ancien se rejoue à l'identique.
// Module de règles : ni hasard, ni heure de la machine, ni flottants transcendants, ni localeCompare.
import { LECTURES, REGLES_AUDIT5, REGLES_PASSATION } from './socle.js';
import { dateUtc } from './echange.js';

const HEURE = 3_600_000;
const JOUR = 86_400_000;
export const LIMITES_FREIN = Object.freeze({
  heuresMax: 72,                  // un frein du Conseil dure 72 heures au plus
  prolongationHeuresMax: 72,      // un vote des citoyens le prolonge de 72 heures au plus
  freinsParPeriode: 2,            // le Conseil pose 2 freins au plus par 30 jours
  periodeJours: 30,
  repitJours: 7,                  // après une levée par les citoyens, 7 jours sans frein du Conseil
  installationsMin: 3,            // le Conseil compte au moins 3 installations, et ses voix en viennent
  majoriteNum: 2, majoriteDen: 3, // les deux tiers des installations du Conseil
  motifMin: 20, motifMax: 600,    // le motif public
  voteLeverHeures: 24,            // lever : 24 heures de vote, majorité simple, quorum de 3 installations
  voteProlongerHeures: 48,        // prolonger : 48 heures de vote, deux tiers, quorum renforcé
  quorumLever: 3, quorumProlongerMin: 3, quorumProlongerPourcent: 10,
  dureeTotaleJours: 7,            // règles 13 : un frein ne court jamais plus de 7 jours en tout, prolongations comprises
});
// Les portées : chacune une liste fermée d'actions nouvelles qu'elle arrête. « quantique » et « crypto » arrêtent des
// signatures, pas des actions ; « tout » arrête tout ce qui n'est pas dans JAMAIS_FREINE.
const P = (actions, fr, en) => Object.freeze({ actions: actions ? Object.freeze(actions) : null, fr, en });
export const PORTEES_FREIN = Object.freeze({
  inscriptions: P(['inscrire', 'demanderCitoyennete', 'parrainer', 'demanderPermis', 'deleguer'],
    'les nouvelles inscriptions, citoyennetés, permis et délégations', 'new registrations, citizenships, permits and delegations'),
  monnaie: P(['transferer', 'virer', 'commander', 'choisirProposition', 'depenserTresor', 'depenserFonds', 'ouvrirAmelioration', 'financerAmelioration', 'declarerNoeud',
    'candidaterValidateur', 'voeuParcelle', 'prendreParcelle', 'cederParcelle', 'publierAnnonce', 'prendreAnnonce'],
  'les nouveaux mouvements de pièces (payer, commander, dépenser, cautionner)', 'new coin movements (paying, ordering, spending, deposits)'),
  echanges: P(['publierDemande', 'proposerService', 'choisirProposition', 'publierAnnonce', 'prendreAnnonce', 'publierOffre', 'commander'],
    'les échanges et le marché (demandes de service, annonces, offres, commandes)', 'exchanges and the market (service requests, offers, orders)'),
  publications: P(['parlerLieu', 'poster', 'publier', 'publierOffre', 'modifierProfil', 'modifierCorps', 'composerCorps', 'fonderLieu', 'ouvrirSalon', 'fonderEntreprise', 'batir',
    'proposerChantier', 'chronique', 'publierDemande', 'proposerLien', 'ecrire', 'creerGroupe', 'inviterGroupe', 'ecrireGroupe'],
  'les publications et les nouveaux messages (paroles, profils, corps, lieux, bâtiments)', 'publications and new messages (words, profiles, bodies, places, buildings)'),
  quantique: P([], 'les signatures Ed25519 seules (enveloppes v1) et les nouvelles liaisons de clé de rang 1 : le frein quantique', 'Ed25519-only signatures (v1 envelopes) and new rank-1 key bindings: the quantum brake'),
  crypto: P([], 'une famille de signature, gelée le temps du frein : le frein cryptographique', 'one signature family, frozen for the duration of the brake: the cryptographic brake'),
  tout: P(null, 'tout, sauf les votes, la levée du frein, les lectures et ce qui protège chacun', 'everything, except votes, lifting the brake, reading and what protects each person'),
});
// Ce qu'aucun frein n'arrête jamais (même « tout ») : les votes et ce qui lève le frein, ce qui protège chacun et ce qui est
// en cours (comme une suspension, § M7), la sécurité des clés, le réseau des témoins qui vérifie la source, et le retrait
// de ce qui est illégal.
export const JAMAIS_FREINE = Object.freeze([
  'proposer', 'voter', 'voterElection', 'clore', 'ratifier', 'deciderEnConseil',
  'saisirMediation', 'rendreAvis', 'contesterCommande', 'annulerCommande', 'validerCommande', 'repondreCommande', 'livrer', 'reclamerPaiement', 'retirerOffre',
  'confirmerReception', 'contesterEchange', 'declarerPaiement', 'annulerEchange', 'preuveEchange', 'ecrireEchange', 'retirerAnnonce', 'retirerDemande', 'retirerProposition',
  'annulerDemandeCitoyennete', 'signeDeVie', 'arreterDepense', 'publierCleMessages', 'payerLoyer', 'rendreParcelle', 'annulerRendre', 'retirerVoeu', 'solder', 'reglerCompte', 'revoquerDelegation', 'marquerExposee', 'reglerSignature',
  'lierCle', 'engagerSecours', 'contesterLiaison', 'preuveCassure',
  'signaler', 'signalerCorps', 'signalerBatiment', 'signalerCitoyen', 'repondreGroupe', 'quitterGroupe', 'bloquer', 'debloquer', 'rompreLien', 'repondreLien', 'quitter', 'quitterLieu', 'quitterEntreprise', 'retirerCandidature', 'retirerNoeud',
  'prouverNoeud', 'attesterNoeud', 'signalerNoeud', 'engagementTemoin', 'revelationTemoin', 'reponseDefi', 'modifierNoeud',
  'retirerContenu', 'retirerPlan', 'retirerIllegal', 'contesterRetrait', 'trancherRetrait', 'effacerParole', 'masquerBatiment', 'suspendre', 'leverSuspension',
  // Règles 13 : le gardien tranche le litige d'un échange que le Conseil de garde ne peut pas trancher (src/echange.js), et
  // un Conseil peut alors siéger et freiner. Ce qui est en cours va à son terme : comme rendreAvis et trancherRetrait. L'acheteur
  // qui renonce à un échange en litige (finitions) le finit lui-même, comme le vendeur qui confirme.
  'trancherEchange', 'renoncerEchange',
]);
// Les familles qu'un frein « crypto » peut geler (la clé de secours, SLH-DSA, ne se gèle jamais par un frein : c'est elle
// qui signe le vote qui le lève).
export const ALGORITHMES_FREIN = Object.freeze(['ed25519', 'ml-dsa-65']);
export const TEXTES_FREIN = Object.freeze({
  regle: 'Le frein d’urgence n’appartient qu’au Conseil de garde élu, aux deux tiers de ses installations, avec un motif public, 72 heures au plus. Seuls les citoyens le prolongent ; ils le lèvent à tout moment. Il ne déplace aucune pièce et n’arrête jamais les votes.',
  rule: 'The emergency brake belongs only to the elected Guardian Council, by two thirds of its installations, with a public reason, for 72 hours at most. Only the citizens extend it; they lift it at any time. It moves no coin and never stops the votes.',
  ouvert: 'Les votes, la levée du frein, les lectures et ce qui protège chacun restent ouverts.',
  open: 'Votes, lifting the brake, reading and what protects each person remain open.',
});

// pays : { citoyen, archiver, citable, texteVerifie, conseilInstallations(), decisionEnCours(), installationsActives(), lireConfig }.
export function etendreFrein({ db, un, tous, faire, erreur, horloge, regles, pays }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS freins (id INTEGER PRIMARY KEY, portees TEXT NOT NULL, algorithme TEXT, motif TEXT NOT NULL, decision INTEGER, debut INTEGER NOT NULL,
      fin INTEGER NOT NULL, etat TEXT NOT NULL, prolongations TEXT NOT NULL DEFAULT '[]', leve_le INTEGER, leve_par TEXT, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS freins_etat ON freins (etat, id);
    CREATE TABLE IF NOT EXISTS arrets_source (debut INTEGER PRIMARY KEY, fin INTEGER NOT NULL);
  `);
  const L = LIMITES_FREIN;
  const actif = () => regles() >= REGLES_PASSATION;
  const exiger = () => { if (!actif()) throw erreur('Action inconnue.', 404); };
  // Le frein en vigueur : « actif » et pas encore arrivé à sa fin (l'heure de l'acte, jamais celle de la machine).
  const enCours = () => (actif() ? un("SELECT * FROM freins WHERE etat = 'actif' AND fin > ? ORDER BY id DESC LIMIT 1", horloge()) ?? null : null);
  const public_ = (f) => f && ({ id: f.id, portees: JSON.parse(f.portees), algorithme: f.algorithme, motif: f.motif, decision: f.decision, debut: f.debut, fin: f.fin,
    etat: f.etat === 'actif' && f.fin <= horloge() ? 'expire' : f.etat, prolongations: JSON.parse(f.prolongations), leveLe: f.leve_le, levePar: f.leve_par,
    porteesTexte: JSON.parse(f.portees).map((p) => ({ portee: p, fr: PORTEES_FREIN[p]?.fr, en: PORTEES_FREIN[p]?.en })) });
  const texteMotif = (m) => pays.texteVerifie(m, (t) => {
    if (t.length < L.motifMin || t.length > L.motifMax) throw erreur(`Le motif est public et obligatoire : de ${L.motifMin} à ${L.motifMax} caractères.`);
    pays.citable(t, 'Motif');
  });
  const lirePortees = (portees, algorithme) => {
    if (!Array.isArray(portees) || !portees.length || portees.length > Object.keys(PORTEES_FREIN).length) throw erreur(`portees : une liste prise dans ${Object.keys(PORTEES_FREIN).join(', ')}.`);
    const l = [...new Set(portees.map(String))].sort();
    if (l.length !== portees.length || l.some((p) => !Object.hasOwn(PORTEES_FREIN, p))) throw erreur(`portees : une liste sans doublon, prise dans ${Object.keys(PORTEES_FREIN).join(', ')}.`);
    if (l.includes('tout') && l.length > 1) throw erreur('La portée « tout » se pose seule.');
    if (l.includes('crypto') !== (algorithme != null)) throw erreur(`Le frein « crypto » nomme la famille gelée (algorithme : ${ALGORITHMES_FREIN.join(' ou ')}), et lui seul.`);
    if (algorithme != null && !ALGORITHMES_FREIN.includes(algorithme)) throw erreur(`algorithme : ${ALGORITHMES_FREIN.join(' ou ')} (la clé de secours ne se gèle jamais par un frein).`);
    return l;
  };
  const texteDe = (f) => JSON.parse(f.portees).map((p) => PORTEES_FREIN[p].fr).join(' ; ');

  // ——— Le contrôle d'un acte (src/relais.js, à la source comme chez chaque miroir : le frein est dans l'état) ———
  // action : son nom ; v1 : une enveloppe Ed25519 seule ; corps : son corps. Lève 503 si le frein arrête cet acte.
  function controler(action, { v1 = false, corps = {} } = {}) {
    const f = enCours();
    if (!f || LECTURES.includes(action)) return;
    const portees = JSON.parse(f.portees);
    const arret = (quoi) => erreur(`Lybertia est freiné par le Conseil de garde jusqu’au ${dateUtc(f.fin)} (frein n° ${f.id} : ${quoi}). Motif public : ${f.motif} ${TEXTES_FREIN.ouvert}`, 503, { genre: 'frein' });
    if (portees.includes('quantique')) {
      if (v1) throw arret(PORTEES_FREIN.quantique.fr);
      if (action === 'lierCle' && Number(corps?.rang) === 1) throw arret(PORTEES_FREIN.quantique.fr);
    }
    if (JAMAIS_FREINE.includes(action)) return;
    if (portees.includes('tout')) throw arret(PORTEES_FREIN.tout.fr);
    for (const p of portees) if (PORTEES_FREIN[p].actions?.includes(action)) throw arret(PORTEES_FREIN[p].fr);
  }
  // ——— Règles 12 (troisième audit, A3) : le temps d'un frein ne court pas contre les échéances ———
  // Les millisecondes, entre de et a, pendant lesquelles un frein était en vigueur (posé, pas encore levé ni arrivé à sa
  // fin ; un frein à la fois, mais l'union est comptée quand même). Le ménage et les actes qui jugent d'une échéance (un
  // échange, une commande, un loyer, un délai pour bâtir) la repoussent d'autant : ce qui doit être fait par une partie
  // pendant un délai ne se perd pas parce qu'un frein l'a gênée (§ R7 : le frein ne change aucun délai à leur détriment).
  // L'heure de l'acte seule compte : à la source comme chez chaque miroir, le même total.
  function tempsFreine(de, a) {
    if (!actif() || !(Number(a) > Number(de))) return 0;
    let total = 0, curseur = Number(de);
    // Huitième audit (règles 13) : le temps où la source était arrêtée compte de même (arrets_source, vide avant).
    const periodes = tous('SELECT debut, fin, etat, leve_le FROM freins WHERE debut < ? ORDER BY debut, id', a);
    if (regles() >= REGLES_AUDIT5) { periodes.push(...tous('SELECT debut, fin FROM arrets_source WHERE debut < ? AND fin > ? ORDER BY debut', a, curseur)); periodes.sort((x, y) => x.debut - y.debut); }
    for (const f of periodes) {
      const fin = f.etat === 'leve' && f.leve_le != null ? Math.min(f.fin, f.leve_le) : f.fin;
      const d0 = Math.max(f.debut, curseur), d1 = Math.min(fin, a);
      if (d1 > d0) { total += d1 - d0; curseur = d1; }
    }
    return total;
  }

  // La famille gelée par un frein « crypto » en cours (src/familles.js), ou null.
  const algorithmeGele = () => { const f = enCours(); return f && JSON.parse(f.portees).includes('crypto') ? f.algorithme : null; };

  // ——— Le Conseil : poser et lever (appelés par deciderEnConseil, src/pays.js, avec l'installation CONSEIL) ———
  // Le seuil qualifié : les deux tiers des installations du Conseil (arrondi au-dessus), trois au moins.
  const seuilFrein = (n) => Math.max(L.installationsMin, Math.floor((L.majoriteNum * n + L.majoriteDen - 1) / L.majoriteDen));
  function verifierConseil() {
    const n = pays.conseilInstallations();
    if (n < L.installationsMin) throw erreur(`Le frein demande un Conseil de garde d’au moins ${L.installationsMin} installations différentes (aujourd’hui : ${n}). Une seule installation, ou deux, ne freinent jamais le pays.`, 409);
    return n;
  }
  // La forme d'une demande de frein, vérifiée dès la première voix du Conseil (deciderEnConseil) et à l'exécution.
  function lireDemande({ portees, heures, motif, algorithme = null } = {}) {
    const l = lirePortees(portees, algorithme);
    const h = Number(heures);
    if (!Number.isSafeInteger(h) || h < 1 || h > L.heuresMax) throw erreur(`heures : de 1 à ${L.heuresMax}. Au-delà, seul un vote des citoyens prolonge le frein.`);
    return { l, h, m: texteMotif(motif) };
  }
  function freiner(inst, corps = {}) {
    exiger();
    if (!pays.estConseil(inst)) throw erreur('Le frein n’appartient qu’au Conseil de garde élu : ses membres le décident ensemble par deciderEnConseil (action « freiner »), aux deux tiers de ses installations. Personne d’autre, ni le fondateur ni le créateur, n’a de pouvoir sur lui.', 403);
    verifierConseil();
    const { l, h, m } = lireDemande(corps), algorithme = corps.algorithme ?? null;
    const t = horloge();
    if (enCours()) throw erreur('Un frein est déjà en cours : un seul à la fois. Levez-le avant d’en poser un autre (il compte dans le plafond).', 409);
    const recents = un('SELECT COUNT(*) AS n FROM freins WHERE debut > ?', t - L.periodeJours * JOUR).n;
    if (recents >= L.freinsParPeriode) throw erreur(`Plafond : ${L.freinsParPeriode} freins par ${L.periodeJours} jours au plus.`, 429);
    const leve = un("SELECT leve_le FROM freins WHERE leve_par LIKE 'vote:%' AND leve_le > ? ORDER BY leve_le DESC LIMIT 1", t - L.repitJours * JOUR);
    if (leve) throw erreur(`Les citoyens ont levé un frein le ${dateUtc(leve.leve_le)} : le Conseil ne freine plus pendant ${L.repitJours} jours.`, 409);
    const id = (un('SELECT MAX(id) AS n FROM freins').n ?? 0) + 1;
    faire("INSERT INTO freins (id, portees, algorithme, motif, decision, debut, fin, etat, prolongations, leve_le, leve_par, le) VALUES (?, ?, ?, ?, ?, ?, ?, 'actif', '[]', NULL, NULL, ?)",
      id, JSON.stringify(l), algorithme, m, pays.decisionEnCours(), t, t + h * HEURE, t);
    const f = un('SELECT * FROM freins WHERE id = ?', id);
    pays.archiver('frein', `Le Conseil de garde pose le frein d’urgence n° ${id} pour ${h} heure${h > 1 ? 's' : ''} (jusqu’au ${dateUtc(f.fin)}) : ${texteDe(f)}. Motif : ${m} Les votes et la levée du frein restent ouverts ; seuls les citoyens peuvent le prolonger, et ils peuvent le lever à tout moment.`, String(id));
    return { frein: public_(f), regle: TEXTES_FREIN.regle };
  }
  function leverFrein(inst, { motif } = {}) {
    exiger();
    if (!pays.estConseil(inst)) throw erreur('Le Conseil de garde lève le frein par deciderEnConseil (action « leverFrein ») ; les citoyens, par un vote (proposition « frein », action « lever »).', 403);
    const f = enCours();
    if (!f) throw erreur('Aucun frein en cours.', 404);
    const m = motif == null || motif === '' ? null : texteMotif(motif);
    faire("UPDATE freins SET etat = 'leve', leve_le = ?, leve_par = ? WHERE id = ?", horloge(), `conseil:${pays.decisionEnCours() ?? ''}`, f.id);
    pays.archiver('frein', `Le Conseil de garde lève le frein n° ${f.id}${m ? ` : ${m}` : '.'}`, String(f.id));
    return { frein: public_(un('SELECT * FROM freins WHERE id = ?', f.id)) };
  }

  // ——— Le vote des citoyens : une proposition « frein » (lever, ou prolonger) ———
  function donnees(d = {}) {
    if (!actif()) throw erreur(`Type de proposition inconnu avant les règles ${REGLES_PASSATION}.`);
    const action = String(d.action ?? '');
    const f = enCours();
    if (action === 'lever') {
      if (!f) throw erreur('Aucun frein en cours : il n’y a rien à lever.', 409);
      return { action, frein: f.id, quorum: L.quorumLever };
    }
    if (action === 'prolonger') {
      if (!f) throw erreur('Aucun frein en cours : un frein fini ne se prolonge pas (le Conseil en pose un autre, dans son plafond).', 409);
      const h = Number(d.heures);
      if (!Number.isSafeInteger(h) || h < 1 || h > L.prolongationHeuresMax) throw erreur(`heures : de 1 à ${L.prolongationHeuresMax} par vote.`);
      // (En règles 13, une installation n'en ouvre qu'une à la fois : src/pays.js, proposer. appliquerVote borne le total.)
      return { action, frein: f.id, heures: h, quorum: Math.max(L.quorumProlongerMin, Math.floor((pays.installationsActives() * L.quorumProlongerPourcent + 99) / 100)) };
    }
    throw erreur('frein : action « lever » ou « prolonger ».');
  }
  // Ceux qui ont posé ce frein (leurs accords, dans la décision de garde qui l'a posé) : ils ne votent pas sa prolongation.
  const aPose = (inst, d) => {
    if (d.action !== 'prolonger') return false;
    const x = un('SELECT accords FROM decisions_garde WHERE id = (SELECT decision FROM freins WHERE id = ?)', Number(d.frein));
    return Boolean(x) && JSON.parse(x.accords).some((a) => a.installation === inst);
  };
  // La durée du vote (lever : 24 heures ; prolonger : 48 heures), sa majorité (lever : simple ; prolonger : deux tiers).
  const dureeVote = (d) => (d.action === 'lever' ? L.voteLeverHeures : L.voteProlongerHeures) * HEURE;
  const majorite = (d) => (d.action === 'lever' ? { num: 1, den: 2, stricte: true, nom: 'majorité simple' } : { num: 2, den: 3, stricte: false, nom: 'deux tiers' });
  function appliquerVote(p, d) {
    const f = un('SELECT * FROM freins WHERE id = ?', Number(d.frein));
    if (!f) throw erreur('Frein introuvable.', 404);
    if (d.action === 'lever') {
      if (f.etat !== 'actif' || f.fin <= horloge()) throw erreur('Ce frein n’est plus en cours : il n’y a plus rien à lever.', 409);
      faire("UPDATE freins SET etat = 'leve', leve_le = ?, leve_par = ? WHERE id = ?", horloge(), `vote:${p.id}`, f.id);
      pays.archiver('frein', `Les citoyens lèvent le frein n° ${f.id} par un vote (proposition ${p.id}). Le Conseil ne freine plus pendant ${L.repitJours} jours.`, String(p.id));
      return;
    }
    // Quatrième audit : un frein arrivé à sa fin pendant les 48 h du vote ne se prolonge plus (il ne se ressuscite pas, comme
    // « lever » refuse déjà un frein fini) : le Conseil en pose un autre, dans son plafond. On aligne sur la garde de « lever ».
    // Septième audit : borné par les règles 13 (le resserrement, venu au cinquième audit, l'oubliait) ; avant, seul un frein
    // levé refusait la prolongation, et un journal de règles 11 ou 12 se rejoue ainsi à l'identique.
    if (regles() >= REGLES_AUDIT5 ? (f.etat !== 'actif' || f.fin <= horloge()) : f.etat === 'leve') throw erreur(f.etat === 'leve' && regles() < REGLES_AUDIT5 ? 'Ce frein a été levé : il ne se prolonge plus.' : 'Ce frein n’est plus en cours (levé ou arrivé à sa fin) : il ne se prolonge plus. Le Conseil en pose un autre, dans son plafond.', 409);
    // Audit du 24 décembre (16) : une prolongation ne porte jamais le frein à plus de 72 heures d'aujourd'hui, ni au-delà de
    // 7 jours en tout depuis sa pose. Des prolongations votées en série ne le font plus durer un mois (le resserrement est
    // une règle 13 : un journal d'avant se rejoue à l'identique).
    let fin = Math.max(f.fin, horloge()) + d.heures * HEURE;
    if (regles() >= REGLES_AUDIT5) fin = Math.min(fin, horloge() + L.prolongationHeuresMax * HEURE, f.debut + L.dureeTotaleJours * JOUR);
    faire("UPDATE freins SET etat = 'actif', fin = ?, prolongations = ? WHERE id = ?", fin, JSON.stringify([...JSON.parse(f.prolongations), { proposition: p.id, heures: d.heures, le: horloge() }]), f.id);
    pays.archiver('frein', `Les citoyens prolongent le frein n° ${f.id} de ${d.heures} heures par un vote (proposition ${p.id}) : jusqu’au ${dateUtc(fin)}.`, String(p.id));
  }

  // ——— Le ménage : un frein arrivé à sa fin passe « expire » (il ne freinait déjà plus : l'heure de l'acte compte) ———
  function entretien(element) {
    if (!actif()) return;
    for (const f of tous("SELECT * FROM freins WHERE etat = 'actif' AND fin <= ? ORDER BY id", horloge())) {
      element(`« frein ${f.id} »`, () => {
        faire("UPDATE freins SET etat = 'expire' WHERE id = ?", f.id);
        pays.archiver('frein', `Le frein n° ${f.id} a pris fin (${dateUtc(f.fin)}).`, String(f.id));
      });
    }
  }

  // ——— Les lectures : le journal public des freins ———
  function lire() {
    exiger();
    const f = enCours();
    return { actif: public_(f), freins: tous('SELECT * FROM freins ORDER BY id DESC LIMIT 50').map(public_), limites: L,
      portees: Object.fromEntries(Object.entries(PORTEES_FREIN).map(([k, v]) => [k, { fr: v.fr, en: v.en, actions: v.actions }])), jamaisFreine: JAMAIS_FREINE,
      regle: TEXTES_FREIN.regle, rule: TEXTES_FREIN.rule };
  }
  const resume = () => { const f = enCours(); return f ? { id: f.id, portees: JSON.parse(f.portees), algorithme: f.algorithme, motif: f.motif, fin: f.fin, texte: texteDe(f) } : null; };

  return { actif, enCours, controler, algorithmeGele, tempsFreine, seuilFrein, verifierConseil, lireDemande, texteMotif, donnees, aPose, dureeVote, majorite, appliquerVote, entretien, lire, resume,
    actions: { freiner, leverFrein, frein: () => lire() } };
}
