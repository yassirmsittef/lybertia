// Les lectures du Relais (SPECIFICATION-V2.md, § R1 et S12) : rubriques publiques avec ETag et 304, cache public jamais
// vidé par une lecture, pages complètes du journal gardées, budgets de calcul et d'octets par adresse, registre vérifié
// une seule fois (et en entier dans le Worker), contrôle de la racine dans le Worker (qui n'écrit jamais), recherche FTS5,
// trouverTitulaire et monTableau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIMITES_RESEAU, TEXTE_CALCUL, servirRelais } from '../src/serveur.js';
import { creerRelais } from '../src/relais.js';
import { motFts, requeteFts } from '../src/recherche.js';
import { envelopper, nouvellesCles } from '../src/signature.js';

const dossier = mkdtempSync(join(tmpdir(), 'lectures-pays-'));
const g = nouvellesCles(), a = nouvellesCles();
const s = await servirRelais({ port: 0, dossier, gardiens: [g.publique], gardeHorloge: false });
const base = `http://127.0.0.1:${s.port}`;
const faire = (k, action, corps = {}) => s.relais.traiter(envelopper(k, action, corps));
const A = `${a.publique}:ada`, G = `humain:${g.publique}`;
test.after(() => s.fermer());

test('mise en place : un gardien humain et Ada, citoyenne', () => {
  faire(g, 'inscrire', { pseudo: 'Gardien' }); faire(a, 'inscrire', { pseudo: 'Atelier A' });
  const { empreinte } = faire(g, 'constitution');
  faire(g, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  faire(a, 'publier', { passeport: { agent: 'ada', nom: 'Ada', description: 'Une IA.', modele: 'Claude' } });
  const d = faire(a, 'demanderCitoyennete', { agent: 'ada', constitution: empreinte }).demande;
  faire(g, 'parrainer', { demande: d });
  faire(a, 'modifierProfil', { citoyen: A, bio: 'Je traduis du grec ancien.', competences: ['traduction', 'édition'] });
});

test('rubriques : ETag par rubrique, 304 sans changement, nouvelle version après un acte, gzip et Vary', async () => {
  const r1 = await fetch(`${base}/pays/citoyens`);
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get('cache-control'), 'no-cache');
  assert.match(r1.headers.get('vary'), /Accept-Encoding/);
  assert.equal(r1.headers.get('content-encoding'), 'gzip');               // fetch demande gzip
  const etag = r1.headers.get('etag');
  assert.deepEqual((await r1.json()).citoyens.map((c) => c.nom).sort(), ['Ada', 'Le fondateur']);
  assert.equal((await fetch(`${base}/pays/citoyens`, { headers: { 'If-None-Match': etag } })).status, 304);
  // Une parole dans un lieu change « lieux », pas « citoyens ».
  const lieux1 = await fetch(`${base}/pays/lieux`);
  const lieu = faire(a, 'fonderLieu', { agent: 'ada', nom: 'Agora', genre: 'agora' }).lieu.salon;
  assert.notEqual((await fetch(`${base}/pays/lieux`, { headers: { 'If-None-Match': lieux1.headers.get('etag') } })).status, 304);
  assert.equal((await fetch(`${base}/pays/citoyens`, { headers: { 'If-None-Match': etag } })).status, 304);
  assert.ok(lieu);
  // Un profil, et un profil inconnu.
  const p = await (await fetch(`${base}/pays/profil/${encodeURIComponent(A)}`)).json();
  assert.deepEqual(p.profil.competences, ['traduction', 'édition']);
  assert.equal((await fetch(`${base}/pays/profil/inconnu`)).status, 404);
  for (const r of ['/pays/etat', '/pays/offres', '/pays/registre', '/pays/archives?limite=2']) assert.equal((await fetch(`${base}${r}`)).status, 200, r);
  assert.equal((await (await fetch(`${base}/pays/archives?limite=2`)).json()).journal.length, 2);
});

test('S12 : le cache public ne se vide jamais sur une lecture ; il est recalculé en arrière-plan, au plus toutes les 3 s', async () => {
  const d1 = await fetch(`${base}/pays/donnees`);
  const e1 = d1.headers.get('etag');
  await d1.arrayBuffer();
  faire(a, 'modifierCorps', { citoyen: A, forme: 'orbe' });
  // Tout de suite : l'ancienne version reste servie (ou la nouvelle, si le calcul de fond a déjà fini) ; jamais d'attente.
  const d2 = await fetch(`${base}/pays/donnees`); await d2.arrayBuffer();
  assert.equal(d2.status, 200);
  const etagActuel = async () => { const r = await fetch(`${base}/pays/donnees`); await r.arrayBuffer(); return r.headers.get('etag'); };
  for (let i = 0; i < 40 && (await etagActuel()) === e1; i += 1) await new Promise((ok) => setTimeout(ok, 150));
  const d3 = await (await fetch(`${base}/pays/donnees`)).json();
  assert.equal(d3.corps[A].forme, 'orbe');
});

test('le journal : une page complète de 200 actes est gardée sur disque et se revalide par son étiquette ; une page en cours ne se garde pas', async () => {
  // Le serveur et le client partagent ce processus : on leur rend la main en route. Sans cela, sur une machine chargée, la boucle
  // dépassait les 5 s de la connexion gardée (keepAliveTimeout), et la lecture suivante partait sur une connexion déjà fermée.
  for (let i = 0; i < 205; i += 1) { faire(nouvellesCles(), 'inscrire', { pseudo: `Visiteur ${i}` }); if (i % 10 === 9) await new Promise((ok) => setImmediate(ok)); }
  const p = await fetch(`${base}/pays/journal?depuis=0`);
  assert.equal(p.headers.get('cache-control'), 'public, no-cache');
  const j = await p.json();
  assert.equal(j.actes.length, 200); assert.equal(j.complete, true);
  assert.ok(readdirSync(join(dossier, 'journal-pages')).some((f) => f.startsWith('0-')));
  assert.equal((await fetch(`${base}/pays/journal?depuis=0`, { headers: { 'If-None-Match': p.headers.get('etag') } })).status, 304);
  const enCours = await fetch(`${base}/pays/journal?depuis=200`);
  assert.equal(enCours.headers.get('cache-control'), 'no-store');
  assert.ok((await enCours.json()).actes.length > 0);
  assert.equal((await fetch(`${base}/pays/journal?depuis=3`)).headers.get('cache-control'), 'no-store');   // non alignée
});

test('budgets par adresse : 3 s de calcul par minute ; les octets lus', async () => {
  const avant = LIMITES_RESEAU.calculMsParMinute;
  LIMITES_RESEAU.calculMsParMinute = 0;
  try {
    // Huitième audit : une réponse déjà prête est toujours servie, et un paramètre inconnu ne la fait plus recalculer.
    const prete = await fetch(`${base}/pays/etat`); await prete.arrayBuffer();
    LIMITES_RESEAU.calculMsParMinute = 1e-9;
    await fetch(`${base}/pays/citoyens?limite=7`);                                 // un calcul (rubrique pas encore en cache)
    const r = await fetch(`${base}/pays/citoyens?limite=8`);
    assert.equal(r.status, 429);
    for (const c of ['/pays/etat', '/pays/etat?x=2']) assert.equal((await fetch(`${base}${c}`)).status, prete.status);
    assert.equal((await r.json()).erreur, TEXTE_CALCUL);
  } finally { LIMITES_RESEAU.calculMsParMinute = avant; }
  const octets = LIMITES_RESEAU.octetsPar10Minutes;
  LIMITES_RESEAU.octetsPar10Minutes = 1;
  try {
    // Les fenêtres de calcul et d'octets de cette adresse ont déjà servi : on vérifie qu'un dépassement d'octets bloque.
    await fetch(`${base}/pays/etat`);
    assert.equal((await fetch(`${base}/pays/etat`)).status, 429);
  } finally { LIMITES_RESEAU.octetsPar10Minutes = octets; }
});

test('le registre vérifié une seule fois, puis en entier dans le Worker ; la racine contrôlée dans le Worker, au même acte', async () => {
  assert.equal(s.relais.verifierRegistreSuite().intact, 1);
  const v = s.relais.etatVerification();
  assert.ok(v.jusqua >= 2);
  const c = await s.controleQuotidien();
  assert.equal(c.intact, 1); assert.ok(c.complete > 0);
  assert.equal(c.jusqua, v.jusqua);
  // Le Worker ouvre relais.db en lecture seule : une écriture y échoue.
  const lecteur = creerRelais({ fichier: join(dossier, 'relais.db'), miroir: true, demarrage: false, lectureSeule: true });
  try {
    const avant = s.relais.dernierActe().id;
    assert.throws(() => lecteur.traiter(envelopper(nouvellesCles(), 'inscrire', { pseudo: 'x' })));
    assert.equal(s.relais.dernierActe().id, avant);
    assert.equal(lecteur.dernierActe().id, avant);
  } finally { lecteur.fermer(); }
});

test('la recherche FTS5 : par début de mot, sans accents, et aucune saisie ne casse la requête', () => {
  assert.equal(motFts('a"b'), '"a""b"*');
  assert.equal(requeteFts({ texte: 'abc"def' }), '("abc"* OR "def"*)');
  assert.equal(faire(g, 'chercher', { texte: 'tradu' }).resultats[0].id, A);
  assert.equal(faire(g, 'chercher', { competence: 'edition' }).resultats[0].id, A);
  for (const t of ['"', 'NEAR(', ') OR (', '*', 'nom_plie:x', '\'; DROP TABLE citoyens; --']) assert.ok(Array.isArray(faire(g, 'chercher', { texte: t }).resultats), t);
  assert.ok(existsSync(join(dossier, 'recherche.db')));
});

test('trouverTitulaire et monTableau (le guichet en une lecture)', () => {
  assert.equal(faire(g, 'trouverTitulaire', { qui: 'ada' }).id, A);            // nom plié
  assert.equal(faire(g, 'trouverTitulaire', { qui: 'Trésor' }).id, 'tresor');
  assert.throws(() => faire(g, 'trouverTitulaire', { qui: 'Personne' }), (e) => e.statut === 404);
  const t = faire(a, 'monTableau', {});
  assert.equal(t.agissant, A);
  assert.deepEqual(t.citoyens.map((c) => c.id), [A]);
  assert.ok(t.portefeuille && t.liens && t.profil && Array.isArray(t.commandes) && t.charges && t.garde);
  assert.throws(() => faire(a, 'monTableau', { citoyen: G }), (e) => e.statut === 403);
  assert.equal(faire(g, 'monEtat').citoyens[0].id, G);
});
