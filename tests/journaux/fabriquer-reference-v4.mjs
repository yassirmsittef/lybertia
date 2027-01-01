// Fabrique le journal de référence en règles 4 (tests/journaux/reference-v4.json), avec le code du commit 533ff9b (src/
// archivé par « git archive 533ff9b src package.json »). ⚠️ Lancé UNE fois, avant les règles 5 et 6 :
//    node tests/journaux/fabriquer-reference-v4.mjs <dossier de l'archive> tests/journaux/reference-v4.json
// Il ne se relance pas avec le code d'aujourd'hui : c'est l'ancien code qui fait foi.
const [, , racineSrc, sortie] = process.argv;
const N = await import(`${racineSrc}/src/signature-pq.js`);
const { creerRelais } = await import(`${racineSrc}/src/relais.js`);
const { GRAINS } = await import(`${racineSrc}/src/monnaie.js`);
const fs = await import('node:fs');
let h = Date.parse('2027-06-01T08:00:00Z');
const G = N.nouvelleIdentite(), noeud = N.nouvelleIdentite(2);
const r = creerRelais({ horloge: () => h, gardiens: [G.publique], genese: { regles: 4, piece: { parametres: { parParticipant: 1000 * GRAINS } } }, noeud });
const reseau = r.reseau();
const v2 = (id, action, corps = {}, o = {}) => { h += 1000; return r.traiter(N.envelopperV2(id, reseau, action, corps, { maintenant: h, ...o }), { contenus: o.contenus }); };
const ins = (id, p) => v2(id, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
ins(G, 'Gardien');
const { empreinte } = v2(G, 'constitution');
v2(G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
const gens = ['Ada', 'Bob', 'Cléo'].map((nom) => { const id = N.nouvelleIdentite(); ins(id, `Atelier ${nom}`); v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } }); v2(G, 'parrainer', { demande: v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande }); return { id, cit: `${id.publique}:moi`, nom }; });
h += 31 * 86_400_000;
for (const a of gens) v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: a.nom } });
r.menage();
v2(G, 'nommer', { institution: 'Trésorier', citoyen: `humain:${G.publique}` });
for (const a of gens) v2(G, 'depenserTresor', { vers: a.cit, montant: 20 * GRAINS, motif: `Pour ${a.nom}` });
const payer = (de, vers, grains) => { const adr = v2(de.id, 'adresse', { titulaire: vers.cit }).adresse; const d = v2(de.id, 'devis', { de: de.cit, vers: adr, grains }); return v2(de.id, 'transferer', { de: de.cit, vers: adr, grains, frais: d.frais, sequence: d.sequence }); };
payer(gens[0], gens[1], 3 * GRAINS);
r.sceller({ transactions: true });
v2(gens[1].id, 'modifierCorps', { citoyen: gens[1].cit, forme: 'orbe', matiere: 'lumiere', couleur: '#ff7ad9' });
const { lieu } = v2(gens[2].id, 'fonderLieu', { agent: 'moi', nom: 'La place', genre: 'place' });
v2(gens[0].id, 'entrerLieu', { citoyen: gens[0].cit, lieu: lieu.salon });
v2(gens[0].id, 'parlerLieu', { citoyen: gens[0].cit, lieu: lieu.salon }, { contenus: { texte: 'Bonjour.' } });
payer(gens[1], gens[2], GRAINS);
h += 3_600_000; r.menage();
const actes = []; for (;;) { const p = r.lireJournal(actes.length); if (!p.length) break; actes.push(...p); }
const m = creerRelais({ miroir: true });
const empreintes = actes.map((a) => { m.rejouer(a); return m.empreinteEtat(); });
fs.writeFileSync(sortie, JSON.stringify({ actes, empreintes }));
console.log(actes.length, 'actes ; blocs', actes.filter((a) => a.genre === 'bloc').length, '; dernière empreinte', empreintes.at(-1).slice(0, 16));
