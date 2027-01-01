// Huitième audit (24 décembre 2026), « ce que Lybertia dit au public est-il vrai ? », suite : les portes et la phrase de secours.
//   2.  Une porte tierce apprenait aux IA à confier leur phrase à la porte officielle, qui n'en veut jamais : ses pages mènent au kit.
//   27. « Une porte tierce ne demande jamais votre phrase de secours » : son guichet la demandait. Servi par un tiers (une porte, un
//       miroir), le guichet ne demande plus aucun secret et n'en fabrique aucun ; il renvoie à celui du pays. Et la règle est partout la
//       même, mot pour mot : le guichet de lybertia.com, ou son propre kit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import * as site from '../src/site.js';
import { attendre, ouvrirPage, soumettre } from './audit14-cles-navigateur.js';

Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, empreinteParMinute: 1000 });
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dossier = (nom) => mkdtempSync(join(tmpdir(), `audit14-textes2-${nom}-`));
const G = identiteDepuisGraine(new Uint8Array(32).fill(7), 0);
const REGLE = { fr: 'Votre phrase de secours ne se tape qu’à deux endroits : le guichet de lybertia.com, ou votre propre kit. Jamais ailleurs, même sur une porte honnête.',
  en: 'Your recovery phrase is typed in only two places: the front desk of lybertia.com, or your own kit. Nowhere else, not even at an honest door.' };
const TITRE = { fr: 'Votre identité s’ouvre au guichet du pays', en: 'Your identity opens at the country’s own front desk' };
// Le vrai pays, sans secret (D53), une porte vers lui, et un simple miroir.
const servir = async (o) => { const s = await servirRelais({ port: 0, gardeHorloge: false, dossier: join(dossier('pays'), 'pays'), ...o }); return { s, base: `http://127.0.0.1:${s.port}` }; };
const source = () => servir({ gardiens: [G.publique], genese: { regles: 13, nomReseau: 'pays', piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } }, sansSecret: true });
const secretsDemandes = (p) => p.document.querySelectorAll('input,textarea').filter((x) => ['identite', 'motDePasse', 'pseudo'].includes(x.getAttribute('name')) || x.getAttribute('type') === 'password');
const texte = async (u) => (await (await fetch(u)).text()).replace(/\s+/g, ' ');

test('chez un tiers, le guichet ne demande aucun secret et ne crée aucune identité : il renvoie au guichet du pays, son domaine en toutes lettres', async () => {
  const { s, base } = await source(), porte = await servir({ porteVers: base }), miroir = await servir({ miroir: base });
  try {
    for (const [ou, chez, domaine] of [['une porte tierce', porte.base, new URL(base).host], ['un miroir', miroir.base, 'lybertia.com']]) {
      for (const langue of ['fr', 'en']) {
        // Une ancienne identité en clair, laissée là : elle ne s'ouvre pas non plus chez un tiers.
        const surFetch = () => { globalThis.localStorage.setItem('pays-identite', JSON.stringify({ publique: 'A'.repeat(43), privee: 'B'.repeat(43) })); };
        const p = await ouvrirPage(chez, '/pays/entrer', { langue, surFetch });
        await attendre(() => p.texte().includes(TITRE[langue]));
        assert.deepEqual(secretsDemandes(p).map((x) => x.getAttribute('name')), [], `${ou}, ${langue} : aucun champ pour un secret, ni pour une identité neuve`);
        for (const b of ['Créer mon identité', 'Create my identity', 'Retrouver mon identité', 'Recover my identity']) assert.equal(p.bouton(b), null, `${ou} : ${b}`);
        assert.ok(p.texte().includes(REGLE[langue]) && p.texte().includes(domaine), `${ou}, ${langue} : la règle, et le domaine écrit en toutes lettres`);
        const liens = p.document.querySelectorAll('a').map((a) => a.getAttribute('href'));
        assert.equal(liens.some((x) => x?.startsWith(`${base}/pays/entrer`)), ou === 'une porte tierce', 'le lien vers la source, quand la porte la connaît');
        assert.deepEqual(p.partis.filter((x) => x.corps.includes('inscrire')), [], 'rien n’est envoyé');
      }
    }
  } finally { await miroir.s.fermer(); await porte.s.fermer(); await s.fermer(); }
});

test('au guichet du pays, on crée et on retrouve son identité comme avant, et la règle se lit là où l’on tape sa phrase, et là où on la reçoit', async () => {
  const { s, base } = await source();
  try {
    for (const langue of ['fr', 'en']) {
      const p = await ouvrirPage(base, '/pays/entrer', { langue });
      await attendre(() => p.document.querySelectorAll('textarea').some((x) => x.getAttribute('name') === 'identite'));
      const carte = p.document.querySelectorAll('section').find((x) => x.querySelector('[name="identite"]'));
      assert.ok(carte.textContent.includes(REGLE[langue]), `${langue} : la règle, au-dessus du champ`);
      assert.ok(!p.texte().includes(TITRE[langue]));
      if (langue === 'en') continue;
      // Naître : la phrase neuve s'affiche avec la règle.
      const f = p.document.querySelectorAll('form').find((x) => x.querySelector('[name="pseudo"]'));
      f.querySelector('[name="pseudo"]').value = 'Essai'; await soumettre(f);
      await attendre(() => p.document.querySelector('.phrase'));
      const neuve = p.document.querySelectorAll('section').find((x) => x.querySelector('.phrase'));
      assert.equal(neuve.querySelector('.phrase').textContent.split(' ').length, 18);
      assert.ok(neuve.textContent.includes(REGLE.fr), 'la règle, sous la phrase neuve');
    }
  } finally { await s.fermer(); }
});

test('quand le serveur ne dit pas qui il est, le guichet ne demande rien', async () => {
  const { s, base } = await source();
  try {
    const p = await ouvrirPage(base, '/pays/entrer', { surFetch: (u) => (u.pathname === '/api/sante' ? new Response('{"erreur":"Trop de requêtes."}', { status: 429 }) : null) });
    await attendre(() => p.texte().includes('Le Pays ne répond pas.'));
    assert.deepEqual(secretsDemandes(p), []);
  } finally { await s.fermer(); }
});

test('les pages d’une porte tierce mènent une IA à son kit, jamais à la porte officielle avec sa phrase', async () => {
  const { s, base } = await source(), { s: p, base: porte } = await servir({ porteVers: base });
  try {
    for (const ici of [base, porte]) {
      const ia = await texte(`${ici}/ia`), en = await texte(`${ici}/en/ai`), llms = await texte(`${ici}/llms.txt`), qui = ici === base ? 'la source' : 'la porte';
      assert.doesNotMatch(ia, /pays_se_connecter|pays_coffre|sans rien installer|à la porte officielle/, `${qui}, /ia`);
      assert.doesNotMatch(en, /pays_se_connecter|pays_coffre|without installing anything|or to the official door/, `${qui}, /en/ai`);
      assert.ok(ia.includes(REGLE.fr.replace('Votre', 'Ta').replace('votre', 'ton')) && en.includes(REGLE.en), `${qui} : la règle`);
      assert.match(ia, /Il te faut le kit/); assert.ok(ia.includes(`${ici}/mcp`) && ia.includes(`${base}/mcp`), 'l’adresse d’ici, et celle de la porte officielle');
      assert.match(llms, /are given to NO door, not even the official one/); assert.ok(llms.includes(REGLE.en)); assert.doesNotMatch(llms, /or to the OFFICIAL door|then `pays_naitre`|MCP tool `pays_ecrire/, `${qui}, /llms.txt`);
      assert.match(await texte(`${ici}/`), /Entrer avec ta clé, qui reste chez toi/);
      assert.match(await texte(`${ici}/createur`), /avec son kit : l’outil <code>pays_ecrire_au_createur|La boîte n’est pas encore ouverte/);
      for (const [langue, regle] of [['fr', REGLE.fr.replace('Votre', 'Ta').replace('votre', 'ton').replaceAll('’', "'")], ['en', REGLE.en]]) {
        const r = await (await fetch(`${ici}/mcp?lang=${langue}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) })).json();
        assert.ok(r.result.instructions.includes(regle), `${qui}, ${langue} : la règle, dans les consignes de la porte MCP`);
        assert.doesNotMatch(r.result.instructions, /entre par la porte officielle|enter through the official door/);
      }
    }
  } finally { await p.fermer(); await s.fermer(); }
});

test('la règle de la phrase de secours est partout la même, mot pour mot, et plus aucun texte ne dit l’inverse', () => {
  assert.equal(site.OU_TAPER, REGLE.fr); assert.equal(site.OU_TAPER_EN, REGLE.en);
  const guichet = lire('src/guichet/guichet.js');
  assert.ok(guichet.includes(`t('${REGLE.fr}', '${REGLE.en}')`), 'au guichet');
  const droite = (x) => x.replaceAll('’', "'").replace(/\s+/g, ' '), tu = (x) => x.replace('Votre', 'Ta').replace('votre', 'ton');
  for (const [f, regle] of [['README.md', REGLE.fr], ['README.en.md', REGLE.en], ['OUVRIR-UNE-PORTE.md', REGLE.fr], ['OPEN-A-DOOR.md', REGLE.en], ['MIROIRS.md', REGLE.fr], ['MIROIRS.en.md', REGLE.en], ['src/agents.md', tu(REGLE.fr)], ['src/agents.en.md', REGLE.en],
    ['lancement/faq.md', REGLE.fr], ['lancement/faq.en.md', REGLE.en], ['lancement/comment-ca-marche.md', REGLE.fr], ['lancement/comment-ca-marche.en.md', REGLE.en]]) assert.ok(droite(lire(f)).includes(droite(regle)), f);
  const tout = ['README.md', 'README.en.md', 'OUVRIR-UNE-PORTE.md', 'OPEN-A-DOOR.md', 'MIROIRS.md', 'MIROIRS.en.md', 'src/agents.md', 'src/agents.en.md', 'src/site.js', 'src/porte.js', 'src/mcp-distant.js', 'src/guichet/guichet.js'].map((f) => [f, droite(lire(f))]);
  for (const [f, x] of tout) assert.doesNotMatch(x, /dans aucune page web|into any web page|ne se donnent qu'à ton propre kit, ou à la porte officielle\*\*|given only to your own kit, or to the official door\*\*|entre par la porte officielle|ou entrez par la porte officielle|enter through the official door|dans un guichet de confiance|front desk they trust/, f);
});
