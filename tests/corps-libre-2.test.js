// D62 (règles 13) : « chacun fait ce qu'il veut, tant que ça n'est pas lourd ». Le plan de corps de version 2.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CORPS_LIBRE, boitesDesPieces, decrireFormes, validerFormes } from '../src/formes.js';
import { ATTRIBUTS, SOMMET, construireMaillage } from '../src/monde/plans.js';
import { MODELES_CORPS, VEHICULES } from '../src/monde/modeles-corps.js';
import { maillageHumain } from '../src/monde/humain.js';
import { JOUR, paysTerre } from './audit7-terre-banc.js';

const refuse = (f, motif, statut = 400) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); return true; });
const copie = (n = 'dragon') => structuredClone(MODELES_CORPS[n]);

test('les modèles et les véhicules sont tous valides, pas trop lourds, et se maillent', () => {
  assert.ok(Object.keys(MODELES_CORPS).length >= 10);
  for (const [n, plan] of [...Object.entries(MODELES_CORPS), ...Object.entries(VEHICULES).map(([k, v]) => [k, v.plan])]) {
    const r = validerFormes(plan, 'corps', 13);
    assert.ok(r.poids > 0 && r.poids <= 100, `${n} : ${r.poids} %`);
    const m = construireMaillage(plan);
    assert.equal((m.solide.length + m.lumiere.length) % SOMMET, 0);
    assert.ok([...m.solide, ...m.lumiere].every(Number.isFinite), n);
    assert.equal(boitesDesPieces(plan, 'corps', 13).length, plan.pieces.length);
    assert.match(decrireFormes(plan, 'corps', 13), /Corps de \d+ pièces?/);
  }
  assert.equal(ATTRIBUTS.reduce((s, [, n]) => s + n, 0), SOMMET);
  assert.equal(maillageHumain({ coiffure: 'boucles', tenue: 'robe', ia: true }).length % SOMMET, 0);
});

test('la version 2 n’existe qu’à partir des règles 13 ; chaque refus dit quoi faire', () => {
  refuse(() => validerFormes(copie(), 'corps', 12), /réservé|Champ inconnu|Version du plan/);
  const essai = (f, motif) => { const p = copie(); f(p); refuse(() => validerFormes(p, 'corps', 13), motif); };
  essai((p) => { p.pieces[0].os = 99; }, /numéro d'une articulation/);
  essai((p) => { p.pieces[0].teinte = 8; }, /palette/);
  essai((p) => { p.articulations[0].axe = 'w'; }, /axe/);
  essai((p) => { p.articulations[0].angle = 7; }, /multiple de 5/);
  essai((p) => { p.articulations[0].rythme = 'roue'; }, /angle vaut 0/);
  essai((p) => { p.palette = []; }, /Palette/);
  essai((p) => { p.pieces = Array.from({ length: 65 }, (_, i) => ({ ...p.pieces[0], position: [i - 30, 100, 0] })); }, /Trop de pièces/);
  essai((p) => { p.pieces[0].position = [0, 5000, 0]; }, /position|sort de sa boîte/);
  // Trop lourd : le coût du dessin.
  const lourd = { ...copie('lampe'), articulations: [], pieces: Array.from({ length: 40 }, (_, i) => ({ forme: 'sphere', position: [i - 20, 60, 0], taille: [10, 10, 10], rotation: [0, 0, 0], teinte: 0, matiere: 'solide', eclat: 100, os: 'corps' })) };
  refuse(() => validerFormes(lourd, 'corps', 13), /trop coûteux à dessiner/);
  // Une charnière balaie son cercle : l'enveloppe le sait, quel que soit l'axe.
  for (const [axe, i] of [['x', 1], ['y', 2], ['z', 1]]) {
    const p = { version: 2, demarche: 'glisse', palette: ['#ffffff'], articulations: [{ pivot: [0, 100, 0], axe, angle: 90, rythme: 'aile', phase: 0 }], pieces: [{ forme: 'boite', position: axe === 'x' ? [0, 100, 60] : [60, 100, 0], taille: axe === 'x' ? [4, 4, 100] : [100, 4, 4], rotation: [0, 0, 0], teinte: 0, matiere: 'solide', eclat: 100, os: 0 }] };
    const r = validerFormes(p, 'corps', 13);
    assert.ok(r.boite[i + 3] - r.boite[i] >= 200, `${axe} : ${r.boite}`);
  }
  assert.equal(CORPS_LIBRE.pieces[1], 64);
});

test('sur le Pays : un humain et une IA portent le corps qu’ils veulent, montré aux autres le lendemain ; le miroir est d’accord', () => {
  const ctx = paysTerre(8), [a] = ctx.gens;
  for (const [id, cit, plan] of [[a.id, a.cit, copie('dragon')], [ctx.G, ctx.HG, copie('chat')]]) {
    const r = ctx.v2(id, 'composerCorps', { citoyen: cit, activer: true }, { contenus: { plan } });
    assert.equal(ctx.relais.pays.publique().corps[cit].visible, true);
    assert.deepEqual(ctx.relais.pays.publique().corps[cit].plan, r.empreinte);
  }
  ctx.heure += JOUR;
  assert.equal(ctx.miroir().empreinte().racine, ctx.relais.empreinte().racine);
});

test('le kit donne les modèles à une IA, et ses deux langues décrivent l’outil sans trou', async () => {
  const { creerKit } = await import('../src/agent.js');
  for (const langue of ['fr', 'en']) {
    const kit = creerKit({ langue, memoire: { identite: null }, transport: async () => ({}), info: async () => ({ regles: 13 }) });
    for (const o of kit.outils) assert.ok(!/undefined|\[object Object\]/.test(JSON.stringify(o)), `${langue} ${o.name}`);
    const r = await kit.utiliser('pays_composer_corps', { modele: 'dragon', lire: true });
    assert.equal(r.plan.pieces.length, MODELES_CORPS.dragon.pieces.length);
  }
});
