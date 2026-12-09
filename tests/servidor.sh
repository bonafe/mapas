#!/usr/bin/env bash
# Confere o servidor já no ar. Uso: tests/servidor.sh [endereço]
set -u
base=${1:-http://localhost:8080}
v=$(curl -fsS "$base/config.json" | sed 's/[^0-9]//g')
falhas=0
conferir(){ # código esperado, caminho
    codigo=$(curl -s -o /dev/null -w '%{http_code}' "$base$2")
    if [ "$codigo" = "$1" ]; then echo "ok    $2"; else echo "FALHA $2: $codigo, esperado $1"; falhas=1; fi
}
for p in / /mapa-brasil.js /vendor/maplibre-gl/maplibre-gl.mjs /__lan.json "/tiles/$v/4/5/8" "/tiles/$v/12/1516/2323" \
    /fontes/Noto%20Sans%20Regular/0-255 /sprite/bright.json /sprite/dark@2x.png; do conferir 200 "$p"; done
conferir 404 /.env
conferir 404 /catalog

# Geocodificação: só confere se o perfil geocodificacao estiver no ar (scripts/geocodificador.sh).
# GEO_CONSULTA e GEO_ESPERADO valem para Monaco; para o Brasil, informe os seus.
if [ "$(curl -s -o /dev/null -w '%{http_code}' "$base/geo/busca?q=sonda$RANDOM$RANDOM")" = 502 ]; then
    echo "pulado: geocodificação fora do ar"
else
    consulta=${GEO_CONSULTA:-Casino%20de%20Monte%20Carlo}; esperado=${GEO_ESPERADO:-Casino de Monte Carlo}
    corpo=$(curl -fsS "$base/geo/busca?q=$consulta&limit=1")
    case $corpo in *"$esperado"*) echo "ok    /geo/busca acha \"$esperado\"" ;; *) echo "FALHA /geo/busca não achou \"$esperado\""; falhas=1 ;; esac
    corpo=$(curl -fsS "$base/geo/reverso?lat=${GEO_LAT:-43.7396}&lon=${GEO_LON:-7.4276}")
    case $corpo in *display_name*) echo "ok    /geo/reverso devolve endereço" ;; *) echo "FALHA /geo/reverso sem endereço"; falhas=1 ;; esac
    conferir 200 "/geo/lookup?osm_ids=N5918361192"
    conferir 400 /geo/busca
    conferir 400 "/geo/reverso?lat=0&lon=0&polygon_geojson=1"
    codigo=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/geo/busca?q=a")
    if [ "$codigo" = 403 ]; then echo "ok    POST recusado"; else echo "FALHA POST: $codigo, esperado 403"; falhas=1; fi
fi
exit $falhas
