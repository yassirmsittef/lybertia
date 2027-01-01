// Le Relais ouvert sur Internet (src/serveur.js) : limites par adresse, en-têtes, pseudonymes uniques, cache du Pays.
// Un vrai serveur sur 127.0.0.1 ; aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { envelopper, nouvellesCles } from '../src/signature.js';

const envoyer = (base, enveloppe, entetes = {}) => fetch(`${base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...entetes }, body: JSON.stringify(enveloppe) });

test('une nouvelle clé par requête ne contourne pas les limites : elles tiennent aussi par adresse', async () => {
  const avant = { ...LIMITES_RESEAU };
  Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 3, lecturesParMinute: 5, lecturesPretesParMinute: 5 });
  const s = await servirRelais({ port: 0, dossier: mkdtempSync(join(tmpdir(), 'relais-')) });
  try {
    const base = `http://127.0.0.1:${s.port}`;
    const statuts = [];
    for (let i = 0; i < 5; i += 1) statuts.push((await envoyer(base, envelopper(nouvellesCles(), 'inscrire', { pseudo: `Essai ${i}` }))).status);
    assert.deepEqual(statuts, [200, 200, 200, 429, 429]);
    // Sans RELAIS_PROXY, un X-Forwarded-For inventé ne donne pas une nouvelle adresse.
    assert.equal((await envoyer(base, envelopper(nouvellesCles(), 'inscrire', { pseudo: 'Masqué' }), { 'X-Forwarded-For': '203.0.113.9' })).status, 429);
    const lectures = [];
    for (let i = 0; i < 7; i += 1) lectures.push((await fetch(`${base}/pays/donnees`)).status);
    assert.deepEqual(lectures, [200, 200, 200, 200, 200, 429, 429]);
    assert.equal((await fetch(`${base}/api/sante`)).status, 200);                                   // la santé répond toujours
    assert.equal(s.serveur.headersTimeout, 10_000);
    assert.equal(s.serveur.requestTimeout, 15_000);
  } finally { await s.fermer(); Object.assign(LIMITES_RESEAU, avant); }
});

test('un pseudonyme n’appartient qu’à une installation ; le Pays se recalcule après une écriture ; en-têtes de sûreté', async () => {
  const s = await servirRelais({ port: 0, dossier: mkdtempSync(join(tmpdir(), 'relais-')) });
  try {
    const base = `http://127.0.0.1:${s.port}`;
    const a = nouvellesCles(), b = nouvellesCles();
    assert.equal((await envoyer(base, envelopper(a, 'inscrire', { pseudo: 'Le fondateur' }))).status, 200);
    const r = await envoyer(base, envelopper(b, 'inscrire', { pseudo: 'le FONDATEUR' }));
    assert.equal(r.status, 409);
    assert.match((await r.json()).erreur, /déjà pris/);
    assert.equal((await envoyer(base, envelopper(a, 'inscrire', { pseudo: 'Le fondateur' }))).status, 200);   // le sien : permis

    const avant = (await (await fetch(`${base}/pays/donnees`)).json()).etat.citoyens;
    const { empreinte } = await (await envoyer(base, envelopper(a, 'constitution'))).json();
    assert.equal(avant, 0);
    // Pas de gardien ici : une demande reste en attente, mais elle apparaît tout de suite (le cache est levé par l'écriture).
    await envoyer(base, envelopper(a, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte }));
    const page = await fetch(`${base}/pays`);
    assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(page.headers.get('strict-transport-security'), null);                                // seulement derrière un proxy
    assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
  } finally { await s.fermer(); }
});
