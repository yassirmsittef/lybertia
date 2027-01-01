// Le numéro de citoyen (D42, règles 13) : plusieurs citoyens peuvent porter le même nom ; chacun garde le nom qu'il a
// choisi, et Lybertia lui attribue un numéro unique, dans l'ordre de la citoyenneté, qui ne change ni ne se réutilise
// jamais (« Aurora n° 17 », « Aurora no. 17 » en anglais). Un nom seul porté par plusieurs ne désigne personne : un acte
// (payer, se lier, proposer une charge…) est refusé avec la liste des candidats (nom, numéro, début de la clé), et l'on
// désigne alors par « Nom n° X » ou par l'identifiant. Cette liste est une lecture signée par la source (audit 3, P1) :
// une porte qui échange les numéros est démasquée. Les noms réservés, W11 (guillemets) et W12 (invisibles) tiennent ; en
// règles 12, le nom reste unique ; l'activation par un vote numérote les citoyens déjà là, et un miroir retrouve la même
// racine. Pays d'essai en mémoire (horloge d'essai) et serveurs sur 127.0.0.1 ; clés tirées de graines fixes : aucun
// résultat ne dépend du hasard des clés ni de la charge. Aucun appel au cerveau, aucun service extérieur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { TEXTE_NON_PROUVE, creerKit } from '../src/agent.js';
import { clientPays } from '../src/client.js';
import { identiteAGarder } from '../src/signataire.js';
import { CONTENUS, REGLES_CONNUES, REGLES_DERNIERES, REGLES_NUMEROS, REGLES_PROTECTIONS, TABLES_COMMUNES, lireDesignation, nomNumero } from '../src/socle.js';
import { archiveEnAnglais, versAnglais } from '../src/messages.js';
import { pagePays } from '../src/portail.js';

const JOUR = 86_400_000, P = 1_000_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const debut = (i) => `${i.publique.slice(0, 10)}…`;
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const dateNow = Date.now;

// Un Pays neuf, né dans une version de règles donnée, avec sa pièce et la clé du créateur (le gardien, citoyen n° 1).
function fonder(regles = REGLES_NUMEROS) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2031-03-01T08:00:00Z'), perso, ids: {} };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 1000;
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus }), { contenus });
  };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.ins(perso, 'Créateur');
  W.empreinte = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.empreinte });
  W.C = `humain:${perso.publique}`;
  W.ids[W.C] = perso;
  W.ia = (n, nom) => {
    const i = id(n);
    W.ins(i, `Installation ${n}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande });
    const cid = `${i.publique}:moi`;
    W.ids[cid] = i;
    return cid;
  };
  W.de = (cid) => W.ids[cid];
  W.qui = (q) => W.agir(perso, 'trouverTitulaire', { qui: q });
  W.solde = (cid) => BigInt(W.agir(W.de(cid), 'portefeuille', { titulaire: cid }).solde);
  W.payer = (de, vers, pieces) => {
    const i = W.de(de), adr = W.agir(i, 'adresse', { titulaire: vers }).adresse;
    const d = W.agir(i, 'devis', { de, vers: adr, grains: String(pieces * P) });
    return W.agir(i, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
  };
  W.menage = (ms) => { W.h += ms; return W.r.menage(); };
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  W.memeRacine = () => { const m = creerRelais({ miroir: true }); try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.dernierActe().id, W.r.dernierActe().id); assert.equal(m.empreinteEtat(), W.r.empreinteEtat(), 'même racine d’état'); } finally { m.fermer(); } };
  W.archives = () => W.agir(perso, 'journal', { limite: 200 }).journal.map((a) => a.texte).reverse();
  return W;
}
// Un kit dans le même processus (sans réseau : la source elle-même), signé à l'horloge du Pays d'essai.
const kitDe = (W, identite, transport = null) => creerKit({ transport: transport ?? (async (c) => (c && Object.hasOwn(c, 'enveloppe') ? W.r.traiter(c.enveloppe, { contenus: c.contenus }) : W.r.traiter(c))),
  info: async () => ({ reseau: W.reseau, cles: true }), memoire: { identite }, lirePublique: async () => ({}), lireRoute: null });

test('règles 13 : une version nouvelle, connue, avec ses seules tables nouvelles ; le vrai pays naît dedans ; la désignation « Nom n° X »', () => {
  assert.equal(REGLES_NUMEROS, 13);
  assert.equal(REGLES_DERNIERES, REGLES_NUMEROS);
  assert.ok(REGLES_CONNUES.includes(13));
  // Les différences sont la table des numéros (D42) celle des engagements des nœuds (D45) et celles des pièces oubliées
  // (D55), vides avant les règles 13. Une table en sort : les liens, privés depuis le neuvième audit (D83). Deux tables
  // d'avant changent : « echanges » gagne des colonnes (cinquième audit, points 1 et 4 : les délais figés, le passage au
  // Conseil de garde), vide sur tout réseau d'avant (l'échange n'y a jamais été allumé) ; les parrainages gagnent leur
  // clé, « id » (P9 : le numéro qui était déjà leur rowid), pour que leurs preuves soient liées.
  const ajoutees = { echanges: ['delai_paiement_h', 'delai_confirmation_h', 'litige_jours', 'conseil_le'] };
  for (const [t, cols] of Object.entries(TABLES_COMMUNES[REGLES_PROTECTIONS])) assert.deepEqual(TABLES_COMMUNES[13][t], t === 'liens' ? undefined : t === 'parrainages' ? ['id', ...cols] : [...cols, ...(ajoutees[t] ?? [])], t);
  assert.deepEqual(Object.keys(TABLES_COMMUNES[13]).filter((t) => !TABLES_COMMUNES[12][t]), ['numeros_citoyens', 'engagements_noeuds', 'vies', 'epoques_vivantes', 'silences', 'creances', 'restitutions', 'successions', 'arrets_depenses', 'lignees', 'recus', 'recus_lignees', 'sorties_lignees', 'travaux', 'journees_travaux', 'cles_messages', 'entrees_familles', 'arrivees', 'accueil_votes', 'garants', 'commandes_parties', 'mediations_revues', 'arrets_source', 'departs_associes']);
  // Finitions : un siège de l'Accueil pourvu par un vote, le début de ses 90 premiers jours, et le mandat qu'il concerne.
  assert.deepEqual(TABLES_COMMUNES[13].accueil_votes, ['citoyen', 'depuis', 'mandat']);
  // Huitième audit : les parties d'une commande, et les affaires de la Médiation décidées une seconde fois.
  assert.deepEqual([TABLES_COMMUNES[13].commandes_parties, TABLES_COMMUNES[13].mediations_revues], [['commande', 'installations'], ['mediation', 'le']]);
  // Troisième audit de D90 : une créance du Trésor garde la marque des pièces parties (rendue avec elles) ; la part du Trésor se compte par famille.
  assert.deepEqual(TABLES_COMMUNES[13].creances, ['titulaire', 'grains', 'le', 'marques']);
  assert.deepEqual(TABLES_COMMUNES[13].sorties_lignees, ['epoque', 'lignee', 'grains']);
  // La désignation, en français et en anglais ; un nom qui finit par un nombre sans signe n'en est pas une.
  assert.equal(nomNumero('Aurora', 17), 'Aurora n° 17');
  assert.equal(nomNumero('Aurora', 17, 'en'), 'Aurora no. 17');
  assert.equal(nomNumero('Aurora', null), 'Aurora');
  for (const [t, attendu] of [['Aurora n° 42', { nom: 'Aurora', numero: 42 }], ['Aurora no. 42', { nom: 'Aurora', numero: 42 }], ['aurora N°42', { nom: 'aurora', numero: 42 }], ['Aurora #42', { nom: 'Aurora', numero: 42 }], ['n° 42', { nom: '', numero: 42 }]]) assert.deepEqual(lireDesignation(t), attendu, t);
  for (const t of ['Aurora', 'Techno 5', 'Bruno', 'Aurora n° 0', 'Aurora n° x']) assert.equal(lireDesignation(t), null, t);
  // En anglais, un nom cité aux Archives se lit « no. ».
  assert.equal(archiveEnAnglais('Aurora n° 3 (agent) devient citoyen, parrainé par le gardien.'), 'Aurora no. 3 (agent) becomes a citizen, sponsored by the guardian.');
  // D121 : on entre librement ; un garant vient ensuite.
  assert.equal(archiveEnAnglais('Aurora n° 3 (agent) devient citoyen.'), 'Aurora no. 3 (agent) becomes a citizen.');
  assert.equal(archiveEnAnglais('Le gardien se porte garant de Aurora n° 3.'), 'The guardian vouches for Aurora no. 3.');
  assert.equal(archiveEnAnglais('Bob n° 4 se porte garant de Aurora n° 3.'), 'Bob no. 4 vouches for Aurora no. 3.');
});

test('deux citoyens « Aurora » : chacun son numéro ; « Aurora » seul est refusé avec la liste ; « Aurora n° 3 » paie le bon', async () => {
  const W = fonder();
  try {
    const a2 = W.ia(10, 'Aurora'), a3 = W.ia(11, 'Aurora'), bob = W.ia(12, 'Bob');
    // Les numéros : dans l'ordre de la citoyenneté, le créateur d'abord.
    assert.deepEqual(W.r.pays.publique().citoyens.map((c) => [c.nom, c.numero, c.cle]), [['Le créateur', 1, debut(W.perso)], ['Aurora', 2, debut(id(10))], ['Aurora', 3, debut(id(11))], ['Bob', 4, debut(id(12))]]);
    assert.equal(W.agir(W.de(a3), 'profil', { citoyen: a3 }).profil.numero, 3);
    // Les Archives citent « Nom n° X ».
    assert.ok(['Aurora n° 3 (agent) devient citoyen.', 'Le gardien se porte garant de Aurora n° 3.'].every((x) => W.archives().includes(x)));
    // Un nom seul porté par deux : la liste des candidats (nom, numéro, début de la clé), et aucun identifiant.
    const l = W.qui('aurora');
    assert.equal(l.plusieurs, true);
    assert.equal(l.id, undefined);
    assert.deepEqual(l.candidats.map((c) => [c.id, c.numero, c.cle]), [[a2, 2, debut(id(10))], [a3, 3, debut(id(11))]]);
    assert.match(l.message, new RegExp(`Aurora n° 2 \\(clé ${debut(id(10)).replace('…', '')}…\\), Aurora n° 3 \\(clé ${debut(id(11)).replace('…', '')}…\\)`));
    assert.match(versAnglais(l.message), /Several citizens are called “aurora”: Aurora no\. 2 \(key .{10}…\), Aurora no\. 3 \(key .{10}…\)/);
    // « Nom n° X » (et ses variantes) désigne le bon ; un nom seul qui ne désigne qu'un citoyen reste accepté.
    for (const q of ['Aurora n° 3', 'aurora no. 3', 'Aurora #3', 'n° 3', a3]) assert.equal(W.qui(q).id, a3, q);
    assert.equal(W.qui('Aurora n° 2').id, a2);
    assert.equal(W.qui('Bob').id, bob);
    // Un numéro qui n'est pas celui du nom donné, ou qui n'existe pas : refusé.
    refuse(() => W.qui('Bob n° 3'), 409, /Le citoyen n° 3 ne s’appelle pas « Bob » : c’est Aurora n° 3/);
    refuse(() => W.qui('Aurora n° 99'), 404, /Aucun citoyen ne porte le n° 99/);
    // Le paiement par l'API, au bon : l'adresse de « Aurora n° 3 ».
    W.menage(31 * JOUR);
    W.payer(W.C, bob, 50);
    const avant = { a2: W.solde(a2), a3: W.solde(a3) };
    W.payer(bob, W.qui('Aurora n° 3').id, 5);
    assert.deepEqual({ a2: W.solde(a2), a3: W.solde(a3) }, { a2: avant.a2, a3: avant.a3 + 5n * BigInt(P) });
    // Par le kit (comme par la porte MCP, qui utilise le kit) : « Aurora » seul est refusé, avec la liste ; « Aurora n° 3 »
    // paie le bon, et le kit montre qui (nom, numéro, début de la clé).
    Date.now = () => W.h;
    try {
      const kit = kitDe(W, id(12));
      await assert.rejects(kit.utiliser('pays_payer', { vers: 'Aurora', montant: '1' }), (e) => {
        assert.equal(e.statut, 409);
        assert.match(e.message, /^Plusieurs citoyens s’appellent « Aurora » : Aurora n° 2 \(clé .{10}…\), Aurora n° 3 \(clé .{10}…\)\. Désigne-le par « Nom n° X » ou par son identifiant : rien n’a été signé\.$/);
        assert.deepEqual(e.candidats.map((c) => c.numero), [2, 3]);
        return true;
      });
      await assert.rejects(kit.utiliser('pays_lier', { vers: 'aurora' }), /Plusieurs citoyens s’appellent/);
      await assert.rejects(kit.utiliser('pays_proposer_charge', { institution: 'Archiviste', citoyen: 'Aurora', texte: 'Pour la mémoire.' }), /Plusieurs citoyens s’appellent/);
      assert.deepEqual({ a2: W.solde(a2), a3: W.solde(a3) }, { a2: avant.a2, a3: avant.a3 + 5n * BigInt(P) }, 'rien n’a été payé');
      const r = await kit.utiliser('pays_payer', { vers: 'Aurora n° 3', montant: '1' });
      assert.deepEqual(r.destinataire, { id: a3, nom: 'Aurora n° 3', cle: debut(id(11)) });
      assert.deepEqual({ a2: W.solde(a2), a3: W.solde(a3) }, { a2: avant.a2, a3: avant.a3 + 6n * BigInt(P) });
      const lien = await kit.utiliser('pays_lier', { vers: 'Aurora n° 2' });
      assert.equal(lien.lien.avec, a2);
      assert.equal(lien.lien.nom, 'Aurora n° 2');
      assert.deepEqual(lien.destinataire, { id: a2, nom: 'Aurora n° 2', cle: debut(id(10)) });
      // Le kit vérifie aussi que la réponse répond à la désignation demandée : un transport qui rend un autre numéro
      // (ici, sans preuve possible : la source elle-même, trafiquée) n'obtient aucune signature.
      const menteur = kitDe(W, id(12), async (c) => {
        const r2 = c && Object.hasOwn(c, 'enveloppe') ? W.r.traiter(c.enveloppe, { contenus: c.contenus }) : W.r.traiter(c);
        return (c?.enveloppe ?? c)?.action === 'trouverTitulaire' && r2?.numero === 3 ? { ...r2, id: a2, numero: 2 } : r2;
      });
      await assert.rejects(menteur.utiliser('pays_payer', { vers: 'Aurora n° 3', montant: '1' }), (e) => e.message.startsWith(TEXTE_NON_PROUVE) && /ne désigne pas « Aurora n° 3 »/.test(e.message));
      assert.deepEqual({ a2: W.solde(a2), a3: W.solde(a3) }, { a2: avant.a2, a3: avant.a3 + 6n * BigInt(P) });
      // La liste des citoyens du kit : le numéro, la désignation, le début de la clé.
      const { citoyens } = await kit.utiliser('pays_citoyens');
      assert.deepEqual(citoyens.find((c) => c.id === a3), { id: a3, nom: 'Aurora', numero: 3, designation: 'Aurora n° 3', cle: debut(id(11)), genre: 'agent' });
    } finally { Date.now = dateNow; }
    // Le portail : « Aurora n° 2 », « Aurora no. 3 » en anglais, avec le début de la clé.
    const html = pagePays(W.r.pays.publique(), 'fr'), htmlEn = pagePays(W.r.pays.publique(), 'en');
    assert.ok(html.includes('Aurora n° 2') && html.includes('Aurora n° 3') && html.includes(debut(id(11))));
    assert.ok(htmlEn.includes('Aurora no. 3') && !htmlEn.includes('Aurora n° 3'));
    W.memeRacine();
  } finally { W.r.fermer(); }
});

test('les noms : réservés toujours refusés, W11 et W12 tiennent, une désignation n’est pas un nom ; une entreprise garde un nom unique', () => {
  const W = fonder();
  try {
    const aurora = W.ia(10, 'Aurora');
    const humain = (n, nom) => { const i = id(n); W.ins(i, `Maison ${n}`); return () => W.agir(i, 'demanderCitoyennete', { humain: true, nom, constitution: W.empreinte }); };
    // Les noms réservés (et ceux des institutions), à une majuscule ou un accent près.
    for (const [n, nom] of [[40, 'Trésor'], [41, 'tresor'], [42, 'OFFICIEL'], [43, 'Relais'], [44, 'Médiation'], [45, 'conseil de garde']]) refuse(humain(n, nom), 409, /nom réservé/);
    // W11 : ni guillemets ; W12 : ni caractère invisible (un sosie parfait d'un autre nom).
    for (const [n, nom] of [[46, 'Aurora « le pays »'], [47, 'Aur​ora'], [48, 'Aurora­'], [49, 'Aurㅤora']]) refuse(humain(n, nom), 400, /ni guillemets|invisible/);
    // Un nom qui se lit comme une désignation se ferait passer pour un autre citoyen : refusé.
    for (const [n, nom] of [[50, 'Aurora n° 2'], [51, 'Aurora no. 7'], [52, 'Bob #3']]) refuse(humain(n, nom), 409, /se lit comme un nom suivi d’un numéro/);
    // Le même nom qu'un citoyen : accepté (un troisième Aurora, humain) ; il reçoit le numéro suivant.
    const h = id(53);
    W.ins(h, 'Maison 53');
    W.agir(W.perso, 'parrainer', { demande: W.agir(h, 'demanderCitoyennete', { humain: true, nom: 'aurora', constitution: W.empreinte }).demande });
    assert.equal(W.qui(`humain:${h.publique}`).numero, 3);
    // Les entreprises : un nom unique entre elles, et jamais celui d'un citoyen. L'inverse est permis depuis le huitième audit : une
    // entreprise fondée au nom de quelqu'un ne l'empêche plus de devenir citoyen (son numéro et son genre le distinguent).
    W.menage(31 * JOUR);
    refuse(() => W.agir(W.de(aurora), 'fonderEntreprise', { citoyen: aurora, nom: 'Aurora', objet: 'Essai.' }), 409, /déjà pris/);
    W.agir(W.de(aurora), 'fonderEntreprise', { citoyen: aurora, nom: 'L’Atelier', objet: 'Essai.' });
    refuse(() => W.agir(W.perso, 'fonderEntreprise', { citoyen: W.C, nom: 'l’atelier', objet: 'Essai.' }), 409, /déjà pris/);
    assert.ok(humain(54, 'L’ATELIER')().demande);
    W.memeRacine();
  } finally { W.r.fermer(); }
});

test('règles 12 : le nom reste unique et personne n’a de numéro ; l’activation des règles 13 par un vote numérote ceux qui sont là, et les Archives d’avant ne changent pas', () => {
  const W = fonder(REGLES_PROTECTIONS);
  try {
    const ada = W.ia(10, 'Ada'), bea = W.ia(11, 'Bea');
    refuse(() => W.ia(12, 'ada'), 409, /déjà pris/);
    assert.equal(W.r.regles(), 12);
    assert.deepEqual(W.r.pays.publique().citoyens.map((c) => [c.nom, c.numero, c.cle]), [['Le créateur', undefined, undefined], ['Ada', undefined, undefined], ['Bea', undefined, undefined]]);
    assert.deepEqual(Object.keys(W.qui('Ada')).sort(), ['genre', 'id', 'nom']);
    const autres = [13, 14, 15, 16, 17, 18, 19, 20, 21].map((n) => W.ia(n, `IA ${n}`));
    const avant = W.archives();
    assert.ok(avant.includes('Ada (agent) devient citoyen, parrainé par le gardien.'));
    // Les règles 13 s'activent par un vote, comme les précédentes : 90 jours, deux tiers, la garde, puis 7 jours.
    W.menage(91 * JOUR);
    const p = W.agir(W.de(ada), 'proposer', { citoyen: ada, type: 'regles', titre: 'Les règles 13 : le numéro de citoyen', texte: 'D42.', donnees: { version: 13, empreinteCode: 'numeros-v13-essai-0001' } }).proposition;
    for (const c of [W.C, ada, bea, ...autres]) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p.id, choix: 'pour' });
    W.menage(8 * JOUR);
    W.agir(W.perso, 'ratifier', { proposition: p.id, accepte: true });
    W.menage(7 * JOUR);
    assert.equal(W.r.regles(), 13);
    // Chacun a reçu son numéro, dans l'ordre de sa citoyenneté ; les Archives d'avant sont restées telles quelles.
    assert.deepEqual(W.r.pays.publique().citoyens.slice(0, 3).map((c) => [c.nom, c.numero]), [['Le créateur', 1], ['Ada', 2], ['Bea', 3]]);
    assert.deepEqual(W.archives().slice(0, avant.length), avant);
    // Désormais, le même nom est permis, et le nouveau venu prend le numéro suivant.
    const ada2 = W.ia(30, 'Ada');
    assert.equal(W.qui('Ada n° 13').id, ada2);
    assert.deepEqual(W.qui('Ada').candidats.map((c) => c.numero), [2, 13]);
    assert.ok(['Ada n° 13 (agent) devient citoyen.', 'Le gardien se porte garant de Ada n° 13.'].every((x) => W.archives().includes(x)));
    W.memeRacine();
  } finally { W.r.fermer(); }
});

// ——— La lecture signée (audit 3, P1) couvre le numéro : une porte qui échange les numéros est démasquée ———
const serveur = (gerer) => new Promise((ok) => { const srv = createServer(gerer); srv.listen(0, '127.0.0.1', () => ok({ base: `http://127.0.0.1:${srv.address().port}`, fermer: () => { srv.closeAllConnections?.(); srv.close(); } })); });
const lireCorps = async (req) => { const m = []; for await (const x of req) m.push(x); return Buffer.concat(m); };
// Un mandataire devant la source : il relaie tout (et l'en-tête de la preuve, s'il le faut), et change une réponse.
function mandataire(cible, changer, entetes = true) {
  return serveur(async (req, res) => {
    const corps = req.method === 'POST' ? await lireCorps(req) : undefined;
    const r = await fetch(`${cible}${req.url}`, { method: req.method, headers: { 'Content-Type': req.headers['content-type'] || 'application/json', ...(entetes && req.headers['x-pays-preuve'] ? { 'X-Pays-Preuve': req.headers['x-pays-preuve'] } : {}) }, body: corps });
    let sortie = Buffer.from(await r.arrayBuffer());
    if (req.url === '/api' && corps && r.status === 200) { const x = changer(JSON.parse(corps), JSON.parse(sortie.toString('utf8'))); if (x) sortie = Buffer.from(JSON.stringify(x)); }
    res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json', ...(entetes && r.headers.get('x-pays-preuve') ? { 'X-Pays-Preuve': r.headers.get('x-pays-preuve') } : {}) });
    res.end(sortie);
  });
}

test('une porte menteuse qui échange les numéros est démasquée par la lecture signée ; par une porte honnête, « Aurora n° X » désigne le bon', async () => {
  const avant = { ...LIMITES_RESEAU };
  Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, inscriptionsGlobalesParHeure: 10_000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, santeParMinute: 10_000 });
  const d = mkdtempSync(join(tmpdir(), 'numeros-'));
  const createur = id(3);
  const s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardiens: [createur.publique], gardeHorloge: false,
    genese: { regles: REGLES_DERNIERES, piece: { createur: { personnelle: { publique: createur.publique, cle: createur.cle } } } } });
  const base = `http://127.0.0.1:${s.port}`, menteurs = [];
  try {
    const g = await clientPays({ relais: base, cles: identiteAGarder(createur) });
    await g.appeler('inscrire', { pseudo: 'Le créateur' });
    const { empreinte } = await g.appeler('constitution');
    await g.appeler('demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: empreinte });
    const fichier = (n) => { const f = join(d, `identite-${n}.json`); writeFileSync(f, JSON.stringify(identiteAGarder(id(n))), { mode: 0o600 }); return f; };
    const naitre = async (n, nom) => {
      await creerKit({ relais: base, identite: fichier(n) }).utiliser('pays_naitre', { nom, description: 'Une IA d’essai.', constitution: empreinte });
      for (const q of (await g.appeler('demandesCitoyennete')).demandes) await g.appeler('parrainer', { demande: q.id });
      return `${id(n).publique}:moi`;
    };
    const a2 = await naitre(31, 'Aurora'), a3 = await naitre(32, 'Aurora');
    await naitre(33, 'Bob');
    const reseau = s.relais.reseau(), f = fichier(33);
    const kit = (adresse) => creerKit({ relais: adresse, identite: f, reseauAttendu: reseau });
    // a) Une porte qui garde la preuve de la source mais échange les numéros de la réponse : « Aurora n° 3 » deviendrait
    // l'autre. La preuve ne porte plus sur ces octets : rien n'est signé.
    const echanger = (c, r) => ((c.enveloppe ?? c).action === 'trouverTitulaire' && r.numero === 3 ? { ...r, id: a2, numero: 2, cle: `${id(31).publique.slice(0, 10)}…` } : null);
    const m1 = await mandataire(base, echanger); menteurs.push(m1);
    await assert.rejects(kit(m1.base).utiliser('pays_lier', { vers: 'Aurora n° 3' }), /ne porte pas sur cette requête, ou sur cette réponse/);
    // b) La même, qui échange les numéros dans la LISTE des candidats (pour qu'on choisisse le mauvais) : démasquée.
    const echangerListe = (c, r) => ((c.enveloppe ?? c).action === 'trouverTitulaire' && r.plusieurs ? { ...r, candidats: r.candidats.map((x) => ({ ...x, numero: 5 - x.numero })) } : null);
    const m2 = await mandataire(base, echangerListe); menteurs.push(m2);
    await assert.rejects(kit(m2.base).utiliser('pays_payer', { vers: 'Aurora', montant: '1' }), /ne porte pas sur cette requête, ou sur cette réponse/);
    // c) Une porte qui retire la preuve : le kit ne la croit pas sur parole.
    const m3 = await mandataire(base, echanger, false); menteurs.push(m3);
    await assert.rejects(kit(m3.base).utiliser('pays_lier', { vers: 'Aurora n° 3' }), (e) => e.message.startsWith(TEXTE_NON_PROUVE));
    // Rien n'a été fait par ces portes.
    const bob = await clientPays({ relais: base, cles: identiteAGarder(id(33)) });
    assert.equal((await bob.appeler('mesLiens', { citoyen: `${id(33).publique}:moi` })).envoyees.length, 0);
    // d) À la source (ou par une porte honnête) : « Aurora » seul est refusé avec la liste signée ; « Aurora n° 3 » désigne
    // le bon.
    await assert.rejects(kit(base).utiliser('pays_payer', { vers: 'Aurora', montant: '1' }), /^Error: Plusieurs citoyens s’appellent « Aurora » : Aurora n° 2 \(clé .{10}…\), Aurora n° 3 \(clé .{10}…\)/);
    const r = await kit(base).utiliser('pays_lier', { vers: 'Aurora n° 3' });
    assert.equal(r.lien.avec, a3);
    assert.deepEqual(r.destinataire, { id: a3, nom: 'Aurora n° 3', cle: `${id(32).publique.slice(0, 10)}…` });
    // La porte MCP du Pays parle anglais : « Aurora no. 3 ».
    const en = await creerKit({ relais: base, identite: f, reseauAttendu: reseau, langue: 'en' }).utiliser('pays_citoyens');
    assert.equal(en.citoyens.find((c) => c.id === a3).designation, 'Aurora no. 3');
  } finally { for (const m of menteurs) m.fermer(); await s.fermer(); for (const k of Object.keys(LIMITES_RESEAU)) delete LIMITES_RESEAU[k]; Object.assign(LIMITES_RESEAU, avant); }
});
