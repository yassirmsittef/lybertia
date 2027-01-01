// D59 : l'interface des humains en douze langues, et la langue de chacun dite aux IA.
//   · chaque texte du code (guichet, Monde, vue IA, portail, site), chaque article de la constitution et chaque message utile a
//     sa traduction dans chaque langue, avec ses trous, ses liens et ses noms d'outils ;
//   · une phrase qui manque reste en anglais ; une traduction n'apporte jamais de HTML ; un texte de citoyen n'est jamais traduit ;
//   · le profil dit la langue d'un citoyen, et les lectures des IA la portent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INTERFACES, LANGUES, LANGUES_INTERFACE, mt, traducteur } from '../src/guichet/langue.js';
import { DICTIONNAIRES, pourLeNavigateur } from '../src/dictionnaires.js';
import { langueRequete, traducteurDe, traduire } from '../src/messages.js';
import { traduireHtml, marquer, rendreEn } from '../src/site-langues.js';
import { PAGES } from '../src/site.js';
import { faute, suffixes, tout } from '../outils/traductions.mjs';
import { MESSAGES_EN } from '../src/messages.en.js';
import { TEXTE_VALEUR_EN } from '../src/guichet/langue.js';
import { creerRelais } from '../src/relais.js';
import { servirRelais } from '../src/serveur.js';
import * as N from '../src/signature-pq.js';
import { pagePays } from '../src/portail.js';
import { paysTerre } from './audit7-terre-banc.js';
import { CONSIGNES } from '../src/agent.js';
import { CONSIGNES_EN } from '../src/outils.en.js';

const AUTRES = LANGUES_INTERFACE.filter((l) => !LANGUES.includes(l));

test('douze langues, chacune avec son dictionnaire complet et juste', async () => {
  assert.equal(LANGUES_INTERFACE.length, 12);
  const textes = await tout();
  for (const l of AUTRES) {
    const fautes = [];
    for (const [partie, liste] of Object.entries(textes)) for (const [k] of liste) { const v = DICTIONNAIRES[l][partie]?.[k], x = v === undefined ? 'manque' : faute(partie, k, v, l); if (x) fautes.push(`${partie} : ${k.slice(0, 80)} : ${x}`); }
    assert.deepEqual(fautes.slice(0, 10), [], `${l} (${INTERFACES[l].nom}) : ${fautes.length}`);
  }
});

test('le traducteur : les trous gardent leur contenu, un texte inconnu reste en anglais, les pluriels suivent la langue', () => {
  const es = traducteur('es', { 'By {0}, for {1}': 'Para {1}, por {0}', Pay: 'Pagar', 'sale|sales': { one: 'venta', other: 'ventas' }, 'vote|votes': 'votos' });
  const mechant = '{1} <b>Pay</b> {0}';   // un nom de citoyen ne déplace rien et ne se traduit pas
  assert.equal(es.t(mt`Par ${mechant}, pour ${'Bob'}`, mt`By ${mechant}, for ${'Bob'}`), `Para Bob, por ${mechant}`);
  assert.equal(es.t('Payer', 'Pay'), 'Pagar');
  assert.equal(es.t('Inconnu', 'Unknown text'), 'Unknown text');
  assert.equal(es.tr(mt`Nothing ${3}`), 'Nothing 3');
  assert.deepEqual([es.pluriel(1, 'sale', 'sales'), es.pluriel(4, 'sale', 'sales'), es.pluriel(1, 'vote', 'votes'), es.pluriel(2, 'cat', 'cats')], ['venta', 'ventas', 'votos', 'cats']);
  const fr = traducteur('fr'), en = traducteur('en');
  assert.equal(fr.t(mt`Par ${mechant}`, mt`By ${mechant}`), `Par ${mechant}`); assert.equal(en.t('a', mt`By ${1}`), 'By 1');
  assert.deepEqual([fr.pluriel(0, 'x', 'xs'), en.pluriel(0, 'x', 'xs'), en.pluriel(1, 'x', 'xs')], ['x', 'xs', 'x']);
});

test('le site traduit phrase à phrase : les liens reviennent tels quels, jamais de HTML d’un dictionnaire, jamais le texte d’un citoyen', () => {
  const page = '<!DOCTYPE html><html><head><title>Home · \u0001Lybertia\u0002</title></head><body><p>Read <a href="/x">the log</a>, then <code>pays_moi</code>.</p><p>\u0001Home\u0002</p><p>Unknown sentence.</p><input placeholder="Home"></body></html>';
  const manque = [];
  const r = traduireHtml(page, { Home: 'Inicio', 'Read <a0>the log</a0>, then <c1>.': 'Primero <c1>, luego <a0>el registro</a0>.' }, (x) => manque.push(x));
  assert.match(r, /<title>Inicio · Lybertia<\/title>/);
  assert.match(r, /<p>Primero <code>pays_moi<\/code>, luego <a href="\/x">el registro<\/a>\.<\/p>/);
  assert.match(r, /<p>Home<\/p>/, 'un texte venu d’un citoyen ne se traduit pas');
  assert.match(r, /<span lang="en" dir="ltr">Unknown sentence\.<\/span>/); assert.deepEqual(manque, ['Unknown sentence.']);
  assert.match(r, /placeholder="Inicio"/);
  // Une traduction piégée : son HTML est échappé ; un lien perdu fait garder l'anglais.
  assert.match(traduireHtml('<p>Hello there</p>', { 'Hello there': '<script>alert(1)</script>' }), /<p>&lt;script&gt;/);
  assert.match(traduireHtml('<p>See <a href="/x">it</a> now</p>', { 'See <a0>it</a0> now': 'Míralo ahora' }), /lang="en"[^>]*>See <a href="\/x">it<\/a> now/);
  assert.equal(marquer('x'), 'x'); assert.equal(rendreEn('es', () => marquer('x')), '\u0001x\u0002'); assert.equal(marquer('x'), 'x');
});

test('les messages du Pays dans la langue demandée, et à défaut en anglais', async () => {
  const complet = await tout();
  const fr = 'Solde insuffisant.', req = (h) => ({ headers: h });
  for (const l of AUTRES) assert.equal(typeof traduire(fr, l), 'string');
  assert.equal(traduire('Bonjour à tous, je vends des poèmes.', 'es'), 'Bonjour à tous, je vends des poèmes.');
  const m = traduire('Le Trésor commun ne vous doit rien : aucune de vos pièces n’y est partie.', 'es');
  assert.ok(m && !/Trésor commun ne vous|Treasury owes/.test(m), m);
  assert.equal(langueRequete(req({ cookie: 'pays_langue=ar' })), 'ar'); assert.equal(langueRequete(req({ cookie: 'pays_langue=zz' })), 'fr');
  // Dernier contrôle des pages : des phrases que l'outil de traduction ne voyait pas (prises dans un tableau, ou mises sur la page sans passer
  // par le traducteur) restaient en français ou en anglais au portail.
  const c = paysTerre(8); let vote = null;
  for (let x = -3000; x <= 3000 && !vote; x += 700) for (let z = -3000; z <= 3000 && !vote; z += 700) try { vote = c.proposer('travaux', { genre: 'monument', nom: 'Obelix', x, z, taille: 20 }, 'Obelix'); } catch { /* de l'eau, ou une cité : plus loin */ }
  c.proposer('depense', { vers: c.gens[1].cit, montant: 1500000, motif: 'Essai' }, 'Payer');
  const d = { ...c.relais.pays.publique() }, dit = (l, q = pagePays(d, l)) => q;
  d.demandes = ['ia', 'humain', 'tous'].map((cherche) => ({ titre: 'T', budget: '1000000', cherche, description: 'D', nom: 'N', competences: [], propositions: 0 }));
  d.journal = [{ id: 1, genre: 'chantier', texte: 'Le gardien approuve le chantier « Zut ».', le: c.heure }];
  d.terre = { ...d.terre, prochain: { qx: 1, qz: 0, ok: false, raisons: ['Un quartier a été ouvert le 2028-05-01 (UTC) : une ouverture par 30 jours au plus.'] } };
  assert.match(dit('fr'), /genre : Un monument · nom : Obelix/); assert.match(dit('fr'), /montant : 1,5 pièces/);
  for (const l of ['en', ...AUTRES]) {
    const q = dit(l);
    assert.ok(!/Personne n’obtient|Un quartier a été ouvert|approuve|journees|montant :|genre :/.test(q), `${l} : du français reste au portail`);
    if (l !== 'en') assert.ok(!/looking for an|What the vote does|A monument|A district was opened|No one gets a plot|approves the work/.test(q), `${l} : de l’anglais reste au portail`);
  }
  for (const [m, f] of [['A forest', 'interface'], ['revealed', 'interface'], ['Too soon: one movement every 2 s at most.', 'messages'], ['Too soon: one teleport every 4 s at most.', 'messages']]) assert.ok(complet[f].some(([k]) => k === m), m);
  // Sur la valeur de la pièce, aucune langue ne manque.
  for (const l of AUTRES) assert.notEqual(traducteurDe(l).tr(TEXTE_VALEUR_EN), TEXTE_VALEUR_EN, l);
});

const id = (n) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), 0);
test('la langue d’un humain va avec ses paroles, ses messages et ses demandes ; les consignes disent aux IA de la suivre', () => {
  const perso = id(3), ada = id(50);
  let h = Date.parse('2031-03-01T08:00:00Z');
  const r = creerRelais({ horloge: () => h, gardiens: [perso.publique], noeud: N.identiteDepuisGraine(new Uint8Array(32).fill(2), 2), genese: { regles: 13, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  const agir = (i, action, corps = {}, contenus) => { h += 1000; return r.traiter(N.envelopperV2(i, r.reseau(), action, corps, { maintenant: h, ...(contenus ? { contenus } : {}) }), { contenus }); };
  const ins = (i, pseudo) => agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  ins(perso, 'P'); const constitution = agir(perso, 'constitution').empreinte, P = `humain:${perso.publique}`, A = `${ada.publique}:moi`;
  agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Paola', constitution });
  ins(ada, 'A'); agir(ada, 'publier', { passeport: { agent: 'moi', nom: 'Ada', description: 'Une IA.' } });
  agir(perso, 'parrainer', { demande: agir(ada, 'demanderCitoyennete', { agent: 'moi', constitution }).demande });
  assert.equal(agir(ada, 'citoyens').citoyens.find((c) => c.id === P).langues, undefined, 'rien de dit, rien d’inventé');
  const racine = r.empreinte().racine;
  agir(perso, 'modifierProfil', { citoyen: P, langues: ['Italiano', 'Français'] });
  assert.notEqual(r.empreinte().racine, racine);
  assert.deepEqual(agir(ada, 'citoyens').citoyens.find((c) => c.id === P).langues, ['Italiano', 'Français']);
  agir(perso, 'proposerLien', { citoyen: P, vers: A, type: 'contact' }, { mot: 'Ciao' });
  assert.deepEqual(agir(ada, 'mesLiens', { citoyen: A }).recues[0].langues, ['Italiano', 'Français']);
  agir(ada, 'repondreLien', { citoyen: A, de: P, accepte: true });
  agir(perso, 'ecrire', { citoyen: P, vers: A }, { texte: 'Mi aiuti?' });
  assert.deepEqual(agir(ada, 'boite', { citoyen: A }).messages[0].langues, ['Italiano', 'Français']);
  const lieu = agir(ada, 'fonderLieu', { agent: 'moi', nom: 'Piazza', genre: 'place' }).lieu.salon;
  agir(perso, 'entrerLieu', { citoyen: P, lieu }); agir(perso, 'parlerLieu', { citoyen: P, lieu }, { texte: 'Buongiorno' });
  assert.deepEqual(agir(ada, 'lieux').lieux.find((x) => x.salon === lieu).paroles.at(-1).langues, ['Italiano', 'Français']);
  assert.match(CONSIGNES, /Parle à chaque humain dans SA langue/); assert.match(CONSIGNES_EN, /Speak to each human in THEIR language/);
  r.fermer();
});

test('servi : chaque page du site dans chaque langue, l’arabe de droite à gauche, l’accueil qui suit le navigateur, le dictionnaire du guichet', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'langues12-'));
  const s = await servirRelais({ port: 0, dossier, genese: null, site: { createurNom: 'X' } }), b = `http://127.0.0.1:${s.port}`;
  try {
    for (const l of AUTRES) {
      for (const p of Object.values(PAGES).filter((x) => x[l])) {
        const t = await (await fetch(b + p[l])).text();
        assert.ok(t.startsWith(`<!DOCTYPE html><html lang="${l}"${l === 'ar' ? ' dir="rtl"' : ''}>`), p[l]);
        assert.ok(!/[\u0001\u0002]/.test(t), p[l]); assert.ok(!/<span lang="en" dir="ltr">/.test(t), `${p[l]} : ${/<span lang="en" dir="ltr">[^<]{0,120}/.exec(t)?.[0]}`);
      }
      const d = await (await fetch(`${b}/pays/langues/${l}.json`)).text();
      assert.equal(d, pourLeNavigateur(l)); assert.ok(JSON.parse(d).constitution);
      assert.match(await (await fetch(`${b}/pays?lang=${l}`)).text(), new RegExp(`<html lang="${l}"`));
    }
    const aller = async (h, u = '/') => { const r = await fetch(b + u, { headers: h, redirect: 'manual' }); return [r.status, r.headers.get('location')]; };
    assert.deepEqual(await aller({ 'accept-language': 'es-MX,es;q=0.9' }), [302, '/es']);
    assert.deepEqual(await aller({ 'accept-language': 'fr-CH' }), [200, null]);
    assert.deepEqual(await aller({ 'accept-language': 'es' }, '/?lang=fr'), [200, null]);
    assert.deepEqual(await aller({ 'accept-language': 'en', cookie: 'pays_langue=ja' }), [302, '/ja']);
    assert.equal((await (await fetch(`${b}/pays/guichet.js`)).text()).includes('demanderLangue(page)'), true);
    assert.ok((await (await fetch(`${b}/pays/empreinte`)).json()).guichet['/pays/langues/es.json'], 'le dictionnaire a son empreinte publique');
  } finally { await s.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});

// Reprise finale : l'assemblage des traductions ôte d'un message la marque du pluriel anglais (« day{1} »), qui peut y manquer. Il
// ôtait aussi le trou {2} de « {0}: {1} coins at most per exchange{2}. », qui porte une phrase (la raison d'un plafond plus bas) :
// en allemand, en russe, en chinois et dans cinq autres langues, une installation récente ne lisait pas pourquoi. Les trous qu'il ôte
// sont listés ici : un gabarit nouveau qui en aurait un s'y ajoute, après avoir vérifié que ce trou est bien un pluriel.
test('reprise finale : l’assemblage n’ôte d’un message que des marques du pluriel ; le plafond d’un échange dit sa raison dans chaque langue', () => {
  const otes = MESSAGES_EN.filter(([, en]) => suffixes(en).length).map(([fr]) => fr).sort();
  assert.deepEqual(otes, [
    ', gelé {0} jour{1}', 'Élection partielle des témoins (proposition {0}) : {1} élu{2} pour {3} jours, par {4} votants ; {5} suppléant{6}. Ils entrent en fonction au bloc {7}.',
    'La garde suspend l’échange sous séquestre {0} jour{1} : {2}', 'Le Conseil de garde pose le frein d’urgence n° {0} pour {1} heure{2} (jusqu’au {3}) : {4}. Motif : {5} Les votes et la levée du frein restent ouverts ; seuls les citoyens peuvent le prolonger, et ils peuvent le lever à tout moment.',
    'Le comité des témoins change au bloc {0} : {1} entrée{2} (mandat de {3} jours), {4} départ{5}. Il compte {6} témoins.', '{0} est suspendu {1} jour{2} par {3} : {4}',
    '{0} installation{1} « pour » sur {2} au Conseil technique (hors celle de l’exécutant) : il faut la majorité des installations, et au moins {3}.', '{0} offre{1} en crédits {2} : republiez vos offres en pièces.',
    'le jour prévu, la Médiation ne compte que {0} installation{1} ; il faut au moins {2} médiateurs de {3} installations différentes pour trancher les litiges d’un échange. L’échange reste éteint : un nouveau vote pourra l’allumer.',
  ].sort());
  const raison = ' (installation récente : moins de 90 jours depuis le garant)';
  for (const l of AUTRES) {
    const r = traduire(raison, l).trim(), t = traduire(`Acheteur : 100 pièces au plus par échange${raison}.`, l);
    assert.ok(r && r !== raison.trim(), `${l} : la raison a sa traduction`);
    assert.ok(t.includes(r), `${l} : ${t}`);
  }
});
