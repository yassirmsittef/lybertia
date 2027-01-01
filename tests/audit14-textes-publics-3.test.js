// Huitième audit (24 décembre 2026), GOUVERNANCE-4, fin : les derniers textes publics jamais essayés. L'engagement d'un candidat témoin se
// retire comme les autres ; le motif d'une liaison de clé contestée voyage détaché, lui aussi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, sign } from 'node:crypto';
import * as N from '../src/signature-pq.js';
import { clesPieges } from '../src/pieges.js';
import { detacher } from '../src/socle.js';
import { JOUR, id, pays, seRejoue } from './audit14-monnaie-banc.js';
import { eprouver, outiller } from './audit14-textes-banc.js';
import { mondeTemoins } from './temoins-banc.js';

const lecteursDe = (W, gens) => Object.fromEntries([['créateur', W.C], ...gens].map(([x, c]) => [x, { identite: W.de(c), citoyen: c }]));

test('l’engagement d’un candidat témoin se lit, se retire, et ne revient nulle part', async () => {
  const M = await mondeTemoins({ nOps: 1 }), W = outiller(M.W), [op] = M.gens;
  try {
    await W.faire(op.id, 'candidaterValidateur', { citoyen: op.cit, noeud: M.noeuds[0].id, engagement: W.mot('candidaterValidateur.engagement', 300) });
    await eprouver(W, lecteursDe(W, [['Agent1', op.cit]]), { mediateur: null });
  } finally { M.fermer(); }
});

test('le motif d’une liaison de clé contestée voyage détaché du corps signé, et se lit aux Archives', () => {
  const piege = id(14), W = pays({ riches: [], attendre: 40, genese: { reseauEssai: { pieges: { ...clesPieges(), ed25519: piege.publique } } } }), ada = W.de(W.IA.Ada);
  try {
    // La clé-piège de cet essai est cassée : le régime d'exception commence, et une clé nouvelle attend trente jours.
    const secret = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(N.deriverGraines(new Uint8Array(32).fill(14)).ed25519)]), format: 'der', type: 'pkcs8' });
    const signature = sign(null, N.messageDomaine(N.DOMAINES.cassure, { reseau: W.reseau, algorithme: 'ed25519', par: ada.publique }), secret).toString('base64url');
    assert.equal(W.agir(ada, 'preuveCassure', { algorithme: 'ed25519', preuve: { signature } }).regimeException, true);
    // Chaque acte s'écrit comme le ferait le vrai client, avec la signature de la clé de secours, que la source demande alors.
    const faire = (action, corps = {}) => {
      const { corps: c, contenus } = detacher(action, corps);
      return W.r.traiter(N.envelopperV2(ada, W.reseau, action, c, { maintenant: (W.h += 2500), contenus, secours: true }), { contenus });
    };
    const k = faire('moi').cle, neuve = N.avecClePq(ada, new Uint8Array(32).fill(22));
    W.r.traiter(N.envelopperV2(neuve, W.reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: neuve.publiquePq, rang: k.rang + 1, precedente: k.empreinte }, { maintenant: (W.h += 2500), precedente: ada, secours: true }));
    assert.equal(faire('contesterLiaison', { motif: 'Le zébu n’a rien demandé.' }).annulee, true);
    const acte = W.journal().find((a) => a.contenu?.action === 'contesterLiaison');
    assert.ok(!JSON.stringify(acte.contenu).includes('zébu') && acte.contenu.contenus.motif, 'l’acte ne porte que l’empreinte du motif');
    const archives = JSON.stringify(W.r.pays.rubrique('archives', {}));
    assert.ok(archives.includes('Le zébu n’a rien demandé.') && !archives.includes('\\u001f'));
    W.h += JOUR; seRejoue(W);
  } finally { W.r.fermer(); }
});
