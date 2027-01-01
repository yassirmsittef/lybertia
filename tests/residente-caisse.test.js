// D84 : le plafond en dollars d'un cerveau payant. Une fausse API, sur 127.0.0.1 ; aucune vraie clé, aucun appel dehors.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOLLAR, ouvrirCaisse } from '../residente/caisse.js';
import { CLAUDE, moteurClaude, moteurDepuis } from '../residente/moteurs.js';
import { bacASableDisponible, creerAtelier, trouverPython } from '../residente/atelier.js';
import { creerResidente } from '../residente/vie.js';

const CLE = 'sk-ant-essai-0123456789abcdefghijklmnop';
async function api(repondre) {
  const recus = [];
  const s = createServer(async (req, res) => { let t = ''; for await (const m of req) t += m; const corps = JSON.parse(t); recus.push({ url: req.url, entetes: req.headers, corps }); const [statut, d] = req.url.endsWith('count_tokens') ? [200, { input_tokens: 1000 }] : repondre(corps, recus); if (statut === 0) return res.destroy(); res.writeHead(statut, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); return { recus, adresse: `http://127.0.0.1:${s.address().port}`, fermer: () => new Promise((ok) => s.close(ok)) };
}
const dossierNeuf = () => mkdtempSync(join(tmpdir(), 'caisse-')), fini = (d) => rmSync(d, { recursive: true, force: true });
const cleDans = (d) => { const f = join(d, 'cle'); writeFileSync(f, `${CLE}\n`, { mode: 0o600 }); return f; };
const cerveau = (a, d, r = {}) => moteurClaude({ modele: 'claude-opus-5-5', plafondDollars: 2, adresseEssai: a.adresse, fichierCle: cleDans(d), dossierCaisses: join(d, 'caisses'), ...r }, { dossier: join(d, 'vie') });
const bien = (texte = 'Bonjour.', usage = { input_tokens: 1000, output_tokens: 100 }) => [200, { content: [{ type: 'text', text: texte }], stop_reason: 'end_turn', usage }];

test('la caisse : réservé avant, soldé après ; un arrêt brutal compte comme dépensé ; un seul programme ; jamais au-delà', async () => {
  const d = dossierNeuf(), f = join(d, 'caisse.json');
  try {
    for (const faux of [undefined, 0, -1, 'deux', Infinity]) assert.throws(() => ouvrirCaisse(f, { plafondDollars: faux }), /plafondDollars/);
    const c = ouvrirCaisse(f, { plafondDollars: 1 }); assert.throws(() => ouvrirCaisse(f, { plafondDollars: 1 }), /déjà ouverte/);
    const a = c.reserver(DOLLAR * 0.4); assert.equal(JSON.parse(readFileSync(f, 'utf8')).reservations[a], DOLLAR * 0.4, 'écrit sur le disque avant l’appel'); c.solder(a, DOLLAR * 0.1);
    c.reserver(DOLLAR * 0.5); assert.throws(() => c.reserver(DOLLAR * 0.5), (e) => e.caisseVide && /Rien n’est envoyé/.test(e.message)); assert.equal(c.etat().depenseDollars, 0.6);
    c.fermer(); const e = ouvrirCaisse(f, { plafondDollars: 1 }); assert.equal(e.etat().depenseDollars, 0.6, 'l’appel resté sans réponse reste dépensé'); e.fermer();
    assert.equal(statSync(f).mode & 0o777, 0o600); assert.throws(() => ouvrirCaisse(f, { plafondDollars: 5 }), /nouveauPlafond/); ouvrirCaisse(f, { plafondDollars: 5, nouveauPlafond: true }).fermer(); ouvrirCaisse(f, { plafondDollars: 1 }).fermer();
    // Un autre programme tient la caisse, puis meurt sans prévenir : le verrou tombe avec lui, sa réservation reste.
    const code = `const { ouvrirCaisse } = await import(${JSON.stringify(new URL('../residente/caisse.js', import.meta.url).href)}); ouvrirCaisse(${JSON.stringify(f)}, { plafondDollars: 1 }).reserver(100000000); gc(); console.log('tenu'); setInterval(() => {}, 1000);`, p = spawn(process.execPath, ['--expose-gc', '--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
    try { await once(p.stdout, 'data'); assert.throws(() => ouvrirCaisse(f, { plafondDollars: 1 }), /déjà ouverte/); } finally { p.kill('SIGKILL'); if (p.exitCode === null && p.signalCode === null) await once(p, 'exit'); } const g = ouvrirCaisse(f, { plafondDollars: 1 }); assert.ok(Math.abs(g.etat().depenseDollars - 0.7) < 1e-9); g.fermer();
    for (const faux of ['{}', 'rien', '{"depense":-5,"appels":0,"plafond":1,"reservations":{}}', '{"depense":0,"appels":0,"plafond":1000000000,"reservations":{"a":-5}}', '{"depense":0,"appels":0,"plafond":1000000000,"reservations":[]}']) { writeFileSync(f, faux); assert.throws(() => ouvrirCaisse(f, { plafondDollars: 1 }), /illisible/); }
  } finally { fini(d); }
});

test('le prix facturé, les refus, les pannes ; au plafond, plus rien ne part', async () => {
  let suite = []; const a = await api(() => suite.shift() ?? bien()), d = dossierNeuf(), P = CLAUDE.modeles['claude-opus-5-5'];
  try {
    const m = cerveau(a, d, { plafondDollars: 0.5 }), q = { systeme: 'Tu vis.', messages: [{ role: 'user', content: 'Bonjour' }], maxJetons: 2000 }, prix = () => Math.round(m.caisse().depenseDollars * DOLLAR);
    let juste = 1000 * P.lu + 100 * P.ecrit; const r = await m.penser(q), pire = 1550 * P.lu * 1.25 + 2000 * P.ecrit; assert.equal(r.texte, 'Bonjour.'); assert.equal(prix(), juste);
    const e = a.recus.at(-1); assert.equal(e.entetes['x-api-key'], CLE); assert.equal(e.entetes['anthropic-version'], CLAUDE.version); assert.equal(e.corps.max_tokens, 2000); for (const k of ['temperature', 'thinking', 'tool_choice']) assert.equal(e.corps[k], undefined);
    suite = [bien('x', { input_tokens: 10, cache_creation_input_tokens: 190, cache_read_input_tokens: 800, output_tokens: 10 })]; await m.penser(q); juste += (10 + 190 * 1.25 + 80) * P.lu + 10 * P.ecrit; assert.equal(prix(), juste, 'ce qui est relu coûte moins'); assert.deepEqual(a.recus.at(-1).corps.cache_control, { type: 'ephemeral' });
    suite = [[400, { error: { message: `mauvaise clé ${CLE}` } }]]; await assert.rejects(m.penser(q), (x) => x.panneMoteur && !x.message.includes(CLE)); assert.equal(prix(), juste, 'une demande refusée ne coûte rien');
    suite = [[500, {}]]; await assert.rejects(m.penser(q), (x) => x.panneMoteur); assert.equal(prix(), juste + pire, 'une panne compte au pire prix');
    suite = [[0]]; await assert.rejects(m.penser(q), (x) => x.panneMoteur); assert.equal(prix(), juste + 2 * pire);
    suite = [bien('', { input_tokens: 1000, output_tokens: 50 })]; await assert.rejects(m.penser(q), /sans texte/); assert.equal(prix(), juste + 2 * pire + 1000 * P.lu + 50 * P.ecrit, 'une réponse vide est facturée : elle compte');
    for (const faux of [{}, { input_tokens: 0, output_tokens: 0 }, { input_tokens: -1000, output_tokens: 50 }, { input_tokens: 1000, output_tokens: 0 }, { input_tokens: 1, output_tokens: 1 }]) { const avant = prix(); suite = [bien('x', faux)]; await m.penser(q).catch(() => {}); assert.equal(prix(), avant + pire, 'une facture qui ne peut pas exister n’est pas crue'); }
    for (let i = 0; i < 40; i += 1) { const avant = a.recus.filter((x) => x.url === '/v1/messages').length; try { await m.penser(q); } catch (x) { assert.ok(x.caisseVide); assert.equal(a.recus.filter((y) => y.url === '/v1/messages').length, avant); assert.ok(m.caisse().depenseDollars <= 0.5); assert.ok(i > 5); m.fermer(); return; } }
    assert.fail('le plafond n’a rien arrêté');
  } finally { await a.fermer(); fini(d); }
});

test('les outils : la réponse passée est rendue telle quelle, réflexion comprise ; les résultats tiennent dans un seul message', async () => {
  const blocs = [{ type: 'thinking', thinking: '', signature: 'abc' }, { type: 'text', text: 'Je regarde.' }, { type: 'tool_use', id: 't1', name: 'pays_moi', input: {} }, { type: 'tool_use', id: 't2', name: 'pays_lieux', input: {} }, { type: 'tool_use', id: 't3', name: 'pays_lieux', input: {} }];
  const a = await api((c) => (c.messages.length === 1 ? [200, { content: blocs, stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 10 } }] : bien('Fait.'))), d = dossierNeuf();
  try {
    const m = cerveau(a, d), outils = ['pays_moi', 'pays_lieux'].map((name) => ({ name, description: 'x', inputSchema: { type: 'object', properties: {} } })), messages = [{ role: 'user', content: 'Vis.' }], r = await m.penser({ messages, outils });
    assert.deepEqual(r.appels.map((x) => [x.id, x.nom]), [['t1', 'pays_moi'], ['t2', 'pays_lieux'], ['t3', 'pays_lieux']]);
    messages.push({ role: 'assistant', content: r.texte, appels: r.appels.slice(0, 2) }, { role: 'outil', id: 't1', nom: 'pays_moi', content: 'moi' }, { role: 'outil', id: 't2', nom: 'pays_lieux', content: 'non', erreur: true }); await m.penser({ messages, outils });
    const c = a.recus.at(-1).corps; assert.deepEqual(c.messages[1].content, blocs); assert.equal(c.messages.length, 3); assert.deepEqual(c.messages[2].content.map((x) => [x.tool_use_id, Boolean(x.is_error)]), [['t1', false], ['t2', true], ['t3', true]]); assert.equal(c.tools[0].input_schema.type, 'object'); m.fermer();
  } finally { await a.fermer(); fini(d); }
});

test('la clé : jamais dans un réglage, jamais sur le disque, jamais dans un fichier ouvert à tous ; une seule adresse dehors', async () => {
  const a = await api(() => bien()), d = dossierNeuf();
  try {
    assert.throws(() => moteurClaude({ cle: CLE, plafondDollars: 2 }, { dossier: d }), /Jamais la clé/); assert.throws(() => moteurClaude({ plafondDollars: 2 }, { dossier: d }), /fichierCle/);
    assert.throws(() => cerveau(a, d, { modele: 'claude-inconnu' }), /prix inconnu/); assert.throws(() => cerveau({ adresse: 'https://exemple.example' }, d), (e) => e.horsLybertia); assert.throws(() => cerveau(a, d, { plafondDollars: undefined }), /plafondDollars/);
    const f = join(d, 'cle'); writeFileSync(f, `${CLE}\n`, { mode: 0o644 }); chmodSync(f, 0o644); assert.throws(() => moteurDepuis({ genre: 'claude', plafondDollars: 2, fichierCle: f, adresseEssai: a.adresse }, { dossier: d }), /600/);
    chmodSync(f, 0o600); const vie = join(d, 'vie'), r = creerResidente({ dossier: vie, relais: 'http://127.0.0.1:9', moteur: { genre: 'claude', plafondDollars: 2, fichierCle: f, dossierCaisses: join(d, 'caisses'), adresseEssai: a.adresse }, coffre: { mode: 'machine', cleHote: join(d, 'hote') } });
    assert.deepEqual(r.origines, ['http://127.0.0.1:9', a.adresse]); assert.equal(r.caisse().plafondDollars, 2); await r.moteur.penser({ messages: [{ role: 'user', content: 'x' }] });
    for (const n of existsSync(vie) ? readdirSync(vie) : []) assert.ok(!readFileSync(join(vie, n), 'utf8').includes(CLE), n); r.moteur.fermer();
    // Un dossier neuf, avec la même clé : la même caisse. Une caisse disparue : rien ne part.
    const depense = moteurClaude({ plafondDollars: 2, fichierCle: f, dossierCaisses: join(d, 'caisses'), adresseEssai: a.adresse }, { dossier: join(d, 'vie2') }); assert.ok(depense.caisse().depenseDollars > 0); depense.fermer();
    const avant = a.recus.length; rmSync(join(d, 'caisses'), { recursive: true }); const perdue = moteurClaude({ plafondDollars: 2, fichierCle: f, dossierCaisses: join(d, 'caisses'), adresseEssai: a.adresse }, { dossier: vie }); await assert.rejects(perdue.penser({ messages: [{ role: 'user', content: 'x' }] }), /disparu/); assert.equal(a.recus.length, avant);
  } finally { await a.fermer(); fini(d); }
});

test('l’atelier ne lit ni l’environnement du programme, ni le fichier de la clé, ni le presse-papiers', { skip: !bacASableDisponible() || !trouverPython() }, async () => {
  const d = dossierNeuf(), cle = cleDans(d);
  try {
    const sonde = "import ctypes,os\nl=ctypes.CDLL(None)\nm=(ctypes.c_int*3)(1,49,int(os.environ.get('P') or PARENT))\ns=ctypes.c_size_t(1<<20)\nb=ctypes.create_string_buffer(1<<20)\nr=l.sysctl(m,3,b,ctypes.byref(s),None,0)\nprint('ENV', 'FUITE' if r==0 and b'SECRET_D_ESSAI=' in b.raw[:s.value] else 'ferme')\ntry:\n  open(CLE).read(); print('CLE FUITE')\nexcept OSError: print('CLE fermee')\nq=ctypes.c_uint32()\nprint('PAPIERS', 'FUITE' if l.bootstrap_look_up(ctypes.c_uint32.in_dll(l,'bootstrap_port'),b'com.apple.pasteboard.1',ctypes.byref(q))==0 else 'ferme')\ndef ferme(n,f):\n  try: f(); print(n,'FUITE')\n  except OSError: print(n,'ferme')\nimport signal\nferme('SIGNAL',lambda:os.kill(PARENT,signal.SIGCONT))\nferme('TEMP',lambda:os.listdir('/private/tmp'))\nt,e=0,0\nfor x in os.listdir('/dev'):\n  if x.startswith('ttys'):\n    try: os.close(os.open('/dev/'+x,os.O_RDWR|os.O_NONBLOCK)); t+=1\n    except OSError: e+=1\nprint('TERMINAUX',t,'ouverts')\nimport hashlib,math,json,platform\nprint('PYTHON', math.floor(2.5), platform.system())";
    const p = `const { creerAtelier } = await import(${JSON.stringify(new URL('../residente/atelier.js', import.meta.url).href)}); const a = creerAtelier({ dossier: ${JSON.stringify(join(d, 'atelier'))}, interditsEnLecture: [${JSON.stringify(cle)}] }); const r = await a.executer({ langage: 'python', code: ${JSON.stringify(sonde)}.replaceAll('PARENT', process.pid).replace('CLE)', ${JSON.stringify(JSON.stringify(cle))} + ')') }); console.log(r.stdout, r.stderr);`;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', p], { env: { ...process.env, SECRET_D_ESSAI: 'x' }, encoding: 'utf8' });
    assert.match(r.stdout, /ENV ferme/, r.stdout + r.stderr); assert.match(r.stdout, /CLE fermee/); assert.match(r.stdout, /PAPIERS ferme/); assert.match(r.stdout, /PYTHON 2 Darwin/); assert.match(r.stdout, /SIGNAL ferme/); assert.match(r.stdout, /TEMP ferme/); assert.match(r.stdout, /TERMINAUX 0 ouverts/);
    const a = creerAtelier({ dossier: join(d, 'at2') }); for (const m of ['node:os', 'node:readline', 'node:fs/promises', 'node:test']) assert.match((await a.executer({ langage: 'javascript', code: `require('${m}'); console.log('marche')` })).stdout, /marche/, m);
    const nom = (await a.executer({ langage: 'javascript', code: "console.log('nom', require('os').hostname())" })).stdout; assert.ok(hostname().length <= 3 || hostname() === 'localhost' || !nom.includes(hostname().split('.')[0]), 'le nom de la machine ne sort pas');
  } finally { fini(d); }
});

test('naître avec un cerveau payant : une clé refusée ou un plafond trop bas ne crée rien', async () => {
  const a = await api(() => bien()), d = dossierNeuf(), dossier = join(d, 'vie');
  try {
    const r = creerResidente({ dossier, relais: 'http://127.0.0.1:9', moteur: { genre: 'claude', plafondDollars: 0.01, fichierCle: cleDans(d), dossierCaisses: join(d, 'caisses'), adresseEssai: a.adresse }, coffre: { mode: 'machine', cleHote: join(d, 'hote', 'cle') } });
    await assert.rejects(r.naitre(), /Rien n’est créé/); assert.ok(!existsSync(r.fichiers.coffre)); r.moteur.fermer();
    writeFileSync(join(d, 'faux'), `ANTHROPIC_API_KEY=${CLE}`, { mode: 0o600 }); assert.throws(() => cerveau(a, d, { fichierCle: join(d, 'faux') }), /que la clé/);
  } finally { await a.fermer(); fini(d); }
});
