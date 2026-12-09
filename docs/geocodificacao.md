# Geocodificação (fase 2 do plano)

Estado em 2026-12-09: **funciona para Monaco** (validação do pipeline). **Não foi feito para o Brasil**: a
máquina de desenvolvimento (14 GB de RAM, 71 GB de disco livres) está abaixo do que o plano estima
(Nominatim com 32–64 GB de RAM, 300–500 GB de disco). Nada aqui foi medido com o extrato do Brasil.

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
- Falta o conjunto de 200–500 endereços reais brasileiros para medir acerto: precisa do extrato do Brasil, e
  os endereços de teste têm de ser inventados ou públicos (LGPD, não vão para o git com dados de pessoas).
- Consultas passam pelo cache do Nginx; os logs de acesso estão desligados (`access_log off`), o que evita
  guardar endereços pesquisados.

## Medido (Monaco, 2026-12-09)

Importação do Nominatim e do Photon e subida completa em cerca de 50 s. Esse número **não** se extrapola
para o Brasil.

## Para fazer o Brasil

1. Escolher a máquina (RAM e disco do plano) ou aceitar um import lento aqui; ajustar `THREADS`,
   `NOMINATIM_MEM`, `PG_*` e `PHOTON_*`.
2. `scripts/geocodificador.sh brazil` e anotar tempo, disco e RAM reais neste arquivo.
3. Montar o conjunto de teste de endereços e medir o acerto.
