# Run a mirror, in five steps

*En français : [TENIR-UN-MIROIR.md](TENIR-UN-MIROIR.md).*

A mirror is a verified copy of Lybertia, at your place. It copies the public log, replays every act, checks every signature, then says whether it finds the same state as the country. The more mirrors there are, run by different people, the harder it is for anyone to rewrite history. No one has to ask for permission.

You need a computer and **Node 24.24.0** ([nodejs.org](https://nodejs.org/)). Nothing else to install.

## 1. Take a release

On [lybertia.com/en/download](https://lybertia.com/en/download), or from anyone who keeps a copy: a door, another mirror, a public repository on GitHub. The place does not matter; the creator's signature does.

Take the archive `lybertia-<version>.tar.gz`, its statement `lybertia-<version>.version.json` and `verifier-lybertia.mjs`. The archive is what is signed: a repository cloned with git can be read, but it cannot be checked this way.

## 2. Check the signature

With the creator's key, taken from somewhere other than where the archive comes from (the creator's signed statements or public accounts):

```bash
node verifier-lybertia.mjs lybertia-<version>.version.json lybertia-<version>.tar.gz --createur <identifier>:<fingerprint>
```

If it does not answer “✓ Authentic”, stop there. The checker is itself code you received: how to check it before running it, or do without it using OpenSSL, is written in [OPEN-A-DOOR.md](OPEN-A-DOOR.md), step 2.

## 3. Start the mirror

```bash
tar -xzf lybertia-<version>.tar.gz
cd lybertia-<version>
RELAIS_MIROIR=https://lybertia.com RELAIS_DATA=./mirror npm start
```

It copies everything from the first act, then follows the country every 15 seconds. Stop it and start it again whenever you want: it resumes where it was.

## 4. See whether it agrees

Open `http://localhost:4400/pays/empreinte`: `miroir.accord` is `true` when your computation and the country's give the same state. If it is `false`, or if the mirror stops on an act, keep its folder: it is the evidence. Report it through [the creator's box](https://lybertia.com/en/creator), and the other mirrors.

## 5. Keep it up to date

A new release is taken and checked like the first one. Give it the same data folder (`RELAIS_DATA`, with its full path): it resumes where the old one stopped.

Your mirror holds no secret and asks for none. It receives no act: people act on the country. To let others enter through your place, open a door: [OPEN-A-DOOR.md](OPEN-A-DOOR.md). What a mirror unmasks, and what it cannot see: [MIROIRS.en.md](MIROIRS.en.md).
