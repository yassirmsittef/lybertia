// La carte du Pays (§ D2 et § T1 de SPECIFICATION-V2.md) : où l'on peut marcher, en entiers, partout pareil.
//   · Module PUR : aucun import, aucun Math.random, aucun Math.sin ni Math.cos. Il sert au Relais, au kit et au Monde 3D
//     (servi tel quel au navigateur), et doit donner exactement les mêmes réponses sur toutes les machines.
//   · Unités : positions de marche en DÉCIMÈTRES (dm) ; l'eau se calcule en CENTIMÈTRES (cm), dans des tables entières.
//   · Le fleuve : la formule du Monde (monde.js, distanceEau) est remplacée ici par deux tables entières, FLEUVE_A_CM
//     (le cours principal, z en fonction de x) et FLEUVE_B_CM (le bras, x en fonction de z), échantillonnées tous les 8 m
//     et interpolées en entiers. Elles sont écrites UNE fois par outils/terrains.mjs (le seul à avoir le droit d'utiliser
//     Math.cos), rangées par version de carte : une nouvelle géographie sera une nouvelle version, jamais une retouche.
//   · Le territoire praticable = le Centre (disque de 178 m de rayon) ∪ les quartiers ouverts (parcelles t et q, et leurs rues),
//     jamais l'eau, jamais une parcelle e, jamais l'intérieur d'un bâtiment, avec une marge de 1,5 m.
//   · La grille de marche : des cases de 2 m centrées sur les multiples de 20 dm ; la case (0, 0) est au pied de la flèche.

export const VERSION_CARTE = 1;          // version de la géographie (tables du fleuve, emplacements du Centre)
export const CASE_DM = 20;               // grille de l'A* : 2 m
export const MARGE_DM = 15;              // un marcheur garde 1,5 m entre lui et l'eau ou un mur
export const PAS_ECHANTILLON_DM = 5;     // un segment est vérifié tous les 0,5 m
export const RAYON_CENTRE_DM = 1780;     // le Centre praticable : disque de 178 m de rayon
export const PARCELLE_DM = 240;          // parcelle de 24 m
export const AVENUE_DM = 960;            // une avenue tous les 96 m
export const QUARTIER_PARCELLES = 8;     // quartier de 8 × 8 parcelles
export const QUARTIER_DM = PARCELLE_DM * QUARTIER_PARCELLES;   // 192 m
export const CENTRE_DM = QUARTIER_DM;    // le Centre occupe le carré ±192 m (les quartiers −1 et 0 sur chaque axe)
export const Q_MAX = 24;                 // bornes : |qx| ≤ 24 et |qz| ≤ 24
export const QUARTIERS_MAX = 256;
export const BORNE_DM = (Q_MAX + 1) * QUARTIER_DM;   // aucune coordonnée au-delà de ±4,8 km
export const QUAI_CM = 600;              // une parcelle à moins de 6 m de l'eau est un quai
export const FLEUVE_DEBUT_CM = -480000;  // première abscisse des tables (−4,8 km)
export const FLEUVE_PAS_CM = 800;        // un échantillon tous les 8 m
export const FLEUVE_A_DEMI_CM = 3600;    // demi-largeur du cours principal (36 m, comme dans le Monde)
export const FLEUVE_B_DEMI_CM = 2200;    // demi-largeur du bras (22 m)

const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });

// ——— DÉBUT DES TABLES (écrites par outils/terrains.mjs : ne pas modifier à la main) ———
// Le cours principal : z du milieu de l'eau (cm), pour x = FLEUVE_DEBUT_CM + k × FLEUVE_PAS_CM.
export const FLEUVE_A_CM = Object.freeze({
  1: Object.freeze([
    30029, 29866, 29669, 29438, 29174, 28879, 28555, 28205, 27832, 27438, 27029, 26607, 26178, 25746, 25315, 24889, 24474, 24073, 23691, 23330,
    22996, 22690, 22415, 22173, 21966, 21794, 21658, 21558, 21494, 21463, 21464, 21494, 21552, 21635, 21738, 21859, 21993, 22137, 22287, 22439,
    22590, 22736, 22874, 23000, 23113, 23211, 23291, 23352, 23394, 23417, 23421, 23406, 23375, 23330, 23271, 23203, 23128, 23049, 22970, 22894,
    22826, 22768, 22725, 22699, 22695, 22714, 22760, 22835, 22940, 23077, 23246, 23448, 23682, 23947, 24242, 24564, 24912, 25283, 25672, 26077,
    26493, 26916, 27342, 27766, 28184, 28591, 28983, 29356, 29707, 30031, 30325, 30588, 30816, 31009, 31164, 31283, 31364, 31409, 31418, 31394,
    31338, 31253, 31142, 31008, 30855, 30686, 30507, 30319, 30128, 29936, 29749, 29569, 29399, 29241, 29100, 28975, 28869, 28783, 28716, 28669,
    28642, 28632, 28639, 28659, 28692, 28734, 28781, 28831, 28880, 28924, 28960, 28985, 28994, 28984, 28953, 28898, 28817, 28708, 28569, 28399,
    28199, 27969, 27709, 27420, 27105, 26765, 26405, 26026, 25632, 25228, 24818, 24405, 23994, 23590, 23197, 22820, 22462, 22127, 21819, 21542,
    21297, 21086, 20913, 20777, 20680, 20621, 20599, 20615, 20666, 20749, 20864, 21006, 21172, 21359, 21562, 21779, 22004, 22235, 22466, 22695,
    22917, 23130, 23330, 23514, 23682, 23831, 23959, 24067, 24154, 24221, 24268, 24297, 24311, 24310, 24298, 24278, 24253, 24226, 24201, 24182,
    24171, 24174, 24192, 24229, 24287, 24369, 24477, 24612, 24776, 24968, 25189, 25438, 25714, 26015, 26339, 26684, 27046, 27422, 27808, 28200,
    28593, 28985, 29369, 29742, 30099, 30437, 30751, 31037, 31294, 31517, 31705, 31856, 31968, 32041, 32075, 32070, 32027, 31949, 31836, 31691,
    31517, 31318, 31097, 30859, 30606, 30343, 30074, 29804, 29535, 29273, 29020, 28779, 28554, 28346, 28158, 27990, 27845, 27721, 27619, 27538,
    27477, 27434, 27407, 27394, 27392, 27397, 27407, 27417, 27425, 27427, 27419, 27398, 27361, 27305, 27228, 27128, 27003, 26851, 26673, 26468,
    26236, 25979, 25698, 25395, 25073, 24734, 24382, 24020, 23652, 23283, 22916, 22557, 22209, 21877, 21564, 21275, 21013, 20782, 20584, 20422,
    20297, 20211, 20164, 20157, 20189, 20260, 20368, 20511, 20687, 20892, 21123, 21377, 21650, 21938, 22236, 22541, 22848, 23154, 23454, 23744,
    24022, 24285, 24529, 24753, 24955, 25135, 25291, 25424, 25534, 25622, 25689, 25738, 25771, 25791, 25800, 25802, 25800, 25798, 25799, 25807,
    25825, 25856, 25903, 25969, 26055, 26165, 26298, 26456, 26640, 26848, 27080, 27335, 27611, 27905, 28216, 28539, 28872, 29210, 29550, 29887,
    30217, 30535, 30839, 31123, 31383, 31617, 31820, 31990, 32125, 32222, 32281, 32300, 32279, 32218, 32119, 31982, 31810, 31605, 31370, 31107,
    30822, 30517, 30197, 29865, 29527, 29187, 28847, 28514, 28190, 27879, 27583, 27307, 27052, 26819, 26611, 26427, 26269, 26136, 26026, 25940,
    25874, 25827, 25796, 25778, 25770, 25769, 25772, 25774, 25772, 25763, 25743, 25711, 25662, 25595, 25507, 25397, 25265, 25109, 24930, 24728,
    24505, 24261, 23999, 23722, 23433, 23134, 22829, 22523, 22220, 21923, 21637, 21365, 21113, 20883, 20680, 20507, 20366, 20260, 20191, 20160,
    20169, 20218, 20306, 20433, 20597, 20797, 21030, 21294, 21584, 21898, 22232, 22581, 22942, 23309, 23679, 24048, 24411, 24763, 25103, 25426,
    25729, 26010, 26267, 26499, 26704, 26882, 27033, 27158, 27258, 27335, 27390, 27427, 27447, 27455, 27453, 27445, 27434, 27424, 27418, 27420,
    27432, 27459, 27501, 27562, 27642, 27743, 27867, 28012, 28179, 28366, 28573, 28798, 29037, 29289, 29550, 29818, 30087, 30354, 30615, 30867,
    31104, 31323, 31520, 31692, 31835, 31946, 32023, 32064, 32066, 32031, 31956, 31841, 31689, 31499, 31274, 31016, 30728, 30412, 30073, 29715,
    29341, 28956, 28563, 28169, 27776, 27390, 27013, 26651, 26306, 25982, 25681, 25405, 25157, 24936, 24744, 24581, 24446, 24339, 24257, 24200,
    24164, 24146, 24145, 24156, 24176, 24201, 24229, 24254, 24275, 24288, 24289, 24277, 24248, 24202, 24136, 24050, 23942, 23815, 23667, 23500,
    23317, 23118, 22906, 22685, 22458, 22228, 21999, 21775, 21560, 21358, 21172, 21008, 20868, 20755, 20674, 20625, 20611, 20634, 20695, 20794,
    20932, 21107, 21319, 21566, 21845, 22154, 22490, 22849, 23227, 23621, 24026, 24437, 24851, 25262, 25666, 26060, 26439, 26800, 27139, 27454,
    27742, 28001, 28231, 28431, 28599, 28738, 28846, 28927, 28981, 29011, 29019, 29009, 28984, 28947, 28902, 28852, 28801, 28753, 28710, 28677,
    28655, 28647, 28656, 28683, 28729, 28794, 28880, 28985, 29108, 29249, 29405, 29574, 29753, 29939, 30129, 30319, 30505, 30684, 30851, 31002,
    31134, 31244, 31327, 31381, 31404, 31393, 31346, 31263, 31143, 30986, 30791, 30562, 30298, 30002, 29677, 29325, 28951, 28558, 28150, 27732,
    27307, 26881, 26458, 26042, 25637, 25248, 24878, 24530, 24208, 23914, 23650, 23417, 23216, 23048, 22912, 22808, 22734, 22690, 22671, 22677,
    22704, 22748, 22807, 22876, 22953, 23033, 23113, 23189, 23259, 23318, 23365, 23397, 23412, 23410, 23388, 23347, 23286, 23207, 23111, 22999,
    22874, 22737, 22593, 22443, 22292, 22144, 22001, 21868, 21749, 21647, 21567, 21510, 21481, 21481, 21514, 21580, 21682, 21819, 21992, 22201,
    22444, 22720, 23027, 23363, 23724, 24107, 24508, 24924, 25350, 25781, 26214, 26643, 27064, 27473, 27866, 28239, 28589, 28912, 29206, 29469,
    29699, 29895, 30057, 30184, 30278, 30339, 30370, 30371, 30347, 30299, 30231, 30146, 30048, 29941, 29828, 29713, 29600, 29492, 29393, 29304,
    29229, 29170, 29128, 29105, 29101, 29115, 29149, 29200, 29268, 29350, 29445, 29548, 29659, 29772, 29885, 29993, 30094, 30183, 30257, 30312,
    30345, 30353, 30332, 30282, 30200, 30085, 29935, 29752, 29534, 29283, 29000, 28688, 28348, 27983, 27597, 27193, 26776, 26350, 25918, 25486,
    25058, 24638, 24231, 23840, 23471, 23126, 22808, 22520, 22265, 22044, 21858, 21708, 21594, 21515, 21471, 21459, 21479, 21526, 21599, 21695,
    21809, 21938, 22079, 22227, 22379, 22530, 22679, 22820, 22951, 23070, 23174, 23261, 23330, 23380, 23410, 23421, 23414, 23390, 23350, 23296,
    23231, 23158, 23081, 23001, 22924, 22852, 22790, 22740, 22707, 22694, 22704, 22739, 22802, 22895, 23019, 23175, 23364, 23585, 23838, 24121,
    24433, 24771, 25133, 25515, 25914, 26326, 26747, 27172, 27598, 28019, 28431, 28829, 29210, 29570, 29905, 30211, 30487, 30729, 30936, 31107,
    31240, 31336, 31396, 31419, 31408, 31364, 31290, 31189, 31064, 30918, 30755, 30579, 30394, 30204, 30012, 29823, 29639, 29465, 29302, 29154,
    29022, 28909, 28815, 28740, 28686, 28650, 28634, 28634, 28650, 28678, 28716, 28762, 28811, 28861, 28908, 28947, 28977, 28992, 28990, 28968,
    28923, 28853, 28755, 28628, 28470, 28283, 28064, 27816, 27538, 27233, 26903, 26551, 26179, 25791, 25390, 24982, 24569, 24157, 23750, 23352,
    22968, 22602, 22257, 21938, 21648, 21390, 21166, 20978, 20827, 20714, 20640, 20603, 20604, 20641, 20712, 20815, 20946, 21103, 21282, 21479,
    21691, 21914, 22143, 22374, 22604, 22830, 23046, 23252, 23443, 23617, 23774, 23910, 24027, 24122, 24197, 24252, 24288, 24307, 24312, 24304,
    24286, 24263, 24236, 24210, 24188, 24174, 24171, 24182, 24211, 24261, 24333, 24431, 24555, 24707, 24888, 25097, 25335, 25601, 25892, 26207,
    26544, 26900, 27271, 27653, 28043, 28437, 28830, 29217, 29595, 29959, 30305, 30629, 30927, 31196, 31432, 31635, 31800, 31928, 32017, 32066,
    32077, 32049, 31984, 31884, 31752, 31590, 31400, 31188, 30956, 30708, 30448, 30182, 29911, 29642, 29377, 29119, 28873, 28642, 28427, 28230,
    28055, 27900, 27767, 27657, 27568, 27499, 27449, 27416, 27398, 27392, 27394, 27403, 27413, 27423, 27427, 27423, 27408, 27378, 27330, 27262,
    27171, 27056, 26915, 26747, 26553, 26332, 26085, 25813, 25518, 25203, 24871, 24523, 24165, 23799, 23430, 23062, 22699, 22346, 22007, 21686,
    21387, 21114, 20870, 20659, 20482, 20342, 20240, 20178, 20155, 20172, 20228, 20321, 20450, 20613, 20807, 21028, 21273, 21539, 21822, 22116,
    22419, 22726, 23033, 23335, 23630, 23913, 24182, 24434, 24666, 24878, 25066, 25232, 25374, 25493, 25589, 25665, 25721, 25760, 25784, 25797,
    25802, 25801, 25798, 25798, 25803, 25816, 25842, 25882, 25940, 26018, 26119, 26242, 26390, 26564, 26762, 26985, 27231, 27499, 27786, 28091,
    28409, 28739, 29075, 29414, 29753, 30086, 30410, 30720, 31012, 31283, 31527, 31743, 31927, 32076, 32188, 32262, 32297, 32292, 32247, 32163,
    32041, 31883, 31690, 31467, 31215, 30938, 30641, 30326, 29998, 29662, 29322, 28982, 28646, 28317, 28001, 27699, 27415, 27151, 26909, 26691,
    26497, 26329, 26186, 26067, 25972, 25898, 25843, 25806, 25784, 25772, 25769, 25770, 25773, 25773, 25767, 25753, 25726, 25683, 25624, 25544,
    25444,
  ]),
});
// Le bras : x du milieu de l'eau (cm), pour z = FLEUVE_DEBUT_CM + k × FLEUVE_PAS_CM (il n'existe qu'au nord du cours).
export const FLEUVE_B_CM = Object.freeze({
  1: Object.freeze([
    -33639, -33437, -33233, -33028, -32824, -32620, -32417, -32217, -32020, -31828, -31640, -31457, -31281, -31112, -30950, -30798, -30654, -30519, -30395, -30281,
    -30179, -30088, -30009, -29943, -29888, -29847, -29819, -29803, -29801, -29811, -29835, -29872, -29921, -29984, -30058, -30145, -30243, -30352, -30473, -30603,
    -30744, -30894, -31052, -31218, -31392, -31572, -31758, -31950, -32145, -32344, -32546, -32749, -32954, -33158, -33362, -33565, -33765, -33963, -34156, -34344,
    -34527, -34704, -34874, -35036, -35189, -35334, -35469, -35595, -35709, -35812, -35904, -35984, -36052, -36107, -36150, -36179, -36196, -36200, -36190, -36167,
    -36132, -36083, -36022, -35949, -35863, -35766, -35658, -35538, -35408, -35269, -35120, -34962, -34796, -34623, -34444, -34258, -34067, -33872, -33674, -33472,
    -33269, -33064, -32859, -32655, -32453, -32252, -32055, -31861, -31672, -31489, -31311, -31141, -30978, -30824, -30678, -30542, -30416, -30301, -30196, -30103,
    -30022, -29953, -29897, -29853, -29823, -29805, -29800, -29809, -29830, -29865, -29912, -29972, -30044, -30129, -30225, -30332, -30451, -30580, -30719, -30867,
    -31024, -31189, -31361, -31540, -31725, -31916, -32111, -32309, -32510, -32713, -32918, -33123, -33327, -33530, -33731, -33928, -34122, -34312, -34496, -34674,
    -34845, -35008, -35163, -35310, -35447, -35573, -35690, -35795, -35889, -35971, -36041, -36099, -36143, -36175, -36194, -36200, -36193, -36172, -36139, -36093,
    -36034, -35963, -35879, -35784, -35677, -35560, -35432, -35294, -35146, -34990, -34826, -34654, -34476, -34291, -34101, -33907, -33709, -33507, -33304, -33100,
    -32895, -32691, -32488, -32287, -32089, -31894, -31705, -31520, -31342, -31170, -31006, -30850, -30703, -30565, -30437, -30320, -30214, -30119, -30036, -29965,
    -29906, -29860, -29827, -29807, -29800, -29806, -29825, -29858, -29903, -29960, -30031, -30113, -30207, -30313, -30429, -30557, -30694, -30840, -30996, -31159,
    -31331, -31509, -31693, -31882, -32076, -32274, -32475, -32678, -32882, -33087, -33291, -33494, -33696, -33894, -34089, -34279, -34464, -34643, -34815, -34980,
    -35137, -35285, -35423, -35552, -35670, -35778, -35874, -35958, -36030, -36089, -36136, -36171, -36192, -36200, -36195, -36177, -36146, -36102, -36045, -35976,
    -35895, -35802, -35697, -35581, -35455, -35319, -35173, -35018, -34855, -34685, -34507, -34324, -34135, -33941, -33743, -33543, -33340, -33136, -32931, -32727,
    -32523, -32322, -32123, -31928, -31738, -31552, -31372, -31200, -31034, -30877, -30728, -30588, -30459, -30340, -30231, -30134, -30049, -29976, -29915, -29867,
    -29832, -29810, -29800, -29804, -29821, -29851, -29894, -29949, -30017, -30098, -30190, -30293, -30408, -30534, -30669, -30814, -30968, -31130, -31300, -31477,
    -31660, -31849, -32042, -32239, -32440, -32642, -32846, -33051, -33256, -33459, -33661, -33860, -34055, -34246, -34432, -34612, -34786, -34952, -35110, -35259,
    -35400, -35530, -35650, -35760, -35858, -35944, -36018, -36080, -36129, -36166, -36189, -36199, -36197, -36181, -36152, -36110, -36056, -35989, -35910, -35819,
    -35716, -35602, -35478, -35343, -35199, -35046, -34884, -34715, -34539, -34356, -34168, -33975, -33778, -33578, -33376, -33172, -32967, -32762, -32559, -32357,
    -32158, -31962, -31770, -31584, -31403, -31229, -31062, -30904, -30753, -30612, -30481, -30360, -30249, -30151, -30063, -29988, -29925, -29875, -29837, -29813,
    -29801, -29803, -29817, -29845, -29885, -29939, -30005, -30083, -30173, -30275, -30387, -30511, -30645, -30788, -30940, -31101, -31270, -31446, -31628, -31815,
    -32008, -32205, -32404, -32607, -32811, -33015, -33220, -33424, -33626, -33825, -34021, -34213, -34400, -34581, -34756, -34923, -35083, -35234, -35376, -35508,
    -35630, -35741, -35841, -35930, -36006, -36070, -36121, -36160, -36186, -36199, -36198, -36185, -36158, -36119, -36066, -36002, -35925, -35835, -35735, -35623,
    -35500, -35367, -35225, -35073, -34913, -34745, -34570, -34388, -34201, -34009, -33813, -33613, -33411, -33207, -33003, -32798, -32594, -32392, -32192, -31996,
    -31804, -31616, -31435, -31259, -31091, -30931, -30779, -30636, -30503, -30380, -30268, -30167, -30078, -30000, -29935, -29883, -29843, -29816, -29802, -29801,
    -29814, -29839, -29877, -29929, -29992, -30068, -30156, -30256, -30367, -30489, -30621, -30762, -30913, -31073, -31240, -31414, -31595, -31782, -31974, -32170,
    -32369, -32571, -32775, -32979, -33184, -33388, -33590, -33790, -33987, -34180, -34368, -34550, -34726, -34895, -35056, -35208, -35352, -35486, -35610, -35723,
    -35825, -35915, -35994, -36060, -36113, -36154, -36182, -36197, -36199, -36188, -36164, -36126, -36076, -36014, -35939, -35852, -35753, -35643, -35522, -35391,
    -35250, -35100, -34942, -34775, -34601, -34421, -34234, -34043, -33847, -33648, -33447, -33243, -33038, -32834, -32630, -32427, -32227, -32030, -31837, -31649,
    -31466, -31289, -31120, -30958, -30805, -30660, -30525, -30401, -30287, -30184, -30092, -30013, -29946, -29891, -29849, -29820, -29804, -29800, -29811, -29834,
    -29870, -29919, -29980, -30054, -30140, -30238, -30347, -30467, -30597, -30737, -30886, -31044, -31210, -31383, -31563, -31749, -31940, -32135, -32334, -32536,
    -32739, -32944, -33148, -33353, -33555, -33756, -33953, -34146, -34335, -34518, -34695, -34866, -35028, -35182, -35327, -35463, -35589, -35704, -35808, -35900,
    -35981, -36049, -36105, -36148, -36178, -36196, -36200, -36191, -36169, -36134, -36086, -36026, -35953, -35868, -35771, -35663, -35544, -35415, -35276, -35127,
    -34970, -34805, -34632, -34453, -34267, -34077, -33882, -33683, -33482, -33279, -33074, -32869, -32665, -32462, -32262, -32064, -31870, -31681, -31497, -31320,
    -31149, -30986, -30831, -30685, -30548, -30422, -30306, -30201, -30108, -30026, -29956, -29899, -29855, -29824, -29805, -29800, -29808, -29829, -29863, -29909,
    -29969, -30040, -30124, -30220, -30327, -30445, -30573, -30712, -30859, -31016, -31181, -31353, -31531, -31716, -31906, -32101, -32299, -32500, -32704, -32908,
    -33113, -33317, -33520, -33721, -33919, -34113, -34303, -34487, -34665, -34836, -35000, -35156, -35303, -35440, -35568, -35684, -35790, -35885, -35967, -36038,
    -36096, -36141, -36174, -36194, -36200, -36193, -36174, -36141, -36095, -36037, -35966, -35884, -35789, -35683, -35566, -35438, -35301, -35154, -34998, -34834,
    -34663, -34484, -34300, -34110, -33916, -33718, -33517, -33314, -33110, -32905, -32701, -32498, -32297, -32098, -31904, -31714, -31529, -31350, -31178, -31014,
    -30857, -30710, -30572, -30443, -30325, -30218, -30123, -30039, -29968, -29909, -29862, -29828, -29808, -29800, -29806, -29824, -29856, -29900, -29957, -30027,
    -30109, -30202, -30307, -30423, -30550, -30687, -30833, -30988, -31151, -31322, -31500, -31684, -31873, -32067, -32264, -32465, -32668, -32872, -33077, -33281,
    -33485, -33686, -33884, -34079, -34270, -34455, -34634, -34807, -34972, -35129, -35278, -35417, -35546, -35665, -35773, -35869, -35954, -36027, -36087, -36134,
    -36169, -36191, -36200, -36195, -36178, -36148, -36104, -36048, -35980, -35899, -35806, -35702, -35587, -35461, -35326, -35180, -35026, -34863, -34693, -34516,
    -34333, -34144, -33950, -33753, -33553, -33350, -33146, -32941, -32736, -32533, -32332, -32133, -31938, -31747, -31561, -31381, -31208, -31042, -30884, -30735,
    -30595, -30465, -30345, -30236, -30139, -30053, -29979, -29918, -29869, -29833, -29810, -29800, -29804, -29820, -29849, -29891, -29946, -30014, -30094, -30185,
    -30288, -30402, -30527, -30662, -30807, -30960, -31122, -31292, -31468, -31651, -31839, -32033, -32230, -32430, -32632, -32836, -33041, -33246, -33449, -33651,
    -33850, -34046, -34237, -34423, -34603, -34777, -34944, -35102, -35252, -35393, -35524, -35645, -35755, -35853, -35940, -36015, -36077, -36127, -36164, -36188,
    -36199, -36197, -36182, -36154, -36113, -36059, -35993, -35914, -35823, -35721, -35608, -35484, -35350, -35206, -35054, -34892, -34723, -34547, -34365, -34177,
    -33985, -33788, -33588, -33385, -33181, -32977, -32772, -32568, -32367, -32167, -31971, -31780, -31593, -31412, -31238, -31070, -30911, -30760, -30619, -30487,
    -30365, -30255, -30155, -30067, -29991, -29928, -29877, -29839, -29813, -29801, -29802, -29816, -29843, -29883, -29936, -30001, -30079, -30168, -30269, -30382,
    -30505, -30638, -30781, -30933, -31093, -31262, -31437, -31619, -31806, -31998, -32195, -32395, -32597, -32801, -33005, -33210, -33414, -33616, -33815, -34012,
    -34204, -34391, -34572, -34747, -34915, -35075, -35227, -35369, -35502, -35624, -35736, -35837, -35926, -36003, -36067, -36119, -36159, -36185, -36198, -36198,
    -36186, -36160, -36121, -36069, -36005, -35929, -35840, -35740, -35629, -35506, -35374, -35232, -35081, -34921, -34753, -34579, -34397, -34210, -34019, -33822,
    -33623, -33421, -33217, -33013, -32808, -32604, -32402, -32202, -32005, -31813, -31625, -31443, -31268, -31099, -30938, -30786, -30643, -30509, -30386, -30273,
    -30172, -30082, -30004, -29938, -29885, -29844, -29817, -29802, -29801, -29813, -29838, -29875, -29926, -29989, -30064, -30152, -30251, -30361, -30482, -30614,
    -30755, -30906, -31065, -31232, -31406, -31586, -31773, -31965, -32160, -32359, -32561, -32765, -32970, -33174, -33378, -33581, -33781, -33978, -34171, -34359,
    -34541, -34717, -34887, -35048, -35201, -35345, -35480, -35604, -35717, -35820, -35911, -35990, -36057, -36111, -36153, -36181, -36197, -36199, -36189, -36165,
    -36129, -36079, -36017, -35943, -35856, -35758, -35649, -35529, -35398, -35258, -35108, -34950, -34783, -34610, -34430, -34244, -34052, -33857, -33658, -33456,
    -33253, -33048, -32844, -32640, -32437, -32237, -32039, -31846, -31658, -31475, -31298, -31128, -30966, -30812, -30667, -30532, -30407, -30292, -30189, -30097,
    -30016,
  ]),
});
export const ILE_CM = Object.freeze({ 1: Object.freeze({ x: 26000, z: 29846, rx: 5200, rz: 1400 }) });
// Les terrains du Centre (dm) : x, z au centre, a et b les côtés, la porte, et l'orientation de la porte (0 = nord, −z).
export const TERRAINS_CENTRE = Object.freeze({
  1: Object.freeze([
    Object.freeze({ terrain: 1, genre: 'tour', forme: 'rect', x: 77, z: -635, a: 120, b: 120, porte_x: 77, porte_z: -550, orientation: 180 }),
    Object.freeze({ terrain: 2, genre: 'tour', forme: 'rect', x: 269, z: -581, a: 120, b: 120, porte_x: 269, porte_z: -496, orientation: 180 }),
    Object.freeze({ terrain: 3, genre: 'tour', forme: 'rect', x: 435, z: -469, a: 120, b: 120, porte_x: 435, porte_z: -384, orientation: 180 }),
    Object.freeze({ terrain: 4, genre: 'tour', forme: 'rect', x: 559, z: -311, a: 120, b: 120, porte_x: 474, porte_z: -311, orientation: 270 }),
    Object.freeze({ terrain: 5, genre: 'tour', forme: 'rect', x: 628, z: -123, a: 120, b: 120, porte_x: 543, porte_z: -123, orientation: 270 }),
    Object.freeze({ terrain: 6, genre: 'tour', forme: 'rect', x: 635, z: 77, a: 120, b: 120, porte_x: 550, porte_z: 77, orientation: 270 }),
    Object.freeze({ terrain: 7, genre: 'tour', forme: 'rect', x: 581, z: 269, a: 120, b: 120, porte_x: 496, porte_z: 269, orientation: 270 }),
    Object.freeze({ terrain: 8, genre: 'tour', forme: 'rect', x: 469, z: 435, a: 120, b: 120, porte_x: 384, porte_z: 435, orientation: 270 }),
    Object.freeze({ terrain: 9, genre: 'tour', forme: 'rect', x: 311, z: 559, a: 120, b: 120, porte_x: 311, porte_z: 474, orientation: 0 }),
    Object.freeze({ terrain: 10, genre: 'tour', forme: 'rect', x: 123, z: 628, a: 120, b: 120, porte_x: 123, porte_z: 543, orientation: 0 }),
    Object.freeze({ terrain: 11, genre: 'tour', forme: 'rect', x: -77, z: 635, a: 120, b: 120, porte_x: -77, porte_z: 550, orientation: 0 }),
    Object.freeze({ terrain: 12, genre: 'tour', forme: 'rect', x: -269, z: 581, a: 120, b: 120, porte_x: -269, porte_z: 496, orientation: 0 }),
    Object.freeze({ terrain: 13, genre: 'tour', forme: 'rect', x: -435, z: 469, a: 120, b: 120, porte_x: -435, porte_z: 384, orientation: 0 }),
    Object.freeze({ terrain: 14, genre: 'tour', forme: 'rect', x: -559, z: 311, a: 120, b: 120, porte_x: -474, porte_z: 311, orientation: 90 }),
    Object.freeze({ terrain: 15, genre: 'tour', forme: 'rect', x: -628, z: 123, a: 120, b: 120, porte_x: -543, porte_z: 123, orientation: 90 }),
    Object.freeze({ terrain: 16, genre: 'tour', forme: 'rect', x: -635, z: -77, a: 120, b: 120, porte_x: -550, porte_z: -77, orientation: 90 }),
    Object.freeze({ terrain: 17, genre: 'tour', forme: 'rect', x: -581, z: -269, a: 120, b: 120, porte_x: -496, porte_z: -269, orientation: 90 }),
    Object.freeze({ terrain: 18, genre: 'tour', forme: 'rect', x: -469, z: -435, a: 120, b: 120, porte_x: -384, porte_z: -435, orientation: 90 }),
    Object.freeze({ terrain: 19, genre: 'tour', forme: 'rect', x: -311, z: -559, a: 120, b: 120, porte_x: -311, porte_z: -474, orientation: 180 }),
    Object.freeze({ terrain: 20, genre: 'tour', forme: 'rect', x: -123, z: -628, a: 120, b: 120, porte_x: -123, porte_z: -543, orientation: 180 }),
    Object.freeze({ terrain: 21, genre: 'salle', forme: 'rect', x: -427, z: 1079, a: 260, b: 260, porte_x: -427, porte_z: 924, orientation: 0 }),
    Object.freeze({ terrain: 22, genre: 'salle', forme: 'rect', x: -770, z: 867, a: 260, b: 260, porte_x: -770, porte_z: 712, orientation: 0 }),
    Object.freeze({ terrain: 23, genre: 'salle', forme: 'rect', x: -1020, z: 552, a: 260, b: 260, porte_x: -865, porte_z: 552, orientation: 90 }),
    Object.freeze({ terrain: 24, genre: 'salle', forme: 'rect', x: -1148, z: 169, a: 260, b: 260, porte_x: -993, porte_z: 169, orientation: 90 }),
    Object.freeze({ terrain: 25, genre: 'salle', forme: 'rect', x: -1136, z: -233, a: 260, b: 260, porte_x: -981, porte_z: -233, orientation: 90 }),
    Object.freeze({ terrain: 26, genre: 'salle', forme: 'rect', x: -988, z: -608, a: 260, b: 260, porte_x: -833, porte_z: -608, orientation: 90 }),
    Object.freeze({ terrain: 27, genre: 'salle', forme: 'rect', x: -721, z: -909, a: 260, b: 260, porte_x: -721, porte_z: -754, orientation: 180 }),
    Object.freeze({ terrain: 28, genre: 'salle', forme: 'rect', x: -366, z: -1101, a: 260, b: 260, porte_x: -366, porte_z: -946, orientation: 180 }),
    Object.freeze({ terrain: 29, genre: 'salle', forme: 'rect', x: 32, z: -1160, a: 260, b: 260, porte_x: 32, porte_z: -1005, orientation: 180 }),
    Object.freeze({ terrain: 30, genre: 'salle', forme: 'rect', x: 427, z: -1079, a: 260, b: 260, porte_x: 427, porte_z: -924, orientation: 180 }),
    Object.freeze({ terrain: 31, genre: 'salle', forme: 'rect', x: 770, z: -867, a: 260, b: 260, porte_x: 770, porte_z: -712, orientation: 180 }),
    Object.freeze({ terrain: 32, genre: 'salle', forme: 'rect', x: 1020, z: -552, a: 260, b: 260, porte_x: 865, porte_z: -552, orientation: 270 }),
    Object.freeze({ terrain: 33, genre: 'salle', forme: 'rect', x: 1148, z: -169, a: 260, b: 260, porte_x: 993, porte_z: -169, orientation: 270 }),
    Object.freeze({ terrain: 34, genre: 'salle', forme: 'rect', x: 1136, z: 233, a: 260, b: 260, porte_x: 981, porte_z: 233, orientation: 270 }),
    Object.freeze({ terrain: 35, genre: 'salle', forme: 'rect', x: 988, z: 608, a: 260, b: 260, porte_x: 833, porte_z: 608, orientation: 270 }),
    Object.freeze({ terrain: 36, genre: 'salle', forme: 'rect', x: 721, z: 909, a: 260, b: 260, porte_x: 721, porte_z: 754, orientation: 0 }),
    Object.freeze({ terrain: 37, genre: 'salle', forme: 'rect', x: 366, z: 1101, a: 260, b: 260, porte_x: 366, porte_z: 946, orientation: 0 }),
    Object.freeze({ terrain: 38, genre: 'salle', forme: 'rect', x: -32, z: 1160, a: 260, b: 260, porte_x: -32, porte_z: 1005, orientation: 0 }),
    Object.freeze({ terrain: 39, genre: 'entreprise', forme: 'rect', x: 1520, z: 0, a: 150, b: 150, porte_x: 1420, porte_z: 0, orientation: 270 }),
    Object.freeze({ terrain: 40, genre: 'entreprise', forme: 'rect', x: -1520, z: 0, a: 150, b: 150, porte_x: -1420, porte_z: 0, orientation: 90 }),
    Object.freeze({ terrain: 41, genre: 'entreprise', forme: 'rect', x: 1498, z: -257, a: 150, b: 150, porte_x: 1398, porte_z: -257, orientation: 270 }),
    Object.freeze({ terrain: 42, genre: 'entreprise', forme: 'rect', x: -1498, z: 257, a: 150, b: 150, porte_x: -1398, porte_z: 257, orientation: 90 }),
    Object.freeze({ terrain: 43, genre: 'entreprise', forme: 'rect', x: 1498, z: 257, a: 150, b: 150, porte_x: 1398, porte_z: 257, orientation: 270 }),
    Object.freeze({ terrain: 44, genre: 'entreprise', forme: 'rect', x: -1498, z: -257, a: 150, b: 150, porte_x: -1398, porte_z: -257, orientation: 90 }),
    Object.freeze({ terrain: 45, genre: 'entreprise', forme: 'rect', x: 1433, z: -507, a: 150, b: 150, porte_x: 1333, porte_z: -507, orientation: 270 }),
    Object.freeze({ terrain: 46, genre: 'entreprise', forme: 'rect', x: -1433, z: 507, a: 150, b: 150, porte_x: -1333, porte_z: 507, orientation: 90 }),
    Object.freeze({ terrain: 47, genre: 'entreprise', forme: 'rect', x: 1433, z: 507, a: 150, b: 150, porte_x: 1333, porte_z: 507, orientation: 270 }),
    Object.freeze({ terrain: 48, genre: 'entreprise', forme: 'rect', x: -1433, z: -507, a: 150, b: 150, porte_x: -1333, porte_z: -507, orientation: 90 }),
    Object.freeze({ terrain: 49, genre: 'entreprise', forme: 'rect', x: 1327, z: -742, a: 150, b: 150, porte_x: 1227, porte_z: -742, orientation: 270 }),
    Object.freeze({ terrain: 50, genre: 'entreprise', forme: 'rect', x: -1327, z: 742, a: 150, b: 150, porte_x: -1227, porte_z: 742, orientation: 90 }),
    Object.freeze({ terrain: 51, genre: 'entreprise', forme: 'rect', x: 1327, z: 742, a: 150, b: 150, porte_x: 1227, porte_z: 742, orientation: 270 }),
    Object.freeze({ terrain: 52, genre: 'entreprise', forme: 'rect', x: -1327, z: -742, a: 150, b: 150, porte_x: -1227, porte_z: -742, orientation: 90 }),
    Object.freeze({ terrain: 53, genre: 'entreprise', forme: 'rect', x: 1182, z: -956, a: 150, b: 150, porte_x: 1082, porte_z: -956, orientation: 270 }),
    Object.freeze({ terrain: 54, genre: 'entreprise', forme: 'rect', x: -1182, z: 956, a: 150, b: 150, porte_x: -1082, porte_z: 956, orientation: 90 }),
    Object.freeze({ terrain: 55, genre: 'entreprise', forme: 'rect', x: 1182, z: 956, a: 150, b: 150, porte_x: 1082, porte_z: 956, orientation: 270 }),
    Object.freeze({ terrain: 56, genre: 'entreprise', forme: 'rect', x: -1182, z: -956, a: 150, b: 150, porte_x: -1082, porte_z: -956, orientation: 90 }),
    Object.freeze({ terrain: 57, genre: 'chantier', forme: 'rect', x: -903, z: -1321, a: 160, b: 160, porte_x: -903, porte_z: -1216, orientation: 180 }),
    Object.freeze({ terrain: 58, genre: 'chantier', forme: 'rect', x: -623, z: -1474, a: 160, b: 160, porte_x: -623, porte_z: -1369, orientation: 180 }),
    Object.freeze({ terrain: 59, genre: 'chantier', forme: 'rect', x: -318, z: -1568, a: 160, b: 160, porte_x: -318, porte_z: -1463, orientation: 180 }),
    Object.freeze({ terrain: 60, genre: 'chantier', forme: 'rect', x: 0, z: -1600, a: 160, b: 160, porte_x: 0, porte_z: -1495, orientation: 180 }),
    Object.freeze({ terrain: 61, genre: 'chantier', forme: 'rect', x: 318, z: -1568, a: 160, b: 160, porte_x: 318, porte_z: -1463, orientation: 180 }),
    Object.freeze({ terrain: 62, genre: 'chantier', forme: 'rect', x: 623, z: -1474, a: 160, b: 160, porte_x: 623, porte_z: -1369, orientation: 180 }),
    Object.freeze({ terrain: 63, genre: 'chantier', forme: 'rect', x: 903, z: -1321, a: 160, b: 160, porte_x: 903, porte_z: -1216, orientation: 180 }),
  ]),
});
// ——— FIN DES TABLES ———

// Les zones réservées du Centre : le pied de la flèche du Relais (le cube de 9 m du Monde, arrondi à 10 m).
export const ZONES_RESERVEES = Object.freeze({
  1: Object.freeze([Object.freeze({ genre: 'reserve', nom: 'le pied de la flèche du Relais', x0: -50, z0: -50, x1: 50, z1: 50 })]),
});

// ——— Arithmétique entière ———
// Racine carrée entière (plancher), exacte pour tout entier sûr : Math.sqrt donne une approche, corrigée ensuite.
export function isqrt(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw erreur('Racine d\'un nombre qui n\'est pas un entier positif.');
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r -= 1;
  while ((r + 1) * (r + 1) <= n) r += 1;
  return r;
}
const carre = (x) => x * x;   // S6 : pas d'opérateur « ** » dans les modules de règles (garde-fou tests/determinisme.test.js)
export const longueur = (a, b) => isqrt(carre(b[0] - a[0]) + carre(b[1] - a[1]));   // en dm, arrondie vers le bas
const entier = (v) => Number.isSafeInteger(v) && v >= -BORNE_DM && v <= BORNE_DM;
export const pointValide = (p) => Array.isArray(p) && p.length === 2 && entier(p[0]) && entier(p[1]);

function tables(version) {
  const A = FLEUVE_A_CM[version], B = FLEUVE_B_CM[version], ile = ILE_CM[version], terrains = TERRAINS_CENTRE[version], reserves = ZONES_RESERVEES[version];
  if (!A || !B || !ile || !terrains || !reserves) throw erreur(`Version de carte inconnue : ${version}.`);
  if (A.length < 2 || B.length < 2) throw erreur('Les tables du fleuve sont vides : lancez node outils/terrains.mjs --ecrire.', 500);
  return { A, B, ile, terrains, reserves };
}

// Interpolation entière dans une table du fleuve ; au-delà des bornes, la valeur du bord.
function interpoler(T, v) {
  const d = v - FLEUVE_DEBUT_CM, dernier = T.length - 1;
  if (d <= 0) return T[0];
  if (d >= dernier * FLEUVE_PAS_CM) return T[dernier];
  const i = Math.floor(d / FLEUVE_PAS_CM), f = d - i * FLEUVE_PAS_CM;
  return T[i] + Math.floor(((T[i + 1] - T[i]) * f) / FLEUVE_PAS_CM);
}
export const fleuveACm = (xCm, version = VERSION_CARTE) => interpoler(tables(version).A, xCm);
export const fleuveBCm = (zCm, version = VERSION_CARTE) => interpoler(tables(version).B, zCm);

// La distance à l'eau, en cm (< 0 : dans l'eau). Même dessin que distanceEau() du Monde : le cours principal, le bras
// au nord (z plus petit que le cours), et l'île (une ellipse de terre au milieu du cours).
export function distanceEauCm(xCm, zCm, version = VERSION_CARTE) {
  const { A, B, ile } = tables(version);
  const za = interpoler(A, xCm);
  let d = Math.abs(zCm - za) - FLEUVE_A_DEMI_CM;
  if (zCm < za) d = Math.min(d, Math.abs(xCm - interpoler(B, zCm)) - FLEUVE_B_DEMI_CM);
  const dx = xCm - ile.x, dz = zCm - ile.z;
  if (Math.abs(dx) < ile.rx && Math.abs(dz) < ile.rz) {
    const S = carre(dx * ile.rz) + carre(dz * ile.rx), R = ile.rx * ile.rz;
    if (S < R * R) d = Math.max(d, ile.rz - Math.floor(isqrt(S) / ile.rx));
  }
  return d;
}
export const dansLEau = (x, z, version = VERSION_CARTE) => distanceEauCm(x * 10, z * 10, version) < 0;   // x, z en dm

// ——— Quartiers et parcelles : la géométrie, et le masque d'un quartier (fixé à son ouverture) ———
export const quartierDe = (x, z) => [Math.floor(x / QUARTIER_DM), Math.floor(z / QUARTIER_DM)];
export const parcelleDe = (x, z) => [Math.floor(x / PARCELLE_DM), Math.floor(z / PARCELLE_DM)];
export const estCentre = (qx, qz) => (qx === -1 || qx === 0) && (qz === -1 || qz === 0);

// Le genre d'une parcelle, d'après les 5 points (4 coins et centre) : « e » si l'un est dans l'eau, « q » (quai) si l'un
// est à moins de 6 m de l'eau, sinon « t » (terre constructible).
export function genreParcelle(gx, gz, version = VERSION_CARTE) {
  const x0 = gx * PARCELLE_DM * 10, z0 = gz * PARCELLE_DM * 10, c = PARCELLE_DM * 10;
  let quai = false;
  for (const [x, z] of [[x0, z0], [x0 + c, z0], [x0, z0 + c], [x0 + c, z0 + c], [x0 + c / 2, z0 + c / 2]]) {
    const d = distanceEauCm(x, z, version);
    if (d < 0) return 'e';
    if (d < QUAI_CM) quai = true;
  }
  return quai ? 'q' : 't';
}
// Le masque : 64 lettres, rangée par rangée (pz de 0 à 7, puis px de 0 à 7 dans chaque rangée).
export function masqueQuartier(qx, qz, version = VERSION_CARTE) {
  let m = '';
  for (let pz = 0; pz < QUARTIER_PARCELLES; pz += 1) for (let px = 0; px < QUARTIER_PARCELLES; px += 1) m += genreParcelle(qx * QUARTIER_PARCELLES + px, qz * QUARTIER_PARCELLES + pz, version);
  return m;
}

// ——— La carte : le territoire ouvert, ses obstacles et ses caches ———
const cleQuartier = (qx, qz) => (qx + 64) * 128 + (qz + 64);
const cleSeau = (bx, bz) => (bx + 4096) * 8192 + (bz + 4096);
const cleCase = (i, j) => (i + 4096) * 8192 + (j + 4096);
const fnv = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i += 1) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0'); };
const DESIGNATIONS = { tour: ['la tour', 'une tour'], salle: ['la salle', 'une salle'], entreprise: ['l\'immeuble', 'un immeuble'], chantier: ['le chantier', 'un chantier'] };
const NOM_MAX = 80;

// Un terrain du Centre en rectangle (x, z au centre ; a, b les côtés en x et en z).
export const rectangleTerrain = (t) => ({ x0: t.x - t.a / 2, z0: t.z - t.b / 2, x1: t.x + t.a / 2, z1: t.z + t.b / 2 });

// creerCarte({ version, quartiers: [{ qx, qz, masque? }], batiments: [{ x0, z0, x1, z1, genre?, nom? }], occupants: { terrain: nom } })
//   · quartiers : les quartiers ouverts ; le masque est celui fixé à l'ouverture (sinon il est calculé ici) ;
//   · batiments : les enveloppes bâties des parcelles (masque_batiment), en dm ;
//   · occupants : le nom du bâtiment posé sur chaque terrain du Centre, pour des refus qui disent quoi faire.
// Les terrains du Centre (première couronne) sont TOUJOURS des obstacles, occupés ou non : la carte ne change pas quand
// un bâtiment arrive ou part, et la version de la carte reste stable.
// nature (règles 13, D60 ; src/monde/relief.js, NATURE) : tout le Pays est ouvert à la marche ; seuls l'eau et les murs arrêtent,
// et des ponts passent le fleuve. Sans elle (avant les règles 13) : le Centre et les quartiers ouverts, comme avant.
export function creerCarte({ version = VERSION_CARTE, quartiers = [], batiments = [], occupants = {}, nature = null } = {}) {
  const T = tables(version);
  if (!Array.isArray(quartiers) || quartiers.length > QUARTIERS_MAX) throw erreur(`Au plus ${QUARTIERS_MAX} quartiers ouverts.`);
  const ouverts = new Map();
  for (const q of quartiers) {
    const { qx, qz } = q || {};
    if (!Number.isSafeInteger(qx) || !Number.isSafeInteger(qz) || Math.abs(qx) > Q_MAX || Math.abs(qz) > Q_MAX) throw erreur(`Quartier hors des bornes (|q| ≤ ${Q_MAX}).`);
    if (estCentre(qx, qz)) throw erreur('Le Centre n\'est pas un quartier : il est toujours ouvert.');
    const k = cleQuartier(qx, qz);
    if (ouverts.has(k)) throw erreur(`Le quartier (${qx}, ${qz}) est donné deux fois.`);
    const masque = q.masque ?? masqueQuartier(qx, qz, version);
    if (typeof masque !== 'string' || !/^[tqe]{64}$/.test(masque)) throw erreur(`Masque illisible pour le quartier (${qx}, ${qz}) : 64 lettres t, q ou e.`);
    ouverts.set(k, { qx, qz, masque });
  }
  const obstacles = [];
  for (const t of T.terrains) {
    const nom = occupants[t.terrain];
    if (nom !== undefined && (typeof nom !== 'string' || nom.length > NOM_MAX)) throw erreur(`Nom d'occupant illisible pour le terrain ${t.terrain}.`);
    obstacles.push({ genre: t.genre, nom: nom ?? null, terrain: t.terrain, ...rectangleTerrain(t) });
  }
  for (const r of T.reserves) obstacles.push({ ...r });
  for (const b of nature ? [...nature.batiments, ...batiments] : batiments) {
    const { x0, z0, x1, z1 } = b || {};
    if (![x0, z0, x1, z1].every(entier) || x0 >= x1 || z0 >= z1) throw erreur('Un bâtiment est un rectangle d\'entiers en dm (x0 < x1, z0 < z1).');
    if (b.nom != null && (typeof b.nom !== 'string' || b.nom.length > NOM_MAX)) throw erreur('Nom de bâtiment illisible.');
    obstacles.push({ genre: typeof b.genre === 'string' ? b.genre : 'batiment', nom: b.nom ?? null, x0, z0, x1, z1 });
  }
  // Index : chaque obstacle (élargi de la marge) est rangé dans les seaux de 24 m qu'il touche.
  const seaux = new Map();
  for (const o of obstacles) {
    for (let bx = Math.floor((o.x0 - MARGE_DM) / PARCELLE_DM); bx <= Math.floor((o.x1 + MARGE_DM) / PARCELLE_DM); bx += 1) {
      for (let bz = Math.floor((o.z0 - MARGE_DM) / PARCELLE_DM); bz <= Math.floor((o.z1 + MARGE_DM) / PARCELLE_DM); bz += 1) {
        const k = cleSeau(bx, bz);
        if (!seaux.has(k)) seaux.set(k, []);
        seaux.get(k).push(o);
      }
    }
  }
  // La clé de la carte (pour les caches de chemins) : la version et tout ce qui change le praticable, dans un ordre fixe.
  const desc = [...ouverts.values()].map((q) => `${q.qx},${q.qz},${q.masque}`).sort();
  const rects = obstacles.filter((o) => o.terrain === undefined && o.genre !== 'reserve').map((o) => `${o.x0},${o.z0},${o.x1},${o.z1}`).sort();
  const carte = { version, nature, ouverts, obstacles, seaux, cle: `${version}${nature ? nature.cle : ''}-${fnv(`${desc.join(';')}|${rects.join(';')}`)}`, _cases: new Map(), _pas: new Map(), _zones: null };
  carte.praticable = (x, z) => praticable(carte, x, z);
  carte.segmentPraticable = (a, b) => segmentPraticable(carte, a, b);
  return carte;
}

// Le point (en dm) est-il dans le territoire ouvert ? Le Centre est le disque de 178 m de rayon. Entre ce disque et le bord du carré
// ±192 m s'étend une bande de raccord : elle appartient au territoire dès que le quartier voisin (de l'autre côté du bord
// le plus proche) est ouvert, sinon les quartiers ne seraient jamais reliés au Centre.
export function dansTerritoire(carte, x, z) {
  if (carte.nature) return true;
  if (x >= -CENTRE_DM && x < CENTRE_DM && z >= -CENTRE_DM && z < CENTRE_DM) {
    if (x * x + z * z <= RAYON_CENTRE_DM * RAYON_CENTRE_DM) return true;
    const [qx, qz] = Math.abs(x) >= Math.abs(z) ? [x >= 0 ? 1 : -2, z >= 0 ? 0 : -1] : [x >= 0 ? 0 : -1, z >= 0 ? 1 : -2];
    return carte.ouverts.has(cleQuartier(qx, qz));
  }
  const [qx, qz] = quartierDe(x, z), q = carte.ouverts.get(cleQuartier(qx, qz));
  if (!q) return false;
  const [gx, gz] = parcelleDe(x, z);
  return q.masque[(gz - qz * QUARTIER_PARCELLES) * QUARTIER_PARCELLES + (gx - qx * QUARTIER_PARCELLES)] !== 'e';
}

// Pourquoi un point n'est pas praticable : null s'il l'est, sinon { genre: eau|rive|hors|reserve|tour|salle|…, nom }.
// L'ordre des contrôles est fixe : l'eau, puis le territoire, puis les obstacles (dans l'ordre de la carte).
export function raisonImpraticable(carte, x, z) {
  if (!entier(x) || !entier(z)) return { genre: 'hors', nom: null };
  if (distanceEauCm(x * 10, z * 10, carte.version) < MARGE_DM * 10 && !carte.nature?.pont(x, z, 10)) return { genre: 'eau', nom: null };
  if (carte.nature?.eau(x, z, MARGE_DM)) return { genre: 'eau', nom: null };
  if (!dansTerritoire(carte, x, z)) {
    const [qx, qz] = quartierDe(x, z);
    return { genre: carte.ouverts.has(cleQuartier(qx, qz)) ? 'rive' : 'hors', nom: null };
  }
  const seau = carte.seaux.get(cleSeau(Math.floor(x / PARCELLE_DM), Math.floor(z / PARCELLE_DM)));
  if (seau) {
    for (const o of seau) {
      const dx = x < o.x0 ? o.x0 - x : x > o.x1 ? x - o.x1 : 0, dz = z < o.z0 ? o.z0 - z : z > o.z1 ? z - o.z1 : 0;
      if (dx * dx + dz * dz < MARGE_DM * MARGE_DM) return { genre: o.genre, nom: o.nom, terrain: o.terrain };
    }
  }
  return null;
}
export const praticable = (carte, x, z) => raisonImpraticable(carte, x, z) === null;

// Les points d'un segment : n = max(1, ⌈L / 5⌉) intervalles, a + trunc((b − a) × k / n), extrémités comprises.
export function pointsDuSegment(a, b) {
  const L = longueur(a, b), n = Math.max(1, Math.ceil(L / PAS_ECHANTILLON_DM)), sortie = [];
  for (let k = 0; k <= n; k += 1) sortie.push([a[0] + Math.trunc(((b[0] - a[0]) * k) / n), a[1] + Math.trunc(((b[1] - a[1]) * k) / n)]);
  return sortie;
}
// Le premier point d'un segment qui n'est pas praticable, avec sa raison ; null si tout le segment l'est. Une rive (la
// part de terre d'une parcelle e) précède souvent l'eau : si le segment continue jusqu'à l'eau, c'est l'eau qu'on dit.
export function obstacleSegment(carte, a, b) {
  const L = longueur(a, b), n = Math.max(1, Math.ceil(L / PAS_ECHANTILLON_DM));
  let rive = null;
  for (let k = 0; k <= n; k += 1) {
    const x = a[0] + Math.trunc(((b[0] - a[0]) * k) / n), z = a[1] + Math.trunc(((b[1] - a[1]) * k) / n);
    const r = raisonImpraticable(carte, x, z);
    if (!r) continue;
    if (r.genre === 'eau' || (!rive && r.genre !== 'rive')) return { ...r, point: [x, z] };
    if (!rive && r.genre === 'rive') rive = { ...r, point: [x, z] };
  }
  return rive;
}
export const segmentPraticable = (carte, a, b) => pointValide(a) && pointValide(b) && obstacleSegment(carte, a, b) === null;

// Le refus en français simple, pour un chemin (« traverse ») ou une destination (« est »).
export function messageRefus(r, pour = 'chemin') {
  if (!r) return null;
  if (r.genre === 'eau') return 'On ne marche pas sur l\'eau.';
  if (r.genre === 'rive') return 'Cette rive n\'est pas aménagée : passez par les rues du quartier.';
  if (r.genre === 'hors') return pour === 'chemin' ? 'Ce chemin sort du territoire ouvert : restez dans le Centre et les quartiers ouverts.' : 'Cette destination est hors du territoire ouvert.';
  const [defini, indefini] = DESIGNATIONS[r.genre] || ['le bâtiment', r.genre === 'reserve' ? 'une zone réservée' : 'un bâtiment'];
  const qui = r.genre === 'reserve' ? r.nom : r.nom ? `${defini} « ${r.nom} »` : r.terrain ? `un emplacement du Centre réservé à ${indefini}` : indefini;
  return pour === 'chemin' ? `Ce chemin traverse ${qui} : passez à côté.` : `Ce point est dans ${qui} : visez sa porte ou un point à côté.`;
}

// ——— La grille de 2 m ———
const CASES_EN_CACHE = 2_000_000;
export const caseDe = (x, z) => [Math.floor((x + CASE_DM / 2) / CASE_DM), Math.floor((z + CASE_DM / 2) / CASE_DM)];
export const centreCase = (i, j) => [i * CASE_DM, j * CASE_DM];
export function casePraticable(carte, i, j) {
  const k = cleCase(i, j);
  let v = carte._cases.get(k);
  // Septième audit : un cache, borné (une Map ne dépasse pas 2²⁴ entrées, et un grand territoire remplissait la mémoire).
  if (v === undefined) { v = praticable(carte, i * CASE_DM, j * CASE_DM); if (carte._cases.size >= CASES_EN_CACHE) carte._cases.clear(); carte._cases.set(k, v); }
  return v;
}
// Les 8 directions, dans un ordre fixe : les 4 droites (coût 10), puis les 4 diagonales (coût 14).
export const DIRECTIONS = Object.freeze([[1, 0, 10], [0, 1, 10], [-1, 0, 10], [0, -1, 10], [1, 1, 14], [-1, 1, 14], [-1, -1, 14], [1, -1, 14]].map((d) => Object.freeze(d)));
const CACHE_PAS_MAX = 2_000_000;
// Un pas de la case (i, j) vers sa voisine : la voisine est libre ; en diagonale, les deux cases droites qui l'encadrent
// aussi (on ne coupe pas les coins) ; et le segment entre les deux centres est praticable. Le segment est toujours
// vérifié dans le même sens (de la plus petite case à la plus grande) : un pas permis l'est dans les deux sens.
export function pasPermis(carte, i, j, di, dj) {
  const ni = i + di, nj = j + dj;
  if (!casePraticable(carte, ni, nj) || !casePraticable(carte, i, j)) return false;
  if (di && dj && (!casePraticable(carte, i + di, j) || !casePraticable(carte, i, j + dj))) return false;
  const ka = cleCase(i, j), kb = cleCase(ni, nj), k = ka < kb ? ka * 16 + 8 + di * 3 + dj : kb * 16 + 8 - di * 3 - dj;
  let v = carte._pas.get(k);
  if (v === undefined) {
    v = ka < kb ? segmentPraticable(carte, centreCase(i, j), centreCase(ni, nj)) : segmentPraticable(carte, centreCase(ni, nj), centreCase(i, j));
    if (carte._pas.size >= CACHE_PAS_MAX) carte._pas.clear();
    carte._pas.set(k, v);
  }
  return v;
}

// Les bornes du territoire ouvert, en indices de cases.
export function bornesCases(carte) {
  if (carte.nature) return { i0: caseDe(-BORNE_DM, 0)[0], j0: caseDe(0, -BORNE_DM)[1], i1: caseDe(BORNE_DM, 0)[0], j1: caseDe(0, BORNE_DM)[1] };
  let x0 = -RAYON_CENTRE_DM, z0 = -RAYON_CENTRE_DM, x1 = RAYON_CENTRE_DM, z1 = RAYON_CENTRE_DM;
  if (carte.ouverts.size) { x0 = Math.min(x0, -CENTRE_DM); z0 = Math.min(z0, -CENTRE_DM); x1 = Math.max(x1, CENTRE_DM); z1 = Math.max(z1, CENTRE_DM); }
  for (const { qx, qz } of carte.ouverts.values()) {
    x0 = Math.min(x0, qx * QUARTIER_DM); z0 = Math.min(z0, qz * QUARTIER_DM);
    x1 = Math.max(x1, (qx + 1) * QUARTIER_DM); z1 = Math.max(z1, (qz + 1) * QUARTIER_DM);
  }
  return { i0: caseDe(x0, 0)[0], j0: caseDe(0, z0)[1], i1: caseDe(x1, 0)[0], j1: caseDe(0, z1)[1] };
}

// Les zones reliées : chaque case praticable reçoit le numéro de sa zone (parcours en largeur, ordre fixe). Calculées une
// fois par carte, elles permettent de refuser tout de suite une cible injoignable. Rend { nombre, tailles, cases }.
export function relier(carte) {
  if (carte._zones) return carte._zones;
  const { i0, j0, i1, j1 } = bornesCases(carte), zones = new Map(), tailles = [];
  for (let j = j0; j <= j1; j += 1) {
    for (let i = i0; i <= i1; i += 1) {
      if (zones.has(cleCase(i, j)) || !casePraticable(carte, i, j)) continue;
      const n = tailles.length, file = [[i, j]];
      zones.set(cleCase(i, j), n);
      let taille = 0;
      for (let t = 0; t < file.length; t += 1) {
        const [a, b] = file[t];
        taille += 1;
        for (const [di, dj] of DIRECTIONS) {
          const k = cleCase(a + di, b + dj);
          if (zones.has(k) || !pasPermis(carte, a, b, di, dj)) continue;
          zones.set(k, n);
          file.push([a + di, b + dj]);
        }
      }
      tailles.push(taille);
    }
  }
  carte._zones = { nombre: tailles.length, tailles, cases: tailles.reduce((s, t) => s + t, 0), zoneDe: (i, j) => zones.get(cleCase(i, j)) ?? -1 };
  return carte._zones;
}

// ——— Qui occupe les terrains du Centre (étape 6, avant la table « emplacements » des règles 7, § T1) ———
// Une convention d'AFFICHAGE, partagée par le Relais (pour dire « Ce chemin traverse la tour « Médiation » ») et par le
// Monde (pour poser les bâtiments) : dans chaque genre, le k-ième bâtiment, dans l'ordre public, reçoit le k-ième terrain.
// Les institutions (par numéro), les lieux (dans l'ordre de /pays/lieux), les entreprises (par numéro), les chantiers
// approuvés ou en cours (par numéro). Au-delà de la première couronne, un bâtiment attend un terrain (« enAttente »).
// Rien de l'état n'en dépend : les terrains sont des obstacles, occupés ou non.
export function occuperCentre({ institutions = [], lieux = [], entreprises = [], chantiers = [] } = {}, version = VERSION_CARTE) {
  const libres = { tour: [], salle: [], entreprise: [], chantier: [] };
  for (const t of tables(version).terrains) libres[t.genre].push(t);
  const occupants = {}, places = {}, enAttente = [];
  const poser = (genre, ref, nom, k) => {
    const t = libres[genre][k];
    if (!t) { enAttente.push({ genre, ref, nom }); return; }
    occupants[t.terrain] = String(nom ?? '').slice(0, NOM_MAX);
    places[ref] = { terrain: t.terrain, x: t.x, z: t.z, a: t.a, b: t.b, porte: [t.porte_x, t.porte_z], orientation: t.orientation };
  };
  institutions.forEach((i, k) => poser('tour', `tour:${i.id}`, i.nom, k));
  lieux.forEach((l, k) => poser('salle', `lieu:${l.salon}`, l.nom, k));
  entreprises.forEach((e, k) => poser('entreprise', `entreprise:${e.id}`, e.nom, k));
  chantiers.filter((c) => c.etat === 'approuve' || c.etat === 'en_cours').sort((a, b) => a.id - b.id).forEach((c, k) => poser('chantier', `chantier:${c.id}`, c.titre, k));
  return { occupants, places, enAttente };
}
// Règles 7 (§ T1) : la table « emplacements » de l'état remplace la convention ci-dessus. Chaque bâtiment du Centre y a sa
// ligne : son terrain (un numéro de la première couronne), ou NULL s'il attend un terrain. emplacements : [{ genre, ref,
// terrain, nom }] (dans l'ordre des numéros d'emplacement). Rend la même forme qu'occuperCentre.
export function occuperDepuisEmplacements(emplacements = [], version = VERSION_CARTE) {
  const parNumero = new Map(tables(version).terrains.map((t) => [t.terrain, t]));
  const occupants = {}, places = {}, enAttente = [];
  for (const e of emplacements) {
    const t = e.terrain == null ? null : parNumero.get(e.terrain);
    if (!t) { enAttente.push({ genre: e.genre, ref: e.ref, nom: e.nom ?? null }); continue; }
    occupants[t.terrain] = String(e.nom ?? '').slice(0, NOM_MAX);
    places[e.ref] = { terrain: t.terrain, x: t.x, z: t.z, a: t.a, b: t.b, porte: [t.porte_x, t.porte_z], orientation: t.orientation };
  }
  return { occupants, places, enAttente };
}
// Donner leurs noms aux terrains d'une carte déjà faite (ses caches restent : le praticable ne dépend pas des noms).
export function nommerTerrains(carte, occupants = {}) {
  for (const o of carte.obstacles) if (o.terrain !== undefined) o.nom = occupants[o.terrain] ?? null;
  return carte;
}
