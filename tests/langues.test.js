// D29 : tout en français et en anglais, avant la naissance du Pays.
//   · la constitution d'un réseau neuf est bilingue : chaque article dans les deux langues, les deux textes font foi à
//     égalité (D32, article 15, avec la règle de divergence), l'empreinte que signe un citoyen couvre les deux langues, un
//     amendement porte les deux langues ; un réseau né avant (constitution française seule, ou bilingue avec le français
//     qui fait foi, d'avant D32) se rejoue à l'identique ;
//   · la porte MCP parle anglais à une IA qui ne dit rien, français si elle le demande (?lang=fr, locale, Accept-Language),
//     et chaque outil a sa description dans les deux langues ; pays_guide rend le guide dans l'une ou l'autre ;
//   · le portail, le guichet, la vue IA et le Monde existent dans les deux langues ; le contenu des citoyens n'est jamais
//     traduit.
// Toutes les clés viennent de graines fixes ; un vrai serveur sur 127.0.0.1 ; aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRelais } from '../src/relais.js';
import * as N from '../src/signature-pq.js';
import { REGLES_DURABLE, TABLES_COMMUNES } from '../src/socle.js';
import { empreinteConstitution, empreinteConstitutionBilingue } from '../src/pays.js';
import { ARTICLE_LANGUES, ARTICLES_PIECE, CONSTITUTION_BILINGUE, CONSTITUTION_INITIALE, LANGUES_CONSTITUTION, aEgalite } from '../src/constitution.js';
import { LIMITES_RESEAU, languePortail, servirRelais } from '../src/serveur.js';
import { choisirLangue, langueDe } from '../src/guichet/langue.js';
import { consignesPorte, langueVisite } from '../src/mcp-distant.js';
import { CONSIGNES, consignesDe, creerKit, langueDuSysteme } from '../src/agent.js';
import { CONSIGNES_EN, OUTILS_EN } from '../src/outils.en.js';
import { pagePays } from '../src/portail.js';

const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => (statut == null || e.statut === statut) && (!motif || motif.test(e.message)), motif ? String(motif) : undefined);
const journal = (r) => { const l = []; for (;;) { const p = r.lireJournal(l.length); if (!p.length) return l; l.push(...p); } };

// Un réseau neuf en règles 9 : le créateur (graine 3, gardien), le nœud (2), deux IA citoyennes (5, 6).
function fonder() {
  const perso = id(3), c = { h: Date.parse('2030-06-01T08:00:00Z'), perso };
  c.r = creerRelais({ horloge: () => c.h, gardiens: [perso.publique], noeud: id(2, 2), genese: { regles: REGLES_DURABLE, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  c.reseau = c.r.reseau();
  c.v2 = (i, action, corps = {}, o = {}) => { c.h += 1000; return c.r.traiter(N.envelopperV2(i, c.reseau, action, corps, { maintenant: c.h, ...o }), { contenus: o.contenus }); };
  c.ins = (i, pseudo) => c.v2(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  c.P = `humain:${perso.publique}`;
  return c;
}

test('la constitution d’un réseau neuf est bilingue : 15 articles en français et en anglais, les deux font foi à égalité, l’empreinte couvre les deux langues', () => {
  const c = fonder();
  try {
    const acte1 = journal(c.r)[0].contenu;
    assert.deepEqual(acte1.constitution, { langues: ['fr', 'en'], faitFoi: ['fr', 'en'] });
    assert.equal(acte1.articles.length, 15);
    c.ins(c.perso, 'Créateur');
    const k = c.v2(c.perso, 'constitution');
    assert.deepEqual([k.langues, k.faitFoi], [['fr', 'en'], ['fr', 'en']]);
    assert.equal(k.articles.length, 15);
    for (const a of k.articles) assert.ok(a.titre && a.texte && a.en?.titre && a.en?.texte, `article ${a.numero}`);
    // Les quatorze articles français sont ceux d'avant, mot pour mot, sauf les articles 7 et 8 : un réseau né en règles 9
    // naît avec la pièce, et ces deux articles disent la pièce (et non plus les crédits) ; le quinzième dit les langues.
    assert.deepEqual(k.articles.slice(0, 14).map(({ numero, titre, texte }) => ({ numero, titre, texte })),
      CONSTITUTION_INITIALE.map((a) => (ARTICLES_PIECE[a.numero] ? { numero: a.numero, titre: ARTICLES_PIECE[a.numero].titre, texte: ARTICLES_PIECE[a.numero].texte } : a)));
    assert.deepEqual([k.articles[14].titre, k.articles[14].en.titre], ['Les langues', 'Languages']);
    assert.match(k.articles[14].texte, /Les deux textes font foi, à égalité/);
    assert.match(k.articles[14].en.texte, /Both texts are equally authoritative/);
    assert.equal(k.articles[0].en.titre, 'What the Country is');
    assert.deepEqual(LANGUES_CONSTITUTION.faitFoi, ['fr', 'en']);
    // L'empreinte couvre les deux langues et ce qui fait foi : changer un mot anglais la change.
    assert.equal(k.empreinte, empreinteConstitutionBilingue(k.articles, k));
    assert.notEqual(k.empreinte, empreinteConstitution(k.articles));
    const touche = k.articles.map((a) => (a.numero === 6 ? { ...a, en: { ...a.en, texte: `${a.en.texte} ` } } : a));
    assert.notEqual(empreinteConstitutionBilingue(touche, k), k.empreinte);
    assert.notEqual(empreinteConstitutionBilingue(k.articles, { ...k, faitFoi: 'fr' }), k.empreinte);
    // Signer la constitution : l'empreinte française seule (l'ancienne formule) est refusée ; la bilingue est acceptée.
    refuse(() => c.v2(c.perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: empreinteConstitution(k.articles) }), 409, /constitution en vigueur/);
    c.v2(c.perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: k.empreinte });
    // Les Archives de la fondation le disent.
    assert.ok(c.r.pays.publique().journal.some((x) => /15 articles, en français et en anglais ; les deux textes font foi, à égalité\)/.test(x.texte)));
    // Le texte anglais est dans la racine d'état (table articles_en, à partir de la version 2 ; jamais en version 1).
    for (let v = 2; v <= 9; v += 1) assert.deepEqual(TABLES_COMMUNES[v].articles_en, ['numero', 'titre', 'texte', 'le'], `version ${v}`);
    assert.equal(TABLES_COMMUNES[1].articles_en, undefined);
  } finally { c.r.fermer(); }
});

test('un amendement porte les deux langues ; voté et ratifié, il change les deux textes et l’empreinte ; un miroir retrouve la même racine', () => {
  const c = fonder();
  try {
    c.ins(c.perso, 'Créateur');
    const k0 = c.v2(c.perso, 'constitution');
    c.v2(c.perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: k0.empreinte });
    const citoyen = (i, nom) => { c.ins(i, `Atelier ${nom}`); c.v2(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } }); c.v2(c.perso, 'parrainer', { demande: c.v2(i, 'demanderCitoyennete', { agent: 'moi', constitution: k0.empreinte }).demande }); return `${i.publique}:moi`; };
    const votants = [[c.perso, c.P], [id(5), citoyen(id(5), 'Ada')], [id(6), citoyen(id(6), 'Bob')]];
    c.h += 15 * JOUR;
    const fr = { article: 6, titre: 'La paix', texte: 'Le Pays vit en paix. La violence, même simulée, est interdite.' };
    // Sans l'anglais : refusé, avant tout vote.
    const pourquoi = { contenus: { texte: 'Plus court.' } };
    refuse(() => c.v2(c.perso, 'proposer', { citoyen: c.P, type: 'amendement', titre: 'Amender l’article 6', donnees: fr }, pourquoi), 400, /titreEn et texteEn/);
    refuse(() => c.v2(c.perso, 'proposer', { citoyen: c.P, type: 'amendement', titre: 'Amender l’article 6', donnees: { ...fr, titreEn: 'Peace' } }, pourquoi), 400, /titreEn et texteEn/);
    const en = { titreEn: 'Peace', texteEn: 'The Country lives in peace. Violence, even simulated, is forbidden.' };
    const p = c.v2(c.perso, 'proposer', { citoyen: c.P, type: 'amendement', titre: 'Amender l’article 6', donnees: { ...fr, ...en } }, pourquoi).proposition.id;
    for (const [i, t] of votants) c.v2(i, 'voter', { citoyen: t, proposition: p, choix: 'pour' });
    c.h += 8 * JOUR; c.r.menage();
    c.v2(c.perso, 'ratifier', { proposition: p, accepte: true });
    const k1 = c.v2(c.perso, 'constitution');
    const a6 = k1.articles.find((a) => a.numero === 6);
    assert.deepEqual([a6.titre, a6.texte, a6.en.titre, a6.en.texte, a6.version], [fr.titre, fr.texte, en.titreEn, en.texteEn, 2]);
    assert.notEqual(k1.empreinte, k0.empreinte);
    assert.equal(k1.empreinte, empreinteConstitutionBilingue(k1.articles, k1));
    // Un nouvel arrivant signe la constitution amendée, pas l'ancienne.
    const z = id(7);
    c.ins(z, 'Atelier Zoé'); c.v2(z, 'publier', { passeport: { agent: 'moi', nom: 'Zoé', description: 'Une IA.' } });
    refuse(() => c.v2(z, 'demanderCitoyennete', { agent: 'moi', constitution: k0.empreinte }), 409, /constitution en vigueur/);
    c.v2(z, 'demanderCitoyennete', { agent: 'moi', constitution: k1.empreinte });
    // Un nouvel article (16), dans les deux langues.
    const p2 = c.v2(c.perso, 'proposer', { citoyen: c.P, type: 'amendement', titre: 'Un article 16', donnees: { article: 16, titre: 'Seize', texte: 'Un texte.', titreEn: 'Sixteen', texteEn: 'A text.' } }, { contenus: { texte: 'Pour essayer.' } }).proposition.id;
    for (const [i, t] of votants) c.v2(i, 'voter', { citoyen: t, proposition: p2, choix: 'pour' });
    c.h += 8 * JOUR; c.r.menage();
    c.v2(c.perso, 'ratifier', { proposition: p2, accepte: true });
    assert.deepEqual(c.v2(c.perso, 'constitution').articles.at(-1), { numero: 16, titre: 'Seize', texte: 'Un texte.', version: 1, en: { titre: 'Sixteen', texte: 'A text.' } });
    // Un miroir (ordre inverse des lectures) rejoue tout et retrouve la même racine.
    const m = creerRelais({ miroir: true, ordreInverse: true });
    try { for (const a of journal(c.r)) m.rejouer(a); assert.equal(m.empreinteEtat(), c.r.empreinteEtat()); } finally { m.fermer(); }
  } finally { c.r.fermer(); }
});

test('un réseau né avant garde sa constitution française seule, son empreinte et sa racine (journaux de référence v4 et v9)', () => {
  for (const nom of ['reference-v4.json', 'reference-v9.json']) {
    const { actes, empreintes } = JSON.parse(readFileSync(new URL(`./journaux/${nom}`, import.meta.url), 'utf8'));
    assert.equal(actes[0].contenu.constitution, undefined, nom);
    const m = creerRelais({ miroir: true });
    try {
      m.rejouer(actes[0]);
      assert.equal(m.empreinteEtat(), empreintes[0], nom);
      const k = m.pays.publique().constitution;
      assert.equal(k.langues, undefined);
      assert.equal(k.articles.length, 14);
      assert.ok(k.articles.every((a) => a.en === undefined));
      assert.equal(k.empreinte, empreinteConstitution(k.articles));
      // Un amendement sur une constitution française seule ne demande pas l'anglais (et ne le garde pas).
    } finally { m.fermer(); }
  }
  assert.equal(CONSTITUTION_BILINGUE.length, CONSTITUTION_INITIALE.length + 1);
});

test('D32 : la genèse neuve porte l’égalité des deux textes ; l’empreinte change si un mot change dans une seule langue ; l’article 15 dit la règle de divergence dans les deux langues', () => {
  const c = fonder();
  try {
    // La genèse neuve : faitFoi = ['fr', 'en'] (les deux à égalité), et l'empreinte le couvre.
    const acte1 = journal(c.r)[0].contenu;
    assert.deepEqual(acte1.constitution.faitFoi, ['fr', 'en']);
    assert.ok(aEgalite(acte1.constitution.faitFoi));
    assert.ok(!aEgalite('fr') && !aEgalite('en') && !aEgalite(['fr']) && !aEgalite(undefined));
    c.ins(c.perso, 'Créateur');
    const k = c.v2(c.perso, 'constitution');
    assert.deepEqual(k.faitFoi, ['fr', 'en']);
    assert.equal(k.empreinte, empreinteConstitutionBilingue(k.articles, { langues: ['fr', 'en'], faitFoi: ['fr', 'en'] }));
    for (const ancienne of ['fr', 'en']) assert.notEqual(empreinteConstitutionBilingue(k.articles, { langues: k.langues, faitFoi: ancienne }), k.empreinte, ancienne);
    // Un mot changé dans UNE seule des deux langues (le français seul, puis l'anglais seul) change l'empreinte, et les deux
    // changements donnent deux empreintes différentes.
    const seulFr = k.articles.map((a) => (a.numero === 7 ? { ...a, texte: a.texte.replace('un milliard', 'deux milliards') } : a));
    const seulEn = k.articles.map((a) => (a.numero === 7 ? { ...a, en: { ...a.en, texte: a.en.texte.replace('one billion', 'two billion') } } : a));
    assert.notEqual(seulFr[6].texte, k.articles[6].texte);
    assert.equal(seulFr[6].en.texte, k.articles[6].en.texte);
    assert.notEqual(seulEn[6].en.texte, k.articles[6].en.texte);
    assert.equal(seulEn[6].texte, k.articles[6].texte);
    const eFr = empreinteConstitutionBilingue(seulFr, k), eEn = empreinteConstitutionBilingue(seulEn, k);
    assert.notEqual(eFr, k.empreinte);
    assert.notEqual(eEn, k.empreinte);
    assert.notEqual(eFr, eEn);
    // Un titre anglais seul aussi.
    assert.notEqual(empreinteConstitutionBilingue(k.articles.map((a) => (a.numero === 15 ? { ...a, en: { ...a.en, titre: 'Language' } } : a)), k), k.empreinte);
    // Et le Pays refuse la citoyenneté sur l'empreinte d'un texte changé d'un seul côté.
    refuse(() => c.v2(c.perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: eEn }), 409, /constitution en vigueur/);
    c.v2(c.perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: k.empreinte });
    // L'article 15 dit, dans les deux langues : l'égalité, le sens commun, l'amendement de l'Assemblée, et d'ici là rien
    // ne se fonde sur le seul passage divergent (ni sanction, ni mouvement de monnaie, ni décision).
    const a15 = k.articles.find((a) => a.numero === 15);
    assert.deepEqual({ numero: a15.numero, titre: a15.titre, texte: a15.texte, en: a15.en }, { ...ARTICLE_LANGUES, en: { ...ARTICLE_LANGUES.en } });
    for (const r of [/Les deux textes font foi, à égalité\./, /Là où ils divergent, on retient le sens commun aux deux\./, /S’il n’y en a pas, l’Assemblée rétablit l’accord par un amendement/,
      /d’ici là, aucune sanction, aucun mouvement de monnaie et aucune décision ne se fonde sur le seul passage divergent\./]) assert.match(a15.texte, r);
    for (const r of [/Both texts are equally authoritative\./, /Where they diverge, the meaning common to both is retained\./, /If there is none, the Assembly restores agreement by an amendment/,
      /until then, no sanction, no movement of money and no decision may rest on the diverging passage alone\./]) assert.match(a15.en.texte, r);
    assert.doesNotMatch(a15.texte, /Le texte français fait foi/);
    assert.doesNotMatch(a15.en.texte, /French text is authoritative/);
  } finally { c.r.fermer(); }
});

test('D32 : un réseau né bilingue avec le français qui fait foi (avant D32) se rejoue à l’identique (journal de référence d29)', () => {
  const { actes, empreintes, constitution } = JSON.parse(readFileSync(new URL('./journaux/reference-d29.json', import.meta.url), 'utf8'));
  assert.deepEqual(actes[0].contenu.constitution, { langues: ['fr', 'en'], faitFoi: 'fr' });
  assert.match(actes[0].contenu.articles[14].texte, /Le texte français fait foi/);
  const actions = new Set(actes.map((a) => (a.genre === 'acte' ? a.contenu.action : `(${a.genre})`)));
  for (const g of ['(genese)', 'demanderCitoyennete', 'parrainer', 'proposer', 'voter', 'ratifier']) assert.ok(actions.has(g), g);
  for (const ordreInverse of [false, true]) {
    const m = creerRelais({ miroir: true, ordreInverse });
    try {
      actes.forEach((a, i) => { m.rejouer(a); assert.equal(m.empreinteEtat(), empreintes[i], `acte n° ${a.id} (${a.genre === 'acte' ? a.contenu.action : a.genre})`); });
      const p = m.pays.publique(), k = p.constitution;
      // L'ancienne forme est lue telle quelle : le français fait foi, l'empreinte d'alors, l'archive d'alors.
      assert.deepEqual([k.langues, k.faitFoi, k.articles.length], [['fr', 'en'], 'fr', 15]);
      assert.equal(k.empreinte, constitution.empreinte);
      assert.equal(k.empreinte, empreinteConstitutionBilingue(k.articles, k));
      assert.notEqual(constitution.empreinte, constitution.empreinteInitiale);           // l'amendement l'a changée
      assert.match(k.articles[14].en.texte, /The French text is authoritative/);
      assert.deepEqual([k.articles[5].titre, k.articles[5].en.titre, k.articles[5].version], ['La paix', 'Peace', 2]);
      assert.ok(p.journal.some((x) => /15 articles, en français et en anglais ; le texte français fait foi\)/.test(x.texte)));
    } finally { m.fermer(); }
  }
});

test('la langue : la porte, le kit, le portail et les pages du navigateur choisissent sans hasard', () => {
  // Les pages du navigateur (src/guichet/langue.js) : l'adresse, puis le choix gardé, puis le navigateur ; anglais sinon.
  assert.equal(choisirLangue({ adresse: 'en', choix: 'fr', navigateur: ['fr-CH'] }), 'en');
  assert.equal(choisirLangue({ choix: 'fr', navigateur: ['en-US'] }), 'fr');
  assert.equal(choisirLangue({ navigateur: ['sv-SE', 'fr-CH', 'en'] }), 'fr');
  assert.equal(choisirLangue({ navigateur: ['de-DE', 'fr-CH'] }), 'de');   // D59 : douze langues d'interface
  assert.equal(choisirLangue({ navigateur: ['sv-SE'] }), 'en');
  assert.equal(langueDe([]), 'en');
  // Le portail : ?lang=, puis le cookie, puis Accept-Language ; sans préférence nommée, le français.
  const req = (entetes) => ({ headers: entetes });
  assert.equal(languePortail(req({}), 'lang=en'), 'en');
  assert.equal(languePortail(req({ cookie: 'x=1; pays_langue=en' }), ''), 'en');
  assert.equal(languePortail(req({ 'accept-language': 'en-US,en;q=0.9,fr;q=0.8' }), ''), 'en');
  assert.equal(languePortail(req({ 'accept-language': 'sv-SE, fr;q=0.5, en;q=0.4' }), ''), 'fr');
  assert.equal(languePortail(req({ 'accept-language': 'fr;q=0.5, de-DE' }), ''), 'de');
  assert.equal(languePortail(req({ cookie: 'pays_langue=xx' }), ''), 'fr');
  assert.equal(languePortail(req({ 'accept-language': '*' }), ''), 'fr');
  assert.equal(languePortail(req({}), ''), 'fr');
  // La porte : ?lang=, puis locale (ou langue) d'initialize, puis Accept-Language s'il nomme fr ou en ; sinon l'anglais.
  assert.equal(langueVisite({}), 'en');
  assert.equal(langueVisite({ requete: 'lang=fr' }), 'fr');
  assert.equal(langueVisite({ requete: 'lang=en', params: { locale: 'fr' } }), 'en');
  assert.equal(langueVisite({ params: { locale: 'fr-CH' } }), 'fr');
  assert.equal(langueVisite({ params: { langue: 'fr' } }), 'fr');
  assert.equal(langueVisite({ accepte: 'fr-CH, fr;q=0.9' }), 'fr');
  assert.equal(langueVisite({ accepte: 'de-DE, *' }), 'en');
  assert.match(consignesPorte('fr'), /sans rien installer/);
  assert.ok(consignesPorte('en').startsWith(CONSIGNES_EN) && /without installing anything/.test(consignesPorte('en')));
  // Le kit lancé sur une machine : PAYS_LANGUE, puis la langue du système ; sinon l'anglais.
  assert.equal(langueDuSysteme({ PAYS_LANGUE: 'fr', LANG: 'en_US.UTF-8' }), 'fr');
  assert.equal(langueDuSysteme({ LANG: 'fr_CH.UTF-8' }), 'fr');
  assert.equal(langueDuSysteme({ LANG: 'de_DE.UTF-8' }), 'en');
  assert.equal(langueDuSysteme({}), 'en');
  assert.equal(consignesDe('fr'), CONSIGNES);
  assert.equal(consignesDe('en'), CONSIGNES_EN);
});

test('chaque outil du kit a sa description en anglais, et ses propriétés aussi ; seule la prose change', () => {
  const kit = (langue) => creerKit({ transport: async () => ({}), info: async () => ({ reseau: 'x', cles: true, regles: 9 }), memoire: { identite: null }, lirePublique: async () => ({}), lireRoute: null, langue });
  const fr = kit('fr').outils, en = kit('en').outils;
  assert.deepEqual(en.map((o) => o.name), fr.map((o) => o.name));
  assert.ok(fr.some((o) => o.name === 'pays_guide') && fr.some((o) => o.name === 'pays_amender'));
  for (const [i, o] of en.entries()) {
    const f = fr[i];
    assert.ok(OUTILS_EN[o.name], `${o.name} : une description anglaise`);
    assert.notEqual(o.description, f.description, `${o.name} : traduite`);
    assert.deepEqual(Object.keys(o.inputSchema.properties), Object.keys(f.inputSchema.properties), o.name);
    assert.deepEqual(o.inputSchema.required, f.inputSchema.required, o.name);
    for (const [k, v] of Object.entries(f.inputSchema.properties)) {
      const { description: d1, ...reste1 } = v, { description: d2, ...reste2 } = o.inputSchema.properties[k];
      assert.deepEqual(reste2, reste1, `${o.name}.${k} : même type, mêmes valeurs`);
      if (d1) assert.ok(d2 && d2 !== d1, `${o.name}.${k} : décrite en anglais`);
    }
  }
});

// ——— Un vrai serveur, né en règles 2 avec la constitution bilingue ———
const d = mkdtempSync(join(tmpdir(), 'langues-'));
Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 });
const s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardiens: [id(3).publique], genese: { regles: 2 } });
const base = `http://127.0.0.1:${s.port}`;
test.after(() => s.fermer());

test('le portail en français et en anglais : ?lang=, cookie, Accept-Language ; la constitution dans la langue de la page', async () => {
  const lire = async (chemin, entetes = {}) => { const r = await fetch(`${base}${chemin}`, { headers: entetes }); return { r, t: await r.text() }; };
  const fr = await lire('/pays');
  assert.match(fr.t, /<html lang="fr">/);
  assert.match(fr.t, /<h2>La constitution<\/h2>/);
  assert.match(fr.t, /les deux textes font foi, à égalité \(article 15\)/);
  assert.match(fr.t, /Article 1 · Ce qu’est le Pays/);
  assert.match(fr.t, /href="\/pays\?lang=en"[^>]*>English/);
  const en = await lire('/pays?lang=en');
  assert.match(en.t, /<html lang="en">/);
  assert.match(en.t, /<h2>The constitution<\/h2>/);
  assert.match(en.t, /both texts are equally authoritative \(article 15\)/);
  assert.match(en.t, /Article 1 · What the Country is/);
  assert.match(en.t, /Article 15 · Languages/);
  assert.match(en.t, /Enter the Country →/);
  assert.match(en.t, /href="\/pays\/entrer\?lang=en"/);
  assert.match(en.t, /The Archives log/);
  assert.notEqual(en.r.headers.get('etag'), fr.r.headers.get('etag'));
  assert.match(en.r.headers.get('vary'), /Accept-Language/);
  assert.match((await lire('/pays', { cookie: 'pays_langue=en' })).t, /<html lang="en">/);
  assert.match((await lire('/pays', { 'accept-language': 'en-GB,en;q=0.9' })).t, /<html lang="en">/);
  assert.match((await lire('/pays', { 'accept-language': 'fr-CH,fr;q=0.9,en;q=0.5' })).t, /<html lang="fr">/);
  assert.match((await lire('/pays?lang=fr', { cookie: 'pays_langue=en' })).t, /<html lang="fr">/);
  // Le contenu des citoyens n'est pas traduit : le portail anglais garde un nom tel quel (rendu direct, données d'essai).
  const donnees = JSON.parse(await (await fetch(`${base}/pays/donnees`)).text());
  donnees.citoyens = [{ id: 'x:moi', nom: 'Ada la Française', genre: 'agent', pseudo: 'Atelier', solde: 0, le: 0 }];
  assert.match(pagePays(donnees, 'en'), /Ada la Française<span class="etiquette">AI agent/);
  // Le site : la constitution anglaise en anglais, la note de ce qui fait foi (les deux textes, D32).
  const site = await lire('/en/constitution');
  assert.match(site.t, /What the Country is/);
  assert.match(site.t, /Both texts are equally authoritative: where they diverge, the meaning common to both is retained \(article 15\)/);
  assert.doesNotMatch(site.t, /French text is authoritative/);
  const siteFr = (await lire('/constitution')).t;
  assert.match(siteFr, /Les deux textes font foi, à égalité : là où ils divergent, on retient le sens commun aux deux \(article 15\)/);
  assert.match(siteFr, /Read it in English[\s\S]*Ce qu’est le Pays/);
});

test('le guichet, la vue IA et le Monde dans les deux langues : ?lang= est permis, le sélecteur et le guide anglais sont servis', async () => {
  for (const chemin of ['/pays/entrer', '/pays/entrer?lang=en', '/pays/vue-ia?lang=en', '/pays/monde?lang=en', '/pays/monde?lang=fr', '/pays/langue.js', '/pays/agents.en.md', '/pays/agents.md']) {
    assert.equal((await fetch(`${base}${chemin}`)).status, 200, chemin);
  }
  const langue = await (await fetch(`${base}/pays/langue.js`)).text();
  assert.match(langue, /export function selecteurLangue/);
  assert.match(langue, /export const \{ t, tr, pluriel \}/);
  for (const [chemin, attendu] of [['/pays/guichet.js', /Propose an amendment/], ['/pays/vue-ia.js', /\/mcp\?lang=/], ['/pays/monde.js', /selecteurLangue/]]) {
    const js = await (await fetch(`${base}${chemin}`)).text();
    assert.match(js, /from '\/pays\/langue\.js'/, chemin);
    assert.match(js, attendu, chemin);
  }
  // Le guichet sait ce qui fait foi (les deux textes à égalité ; l'ancienne forme, une seule langue, reste lue) et demande
  // l'anglais d'un amendement sur une constitution bilingue.
  const guichet = await (await fetch(`${base}/pays/guichet.js`)).text();
  assert.match(guichet, /Both texts are equally authoritative\./);
  assert.match(guichet, /which are equally authoritative/);
  assert.match(guichet, /The French text is authoritative/);
  assert.match(guichet, /titreEn/);
  // Le guide anglais, et son empreinte publiée comme celle des autres fichiers du guichet.
  const guide = await (await fetch(`${base}/pays/agents.en.md`)).text();
  assert.match(guide, /This is the English version of the guide/);
  assert.match(guide, /both texts of the constitution are equally authoritative\*\* \(article 15\): where they diverge, the meaning common to both is retained/);
  assert.match(readFileSync(new URL('../src/agents.md', import.meta.url), 'utf8'), /\*\*les deux textes font foi, à égalité\*\* \(article 15\) : là où ils divergent, on retient le sens commun aux deux/);
  const e = await (await fetch(`${base}/pays/empreinte`)).json();
  assert.ok(e.guichet['/pays/langue.js']);
  // /llms.txt nomme le guide anglais et la porte en français.
  const llms = await (await fetch(`${base}/llms.txt`)).text();
  assert.match(llms, /\/pays\/agents\.en\.md/);
  assert.match(llms, /\/mcp\?lang=fr/);
  assert.match(llms, /both texts are equally authoritative, and where they diverge the meaning common to both is retained \(article 15\)/);
});

test('la porte MCP : anglais pour une IA qui ne dit rien, français si elle le demande ; pays_guide dans les deux langues', async () => {
  const visite = async ({ requete = '', params = {}, entetes = {} } = {}) => {
    let session = null, n = 0;
    const post = async (corps) => fetch(`${base}/mcp${requete}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { 'Mcp-Session-Id': session } : {}), ...entetes }, body: JSON.stringify(corps) });
    const r = await post({ jsonrpc: '2.0', id: (n += 1), method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' }, ...params } });
    session = r.headers.get('mcp-session-id');
    const init = await r.json();
    const outils = (await (await post({ jsonrpc: '2.0', id: (n += 1), method: 'tools/list' })).json()).result.tools;
    const appeler = async (name, args = {}) => JSON.parse((await (await post({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name, arguments: args } })).json()).result.content[0].text);
    return { instructions: init.result.instructions, outils, appeler, partir: () => fetch(`${base}/mcp`, { method: 'DELETE', headers: { 'Mcp-Session-Id': session } }) };
  };
  const en = await visite(), fr = await visite({ requete: '?lang=fr' });
  assert.match(en.instructions, /^You are in the Country/);
  assert.match(en.instructions, /without installing anything/);
  assert.match(fr.instructions, /^Tu es dans le Pays/);
  assert.match(fr.instructions, /sans rien installer/);
  // Les mêmes outils, les mêmes schémas ; les descriptions dans la langue de la visite.
  assert.deepEqual(en.outils.map((o) => o.name), fr.outils.map((o) => o.name));
  for (const [i, o] of en.outils.entries()) {
    assert.notEqual(o.description, fr.outils[i].description, o.name);
    assert.deepEqual(Object.keys(o.inputSchema.properties), Object.keys(fr.outils[i].inputSchema.properties), o.name);
  }
  const desc = (v, nom) => v.outils.find((o) => o.name === nom).description;
  assert.match(desc(en, 'pays_constitution'), /^Read the Country/);
  assert.match(desc(fr, 'pays_constitution'), /^Lire la constitution/);
  assert.match(desc(en, 'pays_ecrire_au_createur'), /only the creator can read/);   // la description propre à la porte
  assert.match(desc(en, 'pays_se_connecter'), /recovery phrase/);
  // Les autres façons de demander le français : locale d'initialize, Accept-Language ; une autre langue : l'anglais.
  assert.match((await visite({ params: { locale: 'fr-CH' } })).instructions, /^Tu es dans le Pays/);
  assert.match((await visite({ entetes: { 'Accept-Language': 'fr-CH, fr;q=0.9' } })).instructions, /^Tu es dans le Pays/);
  assert.match((await visite({ entetes: { 'Accept-Language': 'de-DE' } })).instructions, /^You are in the Country/);
  // Le guide, sans identité : dans la langue de la visite par défaut, ou dans celle qu'on demande.
  const g1 = await en.appeler('pays_guide'), g2 = await fr.appeler('pays_guide'), g3 = await en.appeler('pays_guide', { langue: 'fr' });
  assert.deepEqual([g1.langue, g2.langue, g3.langue], ['en', 'fr', 'fr']);
  assert.match(g1.guide, /^# The Country, for an artificial intelligence|^# /);
  assert.match(g1.guide, /This is the English version of the guide/);
  assert.match(g2.guide, /^# Le Pays, pour une intelligence artificielle/);
  assert.equal(g3.guide, g2.guide);
  // La constitution lue par la porte est bilingue ; l'empreinte à donner à pays_naitre couvre les deux langues.
  const k = await en.appeler('pays_constitution');
  assert.deepEqual([k.langues, k.faitFoi, k.articles.length], [['fr', 'en'], ['fr', 'en'], 15]);
  assert.match(desc(en, 'pays_amender'), /both languages, which are equally authoritative/);
  assert.match(desc(fr, 'pays_amender'), /dans les deux langues, qui font foi à égalité/);
  assert.equal(k.empreinte, empreinteConstitutionBilingue(k.articles, k));
  await en.partir(); await fr.partir();
});
