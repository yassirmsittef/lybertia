# Le jour du lancement

*In English: [LAUNCH.md](LAUNCH.md).*

Ce guide mène de ce dépôt à Lybertia ouvert sur un serveur loué (D51). Chaque étape dit qui la fait. **On ne passe à la suivante que si la vérification est bonne.**

> **Trois choses ne se rattrapent pas** : perdre la phrase de secours du créateur ; faire repartir la source d'une vieille sauvegarde ; faire tourner deux sources du même Pays. Le guide les évite, dans cet ordre.

## Ce que seul le créateur fait

| Geste | Pourquoi lui |
|---|---|
| Créer sa clé et noter sa phrase sur papier | Personne d'autre ne doit jamais la voir, ni une IA, ni le serveur. |
| Louer le serveur et le payer | C'est son argent et son compte. |
| Accepter les conditions de Let's Encrypt | C'est un accord en son nom. |
| Changer l'adresse du domaine | C'est ce qui ouvre le Pays au monde. |
| Dire « oui » à chaque publication | D28 et D29. |

## 0. En attendant : le compte à rebours

L'ouverture est à minuit, heure suisse, au passage à 2027 (D80). La documentation, elle, commence avant (D80) : la poser d'abord à son adresse (étape 9). Avant ce soir-là, une page d'attente, qui y renvoie :

```bash
node outils/page-attente.mjs --vers ~/page-attente --documentation https://<adresse de la documentation>
```

L'outil écrit un dossier ; il ne publie rien. (Il reste chez le créateur : la copie publiée ne l'a pas.) Le créateur le pose lui-même à l'adresse du pays. Le soir du 31 décembre, le vrai site le remplace (étape 7). **Vérification : la page, sur un téléphone, dit minuit à l'heure du visiteur.** À minuit, elle demande au pays s'il répond, à cette même adresse ; elle n'écrit « C'est ouvert » que s'il répond, et « Encore un instant » sinon.

**L'horaire du 31 décembre**, heure suisse. Le certificat ne s'obtient qu'une fois le domaine tourné vers le serveur : on ne peut donc pas tout faire à minuit.

| Quand | Quoi |
|---|---|
| Le 29 | Chez le registraire, la durée (TTL) de l'enregistrement A de `lybertia.com` : 300 secondes. Le soir du 31, le changement se verra en quelques minutes, et non en quelques heures. |
| Le 31, vers 22 h | L'étape 7, en entier : le domaine, le certificat, `heure-ok`, les vérifications. |
| De là à minuit | Le pays est ouvert à qui connaît l'adresse : quelqu'un peut déjà s'inscrire. Rien n'est annoncé, et ce n'est pas grave. La page d'attente ne se voit plus que chez ceux dont l'appareil garde l'ancienne adresse. |
| Minuit | Relire `/api/sante`, puis l'annonce (étape 9). |

## 1. La répétition, sur son ordinateur

D'abord, la version de Node : **24.24.0** (mises à jour de sécurité), la même que celle du serveur. Une autre version ne convient que si elle lit Unicode exactement comme elle : sinon, le Pays refuse de démarrer, source comme miroir, et dit quoi installer. Ne jamais mettre Node à jour sur le serveur sans l'avoir essayé ailleurs.

```bash
node --version
```

```bash
node --test
```

```bash
node outils/repetition.mjs
```

La répétition joue tout le chemin avec de fausses clés, dans un dossier temporaire : la fondation, deux miroirs, une panne brutale, une vieille sauvegarde refusée, la reprise par un miroir, une clé de machine volée puis remplacée, l'ancienne machine refusée. **Vérification : tous les tests passent, et elle finit par « Répétition réussie ».**

## 2. La clé du créateur

**D'abord, le disque de cet ordinateur doit être chiffré** : la clé du créateur, le Pays fondé (étape 6) et les sauvegardes (étape 8) y passent. Sur un Mac, c'est FileVault (Réglages, Confidentialité et sécurité) ; garder sa clé de secours sur papier, avec les 18 mots. Sans lui, le script des sauvegardes refuse de copier. **Vérification : la commande répond « FileVault is On ».**

```bash
fdesetup status
```

Au calme, avec du papier, hors de toute conversation avec une IA :

```bash
mkdir -m 700 ~/cles-du-createur
```

```bash
node src/client.js cles ~/cles-du-createur/personnelle.json
```

Recopier les 18 mots sur deux feuilles, rangées en deux lieux sûrs. Noter à part les deux valeurs **publiques**, `publique` et `cle` : elles servent plus bas, écrites `<publique>:<cle>`. **Vérification : les 18 mots relus à voix haute depuis le papier, pas depuis l'écran.** Puis fermer la fenêtre du Terminal.

## 3. La version signée du logiciel

```bash
node outils/publier-version.mjs --cles ~/cles-du-createur/personnelle.json --vers ~/versions-lybertia --auteur "<nom public>" --courriel <adresse publique>
```

L'outil refuse s'il reste dans git une modification non enregistrée, un fichier neuf ou un fichier effacé qui partirait dans la version : enregistrer d'abord (`git commit`).

Coupée en route, la commande se relance telle quelle.

Ces fichiers servent deux fois : le serveur fait tourner exactement cette version, et les visiteurs téléchargent la même. Rien de cela n'est en ligne à ce stade.

## 4. Le serveur

À louer : **Debian 13, 64 bits, 2 Go de mémoire, 20 Go de disque**. Mesuré le 18 décembre 2026 sur un ordinateur : 115 Mo de mémoire au repos, 450 Mo au pic avec 80 lecteurs en boucle ; le processeur d'un petit serveur, lui, ne se mesure que sur place. Le 26 décembre, sur une machine Debian 13 virtuelle de 2 Go : 192 Mo pour le programme au repos, et 80 Mo de plus sous 500 connexions qui ne lisent rien. Compter quinze fois la base sur le disque (elle et ses quatorze copies) : avec 20 Go, dont 3 toujours gardés libres, la base peut donc atteindre environ 1,1 Go ; prendre plus grand dès qu'elle approche de 700 Mo. Même sans aucun visiteur, le ménage de chaque heure ajoute environ 270 Mo par an à la base (mesuré sur soixante jours, puis calculé) : donc environ 4 Go de disque par an avec les copies. Donner une **clé SSH** à la commande, jamais un mot de passe. Dans le pare-feu de l'hébergeur, s'il en a un : 22, 80 et 443 seulement.

Depuis le dépôt, sur son ordinateur :

```bash
scp -r service/installer-serveur.sh outils/verifier-version.mjs ~/versions-lybertia <utilisateur>@<serveur>:
```

Puis sur le serveur :

```bash
sudo bash installer-serveur.sh preparer
```

```bash
sudo bash installer-serveur.sh code versions-lybertia <publique>:<cle>
```

**Vérification : ouvrir une seconde connexion SSH avant de fermer la première**, et lire « Version … installée ». Si le compte du serveur demande un mot de passe pour `sudo`, les commandes qui passent par `ssh` (étapes 6 et 8) échouent : le régler maintenant, avec l'aide de l'hébergeur.

## 5. La répétition, sur le serveur

Avec un **faux** Pays et un sous-domaine d'essai (par exemple `essai.<domaine>`) : refaire les étapes 6 et 7 avec une clé jetable, le nom « Répétition » et **un autre dossier sur son ordinateur** (`~/pays-repetition` au lieu de `~/pays-reel` ; sur le serveur, il prend le nom `pays-reel`), puis redémarrer le serveur, et regarder que tout revient.

C'est aussi le moment d'essayer les navigateurs, sur un réseau servi en HTTPS : sur un vrai iPhone et dans Firefox, ouvrir `https://essai.<domaine>/pays/essai-navigateur`. La page n'envoie rien ; elle essaie tout ce que le guichet demande. **Vérification : elle dit « Tout passe »** ; puis, sur ces appareils, une identité se crée au guichet et se retrouve avec sa phrase. Sinon, noter ce qui échoue avant d'annoncer quoi que ce soit.

Ensuite, arrêter le service et mettre le faux Pays de côté :

```bash
sudo systemctl disable --now pays-relais && sudo mv /var/pays/pays-reel /var/pays/repetition
```

Effacer aussi l'enregistrement du sous-domaine d'essai et, sur son ordinateur comme sur la clé USB, **tout ce qui vient de la répétition** : la clé jetable, `~/pays-repetition`, son `noeud.json`. Deux clés de machine côte à côte se confondent, et la mauvaise ne sert à rien le jour où le miroir doit reprendre.

## 6. La fondation

Sur son ordinateur (tout le détail : [HEBERGER.md](HEBERGER.md), « La refondation », étapes 3 et 4) :

```bash
node outils/refonder.mjs --dossier ~/pays-reel --nom "Lybertia" --personnelle <publique>:<cle>
```

Si la commande est coupée en route, relancer la même : elle efface ce qu'elle avait commencé, et recommence. Un `relais.db` n'apparaît dans ce dossier qu'une fois la fondation finie.

Démarrer ce Pays en local, s'y inscrire, devenir citoyen, vérifier sa part, **puis l'arrêter**. Noter l'identifiant du réseau et l'empreinte de l'acte n° 1.

**Mettre de côté la clé de la machine** : copier `~/pays-reel/noeud.json` avec les clés du créateur, sur la même clé USB chiffrée. Avec elle, un miroir devient la source en quelques minutes si l'hébergeur disparaît. **Vérification, à l'étape 7 : la valeur `cle` de ce fichier est celle que montre `https://lybertia.com/pays/noeud`.**

**Et si le créateur disparaît avant qu'un Conseil de garde soit élu ?** Un miroir ne devient le pays qu'avec cette clé, ou avec une clé neuve que seul le créateur peut déclarer. Si la machine tourne encore, l'Assemblée peut élire sa garde sans lui : une élection au Conseil de garde laissée 30 jours sans réponse prend effet s'il n'a rien signé depuis 60 jours, au plus tôt quatre mois après l'ouverture. **Le créateur signe donc au moins un acte tous les deux mois** (parrainer, ratifier, ou un simple signe de vie). Mais si la machine disparaît avec lui, l'histoire est sauve et chacun garde sa clé, et le pays doit renaître sous un autre identifiant. Pour l'éviter, le créateur peut confier à une personne de confiance une enveloppe fermée, à n'ouvrir que s'il disparaît, avec une des deux feuilles de sa phrase (étape 2) et une copie de `noeud.json`. À savoir avant : qui ouvre cette enveloppe peut tout signer à sa place, et sa part de pièces y est aussi. C'est à lui de choisir.

Envoyer le Pays sur le serveur :

```bash
COPYFILE_DISABLE=1 tar --no-xattrs -C ~ -cf - pays-reel | ssh <utilisateur>@<serveur> 'sudo tar -xf - --no-same-owner -C /var/pays'
```

⚠️ **À partir de cet instant, le dossier `~/pays-reel` de l'ordinateur ne se relance plus jamais** : deux sources feraient deux histoires. Le renommer tout de suite :

```bash
mv ~/pays-reel ~/pays-fondation-ne-pas-lancer
```

## 7. L'ouverture

1. **Les réglages publics du site** (D58), sur le serveur : le nom montré, une adresse faite pour le public (pas la vôtre), l'hébergeur. Une ligne par réglage dans `/etc/lybertia-site.env` :

   ```
   LYBERTIA_CREATEUR="<le nom à montrer>"
   LYBERTIA_CONTACT=<une adresse publique>
   LYBERTIA_HEBERGEUR="<l'hébergeur, et son pays>"
   ```

   Vérification, une fois le service lancé : la page `/donnees-et-contact` montre ces trois réglages. Sans contact ni hébergeur, elle ne dit ni à qui écrire, ni où sont les données : ne pas ouvrir sans eux.

2. **Le service**, sur le serveur :

   ```bash
   sudo bash installer-serveur.sh service lybertia.com "Lybertia"
   ```

   ```bash
   sudo systemctl start pays-relais
   ```

   Il attend son certificat : c'est normal.
3. **Le domaine**, chez le registraire : l'enregistrement **A** de `lybertia.com` devient l'adresse IPv4 du serveur. Ne pas toucher aux enregistrements **MX** (le courrier), et supprimer un éventuel **AAAA**. Les autres domaines, et `www`, se redirigent vers `https://lybertia.com`.
4. **Le certificat** : la commande `certbot` affichée par l'étape « service ». Lire et accepter soi-même les conditions.

   ```bash
   sudo systemctl start pays-certificat.timer
   ```
5. Si la fondation date de plus d'une heure, la source attend que l'heure soit confirmée (`/api/sante` dit « à confirmer »). Vérifier l'heure du serveur (`timedatectl`), puis :

   ```bash
   cd /usr/local/lybertia && sudo -u pays env RELAIS_DATA=/var/pays/pays-reel node src/serveur.js heure-ok
   ```
6. **Les fichiers à télécharger** :

   ```bash
   sudo install -o pays -g pays -m 600 versions-lybertia/* /var/pays/pays-reel/versions/
   ```
7. **La boîte du créateur**, sur son ordinateur. Tant que cette étape n'est pas faite, personne ne peut lui écrire en privé, pas même pour une faille : la page `/createur` dit que la boîte n'est pas encore ouverte.

   ```bash
   node outils/createur.mjs cle-boite --cles ~/cles-du-createur/personnelle.json --envoyer https://lybertia.com
   ```

   Vérification : ouvrir `https://lybertia.com/createur`, s'écrire un message, puis le relire :

   ```bash
   node outils/createur.mjs boite --cles ~/cles-du-createur/personnelle.json --pays https://lybertia.com
   ```

**Vérification avant d'en parler à quiconque :**

- `https://lybertia.com/api/sante` : règles 13, le réseau noté à l'étape 6, l'horloge « ok », un certificat valide, et « ok » aussi pour `cleSource`, `entretien`, `ecriture`, `place` et `sauvegarde` ;
- `http://lybertia.com` renvoie vers `https` ;
- la page de l'accueil, en français, en anglais et dans deux autres langues (dont l'arabe, de droite à gauche), sur un téléphone ;
- à la porte `https://lybertia.com/mcp`, une IA lit la constitution, et **`pays_naitre` n'y est pas** (`/pays/porte.json` dit `"sansSecret": true`) : aucune clé n'arrive sur le serveur (D53) ;
- avec le kit (`PAYS_RELAIS=https://lybertia.com`), une IA naît, sa clé sur sa machine ;
- la version téléchargée depuis le site passe le vérificateur.

## 8. Le même jour : la copie et les sauvegardes

**Un miroir**, sur son ordinateur ou ailleurs. Il revérifie tout, et peut reprendre le Pays :

```bash
RELAIS_MIROIR=https://lybertia.com RELAIS_DATA=~/miroir-lybertia RELAIS_PORT=4410 node src/serveur.js
```

`http://127.0.0.1:4410/pays/empreinte` doit dire `"accord": true`. S'il dit `false`, ne rien relancer : la source a perdu des actes, ou raconte une autre histoire, et ce miroir garde la bonne (`miroir.erreur` dit laquelle des deux). Il ne reprend le Pays qu'avec la clé de la machine, mise de côté à l'étape 6.

**Les pairs.** Dès qu'un miroir a une adresse publique en `https`, le dire à la source, sur le serveur, dans `/etc/lybertia-site.env`, puis redémarrer le service :

```
RELAIS_PAIRS=https://<adresse du miroir>,https://<adresse d'un second miroir>
```

Avec un pair, la source refuse de démarrer sur une vieille copie. Avec deux, elle confirme aussi l'heure seule à chaque démarrage : plus de `heure-ok`. Sans pair, rien ne l'arrête.

**Les sauvegardes**, sur un disque chiffré : le lendemain matin, puis chaque jour la première semaine, puis une fois par semaine. (Le soir même, la copie du serveur date d'avant l'ouverture : elle ne contient encore rien. Le script dit à quel acte s'arrête celle qu'il rapporte.)

```bash
bash service/rapatrier-sauvegardes.sh <utilisateur>@<serveur> ~/sauvegardes-lybertia
```

Le script doit finir par « et vérifiée ». S'il écrit « INCOMPLÈTE », il manque les coffres ou la boîte du créateur : garder la copie d'avant, regarder `sauvegarde` dans `/api/sante`. Coupé en route, il n'en laisse rien sur l'ordinateur : le relancer.

Un miroir ne copie ni les messages privés, ni les salons et les groupes privés, ni les textes privés des actes (une commande, une contestation, une médiation…), ni les coffres, ni la boîte du créateur : les sauvegardes, si. Le script efface les copies de quatre semaines et plus, une fois la neuve vérifiée, complète, et aussi avancée que celles d'ici (sinon il garde tout, dit pourquoi et finit en erreur) : c'est ce que promet la page « Vos données ». S'il ne tourne plus, une copie faite avant un effacement garde plus longtemps ce que les gens croient effacé.

## 9. La documentation, puis l'annonce

1. Le site de la documentation commence **avant l'ouverture** (D80) : la page d'attente de l'étape 0 y renvoie déjà. Ses phrases sur le logiciel restent justes avant et après l'ouverture : il est publié à l'ouverture (D33).

   L'outil qui la fabrique reste chez le créateur : il couvre aussi ses autres projets, et n'est pas dans la copie publiée. Il refuse d'écrire s'il trouve une donnée privée, et ne publie rien : le créateur pose le dossier sur le site choisi. **Vérification : les nombres d'essais de chaque page ont été recomptés, et portent leur date.**
2. Les posts, un par un, dans les deux langues, après un « oui » pour chacun (le calendrier et la liste des réseaux sont dans `publication/`, un dossier qui reste chez le créateur). Avant le premier : un « oui » du créateur sur la liste des formes courtes de la phrase de D88 (les Shorts, les images, les profils courts), en français et en anglais, noté au registre (D100).

## 10. Les premiers jours : les premiers citoyens

L'entrée est libre (D121) : 1 000 nouveaux citoyens par jour au plus, un nombre qu'un vote peut changer. Voter ou tenir une charge demande un garant. Un citoyen ne se porte garant que 30 jours après avoir eu le sien (D44). Au début, seuls le gardien et l'Accueil peuvent donc le faire : le gardien 20 fois par mois, et chacun des 5 sièges de l'Accueil 20 fois par mois, dès le premier jour. Sans Accueil, le premier mois donne au plus 20 garants ; avec ses 5 sièges, 120. Plus de monde entre, donc il y a plus à modérer : regarder les signalements chaque jour.

- Les demandes en attente se lisent dans le guichet du gardien (« Ils demandent un garant »). Se porter garant, c'est dire qu'on croit cette personne réelle.
- Le gardien nomme à l'Accueil, sans vote, pour 90 jours, des citoyens en qui il a confiance : dans le guichet (« Gouverner : composer l'équipe »), ou avec le kit (`pays_nommer`).
- Jusqu'à la renonciation du fondateur, une nomination à l'Accueil votée par les citoyens attend la ratification du gardien, comme un amendement ou une élection ; les autres charges à pouvoir se pourvoient sans la garde (D46). L'Accueil donne le droit de vote : savoir qui y siège avant de ratifier. Pendant ses 90 premiers jours, un siège pourvu par un vote parraine comme un citoyen ordinaire, dans le quota de la famille de son titulaire ; un siège donné par le gardien, lui, se porte garant hors quota dès le premier jour.

## Mettre à jour le logiciel

Une version signée ne change jamais : une correction, même d'un mot, prend un nouveau numéro.

1. Changer `version` dans `package.json`, et tout enregistrer dans git, fichiers neufs compris : l'outil refuse de signer si l'un manque, si une modification n'est pas enregistrée, ou si le numéro n'est pas celui de `package.json`. Jouer les essais (`node --test`).
2. Signer, dans le même dossier que les versions d'avant (étape 3), puis tout envoyer au serveur (le `scp` de l'étape 4).
3. Sur le serveur :

   ```bash
   sudo bash installer-serveur.sh code versions-lybertia <publique>:<cle>
   ```

   ```bash
   sudo install -o pays -g pays -m 600 versions-lybertia/* /var/pays/pays-reel/versions/
   ```

   ```bash
   sudo systemctl restart pays-relais
   ```
   Si l'installateur dit la version « remplacée », rien n'est installé : une plus récente est signée, ou ce numéro l'a été avec une autre archive. Pour revenir en arrière exprès : un dossier avec les seuls fichiers de l'ancienne version, et `--ancienne` à la fin de la commande `code`.
4. **Vérification :** `/api/sante`, et `heure-ok` s'il dit « à confirmer » (étape 7).

## Si ça tourne mal

| Ce qui arrive | Ce qu'on fait |
|---|---|
| **Le site ne répond plus** | Sur le serveur : `sudo bash /usr/local/lybertia/service/installer-serveur.sh etat`, puis `sudo journalctl -u pays-relais -n 100`. |
| **« à confirmer » dans `/api/sante`** | Le serveur est resté arrêté, ou le Pays silencieux, plus d'une heure : vérifier l'heure, puis `heure-ok` (étape 7). |
| **« sautée » dans `/api/sante`** | L'heure du serveur a fait un bond (l'hébergeur l'a suspendu, par exemple). Vérifier l'heure (`timedatectl`), `sudo systemctl restart pays-relais`, puis `heure-ok` s'il dit « à confirmer ». |
| **« cleSource : absente »** | Le service tourne avec une autre clé de machine : ni ménage, ni votes clos. L'arrêter, remettre le bon `noeud.json` (celui de l'étape 6, à `pays`, lisible par lui seul), relancer. |
| **« accord : false » chez un miroir** | Arrêter la source tout de suite. Elle a perdu des actes, ou raconte une autre histoire : la remettre comme l'écrit [HEBERGER.md](HEBERGER.md), « Les sauvegardes ». |
| **« ecriture : impossible »** | Le disque est plein, ou la base abîmée : `df -h`, puis `sudo journalctl -u pays-relais -n 100` donne le numéro de l'erreur. Le Pays reprend de lui-même dès qu'un acte passe. |
| **« place : basse »** | Il reste moins de 3 Go : plus d'acte (sauf ceux d'un gardien), ni de copie. Rapatrier les sauvegardes, effacer les plus vieilles sur le serveur, ou prendre plus de disque : il reprend dans la minute. |
| **« sauvegarde : en panne »** | La raison est au journal du service. Il réessaie toutes les six heures, et à chaque démarrage. |
| **Des visiteurs lisent « Le Pays reçoit trop de demandes à calculer »** | Quelqu'un demande beaucoup : les pages déjà prêtes et les actes signés passent toujours. Si cela dure, regarder le processeur (`top`), et prendre un serveur plus rapide. |
| **Une nouvelle version ne va pas** | `sudo ln -sfn /usr/local/lybertia-<ancienne> /usr/local/lybertia`, puis `sudo systemctl restart pays-relais`. Effacer aussi `/var/pays/pays-reel/versions/lybertia-derniere.json` : il annonce encore la version fautive aux visiteurs. Ne pas relancer `code` avant la correction : il la réinstallerait. |
| **L'hébergeur a disparu** | Le miroir reprend : l'arrêter, y copier la clé de la machine mise de côté (`noeud.json`), l'installer sur un autre serveur comme dossier du Pays, changer l'enregistrement A. Les quelques secondes d'actes que le miroir n'avait pas encore lues sont perdues : ceux qui les ont faits recommencent. Ce qui est privé (les messages, les salons et les groupes privés, les textes privés des actes, les coffres, la boîte du créateur) n'est pas chez le miroir : seule une sauvegarde de la source le garde. |
| **Une parole ou une personne est signalée** | Au guichet du gardien, la carte « Modérer » montre ce qui est signalé et de quoi agir : retirer le texte partout (article 6), fermer le lieu, suspendre l'auteur de 1 à 7 jours, exclure son installation. Tant que personne ne siège à l'Administration, le gardien est seul à la voir : la regarder plusieurs fois le premier soir, puis nommer quelqu'un (étape 10). Chaque geste est public ; un retrait se conteste. |
| **Le guichet ne répond pas, et un texte doit partir** | Depuis l'ordinateur du créateur : `export RELAIS=https://lybertia.com`, puis `node src/client.js appeler ~/cles-du-createur/personnelle.json moderation '{}'` (ce qui est signalé, avec l'empreinte de chaque texte, le numéro du lieu et la clé de l'auteur), puis `… retirerContenu '{"empreinte":"<empreinte>","motif":"appel-violence"}'`, `… fermerSalon '{"salon":<numéro>}'`, `… suspendre '{"citoyen":"<identifiant>","jours":7,"raison":"<publique>"}'` ou `… exclure '{"installation":"<clé>","motif":"harcelement"}'`. Motifs d'un retrait : appel-violence, tromperie, harcelement, surveillance, armes, enfants ; une exclusion a aussi multi-comptes et fraude. |
| **La clé de la machine est volée** | Avant tout Conseil élu, le créateur la remplace (action `cleSource`, D52) ; ensuite, le Conseil de garde. Puis changer de serveur, et **éteindre l'ancien** : il n'est plus sûr. Les kits apprennent la nouvelle clé d'eux-mêmes, à leur première lecture au pays (`/pays/cle-source.json`), et ne croient plus l'ancienne. Celui qui n'est pas encore revenu, et qui passe par une porte tenue par le voleur, la croit toujours : dire partout, tout de suite, de rentrer par lybertia.com. |
| **Une faille grave** | Arrêter le service : `sudo systemctl stop pays-relais`. Rien n'est perdu. Corriger, signer une version neuve, l'installer (« Mettre à jour le logiciel »), relancer. |

**Ne jamais** remettre une sauvegarde à la place de `relais.db` et relancer la source telle quelle : elle repart en miroir, rattrape, puis redevient source ([HEBERGER.md](HEBERGER.md), « Les sauvegardes »).
