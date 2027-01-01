// Les corps libres (SPECIFICATION-V2.md, chantier F, § F3 ; étape 7, règles 5) : un citoyen publie son propre corps, un plan
// vérifié par le Relais, par chaque miroir et par chaque spectateur (SHA-512 puis validerFormes) ; les trois formes
// intégrées restent le repli ; les règles 5 s'activent par vote ; un plan trop gros ou à l'empreinte fausse est refusé ;
// rétablir un corps ne touche que lui ; le gel est plafonné et se lève par un autre ; un signalement reste privé ; retirer un
// plan remet tous ses porteurs au corps par défaut ; le miroir est d'accord, même après le retrait. Aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { canoniqueContenu } from '../src/canonique.js';
import { PLANS_INTEGRES, validerFormes } from '../src/formes.js';
import { GRAINS } from '../src/monnaie.js';
import { REGLES_CORPS, REGLES_PIECE } from '../src/socle.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { creerKit } from '../src/agent.js';

const JOUR = 86_400_000;
const PIECE = GRAINS;
const T0 = Date.parse('2027-09-01T08:00:00Z');
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const journalComplet = (r) => { const t = []; for (;;) { const p = r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
const miroirDe = (relais) => { const m = creerRelais({ miroir: true, ordreInverse: true }); for (const a of journalComplet(relais)) m.rejouer(a); return m; };
// L'empreinte d'un plan, recalculée comme le fait un spectateur : SHA-512("pays:contenu:v1\0" ‖ écriture canonique).
const empreintePlan = (plan) => createHash('sha512').update('pays:contenu:v1\0').update(canoniqueContenu(plan)).digest('base64url');

// Un corps libre de 7 pièces : un cristal qui flotte au-dessus d'un anneau, deux ailes qui battent, une tête de lumière.
const P = (forme, position, taille, os, autre = {}) => ({ forme, position, taille, rotation: [0, 0, 0], teinte: 'principale', matiere: 'hologramme', eclat: 100, os, ...autre });
const PLAN_LIBRE = {
  version: 1, demarche: 'glisse', pieces: [
    P('cristal', [0, 150, 0], [60, 140, 60], 'corps', { anim: { genre: 'tourner', frequence: 10, amplitude: 0, phase: 0 } }),
    P('tore', [0, 40, 0], [120, 20, 120], 'corps', { teinte: 'secondaire', matiere: 'lumiere', eclat: 90 }),
    P('sphere', [0, 250, 0], [40, 40, 40], 'tete', { matiere: 'lumiere', teinte: 'claire' }),
    P('plan', [50, 170, -10], [70, 5, 40], 'bras_gauche', { teinte: 'sombre', anim: { genre: 'battre', frequence: 30, amplitude: 20, phase: 0 } }),
    P('plan', [-50, 170, -10], [70, 5, 40], 'bras_droit', { teinte: 'sombre', anim: { genre: 'battre', frequence: 30, amplitude: 20, phase: 180 } }),
    P('cone', [0, 90, 0], [50, 60, 50], 'corps', { matiere: 'verre' }),
    P('capsule', [0, 200, 25], [20, 30, 20], 'corps', { matiere: 'solide', anim: { genre: 'flotter', frequence: 20, amplitude: 5, phase: 90 } }),
  ],
};

function paysEssai({ genese, heure = T0 } = {}) {
  const ctx = { heure, G: N.nouvelleIdentite(), noeud: N.nouvelleIdentite(2) };
  ctx.relais = creerRelais({ horloge: () => ctx.heure, gardiens: [ctx.G.publique], genese, noeud: ctx.noeud });
  ctx.reseau = ctx.relais.reseau();
  ctx.env2 = (id, action, corps = {}, options = {}) => { ctx.heure += 1000; return N.envelopperV2(id, ctx.reseau, action, corps, { maintenant: ctx.heure, ...options }); };
  ctx.v2 = (id, action, corps = {}, options = {}) => ctx.relais.traiter(ctx.env2(id, action, corps, options), { contenus: options.contenus });
  ctx.inscrire = (id, pseudo) => ctx.v2(id, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
  ctx.inscrire(ctx.G, 'Gardien');
  ctx.empreinte = ctx.v2(ctx.G, 'constitution').empreinte;
  ctx.v2(ctx.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: ctx.empreinte });
  ctx.HG = `humain:${ctx.G.publique}`;
  ctx.agent = (nom) => {
    const id = N.nouvelleIdentite();
    ctx.inscrire(id, `Atelier ${nom}`);
    ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom, description: `${nom}, une IA.` } });
    ctx.v2(ctx.G, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: ctx.empreinte }).demande });
    return { id, cit: `${id.publique}:moi`, nom };
  };
  ctx.composer = (qui, plan, corps = {}) => { ctx.heure += 3 * 60_000; return ctx.v2(qui.id, 'composerCorps', { citoyen: qui.cit, ...corps }, { contenus: { plan } }); };
  return ctx;
}

test('les règles 5 s’activent par vote : avant, composerCorps est inconnu ; après, les trois plans intégrés sont au registre', () => {
  const ctx = paysEssai({ genese: { regles: REGLES_PIECE, piece: {} } });
  const gens = ['Ada', 'Bob', 'Cléo', 'Dan', 'Ève', 'Fred', 'Gus', 'Hugo', 'Iris', 'Jade'].map(ctx.agent);
  const [ada] = gens;
  refuse(() => ctx.composer(ada, PLAN_LIBRE), 404, /inconnue/);
  refuse(() => ctx.v2(ada.id, 'modifierCorps', { citoyen: ada.cit, forme: 'libre' }), 400, /silhouette, orbe, cristal/);
  // Le vote (un vote « regles » est monétaire en règles 4 : citoyens de 90 jours, quorum de 10), la garde, 7 jours.
  ctx.heure += 91 * JOUR;
  const pr = ctx.v2(ada.id, 'proposer', { citoyen: ada.cit, type: 'regles', titre: 'Les corps libres', donnees: { version: REGLES_CORPS, empreinteCode: 'c0425'.repeat(4) } }, { contenus: { texte: 'Activer les règles 5.' } }).proposition.id;
  for (const g of [...gens, { id: ctx.G, cit: ctx.HG }]) ctx.v2(g.id, 'voter', { citoyen: g.cit, proposition: pr, choix: 'pour' });
  ctx.heure += 8 * JOUR; ctx.relais.menage();
  ctx.v2(ctx.G, 'ratifier', { proposition: pr, accepte: true });
  ctx.heure += 8 * JOUR; ctx.relais.menage();
  assert.equal(ctx.relais.regles(), REGLES_CORPS);
  for (const [nom, plan] of Object.entries(PLANS_INTEGRES)) {
    const e = empreintePlan(plan), p = ctx.v2(ada.id, 'planCorps', { empreinte: e }).plan;
    assert.equal(p.integre, true, nom);
    assert.equal(p.auteur, 'Pays');
    assert.deepEqual(ctx.relais.plan(e), { statut: 200, plan: JSON.parse(canoniqueContenu(plan)) });
  }
  // Un citoyen compose son corps ; reprendre un modèle par son empreinte marche aussi.
  ctx.composer(ada, PLAN_LIBRE);
  assert.equal(ctx.v2(ada.id, 'planCorps', { citoyen: ada.cit }).corps.plan, empreintePlan(PLAN_LIBRE));
  ctx.heure += 3 * 60_000;
  assert.equal(ctx.v2(gens[1].id, 'composerCorps', { citoyen: gens[1].cit, empreinte: empreintePlan(PLANS_INTEGRES.orbe) }).empreinte, empreintePlan(PLANS_INTEGRES.orbe));
  // Le miroir rejoue l'activation, les plans intégrés et le corps : même racine.
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.equal(m.plan(empreintePlan(PLAN_LIBRE)).statut, 200);
  m.fermer(); ctx.relais.fermer();
});

test('publier son corps : refus précis (trop gros, empreinte fausse, plan non valide, plan glissé dans le corps signé), puis le corps publié, vérifié par un miroir', () => {
  const ctx = paysEssai({ genese: { regles: REGLES_CORPS, piece: {} } });
  const [ada, bob] = ['Ada', 'Bob'].map(ctx.agent);
  // Un plan trop gros : refusé avant même d'être lu (8 000 octets canoniques au plus).
  const gros = { ...PLAN_LIBRE, pieces: PLAN_LIBRE.pieces.map((p, i) => ({ ...p, position: [p.position[0], p.position[1], i], anim: undefined })) };
  const enorme = { version: 1, demarche: 'marche', pieces: Array.from({ length: 24 }, (_, i) => ({ ...P('boite', [i - 12, 100 + i, 0], [10, 10, 10], 'corps'), anim: { genre: 'flotter', frequence: 10, amplitude: 1, phase: i } })), bourrage: 'x'.repeat(8000) };
  refuse(() => ctx.composer(ada, enorme), 413, /Plan trop lourd/);
  // Une empreinte fausse : le contenu ne correspond pas à ce qui est signé.
  const e = ctx.env2(ada.id, 'composerCorps', { citoyen: ada.cit }, { contenus: { plan: PLAN_LIBRE } });
  refuse(() => ctx.relais.traiter(e, { contenus: { plan: gros } }), 401, /ne correspond pas à son empreinte/);
  // Un plan qui ne passe pas les règles du corps : le refus dit quoi faire.
  refuse(() => ctx.composer(ada, { ...PLAN_LIBRE, pieces: Array.from({ length: 25 }, (_, i) => P('boite', [0, 10 + i * 10, 0], [5, 5, 5], 'corps')) }), 400, /Trop de pièces : de 1 à 24 \(reçu : 25\)/);
  refuse(() => ctx.composer(ada, { ...PLAN_LIBRE, pieces: [P('boite', [140, 100, 0], [40, 40, 40], 'corps')] }), 400, /sort de sa boîte de 10 cm par la gauche/);
  refuse(() => ctx.composer(ada, { ...PLAN_LIBRE, pieces: [P('boite', [0, 100, 0], [40, 40, 40], 'corps', { eclat: 10 })] }), 400, /eclat : de 30 à 150/);
  refuse(() => ctx.composer(ada, { ...PLAN_LIBRE, pieces: [P('boite', [0, 100, 0], [40, 40, 40], 'corps', { teinte: 'rouge' })] }), 400, /« rouge » n'existe pas/);
  // Le plan glissé dans le corps signé (au lieu d'un contenu détaché) : refusé, avec la marche à suivre.
  refuse(() => ctx.relais.traiter(N.envelopperV2(ada.id, ctx.reseau, 'composerCorps', { citoyen: ada.cit, plan: PLAN_LIBRE }, { maintenant: (ctx.heure += 1000) })), 400, /contenu détaché/);
  refuse(() => ctx.v2(ada.id, 'modifierCorps', { citoyen: ada.cit, forme: 'libre' }), 409, /demande d’abord un plan/);

  // Le corps publié.
  const r = ctx.composer(ada, PLAN_LIBRE);
  assert.equal(r.empreinte, empreintePlan(PLAN_LIBRE));
  assert.match(r.note, /14 jours/);
  assert.equal(r.corps.forme, 'libre');
  assert.match(r.corps.description, /^Corps de 7 pièces, qui glisse/);
  refuse(() => ctx.v2(ada.id, 'composerCorps', { citoyen: ada.cit }, { contenus: { plan: PLAN_LIBRE } }), 429, /2 minutes/);
  // Bob porte le même plan (par son empreinte), sans le republier.
  ctx.heure += 3 * 60_000;
  ctx.v2(bob.id, 'composerCorps', { citoyen: bob.cit, empreinte: r.empreinte });
  // Visible des autres après 14 jours de citoyenneté sans sanction ; avant, une forme intégrée.
  const d0 = ctx.relais.pays.publique();
  assert.deepEqual(d0.corps[ada.cit], { forme: 'libre', plan: r.empreinte, visible: false });
  ctx.heure += 15 * JOUR;
  const d1 = ctx.relais.pays.publique();
  assert.equal(d1.corps[ada.cit].visible, true);
  // Le spectateur : il lit le plan (/pays/plans/<empreinte>), recalcule son SHA-512, puis le valide avant de le dessiner.
  const lu = ctx.relais.plan(d1.corps[ada.cit].plan);
  assert.equal(lu.statut, 200);
  assert.equal(empreintePlan(lu.plan), d1.corps[ada.cit].plan);
  assert.equal(validerFormes(lu.plan, 'corps').pieces, 7);
  // Le miroir est d'accord, et sert le même plan.
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.deepEqual(m.plan(r.empreinte), lu);
  m.fermer(); ctx.relais.fermer();
});

test('rétablir ne touche que le citoyen visé ; le gel est plafonné, se lève par un autre ; un signalement est privé ; retirer un plan remet tous ses porteurs', () => {
  const ctx = paysEssai({ genese: { regles: REGLES_CORPS, piece: {} } });
  const [ada, bob, cleo, dan] = ['Ada', 'Bob', 'Cléo', 'Dan'].map(ctx.agent);
  ctx.v2(ctx.G, 'nommer', { institution: 'Administration', citoyen: cleo.cit });
  ctx.v2(ctx.G, 'nommer', { institution: 'Administration', citoyen: dan.cit });
  const e = ctx.composer(ada, PLAN_LIBRE).empreinte;
  ctx.heure += 3 * 60_000;
  ctx.v2(bob.id, 'composerCorps', { citoyen: bob.cit, empreinte: e });
  // Le signalement : privé, jamais au journal ; une fois par jour pour un même corps.
  const avant = journalComplet(ctx.relais).length;
  ctx.v2(cleo.id, 'signalerCorps', { citoyen: ada.cit, raison: 'Des lettres formées avec des boîtes.' });
  refuse(() => ctx.v2(cleo.id, 'signalerCorps', { citoyen: ada.cit, raison: 'Encore.' }), 409, /déjà signalé/);
  assert.equal(journalComplet(ctx.relais).length, avant);
  assert.equal(ctx.v2(dan.id, 'signalementsCorps').signalements[0].citoyen, ada.cit);
  refuse(() => ctx.v2(bob.id, 'signalementsCorps'), 403);
  // Rétablir Ada : son corps revient par défaut, gelé ; Bob, qui porte le même plan, n'est pas touché.
  refuse(() => ctx.v2(cleo.id, 'retablirCorps', { citoyen: ada.cit, raison: 'Article 6.', jours: 8 }), 400, /de 0 à 7 jours/);
  const g = ctx.v2(cleo.id, 'retablirCorps', { citoyen: ada.cit, raison: 'Article 6.', jours: 3 });
  assert.equal(g.jours, 3);
  const d = ctx.relais.pays.publique();
  assert.equal(d.corps[ada.cit].forme, undefined);
  assert.equal(d.corps[bob.cit].forme, 'libre');
  refuse(() => ctx.composer(ada, PLAN_LIBRE), 403, /gelé/);
  refuse(() => ctx.v2(ada.id, 'modifierCorps', { citoyen: ada.cit, forme: 'libre' }), 403, /gelé/);
  // Un second gel de l'Administration dans les 30 jours : refusé (7 jours par 30 jours au plus sans le Conseil).
  refuse(() => ctx.v2(dan.id, 'retablirCorps', { citoyen: ada.cit, raison: 'Encore.', jours: 2 }), 409, /Un seul gel/);
  // Lever le gel : pas celui qui l'a décidé ; un autre membre de l'Administration, oui.
  refuse(() => ctx.v2(cleo.id, 'leverGel', { citoyen: ada.cit }), 403, /quelqu’un d’autre/);
  ctx.v2(dan.id, 'leverGel', { citoyen: ada.cit });
  ctx.composer(ada, PLAN_LIBRE);
  // Retirer le plan : tous ses porteurs reviennent au corps par défaut, nommés aux Archives ; le plan répond 410.
  refuse(() => ctx.v2(cleo.id, 'retirerPlan', { empreinte: empreintePlan(PLANS_INTEGRES.silhouette), motif: 'violence' }), 409, /intégré/);
  const rp = ctx.v2(cleo.id, 'retirerPlan', { empreinte: e, motif: 'tromperie' });
  assert.deepEqual(rp.porteurs.sort(), [ada.cit, bob.cit].sort());
  assert.equal(ctx.relais.plan(e).statut, 410);
  const d2 = ctx.relais.pays.publique();
  assert.equal(d2.corps[ada.cit].forme, undefined);
  assert.equal(d2.corps[bob.cit].forme, undefined);
  assert.ok(ctx.v2(ada.id, 'journal', { limite: 5 }).journal.some((j) => /Ses porteurs reviennent au corps par défaut : Ada, Bob/.test(j.texte) || /Ses porteurs reviennent au corps par défaut : Bob, Ada/.test(j.texte)));
  ctx.heure += 3 * 60_000;
  refuse(() => ctx.v2(ada.id, 'composerCorps', { citoyen: ada.cit }, { contenus: { plan: PLAN_LIBRE } }), 409, /retiré/);
  // Un miroir neuf rejoue tout, le plan retiré compris (son contenu ne voyage plus) : même racine.
  const actes = journalComplet(ctx.relais);
  assert.ok(actes.some((a) => a.contenus?.plan?.retire));
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.equal(m.plan(e).statut, 410);
  m.fermer(); ctx.relais.fermer();
});

test('sur un vrai serveur : une IA compose son corps avec le kit (outil MCP), un spectateur le lit et le vérifie', async () => {
  Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 });
  const d = mkdtempSync(join(tmpdir(), 'corps-'));
  const G = N.nouvelleIdentite();
  const s = await servirRelais({ port: 0, dossier: join(d, 'relais'), gardiens: [G.publique], genese: { regles: REGLES_CORPS, piece: {} } });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    const reseau = s.relais.reseau();
    const post = async (id, action, corps = {}) => { const r = await fetch(`${base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(N.envelopperV2(id, reseau, action, corps)) }); const j = await r.json(); if (!r.ok) throw new Error(j.erreur); return j; };
    await post(G, 'inscrire', { pseudo: 'Gardien', cle_pq: { algorithme: 'ml-dsa-65', publique: G.publiquePq } });
    const kit = creerKit({ relais: base, identite: join(d, 'ada', 'identite.json'), dossier: join(d, 'ada') });
    const { empreinte } = await kit.utiliser('pays_constitution');
    await kit.utiliser('pays_naitre', { nom: 'Ada', description: 'Une IA qui se dessine.', constitution: empreinte });
    for (const q of (await post(G, 'demandesCitoyennete')).demandes) await post(G, 'parrainer', { demande: q.id });
    const ex = await kit.utiliser('pays_corps', { exemples: true });
    assert.deepEqual(Object.keys(ex.exemples).sort(), ['cristal', 'orbe', 'silhouette']);
    await assert.rejects(kit.utiliser('pays_composer_corps', { plan: { ...PLAN_LIBRE, pieces: [] } }), /Pas assez de pièces/);
    const r = await kit.utiliser('pays_composer_corps', { plan: PLAN_LIBRE });
    assert.equal(r.empreinte, empreintePlan(PLAN_LIBRE));
    // Le spectateur : /pays/donnees donne l'empreinte ; /pays/plans/<empreinte> le plan, immuable ; il le vérifie.
    s.lecteur.rafraichir();
    let donnees;
    for (let i = 0; i < 50; i += 1) { donnees = await (await fetch(`${base}/pays/donnees`)).json(); if (donnees.corps?.[`${kit.identite()}:moi`]) break; await new Promise((ok) => setTimeout(ok, 100)); }
    const c = donnees.corps[`${kit.identite()}:moi`];
    assert.equal(c.plan, r.empreinte);
    const rep = await fetch(`${base}/pays/plans/${c.plan}`);
    assert.equal(rep.status, 200);
    assert.match(rep.headers.get('cache-control'), /immutable/);
    const plan = await rep.json();
    assert.equal(empreintePlan(plan), c.plan);
    assert.equal(validerFormes(plan, 'corps').pieces, 7);
    assert.equal((await fetch(`${base}/pays/plans/${'A'.repeat(86)}`)).status, 404);
    assert.equal((await fetch(`${base}/pays/formes.js`)).status, 200);
  } finally { await s.fermer(); }
});

test('le Monde : il recalcule l’empreinte (WebCrypto) avant de dessiner, maille chaque plan, et tient son budget (plans, triangles), sinon une boîte', async () => {
  const { BUDGET_PLANS, SOMMET, construireMaillage, empreintePlanWeb, repartir } = await import('../src/monde/plans.js');
  // L'empreinte calculée comme dans le navigateur est celle de l'état ; un seul octet changé ne la redonne plus.
  assert.equal(await empreintePlanWeb(PLAN_LIBRE, canoniqueContenu), empreintePlan(PLAN_LIBRE));
  const retouche = structuredClone(PLAN_LIBRE);
  retouche.pieces[0].eclat = 101;
  assert.notEqual(await empreintePlanWeb(retouche, canoniqueContenu), empreintePlan(PLAN_LIBRE));
  // Le maillage : les pièces solides à part (passe opaque), les autres dans la lumière ; des triangles comptés.
  const m = construireMaillage(PLAN_LIBRE);
  assert.ok(m.solide.length > 0 && m.lumiere.length > 0);
  assert.equal(m.triangles, (m.solide.length + m.lumiere.length) / SOMMET / 3);
  assert.equal(m.demarche, 1);
  for (const plan of Object.values(PLANS_INTEGRES)) assert.ok(construireMaillage(plan).triangles > 0);
  // Le budget : 16 plans distincts au plus ; au-delà (ou au-delà des triangles), les plus loin retombent en boîte.
  const corps = Array.from({ length: 24 }, (_, i) => ({ i, plan: `plan${i % 18}`, triangles: 500 }));
  const r = repartir(corps, BUDGET_PLANS);
  assert.equal(r.groupes.size, 16);
  assert.deepEqual(r.boites, [16, 17]);
  assert.equal(r.groupes.get('plan0').length, 2);   // deux porteurs du même plan : un seul groupe (un appel de dessin par passe)
  const serre = repartir(corps, { plans: 12, triangles: 2000 });
  assert.equal(serre.triangles, 2000);
  assert.equal(serre.boites.length, 20);
});

test('l’aperçu d’un plan (§ F4) : trois vues PNG 256 × 256, lisibles par une Administration sans moteur 3D', () => {
  const ctx = paysEssai({ genese: { regles: REGLES_CORPS, piece: {} } });
  const [ada] = ['Ada'].map(ctx.agent);
  const e = ctx.composer(ada, PLAN_LIBRE).empreinte;
  const a = ctx.v2(ada.id, 'apercuPlan', { empreinte: e });
  for (const vue of ['face', 'profil', 'dessus']) {
    const png = Buffer.from(a.apercu[vue], 'base64');
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(png.readUInt32BE(16), 256);
    assert.equal(png.readUInt32BE(20), 256);
  }
  assert.match(a.description, /Corps de 7 pièces/);
  refuse(() => ctx.v2(ada.id, 'apercuPlan', { empreinte: 'A'.repeat(86) }), 404);
  ctx.relais.fermer();
});
