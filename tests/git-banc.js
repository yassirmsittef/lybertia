// Huitième audit (TEXTES-28) : qui télécharge le logiciel n'a pas toujours git. Un essai qui fabrique un dépôt le dit et passe
// son tour, au lieu d'échouer comme si le logiciel était cassé. Sur un Mac neuf, `git` seul ouvre une fenêtre d'installation :
// on demande d'abord à xcode-select si les outils sont là. false : git est là ; sinon, la raison, pour l'option « skip ».
import { spawnSync } from 'node:child_process';
const repond = (commande, ...arguments_) => spawnSync(commande, arguments_, { stdio: 'ignore' }).status === 0;
export const SANS_GIT = (process.platform !== 'darwin' || repond('xcode-select', '-p')) && repond('git', '--version') ? false : 'git n’est pas installé ici : cet essai fabrique un petit dépôt git';
