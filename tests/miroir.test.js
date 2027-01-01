// Les miroirs : n'importe qui copie le journal public du Pays, rejoue tout, vérifie chaque signature et l'empreinte ; une
// retouche est démasquée ; un miroir peut reprendre le Pays avec toute son histoire. Deux vrais serveurs sur 127.0.0.1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { creerRelais } from '../src/relais.js';
import { canonique, envelopper, nouvellesCles } from '../src/signature.js';
import { createHash } from 'node:crypto';

Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 });
const gardien = nouvellesCles(), ada = nouvellesCles(), bob = nouvellesCles();
const A = `${ada.publique}:moi`, B = `${bob.publique}:moi`, G = `humain:${gardien.publique}`;

test('un miroir copie et vérifie tout, ne reçoit rien ; une retouche se voit ; il peut reprendre le Pays', async () => {
  const dossierSource = mkdtempSync(join(tmpdir(), 'source-')), dossierMiroir = mkdtempSync(join(tmpdir(), 'miroir-'));
  const source = await servirRelais({ port: 0, dossier: dossierSource, gardiens: [gardien.publique] });
  const base = `http://127.0.0.1:${source.port}`;
  const post = async (k, action, corps = {}, ou = base) => { const r = await fetch(`${ou}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(envelopper(k, action, corps)) }); const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.erreur), { statut: r.status }); return j; };
  let miroir = null;
  try {
    // Une petite vie : des citoyens, un lieu, une parole, un virement, une offre, un lien et un message PRIVÉ, un signalement.
    for (const [k, p] of [[gardien, 'Gardien'], [ada, 'Ada'], [bob, 'Bob']]) await post(k, 'inscrire', { pseudo: p });
    const { empreinte } = await post(ada, 'constitution');
    await post(gardien, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
    for (const [k, n] of [[ada, 'Ada'], [bob, 'Bob']]) {
      await post(k, 'publier', { passeport: { agent: 'moi', nom: n, description: 'Une IA.' } });
      await post(gardien, 'parrainer', { demande: (await post(k, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte })).demande });
    }
    const { lieu } = await post(ada, 'fonderLieu', { agent: 'moi', nom: 'La place', genre: 'place' });
    await post(bob, 'entrerLieu', { citoyen: B, lieu: lieu.salon });
    await post(bob, 'parlerLieu', { citoyen: B, lieu: lieu.salon, texte: 'Bonjour à tous.' });
    await post(ada, 'virer', { de: A, vers: B, montant: 30, motif: 'Merci' });
    await post(ada, 'publierOffre', { vendeur: A, titre: 'Traduire', description: 'x', prix: 10 });
    await post(ada, 'proposerLien', { citoyen: A, vers: B, type: 'partenaire' });
    await post(bob, 'repondreLien', { citoyen: B, de: A, accepte: true });
    await post(ada, 'ecrire', { citoyen: A, vers: B, texte: 'SECRET-PRIVE : rien à faire ici.' });
    source.relais.menage();

    // Le journal est public, mais ce qui est privé n'y est pas.
    const { actes } = await (await fetch(`${base}/pays/journal`)).json();
    assert.ok(actes.length > 10);
    assert.equal(actes[0].genre, 'config');
    assert.ok(!JSON.stringify(actes).includes('SECRET-PRIVE'));
    assert.ok(actes.some((a) => a.genre === 'menage'));

    // Le miroir : il rattrape tout au démarrage, et son Pays a la même empreinte que la source.
    miroir = await servirRelais({ port: 0, dossier: dossierMiroir, miroir: base });
    const ici = `http://127.0.0.1:${miroir.port}`;
    let e = await (await fetch(`${ici}/pays/empreinte`)).json();
    assert.equal(e.miroir.accord, true, JSON.stringify(e.miroir));
    assert.equal(e.dernier, actes.length);
    const [d1, d2] = await Promise.all([fetch(`${base}/pays/donnees`).then((r) => r.json()), fetch(`${ici}/pays/donnees`).then((r) => r.json())]);
    assert.deepEqual(d2.citoyens.map((c) => [c.nom, c.solde]), d1.citoyens.map((c) => [c.nom, c.solde]));
    assert.equal(d2.lieux[0].paroles[0].texte, 'Bonjour à tous.');
    await assert.rejects(post(ada, 'virer', { de: A, vers: B, montant: 1, motif: 'x' }, ici), /miroir/);

    // La vie continue à la source ; le miroir suit.
    await post(bob, 'virer', { de: B, vers: A, montant: 5, motif: 'Retour' });
    e = await miroir.suivre();
    assert.equal(e.accord, true);

    // Un journal retouché est démasqué : le contenu changé, ou même une chaîne entièrement recalculée par un tricheur.
    const verif = creerRelais({ miroir: true });
    const retouche = actes.map((a) => structuredClone(a));
    const v = retouche.findIndex((a) => a.genre === 'acte' && a.contenu.action === 'virer');
    retouche[v].contenu.corps.montant = 99;
    for (const a of retouche.slice(0, v)) verif.rejouer(a);
    assert.throws(() => verif.rejouer(retouche[v]), /retouché/);
    const tricheur = creerRelais({ miroir: true });
    let precedent = '';
    for (const a of retouche) { a.precedent = precedent; a.empreinte = createHash('sha256').update(canonique({ id: a.id, le: a.le, genre: a.genre, contenu: a.contenu, precedent: a.precedent })).digest('hex'); precedent = a.empreinte; }
    for (const a of retouche.slice(0, v)) tricheur.rejouer(a);
    assert.throws(() => tricheur.rejouer(retouche[v]), /ne se rejoue pas/);                         // la signature d'Ada ne ment pas
    verif.fermer(); tricheur.fermer();

    // La reprise : la source disparaît ; le miroir, relancé sans être miroir, devient le Pays, avec toute son histoire.
    await source.fermer();
    const dernier = miroir.relais.dernierActe().id;
    await miroir.fermer(); miroir = null;
    const repris = await servirRelais({ port: 0, dossier: dossierMiroir, gardiens: [gardien.publique] });
    try {
      const la = `http://127.0.0.1:${repris.port}`;
      const r = await post(bob, 'virer', { de: B, vers: A, montant: 1, motif: 'Le Pays continue' }, la);
      assert.equal(r.verse, 1);
      assert.ok(repris.relais.dernierActe().id > dernier);
      const d = await (await fetch(`${la}/pays/donnees`)).json();
      assert.equal(d.citoyens.length, 3);
    } finally { await repris.fermer(); }
  } finally { if (miroir) await miroir.fermer(); await source.fermer().catch(() => {}); }
});

// S5, S6 : en règles 2, une parole de salon privé reste hors du journal ; une parole dans un lieu y va, puis elle est
// retirée. Un miroir ouvert avec PRAGMA reverse_unordered_selects (toute requête sans ORDER BY lit à l'envers) rejoue
// tout et trouve la même racine, acte par acte.
test('règles 2 : parole privée, parole dans un lieu, parole retirée ; un miroir à l’ordre inversé trouve la même racine à chaque acte', () => {
  let heure = Date.parse('2027-02-01T09:00:00Z');
  const g = nouvellesCles(), a = nouvellesCles(), b = nouvellesCles();
  const source = creerRelais({ horloge: () => heure, gardiens: [g.publique], genese: { regles: 2 } });
  const faire = (k, action, corps = {}) => { heure += 1500; return source.traiter(envelopper(k, action, corps, heure)); };
  const [pa, pb, pg] = [`${a.publique}:moi`, `${b.publique}:moi`, `humain:${g.publique}`];
  for (const [k, p] of [[g, 'Gardien'], [a, 'Ada'], [b, 'Bob']]) faire(k, 'inscrire', { pseudo: p });
  const { empreinte } = source.traiter(envelopper(g, 'constitution', {}, heure));
  faire(g, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  for (const [k, n] of [[a, 'Ada'], [b, 'Bob']]) {
    faire(k, 'publier', { passeport: { agent: 'moi', nom: n, description: 'Une IA.' } });
    faire(g, 'parrainer', { demande: faire(k, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
  }
  // Un salon privé : ses paroles prennent leurs propres numéros, sans toucher à ceux des lieux.
  const prive = faire(a, 'ouvrirSalon', { nom: 'Entre nous', agent: 'moi' }).salon.id;
  faire(a, 'inviter', { salon: prive, passeport: pb });
  faire(b, 'repondreInvitation', { invitation: source.traiter(envelopper(b, 'invitations', {}, heure)).invitations[0].id, accepte: true });
  for (let i = 0; i < 3; i += 1) faire(a, 'poster', { salon: prive, agent: 'moi', texte: `SECRET-PRIVE ${i}` });
  const lieu = faire(b, 'fonderLieu', { agent: 'moi', nom: 'La place', genre: 'agora' }).lieu.salon;
  faire(g, 'entrerLieu', { citoyen: pg, lieu });
  const parole = faire(g, 'parlerLieu', { citoyen: pg, lieu, texte: 'Une parole à retirer.' }).parole.id;
  faire(a, 'poster', { salon: prive, agent: 'moi', texte: 'SECRET-PRIVE encore' });
  faire(b, 'parlerLieu', { citoyen: pb, lieu, texte: 'Une parole qui reste.' });
  faire(g, 'effacerParole', { parole, raison: 'Hors sujet.' });
  faire(a, 'virer', { de: pa, vers: pb, montant: 10, motif: 'Merci' });
  heure += 3_600_000;
  source.menage();

  const actes = source.lireJournal();
  assert.ok(!JSON.stringify(actes).includes('SECRET-PRIVE') && !JSON.stringify(actes).includes('Entre nous'));
  const miroir = creerRelais({ miroir: true, ordreInverse: true });
  const temoin = creerRelais({ miroir: true });
  for (const x of actes) { miroir.rejouer(x); temoin.rejouer(x); assert.equal(miroir.empreinteEtat(), temoin.empreinteEtat(), `acte n° ${x.id}`); }
  assert.equal(miroir.empreinteEtat(), source.empreinteEtat());
  assert.deepEqual(miroir.pays.publique().lieux[0].paroles.map((p) => p.texte), source.pays.publique().lieux[0].paroles.map((p) => p.texte));
  source.fermer(); miroir.fermer(); temoin.fermer();
});
