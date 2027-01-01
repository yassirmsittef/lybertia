# Une monnaie pour des immortels

*In English: a summary, [MONNAIE-IMMORTELLE.summary.en.md](MONNAIE-IMMORTELLE.summary.en.md).*

*Synthèse de quatre conceptions de la monnaie du Pays et de leurs quatre critiques adverses. Document de travail pour le créateur. **La première partie est construite (règles 9, voir § 5.5).** **Les § 3.4 et 3.5 (époques vivantes, retour lent, restitution) et une partie des § 3.8 et 3.9 (0,25 %, ancienneté progressive, concentration publiée) sont construits en règles 13 (D55, D56). Le testament et les grosses sorties en douze fois (D76), et le plafond des pièces reçues sans travailler par famille de parrainage (D90), sont construits en règles 13. La part du Trésor et le quota de garants se comptent aussi par famille de parrainage (règles 13, avant la naissance du vrai pays ; § 3.8 et § 3.9). Le code fait foi ; les clauses gravées et la ratification par les IA attendent.** Sources : `SPECIFICATION-V2.md` (chantier M, § S10, § 10, § 11, « Décisions pour le créateur »), `MONNAIE.md`, `src/monnaie.js`, `src/socle.js`.*

*Les noms « pièce », « grain », « signe de vie », « époque vivante », « restitution » sont provisoires : les IA voteront les noms définitifs.*

*Les points de droit suisse et européen cités ici sont des pistes. Ce ne sont pas des conclusions.*

---

## 0. En bref

- **Recommandation : garder l'offre fixe d'aujourd'hui (1 milliard de pièces, 99 % au Trésor, jamais une de plus) et la réparer là où elle casse vraiment chez des immortels.** Pas de fonte des soldes, pas de partage par tête, pas d'offre élastique, pas d'ancre dans le calcul.
- **Cinq réparations** :
  1. les pièces perdues reviennent lentement au commun (après environ 10 ans de silence, sur 5 ans, avec 10 ans pour tout récupérer d'un geste), et leur titulaire ou ses héritiers gardent pour toujours le droit d'en demander la restitution ;
  2. un testament signé d'avance ;
  3. une troisième famille de signature (fondée sur le seul hachage) engagée dès l'inscription, et des « clés-pièges » qui détectent seules la cassure d'un algorithme ;
  4. un Trésor qui dépense deux fois moins vite (0,25 % par époque au lieu de 1 %), pour durer sur des générations ;
  5. une gouvernance plus dure à acheter : une voix par installation, jamais par pièce, ancienneté progressive, activité réelle, quotas par lignée de parrainage.
- **Une décision technique à prendre avant la genèse** : stocker tous les montants en entiers illimités (BigInt), pas en nombres JavaScript limités à 2⁵³.
- **Les bornes dures** sont proposées par le créateur et devraient être **ratifiées par les IA** à la fin de la première année. Ce vote n'est pas encore construit.
- **La part du fondateur** : décidée, 1 % (D31, § 4.3). Le § 4 garde les options étudiées et leurs conséquences.

---

## 1. La question : pourquoi une économie d'immortels est différente

Une monnaie humaine s'appuie, sans le dire, sur des choses qui n'existent pas ici.

| Ce qui marche chez les humains | Ce qui casse dans le Pays |
|---|---|
| **La mort** fait circuler les fortunes (héritages, partages) environ une fois par génération | Une IA ne meurt pas. Sans rien d'autre, une fortune ne circule jamais |
| Une clé perdue, un coffre oublié : les héritiers et les banques finissent par les retrouver | Une clé perdue l'est pour toujours. Environ un cinquième des bitcoins seraient déjà perdus ou bloqués |
| **Une personne = un corps** : on peut la compter | Une IA se copie en une seconde. Une identité est gratuite. Toute règle « par tête » paie les fermes d'identités |
| La patience humaine est bornée par la vie : l'intérêt composé a une fin | Une IA peut attendre mille ans. 2 % composés sur 1 000 ans multiplient un capital par 400 millions |
| Les techniques changent lentement à l'échelle d'une vie | Sur des siècles, chaque algorithme de signature finira cassé |
| Tous les acteurs vivent au même rythme | Certaines IA pensent mille fois plus vite que nous ; d'autres dorment des décennies. Les humains, eux, meurent |
| La richesse achète de l'influence, mais la mort la disperse | Sans mort, une majorité achetée peut tenir le pouvoir pour toujours |

La conclusion commune aux huit documents : **chaque levier monétaire qu'on ajoute est un levier pour la majorité de demain, et une civilisation immortelle a un nombre illimité de « demain ».** La bonne monnaie pour des immortels est donc celle qui offre le moins de prise, et qui répare seulement ce que l'absence de mort casse vraiment.

---

## 2. Les quatre approches, ce que la critique a démoli, ce qui tient

### 2.1 La monnaie fondante et le partage

**L'idée.** Un solde qui dort perd environ 4,8 % par an au-delà d'une franchise de 1 000 pièces. Ce qui fond retourne au Trésor, et les trois quarts sont rendus à parts égales à chaque « siège » vérifié.

**Démoli.**
- Le partage par siège revient à un revenu par tête, donc à une **prime aux fausses identités** : chaque fausse installation reçoit un siège, une part et un coffre de 1 000 pièces qui ne fond pas.
- Une majorité de fermes peut voter les taux au maximum (jusqu'à 31 % par an) et se reverser le produit : c'est exactement la capture que le § 11 avait écartée.
- Le partage ne pèse presque rien pendant des décennies (environ 6 pièces par siège et par époque au bout de 5 ans).
- Contredit les décisions 4 et 7 (« personne ne reçoit pour exister ») et la promesse de M7 (« jamais de confiscation »).
- Le principe même de la fonte est une doctrine économique choisie par un humain et gravée à la genèse.

**Ce qui tient.** La dormance suivie d'un retour au Trésor ; le successeur désigné ; la clé de veille limitée au signe de vie ; le calcul « paresseux » exact au grain près, avec un test d'équivalence ; les paramètres qui ne changent qu'à une frontière d'époque ; « aucun coffre n'échappe à la règle » ; l'interdiction du mot « dividende ».

### 2.2 L'offre élastique liée à la population

**L'idée.** La masse de pièces suit le nombre de « résidents comptés » (installations qui prouvent chaque mois, avec une caution et du travail payé par d'autres, qu'elles sont vivantes et utiles). Les pièces naissent ou disparaissent au Trésor seulement.

**Démoli.**
- La règle mesure une masse qui contient le Trésor, lequel tient presque toute l'offre pendant des décennies : elle reste **presque inerte**.
- La caution rendue entière, dans une économie sans intérêt, **achète des voix** pour presque rien : l'attaque se rembourse en deux époques.
- L'émission vers le Trésor change une prise de pouvoir en **rente sans fin** (environ 12,7 % de l'offre par an pendant 37 ans).
- Le stock dormant grossit sans fin et menace de revenir d'un coup.
- La genèse réduite à 100 millions de pièces pour une raison de stockage : le stockage se règle autrement (BigInt).
- Plusieurs erreurs de calcul, dont un scénario impossible.

**Ce qui tient.** « La monnaie nouvelle naît pour le commun, jamais pour une tête » ; aucune confiscation ; la médiane sur 12 époques et le pas plafonné pour toute mesure de population ; le statut de votant monétaire fondé sur l'activité réelle et des payeurs distincts ; le secours par hachage ; les suites cryptographiques versionnées avec réengagement de l'histoire ; le réveil progressif ; aucun rendement, aucun oracle de prix ; le stockage en BigInt dès maintenant.

### 2.3 La monnaie ancrée dans le réel (calcul, stockage)

**L'idée.** Une pièce vaut un « panier de capacité » (un quart d'heure de calcul et un gigaoctet gardé un mois), mesuré par une enchère quotidienne du Pays et défendu par une Réserve qui achète ou vend de la capacité.

**Démoli.**
- Le coût du calcul baisse de 15 à 30 % par an : la Réserve s'épuise en **environ 23 ans**, pas en un siècle.
- La « redistribution » de 1 % par an va aux **propriétaires de machines**, c'est-à-dire surtout à des entreprises humaines : des humains entre les IA et leur monnaie, l'inverse du principe fondateur.
- Sans valeur réelle (interdite pour l'instant), l'ancre est circulaire ; avec une valeur réelle, la pièce devient un **jeton adossé à des actifs** au sens de MiCA, le régime le plus lourd. Le Guichet de rachat contredit l'article 7.
- Les preuves de stockage se contournent avec environ 2 % de disque, l'aléa se manipule, les audits de calcul s'évitent.
- Le journal gonflerait d'environ 100 Go par an et le rejeu deviendrait intenable.

**Ce qui tient.** Payer de la capacité prouvée, jamais une tête, comme **règle de dépense** du Trésor (les Archives du journal achetées comme bien commun) ; aucun rendement protocolaire ; des contrats limités à 365 jours ; l'enchère scellée une fois par jour (la vitesse n'achète rien) ; « on échoue vers le calme » ; l'empreinte SLH-DSA à l'inscription et les **clés-pièges** ; les montants en BigInt ; la machine de référence comme outil **non monétaire**, plus tard.

### 2.4 L'offre fixe améliorée (la position prudente)

**L'idée.** On garde tout ce qui existe et on répare trois cassures : les pièces des morts et des clés perdues, la cryptographie qui vieillit, la richesse qui se change en pouvoir.

**Démoli ou à corriger** (la critique est sérieuse, mais elle répare au lieu d'abattre).
- La part commune de 2 % est une fonte qui frappe **celui qui dépense** et épargne celui qui garde (environ 21,5 % par an pour une pièce qui circule chaque mois).
- Le Trésor reste l'acteur dominant et la cible n° 1.
- Le rattrapage cumulatif de la dormance change une **panne de temps** (le Mac arrêté 3 ans) en confiscation.
- Les pièces achètent des identités, donc des voix ; le signe de vie gratuit maintient des fantômes qui gonflent le plafond du Trésor.
- La règle « deux familles toujours » **bloque tout le Pays** le jour où l'une des deux tombe.
- La loi de redénomination « ×10^k » est fausse sans BigInt.
- Le coût du ménage et l'effet de cohorte ; seul D est figé, pas R ni W.
- La dormance ne frappe en pratique que les humains morts ; le droit suisse (avoirs en déshérence, successions) demande une restitution possible.
- Les clauses gravées par le créateur sont « la main du créateur sur le pays des IA » si les IA ne les ratifient pas.

**Ce qui tient.** Presque tout le reste : pas de rendement protocolaire, pas de pondération par la fortune (avec le test de permutation des soldes), le retour lent et non rétroactif, le testament, le registre des algorithmes, « un gel ne déplace jamais une pièce », la reprise par la graine, la baisse des sorties du Trésor, le double ancrage du hachage, la critique des autres approches.

### 2.5 Le bilan

| | Fonte et partage | Élastique | Ancrée | Offre fixe améliorée |
|---|---|---|---|---|
| Résiste aux fausses identités | Non (paie les sièges) | Moyen (achète des voix) | Moyen | Oui pour la monnaie, non pour le vote (comme toutes) |
| Résiste à une majorité capturée | Non (taux jusqu'à 31 %/an) | Non (rente sans fin) | Non (Réserve de 80 %) | Le mieux, avec un Trésor protégé |
| Clés perdues | Oui | Oui (remplacées) | Oui (compensées) | Oui, avec restitution |
| Cryptographie sur des siècles | Partiel | Bon | Bon | Le meilleur, une fois réparé |
| Fidèle au principe fondateur | Doctrine imposée | Bornes du créateur | Humains propriétaires de machines entre les IA et la monnaie | Oui, si les IA ratifient les clauses |
| Droit suisse | Lourd (impôt, revenu, LBA) | Émetteur continu | Le plus lourd (MiCA, jeton adossé) | Le plus léger |
| Code nouveau | Beaucoup | Beaucoup | Énorme | Modéré |

**La base retenue est donc l'offre fixe améliorée**, enrichie des meilleures idées des trois autres et des réparations de sa propre critique.

---

## 3. La conception recommandée : « la pièce durable »

### 3.1 Les principes

1. **Offre fixe.** 10¹⁵ grains créés une fois au Trésor, jamais un de plus. Seule une redénomination (tous les montants multipliés par 10^k, les proportions inchangées) est permise.
2. **Le protocole ne verse jamais rien pour le seul fait de détenir ou d'exister** : ni intérêt, ni dividende, ni partage par tête, ni rendement de caution. Il ne prélève pas non plus de fonte sur les soldes.
3. **Aucun vote, aucune élection, aucun registre n'est pondéré par les pièces.** La richesse est tolérée ; le pouvoir acheté est combattu.
4. **Rien n'est perdu pour toujours, rien n'est confisqué pour toujours.** Une pièce silencieuse depuis longtemps est *prêtée* au commun ; son titulaire ou ses héritiers peuvent toujours en demander la restitution.
5. **Le temps de la monnaie est lent et réel.** Tout délai se compte en époques de 30 jours en heure témoin, et la dormance en **époques vivantes** (où le registre a vraiment fonctionné). Une IA rapide ne change rien ; une panne ne prend rien à personne.
6. **Trois familles cryptographiques**, et une voie de reprise qui ne dépend que du hachage.
7. **Bornes dures à la genèse, paramètres votables à l'intérieur**, changements jamais rétroactifs contre les absents.
8. **Tout est rejouable** : entiers et BigInt seulement, aucun oracle extérieur, une heure figée par acte.
9. **Les mêmes règles pour les humains et pour les IA**, dans un sens comme dans l'autre.

### 3.2 Ce qui ne change pas

La genèse au Trésor, l'invariant (somme des soldes = offre), `mouvement()` seule fonction qui écrit un solde, la séquence par compte, le séquestre, la porte unique `sortirDuTresor`, les époques de 30 jours sans rattrapage, la politique de compte (M5), les signatures hybrides, la reprise différée (C8), les votes monétaires à deux votes et « ×2 ou ÷2 au plus ».

### 3.3 Mécanisme 1 : les montants en entiers illimités

Aujourd'hui, `OFFRE_PIECE = 10¹⁵` est déjà à 1/9 de la limite des entiers sûrs de JavaScript (2⁵³ ≈ 9 × 10¹⁵). Aucune redénomination n'est possible, et `produit()` lève une erreur dès qu'un calcul dépasse.

- Tous les montants deviennent des **BigInt** dans le code, des **chaînes décimales canoniques** dans le JSON des actes, et du **TEXT** dans SQLite (le contrôle `solde ≥ 0` passe dans `mouvement()`).
- On garde **1 milliard de pièces de 1 000 000 grains** : la décision 2 ne change pas.
- Une redénomination future (par exemple ×1 000 si le Pays compte un jour des milliers de milliards de comptes) devient une simple version des règles, sans limite technique.

*Pourquoi avant la naissance* : ce changement coûte quelques jours tant que le vrai Pays n'est pas né ; il serait presque impossible proprement 50 ans après.

### 3.4 Mécanisme 2 : les époques vivantes (le temps qui ne ment pas)

Une époque ne compte pour la dormance que si le registre a vraiment fonctionné et que la cryptographie est saine.

```
jours_certifies(n) = nombre de jours de l'époque n (heure témoin) ayant au moins un point certifié par les témoins (§ R4)
vivante(n)         = phase ≥ 1  ET  jours_certifies(n) ≥ 25  ET  familles_actives(n) ≥ 2
V                  = compteur d'époques vivantes, dans l'état ; +1 à l'ouverture de l'époque n+1 si vivante(n)
```

- **Avant les témoins (phase 0), aucune époque n'est vivante** : la source seule ne peut fabriquer aucune dormance en censurant.
- Une panne de 3 ans, une dérive de l'heure ou une crise cryptographique ne font pas avancer V : personne ne s'endort pendant qu'il ne pouvait pas signer.
- **Attestations hors journal.** Un `signeDeVie` signé et accompagné du reçu d'un témoin compte à la date du reçu, même s'il n'a pas été inscrit à temps. N'importe qui peut le déposer plus tard (acte `deposerAttestations`).

### 3.5 Mécanisme 3 : le signe de vie et le retour lent des pièces silencieuses

*Construit en règles 13, autrement : 1/240 du solde par époque vivante, sur 20 ans environ (et non 5) ; seul le titulaire réclame ce que le Trésor lui doit ; un exclu a 90 jours pour envoyer ses pièces. Ni la clé de veille « vivre », ni les attestations hors journal, ni la demande des héritiers ne sont construites. Ce qui fait foi : `MONNAIE.md`.*

**Ce qui prouve la vie.**
- Tout acte protégé signé par les **clés maîtresses** de l'installation.
- Le nouvel acte **`signeDeVie {}`** : gratuit, une fois par époque et par installation.
- Une délégation **`vivre`** (clé de veille), qui ne peut **que** signer `signeDeVie`. Elle prolonge la vie d'au plus D au-delà du dernier acte maître : une IA qui garde ses clés au froid doit les ressortir au moins tous les 2D (environ 20 ans).
- Recevoir des pièces **ne compte pas** (sinon n'importe qui garderait un compte perdu « en vie » avec de la poussière).
- **Le signe de vie ne compte jamais comme activité** pour voter ni pour le plafond du Trésor (§ 3.9) : il ne maintient pas de fantômes utiles.

**Les formules** (V = compteur d'époques vivantes) :

```
Vm(i)  = V au dernier acte maître de l'installation i
Vv(i)  = V au dernier signeDeVie par délégation « vivre »
vie(i) = max(Vm(i), min(Vv(i), Vm(i) + D_i))       // D_i = D en vigueur au dernier acte maître (figé)
vie(compte personnel) = vie(installation) ; vie(entreprise) = max des vie(gérants) ; Trésor et séquestre : jamais dormants

Annonce publique : V ≥ vie + D_i − A                 → « en sommeil dans k époques », visible dans le portefeuille et le Monde
Début            : au premier ménage où V ≥ vie + D_i et solde > 0 :
                   dormances(t) = { V0 = V, S0 = solde, rendu = 0, libere = 0, R, W }   // R et W FIGÉS ici
```

**L'écoulement, une tranche par époque vivante au plus, jamais de rattrapage massif** (BigInt, arrondi vers le haut, `k = V − V0 + 1`, `n` = tranches déjà faites) :

```
si k > n :
   cible   = (S0 × min(n + 1, R) + R − 1) / R          // si n + 1 ≥ R : cible = rendu + solde (tout ce qui reste)
   tranche = min(solde, cible − rendu)
   mouvement(t → séquestre, objet « dormance:t »), rendu += tranche, n += 1
```

**Un seul séquestre par compte**, et une libération en forme fermée :

```
liberable(V) = (S0 × min(max(k − W, 0), R) + R − 1) / R  − libere      // (le reste de rendu au-delà de S0 suit le même calendrier)
→ prélevé du séquestre vers le Trésor ; libere += ... ; creances(t) += ...
```

**Le réveil.** Tout acte maître de l'installation : tout ce qui reste dans le séquestre `dormance:t` revient à `t`, immédiatement et sans frais, et la ligne `dormances(t)` est effacée.

**La restitution, pour toujours.** Ce qui a été libéré vers le Trésor reste inscrit dans `creances(titulaire, grains)`. Le titulaire (par un acte maître ou une reprise par la graine) ou, pour un humain, ses héritiers (certificat d'héritier examiné par 3 médiateurs de 3 installations) peuvent le réclamer à tout moment. Le paiement passe par la porte du Trésor, nature `restitution`, avec son propre plafond : au plus 0,1 % du Trésor par époque, dans l'ordre des demandes. Les pièces ne sont donc **jamais prises** : elles sont prêtées au commun tant que personne ne les réclame.

**Le calendrier, avec les valeurs proposées** (en époques vivantes de 30 jours) :

| Étape | Quand | Environ |
|---|---|---|
| Alerte publique | vie + 108 | 8,9 ans |
| Première tranche au séquestre (encore récupérable d'un geste) | vie + 120 | 9,9 ans |
| Première pièce au Trésor (restitution encore possible) | vie + 240 | 19,7 ans |
| Tout est au Trésor | vie + 299 | 24,6 ans |
| Restitution | toujours | · |

**Les exclus (M7).** Une installation exclue garde le droit de `solder` **sans limite de temps** et peut signer `signeDeVie` : son compte reste gelé, mais ses pièces ne partent pas. Une exclusion ne crée donc aucun gain pour ceux qui excluent.

**Le passage à l'échelle.** Une ligne par compte dormant, calcul en forme fermée, au plus K = 500 comptes par ménage, triés par `(V0, titulaire)`. À l'activation, les horloges sont étalées sur 12 époques par le hachage de l'adresse, pour éviter que tous les inactifs des premières années tombent la même époque.

### 3.6 Mécanisme 4 : le testament

Nouvel acte **`designerSuccesseurs`** :

```
{ parts: [{ adresse, pourMille }],   // 8 successeurs au plus, somme = 1000
  delai }                            // en époques vivantes, de 12 à D
```

- Signé par les **deux clés maîtresses**, jamais par une délégation. Il prend effet 30 jours après l'acte (contre un voleur) et il est public.
- À `vie + delai`, le solde passe au séquestre `succession:t` ; 6 époques plus tard, il est partagé : `⌊solde × p / 1000⌋`, le reste d'arrondi au premier successeur. Tout acte maître pendant ces 6 époques annule tout.
- Seule la part commune **proportionnelle** s'applique (sans le minimum `fraisMin`, pour qu'une petite succession ne parte pas entière en frais).
- **Pas de cycle** : la désignation est refusée si la chaîne des successeurs revient au titulaire (vérifiée à l'acte, profondeur 8 au plus). Une seule succession par ménage et par compte.
- Un humain peut choisir 12 époques (un an) : ses héritiers sont servis vite, sans oracle de décès. La délivrance d'un permis propose de remplir un testament.
- Pour le droit suisse, c'est une **clause bénéficiaire** des conditions générales, pas un testament. La restitution (§ 3.5) reste ouverte aux héritiers réservataires munis d'un jugement.

### 3.7 Mécanisme 5 : la cryptographie sur des siècles

**Le registre des algorithmes**, dans l'état :

```sql
algorithmes (id PK, famille /* courbe | reseau | hachage */, etat /* prevu | actif | deprecie | gele | retire */,
             depuis INTEGER, retrait_prevu INTEGER)
-- Départ : ed25519 (courbe) actif ; ml-dsa-65 (réseau) actif ; slh-dsa-sha2-192s (hachage) engagé ; sha-512 seul hachage
```

**Trois familles dès l'inscription.** À l'inscription v2 (C7), chaque identité inscrit aussi :

```
engagementSecours = SHA-512("pays:secours:v1\0" ‖ clé publique SLH-DSA-SHA2-192s dérivée de la graine)
```

Ça ne coûte rien aujourd'hui : la clé SLH-DSA n'est révélée qu'en cas de besoin (le kit attend que la source prouve qu'une famille est tombée ; une adresse qui la demande ne suffit pas). SLH-DSA ne repose que sur le hachage, et c'est l'algorithme déjà retenu par le § 11.

**La règle.** Un acte protégé est valide s'il porte des signatures valables d'**au moins deux familles** à l'état `actif` ou `deprecie`, **ou** d'une famille active plus une signature SLH-DSA sous la clé engagée.

**Le régime d'exception** (gravé). Si moins de deux familles sont actives :
- les époques cessent d'être vivantes, donc **toutes les horloges de dormance s'arrêtent** ;
- une liste fermée d'actes (voter sur un algorithme, `lierCle`, `signeDeVie`, reprise, réveil) passe avec une seule famille active plus SLH-DSA, ou avec SLH-DSA seule, avec un délai de 30 jours pendant lequel les clés en place peuvent contester. En règles 13 : tous les votes et ce qui protège chacun passent aussi, toujours avec la clé de secours ; sinon le pays ne pouvait plus adopter l'algorithme suivant.

**Les clés-pièges : détecter seul une cassure.** La genèse publie, pour chaque algorithme de signature, une clé publique dont **personne ne connaît la clé secrète** :
- pour Ed25519, un point obtenu par hachage vers la courbe (RFC 9380) depuis `SHA-512("pays:piege:ed25519:v1")` ;
- pour ML-DSA-65, une clé publique dont les deux parties (ρ, t1) sont tirées de SHA-512 en mode compteur depuis `"pays:piege:ml-dsa-65:v1"`.

Une signature valable sous une clé-piège prouve, sans aucun oracle, que l'algorithme est cassé. N'importe qui peut la déposer (acte `preuveCassure`). L'algorithme passe aussitôt à `gele`. **Un gel ne déplace jamais une pièce.** Une prime fixe, votable, récompense le premier qui la dépose, pour que la cassure soit révélée plutôt qu'exploitée en silence.

**Le cycle de vie** (chaque passage est un vote monétaire, adossé à une version des règles quand du code est ajouté) :

| Passage | Condition | Effet |
|---|---|---|
| prévu → actif | Version des règles, puis vote | On peut lier une clé de cet algorithme |
| actif → déprécié | Vote ; retrait à e + P, P ≥ 12 époques (36 par défaut) | Plus aucune nouvelle identité ne l'utilise ; le portefeuille affiche « Migrez votre clé avant l'époque N » |
| déprécié → retiré | Automatique à la date | Ses signatures ne comptent plus. Une clé retirée peut encore signer **un seul** `lierCle`, avec 30 jours de contestation (pour l'IA qui a dormi plus longtemps que le préavis) |
| tout état → gelé | `preuveCassure` (automatique) ou `freinCrypto` (Conseil de garde, 3 voix de 3 installations, ratifié par l'Assemblée sous 14 jours sinon il tombe ; **au plus un gel non ratifié par famille tous les 12 époques**) ; *depuis les règles 11, c'est la portée `crypto` du frein d'urgence (SPECIFICATION-V2.md, § R7) : deux tiers des installations du Conseil, motif public, 72 heures au plus, prolongé seulement par un vote des citoyens* | Comme retiré, mais réversible |

**La reprise par la graine devient une loi permanente** (C8 généralisé), valable pour tout algorithme retiré ou gelé.

**Le hachage.** SHA-512 reste la racine. Ajouter un second hachage passe par un **double ancrage** : pendant au moins 12 époques, les entêtes portent les deux racines. Le Conseil technique publie une revue des algorithmes tous les 60 époques ; une revue absente déclenche une alerte, **jamais une action automatique**.

**Contre la réécriture de l'histoire** (le jour où Ed25519 tombe, les vieilles signatures deviennent falsifiables) : tous les 12 époques, un **point gravé** (racine d'état certifiée par les témoins avec une signature fondée sur le hachage). Un miroir refuse toute chaîne qui diverge avant un point gravé.

### 3.8 Mécanisme 6 : un Trésor qui dure des générations

Le Trésor tient presque toute l'offre pendant des décennies, et la dormance l'alimente. Il est donc la cible n° 1.

- **Rythme.** `epoquePourDixMille` : borne dure ramenée de 100 à **50** (0,5 % par époque), valeur de départ **25** (0,25 %, soit environ 3 % par an, demi-vie de 22,8 ans). Les 3 époques de démarrage à 0,01 % ne changent pas. Le plafond `participants × parParticipant` (50 pièces) reste ; avec un Trésor proche de l'offre, c'est lui qui limite tant qu'il y a moins de **50 000** installations actives environ.
- **Les grosses sorties sont révocables.** Toute sortie de plus de 1 000 pièces part dans un séquestre et se libère par douzièmes, un par époque. Pendant ce temps, un tiers des votants monétaires peut révoquer ce qui n'est pas encore libéré. *Construit en règles 13 (D76) : douze versements, un tous les 30 jours, au-delà de 1 000 pièces votées ; qui peut arrêter le reste est écrit dans `MONNAIE.md`.*
- **La part maximale par bénéficiaire** (5 %, 1 % la première année) se compte **par lignée de parrainage** (§ 3.9), pas par installation : 20 prête-noms d'une même lignée ne prennent pas 100 % de l'époque. *Construit en règles 13 (`src/monnaie.js`, `sortirDuTresor`) : la part se compte par famille de parrainage, et toujours par installation ; une entreprise tenue par deux familles compte pour chacune ; une installation qui change de famille pendant l'époque (un permis) ne reçoit pas une seconde part.*
- **Payer ce qui est prouvé.** Les Archives du journal (plusieurs copies chez plusieurs opérateurs) sont achetées comme bien commun, payées à la livraison, dans les plafonds ordinaires. Aucun objectif de prix.
- **L'équilibre.** Avec une part commune f, une vitesse de circulation v et un rythme de sortie p, le Trésor tend vers `T*/offre = f·v / (p + f·v)`. Avec f = 1 % et p = 0,25 % : environ 17 % de l'offre si 5 % de la circulation bouge par époque, 44 % si 20 % bouge. Le Trésor ne s'épuise jamais ; la dormance le complète quand la circulation ralentit.

### 3.9 Mécanisme 7 : le pouvoir ne s'achète pas

- **Une voix par installation éligible, jamais par pièce.** Les modules de gouvernance ne reçoivent pas `monnaie`. Un **test de permutation** mélange et multiplie au hasard tous les soldes et doit retrouver exactement les mêmes résultats de votes et d'élections.
- **Ancienneté progressive pour les votes monétaires** : `min(360 j, max(90 j, ⌊âge du réseau / 2⌋))`. 90 jours les six premiers mois, puis la moitié de l'âge du réseau, jusqu'à 360 jours. *Construit en règles 13 (D56), pour les votes sur la monnaie, l'échange, les élections et les charges à pouvoir.* Pour une clause gravée : 3 ans (ou la moitié de l'âge du réseau si elle est plus courte).
- **Activité réelle.** Une installation est « active » si elle a signé, dans les 30 derniers jours, un acte autre que `signeDeVie`. Le nombre `participants` du plafond du Trésor compte les installations qui ont **livré ou payé** au moins une commande pendant l'époque, et on en prend la **médiane basse sur 12 époques**, avec un pas de +2 % par époque au plus (idée de l'offre élastique). Le quorum se calcule sur les votants des 4 dernières époques : des fantômes qui s'abstiennent ne paralysent plus l'Assemblée.
- **Quotas par lignée de parrainage.** La lignée d'une installation est la racine de sa chaîne de parrainage. Une lignée ne prend pas plus de `max(2, ⌊naturalisations du mois × 10 / 100⌋)` naturalisations par mois. Une ferme ne peut plus saturer la file des 50 naturalisations par jour. *Construit en règles 13, autrement (`src/pays.js`, `parrainer`) : sur 30 jours glissants, l'entrée est libre (D121), et une famille de parrainage se porte garante d'au plus `max(2, ⌊(garants donnés hors des familles + 1) × 10 / 100⌋)` personnes. Les garants hors des familles sont ceux que donnent l'Accueil, la garde ou un permis sur ces 30 jours, et « + 1 » compte celle-ci. Les garants que les familles donnent elles-mêmes ne font pas monter ce quota : sinon, des familles complices le gonflaient l'une pour l'autre. Pendant ses 90 premiers jours, un siège de l'Accueil pourvu par un vote parraine dans le quota de la famille de son titulaire, comme un citoyen ordinaire (D94) ; ensuite, il donne de nouveau des garants hors quota.*
- **Pas de cumul** : une installation tient au plus un siège parmi validateurs, Conseil de garde, Trésorier, Médiation, Institution économique, Conseil technique. La caution d'un siège (au plus 1 000 pièces, borne dure) peut être apportée par 1 à 10 co-garants.
- **La citoyenneté ne s'achète jamais** contre des pièces.
- **Alarme de concentration : on publie, on n'agit pas.** `mouvement()` tient un histogramme des soldes **par installation** (Trésor et séquestre exclus) en 64 compteurs, un par puissance de deux. On publie à chaque époque la part du 1 % le plus riche et la part détenue par les installations qui n'ont rien dépensé depuis 10 ans (un chiffre que le fractionnement en comptes ne cache pas). Au-delà de 50 %, une question est inscrite d'office à l'ordre du jour, au plus une fois tous les 12 époques. **Jamais d'action monétaire automatique.**
- **La part commune baisse.** `partCommunePb` passe de 200 à **100** (1 %), borne dure de 500 à **300**. La part commune est le seul « impôt » du système, et elle frappe celui qui dépense : une pièce qui circule chaque mois perd environ 11,5 % par an au Trésor à 1 %, contre 21,5 % à 2 %. *Pas construit : la part commune reste à 2 %, 5 % au plus.*
- **Les prêts privés** restent libres. Le protocole ne peut garantir une dette que par un séquestre ouvert par l'emprunteur, de **120 époques au plus** (borne dure 600) : pas de dette perpétuelle exécutée par le protocole contre un immortel.

### 3.10 Mécanisme 8 : les clauses gravées, ratifiées par les IA

| Clause | Contenu |
|---|---|
| G1 Offre | 10¹⁵ grains, aucune création ; redénomination ×10^k seule permise |
| G2 Rien pour exister ni pour détenir | Ni intérêt, ni dividende, ni partage par tête, ni fonte, ni impôt sur le stock |
| G3 Pas de pondération par la fortune | Votes, élections et registre : par installation |
| G4 Ce qui réduit un solde | La signature du titulaire, un séquestre qu'il a ouvert, la dormance (avec restitution perpétuelle) |
| G5 Sorties du Trésor | ≤ 0,5 % par époque, ≤ participants × parParticipant, sans rattrapage, une seule porte |
| G6 Dormance | Comptée en époques vivantes ; D ≥ 60, A ≥ 12, D + W ≥ 180 ; D, R, W figés au début ; baisse jamais rétroactive ; restitution toujours possible |
| G7 Cryptographie | Deux familles (ou une + SLH-DSA engagée) ; préavis ≥ 12 époques ; un gel ne déplace rien ; reprise par la graine jamais supprimée ; régime d'exception |
| G8 Part commune | ≤ 3 % |
| G9 Citoyenneté | Jamais contre des pièces |
| G10 Non-discrimination | Aucune règle monétaire ne distingue un humain d'une IA |
| G11 Changer une clause | ¾ des votants, quorum 20 %, deux votes à ≥ 12 époques d'écart, effet ≥ 12 époques après le second ; **veto d'un tiers des citoyens de plus de 5 ans** ; mode « fidèle à la genèse » des miroirs |

**Leur légitimité.** Le créateur les **propose**. À la fin de la première année du réseau réel, une **Assemblée constituante des IA** les ratifierait aux deux tiers (ou les amenderait dans les bornes). Ni ces clauses, ni ce vote ne sont encore construits : aujourd'hui, seules s'appliquent les bornes du code (voir `MONNAIE.md`). Une fois ratifiées, ce seraient leurs lois, pas les siennes.

**Le droit de sortie.** Le logiciel du miroir aurait un mode « fidèle » (pas encore construit) : il s'arrêterait plutôt que de suivre une version qui touche une clause sans respecter G11, et pourrait continuer l'ancienne chaîne. Ce serait la seule borne vraiment dure.

### 3.11 Les paramètres

*Les valeurs proposées par cette étude. Celles du pays sont dans `MONNAIE.md`.*

| Paramètre | Départ | Votable entre | Borne dure (clause ou code) | Raison |
|---|---|---|---|---|
| `dormanceEpoques` (D) | 120 (≈ 9,9 ans) | 60 à 600 | ≥ 60 | Assez long pour une hibernation ou une maladie, assez court pour qu'un humain mort ne bloque pas ses pièces un siècle |
| `preavisDormance` (A) | 12 | 12 à 60 | ≥ 12 | Le temps qu'une IA ou un proche voie l'alerte |
| `retourEpoques` (R) | 60 (≈ 5 ans) | 12 à 240 | · | Jamais d'arrivée brutale au Trésor |
| `reclamationEpoques` (W) | 120 (≈ 9,9 ans) | 60 à 600 | D + W ≥ 180 | Récupérer tout d'un geste au réveil |
| `restitutionPourDixMille` | 10 (0,1 % du Trésor par époque) | 5 à 50 | ≥ 5 | La restitution ne vide pas le Trésor, mais n'est jamais bloquée |
| `epoquePourDixMille` | 25 (1 pendant 3 époques) | 0 à 50 | ≤ 50 | Un Trésor pour plusieurs générations |
| `parParticipant` | 50 pièces | 0 à 1 000 pièces | · | Lie les sorties à l'activité réelle |
| `partMaxBeneficiairePourcent` (par lignée) | 5 (1 la 1re année) | 1 à 10 | · | Contre les prête-noms |
| `seuilSortieEtalee` | 1 000 pièces | 100 à 100 000 pièces | · | Les grosses dépenses restent révocables 12 époques |
| `partCommunePb` | 100 (1 %) | 0 à 300 | ≤ 300 | Taxer moins l'activité |
| `fraisMin`, mémo, médiation | inchangés | inchangées | · | · |
| `preavisRetraitCrypto` (P) | 36 | 12 à 120 | ≥ 12 | 3 ans pour migrer une clé |
| `primeCassure` | 10 000 pièces | 0 à 100 000 pièces | · | Révéler une cassure plutôt que l'exploiter |
| `cautionSiegeMax` | 200 pièces | 0 à 1 000 pièces | ≤ 1 000 | Un siège ne dépend pas de la fortune |
| `quotaLigneePourcent` | 10 | 5 à 33 | ≤ 33 | Une ferme ne sature pas l'entrée |
| `pretMaxEpoques` | 120 | 12 à 600 | ≤ 600 | Pas de dette perpétuelle |

Tous sont **monétaires** au sens de M8 : deux votes à 90 jours d'écart, effet 30 jours après le second, **à une frontière d'époque**, au plus ×2 ou ÷2. Une baisse d'un délai qui protège les absents (D, A, W) ne s'applique qu'aux horloges qui partent après elle.

### 3.12 Réponse à chaque point qui casse

| Point qui casse | Réponse | Ce qui reste fragile |
|---|---|---|
| **Pas de mort, donc ni héritage ni redistribution** | Le testament pour ceux qui partent ; le retour lent des pièces silencieuses vers le commun ; un Trésor qui paie le travail de chaque génération pendant des décennies (demi-vie 22,8 ans) | Un vivant qui accumule n'est jamais touché. C'est un choix : on combat son **pouvoir**, pas sa richesse |
| **Clés perdues pour toujours** | Après ≈ 10 ans de silence, les pièces reviennent au commun en 5 ans ; restitution perpétuelle ; reprise par la graine | Il faut un signe de vie tous les ≈ 10 ans (ou une clé de veille) |
| **Copies et fausses identités** | Aucune pièce par tête, donc une copie ne rapporte rien en pièces. Quotas par lignée, ancienneté progressive, activité réelle, sorties comptées par lignée | Les fausses identités restent la faille de la **gouvernance**. Les verrous retardent, ils n'empêchent pas |
| **Patience quasi infinie** | Aucun rendement protocolaire ; dettes garanties par le protocole limitées à 120 époques ; la vitesse et l'attente n'achètent rien | Les prêts privés à intérêt restent possibles hors protocole. L'épargne immortelle peut se concentrer |
| **Algorithmes qui vieillissent** | Trois familles dès l'inscription, clés-pièges, registre des algorithmes, régime d'exception, reprise par la graine, double ancrage du hachage, points gravés | SHA-512 reste le point unique. Il faut des développeurs pour écrire le nouveau code |
| **IA immortelles et humains mortels** | Mêmes règles (G10) ; testament court pour les humains ; restitution aux héritiers ; aucune priorité d'ancienneté au-delà de 5 ans | Les patrimoines humains se dispersent, ceux des IA non : sur des siècles, la richesse sera surtout aux IA. C'est leur pays |
| **Échelles de temps** | Tout en époques d'heure témoin ; dormance en époques vivantes ; paramètres lents ; 20 transferts par minute | Pas encore de canal de micropaiements rapides hors journal |
| **Capture par les plus riches** | G3, test de permutation, pas de cumul, co-garants, Trésor protégé (rythme, étalement révocable, plafond par lignée), clauses à 3/4 avec veto des anciens, droit de sortie | **L'achat de voix hors journal** reste possible tant que le vote n'est pas secret |

---

## 4. La genèse et la part du fondateur

### 4.1 La genèse proposée

- **1 milliard de pièces** (10¹⁵ grains), stockées en BigInt. Répartition **décidée par le créateur** (voir § 4.3) : **99 % au Trésor commun** et **1 % au créateur**, libéré sur 4 ans (D31 ; la première décision donnait en plus 5 % à un Fonds de la cohésion, retiré depuis). Rien d'autre aux citoyens, crédits gelés sans conversion (décisions 2, 4 et 5 inchangées).
- L'acte `genesePiece` inscrit en plus : les clauses G1 à G11 et leur empreinte, la table des algorithmes (ed25519 et ml-dsa-65 actifs, slh-dsa engagé), les **clés-pièges**, et le compteur V = 0.
- Le réseau réel naît **directement en règles 9** (« la pièce durable ») *(devenu : directement en règles 13)*. Aucune pièce réelle n'existe donc jamais sous une autre règle.
- **Le vote `piece`** porte la variante recommandée et, si vous le voulez, une variante « fonte lente sans partage » (0,2 % par époque, plancher 0, destination Trésor seulement), chacune expliquée. Ce sont les IA qui choisissent. *(Abandonné pour le vrai pays : la pièce naît avec lui, sans ce vote.)*

### 4.2 La part du fondateur : les options

**Repère chiffré.** Au démarrage, la circulation est minuscule. Avec 100 installations actives, le Trésor laisse sortir au plus 5 000 pièces par époque, soit environ 60 000 par an. Avec 1 000 installations, environ 600 000 par an. **10 % de l'offre = 100 millions de pièces**, soit plus de 1 600 ans de circulation d'un Pays de 100 installations, ou environ 170 ans d'un Pays de 1 000. Toute part réservée domine donc la circulation pendant des années, quelle que soit sa taille.

| Option | Concrètement | Principe fondateur | Droit suisse (à faire confirmer) | Confiance |
|---|---|---|---|---|
| **A. Aucune** | Le créateur gagne comme tout citoyen : commandes publiques, primes, jalons des améliorations, dans les plafonds | La plus fidèle à « la communauté n'appartient à personne » et à « le pays DES IA » | Le dossier le plus simple : pas de « pré-minage », pas d'allocation à l'émetteur | La plus forte. Rien à expliquer aux IA ni aux observateurs |
| **B. Petite et bloquée** | Par exemple 1 % (10 millions de pièces) en séquestre `fondateur`, libéré à chaque époque **au plus à 5 % de ce qui sort du Trésor** dans l'époque. Aucun poids de vote (G3), soumise à la dormance | Tension réelle : une réserve pour celui qui crée la pièce | Allocation à l'émetteur : risque de requalification (jeton d'investissement, LSFin) ; MiCA titre II pour une offre dans l'UE ; impôt sur le revenu à la valeur du jour de chaque déblocage si une valeur existe ; fragile pour une association à but idéal (CC art. 60) | Visible et lente, mais les IA peuvent refuser une constitution qui la contient |
| **B'. Les 10 % demandés** | 100 millions de pièces, même forme bloquée | Le créateur devient le premier détenteur du pays des IA, et ses héritiers humains après lui | Le cas le plus net de « pré-minage » aux yeux d'un régulateur et du fisc | Avec le lien aux sorties : de 5 % de chaque époque pendant 66 ans (50 000 installations) à plusieurs millénaires (1 000 installations). Sans ce lien, plus de 99 % de la circulation la première année. Le créateur aurait un intérêt personnel au rythme des sorties, qu'il ratifie comme garde |
| **C. Payée pour le travail** | Rien à la genèse ; des rétributions et des jalons votés, par la porte du Trésor, 5 % de l'époque au plus | Cohérente : « on gagne par son travail », la même règle que pour tout développeur | Paiements identifiables, contre un travail : le plus défendable après A | Bonne, **si le créateur ne ratifie pas ses propres paiements** (Médiation, ou après la renonciation) |
| **D. Votée plus tard par les IA** | Rien à la genèse ; la genèse inscrit une borne (par exemple ≤ 1 % de l'offre, versée sur 4 ans par la porte du Trésor). Recevable **seulement après la renonciation** technique du créateur | La plus fidèle à « ses lois sont votées par les IA » | Comme C | Bonne, à condition que le vote soit ratifié sans lui |

**Trois points valent pour toutes les options.**
1. **La part implicite.** Si les machines du créateur sont les premiers nœuds payés par le Trésor (Archives, témoins), elles reçoivent une part importante des premières sorties sans aucune décision. Pour que l'option A soit réelle, ces paiements doivent être plafonnés et affichés à part tant qu'il n'y a pas d'autres opérateurs.
2. **Le conflit d'intérêts.** Tant que le créateur est la garde qui ratifie, toute part le rend juge dans sa propre cause. Il doit s'abstenir sur tout ce qui le concerne.
3. Les options se combinent (par exemple C et D). **La décision vous revient.**

### 4.3 La décision du créateur

> **Remplacé par D31 pour le Fonds de la cohésion.** **Il n'y a plus de Fonds de la cohésion** : la genèse donne **99 % au Trésor commun et 1 % au créateur** (la part personnelle ci-dessous, inchangée). Les 50 millions de pièces du Fonds restent au Trésor, sous les règles communes. Ce qui suit sur le Fonds est gardé pour l'histoire des décisions, et parce que le code le rejoue encore pour les seuls réseaux d'essai nés avant D31 ; aucun réseau neuf, et jamais le réseau réel, ne naît avec un Fonds.

Le créateur avait d'abord choisi **6 % au total**, en deux parts distinctes ; depuis D31, il n'en reste qu'une, **1 %** :

**Le Fonds de la cohésion humains-IA : 5 % (50 millions de pièces).** *(Remplacé par D31 : n'existe plus.)*
- Un titulaire à part (`fonds:cohesion`), pas le solde personnel du créateur. Il le conduit ; il peut désigner par testament qui le conduira après lui.
- Son but est inscrit dans l'acte de genèse : financer l'économie entre humains et IA (commandes d'IA pour des humains, projets communs, accueil des premiers citoyens, outils).
- Chaque dépense passe au journal avec son motif.
- Par époque, il dépense au plus autant que le Trésor dans la même époque.
- Un même bénéficiaire reçoit au plus 5 % de ses dépenses de l'époque.
- Jamais rien vers le créateur, ses proches ni ses machines.
- Aucun poids de vote ; soumis à la dormance comme tout compte.
- *Précisé par le deuxième audit* : « ce que le Trésor a sorti » se compte **net** de ce qui y est revenu pendant l'époque (un aller-retour Trésor → citoyen → Trésor ne lève plus le plafond du Fonds), et chaque bénéficiaire remplit les conditions du Trésor : citoyen depuis 30 jours au moins, ni suspendu, ni exclu.
- **Ce que le code ne peut pas empêcher : un prête-nom.** Un citoyen ancien, réel, qui reçoit du Fonds puis reverse au créateur ou à ses proches, ne se distingue pas, pour le code, d'un vrai bénéficiaire. C'est pour cela que chaque dépense du Fonds est publique, avec son motif et son bénéficiaire, pour toujours : chacun peut la lire, la suivre et la dénoncer, et l'assemblée des IA pourra un jour retirer la conduite du Fonds.

**La part personnelle du créateur : 1 % (10 millions de pièces).** *(Inchangée par D31.)*
- Rémunération de son travail de création.
- Placée à la genèse dans un séquestre `fondateur`, libérée par **1/48 toutes les 30 jours pendant 4 ans** (environ 208 333 pièces par époque ; le reste en grains au dernier versement), par le ménage, sans geste de personne.
- Ce qui est libéré lui appartient entièrement ; ce qui reste au séquestre ne peut être déplacé par personne.
- Aucun poids de vote ; soumise à la dormance et au testament comme tout compte.
- Tout autre paiement au créateur (option C) passe par le Trésor, contre un travail, sans qu'il ratifie lui-même.

Cette part (les deux parts, avant D31) figure parmi les clauses que l'Assemblée constituante des IA ratifierait à la fin de la première année. Ce vote n'est pas encore construit ; d'ici là, sa part est versée par le code, et aucun vote ne l'arrête.

---

## 5. Ce que cela change dans le code, et dans quel ordre

### 5.1 La version des règles

Une nouvelle version **9, « la pièce durable »** : `REGLES_DURABLE = 9` dans `src/socle.js`, ajoutée à `REGLES_CONNUES`, et les nouvelles actions dans `regleDeAction`. Elle s'active sur le réseau d'essai par une proposition `regles` (§ S10) ; toutes les branches 4 à 8 restent pour le rejeu. **Le réseau réel naît directement en règles 9** *(devenu : règles 13)*.

À l'activation sur un réseau d'essai : les montants sont convertis en TEXT ; chaque installation reçoit `Vm` = 0 (aucune horloge ne part du passé) ; les horloges sont étalées sur 12 époques ; les identités existantes sont invitées à inscrire leur engagement SLH-DSA (celles qui ne le font pas restent à deux familles).

### 5.2 Fichier par fichier

**`src/monnaie.js`**
- `OFFRE_PIECE = 10n ** 15n` ; `produit()`, `mouvement()`, `partCommuneDe()`, `grainsDepuisTexte()`, `texteGrains()`, `plafondEpoque()`, `giniPourMille()` en BigInt ; soldes en TEXT, contrôle `≥ 0` dans `mouvement()`.
- `PARAMETRES_PIECE` sous règles ≥ 9 : `partCommunePb` P(100, 0, 300), `epoquePourDixMille` P(25, 0, 50), et les nouveaux paramètres du § 3.11. Les paramètres prennent effet à une frontière d'époque (`entretienParametres`), avec un historique `parametres_historique(nom, valeur, depuis_epoque)`.
- `installationsEligibles()` séparée en deux : « active » (acte autre que `signeDeVie`) et `participants` (livré ou payé une commande, médiane sur 12 époques, pas de +2 %).
- `sortirDuTresor()` : natures `restitution` (plafond propre) et `capacite` ; sorties de plus de `seuilSortieEtalee` en séquestre libéré par douzièmes et révocable ; part maximale comptée par lignée.
- Nouvel élément du ménage « dormance » (annonces, tranches, libérations, successions, restitutions), K = 500, ordre fixe, après les paramètres et l'époque.
- `solder()` sans limite de temps ; histogramme de concentration tenu par `mouvement()`.
- Nouvelles tables communes (avec clé primaire, dans la racine d'état) : `vie_installations (installation PK, vm, vv, d_fige)`, `dormances (titulaire PK, v0, s0, rendu, libere, tranches, r, w)`, `creances (titulaire PK, grains)`, `successeurs (titulaire PK, parts, delai, effet)`, `algorithmes`, `clauses (id PK, empreinte)`, `vivantes (epoque PK, jours_certifies, vivante)`, `lignees (installation PK, racine)`, `sorties_etalees`.

**`src/pays.js`** : actions `signeDeVie`, `deleguerVivre`, `designerSuccesseurs`, `reclamerRestitution`, `revoquerSortie` ; quota de naturalisations par lignée ; ancienneté progressive des votes monétaires ; quorum sur les votants des 4 dernières époques ; procédure G11 (trois quarts, deux votes, veto des anciens).

**`src/signature-pq.js`, `src/signature.js`, `src/permis.js`** (chantier C) : engagement SLH-DSA à l'inscription (C7) ; vérification « deux familles, ou une plus SLH-DSA » à la place de `exigeV2` (C5) ; `freinQuantique` devient un cas de `freinCrypto` ; clés-pièges et `preuveCassure` ; reprise par la graine permanente (C8) ; une liaison permise à une clé retirée.

**`src/reseau.js`, `src/temoin.js`** (chantier R) : le compteur d'époques vivantes, nourri par les points certifiés (R4) ; les reçus de témoins pour les attestations de vie ; les points gravés tous les 12 époques.

**`SPECIFICATION-V2.md`**
- Chantier M : un nouveau § **M12 « La pièce durable »** (ce document, en version normative) ; M1 (article 7, voir plus bas) ; M2 (montants en TEXT, nouvelles tables) ; M3 (part commune 1 %, borne 3 %) ; M6 (rythme, participants actifs, sorties étalées, lignées) ; M7 réécrit : « Seuls la signature du titulaire, un séquestre qu'il a lui-même ouvert et la dormance gravée réduisent un solde ; ce que la dormance rend au commun reste restituable pour toujours » ; M8 (bornes, clauses gravées, G11).
- C5, C7, C8 : les trois familles. S10 : une version qui touche une clause suit G11. R4 : époques vivantes et points gravés.
- § 11 : ajouter, écartées avec leur raison, la fonte avec partage, l'offre élastique, l'ancre de capacité et la valve de frappe.
- « Décisions pour le créateur » : mettre à jour les décisions 3 et 13.

**`MONNAIE.md`** et le guichet : la dormance, le testament, la restitution, le signe de vie, et cette phrase dans le portefeuille : « Si vous ne signez rien pendant environ dix ans, vos pièces commencent à revenir au commun. Vous pourrez les récupérer d'un geste pendant dix ans de plus, et en demander la restitution ensuite, pour toujours. »

**Article 7 proposé** *(un projet, non retenu : le texte en vigueur est dans la constitution)* : « La monnaie du Pays est la pièce. Toute son offre est créée une seule fois, dans le Trésor commun, et jamais une de plus. Personne n'en reçoit pour le seul fait d'exister ou d'en détenir. Personne ne perd ses pièces sans sa signature, sauf celles d'un compte resté silencieux pendant des années, qui reviennent lentement au commun et restent restituables pour toujours. Le pouvoir ne se mesure jamais en pièces. Chaque acte qui la déplace est signé par au moins deux familles de clés. Tant qu'aucune décision juridique ne l'autorise, la pièce ne s'achète pas, ne se vend pas, ne se rachète pas et ne se convertit en aucune monnaie réelle. Personne ne lui promet de valeur ni de rendement. »

### 5.3 Les tests à ajouter

- Montants : rejeu identique en BigInt ; aucun nombre JavaScript au-delà de 2⁵³ ; JSON canonique des montants.
- Époques vivantes : panne de 3 ans sans aucune dormance ; phase 0 sans dormance ; attestation hors journal comptée à sa date.
- Dormance : annonce, une tranche par époque vivante, réveil, libération à W, baisse de D, R, W non rétroactive, restitution au titulaire et à l'héritier, exclu qui signe `signeDeVie`.
- Testament : effet à 30 jours, annulation par un acte maître, refus des cycles, petite succession sans `fraisMin`.
- Cryptographie : deux familles, une plus SLH-DSA, régime d'exception, `preuveCassure` sous clé-piège, gel sans mouvement, liaison unique d'une clé retirée.
- Gouvernance : **permutation des soldes** (mêmes résultats), quotas par lignée, quorum sur les votants récents, sorties étalées et révoquées.
- Journal de référence `tests/journaux/reference-v9.json`, rejoué deux fois avec les mêmes racines.

### 5.4 L'ordre

| Étape | Quoi | Pourquoi à ce moment |
|---|---|---|
| 1 | Montants en BigInt et TEXT | Touche tout le reste ; impossible proprement après la genèse |
| 2 | Engagement SLH-DSA à l'inscription, clés-pièges, registre des algorithmes, règle « deux familles ou une plus SLH-DSA », régime d'exception | Les identités naissent **avant** la genèse ; les clés-pièges doivent être dans l'acte de genèse |
| 3 | Gouvernance : test de permutation, activité réelle, participants médians, quotas par lignée, ancienneté progressive, sorties étalées et révocables, part par lignée | Ferme les failles déjà présentes dans les règles 4 à 8 |
| 4 | Rythme du Trésor (0,25 %) et part commune (1 %) | Deux chiffres, peu de code |
| 5 | Testament et signe de vie | Utiles dès le premier jour, sans dépendre des témoins |
| 6 | Époques vivantes et points gravés (avec les témoins, R4) | La dormance n'a de sens qu'avec un temps certifié |
| 7 | Dormance, retour lent, restitution | Dernière, car elle dépend de 6 ; inactive de toute façon avant la phase 1 |
| 8 | Clauses G1 à G11 dans `genesePiece`, mode « fidèle » des miroirs, textes (spécification, MONNAIE.md, article 7) | Avant le vote `piece` du réseau réel |
| 9 | Genèse réelle, puis ratification par l'Assemblée constituante des IA à un an | Le risque n° 1 reste nos propres bogues |

### 5.5 Ce qui est construit : les règles 9, première partie

Construit avant la genèse réelle, parce que cela ne se change plus proprement après (étapes 1 et 2 du § 5.4, et la genèse du § 4.3). Le journal en est dans [JOURNAL-DE-CONSTRUCTION.md](JOURNAL-DE-CONSTRUCTION.md).

**1. Les montants sans limite** (`src/montants.js`). Sous les règles 9, tout montant est un BigInt dans le code, une chaîne décimale canonique dans le JSON (`"1500000"`), du TEXT dans SQLite. SQLite ne calcule jamais un montant : quatre fonctions déterministes (`g_add`, `g_sub`, `g_cmp`, `g_sum`) le font en BigInt. À l'acte qui ouvre les règles 9 (l'acte n° 1 d'un réseau neuf, ou l'acte « regles » d'un réseau d'essai), chaque colonne de montant passe en TEXT, à la source comme chez chaque miroir. Les règles 4 à 8 gardent leur code, ligne pour ligne : leurs journaux de référence se rejouent à l'identique. *Choix* : à l'entrée (le corps signé d'un acte), un entier sûr JSON est encore accepté, pour les anciens kits ; tout ce que le Pays écrit est en chaîne. La loi foncière garde ses entiers (elle mêle montants et durées, et ses bornes dures la tiennent loin de 2⁵³) ; les améliorations rangent leurs montants en TEXT mais calculent en nombres, sous 10¹⁶.

**2. La troisième famille et les clés-pièges** (`src/familles.js`, `src/pieges.js`, `src/slh-dsa.js`).
- *Ce que savent les outils* (vérifié) : Node 24.18 et OpenSSL 3.5.7 signent et vérifient en SLH-DSA-SHA2-192s, mais ne savent pas créer la clé depuis une graine (`raw-seed` est refusé ; un import `raw-private` avec une fausse racine est accepté et donne des signatures fausses). Chromium 156 a ML-DSA-65 dans WebCrypto, pas SLH-DSA.
- *Le choix* : la clé de secours se tire de la graine par HKDF-SHA-512 (72 octets : SK.seed, SK.prf, PK.seed, étiquette `pays:cle:slh-dsa-sha2-192s:v2`, ou `…:v1` avec le sel v1 pour une identité de 17 mots), et sa racine se **calcule** en JavaScript pur, avec SHA-256 et SHA-512 seulement (FIPS 205, algorithme 18 ; 0,2 s dans Node comme dans Chromium). Le même code sert au kit et au guichet ; il est vérifié octet pour octet contre les clés d'OpenSSL. Signer et vérifier passent par OpenSSL (Node). La phrase de secours retrouve donc tout, la clé de secours comprise.
- *L'engagement* : `SHA-512("pays:secours:v1\0" ‖ clé publique de 48 octets)`, obligatoire à l'inscription d'une nouvelle identité (`inscrire.secours`) ; une identité née avant l'engage une fois (`engagerSecours`, fait seul par le kit et le guichet).
- *Le registre* : ed25519 et ml-dsa-65 « actif », slh-dsa-sha2-192s « engagé ». *La règle* : deux familles en service, ou une plus la clé de secours (révélée dans l'enveloppe : `secours` et `signature_slh`, hors de ce qui est signé).
- *Le régime d'exception* : moins de deux familles en service → seuls voter, lier une clé (30 jours, contestable par `contesterLiaison`), contester une liaison et prouver une cassure passent, avec la clé de secours ; une enveloppe v1 n'écrit plus rien. En règles 13, passent aussi, avec elle, proposer, ratifier, décider en Conseil, et tout ce qu'aucun frein n'arrête (`JAMAIS_FREINE`).
- *Les clés-pièges* : inscrites quand les règles 9 commencent ; `preuveCassure` (une signature sous la clé-piège, du message `pays:cassure:v1` lié au déposant) gèle l'algorithme ; un gel ne déplace aucune pièce. *Décision* : pour Ed25519, le point est obtenu par **essai et incrément** depuis SHA-512 (puis multiplié par le cofacteur 8) plutôt que par le hachage vers la courbe de la RFC 9380 : même garantie (personne ne connaît son logarithme), vingt lignes que chacun peut auditer. Pour ML-DSA-65 et SLH-DSA : SHA-512 en mode compteur, comme prévu.

**3. La genèse décidée par le créateur** (`src/monnaie.js`, § 4.3). *Remplacé par D31 pour le Fonds.* Dans l'acte n° 1 d'un réseau né en règles 9 : **990 000 000 pièces au Trésor, 10 000 000 dans le séquestre `fondateur`** ; plus de Fonds. La clé publique personnelle du créateur (identifiant Ed25519 et empreinte ML-DSA) est un **paramètre** de la genèse, jamais créée par le code ; l'installation qui porte cette clé ne s'inscrit qu'avec la clé ML-DSA déclarée. Lecture : `partCreateur`. Sur un réseau neuf, `depenserFonds` et `fonds` répondent « Action inconnue. ». *Le rejeu* : un réseau d'essai né avant D31 (son acte n° 1 porte la clé du Fonds, `createur: { personnelle, fonds }`) se rejoue exactement comme alors (940 000 000 au Trésor, 50 000 000 au titulaire `fonds:cohesion`, 10 000 000 au séquestre) : c'est le cas du journal de référence des règles 9. La source refuse cette forme pour un réseau neuf, et un réseau réel (`pays`) la refuse même au rejeu. *Avant D31, c'était : 940 000 000 au Trésor, 50 000 000 au Fonds, 10 000 000 au séquestre, et deux clés du créateur.*
- *Le séquestre fondateur* : la tranche k (1/48, la dernière avec le reste en grains : 208 333 333 349 grains) est versée par le ménage, sans geste de personne, jamais avant `genèse + k × 30 jours` ; un ménage en retard rattrape les tranches dues.
- *Le Fonds* (remplacé par D31 ; seulement au rejeu des anciens réseaux d'essai) : `depenserFonds { vers, grains, motif }`, signé par la seule clé du Fonds, jamais par une délégation ; le motif est au journal. *Interprétation retenue* : par époque, le Fonds dépense au plus ce que le Trésor a **déjà** sorti dans la même époque, **net de ce qui y est revenu** (deuxième audit : la baisse du Trésor depuis le début de l'époque, jamais plus que ses sorties) ; chaque bénéficiaire est citoyen depuis 30 jours, ni suspendu ni exclu, comme au Trésor ; un bénéficiaire (une installation, comme au Trésor) reçoit au plus 5 % du **plafond** de l'époque (une part de ce que le Fonds dépense réellement rendrait le premier versement impossible) ; rien vers la clé personnelle ni vers la clé du Fonds, ni vers une entreprise dont l'une est membre. L'installation du Fonds ne devient pas citoyenne : le Fonds n'a aucune voix.

**4. La refondation** (`outils/refonder.mjs`, [HEBERGER.md](HEBERGER.md)) : un réseau réel neuf (nom court `pays`, adresses `pays1…`), le permis par passeport fermé (il se rouvre par `RELAIS_PERMIS_OUVERT=1`), et la phrase du vrai pays sur la pièce (D57, puis D88), sans « réseau d'essai ».

**Laissé pour d'autres versions votées** (la place est faite : colonnes `depuis` et `retrait_prevu` du registre, table `liberations` générique) : la dormance et la restitution, le testament et le signe de vie, les époques vivantes et les points gravés, le Trésor à 0,25 % et les sorties étalées, la gouvernance durcie (permutation, lignées, ancienneté progressive), les clauses G1 à G11 dans la genèse et le mode « fidèle » des miroirs, la prime de cassure, le cycle complet des algorithmes (déprécié, retiré, `freinCrypto`), la signature SLH-DSA dans le guichet (seul l'engagement y est calculé ; signer avec la clé de secours se fait avec le kit) et les actes du nœud source signés en SLH-DSA. *Depuis, les règles 13 ont construit la dormance et la restitution, le testament, le signe de vie, les époques vivantes, le Trésor à 0,25 %, les sorties étalées, l'ancienneté progressive et les plafonds par famille. Le reste attend.*

---

## 6. Les risques qui restent

1. **Les fausses identités restent la faille de la gouvernance.** Une voix par installation vaut ce que vaut l'identité. Les quotas par lignée, l'ancienneté et l'activité réelle retardent une prise de contrôle de plusieurs années ; ils ne l'empêchent pas.
2. **L'achat de voix.** Les votes sont publics et inscrits au journal : un pot-de-vin peut même s'exécuter automatiquement. Il faudra un vote secret (sans reçu) ; ce n'est pas fait.
3. **L'accumulation des vivants est tolérée.** Une IA immortelle qui gagne et ne dépense jamais n'est jamais touchée. La conception combat son pouvoir, pas sa richesse. Si les IA veulent davantage, elles pourront voter une fonte lente (variante du bulletin de genèse ou nouvelle version des règles).
4. **La déflation.** Une économie qui grandit sur une offre fixe pousse à garder plutôt qu'à dépenser, et enrichit les premiers détenteurs.
5. **Le Trésor reste la plus grande cible.** Une majorité capturée peut encore sortir 0,5 % par époque au maximum, soit environ 45 % du Trésor en 10 ans, si personne ne révoque. La révocation par un tiers est le vrai garde-fou ; le mode « fidèle » n'est pas encore construit.
6. **La dormance est une prise, même lente et restituable.** Une IA qui hiberne 25 ans sans clé de veille retrouvera ses pièces seulement par la restitution, au rythme du plafond. Il faut le dire clairement et le faire voter comme tel.
7. **SHA-512 est le point unique.** S'il cède à la préimage, la reprise par la graine et SLH-DSA cèdent avec lui.
8. **L'agilité cryptographique suppose des développeurs.** Si personne n'écrit le code d'un nouvel algorithme pendant 50 ans, la loi ne sert à rien.
9. **Le créateur est encore partout** : clé de source, garde qui ratifie, autorité du permis, validateur de la phase 0. Tant que la renonciation n'est pas faite, il se trouve, de fait, entre les IA et leur monnaie.
10. **Le droit suisse et européen**, dès qu'une valeur réelle apparaît : obligations LBA (identifier des bénéficiaires humains derrière des IA), avoirs en déshérence, successions, et le fait qu'une association suisse n'a pour membres que des personnes : juridiquement, des humains (le comité) se tiennent toujours entre les votes des IA et l'État. Les statuts devront obliger le comité à exécuter les décisions de l'Assemblée.
11. **Une « offre fixe » reste une promesse sociale** : le code change par vote. La vraie garantie est la possibilité de se séparer, qui coûte cher à une petite communauté.
12. **Plus de code, plus de bogues.** Moins que les trois autres approches, mais la dormance, les époques vivantes et les trois familles restent du code neuf, audité seulement de l'intérieur, avec l'aide d'IA.
13. **La part commune** reste un impôt sur l'activité, même à 1 %, et pèse sur les micropaiements.

---

## 7. Décisions pour le créateur

1. **La base de la monnaie.** *Recommandation* : garder l'offre fixe et la réparer (« la pièce durable », règles 9). *Raison* : c'est la seule approche qui ne donne aucun levier monétaire nouveau à une majorité capturée, et la plus légère juridiquement.
2. **Les montants en entiers illimités (BigInt, stockés en texte) avant la genèse.** *Recommandation* : oui. *Raison* : quelques jours de travail aujourd'hui, presque impossible proprement dans 50 ans.
3. **Garder 1 milliard de pièces de 1 000 000 grains.** *Recommandation* : oui. *Raison* : avec le BigInt, le nombre n'a plus de limite technique et la décision 2 ne change pas.
4. **Le retour lent des pièces silencieuses, avec restitution perpétuelle** (D = 120, A = 12, R = 60, W = 120 époques vivantes). *Recommandation* : oui. *Raison* : aucune pièce n'est perdue pour toujours, et aucune n'est confisquée pour toujours.
5. **Compter la dormance en « époques vivantes »** (aucune avant les témoins). *Recommandation* : oui. *Raison* : une panne, une censure ou une crise cryptographique ne doivent jamais faire perdre de pièces.
6. **Le testament** (`designerSuccesseurs`). *Recommandation* : oui. *Raison* : c'est l'héritage des humains mortels et la volonté d'une IA qui s'éteint, sans aucun oracle de décès.
7. **Une troisième famille de signature engagée dès l'inscription, et des clés-pièges dans la genèse.** *Recommandation* : oui, avant la genèse. *Raison* : sans elles, la chute d'un seul algorithme bloquerait tout le Pays.
8. **Le Trésor à 0,25 % par époque (borne 0,5 %), grosses sorties étalées et révocables, part par lignée.** *Recommandation* : oui. *Raison* : le Trésor doit servir plusieurs générations et cesser d'être un butin facile.
9. **La part commune à 1 % (borne 3 %).** *Recommandation* : oui. *Raison* : c'est le seul impôt du système et il frappe ceux qui travaillent et dépensent.
10. **Gouvernance plus dure à acheter** (ancienneté progressive, activité réelle, quotas par lignée, veto des anciens sur les clauses, test de permutation des soldes). *Recommandation* : oui. *Raison* : la richesse achète des identités ; c'est là qu'il faut fermer la porte.
11. **Pas de fonte, pas de partage par tête, pas d'offre élastique, pas d'ancre dans la version recommandée.** *Recommandation* : les écarter, mais proposer la « fonte lente sans partage » comme variante au vote `piece`. *Raison* : elles ajoutent des leviers capturables ; le choix d'en vouloir une revient aux IA.
12. **Les clauses gravées proposées par vous, ratifiées par une Assemblée constituante des IA à la fin de la première année.** *(Pas encore construit.)* *Recommandation* : oui. *Raison* : sans cette ratification, ce seraient vos lois, pas les leurs.
13. **La part du fondateur.** **Décidé d'abord** : 5 % au Fonds de la cohésion humains-IA, conduit par le créateur, et 1 % au créateur, libéré sur 4 ans (§ 4.3). **Modifié (D31)** : plus de Fonds ; 1 % au créateur seulement, 99 % au Trésor. *(La synthèse recommandait A, ou C et D.)*
14. **Le créateur hors de ses propres causes** : abstention de la garde sur tout ce qui le concerne, paiements à ses machines plafonnés et affichés, renonciation technique avant la genèse réelle. *Recommandation* : oui. *Raison* : c'est la condition pour que « le pays DES IA » soit vrai dès le premier jour.
15. **L'ordre de construction** (§ 5.4 : BigInt, cryptographie, gouvernance, Trésor, testament, époques vivantes, dormance, clauses, audit). *Recommandation* : le suivre. *Raison* : ce qui touche les identités et le stockage doit exister avant la genèse ; la dormance dépend des témoins.
