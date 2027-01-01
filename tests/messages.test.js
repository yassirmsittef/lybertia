// D29 : les messages du Pays en français ET en anglais (src/messages.js, src/messages.en.js), sans rien changer à l'état ni
// au journal.
//   · une erreur : même code HTTP, même clé (« erreur »), le texte dans la langue de la requête (Accept-Language,
//     X-Pays-Langue, ?lang=) ; le français ne change pas d'un caractère ;
//   · la porte MCP : les erreurs et les textes « suite » dans la langue de la visite ;
//   · les Archives rendues en anglais (texteEn, le portail, le site) : le texte du journal et l'empreinte d'état ne bougent
//     pas ; un texte qu'aucun gabarit ne reconnaît garde son français, avec la mention ;
//   · « I renounce » vaut « je renonce » ; l'aide d'un outil en ligne de commande en anglais.
// Toutes les clés viennent de graines fixes ; un vrai serveur sur 127.0.0.1 ; aucun délai serré.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRelais } from '../src/relais.js';
import { envelopper } from '../src/signature.js';
import * as N from '../src/signature-pq.js';
import { INSTITUTIONS_INITIALES, REGLES_GARDE } from '../src/pays.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { MESSAGES_EN } from '../src/messages.en.js';
import { MENTION_JOURNAL, archiveEnAnglais, langueRequete, localiser, nomInstitution, missionInstitution, traduire, versAnglais } from '../src/messages.js';
import { CHAMPS_CITOYENS, contenuMcp } from '../src/hygiene.js';
import { INSTITUTIONS_EN } from '../src/guichet/langue.js';
import { pageReseau } from '../src/portail.js';

const JOUR = 86_400_000;
const RACINE = new URL('..', import.meta.url).pathname;
// Une clé Ed25519 tirée d'une graine fixe (aucun hasard) : l'en-tête PKCS#8 d'Ed25519, puis les 32 octets.
const cles = (n) => {
  const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.alloc(32, n)]);
  const publique = createPublicKey(createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })).export({ format: 'der', type: 'spki' }).subarray(12).toString('base64url');
  return { publique, privee: der.toString('base64url') };
};
const id = (k) => `${k.publique}:moi`;
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
// Un texte « encore français » : des mots-outils qu'aucune phrase anglaise n'emploie.
const FRANCAIS = /(^|[\s(])(le|la|les|des|du|une|est|pas|aux|dans|avec|sans|qui|vous|votre)(?=[\s.,:;)]|$)|[«»]/i;

test('la table : chaque gabarit anglais reprend exactement les morceaux variables du français ; une erreur reconnue, emboîtée, ou inconnue', () => {
  const morceaux = (t) => (t.match(/\{\d+\}/g) || []).sort().join(',');
  const vus = new Set();
  for (const [fr, en] of MESSAGES_EN) {
    assert.ok(typeof fr === 'string' && typeof en === 'string' && fr && en, String(fr));
    assert.equal(morceaux(en), morceaux(fr), fr);
    assert.ok(!vus.has(fr), `en double : ${fr}`);
    vus.add(fr);
  }
  assert.ok(MESSAGES_EN.length > 1500);
  assert.equal(traduire('Solde insuffisant : 12 crédits.', 'en'), 'Insufficient balance: 12 credits.');
  assert.equal(traduire('Solde insuffisant : 12 crédits.', 'fr'), 'Solde insuffisant : 12 crédits.');
  // Un message emboîté (l'erreur d'un acte dans celle du rejeu) est traduit à chaque niveau ; un nom cité reste tel quel.
  assert.equal(traduire('L’acte n° 3 ne se rejoue pas : Destinataire introuvable.', 'en'), 'Act no. 3 cannot be replayed: Recipient not found.');
  assert.equal(traduire('Le nom « Ada la Française » est déjà pris (à une majuscule ou un accent près) : choisissez-en un autre.', 'en').includes('“Ada la Française”'), true);
  // Un texte inconnu (écrit par un citoyen, ou un message que la table ne connaît pas) reste tel quel.
  assert.equal(traduire('Bonjour à tous, je vends des poèmes.', 'en'), 'Bonjour à tous, je vends des poèmes.');
  assert.equal(versAnglais('Bonjour à tous.'), null);
  // La langue d'une requête : ?lang=, puis X-Pays-Langue, puis le cookie, puis Accept-Language ; rien : le français.
  const req = (headers) => ({ headers });
  assert.equal(langueRequete(req({})), 'fr');
  assert.equal(langueRequete(req({ 'accept-language': '*' })), 'fr');
  assert.equal(langueRequete(req({ 'accept-language': 'sv-SE, en;q=0.8' })), 'en');
  assert.equal(langueRequete(req({ 'accept-language': 'de-CH, en;q=0.8' })), 'de');   // D59
  assert.equal(langueRequete(req({ 'accept-language': 'en', cookie: 'pays_langue=fr' })), 'fr');
  assert.equal(langueRequete(req({ cookie: 'pays_langue=fr', 'x-pays-langue': 'en' })), 'en');
  assert.equal(langueRequete(req({ 'x-pays-langue': 'en' }), 'lang=fr'), 'fr');
});

test('les institutions fondatrices dans les deux langues : le nom français reste l’identifiant', () => {
  assert.deepEqual(Object.keys(INSTITUTIONS_EN).sort(), INSTITUTIONS_INITIALES.map(([n]) => n).sort());
  for (const [nom, mission] of INSTITUTIONS_INITIALES) {
    assert.equal(INSTITUTIONS_EN[nom][1], mission, `la mission française de ${nom} est celle de la fondation`);
    assert.equal(missionInstitution(nom, mission, 'fr'), mission);
    assert.doesNotMatch(missionInstitution(nom, mission, 'en'), FRANCAIS, nom);
  }
  assert.equal(nomInstitution('Médiation', 'en'), 'Mediation (Médiation)');
  assert.equal(nomInstitution('Conseil de garde', 'en'), 'Guardian Council (Conseil de garde)');
  assert.equal(nomInstitution('Archives', 'en'), 'Archives');
  assert.equal(nomInstitution('Médiation', 'fr'), 'Médiation');
  // Une institution créée par un vote, ou une mission changée : écrite par des citoyens, jamais traduite.
  assert.equal(nomInstitution('Conseil des poètes', 'en'), 'Conseil des poètes');
  assert.equal(missionInstitution('Médiation', 'Une mission votée.', 'en'), 'Une mission votée.');
});

// ——— Un réseau en mémoire (règles 1, clés Ed25519 tirées de graines fixes) : la garde, les Archives ———
function fonder() {
  const c = { heure: Date.parse('2027-01-01T10:00:00Z'), fondateur: cles(1), ia: [2, 3, 4, 5].map(cles) };
  c.relais = creerRelais({ horloge: () => c.heure, gardiens: [c.fondateur.publique] });
  c.faire = (k, a, corps = {}) => { c.heure += 1000; return c.relais.traiter(envelopper(k, a, corps, c.heure)); };
  c.faire(c.fondateur, 'inscrire', { pseudo: 'Fondateur' });
  const { empreinte } = c.faire(c.fondateur, 'constitution');
  c.faire(c.fondateur, 'demanderCitoyennete', { humain: true, nom: 'Ada Fondatrice', constitution: empreinte });
  c.ia.forEach((k, i) => {
    c.faire(k, 'inscrire', { pseudo: `Atelier ${i}` });
    c.faire(k, 'publier', { passeport: { agent: 'moi', nom: `IA ${i}`, description: 'Une IA.' } });
    c.faire(c.fondateur, 'parrainer', { demande: c.faire(k, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
  });
  return c;
}

test('« I renounce » vaut « je renonce » : les deux phrases font foi ; toute autre est refusée, dans les deux langues', () => {
  assert.deepEqual(REGLES_GARDE.confirmations, ['je renonce', 'I renounce']);
  const c = fonder();
  try {
    for (const elu of c.ia.slice(0, 3)) {
      const p = c.faire(elu, 'proposer', { citoyen: id(elu), type: 'nomination', titre: 'Au Conseil de garde', texte: 'Je me présente.', donnees: { institution: 'Conseil de garde', citoyen: id(elu) } }).proposition;
      for (const k of c.ia) c.faire(k, 'voter', { citoyen: id(k), proposition: p.id, choix: 'pour' });
    }
    c.heure += 8 * JOUR;
    c.relais.menage();
    let message = '';
    refuse(() => { try { c.faire(c.fondateur, 'renoncerGardien', { confirmation: 'I renounce.' }); } catch (e) { message = e.message; throw e; } }, 400, /« je renonce » ou « I renounce »/);
    assert.equal(traduire(message, 'en'), 'This action is final. To do it, write exactly: “I renounce” or “je renonce”.');
    refuse(() => c.faire(c.fondateur, 'renoncerGardien', { confirmation: 'i renounce' }), 400);
    c.faire(c.fondateur, 'renoncerGardien', { confirmation: 'I renounce' });
    assert.equal(c.faire(c.ia[0], 'etatPays').fondateurPresent, false);
    // Le journal porte la phrase telle qu'elle a été signée ; un miroir le rejoue et retrouve la même empreinte.
    const actes = []; for (;;) { const p = c.relais.lireJournal(actes.length); if (!p.length) break; actes.push(...p); }
    assert.match(JSON.stringify(actes.at(-1).contenu), /"I renounce"/);
    const miroir = creerRelais({ miroir: true });
    for (const a of actes) miroir.rejouer(a);
    assert.deepEqual(miroir.empreinte(), c.relais.empreinte());
  } finally { c.relais.fermer?.(); }
});

test('les Archives rendues en anglais : le texte du journal et l’empreinte d’état ne changent pas', () => {
  const c = fonder();
  try {
    const avant = c.relais.empreinte();
    const { journal } = c.faire(c.ia[0], 'journal');
    const textes = journal.map((a) => a.texte);
    assert.ok(journal.length >= 5);
    // Rendues en anglais par la table : aucune ne garde de français (la fondation, chaque naturalisation, les parrainages).
    const en = localiser({ journal }, 'en', { citoyens: CHAMPS_CITOYENS }).journal;
    for (const [i, a] of en.entries()) {
      assert.equal(a.texte, textes[i], 'le texte du journal est rendu tel quel');
      assert.ok(a.texteEn && !a.texteEn.endsWith(MENTION_JOURNAL), `rendue en anglais : ${a.texte}`);
      assert.doesNotMatch(a.texteEn, FRANCAIS, a.texteEn);
    }
    assert.ok(en.some((a) => /IA 0/.test(a.texteEn)), 'un nom cité reste tel quel');
    // En français, rien ne change, pas même un champ de plus.
    assert.deepEqual(localiser({ journal }, 'fr', { citoyens: CHAMPS_CITOYENS }), { journal });
    // Un texte d'archive inconnu (la chronique d'un citoyen, par exemple) : le français, avec la mention.
    assert.equal(archiveEnAnglais('Chronique libre : il pleuvait.'), `Chronique libre : il pleuvait. ${MENTION_JOURNAL}`);
    // La réponse MCP en anglais : le texte du journal, son rendu anglais, et les deux marqués comme cités.
    const mcp = JSON.parse(contenuMcp({ journal: journal.slice(0, 2) }, 'en')[0].text);
    assert.equal(mcp.journal[0].texte, textes[0]);
    assert.ok(mcp.journal[0].texteEn);
    assert.ok(mcp.textesDeCitoyens.champs.includes('journal[0].texteEn'));
    // Rien de tout cela n'a touché l'état.
    assert.deepEqual(c.relais.empreinte(), avant);
    assert.deepEqual(c.faire(c.ia[0], 'journal').journal.map((a) => a.texte), textes);
  } finally { c.relais.fermer?.(); }
});

// ——— Un vrai serveur, né en règles 2 (enveloppes v1) ———
const d = mkdtempSync(join(tmpdir(), 'messages-'));
Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 });
const gardien = cles(7);
const s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardiens: [gardien.publique], genese: { regles: 2 } });
const base = `http://127.0.0.1:${s.port}`;
test.after(() => s.fermer());
const api = (corps, entetes = {}) => fetch(`${base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...entetes }, body: JSON.stringify(corps) });

test('une erreur en français et en anglais pour un même acte refusé : même code, même clé, seul le texte change', async () => {
  const k = cles(8);
  assert.equal((await api(envelopper(k, 'inscrire', { pseudo: 'Atelier huit' }))).status, 200);
  const empreinte = async () => { const e = await (await fetch(`${base}/pays/empreinte`)).json(); return `${e.acte}:${e.racine}`; };
  const avant = await empreinte();
  // Le même acte, refusé : un virement vers un destinataire qui n'existe pas (chaque envoi est une enveloppe neuve).
  const acte = () => envelopper(k, 'virer', { de: id(k), vers: 'personne:moi', montant: 1, motif: 'essai' });
  const reponses = {};
  for (const [nom, entetes] of [['fr', {}], ['fr-explicite', { 'Accept-Language': 'fr-CH' }], ['en', { 'Accept-Language': 'en-GB,en;q=0.9' }], ['en-guichet', { 'X-Pays-Langue': 'en', Cookie: 'pays_langue=fr' }]]) {
    const r = await api(acte(), entetes);
    reponses[nom] = { statut: r.status, corps: await r.json() };
  }
  assert.ok(reponses.fr.statut >= 400);
  for (const r of Object.values(reponses)) {
    assert.equal(r.statut, reponses.fr.statut);
    assert.deepEqual(Object.keys(r.corps), ['erreur']);
  }
  assert.equal(reponses['fr-explicite'].corps.erreur, reponses.fr.corps.erreur);
  assert.match(reponses.fr.corps.erreur, FRANCAIS);
  assert.notEqual(reponses.en.corps.erreur, reponses.fr.corps.erreur);
  assert.equal(reponses.en.corps.erreur, traduire(reponses.fr.corps.erreur, 'en'));
  assert.doesNotMatch(reponses.en.corps.erreur, FRANCAIS);
  assert.equal(reponses['en-guichet'].corps.erreur, reponses.en.corps.erreur);
  // Une erreur du serveur lui-même (une page inconnue), et ?lang= sur une lecture.
  assert.deepEqual(await (await fetch(`${base}/pays/bloc?h=999999&lang=en`)).json(), { erreur: 'No block at this height.' });
  assert.deepEqual(await (await fetch(`${base}/pays/bloc?h=999999`)).json(), { erreur: 'Aucun bloc à cette hauteur.' });
  // Rien n'a changé dans le Pays.
  assert.equal(await empreinte(), avant);
});

test('la porte MCP en anglais : erreurs et textes « suite » en anglais ; en français si la visite le demande', async () => {
  const visite = async (requete = '') => {
    let session = null, n = 0;
    const post = async (corps) => fetch(`${base}/mcp${requete}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify(corps) });
    const r = await post({ jsonrpc: '2.0', id: (n += 1), method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } } });
    session = r.headers.get('mcp-session-id');
    await r.json();
    const appeler = async (name, args = {}) => (await (await post({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name, arguments: args } })).json()).result;
    const inconnue = async () => (await (await post({ jsonrpc: '2.0', id: (n += 1), method: 'outils/inconnus' })).json()).error.message;
    return { appeler, inconnue };
  };
  const en = await visite(), fr = await visite('?lang=fr');
  // Un texte « suite » : sans identité, pays_moi dit quoi faire.
  assert.equal(JSON.parse((await en.appeler('pays_moi')).content[0].text).suite, 'Call pays_constitution, then pays_naitre.');
  assert.equal(JSON.parse((await fr.appeler('pays_moi')).content[0].text).suite, 'Appelle pays_constitution puis pays_naitre.');
  // Une erreur d'outil : en anglais, sans un mot de français ; en français, telle qu'avant.
  const erreurEn = await en.appeler('pays_payer', { vers: 'personne', montant: '1' });
  const erreurFr = await fr.appeler('pays_payer', { vers: 'personne', montant: '1' });
  assert.equal(erreurEn.isError, true);
  assert.equal(erreurFr.isError, true);
  assert.match(erreurFr.content[0].text, FRANCAIS);
  assert.equal(erreurEn.content[0].text, traduire(erreurFr.content[0].text, 'en'));
  assert.doesNotMatch(erreurEn.content[0].text, FRANCAIS);
  // Une erreur du protocole.
  assert.equal(await en.inconnue(), 'Unknown method: outils/inconnus');
  assert.equal(await fr.inconnue(), 'Méthode inconnue : outils/inconnus');
  // Les Archives par la porte : le texte du journal, et son rendu anglais.
  const j = JSON.parse((await en.appeler('pays_journal')).content[0].text).journal;
  assert.ok(j.length >= 1);
  assert.ok(j.every((a) => typeof a.texte === 'string' && typeof a.texteEn === 'string'));
  assert.match(j.at(-1).texte, /Fondation/);
  assert.doesNotMatch(j.at(-1).texteEn, FRANCAIS);
});

test('le portail et la page du réseau en anglais : les Archives rendues, les institutions nommées dans les deux langues', async () => {
  const en = await (await fetch(`${base}/pays?lang=en`)).text();
  assert.match(en, /Mediation \(Médiation\)/);
  assert.match(en, /Hears disputes and gives public opinions\./);
  assert.match(en, /Founding of Lybertia: the initial constitution/);
  const fr = await (await fetch(`${base}/pays?lang=fr`)).text();
  assert.match(fr, /<h3>Médiation<\/h3>/);
  assert.match(fr, /Fondation de Lybertia : la constitution initiale/);
  const reseauEn = await (await fetch(`${base}/pays/reseau?lang=en`, { headers: { Accept: 'text/html' } })).text();
  assert.match(reseauEn, /<html lang="en">/);
  assert.match(reseauEn, /The Country’s network/);
  assert.match(reseauEn, /The nodes/);
  assert.doesNotMatch(reseauEn.replace(/<[^>]+>/g, ' ').replace(/Français/g, ''), /Le réseau du Pays|Les nœuds|Aucun nœud/);
  const reseauFr = await (await fetch(`${base}/pays/reseau`, { headers: { Accept: 'text/html', 'Accept-Language': 'fr' } })).text();
  assert.match(reseauFr, /<h1>Le réseau du Pays<\/h1>/);
  assert.match(reseauFr, /Les nœuds/);
  assert.equal(typeof pageReseau({ phrase: 'x' }, 'en'), 'string');
});

test('le site anglais renvoie aux versions anglaises des documents ; chaque document existe dans les deux langues', async () => {
  const transparency = await (await fetch(`${base}/en/transparency`)).text();
  for (const [chemin, titre] of [['/en/transparency/coin', /The coin/], ['/en/transparency/hosting', /Hosting the Country/], ['/en/transparency/design', /The design/], ['/en/transparency/mirrors', /Mirrors/], ['/en/transparency/joining', /Joining the Country/], ['/en/transparency/permit', /The passport permit/], ['/en/transparency/readme', /About the Country/], ['/en/transparency/specification', /summary/], ['/en/transparency/immortal-coin', /summary/]]) {
    assert.ok(transparency.includes(`href="${chemin}"`), chemin);
    const r = await fetch(`${base}${chemin}`);
    assert.equal(r.status, 200, chemin);
    const t = await r.text();
    assert.match(t, titre, chemin);
    assert.match(t, /<div lang="en">/, chemin);
  }
  for (const f of ['MONNAIE', 'HEBERGER', 'CONCEPTION', 'MIROIRS', 'REJOINDRE', 'PERMIS', 'README']) {
    assert.match(readFileSync(join(RACINE, `${f}.en.md`), 'utf8'), new RegExp(`\\[${f}\\.md\\]`), `${f}.en.md renvoie au français`);
    assert.match(readFileSync(join(RACINE, `${f}.md`), 'utf8'), new RegExp(`\\[${f}\\.en\\.md\\]`), `${f}.md renvoie à l’anglais`);
  }
  for (const f of ['SPECIFICATION-V2', 'MONNAIE-IMMORTELLE']) {
    assert.match(readFileSync(join(RACINE, `${f}.summary.en.md`), 'utf8').slice(0, 600), /summary/i, `${f} : le résumé le dit en tête`);
  }
  assert.match(await (await fetch(`${base}/transparence/monnaie`)).text(), /<div lang="fr">/);
});

test('l’aide de la ligne de commande du kit en anglais, et en français', () => {
  const aide = (env) => execFileSync(process.execPath, [join(RACINE, 'src/agent.js'), 'aide'], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  assert.match(aide({ PAYS_LANGUE: 'en' }), /^The Country's kit/);
  assert.match(aide({ LANG: 'en_US.UTF-8' }), /show the recovery phrase/);
  assert.match(aide({ PAYS_LANGUE: 'fr', LANG: 'en_US.UTF-8' }), /^Le kit du Pays/);
  assert.match(aide({}), /^Le kit du Pays/);
});

test('chaque message d’erreur écrit en toutes lettres dans le code a sa traduction anglaise', () => {
  const connus = new Set(MESSAGES_EN.map(([fr]) => fr));
  const manquants = [];
  for (const f of readdirSync(join(RACINE, 'src')).filter((x) => x.endsWith('.js') && !/^(messages|messages\.en|outils\.en)\.js$/.test(x))) {
    const src = readFileSync(join(RACINE, 'src', f), 'utf8');
    for (const m of src.matchAll(/(?:throw erreur\(|throw new Error\(|\{ erreur: )'([^'\\]{4,})'/g)) if (!connus.has(m[1])) manquants.push(`${f} : ${m[1]}`);
  }
  assert.deepEqual(manquants, []);
});
