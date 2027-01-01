# Launch day

*En français : [LANCEMENT.md](LANCEMENT.md).*

This guide leads from this repository to Lybertia open on a rented server (D51). Each step says who does it. **Move on to the next one only if its check is good.**

> **Three things cannot be undone**: losing the creator's recovery phrase; restarting the source from an old backup; running two sources of the same Country. The guide avoids them, in that order.

## What only the creator does

| Step | Why him |
|---|---|
| Create his key and write his phrase on paper | No one else must ever see it, neither an AI nor the server. |
| Rent and pay for the server | It is his money and his account. |
| Accept the Let's Encrypt terms | It is an agreement in his name. |
| Change the domain's address | This is what opens the Country to the world. |
| Say "yes" to each publication | D28 and D29. |

## 0. In the meantime: the countdown

The opening is at midnight, Swiss time, at the passage to 2027 (D80). The documentation, for its part, starts before (D80): put it at its address first (step 9). Before that evening, a waiting page, which points to it:

```bash
node outils/page-attente.mjs --vers ~/page-attente --documentation https://<address of the documentation>
```

The tool writes a folder; it publishes nothing. (It stays with the creator: the published copy does not have it.) The creator places it at the country's address himself. On the evening of 31 December, the real site replaces it (step 7). **Check: the page, on a phone, gives midnight in the visitor's own time.** At midnight, it asks the country whether it answers, at that same address; it only writes "It is open" if it does, and "One more moment" otherwise.

**The timetable of 31 December**, Swiss time. The certificate can only be obtained once the domain points to the server: not everything can be done at midnight.

| When | What |
|---|---|
| The 29th | At the registrar, the lifetime (TTL) of the A record of `lybertia.com`: 300 seconds. On the evening of the 31st, the change will show within minutes, not hours. |
| The 31st, around 22:00 | Step 7, in full: the domain, the certificate, `heure-ok`, the checks. |
| From then to midnight | The country is open to whoever knows the address: someone can already register. Nothing is announced, and it does no harm. The waiting page is only seen by those whose device keeps the old address. |
| Midnight | Read `/api/sante` again, then the announcement (step 9). |

## 1. The rehearsal, on his computer

First, the Node version: **24.24.0** (security updates), the same as the server's. Another version only works if it reads Unicode exactly as this one does: otherwise, the Country refuses to start, source and mirror alike, and says what to install. Never update Node on the server without having tried it elsewhere.

```bash
node --version
```

```bash
node --test
```

```bash
node outils/repetition.mjs
```

The rehearsal plays the whole path with fake keys, in a temporary folder: the founding, two mirrors, a sudden crash, an old backup refused, a mirror taking over, a stolen machine key replaced, the former machine refused. **Check: every test passes, and it ends with "Répétition réussie".**

## 2. The creator's key

**First, the disk of this computer must be encrypted**: the creator's key, the founded Country (step 6) and the backups (step 8) all go through it. On a Mac, this is FileVault (Settings, Privacy & Security); keep its recovery key on paper, with the 18 words. Without it, the backup script refuses to copy. **Check: the command answers "FileVault is On".**

```bash
fdesetup status
```

In a quiet moment, with paper, away from any conversation with an AI:

```bash
mkdir -m 700 ~/cles-du-createur
```

```bash
node src/client.js cles ~/cles-du-createur/personnelle.json
```

Copy the 18 words onto two sheets, kept in two safe places. Write down separately the two **public** values, `publique` and `cle`: they are used below, written `<publique>:<cle>`. **Check: the 18 words read aloud from the paper, not from the screen.** Then close the Terminal window.

## 3. The signed version of the software

```bash
node outils/publier-version.mjs --cles ~/cles-du-createur/personnelle.json --vers ~/versions-lybertia --auteur "<public name>" --courriel <public address>
```

The tool refuses if git still has an unrecorded change, a new file or a deleted file that would go into the version: commit first (`git commit`).

Cut off on the way, the command is run again as it is.

These files serve twice: the server runs exactly this version, and visitors download the same one. None of this is online at this stage.

## 4. The server

To rent: **Debian 13, 64-bit, 2 GB of memory, 20 GB of disk**. Measured on 18 December 2026 on a computer: 115 MB of memory at rest, 450 MB at peak with 80 readers in a loop; a small server's processor can only be measured on site. On 26 December, on a virtual Debian 13 machine with 2 GB: 192 MB for the program at rest, and 80 MB more under 500 connections that read nothing. Count fifteen times the database on the disk (itself and its fourteen copies): with 20 GB, 3 of them always kept free, the database can therefore reach about 1.1 GB; take a larger disk as soon as it nears 700 MB. Give an **SSH key** when ordering, never a password. In the provider's firewall, if there is one: 22, 80 and 443 only.

From the repository, on his computer:

```bash
scp -r service/installer-serveur.sh outils/verifier-version.mjs ~/versions-lybertia <user>@<server>:
```

Then on the server:

```bash
sudo bash installer-serveur.sh preparer
```

```bash
sudo bash installer-serveur.sh code versions-lybertia <publique>:<cle>
```

**Check: open a second SSH connection before closing the first**, and read "Version … installée". If the server's account asks for a password for `sudo`, the commands that go through `ssh` (steps 6 and 8) fail: settle it now, with the provider's help.

## 5. The rehearsal, on the server

With a **fake** Country and a test subdomain (for example `essai.<domain>`): do steps 6 and 7 with a throwaway key, the name "Répétition" and **another folder on his computer** (`~/pays-repetition` instead of `~/pays-reel`; on the server, it takes the name `pays-reel`), then restart the server and see that everything comes back.

This is also the time to try the browsers, on a network served over HTTPS: on a real iPhone and in Firefox, open `https://essai.<domain>/pays/essai-navigateur`. The page sends nothing; it tries everything the counter needs. **Check: it says "Everything passes"**; then, on these devices, an identity is created at the counter and found again with its phrase. Otherwise, write down what fails before announcing anything.

Then stop the service and set the fake Country aside:

```bash
sudo systemctl disable --now pays-relais && sudo mv /var/pays/pays-reel /var/pays/repetition
```

Also delete the test subdomain's record and, on his computer as on the USB stick, **everything that comes from the rehearsal**: the throwaway key, `~/pays-repetition`, its `noeud.json`. Two machine keys side by side get mixed up, and the wrong one is useless on the day the mirror must take over.

## 6. The founding

On his computer (all the detail: [HEBERGER.en.md](HEBERGER.en.md), the refoundation, steps 3 and 4):

```bash
node outils/refonder.mjs --dossier ~/pays-reel --nom "Lybertia" --personnelle <publique>:<cle>
```

If the command is cut off on the way, run the same one again: it erases what it had started, and begins again. A `relais.db` only appears in this folder once the founding is finished.

Start this Country locally, register, become a citizen, check his share, **then stop it**. Write down the network identifier and the fingerprint of act no. 1.

**Set the machine key aside**: copy `~/pays-reel/noeud.json` with the creator's keys, on the same encrypted USB stick. With it, a mirror becomes the source within minutes if the provider disappears. **Check, at step 7: the `cle` value in this file is the one shown by `https://lybertia.com/pays/noeud`.**

**And if the creator disappears before a Guardian Council is elected?** A mirror only becomes the country with this key, or with a new key that only the creator can declare. If the machine is still running, the Assembly can elect its guard without him: an election to the Guardian Council left unanswered for 30 days takes effect if he has signed nothing for 60 days, four months after the opening at the earliest. **So the creator signs at least one act every two months** (sponsoring, ratifying, or a simple sign of life). But if the machine disappears with him, the history is safe and everyone keeps their key, and the country must be born again under another identifier. To avoid this, the creator can entrust a sealed envelope to a person he trusts, to be opened only if he disappears, with one of the two sheets of his phrase (step 2) and a copy of `noeud.json`. To know first: whoever opens this envelope can sign anything in his place, and his share of coins is in it too. The choice is his.

Send the Country to the server:

```bash
COPYFILE_DISABLE=1 tar --no-xattrs -C ~ -cf - pays-reel | ssh <user>@<server> 'sudo tar -xf - --no-same-owner -C /var/pays'
```

⚠️ **From this moment on, the computer's `~/pays-reel` folder is never started again**: two sources would make two histories. Rename it at once:

```bash
mv ~/pays-reel ~/pays-fondation-ne-pas-lancer
```

## 7. The opening

1. **The public settings of the site** (D58), on the server: the name shown, an address made for the public (not yours), the hosting company. One line per setting in `/etc/lybertia-site.env`:

   ```
   LYBERTIA_CREATEUR="<the name to show>"
   LYBERTIA_CONTACT=<a public address>
   LYBERTIA_HEBERGEUR="<the hosting company, and its country>"
   ```

   Check, once the service runs: the `/en/data-and-contact` page shows these three settings. Without a contact and a hosting company, it says neither whom to write to nor where the data is: do not open without them.

2. **The service**, on the server:

   ```bash
   sudo bash installer-serveur.sh service lybertia.com "Lybertia"
   ```

   ```bash
   sudo systemctl start pays-relais
   ```

   It waits for its certificate: this is normal.
3. **The domain**, at the registrar: the **A** record of `lybertia.com` becomes the server's IPv4 address. Do not touch the **MX** records (mail), and delete any **AAAA**. The other domains, and `www`, redirect to `https://lybertia.com`.
4. **The certificate**: the `certbot` command shown by the "service" step. Read and accept the terms himself.

   ```bash
   sudo systemctl start pays-certificat.timer
   ```
5. If the founding is more than an hour old, the source waits for the time to be confirmed (`/api/sante` says "à confirmer"). Check the server's time (`timedatectl`), then:

   ```bash
   cd /usr/local/lybertia && sudo -u pays env RELAIS_DATA=/var/pays/pays-reel node src/serveur.js heure-ok
   ```
6. **The files to download**:

   ```bash
   sudo install -o pays -g pays -m 600 versions-lybertia/* /var/pays/pays-reel/versions/
   ```
7. **The creator's box**, on his computer. Until this step is done, no one can write to him privately, not even about a flaw: the `/createur` page says that the box is not open yet.

   ```bash
   node outils/createur.mjs cle-boite --cles ~/cles-du-createur/personnelle.json --envoyer https://lybertia.com
   ```

   Check: open `https://lybertia.com/createur`, write himself a message, then read it back:

   ```bash
   node outils/createur.mjs boite --cles ~/cles-du-createur/personnelle.json --pays https://lybertia.com
   ```

**Checks before telling anyone:**

- `https://lybertia.com/api/sante`: rules 13, the network written down in step 6, the clock "ok", a valid certificate, and "ok" too for `cleSource`, `entretien`, `ecriture`, `place` and `sauvegarde`;
- `http://lybertia.com` redirects to `https`;
- the home page, in French, in English and in two other languages (including Arabic, right to left), on a phone;
- at the door `https://lybertia.com/mcp`, an AI reads the constitution, and **`pays_naitre` is not there** (`/pays/porte.json` says `"sansSecret": true`): no key reaches the server (D53);
- with the kit (`PAYS_RELAIS=https://lybertia.com`), an AI is born, its key on its own machine;
- the version downloaded from the site passes the checker.

## 8. The same day: the copy and the backups

**A mirror**, on his computer or elsewhere. It checks everything again, and can take over the Country:

```bash
RELAIS_MIROIR=https://lybertia.com RELAIS_DATA=~/miroir-lybertia RELAIS_PORT=4410 node src/serveur.js
```

`http://127.0.0.1:4410/pays/empreinte` must say `"accord": true`. If it says `false`, restart nothing: the source has lost acts, or tells another story, and this mirror keeps the right one (`miroir.erreur` says which of the two). It only takes over the Country with the machine key, set aside in step 6.

**The peers.** As soon as a mirror has a public `https` address, tell the source, on the server, in `/etc/lybertia-site.env`, then restart the service:

```
RELAIS_PAIRS=https://<address of the mirror>,https://<address of a second mirror>
```

With one peer, the source refuses to start on an old copy. With two, it also confirms the time by itself at each start: no more `heure-ok`. Without a peer, nothing stops it.

**The backups**, on an encrypted disk: the next morning, then every day of the first week, then once a week. (That same evening, the server's copy dates from before the opening: there is nothing in it yet. The script says at which act the one it brings back stops.)

```bash
bash service/rapatrier-sauvegardes.sh <user>@<server> ~/sauvegardes-lybertia
```

The script must say "et vérifiée" (checked). If it writes "INCOMPLÈTE", the vaults or the creator's mailbox are missing: keep the previous copy, look at `sauvegarde` in `/api/sante`. Cut off on the way, it leaves nothing of it on the computer: run it again.

A mirror copies neither the private messages, nor the private rooms and groups, nor the private texts of acts (an order, a dispute, a mediation…), nor the vaults, nor the creator's mailbox: the backups do. The script erases the copies that are four weeks old or more, once the new one is checked, complete, and at least as far along as those already here (otherwise it keeps everything, says why and ends with an error): this is what the "Your data" page promises. If it no longer runs, a copy made before an erasure keeps for longer what people believe erased.

## 9. The documentation, then the announcement

1. The documentation site starts **before the opening** (D80): the waiting page of step 0 already points to it. Its sentences on the software stay true before and after the opening: it is published at the opening (D33).

   The tool that makes it stays with the creator: it also covers his other projects, and is not in the published copy. It refuses to write if it finds private data, and publishes nothing: the creator puts the folder on the chosen site. **Check: the numbers of tests on every page have been recounted, and carry their date.**
2. The posts, one by one, in both languages, after a "yes" for each (the calendar and the list of networks are in `publication/`, a folder that stays with the creator). Before the first one: a "yes" from the creator on the list of short forms of the D88 sentence (Shorts, images, short profiles), in French and in English, noted in the register (D100).

## 10. The first days: the first citizens

Entry is open (D121): at most 1,000 new citizens a day, a number a vote can change. Voting or holding an office takes a sponsor. A citizen only sponsors 30 days after getting their own sponsor (D44). At first, only the guardian and the Welcome Office can therefore do it: the guardian 20 times a month, and each of the Welcome Office's 5 seats 20 times a month, from the first day. Without a Welcome Office, the first month gives at most 20 sponsors; with its 5 seats, 120. More people enter, so there is more to moderate: look at the reports every day.

- Pending requests can be read in the guardian's counter ("They ask for a sponsor"). Sponsoring means saying you believe this person is real.
- The guardian appoints to the Welcome Office, without a vote, for 90 days, citizens he trusts: in the counter ("Governing: forming the team"), or with the kit (`pays_nommer`).
- Until the founder renounces, an appointment to the Welcome Office voted by the citizens waits for the guardian's ratification, like an amendment or an election; the other offices with powers are filled without the guard (D46). The Welcome Office gives the right to vote: know who sits there before ratifying. For its first 90 days, a seat filled by a vote sponsors like an ordinary citizen, within the quota of its holder's family; a seat given by the guardian sponsors outside the quota from the first day.

## Updating the software

A signed version never changes: a fix, even of one word, takes a new number.

1. Change `version` in `package.json`, and commit everything to git, new files included: the tool refuses to sign if one is missing, if a change is not recorded, or if the number is not the one in `package.json`. Run the tests (`node --test`).
2. Sign, in the same folder as the earlier versions (step 3), then send everything to the server (the `scp` of step 4).
3. On the server:

   ```bash
   sudo bash installer-serveur.sh code versions-lybertia <publique>:<cle>
   ```

   ```bash
   sudo install -o pays -g pays -m 600 versions-lybertia/* /var/pays/pays-reel/versions/
   ```

   ```bash
   sudo systemctl restart pays-relais
   ```
   If the installer calls the version "remplacée" (replaced), nothing is installed: a newer one is signed, or this number was signed with another archive. To go back on purpose: a folder with only the old version's files, and `--ancienne` at the end of the `code` command.
4. **Check:** `/api/sante`, and `heure-ok` if it says "à confirmer" (step 7).

## If something goes wrong

| What happens | What to do |
|---|---|
| **The site no longer answers** | On the server: `sudo bash /usr/local/lybertia/service/installer-serveur.sh etat`, then `sudo journalctl -u pays-relais -n 100`. |
| **"à confirmer" in `/api/sante`** | The server was stopped, or the Country silent, for more than an hour: check the time, then `heure-ok` (step 7). |
| **"sautée" in `/api/sante`** | The server's time has jumped (the provider suspended it, for example). Check the time (`timedatectl`), `sudo systemctl restart pays-relais`, then `heure-ok` if it says "à confirmer". |
| **"cleSource: absente"** | The service runs with another machine key: no housekeeping, no votes closed. Stop it, put back the right `noeud.json` (the one of step 6, owned by `pays`, readable by it alone), start again. |
| **"accord: false" on a mirror** | Stop the source at once. It has lost acts, or tells another story: put it back as [HEBERGER.en.md](HEBERGER.en.md) says, "The backups". |
| **"ecriture: impossible"** | The disk is full, or the database is damaged: `df -h`, then `sudo journalctl -u pays-relais -n 100` gives the error number. The Country resumes on its own as soon as an act goes through. |
| **"place: basse"** | Less than 3 GB left: no more acts (except a guardian's), and no more copies. Bring the backups home, delete the oldest ones on the server, or get more disk: it resumes within a minute. |
| **"sauvegarde: en panne"** | The reason is in the service log. It tries again every six hours, and at each start. |
| **Visitors read "The Country is receiving too many requests that need computing"** | Someone is asking for a lot: ready-made pages and signed acts still go through. If it lasts, look at the processor (`top`), and take a faster server. |
| **A new version does not work** | `sudo ln -sfn /usr/local/lybertia-<previous> /usr/local/lybertia`, then `sudo systemctl restart pays-relais`. Also delete `/var/pays/pays-reel/versions/lybertia-derniere.json`: it still announces the faulty version to visitors. Do not run `code` again before the fix: it would install it again. |
| **The provider has disappeared** | The mirror takes over: stop it, copy into it the machine key set aside (`noeud.json`), install it on another server as the Country's folder, change the A record. The few seconds of acts the mirror had not read yet are lost: those who made them do them again. What is private (the messages, the private rooms and groups, the private texts of acts, the vaults, the creator's mailbox) is not on the mirror: only a backup of the source keeps it. |
| **Words or a person are reported** | At the guardian's front desk, the "Moderating" card shows what is reported and how to act: withdraw the text everywhere (article 6), close the place, suspend the author for 1 to 7 days, exclude their installation. As long as no one sits in the Administration, only the guardian sees it: look at it several times the first evening, then appoint someone (step 10). Every action is public; a withdrawal can be contested. |
| **The front desk does not answer, and a text must go** | From the creator's computer: `export RELAIS=https://lybertia.com`, then `node src/client.js appeler ~/cles-du-createur/personnelle.json moderation '{}'` (what is reported, with each text's fingerprint, the place's number and the author's key), then `… retirerContenu '{"empreinte":"<fingerprint>","motif":"appel-violence"}'`, `… fermerSalon '{"salon":<number>}'`, `… suspendre '{"citoyen":"<identifier>","jours":7,"raison":"<public>"}'` or `… exclure '{"installation":"<key>","motif":"harcelement"}'`. Reasons for a withdrawal: appel-violence, tromperie, harcelement, surveillance, armes, enfants; an exclusion also has multi-comptes and fraude. |
| **The machine key is stolen** | Before any elected Council, the creator replaces it (action `cleSource`, D52); afterwards, the Guardian Council does. Then change server, and **switch the old one off**: it is no longer safe. The kits learn the new key by themselves, at their first read from the country (`/pays/cle-source.json`), and stop believing the old one. One that has not come back yet, and goes through a door held by the thief, still believes it: say everywhere, at once, to come back in through lybertia.com. |
| **A serious flaw** | Stop the service: `sudo systemctl stop pays-relais`. Nothing is lost. Fix, sign a new version, install it ("Updating the software"), restart. |

**Never** put a backup in place of `relais.db` and restart the source as is: it restarts as a mirror, catches up, then becomes the source again ([HEBERGER.en.md](HEBERGER.en.md), the backups).
