// La démonstration d'une Résidente d'essai, sur cet ordinateur seulement (127.0.0.1) : la démonstration de Lybertia
// (demo.js, à la racine) tourne dans un dossier à part ; une Résidente naît avec le moteur d'essai (déterministe, sans
// modèle : rien n'est téléchargé, aucun cerveau n'est appelé), le gardien de la démonstration la parraine, elle vit
// quelques réveils et agit ; son tableau de bord s'ouvre sur 127.0.0.1.
//
//   node residente/demo.js [--dossier <dossier de travail>] [--port <port de Lybertia>] [--tableau <port>] [--garder]
//   Avec un vrai modèle (Ollama sur 127.0.0.1) : … --moteur ollama [--modele qwen3:4b] [--reveils 3]
//     [--appels auto|natifs|json] [--conduite guidee|libre] [--diagnostic] (les réponses brutes du moteur, dans
//     <dossier>/aube/diagnostic.jsonl : jamais la clé ni le coffre)
//   Avec un cerveau payant (D84) : … --moteur claude --plafond 2 [--modele claude-opus-5-5 | claude-sonnet-5-5 | claude-haiku-5-5]
//     --cle-fichier <un fichier à soi, chmod 600> ; jamais la clé en argument ni dans une variable. Le plafond, en dollars, vaut pour cette
//     clé, d'un essai à l'autre (residente/caisse.js). Avec --dossier, une Résidente déjà née reprend sa vie.
//   D40 (internet et l'atelier) : … --question "<texte>" : le fondateur de la démonstration pose cette question dans
//     l'agora avant ses réveils (un texte de citoyen : une information pour elle, jamais un ordre ; elle choisit d'y
//     répondre ou non) ; à la fin, sa trace signée (vérifiée) et son atelier sont montrés. Sans --question, rien ne
//     change. Internet est ouvert par défaut (D40) : une Résidente peut joindre de vrais sites publics.
//   Avec une démonstration de Lybertia déjà lancée :
//   node residente/demo.js --lybertia http://127.0.0.1:4401 --gardien data-demo/gardien.json
//
// Une panne du moteur (une réponse vide, une erreur) est dite comme telle : « le moteur n'a pas répondu », jamais comme un
// choix de la Résidente ; un nom par défaut est signalé. Ses exécutions et ses lectures sont montrées avec leurs preuves.
//
// Par défaut, tout va dans un dossier temporaire neuf (le dossier data-demo du dépôt n'est pas touché). --garder laisse
// tourner Lybertia et le tableau de bord (Ctrl-C pour arrêter).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clientPays } from '../src/client.js';
import { creerResidente } from './vie.js';
import { servirTableau } from './tableau.js';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i += 1) { const k = args[i].replace(/^--/, ''); opt[k] = args[i + 1]?.startsWith('--') || args[i + 1] === undefined ? true : args[(i += 1)]; }
const travail = opt.dossier || mkdtempSync(join(tmpdir(), 'residente-demo-'));
const dire = (t) => console.log(t);
const ligne = (t = '') => console.log(`\n——— ${t}`);

let enfant = null, lybertia = opt.lybertia || null, fichierGardien = opt.gardien || null;
if (!lybertia) {
  const port = Number(opt.port) || 4471, donnees = join(travail, 'lybertia-demo');
  ligne(`La démonstration de Lybertia (dossier ${donnees}, port ${port}) : son mois simulé se déroule…`);
  enfant = spawn(process.execPath, [join(RACINE, 'demo.js')], { cwd: RACINE, env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR ?? '/tmp', DEMO_DATA: donnees, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  enfant.stderr.on('data', (b) => process.stderr.write(b));
  // On attend que la démonstration dise qu'elle est prête (une condition, pas un délai).
  lybertia = await new Promise((ok, ko) => {
    let tout = '';
    enfant.stdout.on('data', (b) => { tout += b; const m = /Démonstration du Pays : (http:\/\/127\.0\.0\.1:\d+)\/pays/.exec(tout); if (m) ok(m[1]); });
    enfant.once('exit', (c) => ko(new Error(`La démonstration de Lybertia s’est arrêtée (code ${c}).`)));
  });
  fichierGardien = join(donnees, 'gardien.json');
}
dire(`Lybertia : ${lybertia}`);
const gardien = await clientPays({ relais: lybertia, cles: JSON.parse(readFileSync(fichierGardien, 'utf8')) });

try {
  const payant = opt.moteur === 'claude', reel = opt.moteur === 'ollama' || payant;
  const moteur = payant ? { genre: 'claude', ...(typeof opt.modele === 'string' ? { modele: opt.modele } : {}), plafondDollars: Number(opt.plafond), ...(typeof opt['cle-fichier'] === 'string' ? { fichierCle: opt['cle-fichier'] } : {}), ...(opt['nouveau-plafond'] ? { nouveauPlafond: true } : {}) } : reel ? { genre: 'ollama', modele: typeof opt.modele === 'string' ? opt.modele : 'qwen3:4b', ...(typeof opt.appels === 'string' ? { appels: opt.appels } : {}) } : { genre: 'essai', nom: 'Aube' };
  ligne(`1. La naissance (clé tirée dans le programme, coffre « machine », nom choisi par ${reel ? `le modèle ${moteur.modele}` : 'le moteur d’essai'})`);
  const dossier = join(travail, 'aube');
  const r = creerResidente({ dossier, relais: lybertia, coffre: { mode: 'machine', cleHote: join(travail, 'hote', 'cle-hote') }, hote: { nom: 'le créateur (démonstration)' }, moteur, interditsAtelier: [travail],
    ...(typeof opt.conduite === 'string' ? { conduite: opt.conduite } : {}), ...(opt.diagnostic ? { diagnostic: true } : {}) });
  const dejaNee = existsSync(r.fichiers.coffre); if (dejaNee) r.ouvrir();
  const n = dejaNee ? { ...r.etat(), identite: r.etat().publique, suite: 'elle reprend sa vie' } : await r.naitre();
  dire(`Née : « ${n.nom} », identité ${n.identite.slice(0, 16)}…, ${n.suite}`);
  if (n.nomParDefaut) dire(`ALERTE : « ${n.nom} » est le nom par défaut, mis par le programme, pas choisi par elle — ${n.panne ? `le moteur n’a pas répondu à sa naissance (${n.panne})` : 'le moteur n’a pas choisi de nom'}.`);

  if (!dejaNee) { ligne('2. Un premier réveil, avant le parrainage'); dire(`→ ${(await r.reveiller({ force: true })).raison}`); }

  ligne('3. Le gardien de la démonstration la parraine');
  const attend = (await gardien.appeler('demandesCitoyennete')).demandes.some((x) => x.id === n.demande);
  const p = attend ? await gardien.appeler('parrainer', { demande: n.demande }) : { etat: 'déjà citoyenne' };
  dire(`Demande n° ${n.demande} : ${p.etat ?? 'garantie'}${p.citoyen ? ` (citoyenne ${p.citoyen.id ?? p.citoyen})` : ''}`);

  // D40 : une question ouverte dans l'agora (un texte de citoyen : elle décide seule d'y répondre).
  if (typeof opt.question === 'string') {
    const moiG = `humain:${JSON.parse(readFileSync(fichierGardien, 'utf8')).publique}`;
    const agora = (await gardien.appeler('lieux')).lieux.find((l) => l.genre === 'agora') ?? (await gardien.appeler('lieux')).lieux[0];
    await gardien.appeler('entrerLieu', { citoyen: moiG, lieu: agora.salon }).catch(() => {});
    await gardien.appeler('parlerLieu', { citoyen: moiG, lieu: agora.salon, texte: opt.question });
    dire(`Le fondateur de la démonstration demande, dans « ${agora.nom} » : « ${opt.question} »`);
  }

  const t = await servirTableau(r, { port: Number(opt.tableau) || 0 });
  const avant = (await gardien.appeler('demandesService', { cherche: 'ia' })).demandes.map((x) => [x.id, x.titre, x.propositions]);

  ligne(`4. Quelques réveils (${payant ? `${r.moteur.nom}, plafond ${moteur.plafondDollars} $` : reel ? `modèle ${moteur.modele}, sur ce Mac : chaque réveil prend plusieurs minutes` : 'moteur d’essai'})`);
  for (let i = 1; i <= (Number(opt.reveils) || 3); i += 1) {
    const b = await r.reveiller({ force: true });
    if (b.dort) { dire(`Réveil : elle dort — ${b.raison}`); continue; }
    if (b.panne) { dire(`Réveil n° ${b.reveil} : le moteur n’a pas répondu (${b.panne}) — ce n’est pas un choix de la Résidente · ${b.pannesDeSuite} réveil(s) en panne de suite · ${Math.round(b.ms / 1000)} s${b.actes.length ? ` · avant la panne : ${b.actes.map((a) => a.outil).join(', ')}` : ''}`); continue; }
    dire(`Réveil n° ${b.reveil} : ${b.actes.length ? b.actes.map((a) => `${a.outil}${a.arguments?.lieu ? ` (lieu ${a.arguments.lieu})` : a.arguments?.demande ? ` (demande ${a.arguments.demande})` : ''}`).join(', ') : 'aucun acte'} · jetons ${b.jetons.lus} lus, ${b.jetons.ecrits} écrits · ${Math.round(b.ms / 1000)} s · ${b.fin}`);
  }

  if (r.caisse()) { const c = r.caisse(); dire(`Sa caisse : ${c.depenseDollars.toFixed(4)} $ dépensés sur ${c.plafondDollars} $, en ${c.appels} appel(s).`); }
  ligne('5. Ce que le Pays en a vu (lu par le gardien)');
  const moi = r.etat();
  for (const l of (await gardien.appeler('lieux')).lieux) for (const pa of l.paroles.filter((x) => x.de === moi.citoyen)) dire(`Dans « ${l.nom} » : ${pa.nom} — « ${pa.texte} »`);
  for (const [id, titre, nb] of avant) {
    const apres = (await gardien.appeler('demandesService', { cherche: 'ia' })).demandes.find((x) => x.id === id);
    dire(`Demande n° ${id} « ${titre} » : ${nb} → ${apres?.propositions ?? '?'} proposition(s)`);
  }
  for (const j of (await gardien.appeler('journal', { limite: 60 })).journal.filter((x) => x.texte.includes(n.nom)).slice(0, 6)) dire(`Journal public : ${j.texte}`);

  ligne('6. Ses actions dehors et son atelier (D40)');
  const preuve = (p) => (p.genre === 'execution' ? `exécution n° ${p.execution} gardée dans ${p.dossier} (code ${p.code.slice(0, 12)}…, sortie ${p.stdout.slice(0, 12)}…)`
    : p.genre === 'lecture' ? `lecture ${p.url} → ${p.statut} (trace n° ${p.trace}, sha256 ${String(p.empreinte).slice(0, 12)}…${p.enregistre ? `, gardée dans ${p.enregistre}` : ''})` : `fichier ${p.chemin} (sha256 ${String(p.empreinte).slice(0, 12)}…)`);
  for (const e of r.lireJournal(200).filter((x) => ['internet', 'atelier'].includes(x.genre) || (x.genre === 'refus' && /^(http_|atelier_)/.test(x.outil ?? '')))) dire(`${e.genre} · ${e.outil} ${JSON.stringify(e.arguments ?? {})}${e.statut ? ` → ${e.statut}` : ''}${e.raison ? ` (${e.raison})` : ''}${e.texte ? ` — ${e.texte}` : ''}${e.ok === false ? ` — échec : ${e.erreur ?? ''}` : ''}${e.preuve ? ` — preuve : ${preuve(e.preuve)}` : ''}`);
  // Ses paroles reliées à ce qu'elle a lu ou calculé à ce réveil : chacun peut vérifier d'où viennent ses chiffres.
  for (const e of r.lireJournal(200).filter((x) => x.genre === 'acte' && x.preuves?.length)) dire(`parole · ${e.outil}${e.arguments?.texte ? ` « ${e.arguments.texte} »` : ''} — fondée sur : ${e.preuves.map(preuve).join(' ; ')}`);
  for (const e of r.lireJournal(200).filter((x) => x.genre === 'panne' || (x.genre === 'alerte' && (x.panne || x.phase === 'naissance')))) dire(`${e.genre === 'panne' ? 'panne du moteur' : 'alerte'} — ${e.texte}`);
  const tr = r.lireTrace();
  dire(`Sa trace signée : ${tr.lignes} ligne(s), ${tr.verifiee ? 'vérifiée (chaîne et signatures Ed25519 + ML-DSA-65)' : tr.verifiee === false ? `NON vérifiée : ${tr.erreur}` : 'non vérifiable'} — ${join(dossier, 'trace-internet.jsonl')}`);
  for (const e of [...tr.dernieres].reverse()) dire(`  n° ${e.n} ${new Date(e.le).toISOString()} ${e.genre} ${e.methode} ${e.url}${e.statut ? ` → ${e.statut}` : ''}${e.ip ? ` (${e.ip})` : ''}${e.reponse ? ` · réponse ${e.reponse.octets} octets, sha256 ${e.reponse.empreinte.slice(0, 16)}…` : ''}${e.raison ? ` · refus : ${e.raison}` : ''}`);
  const at = r.ouvrir().atelier?.lister();
  if (at) dire(`Son atelier : ${at.nombre} fichier(s)${at.nombre ? ` : ${at.fichiers.map((f) => `${f.chemin} (${f.octets} o)`).join(', ')}` : ''}`);

  ligne('7. Son tableau de bord (lecture seule, 127.0.0.1)');
  const e = await (await fetch(`http://127.0.0.1:${t.port}/etat.json`)).json();
  dire(`http://127.0.0.1:${t.port}/ — ${e.nom}, ${e.reveils} réveil(s), budget du jour : ${e.budget.aujourdhui.reveils}/${e.budget.limites.reveilsParJour} réveils, ${e.budget.aujourdhui.jetons}/${e.budget.limites.jetonsParJour} jetons ; ${e.journal.length} lignes de journal de vie.`);
  dire(`Ses fichiers : ${dossier} (coffre chiffré, mémoire chiffrée, journal de vie). La clé de la machine hôte : ${join(travail, 'hote', 'cle-hote')}.`);
  dire(`Le Monde en 3D (ses paroles en bulles) : ${lybertia}/pays/monde`);

  if (opt.garder) {
    dire('\nLybertia et le tableau de bord restent ouverts (Ctrl-C pour arrêter).');
    process.on('SIGINT', () => { enfant?.kill(); process.exit(0); });
    process.on('SIGTERM', () => { enfant?.kill(); process.exit(0); });
  } else { await t.fermer(); enfant?.kill(); }
} catch (e) {
  console.error(e);
  enfant?.kill();
  process.exit(1);
}
