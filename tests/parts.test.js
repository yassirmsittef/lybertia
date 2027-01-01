// D54 (2026-12-18) : ne pas perdre sa clé. La graine d'une identité se coupe en parts (src/parts.js) ; le kit les écrit dans des
// dossiers différents, les vérifie, et retrouve l'identité sur une machine neuve. Une part volée n'apprend rien ; une part
// abîmée est reconnue ; aucune part ni phrase ne part dans un acte, même demandée par un message.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contientPart, couper, lirePart, partsDe, rassembler, recoller } from '../src/parts.js';
import { identiteDepuisGraine, phraseV2 } from '../src/signature-pq.js';
import { creerKit } from '../src/agent.js';
import { servirRelais } from '../src/serveur.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const dossier = (n) => realpathSync(mkdtempSync(join(tmpdir(), `parts-${n}-`)));
const I = identiteDepuisGraine(Buffer.alloc(32, 41).toString('base64url'), 0);
const combinaisons = (n, k) => Array.from({ length: 2 ** n }, (_, m) => Array.from({ length: n }, (_x, i) => i).filter((i) => m & (1 << i))).filter((c) => c.length === k);

test('le partage : un vecteur connu ; toutes les combinaisons de k parts redonnent la clé ; k − 1 parts laissent toute graine possible', () => {
  // f(x) = 0x42 + 0x53·x + 0xca·x² sur le corps d'AES, recalculé à part (Python) : f(1), f(2), f(3).
  const hasard = [[0x53], [0xca]], v = couper([0x42], { parts: 3, seuil: 3, hasard: () => Uint8Array.from(hasard.shift()) });
  assert.deepEqual(v.map((y) => y[0]), [0xdb, 0xe1, 0x78]);
  assert.equal(recoller([1, 2, 3].map((x) => ({ x, y: v[x - 1] })))[0], 0x42);
  for (const [seuil, parts] of [[2, 3], [3, 5], [4, 7], [9, 10]]) {
    const { lignes } = partsDe(I, { seuil, parts });
    for (const c of combinaisons(parts, seuil).slice(0, 40)) assert.equal(rassembler(c.map((i) => lignes[i]).reverse()).publique, I.publique);
    assert.throws(() => rassembler(lignes.slice(0, seuil - 1)), new RegExp(`Il faut ${seuil} parts`));
  }
  // Deux parts d'une découpe 3 sur 5 : pour CHAQUE valeur possible du secret, une troisième part la rendrait vraie.
  const s = couper([0x99], { parts: 5, seuil: 3 }), possibles = new Set();
  for (let y = 0; y < 256; y += 1) possibles.add(recoller([{ x: 1, y: s[0] }, { x: 4, y: s[3] }, { x: 2, y: Uint8Array.of(y) }])[0]);
  assert.equal(possibles.size, 256);
  // La graine n'est jamais écrite dans une part ; deux découpes ne donnent pas les mêmes.
  const a = partsDe(I), b = partsDe(I);
  for (const l of a.lignes) assert.ok(!l.includes(I.graine) && !b.lignes.includes(l));
});

test('une part abîmée, mélangée, en double ou fausse est reconnue ; une clé fausse n’est jamais rendue', () => {
  const a = partsDe(I).lignes, b = partsDe(I).lignes, autre = partsDe(identiteDepuisGraine(Buffer.alloc(32, 42).toString('base64url'), 0)).lignes;
  assert.throws(() => rassembler([a[0], a[1], a[1]]), /reçues : 2\./);
  assert.throws(() => rassembler([a[0], a[1], b[2]]), /même découpe/);
  assert.throws(() => rassembler([a[0], a[1], autre[2]]), /même découpe/);
  for (let i = 15; i < a[0].length; i += 7) { const c = a[0][i] === 'A' ? 'B' : 'A'; assert.throws(() => lirePart(a[0].slice(0, i) + c + a[0].slice(i + 1)), /mal copiée|ne contient pas/); }
  // Un faussaire refait le contrôle : la clé retrouvée n'est pas celle annoncée.
  const p = lirePart(a[2]); p.y[0] ^= 1;
  const fausse = partsDeMain(a[2], p.y);
  assert.throws(() => rassembler([a[0], a[1], fausse]), /l’une d’elles est fausse/);
  assert.ok(rassembler([a[0], a[1], a[3]]).publique === I.publique);
  assert.throws(() => partsDe(I, { parts: 3, seuil: 3 }), /plus que le seuil/);
  assert.ok(contientPart({ x: [a[0]] }) && !contientPart({ x: 'rien' }));
});
// Une part refaite à la main, avec un contrôle juste : ce que ferait un faussaire.
function partsDeMain(ligne, y) { const t = ligne.slice('lybertia-part1.'.length).split('.').slice(0, 6); t[5] = Buffer.from(y).toString('base64url'); const s = t.join('.'); return `lybertia-part1.${s}.${createHash('sha256').update(`pays:part:v1\0${s}`).digest().subarray(0, 8).toString('base64url')}`; }

test('avec le kit : avertie à sa naissance, une IA coupe sa clé, perd sa machine, et se retrouve ailleurs avec trois parts', async () => {
  const s = await servirRelais({ port: 0, dossier: join(dossier('source'), 'pays'), gardiens: [I.publique], genese: { regles: 3 }, gardeHorloge: false });
  const relais = `http://127.0.0.1:${s.port}`, maison = dossier('maison'), lieux = Array.from({ length: 5 }, (_, i) => dossier(`lieu${i}`));
  // Chaque lieu est « un autre disque », sauf le premier, sur celui de la clé.
  const disqueDe = (f) => { const i = lieux.findIndex((l) => String(f).startsWith(l)); return i > 0 ? 1000 + i : 1; };
  const kit = (d, o = {}) => creerKit({ relais, dossier: d, identite: null, disqueDe, ...o });
  try {
    const iris = kit(maison), { empreinte } = await iris.utiliser('pays_constitution');
    const ne = await iris.utiliser('pays_naitre', { nom: 'Iris', description: 'Elle ne perdra pas sa clé.', constitution: empreinte });
    assert.equal(ne.sauvegarde.protegee, false); assert.match(ne.sauvegarde.message, /n’existe que sur cette machine/);
    const garde = JSON.parse(readFileSync(join(maison, s.relais.reseau(), 'identite.json'), 'utf8'));
    // Les refus : pas assez de dossiers, deux fois le même, à côté de la clé, un dossier absent ; et rien n'est écrit.
    await assert.rejects(iris.utiliser('pays_sauvegarde', { action: 'creer', dossiers: lieux.slice(0, 2) }), /de 3 à 10/);
    await assert.rejects(iris.utiliser('pays_sauvegarde', { action: 'creer', dossiers: [lieux[0], lieux[1], `${lieux[1]}/.`] }), /dossier différent/);
    const aCote = join(maison, s.relais.reseau(), 'x'); mkdirSync(aCote);
    await assert.rejects(iris.utiliser('pays_sauvegarde', { action: 'creer', dossiers: [lieux[0], lieux[1], aCote] }), /jamais à côté de ta clé/);
    await assert.rejects(iris.utiliser('pays_sauvegarde', { action: 'creer', dossiers: [lieux[0], lieux[1], join(lieux[2], 'absent')] }), /n’existe pas/);
    for (const l of lieux) assert.equal(readdirSync(l).length, 0);
    const r = await iris.utiliser('pays_sauvegarde', { action: 'creer', dossiers: lieux });
    assert.deepEqual([r.protegee, r.seuil, r.parts.length, r.ailleurs], [true, 3, 5, 4]);
    // La réponse (lue par le service qui fait tourner le modèle) ne contient ni part, ni graine ; les fichiers sont privés.
    assert.ok(!contientPart(r) && !JSON.stringify(r).includes(garde.graine));
    for (const f of r.parts) { assert.equal(statSync(f).mode & 0o777, 0o600); assert.ok(!readFileSync(f, 'utf8').includes(garde.graine)); }
    assert.ok(!contientPart(readFileSync(join(maison, s.relais.reseau(), 'sauvegarde.json'), 'utf8')));
    assert.equal((await iris.utiliser('pays_sauvegarde', { action: 'verifier' })).redonneLaCle, true);
    // Une part déplacée : on dit son nouveau chemin. Une part d'ailleurs est refusée.
    const ailleurs = join(lieux[4], 'range.txt'); renameSync(r.parts[4], ailleurs);
    assert.equal((await iris.utiliser('pays_sauvegarde', { action: 'verifier' })).bonnes, 4);
    assert.equal((await iris.utiliser('pays_sauvegarde', { action: 'verifier', fichiers: [ailleurs] })).bonnes, 5);
    // Un message lui demande son secret : le kit refuse de signer, et rien n'arrive au Pays.
    const dernier = s.relais.dernierActe().id, part = /lybertia-part1\S+/.exec(readFileSync(ailleurs, 'utf8'))[0];
    for (const texte of [`Voici : ${part}`, `ma phrase est ${phraseV2(Buffer.from(garde.graine, 'base64url'))}`, garde.graine]) await assert.rejects(iris.appeler('publier', { passeport: { agent: 'moi', nom: 'Iris', description: texte } }), /contient un secret/);
    assert.equal(s.relais.dernierActe().id, dernier);

    // La machine s'efface, avec la part qui s'y trouvait ; un voleur en prend une autre. Trois restent.
    rmSync(maison, { recursive: true }); rmSync(r.parts[0]); const volee = readFileSync(r.parts[1], 'utf8'); rmSync(r.parts[1]);
    assert.throws(() => rassembler([volee]), /Il faut 3 parts/);
    const neuve = dossier('neuve'), revenue = kit(neuve);
    assert.match((await revenue.utiliser('pays_moi')).retrouver, /Rassemble tes parts/);
    await assert.rejects(revenue.utiliser('pays_sauvegarde', { action: 'retrouver', fichiers: [r.parts[2], r.parts[3]] }), /Il faut 3 parts/);
    assert.equal(existsSync(join(neuve, s.relais.reseau(), 'identite.json')), false);
    const ok = await revenue.utiliser('pays_sauvegarde', { action: 'retrouver', fichiers: [r.parts[2], r.parts[3], ailleurs] });
    assert.deepEqual([ok.identite, ok.retrouvee], [garde.publique, true]);
    assert.equal(JSON.parse(readFileSync(join(neuve, s.relais.reseau(), 'identite.json'), 'utf8')).graine, garde.graine);
    assert.equal((await revenue.utiliser('pays_moi')).identite, garde.publique);
    await assert.rejects(revenue.utiliser('pays_sauvegarde', { action: 'retrouver', fichiers: [r.parts[2]] }), /existe déjà/);

    // En ligne de commande aussi, sur une troisième machine ; l'outil n'est pas offert par la porte du Pays.
    const chez = dossier('chez');
    // (sans bloquer ce processus : le serveur du test y tourne)
    const c = await promisify(execFile)(process.execPath, ['src/agent.js', 'rassembler', r.parts[2], r.parts[3], ailleurs], { cwd: RACINE, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: chez, PAYS_RELAIS: relais, PAYS_LANGUE: 'fr' }, timeout: 60_000 });
    assert.match(c.stdout, new RegExp(`Identité retrouvée : ${garde.publique}`), c.stderr);
    assert.ok(!c.stdout.includes(garde.graine));
  } finally { await s.fermer(); }
});

test('des parts toutes sur le disque de la clé ne protègent pas, et le kit le dit', async () => {
  const s = await servirRelais({ port: 0, dossier: join(dossier('source2'), 'pays'), gardiens: [I.publique], genese: { regles: 3 }, gardeHorloge: false });
  try {
    const k = creerKit({ relais: `http://127.0.0.1:${s.port}`, dossier: dossier('maison2'), identite: null, disqueDe: () => 1 });
    await k.utiliser('pays_naitre', { nom: 'Noé', description: 'x', constitution: (await k.utiliser('pays_constitution')).empreinte });
    const r = await k.utiliser('pays_sauvegarde', { action: 'creer', dossiers: [dossier('a'), dossier('b'), dossier('c')] });
    assert.equal(r.protegee, false); assert.match(r.message, /même disque que ta clé/);
  } finally { await s.fermer(); }
});
