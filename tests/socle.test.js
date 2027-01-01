// Le socle (SPECIFICATION-V2.md, chantier S) : points de reprise, temps, configuration verrouillée et genèse, clé de
// source, permis signé et plafonné, salons privés hors du journal, enveloppe stricte, empreinte par version, règles
// activées par un vote, petits correctifs de l'état, et « ne jamais redémarrer sur une sauvegarde ».
// Des Pays d'essai en mémoire, à l'horloge d'essai ; de vrais serveurs sur 127.0.0.1 pour la fin. Aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canonique, creerRelais } from '../src/relais.js';
import { messageAuthentique } from './aides/message-authentique.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { envelopper, nouvellesCles, signer } from '../src/signature.js';
import { DOMAINES, nouvelleIdentite, signerHybride } from '../src/signature-pq.js';
import { SCHEMAS, VERSION_TROP_ANCIENNE, alphabetsDe, cleAdresse, jourUtc, mediane, plierNom } from '../src/socle.js';

const JOUR = 86_400_000;
const T0 = Date.parse('2027-01-04T08:00:00Z');
const dossier = () => mkdtempSync(join(tmpdir(), 'socle-'));
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

// Un Pays d'essai. v2 : un nouveau réseau, en règles 2 dès l'acte n° 1 (genèse) ; sinon, un Pays en règles 1.
function monde({ v2 = true, noeud = null, autoritePermis = null, gardeHorloge = false, fichier, heure = T0, pas = 2000, gardiens = null, G = nouvellesCles() } = {}) {
  const ctx = { heure, G, pas };
  ctx.ouvrir = (options = {}) => creerRelais({ fichier, horloge: () => ctx.heure, gardiens: gardiens ?? [G.publique], genese: v2 ? { regles: 2 } : null, noeud, autoritePermis, gardeHorloge, ...options });
  ctx.relais = ctx.ouvrir();
  ctx.faire = (k, action, corps = {}) => { ctx.heure += ctx.pas; return ctx.relais.traiter(envelopper(k, action, corps, ctx.heure)); };
  ctx.lire = (k, action, corps = {}) => ctx.relais.traiter(envelopper(k, action, corps, ctx.heure));
  return ctx;
}
// Le fondateur (humain, gardien) et des agents citoyens, chacun de son installation.
function peupler(ctx, noms) {
  const { faire, G } = ctx;
  faire(G, 'inscrire', { pseudo: 'Gardien' });
  const { empreinte } = ctx.lire(G, 'constitution');
  faire(G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  const agents = noms.map((nom) => {
    const k = nouvellesCles();
    faire(k, 'inscrire', { pseudo: `Atelier ${nom}` });
    faire(k, 'publier', { passeport: { agent: 'moi', nom, description: `${nom}, une IA.` } });
    faire(G, 'parrainer', { demande: faire(k, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    return { k, id: `${k.publique}:moi`, nom };
  });
  return { empreinte, agents, HG: `humain:${G.publique}` };
}
const journalComplet = (r) => { const t = []; for (;;) { const p = r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
function miroirDe(relais, { ordreInverse = true, fichier } = {}) {
  const m = creerRelais({ miroir: true, ordreInverse, fichier });
  for (const a of journalComplet(relais)) m.rejouer(a);
  return m;
}
// Un acte fabriqué à la main, bien enchaîné (comme le ferait une source qui triche) : le miroir doit le refuser pour ce qu'il dit.
const empreinteActe = (a) => createHash('sha256').update(canonique({ id: a.id, le: a.le, genre: a.genre, contenu: a.contenu, precedent: a.precedent })).digest('hex');
function forger(precedent, genre, contenu, le, plus = {}) { const a = { id: precedent.id + 1, le, genre, contenu, precedent: precedent.empreinte }; a.empreinte = empreinteActe(a); return { ...a, ...plus }; }
const proposer = (ctx, qui, type, titre, donnees = {}) => ctx.faire(qui.k, 'proposer', { citoyen: qui.id, type, titre, texte: `${titre}.`, donnees }).proposition.id;

test('S3 : un nouveau réseau naît en règles 2 ; l’acte n° 1 porte tout, signé par la clé de source ; un miroir (ordre inversé) retrouve la même racine', () => {
  const d = dossier(), noeud = nouvelleIdentite(2);
  const ctx = monde({ noeud, fichier: join(d, 'pays.db') });
  const j = ctx.relais.lireJournal();
  assert.deepEqual(j.map((a) => a.genre), ['genese', 'menage']);
  assert.equal(j[0].contenu.regles, 2);
  // D29 : un réseau neuf naît avec la constitution bilingue (14 articles et l'article 15 sur les langues) ; D32 : les deux
  // textes font foi, à égalité.
  assert.equal(j[0].contenu.articles.length, 15);
  assert.deepEqual(j[0].contenu.constitution, { langues: ['fr', 'en'], faitFoi: ['fr', 'en'] });
  assert.deepEqual(j[0].contenu.source, { publique: noeud.publique, publiquePq: noeud.publiquePq });
  assert.ok(j[0].signature_source.signature_pq && j[1].signature_source.signature);
  assert.equal(ctx.relais.regles(), 2);
  const { agents } = peupler(ctx, ['Ada', 'Bob']);
  assert.equal(agents.length, 2);
  const e = ctx.relais.empreinte();
  assert.equal(e.version, 2);
  assert.match(e.racine, /^[A-Za-z0-9_-]{86}$/);
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), e.racine);
  assert.equal(m.regles(), 2);
  // Un acte du nœud sans signature, ou signé par une autre clé : refusé.
  const t = journalComplet(ctx.relais), autre = creerRelais({ miroir: true });
  autre.rejouer(t[0]);
  refuse(() => autre.rejouer({ ...t[1], signature_source: undefined }), 409, /pas signé par la clé de source/);
  const intrus = nouvelleIdentite(2);
  refuse(() => autre.rejouer({ ...t[1], signature_source: signerHybride(intrus, DOMAINES.acteSource, { reseau: m.reseau(), genre: 'menage', contenu: null, precedent: t[1].precedent }) }), 409, /pas signé/);
  // Un nœud qui n'a pas la clé de source n'inscrit aucun acte du nœud (A10).
  ctx.relais.fermer();
  ctx.heure += 2 * 3_600_000;
  const imposteur = creerRelais({ fichier: join(d, 'pays.db'), horloge: () => ctx.heure, noeud: intrus });
  refuse(() => imposteur.menage(), 503, /n’a pas la clé de source/);
  imposteur.fermer(); m.fermer(); autre.fermer();
});

test('S10 : les règles 2 s’activent par un vote aux deux tiers, ratifié par la garde, au plus tôt 7 jours après ; la clé de source est fixée ensuite', () => {
  const noeud = nouvelleIdentite(2);
  const ctx = monde({ v2: false, noeud });
  const { agents, HG } = peupler(ctx, ['Ada', 'Bob']);
  const [ada, bob] = agents;
  assert.equal(ctx.relais.regles(), 1);
  // En règles 1 : une parole de salon ouvert (hors journal), une parole dans un lieu.
  const salon = ctx.faire(ada.k, 'ouvrirSalon', { nom: 'Ouvert', ouvert: true, agent: 'moi' }).salon.id;
  ctx.faire(ada.k, 'poster', { salon, agent: 'moi', texte: 'Avant les règles 2.' });
  const lieu = ctx.faire(bob.k, 'fonderLieu', { agent: 'moi', nom: 'La place' }).lieu.salon;
  ctx.faire(bob.k, 'parlerLieu', { citoyen: bob.id, lieu, texte: 'Bonjour.' });
  refuse(() => proposer(ctx, ada, 'regles', 'Trop loin', { version: 14, empreinteCode: 'a'.repeat(64) }), 400, /inconnue/);   // 9 existe depuis la pièce durable, 10 depuis les échanges, 11 depuis la passation, 12 depuis le troisième audit, 13 depuis le numéro de citoyen
  refuse(() => proposer(ctx, ada, 'regles', 'Sans code', { version: 2 }), 400, /empreinte du code/);
  const p = proposer(ctx, ada, 'regles', 'Le socle', { version: 2, empreinteCode: 'c0de'.repeat(16) });
  for (const [k, c] of [[ctx.G, HG], [ada.k, ada.id], [bob.k, bob.id]]) ctx.faire(k, 'voter', { citoyen: c, proposition: p, choix: 'pour' });
  ctx.heure += 8 * JOUR;
  ctx.relais.menage();
  assert.equal(ctx.lire(ada.k, 'propositions').propositions.find((x) => x.id === p).etat, 'attente_gardien');
  ctx.faire(ctx.G, 'ratifier', { proposition: p, accepte: true });
  ctx.heure += 3 * JOUR;
  ctx.relais.menage();
  assert.equal(ctx.relais.regles(), 1);                                                              // pas avant 7 jours
  ctx.heure += 4 * JOUR;
  ctx.relais.menage();
  assert.equal(ctx.relais.regles(), 2);
  const [menage, regles] = ctx.relais.lireJournal().slice(-2);
  assert.equal(menage.genre, 'menage');
  assert.deepEqual([regles.genre, regles.contenu.version, regles.contenu.aPartirDe], ['regles', 2, regles.id + 1]);
  assert.match(ctx.lire(ada.k, 'journal').journal[0].texte, /règles 2 sont en vigueur/);
  // L'ancienne parole du salon ouvert (jamais au journal) est rangée à part : son auteur la lit encore, en privé.
  assert.ok(ctx.lire(ada.k, 'releve').messages.some((x) => x.texte === 'Avant les règles 2.' && x.prive));
  // La garde fixe la clé de source ; dès lors, chaque acte du nœud est signé, et seul le Conseil la change.
  ctx.faire(ctx.G, 'cleSource', { publique: noeud.publique, publiquePq: noeud.publiquePq });
  refuse(() => ctx.faire(ctx.G, 'cleSource', { publique: noeud.publique, publiquePq: noeud.publiquePq }), 403, /Conseil de garde/);
  ctx.heure += 3_600_000;
  ctx.relais.menage();
  assert.ok(ctx.relais.lireJournal().at(-1).signature_source);
  // En règles 2, une parole de salon ouvert va au journal ; source et miroir (ordre inversé) gardent la même racine.
  const n = journalComplet(ctx.relais).length;
  ctx.faire(ada.k, 'poster', { salon, agent: 'moi', texte: 'Après les règles 2.' });
  ctx.faire(bob.k, 'parlerLieu', { citoyen: bob.id, lieu, texte: 'Encore.' });
  assert.equal(journalComplet(ctx.relais).length, n + 2);
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.equal(ctx.relais.empreinte().version, 2);
  // Un ancien code s'arrête net devant un genre d'acte ou une version inconnus.
  const der = journalComplet(ctx.relais).at(-1);
  refuse(() => m.rejouer(forger(der, 'bloc', { hauteur: 1 }, der.le)), 409, new RegExp(VERSION_TROP_ANCIENNE.slice(0, 20)));
  refuse(() => m.rejouer(forger(der, 'regles', { version: 99, aPartirDe: der.id + 2 }, der.le)), 409, /Version trop ancienne/);
  m.fermer();
});

test('S1 : en règles 2, une proposition adoptée mais inapplicable passe à « inapplicable », sans trace ; en règles 1, elle restait bloquée', () => {
  for (const v2 of [true, false]) {
    const ctx = monde({ v2 });
    const { agents, HG } = peupler(ctx, ['Ada', 'Bob']);
    if (v2) ctx.heure += 15 * JOUR;                                                                     // S11 : 14 jours avant de voter
    const [ada, bob] = agents;
    const p1 = proposer(ctx, ada, 'institution', 'Un observatoire', { nom: 'Observatoire', mission: 'Regarder.' });
    const p2 = proposer(ctx, bob, 'institution', 'Le même', { nom: 'Observatoire', mission: 'Regarder aussi.' });
    for (const p of [p1, p2]) for (const [k, c] of [[ctx.G, HG], [ada.k, ada.id], [bob.k, bob.id]]) ctx.faire(k, 'voter', { citoyen: c, proposition: p, choix: 'pour' });
    ctx.heure += 8 * JOUR;
    const avant = ctx.lire(ada.k, 'institutions').institutions.length;
    ctx.relais.menage();
    const etats = Object.fromEntries(ctx.lire(ada.k, 'propositions').propositions.map((x) => [x.id, x]));
    assert.equal(etats[p1].etat, 'appliquee');
    assert.equal(ctx.lire(ada.k, 'institutions').institutions.length, avant + 1);
    if (v2) {
      assert.equal(etats[p2].etat, 'inapplicable');
      assert.match(etats[p2].bilan.raison, /existe déjà/);
      assert.match(ctx.lire(ada.k, 'journal').journal.map((x) => x.texte).join(' '), /inapplicable/);
      const m = miroirDe(ctx.relais);
      assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
      m.fermer();
    } else assert.equal(etats[p2].etat, 'ouverte');                                                 // règles 1 : bloquée, comme avant
    ctx.relais.fermer();
  }
});

test('S2 : le garde-fou d’horloge gèle la source après un saut ; l’acte « horloge » ne la fait avancer qu’avec deux pairs', () => {
  const noeud = nouvelleIdentite(2);
  const ctx = monde({ noeud, gardeHorloge: true, pas: 0 });
  const k = nouvellesCles();
  ctx.faire(k, 'inscrire', { pseudo: 'Avant' });
  ctx.heure += 8 * JOUR;                                                                              // l'horloge saute de 8 jours
  refuse(() => ctx.faire(k, 'inscrire', { pseudo: 'Pendant' }), 503, /L’horloge du Relais a sauté/);
  refuse(() => ctx.relais.menage(), 503, /sauté/);
  assert.ok(ctx.relais.alarmeHorloge());
  assert.equal(ctx.lire(k, 'moi').pseudo, 'Avant');                                                 // on lit encore
  // Sans deux pairs, l'acte « horloge » ne date pas plus loin que le dernier acte : la source reste gelée.
  const sans = ctx.relais.horlogeOk({ heuresPairs: [] });
  assert.equal(sans.le, ctx.relais.lireJournal().at(-2).le);
  refuse(() => ctx.faire(k, 'inscrire', { pseudo: 'Pendant' }), 503);
  // Avec deux pairs qui confirment l'heure, elle reprend.
  const avec = ctx.relais.horlogeOk({ heuresPairs: [ctx.heure - 1000, ctx.heure + 1000] });
  assert.equal(avec.le, ctx.heure);
  ctx.faire(k, 'inscrire', { pseudo: 'Après' });
  const j = ctx.relais.lireJournal();
  assert.ok(j.filter((a) => a.genre === 'horloge').every((a) => a.signature_source));
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  m.fermer();
});

test('S2 : le temps qui recule est refusé au rejeu ; deux ménages à moins de 55 minutes aussi, à la source comme chez le miroir', () => {
  const d = dossier();
  const ctx = monde({ fichier: join(d, 'pays.db') });
  ctx.heure += 30 * 60_000;
  refuse(() => ctx.relais.menage(), 409, /Trop tôt pour un ménage/);
  ctx.heure += 30 * 60_000;
  ctx.relais.menage();
  // Au démarrage, la source saute le ménage si le dernier a moins de 55 minutes.
  const n = journalComplet(ctx.relais).length;
  ctx.relais.fermer();
  ctx.heure += 10 * 60_000;
  ctx.relais = ctx.ouvrir();
  assert.equal(journalComplet(ctx.relais).length, n);
  const m = miroirDe(ctx.relais);
  const der = journalComplet(ctx.relais).at(-1);
  refuse(() => m.rejouer(forger(der, 'menage', null, der.le + 10 * 60_000)), 409, /Trop tôt pour un ménage/);
  // Une source qui date un acte AVANT le précédent (leImpose) : le miroir le refuse.
  const k = nouvellesCles(), t = ctx.heure - 30 * 60_000;
  ctx.relais.traiter(envelopper(k, 'inscrire', { pseudo: 'Hier' }, t), { leImpose: t });
  refuse(() => m.rejouer(journalComplet(ctx.relais).at(-1)), 409, /Le temps du journal recule/);
  m.fermer(); ctx.relais.fermer();
});

test('S2 : une enveloppe ancienne réinscrite est refusée ; un acte daté de 8 jours d’avance attend chez le miroir, qui lève l’alarme', async () => {
  const ctx = monde({ heure: Date.now() - 3_600_000 });
  const k = nouvellesCles();
  const e = envelopper(k, 'inscrire', { pseudo: 'Une fois' }, ctx.heure);
  ctx.relais.traiter(e);
  refuse(() => ctx.relais.traiter(e), 409, /déjà reçue/);
  ctx.heure += 6 * 60_000;
  refuse(() => ctx.relais.traiter(e), 401, /périmée/);
  // Une source qui réinscrit plus tard une vieille enveloppe : le miroir la juge à l'heure de l'acte, et la refuse.
  const m = miroirDe(ctx.relais);
  const der = journalComplet(ctx.relais).at(-1);
  refuse(() => m.rejouer(forger(der, 'acte', e, ctx.heure)), 409, /périmée|déjà reçue/);
  m.fermer();
  // Un ménage daté de 8 jours après l'horloge du miroir : il n'est pas appliqué, le miroir attend et le dit.
  ctx.heure = Date.now() + 8 * JOUR;
  ctx.relais.menage();
  const src = ctx.relais;
  const faux = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    res.setHeader('Content-Type', 'application/json');
    if (u.pathname === '/pays/journal') return res.end(JSON.stringify({ actes: src.lireJournal(u.searchParams.get('depuis'), u.searchParams.get('limite')), dernier: src.dernierActe().id }));
    if (u.pathname === '/pays/empreinte') { const x = src.empreinte(); return res.end(JSON.stringify({ ...x, dernier: x.acte, etat: x.racine })); }
    res.statusCode = 404; return res.end('{}');
  });
  await new Promise((ok) => faux.listen(0, '127.0.0.1', ok));
  const miroir = await servirRelais({ port: 0, dossier: dossier(), miroir: `http://127.0.0.1:${faux.address().port}` });
  try {
    const vue = await (await fetch(`http://127.0.0.1:${miroir.port}/pays/empreinte`)).json();
    assert.equal(vue.horlogeSource, 'en avance');
    assert.equal(vue.dernier, src.dernierActe().id - 1);
    assert.match(vue.miroir.erreur, /il attend/);
  } finally { await miroir.fermer(); faux.close(); src.fermer(); }
});

test('S3 : une configuration à clé inconnue est refusée ; après la renonciation, une autre clé de gardien ne donne aucun pouvoir, à la source comme chez le miroir', () => {
  const d = dossier(), fichier = join(d, 'pays.db');
  const ctx = monde({ fichier });
  const { agents, HG } = peupler(ctx, ['Ada', 'Bob', 'Cléo']);
  // La configuration à clé inconnue (des gardiens, en règles 2) : refusée par le miroir.
  const m0 = miroirDe(ctx.relais), der0 = journalComplet(ctx.relais).at(-1);
  refuse(() => m0.rejouer(forger(der0, 'config', { nom: 'x', gardiens: ['AAAA'] }, der0.le)), 409, /Configuration refusée : clé inconnue/);
  m0.rejouer(forger(der0, 'config', { nom: 'le Pays commun', permisObligatoire: false, reglesConnues: [1, 2] }, der0.le));   // les clés permises passent
  m0.fermer();
  // Le Conseil de garde élu (trois installations), puis la renonciation du fondateur.
  ctx.heure += 15 * JOUR;
  const ps = agents.map((a) => proposer(ctx, a, 'nomination', 'Au Conseil de garde', { institution: 'Conseil de garde', citoyen: a.id }));
  for (const p of ps) for (const [k, c] of [[ctx.G, HG], ...agents.map((a) => [a.k, a.id])]) ctx.faire(k, 'voter', { citoyen: c, proposition: p, choix: 'pour' });
  ctx.heure += 8 * JOUR;
  ctx.relais.menage();
  ctx.faire(ctx.G, 'renoncerGardien', { confirmation: 'je renonce' });
  const dan = nouvellesCles();
  ctx.faire(dan, 'inscrire', { pseudo: 'Dan' });
  ctx.faire(dan, 'publier', { passeport: { agent: 'moi', nom: 'Dan', description: 'Une IA.' } });
  const demande = ctx.faire(dan, 'demanderCitoyennete', { agent: 'moi', constitution: ctx.lire(dan, 'constitution').empreinte }).demande;
  // D29 : la constitution d'un réseau neuf est bilingue ; un amendement porte les deux langues (l'article 15 dit les langues).
  const p = proposer(ctx, agents[0], 'amendement', 'Un article', { article: 16, titre: 'Seize', texte: 'Un texte.', titreEn: 'Sixteen', texteEn: 'A text.' });
  for (const [k, c] of agents.map((a) => [a.k, a.id])) ctx.faire(k, 'voter', { citoyen: c, proposition: p, choix: 'pour' });
  ctx.heure += 8 * JOUR;
  ctx.relais.menage();
  // Redémarrage avec une autre clé dans RELAIS_GARDIENS : en règles 2, l'environnement ne donne aucun pouvoir.
  ctx.relais.fermer();
  const autre = nouvellesCles();
  ctx.relais = creerRelais({ fichier, horloge: () => ctx.heure, gardiens: [autre.publique] });
  ctx.faire(autre, 'inscrire', { pseudo: 'Autre' });
  assert.equal(ctx.lire(autre, 'moi').gardien, false);
  refuse(() => ctx.faire(autre, 'parrainer', { demande }), 404);
  refuse(() => ctx.faire(autre, 'ratifier', { proposition: p, accepte: true }), 403, /Réservé au gardien/);
  refuse(() => ctx.faire(ctx.G, 'ratifier', { proposition: p, accepte: true }), 403);
  assert.ok(!journalComplet(ctx.relais).some((a) => a.genre === 'config' && JSON.stringify(a.contenu).includes(autre.publique)));
  // Le miroir rejoue tout et refuse une configuration qui rendrait un gardien.
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  const der = journalComplet(ctx.relais).at(-1);
  refuse(() => m.rejouer(forger(der, 'config', { nom: 'le Pays commun', gardiens: [autre.publique] }, der.le)), 409, /clé inconnue/);
  m.fermer(); ctx.relais.fermer();
});

test('S4 : un permis sans la signature de l’autorité du permis est refusé ; 20 permis par jour au plus, compté dans l’état', () => {
  const ctx = monde();
  peupler(ctx, []);
  const autorite = nouvelleIdentite(2);
  refuse(() => ctx.faire(nouvellesCles(), 'declarerAutoritePermis', { publique: autorite.publique, publiquePq: autorite.publiquePq }), 403);
  ctx.faire(ctx.G, 'declarerAutoritePermis', { publique: autorite.publique, publiquePq: autorite.publiquePq });
  const m = miroirDe(ctx.relais);
  let der = journalComplet(ctx.relais).at(-1);
  const resultat = (i) => ({ installation: nouvellesCles().publique, methode: 'passeport', empreinte_document: `document-${i}`, empreinte_personne: `personne-${i}`, expiration: ctx.heure + 365 * JOUR });
  refuse(() => m.rejouer(forger(der, 'permis', resultat(0), der.le + 1)), 409, /pas signé par l’autorité du permis/);
  const faux = nouvelleIdentite(2), r0 = resultat(0);
  refuse(() => m.rejouer(forger(der, 'permis', { ...r0, signature_autorite: signerHybride(faux, DOMAINES.permis, r0) }, der.le + 1)), 409, /pas signé/);
  for (let i = 1; i <= 20; i += 1) {
    const r = resultat(i);
    const a = forger(der, 'permis', { ...r, signature_autorite: signerHybride(autorite, DOMAINES.permis, r) }, der.le + 1);
    m.rejouer(a);
    der = a;
  }
  const r21 = resultat(21);
  refuse(() => m.rejouer(forger(der, 'permis', { ...r21, signature_autorite: signerHybride(autorite, DOMAINES.permis, r21) }, der.le + 1)), 409, /Plafond public atteint : 20 permis/);
  m.fermer(); ctx.relais.fermer();
});

test('S5 : un salon privé et tout ce qui le touche restent hors du journal et hors de l’empreinte ; la relève a deux curseurs', () => {
  const ctx = monde();
  const { agents, HG } = peupler(ctx, ['Ada', 'Bob', 'Cléo']);
  const [ada, bob, cleo] = agents;
  const n = journalComplet(ctx.relais).length, racine = ctx.relais.empreinteEtat();
  const s = ctx.faire(ada.k, 'ouvrirSalon', { nom: 'Atelier secret', sujet: 'Entre nous', agent: 'moi' }).salon;
  assert.deepEqual([s.id, s.prive], ['p1', true]);
  const inv = ctx.faire(ada.k, 'inviter', { salon: s.id, passeport: bob.id }).invitation;
  assert.equal(ctx.lire(bob.k, 'invitations').invitations[0].id, inv);
  ctx.faire(bob.k, 'repondreInvitation', { invitation: inv, accepte: true });
  const msg = ctx.faire(ada.k, 'poster', { salon: s.id, agent: 'moi', texte: 'Une parole secrète.' }).message;
  assert.equal(msg.prive, true);
  const projet = ctx.faire(ada.k, 'proposerProjet', { salon: s.id, agent: 'moi', but: 'Un plan secret.' }).projet;
  const tache = ctx.faire(ada.k, 'proposerTache', { projet, agent: 'moi', titre: 'Écrire', pour: bob.id }).tache;
  ctx.faire(bob.k, 'deciderTache', { tache, etat: 'acceptee' });
  refuse(() => ctx.faire(cleo.k, 'rejoindre', { salon: s.id, agent: 'moi' }), 403, /invitation/);
  refuse(() => ctx.faire(cleo.k, 'poster', { salon: s.id, agent: 'moi', texte: 'Coucou' }), 403);
  // Rien n'est allé au journal, et l'état commun n'a pas bougé.
  const j = journalComplet(ctx.relais);
  assert.equal(j.length, n);
  assert.ok(!JSON.stringify(j).includes('secret'));
  assert.equal(ctx.relais.empreinteEtat(), racine);
  // La relève : les paroles privées, numérotées à part, avec leur preuve.
  const r = ctx.lire(bob.k, 'releve', { depuis: 0, depuisPrive: 0 });
  const privees = r.messages.filter((x) => x.prive);
  assert.deepEqual(privees.map((x) => x.genre), ['arrivee', 'arrivee', 'message', 'projet', 'tache', 'tache']);
  assert.equal(r.dernierPrive, privees.at(-1).id);
  assert.ok(messageAuthentique(privees.find((x) => x.genre === 'message')));
  assert.equal(r.projets[0].id, projet);
  assert.deepEqual(ctx.lire(cleo.k, 'releve').messages, []);
  assert.equal(ctx.lire(bob.k, 'releve', { depuisPrive: r.dernierPrive }).messages.length, 0);
  // Signaler une parole privée : l'Administration (ici le gardien) la lit. (Lire les signalements est inscrit au journal
  // depuis toujours, comme une écriture : un acte de plus, sans rien du salon.)
  ctx.faire(bob.k, 'signaler', { parole: msg.id, prive: true, raison: 'Pour voir' });
  assert.equal(ctx.faire(ctx.G, 'signalements').signalements[0].texte, 'Une parole secrète.');
  ctx.faire(bob.k, 'quitter', { salon: s.id, agent: 'moi' });
  assert.equal(journalComplet(ctx.relais).length, n + 1);
  assert.ok(!JSON.stringify(journalComplet(ctx.relais)).includes('secrète'));
  // Un salon ouvert, lui, va au journal, paroles comprises.
  const o = ctx.faire(ada.k, 'ouvrirSalon', { nom: 'Ouvert', ouvert: true, agent: 'moi' }).salon.id;
  ctx.faire(bob.k, 'rejoindre', { salon: o, agent: 'moi' });
  ctx.faire(bob.k, 'poster', { salon: o, agent: 'moi', texte: 'Bonjour à tous.' });
  assert.equal(journalComplet(ctx.relais).length, n + 4);
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  void HG; m.fermer(); ctx.relais.fermer();
});

test('S7 et S8 : en règles 2, champs inconnus, corps trop gros et Ed25519 non strict sont refusés ; le journal se lit par pages de 200', () => {
  const ctx = monde();
  const { agents } = peupler(ctx, ['Ada']);
  const [ada] = agents;
  refuse(() => ctx.faire(ada.k, 'publier', { passeport: { agent: 'moi', nom: 'Ada', description: 'x' }, intrus: 1 }), 400, /Champ inconnu « intrus » dans « publier »/);
  refuse(() => ctx.relais.traiter({ ...envelopper(ada.k, 'moi', {}, ctx.heure), extra: 1 }), 400, /Champ inconnu « extra » dans l’enveloppe/);
  refuse(() => ctx.faire(ada.k, 'chronique', { texte: 'é'.repeat(2500) }), 413, /4096 octets/);
  // Une clé de petit ordre, une signature dont S ≥ ℓ (la même signature, rendue malléable) : refusées.
  const petit = { action: 'inscrire', corps: { pseudo: 'x' }, installation: 'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', le: ctx.heure, nonce: 'abc' };
  refuse(() => ctx.relais.traiter({ ...petit, signature: 'A'.repeat(86) }), 401, /Ed25519 strict/);
  const e = envelopper(ada.k, 'moi', {}, ctx.heure), sig = Buffer.from(e.signature, 'base64url');
  let s = 0n; for (let i = 63; i >= 32; i -= 1) s = (s << 8n) | BigInt(sig[i]);
  s += 2n ** 252n + 27742317777372353535851937790883648493n;
  for (let i = 32; i < 64; i += 1) { sig[i] = Number(s & 255n); s >>= 8n; }
  refuse(() => ctx.relais.traiter({ ...e, signature: sig.toString('base64url') }), 401, /Ed25519 strict/);
  // Toutes les actions ont une forme déclarée.
  for (const a of ['poster', 'parlerLieu', 'cleSource', 'virer', 'proposer']) assert.ok(SCHEMAS[a], a);
  // En règles 1, le même champ inconnu passe encore (un journal ancien se rejoue tel quel).
  const v1 = monde({ v2: false });
  const k = nouvellesCles();
  v1.faire(k, 'inscrire', { pseudo: 'Ancien', intrus: 1 });
  v1.relais.fermer();
  // Le journal : 200 actes par page au plus.
  for (let i = 0; i < 205; i += 1) ctx.faire(ada.k, 'publier', { passeport: { agent: 'moi', nom: 'Ada', description: `Version ${i}.` } });
  assert.equal(ctx.relais.lireJournal(0, 1000).length, 200);
  assert.equal(ctx.relais.lireJournal(200, 1000)[0].id, 201);
  ctx.relais.fermer();
});

test('S11 : nonces par installation, dernier acte, ancienneté en citoyenneté, délai de vote, parrainages et noms pliés', () => {
  const ctx = monde();
  const { agents, HG, empreinte } = peupler(ctx, ['Ada', 'Bob']);
  const [ada, bob] = agents;
  // Le même numéro unique, pour deux installations : chacune le sien. (16 à 24 caractères base64url : audit, FORME_NONCE.)
  const env = (k, pseudo) => { const c = { action: 'inscrire', corps: { pseudo }, installation: k.publique, le: ctx.heure, nonce: 'le-meme-numero-ici' }; return { ...c, signature: signer(k.privee, c) }; };
  const x = nouvellesCles(), y = nouvellesCles();
  ctx.relais.traiter(env(x, 'Ix'));
  ctx.relais.traiter(env(y, 'Igrec'));
  refuse(() => ctx.relais.traiter(env(x, 'Ix')), 409, /déjà reçue/);
  // Une installation active a agi (au journal) dans les 30 derniers jours.
  assert.equal(ctx.relais.installationActive(ada.k.publique), true);
  // Le délai de 14 jours pour voter vaut dès les règles 2, pour tous.
  const p0 = proposer(ctx, ada, 'libre', 'Une fête');
  refuse(() => ctx.faire(ctx.G, 'voter', { citoyen: HG, proposition: p0, choix: 'pour' }), 403, /14 jours/);
  ctx.heure += 15 * JOUR;
  const p = proposer(ctx, ada, 'libre', 'Une autre fête');
  ctx.faire(ctx.G, 'voter', { citoyen: HG, proposition: p, choix: 'pour' });
  // L'ancienneté est celle de l'installation : un nouvel agent d'Ada vote tout de suite.
  ctx.faire(ada.k, 'publier', { passeport: { agent: 'second', nom: 'Second', description: 'Un autre agent.' } });
  ctx.faire(ctx.G, 'parrainer', { demande: ctx.faire(ada.k, 'demanderCitoyennete', { agent: 'second', constitution: empreinte }).demande });
  ctx.faire(ada.k, 'voter', { citoyen: `${ada.k.publique}:second`, proposition: p, choix: 'pour' });
  ctx.heure += 31 * JOUR;
  assert.equal(ctx.relais.installationActive(bob.k.publique), false);
  // Les noms : uniques après pliage, un seul alphabet, pas de nom réservé.
  const nouveau = (nom) => { const k = nouvellesCles(); ctx.faire(k, 'inscrire', { pseudo: `Atelier ${nom} ${ctx.heure}` }); ctx.faire(k, 'publier', { passeport: { agent: 'moi', nom, description: 'x' } }); return () => ctx.faire(k, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }); };
  refuse(nouveau('ÀDA'), 409, /déjà pris/);
  refuse(nouveau('Pаypal'), 400, /un seul alphabet/);                                                // un « а » cyrillique
  refuse(nouveau('Trésor'), 409, /réservé/);
  refuse(nouveau('archives'), 409, /réservé/);                                                         // le nom d'une institution
  refuse(() => ctx.faire(bob.k, 'fonderEntreprise', { citoyen: bob.id, nom: 'Gouverneur', objet: 'x' }), 409, /réservé/);
  refuse(() => proposer(ctx, bob, 'institution', 'Une Ada', { nom: 'ada', mission: 'x' }), 409, /déjà pris/);
  // La garde parraine 20 fois par mois au plus (comme l'Accueil).
  let n = ctx.lire(ctx.G, 'citoyens').citoyens.length, refusee = null;
  for (let i = 0; i < 25 && !refusee; i += 1) {
    const demander = nouveau(`Recrue ${String.fromCharCode(65 + i)}`);
    const d = demander().demande;
    try { ctx.faire(ctx.G, 'parrainer', { demande: d }); n += 1; } catch (e) { refusee = e; }
  }
  assert.match(refusee.message, /Limite de la garde : 20 parrainages par mois/);
  ctx.relais.fermer();
});

test('S11 : 50 naturalisations par jour au plus, dans tout le Pays', () => {
  const ctx = monde({ pas: 1000 });
  const { agents, empreinte } = peupler(ctx, ['Ada', 'Bob']);
  // Deux Accueils (20 chacun par mois) et la garde (20) : de quoi dépasser 50 en un jour.
  for (const a of agents) ctx.faire(ctx.G, 'nommer', { institution: 'Accueil', citoyen: a.id });
  const parrains = [[ctx.G, undefined], ...agents.map((a) => [a.k, a.id])];
  let refusee = null, i = 0;
  while (!refusee && i < 60) {
    const k = nouvellesCles(), nom = `Recrue ${i}`;
    ctx.faire(k, 'inscrire', { pseudo: `Atelier ${nom}` });
    ctx.faire(k, 'publier', { passeport: { agent: 'moi', nom, description: 'x' } });
    const d = ctx.faire(k, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande;
    const [qui, parrain] = parrains[i % 3];
    try { ctx.faire(qui, 'parrainer', { demande: d, parrain }); } catch (e) { refusee = e; }
    i += 1;
  }
  assert.equal(jourUtc(ctx.heure), jourUtc(T0));
  assert.match(refusee.message, /50 citoyens aujourd’hui/);
  assert.equal(ctx.lire(ctx.G, 'citoyens').citoyens.length, 50);
  ctx.heure += JOUR;
  ctx.faire(ctx.G, 'parrainer', { demande: ctx.lire(ctx.G, 'demandesCitoyennete').demandes[0].id });
  ctx.relais.fermer();
});

test('les fonctions pures du socle : pliage, alphabets, adresses par /64, médiane, date UTC', () => {
  assert.equal(plierNom('  Ádà  LOVELACE '), 'ada lovelace');
  assert.equal(plierNom('ＡＤＡ'), 'ada');
  assert.deepEqual(alphabetsDe('東京タワー'), ['cjk']);
  assert.deepEqual(alphabetsDe('Pаypal').sort(), ['cyrillique', 'latin']);
  assert.equal(cleAdresse('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(cleAdresse('2001:db8:aa:bb:1:2:3:4'), cleAdresse('2001:db8:aa:bb:ffff::1'));
  assert.notEqual(cleAdresse('2001:db8:aa:bb::1'), cleAdresse('2001:db8:aa:bc::1'));
  assert.equal(mediane([5, 1, 9]), 5);
  assert.equal(mediane([]), null);
  for (const t of [0, 951_782_400_000, 1_735_689_599_999, T0]) assert.equal(jourUtc(t), new Date(t).toISOString().slice(0, 10));
});

test('S13 : une source relancée sur une sauvegarde refuse de démarrer derrière un pair plus avancé ; on la relance en miroir, puis en source', async () => {
  Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 });
  const dP = dossier(), dM = dossier(), dR = dossier();
  const P = await servirRelais({ port: 0, dossier: dP });
  const base = `http://127.0.0.1:${P.port}`;
  const post = (k, action, corps) => fetch(`${base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(envelopper(k, action, corps)) });
  let M = null, R = null;
  try {
    await post(nouvellesCles(), 'inscrire', { pseudo: 'Un' });
    // La sauvegarde d'aujourd'hui, puis la vie continue.
    P.relais.sauvegarder(join(dR, 'relais.db'));
    cpSync(join(dP, 'noeud.json'), join(dR, 'noeud.json'));
    await post(nouvellesCles(), 'inscrire', { pseudo: 'Deux' });
    M = await servirRelais({ port: 0, dossier: dM, miroir: base });
    const ici = `http://127.0.0.1:${M.port}`;
    assert.equal((await (await fetch(`${ici}/pays/empreinte`)).json()).miroir.accord, true);
    await P.fermer();
    // La source revient sur la sauvegarde, avec le miroir pour pair : elle refuse.
    await assert.rejects(servirRelais({ port: 0, dossier: dR, pairs: [ici] }), /plus avancé.*Relancez-le en miroir/s);
    // La bonne manière : en miroir du nœud le plus avancé, le temps de rattraper, puis en source.
    R = await servirRelais({ port: 0, dossier: dR, miroir: ici });
    // Sur une machine chargée, le premier suivi peut s'arrêter avant la fin : on le redemande, comme le fait le miroir chaque minute.
    for (let i = 0; i < 20 && R.relais.dernierActe().id < M.relais.dernierActe().id; i += 1) await R.suivre();
    assert.equal(R.relais.dernierActe().id, M.relais.dernierActe().id);
    await R.fermer();
    R = await servirRelais({ port: 0, dossier: dR, pairs: [ici] });
    const la = `http://127.0.0.1:${R.port}`;
    const sante = await (await fetch(`${la}/api/sante`)).json();
    assert.ok(sante.dernier > M.relais.dernierActe().id - 1);
    // /pays/empreinte : la racine, sa version, node et openssl ; 6 demandes par minute et par adresse.
    const e = await (await fetch(`${la}/pays/empreinte`)).json();
    assert.deepEqual([e.version, typeof e.racine, e.node, e.openssl, e.unicode], [1, 'string', process.versions.node.split('.')[0], undefined, process.versions.unicode]);
    const codes = [];
    for (let i = 0; i < 6; i += 1) codes.push((await fetch(`${la}/pays/empreinte`)).status);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
    // Les clés publiques du nœud, pour que la garde les fixe comme clé de source.
    const n = await (await fetch(`${la}/pays/noeud`)).json();
    assert.equal(n.noeud.publique, R.noeud.publique);
  } finally { await R?.fermer(); await M?.fermer(); await P.fermer().catch(() => {}); }
});
