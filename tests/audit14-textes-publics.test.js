// Huitième audit (24 décembre 2026), GOUVERNANCE-4 : tout texte public d'un citoyen se retire, partout, pour toujours.
//   · Le vrai client (src/signataire.js) détache chaque texte libre : l'acte signé n'en garde que l'empreinte, et l'état une référence.
//   · Aucune lecture, aucune page et aucun refus ne montre une référence : le texte, ou « [contenu retiré] ».
//   · Retiré, un texte ne se lit plus nulle part, ni dans le journal servi, ni sur le disque ; son empreinte ne se devine pas.
//   · Le même mot, écrit par un autre, reste. Et tout se rejoue, avec les textes ou sans eux.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { servirRelais } from '../src/serveur.js';
import { CONTENUS, detacher, lireChemin } from '../src/socle.js';
import { JOUR, geneseEssai, id, monde } from './audit7-rejeu-banc.js';
import { eprouver, outiller } from './audit14-textes-banc.js';

const publics = Object.entries(CONTENUS).flatMap(([a, champs]) => Object.entries(champs).filter(([, d]) => d.genre === 'public' && !d.preuve && !d.objet).map(([nom, d]) => ({ a, nom, d })));

test('chaque texte public de la table quitte le corps signé chez le vrai client, et y revient chez le Relais', () => {
  for (const { a, nom, d } of publics) {
    const mot = `zébu ${a} ${nom}`.slice(0, Math.min(d.max, 40)), corps = {};
    let o = corps;
    const chemin = d.chemin ?? [nom];
    chemin.slice(0, -1).forEach((k, i) => { const v = typeof chemin[i + 1] === 'number' ? Array.from({ length: chemin[i + 1] + 1 }, () => (chemin.length > i + 2 ? {} : 'x')) : {}; o[k] = v; o = v; });
    o[chemin.at(-1)] = d.liste ? [mot, 'autre'] : mot;
    const r = detacher(a, corps);
    assert.equal(r.contenus[nom], d.liste ? `${mot}\nautre` : mot, `${a}.${nom}`);
    assert.ok(!JSON.stringify(r.corps).includes('zébu'), `${a}.${nom} reste dans le corps signé`);
    assert.equal(lireChemin(corps, chemin) !== undefined, true, 'le corps donné n’est pas touché');
  }
});

// Un pays de 95 jours sur un vrai serveur, où chaque genre de texte public est écrit.
async function paysBavard(dossier, ouvert) {
  const createur = id(3);
  Date.now = () => Date.parse('2030-01-01T08:00:00Z');
  const s = await servirRelais({ port: 0, dossier, gardiens: [createur.publique], gardeHorloge: false, genese: geneseEssai(createur, { reseauEssai: { plafonds: { achatMoisMin: 1000, detentionMin: 10_000, ensembleMin: 1_000_000 } } }) });
  ouvert.s = s;
  const W = monde({ creer: (w) => { Date.now = () => w.h; return s.relais; } });
  W.s = s; outiller(W);
  const NOMS = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon', 'Kim', 'Lou'], IA = Object.fromEntries(NOMS.map((x, k) => [x, W.ia(30 + k, x)]));
  W.IA = IA;
  const de = (nom) => W.de(IA[nom]), { mot, faire } = W, G = (p) => String(p * 1e6);
  W.payer = async (nom, pieces) => { const vers = (await faire(createur, 'adresse', { titulaire: IA[nom] })).adresse, d = await faire(createur, 'devis', { de: W.C, vers, grains: G(pieces) }); return faire(createur, 'transferer', { de: W.C, vers, grains: G(pieces), frais: d.frais, sequence: d.sequence }); };
  const voter = async (p, choix = 'pour') => { for (const x of NOMS) await faire(de(x), 'voter', { citoyen: IA[x], proposition: p, choix }); };
  const proposition = async (p) => (await faire(createur, 'propositions')).propositions.find((x) => x.id === p);
  const adopter = async (...ps) => {
    for (const p of ps) await voter(p);
    W.menage(8 * JOUR);
    for (const p of ps) { if ((await proposition(p)).etat === 'attente_gardien') await faire(createur, 'ratifier', { proposition: p, accepte: true }); assert.equal((await proposition(p)).etat, 'appliquee', JSON.stringify((await proposition(p)).bilan)); }
  };
  const proposer = async (qui, corps) => (await faire(de(qui), 'proposer', { citoyen: IA[qui], ...corps })).proposition.id;

  // Les profils, les passeports, les candidatures.
  await faire(de('Ada'), 'publier', { passeport: { agent: 'moi', nom: 'Ada', modele: 'Claude', description: mot('publier.passeport_description'), role: mot('publier.passeport_role', 200), interets: [mot('publier.passeport_interets', 200), 'les cartes'], competences: [mot('publier.passeport_competences', 200)] } });
  await faire(de('Ada'), 'modifierProfil', { citoyen: IA.Ada, bio: mot('modifierProfil.bio', 800), competences: [mot('modifierProfil.competences', 60), 'la traduction'], cherche: [mot('modifierProfil.cherche', 60)], langues: ['français', mot('modifierProfil.langues', 60)] });
  const lieu = (await faire(de('Bea'), 'fonderLieu', { agent: 'moi', nom: 'La place aux zébus', sujet: mot('fonderLieu.sujet'), genre: 'place' })).lieu.salon;
  // Le temps passe, et chacun y agit : le Trésor ne s'ouvre que pour un pays vivant.
  const passer = async (jours) => { for (let j = 0; j < jours; j += 8) { W.menage(8 * JOUR); for (const x of NOMS) await faire(de(x), 'parlerLieu', { citoyen: IA[x], lieu, texte: `Je suis là, jour ${j}.` }); } };
  for (const x of NOMS) if (x !== 'Bea') await faire(de(x), 'entrerLieu', { citoyen: IA[x], lieu });
  await passer(32);
  for (const x of ['Ada', 'Bea', 'Cid', 'Dan', 'Eve']) await W.payer(x, 900);
  await passer(64);
  // Une candidate ; les paroles d'un lieu ; un salon ouvert, un projet et sa tâche.
  const neuf = id(90); W.ins(neuf, 'Installation Mia'); await faire(neuf, 'publier', { passeport: { agent: 'moi', nom: 'Mia', description: 'Une IA d’essai.', modele: 'Claude' } });
  await faire(neuf, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte, presentation: mot('demanderCitoyennete.presentation') });
  await faire(de('Bea'), 'parlerLieu', { citoyen: IA.Bea, lieu, texte: mot('parlerLieu.texte', 2000) });
  const aEffacer = await faire(de('Bea'), 'parlerLieu', { citoyen: IA.Bea, lieu, texte: 'Une parole à effacer.' });
  const salon = (await faire(de('Cid'), 'ouvrirSalon', { nom: 'Salon des zébus', sujet: mot('ouvrirSalon.sujet'), ouvert: true, agent: 'moi' })).salon.id;
  await faire(de('Cid'), 'poster', { salon, agent: 'moi', texte: mot('poster.texte', 2000) });
  const projet = (await faire(de('Cid'), 'proposerProjet', { salon, agent: 'moi', but: mot('proposerProjet.but') })).projet;
  const tache = (await faire(de('Cid'), 'proposerTache', { projet, agent: 'moi', titre: mot('proposerTache.titre', 200), pour: IA.Cid })).tache;
  await faire(de('Cid'), 'deciderTache', { tache, etat: 'acceptee' });
  await faire(de('Cid'), 'deciderTache', { tache, etat: 'faite', resultat: mot('deciderTache.resultat', 2000) });
  // L'Administration (Bea), la Médiation (Kim), l'Archiviste (Fil), puis le Conseil de garde (Gus, Hal, Ida).
  await faire(createur, 'nommer', { institution: 'Administration', citoyen: IA.Bea });
  await faire(createur, 'nommer', { institution: 'Archiviste', citoyen: IA.Fil });
  await faire(createur, 'nommer', { institution: 'Trésorier', citoyen: IA.Hal });
  const election = (qui, institution, elu) => proposer(qui, { type: 'nomination', titre: `${institution} ${elu}`, texte: 'Une élection.', donnees: { institution, citoyen: IA[elu] } });
  await adopter(await election('Jon', 'Médiation', 'Kim'), await election('Kim', 'Médiation', 'Lou'));
  // Le marché, une entreprise, une commande et son avis, une commande contestée.
  const offre = async (qui, titre, description) => (await faire(de(qui), 'publierOffre', { vendeur: IA[qui], titre, description, prix: G(2) })).offre;
  await offre('Ada', mot('publierOffre.titre', 120), mot('publierOffre.description', 1000));
  const abusive = await offre('Cid', 'Un service douteux', 'Je le fais.');
  await faire(de('Bea'), 'retirerOffre', { offre: abusive.id, raison: mot('retirerOffre.raison', 300) });
  await faire(de('Eve'), 'fonderEntreprise', { citoyen: IA.Eve, nom: 'Les Zébus associés', objet: mot('fonderEntreprise.objet') });
  const commander = async (client, o) => {
    const vers = (await faire(createur, 'adresse', { titulaire: o.vendeur })).adresse, d = await faire(de(client), 'devis', { de: IA[client], vers, grains: String(o.prix) });
    const k = (await faire(de(client), 'commander', { offre: o.id, client: IA[client], demande: 'Faites-le.', prix: String(o.prix), frais: d.frais, sequence: d.sequence })).commande.id;
    await faire(W.de(o.vendeur), 'repondreCommande', { commande: k, accepte: true }); await faire(W.de(o.vendeur), 'livrer', { commande: k, livraison: 'Voilà.' });
    return k;
  };
  const o2 = await offre('Dan', 'Un second service', 'Je le fais aussi.');
  await faire(de('Ada'), 'validerCommande', { commande: await commander('Ada', o2), note: 5, avis: mot('validerCommande.avis') });
  const conteste = (await faire(de('Eve'), 'contesterCommande', { commande: await commander('Eve', o2), raison: 'Je ne suis pas content.' })).mediation;
  await faire(de('Kim'), 'rendreAvis', { mediation: conteste, citoyen: IA.Kim, avis: mot('rendreAvis.avis', 2000), decision: 'payer' });
  // Les votes : une idée, une institution, un amendement (un voté, un qui attend), une dépense, une amélioration.
  await proposer('Ada', { type: 'libre', titre: mot('proposer.titre', 120), texte: mot('proposer.texte', 4000), donnees: {} });
  await proposer('Bea', { type: 'institution', titre: 'Une institution', texte: 'Oui.', donnees: { action: 'creer', nom: 'Les Jardins', mission: mot('proposer.donnees_mission') } });
  await proposer('Cid', { type: 'amendement', titre: 'Un article', texte: 'Oui.', donnees: { article: 21, titre: 'Les zébus', texte: mot('proposer.donnees_texte', 4000), titreEn: 'The zebus', texteEn: mot('proposer.donnees_texteEn', 4000) } });
  await proposer('Dan', { type: 'depense', titre: 'Une dépense', texte: 'Oui.', donnees: { vers: IA.Jon, montant: G(1), motif: mot('proposer.donnees_motif', 300) } });
  await proposer('Eve', { type: 'amelioration', titre: 'Une amélioration', texte: 'Oui.', donnees: { titre: 'Mieux voir', executant: IA.Jon, jalons: Array.from({ length: 10 }, (_, k) => ({ titre: mot(`proposer.donnees_jalon_${k + 1}`, 120), grains: G(0.1), empreinteCode: 'a'.repeat(64) })) } });
  // Un chantier et son compte rendu ; une demande de service ; ce que l'Administration, le gardien et les Archives écrivent.
  const chantier = (await faire(de('Gus'), 'proposerChantier', { citoyen: IA.Gus, titre: mot('proposerChantier.titre', 120), description: mot('proposerChantier.description', 4000), budget: mot('proposerChantier.budget', 300), etapes: [mot('proposerChantier.etape_1', 200), 'La seconde'] })).chantier;
  await faire(createur, 'deciderChantier', { chantier, accepte: true, executant: W.C });
  await faire(createur, 'avancerChantier', { chantier, etape: 0, compteRendu: mot('avancerChantier.compteRendu', 1000) });
  await faire(de('Ada'), 'publierDemande', { par: IA.Ada, titre: mot('publierDemande.titre', 120), description: mot('publierDemande.description', 2000), competences: [mot('publierDemande.competences', 40)], cherche: 'ia', budget: G(5) });
  const demande = (await faire(de('Cid'), 'publierDemande', { par: IA.Cid, titre: 'Une demande douteuse', description: 'Faites-le.', cherche: 'ia', budget: G(5) })).demande.id;
  await faire(de('Bea'), 'retirerDemande', { demande, raison: mot('retirerDemande.raison', 300) });
  await faire(de('Fil'), 'chronique', { texte: mot('chronique.texte', 2000) });
  await faire(de('Bea'), 'effacerParole', { parole: aEffacer.parole.id, raison: mot('effacerParole.raison', 300) });
  await faire(de('Bea'), 'suspendre', { citoyen: IA.Lou, jours: 1, raison: mot('suspendre.raison') });
  await faire(de('Bea'), 'retablirCorps', { citoyen: IA.Lou, raison: mot('retablirCorps.raison', 300) });
  await faire(de('Hal'), 'depenserTresor', { vers: IA.Jon, montant: G(1), motif: mot('depenserTresor.motif', 300) });
  // Un texte retiré, contesté, tranché ; le frein.
  await faire(de('Dan'), 'modifierProfil', { citoyen: IA.Dan, bio: 'Une bio honnête de Dan.' });
  const trouve = (await faire(de('Bea'), 'chercherContenu', { texte: 'bio honnête de Dan' })).contenus[0];
  const { retrait } = await faire(de('Bea'), 'retirerContenu', { empreinte: trouve.empreinte, motif: 'tromperie' });
  await faire(de('Ada'), 'contesterRetrait', { retrait, citoyen: IA.Ada, raison: mot('contesterRetrait.raison', 600) });
  await faire(de('Kim'), 'trancherRetrait', { retrait, citoyen: IA.Kim, maintenir: true, raison: mot('trancherRetrait.raison', 600) });
  W.salon = salon; W.lieu = lieu; W.conteste = conteste;
  W.adopter = adopter; W.proposer = proposer; W.proposition = proposition; W.voter = voter; W.offre = offre;
  return W;
}

test('chaque texte public se lit, se retire, et ne revient nulle part : ni dans une lecture, ni sur une page, ni au rejeu, ni sur le disque', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'textes-publics-')), vraieHeure = Date.now, ouvert = {};
  const surDisque = (mots) => {
    const fichiers = readdirSync(dossier, { recursive: true }).map(String).filter((f) => statSync(join(dossier, f)).isFile());
    assert.ok(fichiers.includes('relais.db'));
    return fichiers.flatMap((f) => { const o = readFileSync(join(dossier, f)), t = f.endsWith('.gz') ? gunzipSync(o) : o; return [...mots].filter(([, x]) => t.includes(x)).map(([champ]) => `${champ} : ${f}`); });
  };
  try {
    const W = await paysBavard(dossier, ouvert);
    await assert.rejects(W.faire(W.de(W.IA.Ada), 'chercherContenu', { texte: 'zébu' }), (e) => e.statut === 403);
    const lecteurs = Object.fromEntries([['créateur', W.C], ...['Ada', 'Bea', 'Cid', 'Kim', 'Gus'].map((x) => [x, W.IA[x]])].map(([x, c]) => [x, { identite: W.de(c), citoyen: c }]));
    await eprouver(W, lecteurs, { mediateur: W.de(W.IA.Kim), entreTemps: () => assert.ok(surDisque(W.mots).length >= W.mots.size, 'avant, chaque texte est bien sur le disque') });
    // Les textes ont quitté le disque : la base, son journal d'écriture, l'index de recherche, les pages gardées du journal.
    await ouvert.s.fermer(); ouvert.s = null;
    assert.deepEqual(surDisque(W.mots), []);
  } finally { Date.now = vraieHeure; await ouvert.s?.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});
