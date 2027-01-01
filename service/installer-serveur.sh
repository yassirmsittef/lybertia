#!/bin/bash
# Installer Lybertia sur un serveur Linux loué (Debian 13, x64 ou arm64), D51. À lancer SUR LE SERVEUR, en root. Le guide :
# LANCEMENT.md. Chaque étape se relance sans dommage, et n'efface aucune donnée du Pays.
#
#   bash installer-serveur.sh preparer                        le système : paquets, Node vérifié, compte « pays », pare-feu
#   bash installer-serveur.sh code <dossier> <clé du créateur>    installe une version SIGNÉE (les fichiers de publier-version)
#        … --ancienne                                       en plus : accepter une version que le vérificateur dit remplacée (revenir en arrière)
#   bash installer-serveur.sh service <domaine> "<nom du Pays>"   le service systemd (il attend le dossier du Pays)
#   bash installer-serveur.sh etat                            ce qui tourne, et ce qui manque
#
# Ce script n'accepte aucune condition d'utilisation, ne demande aucun certificat et n'ouvre pas le Pays à la place du
# créateur : le guide donne ces commandes-là. Les clés du créateur ne viennent JAMAIS sur cette machine.
set -euo pipefail
umask 022

NODE_VERSION=24.24.0   # la version de sécurité du 2026-12-07 ; ses empreintes : https://nodejs.org/dist/v24.24.0/SHASUMS256.txt
NODE_SHA_X64=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17
NODE_SHA_ARM64=1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31
CODE=/usr/local/lybertia          # un lien vers /usr/local/lybertia-<version>, à root, en lecture seule
PAYS=/var/pays/pays-reel          # le dossier de la refondation (relais.db, noeud.json), au compte « pays »
ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

dire() { printf '\n— %s\n' "$*"; }
# Huitième audit (LENTEURS-8) : le dossier provisoire de « code » s'efface à chaque sortie ; coupé, il restait là pour toujours.
PROVISOIRE=""
trap '[ -z "$PROVISOIRE" ] || rm -rf -- "$PROVISOIRE"' EXIT
trap 'exit 130' INT; trap 'exit 143' TERM; trap 'exit 129' HUP
arreter() { printf '\nArrêt : %s\n' "$*" >&2; exit 1; }
verifier_systeme() {
  [ "$(id -u)" = 0 ] || arreter "lancez ce script en root (sudo)."
  [ "$(uname -s)" = Linux ] && [ -r /etc/os-release ] || arreter "ce script est fait pour un serveur Linux."
  . /etc/os-release
  [ "${ID:-}" = debian ] && [ "${VERSION_ID:-0}" -ge 13 ] || arreter "Debian 13 ou plus récent attendu (ici : ${PRETTY_NAME:-inconnu})."
  [ "$(getconf LONG_BIT)" = 64 ] || arreter "un système 64 bits est exigé."
}

installer_node() {
  local arch sha
  case "$(uname -m)" in x86_64) arch=x64; sha=$NODE_SHA_X64 ;; aarch64) arch=arm64; sha=$NODE_SHA_ARM64 ;; *) arreter "processeur inconnu : $(uname -m)." ;; esac
  if [ "$(/usr/local/bin/node --version 2>/dev/null || true)" = "v$NODE_VERSION" ]; then echo "Node $NODE_VERSION est déjà là."; return; fi
  local dossier; dossier="$(mktemp -d)"
  curl --fail --silent --show-error --location --proto '=https' -o "$dossier/node.tar.xz" "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$arch.tar.xz"
  echo "$sha  $dossier/node.tar.xz" | sha256sum --check --quiet || arreter "l'empreinte de Node ne correspond pas : rien n'est installé."
  mkdir -p "/usr/local/node-v$NODE_VERSION"
  tar -xJf "$dossier/node.tar.xz" --strip-components=1 --no-same-owner -C "/usr/local/node-v$NODE_VERSION"
  ln -sfn "/usr/local/node-v$NODE_VERSION/bin/node" /usr/local/bin/node
  rm -r -- "${dossier:?}"
  echo "Node $(/usr/local/bin/node --version), empreinte vérifiée."
}

preparer() {
  verifier_systeme
  dire "Les paquets du système"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get install -y -q ca-certificates curl xz-utils certbot nftables unattended-upgrades systemd-timesyncd
  # Le minuteur de certbot fourni par Debian ne connaît pas nos dossiers : le nôtre (pays-certificat.timer) le remplace.
  systemctl disable --now certbot.timer 2>/dev/null || true
  dire "Node $NODE_VERSION, vérifié par son empreinte"
  installer_node
  dire "L'heure, réglée par Internet"
  timedatectl set-ntp true
  dire "Le compte « pays », sans mot de passe et sans session"
  id pays >/dev/null 2>&1 || useradd --system --home-dir /var/pays --no-create-home --shell /usr/sbin/nologin pays
  install -d -o pays -g pays -m 700 /var/pays
  dire "Les mises à jour de sécurité, automatiques (sans redémarrage : il se décide)"
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
  printf 'Unattended-Upgrade::Automatic-Reboot "false";\n' > /etc/apt/apt.conf.d/52-pays
  dire "Le pare-feu : SSH, 80 et 443 entrent ; rien d'autre"
  # Le port SSH réel de ce serveur : se tromper ici fermerait la porte derrière soi.
  # Tous ses ports, s'il en a plusieurs ; et si « sshd -T » ne répond pas, 22, au lieu d'un arrêt sans un mot.
  local ssh_port; ssh_port="$({ sshd -T 2>/dev/null || true; } | awk '$1 == "port" { printf "%s%s", s, $2; s = ", " }')"; ssh_port="${ssh_port:-22}"
  cat > /etc/nftables.conf <<NFT
#!/usr/sbin/nft -f
flush ruleset
table inet pays {
  chain entree {
    type filter hook input priority 0; policy drop;
    ct state established,related accept
    ct state invalid drop
    iif lo accept
    meta l4proto { icmp, ipv6-icmp } accept
    udp dport 68 accept
    udp dport 546 accept
    tcp dport { $ssh_port, 80, 443 } accept
  }
  chain passage { type filter hook forward priority 0; policy drop; }
}
NFT
  nft --check --file /etc/nftables.conf || arreter "règles de pare-feu refusées : rien n'est appliqué."
  systemctl enable --now nftables
  nft --file /etc/nftables.conf
  dire "SSH : par clé seulement"
  # On ne coupe les mots de passe que si une clé est déjà là, pour ne jamais s'enfermer dehors.
  local utilisateur="${SUDO_USER:-root}" maison
  maison="$(getent passwd "$utilisateur" | cut -d: -f6)"
  if [ -s "$maison/.ssh/authorized_keys" ]; then
    printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\nX11Forwarding no\n' > /etc/ssh/sshd_config.d/00-pays.conf
    # Contre-audit : « sshd -t && … » qui échoue n'arrête pas le script, et la ligne suivante annonçait quand même les mots de passe coupés.
    if ! sshd -t || ! systemctl reload ssh; then rm -f /etc/ssh/sshd_config.d/00-pays.conf; arreter "SSH a refusé le nouveau réglage : il est retiré, et les mots de passe restent permis. Regardez « sshd -t », puis relancez « preparer »."; fi
    # sshd garde la première valeur qu'il lit : une ligne de sshd_config placée avant son « Include » passe devant ce réglage. On relit donc ce qu'il fera.
    local ssh_dit; ssh_dit="$(sshd -T 2>/dev/null || true)"
    if ! grep -qix 'passwordauthentication no' <<<"$ssh_dit" || ! grep -qix 'kbdinteractiveauthentication no' <<<"$ssh_dit"; then
      arreter "les mots de passe restent permis : une ligne de /etc/ssh/sshd_config passe avant ce réglage (ou son « Include » manque). Mettez-y « PasswordAuthentication no » et « KbdInteractiveAuthentication no », puis relancez « preparer »."; fi
    echo "Mots de passe coupés. Gardez cette fenêtre ouverte, et vérifiez une NOUVELLE connexion avant de la fermer."
  else echo "⚠️ Aucune clé SSH pour $utilisateur : les mots de passe restent permis. Ajoutez votre clé, puis relancez « preparer »."; fi
  dire "Le système est prêt."
}

code() {
  verifier_systeme
  local source="${1:-}" createur="${2:-}" ancienne="${3:-}" declaration version archive cible
  [ -d "$source" ] && [ -n "$createur" ] && { [ -z "$ancienne" ] || [ "$ancienne" = --ancienne ]; } && [ $# -le 3 ] || arreter "usage : code <dossier des fichiers de la version> <identifiant:empreinte de la clé du créateur> [--ancienne]."
  # La déclaration de la version la plus récente du dossier (une préversion, 0.2.0-essai, vient avant 0.2.0 : « ~ » le dit à sort) ; l'archive et
  # ses signatures, vérifiées AVANT d'être ouvertes.
  version="$(find "$source" -maxdepth 1 -name 'lybertia-*.version.json' | sed -e 's|.*/lybertia-||' -e 's|\.version\.json$||' -e 's|-|~|' | sort -V | tail -1 | sed 's|~|-|')"
  [ -n "$version" ] || arreter "pas de déclaration lybertia-<version>.version.json dans $source."
  declaration="$source/lybertia-$version.version.json"
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$ ]] || arreter "version illisible : $version."
  archive="$source/lybertia-$version.tar.gz"; cible="/usr/local/lybertia-$version"
  # Le vérificateur vient de ce script (la copie du créateur), pas du dossier reçu.
  local verificateur="$ICI/../outils/verifier-version.mjs"; [ -f "$verificateur" ] || verificateur="$ICI/verifier-version.mjs"
  [ -f "$verificateur" ] || arreter "verifier-version.mjs est introuvable à côté de ce script (LANCEMENT.md)."
  # LENTEURS-8 : code 2, authentique mais remplacée ; l'écran disait « N'installez pas », et elle s'installait. Il faut maintenant le demander.
  local dit=0; /usr/local/bin/node "$verificateur" "$declaration" "$archive" --createur "$createur" || dit=$?
  [ "$dit" = 0 ] || [ "$dit" = 2 ] || arreter "version non vérifiée : rien n'est installé."
  if [ "$dit" = 2 ]; then
    [ "$ancienne" = --ancienne ] || arreter "la version $version est remplacée (la ligne « ⚠ », juste au-dessus) : rien n'est installé. Prenez la dernière. Pour revenir en arrière exprès, la même commande avec --ancienne à la fin."
    echo "Version remplacée, installée quand même : --ancienne."
  fi
  # Huitième audit (LANCEMENT-5) : le même numéro avec une autre archive n'est pas « déjà installé ». Avant, le serveur gardait l'ancien code sans le dire.
  local somme; somme="$(sha512sum "$archive" | cut -d' ' -f1)"
  if [ -e "$cible" ]; then
    [ "$(cat "$cible.sha512" 2>/dev/null || true)" = "$somme" ] || arreter "la version $version installée ici ne vient pas de cette archive. Une version signée ne change plus : prenez un autre numéro (package.json), signez-la, et recommencez."
    echo "La version $version est déjà installée."
  else
    # Ce qu'une installation coupée net a laissé : ce motif exact, à ce compte, jamais un lien.
    local neuf reste
    for reste in /usr/local/.lybertia-*; do
      if [[ "${reste##*/}" =~ ^\.lybertia-[A-Za-z0-9]{6}$ ]] && [ -d "$reste" ] && [ ! -L "$reste" ] && [ -O "$reste" ]; then rm -rf -- "$reste"; echo "Reste d'une installation coupée, effacé : ${reste##*/}."; fi
    done
    neuf="$(mktemp -d /usr/local/.lybertia-XXXXXX)"; PROVISOIRE="$neuf"
    tar -xzf "$archive" --no-same-owner -C "$neuf"
    # L'archive contient un seul dossier, ou les fichiers directement.
    local racine="$neuf"; [ -f "$racine/src/serveur.js" ] || racine="$(dirname "$(dirname "$(find "$neuf" -path '*/src/serveur.js' | head -1)")")"
    [ -f "$racine/src/serveur.js" ] || arreter "cette archive ne contient pas Lybertia."
    chown -R root:root "$racine"; chmod -R u=rwX,go=rX "$racine"
    printf '%s\n' "$somme" > "$cible.sha512"
    mv "$racine" "$cible"
    [ "$racine" = "$neuf" ] || rmdir "$neuf"
    PROVISOIRE=""
  fi
  ln -sfn "$cible" "$CODE"
  echo "Version $version installée dans $cible (à root, en lecture seule). L'ancienne reste là, pour revenir en arrière."
  if systemctl is-active --quiet pays-relais; then echo "Pour la mettre en marche : systemctl restart pays-relais"; fi
}

service() {
  verifier_systeme
  local domaine="${1:-}" nom="${2:-}"
  [[ "$domaine" =~ ^([a-z0-9-]{1,63}\.)+[a-z]{2,63}$ ]] || arreter "usage : service <domaine> \"<nom du Pays>\" (le domaine, sans https://)."
  [ -n "$nom" ] && [[ "$nom" != *[\"\\\|\&%]* ]] && [[ "$nom" != *$'\n'* ]] || arreter "donnez le nom du Pays, exactement celui de la refondation."
  [ -f "$CODE/src/serveur.js" ] || arreter "installez d'abord le code (étape « code »)."
  [ -f "$PAYS/relais.db" ] && [ -f "$PAYS/noeud.json" ] || arreter "$PAYS doit contenir relais.db et noeud.json (la refondation : LANCEMENT.md)."
  # Ce dossier appartient au compte « pays ». S'il était un jour compromis, un lien symbolique posé là ne doit pas détourner les droits de
  # root : aucun lien n'est suivi, et les gestes dans le dossier se font sous ce compte.
  for f in "$PAYS" "$PAYS/relais.db" "$PAYS/noeud.json" "$PAYS/acme" "$PAYS/sauvegardes" "$PAYS/versions"; do [ ! -L "$f" ] || arreter "$f est un lien symbolique : retirez-le."; done
  chown -hR pays:pays "$PAYS"
  runuser -u pays -- chmod 700 "$PAYS"; runuser -u pays -- chmod 600 "$PAYS/relais.db" "$PAYS/noeud.json"
  for d in acme sauvegardes versions; do runuser -u pays -- mkdir -p -m 700 "$PAYS/$d"; done
  sed -e "s|{DOSSIER_DU_PROJET}|$CODE|g" -e "s|{DOSSIER_DU_PAYS}|$PAYS|g" -e "s|{DOMAINE}|$domaine|g" -e "s|{NOM_DU_PAYS}|$nom|g" -e '/{ADRESSES_DES_PAIRS}/d' "$CODE/service/pays-relais.service" > /etc/systemd/system/pays-relais.service
  if grep -q '^[^#]*{[A-Z_]*}' /etc/systemd/system/pays-relais.service; then arreter "il reste une valeur à remplir dans pays-relais.service."; fi
  cat > /etc/systemd/system/pays-certificat.service <<UNITE
[Unit]
Description=Le certificat du Pays (renouvellement)
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
User=pays
UMask=0077
ExecStart=/usr/bin/certbot renew --quiet --config-dir $PAYS/certificats --work-dir $PAYS/certbot --logs-dir $PAYS/certbot
UNITE
  cat > /etc/systemd/system/pays-certificat.timer <<'UNITE'
[Unit]
Description=Le certificat du Pays, vérifié deux fois par jour
[Timer]
OnCalendar=*-*-* 04,16:00:00
RandomizedDelaySec=1h
Persistent=true
[Install]
WantedBy=timers.target
UNITE
  systemctl daemon-reload
  systemd-analyze verify /etc/systemd/system/pays-relais.service /etc/systemd/system/pays-certificat.service /etc/systemd/system/pays-certificat.timer
  systemctl enable pays-relais pays-certificat.timer
  dire "Le service est prêt, pas encore lancé. La suite, dans LANCEMENT.md :"
  cat <<SUITE
  1. systemctl start pays-relais
  2. Le certificat (lisez et acceptez vous-même les conditions de Let's Encrypt) :
     sudo -u pays certbot certonly --webroot -w $PAYS/acme -d $domaine --config-dir $PAYS/certificats --work-dir $PAYS/certbot --logs-dir $PAYS/certbot
  3. systemctl start pays-certificat.timer
  4. bash $CODE/service/installer-serveur.sh etat
SUITE
  # Huitième audit (LANCEMENT-2) : la ligne des pairs s'effaçait sans un mot. Ils se règlent dans ce fichier, que le service lit déjà.
  grep -qs '^RELAIS_PAIRS=.' /etc/lybertia-site.env || echo "⚠️ Aucun pair réglé : rien n'arrêtera la source si elle repart d'une vieille copie. Dès qu'un miroir a une adresse publique : RELAIS_PAIRS=https://<son adresse> dans /etc/lybertia-site.env, puis redémarrez le service (LANCEMENT.md, étape 8)."
}

etat() {
  echo "Node : $(/usr/local/bin/node --version 2>/dev/null || echo absent) · code : $(readlink "$CODE" 2>/dev/null || echo absent)"
  echo "Service : $(systemctl is-active pays-relais 2>/dev/null || true) · certificat : $(systemctl is-active pays-certificat.timer 2>/dev/null || true) · pare-feu : $(systemctl is-active nftables 2>/dev/null || true)"
  echo "Heure réglée par Internet : $(timedatectl show -p NTPSynchronized --value 2>/dev/null || echo '?')"
  echo "Place libre : $(df -h --output=avail /var/pays 2>/dev/null | tail -1 | tr -d ' ') · sauvegardes : $(find "$PAYS/sauvegardes" -name 'relais-*.db' 2>/dev/null | wc -l)"
  [ ! -f /var/run/reboot-required ] || echo "⚠️ Une mise à jour attend un redémarrage du serveur."
  local domaine; domaine="$(sed -n 's/^Environment=RELAIS_DOMAINE=//p' /etc/systemd/system/pays-relais.service 2>/dev/null || true)"
  [ -z "$domaine" ] || curl --silent --show-error --max-time 10 --resolve "$domaine:443:127.0.0.1" "https://$domaine/api/sante" || true
  echo
}

case "${1:-}" in
  preparer) preparer ;;
  code) shift; code "$@" ;;
  service) shift; service "$@" ;;
  etat) etat ;;
  *) sed -n '2,11p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
