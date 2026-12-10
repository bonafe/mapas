#!/usr/bin/env bash
# Gera tiles vetoriais (esquema OpenMapTiles) em PMTiles com o Planetiler.
# Uso: scripts/gerar_tiles.sh [area]   area: brazil (padrão) ou monaco (teste)
# Variáveis: MEMORIA (heap do Java, padrão 6g). Tudo o que é baixado ou gerado fica em temp/.
set -euo pipefail
cd "$(dirname "$0")/.."

area=${1:-brazil}
case $area in
    brazil) url=https://download.geofabrik.de/south-america/brazil-latest.osm.pbf; saida=brasil ;;
    monaco) url=https://download.geofabrik.de/europe/monaco-latest.osm.pbf; saida=monaco ;;
    *) echo "área desconhecida: $area" >&2; exit 2 ;;
esac
imagem=ghcr.io/onthegomap/planetiler@sha256:595331f02da21c819fbc0cdc359cd80bc2a081e7e188d5e667bb82d84e3da699
pbf=temp/osm/$area.osm.pbf
mkdir -p temp/osm temp/tiles temp/planetiler

# Baixa o extrato e confere o MD5 publicado pela Geofabrik. Para atualizar, apague o arquivo.
if [ ! -f "$pbf" ]; then
    curl -fL -C - -o "$pbf.parcial" "$url"
    esperado=$(curl -fsSL "$url.md5" | cut -d' ' -f1)
    obtido=$( (md5sum "$pbf.parcial" 2>/dev/null || md5 -r "$pbf.parcial") | cut -d' ' -f1)  # GNU ou macOS
    [ "$obtido" = "$esperado" ] || { echo "MD5 não confere: $pbf.parcial" >&2; exit 1; }
    mv "$pbf.parcial" "$pbf"
fi

docker run --rm --user "$(id -u):$(id -g)" \
    -e JAVA_TOOL_OPTIONS="-Xmx${MEMORIA:-6g}" \
    -v "$PWD/temp":/data \
    "$imagem" \
    --download --force \
    --osm-path="/data/osm/$area.osm.pbf" \
    --download-dir=/data/planetiler/sources \
    --tmpdir=/data/planetiler/tmp \
    --output="/data/tiles/$saida.pmtiles.novo.pmtiles"

# Troca atômica: quem lê nunca vê um arquivo pela metade.
mv "temp/tiles/$saida.pmtiles.novo.pmtiles" "temp/tiles/$saida.pmtiles"
ls -lh "temp/tiles/$saida.pmtiles"
