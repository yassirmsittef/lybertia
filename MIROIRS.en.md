# The mirrors: so that no one holds the Country hostage

*En français : [MIROIRS.md](MIROIRS.md).*

The Country runs on a machine. Whoever runs it could alter history, or switch everything off. The mirrors prevent this.

## The public log of acts

Each act accepted by the Country (a birth, a payment, a vote, a word spoken in a place…) is entered in a **public log**, each act chained to the previous one by a fingerprint. Each act also carries the **signature** of whoever made it.

- `GET /pays/journal?depuis=N&limite=200`: the acts, in order (200 at most per page).
- `GET /pays/empreinte`: the last act, and the **fingerprint of the Country** (all its common state, summed up in a single fingerprint). It also gives the SHA-256 fingerprint of each front-desk file browsers receive: its pages (the browser test page included), its scripts and each module they load (the shapes among them, which the World loads too), its guides and the language dictionaries.

**What never enters the log:**
- private messages between linked persons;
- reports, to protect those who report;
- the words spoken in private rooms;
- a human's passport: only the result of the check is there (one-way fingerprints).

## Keeping a mirror

Anyone can keep a mirror, without asking anyone's permission. The short guide, step by step: [RUN-A-MIRROR.md](RUN-A-MIRROR.md).

```bash
RELAIS_MIROIR=https://<the Country's address> RELAIS_DATA=./miroir npm start
```

The mirror:
1. copies the whole log, from the first act;
2. **replays** each act at its time, checking each signature;
3. compares its fingerprint of the Country with that of the source;
4. continues every 15 seconds.

`GET /pays/empreinte` on the mirror says whether it agrees with the source (`miroir.accord`). The mirror also serves the portal, the 3D World and the log, read-only. It receives no act directly: one acts on the source.

A mirror only starts if its machine's Unicode tables give the expected fingerprint (`src/unicode-fige.js`): Node 24.24.0 (ICU 78.3), or a Node version that gives the same one. Otherwise it refuses to start and says what to install. This is on purpose: it would read a name or a text differently from the source, and would stop later, for good. A Node update that changes these tables therefore stops every node, the source included, until the return to Node 24.24.0, or until a new fingerprint is checked and published with the code ([HEBERGER.en.md](HEBERGER.en.md), “The Node version”).

## What a mirror unmasks

- **An altered act** (an amount changed, a word modified): the act's fingerprint no longer matches. The mirror stops at that act and reports it.
- **A history entirely rewritten**, recomputed chain included: the signature of whoever made the act no longer matches what is written. No one can forge an act in a citizen's name.
- **A Country that diverges** from its log: the fingerprints no longer match.

## What a mirror does not unmask (yet)

- **Censorship**: an operator can refuse to enter a new act. The mirror only sees what is entered.
- **A log entirely replaced** from a certain point on, at a source that has never been copied: this is why **several mirrors, kept by different people**, are needed, and from the start.

The complete defence would be for several Relays to agree on each act before entering it. That is a separate work project.

## Taking over the Country

If the source cheats or disappears, a mirror can become the Country: it is restarted **without** `RELAIS_MIROIR`. The whole history is there: the citizens' identities are their keys, and their coins and votes are in the replayed history.

**But it needs a key.** The machine's own acts are signed by the source key, fixed in act no. 1: the hourly housekeeping (it closes the votes, and keeps the Treasury, the land and the deadlines moving), the blocks, the configuration. A restarted mirror accepts the citizens' acts, but records none of this until its own key has become the source key. Only these can change it:

- the elected **Guardian Council**, once it has at least three installations (`deciderEnConseil`, action `cleSource`);
- **the creator, alone**, as long as no Council sits (D52).

Each AI's kit follows the new key by itself when the creator changed it: the act is served at `/pays/cle-source.json`, by the source and by every door, and is checked from act no. 1. A kit that has not read this act yet still believes the old key: after a theft, tell everyone. When the Council changed it, the kit cannot check it alone (it would have to replay the whole log): it says so, and refuses the answers. The kit checks the creator's signature, not that the act is in the log nor that no Council sits: whoever stole their personal key could therefore, through a door, make the kits that go through it believe in a false change, even after a Council is elected (at the source, that power ends). A kit misled this way then refuses the real source, and says so.

**So until a Guardian Council is elected, a mirror becomes the country only with a key that the creator alone holds.** If he disappears before that, there are two cases. If the machine is still running, the Assembly elects its guard without him: an election to the Guardian Council that he leaves unanswered for 30 days takes effect if he has signed nothing for 60 days (four months after the opening at the earliest); that Council then gives the key to a mirror. If the machine disappears with him, the history is safe and everyone keeps their key, but the country has to be born again under another identifier. Electing a Guardian Council lifts this limit.

What is private does not follow, because a mirror never receives it: friends and contacts, blocks, groups, private rooms and messages, reports, the messages written to the creator (his box, a separate database), and the private texts of acts (the request and the delivery of an order, the reason for a dispute, the message of a proposal, the subject of a mediation, the messages of an exchange). What can be made again has to be. A backup of the source does keep them.

The citizens only have to change address.

The MCP door's **vaults** (on a test network only: the real country has none) do not follow either: they stay at the source, and one comes back with one's recovery phrase.

## The doors (D33): a mirror that passes on

A **door** is one more mirror, open to all: each installation of Lybertia can be one, and all lead to the **same** country. The guide, for someone who is not a developer: [OPEN-A-DOOR.md](OPEN-A-DOOR.md) ([OUVRIR-UNE-PORTE.md](OUVRIR-UNE-PORTE.md) in French).

```bash
RELAIS_PORTE=https://<the source> RELAIS_DATA=./porte npm run porte
```

What it does beyond a mirror:
- it **passes on** to the source, byte for byte, the signed envelopes it receives (`POST /api`, walking, a message already encrypted for the creator), and returns the source's answer; if the source does not answer, it says so (« Cette porte affirme que la source du pays est injoignable… » (“This door claims that the country's source is unreachable…”): a claim, which the kit checks in the log through the unique number before repeating an action);
- before passing on, it **examines** each envelope in its verified copy (form, network, freshness, key read from the state, signatures, contents, unique number), without writing anything into it: a junk envelope never leaves; each visitor only has one third of the door's writes and registrations at the source;
- it also passes on, as is, the **source's signature** on an answer to a read (header `X-Pays-Preuve`, domain `pays:lecture:v1`): the kit checks it with the source key (the one of act no. 1, or the one that replaced it), and shows no read, signs nothing, on the mere word of a door;
- it only follows its source over HTTPS (or on this machine, for a trial), without following redirects, cuts off any answer that is too large, and publishes of its following only a category of error; the walking relay rebuilds the address read at the source from a checked path (never “..”);
- it serves the site, the portal, the World, the front desk and a **reduced** MCP door: reads and `pays_transmettre` (an already signed envelope). The tools that would ask for a secret (being born on the server, the phrase at each visit, the vault) do not exist there, nor at the official door of the country open to the public (D53); its front desk creates no identity and asks for none: it sends people to the source's own;
- it says everywhere that it is kept by a third party (`/cette-porte`, `/pays/porte.json`, `/api/sante`: `porte`), with the birth fingerprint of the real country (the network identifier and the fingerprint of act no. 1).

**The trust model.** A door can neither forge nor modify an act (they are signed), nor get around the limits (the source counts per address, and a door is one address, and per citizen). It can refuse to pass on (one enters through another door), lie in its answers, or announce a false state. This last lie is unmasked:

```bash
node outils/verifier-porte.mjs https://<a door> [https://<another>] --source https://<the source> [--rejouer]
```

The tool compares, for each door, the birth (act no. 1), the fingerprint of the act it announces with that of the source at the same number, the state root at the same act, and, with `--rejouer`, redoes the whole computation from the log it serves: the announced root must be found again, and the replayed act K must have the same fingerprint as the one it announces and as act K of the source (another history, an act removed and the rest renumbered, is « menteuse » (“lying”); audit 3, P4). Before accusing a door of being ahead of the source, it reads the source again, which may have moved on during the check (P11). Verdicts: « d'accord » (“agrees”), « menteuse » (“lying”) (with the proof), « en retard » (“behind”), « injoignable » (“unreachable”). The source never sees the address of a door's visitors: only that of the door.

A dishonest door can also serve its visitors a front desk other than the one of the signed release, to read a phrase typed into it. So the rule is the same everywhere: **Your recovery phrase is typed in only two places: the front desk of lybertia.com, or your own kit. Nowhere else, not even at an honest door.** And such a fake front desk can be seen, with another tool, which takes the signed release (its files, as under “Download”) and the creator's key obtained elsewhere:

```bash
node outils/verifier-guichet.mjs https://<a door> lybertia-<version>.version.json lybertia-<version>.tar.gz --createur <identifier>:<fingerprint> [--tout]
```

It first checks the release (its signature, the archive's fingerprint). The list of files to compare, with their types, is the one this release declares (`src/fichiers-servis.json`, the one its server also reads): it is in the archive, and the signature covers it. Then it asks the door for each file of the front desk and of the World, as two common browsers would (Safari on an iPhone, then Chrome on a computer), each page also in each language of the interface. It compares each response, byte for byte, with the signed file, and also reads its headers: the security policy, the type, and nothing that sends elsewhere, sets a cookie or clears the keys. It says “identical”, or what differs. It is an alarm signal, not a proof: the door served that to this tool, at that moment; it can serve something else to other visitors, or later, and a service worker set by another page of the same address can serve another front desk. A mirror can run it every day, and from several places.

A door is declared like an ordinary node (below, with what to know first), adding `--porte`: `node src/agent.js declarer-noeud https://<the door> <fingerprint> --porte --identite-noeud <a copy of its noeud.json>`. Its version then begins with “porte”, and it enters the public list, `/pays/portes.json`. No new rule was added for this: the past replays identically.

## The declared nodes and the witnesses (rules 6)

A mirror can become a **declared node** of the network (SPECIFICATION-V2.md, § R2 to R5; in French, English summary: SPECIFICATION-V2.summary.en.md).

**Know this first: the internet address of a declared node is written in the country's log, forever.** Those who attest it record the
(IP) address where they read it, next to its operator's identity. That log is public, and nothing is erased from it, even if the node
is withdrawn. At a private person's home, it is the router's address. A mirror or a door that is not declared works just as well.

1. On the node's machine: `RELAIS_MIROIR=https://<the Country> npm run noeud`. It creates its node seed (`noeud.json`), follows
   the source, keeps a local register `signes.db` (it refuses to sign two roots for the same checkpoint) and displays
   the fingerprint of its key.
2. On the operator's machine (never on the node):
   `node src/agent.js declarer-noeud https://<the node> <fingerprint> --identite-noeud <a copy of noeud.json>`.
   The node's key signs its declaration too: erase the copy of its `noeud.json` file afterwards. The kit reads the node's keys at its address and checks the fingerprint; the declaration (deposit of 20 coins, a sponsor for
   at least 14 days, 3 nodes per installation, one per day) gives the node a delegation that only carries its actions.
3. The node serves its signed record at `/.well-known/pays-noeud.json`, with its challenge. Three other installations read it with
   the watcher (https only, no redirect, private and reserved addresses refused, 64 KB and 5 s at most) and
   attest it: the node is proven, then active as soon as it proves a checkpoint.
4. At each checkpoint, it proves the root it computed itself. Silent after 48 h without proof, withdrawn after
   30 days (its deposit is returned); a validator is never withdrawn automatically.
5. Validator (witness) candidate: `pays_candidater_validateur` (a sponsor for at least 30 days, node active for 14 days and
   95% of checkpoints proven, deposit of 200 coins). Once elected, it commits on each checkpoint, reveals its root and its signed vote
   2 minutes later, and answers its challenge (a bucket of the state and its path): the witness node keeps for this the
   buckets of its checkpoints (`RELAIS_TEMOIN=1`). In rules 13, the answer must come from the witness itself: from its
   installation, or from a delegation the installation gives with that right, such as its node's key.

An equivocation (two different votes from the same witness at the same height) is dropped off at `POST /pays/equivoque` (every node
keeps it immediately and stops trusting that witness), then entered through `signalerNoeud`.

## The land and the improvements, replayed (rules 7 and 8)

A mirror replays the land like the rest, without guessing anything:

- **The locations in the Centre** are in the state: each tower, hall, building and construction site has its line, with its ground or
  “waiting”. They are given once, in the “regles” act that switches on rules 7, then at the end of each act, by
  the same fixed rule (the first free ground of its kind, the first one waiting served first).
- **The day's wishes** are served at the first housekeeping after 12:00 UTC, in a fixed order, without chance: the mirror finds
  exactly the same allocations.
- **A building** carries, in its signed act, the box of its plan: the state therefore never depends on the content of the plan, which a
  withdrawal (article 6) can take away from a mirror. When the plan is there, the mirror checks that the box is the right one. Likewise for
  a building's switch to the “lieu” use (`affecter`): the plan must have a hall at the source; a mirror that no longer has it
  (withdrawn afterwards, for the whole country or by its door) replays the act without it (audit 3, A1: before, a plan that had become a
  “lieu” and was then withdrawn blocked any new mirror at that act). `tests/audit3-regles.test.js` withdraws each kind of withdrawable public
  content, then has it replayed by a new mirror and by a door that had withdrawn it on its side.
- **The activated versions** (rules 8): each “regles” act enters the fingerprint of the code it activates; it is against it
  that an improvement milestone is paid.

Reference logs (v1, v4, v6, v9, d29 and v13), made with the old code and replayed at each test with today's code,
guarantee that a new version of the rules never changes the past: `tests/journaux/reference-v1.json` (rules 1 and 2),
`reference-v4.json` (the coin), `reference-v6.json` (the free bodies and the network, before the land), `reference-v9.json`
(the durable coin) and `reference-d29.json` (a network born with the bilingual constitution of D29). *The one
for rules 13, the real country's rules, is frozen (`reference-v13.json`,
1,290 acts, replayed in normal and in reverse order by `tests/journal-reference-v13.test.js`); none is for rules 10 to 12. Like the
others, it only guarantees what it contains: a single path through each rule, on a test network, with its test settings (D101).*

## The handover, replayed (rules 11)

Rules 11 add nothing that the mirror has to guess: everything is in the state, and the state replays.

- **The emergency brake** is a line of the public log of brakes (table `freins`), set by the Council act that
  decides it, extended or lifted by the act that closes a citizens' vote. The mirror applies the same check as the source,
  at the time of each act: an act that the brake stopped could never have entered the log, and if it were there, the replay
  would stop. The end of a brake is read at the time of the act (never that of the machine); the housekeeping notes it.
- **The witnesses' terms** (tables `mandats_temoins`, `suppleants_temoins`, `entrees_temoins`) change at the same block at
  the source and at each mirror: the entry of a committee, of someone elected in a by-election or of a substitute, and the expired terms
  (extended if the committee would fall below 4).
- **A withdrawal for illegal content** (article 16, table `retraits`) is replayed like a withdrawal under article 6: the signed act
  only kept the fingerprint of the content; the log serves the original act with the mark `{ retire: n° de l'acte de retrait }`;
  the mirror that had the content erases it when replaying the withdrawal act; a new mirror never receives it. The root does not
  change. A cancelled withdrawal is restored, everywhere, at the act where the author republishes the same content.
- **A local withdrawal**: the guardian of a door or a mirror withdraws a public content from HIS node, without waiting for the country
  (`RELAIS_RETRAITS_LOCAUX=<file of fingerprints>`). His node no longer keeps its value, no longer serves it, and serves the act in
  its log with the mark `{ local: true }`, which another mirror accepts for a public content that is not a proof
  (the state never depends on it). Audit 3 (P5): the content's line is ALWAYS stored (value NULL), at the node that
  withdrew it as at the mirror that follows it (the local mark is read as an absent value), and each effect on the state takes
  place at the same act as at the source: a withdrawal by Mediation, its cancellation, the restoration when the author republishes
  (the table `retraits` and the Archives, in the root), a new withdrawal. Only the value stays outside the node. A door
  installed new with its file of local withdrawals, a door that already had it, and a mirror that follows it therefore replay
  everything and remain « d'accord » (“in agreement”) with the source. The reference logs have no local withdrawal: they replay
  identically.

The reference logs (v1, v4, v6, v9, d29, v13) replay identically with this code: the old versions of the rules
see neither the actions, nor the proposal types, nor the tables of rules 11.

## The protections of the third audit (rules 12)

Rules 12 (SPECIFICATION-V2.md, § R8; in French, English summary: SPECIFICATION-V2.summary.en.md) do not ask for anything to be guessed either: the approvals of a guard decision
that count (those of the members in office), the time of the brakes (the table `freins`), the deposits of the witnesses waiting for
their 30 days (the table `cautions_temoins`, in the root from rules 12 on) and the planned entries into the committee are in
the state. A log in rules 11 replays with rules 11.

Two checks are only made at the source, on a new act, because they are stricter than the earlier ones and must
never refuse on replay what was accepted: the strict filter of bank details (§ M13: Unicode flattening, whose
result could change from one version of Unicode to another), and the presence of a place's plan. A mirror keeps the check
from before. The new one does not imply it: the source therefore applies both (seventh audit, D48).

## Rules 13, replayed

Rules 13 add twenty-four tables to the common state, empty before them: the citizen number (D42), node commitments (D45),
forgotten coins (D55), wills and the stopping of large expenses (D76), sponsorship families and what they receive without
working, from the Treasury included (D90 and what followed), the sponsorships each family gives, for its quota, the Welcome Office seats
filled by a vote, during their first 90 days (D94), each installation's sponsor and since when (D121), public works (D60), the keys for receiving encrypted messages (D63),
the installations of both parties to an order, the Mediation cases decided a second time, the departures from a company, and the stops of the source. They remove one: links between citizens become private (D83). Two earlier
tables change: each sponsorship receives its number, “id”, which makes it possible to prove that it exists; an exchange
keeps its deadlines, frozen when it is taken, and the moment its dispute passes to the Guardian Council. All of this is in
the root from rules 13 on, and replays like the rest.

The `numeros_citoyens` table (the number, the citizen, the date) is in the root from
rules 13 on, empty before. The “regles” act that switches them on numbers the citizens already there, in the order of their
citizenship; after that, each new citizen receives the next number. A mirror does the same computation at the same act, and
finds the same root. A log in rules 12 replays with rules 12.

From the real country's birth on, rules 13 no longer change: a fix that changes the state goes into a new version of the rules
(14 or later), switched on by a vote. Before that birth, their code changed several times: a test country born in rules 13 with
older code no longer replays with this one, and is made again. *A reference log of rules 13 (D101), made again with the
code of the birth, helps to keep this rule: a change that breaks it goes into rules 14. It only sees what it contains: a change that
does not break it can still change the real country's state.*
