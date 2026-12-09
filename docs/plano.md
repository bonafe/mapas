# Servidor de mapas e geocodificação OSM para o Brasil — estado da arte e plano

Dec 8, 2026 · @Bonafé

## Resumo

A recomendação é: **tiles vetoriais pré-gerados em um único arquivo PMTiles, servidos atrás de um cache/CDN, e geocodificação com Photon (busca e autocomplete) apoiado por Nominatim (reverso e consultas estruturadas)**, tudo em containers Docker. Tiles raster com mod\_tile/renderd no Apache não são mais o caminho para um serviço novo com muitos usuários.

- **Tiles:** gerar o Brasil com Planetiler (minutos a poucas horas numa máquina comum) ou recortar o build diário da Protomaps. Servir o `.pmtiles` com Martin ou VersaTiles atrás de Nginx/Caddy com cache. Tiles são arquivos estáticos e imutáveis, então escalam quase só com cache e banda.
- **Geocodificação:** Nominatim 5.3 (Python, sem PHP) com o extrato do Brasil, mais Photon 1.0 (OpenSearch) para busca rápida e tolerante a erros. O gargalo de qualidade no Brasil é a falta de números de casa no OSM; o CNEFE 2022 do IBGE (106,8 milhões de endereços georreferenciados) é o grande diferencial a avaliar.
- **Cliente:** MapLibre GL JS (web) e MapLibre Native (apps).
- **Escala:** a parte cara é a geocodificação (CPU, RAM, SSD rápido). Tiles quase não custam CPU.
- **Segurança:** containers sem root e com sistema de arquivos só-leitura, banco sem porta pública, proxy reverso com TLS, rate limiting por IP/chave e imagens fixadas por digest.

## Tiles vetoriais são o padrão atual

Sim, hoje se geram tiles vetoriais (formato Mapbox Vector Tile, `.mvt`/`.pbf`). O próprio openstreetmap.org passou a servir uma camada vetorial em julho de 2025, gerada a partir do PostgreSQL pelo Tilekiln no esquema Shortbread ([blog OSMF](https://blog.openstreetmap.org/2025/07/22/vector-tiles-are-deployed-on-openstreetmap-org/)), e já serve o Shortbread 1.1 ([fórum OSM](https://community.openstreetmap.org/t/now-serving-shortbread-1-1-tiles/146864)).

O tile carrega geometria e atributos; o navegador desenha com um estilo JSON. Isso traz três ganhos concretos: muito menos bytes por tela, um único conjunto de dados para vários estilos (claro, escuro, alto contraste) e zoom contínuo com rótulos nítidos. A desvantagem é que o cliente precisa de WebGL (MapLibre); para sistemas legados que só aceitam PNG/WMTS, rasteriza-se sob demanda a partir dos próprios vetores (TileServer GL).

Como referência de tamanho, o planeta inteiro em vetor cabe em um arquivo único de cerca de 80 GB (OpenMapTiles via Planetiler) a 120 GB (Protomaps). O Brasil é uma fração pequena disso.

**Esquema de dados** (quais camadas e atributos o tile tem) é a escolha que amarra estilos e clientes:

| Esquema | Quem mantém | Estilos prontos | Observação |
| --- | --- | --- | --- |
| [OpenMapTiles](https://github.com/openmaptiles/openmaptiles) | MapTiler + comunidade | Muitos (OSM Bright, Positron, Dark Matter, MapTiler) | Ecossistema mais maduro; exige atribuição "© OpenMapTiles" |
| [Shortbread](https://docs.versatiles.org/) | Comunidade OSM / Geofabrik | VersaTiles (colorful, neutral, eclipse), usados no osm.org | Mais enxuto; ainda evoluindo para paridade de detalhes |
| [Protomaps Basemap](https://docs.protomaps.com/basemaps/downloads) | Protomaps | Temas light, dark, white, grayscale, black | Build diário do planeta gratuito; licença BSD |

Para um serviço de produção hoje, OpenMapTiles ou Protomaps oferecem a cartografia mais completa; Shortbread é a aposta mais "neutra" e alinhada ao osm.org.

## Geração de tiles: Planetiler ou build pronto

Para tiles de base (mapa de fundo), gere arquivos estáticos a partir do `.osm.pbf`, não a partir de um banco. Gerar em lote é muito mais rápido e o servidor fica trivial; servir direto de um banco só compensa se você precisa de atualização em minutos ([Planetiler, README](https://github.com/onthegomap/flatmap)).

| Ferramenta | Linguagem | Saída | Esquemas | Quando usar |
| --- | --- | --- | --- | --- |
| [Planetiler](https://wiki.openstreetmap.org/wiki/Planetiler) | Java 21 | MBTiles, PMTiles | OpenMapTiles, Protomaps, perfis YAML próprios | Padrão recomendado; muito rápido, imagem Docker oficial |
| Tilemaker | C++ | MBTiles, PMTiles | Shortbread, OpenMapTiles (Lua) | Base do VersaTiles; bom para Shortbread |
| Build diário [Protomaps](https://docs.protomaps.com/basemaps/downloads) | — | PMTiles | Protomaps | Zero geração: `pmtiles extract` recorta o Brasil do planeta |
| Downloads [VersaTiles](https://docs.versatiles.org/) | — | `.versatiles` | Shortbread | Zero geração, mapa sem atribuição além do OSM |

Planetiler precisa de cerca de 1,5× o tamanho do `.pbf` em RAM para geração rápida ([wiki OSM](https://wiki.openstreetmap.org/wiki/Planetiler)). O extrato da América do Sul inteira tem 3,9 GB na Geofabrik ([Geofabrik](https://download.geofabrik.de)), e o do Brasil é menor que isso; uma VM com 8–16 GB de RAM gera o Brasil sem esforço.

Comando de referência (gera o Brasil em PMTiles, esquema OpenMapTiles):

```bash
docker run --rm -e JAVA_TOOL_OPTIONS="-Xmx8g" \
  -v "$(pwd)/data":/data \
  ghcr.io/onthegomap/planetiler:latest \
  --download --area=brazil --output=/data/brasil.pmtiles
```

Alternativa sem geração (Protomaps): `pmtiles extract https://build.protomaps.com/AAAAMMDD.pmtiles brasil.pmtiles --bbox=-74.1,-33.8,-34.7,5.3`. Os builds diários ficam disponíveis em [maps.protomaps.com/builds](https://docs.protomaps.com/guide/getting-started).

O esquema OpenMapTiles via Planetiler pede que os arquivos do Natural Earth e de linhas de costa sejam baixados junto; o `--download` faz isso. Teste antes com `--area=monaco`.

## Servir os tiles

Com o arquivo pronto, o servidor só lê faixas de bytes e devolve o tile: escolha pelo que você precisa além disso (fontes, sprites, camadas próprias do PostGIS, raster).

| Servidor | Linguagem | Fontes de dados | Extras | Papel sugerido |
| --- | --- | --- | --- | --- |
| [Martin](https://github.com/maplibre/martin) (MapLibre) | Rust | PMTiles, MBTiles, PostGIS (tabelas e funções), GeoJSON | Serve estilos, gera sprites e glyphs, combina fontes, `martin-cp` | **Principal**: tiles de base + camadas próprias do órgão em PostGIS |
| [VersaTiles server](https://docs.versatiles.org/) | Rust | `.versatiles`, PMTiles, MBTiles, remoto | Serve estilos e arquivos estáticos | Alternativa enxuta se adotar Shortbread |
| PMTiles + Caddy / CDN ([docs](https://docs.protomaps.com/deploy/)) | Go / serverless | PMTiles em disco ou bucket | Plugin `pmtiles_proxy` no Caddy; funções para Cloudflare, AWS, GCP | Quando quiser o mínimo de peças móveis |
| [TileServer GL](https://github.com/maptiler/tileserver-gl) | Node + MapLibre Native | MBTiles, PMTiles | Rasterização PNG/WMTS, mapas estáticos | **Só se precisar de raster** para GIS legado ou impressão |
| mod\_tile + renderd (Apache) | C++ / Mapnik | PostGIS | Raster OSM Carto, atualização minuto a minuto | Não recomendado para serviço novo: caro em CPU e disco |

Martin descreve-se como otimizado para velocidade e tráfego intenso ([docs.rs](https://docs.rs/crate/martin/1.12.0)) e teve a versão 1.0 em novembro de 2025 ([lib.rs](https://lib.rs/crates/martin)). Além dos tiles, ele resolve as duas dependências que o MapLibre precisa e que costumam vir de CDNs externas: fontes (glyphs) e sprites. Servir tudo internamente evita depender de terceiros, o que importa para um serviço público.

Regra prática: **coloque sempre um proxy com cache na frente** (Nginx, Varnish ou CDN). Um tile `z/x/y` de um arquivo versionado nunca muda, então pode ter `Cache-Control: public, max-age` longo e ETag; o servidor de tiles praticamente só atende o primeiro acesso de cada tile.

## Geocodificação: Nominatim + Photon

Nominatim continua sendo o geocodificador de referência do OSM, mas hoje se combina com o Photon, que é muito mais rápido para busca digitada e tolera erros de grafia.

| Projeto | Versão atual | Motor | Pontos fortes | Pontos fracos |
| --- | --- | --- | --- | --- |
| [Nominatim](https://nominatim.org/release-history) | 5.3.2 (abr/2026) | PostgreSQL/PostGIS + Python | Reverso preciso, hierarquia administrativa, atualização contínua por diffs, consulta estruturada | Sem autocomplete; pouca tolerância a erro de digitação; banco grande |
| [Photon](https://github.com/komoot/photon) | 1.0 (fev/2026) | OpenSearch embutido (Java 21) | Busca enquanto digita, multilíngue, viés por localização, tolerância a erro, endpoint `/structured`, métricas Prometheus | Depende de um Nominatim (ou dump) para importar; `/structured` ainda novo |
| [Pelias](https://pelias.io/) | contínuo | Elasticsearch + libpostal | Junta várias fontes (OSM, OpenAddresses, CSV próprio); bom parser de endereço | Vários serviços para operar; comunidade menor |

**Nominatim.** Desde a 5.0 virou um pacote Python puro: o frontend PHP e o osm2pgsql embutido foram removidos ([anúncio 5.0](https://nominatim.org/2025/02/07/release-50.html)). A 5.3 trouxe ajustes no processamento de limites administrativos do Brasil e um comando para conceder leitura a outro usuário do banco, útil para separar o usuário de importação do usuário da API ([ChangeLog](https://git.openstreetmap.org/nominatim.git/blob/HEAD:/ChangeLog)). O mínimo absoluto é 2 GB de RAM; um planeta pede 128 GB ([docs](https://git.openstreetmap.org/nominatim.git/blob_plain/87a8c246:/docs/admin/Installation.md)). Para o Brasil, um servidor de 32–64 GB de RAM com NVMe é confortável. A imagem Docker mais usada é [mediagis/nominatim](https://hub.docker.com/r/mediagis/nominatim), com mais de 10 milhões de pulls.

**Photon.** A 1.0 migrou totalmente para OpenSearch e reduziu o banco pela metade; o planeta ocupa cerca de 95 GB ([anúncio 1.0](https://nominatim.org/2026/02/11/photon-1.0-released.html)). O índice pode ser importado de um Nominatim seu (recomendado, para controlar a data dos dados) ou de dumps prontos da GraphHopper.

**Dados brasileiros: o ponto que define a qualidade.** O OSM no Brasil tem boa malha viária, mas poucos números de casa, então "Rua X, 123" costuma cair no centro da rua. O IBGE publicou o CNEFE do Censo 2022 com 106.814.877 endereços ([Agência Gov](https://agenciagov.ebc.com.br/noticias/202406/censo-2022-brasil-tem-106-8-milhoes-de-enderecos-e-22-8-deles-nao-tem-numero)), o primeiro cadastro 100% georreferenciado ([IBGE](https://www.ibge.gov.br/en/statistics/social/housing/38751-national-address-file-for-statistical-purposes.html)), com logradouro, número, CEP e coordenadas, de precisão variável conforme o método de geocodificação ([IBGE](https://www.ibge.gov.br/singedlab/dados-apoio-rs_populacao-residente.php)).

Caminhos para usar o CNEFE, do mais simples ao mais integrado:

1. **Pelias com `csv-importer`**: importa o CNEFE como fonte própria ao lado do OSM.
2. **Photon com dump JSON próprio**: a 1.0 aceita importar dumps JSON filtrados ou customizados, o que permite injetar os pontos de endereço.
3. **Serviço próprio em PostGIS** só para "logradouro + número + município" (busca exata/trigram), consultado antes do Photon/Nominatim.

Qualquer um deles precisa de normalização de nomes de logradouro ("R.", "Av.", acentos) e de checagem da licença de uso dos microdados do IBGE para seu caso.

## Arquitetura de referência

&#91;embedded content: arquitetura de referência · 5 serviços, 3 fontes de dados\]

O proxy é o único componente na internet: tiles vão para o Martin, busca para o Photon e reverso para o Nominatim. A linha de baixo roda fora do caminho das requisições e só troca arquivos e índices.

## Desempenho e escala

As duas metades escalam de forma muito diferente: tiles escalam com cache e banda; geocodificação escala com CPU, RAM e réplicas.

**Tiles**

- Cada tela de mapa pede algo como 10–30 tiles; com cache, o custo marginal de um usuário a mais é basicamente banda. A Protomaps relata uma média de 20 tiles por sessão ([Protomaps](https://protomaps.com/blog/serverless-maps-now-open-source)).
- Versione o arquivo na URL (`/tiles/v20261208/{z}/{x}/{y}`) e use cache longo e imutável; troque de versão ao regerar.
- Comprima: tiles vetoriais já vêm com gzip dentro do PMTiles; repasse com `Content-Encoding: gzip` sem recomprimir.
- Se quiser uma CDN, prefira uma com ponto de presença no Brasil; sem CDN, um Nginx com `proxy_cache` em disco NVMe já aguenta muito tráfego.
- Sirva fontes, sprites e o JSON do estilo pelo mesmo cache.

**Geocodificação**

- Autocomplete gera uma requisição por tecla: imponha *debounce* de 250–300 ms e mínimo de 3 caracteres no cliente.
- Escale Photon horizontalmente: réplicas sem estado lendo o mesmo índice (cópias do diretório de dados ou um cluster OpenSearch externo).
- Escale Nominatim com réplicas de leitura do PostgreSQL; a API Python roda sob Gunicorn com vários workers.
- Cache de respostas por consulta normalizada (Nginx ou Redis) com TTL de horas: buscas por endereço se repetem muito.
- Tunagem do PostgreSQL (`shared_buffers`, `effective_cache_size`, `random_page_cost = 1.0` em SSD) seguindo a documentação do Nominatim.
- Meça antes de dimensionar: teste de carga com k6 ou Locust usando consultas reais (endereços brasileiros variados) e acompanhe p95 de latência pelas métricas Prometheus do Photon.

## Segurança

O desenho reduz a superfície: só o proxy reverso fala com a internet, os tiles são arquivos só-leitura e os bancos ficam numa rede interna.

**Rede e borda**

- Apenas 443 exposto, no proxy (Nginx/Caddy/Traefik) com TLS 1.2+ e HSTS. Martin, Photon, Nominatim, PostgreSQL e OpenSearch em rede Docker interna, sem `ports:` publicados.
- Rate limiting por IP e por chave de API (`limit_req` no Nginx), mais limite de tamanho de consulta e de parâmetros (`limit`, `polygon_*`). Desligue no Nominatim as saídas de polígono se não forem necessárias: são as consultas mais caras.
- CORS restrito aos domínios clientes; chaves de API para clientes externos, mesmo que só para medir e bloquear abuso.
- WAF/anti-DDoS na CDN ou no perímetro do órgão.
- No TileServer GL, se usado, defina `--public_url` e `TILESERVER_GL_ALLOWED_HOSTS` para que o servidor nunca derive o host da requisição ([README](https://unpkg.com/tileserver-gl@5.6.0/README.md)).

**Containers**

- Usuário não-root, `read_only: true`, `cap_drop: [ALL]`, `security_opt: no-new-privileges`, limites de CPU/memória e `tmpfs` só onde precisa escrever.
- Volumes de tiles montados como `:ro`; o pipeline de geração roda em outro host ou outro projeto Compose.
- Imagens fixadas por *digest* (`image: ...@sha256:...`), não `latest`; varredura com Trivy ou Grype no CI; registry interno espelhando as imagens aprovadas.
- Preferir imagens oficiais ou bem mantidas (Martin é da MapLibre e publica auditoria de segurança; mediagis/nominatim é a referência comunitária) e reconstruir mensalmente para pegar correções da base.

**Dados e segredos**

- Usuário de banco só-leitura para a API do Nominatim, separado do usuário de importação (a 5.3 tem comando para isso).
- Segredos via Docker secrets ou cofre, nunca em variável de ambiente no Compose versionado.
- Logs de geocodificação contêm endereços pesquisados: trate como dado pessoal (LGPD), com retenção curta e IP anonimizado.
- Verifique a integridade dos downloads (`.pbf` com MD5 da Geofabrik, builds Protomaps com BLAKE3).

## Plano de implantação

Quatro fases, cada uma entregável sozinha; a primeira já põe um mapa do Brasil no ar.

1. **Prova de conceito (1–2 semanas).** Gerar `brasil.pmtiles` com Planetiler; subir Martin + Nginx em Compose; página MapLibre com estilo OpenMapTiles servido localmente (fontes e sprites inclusos). Importar Nominatim com o extrato do Brasil e medir tempo e disco.
2. **Geocodificação completa (2–4 semanas).** Exportar o Nominatim para Photon; montar o roteamento no proxy (`/search` e `/autocomplete` para Photon, `/reverse` e `/lookup` para Nominatim); conjunto de 200–500 endereços reais para medir acerto.
3. **Produção (2–3 semanas).** Endurecimento dos containers, TLS, rate limit, monitoramento (Prometheus + Grafana, logs centralizados), teste de carga, backups dos volumes do PostgreSQL e do índice do Photon.
4. **Dados brasileiros e atualização.** Piloto com CNEFE para números de casa; atualização diária do Nominatim por diffs da Geofabrik; regeração semanal dos tiles e do índice Photon com troca atômica (*blue/green*).

**Hardware inicial (estimativa para o Brasil, a validar na fase 1)**

| Função | vCPU | RAM | Disco | Observação |
| --- | --- | --- | --- | --- |
| Proxy + Martin (tiles) | 4 | 8 GB | 100 GB NVMe | Arquivo do Brasil + cache; duplicar para alta disponibilidade |
| Nominatim (PostgreSQL) | 8 | 32–64 GB | 300–500 GB NVMe | Disco rápido é o fator decisivo |
| Photon (OpenSearch) | 8 | 16–32 GB | 100 GB NVMe | Escala horizontal com réplicas |
| Geração (job) | 8–16 | 16–32 GB | 200 GB | Pode ser efêmera; só roda na regeração |

**Esqueleto de Compose (referência, não final)**

```yaml
services:
  proxy:
    image: nginx:stable@sha256:<digest>
    ports: ["443:443"]
    read_only: true
    volumes:
      - ./nginx:/etc/nginx:ro
      - cache:/var/cache/nginx
    networks: [edge, interna]

  martin:
    image: ghcr.io/maplibre/martin@sha256:<digest>
    command: ["--config", "/config/martin.yaml"]
    read_only: true
    user: "1000:1000"
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    volumes:
      - ./tiles:/tiles:ro
      - ./config:/config:ro
    networks: [interna]

  nominatim:
    image: mediagis/nominatim:<versão>@sha256:<digest>
    environment:
      PBF_URL: https://download.geofabrik.de/south-america/brazil-latest.osm.pbf
      REPLICATION_URL: https://download.geofabrik.de/south-america/brazil-updates/
    volumes:
      - nominatim-db:/var/lib/postgresql
    shm_size: 1g
    networks: [interna]

  photon:
    image: <imagem photon 1.x>@sha256:<digest>
    read_only: true
    volumes:
      - photon-data:/photon/photon_data
    networks: [interna]

networks:
  edge: {}
  interna: { internal: true }
volumes: { cache: {}, nominatim-db: {}, photon-data: {} }
```

Na rede `internal: true` os serviços não saem para a internet; o download inicial do `.pbf` e as atualizações precisam de uma exceção controlada (egress por proxy) ou de um job separado. Para o Photon, o caminho mais controlado é construir a própria imagem a partir do JAR da release (Java 21) em vez de depender de imagens de terceiros.

## Licenças e atribuição

Todo dado derivado do OSM está sob a ODbL 1.0 ([Geofabrik](https://www.geofabrik.de/data/download.html)); tiles e resultados de busca são "Produced Works" e exigem a atribuição "© OpenStreetMap contributors" visível no mapa.

| Componente | Licença do software | Atribuição extra no mapa |
| --- | --- | --- |
| Dados OSM | ODbL 1.0 | "© OpenStreetMap contributors" (obrigatória) |
| Esquema OpenMapTiles | Esquema sob licença própria (CC-BY) | "© OpenMapTiles" |
| Protomaps basemap / PMTiles | BSD | Só OSM |
| VersaTiles / Shortbread | Livre | Só OSM ([VersaTiles](https://versatiles.org/overview.html)) |
| Martin | MIT / Apache-2.0 | — |
| Nominatim | GPL-2.0 | — |
| Photon | Apache-2.0 | — |
| CNEFE (IBGE) | Dado público | Citar IBGE; confirmar termos de uso |

O Nominatim ser GPL não afeta quem só consome a API; afeta apenas quem redistribui o software modificado.

## Riscos e decisões em aberto

- **Esquema de tiles:** OpenMapTiles (mais estilos, atribuição extra) ou Protomaps/Shortbread (mais simples). Decidir antes de investir em estilo próprio, pois trocar depois significa refazer o estilo.
- **Frescor dos dados:** tiles regerados semanalmente bastam para mapa de fundo? Se precisar de minutos, o caminho é PostGIS + Martin com funções SQL, bem mais caro.
- **Qualidade de endereço:** sem CNEFE, a precisão de número de casa no Brasil será limitada; definir meta (ex.: % de acerto no nível do lote) e medir com o conjunto de teste.
- **Raster legado:** confirmar se algum sistema consumidor só aceita PNG/WMTS antes de incluir TileServer GL.
- **Hospedagem:** nuvem pública com CDN ou datacenter próprio; a arquitetura serve aos dois, mas a CDN muda o custo de banda.
- **Versões:** as versões citadas (Nominatim 5.3.2, Photon 1.0, Martin 1.x) eram as mais recentes encontradas nas fontes; confirme no dia da implantação.

## Fontes

- [Vector Tiles are deployed on OpenStreetMap.org](https://blog.openstreetmap.org/2025/07/22/vector-tiles-are-deployed-on-openstreetmap-org/)
- [Now serving Shortbread 1.1 tiles](https://community.openstreetmap.org/t/now-serving-shortbread-1-1-tiles/146864)
- [Planetiler](https://github.com/onthegomap/flatmap) e [wiki OSM: Planetiler](https://wiki.openstreetmap.org/wiki/Planetiler)
- [Protomaps: deploy](https://docs.protomaps.com/deploy/), [downloads](https://docs.protomaps.com/basemaps/downloads), [getting started](https://docs.protomaps.com/guide/getting-started)
- [Martin](https://github.com/maplibre/martin)
- [VersaTiles docs](https://docs.versatiles.org/)
- [TileServer GL](https://github.com/maptiler/tileserver-gl)
- [Nominatim release history](https://nominatim.org/release-history), [Nominatim 5.0](https://nominatim.org/2025/02/07/release-50.html), [ChangeLog](https://git.openstreetmap.org/nominatim.git/blob/HEAD:/ChangeLog)
- [Photon](https://github.com/komoot/photon), [Photon 1.0](https://nominatim.org/2026/02/11/photon-1.0-released.html)
- [Pelias](https://pelias.io/)
- [mediagis/nominatim (Docker Hub)](https://hub.docker.com/r/mediagis/nominatim)
- [IBGE: CNEFE](https://www.ibge.gov.br/en/statistics/social/housing/38751-national-address-file-for-statistical-purposes.html), [Agência Gov: 106,8 milhões de endereços](https://agenciagov.ebc.com.br/noticias/202406/censo-2022-brasil-tem-106-8-milhoes-de-enderecos-e-22-8-deles-nao-tem-numero)
- [Geofabrik downloads](https://download.geofabrik.de)
