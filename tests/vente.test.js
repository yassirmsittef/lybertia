// D118 : la vente de pièces du créateur (src/vente.js, src/site-vente.js, outils/vente.mjs), fermée par défaut, essayée en faux argent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { creerRelais } from '../src/relais.js';
import { confirmerHeure, servirRelais } from '../src/serveur.js';
import { centimes, creerVente, ibanValide, lireNumero, lirePrixMinimum, lireReglagesVente, montantTexte, raisonsDeFermeture } from '../src/vente.js';
import { TEXTE_REEL } from '../src/socle.js';
import { executer } from '../outils/vente.mjs';
import { JOUR, N, PIECE } from './audit7-terre-banc.js';

const EXEMPLE = JSON.parse(readFileSync(new URL('../service/vente.exemple.json', import.meta.url), 'utf8'));
const conditions = { version: '1', fr: 'Conditions relues.', en: 'Reviewed terms.' };
const ESSAI = { ...EXEMPLE, etat: 'essai', prix: '3.00', minimum: 5, maximum: 100, total: 150, conditions };
const OUVERTE = { ...ESSAI, etat: 'ouverte', avis: { de: 'Me Exemple', date: '2027-02-10' }, paiement: { beneficiaire: 'Le créateur', iban: 'CH93 0076 2011 6238 5295 7' } };
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); return true; });
const NOUVELLE = 'La valeur de la pièce n’est pas garantie. Le créateur vend une partie de ses pièces.';

test('fermée par défaut, et tant que tout n’est pas là', () => {
  assert.equal(creerVente({}).etat().mode, 'fermee');
  const { r } = lireReglagesVente(EXEMPLE);
  assert.ok(r, 'le modèle se lit'); assert.equal(r.etat, 'fermee');
  const plein = { reel: true, vendeur: 'X', contact: 'a@b.ch', prixMinimum: 200, phrase: NOUVELLE };
  assert.deepEqual(raisonsDeFermeture(lireReglagesVente(OUVERTE).r, plein), []);
  // Tant que le Pays affiche que son créateur ne vend rien, rien n'ouvre : la phrase d'aujourd'hui ferme la vente.
  assert.match(raisonsDeFermeture(lireReglagesVente(OUVERTE).r, { ...plein, phrase: TEXTE_REEL }).join(), /TEXTE_REEL/);
  for (const [x, o, motif] of [[{ avis: { de: '', date: '2027-02-10' } }, {}, /avis/], [{ avis: { de: 'Me X', date: '2027-02-31' } }, {}, /avis/], [{ conditions: EXEMPLE.conditions }, {}, /projet/], [{ paiement: { beneficiaire: 'X', iban: 'CH93 0076 2011 6238 5295 8' } }, {}, /IBAN/],
    [{}, { reel: false }, /faux argent/], [{ etat: 'essai' }, {}, /faux argent/], [{}, { vendeur: '' }, /vendeur/], [{}, { contact: '' }, /contact/], [{}, { porte: true }, /porte/], [{}, { prixMinimum: null }, /LYBERTIA_PRIX_MINIMUM/]]) {
    const non = raisonsDeFermeture(lireReglagesVente({ ...OUVERTE, ...x }).r, { ...plein, ...o });
    assert.equal(non.length, 1, JSON.stringify([x, o, non])); assert.match(non[0], motif);
  }
  // Des réglages faux, ou illisibles, ferment.
  for (const x of [{ prix: '0' }, { devise: 'EUR' }, { prix: 0.5 }, { prix: '-1' }, { devise: 'BTC' }, { minimum: 0 }, { maximum: 4 }, { total: 99 }, { pays: [] }, { pays: ['Suisse'] }, { conditions: null }]) assert.equal(lireReglagesVente({ ...ESSAI, ...x }).r, null, JSON.stringify(x));
  // Le prix le plus bas est un réglage privé du serveur (chiffres d'essai) : sans lui, rien n'ouvre ; sous lui, les réglages sont refusés ; aucun message ne le dit.
  assert.deepEqual(['2.00', '2,5', '0', '', undefined, 'deux'].map(lirePrixMinimum), [200, 250, null, null, null, null]);
  assert.ok(lireReglagesVente({ ...ESSAI, prix: '2.00' }, 200).r); assert.equal(lireReglagesVente({ ...ESSAI, prix: '1.99' }, 200).r, null);
  assert.doesNotMatch([...lireReglagesVente({ ...ESSAI, prix: '1.99' }, 200).raisons, ...raisonsDeFermeture(lireReglagesVente(OUVERTE).r, { ...plein, prixMinimum: null })].join(), /\d/, 'aucun chiffre');
  const ouvrir = (x, p) => creerVente({ reglages: () => ({ ...OUVERTE, ...x }), reel: () => true, vendeur: () => 'X', contact: () => 'a@b.ch', phrase: NOUVELLE, lecture: { disponibles: () => 150 }, ...p }).etat().mode;
  assert.deepEqual([ouvrir({}, {}), ouvrir({}, { prixMinimum: () => 'deux' }), ouvrir({}, { prixMinimum: () => '3.01' }), ouvrir({}, { prixMinimum: () => '3.00' })], ['fermee', 'fermee', 'fermee', 'ouverte']);
  assert.equal(creerVente({ reglages: () => { throw new Error('x'); } }).etat().mode, 'fermee');
  refuse(() => creerVente({}).commander({}), 409, /pas ouverte/);
});

test('les montants : des centimes entiers, un IBAN contrôlé, un numéro sans lettres à confondre', () => {
  assert.deepEqual(['0.50', '0,5', '12', '1.05', '1.005', '', '1e3', ' 3 '].map(centimes), [50, 50, 1200, 105, null, null, null, 300]);
  assert.deepEqual([5, 50, 12345].map(montantTexte), ['0.05', '0.50', '123.45']);
  assert.deepEqual(['CH9300762011623852957', 'CH9300762011623852958', 'x'].map(ibanValide), [true, false, false]);
  assert.deepEqual(['v-0123abcd', 'V0123ABCD', 'V-O123ABCD', 'V-12'].map(lireNumero), ['V-0123ABCD', 'V-0123ABCD', 'V-0123ABCD', null]);
});

// Un vrai Relais : le créateur, ses premières pièces libérées, et des citoyens qu'il a parrainés.
function banc(o = {}) {
  const ctx = { heure: Date.now() - 80 * JOUR, G: N.nouvelleIdentite() };
  ctx.options = { horloge: () => ctx.heure, gardiens: [ctx.G.publique], noeud: N.nouvelleIdentite(2), genese: { regles: 13, piece: { createur: { personnelle: { publique: ctx.G.publique, cle: ctx.G.cle } } } }, ...o };
  ctx.relais = creerRelais(ctx.options);
  ctx.v2 = (id, action, corps = {}, p = {}) => { ctx.heure += 2100; return ctx.relais.traiter(N.envelopperV2(id, ctx.relais.reseau(), action, corps, { maintenant: ctx.heure, ...p }), { contenus: p.contenus }); };
  const inscrire = (id, p) => ctx.v2(id, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(id).empreinte } });
  inscrire(ctx.G, 'Gardien');
  const { empreinte } = ctx.v2(ctx.G, 'constitution');
  ctx.HG = `humain:${ctx.G.publique}`;
  ctx.v2(ctx.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  ctx.gens = ['Ada', 'Bo', 'Cléa'].map((nom) => {
    const id = N.nouvelleIdentite(); inscrire(id, nom);
    ctx.v2(ctx.G, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { humain: true, nom, constitution: empreinte }).demande });
    const cit = `humain:${id.publique}`;
    return { id, cit, adresse: ctx.v2(id, 'adresse', { titulaire: cit }).adresse };
  });
  ctx.adresseG = ctx.v2(ctx.G, 'adresse', { titulaire: ctx.HG }).adresse;
  ctx.liberer = () => { ctx.heure += 31 * JOUR; ctx.relais.menage(); };
  ctx.payer = (vers, pieces, memo) => { const grains = String(BigInt(pieces) * BigInt(PIECE)), d = ctx.v2(ctx.G, 'devis', { de: ctx.HG, vers, grains, memo }); return ctx.v2(ctx.G, 'transferer', { de: ctx.HG, vers, grains, frais: d.frais, sequence: d.sequence, memo }); };
  ctx.vente = (reglages, p = {}) => creerVente({ reglages: () => reglages, lecture: ctx.relais.lectureVente(), horloge: () => ctx.heure, ...p });
  return ctx;
}
const oui = { pays: 'CH', majeur: 'oui', conditions: '1', risques: 'oui' };

test('commander, payer en faux argent, livrer : la livraison se lit au journal, jamais sur parole', () => {
  const ctx = banc(), [ada, bo] = ctx.gens, v = ctx.vente(ESSAI);
  // Avant la première libération, il n'y a rien à vendre.
  refuse(() => v.commander({ ...oui, adresse: ada.adresse, pieces: '10' }), 409, /pas assez de pièces libérées/);
  ctx.liberer();
  for (const [x, statut, motif] of [[{ pieces: '4' }, 400, /Entre 5 et 100/], [{ pieces: '101' }, 400, /Entre/], [{ pieces: '10.5' }, 400, /entier/], [{ pays: 'FR' }, 403, /résidents/], [{ majeur: null }, 403, /18 ans/], [{ conditions: '0' }, 400, /conditions/], [{ risques: null }, 400, /risques/],
    [{ adresse: 'essai1xyz' }, 404, /citoyen/], [{ adresse: ctx.adresseG }, 404, /citoyen/], [{ adresse: ctx.HG }, 404, /citoyen/]]) refuse(() => v.commander({ ...oui, adresse: ada.adresse, pieces: '10', ...x }), statut, motif);
  const c = v.commander({ ...oui, adresse: ada.adresse, pieces: '10' });
  assert.deepEqual([c.etat, c.montant, c.essai, c.paiement], ['attente', 3000, true, null]);
  assert.match(c.numero, /^V-[0-9A-HJKMNP-TV-Z]{8}$/); assert.equal(c.suivi.length, 16);
  // Le numéro est public : sans le code de suivi, rien ne se lit ni ne s'annule.
  refuse(() => v.lire(c.numero, 'X'), 404, /Aucune commande/); refuse(() => v.annuler(c.numero, ''), 404, /Aucune commande/); refuse(() => v.payerEssai(c.numero, null), 404, /Aucune commande/);
  // Des pièces envoyées avant le paiement, avec ce numéro : la commande attend toujours.
  assert.equal(v.lire(c.numero, c.suivi).etat, 'attente');
  assert.equal(v.payerEssai(c.numero, c.suivi).etat, 'payee');
  refuse(() => v.annuler(c.numero, c.suivi), 409, /ne s’annule plus/); refuse(() => v.payerEssai(c.numero, c.suivi), 409, /déjà/);
  // Trop peu, un autre mot, un autre compte : ce n'est pas la livraison.
  ctx.payer(ada.adresse, 9, c.numero); assert.equal(v.lire(c.numero, c.suivi).etat, 'payee');
  ctx.payer(ada.adresse, 10, 'merci'); assert.equal(v.lire(c.numero, c.suivi).etat, 'payee');
  ctx.payer(bo.adresse, 10, c.numero); assert.equal(v.lire(c.numero, c.suivi).etat, 'payee');
  const p = ctx.payer(ada.adresse, 10, c.numero), fin = v.lire(c.numero, c.suivi);
  assert.deepEqual([fin.etat, fin.txid], ['livree', p.txid]);
  // Sans que l'acheteur revienne, le passage du serveur voit la livraison ; et une vente refermée laisse suivre une commande.
  let r = ESSAI; const w = creerVente({ reglages: () => r, lecture: ctx.relais.lectureVente(), horloge: () => ctx.heure }), z = w.commander({ ...oui, adresse: bo.adresse, pieces: '5' });
  w.payerEssai(z.numero, z.suivi); r = null; ctx.payer(bo.adresse, 5, z.numero); w.balayer();
  assert.deepEqual([w.etat(), w.liste()[0].etat, w.lire(z.numero, z.suivi).etat], [{ mode: 'fermee', suivre: true }, 'livree', 'livree']);
  refuse(() => v.remboursee(c.numero), 409, /livree/);
  ctx.relais.fermer();
});

test('les limites : par compte, en tout, et celles du Pays ; une commande impayée ne réserve rien', () => {
  const ctx = banc(), [ada, bo, clea] = ctx.gens; ctx.liberer();
  const v = ctx.vente(ESSAI), cde = (q, n) => v.commander({ ...oui, adresse: q.adresse, pieces: String(n) });
  const a = cde(ada, 60), b = cde(ada, 60);          // deux commandes impayées : rien n'est pris
  assert.equal(v.etat().reste, 150);
  v.payerEssai(a.numero, a.suivi); assert.equal(v.etat().reste, 90);
  refuse(() => v.payerEssai(b.numero, b.suivi), 409, /100 pièces par compte/);
  const d = cde(bo, 80), e = cde(clea, 80); v.payerEssai(d.numero, d.suivi);
  refuse(() => v.payerEssai(e.numero, e.suivi), 409, /ne reste pas/);
  // Remboursée : la place revient. Le montant reçu doit être exact au centime.
  v.remboursee(d.numero); assert.equal(v.etat().reste, 90);
  refuse(() => v.payee(e.numero, '239.99'), 409, /240\.00 CHF, exactement/); assert.equal(v.payee(e.numero, '240.00').etat, 'payee');
  // Le plafond du Pays (500 pièces reçues sans travailler, par famille) : refusé avant de prendre l'argent.
  const large = ctx.vente({ ...ESSAI, maximum: 5000, total: 9000 });
  refuse(() => large.commander({ ...oui, adresse: ada.adresse, pieces: '501' }), 409, /pièces/);
  // Une commande impayée expire après 7 jours, puis s'efface ; un virement en retard passe encore avant l'effacement.
  const f = cde(bo, 5); ctx.heure += 8 * JOUR; assert.equal(v.lire(f.numero, f.suivi).etat, 'expiree');
  assert.equal(v.payee(f.numero, '15.00').etat, 'payee');
  ctx.heure += 40 * JOUR; refuse(() => v.lire(b.numero, b.suivi), 404, /Aucune/); assert.equal(v.lire(f.numero, f.suivi).etat, 'payee', 'une commande payée reste');
  ctx.relais.fermer();
});

test('ouverte pour de vrai : l’IBAN se montre, le faux argent n’existe plus', () => {
  const ctx = banc(), [ada] = ctx.gens; ctx.liberer();
  const v = ctx.vente(OUVERTE, { reel: () => true, vendeur: () => 'X', contact: () => 'a@b.ch', prixMinimum: () => '2.00', phrase: NOUVELLE });
  const c = v.commander({ ...oui, adresse: ada.adresse, pieces: '10' });
  assert.deepEqual(c.paiement, OUVERTE.paiement); assert.equal(c.essai, false);
  refuse(() => v.payerEssai(c.numero, c.suivi), 403, /faux argent/);
  assert.equal(ctx.vente(OUVERTE, { reel: () => true, vendeur: () => 'X', contact: () => 'a@b.ch', prixMinimum: () => '2.00' }).etat().mode, 'fermee', 'avec la phrase d’aujourd’hui, fermée');
  ctx.relais.fermer();
});

test('l’outil du vendeur : liste, payee, registre, et ce qui empêche d’ouvrir', () => {
  const dossier = mkdtempSync(join(tmpdir(), 'vente-')), reglages = join(dossier, 'vente.json');
  writeFileSync(reglages, JSON.stringify(ESSAI));
  const lance = (...a) => { const l = []; const code = executer(a, { env: {}, langue: 'fr', dire: (x) => l.push(x) }); return { code, t: l.join('\n') }; };
  assert.match(lance('liste', '--dossier', dossier).t, /jamais ouvert/); assert.ok(!existsSync(join(dossier, 'vente.db')), 'rien ne naît tant que rien ne se vend');
  const ctx = banc(), [ada] = ctx.gens; ctx.liberer();
  const v = ctx.vente(ESSAI, { fichier: join(dossier, 'vente.db'), horloge: Date.now }), c = v.commander({ ...oui, adresse: ada.adresse, pieces: '10' });
  assert.match(lance('liste', '--dossier', dossier).t, new RegExp(`${c.numero}  attente`));
  assert.throws(() => executer(['payee', c.numero, '--recu', '3', '--dossier', dossier, '--reglages', reglages], { env: {}, langue: 'fr' }), /30\.00 CHF/);
  const r = lance('payee', c.numero, '--recu', '30.00', '--dossier', dossier, '--reglages', reglages);
  assert.ok(r.t.includes(ada.adresse) && r.t.includes(`le mot : ${c.numero}`), r.t);
  assert.equal(v.lire(c.numero, c.suivi).etat, 'payee', 'le serveur voit le geste de l’outil');
  const csv = lance('registre', '--dossier', dossier).t.split('\n'); assert.equal(csv.length, 2); assert.ok(csv[1].startsWith(`"${c.numero}","payee"`)); assert.ok(!csv.join().includes(c.suivi));
  assert.equal(lance('verifier', '--reglages', join('service', 'vente.exemple.json')).code, 1);
  v.fermer(); ctx.relais.fermer();
});

test('le site : fermée par défaut ; à l’essai, tout le chemin par les formulaires, sans script', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'vente-site-')), ctx = banc({ fichier: join(dossier, 'relais.db') }); ctx.liberer();
  const { gens: [ada], G, options: { noeud } } = ctx; ctx.relais.fermer();
  confirmerHeure({ dossier });
  const lancer = (vente) => servirRelais({ port: 0, dossier, gardiens: [G.publique], noeud, site: { createurNom: 'X', ...(vente ? { vente } : {}) } });
  let s = await lancer(null), base = `http://127.0.0.1:${s.port}`;
  const page = async (p) => (await fetch(base + p)).text(), poster = async (p, corps, entetes = {}) => { const r = await fetch(base + p, { method: 'POST', body: new URLSearchParams(corps), headers: entetes }); return { statut: r.status, t: await r.text() }; };
  try {
    const f = await page('/acheter-des-pieces'); assert.match(f, /Cette vente est fermée/); assert.ok(!f.includes('/acheter-des-pieces/commander'), 'aucun formulaire');
    assert.match(await page('/en/buy-coins'), /This sale is closed/); assert.match(await page('/obtenir-des-pieces'), /href="\/acheter-des-pieces"/);
    assert.equal((await poster('/acheter-des-pieces/commander', { ...oui, adresse: ada.adresse, pieces: '10' })).statut, 409);
    assert.ok(!existsSync(join(dossier, 'vente.db')), 'aucune base');
  } finally { await s.fermer(); }
  s = await lancer(ESSAI); base = `http://127.0.0.1:${s.port}`;
  try {
    const o = await page('/acheter-des-pieces'); assert.match(o, /faux argent/); assert.match(o, /3,00 CHF/); assert.match(o, /Suisse/); assert.match(await page('/en/buy-coins'), /3\.00 CHF/);
    const corps = { ...oui, langue: 'fr', adresse: ada.adresse, pieces: '10' };
    assert.equal((await poster('/acheter-des-pieces/commander', corps, { Origin: 'https://ailleurs.example' })).statut, 403);
    // Un vrai navigateur envoie « Origin: null » pour nos formulaires (no-referrer) : accepté s'il dit lui-même « same-origin », jamais sinon.
    for (const [de, statut] of [['same-origin', 404], ['same-site', 403], ['cross-site', 403], [null, 403]]) for (const p of ['/acheter-des-pieces/suivre', ...(statut === 403 ? ['/createur/verifier'] : [])]) assert.equal((await poster(p, { langue: 'fr', numero: 'x', suivi: 'x' }, { Origin: 'null', ...(de ? { 'Sec-Fetch-Site': de } : {}) })).statut, statut, `${de} ${p}`);
    assert.equal((await poster('/createur/verifier', { langue: 'fr', declaration: 'x' }, { Origin: 'null', 'Sec-Fetch-Site': 'same-origin' })).statut, 200);
    const k = await poster('/acheter-des-pieces/commander', { ...corps, adresse: '<script>x</script>' }); assert.equal(k.statut, 404); assert.ok(!k.t.includes('<script>x'));
    const c = await poster('/acheter-des-pieces/commander', corps); assert.equal(c.statut, 200, c.t);
    const numero = /V-[0-9A-Z]{8}/.exec(c.t)[0], suivi = /name="suivi" value="([0-9A-Z]{16})"/.exec(c.t)[1];
    assert.match(c.t, /30,00 CHF/); assert.match(c.t, /Votre code de suivi/);
    assert.match((await poster('/acheter-des-pieces/payer-essai', { langue: 'en', numero, suivi })).t, /Paid, the coins are about to leave/);
    const relu = (await poster('/acheter-des-pieces/suivre', { langue: 'fr', numero, suivi })).t; assert.match(relu, /Payée/); assert.ok(!relu.includes('Votre code de suivi'));
    assert.equal((await poster('/acheter-des-pieces/suivre', { langue: 'fr', numero, suivi: 'A'.repeat(16) })).statut, 404);
    // Rien de la vente dans le journal ni dans les données publiques.
    assert.ok(!(await page('/pays/donnees')).includes(numero));
    // Les données et le contact le disent, quand la vente existe.
    assert.match(await page('/donnees-et-contact'), /Si vous achetez des pièces au créateur/);
  } finally { await s.fermer(); }
  // Une commande ne se perd pas : la copie du jour la contient, en 600, comme la base.
  const s2 = await servirRelais({ port: 0, dossier, gardiens: [G.publique], noeud, sauvegardes: join(dossier, 'copies') }); await s2.fermer();
  const copie = join(dossier, 'copies', readdirSync(join(dossier, 'copies')).find((x) => x.startsWith('vente-'))), lue = new DatabaseSync(copie, { readOnly: true });
  assert.equal(lue.prepare('SELECT COUNT(*) AS n FROM commandes').get().n, 1); lue.close();
  for (const x of [copie, join(dossier, 'vente.db')]) assert.equal(statSync(x).mode & 0o777, 0o600, x);
});
