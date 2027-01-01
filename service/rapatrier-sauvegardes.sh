#!/bin/bash
# Copier les sauvegardes du Pays du serveur vers une autre machine (LANCEMENT.md) : une sauvegarde restée sur le serveur ne
# protège ni d'une panne de l'hébergeur, ni d'un compte fermé. À lancer depuis SA machine : le lendemain
# de l'ouverture, chaque jour la première semaine, puis une fois par semaine au moins.
#
#   bash service/rapatrier-sauvegardes.sh <utilisateur@serveur> <dossier d'ici>
#
# Elles contiennent les messages privés du Pays, lisibles : le disque de cette machine doit être chiffré (FileVault).
# Ce que le Pays efface y reste encore. Chaque passage efface donc ici, une fois la copie neuve vérifiée, celles qui ont
# quatre semaines : la page « Vos données » le promet. N'en gardez pas d'autre copie (Time Machine : excluez ce dossier).
# La clé de la machine (noeud.json) n'y est pas : elle se garde à part, une fois pour toutes, le jour de la fondation.
SEMAINES=4
set -euo pipefail
umask 077
serveur="${1:-}"; vers="${2:-}"
[ -n "$serveur" ] && [ -n "$vers" ] && [[ "$serveur" != -* ]] || { sed -n '2,11p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 1; }
# Huitième audit (LENTEURS-5) : une copie coupée (connexion, base abîmée, disque plein) laissait ici un dossier caché, avec les messages privés
# lisibles, que rien n'effaçait. Le nôtre s'efface donc à chaque sortie, quelle qu'elle soit ; et celui qu'une panne de courant aurait
# laissé, au passage suivant. Seulement ce motif exact, dans ce dossier, à vous, et jamais un lien.
partiel=""
trap '[ -z "$partiel" ] || rm -rf -- "$partiel"' EXIT
trap 'exit 130' INT; trap 'exit 143' TERM; trap 'exit 129' HUP
for d in "$vers"/.en-cours-*; do
  nom="${d##*/}"
  if [[ "$nom" =~ ^\.en-cours-[A-Za-z0-9]{6}$ ]] && [ -d "$d" ] && [ ! -L "$d" ] && [ -O "$d" ]; then rm -rf -- "$d"; echo "Reste d'une copie coupée, effacé : $nom."; fi
done
if [ "$(uname -s)" = Darwin ] && ! fdesetup status | grep -q 'FileVault is On'; then echo "FileVault n'est pas allumé sur ce Mac : allumez-le d'abord (Réglages, Confidentialité et sécurité)." >&2; exit 1; fi
jour="$(date +%F)"; cible="$vers/$jour"
[ ! -e "$cible" ] || { echo "$cible existe déjà : rien n'est écrasé." >&2; exit 1; }
mkdir -p "$vers"; partiel="$(mktemp -d "$vers/.en-cours-XXXXXX")"
# Les trois bases du jour le plus récent (relais, coffres, boite).
ssh "$serveur" 'cd /tmp && sudo sh -c '\''d=/var/pays/pays-reel/sauvegardes; j=$(ls "$d" | sed -n "s/^relais-\([0-9-]*\)\.db$/\1/p" | sort | tail -1); [ -n "$j" ] || { echo "Aucune sauvegarde sur le serveur." >&2; exit 1; }; cd "$d" && tar -cf - *-"$j".db'\''' | tar -xf - -C "$partiel"
ls "$partiel"/relais-*.db >/dev/null
# Un fichier vide passe pour une base saine : ce n'est pas une copie. Celle du Relais doit avoir au moins un acte.
for f in "$partiel"/*.db; do [ -s "$f" ] || { echo "$(basename "$f") est vide : cette copie n'en est pas une. Rien n'est rangé, rien n'est effacé. Regardez « sauvegarde » dans /api/sante du serveur." >&2; exit 1; }; done
acte() { node -e 'const { DatabaseSync } = require("node:sqlite"); try { const d = new DatabaseSync(process.argv[1], { readOnly: true }); console.log(d.prepare("SELECT MAX(id) AS n FROM journal_actes").get().n ?? 0); d.close(); } catch { console.log(0); }' "$1" 2>/dev/null || echo 0; }
relais=""; for f in "$partiel"/relais-*.db; do relais="$f"; done
dernier="$(acte "$relais")"
[ "$dernier" -gt 0 ] || { echo "La base du Relais n'a aucun acte : cette copie n'en est pas une. Rien n'est rangé, rien n'est effacé." >&2; exit 1; }
for f in "$partiel"/*.db; do node -e 'const { DatabaseSync } = require("node:sqlite"); const d = new DatabaseSync(process.argv[1], { readOnly: true }); const r = d.prepare("PRAGMA integrity_check").get().integrity_check; d.close(); if (r !== "ok") { console.error(process.argv[1], r); process.exit(1); }' "$f"; done
manque=""
for base in relais coffres boite; do ls "$partiel/$base"-*.db >/dev/null 2>&1 || manque="$manque $base"; done
mv "$partiel" "$cible"; partiel=""
if [ -z "$manque" ]; then echo "Sauvegarde rangée dans $cible, et vérifiée :"; ls -lh "$cible"
else
  echo "Sauvegarde rangée dans $cible : ce qui est là est vérifié, mais elle est INCOMPLÈTE :"; ls -lh "$cible"
  echo "⚠️ Il manque :$manque. (coffres : les clés gardées par la porte ; boite : les messages écrits au créateur.) Regardez « sauvegarde » dans /api/sante du serveur, gardez la copie d'avant, et recommencez demain, ou aujourd'hui après avoir effacé ce dossier."
fi
# Huitième audit (LANCEMENT-7) : ce dossier porte la date d'aujourd'hui ; la copie, elle, s'arrête à son dernier acte. On le dit.
node -e 'const { DatabaseSync } = require("node:sqlite"); const { join } = require("node:path"); const d = new DatabaseSync(join(process.argv[1], require("node:fs").readdirSync(process.argv[1]).find((f) => f.startsWith("relais-") && f.endsWith(".db"))), { readOnly: true }); const a = d.prepare("SELECT id, le FROM journal_actes ORDER BY id DESC LIMIT 1").get(); d.close(); if (a) { console.log(`Dernier acte de cette copie : n° ${a.id}, du ${new Date(a.le).toISOString()}. Ce qui est venu après n’\''y est pas.`); if (Date.now() - a.le > 2 * 86400000) console.log("⚠️ Elle a plus de deux jours : regardez « sauvegarde » dans /api/sante du serveur."); }' "$cible" 2>/dev/null || echo "⚠️ Le dernier acte de cette copie ne se lit pas : gardez aussi la précédente, et regardez le serveur."
# Contre-audit : une copie incomplète, ou en recul sur celles d'ici, effaçait quand même la dernière bonne. Les anciennes restent, et on le dit.
recul=0
for d in "$vers"/*/; do
  d="${d%/}"; nom="$(basename "$d")"; [[ "$nom" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ && ! -L "$d" && "$d" != "$cible" ]] || continue
  for f in "$d"/relais-*.db; do if [ -f "$f" ]; then n="$(acte "$f")"; [ "$n" -le "$recul" ] || recul="$n"; fi; done
done
if [ -n "$manque" ] || [ "$dernier" -lt "$recul" ]; then
  [ "$dernier" -ge "$recul" ] || echo "⚠️ Cette copie s'arrête à l'acte n° $dernier, et une plus ancienne d'ici va jusqu'à l'acte n° $recul : le serveur a reculé. (Un pays neuf ? Rangez ses copies dans un autre dossier.)"
  echo "Aucune ancienne copie n'est effacée." >&2; exit 1
fi
# Seulement des dossiers que ce script a écrits (nommés par leur date, avec une base dedans) ; jamais un lien, ni la copie du jour.
limite="$(node -e 'const d = new Date(); d.setHours(12); d.setDate(d.getDate() - 7 * Number(process.argv[1])); console.log(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);' "$SEMAINES")"
for d in "$vers"/*/; do
  d="${d%/}"; nom="$(basename "$d")"
  if [[ "$nom" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ && ! "$nom" > "$limite" && ! -L "$d" ]] && ls "$d"/relais-*.db >/dev/null 2>&1; then rm -rf -- "$d"; echo "Ancienne copie effacée : $nom."; fi
done
