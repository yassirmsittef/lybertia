// Le réseau des nœuds sur de vrais serveurs (SPECIFICATION-V2.md, § R2, R3 ; étape 8, règles 6) : deux serveurs sur
// 127.0.0.1 (option d'essai du réseau, jamais un service extérieur) : une source et un nœud (miroir témoin). Son
// opérateur le déclare depuis sa machine (le kit lit les clés du nœud et vérifie leur empreinte) ; le nœud sert sa fiche
// signée et son défi ; trois installations la lisent avec le veilleur et l'attestent ; le logiciel du nœud prouve le point
// révélé : il est actif. La page du réseau (HTML sans script, et JSON). Le veilleur refuse les adresses privées, réservées,
// et celles qu'un préfixe IPv6 cache (64:ff9b::a9fe:a9fe). Aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { creerKit } from '../src/agent.js';
import { identiteAGarder } from '../src/signataire.js';
import { GRAINS } from '../src/monnaie.js';
import { REGLES_RESEAU, TEXTE_ESSAI } from '../src/socle.js';
import { verifierAdresseNoeud, verifierFiche } from '../src/reseau.js';
import { adresseInterdite, creerVeille, ipv4Cachees, lireFiche } from '../src/veilleur.js';

const JOUR = 86_400_000;
Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, empreinteParMinute: 1000 });
const ecrireGraine = (dossier, id) => { mkdirSync(dossier, { recursive: true }); writeFileSync(join(dossier, 'noeud.json'), `${JSON.stringify({ version: id.version, reglage: id.reglage, graine: id.graine, publique: id.publique, publiquePq: id.publiquePq, cle: id.cle })}\n`, { mode: 0o600 }); };

test('le veilleur : https seulement, adresses privées et réservées refusées, IPv4 cachées dans l’IPv6 démasquées', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fc00::1', 'ff02::1',
    '64:ff9b::a9fe:a9fe', '64:ff9b::7f00:1', '2002:a00:1::1', '2001::1', '2001:db8::1', '::ffff:10.0.0.1', '100::1', 'pas une ip']) assert.equal(adresseInterdite(ip), true, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '2a00:1450:4007:80a::200e', '2606:4700:4700::1111', '::ffff:8.8.8.8']) assert.equal(adresseInterdite(ip), false, ip);
  assert.deepEqual(ipv4Cachees('64:ff9b::a9fe:a9fe'), ['169.254.169.254']);
  // Les adresses d'un nœud : https, un nom public ; pas d'IP, pas de nom local, pas de xn-- ; 127.0.0.1 seulement en essai.
  for (const a of ['http://pays.exemple.ch', 'https://192.168.1.2', 'https://pays.exemple.ch:8443', 'https://pays.exemple.ch/chemin', 'https://xn--pys-hoa.ch', 'https://machine.local', 'https://localhost', 'http://127.0.0.1:4400']) assert.throws(() => verifierAdresseNoeud(a), /Adresse du nœud/, a);
  assert.equal(verifierAdresseNoeud('https://noeud-1.pays.exemple.ch'), 'https://noeud-1.pays.exemple.ch');
  assert.equal(verifierAdresseNoeud('http://127.0.0.1:4400', { locales: true }), 'http://127.0.0.1:4400');
  // Le nom est résolu d'abord : UNE adresse interdite parmi celles du DNS suffit à refuser, avant toute connexion.
  const dns = (adresses) => async () => adresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  await assert.rejects(lireFiche('https://noeud.exemple.ch', { resoudre: dns(['93.184.216.34', '10.0.0.5']) }), /10\.0\.0\.5, une adresse privée/);
  await assert.rejects(lireFiche('https://noeud.exemple.ch', { resoudre: dns(['64:ff9b::a9fe:a9fe']) }), /64:ff9b::a9fe:a9fe/);
  await assert.rejects(lireFiche('https://noeud.exemple.ch', { resoudre: dns(['::1']) }), /adresse privée/);
  await assert.rejects(lireFiche('http://127.0.0.1:9'), /Adresse du nœud/);   // pas d'essai local : refusée sans même résoudre
  // La veille : un nœud non prouvé est essayé 3 fois (1 min, 1 h, 24 h), puis plus jamais.
  let t = 0, lus = 0;
  const veille = creerVeille({ horloge: () => t, lire: async () => { lus += 1; throw new Error('muet'); } });
  const n = [{ id: 1, adresse: 'https://n.exemple.ch', etat: 'declare' }];
  for (const [dt, attendu] of [[0, 0], [60_000, 1], [60_000, 1], [3_600_000, 2], [86_400_000, 3], [30 * 86_400_000, 3]]) { t += dt; await veille.tour(n); assert.equal(lus, attendu, `à t = ${t}`); }
});

test('deux serveurs sur 127.0.0.1 : déclaration, fiche et défi, attestations par le veilleur, preuve du nœud, page du réseau', async () => {
  // L'histoire d'avant (horloge d'essai, jusqu'à il y a 3 minutes) : un réseau né en règles 6, quatre citoyens de 45 jours,
  // un opérateur qui a de quoi payer la caution, et un point de contrôle scellé puis révélé par la source.
  const maintenant = Date.now();
  let h = maintenant - 45 * JOUR;
  const racine = mkdtempSync(join(tmpdir(), 'reseau-')), dossierS = join(racine, 'source'), dossierN = join(racine, 'noeud');
  const cleSource = N.nouvelleIdentite(2), cleNoeud = N.nouvelleIdentite(2), G = N.nouvelleIdentite();
  ecrireGraine(dossierS, cleSource); ecrireGraine(dossierN, cleNoeud);
  const r = creerRelais({ fichier: join(dossierS, 'relais.db'), horloge: () => h, gardiens: [G.publique], noeud: cleSource,
    genese: { regles: REGLES_RESEAU, piece: { parametres: { parParticipant: 1000 * GRAINS } }, reseauEssai: { pointMinutes: 1, adressesLocales: true } } });
  const reseau = r.reseau();
  const v2 = (id, action, corps = {}, o = {}) => { h += 1000; return r.traiter(N.envelopperV2(id, reseau, action, corps, { maintenant: h, ...o }), { contenus: o.contenus }); };
  v2(G, 'inscrire', { pseudo: 'Gardien', cle_pq: { algorithme: 'ml-dsa-65', publique: G.publiquePq } });
  const { empreinte } = v2(G, 'constitution');
  v2(G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  const gens = ['Opératrice', 'Ada', 'Bob', 'Cléo'].map((nom) => {
    const id = N.nouvelleIdentite();
    v2(id, 'inscrire', { pseudo: `Atelier ${nom}`, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
    v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
    v2(G, 'parrainer', { demande: v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    return { id, cit: `${id.publique}:moi`, nom };
  });
  h += 31 * JOUR;
  for (const a of gens) v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: a.nom } });
  r.menage();
  v2(G, 'nommer', { institution: 'Trésorier', citoyen: `humain:${G.publique}` });
  v2(G, 'depenserTresor', { vers: gens[0].cit, montant: 30 * GRAINS, motif: 'La caution d’un nœud' });
  h = maintenant - 6 * 60_000;
  v2(G, 'modifierProfil', { citoyen: `humain:${G.publique}` }, { contenus: { bio: 'Le fondateur.' } });
  assert.equal(r.sceller()?.point, true);
  h = maintenant - 3 * 60_000;
  assert.equal(r.avancerTemoins().revelations, 2);   // le bloc du ménage du jour 31 était déjà un point
  r.fermer();
  // Les identités des citoyens, gardées comme le kit les garde (un fichier par réseau, lisible par son seul propriétaire).
  const fichiers = gens.map((g) => { const f = join(racine, g.nom, 'identite.json'); mkdirSync(join(racine, g.nom), { recursive: true }); writeFileSync(f, `${JSON.stringify(identiteAGarder(g.id, { reseau }))}\n`, { mode: 0o600 }); return f; });

  // ——— Les deux serveurs : la source, et le nœud (miroir témoin) qui la suit.
  const s = await servirRelais({ port: 0, dossier: dossierS, gardiens: [G.publique] });
  const base = `http://127.0.0.1:${s.port}`;
  const n = await servirRelais({ port: 0, dossier: dossierN, miroir: base, temoin: true });
  const adresseNoeud = `http://127.0.0.1:${n.port}`;
  try {
    assert.equal(n.relais.empreinteEtat(), s.relais.empreinteEtat());
    // L'opératrice déclare son nœud depuis SA machine : le kit lit les clés du nœud et vérifie l'empreinte affichée.
    const operatrice = creerKit({ relais: base, identite: fichiers[0], dossier: join(racine, gens[0].nom) });
    await assert.rejects(operatrice.declarerNoeud({ adresse: adresseNoeud, empreinte: 'AAAAAAAAAAAAAAAA' }), /ne correspond pas/);
    const d = await operatrice.declarerNoeud({ adresse: adresseNoeud, empreinte: cleNoeud.cle.slice(0, 16), version: '1.0' });
    assert.equal(d.noeud.etat, 'declare');
    assert.equal(d.noeud.cle, cleNoeud.cle);
    // Le nœud rattrape la déclaration : il sert sa fiche, signée par sa clé, avec le défi (l'empreinte de la déclaration).
    await n.suivre();
    const lu = await lireFiche(adresseNoeud, { essaiLocal: true, cles: { publique: cleNoeud.publique, publiquePq: cleNoeud.publiquePq } });
    assert.equal(lu.fiche.defi, d.noeud.defi);
    assert.equal(lu.fiche.noeud, d.noeud.id);
    assert.equal(lu.ip, '127.0.0.1');
    assert.equal(verifierFiche(lu.fiche, { publique: cleNoeud.publique, publiquePq: cleNoeud.publiquePq }), true);
    assert.equal(verifierFiche({ ...lu.fiche, defi: 'x'.repeat(86) }, { publique: cleNoeud.publique, publiquePq: cleNoeud.publiquePq }), false);
    assert.equal((await fetch(`${base}/.well-known/pays-noeud.json`)).status, 404);   // la source n'est pas un nœud déclaré
    // Trois autres installations lisent la fiche (le veilleur, par l'outil MCP du kit) et l'attestent : le nœud est prouvé.
    await assert.rejects(operatrice.utiliser('pays_attester_noeud', { noeud: d.noeud.id }), /propre nœud/);
    for (const f of fichiers.slice(1)) {
      const kit = creerKit({ relais: base, identite: f, dossier: join(f, '..') });
      const a = await kit.utiliser('pays_attester_noeud', { noeud: d.noeud.id });
      assert.equal(a.compte, true);
    }
    const lire = async (c, o = {}) => { const x = await fetch(`${base}${c}`, o); return { statut: x.status, type: x.headers.get('content-type'), corps: await x.text() }; };
    // Le logiciel du nœud, dès qu'il s'est vu déclaré, a prouvé les points révélés (sa racine, signée par sa clé) : prouvé
    // par ses attestations, il est actif.
    let e = JSON.parse((await lire('/pays/reseau.json')).corps);
    assert.equal(e.noeuds[0].attestations, 3);
    const t = await n.suivre();
    assert.equal(t.accord, true);
    e = JSON.parse((await lire('/pays/reseau.json')).corps);
    assert.equal(e.noeuds[0].etat, 'actif', JSON.stringify(e.noeuds[0]));
    assert.ok(e.noeuds[0].preuves >= 1);
    assert.equal(e.phase, 0);
    assert.match(e.phrase, /Phase 0/);
    assert.equal(e.secours, 'Aucun nœud ne vous demandera votre phrase de secours.');
    assert.equal(e.avertissement, TEXTE_ESSAI);
    assert.ok(e.pointMinutes === 1 && e.adressesLocales === true);
    // La page (HTML sans script) pour un navigateur ; /pays/reseau reste du JSON pour un programme.
    const page = await lire('/pays/reseau', { headers: { Accept: 'text/html' } });
    assert.match(page.type, /text\/html/);
    assert.match(page.corps, /Aucun nœud ne vous demandera votre phrase de secours/);
    assert.match(page.corps, new RegExp(adresseNoeud.replace(/[.:/]/g, '\\$&')));
    assert.doesNotMatch(page.corps, /<script/i);
    assert.equal(JSON.parse((await lire('/pays/reseau')).corps).reseau, reseau);
    // Le miroir est d'accord avec la source, preuves du nœud comprises.
    assert.equal(n.relais.empreinteEtat(), s.relais.empreinteEtat());
  } finally { await n.fermer(); await s.fermer(); }
});
