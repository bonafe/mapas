#!/usr/bin/env bash
# Sobe a geocodificação: Nominatim (importa o extrato) e Photon (índice construído a partir do Nominatim).
# Uso: scripts/geocodificador.sh [monaco|brazil]   (padrão monaco; brazil pede muita RAM e disco, veja docs/geocodificacao.md)
# Variáveis: THREADS, NOMINATIM_MEM, PG_*, PHOTON_MEM, PHOTON_HEAP (veja compose.yaml). Tudo gerado fica em temp/.
# Idempotente: cada etapa só roda se ainda não foi feita para a área escolhida.
set -euo pipefail
cd "$(dirname "$0")/.."

area=${1:-monaco}
case $area in
    brazil) url=https://download.geofabrik.de/south-america/brazil-latest.osm.pbf ;;
    monaco) url=https://download.geofabrik.de/europe/monaco-latest.osm.pbf ;;
    *) echo "área desconhecida: $area" >&2; exit 2 ;;
esac
export AREA=$area UID_LOCAL=$(id -u) GID_LOCAL=$(id -g)
pbf=temp/osm/$area.osm.pbf
jar=temp/photon/photon-1.3.0.jar
jar_sha=a89707c0045e4807b2a1180e132e68e108d998709f48b6c94b98a6e281f571a5
mkdir -p temp/osm "temp/photon/dados-$area"

# Extrato (mesmo critério do gerar_tiles.sh: confere o MD5 da Geofabrik).
if [ ! -f "$pbf" ]; then
    curl -fL -C - -o "$pbf.parcial" "$url"
    esperado=$(curl -fsSL "$url.md5" | cut -d' ' -f1)
    obtido=$( (md5sum "$pbf.parcial" 2>/dev/null || md5 -r "$pbf.parcial") | cut -d' ' -f1)  # GNU ou macOS
    [ "$obtido" = "$esperado" ] || { echo "MD5 não confere: $pbf.parcial" >&2; exit 1; }
    mv "$pbf.parcial" "$pbf"
fi

# Photon: JAR da release oficial, conferido por hash (Apache-2.0).
if [ ! -f "$jar" ]; then
    curl -fL -o "$jar.parcial" https://github.com/komoot/photon/releases/download/1.3.0/photon-1.3.0.jar
    echo "$jar_sha  $jar.parcial" | shasum -a 256 -c -
    mv "$jar.parcial" "$jar"
fi

# Senha do banco: gerada uma vez, em .env (fora do git, só o dono lê).
if ! grep -qs '^NOMINATIM_PASSWORD=' .env; then
    umask 077
    printf 'NOMINATIM_PASSWORD=%s\n' "$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')" >> .env
fi

# Nominatim: o primeiro start importa o extrato (Monaco: minutos; Brasil: horas).
docker compose --profile geocodificacao up -d nominatim
echo "Aguardando o Nominatim (a importação pode demorar; acompanhe: docker compose logs -f nominatim)..."
until [ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q nominatim)")" = healthy ]; do sleep 10; done

# Photon: o índice só é construído se a pasta estiver vazia.
if [ -z "$(ls -A "temp/photon/dados-$area")" ]; then
    docker compose --profile importar run --rm photon-importar
fi
docker compose --profile geocodificacao up -d photon proxy
# O Nginx só relê a configuração se for recarregado (o arquivo é um bind mount).
docker compose exec -T proxy nginx -s reload
echo "Geocodificação no ar para a área: $area"
