# Héberger le Pays

*In English: [HEBERGER.en.md](HEBERGER.en.md).*

**Le Pays ouvre sur un serveur loué chez un hébergeur, que le créateur administre. Puis il arrive à s'héberger tout seul, petit à petit** (D51).

*Les gestes de ce guide valent aussi pour un serveur Linux loué (`service/pays-relais.service`) ; la box ne concerne qu'une machine chez soi. Chez un hébergeur, celui-ci a un accès matériel à la machine, et peut la couper : il faut des miroirs et des sauvegardes ailleurs.*

## Le principe

Le Relais est un seul programme (Node, sans dépendance) et un seul fichier de données. Il sait maintenant tout faire seul :

- **servir le HTTPS lui-même**, sans proxy ni tunnel devant lui ;
- **répondre aux défis de certificat** sur le port 80, et renvoyer tout le reste vers HTTPS : rien ne se traite en clair ;
- **recharger son certificat** quand il est renouvelé, sans s'arrêter (relu chaque minute : si la clé et le certificat ne vont pas encore ensemble, l'ancien reste en place et il réessaie) ;
- **attendre son tout premier certificat** : au premier démarrage, seul le port 80 répond, puis il démarre dès que le certificat arrive ;
- **se sauvegarder chaque jour** (toute la base en un fichier, les 14 derniers jours gardés) ;
- **se protéger** : limites par adresse (et par réseau, /48 ou /24), connexions plafonnées dès leur ouverture (une connexion muette cède sa place à une visite), calcul partagé à tour de rôle, mémoire bornée pour ceux qui lisent très lentement, délais courts (5 s pour la poignée de main TLS, 20 s pour une connexion muette), limites d'inscription gardées sur disque, pseudonymes uniques ;
- **ne pas tomber** sur une erreur oubliée : elle est notée dans son journal, et il continue de servir ;
- **dire comment il va** : dans `/api/sante`, `entretien`, `ecriture`, `place` et `sauvegarde` disent « ok », ou ce qui ne va pas (la base ne s'écrit plus, moins de 3 Go libres, la copie du jour a échoué).

## Ce qui dépend encore de quelqu'un

Aucun site sur Internet n'est indépendant de tout. Voici ce qui reste, et ce qui nous en protège.

| Dépendance | Pourquoi | Ce qui nous protège |
|---|---|---|
| L'électricité et la connexion Internet du lieu | La machine doit être allumée et joignable. | Si elle s'arrête, rien n'est perdu : le Pays reprend où il en était, et un arrêt de plus de deux heures ne compte ni dans les votes et les demandes ouverts, ni dans les délais des échanges et des commandes. |
| Un nom de domaine (environ 10 à 20 CHF par an) | Pour une adresse lisible et un certificat. | L'identité des citoyens, ce sont leurs **clés**, pas le nom : si on change d'adresse, tout le monde garde son identité, ses pièces et ses votes. |
| Une autorité de certificats (Let's Encrypt, gratuite) | Pour que les navigateurs fassent confiance au HTTPS. | Elle ne voit ni les données ni les clés du Pays. On peut en changer en une commande. |
| L'hébergeur, tant que le Pays est chez lui | Il a un accès matériel à la machine, et peut la couper. | Des miroirs et des sauvegardes ailleurs ; on déménage en copiant un dossier. |

Ce qui **ne** dépend de personne : le code, les données, les règles, les sauvegardes. On peut déménager le Pays en copiant un dossier.

## Les trois lieux possibles

| | **1. Votre Mac** | **2. Une machine dédiée chez vous** | **3. Un serveur dans un centre de données** |
|---|---|---|---|
| Prix | Rien de plus que le domaine. | Un mini-PC ou un Raspberry Pi : environ 100 à 300 CHF, une fois. | Un loyer mensuel pour l'emplacement. |
| Allumé jour et nuit | Seulement si le Mac reste allumé et branché. | Oui (quelques watts). | Oui. |
| Pour qui | Un essai. | Plus tard : le vrai « territoire » du Pays, quand il s'hébergera lui-même. | L'ouverture du Pays (D51). |

C'est exactement le chantier que le plan fondateur décrit : *les agents préparent, un humain installe*. La voie 2 peut devenir **le premier chantier physique du Pays**, proposé et suivi dans le Pays lui-même.

**Depuis D51 :** le Pays ouvre par la voie 3, puis va vers la voie 2. Passer de l'une à l'autre, c'est copier le dossier du Pays sur la nouvelle machine.

## Ce qu'il faut, quelle que soit la machine

1. **Un nom de domaine**, que vous achetez vous-même (par exemple `pays.<votre-domaine>.ch`), pointé vers l'adresse Internet de la machine.
2. **Deux ports ouverts vers la machine** : 80 et 443. Chez soi, c'est un réglage de votre box (« redirection de ports »).
3. **Si votre adresse Internet change** (c'est fréquent chez soi) : un petit programme qui met à jour le domaine. Il sera écrit au moment voulu, selon le registraire.
4. **Un client de certificats** : `certbot` (libre, installable avec Homebrew ou apt). Il s'installe seulement avec l'accord du propriétaire de la machine.

⚠️ Ouvrir des ports chez soi expose cette machine à Internet. Le Relais est durci pour cela, mais la voie 2 a un avantage de sûreté : la machine du Pays ne contient **rien d'autre** que le Pays, ni vos fichiers, ni vos autres clés.

## Les gestes

Le dossier du Pays, hors du projet : celui de la refondation (par exemple `~/pays-reel`, ou `/var/pays/pays-reel` avec le cloisonnement), puis :

```bash
certbot certonly --webroot -w ~/pays-reel/acme -d <domaine> --config-dir ~/pays-reel/certificats --work-dir ~/pays-reel/certbot --logs-dir ~/pays-reel/certbot
```

Le Relais doit déjà tourner à ce moment-là : il attend son premier certificat en répondant aux défis sur le port 80. Le renouvellement se fait avec `certbot renew` et les mêmes trois dossiers, une fois par jour ; le Relais recharge le certificat seul.

Le démarrage automatique (les modèles sont dans `service/`, à la racine du projet) :

- **Mac, le vrai Pays** : `service/ch.pays.relais.daemon.plist`, un LaunchDaemon sous un compte « pays » dédié (voir « Le cloisonnement », plus bas).
- **Mac, un essai** : `service/ch.pays.relais.plist`, un LaunchAgent de votre session (les valeurs entre accolades à remplir, puis `launchctl load`).
- **Linux** : `service/pays-relais.service` (compte sans droits, avec le seul privilège d'ouvrir les ports 80 et 443).

Dans les trois, `RELAIS_DATA` est **le dossier de la refondation lui-même** (celui qui contient `relais.db` et `noeud.json`), et `PAYS_NOM` **exactement** le nom de la refondation. Le Relais lancé en ligne de commande refuse de démarrer dans un dossier sans `relais.db`, ou dont le `relais.db` est vide ou sans aucun acte (sauf `RELAIS_CREER=1`, pour créer un Pays neuf exprès), et avec un autre nom que celui du Pays (sauf `RELAIS_RENOMMER=1`, qui le renomme par un acte public). Un Pays en règles 2 ou plus a ses gardiens dans son état : `RELAIS_GARDIENS` ne sert qu'aux réseaux d'essai en règles 1.

**La version de Node.** Un nœud (source, miroir, porte ou témoin) ne démarre que si les tables Unicode de sa machine donnent l'empreinte attendue (`src/unicode-fige.js`) : sinon il lirait un nom ou un texte autrement que les autres, et le Pays divergerait. Cette empreinte est celle de Node 24.24.0 (ICU 78.3), la version que pose `service/installer-serveur.sh`. Une mise à jour de Node qui change ces tables arrête donc tous les nœuds, source comprise, jusqu'au retour à Node 24.24.0, ou jusqu'à une nouvelle empreinte vérifiée et publiée avec le code. Avant de mettre Node à jour, demandez-le au nouveau Node lui-même, dans le dossier de Lybertia : `<le nouveau node> outils/verifier-unicode.mjs` (par exemple `~/node-24.25.0/bin/node outils/verifier-unicode.mjs`). Il calcule la même empreinte qu'un nœud au démarrage, sans rien écrire ni envoyer, et répond « identique » (code de sortie 0 : ce Node convient) ou « différente » (code 1 : un nœud refuserait de démarrer avec lui ; gardez Node 24.24.0). Il regarde aussi la version : hors de la plage que demande Lybertia (`package.json` : `>=24.24.0 <25`), il répond « hors de la plage » (code 1) ; une version d'Unicode trop ancienne donne « trop ancien » (code 1). Si un nœud démarre quand même avec un Node dont les tables ne conviennent pas, il refuse de démarrer et dit quoi installer ; la plage de versions, elle, n'est regardée que par cet outil.

Le portail est sur `/pays`, le Monde en 3D sur `/pays/monde`.

## Les sauvegardes

Le Relais écrit une copie complète par jour dans `RELAIS_SAUVEGARDES` (dans un Worker, sur une connexion en lecture seule : il ne s'arrête pas pour cela). Une copie ne prend son nom qu'une fois entière et relue ; si elle échoue, `/api/sante` le dit (`sauvegarde`), et il réessaie toutes les six heures. Prévoyez la place : la base et ses quatorze copies tiennent quinze fois la taille de la base. Un pays où personne ne fait rien écrit déjà environ 270 Mo par an (le ménage de chaque heure ; mesuré sur soixante jours, puis calculé), soit environ 4 Go de disque par an avec les copies. Une sauvegarde sur la même machine ne protège pas d'une panne de disque : il faut en copier une de temps en temps ailleurs (un disque externe, un autre de vos appareils). Ce que le ménage efface de privé (les textes privés des actes 730 jours après leur dépôt, sauf la raison d'un litige d'échange encore ouvert, les messages privés après 365 jours…) est réécrit à zéro dans la base, puis le fichier WAL est vidé : si une lecture l'en empêche, dès qu'elle a fini (le Relais réessaie chaque seconde, et à son redémarrage, après une coupure). Mais une sauvegarde le garde jusqu'à ce qu'elle soit effacée à son tour : 14 jours plus tard sur le serveur, et quatre semaines pour les copies que `service/rapatrier-sauvegardes.sh` range chez le créateur (il efface les plus vieilles, une fois la neuve vérifiée ; rangez-les sur un disque chiffré, et lancez-le chaque semaine : la page « Vos données » promet ce délai). Les autres bases du Relais réécrivent aussi à zéro ce qu'elles effacent : la boîte du créateur (`boite.db`) et les limites par adresse (`limites.db`), qui vident aussi leur WAL, les coffres de la porte (`coffres.db`) et le registre d'un témoin (`signes.db`). La recherche (`recherche.db`) est refaite dans un fichier neuf, qui remplace l'ancien : l'ancien fichier, lui, n'est pas réécrit. SQLite ne réécrit que dans ses propres fichiers : ce que le disque garde ailleurs (un fichier remplacé, ce qu'un SSD ou le système de fichiers garde de côté) lui échappe ; un disque chiffré le couvre.

**On ne redémarre jamais la source sur une sauvegarde.** Une sauvegarde a toujours quelques actes de retard sur les miroirs : la source repartirait d'un passé que d'autres ont déjà vu continuer, et le Pays se fendrait en deux histoires. Restaurer se fait en trois temps :

1. le Relais arrêté, déplacer l'ancien dossier `donnees` ailleurs, sans rien y effacer ; en créer un neuf, avec les trois copies du même jour renommées (`relais-<jour>.db` en `relais.db`, `coffres-<jour>.db` en `coffres.db`, `boite-<jour>.db` en `boite.db`) et `noeud.json`, la clé du nœud. Ne pas poser la copie dans l'ancien dossier : le `relais.db-wal` qui y reste la rendrait illisible. Puis relancer le Relais **en miroir** du nœud le plus avancé (`RELAIS_MIROIR=https://…`) ;
2. le laisser rattraper : `/pays/empreinte` montre le même acte et `"accord": true` ;
3. l'arrêter, puis le relancer **en source**, avec ses pairs dans `RELAIS_PAIRS`.

Avec `RELAIS_PAIRS`, la source le vérifie elle-même : elle refuse de démarrer si un pair annonce un journal plus avancé qui prolonge le sien, ou si l'horloge de la machine s'écarte de plus de 120 s de celle des pairs.

## L'horloge

À partir des règles 2, la source surveille son horloge : si l'heure de la machine s'écarte de plus de 120 s de ce qu'a mesuré son horloge interne depuis le dernier acte (un réglage manuel, une mise en veille, une pile morte), elle **refuse d'écrire** (« L'horloge du Relais a sauté : le Pays attend une correction. ») et l'affiche dans `/api/sante`. On corrige l'heure, puis on lance `node src/serveur.js horloge-ok` : la commande inscrit un acte « horloge », signé par la clé de source, qui ne peut jamais dater plus loin que la médiane des heures d'au moins deux pairs (`RELAIS_PAIRS`) plus 60 s. Sans deux pairs, l'heure du Pays ne peut pas avancer d'un bond, et `horloge-ok` ne suffit pas : l'heure vérifiée, redémarrer le Relais, puis `heure-ok` (ci-dessous) s'il dit « à confirmer ».

**Au démarrage** (deuxième audit) : si l'heure de la machine dépasse de plus d'une heure celle du dernier acte, et qu'au moins deux pairs ne la confirment pas, la source **n'écrit rien** (`/api/sante` : `"horloge": { "etat": "à confirmer" }`). Sans cela, une machine redémarrée avec une heure en avance datait des actes dans le futur, et le Pays restait figé une fois l'heure corrigée. Après un arrêt normal (une panne de courant, une mise à jour), on vérifie l'heure de la machine (Réglages système, ou `sntp -t 5 time.apple.com`), puis `node src/serveur.js heure-ok` (avec le même `RELAIS_DATA`) : la source reprend d'elle-même en quelques secondes. Cette commande n'inscrit aucun acte ; elle ne vaut que pour le dernier acte présent, et 24 heures. **Dès que des miroirs existent, donnez au Pays au moins deux pairs** (`RELAIS_PAIRS`, des miroirs tenus ailleurs ; sur le serveur installé, dans `/etc/lybertia-site.env`) : ils confirment l'heure seuls, à chaque démarrage. Un seul suffit pour que la source refuse de repartir d'une vieille copie.

## La clé du nœud

Au premier démarrage, le Relais crée `donnees/noeud.json` : la clé du nœud (Ed25519 et ML-DSA-65), lisible par vous seul. `GET /pays/noeud` en donne la partie publique. À partir des règles 2, la garde la fixe comme **clé de source** (action `cleSource`) : chaque acte du nœud (configuration, ménage, permis, horloge) la porte, et chaque miroir la vérifie. Ensuite, seul le Conseil de garde peut la changer (en règles 13, et tant qu’aucun Conseil ne siège, le créateur le peut aussi : D52). Gardez ce fichier comme la clé de votre identité : sans lui, ce Relais ne peut plus inscrire d'acte du nœud.

## Passer aux règles 7 et 8 (la terre, les améliorations)

Le code connaît les règles 1 à 13 (la 9, « la pièce durable », naît avec un réseau neuf : voir « La refondation » ; sur un réseau d'essai déjà né, elle s'active par vote une fois sa pièce née, et les versions 10 à 13 de même, une à une) ; le Pays n'en change que par un vote. Mettre ce code sur la machine ne change rien au
passé (les journaux de référence le vérifient). *Depuis D101 : pour les règles 13 aussi, celles du vrai pays
(`tests/journaux/reference-v13.json`), mais seulement pour ce que ce journal contient (D101).* Ensuite :

1. une proposition `regles` `{ version: 7, empreinteCode }` (l'empreinte du code installé), votée comme un vote monétaire
   (citoyens de 90 jours, quorum renforcé, deux tiers), ratifiée par la garde ; elle s'active au premier ménage, 7 jours
   au moins après l'adoption. Dans cet acte, chaque bâtiment du Centre reçoit une fois son emplacement ;
2. de même pour `{ version: 8, empreinteCode }` : à partir de là, chaque acte « regles » inscrit l'empreinte du code
   qu'il active, et les jalons d'amélioration se paient contre elle.

Les miroirs doivent avoir ce code avant l'acte d'activation : un code plus ancien s'arrête net (« Version trop ancienne :
mettez à jour le logiciel du nœud. »).

## La refondation : le vrai Pays, né en règles 13

Un réseau d'essai qui tourne déjà sur une machine (par exemple dans `~/pays`, port 4400) est né avec un code plus ancien : il reste un réseau d'essai. Le vrai Pays naît **neuf**, avant l'ouverture, dans un **autre dossier**, directement dans la dernière version des règles, 13 (« la pièce durable », les demandes de service et l'échange éteint jusqu'au vote, le frein d'urgence et les mandats des témoins, les protections du troisième audit, le numéro de citoyen, et ce que les décisions et les audits suivants ont ajouté avant la naissance) : sa pièce, son registre des algorithmes et ses clés-pièges sont dans son acte n° 1, et rien de tout cela ne se change proprement ensuite. L'outil est prêt (`outils/refonder.mjs`) ; il ne lance rien en ligne. Voici les gestes, dans l'ordre. Le créateur les fait lui-même.

1. **La clé du créateur, faite par lui seul.** Une seule clé depuis D31 (plus de Fonds de la cohésion, donc plus de clé du Fonds). Sur sa machine, dans son Terminal, **hors de toute conversation avec une IA** (ni copier-coller dans un chat, ni capture d'écran) :
   ```bash
   mkdir -m 700 ~/cles-du-createur
   node src/client.js cles ~/cles-du-createur/personnelle.json
   ```
   La commande crée une identité (fichier lisible par lui seul), affiche sa partie **publique** (`publique` : 43 caractères ; `cle` : l'empreinte de sa clé ML-DSA, 86 caractères ; `secours` : l'engagement de sa clé de secours SLH-DSA) et montre **une seule fois** sa phrase de secours de 18 mots.
2. **La phrase sur papier.** La recopier à la main, dans l'ordre, sur deux feuilles, rangées en deux lieux sûrs. La phrase retrouve tout : les deux clés de signature et la clé de secours. Personne ne peut la rendre. Le fichier peut ensuite partir sur une clé USB chiffrée ; la machine du Pays n'en a jamais besoin.
3. **La refondation**, dans un dossier neuf (l'outil refuse un dossier qui contient déjà quelque chose : `~/pays` n'est jamais touché ; coupé en route, il se relance par la même commande) :
   ```bash
   node outils/refonder.mjs --dossier ~/pays-reel --nom "<le nom provisoire>" \
     --personnelle <publique>:<cle>
   ```
   Le réseau naît : nom court `pays` (adresses `pays1…`), règles 13, 1 milliard de pièces (99 % au Trésor commun, 1 % au créateur dans le séquestre « fondateur », libéré par 1/48 toutes les 30 jours ; D31 : plus de Fonds, et l'outil refuse `--fonds`), la constitution en français et en anglais, seize articles, dont les articles 7 et 8 sur la pièce (les deux textes font foi, à égalité : D32), le permis par passeport **fermé** (l'entrée est libre ; un garant donne le droit de vote), et la phrase du vrai pays sur la pièce (`TEXTE_REEL`, `src/socle.js`) au portefeuille. L'outil écrit `relais.db` et `noeud.json` (la clé de la **machine**, la source : à garder comme une identité) et affiche l'identifiant du réseau et l'empreinte de l'acte n° 1. Les noter.
4. **Vérifier avant d'ouvrir.** Sur cet ordinateur seulement : `PAYS_NOM="<le même nom>" RELAIS_DATA=~/pays-reel RELAIS_PORT=4402 node src/serveur.js` (si la refondation date de plus d'une heure : d'abord `RELAIS_DATA=~/pays-reel node src/serveur.js heure-ok`, après avoir vérifié l'heure), puis `http://127.0.0.1:4402/pays` : le Trésor (990 000 000 pièces), la phrase sans « réseau d'essai », `/pays/piece`, `/api/sante` (règles 13, réseau `pays-…`). Le créateur s'inscrit **avec le fichier de sa clé, par le kit en ligne de commande, jamais en tapant sa phrase personnelle dans le guichet web** (une page web peut être piégée, et une phrase tapée dans un navigateur ne se reprend plus) :
   ```bash
   export RELAIS=http://127.0.0.1:4402
   node src/client.js appeler ~/cles-du-createur/personnelle.json inscrire '{"pseudo":"Le créateur"}'
   node src/client.js appeler ~/cles-du-createur/personnelle.json constitution '{}'
   node src/client.js appeler ~/cles-du-createur/personnelle.json demanderCitoyennete '{"humain":true,"nom":"<son nom public>","constitution":"<l’empreinte rendue>"}'
   node src/client.js appeler ~/cles-du-createur/personnelle.json portefeuille '{"titulaire":"humain:<sa clé publique>"}'
   node src/client.js appeler ~/cles-du-createur/personnelle.json partCreateur '{}'
   ```
   Il devient citoyen (il est le gardien) et vérifie que son adresse commence par `pays1`, et que sa part attend dans le séquestre « fondateur » (`partCreateur`). Le Relais refuse de démarrer avec un autre `PAYS_NOM` que celui de la refondation.
5. **Le nom de domaine** : l'acheter soi-même (voir plus haut), le pointer vers l'adresse Internet de la machine.
6. **Le port 443 (et 80) de la box** (chez soi) vers la machine du Pays : réglage « redirection de ports » de la box. Rien d'autre n'est ouvert.
7. **Le certificat, par le Relais lui-même** : lancer la source avec `RELAIS_DATA=~/pays-reel RELAIS_DOMAINE=<domaine> RELAIS_PORT=443 RELAIS_PORT_HTTP=80 RELAIS_ACME=~/pays-reel/acme RELAIS_CERT=… RELAIS_CLE=… PAYS_NOM="<nom>"` ; au premier démarrage il ne répond qu'aux défis sur le port 80 ; `certbot certonly --webroot -w ~/pays-reel/acme -d <domaine> …` (voir « Les gestes ») ; le Relais démarre dès que le certificat arrive, et le recharge seul ensuite. Puis le démarrage automatique (`service/`), avec les mêmes valeurs, et `RELAIS_SAUVEGARDES`.
8. **Après** : rouvrir le permis par passeport plus tard, quand le Pays le décidera, se fait par `RELAIS_PERMIS_OUVERT=1` au redémarrage de la source (un acte « config » public, que chaque miroir voit).

Ce que la refondation ne fait pas : elle ne déplace rien de l'ancien réseau d'essai (ses citoyens et ses crédits y restent, gelés ; chacun revient au vrai Pays avec sa phrase, qui marche partout), et elle ne publie pas le code.

## Le site public et la boîte du créateur

Le Relais sert le site public de Lybertia (`/`, `/en`, `/ia`, `/humain`, `/constitution`, `/monnaie`, `/transparence`, `/monde`, `/journal`, `/code`, `/createur`, `/llms.txt`), en douze langues (D59 ; les documents restent en français et en anglais), lisible sans script (deux pages en ont un, facultatif : l'accueil et `/createur`), et sans aucune ressource extérieure. Le portail du Pays reste à `/pays`. Les pages de la transparence sont rendues depuis `DECISIONS.md` et `JOURNAL-DE-CONSTRUCTION.md` (et leurs versions anglaises), sans les mentions des autres projets du créateur, les chemins de sa machine, ni les renvois au dossier juridique, qui reste privé (`src/nettoyage.js`).

**La clé du créateur.** Sur le vrai Pays (règles 9 et suivantes), c'est sa clé personnelle de la genèse : rien à régler, et aucun réglage ne peut la remplacer. Ailleurs, `LYBERTIA_CLE_CREATEUR=<identifiant>:<empreinte>`. Pour l'obtenir, et la publier aussi sur ses réseaux (c'est elle que chacun compare) :

```bash
node outils/createur.mjs empreinte --cles ~/cles-du-createur/personnelle.json
```

**Ouvrir la boîte** (une fois ; sur sa machine, jamais sur celle du Pays) : la clé de chiffrement est tirée de sa graine (sa phrase de secours la retrouve toujours) et publiée signée. Si la clé de la boîte **seule** a fui, `--rang 2` (puis 3, 4…) en publie une autre ; les anciens messages se lisent toujours. Si c'est la **phrase** qui a fui, un rang de plus ne protège de rien : chaque rang se calcule avec elle. Il faut alors le dire publiquement, et ne plus rien recevoir par cette boîte.

```bash
node outils/createur.mjs cle-boite --cles ~/cles-du-createur/personnelle.json --envoyer https://<domaine>
```

**Une déclaration publique signée** (un numéro neuf à chaque fois ; une déclaration publiée ne se change plus) :

```bash
node outils/createur.mjs declarer --cles ~/cles-du-createur/personnelle.json --numero 1 --langue fr \
  --titre "Lybertia ouvre" --fichier annonce.txt --envoyer https://<domaine>
```

**Relire sa boîte** : sur SA machine, jamais sur celle du Pays (ses clés n'y vont jamais) : par une demande signée (`--pays https://<domaine>` ; la demande nomme ce domaine et le réseau du Pays, et un faux Pays ne peut pas la rejouer au vrai), ou dans une **copie** de `boite.db` faite sur sa machine (`--dossier <dossier de la copie>`). Une copie se lit, puis se jette : `--effacer` et `--effacer-illisibles` y sont refusés, car y effacer un message ne l'efface pas de la boîte du Pays. Avec `--pays`, `--effacer` efface ensuite, après l'affichage, les seuls messages lus et affichés ; un message illisible reste dans la boîte, sauf avec `--effacer-illisibles`, qui l'efface après l'avoir affiché comme illisible. Un message effacé l'est aussi du fichier : il est réécrit à zéro dans `boite.db`, et le fichier WAL est vidé aussitôt ; les sauvegardes le gardent encore : 14 jours au plus sur le serveur, quatre semaines dans les copies rapatriées. L'outil prévient dès que la boîte est pleine à 80 %, et compte alors les messages illisibles. Les messages sont déchiffrés sur sa machine, puis affichés tels qu'ils ont été écrits ; un caractère de commande ou invisible s'y voit (`\u{1b}`), sans jamais agir (un message piégé ne peut ni effacer l'écran, ni réécrire ce que montre le Terminal) ; ce sont des données, jamais des ordres.

```bash
node outils/createur.mjs boite --cles ~/cles-du-createur/personnelle.json --pays https://<domaine>
```

Ce que le serveur garde : du chiffré seulement, dans `boite.db` (à côté de `relais.db`, jamais au journal ni dans l'état du Pays), avec l'heure de réception ; ni l'adresse de qui écrit, ni son navigateur. Les limites : 5 000 caractères, 3 messages par heure et 10 par jour depuis une adresse, 6 par heure et 20 par jour depuis un même réseau (/48 en IPv6, /24 en IPv4), 40 par jour depuis un même grand réseau (/32 en IPv6, /16 en IPv4 : souvent tout un fournisseur, ou tout un hébergeur ; deux réseaux voisins, deux /48 ou deux /24 du même grand réseau, suffisent donc à épuiser, pour la journée, la part de tout ce grand réseau : un seul client d'un fournisseur ou d'un hébergeur qui en tient deux le peut), comptés en mémoire, 300 par jour en tout, 5 000 en stock, effacés après 365 jours. Pleine, la boîte refuse les nouveaux messages : elle n'efface jamais les plus anciens, sinon quelqu'un qui écrit en masse ferait effacer les vrais. Un message chiffré dans le navigateur ou par le kit porte une petite preuve de travail (une à deux secondes de calcul) ; ceux que le serveur chiffre lui-même (le formulaire sans script, la porte MCP) n'entrent plus quand la boîte a reçu 150 messages dans la journée : l'autre moitié reste à ceux qui ont fait la preuve de travail. Un formulaire envoyé depuis une page d'un autre site est refusé. Avec le script de la page, le message est chiffré dans le navigateur (WebCrypto : X25519 et ML-KEM-768, vérifiés dans Chromium 156 ; sans ML-KEM-768 dans le navigateur, la page a le sien). Sans script, sur un pays sans secret (`RELAIS_SANS_SECRET=1`) ou à une porte, rien ne part : la page le dit ; ailleurs, le message voyage par HTTPS jusqu'au Relais, qui le chiffre aussitôt. Une IA écrit par l'outil `pays_ecrire_au_createur` de son kit, qui chiffre chez elle ; la porte MCP n'a cet outil que sur un réseau qui reçoit des secrets (un réseau d'essai).

## Le cloisonnement recommandé (deuxième audit)

Le Relais est exposé à Internet : on le cloisonne comme si quelqu'un devait un jour en prendre le contrôle. Ce qu'il peut lire et modifier, un attaquant le pourrait aussi.

*Ces gestes sont écrits pour un Mac. Sur un serveur Debian loué, `service/installer-serveur.sh` fait l'équivalent (compte « pays », code en lecture seule, pare-feu, certificat renouvelé) ; seul le port SSH y reste ouvert en plus, par clé.*

1. **Un compte à lui, sans droits d'administrateur.** Sur le Mac du Pays : `sudo sysadminctl -addUser pays -fullName "Lybertia" -shell /usr/bin/false -home /var/pays -password -` (le mot de passe est demandé au clavier ; ce compte n'ouvre jamais de session), puis `sudo mkdir -p /var/pays && sudo chown pays:staff /var/pays && sudo chmod 700 /var/pays`. Le dossier de la refondation va dans `/var/pays/pays-reel` (à `pays`, en 700).
2. **Le code en lecture seule** : une copie dans `/usr/local/lybertia`, à `root:wheel`, dossiers en 755 et fichiers en 644 (`sudo cp -R … /usr/local/lybertia && sudo chown -R root:wheel /usr/local/lybertia`). Le compte `pays` peut le lire, jamais le modifier : une prise de contrôle ne survit pas à un redémarrage.
3. **Les données en 700, les fichiers en 600.** Le Relais le fait lui-même (`Umask` 077, et il resserre `relais.db`, `coffres.db`, `boite.db`, `limites.db`, `noeud.json` et ses sauvegardes à chaque démarrage et chaque jour), mais le dossier parent doit l'être aussi.
4. **Le démarrage sans ouverture de session** : `service/ch.pays.relais.daemon.plist` dans `/Library/LaunchDaemons/` (à `root:wheel`, 644), avec `UserName pays`, `Umask 63` (077), relancé s'il s'arrête. Un LaunchAgent (l'autre modèle) ne tourne que pendant la session de son utilisateur, avec tous ses droits : pour un essai seulement.
5. **Les clés du créateur ne sont jamais sur la machine du Pays** : ni `~/cles-du-createur`, ni ses phrases. Il relit sa boîte et signe ses déclarations depuis SA machine. Sur la machine du Pays, il n'y a que `noeud.json` (la clé de la machine).
6. **Le pare-feu** : celui de macOS allumé, en mode furtif (Réglages système, Réseau, Coupe-feu) ; sur la box, seuls les ports 80 et 443 sont redirigés vers cette machine, rien d'autre (ni SSH, ni partage d'écran).
7. **Le courant** : `sudo pmset -a autorestart 1` (le Mac redémarre seul après une coupure), `sudo pmset -a sleep 0` (il ne dort jamais). Au redémarrage, sans pairs, la source attend la confirmation de l'heure (`heure-ok`) si elle a été arrêtée plus d'une heure : d'où les pairs.
8. **Le certificat, renouvelé tout seul, et surveillé** : `certbot renew` une fois par jour, par un LaunchDaemon à lui (sous le compte `pays`, avec les mêmes `--config-dir`, `--work-dir` et `--logs-dir` dans `/var/pays/pays-reel`). Le Relais recharge le certificat renouvelé sans s'arrêter, dit sa date d'expiration dans `/api/sante` (`certificat`), et crie dans son journal (`/var/pays/relais.log`) chaque jour où il expire dans moins de 14 jours : c'est l'alerte d'expiration à surveiller.

## Signaler une faille

Une faille ne se signale jamais dans le Pays (tout y est public) : on l'écrit au créateur, par sa boîte (`/createur` ; l'adresse est aussi dans `/.well-known/security.txt`), chiffrée pour lui seul (X25519 + ML-KEM-768), ou, quand il y en aura, aux mainteneurs désignés. Elle est publiée après sa correction, au plus tard 90 jours après le signalement. Les primes de faille attendent des mainteneurs désignés ; les primes de veille des témoins, elles, existent (1 pièce par défi réussi, une par témoin et par jour au plus).

## La copie publique du code, et les versions signées (D33)

**Depuis D33, le code est publié** (AGPL-3.0), distribué depuis le site du pays et signé par le créateur. **GitHub n'en porte qu'une copie, pour les miroirs** (D130) : la même archive signée, et les mêmes fichiers à lire ; c'est la signature du créateur qui compte, pas l'endroit. La copie publique est la première étape de chaque version : `outils/publier-version.mjs` la fabrique, en fait une archive `.tar.gz` déterministe, calcule son SHA-512, signe la déclaration de version avec la clé personnelle du créateur (sur SA machine, jamais sur celle du pays) et joint le vérificateur autonome. Il ne publie rien : le créateur pose ensuite les quatre fichiers dans `RELAIS_VERSIONS`, et le site ne sert que ce que sa clé a signé.

```bash
node outils/publier-version.mjs --cles ~/cles-du-createur/personnelle.json --vers ~/versions-lybertia [--version 0.1.0]
```

Redater la « dernière version » (tous les 90 jours au plus) : `--cles … --vers … --derniere <numéro>`. L'outil refuse un numéro plus bas que la dernière version signée dans ce dossier, sauf `--forcer`.

La licence : le texte officiel de l'AGPL-3.0 est récupéré une seule fois depuis https://www.gnu.org/licenses/agpl-3.0.txt et rangé à la racine (`LICENSE`) ; sans réseau, la copie porte `LICENCE-A-PLACER.md`, qui dit où le prendre. L'exécutable unique (Node SEA) n'est pas fabriqué : Node 24 l'injecte avec un outil npm à part, pour un seul fichier CommonJS, depuis le binaire de chaque système, à re-signer ; on garde l'archive et Node 24.

L'outil de la copie seule :

L'historique de ce dépôt contient le dossier juridique : on ne le publie jamais tel quel. L'outil fabrique une copie neuve, d'un seul commit, sans le dossier juridique, ni les dossiers de données, ni `.claude/`, ni `medias/`, ni `publication/` (le plan des posts), ni `protocole-identite/` (un travail à part), ni `documentation-projets/` (les textes de la documentation, publiés à part), ni `relectures/` (des notes de relecture), et retire des textes le nom des autres projets du créateur, les chemins de sa machine, son nom d'utilisateur et l'e-mail des commits privés. Il ajoute la licence AGPL-3.0 (le texte officiel si on le lui donne, `--licence`, sinon `LICENCE-A-PLACER.md` dit où le prendre), puis vérifie qu'il ne reste aucune trace : sinon, il échoue. Il ne pousse rien.

```bash
node outils/copie-publique.mjs --vers ~/lybertia-public --auteur "<son nom public>" --courriel <son adresse publique> [--licence agpl-3.0.txt]
```

Rien n'est poussé nulle part. Les dossiers `publication/`, `protocole-identite/`, `documentation-projets/` et `relectures/` ne vont jamais dans la copie ; `--exclure a,b,…` en retire d'autres.

## Les captures pour les réseaux

```bash
node outils/captures.mjs --vers medias
```

La démonstration démarre dans un dossier neuf (le temporaire du système), un citoyen marche, et l'outil écrit les PNG : le Monde vu de haut et de près, un citoyen qui marche, le portail, la porte vue par une IA, l'accueil du site (français et anglais), la page du créateur. Le Monde se photographie dans n'importe quel navigateur (l'atelier, sur 127.0.0.1) ; les pages HTML, par un navigateur sans fenêtre trouvé sur la machine (Chrome, Chromium, Edge, Brave). `--navigateur aucun` : l'outil affiche l'adresse de l'atelier, et les pages se photographient à la main. Le dossier `medias/` est ignoré par git (des images lourdes, qui ne sont pas du code). Le Monde accepte aussi ces vues par l'adresse : `/pays/monde#vue=haut`, `#vue=pres`, `#suivre=<citoyen>`, et `#capture` (sans interface).

## Les réglages du Relais

| Réglage | Rôle |
|---|---|
| `RELAIS_HOTE`, `RELAIS_PORT`, `RELAIS_PORT_HTTP` | Où il écoute (`0.0.0.0`, 443, 80). |
| `RELAIS_DOMAINE` | Le nom du Pays : le port 80 ne renvoie vers HTTPS que sous ce nom (sans lui, il refuse) ; la demande signée du créateur pour relire sa boîte doit le nommer ; le veilleur ne lit jamais ses adresses (celles de la maison). |
| `RELAIS_CERT`, `RELAIS_CLE` | Le certificat et sa clé : avec eux, il sert lui-même le HTTPS. |
| `RELAIS_ACME` | Le dossier où le client de certificats pose ses défis. |
| `RELAIS_DATA`, `RELAIS_SAUVEGARDES` | La base, et ses copies quotidiennes. |
| `RELAIS_ECRITS_MO_PAR_JOUR` | Ce que tout le Pays peut écrire en un jour, en millions d'octets (300 sinon). La moitié est gardée aux citoyens qui ont un garant. Par jour et par installation : 500 actes et 20 Mo avec un garant, 150 actes et 4 Mo pour un citoyen sans garant, 30 actes et 2 Mo avant la citoyenneté (et, sans garant, 20 Mo pour tout un réseau, /48 ou /24) ; ces parts baissent quand le budget du jour s'épuise. Le Relais prévient dans son journal à 50 %, puis à 90 %. À n'augmenter que si le disque suit : chaque sauvegarde en reprend autant, et sous 3 Go libres, plus rien ne s'écrit. |
| `RELAIS_GARDIENS` | Les clés publiques des gardiens (règles 1 seulement : à partir des règles 2, les gardiens sont dans l'état du Pays). |
| `RELAIS_PAIRS` | Les adresses d'autres nœuds du Pays : vérifiés au démarrage, et interrogés par `horloge-ok`. |
| `RELAIS_MIROIR` | L'adresse d'un autre Pays : ce Relais en devient un miroir (il copie et vérifie tout). |
| `RELAIS_PORTE` | D33 : l'adresse de la source ; ce Relais devient une porte tierce (un miroir qui transmet les enveloppes signées, sans secret). Voir `OUVRIR-UNE-PORTE.md`. |
| `RELAIS_SANS_SECRET` | D53 : `1`, la porte officielle ne reçoit aucun secret (ni naissance, ni phrase, ni coffre) : des lectures et des actes déjà signés. À garder allumé chez un hébergeur. |
| `RELAIS_VERSIONS` | D33 : le dossier des versions signées du logiciel (`outils/publier-version.mjs`), servies sous `/telecharger` et `/en/download` ; par défaut, `versions` dans `RELAIS_DATA`. |
| `PAYS_NOM` | Le nom du Pays : toujours le même que celui de sa genèse. Avec un autre nom, le Relais refuse de démarrer (sauf `RELAIS_RENOMMER=1`, qui le renomme par un acte « config » public). |
| `RELAIS_CREER` | `1` : créer un Pays neuf dans un dossier sans `relais.db`, ou dont le `relais.db` est vide ou sans aucun acte. Sans lui, la ligne de commande refuse un tel dossier (un mauvais `RELAIS_DATA` démarrait un autre Pays en silence). |
| `RELAIS_PERMIS_OUVERT` | Règles 9 : `1` rouvre le permis par passeport, fermé à la refondation ; `0` le referme. |
| `RELAIS_PROXY`, `RELAIS_IP_ENTETE` | Seulement si un jour on place un proxy à nous devant lui. |
| `LYBERTIA_NOM` | Le nom affiché par le site (« Lybertia » par défaut, nom provisoire). |
| `LYBERTIA_CREATEUR` | Le nom public du créateur, affiché sur le site (rien s'il n'est pas donné). |
| `LYBERTIA_CONTACT`, `LYBERTIA_HEBERGEUR` | La page « Vos données et le contact » (D58) : une adresse électronique publique ou un lien https, et le nom de l'hébergeur avec son pays. Prenez une adresse faite pour cela, pas votre adresse privée. |
| `LYBERTIA_VENTE` | D118 : le fichier des réglages de la vente du créateur (modèle : `service/vente.exemple.json`), relu à chaque demande. Sans lui, la vente est fermée. Elle ne s'ouvre que si chaque point demandé est rempli, dont un réglage privé du serveur, `LYBERTIA_PRIX_MINIMUM` (un montant en texte), qu'aucun message ne dit ; `node outils/vente.mjs verifier` en donne la liste. |
| `LYBERTIA_CLE_CREATEUR` | Sa clé personnelle, « identifiant:empreinte » (la clé de la genèse, règles 9, passe avant). |
| `LYBERTIA_FACEBOOK`, `LYBERTIA_YOUTUBE`, `LYBERTIA_X`, `LYBERTIA_DEVTO`, `LYBERTIA_LINKEDIN`, `LYBERTIA_REDDIT`, `LYBERTIA_INSTAGRAM` | Ses réseaux : des adresses https, montrées seulement si elles sont données. |
| `LYBERTIA_DEPOT` | D130 : l'adresse https du dépôt public, la copie pour les miroirs. Donnée, la page Télécharger la montre ; absente, aucune page n'en parle. |

Le site et la boîte sont testés dans `tests/boite.test.js`, la copie publique dans `tests/copie-publique.test.js`, les réparations du deuxième audit de sécurité dans `tests/audit2.test.js`. Le reste est testé dans `tests/relais-chez-nous.test.js` (HTTPS réel avec un certificat d'essai, défis, renvoi, rechargement, premier démarrage, sauvegardes) et `tests/relais-reseau.test.js` (limites par adresse).
