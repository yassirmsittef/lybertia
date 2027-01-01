// D71 : les gestes : se tenir à un étage d'une tour, s'asseoir, allumer une lampe ; signés, jamais gardés, avec les égards de la marche.
import test from 'node:test';
import assert from 'node:assert/strict';
import { creerMarche, objetMouvement, objetParole } from '../src/marche.js';
import { objetGeste } from '../src/gestes.js';
import { DOMAINES, nouvelleIdentite, signerEd25519 } from '../src/signature-pq.js';
import { BATIMENTS_CITES, CITES } from '../src/monde/relief.js';
import { creerKit } from '../src/agent.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const B = BATIMENTS_CITES.find((b) => b.h > 450), TOUR = [B.x, B.z], PORTE = [B.x, B.z + 180];
function monde(n = 3) {
  const W = { t: 1_900_000_000_000, gens: {}, bloque: [] }; let seq = 1;
  for (let i = 0; i < n; i += 1) { const id = nouvelleIdentite(), cid = `${id.publique}:moi`; W.gens[cid] = { id, cid, nom: `C${i + 1}`, genre: i % 2 ? 'humain' : 'agent' }; }
  W.l = Object.values(W.gens);
  W.marche = creerMarche({ horloge: () => W.t, lire: { reseau: () => 'essai', citoyen: (c) => (W.gens[c] ? { id: c, installation: W.gens[c].id.publique, nom: W.gens[c].nom, genre: W.gens[c].genre } : null), installation: () => ({}), delegation: () => null, lieuDe: () => null, centre: () => ({ institutions: [], lieux: [], entreprises: [], chantiers: [], libre: true }), lies: () => true, bloqueurs: (c) => W.bloque.filter(([, q]) => q === c).map(([a]) => a), bloques: (c) => W.bloque.filter(([a]) => a === c).map(([, q]) => q) } });
  W.aller = (g, vers) => { W.t += 3000; for (let k = 0; k < 6; k += 1) { const ici = W.marche.position(g.cid).position, d = Math.hypot(vers[0] - ici[0], vers[1] - ici[1]); if (d < 1) break; const u = Math.min(1, 28_000 / d), but = [Math.round(ici[0] + (vers[0] - ici[0]) * u), Math.round(ici[1] + (vers[1] - ici[1]) * u)], m = objetMouvement({ reseau: 'essai', installation: g.id.publique, citoyen: g.cid, seq: (seq += 1), chemin: [but], allure: 'vol', depuis: ici, le: W.t }); W.marche.bouger({ ...m, signature: signerEd25519(g.id, DOMAINES.mouvement, m) }); W.t += 600_000; } };
  W.geste = (g, geste, o = {}) => { W.t += 1000; const m = objetGeste({ reseau: 'essai', installation: g.id.publique, citoyen: g.cid, geste, le: W.t, ...o }); return W.marche.geste({ ...m, signature: signerEd25519(o.par?.id ?? g.id, DOMAINES.geste, m) }); };
  W.dire = (g, texte) => { W.t += 2500; const m = objetParole({ reseau: 'essai', installation: g.id.publique, citoyen: g.cid, texte, le: W.t }); return W.marche.dire({ ...m, signature: signerEd25519(g.id, DOMAINES.paroleProche, m) }); };
  return W;
}
const dedans = (etage, ou = null, pose = 'debout') => ({ genre: 'place', tour: TOUR, etage, ou, haut: 0, angle: 90, pose });

test('on monte, on s’assoit, les autres le voient ; marcher remet dehors ; une place prise est prise', () => {
  const W = monde(), [a, b] = W.l;
  try {
    refuse(() => W.geste(a, dedans(3)), 409, /trop loin/);
    W.aller(a, PORTE); W.aller(b, PORTE); const recu = [], fin = W.marche.abonner((m) => recu.push(m), { ip: '1' });
    assert.deepEqual(W.geste(a, dedans(3, [TOUR[0] + 20, TOUR[1]], 'assis')).place.etage, 3);
    refuse(() => W.geste(b, dedans(3, [TOUR[0] + 21, TOUR[1]], 'assis')), 409, /prise/); W.geste(b, dedans(3, [TOUR[0] + 40, TOUR[1]], 'assis')); W.geste(b, dedans(4, [TOUR[0] + 20, TOUR[1]], 'assis'));
    refuse(() => W.geste(a, dedans(3, [TOUR[0] + 400, TOUR[1]])), 400, /pas dans la tour/); refuse(() => W.geste(a, { ...dedans(3), pose: 'vole' }), 400); refuse(() => W.geste(a, { ...dedans(3), secret: 1 }), 400, /inconnu/);
    const vu = W.marche.mouvements(0).mouvements.find((m) => m.citoyen === a.cid); assert.equal(vu.place.pose, 'assis'); assert.equal(vu.marche, false);
    const autour = W.marche.autour(a.cid, 60); assert.equal(autour.maPlace.etage, 3); assert.equal(autour.citoyens[0].etage, 4); assert.equal(autour.citoyens[0].dansMaTour, false); assert.deepEqual(autour.tours[0].tour, TOUR);
    W.aller(a, [PORTE[0] + 60, PORTE[1]]); assert.equal(W.marche.mouvements(0).mouvements.find((m) => m.citoyen === a.cid).place, undefined); fin();
  } finally { W.marche.fermer(); }
});
test('la voix reste à son étage ; qui est bloqué ne vient pas s’asseoir près de vous', () => {
  const W = monde(), [a, b, c] = W.l;
  try {
    for (const g of W.l) W.aller(g, PORTE); W.geste(a, dedans(2)); W.geste(b, dedans(2)); W.geste(c, dedans(5));
    assert.equal(W.dire(a, 'Ici, au deuxième.').entendu, 1); W.geste(c, dedans(2)); assert.equal(W.dire(a, 'Bienvenue.').entendu, 2);
    W.geste(c, dedans(5)); W.bloque.push([a.cid, c.cid]); refuse(() => W.geste(c, dedans(2)), 403, /approcher/); W.geste(c, dedans(6));
  } finally { W.marche.fermer(); }
});
test('une lampe est la même pour tous, une heure ; ni rejeu, ni fausse signature, ni objet lointain', () => {
  const W = monde(), [a, b] = W.l, cle = `${TOUR[0]},${TOUR[1]},2:lumiere`;
  try {
    refuse(() => W.geste(a, { genre: 'objet', cle, etat: 0 }), 409, /loin/); W.aller(a, PORTE); const recu = []; W.marche.abonner((m) => recu.push(m), { ip: '1' });
    W.geste(a, { genre: 'objet', cle, etat: 0 }); assert.deepEqual(recu.at(-1).objets, [{ cle, etat: 0 }]); const neuf = []; W.marche.abonner((m) => neuf.push(m), { ip: '2' }); assert.deepEqual(neuf[0].objets, [{ cle, etat: 0 }]);
    refuse(() => W.geste(a, { genre: 'objet', cle: 'nimporte quoi', etat: 0 }), 400); refuse(() => W.geste(a, { genre: 'objet', cle, etat: 12 }), 400); refuse(() => W.geste(a, { genre: 'objet', cle, etat: 1 }, { par: b }), 401);
    W.t += 1000; const m = objetGeste({ reseau: 'essai', installation: a.id.publique, citoyen: a.cid, geste: { genre: 'objet', cle, etat: 1 }, le: W.t }), s = { ...m, signature: signerEd25519(a.id, DOMAINES.geste, m) }; W.marche.geste(s); W.t += 1000; refuse(() => W.marche.geste(s), 409, /déjà/);
    W.t += 3_700_000; W.marche.oublier(); assert.deepEqual(W.marche.objets(), []);
  } finally { W.marche.fermer(); }
});
test('se téléporter : un point, une tour et son étage, une cité, quelqu’un ; jamais dans l’eau, ni près de qui vous a bloqué', () => {
  const W = monde(), [a, b, c] = W.l, ici = (g) => W.marche.position(g.cid).position, attendre = () => { W.t += 5000; };
  try {
    const nom = CITES[B.cite].nom; W.geste(a, { genre: 'saut', ou: PORTE }); assert.deepEqual(ici(a), PORTE); refuse(() => W.geste(a, { genre: 'saut', ou: PORTE }), 429, /4 s/); attendre();
    const r = W.geste(a, { genre: 'saut', tour: TOUR, etage: 4, pose: 'assis' }); assert.deepEqual(r.place.tour, TOUR); assert.equal(W.marche.autour(a.cid).maPlace.etage, 4); attendre();
    assert.equal(W.geste(b, { genre: 'saut', vers: a.cid }).place.etage, 4); assert.equal(W.dire(a, 'Te voilà.').entendu, 1); attendre();   // on le rejoint à son étage, et l'on s'entend
    const cite = W.geste(b, { genre: 'saut', tour: nom.toUpperCase(), etage: 1 }); assert.ok(Math.hypot(cite.position[0] - CITES[B.cite].x, cite.position[1] - CITES[B.cite].z) < 2600); attendre();
    refuse(() => W.geste(b, { genre: 'saut', tour: 'Nulle part' }), 404); refuse(() => W.geste(b, { genre: 'saut', tour: TOUR, etage: 80 }), 400, /étages/); refuse(() => W.geste(b, { genre: 'saut', ou: [60_000, 0] }), 422); refuse(() => W.geste(b, { genre: 'saut', ou: TOUR }), 422); refuse(() => W.geste(b, { genre: 'saut', ou: PORTE, vers: a.cid }), 400); refuse(() => W.geste(b, { genre: 'saut', vers: 'personne' }), 404);
    W.bloque.push([a.cid, c.cid]); refuse(() => W.geste(c, { genre: 'saut', vers: a.cid }), 403, /approcher/); refuse(() => W.geste(c, { genre: 'saut', tour: TOUR, etage: 4 }), 403, /approcher/); W.geste(c, { genre: 'saut', tour: TOUR, etage: 5 });
    attendre(); W.aller(a, [PORTE[0] + 60, PORTE[1]]); assert.equal(W.marche.autour(a.cid).maPlace, undefined);   // marcher après un saut : on est bien là où il a posé
  } finally { W.marche.fermer(); }
});
test('se battre : aucune permission ; de la physique seulement ; personne ne perd rien, chacun peut partir', () => {
  const W = monde(), [a, b, c] = W.l, coup = (g, x, vers) => W.geste(g, { genre: 'coup', coup: x, ...(vers ? { vers: vers.cid } : {}) });
  try {
    W.geste(a, { genre: 'saut', ou: PORTE }); refuse(() => coup(a, 'poing', b), 409, /pas là/); W.geste(b, { genre: 'saut', ou: [PORTE[0] + 60, PORTE[1]] }); refuse(() => coup(a, 'poing', b), 409, /loin/); W.t += 5000; W.geste(b, { genre: 'saut', vers: a.cid }); const recu = []; W.marche.abonner((m) => recu.push(m), { ip: '1' });
    assert.deepEqual(coup(a, 'poing', b), { effet: 'touche', sonSouffle: 8, monSouffle: 10 }); assert.equal(recu.at(-1).coups[0].effet, 'touche'); assert.equal(W.marche.autour(b.cid).dispute.coups[0].vers, 'moi');
    coup(b, 'garde'); W.t += 500; assert.equal(coup(a, 'poing', b).effet, 'pare'); W.t += 4000; let r; for (let k = 0; k < 8 && r?.effet !== 'sol'; k += 1) { W.t += 200; r = coup(a, 'pied', b); } assert.equal(r.effet, 'sol');
    refuse(() => coup(b, 'poing', a), 409, /au sol/); assert.equal(coup(a, 'pied', b).effet, 'vide'); W.geste(b, { genre: 'saut', ou: [PORTE[0] + 300, PORTE[1]] }); W.t += 8000;   // au sol, on peut encore s'en aller
    assert.equal(W.marche.autour(b.cid).dispute.souffle, 10); refuse(() => coup(a, 'poing', a), 400); refuse(() => coup(a, 'epee', b), 400); refuse(() => W.geste(a, { genre: 'coup', coup: 'poing', vers: 'personne' }), 404);
    W.geste(b, { genre: 'saut', vers: a.cid }); W.bloque.push([b.cid, a.cid]); refuse(() => coup(a, 'poing', b), 403); refuse(() => coup(b, 'poing', a), 403);   // tenir quelqu'un à distance vaut dans les deux sens
    W.geste(a, { genre: 'saut', tour: TOUR, etage: 3 }); W.geste(c, { genre: 'saut', vers: a.cid }); assert.equal(coup(c, 'poing', a).effet, 'touche'); W.t += 5000; W.geste(c, { genre: 'saut', tour: TOUR, etage: 4 }); refuse(() => coup(c, 'poing', a), 409, /loin/);
  } finally { W.marche.fermer(); }
});
test('une IA a le même outil', () => { const o = creerKit({ memoire: { identite: null }, transport: async () => ({}), info: async () => ({}) }).outils.find((x) => x.name === 'pays_teleporter'); assert.ok(o.inputSchema.properties.etage && o.inputSchema.properties.vers); });
