#!/usr/bin/env bash
# Optimise generated GLBs with glTF-Transform and stage season HDRIs + Poly Haven textures.
# Usage: bash tools/optimize_assets.sh
set -euo pipefail
cd "$(dirname "$0")/.."

GT="npx --no-install gltf-transform"
RAW="assets_raw/generated"
PUB="public/assets"

opt() {
  local src="$1" dst="$2"
  mkdir -p "$(dirname "$dst")"
  $GT optimize "$src" "$dst" --compress meshopt --texture-compress webp --simplify false --join false --palette false --prune false --prune-attributes false >/dev/null
  printf '  %-46s %7s KB\n' "$dst" "$(( $(stat -c%s "$dst") / 1024 ))"
}

echo "[common]"
for name in rover collectibles props groundcover mountains; do
  opt "$RAW/$name.glb" "$PUB/common/$name.glb"
done

echo "[trees]"
opt_season() {
  local season="$1"; shift
  for base in "$@"; do
    opt "$RAW/trees/$base.glb" "$PUB/$season/trees/$base.glb"
    opt "$RAW/trees/${base}_lod1.glb" "$PUB/$season/trees/${base}_lod1.glb"
  done
}
opt_season autumn maple_a maple_b maple_c hero_maple
opt_season spring blossom_a blossom_b fresh_a hero_cherry
opt_season summer oak_a oak_b pine_a hero_oak
opt_season winter fir_a fir_b bare_a bare_b hero_winter

echo "[hdris]"
mkdir -p "$PUB/spring" "$PUB/summer" "$PUB/autumn" "$PUB/winter"
cp assets_raw/hdris/mossy_forest/mossy_forest.hdr "$PUB/spring/spring.hdr"
cp assets_raw/hdris/forest_slope/forest_slope.hdr "$PUB/summer/summer.hdr"
cp assets_raw/hdris/autumn_forest_01/autumn_forest_01.hdr "$PUB/autumn/autumn.hdr"
cp assets_raw/hdris/snowy_forest_path_01/snowy_forest_path_01.hdr "$PUB/winter/winter.hdr"

echo "[textures]"
mkdir -p "$PUB/common/textures"
for tex in cobblestone_floor_04 forest_ground_04 forest_leaves_04 snow_02 bark_brown_02; do
  src="assets_raw/textures/$tex"
  if [ -d "$src" ]; then
    cp "$src/Diffuse.jpg" "$PUB/common/textures/${tex}_diff.jpg"
    cp "$src/nor_gl.jpg" "$PUB/common/textures/${tex}_nor.jpg"
    cp "$src/arm.jpg" "$PUB/common/textures/${tex}_arm.jpg"
  else
    echo "  WARN missing texture $tex (run python tools/fetch_polyhaven.py --res 1k)" >&2
  fi
done
echo "OPTIMIZE_DONE"
