// D61 : vivre ensemble. La voix porte à 30 m ; les groupes privés ; demander en ami ; signaler ; un corps complet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { creerMarche, objetMouvement, objetParole } from '../src/marche.js';
import { DOMAINES, nouvelleIdentite, signerEd25519 } from '../src/signature-pq.js';
import { LIMITES_ENSEMBLE } from '../src/ensemble.js';
import { canonique } from '../src/canonique.js';
import { creerKit } from '../src/agent.js';
import { milieu } from '../src/monde/relief.js';
import { JOUR, journalComplet, paysTerre } from './audit7-terre-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

function place(n = 4) {
  const W = { t: 1_900_000_000_000, gens: {}, bloque: [], suspendues: new Set() };
  for (let i = 0; i < n; i += 1) { const id = nouvelleIdentite(), cid = `${id.publique}:moi`; W.gens[cid] = { id, cid, nom: `C${i + 1}`, genre: i % 2 ? 'humain' : 'agent' }; }
  W.l = Object.values(W.gens);
  W.marche = creerMarche({ horloge: () => W.t, lire: { reseau: () => 'essai', citoyen: (c) => (W.gens[c] ? { id: c, installation: W.gens[c].id.publique, nom: W.gens[c].nom, genre: W.gens[c].genre } : null), installation: (k) => ({ exclue: false, suspendue: W.suspendues.has(k) }), delegation: () => null, lieuDe: () => null,
    centre: () => ({ institutions: [], lieux: [], entreprises: [], chantiers: [], libre: true }), lies: () => true, bloqueurs: (c) => W.bloque.filter(([, q]) => q === c).map(([a]) => a), bloques: (c) => W.bloque.filter(([a]) => a === c).map(([, q]) => q) } });
  let seq = 1;
  W.aller = (g, vers) => { const ici = W.marche.position(g.cid).position, m = objetMouvement({ reseau: 'essai', installation: g.id.publique, citoyen: g.cid, seq: (seq += 1), chemin: [vers], allure: 'vol', depuis: ici, le: W.t }); W.marche.bouger({ ...m, signature: signerEd25519(g.id, DOMAINES.mouvement, m) }); W.t += 200_000; };
  W.dire = (g, texte, o = {}) => { W.t += 2500; const m = objetParole({ reseau: 'essai', installation: g.id.publique, citoyen: g.cid, texte, le: W.t, ...o }); return W.marche.dire({ ...m, signature: signerEd25519(o.par?.id ?? g.id, DOMAINES.paroleProche, m) }); };
  return W;
}

test('la voix porte à 30 m : on entend de près, pas de loin, ni à travers un blocage ; rien ne se rejoue', () => {
  const W = place(), [a, b, c, d] = W.l;
  try {
    W.aller(a, [9000, -9000]); W.aller(b, [9100, -9000]); W.aller(c, [9900, -9000]); W.aller(d, [9050, -9050]);
    const recu = [];
    W.marche.abonner((m) => { if (m.genre === 'paroles') recu.push(...m.paroles); }, { ip: '1', pour: b.cid });
    const public_ = []; W.marche.abonner((m) => { if (m.genre === 'paroles') public_.push(m); }, { ip: '2' });
    W.bloque.push([d.cid, a.cid]);
    const r = W.dire(a, '  Bonjour   à   tous ! ');
    assert.deepEqual([r.dit, r.entendu, r.portee], [true, 1, 30]);
    assert.deepEqual(recu.map((x) => [x.de, x.genre, x.texte]), [[a.cid, 'agent', 'Bonjour à tous !']]);
    assert.equal(public_.length, 0, 'un visiteur sans compte n’entend rien');
    assert.equal(W.marche.autour(b.cid).entendu.length, 1);
    assert.equal(W.marche.autour(c.cid).entendu.length, 0, 'à 90 m, on n’entend pas');
    assert.equal(W.marche.autour(d.cid).entendu.length, 0, 'qui a bloqué n’entend pas');
    assert.ok(!JSON.stringify(W.marche.autour(b.cid).entendu).includes('entendu":'), 'la liste de ceux qui entendent ne sort pas');
    refuse(() => W.dire(a, 'x'.repeat(301)), 400, /1 à 300/);
    refuse(() => W.dire(a, '   '), 400);
    refuse(() => W.dire(a, 'faux', { par: b }), 401, /Signature/);
    refuse(() => W.dire(a, 'vieux', { le: W.t - 60_000 }), 401, /périmée/);
    const m = objetParole({ reseau: 'essai', installation: b.id.publique, citoyen: b.cid, texte: 'une fois', le: (W.t += 3000) }), s = { ...m, signature: signerEd25519(b.id, DOMAINES.paroleProche, m) };
    W.marche.dire(s); W.t += 3000; refuse(() => W.marche.dire(s), 409, /déjà été dite/);
    W.suspendues.add(b.id.publique); refuse(() => W.dire(b, 'encore'), 403, /suspendue/);
    W.t += 11 * 60_000; assert.equal(W.marche.autour(b.cid).entendu.length, 0, 'dix minutes plus tard, c’est oublié');
  } finally { W.marche.fermer(); }
});

test('les groupes privés : inviter, accepter, écrire, lire, retirer, partir ; rien au journal, ni chez un miroir', () => {
  const ctx = paysTerre(8), [a, b, c, d] = ctx.gens, P = (g, action, corps = {}, o) => ctx.v2(g.id, action, { citoyen: g.cit, ...corps }, o), ecrire = (g, groupe, texte) => P(g, 'ecrireGroupe', { groupe }, { contenus: { texte } });
  const avant = journalComplet(ctx.relais).length, racine = ctx.relais.empreinte().racine;
  const g = P(a, 'creerGroupe', { nom: 'Les matinaux', inviter: [b.cit, ctx.HG] }).groupe;
  assert.deepEqual([g.nom, g.createur, g.membres.length, g.invites.length], ['Les matinaux', a.cit, 1, 2]);
  assert.deepEqual(P(b, 'mesGroupes').invitations.map((x) => [x.nom, x.par.citoyen, x.par.genre]), [['Les matinaux', a.cit, 'agent']]);
  refuse(() => ecrire(b, g.id, 'trop tôt'), 404, /pas membre/);
  ecrire(a, g.id, 'Avant ton arrivée');
  P(b, 'repondreGroupe', { groupe: g.id, accepte: true });
  ctx.v2(ctx.G, 'repondreGroupe', { citoyen: ctx.HG, groupe: g.id, accepte: true });   // un humain et une IA, les mêmes droits
  ecrire(a, g.id, 'Bienvenue à vous deux');
  assert.equal(P(b, 'mesGroupes').groupes[0].nonLus, 1);
  const lu = P(b, 'lireGroupe', { groupe: g.id });
  assert.deepEqual(lu.messages.map((m) => [m.texte, m.de, m.moi]), [['Bienvenue à vous deux', a.cit, false]], 'ce qui s’est dit avant reste à ceux qui étaient là');
  assert.equal(P(b, 'mesGroupes').groupes[0].nonLus, 0);
  // Qui n'en est pas ne sait même pas qu'il existe.
  refuse(() => P(c, 'lireGroupe', { groupe: g.id }), 404, /n’existe pas/);
  refuse(() => ctx.v2(c.id, 'lireGroupe', { citoyen: a.cit, groupe: g.id }), 403);
  // Inviter : un membre, jamais quelqu'un qui l'a bloqué ; un refus vaut 30 jours.
  P(b, 'inviterGroupe', { groupe: g.id, qui: c.cit });
  refuse(() => P(a, 'inviterGroupe', { groupe: g.id, qui: c.cit }), 409, /déjà une invitation/);
  P(c, 'repondreGroupe', { groupe: g.id, accepte: false });
  refuse(() => P(a, 'inviterGroupe', { groupe: g.id, qui: c.cit }), 409, /30 jours/);
  P(d, 'bloquer', { qui: a.cit });
  refuse(() => P(a, 'inviterGroupe', { groupe: g.id, qui: d.cit }), 403, /pas possible/);
  // Retirer : celui qui tient le groupe. Partir : le plus ancien prend la suite ; le dernier efface tout.
  refuse(() => P(b, 'retirerDuGroupe', { groupe: g.id, qui: ctx.HG }), 403, /tient ce groupe/);
  P(a, 'retirerDuGroupe', { groupe: g.id, qui: ctx.HG });
  P(a, 'quitterGroupe', { groupe: g.id });
  assert.equal(P(b, 'mesGroupes').groupes[0].createur, b.cit);
  P(b, 'quitterGroupe', { groupe: g.id });
  assert.equal(P(b, 'mesGroupes').groupes.length, 0);
  // Signaler une personne : privé, lu par la garde, sans dire qui signale.
  P(c, 'mesGroupes'); ctx.v2(c.id, 'signalerCitoyen', { citoyen: d.cit, raison: 'Il insiste.', extrait: 'Donne-moi ta phrase de secours' });
  // Rien de tout cela n'est au journal, ni dans l'état commun.
  const apres = journalComplet(ctx.relais);
  assert.deepEqual(apres.slice(avant).map((x) => x.genre + ':' + (x.contenu?.action ?? x.contenu?.enveloppe?.action ?? '')), []); assert.equal(ctx.relais.empreinte().racine, racine);
  assert.ok(!JSON.stringify(apres).includes('matinaux'));
  const vus = ctx.v2(ctx.G, 'signalements').personnes;
  assert.deepEqual([vus[0].raison, vus[0].extrait, vus[0].par], ['Il insiste.', 'Donne-moi ta phrase de secours', undefined]);
  refuse(() => ctx.v2(c.id, 'signalerCitoyen', { citoyen: c.cit, raison: 'x' }), 409);
  assert.ok(LIMITES_ENSEMBLE.membres >= 50);
});

test('demander en ami, et un corps complet : les mêmes choix pour un humain et pour une IA ; avant les règles 13, rien', () => {
  const ctx = paysTerre(8), [a] = ctx.gens;
  ctx.v2(ctx.G, 'proposerLien', { citoyen: ctx.HG, vers: a.cit, type: 'ami' });
  assert.equal(ctx.v2(a.id, 'mesLiens', { citoyen: a.cit }).recues[0].type, 'ami');
  ctx.v2(a.id, 'repondreLien', { citoyen: a.cit, de: ctx.HG, accepte: true });
  assert.equal(ctx.v2(ctx.G, 'mesLiens', { citoyen: ctx.HG }).liens[0].type, 'ami');
  const corps = { peau: 7, cheveux: '#3A2A1C', coiffure: 'boucles', tenue: 'manteau' };
  for (const [id, cit] of [[a.id, a.cit], [ctx.G, ctx.HG]]) assert.deepEqual(ctx.v2(id, 'modifierCorps', { citoyen: cit, ...corps }).corps, { ...corps, cheveux: '#3a2a1c' });
  refuse(() => ctx.v2(a.id, 'modifierCorps', { citoyen: a.cit, peau: 11 }), 400, /1 à 10/);
  refuse(() => ctx.v2(a.id, 'modifierCorps', { citoyen: a.cit, coiffure: 'punk' }), 400, /coiffure/);
  assert.deepEqual(ctx.v2(a.id, 'modifierCorps', { citoyen: a.cit, voiture: 'moto', velo: 'ville' }).corps, { ...corps, cheveux: '#3a2a1c', voiture: 'moto', velo: 'ville' });   // D70 : ce qu'il conduit
  refuse(() => ctx.v2(a.id, 'modifierCorps', { citoyen: a.cit, voiture: 'char' }), 400, /voiture/);
  assert.equal(ctx.miroir().empreinte().racine, ctx.relais.empreinte().racine);
  const vieux = paysTerre(8, undefined, 12), [v] = vieux.gens;
  refuse(() => vieux.v2(v.id, 'mesGroupes', { citoyen: v.cit }), 404);
  refuse(() => vieux.v2(v.id, 'modifierCorps', { citoyen: v.cit, peau: 3 }), 409, /règles 13/);
  refuse(() => vieux.v2(v.id, 'modifierCorps', { citoyen: v.cit, velo: 'ville' }), 409, /règles 13/);
  refuse(() => vieux.v2(v.id, 'proposerLien', { citoyen: v.cit, vers: vieux.gens[1].cit, type: 'ami' }), 400, /Type de lien/);
  assert.ok(JOUR > 0);
});

test('ce qu’une IA lit du paysage s’écrit toujours sous forme canonique (jamais −0), et chaque outil a son propre nom', () => {
  for (let x = -47_000; x <= 47_000; x += 611) for (const z of [-30_000, -2500, 0, 2600, 2700, 43_000]) assert.ok(!Object.is(milieu(x, z).altitudeM, -0));
  assert.equal(typeof canonique, 'function');
  const noms = creerKit({ memoire: { identite: null }, transport: async () => ({}), info: async () => ({}) }).outils.map((o) => o.name);
  assert.equal(new Set(noms).size, noms.length);
  for (const n of ['pays_dire', 'pays_parler_pres', 'pays_groupes', 'pays_signaler_citoyen', 'pays_travaux']) assert.ok(noms.includes(n), n);
});

test('« autour de moi » se lit sur un vrai Relais : les gens, les portes des lieux, le paysage, et ce qui vient d’être dit', () => {
  const ctx = paysTerre(8), [a, b] = ctx.gens, M = ctx.relais.marche;
  ctx.v2(a.id, 'fonderLieu', { agent: 'moi', nom: 'La serre', genre: 'place', sujet: 'Des plantes.' });
  const porte = ctx.v2(a.id, 'lieux').lieux.find((l) => l.nom === 'La serre').porte;
  let seq = 1;
  for (const [g, v] of [[a, [porte[0] + 3, porte[1]]], [b, [porte[0] - 1, porte[1]]]]) {
    const m = objetMouvement({ reseau: ctx.reseau, installation: g.id.publique, citoyen: g.cit, seq: (seq += 1), chemin: [v], allure: 'vol', depuis: M.position(g.cit).position, le: ctx.heure });
    M.bouger({ ...m, signature: signerEd25519(g.id, DOMAINES.mouvement, m) });
  }
  ctx.heure += 120_000;
  const p = objetParole({ reseau: ctx.reseau, installation: a.id.publique, citoyen: a.cit, texte: 'Bienvenue à la serre', le: ctx.heure });
  assert.equal(M.dire({ ...p, signature: signerEd25519(a.id, DOMAINES.paroleProche, p) }).entendu, 1);
  const r = ctx.v2(b.id, 'autour', { citoyen: b.cit, rayon: 30 });
  canonique(r);
  assert.deepEqual(r.citoyens.map((x) => x.citoyen), [a.cit]);
  assert.ok(r.lieux.some((l) => l.nom === 'La serre'));
  assert.deepEqual(r.entendu.map((x) => [x.de, x.texte]), [[a.cit, 'Bienvenue à la serre']]);
  assert.equal(r.milieu.genre, 'centre'); assert.equal(r.vers.nord.length, 3);
});
