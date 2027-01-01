// Huitième audit (LENTEURS-6) : une porte qui rattrape son retard rend la main entre les actes, et deux rattrapages en même temps
// (le suivi régulier, et celui d'une enveloppe inconnue) ne se gênent pas : elle reste d'accord avec la source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { servirRelais } from '../src/serveur.js';
import { envelopperV2, nouvelleIdentite } from '../src/signature-pq.js';
import { dossier, paysAvecPieces, porte, refait } from './audit14-cles-banc.js';

test('pendant qu’elle rattrape une page du journal, une porte répond à ses visiteurs, et reste d’accord avec la source', async () => {
  const P = await paysAvecPieces(['Ada', 'Bao', 'Cid', 'Dan']); let limite = 12;
  const entre = await porte(P.base, (q, rep) => { if (limite && q.url.startsWith('/pays/journal')) refait(rep, (j) => { j.actes = j.actes.filter((a) => a.id <= limite); }); });
  const m = await servirRelais({ port: 0, dossier: join(dossier('porte'), 'pays'), porteVers: entre.adresse, gardeHorloge: false });
  try {
    assert.equal(m.relais.dernierActe().id, 12); limite = 0;
    const but = P.s.relais.dernierActe().id, vus = new Set(); let finie = false;
    const regarder = () => { if (finie) return; vus.add(m.relais.dernierActe()?.id ?? 0); setImmediate(regarder); }; regarder();
    // Une enveloppe d'une clé inconnue : la porte rattrape aussi de son côté, au même moment.
    const inconnue = envelopperV2(nouvelleIdentite(0), P.reseau, 'moi', {});
    const [etat, r] = await Promise.all([m.suivre(), fetch(`http://127.0.0.1:${m.port}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(inconnue) })]);
    finie = true; await r.text();
    assert.ok(but < 200, `une seule page : ${but} actes`);
    const entreDeux = [...vus].filter((n) => n > 12 && n < but); assert.ok(entreDeux.length >= 2, `la main a été rendue au milieu de la page : ${entreDeux.join(', ') || 'jamais'}`);
    assert.equal(m.relais.dernierActe().id, but); assert.equal(m.relais.empreinteEtat(), P.s.relais.empreinteEtat());
    assert.deepEqual([etat.erreur, etat.accord], [null, true]);
  } finally { await m.fermer(); await entre.fermer(); await P.s.fermer(); }
});
