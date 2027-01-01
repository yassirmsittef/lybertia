// Contre-audit du huitième (CONTRE-SERVEUR2-3) : service/installer-serveur.sh ne dit « Mots de passe coupés » que s'ils le sont, et ne s'arrête pas sans un
// mot quand « sshd -T » ne répond pas. Ces lignes du vrai script tournent ici avec un faux sshd et un faux systemctl, dans un dossier d'essai.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = readFileSync(new URL('../service/installer-serveur.sh', import.meta.url), 'utf8');
const lignes = (debut, fin) => { const a = SCRIPT.indexOf(debut), b = SCRIPT.indexOf(fin, a); assert.ok(a > 0 && b > a, debut); return SCRIPT.slice(a, b + fin.length); };

test('installer-serveur.sh : les ports SSH qu’il ouvre, et les mots de passe qu’il dit coupés', () => {
  const d = mkdtempSync(join(tmpdir(), 'audit14-ssh-')), outils = join(d, 'outils'), conf = join(d, 'conf'); mkdirSync(outils); mkdirSync(conf);
  try {
    const faux = (nom, corps) => { const f = join(outils, nom); writeFileSync(f, `#!/bin/bash\n${corps}\n`); chmodSync(f, 0o755); };
    const jouer = (corps) => { const r = spawnSync('/bin/bash', ['-c', `set -euo pipefail\narreter() { echo "ARRÊT : $*" >&2; exit 1; }\nf() {\n${corps}\n}\nf\necho FINI`], { encoding: 'utf8', env: { ...process.env, PATH: `${outils}:${process.env.PATH}` } }); return { code: r.status, dit: r.stdout + r.stderr }; };
    const ports = `${lignes('  local ssh_port;', '${ssh_port:-22}"')}\necho "[$ssh_port]"`;
    faux('sshd', 'echo "port 2222"; echo "x y"'); assert.match(jouer(ports).dit, /\[2222\]\nFINI/);
    faux('sshd', 'echo "port 22"; echo "port 2222"'); assert.match(jouer(ports).dit, /\[22, 2222\]\nFINI/);
    faux('sshd', 'exit 255'); assert.match(jouer(ports).dit, /\[22\]\nFINI/);
    const couper = lignes("    printf 'PasswordAuthentication no", 'avant de la fermer."').replaceAll('/etc/ssh/sshd_config.d', conf), regle = join(conf, '00-pays.conf');
    assert.ok(!couper.replace('ligne de /etc/ssh/sshd_config passe', '').includes('/etc/'), 'rien hors du dossier d’essai');
    faux('sshd', 'echo "passwordauthentication no"; echo "kbdinteractiveauthentication no"'); faux('systemctl', 'exit 0'); let r = jouer(couper); assert.match(r.dit, /Mots de passe coupés[\s\S]*FINI/); assert.ok(existsSync(regle));
    // Une ligne de sshd_config passe avant ce réglage : sshd l'accepte, et ne l'applique pas.
    faux('sshd', 'echo "passwordauthentication yes"; echo "kbdinteractiveauthentication no"'); r = jouer(couper); assert.equal(r.code, 1); assert.doesNotMatch(r.dit, /coupés/); assert.match(r.dit, /restent permis.*Include/);
    for (const [a, b] of [[255, 0], [0, 1]]) { faux('sshd', `exit ${a}`); faux('systemctl', `exit ${b}`); r = jouer(couper); assert.equal(r.code, 1); assert.doesNotMatch(r.dit, /coupés/); assert.match(r.dit, /restent permis/); assert.ok(!existsSync(regle), 'le réglage refusé est retiré'); }
  } finally { rmSync(d, { recursive: true, force: true }); }
});
