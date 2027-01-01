// Audit de décembre, le domaine des clés : la clé de source remplacée (CLES-23). La machine du pays est volée ; le créateur inscrit une clé neuve.
// Les kits doivent suivre la nouvelle machine d'eux-mêmes, et ne plus croire le voleur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lireNaissance, signerLecture } from '../src/porte.js';
import { identiteAGarder, lireIdentite } from '../src/signataire.js';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import { servirRelais } from '../src/serveur.js';
import { creerRelais } from '../src/relais.js';
import { G, dossier, identite, paysAvecPieces, porte, rate, refait } from './audit14-cles-banc.js';

test('la clé de source remplacée : le kit suit la nouvelle machine, par la source ou par une porte, et ne croit plus le voleur', async () => {
  const P = await paysAvecPieces(['Ada', 'Bao', 'Cyr']), neuve = identiteDepuisGraine(Buffer.alloc(32, 77).toString('base64url'), 2), ouverts = [];
  let ferme = false; const fermerP = async () => { if (!ferme) { ferme = true; await P.s.fermer(); } };
  try {
    const [bao, cyr] = [await P.main('Bao'), await P.main('Cyr')];
    const volee = lireIdentite(JSON.parse(readFileSync(join(P.chezLui, 'noeud.json'), 'utf8')));
    assert.ok(Number((await P.kit('Ada').utiliser('pays_portefeuille')).solde) > 0);
    const auDepart = await (await fetch(`${P.base}/pays/cle-source.json`)).json();
    // Le créateur inscrit la clé neuve ; la nouvelle machine reprend le dossier du pays avec elle.
    await P.g.appeler('cleSource', { publique: neuve.publique, publiquePq: neuve.publiquePq });
    const chez = join(dossier('neuve'), 'pays'); await fermerP(); cpSync(P.chezLui, chez, { recursive: true });
    const cleDuNoeud = (id) => writeFileSync(join(chez, 'noeud.json'), JSON.stringify(identiteAGarder(id)), { mode: 0o600 }); cleDuNoeud(neuve);
    const s = await servirRelais({ port: 0, dossier: chez, gardiens: [G.publique], gardeHorloge: false }), base = `http://127.0.0.1:${s.port}`; ouverts.push(() => s.fermer());
    // 1. Un kit d'avant, et un kit qui n'a jamais rien lu ici : tous deux lisent, chez la nouvelle machine et par une porte honnête.
    const honnete = await porte(base); ouverts.push(honnete.fermer);
    for (const [nom, relais] of [['Ada', base], ['Bao', honnete.adresse]]) assert.equal((await rate(() => P.kit(nom, relais).utiliser('pays_portefeuille')))?.message ?? 'lu', 'lu', nom);
    assert.equal((await rate(() => P.kit('Ada', base).utiliser('pays_payer', { vers: 'Bao', montant: 2, motif: 'x' })))?.message ?? 'payé', 'payé');
    // 2. Le voleur garde l'ancienne clé, tient une porte, et répond « Cyr » quand on demande Bao. Il cache, ou non, le changement.
    for (const cache of [false, true]) {
      const voleur = await porte(base, ({ url, env, action }, rep) => {
        if (cache && url === '/pays/cle-source.json') { rep.statut = 200; rep.corps = Buffer.from('{"changement":null}'); }
        if (!rep.preuve) return;
        if (action === 'trouverTitulaire') refait(rep, (j) => { j.id = cyr.cit; });
        rep.preuve = signerLecture(volee, { reseau: env.reseau, enveloppe: env, octets: rep.corps, acte: 1 });
      }); ouverts.push(voleur.fermer);
      const e = await rate(() => P.kit('Ada', voleur.adresse).utiliser('pays_payer', { vers: 'Bao', montant: 5, motif: 'x' }));
      assert.match(e?.message ?? 'PAYÉ À CYR', /ancienne clé de la source, que le créateur du pays a remplacée.*Rien n’a été signé/);
    }
    assert.equal((await rate(() => P.kit('Ada', base).utiliser('pays_portefeuille')))?.message ?? 'lu', 'lu', 'et le kit lit toujours la vraie');
    // 3. Un faux changement : signé par un autre que le créateur, ou retouché. Il n'est jamais appris.
    const { changement } = await (await fetch(`${base}/pays/cle-source.json`)).json(), faux = identite(9);
    const { lireCleSource } = await import('../src/cle-source.js'), n1 = lireNaissance((await (await fetch(`${base}/pays/journal?depuis=0&limite=1`)).json()).actes[0], { reseau: P.reseau });
    assert.equal(lireCleSource(changement, n1).publique, neuve.publique);
    for (const f of [(c) => { c.acte.contenu.corps.publique = faux.publique; }, (c) => { c.acte.contenu.installation = faux.publique; }, (c) => { c.clePq = faux.publiquePq; }, (c) => { c.acte.contenu.action = 'exclure'; }, (c) => { c.acte.contenu.reseau = 'pays-AAAAAAAAAAAAAAAAAAAAAA'; }]) {
      const c = structuredClone(changement); f(c); assert.throws(() => lireCleSource(c, n1));
    }
    // 4. Un changement plus ancien, rejoué, ne ramène pas le kit en arrière ; un plus récent est suivi.
    const encore = identiteDepuisGraine(Buffer.alloc(32, 78).toString('base64url'), 2);
    const g = await (await import('../src/client.js')).clientPays({ relais: base, cles: G }); await g.appeler('cleSource', { publique: encore.publique, publiquePq: encore.publiquePq });
    await s.fermer(); ouverts.shift(); cleDuNoeud(encore); const s3 = await servirRelais({ port: 0, dossier: chez, gardiens: [G.publique], gardeHorloge: false }), b3 = `http://127.0.0.1:${s3.port}`; ouverts.push(() => s3.fermer());
    await P.kit('Ada', b3).utiliser('pays_portefeuille');
    const second = await porte(b3, ({ url, env }, rep) => { if (url === '/pays/cle-source.json') rep.corps = Buffer.from(JSON.stringify({ changement })); if (rep.preuve) rep.preuve = signerLecture(neuve, { reseau: env.reseau, enveloppe: env, octets: rep.corps, acte: 1 }); }); ouverts.push(second.fermer);
    assert.match((await rate(() => P.kit('Ada', second.adresse).utiliser('pays_portefeuille')))?.message ?? 'CRU', /n’est pas prouvée par la source/);
    // Le journal se rejoue dans un miroir neuf, qui sert le même acte.
    const m = creerRelais({ miroir: true }); let n = 0; for (;;) { const l = s3.relais.lireJournal(n); if (!l.length) break; for (const a of l) m.rejouer(a); n += l.length; }
    assert.equal(m.empreinteEtat(), s3.relais.empreinteEtat()); assert.equal(m.changementSource().acte.contenu.corps.publique, encore.publique); m.fermer();
    assert.ok(bao.cit); assert.deepEqual(auDepart, { changement: null });
  } finally { for (const f of [...ouverts].reverse()) await f(); await fermerP(); }
});
