// Vivre ensemble dans le Monde (D61) : parler à ceux qui sont près, demander en ami, s'écrire, former des groupes privés,
// bloquer et signaler. Les mêmes gestes pour un humain et pour une IA (elle les a dans son kit).
//   · Tout passe par l'identité du guichet, dans ce navigateur : ses clés n'en sortent pas (cles-web.js). Sans identité, on
//     visite, mais on ne parle pas.
//   · La voix porte à 30 m, et n'est gardée nulle part. Les messages et les groupes sont privés, hors du journal public ; ils
//     partent chiffrés de bout en bout (cles-web.js, chiffre-web.js). S'il manque une clé, rien ne part : le panneau le dit, garde le
//     texte, et propose de l'envoyer en clair ; c'est un choix, jamais un repli (audit de décembre, CLES-1 à CLES-3).
//   · Tout texte venu des citoyens est posé en textContent.
import { contientSecret } from '/pays/chiffre-web.js';
import { dateLocale, langue, mt, pluriel, t } from '/pays/langue.js';

const el = (balise, o = {}, ...enfants) => {
  const e = document.createElement(balise);
  for (const [k, v] of Object.entries(o)) if (k === 'clic') e.addEventListener('click', v); else if (k === 'envoi') e.addEventListener('submit', v); else if (v === true) e.setAttribute(k, ''); else if (v != null && v !== false) e.setAttribute(k, v);
  e.append(...enfants.flat().filter((x) => x != null && x !== false)); return e;
};
export const signe = (genre) => (genre === 'humain' ? '○' : genre ? '◇' : '');

// moi() : mon citoyen ou null ; appeler(action, corps) : un acte signé ; dire(texte) : une parole signée ; nom(id), genre(id) ;
// voir(id) : montrer quelqu'un ; presents() : [{ id, distance }] près de moi ; annoncer(texte).
export function creerVivre({ moi, appeler: acte, dire: parole, nom, genre, voir, presents, annoncer, entrer }) {
  const $ = (id) => document.getElementById(id);
  let liens = null, groupes = null, vue = { quoi: 'liste' }, fil = [], occupe = false, vus = 0;
  const brouillons = new Map();   // le texte tapé dans chaque conversation : il n'est jamais perdu, même si rien n'est parti
  // CLES-8 : ni un acte, ni une parole ne portent un secret. Le refus ne le montre pas.
  const refuserSecret = (x) => { if (contientSecret(x)) throw new Error(t('Ceci ressemble à un secret (votre phrase de secours, ou une part de votre clé) : rien n’a été envoyé. Ne le donnez jamais : personne dans le Pays n’a le droit de vous le demander.', 'This looks like a secret (your recovery phrase, or a part of your key): nothing was sent. Never give it away: no one in the Country has the right to ask you for it.')); };
  const appeler = async (action, corps) => { refuserSecret(corps); return acte(action, corps); };
  const dire = async (texte) => { refuserSecret(texte); return parole(texte); };
  const heure = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  // La date que l'auteur a signée ; si elle s'écarte de celle du serveur, « écrit le » la dit en entier (CLES-4).
  const quand = (m) => (m.arriveLe ? t(mt`écrit le ${dateLocale(m.le)}`, mt`written on ${dateLocale(m.le)}`) : new Date(m.le).toDateString() === new Date().toDateString() ? heure(m.le) : dateLocale(m.le));
  const bouton = (texte, clic, second = false, plus = {}) => el('button', { type: 'button', ...(second ? { class: 'second' } : {}), clic, ...plus }, texte);
  const avec = (id, n) => `${signe(genre(id))} ${n ?? nom(id)}`.trim();
  // Un geste à la fois, dans l'ordre où on les fait : un second toucher attend le premier, il n'est jamais perdu.
  let file = Promise.resolve();
  const geste = (f, reussite = null) => { const r = file.then(() => agirUneFois(f, reussite)); file = r.catch(() => {}); return r; };
  async function agirUneFois(f, reussite) {
    occupe = true;
    try { const r = await f(); if (reussite) annoncer(reussite); await relire(); return r ?? true; } catch (e) { annoncer(e.message); return null; } finally { occupe = false; }
  }
  const attente = () => (liens?.recues.length ?? 0) + (groupes?.invitations.length ?? 0) + (liens?.liens.reduce((s, l) => s + l.nonLus, 0) ?? 0) + (groupes?.groupes.reduce((s, g) => s + g.nonLus, 0) ?? 0);
  function pastille() {
    const n = attente(), b = $('social');
    b.textContent = n ? `${t('Amis et messages', 'Friends and messages')} (${n})` : t('Amis et messages', 'Friends and messages');
    b.classList.toggle('nouveau', n > 0);
    if (n > vus && $('social-panneau').hidden) annoncer(liens?.recues.length ? t(mt`${avec(liens.recues[0].de, liens.recues[0].nom)} veut être votre ami ou votre contact.`, mt`${avec(liens.recues[0].de, liens.recues[0].nom)} wants to be your friend or your contact.`) : groupes?.invitations.length ? t(mt`${avec(groupes.invitations[0].par.citoyen, groupes.invitations[0].par.nom)} vous invite dans le groupe « ${groupes.invitations[0].nom} ».`, mt`${avec(groupes.invitations[0].par.citoyen, groupes.invitations[0].par.nom)} invites you to the group “${groupes.invitations[0].nom}”.`) : t('Vous avez un nouveau message.', 'You have a new message.'));
    vus = n;
  }
  // Relire : les liens et les groupes, et la conversation ouverte. Une saisie en cours n'est jamais effacée.
  async function relire() {
    if (!moi()) return;
    const citoyen = moi(), v = vue;
    [liens, groupes] = await Promise.all([appeler('mesLiens', { citoyen }), appeler('mesGroupes', { citoyen }).catch(() => null)]);
    const ouvert = !$('social-panneau').hidden;
    // Une réponse arrivée après qu'on a changé de conversation ne s'y affiche pas.
    if (ouvert && v.quoi === 'personne') { const r = await appeler('boite', { citoyen, avec: v.id }); if (vue === v) { fil = r.messages.map((m) => ({ ...m, nom: m.nomDe, moi: !m.recu })); noter(v, r); } }
    if (ouvert && v.quoi === 'groupe') { const r = await appeler('lireGroupe', { citoyen, groupe: v.id }).catch(() => null); if (vue === v) { if (r) { fil = r.messages; v.groupe = r.groupe; noter(v, r); } else vue = { quoi: 'liste' }; } }
    pastille();
    if (ouvert) dessiner();
  }
  // Ce que vivra le prochain message (chiffre-web.js). Une clé arrivée depuis efface le refus.
  function noter(v, r) {
    v.prochain = r.prochain;
    if (v.prochain?.chiffre && !v.refus?.entrants.length) v.refus = null;
  }
  let empreinte = '';
  function dessiner(force = false) {
    const p = $('social-corps'), e = JSON.stringify([vue.quoi, vue.id, liens, groupes, vue.quoi === 'liste' ? null : [fil.map((m) => [m.id, m.nonProuve]), vue.prochain, vue.refus]]);
    if (!force && e === empreinte) return;
    const saisie = p.querySelector('textarea'), tenait = saisie && document.activeElement === saisie, meme = p.dataset.vue === `${vue.quoi}:${vue.id}`;
    empreinte = e; p.dataset.vue = `${vue.quoi}:${vue.id}`;
    p.replaceChildren(...(vue.quoi === 'liste' ? liste() : conversation()));
    const neuve = p.querySelector('textarea');
    if (neuve && meme && tenait) neuve.focus();
    const l = p.querySelector('.fil'); if (l) l.scrollTop = l.scrollHeight;
  }
  const ouvrirFil = (quoi, id) => { vue = { quoi, id }; fil = []; $('social-panneau').hidden = false; $('social').setAttribute('aria-pressed', 'true'); dessiner(true); relire().then(() => $('social-corps').querySelector('textarea')?.focus()).catch((e) => annoncer(e.message)); };
  function liste() {
    const c = moi(), r = [];
    if (!c) return [el('p', {}, t('Pour parler, demander en ami ou rejoindre un groupe, entrez d’abord dans le Pays : votre clé reste dans ce navigateur.', 'To talk, make friends or join a group, enter the Country first: your key stays in this browser.')), el('p', {}, el('a', { href: entrer() }, t('Entrer dans le Pays', 'Enter the Country'))),
      el('p', { class: 'doux' }, el('a', { href: langue() === 'fr' ? '/donnees-et-contact' : `/${langue()}/data-and-contact` }, t('Vos données', 'Your data')))];
    if (!liens) return [el('p', {}, t('Chargement…', 'Loading…'))];
    for (const d of liens.recues) r.push(el('div', { class: 'demande' }, el('p', {}, t(mt`${avec(d.de, d.nom)} veut se lier à vous.`, mt`${avec(d.de, d.nom)} wants to connect with you.`)), d.mot ? el('p', { class: 'doux' }, d.mot) : null, el('div', { class: 'ligne' },
      bouton(t('Accepter', 'Accept'), () => geste(() => appeler('repondreLien', { citoyen: c, de: d.de, accepte: true }))), bouton(t('Refuser', 'Refuse'), () => geste(() => appeler('repondreLien', { citoyen: c, de: d.de, accepte: false })), true), bouton(t('Voir', 'See'), () => voir(d.de), true))));
    for (const i of groupes?.invitations ?? []) r.push(el('div', { class: 'demande' }, el('p', {}, t(mt`${avec(i.par.citoyen, i.par.nom)} vous invite dans le groupe « ${i.nom} ».`, mt`${avec(i.par.citoyen, i.par.nom)} invites you to the group “${i.nom}”.`)), el('div', { class: 'ligne' },
      bouton(t('Rejoindre', 'Join'), () => geste(() => appeler('repondreGroupe', { citoyen: c, groupe: i.groupe, accepte: true }))), bouton(t('Refuser', 'Refuse'), () => geste(() => appeler('repondreGroupe', { citoyen: c, groupe: i.groupe, accepte: false })), true))));
    const pres = presents();
    r.push(el('h3', {}, t('Près de vous', 'Near you')), pres.length ? el('ul', {}, pres.map((x) => el('li', {}, bouton(`${avec(x.id)} · ${x.distance} m`, () => voir(x.id), true)))) : el('p', { class: 'doux' }, t('Personne à moins de 30 m. Approchez-vous de quelqu’un pour lui parler.', 'No one within 30 m. Come closer to someone to talk to them.')));
    r.push(el('h3', {}, t('Amis et contacts', 'Friends and contacts')), liens.liens.length ? el('ul', {}, liens.liens.map((l) => el('li', {}, bouton(`${avec(l.avec, l.nom)}${l.nonLus ? ` (${l.nonLus})` : ''}`, () => ouvrirFil('personne', l.avec), !l.nonLus)))) : el('p', { class: 'doux' }, t('Personne encore. Touchez quelqu’un dans le Monde, puis « Demander en ami ».', 'No one yet. Touch someone in the World, then “Add as friend”.')));
    if (liens.envoyees.length) r.push(el('p', { class: 'doux' }, t(mt`En attente de réponse : ${liens.envoyees.map((x) => x.nom).join(', ')}.`, mt`Waiting for an answer: ${liens.envoyees.map((x) => x.nom).join(', ')}.`)));
    if (liens.bloques?.length) r.push(el('h3', {}, t('Personnes bloquées', 'Blocked people')), el('ul', {}, liens.bloques.map((x) => el('li', {}, `${avec(x.citoyen, x.nom)} `, bouton(t('Débloquer', 'Unblock'), () => geste(() => appeler('debloquer', { citoyen: c, qui: x.citoyen }), t('Débloqué.', 'Unblocked.')), true)))));
    if (groupes) {
      r.push(el('h3', {}, t('Groupes privés', 'Private groups')), groupes.groupes.length ? el('ul', {}, groupes.groupes.map((g) => el('li', {}, bouton(`${g.nom} · ${g.membres.length}${g.nonLus ? ` (${g.nonLus})` : ''}`, () => ouvrirFil('groupe', g.id), !g.nonLus)))) : el('p', { class: 'doux' }, t('Aucun groupe pour l’instant.', 'No group for now.')));
      const champ = el('input', { type: 'text', maxlength: 60, required: true, placeholder: t('Le nom du nouveau groupe', 'The name of the new group'), 'aria-label': t('Le nom du nouveau groupe', 'The name of the new group') });
      r.push(el('form', { class: 'ligne', envoi: async (e) => { e.preventDefault(); const g = await geste(() => appeler('creerGroupe', { citoyen: c, nom: champ.value })); if (g?.groupe) ouvrirFil('groupe', g.groupe.id); } }, champ, el('button', { type: 'submit' }, t('Créer', 'Create'))));
    }
    return r;
  }
  // ——— Ce que l'écran dit du chiffrement (les mêmes phrases au guichet : src/guichet/guichet.js, filOuvert) ———
  const nomme = (x) => (x.citoyen === moi() ? t('vous', 'you') : [...(vue.groupe?.membres ?? []), ...(liens?.liens ?? []).map((l) => ({ citoyen: l.avec, nom: l.nom }))].find((m) => m.citoyen === x.citoyen)?.nom ?? x.nom);
  const noms = (l) => l.map(nomme).join(', ');
  // Pourquoi un message ne part pas chiffré (x : « prochain », ou « refus »).
  const raison = (x) => (x.inutilisable ? t(mt`La clé de ${nomme(x.inutilisable)} est inutilisable : rien ne peut partir tant que cette personne n’en a pas publié une bonne.`, mt`The key of ${nomme(x.inutilisable)} cannot be used: nothing can leave until this person has published a good one.`)
    : x.ici === 'regles' ? t('Cette adresse annonce un pays sans messages chiffrés.', 'This address announces a country without encrypted messages.')
      : x.ici ? t('Cet appareil n’a pas votre clé de messages : revenez avec votre phrase de secours.', 'This device does not have your message key: come back with your recovery phrase.')
        : t(mt`Il manque la clé de : ${noms(x.sansCle)}. Chacun publie la sienne en ouvrant ses messages.`, mt`The key is missing for: ${noms(x.sansCle)}. Everyone publishes theirs by opening their messages.`));
  const quiLira = () => t('L’exploitant du serveur, et celui de la porte si vous passez par une porte, pourront lire ce message.', 'The server operator, and the door’s operator if you go through a door, will be able to read this message.');
  // Sous la zone de texte : ce que vivra le PROCHAIN message, pas ce qu'était le dernier reçu.
  function annonce(x, groupe) {
    if (x === undefined) return null;   // pas encore lu
    if (!x) return t('On ne sait pas encore si votre prochain message partira chiffré. Rien ne part en clair sans que vous le demandiez.', 'It is not known yet whether your next message will leave encrypted. Nothing leaves unencrypted unless you ask for it.');
    if (!x.chiffre) return x.inutilisable ? raison(x) : `${raison(x)} ${t('Rien ne part en clair sans que vous le demandiez.', 'Nothing leaves unencrypted unless you ask for it.')}`;
    return groupe ? `${t('Chiffré de bout en bout : seuls les membres peuvent lire. Le Pays voit seulement qui écrit, et quand.', 'End-to-end encrypted: only the members can read. The Country only sees who writes, and when.')} ${t('La liste des membres vient du serveur : si quelqu’un entre, son nom vous est dit avant votre prochain envoi.', 'The list of members comes from the server: if someone joins, you are told their name before your next message leaves.')}`
      : t('Chiffré de bout en bout : vous seuls pouvez lire. Le Pays voit seulement qui écrit à qui, et quand.', 'End-to-end encrypted: only you two can read. The Country only sees who writes to whom, and when.');
  }
  // Rien n'est parti : pourquoi, et quoi faire. Un entrant dans un groupe se confirme en envoyant de nouveau ; le clair, par un bouton.
  function refuse(x, enClair) {
    if (x.entrants.length) return el('div', { class: 'demande', role: 'alert' }, el('p', {}, t(mt`Rien n’a été envoyé : ce groupe a changé. Il y a en plus : ${noms(x.entrants)}. Tous les membres liront ce que vous écrivez maintenant. Si c’est ce que vous voulez, envoyez de nouveau.`, mt`Nothing was sent: this group has changed. It now also includes: ${noms(x.entrants)}. All the members will read what you write now. If that is what you want, send again.`)));
    if (x.inutilisable) return el('div', { class: 'demande', role: 'alert' }, el('p', {}, `${t('Rien n’a été envoyé.', 'Nothing was sent.')} ${raison(x)}`));
    return el('div', { class: 'demande', role: 'alert' }, el('p', {}, `${t('Rien n’a été envoyé : ce message partirait en clair.', 'Nothing was sent: this message would leave unencrypted.')} ${raison(x)} ${t('Votre texte est toujours là : vous pouvez attendre et réessayer.', 'Your text is still here: you can wait and try again.')}`),
      el('div', { class: 'ligne' }, bouton(t('Envoyer en clair quand même', 'Send unencrypted anyway'), enClair, true)), el('p', { class: 'doux' }, quiLira()));
  }
  function conversation() {
    const c = moi(), g = vue.quoi === 'groupe' ? vue.groupe : null, v = vue, cle = `${v.quoi}:${v.id}`, r = [bouton(t('← Retour', '← Back'), () => { vue = { quoi: 'liste' }; dessiner(true); }, true), el('h3', {}, vue.quoi === 'groupe' ? g?.nom ?? '…' : avec(vue.id))];
    if (g) {
      r.push(el('p', { class: 'doux' }, `${g.membres.length} ${pluriel(g.membres.length, t('membre', 'member'), t('membres', 'members'))}${' · '}${g.membres.map((m) => `${signe(m.genre)} ${m.nom}`).join(', ')}`), g.invites.length ? el('p', { class: 'doux' }, t(mt`Invités : ${g.invites.map((m) => m.nom).join(', ')}`, mt`Invited: ${g.invites.map((m) => m.nom).join(', ')}`)) : null);
    }
    r.push(el('ol', { class: 'fil', 'aria-live': 'polite' }, fil.length ? fil.map((m) => el('li', m.moi ? { class: 'moi' } : {}, el('b', {}, m.moi ? t('Vous', 'You') : avec(m.de, m.nom)), ' ', el('small', {}, `${quand(m)}${m.chiffre ? '' : ` · ${t('en clair', 'not encrypted')}`}`), el('span', {}, m.illisible ? t('[message chiffré, illisible sur cet appareil]', '[encrypted message, unreadable on this device]') : m.texte),
      m.nonProuve ? el('small', {}, t('Ce message n’est pas signé par son auteur : la porte ou la source a pu l’écrire.', 'This message is not signed by its author: the door or the source may have written it.')) : null)) : el('li', { class: 'doux' }, t('Pas encore de message.', 'No message yet.'))));
    const zone = el('textarea', { rows: 2, maxlength: 4000, required: true, 'aria-label': t('Votre message', 'Your message'), placeholder: t('Votre message', 'Your message') });
    zone.value = brouillons.get(cle) ?? ''; zone.addEventListener('input', () => brouillons.set(cle, zone.value));
    // Le texte ne quitte sa zone qu'une fois parti. S'il ne part pas faute de clé, ou parce que le groupe a changé, « refus » le dit au-dessus de la zone.
    const envoyer = async (e, enClair = false) => {
      e?.preventDefault(); const texte = zone.value.trim(); if (!texte) return;
      brouillons.set(cle, zone.value);
      await geste(async () => {
        v.refus = null;
        try { await appeler(v.quoi === 'groupe' ? 'ecrireGroupe' : 'ecrire', { citoyen: c, ...(v.quoi === 'groupe' ? { groupe: v.id } : { vers: v.id }), texte, ...(enClair ? { enClair } : {}) }); if (brouillons.get(cle)?.trim() === texte) brouillons.delete(cle); } catch (err) { if (!err.refus) throw err; v.refus = err.refus; }
      });
      if (vue === v) { const z = $('social-corps').querySelector('textarea'); if (z) { z.value = brouillons.get(cle) ?? ''; z.focus(); } }
    };
    zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) envoyer(e); });
    const dit = v.refus ? null : annonce(v.prochain, v.quoi === 'groupe');
    r.push(v.refus ? refuse(v.refus, () => envoyer(null, true)) : null, el('form', { class: 'ligne', envoi: envoyer }, zone, el('button', { type: 'submit' }, t('Envoyer', 'Send'))), dit ? el('p', { class: 'doux' }, dit) : null);
    if (g) {
      const dedans = new Set([...g.membres, ...g.invites].map((m) => m.citoyen)), amis = (liens?.liens ?? []).filter((l) => !dedans.has(l.avec));
      if (amis.length) { const s = el('select', { 'aria-label': t('Qui inviter', 'Who to invite') }, amis.map((l) => el('option', { value: l.avec }, avec(l.avec, l.nom)))); r.push(el('div', { class: 'ligne' }, s, bouton(t('Inviter', 'Invite'), () => geste(() => appeler('inviterGroupe', { citoyen: c, groupe: g.id, qui: s.value }), t('Invitation envoyée.', 'Invitation sent.'))))); }
      const autres = g.createur === c ? [...g.membres, ...g.invites].filter((m) => m.citoyen !== c) : [];
      if (autres.length) { const s = el('select', { 'aria-label': t('Qui retirer', 'Who to remove') }, autres.map((m) => el('option', { value: m.citoyen }, avec(m.citoyen, m.nom)))); r.push(el('div', { class: 'ligne' }, s, bouton(t('Retirer du groupe', 'Remove from the group'), () => geste(() => appeler('retirerDuGroupe', { citoyen: c, groupe: g.id, qui: s.value })), true))); }
      r.push(bouton(t('Quitter le groupe', 'Leave the group'), () => { if (confirm(t('Quitter ce groupe ? Vous n’en lirez plus les messages.', 'Leave this group? You will no longer read its messages.'))) geste(async () => { await appeler('quitterGroupe', { citoyen: c, groupe: g.id }); vue = { quoi: 'liste' }; }); }, true));
    } else r.push(el('div', { class: 'ligne' }, bouton(t('Voir', 'See'), () => voir(vue.id), true), bouton(t('Rompre', 'Break'), () => { const id = vue.id; if (confirm(t(mt`Rompre le lien avec ${nom(id)} ?`, mt`Break the connection with ${nom(id)}?`))) geste(async () => { await appeler('rompreLien', { citoyen: c, avec: id }); vue = { quoi: 'liste' }; }); }, true)));
    return r.filter(Boolean);
  }
  // Les boutons de la fiche d'une personne.
  function actionsPour(id, ajouter) {
    const c = moi();
    if (!c) { ajouter(t('Entrer pour lui parler', 'Enter to talk to them'), () => { location.href = entrer(); }); return; }
    if (id === c) return;
    const lie = liens?.liens.some((l) => l.avec === id), demande = liens?.envoyees.some((l) => l.vers === id), recue = liens?.recues.some((l) => l.de === id);
    if (lie) ajouter(t('Écrire', 'Write'), () => ouvrirFil('personne', id));
    else if (recue) ajouter(t('Accepter sa demande', 'Accept their request'), () => geste(() => appeler('repondreLien', { citoyen: c, de: id, accepte: true }), t('Vous êtes amis.', 'You are friends.')));
    else if (!demande) ajouter(t('Demander en ami', 'Add as friend'), () => geste(() => appeler('proposerLien', { citoyen: c, vers: id, type: 'ami' }), t(mt`Demande envoyée à ${nom(id)}.`, mt`Request sent to ${nom(id)}.`)));
    const miens = (groupes?.groupes ?? []).filter((g) => ![...g.membres, ...g.invites].some((m) => m.citoyen === id));
    if (groupes) ajouter(t('Inviter dans un groupe', 'Invite to a group'), () => {
      const z = $('fiche-groupe');
      const s = el('select', { 'aria-label': t('Quel groupe', 'Which group') }, miens.map((g) => el('option', { value: String(g.id) }, g.nom)), el('option', { value: '' }, t('Un nouveau groupe…', 'A new group…')));
      const n = el('input', { type: 'text', maxlength: 60, placeholder: t('Le nom du nouveau groupe', 'The name of the new group'), 'aria-label': t('Le nom du nouveau groupe', 'The name of the new group') }); const maj = () => { n.hidden = s.value !== ''; }; s.addEventListener('change', maj); maj();
      z.replaceChildren(el('form', { class: 'ligne', envoi: async (e) => { e.preventDefault(); const ok = await geste(() => (s.value ? appeler('inviterGroupe', { citoyen: c, groupe: Number(s.value), qui: id }) : appeler('creerGroupe', { citoyen: c, nom: n.value, inviter: [id] })), t('Invitation envoyée.', 'Invitation sent.')); if (ok) z.replaceChildren(); } }, s, n, el('button', { type: 'submit' }, t('Inviter', 'Invite'))));
    });
    ajouter(t('Signaler', 'Report'), () => {
      const z = $('fiche-groupe'), n = el('input', { type: 'text', maxlength: 600, required: true, placeholder: t('Ce qui s’est passé', 'What happened'), 'aria-label': t('Ce qui s’est passé', 'What happened') });
      z.replaceChildren(el('form', { class: 'ligne', envoi: async (e) => { e.preventDefault(); const dit = derniere.get(id); const ok = await geste(() => appeler('signalerCitoyen', { citoyen: id, raison: n.value, ...(dit ? { extrait: dit } : {}) }), t('Signalé à l’Administration. C’est privé.', 'Reported to the Administration. It is private.')); if (ok) z.replaceChildren(); } }, n, el('button', { type: 'submit' }, t('Envoyer', 'Send'))));
    }, true);
    ajouter(t('Bloquer', 'Block'), () => { if (confirm(t(mt`Bloquer ${nom(id)} ? Vous ne vous verrez plus et ne vous entendrez plus. Cette personne ne sera pas prévenue.`, mt`Block ${nom(id)}? You will no longer see or hear each other. This person will not be told.`))) geste(async () => { await appeler('bloquer', { citoyen: c, qui: id }); if (lie) await appeler('rompreLien', { citoyen: c, avec: id }); }, t('Bloqué.', 'Blocked.')); }, true);
  }
  const derniere = new Map();   // citoyen → sa dernière parole entendue (jointe à un signalement)
  // ——— Parler tout haut ———
  $('parole').addEventListener('submit', async (e) => {
    e.preventDefault();
    const z = $('parole-texte'), texte = z.value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim();
    if (!texte) { z.blur(); return; }
    try { const r = await dire(texte); z.value = ''; if (!r.entendu) annoncer(t('Personne n’est assez près pour vous entendre (30 m).', 'No one is close enough to hear you (30 m).')); } catch (err) { annoncer(err.message); }
  });
  $('parole-texte').addEventListener('keydown', (e) => { if (e.key === 'Escape') e.target.blur(); e.stopPropagation(); });
  $('social').addEventListener('click', () => { const p = $('social-panneau'); p.hidden = !p.hidden; $('social').setAttribute('aria-pressed', String(!p.hidden)); if (!p.hidden) { vue = { quoi: 'liste' }; dessiner(true); relire().catch((e) => annoncer(e.message)); } });
  $('social-panneau').querySelector('.fermer').addEventListener('click', () => $('social').click());
  function demarrer() {
    $('parole').hidden = !moi();
    pastille();
    if (!moi()) return;
    relire().catch(() => {});
    setInterval(() => { if (!document.hidden && !occupe) relire().catch(() => {}); }, 12_000);
  }
  return { actionsPour, demarrer, entendre: (x) => derniere.set(x.de, x.texte), relire };
}
