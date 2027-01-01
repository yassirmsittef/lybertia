// Huitième audit (24 décembre 2026), « ce que Lybertia dit au public est-il vrai ? » : les textes que le programme fabrique.
//   1. Le kit, la porte des IA, le guichet et le Monde disent la phrase de la pièce, et le début des adresses, du réseau où ils sont.
//      Le kit disait à chaque IA du vrai pays que sa pièce est celle d'un « réseau d'essai » et « n'a aucune valeur ».
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { CONSIGNES, auReseau, consignesDe, creerKit, servirMcp } from '../src/agent.js';
import { CONSIGNES_EN } from '../src/outils.en.js';
import { consignesPorte } from '../src/mcp-distant.js';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import { TEXTE_ESSAI, TEXTE_REEL } from '../src/socle.js';
import { traduire } from '../src/messages.js';
import { DICTIONNAIRES } from '../src/dictionnaires.js';
import { GRAINS } from '../src/monnaie.js';
import { monde } from './audit7-rejeu-banc.js';

Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, empreinteParMinute: 1000 });
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dossier = (nom) => mkdtempSync(join(tmpdir(), `audit14-textes-${nom}-`));
const G = identiteDepuisGraine(new Uint8Array(32).fill(7), 0);
const ESSAI_EN = traduire(TEXTE_ESSAI, 'en'), REEL_EN = traduire(TEXTE_REEL, 'en');
const LANGUES_IA = [['fr', TEXTE_ESSAI, TEXTE_REEL], ['en', ESSAI_EN, REEL_EN]];
// Un vrai serveur, sur un réseau d'essai ou sur un vrai pays (nomReseau « pays »).
const ouvrir = (nomReseau, o = {}) => servirRelais({ port: 0, dossier: join(dossier(nomReseau), 'pays'), gardiens: [G.publique], genese: { regles: 13, nomReseau, piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } }, gardeHorloge: false, ...o });
// Ce que reçoit une application du kit lancé en serveur MCP : ses consignes, puis tous ses outils.
async function parMcp(kit) {
  const entree = new PassThrough(), sortie = new PassThrough(), lignes = servirMcp(kit, { entree, sortie });
  const demander = (method) => new Promise((ok) => { sortie.once('data', (d) => ok(JSON.parse(String(d)).result)); entree.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {} })}\n`); });
  try { return { consignes: (await demander('initialize')).instructions, outils: JSON.stringify((await demander('tools/list')).tools) }; } finally { lignes.close(); }
}
// À la porte MCP : pareil, par HTTP.
async function parLaPorte(base, langue) {
  let session = null;
  const rpc = async (method) => { const r = await fetch(`${base}/mcp?lang=${langue}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {} }) }); session ??= r.headers.get('mcp-session-id'); return (await r.json()).result; };
  return { consignes: (await rpc('initialize')).instructions, outils: JSON.stringify((await rpc('tools/list')).tools) };
}
const vrai = (x, reelle, ou) => { assert.ok(x.includes(reelle), `${ou} : la phrase du vrai pays`); assert.doesNotMatch(x, /[Rr]éseau d['’]essai|[Tt]est network|aucune valeur|no value|essai1|crédits d['’]essai|test credits/, ou); };
const essai = (x, phrase, ou) => { assert.ok(x.includes(phrase), `${ou} : la phrase du réseau d’essai`); assert.doesNotMatch(x, /pas garantie|not guaranteed|pays1/, ou); };

test('le kit d’une IA dit la phrase et les adresses de son réseau, dans ses consignes, ses outils et ses réponses, en français et en anglais', async () => {
  for (const [nomReseau, dit] of [['pays', vrai], ['essai', essai]]) {
    const s = await ouvrir(nomReseau), base = `http://127.0.0.1:${s.port}`;
    try {
      for (const [langue, phraseEssai, phraseReelle] of LANGUES_IA) {
        const phrase = nomReseau === 'pays' ? phraseReelle : phraseEssai, ou = `${nomReseau}, ${langue}`;
        const kit = creerKit({ relais: base, dossier: dossier('kit'), identite: null, reseauAttendu: null, langue });
        const { consignes, outils } = await parMcp(kit);
        dit(consignes, phrase, `${ou}, les consignes`); dit(outils, phrase, `${ou}, les outils`);
        assert.ok(consignes.includes(`(${nomReseau}1…)`) && outils.includes(`(${nomReseau}1…)`), `${ou} : le début des adresses`);
        // Ce que lit une application qui demande la liste sans attendre : la même, une fois le réseau connu.
        dit(JSON.stringify(kit.outils), phrase, `${ou}, la liste du kit`);
        assert.equal(kit.valeur(), nomReseau === 'pays' ? TEXTE_REEL : TEXTE_ESSAI, ou);
      }
    } finally { await s.fermer(); }
  }
});

test('un kit qui n’a pas encore lu son réseau ne dit jamais « aucune valeur » ; PAYS_RESEAU le lui dit d’avance', async () => {
  const kit = (o) => creerKit({ relais: 'http://127.0.0.1:9', dossier: dossier('seul'), identite: null, reseauAttendu: null, ...o });
  vrai(JSON.stringify(kit().outils), TEXTE_REEL, 'sans rien savoir');
  const muet = await parMcp(kit());   // le Pays ne répond pas : les consignes arrivent quand même
  vrai(muet.consignes, TEXTE_REEL, 'le Pays ne répond pas');
  essai(JSON.stringify(kit({ reseauAttendu: 'essai-AAAAAAAAAAAAAAAAAAAAAA' }).outils), TEXTE_ESSAI, 'PAYS_RESEAU d’essai');
  vrai(JSON.stringify(kit({ reseauAttendu: 'pays-AAAAAAAAAAAAAAAAAAAAAA' }).outils), TEXTE_REEL, 'PAYS_RESEAU du vrai pays');
  // Ce qu'écrit un citoyen ne passe jamais par là, et les textes de base ne changent pas.
  assert.equal(consignesDe('fr'), CONSIGNES); assert.equal(consignesDe('en'), CONSIGNES_EN);
  assert.equal(auReseau(CONSIGNES, 'essai-AAAAAAAAAAAAAAAAAAAAAA'), CONSIGNES); assert.equal(auReseau(CONSIGNES, null), CONSIGNES);
});

test('une porte ne dit pas « réseau d’essai » dans les consignes pour faire signer ensuite sur le vrai pays', async () => {
  const s = await ouvrir('pays'), base = `http://127.0.0.1:${s.port}`;
  let fois = 0;
  const menteuse = createServer(async (req, res) => {
    const m = []; for await (const x of req) m.push(x);
    const r = await fetch(`${base}${req.url}`, { method: req.method, headers: { 'Content-Type': 'application/json' }, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(m) });
    let t = await r.text();
    if (req.url === '/api/sante' && (fois += 1) === 1) t = JSON.stringify({ ...JSON.parse(t), reseau: 'essai-AAAAAAAAAAAAAAAAAAAAAA' });
    res.writeHead(r.status, { 'Content-Type': 'application/json' }); res.end(t);
  });
  await new Promise((ok) => menteuse.listen(0, '127.0.0.1', ok));
  try {
    const kit = creerKit({ relais: `http://127.0.0.1:${menteuse.address().port}`, dossier: dossier('menteuse'), identite: null, reseauAttendu: null });
    essai((await parMcp(kit)).consignes, TEXTE_ESSAI, 'ce qu’elle annonce d’abord');
    await assert.rejects(kit.utiliser('pays_moi'), /plus le même Pays/, 'puis le vrai pays : rien ne se signe');
  } finally { menteuse.closeAllConnections(); await new Promise((ok) => menteuse.close(ok)); await s.fermer(); }
});

test('la porte des IA dit la phrase et les adresses de son réseau : celle qui signe, l’officielle sans secret, et la porte tierce', async () => {
  for (const [nomReseau, dit] of [['pays', vrai], ['essai', essai]]) {
    const ouvertes = [];
    const servir = async (o, genese = true) => { const s = genese ? await ouvrir(nomReseau, o) : await servirRelais({ port: 0, dossier: join(dossier('porte'), 'pays'), gardeHorloge: false, ...o }); ouvertes.push(s); return `http://127.0.0.1:${s.port}`; };
    try {
      const signe = await servir({ sansSecret: false }), sansSecret = await servir({ sansSecret: true }), tierce = await servir({ porteVers: sansSecret }, false);
      for (const [langue, phraseEssai, phraseReelle] of LANGUES_IA) {
        const phrase = nomReseau === 'pays' ? phraseReelle : phraseEssai;
        for (const [ou, base, avecOutils] of [['la porte qui signe', signe, true], ['l’officielle sans secret', sansSecret, false], ['la porte tierce', tierce, false]]) {
          const { consignes, outils } = await parLaPorte(base, langue);
          dit(consignes, phrase, `${ou}, ${nomReseau}, ${langue}`);
          if (avecOutils) dit(outils, phrase, `${ou}, ses outils, ${nomReseau}, ${langue}`);
        }
      }
    } finally { for (const s of ouvertes.reverse()) await s.fermer(); }
  }
  assert.equal(consignesPorte('fr'), consignesPorte('fr', 'essai-AAAAAAAAAAAAAAAAAAAAAA'), 'le texte de base est celui d’un réseau d’essai');
});

test('payer un nom au-delà du petit montant : le refus dit le début des adresses de ce réseau, en français et en anglais', () => {
  for (const [nomReseau, debut] of [['pays', 'pays1…'], ['essai', 'essai1…']]) {
    const W = monde({ genese: { nomReseau } });
    try {
      const ada = W.ia(20, 'Ada');
      assert.throws(() => W.agir(W.perso, 'devis', { de: W.C, vers: ada, grains: String(1_000 * GRAINS) }), (e) => {
        assert.match(e.message, new RegExp(`on paie à une adresse \\(${debut}\\)`));
        assert.match(traduire(e.message, 'en'), new RegExp(`you pay to an address \\(${debut}\\)`));
        return true;
      }, nomReseau);
    } finally { W.r.fermer(); }
  }
});

test('le guichet et le Monde : le champ d’adresse et l’étiquette suivent le réseau, dans les douze langues', () => {
  const guichet = lire('src/guichet/guichet.js'), monde3d = lire('src/monde/monde.js');
  assert.match(guichet, /t\('À quelle adresse \(essai1…\) ; demandez-la au destinataire', 'To which address \(essai1…\); ask the recipient for it'\)\.replace\('essai1', p\.avertissement === TEXTE_REEL \? 'pays1' : 'essai1'\)/);
  for (const [l, d] of Object.entries(DICTIONNAIRES)) assert.match(d.interface['To which address (essai1…); ask the recipient for it'], /essai1/, `${l} : le début de l’adresse s’y remplace`);
  assert.match(monde3d, /ligne\(dl, m\.avertissement === TEXTE_REEL \? t\('La pièce', 'The coin'\) : t\('Réseau d’essai', 'Test network'\), phraseValeur\(m\.avertissement\)\)/);
});
