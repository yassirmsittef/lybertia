#!/bin/bash
# Fabrique src/monde/matieres/*.webp : les matières photographiées du Monde (D67), réduites pour le web.
# Source : Poly Haven (polyhaven.com), licence CC0 (domaine public). Chaque dossier contient couleur.jpg, relief.jpg (normales
# OpenGL) et rugosite.jpg. Deux images par matière : sa couleur, et « nr » (rouge et vert : la normale ; bleu : la rugosité).
#   outils/matieres/fabriquer.sh <dossier A> <dossier B>     (on cherche chaque matière dans A, puis dans B)
set -e; A="$1"; B="$2"; D="$(cd "$(dirname "$0")/../.." && pwd)/src/monde/matieres"; T=$(mktemp -d); C=1024
trouver() { [ -d "$A/$1" ] && echo "$A/$1" || echo "$B/$1"; }
# nom dans le Monde : dossier source : qualité
for x in goudron:asphalt_02 pierre:white_plaster_02 paves:cobblestone_square gravier:gravel_floor_02 sable:coast_sand_01 beton:brushed_concrete metal:metal_plate_02 bois:brown_planks_09 brique:brick_wall_001 falaise:sandstone_cracks dalles:concrete_pavers_02; do
  n=${x%%:*}; s=$(trouver "${x#*:}")
  ffmpeg -v error -y -i "$s/couleur.jpg" -vf "scale=$C:$C:flags=lanczos" "$T/$n.png"; cwebp -quiet -q 68 -m 6 "$T/$n.png" -o "$D/$n.webp"
  ffmpeg -v error -y -i "$s/relief.jpg" -i "$s/rugosite.jpg" -filter_complex "[0]scale=$C:$C:flags=lanczos,setsar=1,format=gbrp[a];[1]scale=$C:$C:flags=lanczos,setsar=1,format=gray[b];[a]extractplanes=r+g[r][g];[g][b][r]mergeplanes=0x001020:gbrp" "$T/$n-nr.png"; cwebp -quiet -q 60 -m 6 -sharp_yuv "$T/$n-nr.png" -o "$D/$n-nr.webp"
done
# L'écorce : celle de l'arbre photographié (modèle island_tree_01) ; sa rugosité est dans le vert de « arm ». E, son dossier de textures.
if [ -n "$4" ]; then e="$4/island_tree_01_branches"; ffmpeg -v error -y -i "${e}_diff_2k.jpg" -vf "scale=$C:$C:flags=lanczos" "$T/ec.png"; cwebp -quiet -q 68 -m 6 "$T/ec.png" -o "$D/ecorce.webp"; ffmpeg -v error -y -i "${e}_nor_gl_2k.jpg" -i "${e}_arm_2k.jpg" -filter_complex "[0]scale=$C:$C:flags=lanczos,setsar=1,format=gbrp[a];[1]scale=$C:$C:flags=lanczos,setsar=1,format=gbrp,extractplanes=g[b];[a]extractplanes=r+g[r][g];[g][b][r]mergeplanes=0x001020:gbrp" "$T/ec-nr.png"; cwebp -quiet -q 60 -m 6 -sharp_yuv "$T/ec-nr.png" -o "$D/ecorce-nr.webp"; fi
# L'herbe rase et la mousse : le bas d'un vieux toit de chaume moussu, raccordé bord à bord.
s=$(trouver reed_roof_03)
for k in couleur relief rugosite; do ffmpeg -v error -y -i "$s/$k.jpg" -vf "scale=2048:2048,crop=1420:1420:300:600,scale=1280:1280:flags=lanczos" "$T/m-$k.png"
  # raccord : on fond les 256 derniers pixels avec les premiers, en x puis en y
  ffmpeg -v error -y -i "$T/m-$k.png" -filter_complex "[0]setsar=1,format=gbrp,split[a][b];[a]crop=1024:1280:0:0[g];[b]crop=256:1280:1024:0,pad=1024:1280:0:0[d];[g][d]blend=all_expr='if(lt(X,256),B*(1-X/256)+A*(X/256),A)'[x];[x]split[c][e];[c]crop=1024:1024:0:0[h];[e]crop=1024:256:0:1024,pad=1024:1024:0:0[i];[h][i]blend=all_expr='if(lt(Y,256),B*(1-Y/256)+A*(Y/256),A)'" "$T/h-$k.png"; done
cwebp -quiet -q 74 -m 6 "$T/h-couleur.png" -o "$D/herbe.webp"
ffmpeg -v error -y -i "$T/h-relief.png" -i "$T/h-rugosite.png" -filter_complex "[0]setsar=1,format=gbrp[a];[1]setsar=1,format=gray[b];[a]extractplanes=r+g[r][g];[g][b][r]mergeplanes=0x001020:gbrp" "$T/h-nr.png"; cwebp -quiet -q 70 -m 6 "$T/h-nr.png" -o "$D/herbe-nr.webp"
# Les rameaux (rameaux.py, Blender) : C, le dossier où il les a posés.
if [ -n "$3" ]; then cwebp -quiet -q 80 -alpha_q 90 -m 6 -exact "$3/rameaux.png" -o "$D/rameaux.webp"; ffmpeg -v error -y -i "$3/rameaux-n.png" -vf "scale=1024:1024:flags=area,format=rgb24" "$T/rn.png"; cwebp -quiet -q 72 -m 6 -sharp_yuv "$T/rn.png" -o "$D/rameaux-n.webp"; fi
rm -r "$T"; du -ch "$D"/*.webp | tail -1
