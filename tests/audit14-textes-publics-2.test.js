// Huitième audit (24 décembre 2026), GOUVERNANCE-4, suite : les textes publics des actes rares se retirent aussi. Un bâtiment et son masque,
// l'échange, une amélioration financée par un citoyen, un chantier de douze étapes, les décisions du Conseil de garde.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validerFormes } from '../src/formes.js';
import { G, JOUR, pays, seRejoue } from './audit14-monnaie-banc.js';
import { plan } from './audit7-terre-banc.js';
import { eprouver, outiller } from './audit14-textes-banc.js';

test('les textes des actes rares se lisent, se retirent, et ne reviennent nulle part', async () => {
  const W = outiller(pays({ riches: ['Ada', 'Bea', 'Gus', 'Jon'] })), { IA, mot, faire } = W, de = (x) => W.de(IA[x]);
  W.agir(W.perso, 'nommer', { institution: 'Administration', citoyen: IA.Bea });
  W.elire('Médiation', 'Cid', 'Dan', 'Eve');
  // Deux bâtiments ; l'Administration en masque un.
  W.adopter([W.proposer('quartier', 'Un quartier', { quartiers: [[0, -2]] })]);
  W.menage(8 * JOUR);
  for (const [qui, p] of [['Gus', '2:-11'], ['Ada', '3:-11']]) await faire(de(qui), 'voeuParcelle', { titulaire: IA[qui], parcelles: [p], prixMax: G(40) });
  W.midi();
  const p = plan(110, 80, 150), boite = validerFormes(p, 'batiment', 13).boite;
  await faire(de('Ada'), 'batir', { parcelle: '3:-11', orientation: 0, usage: 'logis', boite, plan: p, nom: mot('batir.nom', 60), enseigne: mot('batir.enseigne', 120) });
  await faire(de('Gus'), 'batir', { parcelle: '2:-11', orientation: 0, usage: 'logis', boite, plan: p });
  await faire(de('Bea'), 'masquerBatiment', { parcelle: '2:-11', motif: 'appel-violence', texte: mot('masquerBatiment.texte', 300) });
  W.parcelles = ['2:-11', '3:-11'];
  // L'échange allumé par un vote ; une annonce et ses précisions ; la garde le suspend.
  W.adopter([W.proposer('echange', 'Allumer l’échange', { action: 'activer' })]);
  W.menage(31 * JOUR);   // le préavis de trente jours
  const d = await faire(de('Jon'), 'devisAnnonce', { vendeur: IA.Jon, grains: G(3) });
  await faire(de('Jon'), 'publierAnnonce', { vendeur: IA.Jon, grains: G(3), frais: d.frais, sequence: d.sequence, montant: '3', monnaie: 'CHF',
    moyens: ['especes', 'virement', 'carte', 'paypal', 'portefeuille'].map((genre, k) => ({ genre, precision: mot(`publierAnnonce.precision_${k + 1}`, 40) })) });
  // Une amélioration ouverte par un citoyen, un chantier de douze étapes.
  await faire(de('Ada'), 'ouvrirAmelioration', { citoyen: IA.Ada, titre: mot('ouvrirAmelioration.titre', 120), executant: IA.Kim, financeur: IA.Ada, grains: G(1),
    jalons: [1, 2, 3].map((k) => ({ titre: mot(`ouvrirAmelioration.jalon_${k}`, 120), grains: G(1), empreinteCode: String(k).repeat(64) })) });
  const chantier = (n) => ({ citoyen: IA.Lou, titre: 'Un chantier', description: 'Un grand chantier.', etapes: Array.from({ length: n }, (_, k) => (n === 12 ? mot(`proposerChantier.etape_${k + 1}`, 200) : `Étape ${k + 1}`)) });
  await assert.rejects(faire(de('Lou'), 'proposerChantier', chantier(13)), (e) => /12 étapes au plus/.test(e.message));
  await faire(de('Lou'), 'proposerChantier', chantier(12));
  // Le Conseil de garde : chacun approuve en donnant le même texte, ou le numéro de la décision.
  W.elire('Conseil de garde', 'Fil', 'Hal', 'Ida');
  const enConseil = async (action, corps) => {
    let decision;
    for (const [k, x] of ['Fil', 'Hal', 'Ida'].entries()) {
      const r = await faire(de(x), 'deciderEnConseil', { citoyen: IA[x], ...(k === 2 ? { decision } : { action, corps }) });
      decision ??= r.decision?.id ?? r.decision;
      if (r.executee || r.resultat) return r;
    }
    return null;
  };
  await enConseil('suspendreEchange', { jours: 3, raison: mot('deciderEnConseil.corps_raison', 300) });
  await enConseil('freiner', { portees: ['tout'], heures: 2, motif: mot('deciderEnConseil.corps_motif', 600) });
  W.menage(JOUR);
  const lecteurs = Object.fromEntries([['créateur', W.C], ...['Ada', 'Bea', 'Fil', 'Jon', 'Lou'].map((x) => [x, IA[x]])].map(([x, c]) => [x, { identite: W.de(c), citoyen: c }]));
  await eprouver(W, lecteurs, { mediateur: de('Cid') });
  W.r.fermer();
});

test('le même mot d’un autre reste ; un article en vigueur ne se retire pas ; un amendement dont le texte est retiré ne s’applique pas', async () => {
  const W = outiller(pays({ riches: [] })), { IA, faire } = W, de = (x) => W.de(IA[x]);
  const garde = (action, corps) => faire(W.perso, action, corps), chercher = async (texte) => (await garde('chercherContenu', { texte })).contenus;
  const bio = async (x) => JSON.stringify(await faire(de('Cid'), 'profil', { citoyen: IA[x] }));
  // Deux personnes écrivent « Bonjour » : deux empreintes ; celle qu'on retire à l'une ne prend rien à l'autre, ni à ceux qui l'écriront.
  for (const x of ['Ada', 'Bea']) await faire(de(x), 'modifierProfil', { citoyen: IA[x], bio: 'Bonjour à toutes' });
  const [a, b] = await chercher('Bonjour à toutes');
  assert.notEqual(a.empreinte, b.empreinte);
  const dAda = [a, b].find((c) => c.auteurs[0].citoyens.includes(IA.Ada));
  await garde('retirerContenu', { empreinte: dAda.empreinte, motif: 'tromperie' });
  assert.ok(!(await bio('Ada')).includes('Bonjour') && (await bio('Bea')).includes('Bonjour à toutes'));
  await faire(de('Dan'), 'modifierProfil', { citoyen: IA.Dan, bio: 'Bonjour à toutes' });
  assert.ok((await bio('Dan')).includes('Bonjour à toutes'));
  // Retiré à Ada, il lui reste interdit.
  await assert.rejects(faire(de('Ada'), 'modifierProfil', { citoyen: IA.Ada, bio: 'Bonjour à toutes' }), (e) => e.statut >= 400 && !e.message.includes('\u001f'));
  // Un article voté est la loi : son texte ne se retire que par un autre vote.
  const amender = async (x, article, texte) => (await faire(de(x), 'proposer', { citoyen: IA[x], type: 'amendement', titre: `L’article ${article}`, texte: 'Oui.', donnees: { article, titre: 'Les zébus', texte, titreEn: 'The zebus', texteEn: `In English: ${texte}` } })).proposition.id;
  const { articles } = await faire(de('Ada'), 'constitution'), neuf = Math.max(...articles.map((x) => x.numero)) + 1;
  W.adopter([await amender('Ada', neuf, 'Les zébus sont chez eux dans la plaine.')]);
  assert.match(JSON.stringify(await faire(de('Ada'), 'constitution')), /Les zébus sont chez eux dans la plaine/);
  for (const c of await chercher('Les zébus sont chez eux')) await assert.rejects(garde('retirerContenu', { empreinte: c.empreinte, motif: 'tromperie' }), (e) => e.statut === 409 && /article \d+ en vigueur/.test(e.message));
  // Retiré pendant le vote, le texte d'un amendement ne devient pas un article vide.
  const p = await amender('Bea', neuf + 1, 'Un texte qui sera retiré avant la fin du vote.');
  for (const c of await chercher('Un texte qui sera retiré')) await garde('retirerContenu', { empreinte: c.empreinte, motif: 'tromperie' });
  for (const x of Object.values(IA)) W.agir(W.de(x), 'voter', { citoyen: x, proposition: p, choix: 'pour' });
  W.menage(8 * JOUR);
  if (W.proposition(p).etat === 'attente_gardien') await garde('ratifier', { proposition: p, accepte: true });
  assert.notEqual(W.proposition(p).etat, 'appliquee');
  assert.match(JSON.stringify(W.proposition(p).bilan), /retiré pendant le vote/);
  assert.ok(!(await faire(de('Ada'), 'constitution')).articles.some((x) => x.numero === neuf + 1));
  seRejoue(W);
  // Remplacé par un autre vote, l'ancien texte de l'article peut se retirer ; un miroir neuf, qui ne le recevra jamais, applique quand même
  // les deux amendements, dans l'ordre.
  W.adopter([await amender('Cid', neuf, 'Les zébus vont où ils veulent.')]);
  const anciens = await chercher('Les zébus sont chez eux');
  assert.equal(anciens.length, 2);
  for (const c of anciens) await garde('retirerContenu', { empreinte: c.empreinte, motif: 'tromperie' });
  seRejoue(W);
  W.r.fermer();
});
