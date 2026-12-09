# mapas

Servidor próprio de mapas do Brasil com dados do OpenStreetMap, em desenvolvimento.

```bash
scripts/gerar_tiles.sh    # baixa o extrato do Brasil e gera os tiles (precisa de Docker)
scripts/subir.sh          # http://localhost:8080/
scripts/geocodificador.sh # busca e reverso (hoje validado só com Monaco)
```

Funciona: tiles vetoriais, mapa claro e escuro, português e inglês. Geocodificação: API em `/geo/` validada só para Monaco, sem interface na página. Ainda não: Brasil
no geocodificador, HTTPS e limite de requisições. Não exponha na internet como está. Plano em [`docs/plano.md`](docs/plano.md).

Dados © OpenStreetMap contributors (ODbL); esquema © OpenMapTiles. Código sob AGPL-3.0; terceiros em
`web/vendor/` mantêm as suas licenças.
