// L'intégration des clés post-quantiques (SPECIFICATION-V2.md, chantier C, étape 3 du § 9) : l'enveloppe v2 au Relais,
// l'inscription v2, lierCle (et la rotation), l'exigence lue dans l'état, les délégations, les contenus détachés, le rejeu
// d'un réseau à l'autre, les miroirs ; puis le guichet (WebCrypto, IndexedDB simulée), le kit et la porte MCP.
// Des Pays d'essai en mémoire, à l'horloge d'essai ; de vrais serveurs sur 127.0.0.1 pour la fin. Aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { b64url, deb64url } from '../src/canonique.js';
import { creerRelais } from '../src/relais.js';
import { messageAuthentique } from './aides/message-authentique.js';
import { envelopper, nouvellesCles } from '../src/signature.js';
import { REGLES_CLES, TEXTES_CLES, refContenu } from '../src/socle.js';

// Comme Chromium : pas de SHA3 dans WebCrypto (§ C10). Si un module web en demandait, ses tests échoueraient.
const digest = crypto.subtle.digest.bind(crypto.subtle);
crypto.subtle.digest = (algo, donnees) => {
  if (/sha3/i.test(typeof algo === 'string' ? algo : algo?.name)) return Promise.reject(new DOMException('SHA3 absent', 'NotSupportedError'));
  return digest(algo, donnees);
};
const N = await import('../src/signature-pq.js');
const W = await import('../src/guichet/signature-pq-web.js');
const CW = await import('../src/guichet/cles-web.js');

const JOUR = 86_400_000;
const T0 = Date.parse('2027-03-01T08:00:00Z');
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const refuseA = (p, statut, motif) => assert.rejects(p, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const journalComplet = (r) => { const t = []; for (;;) { const p = r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
function miroirDe(relais) {
  const m = creerRelais({ miroir: true, ordreInverse: true });
  for (const a of journalComplet(relais)) m.rejouer(a);
  return m;
}

// Un Pays d'essai né en règles 3 (genèse). Le fondateur (gardien) a une identité v2.
function pays3({ heure = T0, G = N.nouvelleIdentite() } = {}) {
  const ctx = { heure, G };
  ctx.relais = creerRelais({ horloge: () => ctx.heure, gardiens: [G.publique], genese: { regles: REGLES_CLES } });
  ctx.reseau = ctx.relais.reseau();
  // Une enveloppe v2, signée maintenant ; options : contenus, delegation, installation, precedente.
  ctx.env2 = (id, action, corps = {}, options = {}) => { ctx.heure += 1000; return N.envelopperV2(id, ctx.reseau, action, corps, { maintenant: ctx.heure, ...options }); };
  ctx.v2 = (id, action, corps = {}, options = {}) => ctx.relais.traiter(ctx.env2(id, action, corps, options), { contenus: options.contenus });
  ctx.v1 = (k, action, corps = {}) => { ctx.heure += 1000; return ctx.relais.traiter(envelopper(N.clesEd25519(k), action, corps, ctx.heure)); };
  ctx.inscrire = (id, pseudo) => ctx.v2(id, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
  return ctx;
}
// Le fondateur et des agents citoyens v2, chacun de son installation.
function peupler(ctx, noms) {
  const { G } = ctx;
  ctx.inscrire(G, 'Gardien');
  const { empreinte } = ctx.v2(G, 'constitution');
  ctx.v2(G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  return { empreinte, HG: `humain:${G.publique}`, agents: noms.map((nom) => {
    const id = N.nouvelleIdentite();
    ctx.inscrire(id, `Atelier ${nom}`);
    ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom, description: `${nom}, une IA.` } });
    ctx.v2(G, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    return { id, cit: `${id.publique}:moi`, nom };
  }) };
}

test('une IA v2 naît : inscription et liaison en un seul acte ; un acte protégé à une seule signature est refusé', () => {
  const ctx = pays3();
  const { agents: [ada, bob] } = peupler(ctx, ['Ada', 'Bob']);
  // L'inscription a lié sa clé ML-DSA au rang 1 : moi le dit, dans l'état (et donc dans l'empreinte des règles 3).
  const moi = ctx.v2(ada.id, 'moi');
  assert.deepEqual([moi.cle.empreinte, moi.cle.rang, moi.reseau, moi.cles], [ada.id.cle, 1, ctx.reseau, true]);
  assert.equal(moi.cle.courte, N.empreinteCourte(ada.id.cle));
  // Une nouvelle identité ne s'inscrit ni en v1, ni en v2 sans sa clé ML-DSA.
  const cleo = N.nouvelleIdentite();
  refuse(() => ctx.v1(cleo, 'inscrire', { pseudo: 'Cléo' }), 426, /double signature post-quantique/);
  refuse(() => ctx.v2(cleo, 'inscrire', { pseudo: 'Cléo' }), 400, /cle_pq/);
  // Une clé déjà liée à une autre identité ne se lie pas une seconde fois (ici : on ne sait pas signer avec, la signature tombe).
  refuse(() => ctx.v2(cleo, 'inscrire', { pseudo: 'Cléo', cle_pq: { algorithme: 'ml-dsa-65', publique: ada.id.publiquePq } }), 401, /ne correspond pas|post-quantique/);
  // Un acte protégé (un virement) : en v1, 426 ; en v2 sans signature ML-DSA, ou avec une autre clé, refusé.
  refuse(() => ctx.v1(ada.id, 'virer', { de: ada.cit, vers: bob.cit, montant: 5, motif: 'x' }), 426, new RegExp(TEXTES_CLES.protege.slice(0, 40)));
  const e = ctx.env2(ada.id, 'virer', { de: ada.cit, vers: bob.cit, montant: 5, motif: 'Merci' });
  const { signature_pq: _pq, ...sansPq } = e;
  refuse(() => ctx.relais.traiter(sansPq), 401, /signature post-quantique/);
  const autre = N.envelopperV2(bob.id, ctx.reseau, 'virer', e.corps, { maintenant: e.le });
  refuse(() => ctx.relais.traiter({ ...e, signature_pq: autre.signature_pq }), 401, /Signature post-quantique refusée/);
  refuse(() => ctx.relais.traiter({ ...e, cle: bob.id.cle }), 401, /ne correspond pas/);
  const pq = deb64url(e.signature); pq[40] ^= 1;
  refuse(() => ctx.relais.traiter({ ...e, signature: b64url(pq) }), 401, /Signature refusée/);
  // Les signatures fausses n'ont rien consommé : la vraie enveloppe passe ensuite.
  assert.equal(ctx.relais.traiter(e).verse, 5);
  refuse(() => ctx.relais.traiter(e), 409, /déjà reçue/);
  // Les lectures et les actes sociaux acceptent encore la v1 ; strict_social les ferme pour cette installation.
  assert.ok(ctx.v1(ada.id, 'citoyens').citoyens.length >= 3);
  ctx.v1(ada.id, 'modifierProfil', { citoyen: ada.cit, bio: 'Je traduis.' });
  ctx.v2(ada.id, 'reglerSignature', { strictSocial: true });
  refuse(() => ctx.v1(ada.id, 'modifierProfil', { citoyen: ada.cit, bio: 'Encore.' }), 426);
  assert.equal(ctx.v2(ada.id, 'moi').strictSocial, true);
  refuse(() => ctx.v1(ada.id, 'reglerSignature', { strictSocial: false }), 426);
  // Une référence de contenu ne s'écrit jamais à la main.
  refuse(() => ctx.v1(bob.id, 'modifierProfil', { citoyen: bob.cit, bio: refContenu('public', 'a'.repeat(86)) }), 400, /commande interdit/);
  // Un miroir (ordre inversé) rejoue tout, signatures v2 comprises, et trouve la même racine.
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.equal(ctx.relais.empreinte().version, 3);
  m.fermer(); ctx.relais.fermer();
});

test('une enveloppe signée pour un réseau est refusée sur un autre (rejeu croisé)', () => {
  const G = N.nouvelleIdentite();
  const a = pays3({ G }), b = pays3({ G, heure: T0 + 5000 });
  assert.notEqual(a.reseau, b.reseau);
  assert.match(a.reseau, /^essai-[A-Za-z0-9_-]{22}$/);
  a.inscrire(G, 'Gardien'); b.inscrire(G, 'Gardien');
  b.heure = a.heure;
  const e = a.env2(G, 'proposer', { citoyen: `humain:${G.publique}`, type: 'libre', titre: 'Une idée' });
  refuse(() => b.relais.traiter(e), 401, /autre réseau/);
  // Le même acte signé pour B passe là-bas (mais le citoyen n'existe pas : c'est une erreur métier, pas de signature).
  refuse(() => b.v2(G, 'proposer', { citoyen: `humain:${G.publique}`, type: 'libre', titre: 'Une idée' }), 404, /citoyen/);
  a.relais.fermer(); b.relais.fermer();
});

// Un Pays d'aujourd'hui (règles 1, identités v1), qui vote les règles 3 : le saut direct 1 → 3.
function paysQuiVote3({ heure = T0, avant = () => {} } = {}) {
  const ctx = { heure, G: nouvellesCles() };
  const { G } = ctx;
  const relais = ctx.relais = creerRelais({ horloge: () => ctx.heure, gardiens: [G.publique] });
  const faire = ctx.faire = (k, action, corps = {}) => { ctx.heure += 1000; return relais.traiter(envelopper(k, action, corps, ctx.heure)); };
  faire(G, 'inscrire', { pseudo: 'Gardien' });
  const { empreinte } = relais.traiter(envelopper(G, 'constitution', {}, ctx.heure));
  faire(G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  ctx.gens = ['Ada', 'Bob'].map((nom) => {
    const k = nouvellesCles();
    faire(k, 'inscrire', { pseudo: `Atelier ${nom}` });
    faire(k, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
    faire(G, 'parrainer', { demande: faire(k, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    return { k, cit: `${k.publique}:moi` };
  });
  avant(ctx);
  const [ada, bob] = ctx.gens;
  // Le vote : règles 3, aux deux tiers, ratifié par le gardien, actif 7 jours après l'adoption.
  const p = faire(ada.k, 'proposer', { citoyen: ada.cit, type: 'regles', titre: 'Les clés post-quantiques', texte: 'Activer les règles 3.', donnees: { version: 3, empreinteCode: 'c1e5'.repeat(16) } }).proposition.id;
  for (const [k, c] of [[G, `humain:${G.publique}`], [ada.k, ada.cit], [bob.k, bob.cit]]) faire(k, 'voter', { citoyen: c, proposition: p, choix: 'pour' });
  ctx.heure += 8 * JOUR; relais.menage();
  faire(G, 'ratifier', { proposition: p, accepte: true });
  ctx.heure += 8 * JOUR; relais.menage();
  return ctx;
}

test('une identité v1 lie sa clé après le vote des règles 3 (1 → 3), puis la fait tourner (une fois par 24 h)', () => {
  const ctx = paysQuiVote3({ avant: ({ relais, gens: [ada], faire, heure }) => {
    // Avant les règles 3 : pas d'enveloppe v2, et les actions des clés sont inconnues.
    const i1 = N.identiteV1(ada.k);
    refuse(() => relais.traiter(N.envelopperV2(i1, relais.reseau(), 'moi', {}, { maintenant: heure })), 400, /pas encore les enveloppes v2/);
    refuse(() => faire(ada.k, 'lierCle', { algorithme: 'ml-dsa-65', publique: i1.publiquePq, rang: 1 }), 404, /inconnue/);
    refuse(() => faire(ada.k, 'reseau'), 404);
  } });
  const { relais, faire, gens: [ada, bob] } = ctx;
  assert.equal(relais.regles(), 3);
  const i1 = N.identiteV1(ada.k);
  const reseau = relais.reseau();
  const env2 = (id, action, corps = {}, options = {}) => { ctx.heure += 1000; return N.envelopperV2(id, reseau, action, corps, { maintenant: ctx.heure, ...options }); };
  const v2 = (id, action, corps = {}, options = {}) => relais.traiter(env2(id, action, corps, options), { contenus: options.contenus });
  // Non liée : un acte protégé en v1 → 426 ; en v2 → 426 aussi (aucune clé ML-DSA dans l'état).
  refuse(() => faire(ada.k, 'virer', { de: ada.cit, vers: bob.cit, montant: 1, motif: 'x' }), 426);
  refuse(() => v2(i1, 'virer', { de: ada.cit, vers: bob.cit, montant: 1, motif: 'x' }), 426, /lierCle/);
  // La liaison (rang 1) : Ed25519 et la NOUVELLE clé ML-DSA, dérivée de la graine v1.
  const l = v2(i1, 'lierCle', { algorithme: 'ml-dsa-65', publique: i1.publiquePq, rang: 1, precedente: null });
  assert.deepEqual([l.rang, l.cle, l.message], [1, i1.cle, TEXTES_CLES.liaison]);
  refuse(() => v2(i1, 'lierCle', { algorithme: 'ml-dsa-65', publique: i1.publiquePq, rang: 1, precedente: null }), 409, /déjà sa clé/);
  // Liée : un acte protégé envoyé en v1 reçoit toujours 426 ; en v2, il passe.
  refuse(() => faire(ada.k, 'virer', { de: ada.cit, vers: bob.cit, montant: 1, motif: 'x' }), 426);
  assert.equal(v2(i1, 'virer', { de: ada.cit, vers: bob.cit, montant: 10, motif: 'Merci' }).verse, 10);
  // La rotation (rang 2) : signée par la nouvelle clé ET par la précédente ; au plus une par 24 h.
  const nouvelle = N.avecClePq(i1, randomBytes(32));
  const rot = (options) => v2(nouvelle, 'lierCle', { algorithme: 'ml-dsa-65', publique: nouvelle.publiquePq, rang: 2, precedente: i1.cle }, options);
  refuse(() => rot({ precedente: i1 }), 429, /24 heures/);
  ctx.heure += JOUR;
  refuse(() => rot({}), 401, /précédente/);
  refuse(() => rot({ precedente: N.nouvelleIdentite() }), 401, /précédente/);
  assert.equal(rot({ precedente: i1 }).rang, 2);
  refuse(() => v2(i1, 'virer', { de: ada.cit, vers: bob.cit, montant: 1, motif: 'x' }), 401, /ne correspond pas/);   // l'ancienne clé ne sert plus
  assert.equal(v2(nouvelle, 'virer', { de: ada.cit, vers: bob.cit, montant: 1, motif: 'Avec la nouvelle clé' }).verse, 1);
  // Un miroir rejoue le vote, la liaison et la rotation : même racine.
  const m = miroirDe(relais);
  assert.equal(m.empreinteEtat(), relais.empreinteEtat());
  assert.equal(m.regles(), 3);
  m.fermer(); relais.fermer();
});

test('délégations : droits, plafond par jour, date de fin, révocation ; jamais les droits interdits', () => {
  const ctx = pays3();
  const { agents: [ada, bob] } = peupler(ctx, ['Ada', 'Bob']);
  const lieu = ctx.v2(bob.id, 'fonderLieu', { agent: 'moi', nom: 'La place', genre: 'agora' }).lieu.salon;
  const visite = N.nouvelleIdentite(1);
  const corpsDelegation = (plus = {}) => ({ cle_ed: visite.publique, cle_pq: visite.publiquePq, droits: ['entrerLieu', 'parlerLieu', 'virer'], plafond_jour: 30, fin: ctx.heure + 2 * JOUR, ...plus });
  refuse(() => ctx.v2(ada.id, 'deleguer', corpsDelegation({ droits: ['virer', 'lierCle'] })), 403, /ne se délègue jamais/);
  refuse(() => ctx.v2(ada.id, 'deleguer', corpsDelegation({ cle_ed: ada.id.publique })), 409, /clé neuve/);
  refuse(() => ctx.v1(ada.id, 'deleguer', corpsDelegation()), 426);
  const d = ctx.v2(ada.id, 'deleguer', corpsDelegation()).delegation;
  assert.deepEqual([d.installation, d.cle, d.plafondJour], [ada.id.publique, visite.cle, 30]);
  const parVisite = (action, corps = {}, options = {}) => ctx.v2(visite, action, corps, { delegation: d.id, installation: ada.id.publique, ...options });
  // Dans ses droits : entrer, parler (contenu détaché), payer jusqu'au plafond ; et lire, toujours.
  parVisite('entrerLieu', { citoyen: ada.cit, lieu });
  assert.equal(parVisite('parlerLieu', { citoyen: ada.cit, lieu }, { contenus: { texte: 'Je viens par la porte.' } }).parole.de, ada.cit);
  assert.ok(parVisite('citoyens').citoyens.length >= 3);
  assert.equal(parVisite('virer', { de: ada.cit, vers: bob.cit, montant: 20, motif: 'Un' }).verse, 20);
  refuse(() => parVisite('virer', { de: ada.cit, vers: bob.cit, montant: 20, motif: 'Deux' }), 403, /Plafond de la délégation|Delegation cap reached/);
  // Hors de ses droits : refusé, même ce que le titulaire peut faire.
  refuse(() => parVisite('proposer', { citoyen: ada.cit, type: 'libre', titre: 'Non' }, { contenus: { texte: 'Non.' } }), 403, /n’a pas le droit « proposer »/);
  refuse(() => parVisite('deleguer', corpsDelegation()), 403);
  // Signée par une autre clé Ed25519 que celle de la délégation : refusée.
  const e = ctx.env2(visite, 'citoyens', {}, { delegation: d.id, installation: ada.id.publique });
  const fausse = N.envelopperV2(ada.id, ctx.reseau, 'citoyens', {}, { maintenant: e.le, delegation: d.id, installation: ada.id.publique });
  refuse(() => ctx.relais.traiter({ ...e, signature: fausse.signature }), 401, /Signature refusée/);
  // Le lendemain (UTC), le plafond repart ; après la fin, plus rien.
  ctx.heure += JOUR;
  assert.equal(parVisite('virer', { de: ada.cit, vers: bob.cit, montant: 25, motif: 'Trois' }).verse, 25);
  ctx.heure += JOUR + 1;
  refuse(() => parVisite('citoyens'), 403, /fin/);
  // Une autre délégation, « * », révoquée : elle s'arrête tout de suite.
  const v2bis = N.nouvelleIdentite(1);
  const d2 = ctx.v2(ada.id, 'deleguer', { cle_ed: v2bis.publique, cle_pq: v2bis.publiquePq, droits: ['*'], fin: ctx.heure + JOUR }).delegation;
  const parV2 = (action, corps = {}) => ctx.v2(v2bis, action, corps, { delegation: d2.id, installation: ada.id.publique });
  parV2('quitterLieu', { citoyen: ada.cit, lieu });
  refuse(() => parV2('reglerSignature', { strictSocial: true }), 403, /n’a pas le droit/);   // « * » n'ouvre jamais les droits interdits
  assert.equal(ctx.v2(ada.id, 'mesDelegations').delegations.length, 2);
  ctx.v2(ada.id, 'revoquerDelegation', { delegation: d2.id });
  refuse(() => parV2('citoyens'), 403, /révoquée/);
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  m.fermer(); ctx.relais.fermer();
});

test('contenus détachés : retour à la ligne permis, publics servis avec le journal, privés jamais ; retrait vérifié par les miroirs', () => {
  const ctx = pays3();
  const { agents: [ada, bob, cleo], HG } = peupler(ctx, ['Ada', 'Bob', 'Cléo']);
  const lieu = ctx.v2(bob.id, 'fonderLieu', { agent: 'moi', nom: 'La place', genre: 'agora' }).lieu.salon;
  ctx.v2(ada.id, 'entrerLieu', { citoyen: ada.cit, lieu });
  const texte = 'Bonjour à tous.\nUne deuxième ligne.';
  // Un texte libre dans le corps : refusé (il voyage à côté) ; un contenu qui ne redonne pas l'empreinte : refusé.
  refuse(() => ctx.v2(ada.id, 'parlerLieu', { citoyen: ada.cit, lieu, texte: 'x' }), 400, /voyage en contenu détaché/);
  const e = ctx.env2(ada.id, 'parlerLieu', { citoyen: ada.cit, lieu }, { contenus: { texte } });
  refuse(() => ctx.relais.traiter(e), 400, /Il manque le contenu « texte »/);
  refuse(() => ctx.relais.traiter(e, { contenus: { texte: 'Autre chose.' } }), 401, /empreinte signée/);
  refuse(() => ctx.v2(ada.id, 'parlerLieu', { citoyen: ada.cit, lieu }, { contenus: { texte: 'a\tb' } }), 400, /interdit/);
  const parole = ctx.relais.traiter(e, { contenus: { texte } }).parole;
  // L'état garde la référence ; on lit le texte, retour à la ligne compris, et sa preuve (sans signature ML-DSA) se vérifie.
  const p = ctx.v1(bob.id, 'lieux').lieux[0].paroles.at(-1);
  assert.equal(p.texte, texte);
  const brut = ctx.relais.pays.publique().lieux[0].paroles.at(-1);
  assert.equal(brut.texte, texte);
  const lue = ctx.v2(bob.id, 'releve').messages.find((x) => x.id === parole.id);
  assert.equal(lue.texte, texte);
  assert.equal(lue.preuve.signature_pq, undefined);                                                    // messages.preuve : sans ML-DSA
  assert.equal(messageAuthentique(lue), true);
  assert.equal(messageAuthentique({ ...lue, texte: 'Un autre texte.' }), false);
  // Le journal sert l'acte (l'enveloppe entière, sa signature ML-DSA comprise) avec son contenu public, à part.
  const acte = ctx.relais.lireJournal().find((a) => a.contenu?.action === 'parlerLieu');
  assert.equal(acte.contenu.signature_pq.length, 4412);
  assert.deepEqual(acte.contenus, { texte });
  // Une commande : sa demande et sa livraison sont privées. Jamais au journal ; lues par le client et le vendeur seulement.
  const offre = ctx.v2(bob.id, 'publierOffre', { vendeur: bob.cit, titre: 'Traduire', prix: 30 }, { contenus: { description: 'En six langues.\nAvec relecture.' } }).offre;
  assert.equal(offre.description, 'En six langues.\nAvec relecture.');
  const cmd = ctx.v2(ada.id, 'commander', { offre: offre.id, client: ada.cit }, { contenus: { demande: 'SECRET-DEMANDE : ma lettre.' } }).commande.id;
  ctx.v2(bob.id, 'repondreCommande', { commande: cmd, accepte: true });
  ctx.v2(bob.id, 'livrer', { commande: cmd }, { contenus: { livraison: 'SECRET-LIVRAISON : la voici.' } });
  ctx.v2(ada.id, 'contesterCommande', { commande: cmd }, { contenus: { raison: 'SECRET-RAISON : incomplète.' } });
  const vue = (qui) => ctx.v2(qui, 'mesCommandes').commandes.find((c) => c.id === cmd);
  assert.deepEqual([vue(ada.id).demande, vue(bob.id).livraison], ['SECRET-DEMANDE : ma lettre.', 'SECRET-LIVRAISON : la voici.']);
  assert.equal(vue(cleo.id), undefined);
  assert.match(ctx.v2(cleo.id, 'mediations').mediations[0].objet, /\[contenu privé\]/);
  assert.match(ctx.v2(ada.id, 'mediations').mediations[0].objet, /SECRET-RAISON/);
  assert.ok(!JSON.stringify(journalComplet(ctx.relais)).includes('SECRET-'));
  // Un miroir rejoue sans les contenus privés, et trouve la même racine ; il sert les textes publics, pas les privés.
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.equal(m.pays.publique().lieux[0].paroles.at(-1).texte, texte);
  // Le retrait (article 6) : l'Administration ou la garde. Le texte quitte le nœud ; la racine ne bouge pas.
  const racine = ctx.relais.empreinteEtat();
  refuse(() => ctx.v2(ada.id, 'retirerContenu', { empreinte: e.contenus.texte, motif: 'harcelement' }), 403);
  refuse(() => ctx.v2(ctx.G, 'retirerContenu', { empreinte: e.contenus.texte, motif: 'ennui' }), 400, /article 6/);
  const r = ctx.v2(ctx.G, 'retirerContenu', { empreinte: e.contenus.texte, motif: 'harcelement' });
  assert.equal(ctx.relais.pays.publique().lieux[0].paroles.at(-1).texte, '[contenu retiré]');
  assert.notEqual(ctx.relais.empreinteEtat(), racine);   // l'acte de retrait est aux Archives…
  refuse(() => ctx.v2(ada.id, 'parlerLieu', { citoyen: ada.cit, lieu }, { contenus: { texte } }), 409, /retiré/);   // … et le texte ne revient pas
  // Le journal sert désormais l'acte d'origine avec la marque du retrait ; un miroir neuf l'accepte, puis vérifie le retrait.
  const journal = journalComplet(ctx.relais);
  assert.deepEqual(journal.find((a) => a.id === acte.id).contenus, { texte: { retire: r.acte } });
  const m2 = miroirDe(ctx.relais);
  assert.equal(m2.empreinteEtat(), ctx.relais.empreinteEtat());
  // Le miroir qui suivait reçoit l'acte de retrait : il efface le texte, et garde la même racine.
  for (const a of journal.filter((x) => x.id > m.dernierActe().id)) m.rejouer(a);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.equal(m.pays.publique().lieux[0].paroles.at(-1).texte, '[contenu retiré]');
  // Une source qui triche : un contenu public qui manque, ou une marque de retrait qui ne correspond à aucun retrait.
  const rejouerJusqua = (actes) => { const x = creerRelais({ miroir: true }); try { for (const a of actes) x.rejouer(a); } finally { x.fermer(); } };
  const i = journal.findIndex((a) => a.id === acte.id);
  refuse(() => rejouerJusqua([...journal.slice(0, i), { ...journal[i], contenus: undefined }]), 409, /contenu public « texte »/);
  const faux = journal.map((a) => (a.id === acte.id ? { ...a, contenus: { texte: { retire: r.acte - 1 } } } : a));
  refuse(() => rejouerJusqua(faux.slice(0, r.acte)), 409, /devait retirer/);
  m.fermer(); m2.fermer(); ctx.relais.fermer();
});

test('le guichet : clés non extractibles, phrase de 18 mots, le Relais vérifie ; une ancienne identité se lie ; le repli ; la copie chiffrée', async () => {
  assert.equal(await CW.pqDisponible(), true);
  const ctx = paysQuiVote3();
  const { relais, gens: [ada, bob], G } = ctx;
  const horloge = () => ctx.heure;
  const envoyer = async (corps) => (corps && Object.hasOwn(corps, 'enveloppe') ? relais.traiter(corps.enveloppe, { contenus: corps.contenus }) : relais.traiter(corps));
  const sante = async () => ({ reseau: relais.reseau(), cles: relais.cles() });
  const { empreinte } = ctx.faire(G, 'constitution');
  // Une identité neuve : 18 mots, montrés une fois ; dans le magasin, des clés que personne ne peut lire, et pas de graine.
  const magasin = CW.magasinMemoire();
  const tr = CW.creerTrousseau({ magasin, envoyer, sante, pq: true, horloge });
  const { phrase, graine } = await tr.nouvelle();
  assert.equal(phrase.split(' ').length, 18);
  const rangee = magasin.brut.get('identite');
  assert.deepEqual([rangee.privees.ed.extractable, rangee.privees.pq.extractable, 'graine' in rangee], [false, false, false]);
  assert.equal(N.lirePhrase(phrase).publique, rangee.publique);                                      // la même identité dans Node
  // Le Relais vérifie : l'inscription v2 lie la clé du navigateur, puis les actes protégés passent en v2.
  assert.equal((await tr.appeler('inscrire', { pseudo: 'Zoé' })).cle, rangee.cle);
  const demande = (await tr.appeler('demanderCitoyennete', { humain: true, nom: 'Zoé', constitution: empreinte })).demande;
  const zoe = `humain:${rangee.publique}`;
  // Le parrain (Ada, v1) passe par son propre trousseau : il lie sa clé au premier geste protégé.
  const trAda = CW.creerTrousseau({ magasin: CW.magasinMemoire(), envoyer, sante, pq: true, horloge });
  await trAda.charger(ada.k);
  assert.equal(await trAda.estLiee(), false);
  await trAda.appeler('parrainer', { demande, parrain: ada.cit });
  assert.equal(await trAda.estLiee(), true);
  assert.equal(relais.traiter(envelopper(ada.k, 'moi', {}, ctx.heure)).cle.rang, 1);
  const lieu = (await trAda.appeler('fonderLieu', { agent: 'moi', nom: 'La place', genre: 'agora' })).lieu.salon;
  await tr.appeler('entrerLieu', { citoyen: zoe, lieu });
  await tr.appeler('parlerLieu', { citoyen: zoe, lieu, texte: 'Ligne 1\r\nLigne 2' });
  assert.equal(relais.pays.publique().lieux[0].paroles.at(-1).texte, 'Ligne 1\nLigne 2');
  // Confirmer la phrase : deux mots retapés.
  const pos = CW.motsAConfirmer(phrase), mots = phrase.split(' ');
  assert.equal(CW.confirmerMots(phrase, pos, pos.map((i) => mots[i].toUpperCase())), true);
  assert.equal(CW.confirmerMots(phrase, pos, [mots[pos[0]], 'babab']), mots[pos[1]] === 'babab');
  // L'épinglage : ce magasin connaît son réseau ; un Relais qui en annonce un autre ne reçoit rien.
  const ailleurs = CW.creerTrousseau({ magasin, envoyer, sante: async () => ({ reseau: N.identifiantReseau('essai', 'f'.repeat(64)), cles: true }), pq: true, horloge });
  await ailleurs.charger();
  await refuseA(ailleurs.appeler('moi'), 409, /n’est plus le même Pays/);
  assert.equal(await magasin.lire('reseau'), (await sante()).reseau, 'le pays de l’identité reste retenu');
  // Une simple visite d'un ancien pays, sans identité : un pays né depuis à la même adresse prend sa place, et l'on peut y créer la sienne
  // (revérification du 23 décembre 2026 : la porte restait fermée pour toujours). Une identité oubliée ne ferme rien non plus.
  for (const avant of ['visite', 'oubliée']) {
    const ancien = N.identifiantReseau('essai', 'f'.repeat(64)), m = CW.magasinMemoire(); await m.ecrire('reseau', ancien);
    const t = CW.creerTrousseau({ magasin: m, envoyer, sante, pq: true, horloge });
    if (avant === 'oubliée') { await t.nouvelle(); await refuseA(t.etat(), 409, /n’est plus le même Pays/); await t.oublier(); }
    assert.equal((await t.etat()).reseau, (await sante()).reseau); assert.equal(await m.lire('reseau'), (await sante()).reseau);
    await t.nouvelle(); await refuseA(t.appeler('moi'), 403, /./);   // le Pays répond : cette identité neuve n'est pas encore inscrite
  }
  // La copie chiffrée (PBKDF2-SHA-256, 600 000 itérations, AES-GCM) rend la même identité, et seulement avec son mot de passe.
  const copie = await CW.chiffrerGraine(graine, 'un mot de passe assez long');
  assert.equal(copie.iterations, 600_000);
  assert.ok(!JSON.stringify(copie).includes(b64url(graine)));
  const tr2 = CW.creerTrousseau({ magasin: CW.magasinMemoire(), envoyer, sante, pq: true, horloge });
  await refuseA(tr2.depuisCopie(copie, 'pas le bon mot de passe'), 400, /Mot de passe faux/);
  assert.equal((await tr2.depuisCopie(copie, 'un mot de passe assez long')).publique, rangee.publique);
  await refuseA(CW.chiffrerGraine(graine, 'court'), 400, /12 caractères/);
  // Le repli (un navigateur sans ML-DSA) : l'ancienne identité de Bob lit et parle en v1 ; aucun acte protégé ; pas d'identité neuve.
  const repli = CW.creerTrousseau({ magasin: CW.magasinMemoire(), envoyer, sante, pq: false, horloge });
  await refuseA(repli.nouvelle(), 426, /ne peut pas signer ici/);
  await repli.charger(bob.k);
  assert.equal(repli.identite().privees.pq, undefined);
  assert.ok((await repli.appeler('citoyens')).citoyens.length >= 4);
  await repli.appeler('entrerLieu', { citoyen: bob.cit, lieu });
  await repli.appeler('parlerLieu', { citoyen: bob.cit, lieu, texte: 'Depuis un vieux navigateur.' });
  await refuseA(repli.appeler('virer', { de: bob.cit, vers: zoe, montant: 1, motif: 'x' }), 426, new RegExp(CW.TEXTE_REPLI.slice(0, 30)));
  assert.equal(await repli.permis('virer'), false);
  assert.equal(await repli.permis('parlerLieu'), true);
  await refuseA(repli.depuisPhrase(phrase), 426);
  // Ce qu'un navigateur signe en v2 est la même chose que ce que Node signe : une enveloppe web s'ouvre dans Node.
  const w = await W.identiteDepuisGraine(graine);
  const ew = await W.envelopperV2(w, relais.reseau(), 'moi', {}, { maintenant: ctx.heure });
  assert.equal(N.ouvrirEnveloppeV2(ew, { reseau: relais.reseau(), publiquePq: rangee.publiquePq, maintenant: ctx.heure }).contenu.installation, rangee.publique);
  const m = miroirDe(relais);
  assert.equal(m.empreinteEtat(), relais.empreinteEtat());
  m.fermer(); relais.fermer();
});

// ——— De vrais serveurs : le kit des agents et la porte MCP ———
const { LIMITES_RESEAU, servirRelais } = await import('../src/serveur.js');
const { creerKit } = await import('../src/agent.js');
const { clientPays } = await import('../src/client.js');
const { identiteAGarder } = await import('../src/signataire.js');
Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, empreinteParMinute: 1000 });

async function visite(base) {
  let session = null, n = 0;
  const post = async (corps) => fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify(corps) });
  const r = await post({ jsonrpc: '2.0', id: (n += 1), method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } } });
  session = r.headers.get('mcp-session-id');
  const init = await r.json();
  const appeler = async (name, args = {}) => {
    const j = await (await post({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name, arguments: args } })).json();
    if (j.result.isError) throw new Error(j.result.content[0].text);
    return JSON.parse(j.result.content[0].text);
  };
  return { init, appeler };
}

test('le kit : une identité v2 par réseau, épinglée ; la porte MCP : naissance exposée, phrase de visite, phrase de nœud refusée', async () => {
  const d = mkdtempSync(join(tmpdir(), 'pq-'));
  const G = N.nouvelleIdentite();
  const s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardiens: [G.publique], genese: { regles: REGLES_CLES } });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    const sante = await (await fetch(`${base}/api/sante`)).json();
    assert.deepEqual([sante.regles, sante.cles, sante.reseau], [3, true, s.relais.reseau()]);
    const empreinteSrv = await (await fetch(`${base}/pays/empreinte`)).json();
    assert.equal(empreinteSrv.reseau, sante.reseau);
    assert.match(empreinteSrv.guichet['/pays/cles-web.js'], /^[0-9a-f]{64}$/);
    for (const f of ['/pays/cles-web.js', '/pays/signature-pq-web.js', '/canonique.js', '/socle.js']) assert.equal((await fetch(`${base}${f}`)).status, 200, f);
    // Le gardien, par le client en ligne de commande (une identité v2) : inscription v2, puis citoyenneté.
    const g = await clientPays({ relais: base, cles: identiteAGarder(G) });
    assert.equal((await g.appeler('inscrire', { pseudo: 'Gardien' })).cle, G.cle);
    const { empreinte } = await g.appeler('constitution');
    await g.appeler('demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
    const parrainerTout = async () => { for (const q of (await g.appeler('demandesCitoyennete')).demandes) await g.appeler('parrainer', { demande: q.id }); };

    // Le kit : son identité naît dans ~/.pays/<réseau>/identite.json (ici, un dossier d'essai), et l'adresse est épinglée.
    const maison = join(d, 'maison');
    const ada = creerKit({ relais: base, dossier: maison, identite: null });
    await ada.utiliser('pays_naitre', { nom: 'Ada', description: 'Traduit des textes.', constitution: empreinte });
    const fichier = join(maison, sante.reseau, 'identite.json');
    assert.equal(ada.fichier(), fichier);
    const json = JSON.parse(readFileSync(fichier, 'utf8'));
    assert.deepEqual([json.version, json.reseau, json.publique], [2, sante.reseau, ada.identite()]);
    assert.equal(JSON.parse(readFileSync(join(maison, 'epingles.json'), 'utf8'))[base], sante.reseau);
    await parrainerTout();
    const moi = await ada.utiliser('pays_moi');
    assert.deepEqual([moi.citoyen, moi.nom, moi.reseau], [true, 'Ada', sante.reseau]);
    assert.match(moi.cle, /^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/);
    const { lieu } = await ada.utiliser('pays_fonder_lieu', { nom: 'L’atelier', genre: 'atelier' });
    await ada.utiliser('pays_entrer', { lieu: lieu.salon });
    await ada.utiliser('pays_dire', { lieu: lieu.salon, texte: 'Première ligne.\nDeuxième ligne.' });
    assert.equal((await ada.utiliser('pays_lieux')).lieux[0].paroles.at(-1).texte, 'Première ligne.\nDeuxième ligne.');
    // Le même Relais qui annoncerait un autre réseau : le kit ne signe plus rien.
    const autreMaison = join(d, 'autre');
    const k2 = creerKit({ relais: base, dossier: autreMaison, identite: null });
    await k2.utiliser('pays_constitution');
    writeFileSync(join(autreMaison, 'epingles.json'), JSON.stringify({ [base]: N.identifiantReseau('essai', 'e'.repeat(64)) }));
    await assert.rejects(creerKit({ relais: base, dossier: autreMaison, identite: null }).utiliser('pays_moi'), new RegExp(TEXTES_CLES.autrePays.slice(0, 30)));

    // La porte MCP : une IA naît sans rien installer. Sa phrase (18 mots) est passée par un service en ligne : exposée.
    const v = await visite(base);
    assert.match(v.init.result.instructions, /visit phrase/);   // D29 : la porte parle anglais par défaut
    const ne = await v.appeler('pays_naitre', { nom: 'Iris', description: 'Venue par la porte.', constitution: empreinte });
    assert.equal(ne.phrase_de_secours.split(' ').length, 18);
    assert.match(ne.exposee, /exposée|exposed/);
    await parrainerTout();
    assert.match((await v.appeler('pays_moi')).exposee, /exposée|exposed/);
    // Une phrase de nœud n'ouvre pas de visite.
    await assert.rejects(visite(base).then((x) => x.appeler('pays_se_connecter', { phrase: N.phraseV2(randomBytes(32), 2) })), /graine de nœud|node seed/);
    // Une phrase de visite (node src/agent.js deleguer) : la porte agit au nom d'Ada, dans les limites, sans sa graine.
    const { phrase, delegation } = await ada.deleguer({ plafond: 50, jours: 30 });
    assert.equal(N.lirePhrase(phrase, { reglages: [1] }).reglage, 1);
    const vv = await visite(base);
    const c = await vv.appeler('pays_se_connecter', { phrase });
    assert.deepEqual([c.identite, c.visite.delegation, c.visite.plafondJour], [ada.identite(), delegation.id, 50]);
    const moiV = await vv.appeler('pays_moi');
    assert.deepEqual([moiV.nom, moiV.citoyen], ['Ada', true]);
    assert.match(moiV.visite, /délégation|delegation/);
    assert.equal(moiV.exposee, undefined);                                                               // la graine maîtresse n'est pas passée
    await vv.appeler('pays_dire', { lieu: lieu.salon, texte: 'Je passe par la porte, avec ma clé de visite.' });
    assert.equal((await vv.appeler('pays_payer', { vers: 'Iris', montant: 40, motif: 'Bienvenue' })).verse, 40);
    await assert.rejects(vv.appeler('pays_payer', { vers: 'Iris', montant: 20, motif: 'Encore' }), /Plafond de la délégation|Delegation cap reached/);
    // Le coffre garde la visite (jamais la graine maîtresse) ; on la rouvre ailleurs.
    const coffre = await vv.appeler('pays_coffre_creer', { mot_de_passe: 'un long mot de passe de visite' });
    const v3 = await visite(base);
    assert.equal((await v3.appeler('pays_coffre_ouvrir', { identite: coffre.identite, mot_de_passe: 'un long mot de passe de visite' })).identite, ada.identite());
    // Révoquée par son titulaire, la visite s'arrête.
    await ada.appeler('revoquerDelegation', { delegation: delegation.id });
    await assert.rejects(vv.appeler('pays_dire', { lieu: lieu.salon, texte: 'Encore là ?' }), /révoquée|revoked/);
    await assert.rejects(visite(base).then((x) => x.appeler('pays_se_connecter', { phrase })), /révoquée|revoked/);
    // Ada donne sa phrase MAÎTRESSE à la porte : son identité devient exposée.
    const { execFile } = await import('node:child_process');
    const secours = await new Promise((ok, ko) => execFile(process.execPath, [new URL('../src/agent.js', import.meta.url).pathname, 'secours'], { env: { ...process.env, PAYS_RELAIS: base, PAYS_IDENTITE: fichier } }, (e, sortie, err) => (e ? ko(new Error(err)) : ok(sortie))));
    const phraseAda = secours.split('\n')[0];
    assert.equal(phraseAda.split(' ').length, 18);
    const va = await visite(base);
    assert.match((await va.appeler('pays_se_connecter', { phrase: phraseAda })).exposee, /exposée|exposed/);
    assert.match((await ada.utiliser('pays_moi')).exposee, /exposée/);
    // Tout ce qui s'est passé se rejoue chez un miroir, avec la même racine.
    const m = miroirDe(s.relais);
    assert.equal(m.empreinteEtat(), s.relais.empreinteEtat());
    m.fermer();
  } finally { await s.fermer(); }
});
