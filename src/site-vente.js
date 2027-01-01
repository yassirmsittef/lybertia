// La page « Acheter des pièces au créateur » (D118, src/vente.js) : fermée par défaut, et elle le dit. Sans script.
import { localeDuSite, marquer, virguleDuSite } from './site-langues.js';
import { REGLES_VENTE } from './vente.js';
const h = (t) => marquer(String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const brut = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);   // dans un attribut : jamais marqué
const nb = (n, l) => marquer(Number(n ?? 0).toLocaleString(localeDuSite(l)));
const argent = (c, devise, l) => marquer(`${Math.floor(c / 100).toLocaleString(localeDuSite(l))}${virguleDuSite(l) ? ',' : '.'}${String(c % 100).padStart(2, '0')} ${devise}`);
const jour = (t, l) => marquer(new Date(Number(t)).toLocaleDateString(localeDuSite(l), { dateStyle: 'long', timeZone: 'Europe/Zurich' }));
const nomPays = (p, l) => { try { return marquer(new Intl.DisplayNames([localeDuSite(l)], { type: 'region' }).of(p)); } catch { return marquer(p); } };
const paragraphes = (t) => String(t).split(/\n{2,}/).map((p) => `<p>${h(p.trim())}</p>`).join('');

const SUIVRE = (c, fr) => `<h2>${fr ? 'Suivre une commande' : 'Follow an order'}</h2>
<form method="post" action="/acheter-des-pieces/suivre"><input type="hidden" name="langue" value="${brut(c.langue_ ?? c.l)}">
<label for="numero">${fr ? 'Le numéro de la commande' : 'The order number'}</label><input type="text" id="numero" name="numero" required maxlength="14" autocomplete="off" spellcheck="false">
<label for="suivi">${fr ? 'Votre code de suivi' : 'Your tracking code'}</label><input type="text" id="suivi" name="suivi" required maxlength="24" autocomplete="off" spellcheck="false">
<button type="submit">${fr ? 'Voir la commande' : 'See the order'}</button></form>`;

export function pageAcheter(c, PAGES) {
  const { l } = c, fr = l === 'fr', v = c.vente ?? { mode: 'fermee' }, essai = v.mode === 'essai';
  const titre = fr ? 'Acheter des pièces au créateur' : 'Buy coins from the creator';
  const description = fr ? 'La vente d’une partie des pièces du créateur : fermée aujourd’hui, et ce qu’il faut pour qu’elle ouvre.' : 'The sale of part of the creator’s own coins: closed today, and what it takes for it to open.';
  const autres = `<p>${fr ? 'Les autres façons d’en avoir (travailler, d’abord) :' : 'The other ways to get some (working, first):'} <a href="${PAGES.pieces[l]}">${fr ? 'obtenir des pièces' : 'get coins'}</a>.</p>`;
  if (v.mode === 'fermee') return { titre, description, corps: `
<h1>${titre}</h1>
<p class="chapeau">${fr ? 'Cette vente est fermée. Aucune pièce n’est en vente aujourd’hui.' : 'This sale is closed. No coin is on sale today.'}</p>
<div class="verdict ko"><p><b>${fr ? 'Quelqu’un vous propose des pièces au nom de Lybertia ou de son créateur ? C’est une arnaque.' : 'Is someone offering you coins in the name of Lybertia or its creator? It is a scam.'}</b> ${fr ? 'N’envoyez rien.' : 'Send nothing.'}</p></div>
<h2>${fr ? 'Ce qui pourrait être vendu ici' : 'What could be sold here'}</h2>
<p>${fr ? 'Une partie des pièces du créateur : son 1 %, libéré petit à petit pendant quatre ans. Jamais celles du Trésor : le pays, lui, ne vend jamais de pièces.' : 'Part of the creator’s own coins: his 1%, released little by little over four years. Never those of the Treasury: the country itself never sells coins.'}</p>
<h2>${fr ? 'Ce qu’il faut avant qu’elle ouvre' : 'What it takes before it opens'}</h2>
<ul><li>${fr ? 'L’avis écrit d’un avocat.' : 'The written opinion of a lawyer.'}</li>
<li>${fr ? 'Des conditions de vente publiées sur cette page.' : 'Terms of sale published on this page.'}</li>
<li>${fr ? 'Des pièces déjà libérées : les premières le sont trente jours après la naissance du pays.' : 'Coins already released: the first ones are released thirty days after the birth of the country.'}</li>
<li>${fr ? 'Une annonce signée par la clé du créateur, sur sa page.' : 'An announcement signed with the creator’s key, on his page.'} <a href="${PAGES.createur[l]}">${fr ? 'Le créateur' : 'The creator'}</a></li></ul>
<p>${fr ? 'Elle peut aussi ne jamais ouvrir. Si elle ouvre, ce sera à cette adresse, sur la porte officielle, et nulle part ailleurs.' : 'It may also never open. If it opens, it will be at this address, on the official door, and nowhere else.'}</p>
${v.suivre ? SUIVRE(c, fr) : ''}
${autres}` };
  const pays = v.pays.map((p) => `<option value="${brut(p)}">${nomPays(p, l)}</option>`).join('');
  const coche = (nom, valeur, t) => `<label class="coche"><input type="checkbox" name="${nom}" value="${brut(valeur)}" required> <span>${t}</span></label>`;
  return { titre, description: fr ? 'La vente d’une partie des pièces du créateur : le prix, les limites, les conditions.' : 'The sale of part of the creator’s own coins: the price, the limits, the terms.', corps: `
<h1>${titre}</h1>
<p class="chapeau">${fr ? 'Le créateur vend une partie de ses propres pièces. Le pays, lui, n’en vend jamais.' : 'The creator sells part of his own coins. The country itself never sells any.'}</p>
${essai ? `<div class="verdict ok"><p><b>${fr ? 'Ceci est un essai, avec du faux argent.' : 'This is a trial, with fake money.'}</b> ${fr ? 'Ne payez rien : aucun vrai paiement n’est accepté, et les pièces de ce réseau d’essai ne valent rien.' : 'Pay nothing: no real payment is accepted, and the coins of this test network are worth nothing.'}</p></div>` : ''}
<div class="defile"><table><tbody>
<tr><th scope="row">${fr ? 'Prix d’une pièce dans cette vente' : 'Price of one coin in this sale'}</th><td>${argent(v.prix, v.devise, l)}</td></tr>
<tr><th scope="row">${fr ? 'Pièces par commande' : 'Coins per order'}</th><td>${nb(v.minimum, l)} ${fr ? 'à' : 'to'} ${nb(v.maximum, l)}</td></tr>
<tr><th scope="row">${fr ? 'Au plus par compte, sur 30 jours' : 'At most per account, over 30 days'}</th><td>${nb(v.maximum, l)}</td></tr>
<tr><th scope="row">${fr ? 'Reste dans cette vente' : 'Left in this sale'}</th><td>${nb(v.reste, l)} / ${nb(v.total, l)}</td></tr></tbody></table></div>
<p>${fr ? 'Ce prix est celui du vendeur. Il ne dit pas ce que vaut la pièce : elle peut ne rien valoir demain. Personne ne promet un prix, un gain ni un rachat.' : 'This price is the seller’s. It does not say what the coin is worth: it may be worth nothing tomorrow. No one promises a price, a gain or a buyback.'}</p>
<h2>${fr ? 'Comment ça se passe' : 'How it works'}</h2>
<ol><li>${fr ? 'Vous commandez, avec l’adresse de votre compte de citoyen.' : 'You order, with the address of your citizen account.'}</li>
<li>${essai ? (fr ? 'Vous payez avec un bouton : c’est du faux argent.' : 'You pay with a button: it is fake money.') : (fr ? `Vous payez par virement, sous ${REGLES_VENTE.payerSousJours} jours, avec le numéro de la commande.` : `You pay by bank transfer, within ${REGLES_VENTE.payerSousJours} days, with the order number.`)}</li>
<li>${fr ? `Le créateur signe l’envoi des pièces, sous ${REGLES_VENTE.livrerSousJours} jours. Sinon, il rembourse tout.` : `The creator signs the sending of the coins, within ${REGLES_VENTE.livrerSousJours} days. Otherwise, he refunds everything.`}</li></ol>
<p>${fr ? 'Une commande impayée ne réserve rien. Si la vente est finie quand votre paiement arrive, il vous est rendu en entier.' : 'An unpaid order reserves nothing. If the sale is over when your payment arrives, it is returned to you in full.'}</p>
<h2>${fr ? 'Les conditions de vente' : 'The terms of sale'}</h2>
${v.avis ? `<p>${fr ? 'Relues par un avocat :' : 'Reviewed by a lawyer:'} ${h(v.avis.de)}, ${jour(`${Date.parse(`${v.avis.date}T12:00:00Z`)}`, l)}</p>` : ''}
<details class="carte"${essai ? '' : ' open'}><summary>${fr ? 'Lire les conditions' : 'Read the terms'} (${h(v.conditions.version)})</summary>${paragraphes(v.conditions[fr ? 'fr' : 'en'])}</details>
<h2>${fr ? 'Commander' : 'Order'}</h2>
${v.reste < v.minimum ? `<p class="carte">${fr ? 'Toutes les pièces de cette vente sont vendues.' : 'All the coins of this sale are sold.'}</p>` : `<form method="post" action="/acheter-des-pieces/commander"><input type="hidden" name="langue" value="${brut(c.langue_ ?? l)}">
<label for="adresse">${fr ? 'L’adresse de votre compte' : 'The address of your account'}</label><input type="text" id="adresse" name="adresse" required maxlength="160" autocomplete="off" spellcheck="false">
<p class="doux">${fr ? 'Elle est dans votre portefeuille, au guichet. Il faut être citoyen. Vérifiez-la : des pièces envoyées ne reviennent pas.' : 'It is in your wallet, at the front desk. You must be a citizen. Check it: coins sent do not come back.'}</p>
<label for="pieces">${fr ? 'Combien de pièces' : 'How many coins'}</label><input type="number" id="pieces" name="pieces" required min="${v.minimum}" max="${Math.min(v.maximum, v.reste)}" step="1" inputmode="numeric">
<label for="pays">${fr ? 'Le pays où vous habitez' : 'The country where you live'}</label><select id="pays" name="pays" required>${pays}</select>
${coche('majeur', 'oui', fr ? 'J’ai 18 ans ou plus.' : 'I am 18 or older.')}
${coche('conditions', v.conditions.version, fr ? 'J’ai lu les conditions de vente et je les accepte.' : 'I have read the terms of sale and I accept them.')}
${coche('risques', 'oui', fr ? 'J’ai compris que la pièce peut ne rien valoir, et que personne ne me la rachètera.' : 'I understand that the coin may be worth nothing, and that no one will buy it back from me.')}
<button type="submit">${essai ? (fr ? 'Commander (essai)' : 'Order (trial)') : (fr ? 'Commander, avec obligation de payer' : 'Order, with obligation to pay')}</button></form>`}
${SUIVRE(c, fr)}
<h2>${fr ? 'Ce qui est gardé, ce qui se voit' : 'What is kept, what is visible'}</h2>
<p>${fr ? `Ce serveur garde l’adresse du compte, le nombre de pièces, le montant, le pays et les dates ; hors du journal. Une commande jamais payée est effacée ${REGLES_VENTE.effacerImpayeesJours} jours après sa fin ; une commande payée est gardée le temps que la loi demande au vendeur. L’envoi des pièces, lui, est un paiement public, avec le numéro de la commande : chacun peut le lire, pour toujours.` : `This server keeps the account address, the number of coins, the amount, the country and the dates; outside the log. An order never paid is erased ${REGLES_VENTE.effacerImpayeesJours} days after it ends; a paid order is kept as long as the law requires of the seller. The sending of the coins, however, is a public payment, with the order number: anyone can read it, forever.`}</p>
${autres}` };
}

// Une commande (x), ou un refus. c.neuve : elle vient d'être passée, son code de suivi se montre une seule fois.
export function corpsCommande(c, x, refus, PAGES) {
  const { l } = c, fr = l === 'fr', retour = `<p><a href="${PAGES.acheter[l]}">${fr ? '← La page de la vente' : '← The page of the sale'}</a></p>`;
  if (refus) return `<h1>${fr ? 'Ce n’est pas possible' : 'This is not possible'}</h1><p class="verdict ko">${marquer(brut(refus.texte))}</p>${retour}`;
  const etats = fr ? { attente: 'En attente du paiement', payee: 'Payée, les pièces vont partir', livree: 'Livrée', expiree: 'Expirée : elle n’a pas été payée à temps', annulee: 'Annulée', remboursee: 'Remboursée' }
    : { attente: 'Waiting for the payment', payee: 'Paid, the coins are about to leave', livree: 'Delivered', expiree: 'Expired: it was not paid in time', annulee: 'Cancelled', remboursee: 'Refunded' };
  const ligne = (a, b) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`;
  const geste = (action, t) => `<form method="post" action="/acheter-des-pieces/${action}"><input type="hidden" name="langue" value="${brut(c.langue_ ?? l)}"><input type="hidden" name="numero" value="${brut(x.numero)}"><input type="hidden" name="suivi" value="${brut(x.suivi)}"><button type="submit">${t}</button></form>`;
  return `<h1>${fr ? 'Votre commande' : 'Your order'} ${h(x.numero)}</h1>
<p class="chapeau">${etats[x.etat]}</p>
${x.essai ? `<div class="verdict ok"><p><b>${fr ? 'Essai, avec du faux argent.' : 'Trial, with fake money.'}</b> ${fr ? 'N’envoyez aucun vrai paiement.' : 'Send no real payment.'}</p></div>` : ''}
${c.neuve ? `<div class="carte"><p><b>${fr ? 'Votre code de suivi :' : 'Your tracking code:'}</b><br><code>${h(String(x.suivi).replace(/(.{4})(?=.)/g, '$1 '))}</code></p><p>${fr ? 'Notez-le avec le numéro : il ne sera plus montré, et lui seul rouvre cette commande.' : 'Write it down with the number: it will not be shown again, and it alone reopens this order.'}</p></div>` : ''}
<div class="defile"><table><tbody>
${ligne(fr ? 'Pièces' : 'Coins', nb(x.pieces, l))}
${ligne(fr ? 'Prix d’une pièce' : 'Price of one coin', argent(x.prix, x.devise, l))}
${ligne(fr ? 'À payer en tout' : 'Total to pay', `<b>${argent(x.montant, x.devise, l)}</b>`)}
${ligne(fr ? 'Pour le compte' : 'For the account', `<code>${h(x.adresse)}</code>`)}
${ligne(fr ? 'Commandée le' : 'Ordered on', jour(x.le, l))}
${ligne(fr ? 'Conditions acceptées' : 'Terms accepted', h(x.conditions))}
${x.etat === 'attente' ? ligne(fr ? 'À payer avant le' : 'To pay before', jour(x.payerAvant, l)) : ''}
${x.etat === 'payee' ? ligne(fr ? 'À livrer avant le' : 'To deliver before', jour(x.livrerAvant, l)) : ''}
${x.etat === 'livree' ? ligne(fr ? 'Livrée le' : 'Delivered on', jour(x.finiLe, l)) + ligne(fr ? 'Le paiement, au journal public' : 'The payment, in the public log', `<code>${h(x.txid)}</code>`) : ''}</tbody></table></div>
${x.paiement ? `<h2>${fr ? 'Payer par virement' : 'Pay by bank transfer'}</h2><div class="defile"><table><tbody>${ligne(fr ? 'Bénéficiaire' : 'Payee', h(x.paiement.beneficiaire))}${ligne('IBAN', `<code>${h(x.paiement.iban)}</code>`)}${ligne(fr ? 'Montant exact' : 'Exact amount', argent(x.montant, x.devise, l))}${ligne(fr ? 'Communication' : 'Reference', `<code>${h(x.numero)}</code>`)}</tbody></table></div>
<p>${fr ? 'Payez depuis un compte à votre nom. Un remboursement revient sur ce même compte.' : 'Pay from an account in your own name. A refund goes back to that same account.'}</p>` : ''}
${x.essai && x.etat === 'attente' ? geste('payer-essai', fr ? 'Payer avec du faux argent' : 'Pay with fake money') : ''}
${x.etat === 'attente' ? geste('annuler', fr ? 'Annuler la commande' : 'Cancel the order') : ''}
${x.etat === 'payee' ? `<p>${fr ? 'Revenez avec le numéro et le code de suivi : cette page lira elle-même l’envoi dans le journal.' : 'Come back with the number and the tracking code: this page will read the sending in the log by itself.'}</p>${geste('suivre', fr ? 'Regarder à nouveau' : 'Look again')}` : ''}
${retour}`;
}
