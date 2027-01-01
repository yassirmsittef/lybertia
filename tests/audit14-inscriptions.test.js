// Huitième audit (24 décembre 2026) : une seule machine n'empêche plus les autres d'entrer.
//   Avant, les inscriptions avaient un petit plafond pour tout le Pays (120 par heure), et une enveloppe fausse y comptait : une machine le
//   remplissait en quelques secondes, et plus personne ne s'inscrivait, le créateur compris, tant qu'elle continuait.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { envelopper, nouvellesCles } from '../src/signature.js';
import { LIMITES_RESEAU, limitesDurables, servirRelais } from '../src/serveur.js';

const avecLimites = async (l, f) => { const avant = { ...LIMITES_RESEAU }; Object.assign(LIMITES_RESEAU, l); try { return await f(); } finally { for (const k of Object.keys(LIMITES_RESEAU)) delete LIMITES_RESEAU[k]; Object.assign(LIMITES_RESEAU, avant); } };
const LARGES = { ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 };
const avecRelais = async (options, f) => { const d = mkdtempSync(join(tmpdir(), 'audit14-ins-')); let s; try { s = await servirRelais({ port: 0, dossier: d, gardeHorloge: false, proxy: true, ...options }); return await f(s); } finally { await s?.fermer(); rmSync(d, { recursive: true, force: true }); } };
const poster = async (s, ip, e) => { const r = await fetch(`http://127.0.0.1:${s.port}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(e) }); return { statut: r.status, ...(await r.json()) }; };
let n = 0;
const inscrire = (s, ip, cles = nouvellesCles(), pseudo = `p${n += 1}`) => poster(s, ip, envelopper(cles, 'inscrire', { pseudo }, Date.now()));

test('une enveloppe fausse ou refusée ne prend la place de personne', () => avecLimites({ ...LARGES, inscriptionsParHeure: 3 }, () => avecRelais({}, async (s) => {
  for (let k = 0; k < 6; k += 1) { const e = envelopper(nouvellesCles(), 'inscrire', { pseudo: `faux${k}` }, Date.now()); assert.equal((await poster(s, '198.51.100.7', { ...e, signature: envelopper(nouvellesCles(), 'inscrire', { pseudo: 'autre' }, Date.now()).signature })).statut, 401); }
  const moi = nouvellesCles();
  assert.equal((await inscrire(s, '198.51.100.7', moi, 'le premier')).statut, 200);
  for (let k = 0; k < 4; k += 1) assert.equal((await inscrire(s, '198.51.100.7', nouvellesCles(), 'le premier')).statut, 409, 'un pseudonyme déjà pris');
  assert.equal((await inscrire(s, '198.51.100.7')).statut, 200);
  assert.equal((await inscrire(s, '198.51.100.7')).statut, 200);
  const r = await inscrire(s, '198.51.100.7');
  assert.equal(r.statut, 429); assert.match(r.erreur, /depuis votre adresse ou votre réseau/);
  assert.equal((await inscrire(s, '198.51.100.8')).statut, 200, 'sa voisine entre');
})));

test('un réseau entier a son plafond ; la seconde moitié du plafond du Pays reste aux réseaux calmes', () => avecLimites({ ...LARGES, inscriptionsParHeure: 4, inscriptionsParReseauHeure: 10, inscriptionsReseauCalme: 3, inscriptionsGlobalesParHeure: 12 }, () => avecRelais({}, async (s) => {
  // Une ferme de 200 adresses dans un même réseau : elle entre jusqu'à la moitié du plafond du Pays, puis plus du tout.
  const ferme = [];
  for (let k = 0; k < 20; k += 1) ferme.push((await inscrire(s, `203.0.113.${k + 1}`)).statut);
  assert.equal(ferme.filter((x) => x === 200).length, 6, ferme.join(' '));
  // Pendant ce temps, six autres réseaux entrent.
  for (let k = 0; k < 6; k += 1) assert.equal((await inscrire(s, `198.51.${100 + k}.9`)).statut, 200, `réseau ${k}`);
  // Le plafond du Pays est atteint : tout le monde attend, et le message dit pourquoi.
  const r = await inscrire(s, '192.0.2.5');
  assert.equal(r.statut, 429); assert.match(r.erreur, /Le Pays reçoit trop d’inscriptions/);
})));

test('un gardien s’inscrit même quand le plafond du Pays est atteint', async () => {
  const gardien = nouvellesCles();
  await avecLimites({ ...LARGES, inscriptionsGlobalesParHeure: 2, inscriptionsReseauCalme: 100 }, () => avecRelais({ gardiens: [gardien.publique] }, async (s) => {
    for (const ip of ['198.51.100.1', '198.51.101.1']) assert.equal((await inscrire(s, ip)).statut, 200);
    assert.equal((await inscrire(s, '198.51.102.1')).statut, 429);
    assert.equal((await inscrire(s, '198.51.103.1', gardien, 'gardien')).statut, 200);
    // Une fausse enveloppe à son nom ne passe pas pour autant.
    const e = envelopper(nouvellesCles(), 'inscrire', { pseudo: 'ruse' }, Date.now());
    assert.equal((await poster(s, '198.51.104.1', { ...e, installation: gardien.publique })).statut, 401);
  }));
});

test('les comptes : par adresse, par réseau, par heure et par jour ; le jour se garde, l’heure s’efface', () => {
  const d = limitesDurables(null), L = { inscriptionsParHeure: 3, inscriptionsParReseauHeure: 8, inscriptionsReseauCalme: 2, inscriptionsGlobalesParHeure: 1000, inscriptionsGlobalesParJour: 20 };
  try {
    assert.equal(d.inscriptions.place('2001:db8:1::1', L), null);
    for (let k = 0; k < 3; k += 1) d.inscriptions.inscrit('2001:db8:1::1');
    assert.equal(d.inscriptions.place('2001:db8:1::1', L), 'adresse');
    assert.equal(d.inscriptions.place('2001:db8:1::2', L), null, 'une autre adresse du même réseau');
    for (let k = 2; k < 7; k += 1) d.inscriptions.inscrit(`2001:db8:1::${k}`);
    assert.equal(d.inscriptions.place('2001:db8:1:ffff::9', L), 'adresse', 'le même réseau (/48), une adresse neuve : le plafond du réseau');
    assert.equal(d.inscriptions.place('2001:db8:2::1', L), null);
    for (let k = 0; k < 2; k += 1) d.inscriptions.inscrit('2001:db8:3::1');   // 10 dans le jour : la moitié
    assert.equal(d.inscriptions.place('2001:db8:3::1', L), 'pays', 'passé la moitié du jour, un réseau qui a déjà 2 inscriptions attend');
    assert.equal(d.inscriptions.place('2001:db8:4::1', L), null, 'un réseau calme entre');
    for (let k = 0; k < 10; k += 1) d.inscriptions.inscrit(`2001:db8:${100 + k}::1`);
    assert.equal(d.inscriptions.place('2001:db8:5::1', L), 'pays');
    // Le vidage de chaque minute enlève les heures passées des adresses et des réseaux, mais garde un jour le total du Pays.
    d.vider(Date.now() + 1);
    assert.equal(d.inscriptions.place('2001:db8:1::1', { ...L, inscriptionsGlobalesParJour: 1000 }), null);
    assert.equal(d.inscriptions.place('2001:db8:1::1', L), 'pays');
  } finally { d.fermer(); }
});
