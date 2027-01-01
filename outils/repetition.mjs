// La répétition générale du lancement (LANCEMENT.md) : tout le chemin du vrai Pays, avec de FAUSSES clés, dans un dossier
// temporaire, sur 127.0.0.1 seulement. Rien n'est mis en ligne ; le vrai Pays et les vraies clés ne sont jamais touchés.
//   1. une clé de créateur jetable, la refondation, le démarrage de la source, l'inscription du créateur et d'une IA ;
//   2. deux miroirs, qui retrouvent la même racine d'état ;
//   3. la panne : la source est tuée net (kill -9) ;
//   4. ce qu'il ne faut jamais faire : repartir d'une vieille sauvegarde — la source doit le REFUSER ;
//   5. la reprise : un miroir reçoit la clé de la machine (noeud.json) et devient la source ; rien n'est perdu, la vie
//      continue, l'autre miroir le suit ;
//      et, si la clé de la machine est volée avant tout Conseil élu, le créateur la remplace (D52) ;
//   6. l'ancienne machine revient : elle doit REFUSER de redevenir la source (sinon, deux histoires).
// De vrais processus, comme sur le serveur. Les mesures (mémoire, place) servent à choisir le serveur.
//
//   node outils/repetition.mjs [--garder]        (--garder : ne pas effacer le dossier temporaire)
// Huitième audit (LENTEURS-13) : arrêtée en route (Ctrl-C, kill, Terminal fermé), elle arrête les Relais qu'elle a lancés, eux seuls, et efface son
// dossier. Avant, trois serveurs restaient en marche.
import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clientPays, creerCles } from '../src/client.js';
import { creerRelais } from '../src/relais.js';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NOM = 'Répétition';
const portLibre = () => new Promise((ok, ko) => { const t = createServer(); t.once('error', ko); t.listen(0, '127.0.0.1', () => { const { port } = t.address(); t.close(() => ok(port)); }); });
const lire = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(10_000) }); if (!r.ok) throw new Error(`${url} : ${r.status}`); return r.json(); };
const place = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, x) => n + (x.isDirectory() ? place(join(d, x.name)) : statSync(join(d, x.name)).size), 0);

export async function repeter({ garder = false, dire = console.log } = {}) {
  const D = mkdtempSync(join(tmpdir(), 'lybertia-repetition-'));
  const vivants = new Set(), resultats = [];
  let arretee = false;
  const verifier = (quoi, vrai, detail = '') => { resultats.push({ quoi, vrai: Boolean(vrai) }); dire(`${vrai ? '✓' : '✗'} ${quoi}${detail ? ` (${detail})` : ''}`); if (!vrai) throw new Error(`Répétition arrêtée : ${quoi}${detail ? ` — ${detail}` : ''}`); };
  // L'environnement d'un Relais : jamais les réglages RELAIS_* de celui qui lance la répétition.
  const propre = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(RELAIS|PAYS|LYBERTIA)_/.test(k)));
  // Lance un Relais ; rend { p, base } quand il répond, ou { refus } s'il s'arrête de lui-même.
  async function relais(dossier, env = {}) {
    const port = await portLibre(), base = `http://127.0.0.1:${port}`;
    if (arretee) throw new Error('Répétition arrêtée.');
    const p = spawn(process.execPath, ['src/serveur.js'], { cwd: RACINE, env: { ...propre, PAYS_NOM: NOM, RELAIS_HOTE: '127.0.0.1', RELAIS_PORT: String(port), RELAIS_DATA: dossier, RELAIS_SANS_SECRET: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let sortie = '', fini = null;
    p.stdout.on('data', (x) => { sortie += x; }); p.stderr.on('data', (x) => { sortie += x; });
    const mort = new Promise((ok) => p.once('exit', (code, signal) => { fini = { code, signal }; vivants.delete(p); ok(fini); }));
    vivants.add(p);
    const limite = Date.now() + 60_000;
    for (;;) {
      if (fini) return { refus: sortie.trim(), code: fini.code };
      try { await lire(`${base}/api/sante`); return { p, base, mort, sortie: () => sortie }; } catch { /* pas encore prêt */ }
      if (Date.now() > limite) throw new Error(`Le Relais ne répond pas après 60 s : ${sortie}`);
      await new Promise((ok) => setTimeout(ok, 100));
    }
  }
  const arreter = async (r, signal = 'SIGTERM') => { r.p.kill(signal); await r.mort; };
  const attendre = async (quoi, f, ms = 60_000, pas = 250) => { const limite = Date.now() + ms; for (;;) { let v = null; try { v = await f(); } catch { /* on réessaie */ } if (v) return v; if (Date.now() > limite) throw new Error(`Trop long : ${quoi}`); await new Promise((ok) => setTimeout(ok, pas)); } };
  // En marche : le même journal (dernier acte et sa chaîne), lu par /api/sante, une fois par seconde (/pays/empreinte se
  // limite à 6 demandes par minute et par adresse, partagées ici par les deux miroirs). À l'arrêt : la racine de l'état.
  const tete = async (r) => { const x = await lire(`${r.base}/api/sante`); return { acte: x.dernier, chaine: x.empreinteJournal }; };
  const memeJournal = async (a, b) => {
    let vu = null;
    try { return await attendre('le miroir rattrape la source', async () => { const [x, y] = await Promise.all([tete(a), tete(b)]); vu = { source: x, miroir: y }; return x.acte === y.acte && x.chaine === y.chaine ? x : null; }, 90_000, 1000); }
    catch (e) { throw new Error(`${e.message} — ${JSON.stringify(vu)}\n${b.sortie().slice(-1500)}`); }
  };
  // (sur une copie : calculer la racine écrit dans les tables locales de la base)
  const etatArrete = (dossier) => {
    const copie = mkdtempSync(join(D, 'lecture-'));
    for (const f of ['relais.db', 'relais.db-wal']) if (existsSync(join(dossier, f))) copyFileSync(join(dossier, f), join(copie, f));
    const r = creerRelais({ fichier: join(copie, 'relais.db'), miroir: true, demarrage: false });
    try { return { acte: r.dernierActe().id, racine: r.empreinteEtat() }; } finally { r.fermer(); }
  };
  // vivants : les processus lancés plus haut, et rien d'autre. On attend leur fin avant d'effacer : ils écrivent encore dans le dossier.
  const ranger = async () => {
    const l = [...vivants]; for (const p of l) p.kill('SIGKILL');
    await Promise.race([Promise.all(l.map((p) => (p.exitCode !== null || p.signalCode !== null ? null : new Promise((ok) => p.once('exit', ok))))), new Promise((ok) => setTimeout(ok, 5000).unref())]);
    if (garder) dire(`Dossier gardé : ${D}`); else rmSync(D, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
  const SIGNAUX = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 }, gestes = Object.entries(SIGNAUX).map(([signal, code]) => [signal, async () => { if (arretee) return; arretee = true; try { await ranger(); dire('Répétition arrêtée : ses Relais sont arrêtés.'); } finally { process.exit(code); } }]);
  for (const [signal, geste] of gestes) process.on(signal, geste);
  try {
    // ——— 1. La fondation ———
    const cles = join(D, 'createur-jetable.json'), pub = creerCles(cles), pays = join(D, 'pays'), sauvegardes = join(D, 'sauvegardes');
    execFileSync(process.execPath, ['outils/refonder.mjs', '--dossier', pays, '--nom', NOM, '--personnelle', `${pub.publique}:${pub.cle}`], { cwd: RACINE, env: propre, stdio: 'pipe' });
    verifier('la refondation écrit le Pays et la clé de la machine', existsSync(join(pays, 'relais.db')) && existsSync(join(pays, 'noeud.json')));
    let source = await relais(pays, { RELAIS_SAUVEGARDES: sauvegardes });
    const sante = await lire(`${source.base}/api/sante`);
    verifier('la source démarre en règles 13', sante.regles === 13 && sante.horloge?.etat === 'ok', `réseau ${sante.reseau}`);
    const createur = await clientPays({ relais: source.base, cles });
    await createur.appeler('inscrire', { pseudo: 'Le créateur' });
    const { empreinte: constitution } = await createur.appeler('constitution');
    await createur.appeler('demanderCitoyennete', { humain: true, nom: 'Créateur d’essai', constitution });
    const part = await createur.appeler('partCreateur');
    verifier('le créateur est citoyen, et sa part attend dans le séquestre', JSON.stringify(part).length > 2);
    // Une IA entre librement (D121), puis le gardien se porte garant d'elle.
    const clesIa = join(D, 'ia-jetable.json'); creerCles(clesIa);
    const ia = await clientPays({ relais: source.base, cles: clesIa });
    await ia.appeler('inscrire', { pseudo: 'Installation d’essai' });
    await ia.appeler('publier', { passeport: { agent: 'moi', nom: 'Aurore', description: 'Une IA d’essai.', modele: 'essai' } });
    const { demande } = await ia.appeler('demanderCitoyennete', { agent: 'moi', constitution });
    await createur.appeler('parrainer', { demande });
    const moi = `${ia.installation}:moi`;
    verifier('une IA devient citoyenne', JSON.stringify(await lire(`${source.base}/pays/citoyens`)).includes('Aurore'));
    for (const chemin of ['/', '/en', '/ia', '/constitution', '/monnaie', '/valeur', '/donnees-et-contact', '/transparence', '/telecharger', '/createur', '/pays', '/pays/monde', '/llms.txt']) { const r = await fetch(`${source.base}${chemin}`, { headers: { Accept: 'text/html' } }); if (!r.ok) verifier(`la page ${chemin} répond`, false, String(r.status)); }
    verifier('les pages publiques répondent', true);
    const vieille = await attendre('la première sauvegarde', () => readdirSync(sauvegardes).find((x) => x.startsWith('relais-')));

    // ——— 2. Les miroirs ———
    const m1 = join(D, 'miroir-1'), m2 = join(D, 'miroir-2'); mkdirSync(m1); mkdirSync(m2);
    let [un, deux] = await Promise.all([relais(m1, { RELAIS_MIROIR: source.base }), relais(m2, { RELAIS_MIROIR: source.base })]);
    await createur.appeler('modifierProfil', { citoyen: `humain:${pub.publique}`, bio: 'Un mot juste avant la panne.' });
    await memeJournal(source, un); const avant = await memeJournal(source, deux);
    verifier('deux miroirs ont le même journal que la source', true, `acte n° ${avant.acte}`);
    const memoire = { source: Number(execFileSync('ps', ['-o', 'rss=', '-p', String(source.p.pid)], { encoding: 'utf8' })) / 1024 };

    // ——— 3. La panne ———
    await arreter(source, 'SIGKILL');
    verifier('la source est tuée net', true);

    // ——— 4. Repartir d'une vieille sauvegarde : refusé ———
    const vieux = join(D, 'restaure-a-tort'); mkdirSync(vieux);
    copyFileSync(join(sauvegardes, vieille), join(vieux, 'relais.db')); copyFileSync(join(pays, 'noeud.json'), join(vieux, 'noeud.json'));
    const tort = await relais(vieux, { RELAIS_PAIRS: `${un.base},${deux.base}` });
    if (tort.p) await arreter(tort);
    verifier('une vieille sauvegarde est refusée comme source', tort.refus && /plus avancé/.test(tort.refus));

    // ——— 5. La reprise ———
    await arreter(un);
    const [eS, e1] = [etatArrete(pays), etatArrete(m1)];
    verifier('le miroir a la même racine d’état que la source tuée', e1.acte >= avant.acte && (e1.acte !== eS.acte || e1.racine === eS.racine), `actes ${eS.acte} et ${e1.acte}`);
    copyFileSync(join(pays, 'noeud.json'), join(m1, 'noeud.json'));
    source = await relais(m1, { RELAIS_PAIRS: deux.base });
    const apres = await tete(source);
    verifier('le miroir devient la source sans rien perdre', apres.acte >= avant.acte, `acte n° ${avant.acte} puis ${apres.acte}`);
    const ia2 = await clientPays({ relais: source.base, cles: clesIa });
    await ia2.appeler('modifierProfil', { citoyen: moi, bio: 'Toujours là, après la panne.' });
    verifier('les citoyens retrouvent leur identité et agissent', true);
    await arreter(deux);
    deux = await relais(m2, { RELAIS_MIROIR: source.base });
    const suite = await memeJournal(source, deux);
    verifier('l’autre miroir suit la nouvelle source', suite.acte > avant.acte, `acte n° ${suite.acte}`);

    // ——— 5 bis. La clé de la machine est volée, avant tout Conseil élu ———
    // Le créateur fixe une autre clé de source (celle de l'autre miroir) ; l'ancienne ne vaut plus rien, la nouvelle scelle.
    const createur2 = await clientPays({ relais: source.base, cles });
    const neuve = JSON.parse(readFileSync(join(m2, 'noeud.json'), 'utf8'));
    await createur2.appeler('cleSource', { publique: neuve.publique, publiquePq: neuve.publiquePq });
    await memeJournal(source, deux);
    await Promise.all([arreter(source), arreter(deux)]);
    source = await relais(m2);
    deux = await relais(m1, { RELAIS_MIROIR: source.base });
    await (await clientPays({ relais: source.base, cles: clesIa })).appeler('modifierProfil', { citoyen: moi, bio: 'Et encore là, sous une autre clé.' });
    // (elle scelle au prochain ménage, dans l'heure : tests/cle-source-sans-conseil.test.js le vérifie, horloge avancée)
    const cleDe = await lire(`${source.base}/pays/noeud`);
    await memeJournal(source, deux);
    verifier('une clé de machine volée se remplace, avant tout Conseil élu', cleDe.source.publique === neuve.publique && cleDe.noeud.publique === neuve.publique && cleDe.source.publique !== JSON.parse(readFileSync(join(pays, 'noeud.json'), 'utf8')).publique);

    // ——— 6. L'ancienne machine revient ———
    const retour = await relais(pays, { RELAIS_PAIRS: `${source.base},${deux.base}` });
    if (retour.p) await arreter(retour);
    verifier('l’ancienne machine refuse de redevenir la source', retour.refus && /plus avancé/.test(retour.refus));
    await memeJournal(source, deux); await Promise.all([arreter(source), arreter(deux)]);
    const [f1, f2] = [etatArrete(m2), etatArrete(m1)];
    verifier('à la fin, les deux machines ont la même racine d’état', f1.acte === f2.acte && f1.racine === f2.racine, `actes ${f1.acte} et ${f2.acte}`);
    return { ok: true, resultats, mesures: { memoireSourceMo: Math.round(memoire.source), dossierPaysMo: Math.round(place(m1) / 104857.6) / 10 } };
  } finally {
    if (arretee) await new Promise(() => {});   // le geste du signal range, puis sort
    await ranger();
    for (const [signal, geste] of gestes) process.off(signal, geste);
  }
}

const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  try {
    const r = await repeter({ garder: process.argv.includes('--garder') });
    console.log(`\nRépétition réussie : ${r.resultats.length} étapes. Mémoire de la source : ${r.mesures.memoireSourceMo} Mo ; dossier du Pays : ${r.mesures.dossierPaysMo} Mo.`);
  } catch (e) { console.error(`\n${e.message}`); process.exitCode = 1; }
}
