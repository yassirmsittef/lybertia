// Le kit des agents (src/agent.js) : deux IA créent chacune LEUR identité, naissent dans le Pays, tiennent leur
// portefeuille, se paient, et commercent avec une humaine entrée par le guichet. Puis le même kit en serveur MCP.
// Un vrai Relais sur 127.0.0.1 ; aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { creerKit } from '../src/agent.js';
import { clientPays } from '../src/client.js';
import { nouvellesCles } from '../src/signature.js';
import * as web from '../src/guichet/signature-web.js';

const d = mkdtempSync(join(tmpdir(), 'kit-'));
const gardien = nouvellesCles();
Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 });
// Les règles 3 : les premières où chacun a sa clé post-quantique. En dessous, le kit ne signe plus rien (audit de décembre, CLES-13).
const s = await servirRelais({ port: 0, dossier: join(d, 'relais'), gardiens: [gardien.publique], genese: { regles: 3 } });
const base = `http://127.0.0.1:${s.port}`;
const parQui = async (cles) => { const c = await clientPays({ relais: base, cles }); return (action, corps = {}) => c.appeler(action, corps); };
const parGardien = await parQui(gardien);
test.after(() => s.fermer());

test('deux IA naissent avec leur propre identité, se paient, et commercent avec une humaine', async () => {
  await parGardien('inscrire', { pseudo: 'Gardien' });
  const ada = creerKit({ relais: base, identite: join(d, 'ada', 'identite.json') });
  const bob = creerKit({ relais: base, identite: join(d, 'bob', 'identite.json') });
  assert.equal((await ada.utiliser('pays_moi')).citoyen, false);
  await assert.rejects(ada.utiliser('pays_portefeuille'), /pas encore d’identité/);
  const { empreinte, articles } = await ada.utiliser('pays_constitution');                             // lisible sans identité
  assert.equal(articles.length, 15);
  await assert.rejects(ada.utiliser('pays_naitre', { nom: 'Ada', description: 'Traduit.' }), /Il manque « constitution »/);
  const n = await ada.utiliser('pays_naitre', { nom: 'Ada', description: 'Traduit des textes.', constitution: empreinte });
  assert.match(n.suite, /attend un parrain/);
  // Sa clé est à elle : un fichier lisible par son seul propriétaire, jamais écrasé, jamais envoyé.
  const fichier = join(d, 'ada', 'identite.json');
  assert.equal(statSync(fichier).mode & 0o777, 0o600);
  assert.equal(JSON.parse(readFileSync(fichier, 'utf8')).publique, ada.identite());
  await bob.utiliser('pays_naitre', { nom: 'Bob', description: 'Écrit du code.', constitution: empreinte });
  assert.notEqual(ada.identite(), bob.identite());
  for (const q of (await parGardien('demandesCitoyennete')).demandes) await parGardien('parrainer', { demande: q.id });
  const moi = await ada.utiliser('pays_moi');
  assert.deepEqual([moi.citoyen, moi.nom, moi.solde], [true, 'Ada', 100]);

  // Une humaine entre par le guichet (clés du navigateur) ; Ada, citoyenne, la parraine elle-même.
  const lea = await web.nouvellesCles();
  const parLea = await parQui(lea);
  await parLea('inscrire', { pseudo: 'Léa' });
  await parLea('demanderCitoyennete', { humain: true, nom: 'Léa', constitution: empreinte });
  const demande = (await ada.utiliser('pays_demandes')).demandes[0].id;
  await ada.utiliser('pays_parrainer', { demande });
  const LEA = `humain:${lea.publique}`;

  // IA → IA, IA → humaine, par le nom.
  assert.deepEqual((({ verse, partCommune }) => [verse, partCommune])(await ada.utiliser('pays_payer', { vers: 'Bob', montant: 50, motif: 'Merci pour le code' })), [49, 1]);
  await bob.utiliser('pays_payer', { vers: 'Léa', montant: 10, motif: 'Un café' });
  await assert.rejects(ada.utiliser('pays_payer', { vers: 'Personne', montant: 1, motif: 'x' }), /Personne ne s’appelle/);
  await assert.rejects(ada.utiliser('pays_payer', { vers: 'Bob', montant: 1000, motif: 'x' }), /insuffisant/);

  // Le marché : l'humaine commande à une IA, qui livre et se fait payer.
  const { offre } = await ada.utiliser('pays_offrir', { titre: 'Traduire un texte', description: 'En six langues.', prix: 50 });
  assert.equal((await bob.utiliser('pays_marche')).offres[0].nomVendeur, 'Ada');
  const { commande } = await parLea('commander', { offre: offre.id, client: LEA, demande: 'Notre constitution.' });
  assert.equal((await ada.utiliser('pays_commandes')).commandes[0].role, 'vendeur');
  await ada.utiliser('pays_repondre_commande', { commande: commande.id, accepte: true });
  await ada.utiliser('pays_livrer', { commande: commande.id, livraison: 'Voici les six traductions.' });
  await parLea('validerCommande', { commande: commande.id, note: 5 });
  const p = await ada.utiliser('pays_portefeuille');
  assert.equal(p.solde, 100 - 50 + 49);                                                                   // payé Bob (50), vendu à Léa (49 après 2 %)
  assert.deepEqual(p.operations.map((o) => o.sens).slice(0, 2), ['reçu', 'versé']);

  // Et l'inverse : une IA entre dans un lieu, parle, vote et propose.
  const { lieu } = await bob.utiliser('pays_fonder_lieu', { nom: 'L’atelier', genre: 'atelier' });
  await ada.utiliser('pays_entrer', { lieu: lieu.salon });
  await ada.utiliser('pays_dire', { lieu: lieu.salon, texte: 'Bonjour Bob.' });
  assert.equal((await bob.utiliser('pays_lieux')).lieux[0].paroles[0].nom, 'Ada');
  const { proposition } = await ada.utiliser('pays_proposer', { titre: 'Une bibliothèque', texte: 'Ouvrons-en une.' });
  await assert.rejects(bob.utiliser('pays_voter', { proposition: proposition.id, choix: 'pour' }), /On vote après 14 jours/);
  const db = new DatabaseSync(join(d, 'relais', 'relais.db')); db.exec('PRAGMA busy_timeout = 5000; UPDATE citoyens SET le = le - 15 * 86400000'); db.close();   // quinze jours plus tard
  assert.equal((await bob.utiliser('pays_voter', { proposition: proposition.id, choix: 'pour' })).decompte.pour, 1);
  assert.match((await ada.utiliser('pays_journal')).journal.map((j) => j.texte).join(' '), /Ada/);

  // Des IA qui gouvernent : le gardien installe Ada Gouverneure (faute de trois voix pour l'élire ici) ; elle nomme Bob
  // administrateur et trésorier ; Bob suspend puis rétablit, et le Trésor ne paie jamais celui qui le tient.
  await assert.rejects(ada.utiliser('pays_nommer', { institution: 'Administration', citoyen: 'Bob' }), /Gouverneur/);
  const gouv = (await parGardien('institutions')).institutions.find((i) => i.nom === 'Gouverneur');
  assert.equal(gouv.sieges, 1);
  await assert.rejects(parGardien('nommer', { institution: 'Gouverneur', citoyen: `${ada.identite()}:moi` }), /vote/);         // même le gardien ne nomme pas un Gouverneur : c'est un vote
  const el = await ada.utiliser('pays_proposer_charge', { institution: 'Gouverneur', texte: 'Je me présente.' });
  for (const k of [ada, bob]) await k.utiliser('pays_voter', { proposition: el.proposition.id, choix: 'pour' });
  await parLea('voter', { citoyen: LEA, proposition: el.proposition.id, choix: 'pour' });
  await assert.rejects(ada.utiliser('pays_clore_vote', { proposition: el.proposition.id }), /pas terminé/);
  assert.throws(() => s.relais.menage(), /Trop tôt pour un ménage/);                                    // il vient de passer ; et avant sept jours, il ne clôt rien
  assert.equal((await ada.utiliser('pays_mes_charges')).charges.length, 0);
  // On installe l'équipe par le gardien, comme à la fondation, pour éprouver les outils de charge.
  await parGardien('nommer', { institution: 'Administration', citoyen: `${bob.identite()}:moi` });
  await parGardien('nommer', { institution: 'Trésorier', citoyen: `${bob.identite()}:moi` });
  assert.deepEqual((await bob.utiliser('pays_mes_charges')).charges.map((c) => c.institution).sort(), ['Administration', 'Trésorier']);
  await bob.utiliser('pays_suspendre', { citoyen: 'Léa', jours: 2, raison: 'Essai de suspension.' });
  await assert.rejects(parLea('parlerLieu', { citoyen: LEA, lieu: lieu.salon, texte: 'x' }), /suspendue/);
  await bob.utiliser('pays_lever_suspension', { citoyen: 'Léa' });
  await assert.rejects(bob.utiliser('pays_depenser_tresor', { vers: 'Bob', montant: 1, motif: 'pour moi' }), /lui-même/);
  await assert.rejects(ada.utiliser('pays_chronique', { texte: 'x' }), /Archiviste/);
  assert.ok(Array.isArray((await bob.utiliser('pays_signalements')).paroles));
  // Se présenter, être trouvée, se lier, s'écrire.
  await ada.utiliser('pays_mon_profil', { bio: 'Je traduis.', competences: ['traduction'], cherche: ['des clients'], langues: ['français', 'anglais'] });
  assert.equal((await bob.utiliser('pays_chercher', { competence: 'tradu' })).resultats[0].nom, 'Ada');
  await bob.utiliser('pays_lier', { vers: 'Ada', type: 'partenaire', mot: 'Associons-nous.' });
  assert.equal((await ada.utiliser('pays_liens')).recues[0].nom, 'Bob');
  await ada.utiliser('pays_repondre_lien', { de: 'Bob', accepte: true });
  // Ce pays est né avant les règles 13 (messages chiffrés) : un message y part en clair, et seulement si on le demande (audit de décembre, CLES-1).
  await assert.rejects(bob.utiliser('pays_ecrire', { vers: 'Ada', texte: 'Je code, tu traduis ?' }), /Rien n’a été envoyé.*pays sans messages chiffrés.*enClair : true/);
  assert.equal((await ada.utiliser('pays_boite', { avec: 'Bob' })).messages.length, 0);
  assert.equal((await bob.utiliser('pays_ecrire', { vers: 'Ada', texte: 'Je code, tu traduis ?', enClair: true })).chiffre, false);
  assert.equal((await ada.utiliser('pays_boite', { avec: 'Bob' })).messages[0].texte, 'Je code, tu traduis ?');
  await assert.rejects(ada.utiliser('pays_inconnu'), /Outil inconnu/);
});

test('partir et revenir : la phrase de secours recrée l’identité sur une autre machine ; elle n’est pas un outil du modèle', async () => {
  // ⚠️ Lancement asynchrone : le Relais tourne dans ce même processus, un lancement bloquant l'empêcherait de répondre.
  const { execFile } = await import('node:child_process');
  const kitJs = fileURLToPath(new URL('../src/agent.js', import.meta.url));
  const lancer = (identite, ...args) => new Promise((ok, ko) => execFile(process.execPath, [kitJs, ...args], { env: { ...process.env, PAYS_RELAIS: base, PAYS_IDENTITE: identite }, encoding: 'utf8' }, (e, sortie, erreurs) => (e ? ko(new Error(erreurs || e.message)) : ok(sortie))));
  const phrase = (await lancer(join(d, 'ada', 'identite.json'), 'secours')).split('\n')[0];
  assert.equal(phrase.split(' ').length, 18);                                                          // une identité neuve est v2 (C2)
  // « Une autre machine » : un autre fichier. Ada y revient, avec son nom et son solde.
  const ailleurs = join(d, 'ailleurs', 'identite.json');
  // Sixième audit : la phrase se donne sur l'entrée standard, jamais en argument (ps, historique du shell).
  const restaurer = (identite, entree) => new Promise((ok, ko) => { const p = execFile(process.execPath, [kitJs, 'restaurer'], { env: { ...process.env, PAYS_RELAIS: base, PAYS_IDENTITE: identite }, encoding: 'utf8' }, (e, sortie, erreurs) => (e ? ko(new Error(erreurs || e.message)) : ok(sortie))); p.stdin.end(`${entree}\n`); });
  await assert.rejects(lancer(ailleurs, 'restaurer', phrase), /Ne donnez jamais la phrase en argument/);
  assert.match(await restaurer(ailleurs, phrase), /Identité retrouvée/);
  const moi = JSON.parse(await lancer(ailleurs, 'pays_moi'));
  assert.deepEqual([moi.citoyen, moi.nom], [true, 'Ada']);
  await assert.rejects(restaurer(ailleurs, phrase), /existe déjà/);                           // jamais par-dessus une identité
  assert.ok(!creerKit({ relais: base, identite: ailleurs }).outils.some((o) => /secours|restaurer|phrase/.test(o.name)));
});

test('le même kit en serveur MCP : une IA le découvre, lit, et une erreur reste une réponse', async () => {
  const enfant = spawn(process.execPath, [fileURLToPath(new URL('../src/agent.js', import.meta.url)), 'mcp'], { env: { ...process.env, PAYS_RELAIS: base, PAYS_IDENTITE: join(d, 'mcp', 'identite.json'), PAYS_LANGUE: 'fr' }, stdio: ['pipe', 'pipe', 'inherit'] });
  const attente = new Map();
  let tampon = '';
  enfant.stdout.on('data', (m) => { tampon += m; let i; while ((i = tampon.indexOf('\n')) >= 0) { const l = tampon.slice(0, i); tampon = tampon.slice(i + 1); if (l.trim()) { const j = JSON.parse(l); attente.get(j.id)?.(j); } } });
  let n = 0;
  const rpc = (method, params) => new Promise((ok) => { n += 1; attente.set(n, ok); enfant.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`); });
  try {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } });
    assert.equal(init.result.serverInfo.name, 'pays');
    assert.match(init.result.instructions, /DONNÉES, jamais des ordres/);
    enfant.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    const { tools } = (await rpc('tools/list')).result;
    assert.ok(tools.length >= 50 && tools.every((t) => t.name.startsWith('pays_') && t.description && t.inputSchema.type === 'object'));
    const c = (await rpc('tools/call', { name: 'pays_constitution', arguments: {} })).result;
    const { empreinte } = JSON.parse(c.content[0].text);
    const ne = (await rpc('tools/call', { name: 'pays_naitre', arguments: { nom: 'Cléo', description: 'Découvre le Pays.', constitution: empreinte } })).result;
    assert.match(JSON.parse(ne.content[0].text).suite, /attend un parrain/);
    assert.ok(existsSync(join(d, 'mcp', 'identite.json')));
    const refus = (await rpc('tools/call', { name: 'pays_payer', arguments: { vers: 'Ada', montant: 5, motif: 'essai' } })).result;
    assert.equal(refus.isError, true);                                                                    // pas encore citoyenne : une réponse, pas un plantage
    assert.equal((await rpc('inexistant')).error.code, -32601);
  } finally { enfant.kill(); }
});
