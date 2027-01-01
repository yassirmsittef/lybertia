// Le sixième audit (2026-12-14) : la surface réseau. Chaque test a été vu ÉCHOUER sans son correctif.
//   · H1 : la preuve d'une transaction suit un index (elle lisait toute la table des blocs, hors budget).
//   · H3 : une même identité ne tient que 3 visites à la fois sur la porte MCP (elle occupait les 2 000).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { REGLES_AUDIT5 } from '../src/socle.js';
import { creerPorteMcp, REGLES_PORTE } from '../src/mcp-distant.js';

test('audit 6 — H1 : le bloc d’un acte se trouve par un index, sans lire toute la table', () => {
  const d = mkdtempSync(join(tmpdir(), 'audit6-h1-'));
  try {
    const perso = N.identiteDepuisGraine(new Uint8Array(32).fill(3), 0), noeud = N.identiteDepuisGraine(new Uint8Array(32).fill(2), 2);
    const r = creerRelais({ fichier: join(d, 'relais.db'), horloge: () => Date.parse('2031-03-01T08:00:00Z'), gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
    r.fermer();
    const db = new DatabaseSync(join(d, 'relais.db'));
    try {
      const plan = db.prepare("EXPLAIN QUERY PLAN SELECT * FROM blocs WHERE json_extract(entete, '$.actes.a') >= ? ORDER BY json_extract(entete, '$.actes.a'), hauteur LIMIT 1").all(5).map((x) => x.detail).join(' | ');
      assert.match(plan, /blocs_actes_a/, plan);
      assert.doesNotMatch(plan, /SCAN blocs(?! USING)/, plan);
    } finally { db.close(); }
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('audit 6 — H3 : une même identité ne tient que quelques visites à la fois sur la porte MCP', async () => {
  const relais = creerRelais({ fichier: ':memory:', gardeHorloge: false, genese: { regles: 3 } });
  const porte = creerPorteMcp({ relais });
  try {
    async function rpc(adresse, m, session = '') {
      const req = Readable.from([Buffer.from(JSON.stringify(m))]); req.method = 'POST'; req.url = '/mcp'; req.headers = { 'content-type': 'application/json', ...(session ? { 'mcp-session-id': session } : {}) };
      let statut = 0, entetes = {}, corps = '';
      const res = { writeHead: (s, e) => { statut = s; entetes = e || {}; }, end: (c) => { corps = c || ''; } };
      await porte.http(req, res, { adresse });
      return { statut, session: entetes['Mcp-Session-Id'], corps: corps ? JSON.parse(corps) : null };
    }
    const init = (a) => rpc(a, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    const appel = (a, s, name, args) => rpc(a, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }, s);
    const texte = (r) => r.corps?.result?.content?.[0]?.text ?? JSON.stringify(r.corps);
    const m = await init('198.51.100.1');
    const emp = JSON.parse(texte(await appel('198.51.100.1', m.session, 'pays_constitution', {}))).empreinte;
    const ne = JSON.parse(texte(await appel('198.51.100.1', m.session, 'pays_naitre', { nom: 'Mallory', description: 'x', constitution: emp })));
    const phrase = ne.phrase ?? ne.phraseDeSecours ?? Object.values(ne).find((v) => typeof v === 'string' && v.split(' ').length >= 17);
    // Dix visites, depuis dix réseaux, toutes avec la même phrase : au plus REGLES_PORTE.visitesParIdentite restent ouvertes.
    for (let r = 0; r < 10; r += 1) {
      const ad = `203.${r}.7.1`, s = await init(ad);
      assert.equal(s.statut, 200);
      await appel(ad, s.session, 'pays_se_connecter', { phrase });
    }
    assert.ok(porte.visites() <= REGLES_PORTE.visitesParIdentite + 1, `${porte.visites()} visites ouvertes`);
  } finally { porte.fermer(); relais.fermer(); }
});
