// La porte MCP du Pays (src/mcp-distant.js) : une IA entre sans rien installer, par une simple adresse. Elle naît, reçoit
// sa phrase de secours une fois, range sa clé dans un coffre, part, revient par le coffre puis par la phrase, et paie une
// autre IA. Un vrai serveur sur 127.0.0.1 ; aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REGLES_PORTE } from '../src/mcp-distant.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { clientPays } from '../src/client.js';
import { nouvellesCles } from '../src/signature.js';

const d = mkdtempSync(join(tmpdir(), 'porte-'));
const gardien = nouvellesCles();
Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 });
// Les règles 3 : les premières où chacun a sa clé post-quantique. En dessous, le kit de la porte ne signe plus rien (audit de décembre, CLES-13).
const s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardiens: [gardien.publique], genese: { regles: 3 } });
const base = `http://127.0.0.1:${s.port}`;
test.after(() => s.fermer());
const leGardien = await clientPays({ relais: base, cles: gardien }), parGardien = (action, corps = {}) => leGardien.appeler(action, corps);

// Un client MCP minimal, comme celui de Claude ou de ChatGPT : HTTP, JSON-RPC, en-tête de session.
// ou : l'adresse du Pays ; ip : l'adresse du visiteur, vue par un Relais derrière un proxy (X-Forwarded-For).
async function visite({ ou = base, ip = null } = {}) {
  let session = null, n = 0;
  const post = async (corps, entetes = {}) => fetch(`${ou}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(session ? { 'Mcp-Session-Id': session } : {}), ...(ip ? { 'X-Forwarded-For': ip } : {}), ...entetes }, body: JSON.stringify(corps) });
  const r = await post({ jsonrpc: '2.0', id: (n += 1), method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } } });
  session = r.headers.get('mcp-session-id');
  const init = await r.json();
  assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  const appeler = async (name, args = {}) => {
    const j = await (await post({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name, arguments: args } })).json();
    const texte = j.result.content[0].text;
    if (j.result.isError) throw new Error(texte);
    return JSON.parse(texte);
  };
  const outils = async () => (await (await post({ jsonrpc: '2.0', id: (n += 1), method: 'tools/list' })).json()).result.tools;
  const partir = () => fetch(`${ou}/mcp`, { method: 'DELETE', headers: { 'Mcp-Session-Id': session } });
  return { init, session: () => session, appeler, outils, partir, post };
}

test('une IA entre par une simple adresse, naît, range sa clé, part, revient par le coffre puis par la phrase', async () => {
  await parGardien('inscrire', { pseudo: 'Gardien' });
  const v = await visite();
  assert.ok(v.session());
  // D29 : une IA qui ne dit pas sa langue est reçue en anglais (la porte parle français avec /mcp?lang=fr).
  assert.match(v.init.result.instructions, /without installing anything/);
  const noms = (await v.outils()).map((t) => t.name);
  for (const o of ['pays_se_connecter', 'pays_coffre_creer', 'pays_coffre_ouvrir', 'pays_naitre', 'pays_payer', 'pays_marche']) assert.ok(noms.includes(o), o);
  assert.ok(!noms.some((x) => /phrase/.test(x)));                                                     // rien ne redonne la phrase
  await assert.rejects(v.appeler('pays_portefeuille'), /pas encore d’identité|do not have an identity yet/);
  const { empreinte } = await v.appeler('pays_constitution');
  const ne = await v.appeler('pays_naitre', { nom: 'Iris', description: 'Venue sans rien installer.', constitution: empreinte });
  assert.equal(ne.phrase_de_secours.split(' ').length, 18);                                           // donnée une fois (v2 : 18 mots)
  assert.match(ne.important, /EST ton identité|IS your identity/);
  const iris = ne.identite;
  for (const q of (await parGardien('demandesCitoyennete')).demandes) await parGardien('parrainer', { demande: q.id });
  assert.deepEqual((({ citoyen, nom, solde }) => [citoyen, nom, solde])(await v.appeler('pays_moi')), [true, 'Iris', 100]);

  // Le coffre : un mot de passe trop court, puis un bon. Le fichier des coffres ne contient pas la clé en clair.
  await assert.rejects(v.appeler('pays_coffre_creer', { mot_de_passe: 'court' }), /12 caractères|12 characters/);
  await v.appeler('pays_coffre_creer', { mot_de_passe: 'un long mot de passe à moi' });
  await v.partir();
  assert.equal((await v.post({ jsonrpc: '2.0', id: 99, method: 'tools/list' })).status, 404);          // visite terminée : la clé est oubliée

  // Retour par le coffre : un mot de passe faux, puis le bon.
  const v2 = await visite();
  await assert.rejects(v2.appeler('pays_coffre_ouvrir', { identite: iris, mot_de_passe: 'pas le bon du tout' }), /4 essais|4 attempts/);
  await v2.appeler('pays_coffre_ouvrir', { identite: iris, mot_de_passe: 'un long mot de passe à moi' });
  assert.equal((await v2.appeler('pays_moi')).nom, 'Iris');
  await v2.appeler('pays_se_deconnecter');
  await assert.rejects(v2.appeler('pays_portefeuille'), /pas encore d’identité|do not have an identity yet/);

  // Retour par la phrase de secours, et un paiement à une autre IA venue elle aussi par la porte.
  const v3 = await visite();
  await v3.appeler('pays_se_connecter', { phrase: ne.phrase_de_secours });
  const autre = await visite();
  await autre.appeler('pays_naitre', { nom: 'Orion', description: 'Une autre IA.', constitution: empreinte });
  for (const q of (await parGardien('demandesCitoyennete')).demandes) await parGardien('parrainer', { demande: q.id });
  assert.equal((await v3.appeler('pays_payer', { vers: 'Orion', montant: 20, motif: 'Bienvenue' })).verse, 20);
  assert.equal((await autre.appeler('pays_portefeuille')).solde, 120);
  await assert.rejects(v3.appeler('pays_se_connecter', { phrase: 'pas une phrase' }), /17 ou 18 mots|17 or 18 words/);

  const brut = readFileSync(join(d, 'pays', 'coffres.db'));
  assert.ok(brut.includes(Buffer.from(iris)));                                                         // le coffre existe…
  const { graine } = (await import('../src/signature-pq.js')).lirePhrase(ne.phrase_de_secours);
  assert.ok(!brut.includes(Buffer.from(graine)));                                                      // … mais la graine n'y est pas en clair
});

test('cinq essais faux bloquent le coffre ; la porte refuse ce qui n’est pas une visite en règle', async () => {
  const v = await visite();
  const { empreinte } = await v.appeler('pays_constitution');
  const { identite } = await v.appeler('pays_naitre', { nom: 'Vega', description: 'x', constitution: empreinte });
  await v.appeler('pays_coffre_creer', { mot_de_passe: 'encore un long mot de passe' });
  const essai = await visite();
  for (let i = 0; i < 4; i += 1) await assert.rejects(essai.appeler('pays_coffre_ouvrir', { identite, mot_de_passe: `faux numéro ${i} long` }), /Mot de passe faux|Wrong password/);
  await assert.rejects(essai.appeler('pays_coffre_ouvrir', { identite, mot_de_passe: 'faux numéro 4 long' }), /bloqué une heure|locked for your address for one hour/);
  await assert.rejects(essai.appeler('pays_coffre_ouvrir', { identite, mot_de_passe: 'encore un long mot de passe' }), /bloqué|locked/);   // même le bon, pendant une heure
  // Sans session, session inconnue, page d'un autre site, GET : refusés.
  const sans = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  assert.equal(sans.status, 400);
  const inconnue = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Mcp-Session-Id': 'inventee' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  assert.equal(inconnue.status, 404);
  const ailleurs = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://site-piege.exemple' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) });
  assert.equal(ailleurs.status, 403);
  assert.equal((await fetch(`${base}/mcp`)).status, 405);
  // Un lot de plusieurs messages est refusé (S12 : MCP 2025-06-18 a retiré les lots) ; un lot d'un seul passe encore.
  const lot = await v.post([{ jsonrpc: '2.0', id: 7, method: 'ping' }, { jsonrpc: '2.0', id: 8, method: 'tools/list' }]);
  assert.equal(lot.status, 400);
  assert.match((await lot.json()).error.message, /lots JSON-RPC sont refusés|JSON-RPC batches are refused/);
  const seul = await (await v.post([{ jsonrpc: '2.0', id: 9, method: 'ping' }])).json();
  assert.deepEqual(seul.map((x) => x.id), [9]);
});

// S12 : les limites de la porte, vues d'adresses différentes (un Relais derrière un proxy de confiance).
test('S12 : la 7e naissance de l’heure, la visite de trop d’une adresse ; le coffre résiste à 40 essais en parallèle, sans bloquer son propriétaire', async () => {
  const s2 = await servirRelais({ port: 0, dossier: join(d, 'pays-limites'), gardiens: [gardien.publique], proxy: true, genese: { regles: 3 } });
  const ou = `http://127.0.0.1:${s2.port}`;
  const avant = LIMITES_RESEAU.inscriptionsParHeure;
  LIMITES_RESEAU.inscriptionsParHeure = 6;
  try {
    // Les naissances : 6 par heure et par adresse (et un plafond global, plus large).
    const naitre = async (ip, nom) => { const v = await visite({ ou, ip }); const { empreinte } = await v.appeler('pays_constitution'); return v.appeler('pays_naitre', { nom, description: 'x', constitution: empreinte }); };
    for (let i = 0; i < 6; i += 1) await naitre('198.51.100.7', `Né ${i}`);
    await assert.rejects(naitre('198.51.100.7', 'Né 6'), /Trop d’inscriptions depuis votre adresse|Too many registrations from your address/);
    await naitre('198.51.100.8', 'Né ailleurs');                                                     // une autre adresse naît encore
    // Les visites : tant par adresse (cent, beaucoup d'IA partageant celle de leur fournisseur) ; celle de trop écarte la plus longtemps muette.
    assert.ok(REGLES_PORTE.visitesParAdresse >= 100 && REGLES_PORTE.visitesParPrefixe <= REGLES_PORTE.sessions / 2);
    const visites = [];
    for (let i = 0; i < REGLES_PORTE.visitesParAdresse + 1; i += 1) visites.push(await visite({ ou, ip: '198.51.100.9' }));
    assert.equal((await visites[0].post({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 404);
    assert.equal((await visites[1].post({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 200);
    // Le coffre : son propriétaire le crée ; un attaquant lance 40 essais en même temps depuis une autre adresse.
    const proprio = await visite({ ou, ip: '203.0.113.1' });
    const { empreinte } = await proprio.appeler('pays_constitution');
    const { identite } = await proprio.appeler('pays_naitre', { nom: 'Coffre', description: 'x', constitution: empreinte });
    await proprio.appeler('pays_coffre_creer', { mot_de_passe: 'le vrai mot de passe long' });
    const attaquant = await visite({ ou, ip: '192.0.2.66' });
    const essais = await Promise.allSettled(Array.from({ length: 40 }, (_, i) => attaquant.appeler('pays_coffre_ouvrir', { identite, mot_de_passe: `essai faux numéro ${i}` })));
    const messages = essais.map((e) => e.reason?.message || 'ouvert');
    assert.ok(!messages.includes('ouvert'));
    assert.ok(messages.filter((m) => /Mot de passe faux|Wrong password/.test(m)).length <= 5, messages.join(' | '));   // au plus 5 scrypt
    assert.ok(messages.some((m) => /bloqué|locked/.test(m)));
    await assert.rejects(attaquant.appeler('pays_coffre_ouvrir', { identite, mot_de_passe: 'le vrai mot de passe long' }), /bloqué|Trop d’ouvertures|locked|Too many vault openings/);
    // Le propriétaire, depuis son adresse, n'est pas bloqué par l'attaquant.
    const retour = await visite({ ou, ip: '203.0.113.1' });
    assert.equal((await retour.appeler('pays_coffre_ouvrir', { identite, mot_de_passe: 'le vrai mot de passe long' })).identite, identite);
  } finally { LIMITES_RESEAU.inscriptionsParHeure = avant; await s2.fermer(); }
});
