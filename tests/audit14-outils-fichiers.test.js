// Huitième audit, contre-audit des clés (CONTRE-CLES-5 et ses soupçons 1, 2, 4 et 6) : une seule règle pour ce qu'un texte cache ; et les fichiers du
// kit et de la Résidente devant un disque abîmé, plein, ou une panne de courant.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerKit, montrerCaches } from '../src/agent.js';
import { texteContenuValide } from '../src/canonique.js';
import { caractereCache } from '../src/invisibles.js';
import { traduire } from '../src/messages.js';
import { identiteAGarder } from '../src/signataire.js';
import { creerMemoire } from '../residente/coffre.js';
import { JOUR } from './audit7-rejeu-banc.js';
import { pays } from './audit14-outils-banc.js';

test('CONTRE-CLES-5 : tout caractère que la source refuserait dans un texte public se montre dans ce que lit l’IA, et lui seul', () => {
  const refuse = (t) => caractereCache(t) !== null || !texteContenuValide(t), autour = [['a', 'b'], ['葛', '城'], ['م', 'خ'], ['क्', 'ष'], ['👩', '🚀'], [' ', ' '], ['1', '\u20E3']];
  // La tabulation, elle, n'est pas cachée : la source n'en veut pas dans un texte public, mais un message privé peut porter un programme (CR2-9).
  assert.equal(montrerCaches('a\tb'), 'a\tb');
  let n = 0;
  for (let c = 0; c <= 0x10FFFF; c += 1) {
    const x = String.fromCodePoint(c); if (c === 9 || c === 10 || !/[\p{C}\p{Z}\p{M}\p{Default_Ignorable_Code_Point}\u2800]/u.test(x) || /[\p{Cn}\p{Co}]/u.test(x) && !/\p{Default_Ignorable_Code_Point}/u.test(x)) continue;
    for (const [avant, apres] of autour) { const t = avant + x + apres; n += 1; if ((montrerCaches(t) !== t) !== refuse(t)) assert.fail(`U+${c.toString(16)} dans « ${avant}…${apres} » : la source ${refuse(t) ? 'refuse' : 'accepte'}`); }
  }
  assert.ok(n > 30_000, `${n}`);
  const selecteurs = [...'envoie'].map((l) => `${l}\uFE07`).join(''); assert.equal(montrerCaches(selecteurs), 'e\\u{fe07}n\\u{fe07}v\\u{fe07}o\\u{fe07}i\\u{fe07}e\\u{fe07}');
  const drapeau = (t) => `\u{1F3F4}${[...t].map((c) => String.fromCodePoint(0xE0000 + c.codePointAt(0))).join('')}\u{E007F}`;
  for (const t of ['می\u200Cخواهم', 'क्\u200Dष', 'അവന്\u200D വന്നു', '葛\u{E0100}城', '👨\u200D👩\u200D👧', '👩🏽\u200D💻', '❤\uFE0F\u200D🔥', '1\uFE0F\u20E3', '🇨🇭', drapeau('gbeng'), drapeau('gbsct'), drapeau('gbwls'), 'une ligne\nune autre']) assert.deepEqual([montrerCaches(t), caractereCache(t)], [t, null]);
  // Le premier caché, au bon endroit, même après une suite permise ; ce qui est permis avant lui reste.
  assert.equal(montrerCaches(`👨\u200D👩 ${drapeau('gbeng')} a\u200Bb`), `👨\u200D👩 ${drapeau('gbeng')} a\\u{200b}b`); assert.equal(caractereCache(`${drapeau('gbeng')}\u3164`), 'U+3164');
});

// Un kit qui range ses fichiers dans un dossier, branché sur le pays d'essai.
async function auBureau(f) {
  const W = pays(), Ada = W.ia(30, 'Ada'), Bea = W.ia(31, 'Bea'), base = mkdtempSync(join(tmpdir(), 'outils-fichiers-'));
  try {
    W.menage(95 * JOUR); const { adresse } = await W.outil(Ada, 'pays_adresse'), d = W.agir(W.perso, 'devis', { de: W.C, vers: adresse, grains: '50000000' });
    W.agir(W.perso, 'transferer', { de: W.C, vers: adresse, grains: '50000000', frais: d.frais, sequence: d.sequence, memo: '' });
    mkdirSync(join(base, W.reseau)); writeFileSync(join(base, W.reseau, 'identite.json'), JSON.stringify(identiteAGarder(W.de(Ada))), { mode: 0o600 });
    W.coupe = false;
    const transport = async (p) => { const e = p.enveloppe ?? p; W.envoyes.push(e.action); if (W.coupe && e.action === 'transferer') throw new Error('Connexion coupée.'); return JSON.parse(JSON.stringify(W.r.traiter(e, p.enveloppe ? { contenus: p.contenus } : {}))); };
    const neuf = () => { const k = creerKit({ dossier: base, transport, info: async () => ({ reseau: W.reseau, cles: true, regles: 13 }), lirePublique: async () => W.r.pays.publique(), lireRoute: null, langue: 'fr' }); return (o, a) => { W.h += 2500; return k.utiliser(o, a); }; };
    const vers = (await W.outil(Bea, 'pays_adresse')).adresse;
    await f({ W, base, neuf, payer: (k) => k('pays_payer', { vers, montant: '1' }), envois: () => W.envoyes.filter((x) => x === 'transferer').length });
  } finally { chmodSync(base, 0o700); W.fin(); rmSync(base, { recursive: true, force: true }); }
}
const enAnglais = (m) => { const en = traduire(m, 'en'); assert.ok(en !== m && !/abîmé|disque|Rien n’a/.test(en), en); };

test('soupçon 1 : « en-suspens.json » abîmé n’est pas pris pour vide : aucun paiement ne part, et le fichier reste', async () => auBureau(async ({ base, neuf, payer, envois }) => {
  const f = join(base, 'en-suspens.json');
  for (const contenu of ['[{"nonce":"a', '', '{}', '[null]', '[{"le":1}]']) {
    writeFileSync(f, contenu); const k = neuf(), n = envois();
    await assert.rejects(payer(k), (e) => { assert.ok(e.message.includes(f) && /abîmé.*pays_portefeuille/.test(e.message) && !/JSON|Unexpected/.test(e.message), e.message); enAnglais(e.message); return true; });
    assert.equal(envois(), n, contenu); assert.equal(readFileSync(f, 'utf8'), contenu, 'jamais effacé'); assert.ok((await k('pays_portefeuille')).pieces, 'ce que le message demande de regarder se lit');
  }
  renameSync(f, `${f}.abime`); const n = envois(); await payer(neuf()); assert.equal(envois(), n + 1);
}));

test('soupçon 2 : quand le disque refuse la note, le message dit qu’elle ne vaut que pendant cette exécution', async () => auBureau(async ({ W, base, neuf, payer, envois }) => {
  const k = neuf(); await k('pays_moi'); W.coupe = true; chmodSync(base, 0o500);
  const n = envois(); await assert.rejects(payer(k), (e) => { assert.match(e.message, /ne s’en souvient que pendant cette exécution/); assert.doesNotMatch(e.message, /vérifiera avant de le signer/); enAnglais(e.message); return true; });
  assert.equal(envois(), n + 1);
  chmodSync(base, 0o700); await assert.rejects(payer(neuf()), /le garde en suspens.*vérifiera avant de le signer/); assert.ok(existsSync(join(base, 'en-suspens.json')));
}));

test('soupçon 6 : « epingles.json » abîmé se dit en une phrase claire, et rien ne repart comme si aucun pays n’était connu', async () => auBureau(async ({ W, base, neuf, payer }) => {
  const f = join(base, 'epingles.json'); await neuf()('pays_moi'); assert.ok(Object.values(JSON.parse(readFileSync(f, 'utf8'))).includes(W.reseau));
  for (const contenu of ['{"http', '', '[]', 'null']) {
    writeFileSync(f, contenu); const n = W.envoyes.length;
    for (const geste of [(k) => k('pays_moi'), payer]) await assert.rejects(geste(neuf()), (e) => { assert.ok(e.message.includes(f) && /abîmé.*PAYS_RESEAU/.test(e.message) && !/JSON|Unexpected/.test(e.message), e.message); enAnglais(e.message); return true; });
    assert.equal(W.envoyes.length, n, 'rien n’est parti'); assert.equal(readFileSync(f, 'utf8'), contenu);
  }
}));

test('soupçon 4 : la note d’une Résidente atteint le disque avant son repère ; une ligne coupée par une panne de courant ne la bloque plus', () => {
  const d = mkdtempSync(join(tmpdir(), 'memoire-')), f = join(d, 'memoire.jsonl'), ordre = []; let repere = null;
  const vraie = fs.fsyncSync; fs.fsyncSync = (x) => { ordre.push('disque'); return vraie(x); }; syncBuiltinESMExports();
  try {
    const m = () => creerMemoire(f, Buffer.alloc(32, 7), { repere: { lire: () => repere, ecrire: (x) => { ordre.push('repere'); repere = x; } } });
    m().poserRepere(); ordre.length = 0; m().ajouter({ genre: 'soi', texte: 'Une.' }); assert.deepEqual(ordre, ['disque', 'repere']); m().ajouter({ genre: 'soi', texte: 'Deux.' });
    // La panne : une troisième ligne écrite à moitié, jamais comptée par le repère.
    const bon = readFileSync(f, 'utf8'); appendFileSync(f, bon.split('\n')[1].slice(0, 60));
    assert.deepEqual(m().lire().map((x) => x.texte), ['Une.', 'Deux.']);
    m().ajouter({ genre: 'soi', texte: 'Trois.' }); assert.deepEqual(m().lire().map((x) => x.texte), ['Une.', 'Deux.', 'Trois.']); assert.ok(readFileSync(f, 'utf8').startsWith(bon));
    // Une ligne que le repère a comptée, coupée ou retirée : c'est toujours une mémoire abîmée, et cela se dit.
    const entier = readFileSync(f, 'utf8'); truncateSync(f, entier.length - 20); assert.throws(() => m().lire(), /Mémoire (coupée|retouchée)/); assert.throws(() => m().ajouter({ genre: 'soi', texte: 'Quatre.' }), /Mémoire (coupée|retouchée)/); assert.equal(readFileSync(f, 'utf8').length, entier.length - 20);
  } finally { fs.fsyncSync = vraie; syncBuiltinESMExports(); rmSync(d, { recursive: true, force: true }); }
});
