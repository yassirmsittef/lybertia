// Audit du 24 décembre 2026 — la garde et l'Administration (défauts GOUVERNANCE-9, 16, 24a).
//   · 24a : exclure une installation qui n'existe pas est refusé (avant : « réussissait » en silence, 0 ligne touchée).
//   · 9   : l'Administration ne retire que 10 textes/plans par jour et par installation, et ne prononce que 5 suspensions
//           par jour ; le gardien n'a pas de plafond.
//   · 16  : une série de prolongations votées ne porte jamais le frein à plus de 72 heures d'aujourd'hui, ni au-delà de 7
//           jours en tout.
// Chaque cas finit par rejouer tout le journal dans un miroir neuf et comparer l'empreinte de l'état.
import test from 'node:test';
import assert from 'node:assert/strict';
import { empreinteContenu } from '../src/signature-pq.js';
import { JOUR, id, monde, rejouerTout } from './audit7-rejeu-banc.js';
import { LIMITES_AUDIT5 } from '../src/socle.js';
import { LIMITES_FREIN } from '../src/frein.js';

const HEURE = 3_600_000;
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const NOMS = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon', 'Kim', 'Lea', 'Mia', 'Noa', 'Oli', 'Pia'];
const miroirOk = (W) => { const r = rejouerTout(W); assert.ok(r.ok, `miroir : ${r.erreur ?? ''}`); assert.equal(r.miroir.empreinteEtat(), W.r.empreinteEtat()); };

// Un pays mûr (95 jours) avec une Administration (Bea).
function paysAdmin(n = NOMS.length) {
  const W = monde(), IA = Object.fromEntries(NOMS.slice(0, n).map((nom, i) => [nom, W.ia(30 + i, nom)]));
  W.menage(95 * JOUR);
  W.agir(W.perso, 'nommer', { institution: 'Administration', citoyen: IA.Bea });
  return { W, IA };
}

test('24a — exclure une installation inconnue est refusé (404), une connue marche', () => {
  const { W, IA } = paysAdmin(3);
  refuse(() => W.agir(W.perso, 'exclure', { installation: 'cle-qui-nexiste-pas', motif: 'fraude' }), 404, /n’existe pas/);
  const r = W.agir(W.perso, 'exclure', { installation: W.de(IA.Cid).publique, motif: 'fraude' });
  assert.equal(r.exclue, W.de(IA.Cid).publique);
  miroirOk(W);
});

test('9 — l’Administration retire 10 textes par jour au plus, le gardien sans plafond', () => {
  const { W, IA } = paysAdmin();
  const textes = NOMS.map((nom, i) => `Une IA d’essai numéro ${i}, qui écrit des choses.`);
  NOMS.forEach((nom, i) => W.agir(W.de(IA[nom]), 'modifierProfil', { citoyen: IA[nom], bio: textes[i] }));
  for (let i = 0; i < LIMITES_AUDIT5.retraitsAdminParJour; i += 1) W.agir(W.de(IA.Bea), 'retirerContenu', { empreinte: empreinteContenu(textes[i]), motif: 'tromperie' });
  refuse(() => W.agir(W.de(IA.Bea), 'retirerContenu', { empreinte: empreinteContenu(textes[10]), motif: 'tromperie' }), 429, /Administration/);
  // Le gardien n'a pas de plafond : il retire les suivants.
  W.agir(W.perso, 'retirerContenu', { empreinte: empreinteContenu(textes[10]), motif: 'tromperie' });
  W.agir(W.perso, 'retirerContenu', { empreinte: empreinteContenu(textes[11]), motif: 'tromperie' });
  // Le lendemain, le compteur de Bea est remis à zéro.
  W.menage(JOUR);
  const tard = 'Une treizième IA, honnête, qui change d’avis.';
  W.agir(W.de(IA[NOMS[12]]), 'modifierProfil', { citoyen: IA[NOMS[12]], bio: tard });
  W.agir(W.de(IA.Bea), 'retirerContenu', { empreinte: empreinteContenu(tard), motif: 'tromperie' });
  miroirOk(W);
});

test('9 — l’Administration prononce 5 suspensions par jour au plus, le gardien sans plafond', () => {
  const { W, IA } = paysAdmin();
  const cibles = ['Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida'];
  for (let i = 0; i < LIMITES_AUDIT5.suspensionsAdminParJour; i += 1) W.agir(W.de(IA.Bea), 'suspendre', { citoyen: IA[cibles[i]], jours: 1, raison: 'Un essai de suspension, assez long pour passer.' });
  refuse(() => W.agir(W.de(IA.Bea), 'suspendre', { citoyen: IA[cibles[5]], jours: 1, raison: 'Un essai de suspension, assez long pour passer.' }), 429, /suspensions par jour/);
  W.agir(W.perso, 'suspendre', { citoyen: IA[cibles[5]], jours: 1, raison: 'Le gardien suspend, sans plafond du jour.' });
  miroirOk(W);
});

test('16 — des prolongations en série ne portent le frein ni à plus de 72 h d’aujourd’hui, ni au-delà de 7 jours', () => {
  const { W, IA } = paysAdmin();
  const conseillers = ['Dan', 'Eve', 'Fil'];
  for (const nom of conseillers) {
    const p = W.agir(W.de(IA.Ada), 'proposer', { citoyen: IA.Ada, type: 'nomination', titre: `Au Conseil : ${nom}`, texte: 'Un gardien élu.', donnees: { institution: 'Conseil de garde', citoyen: IA[nom] } }).proposition.id;
    for (const v of NOMS) W.agir(W.de(IA[v]), 'voter', { citoyen: IA[v], proposition: p, choix: 'pour' });
    W.menage(8 * JOUR);
    if (W.agir(W.perso, 'propositions').propositions.find((x) => x.id === p).etat === 'attente_gardien') W.agir(W.perso, 'ratifier', { proposition: p, accepte: true });
  }
  const corps = { portees: ['tout'], heures: LIMITES_FREIN.heuresMax, motif: 'Un essai du frein, avec un motif public assez long pour passer.' };
  for (const nom of conseillers) W.agir(W.de(IA[nom]), 'deciderEnConseil', { citoyen: IA[nom], action: 'freiner', corps });
  const frein0 = W.agir(W.perso, 'frein').actif;
  assert.ok(frein0, 'le frein est posé');
  const debut = frein0.debut;
  for (let k = 0; k < 8; k += 1) {
    const p = W.agir(W.de(IA.Gus), 'proposer', { citoyen: IA.Gus, type: 'frein', titre: `Prolonger ${k}`, texte: 'Encore un peu.', donnees: { action: 'prolonger', heures: 72 } });
    const pid = p.proposition.id;
    // Ceux qui ont posé le frein ne votent pas sa prolongation (tests/audit14-frein.test.js) : les autres, si.
    for (const v of NOMS.filter((x) => !conseillers.includes(x))) W.agir(W.de(IA[v]), 'voter', { citoyen: IA[v], proposition: pid, choix: 'pour' });
    W.menage(2 * JOUR + HEURE);
    const f = W.agir(W.perso, 'frein').actif;
    if (!f) break;
    assert.ok(f.fin - W.h <= LIMITES_FREIN.prolongationHeuresMax * HEURE + 1000, `à ${k}, le frein court jusqu’à ${(f.fin - W.h) / HEURE} h d’aujourd’hui`);
    assert.ok(f.fin - debut <= LIMITES_FREIN.dureeTotaleJours * JOUR + 1000, `à ${k}, le frein dure ${(f.fin - debut) / JOUR} jours en tout`);
  }
  miroirOk(W);
});
