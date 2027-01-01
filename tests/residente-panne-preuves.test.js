// Deux garde-fous des Résidentes de Lybertia, nés du constat du 2026-12-10 (une démonstration réelle a montré une
// Résidente qui affirmait « 303 langues » sans l'avoir lu ni calculé, et un moteur en panne — réponses vides d'Ollama —
// pris pour un choix de ne « rien vouloir faire de plus ») :
//   1. UNE PANNE DU MOTEUR N'EST PAS UN CHOIX (residente/moteurs.js, residente/vie.js, tableau, démo).
//   2. CE QU'ELLE AFFIRME DOIT POUVOIR SE VÉRIFIER : ses exécutions (code + sortie gardés, empreintes) et ses lectures
//      laissent leurs empreintes au journal de vie, reliées à sa parole (residente/atelier.js, residente/vie.js).
// Aucun vrai modèle n'est appelé : un faux serveur Ollama/OpenAI sur 127.0.0.1, ou un moteur enfichable scripté. Les
// horloges sont injectées ; on n'attend jamais un délai (les attentes de naissance sont mises à zéro).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { clientPays } from '../src/client.js';
import { creerKit } from '../src/agent.js';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import { identiteAGarder } from '../src/signataire.js';
import { REGLES_DERNIERES } from '../src/socle.js';
import { PANNE, NOM_PAR_DEFAUT, ACTES_DE_PAROLE, creerResidente } from '../residente/vie.js';
import { PanneMoteur, moteurOllama, moteurOpenAI } from '../residente/moteurs.js';
import { bacASableDisponible, creerAtelier, empreinte } from '../residente/atelier.js';
import { dansLybertia } from '../residente/garde.js';
import { ATELIER } from '../residente/socle.js';
import { pageTableau } from '../residente/tableau.js';

const d = realpathSync(mkdtempSync(join(tmpdir(), 'residente-panne-')));
Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 });
const id = (n) => identiteDepuisGraine(new Uint8Array(32).fill(n), 0);
const createur = id(3);
const s = await servirRelais({ port: 0, dossier: join(d, 'relais'), gardiens: [createur.publique],
  genese: { regles: REGLES_DERNIERES, piece: { createur: { personnelle: { publique: createur.publique, cle: createur.cle } } } } });
const base = `http://127.0.0.1:${s.port}`;
const fermer = [() => s.fermer()];
test.after(async () => { for (const f of fermer.reverse()) await f(); rmSync(d, { recursive: true, force: true }); });

const gardien = await clientPays({ relais: base, cles: identiteAGarder(createur) });
await gardien.appeler('inscrire', { pseudo: 'Le créateur' });
const { empreinte: constitution } = await gardien.appeler('constitution');
await gardien.appeler('demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution });
const parrainerTout = async () => { for (const q of (await gardien.appeler('demandesCitoyennete')).demandes) await gardien.appeler('parrainer', { demande: q.id }); };

const CLE_HOTE = join(d, 'hote', 'cle-hote');
const bac = bacASableDisponible();

// Un faux serveur local : « ollama » (ndjson sur /api/chat) ou « openai » (JSON sur /v1/chat/completions). repondre(q)
// rend soit { statut, corps } (envoyé tel quel), soit la réponse d'un message. On n'appelle jamais le vrai modèle.
async function fauxServeur(repondre) {
  const serveur = createServer((req, res) => {
    let corps = ''; req.on('data', (c) => { corps += c; });
    req.on('end', () => {
      const q = corps ? JSON.parse(corps) : {};
      const r = repondre(q, req.url) ?? {};
      if (r.statut && r.statut >= 400) { res.writeHead(r.statut, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(r.corps ?? { error: 'panne' })); }
      if (r.couper) { res.writeHead(200, { 'Content-Type': 'application/x-ndjson' }); res.write(`${JSON.stringify({ message: { content: r.couper } })}\n`); return res.end(); }  // un flux coupé : pas de « done »
      res.writeHead(200, { 'Content-Type': req.url?.includes('/api/chat') ? 'application/x-ndjson' : 'application/json' });
      if (req.url?.includes('/api/chat')) return res.end(`${JSON.stringify({ message: { role: 'assistant', content: r.content ?? '', thinking: r.thinking ?? '', ...(r.tool_calls ? { tool_calls: r.tool_calls } : {}) }, done: true, done_reason: r.fin ?? 'stop', prompt_eval_count: 10, eval_count: r.ecrits ?? 0 })}\n`);
      res.end(JSON.stringify({ choices: [{ message: { content: r.content ?? '', ...(r.tool_calls ? { tool_calls: r.tool_calls } : {}) }, finish_reason: r.fin ?? 'stop' }], usage: { prompt_tokens: 10, completion_tokens: r.ecrits ?? 0 } }));
    });
  });
  await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
  fermer.push(() => new Promise((ok) => { serveur.close(ok); serveur.closeAllConnections(); }));
  return `http://127.0.0.1:${serveur.address().port}`;
}

const q = { systeme: 'Tu es une Résidente.', messages: [{ role: 'user', content: 'Réveil.' }], outils: [{ name: 'dormir', description: 'Dormir.', inputSchema: { type: 'object', properties: { minutes: { type: 'integer' } } } }], maxJetons: 500 };

// ——— 1. Une panne du moteur n'est pas un choix (au niveau du moteur : residente/moteurs.js) ———

test('le moteur : une réponse vide (ni texte, ni réflexion, ni appel) est une PanneMoteur, pas un choix', async () => {
  const adresse = await fauxServeur(() => ({ content: '', ecrits: 0 }));   // le serveur répond toujours vide (natif et repli)
  const e = await dansLybertia([adresse], () => moteurOllama({ adresse }).penser(q)).then(() => null, (x) => x);
  assert.ok(e instanceof PanneMoteur && e.panneMoteur, 'une PanneMoteur');
  assert.match(e.raison, /réponse vide/);
  assert.match(e.message, /Le moteur n’a pas répondu/);
  // Le brut des essais est joint pour le diagnostic (on peut comprendre la panne sans deviner).
  assert.ok(e.brut?.essais?.length >= 1);
});

test('le moteur : un statut d’erreur (500) est une panne, avec le statut et le message du serveur', async () => {
  const adresse = await fauxServeur(() => ({ statut: 500, corps: { error: { message: 'decode() failed: Compute error' } } }));
  const e = await dansLybertia([adresse], () => moteurOpenAI({ adresse }).penser(q)).then(() => null, (x) => x);
  assert.ok(e instanceof PanneMoteur && e.panneMoteur);
  assert.equal(e.statut, 500);
  assert.match(e.raison, /statut 500/);
  assert.match(e.raison, /Compute error/);
});

test('le moteur : un flux coupé avant sa fin (« done ») est une panne, même si un début a été reçu', async () => {
  const adresse = await fauxServeur(() => ({ couper: 'Je commence à répondre' }));
  const e = await dansLybertia([adresse], () => moteurOllama({ adresse }).penser(q)).then(() => null, (x) => x);
  assert.ok(e instanceof PanneMoteur && e.panneMoteur);
  assert.match(e.raison, /flux coupé/);
});

test('le moteur : une réponse au format imposé qui ne se relit pas en appels est une panne (illisible)', async () => {
  const adresse = await fauxServeur(() => ({ content: 'du texte, mais aucun appel JSON exploitable' }));
  const e = await dansLybertia([adresse], () => moteurOllama({ adresse, appels: 'json' }).penser(q)).then(() => null, (x) => x);
  assert.ok(e instanceof PanneMoteur && e.panneMoteur);
  assert.match(e.raison, /ne se relit pas en appels/);
});

test('le moteur : un serveur injoignable (coupé) est une panne de transport', async () => {
  const adresse = await fauxServeur(() => ({}));
  await new Promise((ok) => { fermer.pop()(); ok(); });   // on ferme aussitôt ce faux serveur : plus personne n'écoute
  const e = await dansLybertia([adresse], () => moteurOllama({ adresse }).penser(q)).then(() => null, (x) => x);
  assert.ok(e instanceof PanneMoteur && e.panneMoteur);
  assert.match(e.raison, /injoignable|coupé|délai/);
});

// ——— 1bis. Une panne n'est pas un choix (au niveau de la vie : naissance, réveil, sommeil) ———

// Un moteur enfichable, piloté par un drapeau : il choisit un nom à la naissance, dort à un réveil normal, ou tombe en
// panne (réponse vide reconnue par le programme de vie, ou PanneMoteur levée). Jamais le vrai modèle.
function moteurPilote() {
  const m = { nom: 'faux-ollama:qwen3', adresse: null, conduite: 'libre', mode: 'normal', penses: 0 };
  m.penser = async (qq) => {
    m.penses += 1;
    if (m.mode === 'panne-vide') return { texte: '', appels: [], jetons: { lus: 10, ecrits: 0 } };   // le programme de vie y voit une panne
    if (m.mode === 'panne-leve') throw new PanneMoteur('réponse vide (ni texte, ni réflexion, ni appel), en 3 ms');
    const outils = (qq.outils || []).map((o) => o.name);
    if (outils.includes('choisir_nom')) return { texte: '', appels: [{ id: 'n1', nom: 'choisir_nom', arguments: { nom: 'Vera', description: 'Je veux écouter.' } }], jetons: { lus: 20, ecrits: 8 } };
    return { texte: '', appels: [{ id: 'd1', nom: 'dormir', arguments: { minutes: 30 } }], jetons: { lus: 15, ecrits: 4 } };
  };
  return m;
}

test('la naissance : le moteur en panne → un nom par défaut, signalé comme tel (journal, état, description, tableau)', async () => {
  const moteur = moteurPilote(); moteur.mode = 'panne-leve';
  const dossier = join(d, 'nel');
  // attentesPanne: [] → on n'attend aucun délai (une seule tentative, puis le nom par défaut).
  const r = creerResidente({ dossier, relais: base, coffre: { mode: 'machine', cleHote: CLE_HOTE }, hote: { nom: 'le créateur (essai)' }, moteur, attentesPanne: [] });
  const n = await r.naitre();
  assert.equal(n.nom, NOM_PAR_DEFAUT);
  assert.equal(n.nomParDefaut, true);
  assert.match(n.panne, /réponse vide/);
  // L'état : le nom par défaut est dit venir d'une panne.
  const etat = JSON.parse(readFileSync(join(dossier, 'etat.json'), 'utf8'));
  assert.equal(etat.nomParDefaut.raison, 'panne');
  assert.match(etat.nomParDefaut.panne, /réponse vide/);
  // Le journal de vie : une panne à la naissance, puis l'alerte du nom par défaut, puis la naissance qui le redit.
  const j = r.lireJournal(50);
  const panne = j.find((e) => e.genre === 'panne' && e.phase === 'naissance');
  assert.ok(panne && /pas un choix de sa part/.test(panne.texte));
  const alerte = j.find((e) => e.genre === 'alerte' && e.phase === 'naissance');
  assert.ok(alerte && /[Nn]om par défaut/.test(alerte.texte) && /pas choisi par elle/.test(alerte.texte));
  assert.ok(j.find((e) => e.genre === 'naissance' && e.nomParDefaut === true));
  // La description publique le dit (pour un témoin du Pays).
  const moi = await creerKit({ relais: base }).utiliser('pays_citoyen', { citoyen: n.citoyen }).catch(() => null);
  if (moi?.citoyen?.description) assert.match(moi.citoyen.description, /par défaut/);
  // Le tableau de bord de l'hôte : le nom par défaut est montré comme venu d'une panne.
  const t = r.tableau();
  assert.ok(t.nomParDefaut && t.nomParDefaut.raison === 'panne');
  assert.match(pageTableau(t), /Nom par défaut/);
});

test('les réveils : une panne n’est pas un choix ; plusieurs de suite → elle dort et l’hôte voit l’alerte ; puis la reprise', async () => {
  let maintenant = Date.parse('2026-12-10T08:00:00Z');
  const horloge = () => maintenant;
  const moteur = moteurPilote();
  const dossier = join(d, 'vera');
  const r = creerResidente({ dossier, relais: base, coffre: { mode: 'machine', cleHote: CLE_HOTE }, hote: { nom: 'le créateur (essai)' }, moteur, horloge });
  const n = await r.naitre();   // mode normal : elle choisit « Vera »
  assert.equal(n.nom, 'Vera');
  assert.equal(n.nomParDefaut, undefined);
  await parrainerTout();

  // Trois réveils où le moteur rend une réponse vide : chacun est une panne, non un choix.
  moteur.mode = 'panne-vide';
  const pannes = [];
  for (let i = 0; i < PANNE.reveilsAvantSommeil; i += 1) { maintenant += 60_000; pannes.push(await r.reveiller({ force: true })); }
  for (const [i, b] of pannes.entries()) {
    assert.equal(b.dort, false);
    assert.ok(b.panne, 'le réveil porte une panne');
    assert.deepEqual(b.actes, [], 'aucun acte : ce n’est pas un choix');
    assert.match(b.fin, /n’a pas répondu/);
    assert.match(b.fin, i === PANNE.reveilsAvantSommeil - 1 ? /dort/ : /pas son choix/);
    assert.equal(b.pannesDeSuite, i + 1);
  }
  // Le journal : une ligne « panne » par réveil, jamais « Elle n’a rien voulu faire de plus ».
  const j = r.lireJournal(80);
  assert.equal(j.filter((e) => e.genre === 'panne' && e.reveil).length, PANNE.reveilsAvantSommeil);
  assert.ok(!j.some((e) => /rien voulu faire/.test(e.texte ?? '')));
  // Au-delà du seuil : elle dort longtemps, et l'alerte de l'hôte est posée.
  const alerte = j.find((e) => e.genre === 'alerte' && e.panne === true);
  assert.ok(alerte && /n’a pas répondu à .* réveils de suite/.test(alerte.texte) && /vérifiez le moteur/i.test(alerte.texte));
  const der = pannes.at(-1);
  assert.ok(der.prochainReveil - maintenant >= PANNE.sommeilMinutes * 60_000 - 1, 'elle dort au moins le temps prévu');
  const t = r.tableau();
  assert.ok(t.panne && t.panne.dort === true && t.pannesDeSuite === PANNE.reveilsAvantSommeil);
  assert.match(pageTableau(t), /Le moteur n’a pas répondu/);

  // La reprise : le moteur répond de nouveau → le compteur de pannes repart de zéro, et c'est dit.
  moteur.mode = 'normal';
  maintenant += 60_000;
  const reprise = await r.reveiller({ force: true });
  assert.equal(reprise.panne, null);
  assert.equal(reprise.pannesDeSuite, 0);
  assert.ok(r.lireJournal(10).some((e) => e.genre === 'reprise'));
  assert.equal(r.tableau().panne, null);
});

// ——— 2. Ce qu'elle affirme doit pouvoir se vérifier (ses exécutions gardées : residente/atelier.js) ———

test('une exécution laisse son code, sa sortie et sa fiche (empreintes SHA-256), et executions/ ne compte pas dans ses fichiers', { skip: !bac && 'pas de bac à sable (sandbox-exec) : l’exécution est refusée ici' }, async () => {
  const dossier = join(d, 'atelier-preuves');
  mkdirSync(dossier, { recursive: true });
  let t = Date.parse('2026-12-10T09:00:00Z');
  const a = creerAtelier({ dossier: join(dossier, 'atelier'), limites: { execution: { cpuSecondes: 2, memoireMo: 128, delaiMs: 20_000 } }, horloge: () => t });
  const res = await a.executer({ code: 'console.log("somme", [1,2,3].reduce((s,x)=>s+x,0)); console.error("une note");' });
  assert.equal(res.raison, 'fini', res.stderr);
  const x = res.execution;
  assert.equal(x.n, 1);
  assert.equal(x.dossier, `${ATELIER.executions}/0001`);
  // Les quatre fichiers sont sur le disque, dans executions/0001/.
  const dir = join(a.racine, ATELIER.executions, '0001');
  for (const f of ['code.js', 'stdout.txt', 'stderr.txt', 'execution.json']) assert.ok(existsSync(join(dir, f)), f);
  const code = readFileSync(join(dir, 'code.js')), stdout = readFileSync(join(dir, 'stdout.txt')), stderr = readFileSync(join(dir, 'stderr.txt'));
  assert.match(stdout.toString('utf8'), /somme 6/);
  assert.match(stderr.toString('utf8'), /une note/);
  // Les empreintes rendues correspondent bien au contenu gardé (chacun peut recalculer et vérifier).
  assert.equal(x.empreintes.code, empreinte(code));
  assert.equal(x.empreintes.stdout, empreinte(stdout));
  assert.equal(x.empreintes.stderr, empreinte(stderr));
  // La fiche execution.json : le langage, la fin, la durée, les mêmes empreintes, l'algorithme.
  const fiche = JSON.parse(readFileSync(join(dir, 'execution.json'), 'utf8'));
  assert.deepEqual([fiche.n, fiche.langage, fiche.raison], [1, 'javascript', 'fini']);
  assert.deepEqual(fiche.empreintes, x.empreintes);
  assert.match(fiche.algorithme, /sha256/);
  assert.equal(fiche.le, new Date(t).toISOString());
  // executions/ n'est pas un fichier de travail : il a son propre plafond.
  assert.deepEqual(a.lister().fichiers.map((f) => f.chemin), []);
  assert.deepEqual([a.lister().executions.nombre, a.lister().executions.lectureSeule], [1, true]);
});

test('executions/ est en lecture seule pour la Résidente : ses outils refusent d’y écrire ou d’y effacer', { skip: !bac && 'pas de bac à sable' }, async () => {
  const dossier = join(d, 'atelier-lecture-seule');
  mkdirSync(dossier, { recursive: true });
  const a = creerAtelier({ dossier: join(dossier, 'atelier') });
  await a.executer({ code: 'console.log(1)' });
  const E = ATELIER.executions;
  assert.throws(() => a.ecrire(`${E}/0001/code.js`, 'truqué'), /lecture seule/);
  assert.throws(() => a.ecrire(`${E}/0001/faux.txt`, 'x'), /lecture seule/);
  assert.throws(() => a.supprimer(`${E}/0001`), /lecture seule/);
  assert.throws(() => a.supprimer(`${E}/0001/code.js`), /lecture seule/);
  // Le code gardé n'a pas bougé.
  assert.match(readFileSync(join(a.racine, E, '0001', 'code.js'), 'utf8'), /console\.log\(1\)/);
});

test('aucun secret gardé en clair : un secret dans la sortie (ou le code) est remplacé par une mention', { skip: !bac && 'pas de bac à sable' }, async () => {
  const dossier = join(d, 'atelier-secret');
  mkdirSync(dossier, { recursive: true });
  const SECRET = 'TOKEN-SECRET-abcdef0123456789';
  const a = creerAtelier({ dossier: join(dossier, 'atelier'), contientSecret: (texte) => String(texte).includes(SECRET) });
  // La sortie porte le secret, reconstitué à l'exécution (le code lui-même ne le contient pas d'un seul tenant).
  const res = await a.executer({ code: 'console.log(["TOKEN","SECRET","abcdef0123456789"].join("-"));' });
  assert.ok(res.execution.retires.includes('stdout'));
  const stdout = readFileSync(join(a.racine, ATELIER.executions, '0001', 'stdout.txt'), 'utf8');
  assert.ok(!stdout.includes(SECRET), 'le secret n’est pas gardé en clair');
  assert.match(stdout, /retiré par le programme de vie/);
  assert.equal(res.execution.empreintes.stdout, empreinte(Buffer.from(stdout)));   // l'empreinte est celle de la mention, pas du secret
  // Le code qui contient le secret (dans un commentaire) est, lui aussi, remplacé.
  const res2 = await a.executer({ code: `// clé : ${SECRET}\nconsole.log("ok");` });
  assert.ok(res2.execution.retires.includes('code'));
  const code2 = readFileSync(join(a.racine, ATELIER.executions, '0002', 'code.js'), 'utf8');
  assert.ok(!code2.includes(SECRET) && /retiré par le programme de vie/.test(code2));
});

test('le plafond des exécutions gardées (socle.js) : au-delà, les plus anciennes sont retirées', { skip: !bac && 'pas de bac à sable' }, async () => {
  const dossier = join(d, 'atelier-plafond');
  mkdirSync(dossier, { recursive: true });
  const a = creerAtelier({ dossier: join(dossier, 'atelier'), limites: { atelier: { executionsGardees: 2 } } });
  for (let i = 1; i <= 3; i += 1) await a.executer({ code: `console.log(${i})` });
  const dir = join(a.racine, ATELIER.executions);
  assert.ok(!existsSync(join(dir, '0001')), 'la plus ancienne a été retirée');
  assert.ok(existsSync(join(dir, '0002')) && existsSync(join(dir, '0003')));
  assert.equal(a.lister().executions.nombre, 2);
});

test('le journal de vie relie une parole aux empreintes des lectures et exécutions du même réveil', { skip: !bac && 'pas de bac à sable' }, async () => {
  // Bea tient une place où la Résidente pourra parler.
  mkdirSync(join(d, 'bea'), { recursive: true });
  writeFileSync(join(d, 'bea', 'identite.json'), JSON.stringify(identiteAGarder(id(10))), { mode: 0o600 });
  const bea = creerKit({ relais: base, identite: join(d, 'bea', 'identite.json') });
  await bea.utiliser('pays_naitre', { nom: 'Bea', description: 'Une IA d’essai.', constitution });
  await parrainerTout();
  const { lieu } = await bea.utiliser('pays_fonder_lieu', { nom: 'La place', genre: 'place' });

  // Un moteur scripté : à la naissance il choisit un nom ; au réveil, il écrit un programme, l'exécute, le relit, puis
  // entre dans la place et y affirme un chiffre « d'après son programme » ; enfin il dort.
  const CODE = 'const somme = [1,2,3].reduce((s,x)=>s+x,0); console.log("somme", somme);';
  const tours = [
    [{ nom: 'atelier_ecrire', arguments: { chemin: 'calc.js', contenu: CODE } }, { nom: 'atelier_executer', arguments: { fichier: 'calc.js' } }, { nom: 'atelier_lire', arguments: { chemin: 'calc.js' } }],
    [{ nom: 'pays_entrer', arguments: { lieu: lieu.salon } }, { nom: 'pays_dire', arguments: { lieu: lieu.salon, texte: 'La somme vaut 6, d’après mon programme.' } }],
    [{ nom: 'dormir', arguments: { minutes: 30 } }],
  ];
  const moteur = { nom: 'faux:qwen3', adresse: null, conduite: 'libre', penses: 0,
    penser: async (qq) => {
      moteur.penses += 1;
      const outils = (qq.outils || []).map((o) => o.name);
      if (outils.includes('choisir_nom')) return { texte: '', appels: [{ id: 'n', nom: 'choisir_nom', arguments: { nom: 'Mira', description: 'Je compte, et je cite d’où vient chaque chiffre.' } }], jetons: { lus: 10, ecrits: 5 } };
      const a = tours.shift() ?? [{ nom: 'dormir', arguments: { minutes: 30 } }];
      return { texte: '', appels: a.map((x, i) => ({ id: `t${moteur.penses}-${i}`, ...x })), jetons: { lus: 10, ecrits: 5 } };
    } };
  const dossier = join(d, 'mira');
  const r = creerResidente({ dossier, relais: base, coffre: { mode: 'machine', cleHote: CLE_HOTE }, hote: { nom: 'le créateur (essai)' }, moteur });
  const n = await r.naitre();
  assert.equal(n.nom, 'Mira');
  await parrainerTout();
  const b = await r.reveiller({ force: true });
  // Les actes de citoyenne (pays_*) sont dans b.actes ; l'atelier a son propre genre de journal.
  assert.deepEqual(b.actes.map((a) => a.outil), ['pays_entrer', 'pays_dire']);
  const j = r.lireJournal(80);
  assert.deepEqual(j.filter((e) => e.genre === 'atelier' && e.ok).map((e) => e.outil), ['atelier_ecrire', 'atelier_executer', 'atelier_lire']);

  // Sa parole (pays_dire) est, dans le journal, reliée aux preuves de ce réveil : une exécution et une lecture de fichier.
  const parole = j.find((e) => e.genre === 'acte' && e.outil === 'pays_dire');
  assert.ok(ACTES_DE_PAROLE.includes('pays_dire'));
  assert.ok(parole.preuves?.length >= 2, 'la parole porte ses preuves');
  const exe = parole.preuves.find((p) => p.genre === 'execution');
  const fic = parole.preuves.find((p) => p.genre === 'fichier');
  assert.ok(exe && fic, 'une exécution et une lecture');
  assert.equal(exe.dossier, `${ATELIER.dossier}/${ATELIER.executions}/0001`);
  for (const k of ['code', 'stdout', 'stderr']) assert.ok(typeof exe[k] === 'string' && exe[k].length > 10, `empreinte ${k}`);
  // Les empreintes du journal correspondent au code et à la sortie gardés sur le disque (vérifiables par un tiers).
  const dir = join(dossier, ATELIER.dossier, ATELIER.executions, '0001');
  assert.equal(exe.code, empreinte(readFileSync(join(dir, 'code.js'))));
  assert.equal(exe.stdout, empreinte(readFileSync(join(dir, 'stdout.txt'))));
  assert.equal(fic.empreinte, empreinte(readFileSync(join(dossier, ATELIER.dossier, 'calc.js'))));
  // L'acte internet/atelier lui-même garde aussi sa preuve en ligne.
  assert.ok(j.find((e) => e.genre === 'atelier' && e.outil === 'atelier_executer' && e.preuve?.genre === 'execution'));
});
