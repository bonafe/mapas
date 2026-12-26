# Geocodificação (fase 2 do plano)

Estado em 2026-12-09: **importado e no ar com o Brasil** numa máquina de desenvolvimento maior (medidas
abaixo); antes validado com Monaco. O acerto ainda não foi medido (falta o conjunto de endereços de teste).

## Como funciona

```bash
scripts/geocodificador.sh [monaco|brazil]   # baixa o extrato, importa no Nominatim, constrói o índice do Photon
bash tests/servidor.sh                      # confere também as rotas /geo/ quando estão no ar
```

- **Nominatim** (`mediagis/nominatim` 5.3.3, fixado por digest): importa o `.pbf` no primeiro start e depois
  responde na rede interna. Banco em volume Docker `mapas-nominatim-db-<área>`.
- **Photon** 1.3.0 (JAR oficial em `temp/photon/`, conferido por sha256, Apache-2.0) sobre `eclipse-temurin`
  21 fixada por digest: `photon-importar` lê o banco do Nominatim e grava o índice em
  `temp/photon/dados-<área>/`; `photon` serve. Idiomas do índice: pt e en.
- **Nginx** (único exposto) roteia, com cache de 10 min:

| Rota | Destino | Notas |
| --- | --- | --- |
| `GET /geo/busca?q=` | Photon `/api` | `q` obrigatório (400 sem ele); aceita `limit`, `lat`, `lon` (viés) |
| `GET /geo/reverso?lat=&lon=` | Nominatim `/reverse` | força `format=jsonv2`; `polygon*` recusado (400) |
| `GET /geo/lookup?osm_ids=` | Nominatim `/lookup` | idem |

Na página, `<place-search>` (`web/componentes/place-search/`, componente genérico que recebe a função de
busca) consulta `/geo/busca` com o centro do mapa como viés e o idioma da interface (`lang=pt|en`);
`web/lugares.js` traduz a resposta do Photon (funções puras, testadas em `tests/testes.js`). Escolher um
resultado enquadra a área do lugar (ou aproxima no ponto) e põe um marcador. O reverso ainda não é usado na
página.

Só `GET`; outros métodos dão 403. As rotas respondem 502 se o perfil `geocodificacao` não estiver no ar.
Photon e Nominatim não publicam porta.

## Decisões

- **Perfis do Compose** (`geocodificacao`, `importar`): `scripts/subir.sh` continua subindo só mapa; a
  geocodificação é opt-in porque pede muito mais recurso. Alternativa: sempre no ar, o que obrigaria quem
  só quer o mapa a importar um extrato.
- **Photon alimentado pelo Nominatim** (e não por dump da GraphHopper): controla a data dos dados, como o
  plano recomenda. Custo: o import do Photon depende do banco do Nominatim estar pronto e ligado.
- **Rotas em português (`/geo/busca`)**, não as do plano (`/search`, `/autocomplete`): a API do Photon e a do
  Nominatim não têm os mesmos nomes; o proxy esconde isso e permite trocar o motor depois.
- **Polígonos recusados** no proxy: são as consultas mais caras (plano, seção Segurança).

## Limitações conhecidas (e o que o plano pedia)

- A imagem do Nominatim roda como root com o PostgreSQL dentro; não aceita `read_only` nem `cap_drop`. O
  usuário `nominatim` do banco é **superusuário** e o Photon se conecta com ele no import. O plano pede um
  usuário só-leitura separado: pendente (exige imagem própria ou ajuste manual no banco).
- A senha do banco entra por variável de ambiente, gerada em `.env` (fora do git, modo 600). O plano prefere
  Docker secrets; a imagem não os lê.
- Sem limite de requisições (fase 3), sem TLS, sem atualização por diffs (fase 4).
- O OpenSearch dentro do Photon tenta carregar uma biblioteca nativa (JNA) de `/tmp` e falha
  (`UnsatisfiedLinkError ... failed to map segment`), porque o tmpfs do Docker é `noexec`. Segue sem ela; não
  medimos se isso custa desempenho. Alternativa: tmpfs com `exec`, que afrouxa o endurecimento.
- O Gunicorn do Nominatim registra `Permission denied: '/root/.gunicorn'` (servidor de controle interno); a
  API responde normalmente.
- Sem viés de localização (a API chamada direto; a página sempre manda o centro do mapa), "Avenida Paulista" traz primeiro a de São José dos Campos, não a de São Paulo:
  a relevância ainda não foi avaliada.
- O teste de `/geo/lookup` usa um id de Monaco; com o Brasil ele só confere o 200, não o conteúdo.
- Falta o conjunto de 200–500 endereços reais brasileiros para medir acerto: precisa do extrato do Brasil, e
  os endereços de teste têm de ser inventados ou públicos (LGPD, não vão para o git com dados de pessoas).
- Consultas passam pelo cache do Nginx; os logs de acesso estão desligados (`access_log off`), o que evita
  guardar endereços pesquisados.

## Medido (Monaco, 2026-12-09)

Importação do Nominatim e do Photon e subida completa em cerca de 50 s. Esse número **não** se extrapola
para o Brasil.

## Medido (Brasil, 2026-12-09)

Máquina: Apple Silicon, Docker no Colima com 14 CPUs, 56 GB de RAM e 600 GB de disco para a VM. Extrato da
Geofabrik de 2026-12-09 (2,0 GB).

```bash
MEMORIA=24g scripts/gerar_tiles.sh brazil
THREADS=14 NOMINATIM_MEM=42g PG_SHARED_BUFFERS=10GB PG_MAINTENANCE_WORK_MEM=10GB \
  PG_EFFECTIVE_CACHE_SIZE=30GB PHOTON_MEM=12g PHOTON_HEAP=8g scripts/geocodificador.sh brazil
```

| Etapa | Tempo | Disco | RAM |
| --- | --- | --- | --- |
| Tiles (Planetiler) | 5 min | 2,4 GB | heap até ~16 GB |
| Nominatim (import completo) | ~43 min | 60,5 GB (volume) | pico observado ~12 GB; 3,3 GB em repouso |
| Photon (índice, 5,9 milhões de documentos) | 3,5 min | 2,5 GB | — |

A RAM foi lida por amostras (`docker stats`), não é o pico exato. Bem abaixo do que o plano estimava
(32–64 GB de RAM, 300–500 GB de disco). Busca, reverso, lookup e as recusas passaram em `tests/servidor.sh`
com consultas de lugares públicos:

```bash
GEO_CONSULTA='Mercado%20Municipal%20de%20S%C3%A3o%20Paulo' GEO_ESPERADO='Mercado Municipal' \
  GEO_LAT=-23.5614 GEO_LON=-46.6559 bash tests/servidor.sh
```

## Próximo

Montar o conjunto de teste de endereços e medir o acerto.
