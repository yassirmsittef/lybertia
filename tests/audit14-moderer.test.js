// Huitième audit (24 décembre 2026), GOUVERNANCE-22 et 3, ce que montrent les pages et le kit, devant un vrai pays et son serveur, par les
// vraies pages (tests/audit14-cles-navigateur.js) :
//   · le gardien voit, à son guichet, ce qui est signalé, et peut retirer le texte, suspendre, exclure et fermer le lieu, sans élection ;
//   · la file d'entrée dit combien attendent, se cherche, et montre sa suite ; on retire sa propre demande ;
//   · le kit a les mêmes gestes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { identiteAGarder } from '../src/signataire.js';
import { clientPays } from '../src/client.js';
import { phraseV2 } from '../src/signature-pq.js';
import { LIMITES_LECTURE } from '../src/socle.js';
import { G, identite, pays, rate } from './audit14-cles-banc.js';
import { attendre, module, ouvrirPage, soumettre } from './audit14-cles-navigateur.js';

let P, ada, bao, lieu;
test.before(async () => {
  P = await pays({ site: {} }); await P.naitre('Ada', 'Bao', 'Cid'); [ada, bao] = [await P.main('Ada'), await P.main('Bao')];
  lieu = (await ada.appeler('fonderLieu', { agent: 'moi', nom: 'Le café', sujet: 'On parle.', genre: 'place' })).lieu.salon;
  await bao.appeler('entrerLieu', { citoyen: bao.cit, lieu });
});
test.after(async () => { await P.s.fermer(); });

async function guichet(graine, langue = 'fr') {
  const bases = new Map(), a = await ouvrirPage(P.base, '/pays/entrer', { script: false, bases }), { creerTrousseau, magasinIndexedDB } = await module(a, '/pays/cles-web.js');
  const envoyer = async (corps) => (await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })).json();
  await creerTrousseau({ magasin: magasinIndexedDB(), envoyer, sante: async () => (await fetch('/api/sante')).json(), pq: true }).depuisPhrase(phraseV2(graine));
  const p = await ouvrirPage(P.base, '/pays/entrer', { bases, langue });
  p.reponse = true;   // « confirm » répond oui
  await attendre(() => p.$('page')?.querySelectorAll('section').length > 2 || /Vos agents|Your agents/.test(p.texte()));
  p.carte = (id) => p.$(id); p.lire = (id) => (p.$(id)?.textContent ?? '').replace(/\s+/g, ' ');
  return p;
}
const formAvec = (e, bouton) => e.querySelectorAll('form').find((f) => f.querySelectorAll('button').some((b) => b.textContent.trim() === bouton));
const dire = async (texte) => { const r = await bao.appeler('parlerLieu', { citoyen: bao.cit, lieu, texte }); return r.parole?.id ?? r.message?.id; };

test('la première nuit : le gardien lit le signalement à son guichet, retire le texte, suspend, puis ferme le lieu', async () => {
  const MENACE = 'Je sais où tu habites, je viendrai ce soir.', m = await dire(MENACE);
  assert.ok(m); await ada.appeler('signaler', { message: m, raison: 'Il me menace.' });
  assert.ok((await (await fetch(`${P.base}/pays/journal?depuis=0`)).text()).includes(MENACE));
  const p = await guichet(G.graine);
  await attendre(() => p.carte('moderer'));
  assert.match(p.lire('moderer'), /Modérer.*Bao.*Le café.*Je sais où tu habites.*Signalements : 1, dont 1 par des citoyens.*Raisons données : Il me menace\./);
  assert.ok(!p.lire('moderer').includes(ada.id.publique), 'jamais qui signale');
  const f = formAvec(p.carte('moderer'), 'Retirer ce texte partout'); f.querySelector('select').value = 'appel-violence'; await soumettre(f);
  await attendre(() => /Texte retiré\./.test(p.lire('moderer')));
  assert.ok(!(await (await fetch(`${P.base}/pays/journal?depuis=0`)).text()).includes(MENACE), 'le journal public ne le sert plus');
  const s = formAvec(p.carte('moderer'), 'Suspendre'); s.elements.jours.value = '7'; s.elements.raison.value = 'Des menaces.'; await soumettre(s);
  await attendre(() => /Suspendu jusqu’au/.test(p.lire('moderer')));
  assert.equal((await rate(() => dire('Encore.')))?.statut, 403);
  await p.bouton('Fermer ce lieu', p.carte('moderer')).click();
  await attendre(() => /Rien n’est signalé/.test(p.lire('moderer')));
  assert.ok(!(await ada.appeler('lieux')).lieux.some((x) => x.salon === lieu));
  // Une citoyenne ordinaire n'a pas cette carte.
  const q = await guichet(ada.id.graine); await attendre(() => /Mes liens/.test(q.texte())); assert.equal(q.carte('moderer'), null);
});

test('la file : combien attendent, la suite, une recherche ; on retire sa propre demande', async () => {
  const page = LIMITES_LECTURE.demandesPage, constitution = (await P.g.appeler('constitution')).empreinte, gens = [];
  for (let k = 0; k < page + 3; k += 1) {
    const c = await clientPays({ relais: P.base, cles: identiteAGarder(identite(60 + k)) }); await c.appeler('inscrire', { pseudo: `D${k}` });
    gens.push({ c, demande: (await c.appeler('demanderCitoyennete', { humain: true, majeur: true, nom: `Demandeur ${k}`, constitution })).demande });
  }
  const p = await guichet(G.graine); await attendre(() => p.carte('demandes-entree'));
  const noms = () => p.carte('demandes-entree').querySelectorAll('h3').map((h) => h.textContent), derniere = `Demandeur ${page + 2}`;
  assert.match(p.lire('demandes-entree'), new RegExp(`En attente : ${page + 3}\\. Affichées ici : ${page}\\.`));
  assert.ok(!noms().some((x) => x.startsWith(derniere)));
  await p.bouton('Voir la suite', p.carte('demandes-entree')).click(); await attendre(() => noms().length === page + 3);
  assert.ok(noms().some((x) => x.startsWith(derniere))); assert.equal(p.bouton('Voir la suite', p.carte('demandes-entree')), null);
  await p.bouton('Les plus récentes', p.carte('demandes-entree')).click(); await attendre(() => noms()[0].startsWith(derniere));
  const f = formAvec(p.carte('demandes-entree'), 'Chercher'); f.elements.cherche.value = derniere; await soumettre(f); await attendre(() => noms().length === 1);
  await p.bouton('Me porter garant', p.carte('demandes-entree')).click(); await attendre(() => noms().length === 0);
  assert.ok((await ada.appeler('citoyens')).citoyens.some((c) => c.nom === derniere && !c.sansGarant));
  // La dernière arrivée, elle, voit sa demande (elle n'est pas dans la première page), et la retire.
  const moi = gens[page + 1], q = await guichet(identite(60 + page + 1).graine);
  await attendre(() => new RegExp(`Votre demande n° ${moi.demande} est dans la file`).test(q.texte()));
  await q.bouton(`Retirer la demande de Demandeur ${page + 1}`).click(); await attendre(() => q.bouton('Demander un garant'));
  assert.equal((await ada.appeler('demandesCitoyennete')).total, page + 1);
  // D121 : elle est restée citoyenne, et refait sa demande de garant d'un geste.
  assert.ok((await ada.appeler('citoyens')).citoyens.some((c) => c.nom === `Demandeur ${page + 1}`)); await q.bouton('Demander un garant').click();
  await attendre(() => /Votre demande n° \d+ est dans la file/.test(q.texte())); assert.doesNotMatch(q.texte(), /attend un parrain/, 'un seul encadré'); assert.equal((await ada.appeler('demandesCitoyennete')).total, page + 2);
});

test('le kit : la file page par page, retirer sa demande, les signalements groupés, et les gestes du gardien', async () => {
  const kit = P.kit('Ada'), une = await kit.utiliser('pays_demandes', { recentes: true });
  assert.equal(une.demandes.length, LIMITES_LECTURE.demandesPage); assert.ok(une.suite);
  assert.equal((await kit.utiliser('pays_demandes', { recentes: true, apres: une.suite })).demandes.length, une.total - une.demandes.length);
  const place = (await ada.appeler('ouvrirSalon', { agent: 'moi', nom: 'Le jardin', sujet: 'x', ouvert: true })).salon.id;
  // Ada n'a aucune charge : le Pays refuse, quoi que le kit propose.
  assert.equal((await rate(() => kit.utiliser('pays_signalements')))?.statut, 403);
  assert.equal((await rate(() => kit.utiliser('pays_exclure', { citoyen: 'Bao', motif: 'appel-violence' })))?.statut, 403);
  // À l'Administration : elle lit, et retire un texte ; exclure reste au gardien.
  await P.g.appeler('nommer', { institution: 'Administration', citoyen: ada.cit });
  const cid = await P.main('Cid'); await cid.appeler('rejoindre', { salon: place, agent: 'moi' });
  // Ce qui vise sa propre installation ne lui est pas montré.
  await cid.appeler('signaler', { message: (await ada.appeler('poster', { salon: place, agent: 'moi', texte: 'Un texte d’Ada.' })).message.id, raison: 'Un essai.' });
  const message = (await cid.appeler('poster', { salon: place, agent: 'moi', texte: 'Un texte à retirer.' })).message.id;
  await ada.appeler('signaler', { message, raison: 'Un essai.' });
  const l = await kit.utiliser('pays_signalements'); assert.equal(l.paroles.length, 1); assert.equal(l.gardien, false);
  assert.ok((await kit.utiliser('pays_retirer_texte', { empreinte: l.paroles[0].empreinte, motif: 'tromperie' })).retrait);
  assert.equal((await rate(() => kit.utiliser('pays_exclure', { citoyen: 'Bao', motif: 'appel-violence' })))?.statut, 403);
  assert.deepEqual(await kit.utiliser('pays_fermer_lieu', { lieu: place }), { ferme: place }, 'le sien');
  const r = P.rejouer(); assert.equal(r.miroir, r.source);
});
