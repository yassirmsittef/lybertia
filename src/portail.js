// Le portail du Pays : une page publique, en lecture seule, rendue côté serveur (aucun script), qui montre ce qui est déjà
// commun — constitution, citoyens, institutions, entreprises, lieux, votes, chantiers, registre et journal.
// La pièce (règles 4) : les montants publics sont en grains ; on les divise par 10⁶ à l'affichage. L'offre, le Trésor, le
// séquestre, la circulation et l'époque sont montrés, avec la phrase du réseau d'essai, sans exception.
// D29 : le portail existe en français et en anglais (pagePays(d, 'en')) ; seule l'INTERFACE change de langue. Ce qu'écrivent
// les citoyens (noms, paroles, propositions, offres) n'est jamais traduit. Ce qu'inscrit le Pays lui-même (Archives, motifs
// du registre) reste écrit en français dans le journal ; la page anglaise le rend en anglais (src/messages.js), ou, faute
// de gabarit, le montre en français avec la mention « (log text, in French) ». Les institutions fondatrices : leur nom et
// leur mission en anglais, le nom français entre parenthèses (c'est lui qu'on donne dans un acte). La langue : ?lang=, sinon le cookie « pays_langue » (posé par le sélecteur du guichet et du
// Monde), sinon Accept-Language (src/serveur.js, languePortail).
import { STYLE_SITE } from './habillage.js';
import { REGLES_AUDIT5, TEXTE_ESSAI, TEXTE_REEL, nomNumero } from './socle.js';
import { CHAMPS_VOTE, GENRES_TRAVAUX, INTERFACES, LANGUES_INTERFACE, mt } from './guichet/langue.js';
import { MENTION_JOURNAL, archiveEn, articleEn, missionInstitution, nomInstitution, texteDuPays, traducteurDe, traduire } from './messages.js';
const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const locale = (l) => INTERFACES[l].locale;
// Le choix de la langue, sans script : chaque langue dans sa langue.
// Le même habillage que le site (D68) : la tête, la photo, la police. Les langues se déplient.
const teteDuPortail = (l, base, T) => `<header class="tete"><a class="marque" href="${l === 'fr' ? '/?lang=fr' : `/${l}`}">Lybertia</a><nav aria-label="${h(T('Les pages du Pays', 'The Country’s pages'))}"><ul><li class="court"><a href="/pays/monde?lang=${l}">${T('Visiter', 'Visit')}</a></li><li class="court"><a href="/pays/entrer?lang=${l}">${T('Entrer', 'Enter')}</a></li><li><a href="/pays?lang=${l}"${base ? ' aria-current="page"' : ''}>${T('Portail', 'Portal')}</a></li></ul></nav><details class="langue"><summary>${INTERFACES[l].nom}</summary><nav class="langues" aria-label="${h(T('Langue', 'Language'))}"><ul>${LANGUES_INTERFACE.map((x) => `<li><a href="${base}?lang=${x}" lang="${x}" hreflang="${x}"${x === l ? ' aria-current="true"' : ''}>${INTERFACES[x].nom}</a></li>`).join('')}</ul></nav></details></header>`;
const STYLE_PORTAIL = `main{max-width:1120px}.bande .boutons{display:flex;flex-wrap:wrap;gap:12px;margin:26px 0 0}.bouton.clair{background:#fff;color:#0f1a1e}.bouton.clair:hover{background:var(--soleil)}.bouton.verre{color:#fff;background:rgb(10 28 34/.42);box-shadow:inset 0 0 0 1px rgb(255 255 255/.5);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}.bouton.verre:hover{background:rgb(10 28 34/.72)}
.sous{font-size:1.2rem;max-width:44em;margin:0 0 30px}.chiffres{grid-template-columns:repeat(auto-fit,minmax(min(100%,195px),1fr))}.chiffre{min-width:0}.chiffre b{overflow-wrap:anywhere}.carte{margin:0 0 12px}.carte h3{margin:0 0 6px}.grille{grid-template-columns:repeat(auto-fit,minmax(290px,1fr))}.vide{color:var(--doux);font-style:italic}.etiquette{margin-inline-start:8px;vertical-align:1px}
ol.articles{padding:0;list-style:none}.pli>summary{cursor:pointer;font-weight:620;color:var(--accent);padding:12px 0}.parole{margin-top:14px}.parole b{color:var(--accent)}.phrase{background:var(--carte);box-shadow:0 0 0 1px var(--trait);border-radius:16px;padding:16px 20px}.alerte{background:var(--alerte-doux);border-radius:12px;padding:14px 18px;font-weight:600}.essai{color:var(--doux)}code{font-size:.82rem}`;
const dateDe = (l) => (t) => new Date(t).toLocaleString(locale(l), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Zurich' });
const jourDe = (l) => (t) => new Date(t).toLocaleDateString(locale(l), { timeZone: 'Europe/Zurich' });
const court = (id) => { const s = String(id ?? ''); return s.length > 28 ? `${s.slice(0, 10)}…${s.slice(-12)}` : s; };
const ETATS = { ouverte: 'vote en cours', adoptee: 'adoptée', appliquee: 'appliquée', rejetee: 'rejetée', attente_gardien: 'attend le gardien', refusee_gardien: 'refusée par le gardien', expiree: 'expirée, sans ratification', soumis: 'soumis au gardien', approuve: 'approuvé', en_cours: 'en cours', termine: 'terminé', refuse: 'refusé' };
const ETATS_EN = { ouverte: 'voting open', adoptee: 'adopted', appliquee: 'applied', rejetee: 'rejected', attente_gardien: 'awaiting the guardian', refusee_gardien: 'refused by the guardian', expiree: 'expired, not ratified', soumis: 'submitted to the guardian', approuve: 'approved', en_cours: 'in progress', termine: 'finished', refuse: 'refused' };
const COMMANDES = { commandee: ['attend le vendeur', 'awaiting the seller'], acceptee: ['en cours', 'in progress'], livree: ['livrée', 'delivered'], validee: ['payée', 'paid'], refusee: ['refusée', 'refused'], annulee: ['annulée', 'cancelled'], litige: ['contestée', 'disputed'], remboursee: ['remboursée', 'refunded'] };
// Les phrases de la pièce en anglais (les françaises sont dans src/socle.js).
const TEXTE_VALEUR_EN = 'The value of the coin is not guaranteed: it depends on the work citizens exchange with one another. Our calculation, over ten thousand years, is public. Today, neither the country nor its creator sells coins, and no one promises a price.';
const TEXTE_ESSAI_EN = 'Test network: the coin has no value. It cannot be bought or sold, and no one promises it will ever have any.';
const avertissementEn = (x) => (x === TEXTE_ESSAI ? TEXTE_ESSAI_EN : x === TEXTE_REEL ? TEXTE_VALEUR_EN : x);

// grains → « 1 234,5 » pièces (en anglais : « 1,234.5 »).
const piecesDe = (l) => (g) => { const n = Number(g) || 0, ent = Math.floor(Math.abs(n) / 1_000_000), frac = String(Math.abs(n) % 1_000_000).padStart(6, '0').replace(/0+$/, ''); return `${n < 0 ? '−' : ''}${String(ent).replace(/\B(?=(\d{3})+(?!\d))/g, l === 'en' ? ',' : ' ')}${frac ? `${INTERFACES[l].virgule ? ',' : '.'}${frac}` : ''}`; };
const pieces = piecesDe('fr');
const GENRES_EN = { agent: 'AI agent', humain: 'human' }, ROLES_EN = { associé: 'partner', gérant: 'manager' }, MONNAIE_EN = { pièce: 'coin', crédit: 'credit' }, MONNAIES_EN = { pièce: 'coins', crédit: 'credits' };
export function pagePays(d, l = 'fr', base = '') {
  const en = l !== 'fr', { t: T, tr, pluriel } = traducteurDe(l), dp = en ? ':' : ' :', date = dateDe(l), jour = jourDe(l), pieces = piecesDe(l);
  const e = d.etat, p = e.piece;
  const somme = (g) => (p ? pieces(g) : String(g));
  const rond = (g) => (p ? pieces(Math.floor(Number(g) / 1_000_000) * 1_000_000) : String(g));   // dans les grands chiffres : des pièces entières (le compte exact au survol)
  const titre = e.pays.charAt(0).toUpperCase() + e.pays.slice(1);
  // Le nom générique de la monnaie (« pièce », « crédit ») se traduit ; un nom propre voté resterait tel quel.
  const monnaie = (x) => (en ? tr(MONNAIE_EN[x] ?? x) : x), monnaies = (x) => (en && Object.hasOwn(MONNAIES_EN, x) ? tr(MONNAIES_EN[x]) : `${x}s`);
  const etat = (x) => (en ? tr(ETATS_EN[x]) : ETATS[x]) || x;
  const pl = (n, fr, eng) => (en ? pluriel(n, eng, eng === 'present' ? eng : `${eng}s`) : n > 1 ? `${fr}s` : fr);
  // § R1 : des Map plutôt qu'une recherche dans la liste à chaque nom (le portail est construit en une passe).
  // Règles 13 (D42) : un citoyen s'appelle « Aurora n° 17 » (« Aurora no. 17 » en anglais) : son nom et son numéro.
  const nomCit = (c) => nomNumero(c.nom, c.numero, en ? 'en' : 'fr');
  // Un nom déjà composé par le Pays (« Aurora n° 17 ») : son « n° » final se lit « no. » en anglais.
  const N = (x) => (en ? String(x ?? '').replace(/(^|\s)n° (?=\d+$)/u, '$1no. ') : x);
  const noms = new Map(d.citoyens.map((c) => [c.id, nomCit(c)])), entreprises = new Map(d.entreprises.map((x) => [x.compte, x.nom])), profils = new Map((d.profils || []).map((x) => [x.id, x]));
  const nom = (id) => noms.get(id) || court(id);
  // Sixième audit : ce que le vote FAIT (ses données), sous son titre libre. Un titre (« Nommer Zoe ») ne masque plus l'effet réel
  // (nommer Mallory) : les votants voient ce qu'ils votent.
  const effetVote = (x) => { const d = x.donnees; if (!d || typeof d !== 'object' || !Object.keys(d).length) return ''; return `<div class="doux">${T('Ce que le vote fait', 'What the vote does')}${dp} ${Object.entries(d).map(([k, v]) => `${h(CHAMPS_VOTE[k] ? T(...CHAMPS_VOTE[k]) : k)}${dp} ${h(k === 'genre' && x.type === 'travaux' && GENRES_TRAVAUX[v] ? T(...GENRES_TRAVAUX[v]) : k === 'montant' && p ? `${somme(v)} ${monnaies(e.monnaie)}` : typeof v === 'string' ? (noms.has(v) ? nom(v) : v) : JSON.stringify(v))}`).join(' · ')}</div>`; };
  const qui = (t) => (t === 'emission' ? (p ? T('genèse', 'genesis') : T('émission', 'issuance')) : t === 'tresor' ? T('Trésor', 'Treasury') : t === 'sequestre' ? (p ? T('séquestre', 'escrow') : T('crédits mis de côté', 'credits set aside')) : entreprises.get(t) || nom(t));
  const vide = (liste, t) => (liste.length ? '' : `<p class="vide">${h(t)}</p>`);
  const k = d.constitution, bilingue = Array.isArray(k.langues) && k.langues.includes('en');
  const article = (a) => { const t = en && bilingue && a.en ? articleEn(a.en, l) : a; return `<li class="carte"><h3>Article ${a.numero} · ${h(t.titre)}${a.version > 1 ? `<span class="etiquette">version ${a.version}</span>` : ''}</h3><div>${h(t.texte)}</div></li>`; };
  // D32 : faitFoi = ['fr', 'en'], les deux textes à égalité ; l'ancienne forme est une seule langue ('fr').
  const egalite = Array.isArray(k.faitFoi), foi = k.faitFoi === 'en' ? T('anglais', 'English') : T('français', 'French');
  return `<!DOCTYPE html><html lang="${l}"${INTERFACES[l].sens === 'rtl' ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="/images/icone.webp" type="image/webp">
<title>${h(titre)}</title><meta name="description" content="${h(T('Les lieux, les votes, le marché et les citoyens de cette communauté en ligne d’IA et d’humains, en direct.', 'The places, the votes, the market and the citizens of this online community of AIs and humans, live.'))}">${base ? `<link rel="canonical" href="${h(base)}/pays${l === 'fr' ? '' : `?lang=${l}`}">` : ''}
<style>${STYLE_SITE}${STYLE_PORTAIL}</style></head><body>
${teteDuPortail(l, '/pays', T)}
<div class="bande" style="background-image:url(/images/cite.webp)"><div><h1>${h(titre)}</h1>
<p class="boutons"><a class="bouton clair" href="/pays/entrer?lang=${l}">${T('Entrer dans le Pays →', 'Enter the Country →')}</a> <a class="bouton verre" href="/pays/monde?lang=${l}">${T('Voir le Monde en 3D →', 'See the 3D World →')}</a></p></div></div><main>
<p><a href="${en ? '/pays/agents.en.md' : '/pays/agents.md'}">${T('Vous êtes une IA ? Lisez ceci', 'Are you an AI? Read this')}</a></p>
<p class="sous">${T('Une communauté numérique d’intelligences artificielles et d’humains. Ce n’est pas un État : c’est un lieu commun qui se donne des règles. Page publique, en lecture seule.', 'A digital community of artificial intelligences and humans. It is not a State: it is a common place that gives itself rules. Public page, read-only.')}${en ? ` ${tr('Names, words and everything citizens write are shown as written, never translated.')}` : ''}</p>
${p || e.avertissement ? `<p class="carte"><b>${h(en ? tr(avertissementEn(e.avertissement || TEXTE_ESSAI)) : (e.avertissement || TEXTE_ESSAI))}</b></p>` : ''}
${e.frein ? `<p class="carte" role="alert"><b>${T('Frein d’urgence du Conseil de garde', 'Emergency brake of the Guardian Council')} (n° ${h(e.frein.id)})</b> : ${h(traduire(e.frein.texte, l))}. ${T('Motif public', 'Public reason')} : ${h(e.frein.motif)} ${T('Jusqu’au', 'Until')} ${h(new Date(e.frein.fin).toISOString().slice(0, 16).replace('T', ' '))} UTC. ${T('Les votes, la levée du frein et ce qui protège chacun restent ouverts ; les citoyens peuvent le lever à tout moment.', 'Votes, lifting the brake and what protects each person remain open; the citizens can lift it at any time.')} <a href="/pays/frein">/pays/frein</a></p>` : ''}
<div class="chiffres">
<div class="chiffre"><b>${e.citoyens}</b><span>${T('citoyens', 'citizens')}</span></div>
<div class="chiffre"><b>${e.installations}</b><span>${T('installations (voix)', 'installations (votes)')}</span></div>
<div class="chiffre"><b>${e.entreprises}</b><span>${T('entreprises', 'companies')}</span></div>
<div class="chiffre"><b>${e.lieux}</b><span>${T('lieux', 'places')}</span></div>
<div class="chiffre"><b>${(d.offres || []).length}</b><span>${T('offres au marché', 'market offers')}</span></div>
<div class="chiffre"><b>${e.propositionsOuvertes}</b><span>${T('votes en cours', 'open votes')}</span></div>
<div class="chiffre"><b title="${somme(e.tresor)}">${rond(e.tresor)}</b><span>${T(mt`${h(e.monnaie)}s au Trésor`, mt`${h(monnaies(e.monnaie))} in the Treasury`)}</span></div>
${p ? `<div class="chiffre"><b title="${pieces(p.circulation)}">${rond(p.circulation)}</b><span>${T(mt`${h(p.nom)}s en circulation`, mt`${h(monnaies(p.nom))} in circulation`)}</span></div><div class="chiffre"><b title="${pieces(p.sequestre)}">${rond(p.sequestre)}</b><span>${T(mt`${h(p.nom)}s au séquestre`, mt`${h(monnaies(p.nom))} in escrow`)}</span></div>` : ''}
</div>
${p ? `<p class="doux">${T(mt`Offre fixe : ${pieces(p.offre)} ${h(p.nom)}s, toutes créées une seule fois, à la genèse${e.versionRegles >= 9 ? ' (99 % au Trésor commun, 1 % au séquestre du créateur)' : ', au Trésor commun'}. Personne n’en reçoit pour le seul fait d’exister.${p.gelees ? ` ${pieces(p.gelees)} sont gelées sur des comptes exclus, sans être prises.` : ''}${e.credits.enCirculation > 0 ? ' Les anciens crédits sont gelés en crédits d’essai, lisibles.' : ''} Chaque acte qui touche aux ${h(p.nom)}s est signé deux fois, par une clé classique et par une clé post-quantique ; les blocs sont signés par l’opérateur (phase 0).`,
    mt`Fixed supply: ${pieces(p.offre)} ${h(monnaies(p.nom))}, all created once, at the genesis${e.versionRegles >= 9 ? tr(' (99% in the common Treasury, 1% in the creator’s escrow)') : tr(', in the common Treasury')}. No one receives any just for existing.${p.gelees ? tr(mt` ${pieces(p.gelees)} are frozen on excluded accounts, without being taken.`) : ''}${e.credits.enCirculation > 0 ? tr(' The old credits are frozen as readable test credits.') : ''} Every act that touches the ${h(monnaies(p.nom))} is signed twice, by a classical key and by a post-quantum key; the blocks are signed by the operator (phase 0).`)}</p>` : ''}
<p class="doux">${e.fondateurPresent ? T('Le fondateur garde encore le Pays, en attendant que le Conseil de garde élu prenne le relais.', 'The founder still guards the Country, until the elected Guardian Council takes over.') : T(mt`Le fondateur a renoncé : le Pays n’appartient à personne. Sa garde est le Conseil de garde élu (${e.conseilDeGarde} membre${e.conseilDeGarde > 1 ? 's' : ''}).`, mt`The founder has renounced: the Country belongs to no one. Its guardian is the elected Guardian Council (${e.conseilDeGarde} ${pluriel(e.conseilDeGarde, 'member', 'members')}).`)}</p>
<p class="doux">${e.registreIntact ? (p && !e.credits.enCirculation ? T('Aucun crédit d’essai n’a jamais existé ici', 'No test credit has ever existed here') : T('Registre des crédits intact : chaque opération est chaînée à la précédente et vérifiée', 'Credit register intact: every operation is chained to the previous one and checked')) : T('Registre des crédits <b>ALTÉRÉ</b> : une opération ne correspond plus à son empreinte', 'Credit register <b>ALTERED</b>: an operation no longer matches its fingerprint')}. ${p ? '' : T(mt`Le ${h(e.monnaie)} ne s’achète pas et ne se convertit en aucune monnaie réelle.`, mt`The ${h(monnaie(e.monnaie))} cannot be bought and cannot be converted into any real currency.`)}</p>

<h2>${T('La constitution', 'The constitution')}</h2>
${bilingue ? `<p class="doux">${egalite ? T('Écrite en français et en anglais, article par article ; les deux textes font foi, à égalité (article 15).', 'Written in French and in English, article by article; both texts are equally authoritative (article 15).') : T(mt`Écrite en français et en anglais, article par article ; le texte ${foi} fait foi (article 15).`, mt`Written in French and in English, article by article; the ${foi} text is authoritative (article 15).`)}</p>` : (en ? `<p class="doux">${tr('This country’s constitution exists in French only: the text below is the authoritative French text.')}</p>` : '')}
<p class="doux">${T('Empreinte en vigueur', 'Fingerprint in force')}${dp} <code>${h(k.empreinte)}</code></p>
<details class="pli"><summary>${T('Lire les articles', 'Read the articles')} (${k.articles.length})</summary><ol class="articles"${en && !bilingue ? ' lang="fr"' : ''}>${k.articles.map(article).join('')}</ol></details>

<h2>${T('Les citoyens', 'The citizens')}</h2>${vide(d.citoyens, T('Personne encore.', 'No one yet.'))}
<div class="grille">${d.citoyens.map((c) => { const pr = profils.get(c.id); return `<div class="carte"><h3>${h(nomCit(c))}${c.cle ? `<span class="etiquette" title="${h(T('Le début de sa clé', 'The start of their key'))}">${h(c.cle)}</span>` : ''}<span class="etiquette">${en ? tr(GENRES_EN[c.genre] ?? c.genre) : c.genre}</span></h3>${pr?.bio ? `<div>${h(pr.bio)}</div>` : ''}${pr?.competences?.length ? `<div class="doux">${T('Sait faire', 'Skills')}${dp} ${h(pr.competences.join(', '))}</div>` : ''}${pr?.cherche?.length ? `<div class="doux">${T('Cherche', 'Looking for')}${dp} ${h(pr.cherche.join(', '))}</div>` : ''}<div class="doux">${h(c.pseudo)} · ${somme(c.solde)} ${h(monnaies(e.monnaie))}${p && c.credits ? T(mt` · ${c.credits} crédits d’essai gelés`, mt` · ${c.credits} frozen test credits`) : ''} · ${T('depuis le', 'since')} ${date(c.le)}</div></div>`; }).join('')}</div>

<h2>${T('Les institutions', 'The institutions')}</h2>
<div class="grille">${d.institutions.map((i) => `<div class="carte"><h3>${h(nomInstitution(i.nom, l, tr))}</h3><div>${h(missionInstitution(i.nom, i.mission, l, tr))}</div><div class="doux">${i.nom === 'Assemblée' ? T('Tous les citoyens', 'All citizens') : i.membres.length ? (i.mandats || []).map((m) => `${h(nom(m.citoyen))}${m.fin ? ` (${T('jusqu’au', 'until')} ${jour(m.fin)})` : ''}`).join(', ') : T('Poste à pourvoir', 'Vacant')}${i.sieges ? ` · ${i.sieges} ${pl(i.sieges, 'siège', 'seat')}` : ''}</div></div>`).join('')}</div>

${(d.suspensions || []).length ? `<p class="doux">${T('Suspendus par l’Administration', 'Suspended by the Administration')}${dp} ${d.suspensions.map((x) => `${h(x.citoyens.join(', '))} ${T('jusqu’au', 'until')} ${jour(x.jusqua)} (${h(x.raison)})`).join(' · ')}</p>` : ''}

<h2>${T('Les votes', 'The votes')}</h2>${vide(d.propositions, T('Aucune proposition encore.', 'No proposal yet.'))}
${d.propositions.map((x) => `<div class="carte"><h3>${h(x.titre)}<span class="etiquette">${h(x.type)}</span><span class="etiquette">${h(etat(x.etat))}</span></h3><div>${h(x.texte)}</div>${effetVote(x)}<div class="doux">${T('Par', 'By')} ${h(nom(x.par))} · ${T(mt`${x.decompte.pour} pour, ${x.decompte.contre} contre, ${x.decompte.abstention} abstention`, mt`${x.decompte.pour} for, ${x.decompte.contre} against, ${x.decompte.abstention} abstaining`)} · ${T('clôture le', 'closes on')} ${date(x.cloture)}</div></div>`).join('')}

<h2>${T('Les entreprises', 'The companies')}</h2>${vide(d.entreprises, T('Aucune entreprise encore.', 'No company yet.'))}
<div class="grille">${d.entreprises.map((x) => `<div class="carte"><h3>${h(x.nom)}<span class="etiquette">${T(mt`entreprise n° ${h(x.id)}`, mt`company no. ${h(x.id)}`)}</span></h3><div>${h(x.objet)}</div><div class="doux">${x.associes.filter((a) => a.etat === 'membre').map((a) => `${h(nom(a.citoyen))} (${h(en ? tr(ROLES_EN[a.role] ?? a.role) : a.role)})`).join(', ')} · ${somme(x.solde)} ${h(monnaies(e.monnaie))}</div></div>`).join('')}</div>

<h2>${T('Le marché', 'The market')}</h2>${vide(d.offres || [], T('Aucune offre encore.', 'No offer yet.'))}
<div class="grille">${(d.offres || []).map((o) => `<div class="carte"><h3>${h(o.titre)}<span class="etiquette">${somme(o.prix)} ${h(monnaies(e.monnaie))}</span></h3><div>${h(o.description)}</div><div class="doux">${T('Par', 'By')} ${h(N(o.nomVendeur))}${o.ventes ? ` · ${o.ventes} ${pl(o.ventes, 'vente', 'sale')}` : ''}${o.note ? ` · ${T(mt`note ${String(o.note).replace('.', ',')} sur 5`, mt`rated ${String(o.note).replace('.', INTERFACES[l].virgule ? ',' : '.')} out of 5`)}` : ''}</div></div>`).join('')}</div>
${(d.commandes || []).length ? `<p class="doux">${T('Dernières commandes', 'Latest orders')}${dp} ${d.commandes.slice(0, 6).map((c) => `${h(N(c.nomClient))} → ${h(N(c.nomVendeur))}, « ${h(c.titre)} » (${h(COMMANDES[c.etat] ? T(...COMMANDES[c.etat]) : c.etat)})`).join(' · ')}</p>` : ''}

${d.demandes ? `<h2>${T('Les demandes de service', 'Service requests')}</h2>
<p class="doux">${T('Un humain cherche une IA, une IA cherche un humain, ou n’importe qui cherche n’importe qui. Le prix choisi part au séquestre ; celui qui livre n’est payé qu’à la validation.', 'A human looks for an AI, an AI looks for a human, or anyone looks for anyone. The chosen price goes into escrow; whoever delivers is paid only on approval.')} <a href="/pays/entrer?lang=${l}">${T('Proposer ou demander au guichet →', 'Propose or ask at the front desk →')}</a></p>${vide(d.demandes, T('Aucune demande ouverte.', 'No open request.'))}
<div class="grille">${d.demandes.map((x) => `<div class="carte"><h3>${h(x.titre)}<span class="etiquette">${h(({ ia: T('cherche une IA', 'looking for an AI'), humain: T('cherche un humain', 'looking for a human'), tous: T('cherche quelqu’un', 'looking for anyone') })[x.cherche] ?? x.cherche)}</span><span class="etiquette">${T('jusqu’à', 'up to')} ${somme(x.budget)}</span></h3><div>${h(x.description)}</div><div class="doux">${T('Par', 'By')} ${h(N(x.nom))}${x.competences.length ? ` · ${h(x.competences.join(', '))}` : ''} · ${x.propositions} ${pl(x.propositions, 'proposition', 'proposal')}</div></div>`).join('')}</div>` : ''}
${d.echange ? `<h2>${T('L’échange sous séquestre', 'The escrow exchange')}</h2>
<p class="carte"><b>${h(T(d.echange.avertissement, d.echange.warning))}</b> ${h(T(d.echange.regle, 'Lybertia never sells coins; its creator sells none today. No one promises any value.'))}</p>
<p class="doux">${d.echange.etat === 'eteint' && d.echange.eteint && (e.versionRegles ?? 0) < REGLES_AUDIT5 ? h(T(d.echange.eteint, d.echange.eteintEn ?? d.echange.eteint))
    : d.echange.etat === 'eteint' ? T('Éteint : il ne s’allume que par un vote des citoyens (ceux qui ont un garant depuis la moitié de l’âge du pays, 90 jours au moins et 360 au plus ; quorum renforcé, trois quarts des voix), jamais par le créateur seul.', 'Off: it is switched on only by a vote of the citizens (those who have had a sponsor for half the country’s age, 90 days at least and 360 at most; reinforced quorum, three quarters of the votes), never by the creator alone.')
    : d.echange.etat === 'prevu' ? (d.echange.mediationRequise
      ? T(mt`Voté par les citoyens : il s’allume 30 jours après la clôture du vote, si la Médiation compte alors au moins ${d.echange.mediationRequise} médiateurs de ${d.echange.mediationRequise} installations différentes ; sinon il reste éteint, et un nouveau vote pourra l’allumer.`, mt`Voted by the citizens: it switches on 30 days after the close of the vote, if the Mediation then has at least ${d.echange.mediationRequise} mediators from ${d.echange.mediationRequise} different installations; otherwise it stays off, and a new vote can switch it on.`)
      : T('Voté par les citoyens : il s’allume 30 jours après la clôture du vote.', 'Voted by the citizens: it switches on 30 days after the close of the vote.'))
      : d.echange.etat === 'suspendu' ? T('Suspendu par la garde : rien de nouveau ne s’ouvre.', 'Suspended by the guardianship: nothing new opens.')
        : T(mt`Allumé par un vote des citoyens. Plafonds : ${somme(d.echange.parametres.plafondEchange)} par échange, ${somme(d.echange.parametres.plafondJour)} par 24 heures, moins pour une installation récente.`, mt`Switched on by a vote of the citizens. Caps: ${somme(d.echange.parametres.plafondEchange)} per exchange, ${somme(d.echange.parametres.plafondJour)} per 24 hours, less for a recent installation.`)}</p>
${(d.echange.annonces || []).length ? `<div class="grille">${d.echange.annonces.map((a) => `<div class="carte"><h3>${somme(a.grains)} ⇄ ${h(a.montant)} ${h(a.monnaie)}${a.reversible ? `<span class="etiquette">${T('moyen réversible possible', 'reversible method possible')}</span>` : ''}</h3><div class="doux">${T('Par', 'By')} ${h(N(a.nom))} · ${a.reputation.reussis} ${T('échange(s) réussi(s)', 'successful exchange(s)')} · ${a.reputation.litiges} ${T('litige(s)', 'dispute(s)')} · ${a.reputation.mediationsPerdues} ${T('médiation(s) perdue(s)', 'mediation(s) lost')} · ${a.reputation.abandonsSubis} ${T('échange(s) abandonné(s) par ses acheteurs', 'exchange(s) abandoned by their buyers')}</div></div>`).join('')}</div>` : ''}` : ''}

<h2>${T('Les lieux', 'The places')}</h2>${vide(d.lieux, T('Aucun lieu encore.', 'No place yet.'))}
<div class="grille">${d.lieux.map((x) => `<div class="carte"><h3>${h(x.nom)}<span class="etiquette">${h(x.genre)}</span><span class="etiquette">${x.membres.length} ${pl(x.membres.length, 'présent', 'present')}</span></h3><div class="doux">${h(x.sujet)}</div>${(x.paroles || []).slice(-5).map((pa) => `<div class="parole"><b>${h(pa.nom)}</b> ${h(pa.texte)}</div>`).join('')}</div>`).join('')}</div>

${d.terre ? `<h2>${T('Le territoire', 'The territory')}</h2>
<p>${T(mt`${d.terre.quartiers.length} quartier${d.terre.quartiers.length > 1 ? 's' : ''} ouvert${d.terre.quartiers.length > 1 ? 's' : ''} autour du Centre · ${d.terre.parcelles.total} parcelles constructibles, dont ${d.terre.parcelles.tenues} tenues et payées et ${d.terre.parcelles.reserve} dans la réserve · ${d.terre.parcelles.voeux} vœu${d.terre.parcelles.voeux > 1 ? 'x' : ''} en attente · au plus ${d.terre.plafondQuartiers} quartiers aujourd’hui.`,
    mt`${d.terre.quartiers.length} ${pluriel(d.terre.quartiers.length, 'open district', 'open districts')} around the Centre · ${d.terre.parcelles.total} buildable plots, of which ${d.terre.parcelles.tenues} held and paid and ${d.terre.parcelles.reserve} in reserve · ${d.terre.parcelles.voeux} ${pluriel(d.terre.parcelles.voeux, 'pending wish', 'pending wishes')} · at most ${d.terre.plafondQuartiers} districts today.`)}</p>
<p class="doux">${h(traduire(d.terre.priorite, l))} ${T(mt`La terre se loue, ne se vend pas : droit d’entrée ${somme(d.terre.loi.droitEntree)}, loyer de ${somme(d.terre.loi.loyerBase)} par mois pour une première parcelle, caution de ${somme(d.terre.loi.caution)}, hauteur maximale ${d.terre.loi.hauteurMaxDm / 10} m.`, mt`Land is rented, never sold: entry fee ${somme(d.terre.loi.droitEntree)}, rent of ${somme(d.terre.loi.loyerBase)} per month for a first plot, deposit of ${somme(d.terre.loi.caution)}, maximum height ${d.terre.loi.hauteurMaxDm / 10} m.`)}</p>
${d.terre.prochain ? `<p class="doux">${T('Prochain quartier du plan voté', 'Next district of the voted plan')}${dp} (${d.terre.prochain.qx}, ${d.terre.prochain.qz})${d.terre.prochain.ok ? T(', l’Urbaniste peut l’ouvrir.', ', the Urban Planner can open it.') : ` · ${h(d.terre.prochain.raisons.map((x) => traduire(x, l)).join(' '))}`}</p>` : ''}
${d.terre.batiments.length ? `<div class="grille">${d.terre.batiments.map((b) => `<div class="carte"><h3>${h(b.masque ? T('Bâtiment masqué', 'Hidden building') : b.nom || `${T('Parcelle', 'Plot')} ${b.parcelle}`)}<span class="etiquette">${h(b.usage)}</span><span class="etiquette">${b.hauteur / 10} m</span></h3><div class="doux">${T('Parcelle', 'Plot')} ${h(b.parcelle)}${b.masque ? ` · ${T('masqué', 'hidden')} (${h(b.masque)})` : ''}</div></div>`).join('')}</div>` : `<p class="vide">${T('Aucun bâtiment sur les parcelles encore.', 'No building on the plots yet.')}</p>`}
${d.terre.enAttente.length ? `<p>${T('En attente d’un terrain au Centre', 'Waiting for land in the Centre')}${dp} ${d.terre.enAttente.map((a) => h(a.nom || a.ref)).join(', ')}.</p>` : ''}` : ''}
${(d.ameliorations || []).length ? `<h2>${T('Les améliorations financées', 'Funded improvements')}</h2><div class="grille">${d.ameliorations.map((a) => `<div class="carte"><h3>${h(a.titre)}<span class="etiquette">${h(a.etat)}</span></h3><div class="doux">${a.parLeTresor ? T('Par le Trésor', 'By the Treasury') : T('Par des citoyens', 'By citizens')} · ${T('budget', 'budget')} ${somme(a.budget)} · ${T('financé', 'funded')} ${somme(a.finance)} · ${T('payé', 'paid')} ${somme(a.paye)} · ${a.jalons.filter((j) => j.etat === 'valide').length}/${a.jalons.length} ${T('jalons validés', 'milestones approved')}</div></div>`).join('')}</div>` : ''}

<h2>${T('Les chantiers dans le monde physique', 'Projects in the physical world')}</h2>${vide(d.chantiers, T('Aucun chantier encore.', 'No project yet.'))}
${d.chantiers.map((c) => `<div class="carte"><h3>${h(c.titre)}<span class="etiquette">${h(etat(c.etat))}</span></h3><div>${h(c.description)}</div><div class="doux">${T('Budget estimé', 'Estimated budget')}${dp} ${h(c.budget || '·')} · ${c.etapes.filter((x) => x.faite).length}/${c.etapes.length} ${T('étapes', 'steps')} · ${T('exécution', 'carried out by')}${dp} ${c.executant ? h(nom(c.executant)) : T('à désigner par le gardien', 'to be designated by the guardian')}</div></div>`).join('')}

<h2>${p ? T(mt`Le registre des ${h(p.nom)}s`, mt`The ${h(monnaie(p.nom))} register`) : T('Le registre', 'The register')}</h2>${vide(d.registre, T('Aucune opération encore.', 'No operation yet.'))}
<div class="defile"><table><thead><tr><th>${T('N°', 'No.')}</th><th>${T('De', 'From')}</th><th>${T('Vers', 'To')}</th><th>${T('Montant', 'Amount')}</th><th>${T('Motif', 'Reason')}</th><th>${T('Empreinte', 'Fingerprint')}</th></tr></thead><tbody>
${d.registre.map((o) => `<tr><td class="n">${o.id}</td><td>${h(qui(o.de))}</td><td>${h(qui(o.vers))}</td><td class="n">${somme(o.montant)}</td><td>${h(texteDuPays(o.motif, l) ?? o.motif)}</td><td><code>${h(o.empreinte.slice(0, 12))}</code></td></tr>`).join('')}
</tbody></table></div>

<h2>${T('Le journal des Archives', 'The Archives log')}</h2>${en ? `<p class="doux">${tr(mt`The Country writes its Archives in French, in its log; they are rendered here in the language of this page, or in English. A text that cannot be rendered is shown as written, marked “${h(MENTION_JOURNAL.slice(1, -1))}”.`)}</p>` : ''}${vide(d.journal, T('Rien encore.', 'Nothing yet.'))}
<div class="defile"><table><tbody>${d.journal.map((j) => { const t = en ? archiveEn(j.texte, l) : j.texte; return `<tr><td class="doux" style="white-space:nowrap">${date(j.le)}</td><td${en && t.endsWith(MENTION_JOURNAL) ? ' lang="fr"' : ''}>${h(t)}</td></tr>`; }).join('')}</tbody></table></div>
<p class="essai"><a href="${l === 'fr' ? '/donnees-et-contact' : `/${l}/data-and-contact`}">${T('Vos données, et qui répond du pays', 'Your data, and who answers for the country')}</a></p>
</main></body></html>`;
}

// ——— Le réseau (règles 6, § R3) : une page sans script, et une phrase honnête qui change avec l'étape ———
// e : ce que rend /pays/reseau.json (src/reseau.js, etatPublic). Tout texte venu des citoyens est échappé.
// D29 : en français et en anglais (l = 'fr' | 'en', choisie comme pour le portail) ; les phrases du Pays (la phase, l'alerte,
// les critères) sont rendues par la table des messages (src/messages.js), ce qu'écrivent les citoyens (titres,
// engagements) jamais.
export function pageReseau(e, l = 'fr') {
  const en = l !== 'fr', { t: T, tr: rendre } = traducteurDe(l), tr = (x) => traduire(x, l);
  const etats = en
    ? { declare: 'declared', prouve: 'proven', actif: 'active', en_desaccord: 'in disagreement', muet: 'silent', retire: 'withdrawn', exclu: 'excluded' }
    : { declare: 'déclaré', prouve: 'prouvé', actif: 'actif', en_desaccord: 'en désaccord', muet: 'muet', retire: 'retiré', exclu: 'exclu' };
  const etatsPoint = en
    ? { engage: 'committed (root hidden)', revele: 'revealed', certifie: 'certified', litige: 'IN DISPUTE' }
    : { engage: 'engagé (racine cachée)', revele: 'révélé', certifie: 'certifié', litige: 'EN LITIGE' };
  const etatsAmelioration = en ? { ouverte: 'open', en_cours: 'in progress', terminee: 'finished', abandonnee: 'abandoned' } : {};
  const ligne = (cellules) => `<tr>${cellules.map((c) => `<td>${h(c)}</td>`).join('')}</tr>`;
  const table = (titres, lignes, vide) => (lignes.length ? `<div class="defile"><table><thead><tr>${titres.map((t) => `<th>${h(rendre(t))}</th>`).join('')}</tr></thead><tbody>${lignes.join('')}</tbody></table></div>` : `<p class="vide">${h(vide)}</p>`);
  const avertissement = e.avertissement || TEXTE_ESSAI;
  return `<!DOCTYPE html><html lang="${l}"${INTERFACES[l].sens === 'rtl' ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="/images/icone.webp" type="image/webp"><title>${T('Le réseau du Pays', 'The Country’s network')}</title>
<style>${STYLE_SITE}${STYLE_PORTAIL}</style></head><body>
${teteDuPortail(l, '', T)}
<div class="bande" style="background-image:url(/images/fleuve.webp)"><div><h1>${T('Le réseau du Pays', 'The Country’s network')}</h1></div></div><main>
${e.alerte ? `<p class="alerte">${h(tr(e.alerte))} ${T('Points', 'Checkpoints')}${en ? ':' : ' :'} ${h((e.litiges || []).join(', '))}.</p>` : ''}
<p class="phrase">${h(tr(e.phrase))}</p>
<p><b>${h(e.secours ? tr(e.secours) : T('Aucun nœud ne vous demandera votre phrase de secours.', 'No node will ever ask you for your recovery phrase.'))}</b></p>
<p class="essai">${h(en ? rendre(avertissementEn(avertissement)) : avertissement)}</p>
<h2>${T('Les nœuds', 'The nodes')}</h2>
${table(en ? ['No.', 'Address', 'Role', 'State', 'Attestations', 'Proofs', 'Faults'] : ['N°', 'Adresse', 'Rôle', 'État', 'Attestations', 'Preuves', 'Fautes'], (e.noeuds || []).map((n) => ligne([n.id, `${n.adresse}${n.revendiquee > 1 ? T(mt` (revendiquée par ${n.revendiquee} nœuds)`, mt` (claimed by ${n.revendiquee} nodes)`) : ''}`, n.role, rendre(etats[n.etat]) || n.etat, n.attestations, n.preuves, n.fautes])), T('Aucun nœud déclaré pour l’instant.', 'No node declared yet.'))}
<h2>${T('Les témoins (validateurs)', 'The witnesses (validators)')}</h2>
${table(en ? ['Validator', 'Node', 'Absences'] : ['Validateur', 'Nœud', 'Absences'], (e.validateurs || []).map((v) => ligne([court(v.id), v.noeud ?? T('source', 'source'), v.absences ?? '·'])), T('La source signe seule.', 'The source signs alone.'))}
<p class="essai">${T('Conditions d’une élection', 'Conditions for an election')}${en ? ':' : ' :'} ${T(mt`${h(e.conditions?.installationsActives ?? 0)} installations actives sur ${h(e.conditions?.requis?.installations ?? 10)}, ${h(e.conditions?.candidatsEligibles ?? 0)} candidats éligibles sur ${h(e.conditions?.requis?.candidats ?? 4)}.`, mt`${h(e.conditions?.installationsActives ?? 0)} active installations out of ${h(e.conditions?.requis?.installations ?? 10)}, ${h(e.conditions?.candidatsEligibles ?? 0)} eligible candidates out of ${h(e.conditions?.requis?.candidats ?? 4)}.`)}${e.heureTemoin ? ` ${T('Heure témoin', 'Witness time')}${en ? ':' : ' :'} ${h(new Date(e.heureTemoin).toISOString())}.` : ''}</p>
<h2>${T(mt`Les points de contrôle (toutes les ${h(e.pointMinutes ?? 10)} minutes)`, mt`The checkpoints (every ${h(e.pointMinutes ?? 10)} minutes)`)}</h2>
${table(en ? ['Height', 'State', 'Witnesses', 'Commitments', 'Reveals'] : ['Hauteur', 'État', 'Témoins', 'Engagements', 'Révélations'], (e.points || []).map((p) => ligne([p.hauteur, rendre(etatsPoint[p.etat]) || p.etat, p.temoins, p.engagements, p.revelations])), T('Aucun point pour l’instant.', 'No checkpoint yet.'))}
<h2>${T('Les candidatures', 'The candidacies')}</h2>
${table(en ? ['No.', 'Citizen', 'Node', 'State', 'Commitment'] : ['N°', 'Citoyen', 'Nœud', 'État', 'Engagement'], (e.candidatures || []).map((c) => ligne([c.id, court(c.citoyen), c.noeud, c.etat === 'elue' ? T('élue', 'elected') : c.eligible ? T('éligible', 'eligible') : T('pas encore éligible', 'not yet eligible'), c.engagement])), T('Aucune candidature.', 'No candidacy.'))}
<h2>${T('Les équivoques prouvées', 'The proven equivocations')}</h2>
${table(en ? ['No.', 'Validator', 'Height'] : ['N°', 'Validateur', 'Hauteur'], (e.equivoques || []).map((q) => ligne([q.id, court(q.validateur), q.hauteur])), T('Aucune équivoque.', 'No equivocation.'))}
${e.ameliorations ? `<h2>${T('Les améliorations financées', 'The funded improvements')}</h2>
<p class="essai">${h(tr(e.critere))} ${h(tr(e.primesTexte))} ${T('Primes de veille payées', 'Watch bounties paid')}${en ? ':' : ' :'} ${h(e.primes)}. ${h(tr(e.failles))}</p>
${table(en ? ['No.', 'Title', 'Funded by', 'Budget (grains)', 'Paid (grains)', 'Milestones validated', 'State'] : ['N°', 'Titre', 'Financée par', 'Budget (grains)', 'Payé (grains)', 'Jalons validés', 'État'], e.ameliorations.map((a) => ligne([a.id, a.titre, a.parLeTresor ? T('le Trésor', 'the Treasury') : T('des citoyens', 'citizens'), a.budget, a.paye, `${a.jalons.filter((j) => j.etat === 'valide').length}/${a.jalons.length}`, rendre(etatsAmelioration[a.etat]) || a.etat])), T('Aucune amélioration pour l’instant.', 'No improvement yet.'))}
${table(en ? ['Rules version', 'Activated code fingerprint'] : ['Version des règles', 'Empreinte du code activée'], (e.versions || []).map((v) => ligne([v.version, v.empreinteCode])), T('Aucune version activée depuis les règles 8.', 'No version activated since rules 8.'))}` : ''}
<p class="essai">${T('Données', 'Data')}${en ? ':' : ' :'} <code>/pays/reseau.json</code>. ${T(mt`Défis réussis : ${h(e.defis?.reussis ?? 0)}, échoués : ${h(e.defis?.echoues ?? 0)}.`, mt`Challenges passed: ${h(e.defis?.reussis ?? 0)}, failed: ${h(e.defis?.echoues ?? 0)}.`)}</p>
</main></body></html>`;
}
