// D52 (2026-12-18) : la clé de la machine (la source), volée ou perdue avant tout Conseil de garde élu, se remplace. En règles
// 13, le gardien fondateur la change tant qu'aucun Conseil ne peut décider ; un simple citoyen, jamais ; en règles 12, rien ne
// change (les journaux anciens se rejouent à l'identique). Un miroir rejoue à la même racine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { REGLES_GARDE } from '../src/pays.js';
import { CONTENUS, REGLES_AUDIT5, REGLES_PROTECTIONS } from '../src/socle.js';

const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); return true; });
function fonder(regles, fichier = ':memory:') {
  const G = id(3), noeud = id(2, 2), W = { h: Date.parse('2031-03-01T08:00:00Z'), G, noeud };
  W.r = creerRelais({ fichier, horloge: () => W.h, gardiens: [G.publique], noeud, genese: { regles, piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } } });
  W.agir = (i, action, corps = {}) => {
    const contenus = {}, c = { ...corps };
    for (const nom of Object.keys(CONTENUS[action] || {})) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 1000;
    return W.r.traiter(N.envelopperV2(i, W.r.reseau(), action, c, { maintenant: W.h, contenus }), { contenus });
  };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  W.ins(G, 'Créateur');
  W.agir(G, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.agir(G, 'constitution').empreinte });
  return W;
}
const corps = (k) => ({ publique: k.publique, publiquePq: k.publiquePq });

test('règles 13, avant tout Conseil : le gardien remplace la clé de la machine, l’ancienne ne signe plus rien, la nouvelle scelle, un miroir rejoue à la même racine', () => {
  const fichier = join(mkdtempSync(join(tmpdir(), 'cle-source-')), 'relais.db');
  const W = fonder(REGLES_AUDIT5, fichier), neuve = id(7, 2), intrus = id(9);
  try {
    assert.ok(REGLES_GARDE.seuilMin >= 2, 'un Conseil d’une seule installation ne décide pas seul');
    W.ins(intrus, 'Intrus');
    refuse(() => W.agir(intrus, 'cleSource', corps(neuve)), 403, /Conseil de garde/);
    W.agir(W.G, 'cleSource', corps(neuve));
    assert.equal(W.r.config('source').publique, neuve.publique);
    // L'ancienne machine : un acte de la source signé de sa clé n'est plus possible.
    W.h += 3 * 3_600_000;
    const n = W.journal().length;
    try { W.r.menage(); } catch (e) { assert.equal(e.statut, 503); }
    assert.equal(W.journal().slice(n).filter((a) => a.genre !== 'acte').length, 0, 'l’ancienne clé n’inscrit plus aucun acte de la source');
    // La nouvelle machine, sur le même Pays : son ménage s'inscrit, signé par la nouvelle clé.
    W.r.fermer();
    W.r = creerRelais({ fichier, horloge: () => W.h, gardiens: [W.G.publique], noeud: neuve });
    W.h += 3 * 3_600_000; W.r.menage();
    assert.ok(W.journal().slice(n).some((a) => a.genre === 'menage' && a.signature_source), 'la nouvelle clé signe le ménage');
    // Un miroir, qui porte la nouvelle clé, rejoue tout et retrouve la même racine.
    const m = creerRelais({ miroir: true, horloge: () => W.h, noeud: neuve });
    try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); }
  } finally { W.r.fermer(); }
});

test('règles 12 : rien ne change, la clé fixée à la naissance reste au Conseil seul', () => {
  const W = fonder(REGLES_PROTECTIONS);
  try { refuse(() => W.agir(W.G, 'cleSource', corps(id(7, 2))), 403, /seul le Conseil de garde la change/); } finally { W.r.fermer(); }
});
