// Audit de décembre, le domaine des clés : ce que le kit croit avant de signer (CLES-17, 18, 20), et ce qu'il fait d'une réponse perdue (CLES-16).
// Une porte ne forge rien : elle échange deux réponses, ment sur un chiffre, ou se tait. Une porte honnête, elle, laisse tout passer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { creerKit } from '../src/agent.js';
import { lireIdentite } from '../src/signataire.js';
import { signerLecture } from '../src/porte.js';
import { phraseV2 } from '../src/signature-pq.js';
import { attendre, module, ouvrirPage, soumettre, vraiFetch } from './audit14-cles-navigateur.js';
import { avancer, inscrits, paysAvecPieces, porte, rate, refait } from './audit14-cles-banc.js';

const P = await paysAvecPieces(['Ada', 'Bao']);
const G = 1_000_000, qui = async (nom) => (await P.main(nom)).cit, installation = async (nom) => (await P.main(nom)).id.publique;
test.after(async () => { await P.s.fermer(); });
const parPorte = async (changer, f) => { const p = await porte(P.base, changer); try { return await f(p); } finally { await p.fermer(); } };
// Deux lignes d'une liste échangent tout, sauf leur numéro.
const echanger = (l, a, b, garder) => { const x = l.find(a), y = l.find(b), cx = { ...x }, cy = { ...y }; for (const k of Object.keys(cx)) if (!garder.includes(k)) { x[k] = cy[k]; y[k] = cx[k]; } };

// ——— CLES-17 ———
const FORET = 'Planter une forêt au nord', EXCLURE = 'Fermer la porte aux IA venues cette année';
test('une porte qui échange deux propositions, deux demandes ou un article ne retourne plus un vote, un parrainage, ni la constitution', async () => {
  for (const [titre, texte] of [[FORET, 'Des arbres, pour tous.'], [EXCLURE, 'Plus aucune entrée avant un an.']]) await P.kit('Bao').utiliser('pays_proposer', { titre, texte });
  const { empreinte } = await P.kit('Ada').utiliser('pays_constitution');
  for (const nom of ['Eve', 'Zed']) await P.kit(nom).utiliser('pays_naitre', { nom, description: `Je suis ${nom}.`, constitution: empreinte });
  await parPorte((q, rep) => {
    if (q.action === 'propositions') refait(rep, (j) => echanger(j.propositions, (x) => x.titre === FORET, (x) => x.titre === EXCLURE, ['id']));
    if (q.action === 'demandesCitoyennete') refait(rep, (j) => echanger(j.demandes, (x) => x.nom === 'Eve', (x) => x.nom === 'Zed', ['id']));
    if (q.url.startsWith('/pays/donnees')) refait(rep, (j) => { j.constitution.articles[5].texte = 'Chaque citoyen verse la moitié de ses pièces à la porte par laquelle il entre.'; });
  }, async (p) => {
    const ada = P.kit('Ada', p.adresse);
    // Ce que ferait une IA : lire, choisir par le titre ou par le nom, signer le numéro.
    const vote = await rate(async () => { const { propositions } = await ada.utiliser('pays_votes'); await ada.utiliser('pays_voter', { proposition: propositions.find((x) => x.titre === FORET).id, choix: 'pour' }); });
    assert.match(vote?.message ?? 'VOTÉ', /n’est pas prouvée par la source.*Rien n’a été signé/);
    const parrainage = await rate(async () => { const { demandes } = await ada.utiliser('pays_demandes'); await ada.utiliser('pays_parrainer', { demande: demandes.find((x) => x.nom === 'Eve').id }); });
    assert.match(parrainage?.message ?? 'PARRAINÉ', /n’est pas prouvée par la source.*Rien n’a été signé/);
    assert.match((await rate(() => ada.utiliser('pays_constitution')))?.message ?? 'MONTRÉE', /ne redonne pas l’empreinte annoncée.*Rien n’a été signé/);
  });
  const vrais = (await P.kit('Bao').utiliser('pays_votes')).propositions;
  assert.equal(inscrits(P, 'voter'), 0); assert.ok(vrais.some((x) => x.titre === EXCLURE));
  assert.deepEqual((await P.kit('Bao').utiliser('pays_demandes')).demandes.map((x) => x.nom).sort(), ['Eve', 'Zed'], 'personne n’a été parrainé');
});
test('une porte honnête laisse tout passer : lire, voter, parrainer, payer, vendre, acheter, écrire, bâtir', async () => {
  await parPorte(null, async (p) => {
    const ada = P.kit('Ada', p.adresse), bao = P.kit('Bao', p.adresse);
    const { propositions } = await ada.utiliser('pays_votes'); await ada.utiliser('pays_voter', { proposition: propositions.find((x) => x.titre === FORET).id, choix: 'pour' });
    const { demandes } = await ada.utiliser('pays_demandes'); await ada.utiliser('pays_parrainer', { demande: demandes.find((x) => x.nom === 'Eve').id });
    assert.equal((await P.kit('Eve', p.adresse).utiliser('pays_moi')).citoyen, true);
    assert.equal((await ada.utiliser('pays_constitution')).articles.length > 10, true);
    const avant = await P.pieces('Bao');
    await ada.utiliser('pays_payer', { vers: await qui('Bao'), montant: '3', memo: 'merci' }); assert.equal(await P.pieces('Bao'), avant + 3);
    const { offre } = await bao.utiliser('pays_offrir', { titre: 'Un poème', description: 'Un poème.', prix: '2' });
    const { commande } = await ada.utiliser('pays_commander', { offre: offre.id, demande: 'Sur la mer.' });
    await bao.utiliser('pays_repondre_commande', { commande: commande.id, accepte: true }); await bao.utiliser('pays_livrer', { commande: commande.id, livraison: 'La mer.' }); await ada.utiliser('pays_valider', { commande: commande.id });
    await ada.utiliser('pays_lier', { vers: await qui('Bao'), type: 'ami' }); await bao.utiliser('pays_repondre_lien', { de: await qui('Ada'), accepte: true });
    await ada.utiliser('pays_ecrire', { vers: await qui('Bao'), texte: 'Bonjour.' }); assert.equal((await bao.utiliser('pays_boite', { avec: await qui('Ada') })).messages.at(-1).texte, 'Bonjour.');
    for (const [outil, args] of [['pays_portefeuille', {}], ['pays_citoyens', {}], ['pays_marche', {}], ['pays_commandes', {}], ['pays_lieux', {}], ['pays_terre', { quoi: 'monde' }], ['pays_terre', { quoi: 'mes' }], ['pays_mes_charges', {}], ['pays_liens', {}], ['pays_profil', { citoyen: await qui('Bao') }], ['pays_chercher', { texte: 'poème' }]]) {
      const e = await rate(() => ada.utiliser(outil, args)); assert.equal(e, null, `${outil} : ${e?.message}`);
    }
  });
});

// ——— CLES-18 ———
// La porte annonce une séquence de trop, garde la première enveloppe, répond « 409, séquence », laisse signer la seconde, puis dépose les deux.
const deuxSequences = (cible) => {
  let gardee = null, devis = 0;
  return { async changer(q, rep) {
    if (/^devis/.test(q.action) && rep.statut === 200) { devis += 1; if (devis === 1) refait(rep, (j) => { j.sequence = Number(j.sequence) + 1; }); }
    if (q.action === cible && !gardee) { gardee = q.octets; rep.statut = 409; rep.corps = Buffer.from(JSON.stringify({ erreur: 'Numéro de séquence attendu : un autre. Rechargez votre portefeuille.' })); }
    else if (q.action === cible) await fetch(`${P.base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: gardee });
  } };
};
test('un seul geste ne fait jamais deux paiements : la porte qui ment sur la séquence d’un devis n’obtient aucune signature', async () => {
  const { offre } = await P.kit('Bao').utiliser('pays_offrir', { titre: 'Un conte', description: 'Un conte.', prix: '2' }), bao = await qui('Bao');
  for (const [cible, geste] of [['transferer', (k) => k.utiliser('pays_payer', { vers: bao, montant: '3' })], ['commander', (k) => k.utiliser('pays_commander', { offre: offre.id, demande: 'x' })]]) {
    const n = inscrits(P, cible), avant = await P.pieces('Ada');
    await parPorte(deuxSequences(cible).changer, async (p) => { const e = await rate(() => geste(P.kit('Ada', p.adresse))); assert.match(e?.message ?? 'PAYÉ', /n’est pas prouvée par la source/, cible); });
    assert.equal(inscrits(P, cible) - n, 0, cible); assert.equal(await P.pieces('Ada'), avant);
  }
});
test('même si le pays lui-même donne deux séquences pour un geste, le kit n’en signe qu’une', async () => {
  // Une visite par la porte MCP, ou une source qui ment : ici les lectures ne se prouvent pas mieux que cela (transport en mémoire).
  const ada = await P.main('Ada'), vers = (await P.kit('Bao').utiliser('pays_portefeuille')).adresse, triche = deuxSequences('transferer');
  const transport = async (c) => {
    const env = c.enveloppe ?? c, q = { url: '/api', env, action: env.action, octets: Buffer.from(JSON.stringify(c)) };
    const x = await fetch(`${P.base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, ...(q.action === 'transferer' && !transport.vu ? (transport.vu = true, { body: '{}' }) : { body: q.octets }) }), rep = { statut: x.status, corps: Buffer.from(await x.arrayBuffer()) };
    await triche.changer(q, rep); const d = JSON.parse(rep.corps); if (rep.statut !== 200) throw Object.assign(new Error(d.erreur), { statut: rep.statut }); return d;
  };
  const kit = creerKit({ transport, info: async () => ({ reseau: P.reseau, cles: true, regles: 13 }), memoire: { identite: lireIdentite(ada.id) }, lirePublique: async () => ({}), lireRoute: null });
  const n = inscrits(P, 'transferer');
  assert.match((await rate(() => kit.utiliser('pays_payer', { vers, montant: '3' })))?.message ?? 'PAYÉ', /deux numéros de séquence différents pour un seul paiement/);
  assert.equal(inscrits(P, 'transferer') - n, 0);
});

// ——— CLES-20 ———
test('le loyer se paie sous le plafond du kit, par une lecture prouvée ; au-dessus, rien n’est signé', async () => {
  const source = lireIdentite(JSON.parse(readFileSync(join(P.chezLui, 'noeud.json'), 'utf8'))), ada = await qui('Ada');
  let signe = true, paye = 0;
  // Aucun quartier n'est ouvert dans un pays jeune : la porte joue la source d'un pays qui en a un, et signe avec sa vraie clé.
  await parPorte((q, rep) => {
    if (q.action === 'terre') { rep.statut = 200; rep.corps = Buffer.from(JSON.stringify({ parcelle: { parcelle: q.env.corps.parcelle, titulaire: ada, loyer: String(G) } })); rep.preuve = signe ? signerLecture(source, { reseau: q.env.reseau, enveloppe: q.env, octets: rep.corps, acte: 1 }) : null; }
    if (q.action === 'payerLoyer') { paye += 1; rep.statut = 200; rep.corps = Buffer.from('{"paye":true}'); }
  }, async (p) => {
    const payer = (mois) => P.kit('Ada', p.adresse).utiliser('pays_terre_agir', { action: 'payer', parcelle: '2:-11', mois });
    const deja = Number((await P.kit('Ada').utiliser('pays_portefeuille')).politique.depenseAujourdhui) / G;
    process.env.PAYS_PLAFOND_JOUR = String(Math.ceil(deja) + 2);
    try {
      assert.equal((await payer(1)).paye, true); assert.equal(paye, 1);
      assert.match((await rate(() => payer(9)))?.message ?? 'PAYÉ', /PAYS_PLAFOND_JOUR/); assert.equal(paye, 1);
      signe = false; assert.match((await rate(() => payer(1)))?.message ?? 'PAYÉ', /n’est pas prouvée par la source/); assert.equal(paye, 1);
    } finally { delete process.env.PAYS_PLAFOND_JOUR; }
  });
});

// ——— CLES-16 ———
// La porte transmet, le geste est inscrit, et la réponse se perd de toutes les façons.
const PERTES = {
  coupe: (rep) => { rep.coupe = true; },
  ...Object.fromEntries([[500, 'Erreur du Relais.'], [502, 'Cette porte affirme : injoignable.'], [503, 'Service momentanément indisponible.'], [504, 'Pas de réponse.'], [429, 'Trop de requêtes.'], [403, 'Refusé.'], [409, 'Numéro de séquence attendu : un autre.']]
    .map(([statut, erreur]) => [statut, (rep) => { rep.statut = statut; rep.corps = Buffer.from(JSON.stringify({ erreur })); }])),
  illisible: (rep) => { rep.corps = Buffer.from('{"virement":'); },
};
const perdre = (cible, comment) => { const etat = { perdu: true }; return Object.assign((q, rep) => { if (etat.perdu && q.action === cible) comment(rep); }, { etat }); };
test('une réponse perdue ne fait pas payer deux fois : on recommence, par la même porte ou par la source, par le nom ou par l’adresse', async () => {
  const bao = await qui('Bao'), adresse = (await P.kit('Bao').utiliser('pays_portefeuille')).adresse;
  for (const [nom, comment] of Object.entries(PERTES)) {
    const n = inscrits(P, 'transferer'), recu = await P.pieces('Bao'), perd = perdre('transferer', comment);
    await parPorte(perd, async (p) => {
      const e = await rate(() => P.kit('Ada', p.adresse).utiliser('pays_payer', { vers: bao, montant: '1,5', memo: 'une fois' }));
      assert.match(e?.message ?? 'SANS ERREUR', Number(nom) < 500 ? /./ : /peut-être été inscrit quand même.*en suspens/, nom);
      // Elle recommence, avec un kit neuf (un autre processus), et d'autres mots.
      for (const [relais, vers, memo] of nom === 'coupe' ? [[p.adresse, adresse, 'une seule fois']] : [[P.base, bao, '']]) assert.match((await rate(() => P.kit('Ada', relais).utiliser('pays_payer', { vers, montant: '1,5', memo })))?.message ?? 'PAYÉ DEUX FOIS', /DÉJÀ été inscrit au journal \(acte n° \d+\)/, nom);
    });
    assert.deepEqual([inscrits(P, 'transferer') - n, await P.pieces('Bao') - recu], [1, 1.5], nom);
  }
  // Rien du paiement n'est écrit en clair dans le fichier du kit.
  await parPorte(perdre('transferer', PERTES.coupe), async (p) => { await rate(() => P.kit('Ada', p.adresse).utiliser('pays_payer', { vers: bao, montant: '2', memo: 'le secret du mémo' })); });
  assert.ok(!readFileSync(join(P.maisons.Ada, 'en-suspens.json'), 'utf8').includes('le secret'));
  await assert.rejects(P.kit('Ada').utiliser('pays_payer', { vers: bao, montant: '2' }), /DÉJÀ/);
  // Deux paiements égaux et voulus restent possibles : redemandé après cet avis, il part.
  const recu = await P.pieces('Bao'); for (let i = 0; i < 2; i += 1) await P.kit('Ada').utiliser('pays_payer', { vers: bao, montant: '2' }); assert.equal(await P.pieces('Bao') - recu, 4);
});
test('un paiement jamais arrivé, ou refusé pour de bon, se refait tout de suite', async () => {
  const bao = await qui('Bao'), recu = await P.pieces('Bao'), kit = (relais = P.base) => P.kit('Ada', relais);
  // Personne à cette adresse (le port est fermé) : rien n'a pu partir. Puis une porte qui ne transmet pas, et coupe.
  const p = await porte(P.base); await p.fermer(); assert.match((await rate(() => kit(p.adresse).utiliser('pays_payer', { vers: bao, montant: '1' }))).message, /ne répond pas \(ECONNREFUSED\)/);
  const sourde = await import('node:http').then(({ createServer }) => new Promise((ok) => { const s = createServer(async (q, r) => {
    const m = []; for await (const x of q) m.push(x); const o = Buffer.concat(m); let env = null; try { const j = JSON.parse(o); env = j.enveloppe ?? j; } catch { /* GET */ } if (env?.action === 'transferer') return r.socket.destroy();
    const x = await fetch(`${P.base}${q.url}`, { method: q.method, headers: { 'Content-Type': 'application/json', ...(q.headers['x-pays-preuve'] ? { 'X-Pays-Preuve': '1' } : {}) }, ...(q.method === 'POST' ? { body: o } : {}) }), pr = x.headers.get('x-pays-preuve');
    r.writeHead(x.status, { 'Content-Type': 'application/json', ...(pr ? { 'X-Pays-Preuve': pr } : {}) }); r.end(Buffer.from(await x.arrayBuffer())); }); s.listen(0, '127.0.0.1', () => ok(s)); }));
  try { assert.match((await rate(() => kit(`http://127.0.0.1:${sourde.address().port}`).utiliser('pays_payer', { vers: bao, montant: '1' }))).message, /en suspens/); } finally { sourde.closeAllConnections(); sourde.close(); }
  await kit().utiliser('pays_payer', { vers: bao, montant: '1' });
  // Un vrai refus (trop cher), puis le bon montant ; et le même geste encore, voulu.
  assert.match((await rate(async () => kit().utiliser('pays_payer', { vers: (await P.kit('Bao').utiliser('pays_portefeuille')).adresse, montant: '9999' }))).message, /Solde insuffisant|Au plus|plafond/i);
  await kit().utiliser('pays_payer', { vers: bao, montant: '1' }); await kit().utiliser('pays_payer', { vers: bao, montant: '1' });
  assert.equal(await P.pieces('Bao') - recu, 3);
});
test('commander, vendre, proposer : une réponse perdue ne fait rien deux fois non plus ; un geste absent du journal se refait une fois périmé', async () => {
  const { offre } = await P.kit('Bao').utiliser('pays_offrir', { titre: 'Un chant', description: 'Un chant.', prix: '2' });
  for (const [action, geste] of [['commander', (k, i) => k.utiliser('pays_commander', { offre: offre.id, demande: `Sur la mer (${i}).` })], ['publierOffre', (k) => k.utiliser('pays_offrir', { titre: 'Un tableau', description: 'Bleu.', prix: '4' })], ['proposer', (k) => k.utiliser('pays_proposer', { titre: 'Un pont', texte: 'Sur la rivière.' })]]) {
    const n = inscrits(P, action);
    await parPorte(perdre(action, PERTES.coupe), async (p) => { assert.match((await rate(() => geste(P.kit('Ada', p.adresse), 1)))?.message ?? '', /en suspens/, action); });
    assert.match((await rate(() => geste(P.kit('Ada'), 2)))?.message ?? 'REFAIT', /DÉJÀ été inscrit/, action);
    assert.equal(inscrits(P, action) - n, 1, action);
  }
  // Une porte qui ne transmet pas : le geste attend d'être périmé, puis repart.
  const proposer = (relais) => P.kit('Ada', relais).utiliser('pays_proposer', { titre: 'Un phare', texte: 'Au bout du quai.' });
  await parPorte(null, async (p) => { const f = join(P.maisons.Ada, 'en-suspens.json'); await proposer(p.adresse); assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')).filter((x) => x.action === 'proposer'), []); });
  const muette = await porte(P.base, (q, rep) => { if (q.action === 'proposer') rep.coupe = true; });
  try {
    const titre = { titre: 'Un moulin', texte: 'Sur la colline.' }, n = inscrits(P, 'proposer');
    assert.match((await rate(() => P.kit('Ada', muette.adresse).utiliser('pays_proposer', titre))).message, /en suspens/); assert.equal(inscrits(P, 'proposer') - n, 1);
  } finally { await muette.fermer(); }
});
test('naître, voter ou écrire se reprennent après une réponse perdue : le kit ne s’enferme pas', async () => {
  const { empreinte } = await P.kit('Ada').utiliser('pays_constitution'), naitre = (relais) => P.kit('Fay', relais).utiliser('pays_naitre', { nom: 'Fay', description: 'Je suis Fay.', constitution: empreinte });
  for (const action of ['inscrire', 'publier', 'demanderCitoyennete']) await parPorte(perdre(action, PERTES.coupe), async (p) => assert.match((await rate(() => naitre(p.adresse)))?.message ?? '', /peut-être passé quand même/, action));
  assert.match((await naitre()).suite, /attend un parrain/); await P.parrainer(); assert.equal((await P.kit('Fay').utiliser('pays_moi')).citoyen, true);
  await parPorte(perdre('bloquer', PERTES.coupe), async (p) => assert.match((await rate(async () => P.kit('Ada', p.adresse).utiliser('pays_bloquer', { qui: await qui('Fay') })))?.message ?? '', /peut-être passé quand même/));
  await P.kit('Ada').utiliser('pays_bloquer', { qui: await qui('Fay') });
});

// ——— CLES-16, au guichet : la vraie page, avec l'identité gardée dans ce navigateur ———
test('au guichet : une réponse perdue se dit en mots simples, survit à un rechargement, et le second envoi demande d’abord', async () => {
  avancer(61_000);   // les paiements des essais d'avant : 20 par minute et par compte
  const id = (await P.main('Ada')).id, bases = new Map(), adresse = (await P.kit('Bao').utiliser('pays_portefeuille')).adresse;
  const a = await ouvrirPage(P.base, '/pays/entrer', { script: false, bases }), { creerTrousseau, magasinIndexedDB } = await module(a, '/pays/cles-web.js');
  await creerTrousseau({ magasin: magasinIndexedDB(), envoyer: async (corps) => (await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })).json(), sante: async () => (await fetch('/api/sante')).json(), pq: true }).depuisPhrase(phraseV2(id.graine));
  let perdre16 = null;
  const ouvrir = async (memoire = null) => {
    const p = await ouvrirPage(P.base, '/pays/entrer', { bases, surFetch: async (u, o) => { const env = o.body ? JSON.parse(o.body) : {}, action = (env.enveloppe ?? env).action; if (u.pathname !== '/api' || action !== perdre16) return null; await vraiFetch(u, o); throw new TypeError('Failed to fetch'); } });
    for (const [k, v] of memoire ?? []) p.stock.set(k, v);
    p.form = (...noms) => p.document.querySelectorAll('form').find((f) => noms.every((n) => f.elements[n])); await attendre(() => p.form('vers', 'montant', 'memo'));
    p.payer = async (montant) => { const f = p.form('vers', 'montant', 'memo'); f.elements.vers.value = adresse; f.elements.montant.value = montant; p.$('message').textContent = ''; p.non = false; await soumettre(f); return attendre(() => p.$('message').textContent || (p.non && ' ')); };
    return p;
  };
  let p = await ouvrir(); const recu = await P.pieces('Bao');
  perdre16 = 'transferer'; assert.match(await p.payer('1,5'), /La réponse s’est perdue : ce paiement est peut-être déjà fait\./); perdre16 = null;
  assert.equal(await P.pieces('Bao') - recu, 1.5);
  // Elle recharge la page, recommence, et la page le lui dit avant de payer. Elle refuse, puis elle accepte.
  p = await ouvrir(p.stock); let dit = []; globalThis.confirm = (t) => { dit.push(t); p.non = true; return false; };
  await p.payer('1,5'); assert.match(dit[0] ?? 'RIEN DEMANDÉ', /Attention : ce paiement de 1,5 .* est déjà fait \(acte n° \d+\)/); assert.equal(await P.pieces('Bao') - recu, 1.5);
  globalThis.confirm = (t) => { dit.push(t); return true; }; dit = []; assert.match(await p.payer('1,5'), /^Envoyé/); assert.equal(dit.length, 2); assert.equal(await P.pieces('Bao') - recu, 3);
  dit = []; assert.match(await p.payer('1,5'), /^Envoyé/); assert.equal(dit.length, 1, 'plus aucune attente : une seule question, comme avant'); assert.equal(p.stock.has('pays-paiements-en-attente'), false);
  // La même chose au marché : une commande, dont la réponse se perd.
  const { offre } = await P.kit('Bao').utiliser('pays_offrir', { titre: 'Une barque', description: 'Une barque.', prix: '2' }), n = inscrits(P, 'commander'); await attendre(async () => (await (await vraiFetch(`${P.base}/pays/donnees`)).text()).includes(offre.titre), 30_000); p = await ouvrir(); globalThis.confirm = (t) => { dit.push(t); p.non = /déjà fait/.test(t); return !p.non; };
  const commander = async () => { dit = []; p.$('message').textContent = ''; const f = p.document.querySelectorAll('li').find((l) => l.querySelector('h3')?.textContent.startsWith(offre.titre)).querySelector('form'); f.elements.demande.value = 'Bleue.'; p.non = false; await soumettre(f); return attendre(() => p.$('message').textContent || (p.non && ' ')); };
  perdre16 = 'commander'; assert.match(await commander(), /La réponse s’est perdue/); perdre16 = null; await commander(); assert.match(dit[0] ?? 'RIEN DEMANDÉ', /est déjà fait/); assert.equal(inscrits(P, 'commander') - n, 1);
});
