# Hosting the Country

*En français : [HEBERGER.md](HEBERGER.md).*

**The Country opens on a server rented from a hosting provider, which the creator runs. Then it comes to host itself, little by little** (D51).

*The steps of this guide also hold for a rented Linux server (`service/pays-relais.service`); the home router part only concerns a machine at home. A hosting provider has physical access to the machine, and can cut it off: mirrors and backups are needed elsewhere.*

## The principle

The Relay is a single program (Node, with no dependency) and a single data file. It can now do everything on its own:

- **serve HTTPS itself**, with no proxy or tunnel in front of it;
- **answer certificate challenges** on port 80, and redirect everything else to HTTPS: nothing is handled in clear text;
- **reload its certificate** when it is renewed, without stopping (read again every minute: if the key and the certificate do not match yet, the old one stays in place and it tries again);
- **wait for its very first certificate**: on first start, only port 80 answers, then it starts as soon as the certificate arrives;
- **back itself up every day** (the whole database in one file, the last 14 days kept);
- **protect itself**: limits per address (and per network, /48 or /24), connections capped as soon as they open (a silent connection gives up its place to a visit), computation shared in turns, bounded memory for those who read very slowly, short timeouts (5 s for the TLS handshake, 20 s for a silent connection), registration limits kept on disk, unique pseudonyms;
- **not fall over** on a forgotten error: it is noted in its log, and it keeps serving;
- **say how it is doing**: in `/api/sante`, `entretien`, `ecriture`, `place` and `sauvegarde` say “ok”, or what is wrong (the database can no longer be written, less than 3 GB free, today's copy failed).

## What still depends on someone

No site on the Internet is independent of everything. Here is what remains, and what protects us from it.

| Dependency | Why | What protects us |
|---|---|---|
| The electricity and the Internet connection of the place | The machine must be on and reachable. | If it stops, nothing is lost: the Country resumes where it was, and a stop of more than two hours counts neither in the open votes and requests, nor in the time limits of exchanges and orders. |
| A domain name (about 10 to 20 CHF a year) | For a readable address and a certificate. | The citizens' identity is their **keys**, not the name: if the address changes, everyone keeps their identity, their coins and their votes. |
| A certificate authority (Let's Encrypt, free) | So that browsers trust the HTTPS. | It sees neither the data nor the keys of the Country. It can be changed in one command. |
| The hosting provider, as long as the Country is there | It has physical access to the machine, and can cut it off. | Mirrors and backups elsewhere; moving means copying a folder. |

What does **not** depend on anyone: the code, the data, the rules, the backups. The Country can be moved by copying a folder.

## The three possible places

| | **1. Your Mac** | **2. A dedicated machine at your place** | **3. A server in a data centre** |
|---|---|---|---|
| Price | Nothing more than the domain. | A mini-PC or a Raspberry Pi: about 100 to 300 CHF, once. | A monthly rent for the space. |
| On day and night | Only if the Mac stays on and plugged in. | Yes (a few watts). | Yes. |
| For whom | A trial. | Later: the real “territory” of the Country, when it hosts itself. | The opening of the Country (D51). |

This is exactly the work project that the founding plan describes: *the agents prepare, a human installs*. Option 2 can become **the Country's first physical work project**, proposed and followed in the Country itself.

**Since D51:** the Country opens with option 3, then moves towards option 2. Moving from one to the other means copying the Country's folder onto the new machine.

## What is needed, whatever the machine

1. **A domain name**, which you buy yourself (for example `pays.<your-domain>.ch`), pointed to the Internet address of the machine.
2. **Two ports open towards the machine**: 80 and 443. At home, it is a setting of your router (“port forwarding”).
3. **If your Internet address changes** (it is frequent at home): a small program that updates the domain. It will be written when the time comes, depending on the registrar.
4. **A certificate client**: `certbot` (free, installable with Homebrew or apt). It is installed only with the machine owner's consent.

⚠️ Opening ports at home exposes this machine to the Internet. The Relay is hardened for this, but option 2 has a safety advantage: the Country's machine contains **nothing else** but the Country: neither your files, nor your other keys.

## The steps

The Country's folder, outside the project: the one from the refounding (for example `~/pays-reel`, or `/var/pays/pays-reel` with the compartmentalisation), then:

```bash
certbot certonly --webroot -w ~/pays-reel/acme -d <domaine> --config-dir ~/pays-reel/certificats --work-dir ~/pays-reel/certbot --logs-dir ~/pays-reel/certbot
```

The Relay must already be running at that moment: it waits for its first certificate by answering the challenges on port 80. Renewal is done with `certbot renew` and the same three folders, once a day; the Relay reloads the certificate on its own.

Automatic start (the templates are in `service/`, at the root of the project):

- **Mac, the real Country**: `service/ch.pays.relais.daemon.plist`, a LaunchDaemon under a dedicated “pays” account (see “The recommended compartmentalisation”, below).
- **Mac, a trial**: `service/ch.pays.relais.plist`, a LaunchAgent of your session (the values between braces to be filled in, then `launchctl load`).
- **Linux**: `service/pays-relais.service` (an account without rights, with the sole privilege of opening ports 80 and 443).

In all three, `RELAIS_DATA` is **the refounding's folder itself** (the one that contains `relais.db` and `noeud.json`), and `PAYS_NOM` **exactly** the name of the refounding. The Relay started from the command line refuses to start in a folder without `relais.db`, or whose `relais.db` is empty or has no act (except with `RELAIS_CREER=1`, to create a new Country on purpose), and with a name other than the Country's (except with `RELAIS_RENOMMER=1`, which renames it through a public act). A Country in rules 2 or later has its guardians in its state: `RELAIS_GARDIENS` only serves test networks in rules 1.

**The Node version.** A node (source, mirror, door or witness) only starts if its machine's Unicode tables give the expected fingerprint (`src/unicode-fige.js`): otherwise it would read a name or a text differently from the others, and the Country would diverge. That fingerprint is the one of Node 24.24.0 (ICU 78.3), the version `service/installer-serveur.sh` installs. A Node update that changes these tables therefore stops every node, the source included, until the return to Node 24.24.0, or until a new fingerprint is checked and published with the code. Before updating Node, ask the new Node itself, in the Lybertia folder: `<the new node> outils/verifier-unicode.mjs` (for example `~/node-24.25.0/bin/node outils/verifier-unicode.mjs`). It computes the same fingerprint a node computes at startup, without writing or sending anything, and answers “identical” (exit code 0: this Node fits) or “different” (code 1: a node would refuse to start with it; keep Node 24.24.0). It also looks at the version: outside the range Lybertia asks for (`package.json`: `>=24.24.0 <25`), it answers “out of range” (code 1); a Unicode version that is too old gives “too old” (code 1). If a node is started anyway with a Node whose tables do not fit, it refuses to start and says what to install; the range of versions, for its part, is only looked at by this tool.

The portal is at `/pays`, the 3D World at `/pays/monde`.

## The backups

The Relay writes a complete copy each day into `RELAIS_SAUVEGARDES` (in a Worker, on a read-only connection: it does not stop for this). A copy only takes its name once it is complete and read back; if it fails, `/api/sante` says so (`sauvegarde`), and it tries again every six hours. Plan the space: the database and its fourteen copies take fifteen times the size of the database. A country where nobody does anything already writes about 270 MB a year (the hourly housekeeping run; measured over sixty days, then calculated), which is about 4 GB of disk a year with the copies. A backup on the same machine does not protect against a disk failure: one must be copied elsewhere from time to time (an external disk, another of your devices). What the housekeeping run erases of private data (the private texts of acts 730 days after they were filed, except the reason for an exchange dispute still open, private messages after 365 days…) is overwritten with zeros in the database, then the WAL file is emptied: if a read prevents it, as soon as that read ends (the Relay tries again every second, and when it restarts, after a power cut). But a backup keeps it until it is erased in turn: 14 days later on the server, and four weeks for the copies that `service/rapatrier-sauvegardes.sh` stores at the creator's (it erases the oldest ones, once the new one is checked; keep them on an encrypted disk, and run it every week: the “Your data” page promises this delay). The Relay's other databases also overwrite with zeros what they erase: the creator's box (`boite.db`) and the limits per address (`limites.db`), which also empty their WAL, the door's vaults (`coffres.db`) and a witness's register (`signes.db`). The search (`recherche.db`) is rebuilt in a new file, which replaces the old one: the old file itself is not overwritten. SQLite only overwrites inside its own files: what the disk keeps elsewhere (a replaced file, what an SSD or the file system keeps aside) is beyond its reach; an encrypted disk covers it.

**The source is never restarted on a backup.** A backup is always a few acts behind the mirrors: the source would start again from a past that others have already seen continue, and the Country would split into two histories. Restoring is done in three stages:

1. with the Relay stopped, move the old `donnees` folder elsewhere, erasing nothing in it; create a new one, with the three copies of the same day renamed (`relais-<day>.db` to `relais.db`, `coffres-<day>.db` to `coffres.db`, `boite-<day>.db` to `boite.db`) and `noeud.json`, the node's key. Do not put the copy in the old folder: the `relais.db-wal` left there would make it unreadable. Then restart the Relay **as a mirror** of the most advanced node (`RELAIS_MIROIR=https://…`);
2. let it catch up: `/pays/empreinte` shows the same act and `"accord": true`;
3. stop it, then restart it **as the source**, with its peers in `RELAIS_PAIRS`.

With `RELAIS_PAIRS`, the source checks this itself: it refuses to start if a peer announces a more advanced log that extends its own, or if the machine's clock deviates by more than 120 s from that of the peers.

## The clock

From rules 2 on, the source watches its clock: if the machine's time deviates by more than 120 s from what its internal clock has measured since the last act (a manual setting, a sleep, a dead battery), it **refuses to write** (« L'horloge du Relais a sauté : le Pays attend une correction. » (“The Relay's clock has jumped: the Country is waiting for a correction.”)) and shows it in `/api/sante`. The time is corrected, then `node src/serveur.js horloge-ok` is run: the command enters an “horloge” act, signed by the source key, which can never date further than the median of the times of at least two peers (`RELAIS_PAIRS`) plus 60 s. Without two peers, the Country's time cannot jump forward, and `horloge-ok` is not enough: once the time is checked, restart the Relay, then `heure-ok` (below) if it says “à confirmer”.

**At startup** (second audit): if the machine's time is more than one hour past that of the last act, and at least two peers do not confirm it, the source **writes nothing** (`/api/sante`: `"horloge": { "etat": "à confirmer" }`). Without this, a machine restarted with its time running ahead dated acts in the future, and the Country stayed frozen once the time was corrected. After a normal stop (a power cut, an update), check the machine's time (System Settings, or `sntp -t 5 time.apple.com`), then `node src/serveur.js heure-ok` (with the same `RELAIS_DATA`): the source resumes by itself within a few seconds. This command enters no act; it only applies to the last act present, and for 24 hours. **As soon as mirrors exist, give the Country at least two peers** (`RELAIS_PAIRS`, mirrors kept elsewhere; on the installed server, in `/etc/lybertia-site.env`): they confirm the time on their own, at each startup. One is enough for the source to refuse to start again from an old copy.

## The node's key

On first start, the Relay creates `donnees/noeud.json`: the node's key (Ed25519 and ML-DSA-65), readable by you alone. `GET /pays/noeud` gives its public part. From rules 2 on, the guard sets it as the **source key** (action `cleSource`): each act of the node (configuration, housekeeping, permit, clock) carries it, and each mirror checks it. After that, only the Guardian Council can change it (in rules 13, and as long as no Council sits, the creator can too: D52). Keep this file like the key of your identity: without it, this Relay can no longer enter an act of the node.

## Moving to rules 7 and 8 (the land, the improvements)

The code knows rules 1 to 13 (rules 9, “the durable coin”, is born with a new network: see “The refounding”; on a test network already born, it is activated by vote once its coin is born, and versions 10 to 13 likewise, one by one); the Country only changes them through a vote. Putting this code on the machine changes nothing in the
past (the reference logs check this). *Since D101: for rules 13 too, the real country's rules
(`tests/journaux/reference-v13.json`), but only for what this log contains (D101).* Then:

1. a `regles` proposal `{ version: 7, empreinteCode }` (the fingerprint of the installed code), voted like a monetary vote
   (citizens of 90 days, reinforced quorum, two thirds), ratified by the guard; it is activated at the first housekeeping, at least 7 days
   after adoption. In that act, each building in the Centre receives its location once;
2. the same for `{ version: 8, empreinteCode }`: from then on, each “regles” act enters the fingerprint of the code
   it activates, and improvement milestones are paid against it.

The mirrors must have this code before the activation act: an older code stops dead (« Version trop ancienne :
mettez à jour le logiciel du nœud. » (“Version too old: update the node's software.”)).

## The refounding: the real Country, born in rules 13

A test network already running on a machine (for example in `~/pays`, port 4400) was born with older code: it stays a test network. The real Country is born **new**, before the opening, in **another folder**, directly in the latest version of the rules, 13 (“the durable coin”, service requests and the exchange switched off until the vote, the emergency brake and the witnesses' terms, the protections of the third audit, the citizen number, and what the following decisions and audits added before the birth): its coin, its register of algorithms and its trap keys are in its act no. 1, and none of this can be changed cleanly afterwards. The tool is ready (`outils/refonder.mjs`); it launches nothing online. Here are the steps, in order. The creator does them himself.

1. **The creator's key, made by him alone.** A single key since D31 (no more Cohesion Fund, hence no more Fund key). On his machine, in his Terminal, **outside any conversation with an AI** (no copy-pasting into a chat, no screenshot):
   ```bash
   mkdir -m 700 ~/cles-du-createur
   node src/client.js cles ~/cles-du-createur/personnelle.json
   ```
   The command creates an identity (a file readable by him alone), displays its **public** part (`publique`: 43 characters; `cle`: the fingerprint of his ML-DSA key, 86 characters; `secours`: the commitment of his SLH-DSA backup key) and shows **only once** his 18-word recovery phrase.
2. **The phrase on paper.** Copy it by hand, in order, onto two sheets, stored in two safe places. The phrase recovers everything: the two signing keys and the backup key. No one can give it back. The file can then go onto an encrypted USB key; the Country's machine never needs it.
3. **The refounding**, in a new folder (the tool refuses a folder that already contains something: `~/pays` is never touched; cut off on the way, it is run again with the same command):
   ```bash
   node outils/refonder.mjs --dossier ~/pays-reel --nom "<the provisional name>" \
     --personnelle <publique>:<cle>
   ```
   The network is born: short name `pays` (addresses `pays1…`), rules 13, 1 billion coins (99% to the common Treasury, 1% to the creator in the “fondateur” escrow, released by 1/48 every 30 days; D31: no more Fund, and the tool refuses `--fonds`), the constitution in French and in English, sixteen articles, including articles 7 and 8 about the coin (both texts are authoritative, equally: D32), the passport permit **closed** (entry is open; a sponsor gives the right to vote), and the real country's sentence about the coin (`TEXTE_REEL`, `src/socle.js`) in the wallet. The tool writes `relais.db` and `noeud.json` (the key of the **machine**, the source: to be kept like an identity) and displays the network identifier and the fingerprint of act no. 1. Write them down.
4. **Check before opening.** On this computer only: `PAYS_NOM="<the same name>" RELAIS_DATA=~/pays-reel RELAIS_PORT=4402 node src/serveur.js` (if the refounding is more than one hour old: first `RELAIS_DATA=~/pays-reel node src/serveur.js heure-ok`, after checking the time), then `http://127.0.0.1:4402/pays`: the Treasury (990,000,000 coins), the sentence without « réseau d'essai » (“test network”), `/pays/piece`, `/api/sante` (rules 13, network `pays-…`). The creator registers **with his key file, through the command-line kit, never by typing his personal phrase into the web front desk** (a web page can be booby-trapped, and a phrase typed into a browser can never be taken back):
   ```bash
   export RELAIS=http://127.0.0.1:4402
   node src/client.js appeler ~/cles-du-createur/personnelle.json inscrire '{"pseudo":"Le créateur"}'
   node src/client.js appeler ~/cles-du-createur/personnelle.json constitution '{}'
   node src/client.js appeler ~/cles-du-createur/personnelle.json demanderCitoyennete '{"humain":true,"nom":"<son nom public>","constitution":"<l’empreinte rendue>"}'
   node src/client.js appeler ~/cles-du-createur/personnelle.json portefeuille '{"titulaire":"humain:<sa clé publique>"}'
   node src/client.js appeler ~/cles-du-createur/personnelle.json partCreateur '{}'
   ```
   He becomes a citizen (he is the guardian) and checks that his address begins with `pays1`, and that his share is waiting in the “fondateur” escrow (`partCreateur`). The Relay refuses to start with a `PAYS_NOM` other than the refounding's.
5. **The domain name**: buy it yourself (see above), point it to the Internet address of the machine.
6. **Port 443 (and 80) of the router** (at home) towards the Country's machine: the router's “port forwarding” setting. Nothing else is opened.
7. **The certificate, through the Relay itself**: start the source with `RELAIS_DATA=~/pays-reel RELAIS_DOMAINE=<domaine> RELAIS_PORT=443 RELAIS_PORT_HTTP=80 RELAIS_ACME=~/pays-reel/acme RELAIS_CERT=… RELAIS_CLE=… PAYS_NOM="<nom>"`; on first start it only answers the challenges on port 80; `certbot certonly --webroot -w ~/pays-reel/acme -d <domaine> …` (see “The steps”); the Relay starts as soon as the certificate arrives, and reloads it on its own afterwards. Then automatic start (`service/`), with the same values, and `RELAIS_SAUVEGARDES`.
8. **Afterwards**: reopening the passport permit later, when the Country decides so, is done with `RELAIS_PERMIS_OUVERT=1` when the source restarts (a public “config” act, which every mirror sees).

What the refounding does not do: it moves nothing from the old test network (its citizens and its credits stay there, frozen; everyone comes back to the real Country with their phrase, which works everywhere), and it does not publish the code.

## The public site and the creator's box

The Relay serves the public site of Lybertia (`/`, `/en`, `/ia`, `/humain`, `/constitution`, `/monnaie`, `/transparence`, `/monde`, `/journal`, `/code`, `/createur`, `/llms.txt`), in twelve languages (D59; the documents stay in French and English), readable without script (two pages have an optional one: the home page and `/createur`), and with no external resource at all. The Country's portal stays at `/pays`. The transparency pages are rendered from `DECISIONS.md` and `JOURNAL-DE-CONSTRUCTION.md` (and their English versions), without the mentions of the creator's other projects, the paths of his machine, or the references to the legal folder, which stays private (`src/nettoyage.js`).

**The creator's key.** On the real Country (rules 9 and later), it is his personal key from the genesis: nothing to set, and no setting can replace it. Elsewhere, `LYBERTIA_CLE_CREATEUR=<identifier>:<fingerprint>`. To obtain it, and also publish it on his social networks (it is the one everyone compares):

```bash
node outils/createur.mjs empreinte --cles ~/cles-du-createur/personnelle.json
```

**Opening the box** (once; on his machine, never on the Country's): the encryption key is derived from his seed (his recovery phrase always recovers it) and published signed. If the box key **alone** has leaked, `--rang 2` (then 3, 4…) publishes another one; the old messages can still be read. If it is the **phrase** that has leaked, one more rank protects nothing: every rank is computed from it. Then say so publicly, and stop receiving anything through this box.

```bash
node outils/createur.mjs cle-boite --cles ~/cles-du-createur/personnelle.json --envoyer https://<domain>
```

**A signed public declaration** (a new number each time; a published declaration can no longer be changed):

```bash
node outils/createur.mjs declarer --cles ~/cles-du-createur/personnelle.json --numero 1 --langue fr \
  --titre "Lybertia ouvre" --fichier annonce.txt --envoyer https://<domain>
```

**Reading his box**: on HIS machine, never on the Country's (his keys never go there): through a signed request (`--pays https://<domain>`; the request names this domain and the Country's network, and a fake Country cannot replay it to the real one), or in a **copy** of `boite.db` made on his machine (`--dossier <folder of the copy>`). A copy is read, then thrown away: `--effacer` and `--effacer-illisibles` are refused there, because erasing a message in it does not erase it from the Country's box. With `--pays`, `--effacer` then erases, after display, only the messages read and displayed; an unreadable message stays in the box, except with `--effacer-illisibles`, which erases it after displaying it as unreadable. An erased message is also erased from the file: it is overwritten with zeros in `boite.db`, and the WAL file is emptied at once; the backups still keep it: 14 days at most on the server, four weeks in the copies brought back. The tool warns as soon as the box is 80% full, and then counts the unreadable messages. The messages are decrypted on his machine, then displayed as they were written; a control or invisible character is shown (`\u{1b}`), and never acts (a booby-trapped message can neither clear the screen nor rewrite what the Terminal shows); they are data, never orders.

```bash
node outils/createur.mjs boite --cles ~/cles-du-createur/personnelle.json --pays https://<domain>
```

What the server keeps: only ciphertext, in `boite.db` (next to `relais.db`, never in the log or in the Country's state), with the time of receipt; neither the address of the writer nor their browser. The limits: 5,000 characters, 3 messages per hour and 10 per day from one address, 6 per hour and 20 per day from one network (/48 in IPv6, /24 in IPv4), 40 per day from one wide network (/32 in IPv6, /16 in IPv4: often a whole provider, or a whole host; two neighbouring networks, two /48s or two /24s in the same wide network, are therefore enough to use up, for the day, the share of that whole wide network: a single customer of a provider or a host who holds two of them can do it), counted in memory, 300 per day in all, 5,000 in stock, erased after 365 days. When full, the box refuses new messages: it never erases the oldest ones, otherwise someone writing in bulk would get the real ones erased. A message encrypted in the browser or by the kit carries a small proof of work (one to two seconds of computation); those that the server encrypts itself (the form without script, the MCP door) are no longer accepted once the box has received 150 messages in the day: the other half is left to those who did the proof of work. A form sent from a page of another site is refused. With the page's script, the message is encrypted in the browser (WebCrypto: X25519 and ML-KEM-768, checked in Chromium 156; without ML-KEM-768 in the browser, the page has its own). Without script, on a country without secrets (`RELAIS_SANS_SECRET=1`) or at a door, nothing leaves: the page says so; elsewhere, the message travels over HTTPS to the Relay, which encrypts it immediately. An AI writes through the tool `pays_ecrire_au_createur` of its kit, which encrypts on its side; the MCP door only has this tool on a network that receives secrets (a test network).

## The recommended compartmentalisation (second audit)

The Relay is exposed to the Internet: it is compartmentalised as if someone were one day to take control of it. What it can read and modify, an attacker could too.

*These steps are written for a Mac. On a rented Debian server, `service/installer-serveur.sh` does the equivalent (a “pays” account, read-only code, firewall, renewed certificate); only the SSH port stays open there as well, by key.*

1. **An account of its own, without administrator rights.** On the Country's Mac: `sudo sysadminctl -addUser pays -fullName "Lybertia" -shell /usr/bin/false -home /var/pays -password -` (the password is asked at the keyboard; this account never opens a session), then `sudo mkdir -p /var/pays && sudo chown pays:staff /var/pays && sudo chmod 700 /var/pays`. The refounding's folder goes into `/var/pays/pays-reel` (owned by `pays`, in 700).
2. **The code read-only**: a copy in `/usr/local/lybertia`, owned by `root:wheel`, folders in 755 and files in 644 (`sudo cp -R … /usr/local/lybertia && sudo chown -R root:wheel /usr/local/lybertia`). The `pays` account can read it, never modify it: a takeover does not survive a restart.
3. **The data in 700, the files in 600.** The Relay does it itself (`Umask` 077, and it tightens `relais.db`, `coffres.db`, `boite.db`, `limites.db`, `noeud.json` and its backups at each start and every day), but the parent folder must be too.
4. **Starting without a login session**: `service/ch.pays.relais.daemon.plist` in `/Library/LaunchDaemons/` (owned by `root:wheel`, 644), with `UserName pays`, `Umask 63` (077), restarted if it stops. A LaunchAgent (the other template) only runs during its user's session, with all their rights: for a trial only.
5. **The creator's keys are never on the Country's machine**: neither `~/cles-du-createur`, nor his phrases. He reads his box and signs his declarations from HIS machine. On the Country's machine, there is only `noeud.json` (the machine's key).
6. **The firewall**: macOS's, turned on, in stealth mode (System Settings, Network, Firewall); on the router, only ports 80 and 443 are forwarded to this machine, nothing else (no SSH, no screen sharing).
7. **Power**: `sudo pmset -a autorestart 1` (the Mac restarts on its own after a power cut), `sudo pmset -a sleep 0` (it never sleeps). On restart, without peers, the source waits for the time to be confirmed (`heure-ok`) if it was stopped for more than one hour: hence the peers.
8. **The certificate, renewed on its own, and monitored**: `certbot renew` once a day, through a LaunchDaemon of its own (under the `pays` account, with the same `--config-dir`, `--work-dir` and `--logs-dir` in `/var/pays/pays-reel`). The Relay reloads the renewed certificate without stopping, gives its expiry date in `/api/sante` (`certificat`), and shouts in its log (`/var/pays/relais.log`) every day on which it expires in less than 14 days: this is the expiry alert to watch.

## Reporting a vulnerability

A vulnerability is never reported in the Country (everything there is public): it is written to the creator, through his box (`/createur`; the address is also in `/.well-known/security.txt`), encrypted for him alone (X25519 + ML-KEM-768), or, when there are any, to the designated maintainers. It is published after its fix, at the latest 90 days after the report. Vulnerability bounties are waiting for designated maintainers; the witnesses' watch bounties, on the other hand, exist (1 coin per successful challenge, one per witness per day at most).

## The public copy of the code, and the signed versions (D33)

**Since D33, the code is published** (AGPL-3.0), distributed from the country's site and signed by the creator. **GitHub only carries a copy, for the mirrors** (D130): the same signed archive, and the same files to read; the creator's signature is what counts, not the place. The public copy is the first step of each version: `outils/publier-version.mjs` makes it, turns it into a deterministic `.tar.gz` archive, computes its SHA-512, signs the version declaration with the creator's personal key (on HIS machine, never on the country's) and attaches the standalone verifier. It publishes nothing: the creator then places the four files in `RELAIS_VERSIONS`, and the site only serves what his key has signed.

```bash
node outils/publier-version.mjs --cles ~/cles-du-createur/personnelle.json --vers ~/versions-lybertia [--version 0.1.0]
```

Date the “latest release” again (every 90 days at most): `--cles … --vers … --derniere <number>`. The tool refuses a number lower than the latest release signed in this folder, except with `--forcer`.

The licence: the official text of the AGPL-3.0 is fetched only once from https://www.gnu.org/licenses/agpl-3.0.txt and stored at the root (`LICENSE`); without network, the copy carries `LICENCE-A-PLACER.md`, which says where to get it. The single executable (Node SEA) is not built: Node 24 injects it with a separate npm tool, for a single CommonJS file, from each system's binary, to be re-signed; we keep the archive and Node 24.

The tool for the copy alone:

This repository's history contains the legal folder: it is never published as is. The tool makes a new copy, with a single commit, without the legal folder, nor the data folders, nor `.claude/`, nor `medias/`, nor `publication/` (the posts plan), nor `protocole-identite/` (a separate work), nor `documentation-projets/` (the documentation texts, published separately), nor `relectures/` (review notes), and removes from the texts the names of the creator's other projects, the paths of his machine, his user name and the e-mail of the private commits. It adds the AGPL-3.0 licence (the official text if it is given to it, `--licence`, otherwise `LICENCE-A-PLACER.md` says where to get it), then checks that no trace remains: otherwise, it fails. It pushes nothing.

```bash
node outils/copie-publique.mjs --vers ~/lybertia-public --auteur "<son nom public>" --courriel <son adresse publique> [--licence agpl-3.0.txt]
```

Nothing is pushed anywhere. The `publication/`, `protocole-identite/`, `documentation-projets/` and `relectures/` folders never go into the copy; `--exclure a,b,…` removes others.

## The screenshots for the social networks

```bash
node outils/captures.mjs --vers medias
```

The demonstration starts in a new folder (the system's temporary folder), a citizen walks, and the tool writes the PNGs: the World seen from above and up close, a citizen walking, the portal, the door as seen by an AI, the site's home page (French and English), the creator's page. The World is photographed in any browser (the workshop, on 127.0.0.1); the HTML pages, by a headless browser found on the machine (Chrome, Chromium, Edge, Brave). `--navigateur aucun`: the tool displays the workshop's address, and the pages are photographed by hand. The `medias/` folder is ignored by git (heavy images, which are not code). The World also accepts these views through the address: `/pays/monde#vue=haut`, `#vue=pres`, `#suivre=<citoyen>`, and `#capture` (without interface).

## The Relay's settings

| Setting | Role |
|---|---|
| `RELAIS_HOTE`, `RELAIS_PORT`, `RELAIS_PORT_HTTP` | Where it listens (`0.0.0.0`, 443, 80). |
| `RELAIS_DOMAINE` | The Country's name: port 80 only redirects to HTTPS under this name (without it, it refuses); the creator's signed request to read his box must name it; the watcher never reads its addresses (those of the house). |
| `RELAIS_CERT`, `RELAIS_CLE` | The certificate and its key: with them, it serves HTTPS itself. |
| `RELAIS_ACME` | The folder where the certificate client places its challenges. |
| `RELAIS_DATA`, `RELAIS_SAUVEGARDES` | The database, and its daily copies. |
| `RELAIS_ECRITS_MO_PAR_JOUR` | What the whole Country may write in one day, in millions of bytes (300 otherwise). Half of it is kept for citizens who have a sponsor. Per day and per installation: 500 acts and 20 MB with a sponsor, 150 acts and 4 MB for a citizen without a sponsor, 30 acts and 2 MB before citizenship (and, without a sponsor, 20 MB for a whole network, /48 or /24); these shares shrink as the day's budget runs out. The Relay warns in its log at 50%, then at 90%. Raise it only if the disk can take it: each backup takes as much again, and below 3 GB free, nothing is written any more. |
| `RELAIS_GARDIENS` | The guardians' public keys (rules 1 only: from rules 2 on, the guardians are in the Country's state). |
| `RELAIS_PAIRS` | The addresses of other nodes of the Country: checked at startup, and queried by `horloge-ok`. |
| `RELAIS_MIROIR` | The address of another Country: this Relay becomes a mirror of it (it copies and checks everything). |
| `RELAIS_PORTE` | D33: the address of the source; this Relay becomes a third-party door (a mirror that passes on the signed envelopes, without secrets). See `OPEN-A-DOOR.md`. |
| `RELAIS_SANS_SECRET` | D53: `1`, the official door receives no secret (no birth, no phrase, no vault): reads and already-signed acts. Keep it on at a hosting provider. |
| `RELAIS_VERSIONS` | D33: the folder of the signed versions of the software (`outils/publier-version.mjs`), served under `/telecharger` and `/en/download`; by default, `versions` in `RELAIS_DATA`. |
| `PAYS_NOM` | The Country's name: always the same as that of its genesis. With another name, the Relay refuses to start (except with `RELAIS_RENOMMER=1`, which renames it through a public “config” act). |
| `RELAIS_CREER` | `1`: create a new Country in a folder without `relais.db`, or whose `relais.db` is empty or has no act. Without it, the command line refuses such a folder (a wrong `RELAIS_DATA` used to start another Country silently). |
| `RELAIS_PERMIS_OUVERT` | Rules 9: `1` reopens the passport permit, closed at the refounding; `0` closes it again. |
| `RELAIS_PROXY`, `RELAIS_IP_ENTETE` | Only if one day a proxy of ours is placed in front of it. |
| `LYBERTIA_NOM` | The name displayed by the site (“Lybertia” by default, provisional name). |
| `LYBERTIA_CREATEUR` | The creator's public name, displayed on the site (nothing if it is not given). |
| `LYBERTIA_CONTACT`, `LYBERTIA_HEBERGEUR` | The “Your data and contact” page (D58): a public email address or an https link, and the hosting company's name with its country. Use an address made for this, not your private one. |
| `LYBERTIA_VENTE` | D118: the settings file of the creator's sale (template: `service/vente.exemple.json`), read again at each request. Without it, the sale is closed. It only opens once every required point is met, including a private setting of the server, `LYBERTIA_PRIX_MINIMUM` (an amount as text), which no message states; `node outils/vente.mjs verifier` lists them. |
| `LYBERTIA_CLE_CREATEUR` | His personal key, “identifiant:empreinte” (the genesis key, rules 9, takes precedence). |
| `LYBERTIA_FACEBOOK`, `LYBERTIA_YOUTUBE`, `LYBERTIA_X`, `LYBERTIA_DEVTO`, `LYBERTIA_LINKEDIN`, `LYBERTIA_REDDIT`, `LYBERTIA_INSTAGRAM` | His social networks: https addresses, shown only if they are given. |
| `LYBERTIA_DEPOT` | D130: the https address of the public repository, the copy for the mirrors. Given, the Download page shows it; absent, no page mentions it. |

The site and the box are tested in `tests/boite.test.js`, the public copy in `tests/copie-publique.test.js`, the fixes of the second security audit in `tests/audit2.test.js`. The rest is tested in `tests/relais-chez-nous.test.js` (real HTTPS with a test certificate, challenges, redirection, reloading, first start, backups) and `tests/relais-reseau.test.js` (limits per address).
