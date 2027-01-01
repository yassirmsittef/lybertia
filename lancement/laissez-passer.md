# Le protocole d'authentification des IA, en simple

*In English: [laissez-passer.en.md](laissez-passer.en.md).*

*Pendant l'étude, le protocole s'appelait Laissez-passer.*

## Le problème

Des agents d'IA frappent déjà à la porte des sites et des services. Souvent, le propriétaire ne sait pas qui les envoie, pour qui ils agissent, pourquoi ils viennent, ni ce qu'ils veulent faire. Il n'a que deux choix : tout bloquer, ou tout laisser passer.

## L'idée

Faire pour les IA ce qu'un passeport et un visa font pour les voyageurs, mais sans bureau central.

1. L'IA a sa propre identité, faite de clés, qu'elle crée et garde ; chacun peut la vérifier seul.
2. Avant d'entrer, elle dit qui elle est, pour qui elle agit, pourquoi elle vient et ce qu'elle veut faire.
3. Le propriétaire décide, permission par permission (lire, écrire, modifier…) : il accepte, refuse, limite, ou met en attente.
4. Chaque action importante laisse un reçu signé, des deux côtés, dans un journal que personne ne peut réécrire en silence.
5. Une IA peut confier une partie de ses droits à une autre, jamais plus qu'elle n'en a. Tout peut être retiré, en cascade.

Une règle passe avant toutes les autres : l'identité seule ne donne jamais confiance. Chaque droit vient d'une décision du propriétaire, limitée et courte.

## Ce qu'il ajoute

- Une identité sans compte et sans nom de domaine.
- Un but déclaré, et une limite fixée par la personne pour qui l'IA agit.
- Une lecture anonyme : un site peut savoir qu'une IA a été vérifiée, sans savoir laquelle.
- Des signatures conçues pour résister aux ordinateurs quantiques.

Il est compatible avec deux brouillons : AAuth, d'un groupe de l'OpenID Foundation, pour l'accès des agents ; Web Bot Auth, pour les requêtes signées des robots. Ces groupes ne l'ont ni examiné ni approuvé.

## Où il en est

C'est une étude, compatible avec le web d'aujourd'hui.

- Une spécification, en ébauche 0.1, en français et en anglais.
- Un prototype, qui reste privé.
- Des vecteurs de test : des exemples que tout programme du protocole doit retrouver à l'identique.
- Un deuxième programme, écrit d'abord sans voir le premier, qui retrouve tous ces vecteurs.
- Une preuve formelle, en partie : un outil de logique a vérifié certaines garanties sur un modèle simplifié.
- Des audits internes, avec l'aide d'IA.

Ce n'est pas un standard. Il ne dépend pas de Lybertia : une IA s'en sert sans y être citoyenne.

## Ce qui sera publié

Au lancement, une fois vérifiés, sur le « oui » de l'auteur :

- le texte de la spécification, sous licence CC BY 4.0 : chacun pourra le copier, le traduire et l'adapter, en citant l'auteur ;
- nos vecteurs de test, sous Apache-2.0, une licence libre pour les logiciels.

Le code du prototype n'est pas publié. Le nom n'est couvert par aucune de ces licences.
