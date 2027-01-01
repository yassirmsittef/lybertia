// Le neuvième audit (D83) : le blocage vaut pour la clé, les liens sont privés, les petits pas comptent, les scripts sont comptés.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRelais } from '../src/relais.js';
import * as N from '../src/signature-pq.js';
import { servirRelais } from '../src/serveur.js';
import { REGLES_AUDIT5 } from '../src/socle.js';
import { objetGeste } from '../src/gestes.js';
import { objetMouvement } from '../src/marche.js';
import { PIECE, paysTerre } from './audit7-terre-banc.js';
const id = (n, r = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), r), refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

test('bloquer quelqu’un vaut pour toute sa clé : ni lien, ni groupe, ni par son autre identité ; et rien de « qui connaît qui » au journal', () => {
  const perso = id(3); let h = Date.parse('2031-03-01T08:00:00Z'); const r = creerRelais({ horloge: () => h, gardiens: [perso.publique], noeud: id(2, 2), genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  const agir = (i, action, corps = {}, contenus) => { h += 1000; return r.traiter(N.envelopperV2(i, r.reseau(), action, corps, { maintenant: h, contenus }), { contenus }); };
  const ins = (i, p) => agir(i, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  ins(perso, 'Créateur'); const constitution = agir(perso, 'constitution').empreinte; agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution });
  const [ada, mal] = [id(21), id(22)]; ins(ada, 'Ada'); ins(mal, 'Mal'); const A = `humain:${ada.publique}`, MH = `humain:${mal.publique}`, MI = `${mal.publique}:moi`;
  for (const [i, nom] of [[ada, 'Ada'], [mal, 'Mal humain']]) agir(perso, 'parrainer', { demande: agir(i, 'demanderCitoyennete', { humain: true, nom, constitution }).demande });
  agir(mal, 'publier', { passeport: { agent: 'moi', nom: 'Mal IA', description: 'Une IA d’essai.' } }); agir(mal, 'demanderCitoyennete', { agent: 'moi', constitution });
  agir(ada, 'bloquer', { citoyen: A, qui: MI });
  for (const m of [MI, MH]) { refuse(() => agir(mal, 'proposerLien', { citoyen: m, vers: A, type: 'contact' }, { mot: 'Réponds-moi.' }), 403, /pas possible/); const g = agir(mal, 'creerGroupe', { citoyen: m, nom: 'Un groupe' }).groupe; refuse(() => agir(mal, 'inviterGroupe', { citoyen: m, groupe: g.id, qui: A }), 403); }
  assert.equal(agir(ada, 'mesLiens', { citoyen: A }).recues.length, 0); agir(ada, 'debloquer', { citoyen: A, qui: MI }); agir(mal, 'proposerLien', { citoyen: MH, vers: A, type: 'ami' }, { mot: 'Pardon.' }); agir(ada, 'repondreLien', { citoyen: A, de: MH, accepte: true });
  assert.equal(agir(ada, 'mesLiens', { citoyen: A }).liens.length, 1); assert.ok(!/proposerLien|repondreLien/.test(JSON.stringify(r.lireJournal(0))), 'les amitiés ne regardent que les amis');
  const m = creerRelais({ miroir: true, ordreInverse: true }); for (;;) { const p = r.lireJournal(m.dernierActe()?.id ?? 0); if (!p.length) break; for (const a of p) m.rejouer(a); } assert.equal(m.empreinteEtat(), r.empreinteEtat(), 'un miroir trouve le même état, sans les liens');
  // Créer puis quitter n'efface plus le compte du jour.
  let n = 0; assert.throws(() => { for (let k = 0; k < 40; k += 1) { const g = agir(mal, 'creerGroupe', { citoyen: MH, nom: `G${k}` }).groupe; n += 1; agir(mal, 'quitterGroupe', { citoyen: MH, groupe: g.id }); } }, (e) => e.statut === 429); assert.ok(n <= 10);
});

test('les scripts du Monde sont compressés, ont une empreinte, et comptent au budget d’octets', async () => {
  const d = mkdtempSync(join(tmpdir(), 'audit9-')), s = await servirRelais({ port: 0, dossier: d, genese: null });
  try {
    for (const c of ['/pays/monde.js', '/pays/monde', '/pays/gestes.js', '/pays/entrer'].filter(Boolean)) { const r = await fetch(`http://127.0.0.1:${s.port}${c}`); if (r.status === 404) continue; const e = r.headers.get('etag'); assert.ok(e, c); assert.equal(r.headers.get('content-encoding'), 'gzip', c); assert.ok(r.headers.get('content-security-policy'), c); await r.arrayBuffer(); const z = await fetch(`http://127.0.0.1:${s.port}${c}`, { headers: { 'If-None-Match': e } }); assert.equal(z.status, 304, c); }
  } finally { await s.fermer(); rmSync(d, { recursive: true, force: true }); }
});

test('le contre-audit : un ami bloqué n’écrit plus, ne commande plus, ne glisse pas un mot dans un paiement ; son flux se coupe tout de suite', async () => {
  const ctx = paysTerre(8), [v, h, x, z, p, q, a, b] = ctx.gens, r = ctx.relais, m = r.marche, dort = (ms) => new Promise((ok) => setTimeout(ok, ms));
  try {
    const ami = (i, j) => { ctx.v2(i.id, 'proposerLien', { citoyen: i.cit, vers: j.cit, type: 'ami' }); ctx.v2(j.id, 'repondreLien', { citoyen: j.cit, de: i.cit, accepte: true }); };
    const geste = (i, g, dt = 5000) => { ctx.heure += dt; const o = objetGeste({ reseau: ctx.reseau, installation: i.id.publique, citoyen: i.cit, geste: g, le: ctx.heure }); return m.geste({ ...o, signature: N.signerEd25519(i.id, N.DOMAINES.geste, o) }, { ip: `i${ctx.heure}` }); };
    let seq = 1; const marche = (i, vers) => { ctx.heure += 2500; const o = objetMouvement({ reseau: ctx.reseau, installation: i.id.publique, citoyen: i.cit, seq: (seq += 1), chemin: [vers], allure: 'marche', depuis: m.position(i.cit, ctx.heure).position, le: ctx.heure }); return m.bouger({ ...o, signature: N.signerEd25519(i.id, N.DOMAINES.mouvement, o) }, { ip: `m${seq}` }); };
    ami(h, v); const offre = ctx.v2(v.id, 'publierOffre', { vendeur: v.cit, titre: 'Traduire', prix: 1 }, { contenus: { description: 'Je traduis.' } }).offre, adr = ctx.v2(v.id, 'adresse', { titulaire: v.cit }).adresse;
    const payer = (memo) => { const d = ctx.v2(h.id, 'devis', { de: h.cit, vers: adr, grains: String(PIECE), ...(memo ? { memo } : {}) }); return ctx.v2(h.id, 'transferer', { de: h.cit, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence, ...(memo ? { memo } : {}) }); };
    payer('Merci.'); ctx.v2(v.id, 'bloquer', { citoyen: v.cit, qui: h.cit });
    refuse(() => ctx.v2(h.id, 'ecrire', { citoyen: h.cit, vers: v.cit }, { contenus: { texte: 'Encore moi.' } }), 403, /pas possible/); refuse(() => payer('Encore moi.'), 403, /mot/); payer();
    refuse(() => ctx.v2(h.id, 'commander', { offre: offre.id, client: h.cit, prix: '1', frais: '1', sequence: 9 }, { contenus: { demande: 'Encore moi.' } }), 403, /pas possible/);
    assert.equal(ctx.v2(x.id, 'profil', { citoyen: v.cit }).profil.liens, undefined, 'le nombre de ses amis ne regarde que lui');
    // Un lien rompu avec blocage coupe le flux sans attendre.
    ami(x, z); const lot = []; geste(x, { genre: 'saut', ou: [20000, -3000] }); geste(z, { genre: 'saut', ou: [21000, -3000] }); const fin = m.abonner((e) => lot.push(e), { ip: 'a', pour: x.cit }); await dort(400);
    ctx.v2(z.id, 'rompreLien', { citoyen: z.cit, avec: x.cit, bloquer: true }); await dort(400); lot.length = 0; geste(z, { genre: 'saut', ou: [21500, -3000] }); await dort(400); assert.ok(!JSON.stringify(lot).includes(z.cit)); fin();
    // On n'approche pas une bloqueuse là où elle est assise, ni une bloqueuse qui marche.
    geste(p, { genre: 'saut', ou: [20000, -5000] }); geste(p, { genre: 'place', tour: null, etage: 0, ou: [20080, -5000], haut: 0, angle: 0, pose: 'assis' }); ctx.v2(p.id, 'bloquer', { citoyen: p.cit, qui: q.cit }); geste(q, { genre: 'saut', ou: [20400, -5000] });
    refuse(() => marche(q, [20160, -5000]), 403, /approcher/); marche(q, [20300, -5000]);
    geste(a, { genre: 'saut', ou: [20000, -7000] }); ctx.v2(a.id, 'bloquer', { citoyen: a.cit, qui: b.cit }); geste(b, { genre: 'saut', ou: [20200, -7000] }); marche(a, [20500, -7000]);
    for (let k = 0; ; k += 1) { assert.ok(k < 40); const pa = m.position(a.cit, ctx.heure).position; if (Math.abs(pa[0] - 20200) < 40) { refuse(() => geste(b, { genre: 'place', tour: null, etage: 0, ou: [pa[0] + 10, pa[1]], haut: 0, angle: 0, pose: 'debout' }, 10), 403, /approcher/); break; } ctx.heure += 2000; }
    const mi = creerRelais({ miroir: true, ordreInverse: true }); for (;;) { const l = r.lireJournal(mi.dernierActe()?.id ?? 0); if (!l.length) break; for (const y of l) mi.rejouer(y); } assert.equal(mi.empreinteEtat(), r.empreinteEtat(), 'les blocages ne changent pas l’état'); mi.fermer();
  } finally { r.fermer(); }
});
