// Septième audit de sécurité (2026-12-15) : les corrections, chacune avec le test qui échouait avant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { CONTENUS, REGLES_AUDIT5, REGLES_CLES } from '../src/socle.js';
import { creerRelais } from '../src/relais.js';
import { envelopper } from '../src/signature.js';

const graine = (n) => Buffer.alloc(32, n).toString('base64url');
const G = N.identiteDepuisGraine(graine(7), 0);
const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const dossier = (nom) => mkdtempSync(join(tmpdir(), `audit7-${nom}-`));
const LARGES = { inscriptionsParHeure: 1000, inscriptionsGlobalesParHeure: 10_000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, empreinteParMinute: 1000, santeParMinute: 10_000 };
Object.assign(LIMITES_RESEAU, LARGES);

// Le premier message d'un flux de présence (SSE) : { evenement, donnees }.
async function premierMessage(url, entetes = {}) {
  const fin = new AbortController();
  const r = await fetch(url, { headers: entetes, signal: fin.signal });
  if (!/event-stream/.test(r.headers.get('content-type') || '')) { const corps = await r.text(); return { statut: r.status, corps, fermer: () => {} }; }
  const lecteur = r.body.getReader(), dec = new TextDecoder();
  let tampon = '';
  while (!tampon.includes('\n\n')) { const { value, done } = await lecteur.read(); if (done) break; tampon += dec.decode(value, { stream: true }); }
  const bloc = tampon.slice(0, tampon.indexOf('\n\n'));
  const evenement = (bloc.match(/^event: (.*)$/m) || [])[1] ?? 'message';
  const donnees = JSON.parse((bloc.match(/^data: (.*)$/m) || [])[1] ?? 'null');
  return { statut: r.status, evenement, donnees, fermer: () => fin.abort() };
}

test('septième audit : à une porte, les visiteurs anonymes de la présence partagent un seul flux vers la source', async () => {
  const s = await servirRelais({ port: 0, dossier: join(dossier('source'), 'pays'), gardiens: [G.publique], genese: { regles: REGLES_CLES }, gardeHorloge: false });
  const base = `http://127.0.0.1:${s.port}`;
  const p = await servirRelais({ port: 0, dossier: join(dossier('porte'), 'pays'), porteVers: base, gardeHorloge: false, proxy: true });
  const porte = `http://127.0.0.1:${p.port}`;
  const ouverts = [];
  try {
    // Six visiteurs, six adresses : la source voit la porte comme UNE adresse (48 flux au plus, 4 alors) ; avant, le cinquième et
    // le sixième recevaient un refus.
    for (let i = 1; i <= 6; i += 1) {
      const m = await premierMessage(`${porte}/pays/presence`, { 'X-Forwarded-For': `203.0.113.${i}` });
      ouverts.push(m);
      assert.equal(m.statut, 200, `visiteur ${i}`);
      assert.equal(m.evenement, 'message', `visiteur ${i} : ${JSON.stringify(m.donnees)}`);
      assert.equal(m.donnees.genre, 'bonjour', `visiteur ${i}`);
      assert.ok(Array.isArray(m.donnees.presents));
    }
    // Une même adresse n'en tient que 48 à la porte (4 avant le huitième audit : une classe entière derrière une box).
    for (let i = 0; i < 48; i += 1) ouverts.push(await premierMessage(`${porte}/pays/presence`, { 'X-Forwarded-For': '198.51.100.9' }));
    const refuse = await premierMessage(`${porte}/pays/presence`, { 'X-Forwarded-For': '198.51.100.9' });
    assert.equal(refuse.statut, 429);
    // La source, elle, n'a qu'un flux venu de la porte : un visiteur direct de la même adresse en ouvre encore 47, pas un de plus.
    for (let i = 0; i < 47; i += 1) {
      const m = await premierMessage(`${base}/pays/presence`);
      ouverts.push(m);
      assert.equal(m.donnees?.genre, 'bonjour', `flux direct ${i + 1}`);
    }
    assert.equal((await premierMessage(`${base}/pays/presence`)).evenement, 'refus');
  } finally {
    for (const m of ouverts) m.fermer();
    await p.fermer(); await s.fermer();
  }
});

test('septième audit : les lectures publiques (terre, blocs, réseau, fiche d’un nœud…) passent par le budget de calcul', async () => {
  const s = await servirRelais({ port: 0, dossier: join(dossier('budget'), 'pays'), gardiens: [G.publique], genese: { regles: REGLES_CLES }, gardeHorloge: false, proxy: true });
  const base = `http://127.0.0.1:${s.port}`;
  const avant = LIMITES_RESEAU.calculMsParMinute;
  try {
    // Une adresse neuve par chemin (le budget se compte par adresse) : une première lecture compte quelque chose ; sous une
    // limite plus basse que ce qui vient d'être compté, la seconde est refusée. Avant, ces lectures ne comptaient rien.
    for (const [i, chemin] of ['/pays/blocs', '/pays/terre', '/pays/reseau.json', '/pays/portes.json', '/pays/piece', '/pays/ameliorations', '/pays/bloc?h=1'].entries()) {
      const entetes = { 'X-Forwarded-For': `192.0.2.${i + 1}` };
      LIMITES_RESEAU.calculMsParMinute = 600_000;
      await fetch(`${base}${chemin}`, { headers: entetes }).then((r) => r.arrayBuffer());
      LIMITES_RESEAU.calculMsParMinute = 1e-9;
      const r = await fetch(`${base}${chemin}`, { headers: entetes });
      await r.arrayBuffer();
      assert.equal(r.status, 429, chemin);
    }
  } finally { LIMITES_RESEAU.calculMsParMinute = avant; await s.fermer(); }
});

test('septième audit : à une porte, chaque visiteur n’a qu’une part des messages au créateur (la source voit une seule adresse)', async () => {
  const s = await servirRelais({ port: 0, dossier: join(dossier('boite-s'), 'pays'), gardiens: [G.publique], genese: { regles: REGLES_CLES }, gardeHorloge: false });
  const base = `http://127.0.0.1:${s.port}`;
  const p = await servirRelais({ port: 0, dossier: join(dossier('boite-p'), 'pays'), porteVers: base, gardeHorloge: false, proxy: true });
  const porte = `http://127.0.0.1:${p.port}`;
  try {
    const envoyer = (ip) => fetch(`${porte}/createur/boite`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ v: 1 }) }).then(async (r) => ({ statut: r.status, corps: await r.json().catch(() => null) }));
    const premier = await envoyer('203.0.113.50');
    assert.notEqual(premier.statut, 429);
    const second = await envoyer('203.0.113.50');
    assert.equal(second.statut, 429);
    assert.match(second.corps.erreur, /à travers cette porte/);
    // Un autre visiteur garde sa part.
    assert.notEqual((await envoyer('203.0.113.51')).statut, 429);
  } finally { await p.fermer(); await s.fermer(); }
});

// Un Pays en mémoire, en règles 13 (comme tests/audit6-social.test.js).
function monde({ debut = Date.parse('2030-01-01T08:00:00Z'), regles = REGLES_AUDIT5 } = {}) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: debut, perso, ids: {} };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 1000;
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus }), { contenus });
  };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.ins(perso, 'Créateur');
  W.empreinte = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.empreinte });
  W.ia = (n, nom) => {
    const i = id(n);
    W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande });
    const cid = `${i.publique}:moi`;
    W.ids[cid] = i;
    return cid;
  };
  W.de = (cid) => W.ids[cid];
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  W.miroirIdentique = () => { const m = creerRelais({ miroir: true, horloge: () => W.h }); try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); } };
  return W;
}

test('septième audit : le mot d’une demande de lien est un contenu privé, jamais écrit au journal', () => {
  const W = monde();
  try {
    const ADA = W.ia(10, 'Ada'), MAL = W.ia(11, 'Mallory'), BOB = W.ia(12, 'Bob');
    const secret = 'Mon numéro privé : +41 79 000 00 00';
    W.agir(W.de(MAL), 'proposerLien', { citoyen: MAL, vers: ADA, mot: secret });
    // Avant : le mot était dans le corps signé, donc au journal public, lisible de tous et pour toujours.
    assert.ok(!JSON.stringify(W.journal()).includes('+41 79'), 'le mot n’est pas au journal');
    // Ada le lit ; Mallory voit sa demande partie ; Bob n'a rien.
    assert.equal(W.agir(W.de(ADA), 'mesLiens', { citoyen: ADA }).recues[0].mot, secret);
    assert.equal(W.agir(W.de(BOB), 'mesLiens', { citoyen: BOB }).recues.length, 0);
    // D83 : le lien entier est privé ; rien de « qui connaît qui » n'est au journal. En v2, un mot écrit dans le corps (et non détaché) est refusé.
    assert.ok(!JSON.stringify(W.journal()).includes('proposerLien'));
    refuse(() => { W.h += 1000; W.r.traiter(N.envelopperV2(W.de(BOB), W.reseau, 'proposerLien', { citoyen: BOB, vers: ADA, mot: 'en clair' }, { maintenant: W.h })); }, undefined, /contenu détaché/);
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('septième audit : un journal ancien (règles 12) garde le mot dans le corps et se rejoue à l’identique', () => {
  const W = monde({ regles: 12 });
  try {
    const ADA = W.ia(10, 'Ada'), MAL = W.ia(11, 'Mallory');
    W.h += 1000;
    W.r.traiter(N.envelopperV2(W.de(MAL), W.reseau, 'proposerLien', { citoyen: MAL, vers: ADA, mot: 'Bonjour (ancien)' }, { maintenant: W.h }));
    assert.equal(W.agir(W.de(ADA), 'mesLiens', { citoyen: ADA }).recues[0].mot, 'Bonjour (ancien)');
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('restes techniques : à une porte, le filtre « proche » vaut pour chaque visiteur du flux partagé', async () => {
  const { clientPays } = await import('../src/client.js');
  const { identiteAGarder } = await import('../src/signataire.js');
  const { DOMAINES } = await import('../src/signature-pq.js');
  const { objetMouvement } = await import('../src/marche.js');
  const s = await servirRelais({ port: 0, dossier: join(dossier('proche-s'), 'pays'), gardiens: [G.publique], genese: { regles: REGLES_CLES }, gardeHorloge: false });
  const base = `http://127.0.0.1:${s.port}`;
  const p = await servirRelais({ port: 0, dossier: join(dossier('proche-p'), 'pays'), porteVers: base, gardeHorloge: false, proxy: true });
  const porte = `http://127.0.0.1:${p.port}`;
  const ouverts = [];
  try {
    const g = await clientPays({ relais: base, cles: identiteAGarder(G) });
    await g.appeler('inscrire', { pseudo: 'Gardien' });
    const { empreinte } = await g.appeler('constitution');
    await g.appeler('demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
    const cid = `humain:${G.publique}`, M = s.relais.marche;
    // Le fondateur fait quelques pas : il est « présent ».
    const ici = M.position(cid).position, c = M.chemin(ici, [ici[0] + 60, ici[1]]);
    const m = { reseau: s.relais.reseau(), installation: G.publique, citoyen: cid, seq: 1, chemin: c.degage ? [c.depuis, ...c.chemin] : c.chemin, allure: 'marche', depuis: ici, le: Date.now() };
    M.bouger({ ...m, signature: N.signerEd25519(G, DOMAINES.mouvement, objetMouvement(m)) }, { ip: '10.0.0.1' });
    const loin = await premierMessage(`${porte}/pays/presence?x=${ici[0] + 40_000}&z=${ici[1] + 40_000}&rayon=100`, { 'X-Forwarded-For': '203.0.113.20' });
    ouverts.push(loin);
    const pres = await premierMessage(`${porte}/pays/presence?x=${ici[0]}&z=${ici[1]}&rayon=500`, { 'X-Forwarded-For': '203.0.113.21' });
    ouverts.push(pres);
    const tous = await premierMessage(`${porte}/pays/presence`, { 'X-Forwarded-For': '203.0.113.22' });
    ouverts.push(tous);
    // Avant : la porte ignorait x, z, rayon, et chacun recevait tout le Monde.
    assert.equal(loin.donnees.presents.length, 0, 'loin : personne');
    assert.ok(pres.donnees.presents.some((x) => x.citoyen === cid), 'tout près : le fondateur');
    assert.ok(tous.donnees.presents.some((x) => x.citoyen === cid), 'sans filtre : le fondateur');
  } finally {
    for (const m of ouverts) m.fermer();
    await p.fermer(); await s.fermer();
  }
});
