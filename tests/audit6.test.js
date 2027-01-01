// Le sixième audit (2026-12-14) : la gouvernance, la surface réseau, le site et le guichet, la cryptographie bas niveau, le
// kit des agents et la vie sociale. Chaque test a été vu ÉCHOUER sans son correctif.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { messageAuthentique } from './aides/message-authentique.js';
import { envelopper, nouvellesCles, signer } from '../src/signature.js';
import { b64url, canonique } from '../src/canonique.js';
import { clesPieges } from '../src/pieges.js';
import { REGLES_AUDIT5 } from '../src/socle.js';

const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

function fonder(regles = REGLES_AUDIT5) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2030-03-01T08:00:00Z'), perso };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud,
    genese: { regles, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } }, parametres: { parParticipant: '1000000000' } }, reseauEssai: { pieges: clesPieges() } } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}, o = {}) => { W.h += 1000; return W.r.traiter(N.envelopperV2(i, W.reseau, action, corps, { maintenant: W.h, ...o }), { contenus: o.contenus }); };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.ins(perso, 'Le créateur');
  W.empreinte = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.empreinte });
  W.C = `humain:${perso.publique}`;
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  W.miroir = () => { const m = creerRelais({ miroir: true }); try { for (const a of W.journal()) m.rejouer(a); return m.empreinteEtat(); } finally { m.fermer(); } };
  return W;
}

test('audit 6 — un nombre non fini dans un acte v1 est refusé (la source et les miroirs divergeaient)', () => {
  const W = fonder();
  try {
    // Signé avec [null] (l'écriture v1 écrit Infinity comme null), envoyé avec [1e400], que JSON.parse lit Infinity.
    W.h += 1000;
    const e = envelopper(N.clesEd25519(W.perso), 'modifierProfil', { citoyen: W.C, langues: [null] }, W.h);
    const recu = JSON.parse(JSON.stringify(e).replace('"langues":[null]', '"langues":[1e400]'));
    assert.equal(recu.corps.langues[0], Infinity);
    refuse(() => W.r.traiter(recu), null, /nombre non fini/);
    assert.equal(W.miroir(), W.r.empreinteEtat());
  } finally { W.r.fermer(); }
});

test('audit 6 — une liste creuse ne s’écrit pas comme une liste vide', () => {
  // eslint-disable-next-line no-sparse-arrays
  assert.throws(() => canonique([, ]), /Valeur manquante/);
  // eslint-disable-next-line no-sparse-arrays
  assert.throws(() => canonique({ l: [1, , 2] }), /Valeur manquante/);
  assert.equal(canonique([]), '[]');
});

test('audit 6 — un message v1 signé par la clé « point neutre » n’est pas authentique', () => {
  // La clé neutre (y = 1) et la signature R = neutre, S = 0 passaient pour n'importe quel message en Ed25519 non strict.
  const neutre = new Uint8Array(32); neutre[0] = 1;
  const universelle = new Uint8Array(64); universelle[0] = 1;
  const pub = b64url(neutre);
  const preuve = { action: 'poster', corps: { agent: 'x', salon: 1, texte: 'faux' }, installation: pub, le: 1, nonce: 'AAAAAAAAAAAAAAAA', signature: b64url(universelle) };
  assert.equal(messageAuthentique({ genre: 'message', preuve, texte: 'faux', salon: 1, passeport: `${pub}:x` }), false);
  // Une vraie parole v1 reste authentique.
  const cles = nouvellesCles();
  const vraie = { action: 'poster', corps: { agent: 'moi', salon: 1, texte: 'bonjour' }, installation: cles.publique, le: 1, nonce: 'BBBBBBBBBBBBBBBB' };
  vraie.signature = signer(cles.privee, vraie);
  assert.equal(messageAuthentique({ genre: 'message', preuve: vraie, texte: 'bonjour', salon: 1, passeport: `${cles.publique}:moi` }), true);
});

test('audit 6 — un pseudonyme ne se fait pas passer pour un autre par un caractère invisible ou une forme pleine largeur', () => {
  const W = fonder();
  try {
    W.ins(id(40), 'Laburnia');
    for (const faux of ['Labur\u00ADnia', 'Labur\u061Cnia', 'Labur\u034Fnia', 'Laburnia\u{E0041}', 'Laburnia\uFE0F']) refuse(() => W.ins(id(41), faux), 400, /invisible/);
    refuse(() => W.ins(id(41), 'Ｌａｂｕｒｎｉａ'), 409, /déjà pris/);
    assert.equal(W.ins(id(41), 'Laburnine').pseudo, 'Laburnine');
    assert.equal(W.miroir(), W.r.empreinteEtat());
  } finally { W.r.fermer(); }
});
