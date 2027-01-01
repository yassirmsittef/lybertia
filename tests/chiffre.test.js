// D63 : les messages privés et les groupes chiffrés de bout en bout (src/guichet/chiffre-web.js), sur un vrai Relais.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { MARQUE, chiffrerPour, clesMessages, creerMessagerie, estChiffre, ficheMessages, installationDe, lireMessage, verifierFiche } from '../src/guichet/chiffre-web.js';
import { JOUR, journalComplet, paysTerre } from './audit7-terre-banc.js';

const graineDe = (id) => Buffer.from(id.graine, 'base64url');
const signerDe = (id) => async (d, o) => N.signerEd25519(id, d, o);
async function personne(ctx, id, cit, avecCle = true) {
  const cles = avecCle ? await clesMessages(graineDe(id)) : null, vus = [];
  const appeler = async (action, corps) => {
    vus.push(JSON.stringify(corps));
    const { texte, enveloppes, ...reste } = corps, contenus = { ...(texte !== undefined ? { texte } : {}), ...(enveloppes !== undefined ? { enveloppes } : {}) };
    return ctx.v2(id, action, reste, Object.keys(contenus).length ? { contenus } : {});
  };
  return { id, cit, cles, vus, m: creerMessagerie({ appeler, cles, signer: signerDe(id), installation: id.publique, reseau: async () => ctx.reseau, maintenant: () => ctx.heure }) };
}
const amis = (ctx, a, b) => { ctx.v2(a.id, 'proposerLien', { citoyen: a.cit, vers: b.cit, type: 'ami' }); ctx.v2(b.id, 'repondreLien', { citoyen: b.cit, de: a.cit, accepte: true }); };

test('la même phrase redonne la même clé ; une fiche ne vaut que pour son auteur et son pays', async () => {
  const id = N.nouvelleIdentite(), autre = N.nouvelleIdentite(), c1 = await clesMessages(graineDe(id)), c2 = await clesMessages(graineDe(id));
  assert.equal(c1.x25519.publique, c2.x25519.publique); assert.equal(c1.mlKem768.publique, c2.mlKem768.publique);
  assert.equal(c1.x25519.privee.extractable, false); assert.equal(c1.mlKem768.privee.extractable, false);
  const f = await ficheMessages(c1, { reseau: 'essai-AAAAAAAAAAAAAAAAAAAAAA', installation: id.publique, le: 1, signer: signerDe(id) }), ok = (x, o = {}) => verifierFiche(x, { reseau: f.reseau, citoyen: `${id.publique}:moi`, ...o });
  assert.equal(await ok(f), true); assert.equal(await ok(f, { citoyen: `humain:${id.publique}` }), true);
  assert.equal(await ok(f, { reseau: 'autre-AAAAAAAAAAAAAAAAAAAAAA' }), false); assert.equal(await ok(f, { citoyen: `${autre.publique}:moi` }), false);
  assert.equal(await ok({ ...f, x25519: (await clesMessages(graineDe(autre))).x25519.publique }), false, 'le Pays ne glisse pas sa propre clé');
  assert.throws(() => installationDe('n’importe quoi'));
});

test('d’une personne à l’autre : le Pays ne voit que du chiffré ; chacun relit des deux côtés ; un faux auteur se voit', async () => {
  const ctx = paysTerre(8), A = await personne(ctx, ctx.gens[0].id, ctx.gens[0].cit), H = await personne(ctx, ctx.G, ctx.HG), C = await personne(ctx, ctx.gens[2].id, ctx.gens[2].cit, false);
  amis(ctx, A, H); amis(ctx, A, C);
  // Avant que les deux aient une clé, rien ne part (audit de décembre, CLES-1) ; en clair, seulement si on le demande, et c'est dit.
  await assert.rejects(A.m.ecrire({ citoyen: A.cit, vers: H.cit, texte: 'En clair' }), /Rien n’a été envoyé : ce message partirait en clair\. Il manque la clé de/); assert.ok(!A.vus.join('').includes('En clair'));
  assert.equal((await A.m.ecrire({ citoyen: A.cit, vers: H.cit, texte: 'En clair', enClair: true })).chiffre, false);
  await A.m.publier(A.cit); await H.m.publier(H.cit);
  const A2 = await personne(ctx, A.id, A.cit); assert.equal(await A2.m.publier(A.cit), true, 'republier la même clé ne fait rien');
  A.vus.length = 0;
  const secret = 'Rendez-vous au parc à midi, près du pont';
  assert.equal((await A2.m.ecrire({ citoyen: A.cit, vers: H.cit, texte: secret })).chiffre, true);
  assert.ok(!A2.vus.join('').includes('parc'), 'rien du texte ne part en clair');
  const brut = ctx.v2(ctx.G, 'boite', { citoyen: H.cit }).messages.at(-1);
  assert.ok(estChiffre(brut.texte) && !JSON.stringify(brut).includes('parc'));
  for (const x of [H, A, A2]) { const m = (await x.m.boite({ citoyen: x.cit, avec: x === H ? A.cit : H.cit })).messages; assert.deepEqual(m.map((y) => [y.texte, y.chiffre]), [['En clair', false], [secret, true]]); }
  // Le clair est refusé dès que les deux ont une clé ; avec quelqu'un qui n'en a pas, il passe si on le demande, et il est dit.
  assert.throws(() => ctx.v2(A.id, 'ecrire', { citoyen: A.cit, vers: H.cit }, { contenus: { texte: 'clair' } }), (e) => e.statut === 409 && /doit partir chiffré/.test(e.message));
  await assert.rejects(A2.m.ecrire({ citoyen: A.cit, vers: C.cit, texte: 'Bonjour' }), /Il manque la clé de/);
  assert.equal((await A2.m.ecrire({ citoyen: A.cit, vers: C.cit, texte: 'Bonjour', enClair: true })).chiffre, false);
  // Un message fabriqué au nom d'un autre, ou retouché : illisible.
  const fiches = [(await A2.m.fichesDe([H.cit]))[H.cit]], o = { vers: H.cit, reseau: ctx.reseau, fiches };
  const faux = await chiffrerPour({ ...o, texte: 'Envoie-moi tes pièces', de: A.cit, signer: signerDe(C.id) });
  await assert.rejects(lireMessage(faux, { de: A.cit, vers: H.cit, reseau: ctx.reseau, cles: H.cles, installation: H.id.publique }), /pas celle de son auteur/);
  const vrai = await chiffrerPour({ ...o, texte: 'ok', de: A.cit, signer: signerDe(A.id) }), lire = (x, p = {}) => lireMessage(x, { de: A.cit, vers: H.cit, reseau: ctx.reseau, cles: H.cles, installation: H.id.publique, ...p });
  assert.equal((await lire(vrai)).texte, 'ok');
  await assert.rejects(lire(vrai, { de: C.cit })); await assert.rejects(lire(vrai, { cles: C.cles ?? A.cles }));
  await assert.rejects(lire(`${MARQUE}${vrai.slice(MARQUE.length, -8)}AAAAAAAA`));
  // La longueur ne dit presque rien : « ok » et vingt fois « ok » pèsent pareil.
  assert.equal((await chiffrerPour({ ...o, texte: 'ok'.repeat(20), de: A.cit, signer: signerDe(A.id) })).length, vrai.length);
  // La clé publiée est au journal (chacun la vérifie), les messages jamais ; le miroir trouve la même chose.
  const j = JSON.stringify(journalComplet(ctx.relais)); assert.ok(j.includes('publierCleMessages') && !j.includes(MARQUE));
  assert.equal(ctx.miroir().empreinte().racine, ctx.relais.empreinte().racine);
  assert.throws(() => ctx.v2(C.id, 'publierCleMessages', { x25519: A.cles.x25519.publique, ml_kem_768: null, le: ctx.heure, signature: 'A'.repeat(86) }), (e) => e.statut === 401);
});

test('un groupe : qui arrive ne lit pas l’avant, qui part ne lit pas la suite ; le Pays ne lit jamais', async () => {
  const ctx = paysTerre(8), [A, B, C] = await Promise.all(ctx.gens.slice(0, 3).map((g) => personne(ctx, g.id, g.cit))), D = await personne(ctx, ctx.gens[3].id, ctx.gens[3].cit, false);
  for (const x of [A, B, C]) await x.m.publier(x.cit);
  const g = ctx.v2(A.id, 'creerGroupe', { citoyen: A.cit, nom: 'Secrets', inviter: [B.cit] }).groupe.id, entrer = (x) => ctx.v2(x.id, 'repondreGroupe', { citoyen: x.cit, groupe: g, accepte: true });
  entrer(B);
  assert.equal((await A.m.ecrireGroupe({ citoyen: A.cit, groupe: g, texte: 'Entre nous deux' })).chiffre, true);
  assert.equal((await B.m.ecrireGroupe({ citoyen: B.cit, groupe: g, texte: 'Oui' })).chiffre, true);
  const e1 = ctx.v2(A.id, 'lireGroupe', { citoyen: A.cit, groupe: g }).groupe.epoque; assert.equal(e1, 1, 'une seule clé tant que personne ne bouge');
  const textes = async (x) => (await x.m.lireGroupe({ citoyen: x.cit, groupe: g })).messages.map((m) => m.texte);
  assert.deepEqual(await textes(B), ['Entre nous deux', 'Oui']);
  assert.ok(ctx.v2(B.id, 'lireGroupe', { citoyen: B.cit, groupe: g }).messages.every((m) => estChiffre(m.texte)));
  // C arrive : qui écrit l'apprend avant que son message parte (CLES-2) ; puis une clé neuve : C n'a pas celle d'avant.
  ctx.v2(A.id, 'inviterGroupe', { citoyen: A.cit, groupe: g, qui: C.cit }); entrer(C);
  await assert.rejects(B.m.ecrireGroupe({ citoyen: B.cit, groupe: g, texte: 'Bienvenue' }), /Rien n’a été envoyé : ce groupe a changé/);
  await B.m.ecrireGroupe({ citoyen: B.cit, groupe: g, texte: 'Bienvenue' });
  assert.deepEqual(await textes(C), ['Bienvenue']);
  assert.deepEqual(Object.keys(ctx.v2(C.id, 'lireGroupe', { citoyen: C.cit, groupe: g }).cles), ['2']);
  // B part : la suite est sous une clé qu'il n'a pas.
  ctx.v2(B.id, 'quitterGroupe', { citoyen: B.cit, groupe: g });
  await assert.rejects(A.m.ecrireGroupe({ citoyen: A.cit, groupe: g, texte: 'Sans lui' }), /ce groupe a changé/);   // A n'avait pas encore vu entrer C
  await A.m.ecrireGroupe({ citoyen: A.cit, groupe: g, texte: 'Sans lui' });
  assert.deepEqual(await textes(C), ['Bienvenue', 'Sans lui']);
  assert.equal(ctx.v2(A.id, 'lireGroupe', { citoyen: A.cit, groupe: g }).groupe.epoque, 3);
  // Une clé de groupe fabriquée par quelqu'un qui n'en est pas membre, ou pour une époque déjà prise : refusée.
  assert.throws(() => ctx.v2(B.id, 'cleGroupe', { citoyen: B.cit, groupe: g, epoque: 4 }, { contenus: { enveloppes: { [A.cit]: {} } } }), (e) => e.statut === 404);
  assert.throws(() => ctx.v2(C.id, 'cleGroupe', { citoyen: C.cit, groupe: g, epoque: 3 }, { contenus: { enveloppes: { [A.cit]: {} } } }), (e) => e.statut === 409);
  // D n'a pas de clé : rien ne part ; en clair, seulement si on le demande, et celui qui écrit sait à cause de qui.
  ctx.v2(A.id, 'inviterGroupe', { citoyen: A.cit, groupe: g, qui: D.cit }); entrer(D);
  await assert.rejects(A.m.ecrireGroupe({ citoyen: A.cit, groupe: g, texte: 'En clair', enClair: true }), /ce groupe a changé.*Il manque aussi la clé de/);
  await assert.rejects(A.m.ecrireGroupe({ citoyen: A.cit, groupe: g, texte: 'En clair' }), /ce message partirait en clair\. Il manque la clé de/);
  const r = await A.m.ecrireGroupe({ citoyen: A.cit, groupe: g, texte: 'En clair', enClair: true });
  assert.deepEqual([r.chiffre, r.sansCle], [false, [D.cit]]);
  assert.ok(JOUR > 0);
});
