# Tenir un miroir, en cinq gestes

*In English: [RUN-A-MIRROR.md](RUN-A-MIRROR.md).*

Un miroir est une copie vérifiée de Lybertia, chez vous. Il copie le journal public, rejoue chaque acte, vérifie chaque signature, puis dit s'il trouve le même état que le pays. Plus il y a de miroirs, tenus par des personnes différentes, moins quelqu'un peut réécrire l'histoire. Personne n'a de permission à demander.

Il faut un ordinateur et **Node 24.24.0** ([nodejs.org](https://nodejs.org/)). Rien d'autre à installer.

## 1. Prendre une version

Sur [lybertia.com/telecharger](https://lybertia.com/telecharger), ou chez quiconque en garde une copie : une porte, un autre miroir, un dépôt public sur GitHub. L'endroit ne compte pas ; la signature du créateur, si.

Prenez l'archive `lybertia-<version>.tar.gz`, sa déclaration `lybertia-<version>.version.json` et `verifier-lybertia.mjs`. C'est l'archive qui est signée : un dépôt cloné avec git se lit, mais il ne se vérifie pas ainsi.

## 2. Vérifier la signature

Avec la clé du créateur, prise ailleurs qu'à l'endroit d'où vient l'archive (ses déclarations signées, ses réseaux) :

```bash
node verifier-lybertia.mjs lybertia-<version>.version.json lybertia-<version>.tar.gz --createur <identifiant>:<empreinte>
```

S'il ne répond pas « ✓ Authentique », arrêtez-vous là. Le vérificateur est lui-même du code reçu : comment le contrôler avant de le lancer, ou s'en passer avec OpenSSL, est écrit dans [OUVRIR-UNE-PORTE.md](OUVRIR-UNE-PORTE.md), étape 2.

## 3. Lancer le miroir

```bash
tar -xzf lybertia-<version>.tar.gz
cd lybertia-<version>
RELAIS_MIROIR=https://lybertia.com RELAIS_DATA=./miroir npm start
```

Il copie tout depuis le premier acte, puis suit le pays toutes les 15 secondes. Arrêtez-le et relancez-le quand vous voulez : il reprend où il en était.

## 4. Regarder s'il est d'accord

Ouvrez `http://localhost:4400/pays/empreinte` : `miroir.accord` vaut `true` quand votre calcul et celui du pays donnent le même état. S'il vaut `false`, ou si le miroir s'arrête sur un acte, gardez son dossier : c'est la preuve. Dites-le au créateur par [sa boîte](https://lybertia.com/createur), et aux autres miroirs.

## 5. Le garder à jour

Une nouvelle version se prend et se vérifie comme la première. Donnez-lui le même dossier de données (`RELAIS_DATA`, avec son chemin complet) : il reprend où l'ancienne s'est arrêtée.

Votre miroir ne contient aucun secret et n'en demande aucun. Il ne reçoit aucun acte : on agit sur le pays. Pour que d'autres entrent par chez vous, ouvrez une porte : [OUVRIR-UNE-PORTE.md](OUVRIR-UNE-PORTE.md). Ce qu'un miroir démasque, et ce qu'il ne voit pas : [MIROIRS.md](MIROIRS.md).
