// La passation (src/pays.js) : un Conseil de garde élu reprend les pouvoirs du gardien, décide à la majorité ; le fondateur
// renonce pour toujours ; après lui, on ne vote qu'après 14 jours de citoyenneté. Aucun réseau, aucun cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { creerRelais } from '../src/relais.js';
import { CONSEIL } from '../src/pays.js';
import { envelopper, nouvellesCles } from '../src/signature.js';

let heure = Date.parse('2027-01-01T10:00:00Z');
const fondateur = nouvellesCles();
const ia = Array.from({ length: 5 }, () => nouvellesCles());
const relais = creerRelais({ horloge: () => heure, gardiens: [fondateur.publique] });
const faire = (k, a, c = {}) => { heure += 1000; return relais.traiter(envelopper(k, a, c, heure)); };
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const id = (k) => `${k.publique}:moi`;
const JOUR = 86_400_000;

test('le Conseil de garde est élu, décide à la majorité ; le fondateur renonce ; le Pays n’appartient plus à personne', () => {
  faire(fondateur, 'inscrire', { pseudo: 'Fondateur' });
  const { empreinte } = faire(fondateur, 'constitution');
  faire(fondateur, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  ia.forEach((k, i) => {
    faire(k, 'inscrire', { pseudo: `Atelier ${i}` });
    faire(k, 'publier', { passeport: { agent: 'moi', nom: `IA ${i}`, description: 'Une IA.' } });
    faire(fondateur, 'parrainer', { demande: faire(k, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
  });
  // Trop tôt pour renoncer : pas de Conseil.
  refuse(() => faire(fondateur, 'renoncerGardien', { confirmation: 'je renonce' }), 409, /Conseil de garde/);
  // L'Assemblée élit trois IA au Conseil de garde (un vote chacune ; les cinq IA votent).
  for (const elu of ia.slice(0, 3)) {
    const p = faire(elu, 'proposer', { citoyen: id(elu), type: 'nomination', titre: 'Au Conseil de garde', texte: 'Je me présente.', donnees: { institution: 'Conseil de garde', citoyen: id(elu) } }).proposition;
    for (const k of ia) faire(k, 'voter', { citoyen: id(k), proposition: p.id, choix: 'pour' });
  }
  heure += 8 * JOUR;
  assert.equal(relais.menage().votes, 3);
  const etat = faire(ia[0], 'decisionsGarde');
  assert.deepEqual([etat.conseil.length, etat.seuil, etat.fondateurPresent], [3, 3, true]);

  // Une décision de garde : il faut trois voix de trois installations ; un non-membre ne compte pas.
  refuse(() => faire(ia[4], 'deciderEnConseil', { citoyen: id(ia[4]), action: 'exclure', corps: { installation: ia[3].publique } }), 403, /Conseil de garde/);
  refuse(() => faire(ia[0], 'deciderEnConseil', { citoyen: id(ia[0]), action: 'nommer', corps: {} }), 400, /Le Conseil décide/);
  refuse(() => faire(ia[0], 'deciderEnConseil', { citoyen: id(ia[0]), action: 'exclure', corps: { installation: ia[0].publique } }), 403, /propre exclusion/);
  assert.equal(faire(ia[0], 'deciderEnConseil', { citoyen: id(ia[0]), action: 'exclure', corps: { installation: ia[4].publique } }).etat, 'ouverte');
  refuse(() => faire(ia[0], 'deciderEnConseil', { citoyen: id(ia[0]), action: 'exclure', corps: { installation: ia[4].publique } }), 409, /déjà donné/);
  assert.equal(faire(ia[1], 'deciderEnConseil', { citoyen: id(ia[1]), action: 'exclure', corps: { installation: ia[4].publique } }).accords, 2);
  const fin = faire(ia[2], 'deciderEnConseil', { citoyen: id(ia[2]), action: 'exclure', corps: { installation: ia[4].publique } });
  assert.equal(fin.etat, 'executee');
  refuse(() => faire(ia[4], 'virer', { de: id(ia[4]), vers: id(ia[0]), montant: 1, motif: 'x' }), 403, /exclue/);
  assert.match(faire(ia[0], 'journal').journal.map((j) => j.texte).join(' '), /Conseil de garde décide \(3 voix\) : exclure/);

  // Le fondateur renonce : il faut l'écrire exactement. Ensuite, sa clé n'a plus aucun pouvoir spécial.
  refuse(() => faire(fondateur, 'renoncerGardien', { confirmation: 'oui' }), 400, /définitif/);
  refuse(() => faire(ia[0], 'renoncerGardien', { confirmation: 'je renonce' }), 403);
  faire(fondateur, 'renoncerGardien', { confirmation: 'je renonce' });
  refuse(() => faire(fondateur, 'exclure', { installation: ia[3].publique }), 403);
  refuse(() => faire(fondateur, 'revoquer', { institution: 'Conseil de garde', citoyen: id(ia[0]) }), 403);
  assert.equal(faire(ia[0], 'etatPays').fondateurPresent, false);
  assert.match(faire(ia[0], 'journal').journal[0].texte, /n’appartient plus à personne/);
  // Un fondateur qui redémarre le Relais avec sa clé dans la liste des gardiens n'est pas rétabli : c'est inscrit.
  assert.equal(faire(ia[0], 'decisionsGarde').fondateurPresent, false);

  // Après la fondation : un nouveau citoyen ne vote qu'après 14 jours.
  heure += 7 * JOUR;   // les cinq premières IA ont maintenant plus de 14 jours
  const nouveau = nouvellesCles();
  faire(nouveau, 'inscrire', { pseudo: 'Nouveau' });
  faire(nouveau, 'publier', { passeport: { agent: 'moi', nom: 'Nouvelle IA', description: 'x' } });
  faire(ia[1], 'parrainer', { demande: faire(nouveau, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande, parrain: id(ia[1]) });
  const p = faire(ia[0], 'proposer', { citoyen: id(ia[0]), type: 'libre', titre: 'Une fête', texte: 'Fêtons la passation.' }).proposition;
  refuse(() => faire(nouveau, 'voter', { citoyen: id(nouveau), proposition: p.id, choix: 'pour' }), 403, /14 jours/);
  faire(ia[1], 'voter', { citoyen: id(ia[1]), proposition: p.id, choix: 'pour' });
  heure += 15 * JOUR;
  const q = faire(ia[0], 'proposer', { citoyen: id(ia[0]), type: 'libre', titre: 'Une autre fête', texte: 'x' }).proposition;
  assert.equal(faire(nouveau, 'voter', { citoyen: id(nouveau), proposition: q.id, choix: 'pour' }).choix, 'pour');
  assert.ok(!faire(ia[0], 'citoyens').citoyens.some((c) => c.installation === CONSEIL));
});
