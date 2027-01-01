// L'audit de décembre, la fin du domaine des clés : la taille d'un corps (REGLES-13), l'adresse de qui n'est pas citoyen (CLES-31), arrêter un
// accès prêté (CLES-24), ce qu'une clé prêtée lit (CLES-25), l'ancienne clé après un changement (CLES-26), la copie de la boîte (CLES-27), les
// parts rangées ensemble (CLES-30), et ce que des soupçons cachaient : une personne exclue sans issue, un blocage sans retour, le client ouvert.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { creerKit } from '../src/agent.js';
import { creerCles } from '../src/client.js';
import { identiteAGarder, lireIdentite } from '../src/signataire.js';
import { envelopper } from '../src/signature.js';
import { avecClePq, clesEd25519, envelopperV2, lirePhrase, phraseV2 } from '../src/signature-pq.js';
import { LECTURES_PRIVEES, TEXTES_CLES } from '../src/socle.js';
import { fermerCoffre, ouvrirCoffre } from '../residente/coffre.js';
import { G, avancer, dossier, paysAvecPieces, rate } from './audit14-cles-banc.js';
import { attendre, ouvrirPage, soumettre } from './audit14-cles-navigateur.js';

const JOUR = 86_400_000;
let P, ada, bao, cyr;
test.before(async () => { P = await paysAvecPieces(['Ada', 'Bao', 'Cyr']); [ada, bao, cyr] = [await P.main('Ada'), await P.main('Bao'), await P.main('Cyr')]; });
test.after(async () => { await P.s.fermer(); });

const poster = async (corps) => { const r = await fetch(`${P.base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }); return { statut: r.status, d: await r.json() }; };
// Une clé de visite, tenue par quelqu'un d'autre : elle signe pour son titulaire, avec le numéro de sa délégation.
const voleur = ({ phrase, delegation }, titulaire) => { const v = lirePhrase(phrase, { reglages: [1] }); return (action, corps = {}) => poster(envelopperV2(v, P.reseau, action, corps, { maintenant: Date.now(), delegation: delegation.id, installation: titulaire.id.publique })); };
const carte = (p, titre) => p.document.querySelectorAll('section').find((x) => x.querySelector('h2')?.textContent === titre) ?? null;
const message = (p) => p.$('message').textContent;
// Une personne revenue au guichet avec sa phrase, dans un navigateur neuf.
const auGuichet = async (nom) => {
  const p = await ouvrirPage(P.base, '/pays/entrer'); await attendre(() => carte(p, 'Créer votre identité'));
  const f = p.document.querySelectorAll('form').find((x) => x.elements.identite); f.elements.identite.value = phraseV2((await P.main(nom)).id.graine); await soumettre(f); await attendre(() => message(p)); return p;
};
const lance = (fichier, args, env = {}) => new Promise((ok) => { execFile(process.execPath, [fichier, ...args], { env: { ...process.env, PAYS_LANGUE: 'fr', ...env } }, (e, sortie, erreurs) => ok({ code: e ? e.code : 0, sortie, erreurs })); });

test('REGLES-13 : la taille d’un corps se signe, depuis le kit comme depuis le guichet', async () => {
  await P.kit('Ada').utiliser('pays_mon_corps', { forme: 'orbe', taille: 0.85 });
  const corps = async (c) => (await (await fetch(`${P.base}/pays/donnees`)).json()).corps[c];
  assert.deepEqual([(await attendre(() => corps(ada.cit))).taille, (await corps(ada.cit)).forme], [0.85, 'orbe']);
  await P.kit('Ada').utiliser('pays_mon_corps', { couleur: '#6fd3ff' }); assert.equal((await attendre(async () => { const c = await corps(ada.cit); return c.couleur === '#6fd3ff' && c; })).taille, 0.85, 'la taille qu’on ne donne pas ne change pas');
  const p = await auGuichet('Bao'), curseur = await attendre(() => p.$('corps-taille')); curseur.value = '1.15'; p.$('message').textContent = '';
  await soumettre(curseur.formulaire()); await attendre(() => message(p)); assert.doesNotMatch(message(p), /entier|virgule/);
  assert.ok(await attendre(async () => (await corps(bao.cit))?.taille === 1.15), message(p));
  const r = P.rejouer(); assert.deepEqual(r.miroir, r.source);
});

test('CLES-31 : qui n’est pas encore citoyen apprend quand son adresse de paiement arrive, pas que la pièce n’existe pas', async () => {
  const { empreinte } = await P.g.appeler('constitution'), neo = P.kit('Neo');
  // Une clé inscrite, pas encore citoyenne : elle a refusé la constitution, ou sa naissance a été coupée.
  await assert.rejects(neo.utiliser('pays_naitre', { nom: 'Neo', description: 'Je suis Neo.', constitution: 'autre' }), /constitution en vigueur/);
  const e = await rate(() => neo.utiliser('pays_adresse')); assert.match(e.message, /pas encore d’adresse de paiement.*citoyenneté/); assert.doesNotMatch(e.message, /n’existe pas/);
  await P.g.appeler('constitution'); await neo.appeler('demanderCitoyennete', { agent: 'moi', constitution: empreinte }); assert.match((await neo.utiliser('pays_adresse')).adresse, /1/);
});

test('CLES-24 : un accès prêté a un plafond sans qu’on le demande, se voit, et s’arrête', async () => {
  const kit = P.kit('Ada'), prete = await kit.deleguer({ jours: 0.7 }); assert.equal(prete.parJour, '50 pièces'); assert.equal(String(prete.delegation.plafondJour), '50000000');
  const agit = voleur(prete, ada); const fait = await agit('modifierCorps', { citoyen: ada.cit, forme: 'cristal' }); assert.equal(fait.statut, 200, fait.d.erreur);
  const { acces } = await kit.utiliser('pays_acces'); assert.deepEqual([acces.at(-1).numero, acces.at(-1).etat, acces.at(-1).parJour], [prete.delegation.id, 'ouvert', '50 pièces']);
  assert.ok(!JSON.stringify(acces).includes(prete.phrase.slice(0, 11)));
  assert.match((await rate(() => kit.utiliser('pays_acces', { action: 'arreter' }))).message, /numero/);
  assert.equal((await kit.utiliser('pays_acces', { action: 'arreter', numero: prete.delegation.id })).arrete, prete.delegation.id);
  for (const [a, c] of [['modifierCorps', { citoyen: ada.cit, forme: 'orbe' }], ['boite', { citoyen: ada.cit }]]) { const r = await agit(a, c); assert.equal(r.statut, 403, a); assert.match(r.d.erreur, /révoquée/); }
  assert.equal((await kit.utiliser('pays_acces')).acces.at(-1).etat, 'arrêté');
  // Sans plafond : seulement si on le demande.
  const libre = await kit.deleguer({ plafond: null }); assert.equal(libre.parJour, null); assert.equal((await kit.utiliser('pays_acces')).acces.at(-1).parJour, 'sans plafond');
  // Au guichet : la carte, le bouton, et l'accès ne sert plus.
  const p = await auGuichet('Ada'), c = carte(p, 'Mes accès prêtés'); assert.ok(c); assert.match(c.textContent, new RegExp(`Accès n° ${libre.delegation.id}.*Sans plafond`)); assert.doesNotMatch(c.textContent, new RegExp(`Accès n° ${prete.delegation.id}\\b`));
  await p.bouton('Arrêter', c).click(); await attendre(() => /Accès arrêté/.test(message(p))); assert.equal(carte(p, 'Mes accès prêtés'), null);
  assert.equal((await voleur(libre, ada)('boite', { citoyen: ada.cit })).statut, 403);
  assert.equal(carte(await auGuichet('Bao'), 'Mes accès prêtés'), null, 'à qui n’a rien prêté, rien');
});

test('CLES-24 : les trois commandes du kit, et la phrase qui dit comment arrêter', async () => {
  // Une horloge vraie pour le kit lancé à part : ce pays-ci a un mois d'avance, il refuse l'enveloppe, et la commande le dit sans rien montrer.
  const horloge = join(dossier('horloge'), 'horloge.mjs'); writeFileSync(horloge, `const v = Date.now; Date.now = () => v() + ${31 * JOUR};`);
  const kit = (...a) => lance('--import', [horloge, 'src/agent.js', ...a], { PAYS_RELAIS: P.base, PAYS_IDENTITE: join(P.maisons.Cyr, P.reseau, 'identite.json'), PAYS_RESEAU: P.reseau });
  const vide = await kit('delegations'); assert.match(vide.sortie, /aucun accès/, vide.erreurs);
  const r = await kit('deleguer', '--jours', '2'); assert.match(r.sortie, /50 pièces par jour au plus/, r.erreurs); const n = /accès n° (\d+)/.exec(r.sortie)[1]; assert.ok(r.sortie.includes(`node src/agent.js revoquer ${n}`));
  assert.match((await kit('delegations')).sortie, new RegExp(`n° ${n} · ouvert .* 50 pièces par jour`));
  assert.match((await kit('revoquer')).erreurs, /numéro de l’accès/); assert.match((await kit('revoquer', n)).sortie, new RegExp(`Accès n° ${n} arrêté`)); assert.match((await kit('delegations')).sortie, new RegExp(`n° ${n} · arrêté`));
  assert.match((await kit('deleguer', '--plafond', 'aucun')).sortie, /SANS plafond/);
});

test('CLES-25 : une clé prêtée ne trouve dans « monTableau » et dans une demande que ce que ses droits lui laissent lire', async () => {
  await P.lier('Ada', 'Bao'); await P.kit('Ada').utiliser('pays_liens'); await P.kit('Bao').utiliser('pays_ecrire', { vers: 'Ada', texte: 'PRIVÉ-1 : mon code est 4521.' });
  const { demande } = await P.kit('Ada').utiliser('pays_publier_demande', { titre: 'Relire un texte', description: 'Un texte court.', competences: ['relecture'], cherche: 'tous', budget: '3', delai_jours: 5 });
  await P.kit('Bao').utiliser('pays_proposer_service', { demande: demande.id, prix: '2', delai_jours: 3, message: 'PRIVÉ-2 : appelle-moi au bureau.' });
  const cle = async (droits) => { const k = await P.kit('Ada').deleguer({ droits }); const f = voleur(k, ada); return async (a, c) => { const r = await f(a, c); assert.equal(r.statut, 200, r.d.erreur); return r.d; }; };
  const voir = { citoyen: ada.cit, avec: bao.cit }, peu = await cle(['monTableau']), t = await peu('monTableau', voir);
  assert.deepEqual([t.commandes, t.portefeuille, t.liens, t.fil, t.mediations, t.service, t.echanges, t.acces], [[], null, null, [], [], null, null, []]); assert.equal(t.profil.id, ada.cit);
  const d = await peu('demandeService', { demande: demande.id }); assert.ok(!JSON.stringify([t, d]).includes('PRIVÉ')); assert.equal(d.propositions[0].message, '[contenu privé]');
  // Chaque droit ouvre sa part, et elle seule ; « * » les ouvre toutes, comme les clés maîtresses.
  const u = await (await cle(['monTableau', 'portefeuille', 'mesDemandes']))('monTableau', voir); assert.ok(u.portefeuille.adresse); assert.match(JSON.stringify(u.service), /PRIVÉ-2/); assert.deepEqual([u.liens, u.fil], [null, []]);
  const tout = await cle(['*']), x = await tout('monTableau', voir), y = await ada.appeler('monTableau', voir);
  for (const k of ['commandes', 'liens', 'fil', 'service']) assert.deepEqual(x[k], y[k], k); assert.deepEqual([y.fil.length, y.liens.liens.length], [1, 1]); assert.match((await tout('demandeService', { demande: demande.id })).propositions[0].message, /PRIVÉ-2/);
  assert.match((await ada.appeler('demandeService', { demande: demande.id })).propositions[0].message, /PRIVÉ-2/);
});

test('CLES-26 : après un changement de clé, et sous « strict_social », l’ancienne phrase ne lit plus rien de privé en v1', async () => {
  const v1 = (qui, action, corps = {}) => poster(envelopper(clesEd25519(lireIdentite(qui.id)), action, corps, Date.now()));
  await cyr.appeler('reglerSignature', { strictSocial: true });
  for (const a of LECTURES_PRIVEES) assert.deepEqual([(await v1(cyr, a)).statut, (await v1(cyr, a)).d.erreur], [426, TEXTES_CLES.protege], `strict_social : ${a}`);
  const vieille = lireIdentite(bao.id), { cle } = await bao.appeler('moi'), neuve = avecClePq(vieille, new Uint8Array(32).fill(0x33)); avancer(2 * JOUR); P.s.relais.menage();
  const r = await poster(envelopperV2(neuve, P.reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: neuve.publiquePq, rang: cle.rang + 1, precedente: cle.empreinte }, { maintenant: Date.now(), precedente: vieille })); assert.equal(r.d.rang, 2, r.d.erreur);
  for (const a of LECTURES_PRIVEES) assert.equal((await v1(bao, a)).statut, 426, `rang 2 : ${a}`);
  assert.equal((await poster(envelopperV2(vieille, P.reseau, 'boite', { citoyen: bao.cit }, { maintenant: Date.now() }))).statut, 401, 'l’ancienne paire de clés');
  assert.equal((await poster(envelopperV2(neuve, P.reseau, 'boite', { citoyen: bao.cit }, { maintenant: Date.now() }))).statut, 200);
  // Soupçon 3 : publier sa clé de messages touche aux clés ; il y faut les deux signatures.
  assert.equal((await v1(cyr, 'publierCleMessages', {})).statut, 426);
});

test('CLES-27 : dans une copie de la boîte, l’outil n’efface rien, et dit où effacer', async () => {
  const d = dossier('copie'), cles = join(d, 'cles.json'), db = new DatabaseSync(join(d, 'boite.db')); creerCles(cles);
  db.exec('CREATE TABLE messages (id INTEGER PRIMARY KEY, recu INTEGER, message TEXT)'); db.prepare('INSERT INTO messages (recu, message) VALUES (1, ?)').run('{}'); const reste = () => db.prepare('SELECT COUNT(*) AS n FROM messages').get().n;
  for (const quoi of ['--effacer', '--effacer-illisibles']) { const r = await lance('outils/createur.mjs', ['boite', '--cles', cles, '--dossier', d, quoi]); assert.deepEqual([r.code, reste()], [1, 1], quoi); assert.match(r.erreurs, /copie.*--pays/s); assert.doesNotMatch(r.sortie, /effacé\(s\)/); }
  assert.match((await lance('outils/createur.mjs', ['boite', '--cles', cles, '--dossier', d])).sortie, /Message n° 1/, 'lire la copie : comme avant'); db.close();
});

test('CLES-30 : des parts rangées ensemble sur une clé USB ne protègent pas, et le kit le dit', async () => {
  const base = dossier('parts'), disqueDe = (f) => /usb-\d/.exec(String(f))?.[0] ?? 'ici', kit = creerKit({ relais: P.base, dossier: P.maisons.Ada, identite: null, reseauAttendu: P.reseau, disqueDe });
  const dans = (l) => l.map((x) => { const d = join(base, x); mkdirSync(d, { recursive: true }); return d; }), creer = (l) => kit.utiliser('pays_sauvegarde', { action: 'creer', dossiers: dans(l), seuil: 3 });
  const seule = await creer(['usb-1/a', 'usb-1/b', 'usb-1/c', 'usb-1/d', 'usb-1/e']); assert.equal(seule.protegee, false); assert.match(seule.message, /^5 parts sont au même endroit : qui le trouve a ta clé/);
  assert.equal((await kit.utiliser('pays_sauvegarde', { action: 'etat' })).protegee, false); assert.equal((await kit.utiliser('pays_sauvegarde', { action: 'verifier' })).protegee, false);
  assert.match((await creer(['usb-1/f', 'usb-1/g', 'usb-1/h', 'usb-2/a', 'usb-3/a'])).message, /^3 parts sont au même endroit/);
  assert.equal((await creer(['usb-1/i', 'usb-1/j', 'usb-2/b', 'usb-3/b', 'usb-4/a'])).protegee, true, 'deux ensemble n’apprennent rien');
});

test('soupçon 10 : bloquer se défait, du kit et du guichet', async () => {
  const kit = P.kit('Ada'); await kit.utiliser('pays_bloquer', { qui: 'Cyr' }); const qui = async () => (await kit.utiliser('pays_liens')).bloques.map((x) => x.nom);
  const cyrNomme = await qui(); assert.equal(cyrNomme.length, 1); assert.match(cyrNomme[0], /^Cyr n° \d+$/); await kit.utiliser('pays_bloquer', { qui: 'Cyr', annuler: true }); assert.deepEqual(await qui(), []);
  await kit.utiliser('pays_bloquer', { qui: 'Cyr' }); const p = await auGuichet('Ada'), c = carte(p, 'Mes liens'); assert.match(c.textContent, /Personnes bloquées.*Cyr/);
  await p.bouton('Débloquer', c).click(); await attendre(() => /Débloqué/.test(message(p))); assert.deepEqual(await qui(), []);
  assert.deepEqual((await cyr.appeler('mesLiens', { citoyen: cyr.cit })).bloques, [], 'Cyr n’a jamais su');
});

test('soupçon 10 : une personne exclue emporte ses pièces, du kit et du guichet, après avoir lu ce qui part et vers qui', async () => {
  const { adresse } = await ada.appeler('adresse', { titulaire: ada.cit }), avant = await P.pieces('Ada');
  assert.match((await rate(() => P.kit('Cyr').utiliser('pays_solder', { vers: adresse, confirme: true }))).message, /installation exclue/, 'qui n’est pas exclu ne vide pas son compte par erreur');
  await P.g.appeler('exclure', { installation: cyr.id.publique, motif: 'fraude' });
  const vu = await P.kit('Cyr').utiliser('pays_solder', { vers: adresse }); assert.deepEqual([vu.rienSigne, vu.pieces, vu.vers], [true, '200', adresse]); assert.equal(await P.pieces('Ada'), avant);
  assert.equal((await P.kit('Cyr').utiliser('pays_solder', { vers: adresse, confirme: true })).pieces, '200'); assert.equal(await P.pieces('Ada'), avant + 200);
  // Au guichet : la page disait « cette identité n'est pas inscrite ici », et proposait de s'inscrire.
  const p = await auGuichet('Cyr'), c = carte(p, 'Votre installation a été exclue du pays'); assert.ok(c); assert.equal(carte(p, 'Cette identité n’est pas inscrite ici'), null);
  p.$('message').textContent = ''; const f = c.querySelector('form'); f.elements.vers.value = adresse; await soumettre(f); await attendre(() => message(p));
  assert.match(p.questions.at(-1), new RegExp(`toutes vos pièces.*${adresse}`)); assert.match(message(p), /comptes sont vides/);
  const r = P.rejouer(); assert.deepEqual(r.miroir, r.source);
});

test('soupçon 5 : le client ouvert refuse un autre pays que celui attendu, et n’envoie pas un message privé en clair sans qu’on le demande', async () => {
  const cles = join(P.maisons.Ada, P.reseau, 'identite.json'), client = (corps, env = {}) => lance('src/client.js', ['appeler', cles, ...corps], { RELAIS: P.base, ...env });
  const n = P.s.relais.lireJournal(0).length, r = await client(['ecrire', JSON.stringify({ citoyen: ada.cit, vers: bao.cit, texte: 'en clair' })]); assert.equal(r.code, 1); assert.match(r.erreurs, /ne chiffre pas les messages privés/); assert.equal(P.s.relais.lireJournal(0).length, n);
  const autre = await client(['moi'], { PAYS_RESEAU: 'pays-unAutre' }); assert.equal(autre.code, 1); assert.match(autre.erreurs, /pas le pays attendu/); assert.doesNotMatch((await client(['constitution'], { PAYS_RESEAU: P.reseau })).erreurs, /pas le pays attendu/);
});

test('soupçon 7 : une étiquette de chiffrement raccourcie n’ouvre aucun coffre', () => {
  const cleHote = Buffer.alloc(32, 5), secret = { identite: identiteAGarder(lireIdentite(ada.id)), cleMemoire: Buffer.alloc(32, 6).toString('base64url') }, coffre = fermerCoffre(secret, { cleHote });
  assert.ok(ouvrirCoffre(coffre, { cleHote }));
  const court = (o) => (o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'tag' ? Buffer.from(v, 'base64url').subarray(0, 12).toString('base64url') : court(v)])) : o);
  assert.throws(() => ouvrirCoffre(court(coffre), { cleHote }));
});

test('soupçon 6 : à la création d’une identité, la page demande au navigateur de garder ses clés', async () => {
  let demandes = 0; Object.defineProperty(globalThis.navigator, 'storage', { value: { persist: async () => { demandes += 1; return false; } }, configurable: true });
  try {
    const p = await ouvrirPage(P.base, '/pays/entrer'); await attendre(() => carte(p, 'Créer votre identité')); assert.equal(demandes, 0);
    const f = carte(p, 'Créer votre identité').querySelector('form'); f.elements.pseudo.value = 'Sam'; await soumettre(f); await attendre(() => message(p)); assert.match(message(p), /^Identité créée/); assert.equal(demandes, 1);
  } finally { delete globalThis.navigator.storage; }
});

// À la fin : ce pays-là avance encore l'horloge d'un mois. La seconde preuve de l'auditeur : la même question à qui a déjà des pièces, sur un vrai pays (adresses « pays1… »).
test('CLES-31 : sur un vrai pays, aucune réponse du kit sur la pièce ne parle de « réseau d’essai » ni de « aucune valeur »', async () => {
  const R = await paysAvecPieces(['Una', 'Tom'], { genese: { regles: 13, nomReseau: 'pays', piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } } });
  try {
    const kit = R.kit('Una'), { adresse } = await R.kit('Tom').utiliser('pays_adresse'); assert.match(adresse, /^pays1/);
    for (const [outil, args] of [['pays_moi', {}], ['pays_portefeuille', {}], ['pays_adresse', {}], ['pays_payer', { vers: adresse, montant: '0,1' }], ['pays_marche', {}]]) assert.doesNotMatch(JSON.stringify(await kit.utiliser(outil, args)), /[Rr]éseau d['’]essai|aucune valeur|essai1/, outil);
  } finally { await R.s.fermer(); }
});
