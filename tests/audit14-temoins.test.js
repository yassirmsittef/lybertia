// Huitième audit (24 décembre 2026) : une clé de nœud ne passe jamais d'une installation à une autre.
//   Entre la clôture de l'élection et le bloc suivant, un élu changeait la clé de son nœud, et un complice mettait l'ancienne sur le sien.
//   À son tour appelé au comité, son entrée échouait (la clé d'un validateur est unique, pour toujours), et avec elle chaque bloc
//   suivant : plus aucun paiement n'était définitif.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { traduire } from '../src/messages.js';
import { messageChangerCle, voteFinalite } from '../src/reseau.js';
import { rejouerTout } from './audit7-rejeu-banc.js';
import { declaration, id, mondeTemoins } from './temoins-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); assert.notEqual(traduire(e.message, 'en'), e.message, 'traduit'); return true; });

test('la clé d’un nœud ne sert jamais au nœud d’une autre installation ; le scellage des blocs continue', async () => {
  const M = await mondeTemoins({ nOps: 6 }), { W, gens, noeuds, reseau } = M;
  try {
    const changer = (op, n, neuve) => {
      const cle = { noeud: n.id, cle_ed: neuve.publique, cle_pq: neuve.publiquePq };
      return W.agir(op.id, 'changerCleNoeud', { ...cle, preuve: N.signerHybride(neuve, N.DOMAINES.noeud, messageChangerCle({ reseau: W.reseau, ...cle })) });
    };
    const c = [0, 1, 2, 3, 4, 5].map((i) => M.candidater(gens[i], noeuds[i]));
    for (const g of gens) W.agir(g.id, 'modifierProfil', { citoyen: g.cit, bio: 'Je suis là.' });
    const el = W.agir(gens[6].id, 'proposer', { citoyen: gens[6].cit, type: 'election', titre: 'Les témoins', texte: 'Élire le comité.', donnees: { sieges: 4 } }).proposition;
    // Les quatre premiers sont élus ; le complice du premier est le premier suppléant.
    gens.forEach((g, i) => W.agir(g.id, 'voterElection', { citoyen: g.cit, proposition: el.id, candidats: i === 0 ? [c[0], c[5]] : c.slice(0, 4) }));
    for (let j = 0; j < 6; j += 1) await M.unJour();
    W.h = W.proposition(el.id).cloture + 1000;
    W.agir(gens[0].id, 'clore', { proposition: el.id });
    assert.equal(W.proposition(el.id).etat, 'appliquee');
    assert.equal(W.proposition(el.id).bilan.suppleants[0], c[5]);
    // Le premier élu change tout de suite la clé de son nœud, avant le bloc qui l'installe : il siège avec l'ancienne, que la liste des élus
    // porte. Cette ancienne clé ne sert plus à personne d'autre, ni pour un nœud déclaré, ni pour un nœud neuf.
    const ancienne = noeuds[0].identite;
    changer(gens[0], noeuds[0], id(140, 2));
    W.h += 1000; W.r.sceller();
    assert.ok(reseau().validateurs.some((v) => v.installation === gens[0].id.publique), 'il siège');
    refuse(() => changer(gens[5], noeuds[5], ancienne), 409, /a déjà servi au nœud d’une autre installation/);
    refuse(() => W.agir(gens[7].id, 'declarerNoeud', declaration(W, gens[7], ancienne, 'http://127.0.0.1:4790')), 409, /a déjà servi au nœud d’une autre installation/);
    // Une clé encore en service non plus.
    refuse(() => changer(gens[5], noeuds[5], noeuds[1].identite), 409, /déjà/);
    // Une installation garde le droit de revenir à sa propre ancienne clé.
    const sienne = noeuds[4].identite;
    changer(gens[4], noeuds[4], id(141, 2));
    changer(gens[4], noeuds[4], sienne);
    // Le premier témoin triche avec l'ancienne : la preuve l'exclut, le suppléant prend son siège, et les blocs continuent.
    const h = W.r.dernierBloc().hauteur, vote = (r) => ({ bloc: 'B'.repeat(86), racine: r.repeat(86) });
    const [v1, v2] = [vote('A'), vote('C')];
    const sig = (o) => N.signerHybride(ancienne, N.DOMAINES.vote, voteFinalite({ reseau: W.reseau, hauteur: h, ...o }));
    W.agir(gens[9].id, 'signalerNoeud', { validateur: gens[0].id.publique, hauteur: h, vote1: v1, vote2: v2, signatures: { vote1: sig(v1), vote2: sig(v2) } });
    for (let j = 0; j < 3; j += 1) await M.unJour();
    const comite = reseau().validateurs.map((v) => v.installation);
    assert.ok(!comite.includes(gens[0].id.publique) && comite.includes(gens[5].id.publique), 'remplacé par le suppléant');
    assert.equal(comite.length, 4);
    assert.ok(W.r.dernierBloc().hauteur > h + 2, 'les blocs avancent');
    const m = rejouerTout(W);
    assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`);
    assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat());
    m.miroir.fermer();
  } finally { M.fermer(); }
});
