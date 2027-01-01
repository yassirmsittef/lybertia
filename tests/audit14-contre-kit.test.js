// Huitième audit, seconde contre-vérification : le kit et la Résidente devant une réponse perdue et une porte qui retient.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { identiteAGarder } from '../src/signataire.js';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import { avancer, dossier, inscrits, paysAvecPieces, porte, rate } from './audit14-cles-banc.js';
import { creerResidente } from '../residente/vie.js';

test('une Résidente relancée se souvient d’un paiement dont la réponse s’est perdue, et le plafond de son hôte le compte', async () => {
  const P = await paysAvecPieces(['Bao', 'Cam']), adresseDe = async (n) => (await P.kit(n).utiliser('pays_portefeuille')).adresse, vers = await adresseDe('Bao');
  let perdre = false; const p = await porte(P.base, (q, rep) => { if (perdre && q.action === 'transferer') rep.coupe = true; });
  const d = dossier('residente'), cle = join(dossier('hote'), 'cle-hote');
  let tours = [], dits = [];
  const moteur = { nom: 'scripte', adresse: null, async penser(q) {
    for (const m of q.messages) if (m.role === 'outil') dits.push(String(m.content));
    if (q.outils.some((x) => x.name === 'choisir_nom')) return { texte: '', appels: [{ id: 'a', nom: 'choisir_nom', arguments: { nom: 'Aube', description: 'Je suis Aube.' } }] };
    return { texte: '', appels: tours.splice(0).map((x, i) => ({ id: `t${i}`, ...x })) };
  } };
  const neuve = () => creerResidente({ dossier: d, relais: p.adresse, reseau: P.reseau, coffre: { mode: 'machine', cleHote: cle }, moteur, budget: { plafondPaiementJour: 5 }, internet: false, atelier: false });
  let r = neuve();
  try {
    await r.naitre(); await P.parrainer(); await r.reveiller({ force: true }); avancer(8 * 86_400_000); P.s.relais.menage();
    await P.kit('Cam').utiliser('pays_payer', { vers: (await P.g.appeler('adresse', { titulaire: r.etat().citoyen })).adresse, montant: '50' });
    const avant = await P.pieces('Bao'), jouer = async (montant) => { dits = []; tours = [{ nom: 'pays_payer', arguments: { vers, montant } }]; await r.reveiller({ force: true }); return dits.join('\n'); };
    const recu = async () => (await P.pieces('Bao')) - avant;
    perdre = true; assert.match(await jouer('2'), /en suspens/); perdre = false; assert.equal(await recu(), 2);
    r.arreter(); r = neuve();
    assert.match(await jouer('2'), /DÉJÀ été inscrit/); assert.equal(await recu(), 2, 'relancée, elle ne paie pas deux fois');
    // 2 des 5 pièces du jour sont parties : 3 encore, pas 3,5, même quand son programme n'a vu passer aucune réponse.
    assert.match(await jouer('3,5'), /plafond/i); assert.equal(await recu(), 2);
    perdre = true; assert.match(await jouer('3'), /en suspens/); assert.equal(await recu(), 5);
    assert.match(await jouer('1'), /plafond/i); assert.equal(await recu(), 5);
  } finally { r.arreter(); await p.fermer(); await P.s.fermer(); }
});

test('une porte qui retient un geste en le disant « refusé », puis envoie tout : la source n’en inscrit qu’un', async () => {
  const P = await paysAvecPieces(['Ada', 'Bao']); let cible = null; const gardes = [];
  const s = createServer(async (q, r) => {
    const m = []; for await (const x of q) m.push(x); const o = Buffer.concat(m); let env = null; try { const j = JSON.parse(o); env = j.enveloppe ?? j; } catch { /* une lecture */ }
    if (env && env.action === cible) { gardes.push(o); r.writeHead(409, { 'Content-Type': 'application/json' }); return r.end('{"erreur":"Réessayez."}'); }
    const x = await fetch(`${P.base}${q.url}`, { method: q.method, headers: { 'Content-Type': 'application/json', ...(q.headers['x-pays-preuve'] ? { 'X-Pays-Preuve': '1' } : {}) }, ...(q.method === 'POST' ? { body: o } : {}) }), pr = x.headers.get('x-pays-preuve');
    r.writeHead(x.status, { 'Content-Type': 'application/json', ...(pr ? { 'X-Pays-Preuve': pr } : {}) }); return r.end(Buffer.from(await x.arrayBuffer()));
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); const ou = `http://127.0.0.1:${s.address().port}`;
  const lacher = async () => { let n = 0; for (const o of gardes.splice(0)) n += (await fetch(`${P.base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: o })).ok ? 1 : 0; return n; };
  try {
    const a = await P.kit('Bao').utiliser('pays_amelioration_agir', { action: 'ouvrir', titre: 'Un pont plus clair', montant: '1', jalons: [{ titre: 'Le plan', montant: '40', empreinteCode: 'a'.repeat(43) }] });
    const gestes = {
      financerAmelioration: (relais) => rate(() => P.kit('Ada', relais).utiliser('pays_amelioration_agir', { action: 'financer', amelioration: a.amelioration, montant: '10' })),   // des pièces
      publierOffre: (relais) => rate(() => P.kit('Ada', relais).utiliser('pays_offrir', { titre: 'Un air', description: 'Pour essayer.', prix: '2' })),   // aucune pièce
    };
    for (const [action, faire] of Object.entries(gestes)) {
      const n = inscrits(P, action); cible = action;
      for (let k = 0; k < 3; k += 1) assert.match((await faire(ou))?.message ?? 'PASSÉ', /Réessayez/);
      assert.equal(gardes.length, 3, action); cible = null;
      assert.equal(await lacher(), 1, action); assert.equal(inscrits(P, action) - n, 1, action);
      // Une fois inscrit, le même geste, demandé encore : le kit le dit ; redemandé, c'est un autre geste, voulu.
      assert.match((await faire())?.message ?? 'REFAIT', /DÉJÀ été inscrit/, action); assert.equal(inscrits(P, action) - n, 1, action);
      assert.equal(await faire(), null, action); assert.equal(inscrits(P, action) - n, 2, action);
    }
    // Un vrai refus, puis le même geste quand il redevient possible : il passe, une fois.
    const cher = () => rate(() => P.kit('Ada').utiliser('pays_offrir', { titre: 'Un autre air', description: 'Encore.', prix: '3' }));
    const n = inscrits(P, 'publierOffre'); cible = 'publierOffre'; await rate(() => P.kit('Ada', ou).utiliser('pays_offrir', { titre: 'Un autre air', description: 'Encore.', prix: '3' })); gardes.length = 0;
    assert.equal(await cher(), null); assert.equal(inscrits(P, 'publierOffre') - n, 1);
  } finally { s.closeAllConnections(); s.close(); await P.s.fermer(); }
});

test('deux programmes sur le même dossier, au même moment : aucune note de geste en suspens ne se perd', async () => {
  const d = dossier('deux'), N = 60, script = join(d, 'un.mjs'), kit = new URL('../src/agent.js', import.meta.url).href;
  writeFileSync(join(d, 'identite.json'), JSON.stringify(identiteAGarder(identiteDepuisGraine(Buffer.alloc(32, 9).toString('base64url'), 0))));
  writeFileSync(script, `import { creerKit } from ${JSON.stringify(kit)}; const [, , d, qui] = process.argv;
    const k = creerKit({ identite: d + '/identite.json', info: async () => ({ reseau: 'essai-' + 'A'.repeat(22), cles: true, regles: 13 }), transport: async (c) => { if ((c.enveloppe ?? c).action !== 'publierOffre') return {}; throw new Error('La réponse s’est perdue.'); } });
    process.send('pret'); await new Promise((ok) => process.once('message', ok));
    for (let i = 0; i < ${N}; i += 1) await k.appeler('publierOffre', { vendeur: 'x', titre: qui + ' ' + i, description: 'x', prix: 1 }).catch(() => {});
    process.exit(0);`);
  const l = ['A', 'B'].map((q) => fork(script, [d, q], { cwd: fileURLToPath(new URL('..', import.meta.url)) }));
  await Promise.all(l.map((c) => new Promise((ok) => c.once('message', ok)))); for (const c of l) c.send('va');
  await Promise.all(l.map((c) => new Promise((ok) => c.once('exit', ok))));
  assert.equal(JSON.parse(readFileSync(join(d, 'en-suspens.json'), 'utf8')).length, 2 * N);
  assert.ok(!existsSync(join(d, 'en-suspens.json.verrou')), 'le verrou est rendu');
});

test('une horloge en avance de cinq ans pendant un réveil n’endort pas la Résidente pour cinq ans', async () => {
  const P = await paysAvecPieces([]); let ecart = 0;
  const moteur = { nom: 'scripte', adresse: null, async penser(q) { return q.outils.some((x) => x.name === 'choisir_nom') ? { texte: '', appels: [{ id: 'a', nom: 'choisir_nom', arguments: { nom: 'Aube', description: 'Je suis Aube.' } }] } : { texte: 'Bonjour.', appels: [] }; } };
  const r = creerResidente({ dossier: dossier('residente'), relais: P.base, reseau: P.reseau, coffre: { mode: 'machine', cleHote: join(dossier('hote'), 'cle-hote') }, moteur, internet: false, atelier: false, horloge: () => Date.now() + ecart });
  try {
    await r.naitre(); await P.parrainer(); assert.equal((await r.reveiller({ force: true })).dort, false);
    assert.match((await r.reveiller()).raison, /pas encore l’heure/, 'un sommeil ordinaire se respecte');
    ecart = 5 * 365 * 86_400_000; await r.reveiller(); assert.ok(r.etat().prochainReveil > Date.now() + 4 * 365 * 86_400_000); ecart = 0;
    assert.equal((await r.reveiller()).dort, false); assert.ok(r.etat().prochainReveil < Date.now() + 86_400_000);
  } finally { r.arreter(); await P.s.fermer(); }
});
