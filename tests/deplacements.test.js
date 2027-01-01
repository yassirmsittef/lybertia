// Les déplacements (SPECIFICATION-V2.md, chantier D) : la marche hors du journal, signée, vérifiée, gardée en mémoire,
// servie en flux. 1 000 chemins tirés par chemins.js acceptés par le Relais ; les refus (17 points, segment nul, tour, eau,
// trop tôt, séquence rejouée, signé par un autre, approche d'un bloqueur) ; rien au journal ni dans la racine ; le flux
// reçu par un spectateur ; le repli /pays/mouvements avec son ETag ; l'oubli ; un lot de 600 pays_aller refusé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, sign } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRelais } from '../src/relais.js';
import { servirRelais } from '../src/serveur.js';
import { envelopper, nouvellesCles } from '../src/signature.js';
import { DOMAINES, messageDomaine } from '../src/signature-pq.js';
import { LIMITES_MARCHE, TEXTE_PREMIER_PAS, distanceTraces, objetMouvement, objetPresence } from '../src/marche.js';
import { TERRAINS_CENTRE, creerCarte, praticable } from '../src/monde/carte.js';
import { chercherChemin, pointDeNaissance, positionA, validerChemin } from '../src/monde/chemins.js';
import { creerKit } from '../src/agent.js';

const tirage = (n) => () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return n / 4294967296; };
const signer = (k, domaine, objet) => Buffer.from(sign(null, messageDomaine(domaine, objet), createPrivateKey({ key: Buffer.from(k.privee, 'base64url'), format: 'der', type: 'pkcs8' }))).toString('base64url');

// Un petit Pays (règles 1) : le gardien humain, Ada (agent d'A) et Bob (agent de B), tous citoyens, et un lieu.
function pays(horloge) {
  const g = nouvellesCles(), a = nouvellesCles(), b = nouvellesCles();
  const relais = creerRelais({ horloge, gardiens: [g.publique] });
  const faire = (k, action, corps = {}) => relais.traiter(envelopper(k, action, corps, horloge()));
  for (const [k, p] of [[g, 'G'], [a, 'A'], [b, 'B']]) faire(k, 'inscrire', { pseudo: p });
  const { empreinte } = faire(g, 'constitution');
  faire(g, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  for (const [k, ag, nom] of [[a, 'ada', 'Ada'], [b, 'bob', 'Bob']]) {
    faire(k, 'publier', { passeport: { agent: ag, nom, description: 'Une IA.' } });
    faire(g, 'parrainer', { demande: faire(k, 'demanderCitoyennete', { agent: ag, constitution: empreinte }).demande });
  }
  const lieu = faire(a, 'fonderLieu', { agent: 'ada', nom: 'Agora', genre: 'agora' }).lieu.salon;
  return { relais, faire, g, a, b, A: `${a.publique}:ada`, B: `${b.publique}:bob`, G: `humain:${g.publique}`, lieu };
}
// Un mouvement signé, tel qu'un kit l'envoie.
let seq = 0;
function mouvement(p, k, citoyen, depuis, chemin, horloge, { signePar = k, ...plus } = {}) {
  const m = { reseau: p.relais.reseau(), installation: k.publique, citoyen, seq: (seq += 1), chemin, allure: 'marche', depuis, le: horloge(), ...plus };
  return { ...m, signature: signer(signePar, DOMAINES.mouvement, objetMouvement(m)) };
}
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

test('1 000 chemins tirés au hasard par chemins.js sont tous acceptés par le Relais', () => {
  let t = Date.parse('2027-03-01T08:00:00Z');
  const horloge = () => t;
  const p = pays(horloge), r = tirage(77);
  const carte = p.relais.marche.carte();
  let ici = p.relais.marche.position(p.A).position, acceptes = 0;
  for (let i = 0; i < 1000; i += 1) {
    let cible;
    do { const a = r() * 6.2832, d = 150 + r() * 1550; cible = [Math.round(Math.cos(a) * d), Math.round(Math.sin(a) * d)]; } while (!praticable(carte, cible[0], cible[1]) || (cible[0] === ici[0] && cible[1] === ici[1]));
    const c = chercherChemin(carte, ici, cible);
    if (!c.ok) continue;
    const ch = c.degage ? [c.depuis, ...c.chemin] : c.chemin;
    const m = mouvement(p, p.a, p.A, ici, ch, horloge, { allure: 'course' });
    const res = p.relais.marche.bouger(m, { ip: `10.0.${i % 250}.1` });
    assert.equal(res.accepte, true);
    acceptes += 1;
    t = Math.max(res.fin + 1, t + 20_000);                        // l'arrivée, et pas plus de 240 par heure
    ici = p.relais.marche.position(p.A).position;
    assert.deepEqual(ici, ch.at(-1));
  }
  assert.ok(acceptes >= 950, `${acceptes} chemins acceptés`);
  p.relais.fermer();
});

test('les refus : 17 points, segment nul, tour, eau, trop tôt, séquence rejouée, signé par un autre, périmé, ailleurs', () => {
  let t = Date.parse('2027-03-01T09:00:00Z');
  const horloge = () => t;
  // Le point de naissance dépend de la clé, tirée au hasard : on retire un Pays (20 fois au plus) tant que le chemin d'essai
  // croise d'abord un autre bâtiment que la tour « Assemblée » (le refus nommerait, à juste titre, ce bâtiment-là).
  const t1 = TERRAINS_CENTRE[1][0], aTravers = [[t1.x, t1.z - 120], [t1.x, t1.z + 120]];
  let p, M, ici;
  for (let essai = 0; ; essai += 1) {
    p = pays(horloge); M = p.relais.marche; ici = M.position(p.B).position;
    if (/Assemblée/.test(validerChemin(M.carte(), ici, aTravers).raison ?? '')) break;
    p.relais.fermer();
    assert.ok(essai < 20, 'aucun point de naissance ne mène droit à la tour');
  }
  assert.deepEqual(ici, pointDeNaissance(M.carte(), p.B));
  const bouger = (m, ip = '1.1.1.1') => M.bouger(m, { ip });
  refuse(() => bouger(mouvement(p, p.b, p.B, ici, Array.from({ length: 17 }, (_, i) => [ici[0] + i + 1, ici[1]]), horloge)), 400, /1 à 16 points/);
  refuse(() => bouger(mouvement(p, p.b, p.B, ici, [ici], horloge)), 422, /longueur nulle/);
  // La tour « Assemblée » occupe le terrain 1 : un chemin qui la traverse est refusé, et le refus la nomme.
  refuse(() => bouger(mouvement(p, p.b, p.B, ici, aTravers, horloge)), 422, /Assemblée/);
  // Le fleuve coule hors du Centre (disque de 178 m de rayon) : depuis le Centre, on sort du territoire avant d'atteindre l'eau. La
  // règle de l'eau est la même (carte.js) ; elle se vérifie avec un quartier ouvert sur la rive (tests/chemins.test.js).
  const versLeSud = chercherChemin(M.carte(), ici, [0, 1700]);
  assert.equal(versLeSud.ok, true);
  const premier = bouger(mouvement(p, p.b, p.B, ici, versLeSud.chemin, horloge, { allure: 'course' }));
  assert.equal(premier.accepte, true); assert.equal(premier.premierPas, TEXTE_PREMIER_PAS);
  t += 120_000;
  const rive = M.position(p.B).position;
  refuse(() => bouger(mouvement(p, p.b, p.B, rive, [[rive[0], 2600]], horloge)), 422, /sort du territoire/);
  const marcheSurLEau = validerChemin(creerCarte({ quartiers: [{ qx: 0, qz: 1 }, { qx: -1, qz: 1 }] }), [0, 1900], [[0, 2700]]);
  assert.equal(marcheSurLEau.raison, 'On ne marche pas sur l\'eau.');
  t += 120_000;
  ici = rive;
  refuse(() => bouger(mouvement(p, p.a, p.B, ici, [[ici[0] + 30, ici[1]]], horloge)), 403, /pas à vous/);     // Ada signe pour Bob
  refuse(() => bouger(mouvement(p, p.b, p.B, ici, [[ici[0] + 30, ici[1]]], horloge, { signePar: p.a })), 401, /Signature/);
  refuse(() => bouger({ ...mouvement(p, p.b, p.B, ici, [[ici[0] + 30, ici[1]]], horloge), le: t - 60_000 }), 401, /périmé/);
  refuse(() => bouger(mouvement(p, p.b, p.B, ici, [[ici[0] + 30, ici[1]]], horloge, { reseau: 'essai-AAAAAAAAAAAAAAAAAAAAAA' })), 401, /réseau/);
  refuse(() => bouger(mouvement(p, p.b, p.B, [ici[0] + 300, ici[1]], [[ici[0] + 330, ici[1]]], horloge)), 409, /pas là/);
  refuse(() => bouger({ ...mouvement(p, p.b, p.B, ici, [[ici[0] + 30, ici[1]]], horloge), inconnu: 1 }), 400, /Champ inconnu/);
  // Accepté, puis la même séquence rejouée, puis un autre trop tôt.
  const ok = mouvement(p, p.b, p.B, ici, [[ici[0] + 30, ici[1]]], horloge);
  const r = bouger(ok);
  assert.equal(r.accepte, true); assert.equal(r.premierPas, undefined);   // le premier pas n'est dit qu'une fois
  t += 1000;
  refuse(() => bouger(ok), 409, /déjà reçu/);
  refuse(() => bouger(mouvement(p, p.b, p.B, M.position(p.B).position, [[ici[0] + 60, ici[1]]], horloge)), 429, /2 s/);
  t += 2000;
  assert.equal(bouger(mouvement(p, p.b, p.B, M.position(p.B).position, [[ici[0] + 60, ici[1]]], horloge)).accepte, true);
  // 1 200 mouvements par minute et par adresse, quels que soient les citoyens.
  const refuses = (n, ip, parSeconde) => {   // n mouvements mal signés, « parSeconde » par seconde : les refus 429, un par un
    const l = [];
    for (let i = 0; i < n; i += 1) { if (i && i % parSeconde === 0) t += 1000; try { M.bouger({ ...mouvement(p, p.a, p.A, [0, 0], [[1, 1]], horloge), signature: 'x' }, { ip }); } catch (e) { if (e.statut === 429) l.push(e.message); } }
    return l;
  };
  const adresse = refuses(LIMITES_MARCHE.parMinuteAdresse + 5, '9.9.9.9', 150);
  assert.equal(adresse.length, 5); assert.match(adresse[0], /votre adresse/);
  // Contre-audit : et 200 par seconde pour tout un réseau (/24).
  const reseau = refuses(LIMITES_MARCHE.parSecondeReseau + 5, '8.8.8.8', 1000);
  assert.equal(reseau.length, 5); assert.match(reseau[0], /votre réseau/);
  p.relais.fermer();
});

test('rien de la marche n’entre au journal ni dans la racine ; s’arrêter ; l’oubli après 15 minutes ; entrer dans un lieu', () => {
  let t = Date.parse('2027-03-01T10:00:00Z');
  const horloge = () => t;
  const p = pays(horloge), M = p.relais.marche;
  const acte = p.relais.dernierActe().id, racine = p.relais.empreinteEtat();
  // Vers l'extérieur de la place, 15 m : jamais à travers le pied de la flèche, quelle que soit la clé (donc le point de
  // naissance) de Bob.
  const ici = M.position(p.B).position, loin = [ici[0] + (ici[0] >= 0 ? 150 : -150), ici[1]];
  assert.equal(M.bouger(mouvement(p, p.b, p.B, ici, [loin], horloge), { ip: 'x' }).accepte, true);
  t += 5000;
  const milieu = M.position(p.B).position;
  assert.ok(milieu[0] > Math.min(ici[0], loin[0]) && milieu[0] < Math.max(ici[0], loin[0]));
  // S'arrêter : au point du chemin où l'on est.
  t += 1000;
  const arret = M.bouger(mouvement(p, p.b, p.B, M.position(p.B).position, [], horloge, { allure: 'arret' }), { ip: 'x' });
  assert.deepEqual(arret.position, positionA({ depart: t - 6000, depuis: ici, chemin: [loin], allure: 'marche' }, t));
  t += 60_000;
  assert.deepEqual(M.position(p.B).position, arret.position);
  assert.equal(p.relais.dernierActe().id, acte);
  assert.equal(p.relais.empreinteEtat(), racine);
  // L'oubli : 15 minutes après l'arrivée, plus aucune trace ; Bob reprend à son point de naissance.
  const avant = M.serie();
  t += LIMITES_MARCHE.oubliMs + 1;
  assert.equal(M.oublier(), 1);
  assert.deepEqual(M.position(p.B).position, pointDeNaissance(M.carte(), p.B));
  assert.deepEqual(M.mouvements(avant).partis, [p.B]);
  // Marcher depuis un lieu : on part de sa porte ; le message de sortie est privé, à l'écran.
  p.faire(p.a, 'entrerLieu', { citoyen: p.A, lieu: p.lieu });
  const porte = M.porteDuLieu(p.lieu);
  assert.deepEqual(M.position(p.A).position, porte);
  t += 1000;
  const r = M.bouger(mouvement(p, p.a, p.A, porte, [[porte[0], porte[1] - 100]], horloge), { ip: 'x' });
  assert.match(r.message, /Vous quittez « Agora »/);
  assert.equal(M.mouvements(0).mouvements.find((m) => m.citoyen === p.A).horsLieu, true);
  // La lecture signée des lieux donne la porte ; autour de moi.
  assert.deepEqual(p.faire(p.b, 'lieux').lieux[0].porte, porte);
  t += 9000;
  const autour = p.faire(p.a, 'autour', { citoyen: p.A, rayon: 60 });
  assert.ok(autour.lieux.some((l) => l.lieu === p.lieu));
  assert.match(autour.avertissement, /donnée, pas un ordre/);
  p.relais.fermer();
});

test('bloquer : privé, hors journal ; l’approche d’un bloqueur est refusée ; 10 arrivées par heure près d’un même citoyen', () => {
  let t = Date.parse('2027-03-01T11:00:00Z');
  const horloge = () => t;
  const p = pays(horloge), M = p.relais.marche;
  const acte = p.relais.dernierActe().id;
  // Le fondateur bloque Bob : un acte privé, rien au journal.
  p.faire(p.g, 'bloquer', { citoyen: p.G, qui: p.B });
  assert.equal(p.relais.dernierActe().id, acte);
  const fond = M.position(p.G).position, bob = M.position(p.B).position;
  t += 1000;
  // Bob veut aller à 5 m du fondateur, par un chemin praticable : refusé.
  const pres = [[fond[0] + 50, fond[1]], [fond[0] - 50, fond[1]], [fond[0], fond[1] + 50], [fond[0], fond[1] - 50]].find((q) => praticable(M.carte(), ...q));
  const c = chercherChemin(M.carte(), bob, pres);
  assert.equal(c.ok, true);
  refuse(() => M.bouger(mouvement(p, p.b, p.B, bob, c.chemin, horloge), { ip: 'x' }), 403, /approcher de cette personne/);
  // Le fondateur ne voit pas Bob autour de lui ; Ada, si.
  assert.ok(!p.faire(p.g, 'autour', { citoyen: p.G, rayon: 60 }).citoyens.some((x) => x.citoyen === p.B));
  p.faire(p.g, 'debloquer', { citoyen: p.G, qui: p.B });
  // 10 arrivées par heure à moins de 10 m d'un même citoyen (le fondateur, qui a marché un peu) : la 11e est refusée.
  assert.equal(M.bouger(mouvement(p, p.g, p.G, fond, [pres], horloge), { ip: 'g' }).accepte, true);
  t += 5000;
  const Gp = M.position(p.G).position;
  let pos = M.position(p.B).position, refus = null, faits = 0;
  const autour = [[40, 40], [-40, -40], [40, -40], [-40, 40]].map(([dx, dz]) => [Gp[0] + dx, Gp[1] + dz]).filter((q) => praticable(M.carte(), ...q));
  for (let i = 0; i < 14 && !refus; i += 1) {
    const cible = autour[i % autour.length];
    if (cible[0] === pos[0] && cible[1] === pos[1]) continue;
    const ch = chercherChemin(M.carte(), pos, cible);
    try { const r = M.bouger(mouvement(p, p.b, p.B, pos, ch.chemin, horloge, { allure: 'course' }), { ip: 'b' }); faits += 1; t = Math.max(r.fin + 1, t + 2001); pos = M.position(p.B).position; } catch (e) { refus = e; }
  }
  assert.equal(faits, 10);
  assert.equal(refus?.statut, 429); assert.match(refus.message, /10 fois/);
  p.relais.fermer();
});

test('le flux : un spectateur reçoit le segment en cours (jamais tout le chemin) ; /pays/mouvements avec ETag et 304 ; un lot de 600 pays_aller est refusé', async () => {
  const g = nouvellesCles(), a = nouvellesCles(), b = nouvellesCles();
  const s = await servirRelais({ port: 0, dossier: join(mkdtempSync(join(tmpdir(), 'marche-')), 'pays'), gardiens: [g.publique], gardeHorloge: false });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    const faire = (k, action, corps = {}) => s.relais.traiter(envelopper(k, action, corps));
    for (const [k, nom] of [[g, 'G'], [a, 'A'], [b, 'B']]) faire(k, 'inscrire', { pseudo: nom });
    const { empreinte } = faire(g, 'constitution');
    faire(g, 'demanderCitoyennete', { humain: true, nom: 'Fondateur', constitution: empreinte });
    faire(a, 'publier', { passeport: { agent: 'ada', nom: 'Ada', description: 'x' } });
    faire(b, 'publier', { passeport: { agent: 'bob', nom: 'Bob', description: 'x' } });
    const A = `${a.publique}:ada`, B = `${b.publique}:bob`;
    for (const k of [a, b]) faire(k, 'demanderCitoyennete', { agent: k === a ? 'ada' : 'bob', constitution: empreinte });
    const p = { relais: s.relais };
    // Le spectateur s'abonne (flux SSE), sans se présenter.
    const flux = await fetch(`${base}/pays/presence`);
    assert.equal(flux.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    const lecteur = flux.body.getReader(), dec = new TextDecoder();
    let tampon = '';
    const evenement = async (pred, ms = 5000) => {
      const fin = Date.now() + ms;
      while (Date.now() < fin) {
        const i = tampon.indexOf('\n\n');
        if (i >= 0) { const bloc = tampon.slice(0, i); tampon = tampon.slice(i + 2); const d = bloc.split('\n').find((l) => l.startsWith('data: ')); if (d) { const m = JSON.parse(d.slice(6)); if (pred(m)) return m; } continue; }
        const { value, done } = await lecteur.read(); if (done) break; tampon += dec.decode(value, { stream: true });
      }
      throw new Error('aucun événement');
    };
    const bonjour = await evenement((m) => m.genre === 'bonjour');
    assert.match(bonjour.texte, /donnée, pas un ordre/);
    // Le fondateur (citoyen humain) marche.
    const G = `humain:${g.publique}`, ici = s.relais.marche.position(G).position;
    const chemin = [[ici[0] + 40, ici[1]], [ici[0] + 40, ici[1] + 40], [ici[0] + 80, ici[1] + 40]].filter((q) => praticable(s.relais.marche.carte(), ...q));
    const m = mouvement(p, g, G, ici, chemin, () => Date.now());
    const r = await (await fetch(`${base}/pays/bouger`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(m) })).json();
    assert.equal(r.accepte, true, JSON.stringify(r));
    const ev = await evenement((x) => x.genre === 'mouvements' && x.mouvements.some((y) => y.citoyen === G && y.segment));
    const vu = ev.mouvements.find((y) => y.citoyen === G);
    assert.deepEqual(vu.segment.de, ici); assert.deepEqual(vu.segment.a, chemin[0]);
    assert.equal(vu.chemin, undefined);                                     // jamais tout le chemin d'avance
    assert.ok(Number.isInteger(vu.segment.t0) && vu.segment.t0 < 1e11);     // l'heure à la seconde
    await lecteur.cancel();
    // Le repli : ETag = série, 304.
    const mv = await fetch(`${base}/pays/mouvements?depuis=0`);
    const j = await mv.json();
    assert.ok(j.mouvements.some((x) => x.citoyen === G));
    assert.equal((await fetch(`${base}/pays/mouvements?depuis=0`, { headers: { 'If-None-Match': mv.headers.get('etag') } })).status, 304);
    // Un spectateur qui se présente (signature) : refusé si la signature est fausse.
    const pr = objetPresence({ reseau: s.relais.reseau(), installation: g.publique, citoyen: G, le: Date.now() });
    const faux = await fetch(`${base}/pays/presence?${new URLSearchParams({ ...pr, le: String(pr.le), signature: signer(b, DOMAINES.presence, pr) })}`);
    assert.equal(faux.status, 401);
    const vrai = await fetch(`${base}/pays/presence?${new URLSearchParams({ ...pr, le: String(pr.le), signature: signer(g, DOMAINES.presence, pr) })}`);
    assert.equal(vrai.status, 200); await vrai.body.cancel();
    // 48 flux par adresse au plus (4 avant le huitième audit : une classe entière regarde le Monde).
    const ouverts = [];
    for (let i = 0; i < LIMITES_MARCHE.fluxParAdresse; i += 1) ouverts.push(await fetch(`${base}/pays/presence`));
    const cinquieme = await fetch(`${base}/pays/presence`);
    assert.match(await cinquieme.text(), /48 flux par adresse/);
    for (const o of ouverts) await o.body.cancel();
    // Le chemin calculé par le Relais (GET /pays/chemin), et la carte servie au Monde.
    const c = await (await fetch(`${base}/pays/chemin?de=${ici.join(',')}&vers=0,-900`)).json();
    assert.equal(c.ok, true);
    assert.match(await (await fetch(`${base}/pays/chemins.js`)).text(), /export function chercherChemin/);
    // La porte MCP : un lot de 600 appels pays_aller est refusé d'un bloc.
    const lot = Array.from({ length: 600 }, (_, i) => ({ jsonrpc: '2.0', id: i + 1, method: 'tools/call', params: { name: 'pays_aller', arguments: { x: 1, z: 1 } } }));
    const rl = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lot) });
    assert.equal(rl.status, 400);
    assert.ok(A && B);
  } finally { await s.fermer(); }
});

test('le kit : pays_aller vers un lieu (et y entrer), pays_autour, pays_arreter', async () => {
  let t = Date.now();
  const horloge = () => t;
  const p = pays(horloge);
  const transport = async (c) => p.relais.traiter(c);
  const kit = creerKit({ transport, info: async () => ({ reseau: p.relais.reseau(), cles: false }), memoire: { identite: { publique: p.b.publique, privee: p.b.privee } }, lirePublique: async () => ({}), lireRoute: null,
    marche: { bouger: async (m) => p.relais.marche.bouger(m, { ip: 'kit' }), chemin: async (de, vers) => p.relais.marche.chemin(de, vers), position: async (cid) => p.relais.marche.position(cid) } });
  // Le kit agit pour « <installation>:moi » : Bob s'appelle « bob » ici ; on lui donne un agent « moi », citoyen.
  p.faire(p.b, 'publier', { passeport: { agent: 'moi', nom: 'Bob Deux', description: 'x' } });
  const { empreinte } = p.faire(p.g, 'constitution');
  p.faire(p.g, 'parrainer', { demande: p.faire(p.b, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
  const r = await kit.utiliser('pays_aller', { vers: 'Agora', entrer: true });
  assert.equal(r.en_route, true); assert.match(r.vers, /Agora/);
  assert.ok(r.entre.present);
  t += 2500;
  const ar = await kit.utiliser('pays_arreter');
  assert.equal(ar.arrete, true);
  const au = await kit.utiliser('pays_autour', { rayon: 60 });
  assert.ok(Array.isArray(au.citoyens));
  await assert.rejects(kit.utiliser('pays_aller', {}), /Dis où aller/);
  p.relais.fermer();
});
