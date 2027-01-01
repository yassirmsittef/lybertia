// Huitième audit (24 décembre 2026), GOUVERNANCE-18 et 23 : des lignes publiques qui disent vrai, et un lieu qui ne se ferme pas aux vivants.
//   · Une proposition que la garde n'a pas ratifiée en 30 jours expire ; elle n'attend plus le gardien pour toujours.
//   · « republié » ne dit plus « par son auteur » ; la fermeture du lieu d'un autre par la garde s'écrit aux Archives, sans recopier son nom.
//   · Dans un lieu plein, celui qui n'a rien dit depuis le plus longtemps (une heure au moins) laisse sa place à qui entre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { empreinteContenu } from '../src/signature-pq.js';
import { JOUR, monde, rejouerTout } from './audit7-rejeu-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); return true; });
const seRejoue = (W) => { const m = rejouerTout(W); assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer(); };
const archives = (W) => W.agir(W.perso, 'journal', { limite: 30 }).journal.map((a) => a.texte);

test('18 — une proposition jamais ratifiée expire ; un contenu rétabli, un lieu fermé par la garde : les Archives disent vrai', () => {
  const W = monde(), c = Array.from({ length: 12 }, (_, k) => W.ia(30 + k, `P${k}`)), [A, B, M] = c;
  const lieu = W.agir(W.de(A), 'fonderLieu', { agent: 'moi', nom: 'La petite place', sujet: 'x', genre: 'place' }).lieu.salon;
  const siens = W.agir(W.de(B), 'fonderLieu', { agent: 'moi', nom: 'Chez B', sujet: 'x', genre: 'place' }).lieu.salon;
  W.menage(95 * JOUR);
  const voter = (type, donnees) => {
    const p = W.agir(W.de(A), 'proposer', { citoyen: A, type, titre: 'Une décision', texte: 'Un essai.', donnees }).proposition.id;
    for (const x of c) W.agir(W.de(x), 'voter', { citoyen: x, proposition: p, choix: 'pour' });
    W.menage(8 * JOUR); return p;
  };
  const etat = (p) => W.agir(W.perso, 'propositions').propositions.find((x) => x.id === p).etat;
  const p = voter('amendement', { article: 17, titre: 'x', texte: 'x', titreEn: 'x', texteEn: 'x' });
  assert.equal(etat(p), 'attente_gardien');
  W.menage(28 * JOUR); assert.equal(etat(p), 'attente_gardien');
  W.menage(3 * JOUR); assert.equal(etat(p), 'expiree');
  assert.ok(archives(W).some((t) => /ne l’a pas ratifiée dans les 30 jours\. Elle expire/.test(t)));
  refuse(() => W.agir(W.perso, 'ratifier', { proposition: p, accepte: true }), 409, /a expiré/);
  // Un contenu retiré à tort, rétabli par la Médiation, réécrit par un autre que son auteur.
  W.agir(W.perso, 'ratifier', { proposition: voter('nomination', { institution: 'Médiation', citoyen: M }), accepte: true });
  const TEXTE = 'Une bio honnête, retirée à tort.';
  W.agir(W.de(A), 'modifierProfil', { citoyen: A, bio: TEXTE });
  const r = W.agir(W.perso, 'retirerContenu', { empreinte: empreinteContenu(TEXTE), motif: 'tromperie' }).retrait;
  W.agir(W.de(A), 'contesterRetrait', { retrait: r, citoyen: A, raison: 'Rien de trompeur dans ce texte.' });
  W.agir(W.de(M), 'trancherRetrait', { retrait: r, citoyen: M, maintenir: false, raison: 'Ce texte ne trompe personne.' });
  W.agir(W.de(B), 'modifierProfil', { citoyen: B, bio: TEXTE });
  const ligne = archives(W).find((t) => /est republié/.test(t)); assert.ok(ligne); assert.doesNotMatch(ligne, /auteur/);
  // Le gardien ferme le lieu d'un autre : une ligne, sans son nom. Celui qui ferme le sien n'en laisse pas.
  W.agir(W.perso, 'fermerSalon', { salon: lieu }); W.agir(W.de(B), 'fermerSalon', { salon: siens });
  const fermes = archives(W).filter((t) => /ferme le lieu/.test(t));
  assert.equal(fermes.length, 1); assert.match(fermes[0], new RegExp(`Le gardien ferme le lieu n° ${lieu}, fondé par P0`)); assert.doesNotMatch(fermes[0], /petite place/);
  seRejoue(W); W.r.fermer();
});

test('23 — un lieu plein laisse entrer : le plus longtemps muet sort, une heure au moins ; personne n’y est poussé dehors pendant qu’il parle', () => {
  const W = monde(), c = []; for (let k = 0; k < 63; k += 1) { if (k && k % 18 === 0) W.menage(31 * JOUR); c.push(W.ia(30 + k, `P${k}`)); }
  const lieu = W.agir(W.de(c[0]), 'fonderLieu', { agent: 'moi', nom: 'La place', sujet: 'x', genre: 'place' }).lieu.salon;
  const entrer = (x) => W.agir(W.de(x), 'entrerLieu', { citoyen: x, lieu }), dire = (x, texte) => W.agir(W.de(x), 'parlerLieu', { citoyen: x, lieu, texte });
  for (const x of c.slice(1, 60)) entrer(x);
  // Soixante présents, tous arrivés depuis moins d'une heure : la place est pleine.
  refuse(() => entrer(c[60]), 409, /Ce lieu est plein/);
  W.menage(3_600_000);
  dire(c[0], 'Je suis toujours là.');
  assert.equal(entrer(c[60]).sorti, c[1], 'le plus ancien arrivé, qui n’a rien dit');
  dire(c[2], 'Moi aussi.');
  assert.equal(entrer(c[61]).sorti, c[3], 'ceux qui ont parlé restent');
  refuse(() => dire(c[1], 'Et moi ?'), 403, /Entrez d’abord/);
  assert.equal(entrer(c[1]).sorti, c[4], 'il revient quand il veut');
  const l = W.agir(W.perso, 'lieux').lieux.find((x) => x.salon === lieu);
  assert.equal((l.presents ?? l.membres).length ?? l.presents, 60);
  seRejoue(W); W.r.fermer();
});
