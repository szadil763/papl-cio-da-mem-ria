# CLAUDE.md — Palácio da Memória

Guia para quem (pessoa ou agente) for mexer neste código.

## Contexto

PWA mobile-first em pt-BR para estudar com o método dos loci. O autor é
professor de Matemática (rede estadual de SP) e de Programação e Robótica
(SESI-SP), com formação técnica em Eletrônica e Automação. Usa o app no
próprio estudo e entrega baralhos prontos aos alunos.

## Princípios inegociáveis

1. **O palácio é um espaço real do usuário.** `loci` é uma lista ordenada e a
   ordem é dado, não apresentação. Nunca embaralhe lugares nem o percurso.
2. **A cena faz o item interagir com o objeto do lugar.** Todo padrão em
   `js/mnemonic.js` tem um verbo de contato entre os dois. Só texto: nada de
   geração de imagem.
3. **Não é um Anki.** Todo item pertence a um lugar. Não existe revisão fora de
   um palácio, nem modo "cartões soltos".
4. **Palácio e baralho são separados.** Um palácio serve a vários baralhos e um
   baralho pode ser ancorado em vários palácios. O `Vinculo` liga os dois. É
   isso que permite compartilhar baralhos sem compartilhar palácios.

## Fora de escopo (não implementar)

- Gamificação, ranking, streak, pontos, conquistas ou qualquer recurso social.
- Geração de imagem por IA.
- Framework de front-end, bundler, transpilador ou dependências npm.
- Login, backend ou nuvem no MVP (ver "Onde entra o Firebase").

## Stack e convenções

- HTML, CSS e JavaScript vanilla com **ES modules**, sem build. Roda com
  qualquer servidor estático (`python3 -m http.server`).
- Nomes de variáveis, funções, arquivos e mensagens de commit **em português**.
  Termos técnicos consagrados (`render`, `id`, `fetch`) ficam como estão.
- Interface montada com `h(tag, props, ...filhos)` de `js/ui/comum.js`. Não use
  `innerHTML` com dados do usuário.
- Cada tela é um módulo em `js/ui/` que exporta
  `async render(raiz, parametros)`. Se a tela registra ouvintes globais, ela
  devolve uma função de limpeza.
- Rotas por hash: `#/secao/param1/param2` (ver o cabeçalho de `js/app.js`).
- Seções: Mapas, Palácios, Baralhos, Ancorar, Percurso (o modo filme é parte
  do Percurso) e Simulado.
- **Toda persistência passa por `js/storage.js`**, sempre com `await`. Nenhum
  outro módulo toca `localStorage`. A única exceção é a preferência de tema
  (`pm:tema`), que é do aparelho e não do usuário.
- Datas de revisão são strings locais `AAAA-MM-DD` (`srs.hoje()`), comparadas
  como texto. Datas de criação são ISO completas.
- Acessibilidade é requisito:
  - todo controle tem rótulo (`<label>` ou `aria-label`);
  - erros ligados ao campo por `aria-describedby` e marcados com `aria-invalid`;
  - mudanças anunciadas por `anunciar()` (região `aria-live`);
  - foco levado ao título ao trocar de tela;
  - alvos de toque de pelo menos 44 px;
  - tudo operável por teclado.
- Cores só por tokens em `:root`. O tema escuro redefine os mesmos tokens, tanto
  em `prefers-color-scheme` quanto em `[data-theme="escuro"]`.
- Precisa funcionar em 360 px de largura sem rolagem horizontal.
- **Ao alterar qualquer arquivo servido, aumente `VERSAO` em `sw.js`**. Se o
  arquivo for novo, inclua-o também em `ARQUIVOS`.

## Modelo de dados

```js
Palacio  { id, nome, criadoEm, fotoURL: null, loci: [{ id, ordem, nome }] }
Baralho  { id, nome, area, criadoEm, itens: [{ id, ordem, texto, palavraChave? }] }
Vinculo  { id, palacioId, baralhoId, locusId, itemId, imagem,
           srs: { caixa, proximaRevisao, acertos, erros } }
Mapa     { id, nome, criadoEm, origem?, raiz: No }
No       { id, texto, filhos: [No], baralhoId?, itemId? }
```

Regras e decisões:

- `palavraChave` é opcional e mora no **item do baralho**, porque vale para
  qualquer palácio e viaja junto quando o baralho é exportado. Vazia: o app
  sugere uma com `extrairPalavraChave`.
- `imagem` (a cena) mora no **vínculo**: é pessoal e depende do lugar.
- **Um item por lugar** em cada par palácio + baralho, e cada item tem no
  máximo um vínculo por par.
- Remover um lugar ou item apaga, ao salvar e com confirmação, os vínculos que
  dependiam dele. Reordenar nunca apaga vínculos.
- Apagar um palácio ou baralho apaga os vínculos dele, mas não o outro lado.
- Formato de exportação de baralho: `{ formato: "palacio-da-memoria/baralho",
  versao: 1, baralho: { nome, area, itens: [{ ordem, texto, palavraChave? }] } }`.
  Nunca inclui palácio, vínculos nem cenas.

## Mapas mentais (`js/ui/mapas.js`)

- Seção **Mapas** (`#/mapas`, `#/mapas/:id[/:visao[/:focoId]]`). É a quinta
  seção da navegação, pedida depois do MVP de quatro telas.
- O mapa é uma árvore: tema central → ramos → sub-ramos → folhas. A **ordem dos
  filhos é dado**, como a ordem dos lugares, porque vai guiar a conversão.
- Um nó pode apontar para um baralho (`baralhoId`) ou para um item (`itemId`).
  O mapa semente SENAI 106-2026 é: área → baralho → item.
- **Cinco visualizações** do mesmo mapa (a pedido do autor, com referências de
  mapa mental radial, árvore e Kanban): `mental`, `arvore`, `kanban`, `blocos`
  (treemap) e `lista`. Em todas, tocar abre/fecha os ramos; os tópicos abertos
  ficam num `Set` compartilhado entre as visões. "Ver só este ramo" (`focar`)
  re-raiza o mapa naquele nó, com caminho para voltar. Visão e foco vão para a
  URL por `history.replaceState` (não dispara nova navegação).
- Arquitetura: `js/mapaviz.js` é **geometria pura** (medidas, `layoutMental`,
  `layoutArvore`, `treemap`; testável no Node, sem DOM); `js/ui/mapas-visoes.js`
  desenha cada visão; `js/ui/mapas.js` guarda o estado, o zoom e o painel.
- A **ordem dos filhos é respeitada em todas as visões** (o treemap também mantém
  a ordem). No mental os ramos seguem o sentido horário. Filhos de um nó com
  `baralhoId` são ordenados e aparecem numerados.
- Mental e Árvore são SVG; o tamanho do texto vem de um medidor de canvas
  (`criarMedidor`) com a mesma fonte da página. Cada nó é `role="button"` com
  `aria-label` completo e `aria-expanded`. Após redesenhar, o foco do teclado
  volta ao tópico. A **Lista** é a alternativa mais acessível.
- Cores: `--ramo-1..6` e `--ramo-texto` (texto sobre a cor do ramo, com
  contraste nos dois temas). Ao entrar num ramo, ele mantém a cor de origem.
- Para criar uma visualização nova: some o desenho em `mapas-visoes.js`, a
  geometria em `mapaviz.js` (se precisar), o item em `VISOES` (`mapas.js`) e o
  arquivo em `ARQUIVOS` de `sw.js`.
- **Criar e editar mapas** (`#/mapas/novo`, `#/mapas/editar/:id`, em
  `js/ui/mapas-novo.js`) a partir de arquivos ou de texto digitado. O núcleo é
  `js/importar.js`:
  - leitores devolvem **entradas** `{ nivel, texto }` na ordem do documento;
    `montarArvore` as transforma na árvore (não pula nível) e
    `entradasParaTexto`/`parseTexto` fazem a ida e volta com o texto recuado
    (`- tópico`, 2 espaços por nível) que o usuário revisa antes de salvar;
  - formatos: `.docx` e `.pptx` (zip lido à mão em `lerZip`, com
    `DecompressionStream`), `.txt/.md`, `.html`, `.opml`, `.json`. **PDF e
    .doc/.ppt antigos não são lidos** (a mensagem orienta a salvar em
    .docx/.txt); não prometa PDF sem uma biblioteca;
  - a estrutura é **detectada sem IA** (estilos de título do Word, `#`, `1.2.3`,
    marcadores, recuo, linha com `:` que adota a lista abaixo, frases de
    parágrafos longos). Texto `.txt` é lido em UTF-8 e, se falhar, Windows-1252;
  - um arquivo só: os títulos viram os ramos; vários: um ramo por arquivo
    (`prepararArquivo`). Arquivos novos são **acrescentados** ao texto;
  - `parseTexto`, `montarArvore`, `parseJson` e `lerZip` rodam no Node; os
    leitores de Word, PowerPoint, HTML e OPML precisam de `DOMParser`;
  - limite de 5000 tópicos por mapa e 600 caracteres por tópico;
  - só mapas **sem `baralhoId`/`itemId`** (`temVinculos`) são editáveis como
    texto, porque o texto não guarda as ligações.
- **Levar o mapa para um palácio** (`#/mapas/palacio/:mapaId[/:noId]`, em
  `js/ui/mapas-palacio.js`; regra em `js/conversao.js`). Pedido do autor
  ("transforme o mapa mental em palácio") sem regra detalhada; a regra abaixo foi
  escolhida para **respeitar o princípio 1** (os lugares são reais e do usuário,
  então um tópico NUNCA vira lugar). Se o autor quiser outra, mude aqui:
  - cada **grupo** (nó cujos filhos diretos são folhas) vira um **baralho**, com o
    nome do nó, `area` = nome do nó pai e itens na ordem do mapa
    (`gruposDoRamo`). Nó com `baralhoId` válido reaproveita o baralho existente;
  - cada baralho é **ancorado** no palácio escolhido (um que o usuário já tem ou
    um novo, com lugares que ele digita): o item N no lugar livre N, na ordem
    (`planejarConversao`). Item já ancorado é pulado; item sem lugar livre
    fica sem lugar (termina em Ancorar). "Completar com lugares novos"
    acrescenta "Lugar N" ao palácio, só quando o usuário marca;
  - cada vínculo ganha uma **cena sugerida** (a primeira de `sugerir`; o usuário
    revisa em Ancorar) e SRS novo (caixa 1, vence hoje);
  - os nós do mapa passam a apontar para os baralhos e itens criados, então
    repetir a conversão **não duplica** nada (e o mapa deixa de ser editável por
    texto, por ter ligações);
  - a tela mostra uma **prévia** (baralhos, lugar a lugar, avisos) e só grava ao
    confirmar. `aplicarConversao` não é atômica (localStorage): em caso de falha
    parte pode ter sido criada, e a mensagem orienta a conferir.
  - Entradas: botão "Levar o mapa/ramo para um palácio" na tela do mapa (usa o ramo
    em foco), "Levar para um palácio" no painel do tópico, nos cartões do Kanban e
    na Lista.

## Conteúdo de trânsito (seed v3)

- Mapa `mapa-transito-sp` + 30 baralhos `bar-tr-*` (168 itens), com pesquisa e
  fontes em `docs/prova-teorica-transito-sp.md`. A seed foi gerada por script e
  agora **é editada direto no JSON**.
- Regras de autoria: cada baralho tem **no máximo 8 itens** (cabe em "Minha casa"
  e no trajeto); cada item tem `palavraChave` **concreta e imaginável**, sem
  repetir dentro do baralho (as cenas dependem disso); ids `bar-tr-<curto>` e
  `itm-tr-<curto>-<n>`.
- **Dados que mudam com o tempo** (nota mínima, tempo de prova, taxas, valores de
  multa, regras do processo de habilitação): ao atualizar, confira a fonte oficial,
  edite a seed, **aumente `versao`** e atualize o doc. Quem já usa o app só recebe
  baralhos e mapas **novos** (a mesclagem não sobrescreve nem corrige os que já
  existem pelo mesmo nome), então uma correção de texto exige **id e nome novos**
  ou aviso ao usuário.
- Nunca afirme regra do CTB sem fonte: o doc separa o que foi confirmado do que
  vem do texto do CTB e precisa de conferência.

## Simulado (`js/ui/simulado.js` + `js/simulado.js` + `data/simulado-transito.json`)

- Sexta seção da navegação (`#/simulado`, `/treino`, `/prova/:id`, `/resultado/:id`).
  Pedido do autor depois do conteúdo de trânsito. O simulado **mede**; quem
  estuda é o palácio: cada questão errada aponta o baralho do assunto
  (`#/mapas/mapa-transito-sp/lista/no-<baralhoId>`). Sem ranking, pontos,
  sequência de dias ou comparação com outras pessoas (fora de escopo).
- **Banco** (`validarBanco`): `{ id, nome, mapaId, prova: { questoes, minimo, minutos,
  confira }, temas: [{ id, nome, peso }], questoes: [{ id, tema, baralhoId,
  enunciado, alternativas[4], correta, explicacao }] }`. No arquivo a correta é
  sempre o índice 0; as alternativas são **embaralhadas por tentativa** (`ordem`).
  `resposta` guarda o índice do banco, não o da tela.
- **Completo**: 30 questões na proporção dos `peso` (12/10/3/5), com cronômetro,
  sem resposta na hora, corrige no fim. O tempo vem de `iniciadoEm + limiteMin`,
  então vale mesmo se o app for fechado; ao reabrir vencido, finaliza sozinho.
  **Treino**: tema e quantidade à escolha, explicação logo após cada resposta.
  "Treinar as que errei" usa `ids`.
- Tentativas ficam na coleção `simulados` (storage.js). Só uma em andamento por
  banco; guardam-se as últimas 30 finalizadas (`MAX_HISTORICO`).
- As questões são **de estudo, escritas por nós**; não são as da prova oficial
  (o Banco Nacional de Questões não é público). A tela avisa para conferir a
  regra vigente no Detran-SP. Regras da prova (30/20/60 min, Res. CONTRAN
  1.020/2025) mudam: confira a fonte, edite `prova` no JSON e o doc.
- Para somar questão: use um `baralhoId` existente da seed de trânsito, 4
  alternativas diferentes, explicação que cite a regra, e rode
  `simulado-teste` (valida pesos e baralhos). Aumente `VERSAO` em `sw.js`.

## Semente versionada (`data/seed.json` + `js/semente.js`)

- `seed.json` tem `versao`. O app guarda a versão aplicada
  (`pm:v1:semente-versao`; a chave legada `pm:v1:semeado` vale como versão 1).
- Instalação nova recebe tudo. Quem já usa recebe só o que é novo, via
  `mesclar()`: o que já existe pelo id ou pelo **mesmo nome** não é duplicado;
  vínculos são religados ao palácio e ao baralho que já existem (lugares pela
  ordem, itens pela ordem quando o texto é igual) e só entram se o lugar e o
  item estiverem livres. Nada que o usuário editou é sobrescrito.
- Ao mudar a semente, **aumente `versao`**.

## Repetição espaçada (`js/srs.js`)

Caixas de Leitner 1–5, com intervalos de 1, 3, 7, 16 e 35 dias.

- **errei**: caixa 1, revisão hoje, `erros + 1`.
- **difícil**: mantém a caixa, `acertos + 1`.
- **fácil**: caixa + 1 (máximo 5), `acertos + 1`.

No percurso, só vínculos vencidos alteram o SRS; os outros são treino.

## Gerador de cenas (`js/mnemonic.js`)

Interface estável: `async sugerir(item, locus) → [3 strings distintas]`.

- Faz concordância de gênero e número e as contrações (ao/à, do/da, no/na) a
  partir da primeira palavra.
- As listas `FEMININOS` e `MASCULINOS` corrigem as exceções.
- Itens com números viram um "letreiro luminoso".
- `gerarCenas(item, locus, aleatorio)` é a versão síncrona, que aceita um
  sorteio determinístico para testes.

## Modo filme (`js/ui/filme.js` + `js/efeitos.js` + `js/cenario.js`)

- Rota `#/percurso/:palacioId/:baralhoId/filme`: é um modo do Percurso, não uma
  quinta tela. Segue a ordem dos lugares, como o percurso.
- **Palco ilustrado + texto animado.** A pedido do autor (2026-11-30), o filme
  tem desenhos, não só texto. Continua **sem geração de imagem por IA**: são
  adereços vetoriais desenhados à mão em `cenario.js`, combinados pelo app.
  - O lugar vira um adereço escolhido pelo nome (`escolherAdereco`, regras em
    `REGRAS_ADERECO`; sem correspondência, um pedestal com o nome).
  - O item vira um personagem com a palavra-chave, que entra e bate no adereço.
  - `planejarCena(segmentos)` decide a ação: um efeito de forma (gigante,
    minúsculo, invertido, gira, gelatina, derrete), camadas que se somam
    (fogo, gelo, multiplica, neon) e o texto do balão (o que a cena grita, o
    som do verbo de impacto em `SONS`, ou o som do efeito).
  - Para um lugar novo: some um desenho em `ADERECOS` (caixa 160 × 170, chão em
    y = 170, cores só por tokens `--cn-*`) e uma regra em `REGRAS_ADERECO`.
- **Não altera o SRS.** É pré-visualização; a revisão continua sendo o percurso.
- `segmentar(cena, { palavraChave, lugar })` é puro: devolve as palavras com o
  efeito de cada uma. A palavra-chave e o lugar têm prioridade, depois as
  expressões (`FRASES`), depois as palavras soltas (`PALAVRAS`). Para criar um
  efeito novo: some a regra em `efeitos.js` e a classe `.fx-<nome>` no CSS.
- Efeitos de tamanho usam `font-size` (não `scale`), para o texto refluir em
  360 px sem sobrepor. Tudo pausa com `.filme.pausado` e respeita
  `prefers-reduced-motion`.

## Onde entra o Firebase (V2 — preparado, NÃO implementado)

- **Firestore**: reimplementar `js/storage.js` com a mesma interface. O mapa
  de cada função está no comentário do topo do arquivo. Caminho sugerido:
  `usuarios/{uid}/{palacios|baralhos|vinculos}/{id}`. Os filtros de
  `consultar` e `removerOnde` são de igualdade simples, de propósito, para
  caberem em `where()`. Habilitar a persistência offline do Firestore para
  manter a revisão sem rede.
- **Auth**: em `js/app.js`, dentro de `iniciar()`, antes de
  `semearSeNecessario()`. Esperar `onAuthStateChanged` e passar o `uid` para a
  camada de storage. Sem usuário, o app continua local (modo convidado).
- **Storage**: guardar a foto do palácio (V2) e salvar a URL em
  `Palacio.fotoURL`.
- **Baralhos compartilhados**: coleção pública `baralhos-publicos/{id}`, no
  mesmo formato da exportação, só para leitura dos alunos.
- O SDK do Firebase entra por import de módulo ES via CDN oficial, ainda sem build.

## Como testar

Não há suíte no repositório (zero dependências). Para validar uma mudança:

1. Rode `python3 -m http.server` e abra o app com o DevTools em 360 px.
2. Faça o fluxo completo: criar palácio, criar baralho, ancorar, percorrer.
3. Confira o console limpo e recarregue para ver os dados persistirem.
4. Em *Application → Service Workers*, marque *Offline* e percorra um palácio.
5. Para zerar e recarregar a semente, apague as chaves `pm:v1:*` do localStorage.
6. Ao mexer nos mapas, confira as cinco visões em 360 px, abrindo e fechando
   ramos, entrando num ramo e voltando pelo caminho.
7. Ao mexer na importação, teste com arquivos de verdade de cada formato (um .docx
   com títulos, lista e tabela; um .pptx com slides fora de ordem; um .txt em
   Windows-1252) e confira os acentos e os níveis no texto gerado.
8. Ao mexer na conversão, teste com o mapa do SENAI (baralhos já existentes, nada
   duplica) e com um mapa criado do zero (baralhos novos, palácio novo, lugares
   completados), e repita a conversão para ver que não faz nada na segunda vez.
9. Ao mexer no simulado, faça uma prova completa (retome depois de recarregar,
   deixe o tempo vencer) e um treino com feedback, em 360 px nos dois temas.
10. Ao mexer na semente, teste também a atualização de um aparelho que já tinha a
   versão anterior: nada pode duplicar e o histórico de revisão deve continuar.
