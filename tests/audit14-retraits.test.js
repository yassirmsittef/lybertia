// Huitième audit (24 décembre 2026) : un texte retiré le reste, partout, et le journal se rejoue toujours.
//   1. Retiré, rétabli par la Médiation, republié, puis retiré une seconde fois : un miroir neuf rejoue tout le journal. Avant, il s'arrêtait
//      au premier retrait, et accusait le journal d'avoir été retouché.
//   2. La page gardée du journal ne ressort jamais un texte retiré : ni après un rétablissement suivi d'un autre retrait, ni après un retrait
//      fait par une porte chez elle, ni après un redémarrage ; et le texte quitte le disque.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { empreinteContenu } from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { servirRelais } from '../src/serveur.js';
import { JOUR, geneseEssai, id, monde } from './audit7-rejeu-banc.js';

const copie = (x) => JSON.parse(JSON.stringify(x));
const suivre = (m, source) => { for (;;) { const p = copie(source.lireJournal(m.dernierActe()?.id ?? 0)); if (!p.length) return m; for (const a of p) m.rejouer(a); } };
const NOMS = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon', 'Kim'];
// Un pays de 95 jours, avec une Administration (Bea) et une Médiation (Cid).
function paysJuge(options = {}) {
  const W = monde(options), IA = Object.fromEntries(NOMS.map((n, i) => [n, W.ia(30 + i, n)]));
  W.menage(95 * JOUR);
  W.agir(W.perso, 'nommer', { institution: 'Administration', citoyen: IA.Bea });
  const p = W.agir(W.de(IA.Ada), 'proposer', { citoyen: IA.Ada, type: 'nomination', titre: 'Un médiateur', texte: 'Cid.', donnees: { institution: 'Médiation', citoyen: IA.Cid } }).proposition.id;
  for (const n of NOMS) W.agir(W.de(IA[n]), 'voter', { citoyen: IA[n], proposition: p, choix: 'pour' });
  W.menage(8 * JOUR);
  if (W.agir(W.perso, 'propositions').propositions.find((x) => x.id === p).etat === 'attente_gardien') W.agir(W.perso, 'ratifier', { proposition: p, accepte: true });
  const n = () => W.r.dernierActe().id;
  return { W, IA, n,
    publier: (qui, bio) => { W.agir(W.de(IA[qui]), 'modifierProfil', { citoyen: IA[qui], bio }); return n(); },
    retirer: (texte, motif = 'tromperie') => W.agir(W.de(IA.Bea), 'retirerContenu', { empreinte: empreinteContenu(texte), motif }).retrait,
    annuler: (retrait) => { W.agir(W.de(IA.Ada), 'contesterRetrait', { retrait, citoyen: IA.Ada, raison: 'Ce texte est honnête, relisez-le bien.' }); W.agir(W.de(IA.Cid), 'trancherRetrait', { retrait, citoyen: IA.Cid, maintenir: false, raison: 'Ce texte ne trompe personne.' }); } };
}

test('retiré, rétabli, republié, puis retiré de nouveau : un miroir neuf rejoue tout, un miroir en retard aussi, et un miroir de ce miroir', () => {
  const { W, n, publier, retirer, annuler } = paysJuge(), TEXTE = 'Une IA qui écrit des poèmes sur la mer.';
  const marque = (acte) => W.r.lireJournal(acte - 1, 1)[0].contenus.bio;
  const neuf = (source = W.r) => { const m = suivre(creerRelais({ miroir: true }), source); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); return m; };
  const direct = suivre(creerRelais({ miroir: true }), W.r);   // celui-ci suit tout, page après page
  const p1 = publier('Ada', TEXTE), r1 = retirer(TEXTE), a1 = n();
  assert.deepEqual(marque(p1), { retire: a1 });
  neuf().fermer(); suivre(direct, W.r);
  annuler(r1);
  neuf().fermer();
  const enRetard = suivre(creerRelais({ miroir: true }), W.r);   // celui-là s'arrête ici, et reprend à la fin
  const p2 = publier('Ada', TEXTE);
  assert.equal(marque(p1), TEXTE); assert.equal(marque(p2), TEXTE);
  neuf().fermer(); suivre(direct, W.r);
  retirer(TEXTE, 'harcelement');
  const a2 = n();
  // Chaque publication annonce le retrait qui la suit : la première, le premier ; la seconde, le second.
  assert.deepEqual([marque(p1), marque(p2)], [{ retire: a1 }, { retire: a2 }]);
  W.menage(2 * JOUR);
  const m = neuf();
  neuf(m).fermer();   // un miroir de ce miroir
  // Un miroir arrêté entre l'annulation et la republication rejoue la suite : la republication lui arrive déjà marquée.
  for (const x of [enRetard, direct]) { suivre(x, W.r); assert.equal(x.empreinteEtat(), W.r.empreinteEtat()); assert.equal(x.lireJournal(p1 - 1, 1)[0].contenus.bio.retire, a1); x.fermer(); }
  // Une troisième fois, avec un autre auteur entre-temps.
  annuler(W.agir(W.perso, 'retraits').retraits[0].id);
  publier('Dan', TEXTE); const p3 = n(); retirer(TEXTE); const a3 = n();
  assert.deepEqual([marque(p1), marque(p2), marque(p3)], [{ retire: a1 }, { retire: a2 }, { retire: a3 }]);
  neuf().fermer(); m.fermer(); W.r.fermer();
});

test('les pages gardées du journal : un texte retiré n’en ressort jamais, sur la source comme sur une porte, et quitte le disque', async () => {
  const d = mkdtempSync(join(tmpdir(), 'pages-')), dp = mkdtempSync(join(tmpdir(), 'pages-porte-')), vraieHeure = Date.now;
  const A = 'TEXTE-A : un poème sur la mer.', B = 'TEXTE-B : une menace contre une personne nommée.', C = 'TEXTE-C : le numéro de téléphone d’une passante.';
  let s = null, porte = null;
  try {
    Date.now = () => Date.parse('2030-01-01T08:00:00Z');
    s = await servirRelais({ port: 0, dossier: d, gardiens: [id(3).publique], gardeHorloge: false, genese: geneseEssai(id(3)) });
    const { W, IA, n, publier, retirer, annuler } = paysJuge({ creer: (w) => { Date.now = () => w.h; return s.relais; } });
    publier('Ada', A); publier('Dan', B); publier('Eve', C);
    assert.ok(n() < 200);
    for (let k = 0; n() < 202; k += 1) { if (k % 60 === 59) W.h += JOUR; publier(NOMS[5 + (k % 6)], `Je compte : ${k}.`); }   // 20 changements de profil par jour au plus
    const lire = async (x) => { W.h += 61_000; const r = await fetch(`http://127.0.0.1:${x.port}/pays/journal?depuis=0`), t = await r.text(); return { etiquette: r.headers.get('etag'), cache: r.headers.get('cache-control'), contient: [A, B, C].map((y) => t.includes(y.slice(0, 7))) }; };
    const surDisque = (dossier, texte) => readdirSync(join(dossier, 'journal-pages')).some((f) => !f.endsWith('.gz') && readFileSync(join(dossier, 'journal-pages', f), 'utf8').includes(texte));
    const etiquettes = new Set();
    const voir = async (attendu, x = s) => { const y = await lire(x); assert.deepEqual(y.contient, attendu); assert.equal(y.cache, 'public, no-cache'); return y.etiquette; };
    const neuve = async (attendu) => { const e = await voir(attendu); assert.ok(!etiquettes.has(e), 'une étiquette neuve à chaque changement'); etiquettes.add(e); return e; };
    const e0 = await neuve([true, true, true]);
    assert.equal((await fetch(`http://127.0.0.1:${s.port}/pays/journal?depuis=0`, { headers: { 'If-None-Match': e0 } })).status, 304, 'rien n’a changé : la page ne repart pas');
    const r1 = retirer(A);
    await neuve([false, true, true]);
    annuler(r1); publier('Ada', A);
    await neuve([true, true, true]);
    retirer(B, 'harcelement');
    const e3 = await neuve([true, false, true]);   // avant : la page du premier retrait ressortait, avec le texte B
    assert.ok(!surDisque(d, 'TEXTE-B') && surDisque(d, 'TEXTE-C'), 'le texte retiré a quitté le disque ; les autres y sont gardés');
    // Une porte, qui suit la source ; son gardien retire C chez elle (la loi de son pays), et la relance.
    const ouvrir = (plus = {}) => servirRelais({ port: 0, dossier: dp, porteVers: `http://127.0.0.1:${s.port}`, gardeHorloge: false, ...plus });
    porte = await ouvrir(); await porte.suivre();
    assert.equal(porte.relais.dernierActe().id, n());
    await voir([true, false, true], porte);
    await porte.fermer(); porte = null;
    const liste = join(dp, 'retraits-locaux.txt');
    writeFileSync(liste, `${empreinteContenu(C)}  # la loi de mon pays\n`);
    porte = await ouvrir({ retraitsLocaux: liste });
    await voir([true, false, false], porte);   // avant : la page gardée ressortait, avec le texte C
    assert.ok(!surDisque(dp, 'TEXTE-C'));
    await voir([true, false, true]);           // la source, elle, le sert toujours
    // La source redémarre : la même page, la même étiquette.
    await s.fermer(); s = null;
    s = await servirRelais({ port: 0, dossier: d, gardiens: [id(3).publique], gardeHorloge: false });
    assert.equal(await voir([true, false, true]), e3);
    assert.ok(IA.Ada);
  } finally { Date.now = vraieHeure; if (porte) await porte.fermer(); if (s) await s.fermer(); rmSync(d, { recursive: true, force: true }); rmSync(dp, { recursive: true, force: true }); }
});
