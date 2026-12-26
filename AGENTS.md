# AGENTS.md

Base: premissas da Rede Papagaio, versão 0.6 (2026-12-05). Fonte única das orientações deste
repositório; o `CLAUDE.md` só importa este arquivo.

## O que é este projeto

Servidor próprio de mapas e geocodificação do Brasil com dados do OpenStreetMap: tiles vetoriais em
PMTiles (Martin atrás de Nginx), busca com Photon e reverso com Nominatim, em Docker Compose, mais uma
página de demonstração com MapLibre GL JS. É uma aplicação, sob AGPL-3.0. Plano e requisitos:
[`docs/plano.md`](docs/plano.md). Situação: geração dos tiles, servidor (Martin e Nginx) e página funcionam em desenvolvimento
(HTTP na rede local); a geocodificação (Nominatim e Photon) foi importada e testada com o Brasil em 2026-12-09, sem medir o acerto
([`docs/geocodificacao.md`](docs/geocodificacao.md)); TLS, limite de requisições e atualização automática são planejados.

## Premissas

- **Sem build:** HTML, CSS e ES modules nativos. Sem framework de terceiros nem npm no navegador. Nunca
  CDN: copie para `vendor/<nome>/` com origem, versão, hash e licença; não edite `vendor/`.
- **Componentes:** Web Components sobre UltimaJS. Entram propriedades, saem `CustomEvent`. Não conhecem
  banco, back end nem uns aos outros. `.js`, `.html` e `.css` separados; caminhos por `import.meta.url`.
- **Container queries:** o componente responde à caixa (`container-type` + `@container`), não à tela, e
  muda a apresentação conforme o espaço, não só espreme. Toque: alvos de 44 px em `@media (pointer: coarse)`.
- **Expandido e recolhido:** o que ocupa espaço opcional tem os dois estados, cada um adaptado à caixa; a
  pessoa escolhe e o app lembra. Recolher não é fechar: fica a barra com as ações e o botão de reabrir. O que
  aparece e some sozinho tem lugar reservado: a tela não pula.
- **Compartilhar componentes:** procure no `ultima-componentes` e nos projetos vizinhos antes de escrever.
  O que não depende do domínio nasce lá, ou no app já com o contrato de lá (inglês, sem banco nem domínio), e
  sobe quando um segundo projeto precisar. Copie com origem registrada; corrija na origem.
- **Acessibilidade (WCAG 2.2 AA):** semântica, teclado, foco visível, rótulos, contraste, nada só por cor,
  alternativa a arrastar, `prefers-reduced-motion`.
- **i18n:** nenhum texto fixo; `i18n/pt-BR.json` (padrão) e `i18n/en.json` por componente; idioma pelo
  `lang` do ancestral; `Intl` para datas, números e plurais; propriedades CSS lógicas.
- **Local-first:** funciona sem rede; o dado só sai por ação explícita; exportar e importar versionados;
  migrações depois da primeira publicação.
- **Back end:** se precisar, é o Inteligência Aberta, **opcional**, atrás de um adaptador. Não crie outro.
- **Celular em um passo:** em desenvolvimento, o servidor escuta na rede local e a própria página mostra um
  QR code com o IP da rede (informado pelo servidor, mesmo se aberta por `localhost`), gerado sem serviço
  externo. Por `http://` no IP não há service worker, câmera, microfone nem localização.
- **Interoperabilidade:** formatos abertos do domínio; formato próprio é documentado e versionado.
- **Domínio:** funções puras, testáveis sem DOM. Núcleo reutilizável não conhece domínio.
- **Público:** nada de hosts, IPs, usuários de máquina, caminhos de home ou segredos no repositório.
- **Arquivo externo não vai para o git:** downloads, material de terceiros e o que for gerado deles ficam em
  `temp/` (no `.gitignore`), indexados em `temp/LEIA-ME.md` com origem e licença. Versionam-se os scripts.
  Só entra com licença que permita redistribuir (`vendor/`, conteúdo do app), registrada. Na dúvida, não
  entra. Também não publique nem compartilhe por servidor. Se já entrou, avise; não reescreva o histórico.
- **Dado pessoal não vai para o git:** de ninguém, nem segredos. Vale para backups, dados de teste (use
  inventados), capturas de tela, logs, metadados de arquivos e mensagens de commit. Leia o que entra antes
  do commit. Se já entrou, avise e não publique.
- **Versão visível:** a interface mostra a versão no rodapé, vinda de um lugar só, com o título correspondente
  no `CHANGELOG.md`; mudança visível sobe a versão.
- **Honestidade:** documentação não afirma mais do que o código faz.

## Idioma

Componente reutilizável e biblioteca: código em inglês. Domínio da aplicação: português.
Documentação e commits: português. Interface: pelos dicionários.

## Método

- Spec viva em `docs/`, atualizada no mesmo commit; decisões com motivo e alternativas.
- Teste para cada bug; `CHANGELOG.md` para mudança visível.
- Confira a interface no navegador, em celular, temas claro e escuro.
- No resumo, diga o que foi testado, o que não foi e o que falhou.
- Commit e push só quando pedidos. Não amplie o escopo: relate o que notar.

## Estrutura e comandos

- `docs/`: plano e decisões.
- `scripts/gerar_tiles.sh [brazil|monaco]`: gera `temp/tiles/*.pmtiles` (precisa de Docker).
- `compose.yaml`, `servidor/`: Nginx (único exposto, porta 8080) e Martin (rede interna).
- `web/`: a página; terceiros em `web/vendor/`.
- `scripts/subir.sh`: sobe o servidor (`docker compose down` para parar).
- `scripts/geocodificador.sh [monaco|brazil]`: importa e sobe Nominatim e Photon (perfil `geocodificacao`); rotas `/geo/`.
- `tests/run.sh`: testes no navegador. `tests/servidor.sh`: confere o servidor no ar.
- `temp/`: extratos, tiles, bancos e índices (fora do git).

Medido em 2026-12-09 (6 CPUs, heap de 6 GB): o Planetiler leva 16 min e meio no Brasil
e o arquivo tem 2,5 GB.

## Particularidades

- O serviço é, por natureza, um back end (diferente de P7): é o próprio produto, não o back end de um app.
- Dados do OSM são ODbL: o mapa mostra "© OpenStreetMap contributors".
- Consultas de geocodificação podem ser dado pessoal (LGPD): sem logs reais nem endereços de pessoas no git.
- Componentes do `ultima-componentes` usados: `<lan-qr>`. Candidatos a subir: `<place-search>`
  (`web/componentes/`, já no contrato de lá).
- Os estilos de `web/vendor/estilos/` não são editados: `web/estilo.js` os adapta ao carregar.
- A página não funciona sem rede (P6): os tiles vêm do servidor.
