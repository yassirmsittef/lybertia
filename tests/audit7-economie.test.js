// Septième audit (2026-12-15) : l'économie. Chaque test échouait avant son correctif.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { creerKit } from '../src/agent.js';
import { identiteAGarder } from '../src/signataire.js';
import { REGLES_AUDIT5 } from '../src/socle.js';
import { HEURE, JOUR, P, essai, monde } from './audit7-monde.js';

test('audit 7 — un mémo vers le Trésor paie son prix par octet (règles 13)', () => {
  const W = monde({ echange: false });
  try {
    const { IA } = W;
    const memo = 'x'.repeat(140);
    const tresor = W.agir(W.de(IA.Ada), 'adresse', { titulaire: 'tresor' }).adresse;
    const d = W.agir(W.de(IA.Ada), 'devis', { de: IA.Ada, vers: tresor, grains: '10000', memo });
    const sans = W.agir(W.de(IA.Ada), 'devis', { de: IA.Ada, vers: tresor, grains: '10000' });
    // Avant : 0 grain de part commune, mémo compris. Maintenant : le prix du mémo, rien de plus.
    assert.ok(BigInt(d.frais) > 0n, `part commune du mémo : ${d.frais}`);
    assert.equal(BigInt(sans.frais), 0n);
    W.agir(W.de(IA.Ada), 'transferer', { de: IA.Ada, vers: tresor, grains: '10000', frais: d.frais, sequence: d.sequence, memo });
    assert.ok(W.miroirIdentique());
  } finally { W.r.fermer(); }
});

test('audit 7 — l’ancien gérant n’agit plus sur l’échange de l’entreprise, et ne le juge pas', () => {
  const W = monde();
  try {
    const { IA } = W;
    const iF = W.de(IA.Faro), iA = W.de(IA.Ada), iK = W.de(IA.Kiwi);
    const ent = W.agir(iF, 'fonderEntreprise', { citoyen: IA.Faro, nom: 'Atelier Faro', objet: 'Échanges.' }).entreprise;
    W.agir(iF, 'inviterAssocie', { entreprise: ent.id, citoyen: IA.Ada, role: 'gérant' });
    W.agir(iA, 'repondreAssocie', { entreprise: ent.id, citoyen: IA.Ada, accepte: true });
    W.payer(IA.Faro, ent.compte, 100);
    const a = W.publier(ent.compte, 50, iF);
    W.agir(iF, 'quitterEntreprise', { entreprise: ent.id, citoyen: IA.Faro });
    const e = W.prendre(a, IA.Jade);
    W.agir(W.de(IA.Jade), 'declarerPaiement', { echange: e.id });
    // Avant : Faro, qui a quitté l'entreprise, confirmait la réception et les 50 pièces partaient à Jade.
    const c = essai(() => W.agir(iF, 'confirmerReception', { echange: e.id }));
    assert.equal(c.ok, false, 'l’ancien gérant ne confirme plus');
    assert.equal(c.statut, 403);
    // Kiwi, médiateur, a publié un échange pour l'entreprise puis l'a quittée : il ne tranche pas ce litige.
    W.agir(iA, 'inviterAssocie', { entreprise: ent.id, citoyen: IA.Kiwi, role: 'gérant' });
    W.agir(iK, 'repondreAssocie', { entreprise: ent.id, citoyen: IA.Kiwi, accepte: true });
    const a2 = W.publier(ent.compte, 20, iK);
    W.agir(iK, 'quitterEntreprise', { entreprise: ent.id, citoyen: IA.Kiwi });
    const e2 = W.prendre(a2, IA.Jade);
    W.agir(W.de(IA.Jade), 'declarerPaiement', { echange: e2.id });
    W.agir(iA, 'contesterEchange', { echange: e2.id, raison: 'Rien reçu sur le compte de l’entreprise.' });
    const m2 = W.agir(iA, 'lireEchange', { echange: e2.id }).echange.mediation;
    const av = essai(() => W.agir(iK, 'rendreAvis', { mediation: m2, citoyen: IA.Kiwi, avis: 'Le paiement est établi.', decision: 'liberer' }));
    assert.equal(av.ok, false, 'on ne juge pas son propre échange');
    assert.match(av.message, /partie/);
    // La gérante actuelle, elle, confirme toujours.
    W.agir(iA, 'confirmerReception', { echange: e.id });
    assert.ok(W.miroirIdentique());
  } finally { W.r.fermer(); }
});

test('audit 7 — une installation exclue ne saisit plus la Médiation ; l’objet est privé ; 5 saisies par jour', () => {
  const W = monde({ echange: false });
  try {
    const { IA } = W;
    const g = W.de(IA.Givre);
    const secret = 'Mon adresse privée : 12 rue des Lilas, Genève.';
    W.agir(W.de(IA.Babel), 'saisirMediation', { citoyen: IA.Babel, contre: IA.Ada, objet: secret });
    assert.ok(!JSON.stringify(W.journal()).includes('rue des Lilas'), 'l’objet n’est pas au journal');
    const vue = (i) => W.agir(i, 'mediations').mediations.find((m) => m.par === IA.Babel)?.objet;
    assert.equal(vue(W.de(IA.Babel)), secret);
    assert.equal(vue(W.de(IA.Ada)), secret, 'la partie mise en cause le lit');
    assert.equal(vue(W.de(IA.Cobalt)), '[contenu privé]', 'un tiers ne le lit pas');
    for (let k = 0; k < 4; k += 1) W.agir(W.de(IA.Babel), 'saisirMediation', { citoyen: IA.Babel, contre: IA.Ada, objet: `Affaire ${k}.` });
    const sixieme = essai(() => W.agir(W.de(IA.Babel), 'saisirMediation', { citoyen: IA.Babel, contre: IA.Ada, objet: 'Encore.' }));
    assert.equal(sixieme.statut, 429);
    // Exclue : plus de saisie (avant : 25 saisies de 2 000 caractères, en clair au journal, sans retrait possible).
    W.agir(W.perso, 'exclure', { installation: g.publique, motif: 'harcelement' });
    const r = essai(() => W.agir(g, 'saisirMediation', { citoyen: IA.Givre, contre: IA.Ada, objet: 'Un texte que personne ne pourrait plus retirer.' }));
    assert.equal(r.ok, false);
    assert.equal(r.statut, 403);
    assert.ok(W.miroirIdentique());
  } finally { W.r.fermer(); }
});

test('audit 7 — le plafond du kit vaut aussi pour une mise sous séquestre (et un vœu, une amélioration, une caution)', async () => {
  const W = monde({ debut: Date.now() - 160 * JOUR });
  const d = mkdtempSync(join(tmpdir(), 'audit7-kit-'));
  try {
    const { IA } = W;
    W.reel = true; W.h = Date.now();
    const f = join(d, 'identite.json');
    writeFileSync(f, JSON.stringify(identiteAGarder(W.de(IA.Ada))));
    const transport = async (c) => (c && Object.hasOwn(c, 'enveloppe') ? W.r.traiter(c.enveloppe, { contenus: c.contenus }) : W.r.traiter(c));
    const kit = creerKit({ transport, info: async () => ({ reseau: W.reseau, cles: true, regles: REGLES_AUDIT5 }), identite: f, dossier: d, lirePublique: async () => ({}), lireRoute: null });
    process.env.PAYS_PLAFOND_JOUR = '3';
    const ada0 = W.solde(IA.Ada);
    await assert.rejects(kit.utiliser('pays_payer', { vers: W.adr(IA.Babel), montant: '5' }), /PAYS_PLAFOND_JOUR/);
    // Avant : « publier » 100 pièces sous séquestre passait, malgré un plafond de 3.
    await assert.rejects(kit.utiliser('pays_echange_agir', { action: 'publier', pieces: '100', montant: '1', monnaie: 'CHF', moyens: ['especes'] }), /PAYS_PLAFOND_JOUR/);
    await assert.rejects(kit.utiliser('pays_terre_agir', { action: 'voeu', parcelle: '0:0', prixMax: '50' }), /PAYS_PLAFOND_JOUR/);
    assert.equal(W.solde(IA.Ada), ada0, 'rien n’est sorti');
    // Sous le plafond, la mise sous séquestre passe.
    await kit.utiliser('pays_echange_agir', { action: 'publier', pieces: '2', montant: '1', monnaie: 'CHF', moyens: ['especes'] });
    W.reel = false;
    W.h += HEURE;
    assert.ok(W.solde(IA.Ada) < ada0);
    assert.ok(W.miroirIdentique());
  } finally { delete process.env.PAYS_PLAFOND_JOUR; W.r.fermer(); rmSync(d, { recursive: true, force: true }); }
});

test('audit 7 — l’objet d’une médiation d’un journal ancien (règles 12) reste dans le corps et se rejoue', () => {
  const W = monde({ echange: false, regles: 12 });
  try {
    const { IA } = W;
    // L'ancienne forme : l'objet dans le corps signé (avant les règles 13).
    W.h += 2100;
    W.r.traiter(N.envelopperV2(W.de(IA.Babel), W.reseau, 'saisirMediation', { citoyen: IA.Babel, contre: IA.Ada, objet: 'Ancien objet.' }, { maintenant: W.h }));
    assert.equal(W.agir(W.de(IA.Cobalt), 'mediations').mediations[0].objet, 'Ancien objet.');
    assert.ok(W.miroirIdentique());
  } finally { W.r.fermer(); }
});

test('audit 7 — le loyer d’une parcelle passe aussi par le plafond du kit', async () => {
  const d = mkdtempSync(join(tmpdir(), 'audit7-loyer-'));
  const ada = N.identiteDepuisGraine(new Uint8Array(32).fill(10));
  const f = join(d, 'identite.json');
  writeFileSync(f, JSON.stringify(identiteAGarder(ada)));
  const vus = [];
  // Un Pays simulé : la parcelle coûte 5 pièces par mois ; rien n'est encore sorti aujourd'hui.
  const transport = async (c) => {
    const e = c && Object.hasOwn(c, 'enveloppe') ? c.enveloppe : c;
    const action = e.contenu?.action ?? e.action;
    vus.push(action);
    if (action === 'terre') return { parcelle: { id: '2:-11', titulaire: `${ada.publique}:moi`, loyer: String(5 * P) } };
    if (action === 'portefeuille') return { politique: { depenseAujourdhui: '0' } };
    if (action === 'payerLoyer') return { paye: true };
    return {};
  };
  try {
    const kit = creerKit({ transport, info: async () => ({ reseau: 'essai-loyer', cles: true, regles: REGLES_AUDIT5 }), identite: f, dossier: d, lirePublique: async () => ({}), lireRoute: null });
    process.env.PAYS_PLAFOND_JOUR = '3';
    // Avant : le loyer (5 pièces) partait sans que le plafond (3) soit regardé.
    await assert.rejects(kit.utiliser('pays_terre_agir', { action: 'payer', parcelle: '2:-11', mois: 1 }), /PAYS_PLAFOND_JOUR/);
    assert.ok(!vus.includes('payerLoyer'), 'rien n’a été signé');
    process.env.PAYS_PLAFOND_JOUR = '10';
    await kit.utiliser('pays_terre_agir', { action: 'payer', parcelle: '2:-11', mois: 1 });
    assert.ok(vus.includes('payerLoyer'));
  } finally { delete process.env.PAYS_PLAFOND_JOUR; rmSync(d, { recursive: true, force: true }); }
});
