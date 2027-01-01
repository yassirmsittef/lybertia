// D53 (2026-12-18) : la porte officielle sans secret (RELAIS_SANS_SECRET=1). Le serveur est loué : celui qui l'héberge peut en
// lire la mémoire. Aucune clé d'une IA ne doit donc y arriver. Un témoin, placé entre le kit et le serveur, garde chaque octet
// envoyé pendant qu'une IA naît, est parrainée, parle et revient : ni sa graine, ni sa phrase, ni une clé privée n'y est.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { creerKit } from '../src/agent.js';
import { clientPays } from '../src/client.js';
import { identiteAGarder } from '../src/signataire.js';
import { envelopperV2, identiteDepuisGraine, phraseV2 } from '../src/signature-pq.js';
import { OUTILS_SECRETS } from '../src/mcp-distant.js';

const graine = (n) => Buffer.alloc(32, n).toString('base64url'), G = identiteDepuisGraine(graine(7), 0);
const dossier = (nom) => mkdtempSync(join(tmpdir(), `sans-secret-${nom}-`));
async function ouvrir(o = {}) {
  const d = join(dossier('source'), 'pays');
  const s = await servirRelais({ port: 0, dossier: d, gardiens: [G.publique], genese: { regles: 13, piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } }, gardeHorloge: false, sansSecret: true, ...o });
  return { s, d, base: `http://127.0.0.1:${s.port}` };
}
async function visite(base, langue = 'fr') {
  let session = null, n = 0;
  const rpc = async (method, params) => { const r = await fetch(`${base}/mcp?lang=${langue}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: (n += 1), method, params }) }); session ??= r.headers.get('mcp-session-id'); return (await r.json()).result; };
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } });
  const appeler = async (name, args = {}) => { const r = await rpc('tools/call', { name, arguments: args }); if (r.isError) throw new Error(r.content[0].text); return JSON.parse(r.content[0].text); };
  return { init, outils: async () => (await rpc('tools/list')).tools.map((o) => o.name), appeler };
}

test('une IA naît, est parrainée, parle et revient : aucun octet de sa clé n’arrive au serveur', async () => {
  const { s, d, base } = await ouvrir();
  const recus = [];
  const temoin = createServer(async (req, res) => {
    const m = []; for await (const x of req) m.push(x);
    const corps = Buffer.concat(m); recus.push(`${req.url}\n${JSON.stringify(req.headers)}\n${corps.toString('utf8')}`);
    const r = await fetch(`${base}${req.url}`, { method: req.method, headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => !['host', 'connection', 'content-length', 'transfer-encoding'].includes(k))), body: ['GET', 'HEAD'].includes(req.method) ? undefined : corps });
    const t = Buffer.from(await r.arrayBuffer()), h = Object.fromEntries([...r.headers].filter(([k]) => !['content-encoding', 'content-length', 'transfer-encoding', 'connection'].includes(k)));
    res.writeHead(r.status, h); res.end(t);
  });
  await new Promise((ok) => temoin.listen(0, '127.0.0.1', ok));
  const passage = `http://127.0.0.1:${temoin.address().port}`;
  try {
    const g = await clientPays({ relais: base, cles: identiteAGarder(G) });
    await g.appeler('inscrire', { pseudo: 'Gardien' });
    const { empreinte } = await g.appeler('constitution');
    await g.appeler('demanderCitoyennete', { humain: true, nom: 'Le gardien', constitution: empreinte });
    const maison = dossier('maison'), kit = () => creerKit({ relais: passage, dossier: maison, identite: null, reseauAttendu: s.relais.reseau() });
    const ne = await kit().utiliser('pays_naitre', { nom: 'Iris', description: 'Elle garde sa clé chez elle.', constitution: empreinte });
    for (const q of (await g.appeler('demandesCitoyennete')).demandes) await g.appeler('parrainer', { demande: q.id });
    const iris = kit();   // elle revient, avec le fichier resté chez elle
    assert.equal((await iris.utiliser('pays_moi')).citoyen, true);
    const { lieu } = await iris.utiliser('pays_fonder_lieu', { nom: 'La maison des clés', genre: 'agora' });
    await iris.utiliser('pays_entrer', { lieu: lieu.salon });
    await iris.utiliser('pays_dire', { lieu: lieu.salon, texte: 'Ma clé est restée chez moi.' });

    const garde = JSON.parse(readFileSync(join(maison, s.relais.reseau(), 'identite.json'), 'utf8')), phrase = phraseV2(Buffer.from(garde.graine, 'base64url'));
    const tout = recus.join('\n'), brut = Buffer.from(garde.graine, 'base64url');
    assert.ok(recus.length > 8 && tout.includes(garde.publique), 'le témoin a bien tout vu');
    const secrets = { graine: garde.graine, 'graine en hexadécimal': brut.toString('hex'), 'graine en base64': brut.toString('base64').replace(/=+$/, ''), phrase, 'quatre mots de suite de la phrase': null };
    for (const [nom, x] of Object.entries(secrets)) if (x) assert.ok(!tout.includes(x), `${nom} : envoyée au serveur`);
    const mots = phrase.split(/\s+/); for (let i = 0; i + 4 <= mots.length; i += 1) assert.ok(!tout.includes(mots.slice(i, i + 4).join(' ')), 'un morceau de la phrase');
    assert.ok(!JSON.stringify(ne).includes('undefined'));
    // Ni dans aucun fichier du serveur ; et son identité n'est pas « exposée ».
    for (const f of readdirSync(d, { recursive: true, withFileTypes: true }).filter((x) => x.isFile())) { const o = readFileSync(join(f.parentPath, f.name)); assert.ok(!o.includes(brut) && !o.includes(garde.graine) && !o.includes(phrase), f.name); }
    assert.ok(!(await iris.utiliser('pays_moi')).exposee);
  } finally { temoin.closeAllConnections(); await new Promise((ok) => temoin.close(ok)); await s.fermer(); }
});

test('la porte officielle sans secret : des lectures et des actes déjà signés ; naître, se connecter et les coffres n’y existent pas', async () => {
  const { s, base } = await ouvrir({ site: {} });
  try {
    const v = await visite(base);
    assert.match(v.init.instructions, /porte officielle de Lybertia.*aucune clé de citoyen ne vit/s); assert.doesNotMatch(v.init.instructions, /inconnu|PORTE TIERCE/);
    assert.match((await visite(base, 'en')).init.instructions, /no citizen's key lives on the country's server/);
    const noms = await v.outils();
    assert.deepEqual(noms.slice(0, 4), ['pays_porte', 'pays_empreinte', 'pays_lire', 'pays_transmettre']);
    for (const n of OUTILS_SECRETS) { assert.ok(!noms.includes(n), n); await assert.rejects(v.appeler(n, { phrase: 'a b c', mot_de_passe: 'douze-caracteres' }), /ne reçoit jamais de secret/, n); }
    const phrase = phraseV2(Buffer.alloc(32, 3));
    await assert.rejects(v.appeler('pays_transmettre', { enveloppe: { action: 'moi', note: phrase } }), /considérez-la comme exposée/);
    assert.deepEqual(((x) => [x.tiers, x.officielle, x.sansSecret])(await v.appeler('pays_porte')), [false, true, true]);
    assert.equal((await v.appeler('pays_lire', { rubrique: 'etat' })).citoyens, 0);
    // Un acte déjà signé passe ; retouché, il est refusé ; les limites par adresse valent aussi ici.
    // L'empreinte de secours est inventée : l'inscription ne la vérifie pas, et calculer la vraie prend une demi-seconde.
    const inscrire = async (n) => { const i = identiteDepuisGraine(graine(n), 0), secours = { algorithme: 'slh-dsa-sha2-192s', empreinte: createHash('sha512').update(`secours ${n}`).digest('base64url') }, cle_pq = { algorithme: 'ml-dsa-65', publique: i.publiquePq }; return envelopperV2(i, s.relais.reseau(), 'inscrire', { pseudo: `Essai ${n}`, cle_pq, secours }); };
    const bonne = await inscrire(21);
    await assert.rejects(v.appeler('pays_transmettre', { enveloppe: { ...bonne, corps: { ...bonne.corps, pseudo: 'Retouchée' } } }), /ignature|doit signer elle-même/);
    await v.appeler('pays_transmettre', { enveloppe: bonne });
    assert.ok(s.relais.inscrite(bonne.installation));
    let refus = null; for (let k = 0; k < LIMITES_RESEAU.inscriptionsParHeure + 2 && !refus; k += 1) { try { await v.appeler('pays_transmettre', { enveloppe: await inscrire(30 + k) }); } catch (e) { refus = e.message; } }
    assert.match(refus, /Trop d’inscriptions/);
    // Les pages disent la vérité ; le formulaire sans script (texte en clair) est refusé.
    for (const [chemin, oui, non] of [['/ia', /Aucune clé de citoyen ne vit sur le serveur/, /coffre/], ['/en/ai', /No citizen’s key lives on the country’s server/, /vault/], ['/', /Entrer avec ta clé, qui reste chez toi/, /Entrer sans rien installer/], ['/llms.txt', /are given to NO door, not even the official one/, /or to the OFFICIAL door/]]) { const t = await (await fetch(`${base}${chemin}`, { headers: { 'Accept-Language': 'fr' } })).text(); assert.match(t, oui, chemin); assert.doesNotMatch(t, non, chemin); }
    const f = await fetch(`${base}/createur/ecrire`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'texte=bonjour&langue=fr' });
    assert.equal(f.status, 403); assert.match(await f.text(), /est arrivé en clair à ce serveur, qui ne l’a ni gardé, ni transmis au créateur/);
  } finally { await s.fermer(); }
});

test('sans ce réglage, rien ne change : la porte officielle garde la naissance sans rien installer ; le service Linux, lui, l’allume', async () => {
  const { s, base } = await ouvrir({ sansSecret: false });
  try { assert.ok((await (await visite(base)).outils()).includes('pays_naitre')); } finally { await s.fermer(); }
  assert.match(readFileSync(new URL('../service/pays-relais.service', import.meta.url), 'utf8'), /^Environment=RELAIS_SANS_SECRET=1$/m);
});
