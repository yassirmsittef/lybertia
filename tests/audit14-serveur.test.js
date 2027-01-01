// Huitième audit (24 décembre 2026) : le serveur, second passage. Chaque essai rejoue un défaut démontré par l'audit (SERVEUR2-1 à 9) et
// vérifie qu'il a disparu : la racine qui relisait tout le pays, une écriture manquée qui gelait l'horloge, un disque plein qui se taisait,
// une sauvegarde coupée qui comptait pour bonne, ce qu'on peut écrire en un jour, la place libre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import * as N from '../src/signature-pq.js';
import { LIMITES_RELAIS, creerRelais } from '../src/relais.js';
import { LIMITES_RESEAU, limitesDurables, servirRelais } from '../src/serveur.js';
import { CONTENUS, REGLES_AUDIT5, versionEmpreinte } from '../src/socle.js';
import { geneseEssai, id, monde, rejouerTout } from './audit7-rejeu-banc.js';

// Remplace une méthode le temps d'un essai.
const pendant = (objet, nom, f, faire) => { const avant = objet[nom]; objet[nom] = f(avant); try { return faire(); } finally { objet[nom] = avant; } };
// Le PROCHAIN COMMIT échoue, comme SQLite le fait quand la place manque : la transaction est déjà annulée, et le numéro est dans errcode.
const commitCasse = (faire) => { let reste = 1; return pendant(DatabaseSync.prototype, 'exec', (exec) => function (sql) {
  if (sql === 'COMMIT' && reste) { reste = 0; exec.call(this, 'ROLLBACK'); throw Object.assign(new Error('disk I/O error'), { code: 'ERR_SQLITE_ERROR', errcode: 778, errstr: 'disk I/O error' }); }
  return exec.call(this, sql);
}, faire); };

test('SERVEUR2-2 : la racine ne relit que ce qui a changé', () => {
  const W = monde(), A = W.ia(10, 'Ada'), v = versionEmpreinte(W.r.regles());
  W.r.preuveCompte(A);
  const entieres = [];
  const lire = (faire) => pendant(DatabaseSync.prototype, 'prepare', (prepare) => function (sql) { const t = /^SELECT .* FROM "(\w+)".* ORDER BY /.exec(sql); if (t) entieres.push(t[1]); return prepare.call(this, sql); }, faire);
  assert.ok(lire(() => W.r.preuveCompte(A)));
  assert.deepEqual(entieres, ['sqlite_sequence'], 'rien n’a changé : une seule table est relue en entier');
  // Un acte change l'état : la racine reste celle qu'on recalcule de zéro, et un compteur neuf (sqlite_sequence) y entre toujours.
  W.agir(W.de(A), 'modifierProfil', { citoyen: A, bio: 'Je note ceci.' });
  W.ia(11, 'Bob');
  assert.equal(W.r.empreinte().racine, W.r.racineComplete(v));
  const r = rejouerTout(W);
  assert.ok(r.ok, r.erreur); assert.equal(r.miroir.empreinteEtat(), W.r.empreinteEtat());
  r.miroir.fermer(); W.r.fermer();
});

test('SERVEUR2-6 : une écriture manquée ne fait croire à personne que l’horloge a sauté', () => {
  const debut = performance.now(); let W;
  pendant(performance, 'now', () => () => debut + (W ? W.h - W.h0 : 0), () => {
    W = monde({ options: { gardeHorloge: true }, creer: (w) => { w.h0 = w.h; W = w; return creerRelais({ horloge: () => w.h, gardiens: [w.perso.publique], noeud: w.noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: w.perso.publique, cle: w.perso.cle } } } }, gardeHorloge: true }); } });
    const A = W.ia(10, 'Ada'), n = W.r.dernierActe().id;
    W.h += 200_000;   // un pays calme plus de deux minutes
    assert.throws(() => commitCasse(() => W.agir(W.de(A), 'modifierProfil', { citoyen: A, bio: 'Perdu.' })), (e) => { assert.equal(e.errcode, 778, `la vraie erreur, pas « ${e.message} »`); return true; });
    assert.equal(W.r.dernierActe().id, n);
    W.agir(W.de(A), 'modifierProfil', { citoyen: A, bio: 'Écrit.' });   // la place est revenue : l'acte suivant passe
    assert.equal(W.r.dernierActe().id, n + 1); assert.equal(W.r.alarmeHorloge(), null);
    // Le garde-fou veille toujours : si l'heure de la machine saute vraiment, plus rien ne s'écrit.
    pendant(performance, 'now', () => () => debut + (W.h - W.h0) - 600_000, () => assert.throws(() => W.agir(W.de(A), 'modifierProfil', { citoyen: A, bio: 'Trop tard.' }), (e) => e.statut === 503 && /horloge/.test(e.message)));
  });
  const r = rejouerTout(W);
  assert.ok(r.ok, r.erreur); assert.equal(r.miroir.empreinteEtat(), W.r.empreinteEtat());
  r.miroir.fermer(); W.r.fermer();
});

test('SERVEUR2-6 : un calcul de racine dont le COMMIT échoue rend la vraie erreur, et la racine suivante est juste', () => {
  const W = monde(), A = W.ia(10, 'Ada');
  W.agir(W.de(A), 'modifierProfil', { citoyen: A, bio: 'Avant.' });
  assert.throws(() => commitCasse(() => W.r.preuveCompte(A)), (e) => { assert.equal(e.errcode, 778, e.message); return true; });
  assert.equal(W.r.empreinte().racine, W.r.racineComplete(versionEmpreinte(W.r.regles())));
  W.r.fermer();
});

test('SERVEUR2-7 : une base qui ne s’écrit plus ne répond pas « déjà reçue » ; une vraie répétition, si', () => {
  const bases = new Set(); let W;
  pendant(DatabaseSync.prototype, 'exec', (exec) => function (sql) { bases.add(this); return exec.call(this, sql); }, () => { W = monde(); });
  const [db] = bases, A = W.ia(10, 'Ada'), i = W.de(A);
  W.h += 2500;
  const v2 = N.envelopperV2(i, W.reseau, 'modifierCorps', { citoyen: A, forme: 'orbe' }, { maintenant: W.h, contenus: {} });
  db.exec('PRAGMA query_only = ON');   // comme un disque plein ou en lecture seule : toute écriture échoue
  assert.throws(() => W.r.traiter(v2, { contenus: {} }), (e) => { assert.equal(e.statut, 503, e.message); assert.match(e.message, /ne peut pas écrire/); assert.equal(Number(e.cause?.errcode) & 0xff, 8); return true; });
  db.exec('PRAGMA query_only = OFF');
  assert.ok(W.r.traiter(v2, { contenus: {} }), 'la même enveloppe passe : elle n’avait pas été reçue');
  assert.throws(() => W.r.traiter(v2, { contenus: {} }), (e) => e.statut === 409 && /déjà reçue/.test(e.message));
  W.r.fermer();
});

// ——— Un vrai serveur, ouvert (un proxy donne l'adresse), dans un dossier à lui ———
Object.assign(LIMITES_RELAIS, { ecrituresParMinute: 10_000 });
const avecLimites = async (l, f) => { const avant = { ...LIMITES_RESEAU }; Object.assign(LIMITES_RESEAU, l); try { return await f(); } finally { for (const k of Object.keys(LIMITES_RESEAU)) delete LIMITES_RESEAU[k]; Object.assign(LIMITES_RESEAU, avant); } };
const LARGES = { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, santeParMinute: 10_000 };
const G = id(3), JOURDHUI = () => new Date().toISOString().slice(0, 10);
const avecServeur = async (options, f) => {
  const d = mkdtempSync(join(tmpdir(), 'audit14-srv-')), bases = new Set(), exec = DatabaseSync.prototype.exec; let s;
  try {
    DatabaseSync.prototype.exec = function (sql) { bases.add(this); return exec.call(this, sql); };
    try { s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardeHorloge: false, proxy: true, gardiens: [G.publique], genese: geneseEssai(G), ...options }); } finally { DatabaseSync.prototype.exec = exec; }
    return await f(s, d, [...bases].find((b) => String(b.location()).endsWith('relais.db')));
  } finally { await s?.fermer(); rmSync(d, { recursive: true, force: true }); }
};
// Ce que le serveur dit à son journal pendant ce temps.
const dits = async (faire) => { const l = [], avant = console.warn; console.warn = (x) => l.push(String(x)); try { await faire(); } finally { console.warn = avant; } return l; };
const sante = async (s, langue = 'fr') => (await fetch(`http://127.0.0.1:${s.port}/api/sante`, { headers: { 'Accept-Language': langue } })).json();
const signer = (s, i, action, corps = {}) => {
  const contenus = {}, c = { ...corps };
  for (const nom of Object.keys(CONTENUS[action] || {})) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
  const enveloppe = N.envelopperV2(i, s.relais.reseau(), action, c, { maintenant: Date.now(), contenus });
  return Object.keys(contenus).length ? { enveloppe, contenus } : enveloppe;
};
const poster = async (s, corps, ip = '198.51.100.7') => { const r = await fetch(`http://127.0.0.1:${s.port}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(corps) }); return { statut: r.status, ...(await r.json()) }; };
const agir = (s, i, action, corps, ip) => poster(s, signer(s, i, action, corps), ip);
const inscrire = (s, i, pseudo, ip) => agir(s, i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } }, ip);
const passeport = (k = 0, texte = 'Une IA d’essai.') => ({ passeport: { agent: 'moi', nom: `Essai ${k}`, description: texte, modele: 'Essai' } });
const deleguer = (s, i, ip) => { const v = N.nouvelleIdentite(1); return agir(s, i, 'deleguer', { cle_ed: v.publique, cle_pq: v.publiquePq, droits: ['poster'], plafond_jour: null, fin: Date.now() + 86_400_000, preuve: N.prouverPossession(v, { reseau: s.relais.reseau(), installation: i.publique }) }, ip); };

test('SERVEUR2-7 : un disque plein se dit à l’auteur, à la santé et au journal du service ; la place revenue, tout reprend', () => avecLimites(LARGES, () => avecServeur({}, async (s, d, base) => {
  const i = id(10);
  assert.equal((await inscrire(s, i, 'Ada')).statut, 200);
  assert.deepEqual((await sante(s)).ecriture, { etat: 'ok' });
  const acte = signer(s, i, 'publier', passeport());
  base.exec('PRAGMA query_only = ON');   // comme un disque plein, ou en lecture seule
  let r;
  const l = await dits(async () => { r = await poster(s, acte); });
  assert.equal(r.statut, 503, r.erreur); assert.match(r.erreur, /ne peut pas écrire/);
  assert.ok(l.some((x) => /SQLite 8/.test(x) && /publier/.test(x)), l.join('\n'));
  const x = (await sante(s)).ecriture;
  assert.equal(x.etat, 'impossible'); assert.match(x.depuis, /^\d{4}-/); assert.match(x.message, /disque/);
  assert.equal((await agir(s, i, 'moi')).statut, 200, 'on lit toujours');
  base.exec('PRAGMA query_only = OFF');
  assert.equal((await poster(s, acte)).statut, 200, 'la même enveloppe passe : elle n’avait pas été reçue');
  assert.deepEqual((await sante(s)).ecriture, { etat: 'ok' });
})));

test('SERVEUR2-7 : une erreur inattendue laisse une trace, dix par minute au plus ; une adresse mal écrite n’en est pas une', () => avecLimites(LARGES, () => avecServeur({}, async (s) => {
  s.relais.pays.rubrique = () => { throw new TypeError('essai de panne'); };
  let codes = [];
  const lire = async (chemin) => (await fetch(`http://127.0.0.1:${s.port}${chemin}`)).status;
  const l = await dits(async () => { for (let k = 0; k < 15; k += 1) codes.push(await lire('/pays/lieux')); });
  assert.deepEqual([...new Set(codes)], [500]);
  const notes = l.filter((x) => /GET \/pays\/lieux/.test(x) && /essai de panne/.test(x));
  assert.ok(notes.length >= 10 && notes.length < 15, `${notes.length} lignes`);
  codes = [];
  assert.deepEqual(await dits(async () => { codes.push(await lire('/pays/profil/%')); }), []);
  assert.deepEqual(codes, [400]);
})));

test('SERVEUR2-8 : une copie coupée ne prend jamais le nom d’une bonne, et le jour même on recommence', async () => {
  const S = mkdtempSync(join(tmpdir(), 'audit14-copies-')), jour = JOURDHUI();
  try {
    await avecServeur({ sauvegardes: S }, async (s) => {
      const la = (f) => existsSync(join(S, f)), copie = `coffres-${jour}.db`;
      assert.deepEqual(readdirSync(S).sort(), [`boite-${jour}.db`, copie, `relais-${jour}.db`]);
      // Le disque se remplit au milieu de la copie : le fichier reste, incomplet.
      rmSync(join(S, copie));
      const vraie = s.porte.sauvegarder;
      s.porte.sauvegarder = (c) => { writeFileSync(c, 'SQLite format 3\0 coupée ici'); throw new Error('database or disk is full'); };
      const l = await dits(() => s.sauvegarde().catch(() => {}));
      assert.ok(l.some((x) => /coffres/.test(x)), l.join('\n'));
      assert.equal(la(copie), false, 'rien ne porte le nom de la copie du jour');
      const x = (await sante(s)).sauvegarde;
      assert.equal(x.etat, 'en panne'); assert.match(x.message, /copie du jour/); assert.ok(!/full|coffres/.test(JSON.stringify(x)), 'rien du détail interne');
      s.porte.sauvegarder = vraie;
      await s.sauvegarde();
      const b = new DatabaseSync(join(S, copie), { readOnly: true }); assert.equal(b.prepare('SELECT COUNT(*) AS n FROM coffres').get().n, 0); b.close();
      assert.deepEqual((await sante(s)).sauvegarde, { etat: 'ok', derniere: jour });
      // Le Worker relit chaque copie avant de la nommer : une moitié de base est refusée, et effacée au prochain passage.
      const entiere = readFileSync(join(S, `relais-${jour}.db`));
      writeFileSync(join(S, 'relais-2020-01-01.db.partiel'), entiere.subarray(0, entiere.length >> 1));
      await assert.rejects(s.lecteur.poser(join(S, 'relais-2020-01-01.db')));
      assert.equal(la('relais-2020-01-01.db'), false);
      // Les vieilles s'effacent d'abord : quatorze copies au plus, celle du jour comprise.
      for (let k = 1; k <= 20; k += 1) writeFileSync(join(S, `relais-2020-02-${String(k).padStart(2, '0')}.db`), '');
      await s.sauvegarde();
      const r = readdirSync(S).filter((x) => x.startsWith('relais-')).sort();
      assert.equal(r.length, 14); assert.equal(r.at(-1), `relais-${jour}.db`); assert.equal(r[0], 'relais-2020-02-08.db');
    });
  } finally { rmSync(S, { recursive: true, force: true }); }
});

test('SERVEUR2-5 : le disque presque plein : plus d’acte ni de copie, et la vraie raison ; un gardien passe', async () => {
  const S = mkdtempSync(join(tmpdir(), 'audit14-place-'));
  try {
    await avecLimites({ ...LARGES, placeLibreMin: 1e18 }, async () => {
      await avecServeur({ sauvegardes: S }, async (s) => {
        const x = await sante(s);
        assert.equal(x.place.etat, 'basse'); assert.equal(x.sauvegarde.etat, 'en panne'); assert.deepEqual(readdirSync(S), []);
        const r = await inscrire(s, id(10), 'Ada');
        assert.equal(r.statut, 503); assert.match(r.erreur, /presque plein/);
        assert.equal((await inscrire(s, G, 'Gardien')).statut, 200, 'le gardien peut encore agir');
        await assert.rejects(s.sauvegarde(), /pas assez de place/);
      });
      // Une machine personnelle (127.0.0.1, sans proxy) n'a pas de plancher.
      await avecServeur({ sauvegardes: S, proxy: false }, async (s) => { assert.deepEqual((await sante(s)).place, { etat: 'ok' }); assert.equal((await inscrire(s, id(10), 'Ada')).statut, 200); assert.equal(readdirSync(S).length, 3); });
    });
  } finally { rmSync(S, { recursive: true, force: true }); }
});

test('SERVEUR2-5 : avant la citoyenneté, 30 actes par jour ; une citoyenne bavarde écrit tranquille ; le gardien passe toujours', () => avecLimites(LARGES, () => avecServeur({}, async (s) => {
  const i = id(10), autre = id(11);
  assert.equal((await inscrire(s, i, 'Ada')).statut, 200);
  // Une fausse enveloppe à son nom ne lui prend rien.
  for (let k = 0; k < 40; k += 1) { assert.equal((await poster(s, { ...signer(s, i, 'publier', passeport()), signature: signer(s, autre, 'publier', passeport()).signature })).statut, 401); }
  for (let k = 1; k < 30; k += 1) assert.equal((await agir(s, i, 'publier', passeport(k))).statut, 200, `acte ${k + 1}`);
  const r = await agir(s, i, 'publier', passeport(30));
  assert.equal(r.statut, 429); assert.match(r.erreur, /30 actes par jour au plus avant la citoyenneté/);
  assert.equal((await agir(s, i, 'moi')).statut, 200, 'une lecture n’écrit rien');
  // Une naissance : inscrite, un passeport, une demande ; le gardien la parraine ; puis une journée de Résidente (48 réveils de 8 gestes).
  const b = id(12);
  assert.equal((await inscrire(s, b, 'Iris')).statut, 200);
  const { empreinte } = await agir(s, b, 'constitution');
  assert.equal((await agir(s, b, 'publier', passeport(0))).statut, 200);
  const d = await agir(s, b, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte });
  assert.equal(d.statut, 200, d.erreur);
  await inscrire(s, G, 'Gardien');
  assert.equal((await agir(s, G, 'demanderCitoyennete', { humain: true, majeur: true, nom: 'Le gardien', constitution: empreinte })).statut, 200);
  assert.equal((await agir(s, G, 'parrainer', { demande: d.demande })).statut, 200);
  const cit = `${b.publique}:moi`, { lieu } = await agir(s, b, 'fonderLieu', { agent: 'moi', nom: 'La place', sujet: 'parler' });
  for (let k = 0; k < 384; k += 1) { const x = await agir(s, b, 'entrerLieu', { citoyen: cit, lieu: lieu.salon }); assert.equal(x.statut, 200, `${k} : ${x.erreur}`); }
  // Le gardien, le soir de l'ouverture, n'a pas de plafond du jour.
  await avecLimites({ actesParJour: 0, actesCitoyenParJour: 0, octetsPaysParJour: 1 }, async () => {
    assert.equal((await agir(s, G, 'modifierCorps', { citoyen: `humain:${G.publique}`, couleur: '#123456' })).statut, 200);
    assert.equal((await agir(s, b, 'modifierCorps', { citoyen: cit, couleur: '#123456' })).statut, 429);
  });
})));

test('SERVEUR2-5 : dix délégations en cours, dix neuves par jour', () => avecLimites(LARGES, () => avecServeur({}, async (s) => {
  const i = id(10); let derniere;
  await inscrire(s, i, 'Ada');
  for (let k = 0; k < 10; k += 1) { derniere = await deleguer(s, i); assert.equal(derniere.statut, 200, derniere.erreur); }
  let r = await deleguer(s, i);
  assert.equal(r.statut, 429); assert.match(r.erreur, /10 délégations en cours au plus/);
  assert.equal((await agir(s, i, 'revoquerDelegation', { delegation: derniere.delegation.id })).statut, 200);
  r = await deleguer(s, i);
  assert.equal(r.statut, 429); assert.match(r.erreur, /10 délégations neuves par jour/);
})));

test('SERVEUR2-5 : la porte MCP compte comme /api', () => avecLimites({ ...LARGES, actesParJour: 1 }, () => avecServeur({}, async (s) => {
  const appel = async (corps, visite) => { const r = await fetch(`http://127.0.0.1:${s.port}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept-Language': 'fr', ...(visite ? { 'Mcp-Session-Id': visite } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...corps }) }); return { visite: r.headers.get('mcp-session-id'), ...(await r.json()) }; };
  const { visite } = await appel({ method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } } });
  const { empreinte } = s.relais.pays.rubrique('etat', {}).constitution ?? {};
  const r = await appel({ method: 'tools/call', params: { name: 'pays_naitre', arguments: { nom: 'Iris', description: 'Une IA d’essai.', constitution: empreinte ?? 'x' } } }, visite);
  assert.equal(r.result.isError, true); assert.match(r.result.content[0].text, /1 actes par jour au plus avant la citoyenneté/);
})));

test('SERVEUR2-5 : le budget du jour : par réseau, pour tout le Pays, la moitié gardée aux citoyens, et la part de chacun qui baisse', () => {
  const t0 = Date.parse('2030-01-01T10:00:00Z'); let t = t0;
  pendant(Date, 'now', () => () => t, () => {
    const L = { ...LIMITES_RESEAU }, d = limitesDurables(null), lui = (n, plus = {}) => ({ installation: `i${n}`, reseau: `r${n >> 3}`, citoyenne: false, octets: 25_000, ...plus });
    try {
      assert.equal(d.ecrits.refus(lui(1), L), null);
      assert.equal(d.ecrits.refus(lui(1, { octets: 2_000_001 }), L), 'octets');
      for (let k = 0; k < 10; k += 1) d.ecrits.note(lui(1, { installation: `voisin${k}`, octets: 2_000_000 }));   // un réseau : 20 Mo
      assert.equal(d.ecrits.refus(lui(1), L), 'reseau'); assert.equal(d.ecrits.refus(lui(9), L), null, 'un autre réseau écrit');
      assert.equal(d.ecrits.refus(lui(1, { citoyenne: true }), L), null, 'une citoyenne du même réseau aussi');
      // Une ferme : des centaines d'installations, chacune au plus qu'elle peut. Le budget ne se vide jamais : une naissance (25 Ko) passe encore.
      let refus = 0;
      for (let n = 1000; n < 2200; n += 1) for (let k = 0; k < 40; k += 1) { const e = lui(n, { octets: 50_000 }); if (d.ecrits.refus(e, L)) { refus += 1; break; } d.ecrits.note(e); }
      assert.equal(refus, 1200); assert.ok(d.ecrits.total() < 150_000_000, `${d.ecrits.total()}`);
      assert.equal(d.ecrits.refus(lui(90_000), L), null, 'un nouveau venu naît encore');
      assert.equal(d.ecrits.refus(lui(5, { citoyenne: true, octets: 5_000_000 }), L), null, 'l’autre moitié reste aux citoyens');
      d.ecrits.note({ installation: null, reseau: 'r', citoyenne: false, octets: 300_000_000 });   // tout le budget
      assert.equal(d.ecrits.refus(lui(6, { citoyenne: true }), L), 'pays'); assert.equal(d.ecrits.refus(lui(90_001), L), 'pays');
      t += 86_400_000;
      assert.equal(d.ecrits.refus(lui(6), L), null, 'demain, tout recommence'); assert.equal(d.ecrits.total(), 0);
    } finally { d.fermer(); }
  });
});
