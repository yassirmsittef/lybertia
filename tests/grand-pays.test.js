// D60 : un pays grand et libre (src/monde/relief.js), et des travaux votés par les citoyens (src/travaux.js), règles 13.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { BORNE_DM, creerCarte, distanceEauCm, praticable } from '../src/monde/carte.js';
import { LONGUEUR_VOL_DM, chercherChemin, validerChemin } from '../src/monde/chemins.js';
import { BATIMENTS_CITES, CITES, LACS, NATURE, PLAINE_DM, PONTS, altitudeCm, citeEn, emprisePont, milieu, natureAvec, pontEn, pontPour, quartierDansLaPlaine, rive, terreFermeDm } from '../src/monde/relief.js';
import { LIMITES_TRAVAUX } from '../src/travaux.js';
import { JOUR, journalComplet, paysTerre } from './audit7-terre-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const libre = creerCarte({ nature: NATURE });

test('le relief est le même partout : une empreinte figée, en entiers', () => {
  const h = createHash('sha256');
  let n = 0;
  for (let x = -47_500; x <= 47_500; x += 950) for (let z = -47_500; z <= 47_500; z += 950) { const a = altitudeCm(x, z); assert.ok(Number.isSafeInteger(a)); h.update(`${a};${milieu(x, z).genre};`); n += 1; }
  assert.equal(n, 10_201);
  // ⚠️ Cette empreinte ne change plus une fois le vrai pays né : une autre géographie serait une autre version de la carte.
  assert.equal(h.digest('hex').slice(0, 32), 'c4b40db95ac55a5de4305fa14582edc1');
});

test('la mer tout autour, une plaine plate au milieu, des montagnes, des lacs et cinq cités', () => {
  for (const [x, z] of [[BORNE_DM, 0], [-BORNE_DM, 0], [0, BORNE_DM], [0, -BORNE_DM], [BORNE_DM, BORNE_DM]]) assert.ok(terreFermeDm(x, z) < 0, `${x},${z} est en mer`);
  for (let a = 0; a < 40; a += 1) { const x = Math.round(Math.cos(a) * (PLAINE_DM - 300)), z = Math.round(Math.sin(a) * (PLAINE_DM - 300)); if (distanceEauCm(x * 10, z * 10) >= 0) assert.equal(altitudeCm(x, z), 0); }
  const genres = new Set();
  for (let x = -44_000; x <= 44_000; x += 800) for (let z = -44_000; z <= 44_000; z += 800) genres.add(milieu(x, z).genre);
  for (const g of ['mer', 'fleuve', 'plage', 'foret', 'prairie', 'plaine', 'montagne', 'neige', 'lac', 'cite']) assert.ok(genres.has(g), `il y a : ${g}`);
  for (const l of LACS) assert.equal(milieu(l.x, l.z).nom, l.nom);
  for (const c of CITES) { assert.equal(citeEn(c.x, c.z), c); assert.equal(altitudeCm(c.x, c.z), c.niveau); assert.ok(praticable(libre, c.x, c.z), `${c.nom} : sa place est libre`); }
  assert.ok(BATIMENTS_CITES.length > 1500); CITES.forEach((c, k) => assert.ok(BATIMENTS_CITES.filter((b) => b.cite === k).length > 200, c.nom));
  // Deux bâtiments ne se touchent jamais, et aucun ne sort de sa ville (D111).
  for (const [k, b] of BATIMENTS_CITES.entries()) { const c = CITES[b.cite]; assert.ok(Math.hypot(b.x - c.x, b.z - c.z) < c.rayon + 200, `${c.nom}, ${k}`); for (let q = k + 1; q < BATIMENTS_CITES.length; q += 1) { const d = BATIMENTS_CITES[q]; if (d.cite !== b.cite) break; assert.ok(Math.abs(b.x - d.x) >= (b.l + d.l) / 2 || Math.abs(b.z - d.z) >= (b.p + d.p) / 2, `${c.nom} : ${k} et ${q}`); } }
  for (const b of BATIMENTS_CITES) { assert.ok(!praticable(libre, b.x, b.z)); assert.equal(altitudeCm(b.x, b.z), CITES[b.cite].niveau); }
});

test('on va partout, sauf dans l’eau et dans les murs ; une carte d’avant ne change pas', () => {
  for (const [x, z] of [[9000, -9000], [-24_000, 18_000], [20_000, 12_000], [-27_000, -25_000]]) { assert.ok(praticable(libre, x, z), `${x},${z}`); assert.ok(!praticable(creerCarte(), x, z)); }
  assert.ok(!praticable(libre, 46_000, 0)); assert.ok(!praticable(libre, LACS[0].x, LACS[0].z));
  const p = PONTS[0];
  assert.ok(distanceEauCm(p.x * 10, p.z * 10) < 0 && pontEn(p.x, p.z) && praticable(libre, p.x, p.z), 'le pont passe le fleuve');
  assert.notEqual(rive(0, 0), rive(0, 4000));
  assert.ok(pontPour([0, 0], [0, 4000]));
});

test('la marche loin, par étapes et par les ponts ; le vol, trois kilomètres au plus', () => {
  for (const cible of [[9000, 7000], [-26_000, 4000], [CITES[4].x, CITES[4].z], [12_000, -20_000]]) {
    let ici = [0, 300], n = 0;
    for (; n < 200; n += 1) {
      const c = chercherChemin(libre, ici, cible);
      assert.ok(c.ok, `${ici} vers ${cible} : ${c.raison}`);
      const v = validerChemin(libre, c.depuis, c.chemin); assert.ok(v.ok, v.raison);
      ici = c.chemin.at(-1);
      if (!c.suite) break;
    }
    assert.deepEqual(ici, cible, `arrivé en ${n + 1} étapes`);
  }
  const vol = chercherChemin(libre, [0, 300], [20_000, 12_000], { allure: 'vol' });
  assert.ok(vol.ok && !vol.suite && validerChemin(libre, vol.depuis, vol.chemin, 'vol').ok);
  const loin = chercherChemin(libre, [0, 300], [CITES[0].x, CITES[0].z], { allure: 'vol' });
  assert.ok(loin.ok && loin.suite && loin.longueur <= LONGUEUR_VOL_DM);
  assert.ok(!validerChemin(libre, [0, 300], [[46_000, 0]], 'vol').ok);
  assert.ok(!validerChemin(libre, [0, 300], [[LACS[1].x, LACS[1].z]], 'vol').ok, 'on ne se pose pas dans un lac');
  assert.ok(!validerChemin(creerCarte(), [0, 300], [[100, 300]], 'vol').ok, 'avant les règles 13, personne ne vole');
});

test('les quartiers ne s’ouvrent que dans la plaine', () => {
  assert.ok(quartierDansLaPlaine(3, -3)); assert.ok(quartierDansLaPlaine(-9, 5)); assert.ok(!quartierDansLaPlaine(12, 0)); assert.ok(!quartierDansLaPlaine(9, 9));
});

test('les travaux : votés, bâtis à la main, à tous ; le miroir trouve la même chose', () => {
  const ctx = paysTerre(8), [a, b] = ctx.gens, agir = (qui, t) => ctx.v2(qui.id, 'aiderTravaux', { citoyen: qui.cit, travaux: t });
  const liste = () => ctx.v2(a.id, 'travaux').travaux;
  // Les refus, dès la proposition.
  refuse(() => ctx.proposer('travaux', { genre: 'tunnel', nom: 'T', x: 500, z: 500 }), 400, /genre parmi/);
  refuse(() => ctx.proposer('travaux', { genre: 'parc', nom: 'P', x: 50, z: 50, taille: 20 }), 409, /Centre/);
  refuse(() => ctx.proposer('travaux', { genre: 'parc', nom: 'P', x: 500, z: -500, taille: 500 }), 400, /taille de 10 à 80/);
  refuse(() => ctx.proposer('travaux', { genre: 'parc', nom: 'P', x: 4700, z: 0, taille: 20 }), 409, /mer/);
  refuse(() => ctx.proposer('travaux', { genre: 'monument', nom: 'M', x: CITES[0].x / 10, z: CITES[0].z / 10, taille: 50 }), 409, /cité/);
  refuse(() => ctx.proposer('travaux', { genre: 'route', nom: 'R', x: 500, z: -500, x2: 500, z2: 800 }), 409, /impossible/);
  refuse(() => ctx.proposer('travaux', { genre: 'pont', nom: 'Pont', x: 700, z: -900 }), 409, /sur le fleuve/);
  refuse(() => ctx.proposer('travaux', { genre: 'parc', nom: 'P', x: 5000, z: 0, taille: 20 }), 400, /mètres entiers/);
  // Un parc : voté, puis bâti, une journée par installation et par jour.
  const vote = ctx.voter(ctx.proposer('travaux', { genre: 'parc', nom: 'Le parc des Aurores', x: 700, z: -900, taille: 20 }));
  assert.equal(vote.etat, 'appliquee');
  let [parc] = liste();
  assert.deepEqual([parc.genre, parc.nom, parc.etat, parc.x, parc.z, parc.journees], ['parc', 'Le parc des Aurores', 'chantier', 7000, -9000, { faites: 0, demandees: 4 }]);
  agir(a, parc.id);
  refuse(() => agir(a, parc.id), 409, /déjà donné votre journée/);
  refuse(() => ctx.v2(a.id, 'aiderTravaux', { citoyen: b.cit, travaux: parc.id }), 403);
  agir(b, parc.id); agir(ctx.gens[2], parc.id);
  assert.equal(agir(ctx.gens[3], parc.id).fini, true);
  refuse(() => agir(ctx.gens[4], parc.id), 409, /déjà fini/);
  refuse(() => ctx.proposer('travaux', { genre: 'place', nom: 'P', x: 710, z: -900, taille: 20 }), 409, /déjà là/);
  // Un pont : on ne le passe qu'une fois fini.
  const eau = [4000, null];
  for (let z = 1500; z < 3500; z += 10) if (distanceEauCm(eau[0] * 10 + 24_000, z * 10) < -300) { eau[1] = z; break; }
  const ici = { x: eau[0] + 2400, z: eau[1] + 300 }, e = emprisePont(ici.x, ici.z);
  assert.ok(e, 'un endroit du fleuve sans pont');
  ctx.voter(ctx.proposer('travaux', { genre: 'pont', nom: 'Le pont des Voix', x: ici.x / 10, z: ici.z / 10 }));
  const pont = liste().find((x) => x.genre === 'pont');
  const passe = () => validerChemin(creerCarte({ nature: natureAvec(liste().filter((x) => x.etat === 'fini')) }), [e.x, e.z1 - 30], [[e.x, e.z0 + 30]]).ok;
  assert.equal(passe(), false);
  for (let j = 0; j < 2; j += 1) { for (const g of ctx.gens.slice(0, 6)) agir(g, pont.id); ctx.heure += JOUR; }
  assert.equal(liste().find((x) => x.genre === 'pont').etat, 'fini');
  assert.equal(passe(), true);
  // Retirer par un vote ; un chantier que personne ne finit est abandonné.
  ctx.voter(ctx.proposer('travaux', { retirer: parc.id }));
  assert.ok(!liste().some((x) => x.id === parc.id));
  refuse(() => ctx.proposer('travaux', { retirer: parc.id }), 409, /n’est plus là/);
  ctx.voter(ctx.proposer('travaux', { genre: 'monument', nom: 'La Flamme', x: -700, z: -700, taille: 60 }));
  assert.equal(liste().length, 2);
  ctx.heure += (LIMITES_TRAVAUX.abandonJours + 1) * JOUR; ctx.relais.menage();
  assert.equal(liste().length, 1);
  const m = ctx.miroir();
  assert.equal(m.empreinte().racine, ctx.relais.empreinte().racine);
  assert.deepEqual(m.pays.publique().travaux, ctx.relais.pays.publique().travaux);
  assert.ok(journalComplet(ctx.relais).length > 0);
});

test('un quartier qui s’ouvre efface les ouvrages à sa place ; avant les règles 13, rien de tout cela n’existe', () => {
  const ctx = paysTerre(8);
  ctx.voter(ctx.proposer('travaux', { genre: 'parc', nom: 'Le jardin d’avant', x: 60, z: -250, taille: 15 }));
  ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2]] }));
  assert.equal(ctx.relais.pays.publique().travaux.length, 0);
  refuse(() => ctx.proposer('travaux', { genre: 'parc', nom: 'P', x: 60, z: -250, taille: 15 }), 409, /est ouvert/);
  const vieux = paysTerre(8, undefined, 12);
  refuse(() => vieux.v2(vieux.gens[0].id, 'travaux'), 404);
  refuse(() => vieux.proposer('travaux', { genre: 'parc', nom: 'P', x: 700, z: -900, taille: 15 }), 409, /règles 13/);
});
