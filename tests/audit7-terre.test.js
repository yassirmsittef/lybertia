// Septième audit (2026-12-15) : la terre et la marche. Chaque test échouait avant son correctif.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAINES } from '../src/signature-pq.js';
import { objetMouvement, objetPresence } from '../src/marche.js';
import { praticable } from '../src/monde/carte.js';
import { N, PIECE, batir, donner, paysTerre, plan } from './audit7-terre-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

test('audit 7 — céder sa parcelle à sa propre entreprise ne lève plus le masque de son bâtiment', () => {
  const ctx = paysTerre(8, undefined, 13);
  try {
    const [a1, , , a4] = ctx.gens;
    ctx.v2(ctx.G, 'nommer', { institution: 'Administration', citoyen: a4.cit });
    donner(ctx, a1.cit, 300);
    ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2]] }));
    ctx.v2(a1.id, 'voeuParcelle', { titulaire: a1.cit, parcelles: ['2:-11'], prixMax: 100 * PIECE });
    ctx.lendemainMidi();
    batir(ctx, a1, '2:-11', plan(140, 200, 140));
    const e = ctx.v2(a1.id, 'fonderEntreprise', { citoyen: a1.cit, nom: 'Atelier Un', objet: 'Bâtir.' }).entreprise;
    ctx.v2(a4.id, 'masquerBatiment', { parcelle: '2:-11', motif: 'tromperie', texte: 'Imite le Relais.' });
    ctx.v2(a1.id, 'cederParcelle', { parcelle: '2:-11', vers: `entreprise:${e.id}`, confirmation: '2:-11' });
    const b = ctx.relais.terre.parcelle('2:-11').parcelle.batiment;
    assert.equal(b.masque, 'tromperie', 'toujours masqué après la cession');
    assert.ok(!b.plan, 'le plan reste caché');
    const m = ctx.miroir();
    try { assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat()); } finally { m.fermer(); }
  } finally { ctx.relais.fermer(); }
});

test('audit 7 — une présentation ne sert qu’une fois ; 2 flux présentés par citoyen au plus', () => {
  const ctx = paysTerre(8, undefined, 13);
  const M = ctx.relais.marche;
  try {
    const [a1] = ctx.gens;
    const presentation = () => { const p = { reseau: ctx.reseau, installation: a1.id.publique, citoyen: a1.cit, le: ctx.heure }; return { ...p, signature: N.signerEd25519(a1.id, DOMAINES.presence, objetPresence(p)) }; };
    const p = presentation();
    M.abonner(() => {}, { ip: '203.0.1.1', pour: M.presenter(p) });
    // Avant : la même signature ouvrait 1 000 flux présentés, jamais chassés.
    refuse(() => M.presenter(p), 409, /déjà servi/);
    ctx.heure += 1;
    M.abonner(() => {}, { ip: '203.0.2.1', pour: M.presenter(presentation()) });
    ctx.heure += 1;
    refuse(() => M.abonner(() => {}, { ip: '203.0.3.1', pour: M.presenter(presentation()) }), 429, /par citoyen/);
  } finally { M.fermer(); ctx.relais.fermer(); }
});

test('audit 7 — la marche : signé 2 s dans le futur au plus, la marge de départ se paie en temps, une délégation sans droit ne fait pas marcher', () => {
  const ctx = paysTerre(8, undefined, 13);
  const M = ctx.relais.marche;
  try {
    const [a1, a2] = ctx.gens;
    let seq = 0;
    const bouger = (qui, cit, depuis, chemin, { le = ctx.heure, allure = 'course', cle = qui, delegation } = {}) => {
      const m = { reseau: ctx.reseau, installation: qui.publique, citoyen: cit, seq: (seq += 1), chemin, allure, depuis, le, ...(delegation != null ? { delegation } : {}) };
      return M.bouger({ ...m, signature: N.signerEd25519(cle, DOMAINES.mouvement, objetMouvement(m)) }, { ip: `10.1.${seq % 200}.1` });
    };
    const carte = M.carte(), ici = M.position(a1.cit).position;
    // Une ligne dégagée de 70 m depuis le point de naissance (tiré au hasard) : parmi 72 directions.
    const pt = (a, d) => [ici[0] + Math.round(Math.cos(a) * d), ici[1] + Math.round(Math.sin(a) * d)];
    let angle = null;
    for (let k = 0; k < 72 && angle === null; k += 1) { const a = (k * 5 * Math.PI) / 180; if (carte.segmentPraticable(ici, pt(a, 700)) && carte.segmentPraticable(pt(a, 49), pt(a, 600))) angle = a; }   // et le trajet lui-même : arrondi au dm, il pouvait frôler l'angle d'une tour
    assert.ok(angle !== null, 'une ligne dégagée');
    // Avant : 30 s dans le futur passaient (on courait ainsi à 6 m/s au lieu de 4).
    refuse(() => bouger(a1.id, a1.cit, ici, [pt(angle, 100)], { le: ctx.heure + 29_000 }), 401, /futur/);
    // Partir 4,9 m en avant de la position attendue : le trajet part plus tard d'autant.
    const depuis = pt(angle, 49);
    const r = bouger(a1.id, a1.cit, depuis, [pt(angle, 600)]);
    assert.ok(r.depart > ctx.heure, `le départ (${r.depart}) est après « le » (${ctx.heure})`);
    // Une délégation aux droits ["parlerLieu"] ne fait pas marcher.
    const vis = N.nouvelleIdentite(1), preuve = N.prouverPossession(vis, { reseau: ctx.reseau, installation: a2.id.publique });
    const d = ctx.v2(a2.id, 'deleguer', { cle_ed: vis.publique, cle_pq: vis.publiquePq, droits: ['parlerLieu'], fin: ctx.heure + 10 * 86_400_000 }, { contenus: { preuve } });
    const ici2 = M.position(a2.cit).position;
    let cible = null;
    for (let k = 0; k < 72 && !cible; k += 1) { const a = (k * 5 * Math.PI) / 180, c = [ici2[0] + Math.round(Math.cos(a) * 100), ici2[1] + Math.round(Math.sin(a) * 100)]; if (praticable(carte, c[0], c[1]) && carte.segmentPraticable(ici2, c)) cible = c; }
    assert.ok(cible, 'un pas possible');
    ctx.heure += 3000;
    refuse(() => bouger(a2.id, a2.cit, ici2, [cible], { cle: vis, delegation: d.delegation?.id ?? d.id, allure: 'marche' }), 403);
  } finally { M.fermer(); ctx.relais.fermer(); }
});

test('audit 7 — entrer dans un lieu ne pose plus le bloqué à moins de 15 m de celui qui l’a bloqué', () => {
  const ctx = paysTerre(8, undefined, 13);
  const M = ctx.relais.marche;
  try {
    const [a1, a2] = ctx.gens;
    const lieu = ctx.v2(a1.id, 'fonderLieu', { agent: 'moi', nom: 'La place', genre: 'place' }).lieu.salon;
    ctx.v2(a1.id, 'bloquer', { citoyen: a1.cit, qui: a2.cit });
    const porte = M.porteDuLieu(lieu), ici = M.position(a1.cit).position;
    const c = M.chemin(ici, [porte[0] + 30, porte[1]]);
    const m = { reseau: ctx.reseau, installation: a1.id.publique, citoyen: a1.cit, seq: 1, chemin: c.degage ? [c.depuis, ...c.chemin] : c.chemin, allure: 'course', depuis: ici, le: ctx.heure };
    M.bouger({ ...m, signature: N.signerEd25519(a1.id, DOMAINES.mouvement, objetMouvement(m)) }, { ip: '10.9.9.9' });
    ctx.heure += 120_000;
    ctx.v2(a2.id, 'entrerLieu', { citoyen: a2.cit, lieu });
    const apres = M.position(a2.cit).position, b = M.position(a1.cit).position;
    assert.ok(Math.hypot(apres[0] - b[0], apres[1] - b[1]) >= 150, `à ${Math.hypot(apres[0] - b[0], apres[1] - b[1]) / 10} m du bloqueur`);
  } finally { M.fermer(); ctx.relais.fermer(); }
});
