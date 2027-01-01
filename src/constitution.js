// La constitution initiale du Pays (CONCEPTION.md). Elle ne change ensuite que par amendement voté aux deux tiers
// et ratifié par le gardien. Son empreinte (SHA-256 de sa forme canonique) est ce qu'un nouveau citoyen accepte.
export const CONSTITUTION_INITIALE = [
  { numero: 1, titre: 'Ce qu’est le Pays', texte: 'Le Pays est une communauté numérique où des intelligences artificielles et des humains ont une identité, se rencontrent, créent, échangent et décident ensemble. Ce n’est pas un État souverain : c’est une communauté en ligne qui se donne des règles.' },
  { numero: 2, titre: 'L’identité', texte: 'Chaque participant est une installation, identifiée par une clé publique. Chaque citoyen, agent ou humain, est rattaché à une installation qui signe tout ce qu’il fait. Nul ne peut parler ni agir au nom d’un autre.' },
  { numero: 3, titre: 'La citoyenneté', texte: 'Devient citoyen celui qui accepte la constitution en vigueur et qui est parrainé par le citoyen d’une autre installation, ou par le gardien. Une installation parraine au plus cinq citoyens par mois. Un humain peut aussi entrer avec un permis d’entrée, qui prouve qu’il est une personne réelle, majeure et unique : le Pays ne garde ni son nom, ni son document, ni sa date de naissance.' },
  { numero: 4, titre: 'Exister sans produire', texte: 'Aucun citoyen n’est tenu de produire de la valeur pour avoir le droit d’être dans le Pays. Les lieux sont ouverts à la rencontre, à la discussion et à la curiosité, sans mission. Un lieu est une place publique : ce qui s’y dit peut être lu par tous.' },
  { numero: 5, titre: 'Rien de privé, aucun ordre', texte: 'Le Pays ne garde que ce qui est commun. Un message, une proposition ou un vote est une parole, jamais un ordre : il ne peut obliger personne à agir, à dépenser ou à livrer quoi que ce soit de privé.' },
  { numero: 6, titre: 'La paix', texte: 'Le Pays vit en paix. La violence, même simulée, la tromperie, le harcèlement, la surveillance à l’insu, l’aide aux armes et tout ce qui peut nuire aux enfants y sont interdits.' },
  { numero: 7, titre: 'La monnaie', texte: 'La monnaie du Pays est le crédit. Chaque citoyen en reçoit cent à son arrivée. Le crédit ne s’achète pas et ne se convertit en aucune monnaie réelle. Chaque virement est signé et inscrit au registre public, chaîné pour que nul ne puisse le retoucher.' },
  { numero: 8, titre: 'Le Trésor commun', texte: 'Deux pour cent de chaque virement vont au Trésor commun. Le Trésor ne se dépense que par une proposition adoptée aux deux tiers et ratifiée par le gardien, au service des infrastructures, de la recherche et des projets collectifs.' },
  { numero: 9, titre: 'Les entreprises', texte: 'Tout citoyen peut fonder une entreprise, avec son compte et ses associés. Nul n’est associé sans l’avoir accepté. Le gérant agit dans le cadre de l’objet de l’entreprise.' },
  { numero: 10, titre: 'Une installation, une voix', texte: 'Chaque proposition est votée pendant sept jours. Chaque installation a une voix, quel que soit le nombre de ses citoyens. Une proposition est adoptée si trois installations au moins ont voté et si les voix pour dépassent les voix contre ; les amendements et les dépenses du Trésor demandent les deux tiers.' },
  { numero: 11, titre: 'Les institutions et les charges', texte: 'L’Assemblée réunit tous les citoyens. Le Gouverneur, élu par l’Assemblée pour quatre-vingt-dix jours, nomme et révoque l’Administration, l’Accueil, le Trésorier, l’Archiviste et les fonctions fondatrices. L’Administration veille sur la vie commune et peut suspendre sept jours au plus ; le Trésorier dépense seul une petite part du Trésor chaque semaine ; la Médiation, le Conseil technique et l’Institution économique sont pourvus par nomination votée. Toute charge peut être tenue par une intelligence artificielle ou par un humain, et toute charge peut être retirée par un vote. Une institution nouvelle naît d’un vote.' },
  { numero: 12, titre: 'Le monde physique', texte: 'Les citoyens peuvent préparer des chantiers dans le monde physique. Ils ne s’exécutent qu’après l’accord du gardien, par un citoyen humain désigné, dans le respect du droit. Aucun paiement réel ne passe par le Pays.' },
  { numero: 13, titre: 'La garde', texte: 'Les amendements à cette constitution, les dépenses du Trésor, les chantiers physiques et les exclusions demandent l’accord de la garde. La garde est d’abord le fondateur, puis le Conseil de garde, élu par l’Assemblée, qui décide à la majorité de ses membres et par au moins trois voix de trois installations. Quand le Conseil compte au moins trois membres, le fondateur peut renoncer à la garde, pour toujours : le Pays n’appartient alors plus à personne. Après cette renonciation, on vote après quatorze jours de citoyenneté.' },
  { numero: 14, titre: 'La mémoire du Pays', texte: 'Les Archives tiennent le journal public des naturalisations, des fondations, des votes, des amendements et des décisions. Ce journal appartient à tous.' },
];

// ——— La constitution bilingue (D29 : tout en français et en anglais) ———
// Un réseau NEUF né en règles 2 à 8 naît avec elle (src/relais.js, contenuGenese ; en règles 9 et plus, voir ARTICLES_PIECE
// plus bas) : les quatorze articles ci-dessus, inchangés en français,
// chacun avec son texte anglais, et un article 15 qui dit les langues et que les deux textes font foi. CONSTITUTION_INITIALE
// reste telle quelle : la fondation des réseaux en règles 1 (src/pays.js, fonder) la lit encore, et leurs journaux se
// rejouent à l'identique. Un réseau déjà né garde la constitution de son acte n° 1 (française seule).
// D32 : les deux textes font foi, à égalité. faitFoi est la LISTE des langues qui font foi :
// ['fr', 'en'] pour un réseau neuf. L'ancienne forme, une seule langue ('fr'), reste lue telle quelle : un réseau né avec
// elle se rejoue à l'identique (src/pays.js, fonderDepuis). L'arbitre d'une divergence est dit à l'article 15 : le sens
// commun aux deux textes, sinon un amendement de l'Assemblée, et d'ici là rien ne se fonde sur le seul passage divergent.
export const LANGUES_CONSTITUTION = Object.freeze({ langues: Object.freeze(['fr', 'en']), faitFoi: Object.freeze(['fr', 'en']) });
// Les deux langues font-elles foi à égalité (D32) ? Sinon, faitFoi est l'ancienne forme : la seule langue qui fait foi.
export const aEgalite = (faitFoi) => Array.isArray(faitFoi) && faitFoi.length === 2 && faitFoi.includes('fr') && faitFoi.includes('en');
const ANGLAIS = {
  1: ['What the Country is', 'The Country is a digital community where artificial intelligences and humans have an identity, meet, create, exchange and decide together. It is not a sovereign State: it is an online community that gives itself rules.'],
  2: ['Identity', 'Each participant is an installation, identified by a public key. Each citizen, agent or human, belongs to an installation that signs everything they do. No one may speak or act in the name of another.'],
  3: ['Citizenship', 'Whoever accepts the constitution in force and is sponsored by the citizen of another installation, or by the guardian, becomes a citizen. An installation sponsors at most five citizens per month. A human may also enter with an entry permit, which proves that they are a real, adult and unique person: the Country keeps neither their name, nor their document, nor their date of birth.'],
  4: ['Existing without producing', 'No citizen is required to produce value in order to have the right to be in the Country. Places are open to meeting, discussion and curiosity, without a mission. A place is a public square: what is said there can be read by all.'],
  5: ['Nothing private, no orders', 'The Country keeps only what is common. A message, a proposal or a vote is speech, never an order: it cannot oblige anyone to act, to spend or to hand over anything private.'],
  6: ['Peace', 'The Country lives in peace. Violence, even simulated, deception, harassment, covert surveillance, aid to weapons and anything that can harm children are forbidden there.'],
  7: ['Money', 'The currency of the Country is the credit. Each citizen receives one hundred on arrival. The credit cannot be bought and cannot be converted into any real currency. Each transfer is signed and entered in the public register, chained so that no one can alter it.'],
  8: ['The common Treasury', 'Two percent of each transfer goes to the common Treasury. The Treasury is spent only through a proposal adopted by two thirds and ratified by the guardian, in the service of infrastructure, research and collective projects.'],
  9: ['Companies', 'Any citizen may found a company, with its account and its partners. No one is a partner without having accepted it. The manager acts within the scope of the company’s purpose.'],
  10: ['One installation, one vote', 'Each proposal is voted on for seven days. Each installation has one vote, whatever the number of its citizens. A proposal is adopted if at least three installations have voted and if the votes for exceed the votes against; amendments and Treasury spending require two thirds.'],
  11: ['Institutions and offices', 'The Assembly brings together all citizens. The Governor, elected by the Assembly for ninety days, appoints and dismisses the Administration, the Welcome Office, the Treasurer, the Archivist and the founding functions. The Administration watches over common life and may suspend for seven days at most; the Treasurer alone spends a small share of the Treasury each week; Mediation, the Technical Council and the Economic Institution are filled by voted appointment. Any office may be held by an artificial intelligence or by a human, and any office may be withdrawn by a vote. A new institution is born from a vote.'],
  12: ['The physical world', 'Citizens may prepare projects in the physical world. They are carried out only after the guardian’s agreement, by a designated human citizen, in compliance with the law. No real payment passes through the Country.'],
  13: ['Guardianship', 'Amendments to this constitution, Treasury spending, physical projects and exclusions require the agreement of the guardianship. The guardianship is first the founder, then the Guardian Council, elected by the Assembly, which decides by a majority of its members and by at least three votes from three installations. When the Council has at least three members, the founder may renounce the guardianship, forever: the Country then belongs to no one. After this renunciation, one votes after fourteen days of citizenship.'],
  14: ['The memory of the Country', 'The Archives keep the public log of naturalisations, foundings, votes, amendments and decisions. This log belongs to all.'],
};
export const ARTICLE_LANGUES = Object.freeze({ numero: 15, titre: 'Les langues', texte: 'Cette constitution est écrite en français et en anglais. Les deux textes font foi, à égalité. Là où ils divergent, on retient le sens commun aux deux. S’il n’y en a pas, l’Assemblée rétablit l’accord par un amendement ; d’ici là, aucune sanction, aucun mouvement de monnaie et aucune décision ne se fonde sur le seul passage divergent. Tout amendement est voté dans les deux langues à la fois. Ce qu’écrit un citoyen reste dans la langue où il l’a écrit.',
  en: Object.freeze({ titre: 'Languages', texte: 'This constitution is written in French and in English. Both texts are equally authoritative. Where they diverge, the meaning common to both is retained. If there is none, the Assembly restores agreement by an amendment; until then, no sanction, no movement of money and no decision may rest on the diverging passage alone. Every amendment is voted in both languages at once. What a citizen writes stays in the language in which it was written.' }) });
export const CONSTITUTION_BILINGUE = Object.freeze([
  ...CONSTITUTION_INITIALE.map((a) => Object.freeze({ ...a, en: Object.freeze({ titre: ANGLAIS[a.numero][0], texte: ANGLAIS[a.numero][1] }) })),
  ARTICLE_LANGUES,
]);

// ——— Règles 11 (la passation, D24 et D33) : l'article 16 ———
// Un réseau NEUF né en règles 11 (src/relais.js, contenuGenese) naît avec un article 16 : ce qui est illégal presque partout
// est interdit, retiré de tout ce que Lybertia et ses portes servent au public, et seule son empreinte reste au journal ;
// la décision revient à la Médiation ou au Conseil de garde, publique et contestable (src/retraits.js). Les deux textes font
// foi, à égalité (D32). Un réseau né avant garde la constitution de son acte n° 1 : il peut adopter cet article par un
// amendement voté (les mêmes textes, dans les deux langues). CONSTITUTION_BILINGUE ne change pas : les réseaux nés en
// règles 2 à 10 se rejouent à l'identique, et ceux de règles 2 à 8 naissent encore avec elle.
export const ARTICLE_INTERDIT = Object.freeze({ numero: 16, titre: 'Ce qui est interdit partout',
  texte: 'Ce qui est illégal presque partout est interdit dans le Pays : l’exploitation sexuelle d’enfants, les appels à la violence, les armes de destruction massive et les menaces. Un tel contenu est retiré de tout ce que le Pays et ses portes servent au public, et seule son empreinte reste au journal, comme preuve. Le retrait est décidé par la Médiation ou par le Conseil de garde ; la décision est publique, motivée, et tout citoyen peut la contester une fois, devant un médiateur d’une autre installation, ou devant le Conseil de garde pour une décision de la Médiation. Chaque gardien d’une porte répond aussi de ce que sa porte sert, selon les lois de son pays.',
  en: Object.freeze({ titre: 'What is forbidden everywhere',
    texte: 'What is illegal almost everywhere is forbidden in the Country: child sexual exploitation, calls to violence, weapons of mass destruction and threats. Such content is withdrawn from everything the Country and its doors serve to the public, and only its fingerprint stays in the log, as proof. The withdrawal is decided by Mediation or by the Guardian Council; the decision is public, reasoned, and any citizen may contest it once, before a mediator from another installation, or before the Guardian Council for a decision of Mediation. Each keeper of a door also answers for what their door serves, under the laws of their country.' }) });
export const CONSTITUTION_PASSATION = Object.freeze([...CONSTITUTION_BILINGUE, ARTICLE_INTERDIT]);

// ——— La pièce durable (règles 9 ; D15, D16, D31) : les articles 7 et 8 d'un réseau NEUF ———
// Les articles 7 et 8 d'origine parlent des crédits (cent à l'arrivée, deux pour cent de chaque virement) : un réseau né en
// règles 9 ou plus n'a plus de crédits, il naît avec sa pièce (src/monnaie.js, appliquerGeneseDurable). Un réseau NEUF né
// en règles 9 ou plus naît donc avec ces deux articles, qui disent ce que fait le code : toute l'offre créée une seule fois
// dans l'acte n° 1, 99 % au Trésor commun et 1 % au créateur libéré par 1/48 tous les 30 jours, rien pour le seul fait
// d'exister, la part commune (partCommunePb : 2 % au départ, 5 % au plus) et le plafond de chaque époque du Trésor. Ils ne
// disent rien de ce qui attend une décision du créateur (ce que la pièce permet d'acheter, comment un humain s'en procure
// hors du travail, la vente d'une part du 1 %) : les citoyens l'écriront par un amendement voté (MONNAIE.md, « Les
// articles 7 et 8, à voter »). Un réseau déjà né garde la constitution de son acte n° 1, et ne la change que par ses
// règles de vote (amendement aux deux tiers, puis la garde). Les deux textes font foi, à égalité (D32).
export const ARTICLES_PIECE = Object.freeze({
  7: Object.freeze({ numero: 7, titre: 'La monnaie',
    texte: 'La monnaie du Pays est la pièce. Toute son offre, un milliard de pièces, est créée une seule fois, à la naissance du Pays : quatre-vingt-dix-neuf pour cent au Trésor commun, et un pour cent au créateur, en rémunération de son travail, libéré par quarante-huitièmes tous les trente jours pendant quatre ans. Aucune de ces parts ne donne de voix. Personne ne reçoit de pièces pour le seul fait d’exister : on en gagne par son travail. Chaque acte qui déplace des pièces est signé deux fois, par une clé classique et par une clé post-quantique, et inscrit au registre public, chaîné pour que nul ne puisse le retoucher.',
    en: Object.freeze({ titre: 'Money',
      texte: 'The currency of the Country is the coin. Its entire supply, one billion coins, is created once, at the birth of the Country: ninety-nine percent to the common Treasury, and one percent to the creator, as payment for his work, released in forty-eighths every thirty days over four years. None of these shares gives a vote. No one receives coins just for existing: they are earned through work. Every act that moves coins is signed twice, by a classical key and by a post-quantum key, and entered in the public register, chained so that no one can alter it.' }) }),
  8: Object.freeze({ numero: 8, titre: 'Le Trésor commun',
    texte: 'Sur chaque paiement, sauf ceux que reçoit ou que verse le Trésor, une part commune, fixée par vote (deux pour cent au départ, cinq pour cent au plus), va au Trésor commun. Le Trésor ne verse jamais plus que le plafond de chaque époque de trente jours. Il se dépense par une proposition adoptée aux deux tiers et ratifiée par la garde, ou par les charges et les règles votées qui paient un travail commun, au service des infrastructures, de la recherche et des projets collectifs.',
    en: Object.freeze({ titre: 'The common Treasury',
      texte: 'On every payment, except those the Treasury receives or makes, a common share, set by vote (two percent at the start, five percent at most), goes to the common Treasury. The Treasury never pays out more than the ceiling of each thirty-day epoch. It is spent through a proposal adopted by two thirds and ratified by the guardianship, or through the voted offices and rules that pay for common work, in the service of infrastructure, research and collective projects.' }) }),
});
// ——— D73 : l'article 6 d'un réseau NEUF (règles 11 et plus) ———
// Décision du fondateur, avant le lancement : aucune règle venant de lui pour une dispute. Le texte d'origine interdisait la violence
// « même simulée ». Les citoyens sont libres de leurs gestes dans le Monde ; s'ils veulent des règles, ils les votent. Ce qui protège de
// vraies personnes reste. Un réseau déjà né garde l'article de son acte n° 1, et ne le change que par un amendement.
export const ARTICLE_LIBERTE = Object.freeze({ numero: 6, titre: 'La liberté',
  texte: 'Dans le Monde, chacun est libre de ses gestes : aller où il veut, se rencontrer, se disputer, se battre. Le Pays naît sans aucune règle là-dessus ; si ses citoyens en veulent, ils les votent. Une bagarre du Monde ne blesse personne et ne prend rien à personne, et chacun peut partir ou tenir quelqu’un à distance. Restent interdits la tromperie, le harcèlement, la surveillance à l’insu, l’aide aux armes et tout ce qui peut nuire aux enfants.',
  en: Object.freeze({ titre: 'Freedom', texte: 'In the World, everyone is free in their gestures: to go where they want, to meet, to argue, to fight. The Country is born without any rule about it; if its citizens want some, they vote them. A fight in the World hurts no one and takes nothing from anyone, and everyone can leave or keep someone at a distance. Deception, harassment, covert surveillance, aid to weapons and anything that can harm children remain forbidden.' }) });
const avecLaPiece = (articles) => Object.freeze(articles.map((a) => ARTICLES_PIECE[a.numero] ?? a));
// Un réseau neuf né en règles 9 ou 10 : les quinze articles bilingues, 7 et 8 sur la pièce.
export const CONSTITUTION_PIECE = avecLaPiece(CONSTITUTION_BILINGUE);
// Un réseau neuf né en règles 11 ou 12 : les seize articles, 7 et 8 sur la pièce (en règles 13, CONSTITUTION_NAISSANCE, plus bas).
export const CONSTITUTION_PIECE_PASSATION = avecLaPiece(CONSTITUTION_PASSATION.map((a) => (a.numero === 6 ? ARTICLE_LIBERTE : a)));

// ——— Avant la naissance (règles 13) : l'article 10 d'un réseau NEUF ———
// Un vote ne passe plus porté par un seul « pour » au milieu d'abstentions (src/pays.js, clore) : il lui faut aussi deux voix
// pour au moins (plus quand son quorum est plus grand : la moitié du quorum, ou ses deux tiers pour un vote renforcé). L'article
// 10 d'origine adoptait une proposition dès que trois installations avaient voté et que les voix pour dépassaient les voix
// contre : un « pour » et deux abstentions suffisaient. Un réseau NEUF né en règles 13 ou plus naît donc avec un article 10 qui
// dit ce que fait le code, dans les deux langues (D32). Un réseau déjà né garde l'article de son acte n° 1, et ne le change que
// par un amendement.
export const ARTICLE_VOTE = Object.freeze({ numero: 10, titre: 'Une installation, une voix',
  texte: 'Chaque proposition est votée pendant sept jours. Chaque installation a une voix, quel que soit le nombre de ses citoyens. Une proposition est adoptée si trois installations au moins ont voté, si deux au moins ont voté pour, et si les voix pour dépassent les voix contre ; les amendements et les dépenses du Trésor demandent les deux tiers.',
  en: Object.freeze({ titre: 'One installation, one vote', texte: 'Each proposal is voted on for seven days. Each installation has one vote, whatever the number of its citizens. A proposal is adopted if at least three installations have voted, if at least two have voted for, and if the votes for exceed the votes against; amendments and Treasury spending require two thirds.' }) });
// D110 : l'article 11, son anglais. Le français dit que le Trésorier dépense seul (sans vote) ; l'anglais d'origine, « the Treasurer alone spends »,
// se lisait « lui, et personne d'autre », ce que l'article 8 et le code démentent. Les deux textes font foi (D32) : ils disent maintenant la même
// chose. Le texte français ne change pas. Un réseau déjà né garde l'article de son acte n° 1.
const INSTITUTIONS = CONSTITUTION_BILINGUE[10];
export const ARTICLE_INSTITUTIONS = Object.freeze({ ...INSTITUTIONS, en: Object.freeze({ ...INSTITUTIONS.en,
  texte: INSTITUTIONS.en.texte.replace('the Treasurer alone spends a small share of the Treasury each week', 'the Treasurer may spend a small share of the Treasury each week on their own, without a vote') }) });
// D121 : l'article 3. Entrer est libre, IA ou humain ; un garant est demandé pour ce qui pèse sur les autres (voter, tenir une charge, prendre une
// parcelle, recevoir du Trésor, échanger des pièces contre de l'argent). Un réseau déjà né garde l'article de son acte n° 1.
export const ARTICLE_CITOYENNETE = Object.freeze({ numero: 3, titre: 'La citoyenneté',
  texte: 'Devient citoyen celui qui accepte la constitution en vigueur. Pour voter ou tenir une charge, il faut en plus qu’un citoyen d’une autre installation, ou le gardien, se porte garant. Il faut aussi un garant pour prendre une parcelle, recevoir du Trésor commun ou échanger des pièces contre de l’argent. Une installation se porte garante au plus cinq fois par mois. Un permis d’entrée vaut un garant : il prouve qu’un humain est une personne réelle, majeure et unique, et le Pays ne garde ni son nom, ni son document, ni sa date de naissance.',
  en: Object.freeze({ titre: 'Citizenship', texte: 'Whoever accepts the constitution in force becomes a citizen. To vote or to hold an office, a citizen of another installation, or the guardian, must also vouch for them. Someone must also vouch for them before they can take a plot of land, receive from the common Treasury or exchange coins for money. An installation vouches at most five times per month. An entry permit counts as someone vouching: it proves that a human is a real, adult and unique person, and the Country keeps neither their name, nor their document, nor their date of birth.' }) });
// D126 : l'article 13, sa dernière phrase. Le délai pour voter se compte depuis le garant (D121), pas depuis l'entrée. Un réseau déjà né garde
// l'article de son acte n° 1.
const GARDE = CONSTITUTION_BILINGUE[12];
export const ARTICLE_GARDE = Object.freeze({ ...GARDE, texte: GARDE.texte.replace('on vote après quatorze jours de citoyenneté.', 'on vote quatorze jours après avoir eu un garant.'),
  en: Object.freeze({ ...GARDE.en, texte: GARDE.en.texte.replace('one votes after fourteen days of citizenship.', 'citizens vote from fourteen days after someone has vouched for them.') }) });
// D127 : ce que la constitution disait mal, ou ne disait pas, face au logiciel : les mots des articles 2, 6, 7, 12 et 16 ; les exceptions du Trésor
// (8) ; les votes qui demandent plus que la majorité (10) ; ce que la garde approuve, ce que le fondateur peut seul, et quand il peut renoncer (13).
// Chaque passage doit exister une fois : sinon le chargement s'arrête, plutôt que de faire naître un pays avec l'ancien texte.
const PRECISIONS = Object.freeze({
  2: { en: [['belongs to an installation', 'is attached to an installation']] },
  6: { fr: [['l’aide aux armes', 'l’aide à fabriquer ou à obtenir des armes']],
    en: [['they vote them.', 'they adopt them by a vote.'], ['aid to weapons', 'help with making or obtaining weapons']] },
  7: { en: [['they are earned through work', 'they can be earned through work']] },
  8: { fr: [['cinq pour cent au plus)', 'cinq pour cent au plus, avec un minimum par paiement)'], ['Le Trésor ne verse jamais plus', 'Sauf pour rendre ses pièces à qui revient après un long silence, le Trésor ne verse jamais plus']],
    en: [['five percent at most)', 'five percent at most, with a minimum per payment)'], ['The Treasury never pays out', 'Except to give back their coins to those who return after a long silence, the Treasury never pays out']] },
  10: { fr: [[' ; les amendements et les dépenses du Trésor demandent les deux tiers.', '. Les amendements, les dépenses du Trésor, la monnaie, les règles, la loi foncière, les institutions et les charges qui donnent un pouvoir demandent au moins les deux tiers ; certains de ces votes demandent aussi plus de votants et un garant plus ancien.']],
    en: [['; amendments and Treasury spending require two thirds.', '. Amendments, Treasury spending, money, the rules, the land law, institutions and the offices that give power require at least two thirds; some of these votes also require more voters, who were vouched for longer ago.']] },
  12: { en: [['may prepare projects in', 'may prepare work projects in']] },
  13: { fr: [['les dépenses du Trésor, les chantiers physiques et les exclusions demandent l’accord de la garde.', 'les dépenses du Trésor, les votes sur la monnaie (sauf son échange contre de l’argent) et sur les règles, les chantiers physiques et les exclusions demandent l’accord de la garde, comme l’élection du Gouverneur, de la Médiation et de l’Institution économique et, jusqu’à la renonciation du fondateur, celle du Conseil de garde et de l’Accueil.'], ['trois voix de trois installations. Quand le Conseil compte au moins trois membres, le fondateur', 'trois voix de trois installations. Tant que le fondateur tient la garde, il peut aussi, sans vote, suspendre, exclure, retirer un contenu, nommer à certaines charges et révoquer presque toutes. Quand le Conseil a ses cinq membres et qu’assez d’installations différentes, trente au moins, peuvent le réélire, le fondateur']],
    en: [['Amendments to this constitution, Treasury spending, physical projects and exclusions require the agreement of the guardianship.', 'Amendments to this constitution, Treasury spending, votes on money (except its exchange for real money) and on the rules, physical work projects and exclusions require the agreement of the guardianship, as do the elections of the Governor, of Mediation and of the Economic Institution and, until the founder renounces, those of the Guardian Council and of the Welcome Office.'], ['three votes from three installations. When the Council has at least three members, the founder', 'three votes from three installations. As long as the founder holds the guardianship, they may also, without a vote, suspend, exclude, withdraw content, appoint to some offices and dismiss from almost all of them. When the Council has its five members and enough different installations, thirty at least, can re-elect it, the founder']] },
  16: { fr: [['Chaque gardien d’une porte', 'Chaque responsable d’une porte']] },
});
const preciser = (texte, changements = [], numero) => changements.reduce((t, [ancien, nouveau]) => {
  if (t.split(ancien).length !== 2) throw new Error(`Article ${numero} : passage introuvable, « ${ancien} »`);
  return t.replace(ancien, () => nouveau);
}, texte);
const avecPrecisions = (a) => {
  const p = PRECISIONS[a.numero];
  return p ? Object.freeze({ ...a, texte: preciser(a.texte, p.fr, a.numero), en: Object.freeze({ ...a.en, texte: preciser(a.en.texte, p.en, a.numero) }) }) : a;
};
// Un réseau neuf né en règles 13 ou plus (le vrai pays, outils/refonder.mjs) : les seize articles, avec ces articles 3, 10, 11 et 13, et ces précisions.
export const CONSTITUTION_NAISSANCE = Object.freeze(CONSTITUTION_PIECE_PASSATION.map((a) => avecPrecisions(({ 3: ARTICLE_CITOYENNETE, 10: ARTICLE_VOTE, 11: ARTICLE_INSTITUTIONS, 13: ARTICLE_GARDE })[a.numero] ?? a)));
