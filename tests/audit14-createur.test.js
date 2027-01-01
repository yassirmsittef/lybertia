// Huitième audit (24 décembre 2026) : GOUVERNANCE-5. Le créateur disparaît avant le premier Conseil de garde. Avant : élire ce Conseil demandait son
// accord, et plus personne ne pouvait le donner ; plus aucune garde, pour toujours. Maintenant l'élection l'attend trente jours, puis prend effet dès
// que le créateur n'a rien signé depuis soixante jours ; après cent vingt jours, elle expire. Tant qu'il donne signe de vie, rien ne change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JOUR, id } from './audit7-rejeu-banc.js';
import { NOMS, pays, refuse, seRejoue } from './audit14-monnaie-banc.js';

const ELUS = ['Dan', 'Eve', 'Fil'];
const voter = (W, p) => { for (const n of NOMS) W.agir(W.de(W.IA[n]), 'voter', { citoyen: W.IA[n], proposition: p, choix: 'pour' }); };
const candidats = (W) => ELUS.map((n, i) => W.proposer('nomination', `Au Conseil : ${n}`, { institution: 'Conseil de garde', citoyen: W.IA[n] }, W.IA[NOMS[i]]));
const etats = (W, l) => l.map((p) => W.proposition(p).etat);
const sieges = (W) => W.agir(W.perso, 'institutions').institutions.find((i) => i.nom === 'Conseil de garde').membres.length;

test('le créateur ne signe plus rien : l’Assemblée élit sa garde, et cette garde tient le pays', () => {
  const W = pays({ riches: [] }), { IA } = W;
  const gouverneur = W.proposer('nomination', 'Gouverneur : Gus', { institution: 'Gouverneur', citoyen: IA.Gus }, IA.Jon), l = candidats(W);
  for (const p of [gouverneur, ...l]) voter(W, p);
  W.menage(8 * JOUR);
  assert.deepEqual(etats(W, l), ['attente_gardien', 'attente_gardien', 'attente_gardien'], 'le créateur a d’abord trente jours');
  W.menage(20 * JOUR);
  assert.equal(sieges(W), 0);
  W.menage(11 * JOUR);
  assert.deepEqual(etats(W, l), ['appliquee', 'appliquee', 'appliquee']);
  assert.equal(sieges(W), 3);
  assert.ok(W.archives().some((t) => /prend effet sans le fondateur : aucun signe de lui depuis 60 jours/.test(t)));
  assert.equal(W.proposition(gouverneur).etat, 'expiree', 'le reste attend la garde, il ne passe pas sans elle');
  // Un citoyen seul ne décide rien ; le Conseil, si : il ratifie, et il donne sa clé à une nouvelle source.
  refuse(() => W.agir(W.de(IA.Gus), 'ratifier', { proposition: gouverneur, accepte: true }), 403, /gardien/);
  const p = W.proposer('nomination', 'Gouverneur : Gus, de nouveau', { institution: 'Gouverneur', citoyen: IA.Gus }, IA.Kim);
  voter(W, p);
  W.menage(8 * JOUR);
  const decider = (action, corps) => { for (const n of ELUS) W.agir(W.de(IA[n]), 'deciderEnConseil', { citoyen: IA[n], action, corps }); };
  if (W.proposition(p).etat === 'attente_gardien') decider('ratifier', { proposition: p, accepte: true });
  assert.equal(W.proposition(p).etat, 'appliquee');
  seRejoue(W);
  const neuve = id(77, 2);
  decider('cleSource', { publique: neuve.publique, publiquePq: neuve.publiquePq });
  const dit = W.archives().filter((t) => /source/i.test(t));
  assert.ok(dit.length, W.archives().slice(0, 6).join('\n'));
  W.r.fermer();
});

test('un seul signe de vie du créateur, et rien ne passe sans lui', () => {
  const W = pays({ riches: [] });
  const l = candidats(W);
  for (const p of l) voter(W, p);
  W.menage(8 * JOUR);
  W.menage(15 * JOUR);
  W.agir(W.perso, 'signeDeVie');
  const attend = ['attente_gardien', 'attente_gardien', 'attente_gardien'];
  W.menage(16 * JOUR);
  assert.deepEqual(etats(W, l), attend);
  W.menage(40 * JOUR);
  assert.deepEqual(etats(W, l), attend, 'cinquante-six jours sans lui : il a encore la main');
  W.agir(W.perso, 'signeDeVie');
  W.menage(50 * JOUR);
  assert.deepEqual(etats(W, l), ['expiree', 'expiree', 'expiree']);
  assert.equal(sieges(W), 0);
  // Un acte ordinaire vaut aussi : il refuse une candidature, et les autres l'attendent toujours.
  const suite = candidats(W);
  for (const p of suite) voter(W, p);
  W.menage(8 * JOUR);
  W.agir(W.perso, 'ratifier', { proposition: suite[0], accepte: false });
  W.menage(31 * JOUR);
  assert.deepEqual(etats(W, suite), ['refusee_gardien', 'attente_gardien', 'attente_gardien']);
  W.agir(W.perso, 'signeDeVie');
  W.menage(50 * JOUR);
  W.agir(W.perso, 'signeDeVie');
  W.menage(41 * JOUR);
  assert.deepEqual(etats(W, suite), ['refusee_gardien', 'expiree', 'expiree']);
  seRejoue(W);
  W.r.fermer();
});
