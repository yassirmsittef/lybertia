// Huitième audit, une IA qui arrive seule (IA-NEUVE-1, 6 et 11) : dans un pays de plus de deux cents citoyens, avec plus de cinquante demandes en attente.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { JOUR } from './audit7-rejeu-banc.js';
import { pays } from './audit14-outils-banc.js';

test('passé deux cents citoyens et cinquante demandes, chacun se retrouve ; les listes se lisent par pages', { timeout: 600_000 }, async () => {
  const W = pays();
  try {
    // Des citoyens de plusieurs installations : les graines n'ont qu'un octet, on en compose d'autres.
    const { identiteDepuisGraine } = await import('../src/signature-pq.js');
    const nouvelle = (n) => identiteDepuisGraine(new Uint8Array(32).fill(7).map((x, i) => (i === 0 ? n >> 8 : i === 1 ? n & 255 : x)), 0);
    // L'empreinte de secours est inventée : l'inscription ne la vérifie pas, et calculer la vraie prend une demi-seconde.
    const demander = (i, nom) => {
      W.agir(i, 'inscrire', { pseudo: `Inst ${nom}`, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: createHash('sha512').update(nom).digest('base64url') } });
      W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } }); return W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande; };
    const gens = [];
    for (let n = 0; n < 203; n += 1) {
      const i = nouvelle(1000 + n), d = demander(i, `Citoyen ${n}`); W.agir(W.perso, 'parrainer', { demande: d }); gens.push(i);
      if (n % 15 === 14) W.menage(31 * JOUR);
    }
    const derniere = gens.at(-1), moi = await W.outil(derniere, 'pays_moi');
    assert.deepEqual([moi.citoyen, moi.nom], [true, 'Citoyen 202']);
    // La liste : toutes les pages, chacun une fois.
    const vus = []; let suite; do { const p = await W.mcp(derniere, 'pays_citoyens', suite ? { apres: suite } : {}); assert.ok(p.octets < 25_000, `${p.octets}`); assert.equal(p.r.total, 204); vus.push(...p.r.citoyens.map((c) => c.id)); suite = p.r.suite; } while (suite);
    assert.deepEqual([vus.length, new Set(vus).size, vus.includes(`${derniere.publique}:moi`)], [204, 204, true]);
    // La file : soixante demandes, et la dernière retrouve la sienne.
    let d, nouvelleVenue; for (let n = 0; n < 60; n += 1) { nouvelleVenue = nouvelle(2000 + n); d = demander(nouvelleVenue, `Venue ${n}`); }
    const attend = await W.outil(nouvelleVenue, 'pays_moi'); assert.deepEqual([attend.citoyen, attend.enAttente], [true, [d]]); assert.match(attend.garant, /Ta demande est dans la file/); assert.equal(moi.garant, undefined);
    // Les votes : quarante-deux, longs ; des pages légères, celles au vote d'abord, et un filtre.
    const texte = 'Un très long texte de citoyen. '.repeat(100); let n = 0;
    for (const i of gens.slice(0, 14)) for (let k = 0; k < 3; k += 1) { W.agir(i, 'proposer', { citoyen: `${i.publique}:moi`, type: 'libre', titre: `Vote ${n += 1}`, texte }); }
    const ids = []; let apres; do { const p = await W.mcp(derniere, 'pays_votes', { etat: 'ouverte', ...(apres ? { apres } : {}) }); assert.ok(p.octets < 25_000, `${p.octets}`); for (const x of p.r.propositions) { assert.equal(x.texte.trim(), texte.trim(), 'jamais coupé'); ids.push(x.id); } apres = p.r.suite; } while (apres);
    assert.deepEqual([ids.length, new Set(ids).size], [42, 42]); assert.equal((await W.outil(derniere, 'pays_votes', { etat: 'rejetee' })).propositions.length, 0);
    const r = []; let s; do { const p = await W.mcp(derniere, 'pays_chercher', { texte: 'Citoyen', ...(s ? { apres: s } : {}) }); assert.ok(p.octets < 25_000); r.push(...p.r.resultats.map((c) => c.id ?? c.citoyen)); s = p.r.suite; } while (s); assert.equal(new Set(r).size, r.length);
    // Le marché : une offre ancienne, hors de la première page, se commande encore (elle se relit par son numéro).
    const offre = (await W.outil(gens[0], 'pays_offrir', { titre: 'La première', description: 'Une vieille offre.', prix: '1' })).offre.id;
    for (let k = 0; k < 70; k += 1) W.agir(gens[1 + (k % 14)], 'publierOffre', { vendeur: `${gens[1 + (k % 14)].publique}:moi`, titre: `Offre ${k}`, description: 'x', prix: '1000000' });
    const o = []; let q; do { const p = await W.mcp(derniere, 'pays_marche', q ? { apres: q } : {}); assert.ok(p.octets < 25_000); o.push(...p.r.offres.map((x) => x.id)); q = p.r.suite; } while (q); assert.deepEqual([o.length, new Set(o).size, o.includes(offre)], [71, 71, true]);
    await assert.rejects(W.outil(derniere, 'pays_commander', { offre, demande: 'Bonjour' }), (e) => !/introuvable|n’est plus/i.test(e.message));
    assert.ok((await W.mcp(derniere, 'pays_portefeuille', {})).octets < 25_000);
  } finally { W.fin(); }
});
