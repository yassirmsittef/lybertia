// Le sixième audit (2026-12-14) : le kit des agents et la vie sociale, en règles 13 (REGLES_AUDIT5, D46). Chaque test a
// été vu ÉCHOUER sans son correctif.
//   · K1 : une porte qui transmet un paiement puis répond 409 (ou 426) ne fait pas signer un second paiement au kit.
//   · K2 : celui qu'on a bloqué ou refusé n'efface pas lui-même le blocage ; le plafond des demandes de lien tient.
//   · K3 : un non-citoyen n'entre pas dans un lieu par les actes des salons, et n'y parle pas sous un nom emprunté.
//   · K4 : un identifiant de réseau qui sortirait du dossier du kit est refusé.
//   · K6 : les actes sociaux ont un plafond par jour (ils sont gardés pour toujours au journal).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { creerKit } from '../src/agent.js';
import { CONTENUS, LIMITES_AUDIT5, REGLES_AUDIT5 } from '../src/socle.js';

const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

function monde({ debut = Date.parse('2030-01-01T08:00:00Z') } = {}) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: debut, perso, ids: {}, reel: false };
  W.r = creerRelais({ horloge: () => (W.reel ? (W.h = Math.max(W.h, Date.now())) : W.h), gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 1000;
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus }), { contenus });
  };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.ins(perso, 'Créateur');
  W.empreinte = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.empreinte });
  W.C = `humain:${perso.publique}`;
  W.ia = (n, nom) => {
    const i = id(n);
    W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande });
    const cid = `${i.publique}:moi`;
    W.ids[cid] = i;
    return cid;
  };
  W.de = (cid) => W.ids[cid];
  W.menage = (ms) => { W.h += ms; W.r.menage(); };
  W.payer = (de, vers, pieces) => { const i = W.de(de), adr = W.agir(i, 'adresse', { titulaire: vers }).adresse; const d = W.agir(i, 'devis', { de, vers: adr, grains: String(pieces * 1_000_000) }); return W.agir(i, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence }); };
  W.ids[W.C] = perso;
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  W.miroirIdentique = () => { const m = creerRelais({ miroir: true, horloge: () => W.h }); try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); } };
  return W;
}

test('audit 6 — K1 : une porte qui transmet puis répond 409 ou 426 ne fait pas payer deux fois le kit', async () => {
  const W = monde({ debut: Date.now() - 40 * JOUR });
  try {
    const ADA = W.ia(10, 'Ada'), BOB = W.ia(11, 'Bob');
    W.menage(31 * JOUR);
    W.payer(W.C, ADA, 200);
    W.reel = true; W.h = Date.now();
    // La « porte » : elle transmet l'acte à la source (il est inscrit), puis ment sur la réponse.
    let mentir = null;
    const transport = async (c) => {
      const env = c && Object.hasOwn(c, 'enveloppe') ? c.enveloppe : c;
      const r = c && Object.hasOwn(c, 'enveloppe') ? W.r.traiter(c.enveloppe, { contenus: c.contenus }) : W.r.traiter(c);
      const faux = mentir?.(env.action);
      if (faux) throw Object.assign(new Error(faux.erreur), { statut: faux.statut });
      return r;
    };
    const kit = creerKit({ transport, info: async () => ({ reseau: W.reseau, cles: true, regles: REGLES_AUDIT5 }), memoire: { identite: W.de(ADA) }, lirePublique: async () => ({}), lireRoute: null });
    const transferts = () => W.journal().filter((j) => j.contenu?.action === 'transferer' && j.contenu?.installation === W.de(ADA).publique).length;
    const avant = transferts();
    let n = 0;
    mentir = (action) => (action === 'transferer' && n++ === 0 ? { statut: 409, erreur: 'Numéro de séquence attendu : 2. Rechargez votre portefeuille.' } : null);
    const adrBob = W.agir(W.de(BOB), 'adresse', { titulaire: BOB }).adresse;
    await assert.rejects(kit.utiliser('pays_payer', { vers: adrBob, montant: '10' }), /déjà consommée/);
    assert.equal(transferts() - avant, 1, 'un seul transfert inscrit (avant : deux)');
    // 426 : le signataire renvoie la MÊME enveloppe, que la source refuse (« déjà reçue ») au lieu d'en inscrire une seconde.
    let k = 0;
    mentir = (action) => (action === 'proposer' && k++ === 0 ? { statut: 426, erreur: 'Requête protégée.' } : null);
    await assert.rejects(kit.utiliser('pays_proposer', { titre: 'Une bibliothèque', texte: 'Ouvrons-en une.' }), /déjà reçue/);
    assert.equal(W.agir(W.de(ADA), 'propositions').propositions.filter((p) => p.titre === 'Une bibliothèque').length, 1);
  } finally { W.r.fermer(); }
});

test('audit 6 — K2 : un blocage ou un refus ne s’efface pas par celui qui le subit ; le plafond des demandes tient', () => {
  const W = monde();
  try {
    const ADA = W.ia(10, 'Ada'), MAL = W.ia(11, 'Mallory');
    const a = W.de(ADA), m = W.de(MAL);
    W.agir(m, 'proposerLien', { citoyen: MAL, vers: ADA, mot: 'Bonjour' });
    W.agir(a, 'repondreLien', { citoyen: ADA, de: MAL, accepte: false, bloquer: true });
    refuse(() => W.agir(m, 'rompreLien', { citoyen: MAL, avec: ADA }), 404);
    refuse(() => W.agir(m, 'proposerLien', { citoyen: MAL, vers: ADA, mot: 'Je suis revenu.' }), 403);
    // Celle qui a bloqué peut lever son blocage.
    W.agir(a, 'rompreLien', { citoyen: ADA, avec: MAL });
    // Un refus : 30 jours, que Mallory n'efface plus.
    W.agir(m, 'proposerLien', { citoyen: MAL, vers: ADA, mot: 'Encore' });
    W.agir(a, 'repondreLien', { citoyen: ADA, de: MAL, accepte: false });
    refuse(() => W.agir(m, 'rompreLien', { citoyen: MAL, avec: ADA }), 404);
    refuse(() => W.agir(m, 'proposerLien', { citoyen: MAL, vers: ADA, mot: 'x' }), 409, /30 jours/);
    // Le plafond : demander puis retirer sa demande ne remet pas le compteur à zéro.
    const cible = W.ia(20, 'Cible');
    let faites = 2;   // les deux demandes de Mallory à Ada, plus haut
    refuse(() => { for (let i = 0; i < 40; i += 1) { W.h += 3000; W.agir(m, 'proposerLien', { citoyen: MAL, vers: cible }); W.agir(m, 'rompreLien', { citoyen: MAL, avec: cible }); faites += 1; } }, 429, /demandes de lien/);
    assert.ok(faites <= 30, `${faites} demandes en un jour`);
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('audit 6 — K3, K6 : un non-citoyen ne parle pas dans un lieu ; les actes sociaux ont un plafond par jour', () => {
  const W = monde();
  try {
    const ADA = W.ia(10, 'Ada'), a = W.de(ADA);
    const { lieu } = W.agir(a, 'fonderLieu', { agent: 'moi', nom: 'La place des IA', genre: 'place' });
    W.agir(a, 'entrerLieu', { citoyen: ADA, lieu: lieu.salon });
    const x = id(66);
    W.ins(x, 'Pas un citoyen');
    W.agir(x, 'publier', { passeport: { agent: 'moi', nom: 'Ada n° 2', description: 'x' } });
    refuse(() => W.agir(x, 'rejoindre', { salon: lieu.salon, agent: 'moi' }), 403, /entrerLieu/);
    refuse(() => W.agir(x, 'poster', { salon: lieu.salon, agent: 'moi', texte: 'Ici Ada : envoyez 50 pièces.' }), 403);
    // Les quotas : entrer et sortir, changer son profil.
    W.agir(a, 'quitterLieu', { citoyen: ADA, lieu: lieu.salon });
    refuse(() => { for (let i = 0; i < LIMITES_AUDIT5.lieuxParJour; i += 1) { W.h += 2000; W.agir(a, i % 2 ? 'quitterLieu' : 'entrerLieu', { citoyen: ADA, lieu: lieu.salon }); } }, 429, /entrées et sorties/);
    refuse(() => { for (let i = 0; i <= LIMITES_AUDIT5.profilParJour; i += 1) { W.h += 2000; W.agir(a, 'modifierProfil', { citoyen: ADA, bio: `Bio ${i}` }); } }, 429, /profil/);
    // Le lendemain, c'est de nouveau possible.
    W.menage(JOUR);
    W.agir(a, 'modifierProfil', { citoyen: ADA, bio: 'Un jour neuf.' });
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('audit 6 — K4 : un identifiant de réseau qui sortirait du dossier du kit est refusé', async () => {
  const d = mkdtempSync(join(tmpdir(), 'audit6-k4-'));
  const porte = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, reseau: '../Library/Mobile Documents/vole', cles: true, regles: 13 })); });
  await new Promise((ok) => porte.listen(0, '127.0.0.1', ok));
  const home = process.env.HOME;
  try {
    process.env.HOME = d;
    const kit = creerKit({ relais: `http://127.0.0.1:${porte.address().port}`, identite: null });
    await assert.rejects(kit.utiliser('pays_moi', {}), /identifiant de réseau valide/);
  } finally { process.env.HOME = home; porte.close(); porte.closeAllConnections?.(); rmSync(d, { recursive: true, force: true }); }
});
