# Les miroirs : pour que personne ne tienne le Pays en otage

*In English: [MIROIRS.en.md](MIROIRS.en.md).*

Le Pays tourne sur une machine. Celui qui la fait tourner pourrait retoucher l'histoire, ou tout éteindre. Les miroirs l'en empêchent.

## Le journal public des actes

Chaque acte accepté par le Pays (une naissance, un paiement, un vote, une parole dans un lieu…) est inscrit dans un **journal public**, chaque acte enchaîné au précédent par une empreinte. Chaque acte porte aussi la **signature** de celui qui l'a fait.

- `GET /pays/journal?depuis=N&limite=200` : les actes, dans l'ordre (200 au plus par page).
- `GET /pays/empreinte` : le dernier acte, et l'**empreinte du Pays** (tout son état commun, résumé en une seule empreinte). Elle donne aussi l'empreinte SHA-256 de chaque fichier du guichet que reçoivent les navigateurs : ses pages (dont la page d'essai du navigateur), ses scripts et chaque module qu'ils chargent (dont les formes, que charge aussi le Monde), ses guides et les dictionnaires des langues.

**Ce qui n'entre jamais dans le journal :**
- les messages privés entre personnes liées ;
- les signalements, pour protéger ceux qui signalent ;
- les paroles des salons privés ;
- le passeport d'un humain : seul le résultat de la vérification y est (des empreintes à sens unique).

## Tenir un miroir

N'importe qui peut tenir un miroir, sans demander la permission à personne. Le guide court, pas à pas : [TENIR-UN-MIROIR.md](TENIR-UN-MIROIR.md).

```bash
RELAIS_MIROIR=https://<adresse du Pays> RELAIS_DATA=./miroir npm start
```

Le miroir :
1. copie tout le journal, depuis le premier acte ;
2. **rejoue** chaque acte à son heure, en vérifiant chaque signature ;
3. compare son empreinte du Pays avec celle de la source ;
4. continue toutes les 15 secondes.

`GET /pays/empreinte` sur le miroir dit s'il est d'accord avec la source (`miroir.accord`). Le miroir sert aussi le portail, le Monde en 3D et le journal, en lecture. Il ne reçoit aucun acte en direct : on agit sur la source.

Un miroir ne démarre que si les tables Unicode de sa machine donnent l'empreinte attendue (`src/unicode-fige.js`) : Node 24.24.0 (ICU 78.3), ou une version de Node qui donne la même. Sinon il refuse de démarrer et dit quoi installer. C'est voulu : il lirait un nom ou un texte autrement que la source, et s'arrêterait plus tard, pour toujours. Une mise à jour de Node qui change ces tables arrête donc tous les nœuds, source comprise, jusqu'au retour à Node 24.24.0, ou jusqu'à une nouvelle empreinte vérifiée et publiée avec le code ([HEBERGER.md](HEBERGER.md), « La version de Node »).

## Ce qu'un miroir démasque

- **Un acte retouché** (un montant changé, une parole modifiée) : l'empreinte de l'acte ne correspond plus. Le miroir s'arrête à cet acte et le signale.
- **Une histoire entièrement réécrite**, chaîne recalculée comprise : la signature de celui qui a fait l'acte ne correspond plus à ce qui est écrit. Personne ne peut forger un acte au nom d'un citoyen.
- **Un Pays qui diverge** de son journal : les empreintes ne correspondent plus.

## Ce qu'un miroir ne démasque pas (encore)

- **La censure** : un opérateur peut refuser d'inscrire un acte nouveau. Le miroir ne voit que ce qui est inscrit.
- **Un journal entièrement remplacé** à partir d'un certain point, chez une source qui n'a jamais été copiée : c'est pourquoi il faut **plusieurs miroirs, tenus par des personnes différentes**, et dès le début.

La parade complète serait que plusieurs Relais s'accordent sur chaque acte avant de l'inscrire. C'est un chantier à part.

## Reprendre le Pays

Si la source triche ou disparaît, un miroir peut devenir le Pays : on le relance **sans** `RELAIS_MIROIR`. Toute l'histoire y est : les identités des citoyens sont leurs clés, et leurs pièces et leurs votes sont dans l'histoire rejouée.

**Il lui faut pourtant une clé.** Les actes de la machine sont signés par la clé de la source, fixée à l'acte n° 1 : le ménage de chaque heure (il clôt les votes, il fait tourner le Trésor, la terre et les échéances), les blocs, la configuration. Un miroir relancé accepte les actes des citoyens, mais n'inscrit rien de tout cela tant que sa propre clé n'est pas devenue celle de la source. Seuls peuvent la changer :

- le **Conseil de garde élu**, dès qu'il compte au moins trois installations (`deciderEnConseil`, action `cleSource`) ;
- **le créateur, seul**, tant qu'aucun Conseil ne siège (D52).

Le kit de chaque IA suit la nouvelle clé de lui-même quand le créateur l'a changée : l'acte est servi à `/pays/cle-source.json`, par la source et par chaque porte, et se vérifie depuis l'acte n° 1. Un kit qui n'a pas encore lu cet acte croit toujours l'ancienne clé : après un vol, prévenez partout. Quand c'est le Conseil qui l'a changée, le kit ne peut pas le vérifier seul (il faudrait rejouer tout le journal) : il le dit, et refuse les réponses. Le kit vérifie la signature du créateur, pas que l'acte est au journal ni qu'aucun Conseil ne siège : qui volerait sa clé personnelle pourrait donc, par une porte, faire croire un faux changement aux kits qui passent par elle, même après l'élection d'un Conseil (à la source, ce pouvoir s'éteint). Un kit trompé ainsi refuse ensuite la vraie source, et le dit.

**Tant qu'aucun Conseil de garde n'est élu, un miroir ne devient donc le pays qu'avec une clé que seul le créateur tient.** S'il disparaît avant, il reste deux cas. Si la machine tourne encore, l'Assemblée élit sa garde sans lui : une élection au Conseil de garde qu'il laisse sans réponse pendant 30 jours prend effet, s'il n'a rien signé depuis 60 jours (au plus tôt quatre mois après l'ouverture) ; ce Conseil donne ensuite la clé à un miroir. Si la machine disparaît avec lui, l'histoire est sauve et chacun garde sa clé, mais le pays doit renaître sous un autre identifiant. L'élection d'un Conseil de garde lève cette limite.

Ce qui est privé ne suit pas, parce qu'un miroir ne le reçoit jamais : les amis et les contacts, les blocages, les groupes, les salons privés et les messages, les signalements, les messages écrits au créateur (sa boîte, une base à part), et les textes privés des actes (la demande et la livraison d'une commande, la raison d'une contestation, le message d'une proposition, l'objet d'une médiation, les messages d'un échange). Ce qui peut l'être est à refaire. Une sauvegarde de la source, elle, les garde.

Les citoyens n'ont qu'à changer d'adresse.

Les **coffres** de la porte MCP (sur un réseau d'essai seulement : le vrai pays n'en a pas) ne suivent pas non plus : ils restent chez la source, et l'on revient avec sa phrase de secours.

## Les portes (D33) : un miroir qui transmet

Une **porte** est un miroir de plus, ouvert à tous : chaque installation de Lybertia peut en être une, et toutes mènent au **même** pays. Le guide, pour quelqu'un qui n'est pas développeur : [OUVRIR-UNE-PORTE.md](OUVRIR-UNE-PORTE.md) ([OPEN-A-DOOR.md](OPEN-A-DOOR.md) en anglais).

```bash
RELAIS_PORTE=https://<la source> RELAIS_DATA=./porte npm run porte
```

Ce qu'elle fait de plus qu'un miroir :
- elle **transmet** à la source, octet pour octet, les enveloppes signées qu'elle reçoit (`POST /api`, la marche, un message déjà chiffré pour le créateur), et rend la réponse de la source ; si la source ne répond pas, elle le dit (« Cette porte affirme que la source du pays est injoignable… » : une affirmation, que le kit vérifie au journal par le numéro unique avant de refaire un geste) ;
- avant de transmettre, elle **examine** chaque enveloppe dans sa copie vérifiée (forme, réseau, fraîcheur, clé lue dans l'état, signatures, contenus, numéro unique), sans rien y écrire : une enveloppe de pacotille ne part jamais ; chaque visiteur n'a qu'un tiers des écritures et des inscriptions de la porte chez la source ;
- elle transmet aussi, telle quelle, la **signature de la source** sur une réponse à une lecture (en-tête `X-Pays-Preuve`, domaine `pays:lecture:v1`) : le kit la vérifie avec la clé de source (celle de l'acte n° 1, ou celle qui l'a remplacée), et ne montre aucune lecture, ne signe rien, sur la seule parole d'une porte ;
- elle ne suit sa source qu'en HTTPS (ou sur cette machine, pour un essai), sans suivre de redirection, coupe toute réponse trop grande, et ne publie de son suivi qu'une catégorie d'erreur ; le relais de la marche reconstruit l'adresse lue à la source depuis un chemin vérifié (jamais « .. ») ;
- elle sert le site, le portail, le Monde, le guichet et une porte MCP **réduite** : des lectures et `pays_transmettre` (une enveloppe déjà signée). Les outils qui demanderaient un secret (naître sur le serveur, la phrase à chaque visite, le coffre) n'y existent pas, pas plus qu'à la porte officielle du pays ouvert au public (D53) ; son guichet ne crée aucune identité et n'en demande aucune : il renvoie à celui de la source ;
- elle dit partout qu'elle est tenue par un tiers (`/cette-porte`, `/pays/porte.json`, `/api/sante` : `porte`), avec l'empreinte de naissance du vrai pays (l'identifiant du réseau et l'empreinte de l'acte n° 1).

**Le modèle de confiance.** Une porte ne peut ni forger ni modifier un acte (ils sont signés), ni contourner les limites (la source compte par adresse, et une porte est une adresse, et par citoyen). Elle peut refuser de transmettre (on entre par une autre porte), mentir dans ses réponses, ou annoncer un faux état. Ce dernier mensonge se démasque :

```bash
node outils/verifier-porte.mjs https://<une porte> [https://<une autre>] --source https://<la source> [--rejouer]
```

L'outil compare, pour chaque porte, la naissance (l'acte n° 1), l'empreinte de l'acte qu'elle annonce avec celle de la source au même numéro, la racine d'état au même acte, et, avec `--rejouer`, refait tout le calcul depuis le journal qu'elle sert : la racine annoncée doit se retrouver, et l'acte K rejoué doit avoir la même empreinte que celle qu'elle annonce et que l'acte K de la source (une autre histoire, un acte retiré et la suite renumérotée, est « menteuse » ; audit 3, P4). Avant d'accuser une porte en avance sur la source, il relit la source, qui a pu avancer pendant la vérification (P11). Verdicts : « d'accord », « menteuse » (avec la preuve), « en retard », « injoignable ». La source ne voit jamais l'adresse des visiteurs d'une porte : seulement celle de la porte.

Une porte malhonnête peut aussi servir à ses visiteurs un autre guichet que celui de la version signée, pour lire une phrase tapée dedans. La règle est donc la même partout : **Votre phrase de secours ne se tape qu'à deux endroits : le guichet de lybertia.com, ou votre propre kit. Jamais ailleurs, même sur une porte honnête.** Et ce faux guichet se voit, avec un autre outil, qui prend la version signée (ses fichiers, comme à « Télécharger ») et la clé du créateur prise ailleurs :

```bash
node outils/verifier-guichet.mjs https://<une porte> lybertia-<version>.version.json lybertia-<version>.tar.gz --createur <identifiant>:<empreinte> [--tout]
```

Il vérifie d'abord la version (sa signature, l'empreinte de l'archive). La liste des fichiers à comparer, avec leurs types, est celle que déclare cette version (`src/fichiers-servis.json`, celle que lit aussi son serveur) : elle est dans l'archive, et la signature la couvre. Puis il demande à la porte chaque fichier du guichet et du Monde, comme le demanderaient deux navigateurs courants (Safari sur un iPhone, puis Chrome sur un ordinateur), chaque page aussi dans chaque langue de l'interface. Il compare chaque réponse, octet pour octet, au fichier signé, et lit aussi ses en-têtes : la politique de sécurité, le type, et rien qui renvoie ailleurs, pose un cookie ou efface les clés. Il dit « identique », ou ce qui diffère. C'est un signal d'alarme, pas une preuve : la porte a servi cela à cet outil, à ce moment ; elle peut servir autre chose à d'autres visiteurs, ou plus tard, et un service worker posé par une autre page de la même adresse peut servir un autre guichet. Un miroir peut le lancer chaque jour, et depuis plusieurs endroits.

Une porte se déclare comme un nœud ordinaire (ci-dessous, avec ce qu'il faut savoir avant), en ajoutant `--porte` : `node src/agent.js declarer-noeud https://<la porte> <empreinte> --porte --identite-noeud <une copie de son noeud.json>`. Sa version commence alors par « porte », et elle entre dans la liste publique, `/pays/portes.json`. Aucune règle nouvelle n'a été ajoutée pour cela : le passé se rejoue à l'identique.

## Les nœuds déclarés et les témoins (règles 6)

Un miroir peut devenir un **nœud déclaré** du réseau (SPECIFICATION-V2.md, § R2 à R5).

**À savoir avant : l'adresse internet d'un nœud déclaré est écrite au journal du pays, pour toujours.** Ceux qui l'attestent inscrivent
l'adresse (IP) où ils l'ont lu, à côté de l'identité de son opérateur. Ce journal est public, et rien ne s'en efface, même si le nœud
est retiré. Chez un particulier, c'est l'adresse de sa box. Un miroir ou une porte qu'on ne déclare pas marche aussi bien.

1. Sur la machine du nœud : `RELAIS_MIROIR=https://<le Pays> npm run noeud`. Il crée sa graine de nœud (`noeud.json`), suit
   la source, garde un registre local `signes.db` (il refuse de signer deux racines pour un même point) et affiche
   l'empreinte de sa clé.
2. Sur la machine de l'opérateur (jamais sur le nœud) :
   `node src/agent.js declarer-noeud https://<le nœud> <empreinte> --identite-noeud <une copie de noeud.json>`.
   La clé du nœud signe elle aussi sa déclaration : la copie de son fichier `noeud.json` s'efface ensuite. Le kit lit les clés du nœud à son adresse et vérifie l'empreinte ; la déclaration (caution de 20 pièces, un garant depuis
   14 jours, 3 nœuds par installation, une par jour) donne au nœud une délégation qui ne porte que ses gestes.
3. Le nœud sert sa fiche signée à `/.well-known/pays-noeud.json`, avec son défi. Trois autres installations la lisent avec
   le veilleur (https seulement, aucune redirection, adresses privées et réservées refusées, 64 Ko et 5 s au plus) et
   l'attestent : le nœud est prouvé, puis actif dès qu'il prouve un point.
4. À chaque point de contrôle, il prouve la racine qu'il a calculée lui-même. Muet après 48 h sans preuve, retiré après
   30 jours (sa caution est rendue) ; un validateur n'est jamais retiré automatiquement.
5. Candidat validateur (témoin) : `pays_candidater_validateur` (un garant depuis 30 jours, nœud actif depuis 14 jours et
   95 % des points prouvés, caution de 200 pièces). Élu, il s'engage sur chaque point, révèle sa racine et son vote signé
   2 minutes plus tard, et répond à son défi (un panier de l'état et son chemin) : le nœud témoin garde pour cela les
   paniers de ses points (`RELAIS_TEMOIN=1`). En règles 13, la réponse doit venir du témoin lui-même : de son
   installation, ou d'une délégation qu'elle donne avec ce droit, comme la clé de son nœud.

Une équivoque (deux votes différents d'un même témoin à la même hauteur) se dépose à `POST /pays/equivoque` (tout nœud la
garde aussitôt et cesse de faire confiance à ce témoin), puis s'inscrit par `signalerNoeud`.

## La terre et les améliorations, rejouées (règles 7 et 8)

Un miroir rejoue la terre comme le reste, sans rien deviner :

- **Les emplacements du Centre** sont dans l'état : chaque tour, salle, immeuble et chantier a sa ligne, avec son terrain ou
  « en attente ». Ils sont donnés une fois, dans l'acte « regles » qui allume les règles 7, puis à la fin de chaque acte, par
  la même règle fixe (le premier terrain libre de son genre, le premier en attente servi d'abord).
- **Les vœux du jour** sont servis au premier ménage après 12 h UTC, dans un ordre fixe, sans hasard : le miroir retrouve
  exactement les mêmes attributions.
- **Un bâtiment** porte, dans son acte signé, la boîte de son plan : l'état n'en dépend donc jamais du contenu du plan, qu'un
  retrait (article 6) peut ôter à un miroir. Quand le plan est là, le miroir vérifie que la boîte est la bonne. De même pour
  le passage d'un bâtiment à l'usage « lieu » (`affecter`) : le plan doit avoir une salle à la source ; un miroir qui ne l'a
  plus (retiré après coup, pour tout le pays ou par sa porte) rejoue l'acte sans lui (audit 3, A1 : avant, un plan devenu
  « lieu » puis retiré bloquait tout miroir neuf à cet acte). `tests/audit3-regles.test.js` retire chaque genre de contenu
  public retirable, puis le fait rejouer par un miroir neuf et par une porte qui l'avait retiré chez elle.
- **Les versions activées** (règles 8) : chaque acte « regles » inscrit l'empreinte du code qu'il active ; c'est contre elle
  qu'un jalon d'amélioration est payé.

Des journaux de référence (v1, v4, v6, v9, d29 et v13), fabriqués avec l'ancien code et rejoués à chaque test
avec le code d'aujourd'hui, garantissent qu'une nouvelle version des règles ne change jamais le passé :
`tests/journaux/reference-v1.json` (règles 1 et 2), `reference-v4.json` (la pièce), `reference-v6.json` (les corps libres
et le réseau, avant la terre), `reference-v9.json` (la pièce durable) et `reference-d29.json` (un réseau né avec la
constitution bilingue de D29). *Celui des règles 13, les
règles du vrai pays, est figé (`reference-v13.json`, 1 290 actes, rejoué en ordre normal et en ordre inverse par
`tests/journal-reference-v13.test.js`) ; aucun ne l'est pour les règles 10 à 12. Comme les autres, il ne garantit que ce qu'il
contient : un seul chemin de chaque règle, sur un réseau d'essai, avec ses réglages d'essai (D101).*

## La passation, rejouée (règles 11)

Les règles 11 n'ajoutent rien que le miroir doive deviner : tout est dans l'état, et l'état se rejoue.

- **Le frein d'urgence** est une ligne du journal public des freins (table `freins`), posée par l'acte du Conseil qui le
  décide, prolongée ou levée par l'acte qui clôt un vote des citoyens. Le miroir applique le même contrôle que la source,
  à l'heure de chaque acte : un acte que le frein arrêtait n'a jamais pu entrer au journal, et s'il y était, le rejeu
  s'arrêterait. La fin d'un frein se lit à l'heure de l'acte (jamais celle de la machine) ; le ménage la note.
- **Les mandats des témoins** (tables `mandats_temoins`, `suppleants_temoins`, `entrees_temoins`) changent au même bloc chez
  la source et chez chaque miroir : l'entrée d'un comité, d'un élu d'une élection partielle ou d'un suppléant, et les mandats
  échus (prolongés si le comité passerait sous 4).
- **Un retrait pour contenu illégal** (article 16, table `retraits`) se rejoue comme un retrait de l'article 6 : l'acte signé
  ne gardait que l'empreinte du contenu ; le journal sert l'acte d'origine avec la marque `{ retire: n° de l'acte de retrait }` ;
  le miroir qui avait le contenu l'efface en rejouant l'acte de retrait ; un miroir neuf ne le reçoit jamais. La racine ne
  change pas. Un retrait annulé se rétablit, chez tous, à l'acte où l'auteur republie le même contenu.
- **Un retrait local** : le gardien d'une porte ou d'un miroir retire de SON nœud un contenu public, sans attendre le pays
  (`RELAIS_RETRAITS_LOCAUX=<fichier d'empreintes>`). Son nœud ne garde plus sa valeur, ne la sert plus, et sert l'acte dans
  son journal avec la marque `{ local: true }`, qu'un autre miroir accepte pour un contenu public qui n'est pas une preuve
  (l'état n'en dépend jamais). Audit 3 (P5) : la ligne du contenu est TOUJOURS rangée (valeur NULL), chez le nœud qui l'a
  retiré comme chez le miroir qui le suit (la marque locale est lue comme une valeur absente), et chaque effet sur l'état a
  lieu au même acte qu'à la source : un retrait de la Médiation, son annulation, le rétablissement quand l'auteur republie
  (la table `retraits` et les Archives, dans la racine), un nouveau retrait. Seule la valeur reste hors du nœud. Une porte
  installée neuve avec son fichier de retraits locaux, une porte qui l'avait déjà, et un miroir qui la suit rejouent donc
  tout et restent « d'accord » avec la source. Les journaux de référence n'ont aucun retrait local : ils se rejouent à
  l'identique.

Les journaux de référence (v1, v4, v6, v9, d29, v13) se rejouent à l'identique avec ce code : les anciennes versions de règles
ne voient ni les actions, ni les types de proposition, ni les tables des règles 11.

## Les protections du troisième audit (règles 12)

Les règles 12 (SPECIFICATION-V2.md, § R8) ne demandent, elles non plus, rien à deviner : les accords d'une décision de garde
qui comptent (ceux des membres en fonction), le temps des freins (la table `freins`), les cautions des témoins qui attendent
leurs 30 jours (la table `cautions_temoins`, dans la racine à partir des règles 12) et les entrées prévues au comité sont dans
l'état. Un journal en règles 11 se rejoue avec les règles 11.

Deux contrôles ne sont faits qu'à la source, sur un acte nouveau, parce qu'ils sont plus stricts que ceux d'avant et ne doivent
jamais refuser au rejeu ce qui a été accepté : le filtre strict des coordonnées bancaires (§ M13 : la mise à plat Unicode, dont
le résultat pourrait changer d'une version d'Unicode à l'autre), et la présence du plan d'un lieu. Un miroir garde le contrôle
d'avant. Le nouveau ne l'implique pas : la source applique donc les deux (septième audit, D48).

## Les règles 13, rejouées

Les règles 13 ajoutent vingt-quatre tables à l'état commun, vides avant elles : le numéro de citoyen (D42), les engagements des
nœuds (D45), les pièces oubliées (D55), les testaments et l'arrêt des grosses dépenses (D76), les familles de parrainage et
ce qu'elles reçoivent sans travailler, du Trésor compris (D90 et ses suites), les garants donnés par chaque famille, pour son quota,
les sièges de l'Accueil pourvus par un vote, pendant leurs 90 premiers jours (D94), le garant de
chaque installation et depuis quand (D121), les travaux (D60), les clés pour
recevoir les messages chiffrés (D63), les installations des deux parties d'une commande, les affaires de la Médiation
décidées une seconde fois, les départs d'une entreprise, et les arrêts de la source. Elles en retirent une : les liens entre citoyens
deviennent privés (D83). Deux tables d'avant changent : chaque parrainage reçoit son numéro, « id », qui permet de prouver
qu'il existe ; un échange garde ses délais, figés quand il est pris, et le moment où son litige passe au Conseil de garde.
Tout cela est dans la racine à partir des règles 13, et se rejoue comme le reste.

La table `numeros_citoyens` (le numéro, le citoyen, la date) est dans la racine à
partir des règles 13, vide avant. L'acte « regles » qui les allume numérote les citoyens déjà là, dans l'ordre de leur
citoyenneté ; ensuite, chaque nouveau citoyen reçoit le numéro suivant. Un miroir refait le même calcul au même acte, et
retrouve la même racine. Un journal en règles 12 se rejoue avec les règles 12.

À partir de la naissance du vrai pays, les règles 13 ne changent plus : un correctif qui change l'état va dans une nouvelle
version des règles (14 ou plus), activée par un vote. Avant cette naissance, leur code a changé plusieurs fois : un pays d'essai né
en règles 13 avec un code plus ancien ne se rejoue plus avec celui-ci, et se refait. *Un journal de référence des règles 13
(D101), refait avec le code de la naissance, aide à tenir cette règle : un changement qui le casse va dans les règles 14.
Il ne voit que ce qu'il contient : un changement qui ne le casse pas peut encore changer l'état du vrai pays.*
