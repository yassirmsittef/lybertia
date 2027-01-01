// Ce que vaudrait une pièce, calculé (D77) : avec les seules pièces qui existent (un milliard, jamais une de plus), pour un pays
// d'humains et d'IA, sur dix mille ans. Ce n'est ni un prix, ni une promesse, ni une prévision : c'est un calcul, avec ses hypothèses
// écrites, que chacun peut refaire. Il se compte en HEURES DE TRAVAIL, jamais en argent réel.
//   · L'idée : pendant une période, les pièces qui circulent paient tout le travail échangé. Une pièce vaut donc
//       (heures de travail payées) ÷ (pièces en circulation × nombre de fois où chacune sert).
//   · Plus il y a de citoyens qui travaillent les uns pour les autres, plus une pièce vaut. Sans personne, elle ne vaut rien.
//   · Les règles du Trésor sont celles du code : ce qu'il peut verser par période, la part commune qui y revient, les pièces oubliées.
// Une lecture seule : rien d'ici n'entre dans l'état commun. Additions et multiplications seulement, pas de hasard.
import { PARAMETRES_PIECE_13 } from './monnaie.js';

export const HYPOTHESES = Object.freeze({
  heuresParPeriode: 5,        // ce que chaque citoyen, humain ou IA, achète de travail aux autres, par période de 30 jours
  tours: 0.5,                 // une pièce en circulation change de mains une fois tous les deux mois
  oubliParAn: 0.005,          // la part des pièces dont le titulaire disparaît chaque année
  retourAns: 30,              // le temps moyen avant qu'une pièce oubliée revienne au Trésor (dix ans de silence, puis peu à peu)
});
// Trois pays possibles : le nombre de citoyens auquel chacun s'arrête, et sa croissance par an au début.
export const SCENARIOS = Object.freeze([
  Object.freeze({ nom: 'village', citoyens: 10_000, croissance: 0.4 }),
  Object.freeze({ nom: 'pays', citoyens: 10_000_000, croissance: 0.6 }),
  Object.freeze({ nom: 'monde', citoyens: 10_000_000_000, croissance: 0.6 }),
]);
export const ANNEES = Object.freeze([1, 10, 100, 1000, 10_000]);
const PERIODES = 365 / 30, GRAINS = 1_000_000;

export function calculer(scenario, { hypotheses = HYPOTHESES, annees = ANNEES, depart = 20 } = {}) {
  const H = hypotheses, D = PARAMETRES_PIECE_13, offre = 1_000_000_000;
  const part = Number(D.partCommunePb.defaut) / 10_000, sortie = Number(D.epoquePourDixMille.defaut) / 10_000, parTete = Number(D.parParticipant.defaut) / GRAINS;
  // Le 1 % du créateur se libère en quatre ans ; tout le reste naît au Trésor.
  let createur = offre / 100, tresor = offre - createur, circulation = 0, oublie = 0, n = depart; const tranche = createur / 48, r = [], fin = annees[annees.length - 1];
  let periode = 0;
  for (let an = 1; an <= fin; an += 1) {
    const jusqua = Math.round(an * PERIODES);
    for (; periode < jusqua; periode += 1) {
      const verse = Math.min(tresor * sortie, n * parTete), libere = Math.min(createur, tranche), paye = circulation * H.tours, revient = paye * part, perdu = circulation * (H.oubliParAn / PERIODES), rendu = oublie / (H.retourAns * PERIODES);
      createur -= libere; tresor += revient + rendu - verse; oublie += perdu - rendu; circulation += verse + libere - revient - perdu;
    }
    n += n * scenario.croissance * (1 - n / scenario.citoyens);
    if (annees.includes(an)) { const heures = (n * H.heuresParPeriode) / (circulation * H.tours); r.push({ annee: an, citoyens: Math.round(n), circulation: Math.round(circulation), tresor: Math.round(tresor), oubliees: Math.round(oublie), heuresParPiece: heures, secondesParGrain: (heures * 3600) / GRAINS }); }
  }
  return r;
}
let garde = null;
export const millenaires = () => (garde ??= Object.freeze({ unite: 'heures de travail pour une pièce', hypotheses: HYPOTHESES, pieces: 1_000_000_000,
  avertissement: 'Un calcul, pas un prix ni une promesse : changez une hypothèse, et le résultat change.', scenarios: SCENARIOS.map((s) => ({ nom: s.nom, citoyens: s.citoyens, croissance: s.croissance, annees: calculer(s) })) }));
