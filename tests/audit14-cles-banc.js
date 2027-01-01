// Le banc des essais de l'audit de décembre sur les messages privés, le kit et les pages (tests/audit14-cles*.test.js) : un vrai pays des
// règles 13 et son vrai serveur, une porte (honnête, ou qui ment sur UNE réponse), une visite par la porte MCP.
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { LIMITES_RELAIS, creerRelais } from '../src/relais.js';
import { creerKit } from '../src/agent.js';
import { clientPays } from '../src/client.js';
import { identiteAGarder } from '../src/signataire.js';
import { identiteDepuisGraine, phraseV2 } from '../src/signature-pq.js';
import { creerTrousseau, magasinMemoire } from '../src/guichet/cles-web.js';

Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, naissancesParHeure: 1000, santeParMinute: 100_000 });
Object.assign(LIMITES_RELAIS, { ecrituresParMinute: 10_000 });
export const identite = (n) => identiteDepuisGraine(Buffer.alloc(32, n).toString('base64url'), 0), G = identite(7);
export const dossier = (nom) => mkdtempSync(join(tmpdir(), `audit14-cles-${nom}-`));

// ——— Un pays, son créateur, et de quoi y faire naître du monde ———
export async function pays(o = {}) {
  const chezLui = join(dossier('source'), 'pays');
  const s = await servirRelais({ port: 0, dossier: chezLui, gardiens: [G.publique], genese: { regles: 13, piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } }, gardeHorloge: false, ...o });
  const base = `http://127.0.0.1:${s.port}`, reseau = s.relais.reseau(), g = await clientPays({ relais: base, cles: identiteAGarder(G) });
  await g.appeler('inscrire', { pseudo: 'Gardien' });
  const { empreinte } = await g.appeler('constitution');
  await g.appeler('demanderCitoyennete', { humain: true, nom: 'Le gardien', constitution: empreinte });
  const parrainer = async () => { for (const q of (await g.appeler('demandesCitoyennete')).demandes) await g.appeler('parrainer', { demande: q.id }); };
  const maisons = {}, kit = (nom, relais = base) => creerKit({ relais, dossier: maisons[nom] ??= dossier(nom), identite: null, reseauAttendu: reseau });
  const naitre = async (...noms) => { for (const nom of noms) await kit(nom).utiliser('pays_naitre', { nom, description: `Je suis ${nom}.`, constitution: empreinte }); await parrainer(); return noms.map((nom) => kit(nom)); };
  // Le protocole parlé à la main, comme le guide y invite : ce que la source garde se voit tel quel, et rien n'y publie une clé.
  const main = async (nom) => { const id = JSON.parse(readFileSync(join(maisons[nom], reseau, 'identite.json'), 'utf8')), c = await clientPays({ relais: base, cles: id }); return { id, cit: `${id.publique}:moi`, appeler: c.appeler }; };
  const lier = async (a, b, type = 'ami') => { const [A, B] = [await main(a), await main(b)]; await kit(a).utiliser('pays_lier', { vers: B.cit, type, mot: 'bonjour' }); await kit(b).utiliser('pays_repondre_lien', { de: A.cit, accepte: true }); };
  // Le même citoyen dans un navigateur : le vrai trousseau du guichet et du Monde, revenu avec sa phrase. Une adresse (relais) : la source, ou une porte.
  const page = async (nom, relais = base, voir = null) => {
    const envoyer = async (corps) => { voir?.(corps); const r = await fetch(`${relais}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }), d = await r.json(); if (!r.ok) throw Object.assign(new Error(d.erreur), { statut: r.status }); return d; };
    const p = creerTrousseau({ magasin: magasinMemoire(), envoyer, sante: async () => (await fetch(`${relais}/api/sante`)).json(), pq: true });
    await p.depuisPhrase(phraseV2((await main(nom)).id.graine)); return p;
  };
  // La source elle-même qui ment : on écrit dans sa base, comme le pourrait celui qui la tient.
  const enBase = (f) => { const db = new DatabaseSync(join(chezLui, 'relais.db')); try { db.exec('PRAGMA busy_timeout = 5000'); return f(db); } finally { db.close(); } };
  // Tout le journal, rejoué dans un miroir neuf : le nombre d'actes, et l'empreinte de l'état, ici et là.
  const rejouer = () => {
    const m = creerRelais({ miroir: true }); let n = 0;
    try { for (;;) { const l = s.relais.lireJournal(n); if (!l.length) break; for (const a of l) { m.rejouer(a); n += 1; } } return { n, miroir: m.empreinteEtat(), source: s.relais.empreinteEtat() }; } finally { m.fermer(); }
  };
  return { s, base, reseau, g, parrainer, kit, naitre, main, lier, maisons, page, enBase, rejouer, chezLui };
}
// Un pays où l'on a des pièces : au 31e jour, la première tranche du créateur est libérée, et il en donne 200 à chacun. L'horloge de tout ce
// processus avance d'autant (Date.now est décalé), pour le kit, la porte et la source ensemble.
const horloge = Date.now; let avance = 0; Date.now = () => horloge() + avance;
export const avancer = (ms) => { avance += ms; };
export async function paysAvecPieces(noms, o = {}) {
  const P = await pays(o); await P.naitre(...noms);
  avancer(31 * 86_400_000); P.s.relais.menage();
  P.pieces = async (nom) => Number((await P.kit(nom).utiliser('pays_portefeuille')).solde) / 1e6;
  const de = `humain:${G.publique}`;
  for (const nom of noms) { const grains = '200000000', vers = (await P.g.appeler('adresse', { titulaire: (await P.main(nom)).cit })).adresse, d = await P.g.appeler('devis', { de, vers, grains }); await P.g.appeler('transferer', { de, vers, grains, frais: d.frais, sequence: d.sequence }); }
  return P;
}
// Combien d'actes de ce genre une personne a vraiment au journal.
export const inscrits = (P, action, installation = null) => { let n = 0, t = 0; for (;;) { const l = P.s.relais.lireJournal(n); if (!l.length) return t; n += l.length; t += l.filter((a) => a.contenu?.action === action && (!installation || a.contenu.installation === installation)).length; } };
// ——— Une porte entre le kit et la source : mode(requête, réponse) change ce qu'elle rend ———
export async function porte(base, changer = null) {
  const recu = [];
  const s = createServer(async (q, r) => {
    const m = []; for await (const x of q) m.push(x);
    const octets = Buffer.concat(m); let env = null; try { const j = JSON.parse(octets); env = j.enveloppe ?? j; } catch { /* pas un acte */ }
    if (q.method === 'POST') recu.push(octets.toString('utf8'));
    const h = { 'Content-Type': 'application/json' }; if (q.headers['x-pays-preuve']) h['X-Pays-Preuve'] = q.headers['x-pays-preuve'];
    const x = await fetch(`${base}${q.url}`, { method: q.method, headers: h, ...(q.method === 'POST' ? { body: octets } : {}) });
    const rep = { statut: x.status, corps: Buffer.from(await x.arrayBuffer()), preuve: x.headers.get('x-pays-preuve') };
    if (changer) await changer({ url: q.url, env, action: env?.action, octets }, rep);
    if (rep.coupe) return r.socket.destroy();   // elle a transmis, puis coupe : la réponse se perd
    r.writeHead(rep.statut, { 'Content-Type': 'application/json', ...(rep.preuve ? { 'X-Pays-Preuve': rep.preuve } : {}) }); r.end(rep.corps);
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { adresse: `http://127.0.0.1:${s.address().port}`, recu, fermer: async () => { s.closeAllConnections(); await new Promise((ok) => s.close(ok)); } };
}
// Une visite par la porte MCP d'un serveur, avec une phrase (de secours, ou de visite) : visite(outil, arguments).
export async function connecter(base, phrase) {
  let session = null, n = 0;
  const rpc = async (method, params) => { const r = await fetch(`${base}/mcp?lang=fr`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: (n += 1), method, params }) }); session ??= r.headers.get('mcp-session-id'); return (await r.json()).result; };
  const visite = async (name, args = {}) => { const r = await rpc('tools/call', { name, arguments: args }); if (r.isError) throw new Error(r.content[0].text); return JSON.parse(r.content[0].text); };
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } });
  await visite('pays_se_connecter', { phrase }); return visite;
}
export const refait = (rep, f) => { const j = JSON.parse(rep.corps); f(j); rep.corps = Buffer.from(JSON.stringify(j)); };
export const rate = async (f) => { try { await f(); return null; } catch (e) { return e; } };
