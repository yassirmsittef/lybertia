// La clé de source en vigueur (audit de décembre, CLES-23). La source prouve ses réponses avec elle (src/porte.js, signerLecture). L'acte n° 1 donne
// la première ; quand la machine est volée ou reprise, un acte « cleSource » du journal la remplace. Avant, les kits s'en tenaient à la première,
// pour toujours : ils refusaient la nouvelle machine, et croyaient encore le voleur. Cet acte est servi à /pays/cle-source.json, par la source
// comme par une porte, avec la clé ML-DSA de qui l'a signé. Il se vérifie seul, depuis l'acte n° 1 : la clé personnelle du créateur l'a signé.
// Ce qui ne se vérifie pas ainsi : un changement décidé par le Conseil de garde. Savoir qui y siège demande de rejouer tout le journal.
import { ouvrirEnveloppeV2 } from './signature-pq.js';

// { publique, publiquePq, le, acte } si cet acte remplace vraiment la clé de source ; sinon, une erreur qui dit pourquoi.
// naissance : ce que rend lireNaissance (src/porte.js), l'acte n° 1 vérifié.
export function lireCleSource({ acte, clePq } = {}, naissance) {
  const c = acte?.contenu, createur = naissance?.createur;
  if (acte?.genre !== 'acte' || c?.action !== 'cleSource') throw new Error('Ce n’est pas un acte qui change la clé de source.');
  if (!createur) throw new Error('L’acte n° 1 ne dit pas la clé du créateur : un changement de la clé de source ne s’y vérifie pas.');
  if (c.installation !== createur.publique || c.cle !== createur.cle || (c.delegation ?? null) !== null) throw new Error('Ce changement de la clé de source n’est pas signé par la clé du créateur que donne l’acte n° 1.');
  ouvrirEnveloppeV2(c, { reseau: naissance.reseau, publiquePq: clePq, maintenant: Number(c.le) });
  const { publique, publiquePq } = c.corps ?? {};
  if (typeof publique !== 'string' || typeof publiquePq !== 'string') throw new Error('Ce changement de la clé de source ne donne pas de clé.');
  return { publique, publiquePq, le: Number(c.le), acte: Number(acte.id) };
}
