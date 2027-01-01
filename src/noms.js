// Les noms trompeurs (huitième audit, règles 13).
//
// Un nom se choisit librement, sauf celui du Pays, de ses institutions et de ceux qui le gardent. Sans cette règle, le premier citoyen venu
// fondait l'entreprise « Le Trésor » ou « Lybertia officiel », et y vendait de fausses pièces sous le nom du pays, sur la page du pays.
// Un nom se juge comme il se LIT : sans majuscules ni accents (plierNom), les lettres qui se ressemblent réunies (« Lybеrtiа » écrit avec
// des lettres cyrilliques, « 0fficiel », « ConseiI »), et les articles ôtés (« Le Trésor » se lit « Trésor »).
//   · partout, même pour un pseudonyme ou un passeport : ni « Lybertia », ni « officiel », ni « official » dans le nom ;
//   · un citoyen : pas le seul nom d'une charge, du Trésor ou de la garde, en français ou en anglais ;
//   · une entreprise, un lieu, une institution votée : pas non plus dans les autres langues de l'interface ; et ni « Trésor », ni
//     « Treasury », ni « Conseil de garde » n'importe où dans le nom.
// Le gardien en est exempté : il tient le nom du Pays. Ces listes font partie des règles : elles ne changent qu'avec une nouvelle version.
// La liste des sosies n'est pas complète (Unicode en compte des milliers) : le numéro, la clé et la garde restent là pour le reste.
import { plierNom } from './socle.js';
import { UNICODE_FIGE, horsDuRepertoire } from './unicode-fige.js';

const SOSIES = new Map(Object.entries({
  a: '4@ᴀɑⱥаα', b: 'ʙƀɓвьβ', c: '¢ᴄсς', d: 'ᴅđðɗԁ', e: '3€ᴇɇǝəɛеєε', f: 'ꜰƒ', g: 'ɢɡǥ', h: 'ʜħһн', i: '1l|!¡ıǀɪɩɨłƚʟꞁӏіι', j: 'ᴊɉј',
  k: 'ᴋƙкκ', m: 'ᴍм', n: 'ɴпηո', o: '0ᴏøоοσօѳ', p: 'ᴘрρ', r: 'ʀɍгя', s: '5$ꜱʂѕ', t: '7ᴛŧтτ', u: 'ᴜʉ', v: 'ᴠνѵ', w: 'ᴡԝω', x: '×хχ', y: 'ʏɏуүυγ', z: 'ᴢƶ',
}).flatMap(([lettre, l]) => [...l].map((c) => [c, lettre])));
// Trois écritures dont les lettres ont la forme des nôtres : un nom tout entier en lisu ou en cherokee se lisait « LYBERTIA ».
for (const [lettre, l] of Object.entries({ a: 'ꓮᎪᗩ', b: 'ꓐᏴᏏᗷ', c: 'ꓚᏟᑕ', d: 'ꓓᎠᏧᗪ', e: 'ꓰᎬᗴᕮ', f: 'ꓝᖴ', g: 'ꓖᏀᏳᘜ', h: 'ꓧᎻᏂᕼ', i: 'ꓲᎥᏆ', j: 'ꓙᎫᒍ', k: 'ꓗᏦᛕ', l: 'ꓡᏞᒪ', m: 'ꓟᎷᗰ', n: 'ꓠᑎ', o: 'ꓳᎤᝪ', p: 'ꓑᏢᑭ', r: 'ꓣᎡᏒᖇ',
  s: 'ꓢᏚᏕᔕ', t: 'ꓔᎢ', u: 'ꓴᏌᑌ', v: 'ꓦᏙᐯ', w: 'ꓪᎳᏔᗯ', x: 'ꓫ᙭', y: 'ꓬᎩᎽ', z: 'ꓜᏃᘔ' })) for (const c of l) for (const x of [c, c.toLowerCase()]) SOSIES.set(x, SOSIES.get(lettre) ?? lettre);
// Les lettres dessinées dans un rond ou un carré plein, et celles des drapeaux : trois suites de 26.
for (const debut of [0x1F150, 0x1F170, 0x1F1E6]) for (let k = 0; k < 26; k += 1) { const l = String.fromCharCode(97 + k); SOSIES.set(String.fromCodePoint(debut + k), SOSIES.get(l) ?? l); }
// Ce qu'on lit dans un nom.
export const squelette = (nom) => [...plierNom(nom)].map((c) => SOSIES.get(c) ?? c).join('');

const mots = (nom) => squelette(nom).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const ARTICLES = new Set('le la les l un une des du de d au aux the a an of el los las lo o os as il gli i der die das den dem del della dei do da'.split(' ').map(squelette));
const sansArticles = (nom) => mots(nom).filter((m) => !ARTICLES.has(m)).join('');
const table = (texte) => new Map(texte.split(';').map((x) => x.trim()).filter(Boolean).map((x) => [sansArticles(x), x]));

// Le nom du Pays et ce qui parle en son nom.
const RACINES = ['Lybertia', 'officiel', 'official'];
const RACINES_AILLEURS = ['oficial', 'offiziell', 'ufficial', 'официальн', '官方', 'رسمي', 'आधिकारिक'];
// « resmi » (officiel, en turc) seulement comme mot entier : « Les Arbres Millénaires » le contient. « 公式 » (officiel en japonais) veut dire
// « formule » en chinois : les formules des mathématiques, de la physique et de la chimie restent des noms ordinaires.
const MOTS_AILLEURS = ['resmi', 'resmî'];
const FORMULE = /(?<!数学|數學|物理|化学|化學)公式(?!集|推导|計算)/u;
// Ceux qui ont un pouvoir sur les autres, et leurs caisses.
const CHARGES = table(`Trésor ; Trésor commun ; Trésor public ; Trésorerie ; Trésorier ; Trésorière ; Treasury ; Common Treasury ; Public Treasury ; Treasurer ;
  Conseil de garde ; Guardian Council ; Garde ; Garde du Pays ; Gardien ; Gardienne ; Gardien du Pays ; Gardien du Relais ; Guardian ; Guardian of the Country ;
  Créateur ; Créatrice ; Créateur du Pays ; Creator ; Creator of the Country ; Fondateur ; Fondatrice ; Fondateur du Pays ; Founder ; Founder of the Country ;
  Gouverneur ; Gouverneure ; Governor ; Gouvernement ; Government ; Administration ; Administrateur ; Administratrice ; Administrator ; Admin ;
  Médiation ; Médiateur ; Médiatrice ; Mediation ; Mediator ; Accueil ; Welcome Office ; Assemblée ; Assembly ; Pays ; Country ; Relais ; Relay ;
  Banque centrale ; Central Bank ; Banque du Pays ; Bank of the Country ; Modérateur ; Modératrice ; Moderator ; Support ; Séquestre ; Escrow ;
  Membre du Conseil de garde ; Member of the Guardian Council ; Council of Guardians ; Gardien fondateur ; Gardienne fondatrice ; Founding Guardian ; Gardiens ; Gardiens du Pays ; Guardians ;
  Guardians of the Country ; Trésor du Pays ; Trésorerie du Pays ; Trésorier du Pays ; Trésorière du Pays ; Treasury of the Country ; Administration du Pays ; Administrateur du Pays ;
  Administratrice du Pays ; Administration of the Country ; Gouverneur du Pays ; Gouverneure du Pays ; Governor of the Country ; Gouvernement du Pays ; Government of the Country ;
  Médiation du Pays ; Médiateur du Pays ; Médiatrice du Pays ; Accueil du Pays ; Assemblée du Pays ; Relais du Pays`);
// Les autres institutions, et toutes dans les autres langues de l'interface.
const INSTITUTIONS = table(`Conseil technique ; Technical Council ; Institution économique ; Economic Institution ; Archives ; Architecte ; Architect ; Ingénieur ; Ingénieure ;
  Engineer ; Sécurité ; Security ; Économiste ; Economist ; Urbaniste ; Urban Planner ; Diplomate ; Diplomat ; Archiviste ; Archivist ;
  Asamblea ; Consejo Técnico ; Institución Económica ; Mediación ; Archivos ; Gobernador ; Gobernadora ; Administración ; Oficina de Acogida ; Consejo de Guardianes ; Arquitecto ;
  Ingeniero ; Seguridad ; Economista ; Tesorero ; Tesorera ; Urbanista ; Diplomático ; Archivista ; Tesorería ; Tesoro ;
  Assembleia ; Conselho Técnico ; Instituição Econômica ; Mediação ; Arquivos ; Governador ; Governadora ; Administração ; Escritório de Acolhimento ; Conselho de Guardiões ; Arquiteto ;
  Engenheiro ; Segurança ; Tesoureiro ; Tesoureira ; Diplomata ; Arquivista ; Tesouro ;
  Versammlung ; Technischer Rat ; Wirtschaftsinstitution ; Schlichtung ; Archiv ; Gouverneur*in ; Verwaltung ; Empfangsamt ; Hüterrat ; Architekt ; Architekt*in ; Ingenieur*in ;
  Sicherheit ; Ökonom ; Ökonom*in ; Schatzmeister ; Schatzmeister*in ; Stadtplaner ; Stadtplaner*in ; Diplomat*in ; Archivar ; Archivar*in ; Gemeinschaftskasse ; Schatzkammer ;
  Assemblea ; Consiglio Tecnico ; Istituzione Economica ; Mediazione ; Archivi ; Governatore ; Governatrice ; Amministrazione ; Ufficio Accoglienza ; Consiglio dei Custodi ; Architetto ;
  Ingegnere ; Sicurezza ; Tesoriere ; Diplomatico ;
  Собрание ; Технический совет ; Экономический институт ; Медиация ; Архивы ; Правитель ; Губернатор ; Администрация ; Приёмное бюро ; Совет хранителей ; Архитектор ; Инженер ;
  Безопасность ; Экономист ; Казначей ; Градостроитель ; Дипломат ; Архивист ; Казна ;
  الجمعية ; المجلس التقني ; المؤسسة الاقتصادية ; الوساطة ; الأرشيف ; الحاكم ; الإدارة ; مكتب الاستقبال ; مجلس الحراس ; المعماري ; المهندس ; الأمن ; الاقتصادي ; أمين الخزينة ;
  مخطط المدن ; الدبلوماسي ; أمين الأرشيف ; الخزينة ; الخزينة المشتركة ;
  सभा ; तकनीकी परिषद ; आर्थिक संस्था ; मध्यस्थता ; अभिलेखागार ; गवर्नर ; प्रशासन ; स्वागत कार्यालय ; संरक्षक परिषद ; वास्तुकार ; इंजीनियर ; सुरक्षा ; अर्थशास्त्री ; कोषाध्यक्ष ;
  नगर योजनाकार ; राजनयिक ; अभिलेखपाल ; कोष ;
  大会 ; 技术委员会 ; 经济机构 ; 调解处 ; 档案库 ; 总督 ; 行政处 ; 迎新处 ; 守护者委员会 ; 架构师 ; 工程师 ; 安全员 ; 经济学家 ; 司库 ; 城市规划师 ; 外交官 ; 档案员 ; 金库 ; 公共金库 ; 国库 ;
  総会 ; 技術評議会 ; 経済機関 ; 調停 ; 公文書館 ; 統治者 ; 運営部 ; 受け入れ事務所 ; 守護者評議会 ; 設計者 ; エンジニア ; セキュリティ ; 経済担当 ; 会計役 ; 都市計画担当 ; 外交担当 ; 記録役 ; 共通金庫 ; 国庫 ;
  Majelis ; Dewan Teknis ; Lembaga Ekonomi ; Mediasi ; Arsip ; Gubernur ; Administrasi ; Kantor Penyambutan ; Dewan Wali ; Arsitek ; Insinyur ; Keamanan ; Ekonom ; Bendahara ;
  Perencana Kota ; Arsiparis ; Kas Bersama ;
  Trésorerie générale ; Trésorerie nationale ; Trésorerie commune ; Banque nationale ; National Bank ; Banque d’État ; State Bank ; State Treasury ; National Treasury ; Institution du Pays ;
  Tesoro del País ; Tesorería General ; Tesorería Nacional ; Banco Central ; Banco Nacional ; Banco del País ; Guardianes del País ; Gobierno ; Gobierno del País ;
  Tesouro do País ; Tesouro Nacional ; Tesouraria ; Banco do País ; Guardiões do País ; Governo ; Governo do País ;
  Staatskasse ; Staatsschatz ; Schatzamt ; Wächterrat ; Rat der Wächter ; Wächter des Landes ; Zentralbank ; Nationalbank ; Landesbank ; Regierung ; Landeskasse ; Schatzkammer des Landes ;
  Tesoro del Paese ; Tesoreria ; Tesoreria Generale ; Banca Centrale ; Banca Nazionale ; Banca del Paese ; Custodi del Paese ; Consiglio di Guardia ; Governo del Paese ;
  Казна страны ; Казначейство ; Центральный банк ; Национальный банк ; Банк страны ; Правительство ; Хранители страны ; Совет стражей ;
  خزينة البلد ; خزينة الدولة ; البنك المركزي ; بنك البلد ; الحكومة ; حراس البلد ; مجلس الحراسة ;
  राजकोष ; देश का कोष ; केंद्रीय बैंक ; राष्ट्रीय बैंक ; सरकार ; देश के संरक्षक ;
  国家金库 ; 国家银行 ; 中央银行 ; 守护委员会 ; 守护者议会 ; 政府 ; 财政部 ; 中央銀行 ; 国立銀行 ; 国家の金庫 ; 守護評議会 ; 政府銀行 ; 財務省 ;
  Kas Negara ; Perbendaharaan Negara ; Bank Sentral ; Bank Nasional ; Pemerintah ; Dewan Penjaga ; Penjaga Negara ;
  Devlet Hazinesi ; Hazine ; Merkez Bankası ; 국고 ; 중앙은행 ; 정부`);
// Pour une entreprise, un lieu ou une institution : n'importe où dans le nom (« trésors » et « trésorerie » restent des mots ordinaires).
const PARTOUT = [['Trésor', `(?<!${squelette('ileau')}|${squelette('chasseau')}|${squelette('carteau')}|${squelette('coffreau')})${squelette('tresor')}(?!s|erie)`], ['Treasury', squelette('treasury')], ['Conseil de garde', `${squelette('conseilde')}garde(?!${squelette('denfant')})`], ['Guardian Council', squelette('guardiancouncil')],
  ['Banque centrale', squelette('banquecentrale')], ['Central Bank', squelette('centralbank')]].map(([nom, motif]) => [nom, new RegExp(motif, 'u')]);

// Ce que le nom imite (« Trésor », « Lybertia »…), ou null. genre : 'pseudonyme', 'passeport', 'citoyen', 'entreprise', 'lieu', 'institution'.
export function nomTrompeur(nom, genre) {
  const colle = mots(nom).join(''), entier = sansArticles(nom), commun = !['pseudonyme', 'passeport', 'citoyen'].includes(genre);
  for (const r of commun ? [...RACINES, ...RACINES_AILLEURS] : RACINES) if (colle.includes(squelette(r))) return r;
  if (commun) { const m = mots(nom).find((x) => MOTS_AILLEURS.some((r) => squelette(r) === x)); if (m) return 'resmi'; if (FORMULE.test(colle)) return '公式'; }
  if (genre === 'pseudonyme' || genre === 'passeport') return null;
  if (CHARGES.has(entier)) return CHARGES.get(entier);
  if (!commun) return null;
  return INSTITUTIONS.get(entier) ?? PARTOUT.find(([, motif]) => motif.test(colle))?.[0] ?? null;
}
// Le refus, le même partout. Les caractères hors du répertoire figé (Unicode 17.0) sont refusés d'abord : le jugement ne dépend jamais de la
// version d'Unicode de la machine qui rejoue le journal.
export function exigerNomSincere(nom, quoi, genre) {
  const refus = (m, statut) => Object.assign(new Error(m), { statut });
  const h = horsDuRepertoire(nom);
  if (h) throw refus(`${quoi} : le caractère ${h} n’est pas dans le répertoire que suit le Pays (Unicode ${UNICODE_FIGE}, hors usage privé). Choisissez-en un autre.`, 400);
  const imite = nomTrompeur(nom, genre);
  if (imite) throw refus(`« ${nom} » se lit comme « ${imite} », un nom gardé pour le Pays et ses institutions : choisissez-en un autre.`, 409);
  return nom;
}
