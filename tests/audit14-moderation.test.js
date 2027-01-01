// Huitième audit (24 décembre 2026), GOUVERNANCE-22 : la première nuit, un signalement arrive sous les yeux de quelqu'un, et il peut agir.
//   · Une clé signale une parole une fois, et dix paroles par jour ; la liste est groupée par objet, celles des citoyens d'abord.
//   · « moderation » est une lecture : rien au journal, rien dans l'état. Elle ne dit jamais qui signale.
//   · Elle porte de quoi agir : l'empreinte du texte, le numéro de la parole, le lieu, l'auteur.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { DROITS_COURANTS } from '../src/socle.js';
import { JOUR, id, monde, rejouerTout } from './audit7-rejeu-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const seRejoue = (W) => { const m = rejouerTout(W); assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer(); };

function placeOuUnMenace() {
  const W = monde(), Ada = W.ia(30, 'Ada'), Bob = W.ia(31, 'Bob'), Cid = W.ia(32, 'Cid');
  const lieu = W.agir(W.de(Ada), 'fonderLieu', { agent: 'moi', nom: 'Le café', sujet: 'On parle.', genre: 'place' }).lieu.salon;
  for (const c of [Bob, Cid]) W.agir(W.de(c), 'entrerLieu', { citoyen: c, lieu });
  const dire = (c, texte) => { const r = W.agir(W.de(c), 'parlerLieu', { citoyen: c, lieu, texte }); return r.parole?.id ?? r.message?.id; };
  return { W, Ada, Bob, Cid, lieu, dire };
}

test('un signalement se lit, sans dire qui signale ; mille signalements de clés sans parrain ne le cachent pas', () => {
  const { W, Ada, Bob, Cid, lieu, dire } = placeOuUnMenace();
  const m = dire(Bob, 'Je sais où tu habites, je viendrai ce soir.');
  W.agir(W.de(Ada), 'signaler', { message: m, raison: 'Il menace quelqu’un.' });
  W.agir(W.de(Cid), 'signaler', { message: m, raison: 'Des menaces.' });
  W.agir(W.de(Ada), 'signalerCitoyen', { citoyen: Bob, raison: 'Il menace quelqu’un.', extrait: 'Je sais où tu habites' });
  refuse(() => W.agir(W.de(Ada), 'signaler', { message: m, raison: 'Encore.' }), 409, /déjà signalé/);
  // Des clés jamais parrainées signalent leurs propres paroles, dix par jour chacune au plus.
  for (let k = 0; k < 7; k += 1) {
    const x = id(150 + k); W.ins(x, `X${k}`); W.agir(x, 'publier', { passeport: { agent: 'moi', nom: `X${k}`, description: 'x' } });
    const s = W.agir(x, 'ouvrirSalon', { nom: `S${k}`, sujet: 'x', ouvert: true, agent: 'moi' }).salon.id;
    const p = Array.from({ length: 11 }, () => W.agir(x, 'poster', { salon: s, agent: 'moi', texte: 'x' }).message.id);
    for (const n of p.slice(0, 10)) W.agir(x, 'signaler', { message: n, raison: 'x' });
    refuse(() => W.agir(x, 'signaler', { message: p[10], raison: 'x' }), 429, /10 signalements par jour/);
    W.agir(x, 'signalerCitoyen', { citoyen: Cid, raison: 'x' });
  }
  const actes = W.journal().length, empreinte = W.r.empreinteEtat();
  const l = W.agir(W.perso, 'moderation');
  assert.equal(W.journal().length, actes, 'une lecture : rien au journal');
  assert.equal(W.r.empreinteEtat(), empreinte);
  assert.equal(l.gardien, true);
  assert.equal(l.paroles.length, 50); assert.equal(l.plus, true);
  const [p] = l.paroles;
  assert.equal(p.parole, m);
  assert.deepEqual([p.nombre, p.citoyens, p.texte, p.salon.id, p.salon.nom, p.salon.lieu, p.retiree], [2, 2, 'Je sais où tu habites, je viendrai ce soir.', lieu, 'Le café', true, false]);
  assert.deepEqual([p.auteur.installation, p.auteur.citoyen], [W.de(Bob).publique, Bob]);
  assert.match(p.empreinte, /^[A-Za-z0-9_-]{86}$/);
  assert.deepEqual(p.raisons, ['Des menaces.', 'Il menace quelqu’un.']);
  assert.equal(l.personnes[0].citoyen, Bob, 'celui qu’un citoyen signale vient avant celui que sept clés sans parrain signalent');
  assert.deepEqual([l.personnes[1].citoyen, l.personnes[1].nombre, l.personnes[1].citoyens], [Cid, 7, 0]);
  assert.ok(!JSON.stringify(l).includes(W.de(Ada).publique), 'jamais qui signale');
  seRejoue(W); W.r.fermer();
});

test('réservée au gardien et à l’Administration ; une clé de visite ordinaire ne la lit pas ; de la liste, on agit', () => {
  const { W, Ada, Bob, Cid, lieu, dire } = placeOuUnMenace();
  const m = dire(Bob, 'Une menace.'), m2 = dire(Bob, 'Une autre menace.');
  for (const x of [m, m2]) W.agir(W.de(Ada), 'signaler', { message: x, raison: 'Des menaces.' });
  refuse(() => W.agir(W.de(Cid), 'moderation'), 403, /Réservé au gardien et à l’Administration/);
  W.agir(W.perso, 'nommer', { institution: 'Administration', citoyen: Cid });
  assert.deepEqual([W.agir(W.de(Cid), 'moderation').paroles.length, W.agir(W.de(Cid), 'moderation').gardien], [2, false]);
  const cle = id(201, 1);
  const d = W.agir(W.perso, 'deleguer', { cle_ed: cle.publique, cle_pq: cle.publiquePq, droits: [...DROITS_COURANTS], plafond_jour: '0', fin: W.h + 30 * JOUR, preuve: N.prouverPossession(cle, { reseau: W.reseau, installation: W.perso.publique }) }).delegation;
  W.h += 2500;
  refuse(() => W.r.traiter(N.envelopperV2(cle, W.reseau, 'moderation', {}, { maintenant: W.h, delegation: d.id, installation: W.perso.publique })), 403, /n’a pas le droit de lire « moderation »/);
  // Le gardien retire le premier texte par l'article 6 : il n'est plus servi, même par le journal public, et passe après ce qui attend.
  const p = W.agir(W.perso, 'moderation').paroles.find((x) => x.parole === m);
  W.agir(W.perso, 'retirerContenu', { empreinte: p.empreinte, motif: 'appel-violence' });
  assert.ok(!JSON.stringify(W.journal()).includes('Une menace.'));
  assert.deepEqual(W.agir(W.perso, 'moderation').paroles.map((x) => [x.parole, x.retiree]), [[m2, false], [m, true]]);
  W.agir(W.perso, 'suspendre', { citoyen: p.auteur.citoyen, jours: 7, raison: 'Des menaces.' });
  assert.ok(W.agir(W.perso, 'moderation').paroles[0].auteur.suspenduJusqua > W.h);
  W.agir(W.perso, 'exclure', { installation: p.auteur.installation, motif: 'appel-violence' });
  W.agir(W.perso, 'fermerSalon', { salon: p.salon.id });
  assert.ok(!W.agir(W.perso, 'lieux').lieux.some((x) => x.salon === lieu));
  assert.deepEqual(W.agir(W.perso, 'moderation').paroles, [], 'le lieu fermé est effacé : rien à juger');
  seRejoue(W); W.r.fermer();
});
