// Huitième audit, contre-vérification des clés, suite : douze pannes que les essais ne voyaient pas. Chacun de ces essais en voit une : il
// échoue si l'on casse exprès, dans le kit (src/agent.js), la page (src/guichet/guichet.js) ou le trousseau (src/guichet/cles-web.js), la
// ligne qu'il garde.
import { createServer } from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { REFUS_DEFINITIF, signerLecture } from '../src/porte.js';
import { phraseV2 } from '../src/signature-pq.js';
import { creerTrousseau, magasinMemoire } from '../src/guichet/cles-web.js';
import { attendre, module, ouvrirPage, soumettre, vraiFetch } from './audit14-cles-navigateur.js';
import { avancer, identite, inscrits, paysAvecPieces, porte, rate, refait } from './audit14-cles-banc.js';

const P = await paysAvecPieces(['Ada', 'Bao']), MINUTE = 60_000, HEURE = 60 * MINUTE;
test.after(async () => { await P.s.fermer(); });
const parPorte = async (changer, f) => { const p = await porte(P.base, changer); try { return await f(p.adresse); } finally { await p.fermer(); } };
const dire = (rep, statut, d) => { rep.statut = statut; rep.corps = Buffer.from(JSON.stringify(d)); };
const offrir = (titre, relais = P.base) => rate(() => P.kit('Ada', relais).utiliser('pays_offrir', { titre, description: 'Pour essayer.', prix: '2' }));
// La porte transmet le geste, qui est inscrit, puis sa réponse se perd.
const perdre = (action) => (q, rep) => { if (q.action === action) rep.coupe = true; };

// ——— Le kit : les gestes en suspens ———
test('« attendez » (408, 429), dit par une porte qui a transmis : le geste reste noté, et ne part pas deux fois', async () => {
  for (const statut of [408, 429]) {
    const n = inscrits(P, 'publierOffre'), titre = `Un air ${statut}`;
    await parPorte((q, rep) => { if (q.action === 'publierOffre') dire(rep, statut, { erreur: 'Attendez une minute.' }); }, async (ou) => { assert.match((await offrir(titre, ou))?.message ?? 'SANS ERREUR', /Attendez une minute/); });
    assert.match((await offrir(titre))?.message ?? 'REFAIT', /DÉJÀ été inscrit/, String(statut)); assert.equal(inscrits(P, 'publierOffre') - n, 1, String(statut));
  }
});
test('aucun journal lisible : le kit ne signe pas de nouveau, même quand l’enveloppe perdue est périmée', async () => {
  const n = inscrits(P, 'publierOffre'); await parPorte(perdre('publierOffre'), async (ou) => { assert.match((await offrir('Une ombre', ou))?.message ?? '', /en suspens/); });
  avancer(20 * MINUTE);
  // L'acte n° 1 se lit encore (il prouve le pays) ; tout le reste du journal, non.
  await parPorte((q, rep) => { if ((q.url.startsWith('/pays/journal') && !q.url.endsWith('depuis=0&limite=1')) || q.action === 'gesteInscrit') dire(rep, 503, { erreur: 'Indisponible.' }); }, async (ou) => { assert.match((await offrir('Une ombre', ou))?.message ?? 'REFAIT', /aucune adresse n’a pu montrer son journal.*Rien n’a été signé/); });
  assert.equal(inscrits(P, 'publierOffre') - n, 1); assert.match((await offrir('Une ombre'))?.message ?? 'REFAIT', /DÉJÀ été inscrit/);
});
test('« refusé », dit par une porte qui a transmis : un geste qui engage des pièces reste noté', async () => {
  const ouvrir = (relais = P.base) => rate(() => P.kit('Ada', relais).utiliser('pays_amelioration_agir', { action: 'ouvrir', titre: 'De plus belles ombres', jalons: [{ titre: 'Ombres', montant: '3', empreinteCode: 'E'.repeat(43) }], montant: '2' }));
  const n = inscrits(P, 'ouvrirAmelioration'), avant = await P.pieces('Ada');
  await parPorte((q, rep) => { if (q.action === 'ouvrirAmelioration') { assert.equal(rep.statut, 200, String(rep.corps)); dire(rep, 400, { erreur: 'Refusé.' }); } }, async (ou) => { assert.match((await ouvrir(ou))?.message ?? 'SANS ERREUR', /Refusé/); });
  assert.match((await ouvrir())?.message ?? 'REFAIT', /DÉJÀ été inscrit/); assert.equal(inscrits(P, 'ouvrirAmelioration') - n, 1); assert.equal(await P.pieces('Ada'), avant - 2);
});
test('un refus signé par la source règle le geste : il se refait aussitôt, dès que la raison a disparu, même par une porte', async () => {
  const n = inscrits(P, 'publierOffre'), moi = (await P.main('Ada')).cit; let preuve = null;
  await P.g.appeler('suspendre', { citoyen: moi, jours: 1, raison: 'Un essai du refus.' });
  await parPorte((q, rep) => { if (q.action === 'publierOffre') preuve = rep.preuve; }, async (ou) => {
    assert.match((await offrir('Une lyre', ou))?.message ?? 'PASSÉ', /suspendue/); assert.ok(preuve, 'la source signe son refus');
    await P.g.appeler('leverSuspension', { citoyen: moi });
    preuve = null; assert.equal(await offrir('Une lyre', ou), null); assert.equal(preuve, null, 'un geste accepté n’a pas cette preuve');
  });
  assert.equal(inscrits(P, 'publierOffre') - n, 1);
});
test('un refus que la source n’a pas signé, ou signé pour un autre geste, ne règle rien : la porte n’en tire pas un second', async () => {
  const n = inscrits(P, 'publierOffre'), autre = identite(98); let vrai = null;
  await parPorte((q, rep) => { if (q.action === 'leverSuspension') vrai = rep.preuve; }, async (ou) => { assert.ok(await rate(() => P.kit('Ada', ou).utiliser('pays_lever_suspension', { citoyen: 'Bao' }))); }); assert.ok(vrai);
  const fausses = [(env) => signerLecture(autre, { reseau: env.reseau, enveloppe: env, octets: REFUS_DEFINITIF, acte: 1 }), () => vrai, () => null];
  for (const [k, faire] of fausses.entries()) {
    await parPorte((q, rep) => { if (q.action === 'publierOffre') { assert.equal(rep.statut, 200); dire(rep, 403, { erreur: 'Refusé.' }); rep.preuve = faire(q.env); } }, async (ou) => { assert.match((await offrir(`Un gong ${k}`, ou))?.message ?? 'PASSÉ', /Refusé/); });
    assert.match((await offrir(`Un gong ${k}`))?.message ?? 'REFAIT', /DÉJÀ été inscrit/, String(k));
  }
  assert.equal(inscrits(P, 'publierOffre') - n, fausses.length);
});
test('une porte retient les enveloppes, dit « refusé », et cache l’acte du journal : un seul geste passe, même réessayé pendant plus d’une heure', async () => {
  let cible = null, sourd = false; const gardes = [];
  const s = createServer(async (q, r) => {
    const m = []; for await (const x of q) m.push(x); const o = Buffer.concat(m); let env = null; try { const j = JSON.parse(o); env = j.enveloppe ?? j; } catch { /* une lecture publique */ }
    if (env && (env.action === cible || (sourd && env.action === 'gesteInscrit'))) { if (env.action === cible) gardes.push(o); r.writeHead(409, { 'Content-Type': 'application/json' }); r.end('{"erreur":"Réessayez."}'); return; }
    const x = await vraiFetch(`${P.base}${q.url}`, { method: q.method, headers: { 'Content-Type': 'application/json', ...(q.headers['x-pays-preuve'] ? { 'X-Pays-Preuve': '1' } : {}) }, ...(q.method === 'POST' ? { body: o } : {}) }), pr = x.headers.get('x-pays-preuve');
    let corps = Buffer.from(await x.arrayBuffer());
    if (q.url.startsWith('/pays/journal')) { const d = JSON.parse(corps); d.actes = (d.actes ?? []).filter((a) => a.contenu?.action !== cible); corps = Buffer.from(JSON.stringify(d)); }
    r.writeHead(x.status, { 'Content-Type': 'application/json', ...(pr ? { 'X-Pays-Preuve': pr } : {}) }); r.end(corps);
  });
  await new Promise((ok) => { s.listen(0, '127.0.0.1', ok); }); const ou = `http://127.0.0.1:${s.address().port}`;
  const envoyer = async (o) => (await vraiFetch(`${P.base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: o })).status, numero = (o) => { const j = JSON.parse(o); return (j.enveloppe ?? j).nonce; };
  try {
    const a = await P.kit('Bao').utiliser('pays_amelioration_agir', { action: 'ouvrir', titre: 'Un pont plus clair', montant: '1', jalons: [{ titre: 'Le plan', montant: '150', empreinteCode: 'a'.repeat(43) }] });
    const financer = (montant) => () => P.kit('Ada', ou).utiliser('pays_amelioration_agir', { action: 'financer', amelioration: a.amelioration, montant });
    // La première enveloppe passe : la source le dit, et le kit s'arrête.
    for (const [action, f] of [['publierOffre', () => P.kit('Ada', ou).utiliser('pays_offrir', { titre: 'Un air lent', description: 'Pour essayer.', prix: '2' })], ['financerAmelioration', financer('10')]]) {
      cible = action; gardes.length = 0; const n = inscrits(P, action); await rate(f); assert.equal(await envoyer(gardes[0]), 200);
      let dit = ''; for (let k = 0; k < 14 && !/DÉJÀ été inscrit/.test(dit); k += 1) { avancer(5 * MINUTE); dit = (await rate(f))?.message ?? 'PASSÉ'; }
      assert.match(dit, /DÉJÀ été inscrit/, action); avancer(HEURE); P.s.relais.menage(); for (const o of gardes) await envoyer(o);
      assert.equal(inscrits(P, action) - n, 1, action); avancer(HEURE);
    }
    // Rien n'est passé : un même numéro ne ressert que neuf minutes, puis le kit attend que la dernière enveloppe soit périmée. Des numéros différents ne valent jamais ensemble.
    cible = 'publierOffre'; gardes.length = 0; const vus = new Map(), n = inscrits(P, cible);
    for (let k = 0; k < 12; k += 1) { const avant = gardes.length; await rate(() => P.kit('Ada', ou).utiliser('pays_offrir', { titre: 'Un air vif', description: 'Pour essayer.', prix: '2' })); if (gardes.length > avant) { const x = numero(gardes.at(-1)); vus.set(x, [...(vus.get(x) ?? []), k * 3]); } avancer(3 * MINUTE); }
    for (const t of vus.values()) assert.ok(t.at(-1) - t[0] < 9, JSON.stringify([...vus.values()]));
    assert.ok(vus.size >= 2); const l = [...vus.values()]; for (let k = 1; k < l.length; k += 1) assert.ok(l[k][0] - l[k - 1].at(-1) >= 6, JSON.stringify(l));
    await envoyer(gardes[0]); await envoyer(gardes.at(-1)); assert.ok(inscrits(P, cible) - n <= 1); avancer(HEURE);
    // La porte cache même la réponse de la source : ce qui sort des pièces ne se signe plus par elle.
    cible = 'financerAmelioration'; sourd = true; gardes.length = 0; await rate(financer('11')); avancer(20 * MINUTE);
    assert.match((await rate(financer('11')))?.message ?? 'PASSÉ', /aucune adresse n’a pu montrer/); assert.equal(gardes.length, 1);
  } finally { s.closeAllConnections(); s.close(); }
});
test('charges, médiations, signalements, échanges : une porte ne les invente pas, le kit veut la preuve de la source', async () => {
  const inventees = new Set(['mesCharges', 'mediations', 'moderation', 'mesEchanges']), vues = new Set();
  await parPorte((q, rep) => { if (inventees.has(q.action)) { vues.add(q.action); dire(rep, 200, { charges: ['Gouverneur'], affaires: [], signalements: [], echanges: [] }); rep.preuve = null; } }, async (ou) => {
    for (const [outil, args] of [['pays_mes_charges', {}], ['pays_mediations', {}], ['pays_signalements', {}], ['pays_echange', { quoi: 'mes' }]]) assert.match((await rate(() => P.kit('Ada', ou).utiliser(outil, args)))?.message ?? 'CRUE', /n’est pas prouvée par la source/, outil);
  });
  assert.deepEqual(vues, inventees);
});

// ——— La page : les paiements en attente ———
const bases = new Map(); let comment = null;   // l'appareil d'Ada, et ce que devient la réponse d'un paiement
const ouvrir = async (memoire = null) => {
  const adresse = (await P.kit('Bao').utiliser('pays_portefeuille')).adresse;
  if (!bases.size) {
    const a = await ouvrirPage(P.base, '/pays/entrer', { script: false, bases }), { creerTrousseau: creer, magasinIndexedDB } = await module(a, '/pays/cles-web.js');
    await creer({ magasin: magasinIndexedDB(), envoyer: async () => { throw new Error('rien à envoyer'); }, sante: async () => (await fetch('/api/sante')).json(), pq: true }).depuisPhrase(phraseV2((await P.main('Ada')).id.graine));
  }
  const p = await ouvrirPage(P.base, '/pays/entrer', { bases, surFetch: async (u, o) => { const e = o.body ? JSON.parse(o.body) : {}; if (!comment || u.pathname !== '/api' || (e.enveloppe ?? e).action !== 'transferer') return null; await vraiFetch(u, o); return comment(); } });
  for (const [k, v] of memoire ?? []) p.stock.set(k, v);
  const form = () => p.document.querySelectorAll('form').find((f) => ['vers', 'montant', 'memo'].every((n) => f.elements[n])); await attendre(form);
  // Payer, puis ce que la page a dit, et ce qu'elle a demandé. On répond non dès qu'elle parle d'un paiement déjà fait.
  p.payer = async (montant) => { const f = form(), dit = []; let non = false; globalThis.confirm = (t) => { dit.push(t); non = /déjà fait/.test(t); return !non; }; f.elements.vers.value = adresse; f.elements.montant.value = montant; p.$('message').textContent = ''; await soumettre(f); await attendre(() => p.$('message').textContent || non); return { message: p.$('message').textContent, dit: dit.join(' | ') }; };
  return p;
};
test('au guichet, « attendez » (429) après un paiement transmis : le second envoi demande d’abord', async () => {
  let p = await ouvrir(); const n = inscrits(P, 'transferer');
  comment = () => new Response('{"erreur":"Trop de requêtes."}', { status: 429, headers: { 'Content-Type': 'application/json' } }); assert.match((await p.payer('1,5')).message, /Trop de requêtes/); comment = null;
  p = await ouvrir(p.stock); assert.match((await p.payer('1,5')).dit, /est déjà fait \(acte n° \d+\)/); assert.equal(inscrits(P, 'transferer') - n, 1);
});

// ——— Combien de temps on s'en souvient ———
test('le kit se souvient d’un geste perdu deux heures plus tard, même après un autre geste', async () => {
  const n = inscrits(P, 'publierOffre'); await parPorte(perdre('publierOffre'), async (ou) => { assert.match((await offrir('Une barque', ou))?.message ?? '', /en suspens/); });
  avancer(2 * HEURE); assert.equal(await offrir('Une rame'), null); assert.match((await offrir('Une barque'))?.message ?? 'REFAIT', /DÉJÀ été inscrit/); assert.equal(inscrits(P, 'publierOffre') - n, 2);
});
test('la page se souvient d’un paiement perdu le lendemain', async () => {
  let p = await ouvrir(); const n = inscrits(P, 'transferer');
  comment = () => { throw new TypeError('Failed to fetch'); }; assert.match((await p.payer('2,5')).message, /La réponse s’est perdue/); comment = null;
  avancer(25 * HEURE); p = await ouvrir(p.stock); assert.match((await p.payer('2,5')).dit, /est déjà fait \(acte n° \d+\)/); assert.equal(inscrits(P, 'transferer') - n, 1);
});

// ——— Le kit et la source ———
test('une porte qui cache l’acte de son journal : le kit le cherche aussi chez la source qu’elle annonce', async () => {
  const n = inscrits(P, 'publierOffre'); let perd = true;
  await parPorte((q, rep) => {
    if (q.action === 'publierOffre' && perd) rep.coupe = true;
    if (q.url.startsWith('/api/sante')) refait(rep, (j) => { j.porte = { tiers: true, source: `${P.base}/` }; });
    if (q.url.startsWith('/pays/journal')) refait(rep, (j) => { j.actes = j.actes.filter((a) => a.contenu?.action !== 'publierOffre'); });
  }, async (ou) => {
    assert.match((await offrir('Un filet', ou))?.message ?? '', /en suspens/); perd = false; avancer(20 * MINUTE);
    assert.match((await offrir('Un filet', ou))?.message ?? 'REFAIT', /DÉJÀ été inscrit/); assert.equal(inscrits(P, 'publierOffre') - n, 1);
  });
});
test('la clé de la source remplacée par le Conseil de garde : le kit dit pourquoi il ne croit pas, et quoi faire', async () => {
  const autre = identite(99);
  await parPorte((q, rep) => { if (q.url === '/pays/cle-source.json') dire(rep, 200, { changement: { conseil: true } }); if (rep.preuve) rep.preuve = signerLecture(autre, { reseau: q.env.reseau, enveloppe: q.env, octets: rep.corps, acte: 1 }); }, async (ou) => {
    assert.match((await rate(() => P.kit('Ada', ou).utiliser('pays_votes')))?.message ?? 'CRU', /^Le Conseil de garde a remplacé la clé de la source.*le kit le plus récent.*Rien n’a été signé/);
  });
});

// ——— Le trousseau de la page : la phrase de secours, et l'identité à qui elle est ———
const trousseau = (magasin) => creerTrousseau({ magasin, envoyer: async () => { throw new Error('rien à envoyer'); }, sante: async () => ({ reseau: P.reseau, cles: true, regles: 13 }), pq: true });
test('revenir avec sa phrase efface celle d’une autre identité, qui n’a plus rien à faire ici', async () => {
  const magasin = magasinMemoire(), t = trousseau(magasin); await t.nouvelle(); assert.ok(magasin.brut.has('phrase'));
  await t.depuisPhrase(phraseV2(new Uint8Array(32).fill(5))); assert.equal(magasin.brut.has('phrase'), false);
});
test('la phrase d’une autre identité n’est jamais montrée comme la sienne', async () => {
  const magasin = magasinMemoire(), t = trousseau(magasin), ailleurs = magasinMemoire(), autre = trousseau(ailleurs);
  await t.depuisPhrase(phraseV2(new Uint8Array(32).fill(6))); await autre.nouvelle();
  // Un onglet fermé au milieu d'une création : la phrase neuve est rangée, l'identité d'avant est encore là.
  await magasin.ecrire('phrase', await ailleurs.lire('phrase')); assert.equal(await t.phraseANoter(), null);
});
test('une identité neuve : sa phrase est rangée avant elle, jamais après', async () => {
  const magasin = magasinMemoire(), ordre = [], t = trousseau({ ...magasin, ecrire: async (cle, v) => { ordre.push(cle); return magasin.ecrire(cle, v); } });
  await t.nouvelle(); assert.deepEqual(ordre.slice(0, 2), ['phrase', 'identite']);
});
