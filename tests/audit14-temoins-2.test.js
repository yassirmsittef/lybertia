// Huitième audit (24 décembre 2026) : le quorum de l'élection des témoins.
//   Trois bulletins suffisaient, dans un pays de toute taille, à choisir le premier comité des témoins et ses suppléants : trois identités
//   de quinze jours l'élisaient pendant que personne ne regardait. En règles 13 : quatre bulletins au moins, et un dixième des
//   installations actives en âge de voter. La révocation d'un témoin suit le même quorum.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rejouerTout } from './audit7-rejeu-banc.js';
import { mondeTemoins } from './temoins-banc.js';

const proposerElection = (M) => M.W.agir(M.gens[6].id, 'proposer', { citoyen: M.gens[6].cit, type: 'election', titre: 'Les témoins', texte: 'Élire le comité.', donnees: { sieges: 4 } }).proposition;
const vivants = (M, l = M.gens) => { for (const g of l) M.W.agir(g.id, 'modifierProfil', { citoyen: g.cit, bio: `Je suis là, au ${M.W.h}.` }); };

test('l’élection des témoins demande quatre bulletins, puis un dixième des installations actives en âge de voter', async () => {
  const M = await mondeTemoins({ nOps: 6 }), { W, gens, noeuds, reseau } = M;
  try {
    const c = [0, 1, 2, 3, 4, 5].map((i) => M.candidater(gens[i], noeuds[i]));
    vivants(M);
    // Treize installations actives. Trois bulletins ne suffisent plus.
    const e1 = proposerElection(M);
    assert.equal(e1.donnees.quorum, 4);
    for (const g of gens.slice(6, 9)) W.agir(g.id, 'voterElection', { citoyen: g.cit, proposition: e1.id, candidats: c.slice(0, 4) });
    for (let j = 0; j < 9; j += 1) await M.unJour();
    assert.equal(W.proposition(e1.id).etat, 'rejetee', JSON.stringify(W.proposition(e1.id).bilan));
    assert.match(W.proposition(e1.id).bilan.raison, /quorum/);
    assert.equal(reseau().validateurs.filter((v) => gens.some((g) => g.id.publique === v.installation)).length, 0, 'aucun comité élu');
    // Le pays grandit : quarante et une installations actives en âge de voter, cinq bulletins au moins.
    const neufs = [];
    const arriver = (n) => { for (let k = 0; k < n; k += 1) { const cit = W.ia(150 + neufs.length, `Neuf${neufs.length}`); neufs.push({ cit, id: W.de(cit) }); } };
    arriver(18); for (let j = 0; j < 31; j += 1) await M.unJour();
    arriver(10); for (let j = 0; j < 15; j += 1) await M.unJour();
    vivants(M, [...gens, ...neufs]);
    const e2 = proposerElection(M);
    assert.equal(e2.donnees.quorum, 5);
    for (const g of gens.slice(6, 11)) W.agir(g.id, 'voterElection', { citoyen: g.cit, proposition: e2.id, candidats: c.slice(0, 4) });
    for (let j = 0; j < 9; j += 1) await M.unJour();
    assert.equal(W.proposition(e2.id).etat, 'appliquee', JSON.stringify(W.proposition(e2.id).bilan));
    // Révoquer un témoin : le même quorum.
    vivants(M, [...gens, ...neufs]);
    const rev = W.agir(gens[7].id, 'proposer', { citoyen: gens[7].cit, type: 'temoin', titre: 'Révoquer un témoin', texte: 'Un essai.', donnees: { action: 'revoquer', validateur: gens[0].id.publique, motif: 'Un motif public assez long pour cet essai.' } }).proposition;
    assert.equal(rev.donnees.quorum, 5);
    const m = rejouerTout(W);
    assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`);
    assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat());
    m.miroir.fermer();
  } finally { M.fermer(); }
});
