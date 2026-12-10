#!/usr/bin/env bash
# Sobe Martin e Nginx. Uso: scripts/subir.sh   (PORTA=8080). Parar: docker compose down
# Servidor de desenvolvimento: HTTP, visível na rede local.
set -euo pipefail
cd "$(dirname "$0")/.."
export PORTA=${PORTA:-8080}
[ -f temp/tiles/brasil.pmtiles ] || { echo "Falta temp/tiles/brasil.pmtiles: rode scripts/gerar_tiles.sh" >&2; exit 1; }
mkdir -p temp/gerado
# IP da rota padrão (conectar um socket UDP não envia pacote), para o QR da página.
ip=$(python3 -c 'import socket
s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
try:
    s.connect(("192.0.2.1",9)); a=s.getsockname()[0]; print("" if a.startswith("127.") else a)
except OSError: print("")')
if [ -n "$ip" ]; then origem="\"http://$ip:$PORTA\""; else origem=null; fi
printf '{"origin": %s}\n' "$origem" > temp/gerado/lan.json
printf '{"versaoTiles": "%s"}\n' "$(stat -c %Y temp/tiles/brasil.pmtiles 2>/dev/null || stat -f %m temp/tiles/brasil.pmtiles)" > temp/gerado/config.json
# Recria para o Martin ler o arquivo de tiles atual.
docker compose up -d --force-recreate
echo "http://localhost:$PORTA/"
