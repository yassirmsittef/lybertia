// Fabrique le journal de référence en règles 6 (tests/journaux/reference-v6.json), avec le code du commit b6666ad (src/
// archivé par « git archive b6666ad src package.json »). ⚠️ Lancé UNE fois, avant les règles 7 (la terre) et 8 (les
// améliorations financées) :
//    node tests/journaux/fabriquer-reference-v6.mjs <dossier de l'archive> tests/journaux/reference-v6.json
// Il ne se relance pas avec le code d'aujourd'hui : c'est l'ancien code qui fait foi. Il passe par les familles des règles
// 5 et 6 : un corps libre composé, porté par un autre, rétabli ; un nœud déclaré, cautionné, attesté par trois autres
// installations ; des points de contrôle (blocs de point, révélations de la source) ; des transferts, des blocs, des
// ménages, des lieux, des paroles.
const [, , racineSrc, sortie] = process.argv;
const N = await import(`${racineSrc}/src/signature-pq.js`);
const { creerRelais } = await import(`${racineSrc}/src/relais.js`);
const { GRAINS } = await import(`${racineSrc}/src/monnaie.js`);
const fs = await import('node:fs');
const JOUR = 86_400_000;
let h = Date.parse('2028-03-01T08:00:00Z');
const G = N.nouvelleIdentite(), noeud = N.nouvelleIdentite(2);
const r = creerRelais({ horloge: () => h, gardiens: [G.publique], noeud,
  genese: { regles: 6, piece: { parametres: { parParticipant: 1000 * GRAINS } }, reseauEssai: { pointMinutes: 1440, adressesLocales: true } } });
const reseau = r.reseau();
const v2 = (id, action, corps = {}, o = {}) => { h += 1000; return r.traiter(N.envelopperV2(id, reseau, action, corps, { maintenant: h, ...o }), { contenus: o.contenus }); };
const ins = (id, p) => v2(id, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
ins(G, 'Gardien');
const { empreinte } = v2(G, 'constitution');
v2(G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
const HG = `humain:${G.publique}`;
const gens = ['Ada', 'Bob', 'Cléo', 'Dan', 'Ève'].map((nom) => { const id = N.nouvelleIdentite(); ins(id, `Atelier ${nom}`); v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } }); v2(G, 'parrainer', { demande: v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande }); return { id, cit: `${id.publique}:moi`, nom }; });
h += 31 * JOUR;
for (const a of gens) v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: a.nom } });
r.menage();
v2(G, 'nommer', { institution: 'Trésorier', citoyen: HG });
v2(G, 'nommer', { institution: 'Administration', citoyen: gens[4].cit });
for (const a of gens) v2(G, 'depenserTresor', { vers: a.cit, montant: 40 * GRAINS, motif: `Pour ${a.nom}` });
const payer = (de, vers, grains) => { const adr = v2(de.id, 'adresse', { titulaire: vers.cit }).adresse; const d = v2(de.id, 'devis', { de: de.cit, vers: adr, grains }); return v2(de.id, 'transferer', { de: de.cit, vers: adr, grains, frais: d.frais, sequence: d.sequence }); };
payer(gens[0], gens[1], 3 * GRAINS);
r.sceller({ transactions: true });
// Les corps libres (règles 5) : un plan composé, porté par un autre par son empreinte, puis Bob rétabli par l'Administration.
const P = (forme, position, taille, os, autre = {}) => ({ forme, position, taille, rotation: [0, 0, 0], teinte: 'principale', matiere: 'hologramme', eclat: 100, os, ...autre });
const plan = { version: 1, demarche: 'glisse', pieces: [P('cristal', [0, 150, 0], [60, 140, 60], 'corps'), P('sphere', [0, 250, 0], [40, 40, 40], 'tete', { matiere: 'lumiere' })] };
h += 3 * 60_000;
const compose = v2(gens[0].id, 'composerCorps', { citoyen: gens[0].cit }, { contenus: { plan } });
h += 3 * 60_000;
v2(gens[1].id, 'composerCorps', { citoyen: gens[1].cit, empreinte: compose.empreinte });
v2(gens[4].id, 'retablirCorps', { citoyen: gens[1].cit, raison: 'Essai de rétablissement.', jours: 1 });
v2(gens[2].id, 'modifierCorps', { citoyen: gens[2].cit, forme: 'orbe', matiere: 'lumiere', couleur: '#ff7ad9' });
const { lieu } = v2(gens[2].id, 'fonderLieu', { agent: 'moi', nom: 'La place', genre: 'place' });
v2(gens[0].id, 'entrerLieu', { citoyen: gens[0].cit, lieu: lieu.salon });
v2(gens[0].id, 'parlerLieu', { citoyen: gens[0].cit, lieu: lieu.salon }, { contenus: { texte: 'Bonjour.' } });
// Le réseau (règles 6) : un nœud déclaré (caution de 20 pièces), attesté par trois autres installations.
const n1 = N.nouvelleIdentite(2);
const d = v2(gens[3].id, 'declarerNoeud', { citoyen: gens[3].cit, adresse: 'http://127.0.0.1:4601', cle_ed: n1.publique, cle_pq: n1.publiquePq, version: '1.0' });
for (const t of [gens[0], gens[1], gens[2]]) v2(t.id, 'attesterNoeud', { noeud: d.noeud.id, defi_lu: d.noeud.defi, fiche_h: 'A'.repeat(86), ip_vue: '127.0.0.1' });
payer(gens[1], gens[2], GRAINS);
// Deux jours : deux points de contrôle (bloc de point, puis révélation de la source).
for (let j = 0; j < 2; j += 1) {
  h += JOUR;
  v2(G, 'modifierProfil', { citoyen: HG }, { contenus: { bio: `Jour ${j}` } });
  r.menage();
  h += 3 * 60_000;
  r.avancerTemoins();
}
payer(gens[2], gens[0], 2 * GRAINS);
r.sceller({ transactions: true });
h += 3_600_000; r.menage();
const actes = []; for (;;) { const p = r.lireJournal(actes.length); if (!p.length) break; actes.push(...p); }
const m = creerRelais({ miroir: true });
const empreintes = actes.map((a) => { m.rejouer(a); return m.empreinteEtat(); });
fs.writeFileSync(sortie, JSON.stringify({ actes, empreintes }));
console.log(actes.length, 'actes ; blocs', actes.filter((a) => a.genre === 'bloc').length, '; révélations', actes.filter((a) => a.genre === 'revelation').length, '; dernière empreinte', empreintes.at(-1).slice(0, 16));
