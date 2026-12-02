# Palácio da Memória

Web app (PWA), mobile-first e em português, para estudar com o **método dos loci**:
você escolhe um espaço real que conhece bem, guarda cada item do conteúdo num
lugar desse espaço com uma cena absurda e depois revisa **percorrendo o caminho**.

Feito para estudo técnico próprio e para entregar baralhos prontos aos alunos.

## Os dois diferenciais

1. **O palácio é um espaço real seu.** Uma lista ordenada de lugares que você
   digita (porta, quadro de luz, bancada…). A ordem é o próprio caminho e nunca
   é embaralhada.
2. **Geração assistida da imagem mnemônica.** Para cada item e lugar, o app
   sugere três cenas curtas, concretas e absurdas, em texto, em que o item
   *interage* com o objeto do lugar. Você escolhe uma ou escreve a sua.

Não é um Anki: todo item pertence a um lugar, e não existe revisão fora do palácio.

## Como rodar

Não há build nem dependências. Basta um servidor estático na pasta do projeto:

```bash
python3 -m http.server 8000
```

Depois abra `http://localhost:8000` no navegador.

> Abrir o `index.html` direto pelo explorador de arquivos (`file://`) não
> funciona: módulos JavaScript e service worker exigem um servidor.

### Instalar no Android

O navegador só oferece "Instalar app" em **HTTPS** (ou em `localhost`). O jeito
mais simples é publicar no **GitHub Pages**:

1. No GitHub, abra *Settings → Pages*.
2. Em *Source*, escolha *Deploy from a branch*, a branch `main` e a pasta `/ (root)`.
3. Abra o endereço gerado no Chrome do celular. No menu ⋮, toque em
   **Instalar app** (ou *Adicionar à tela inicial*).

Depois do primeiro acesso, o app inteiro fica guardado no aparelho e a revisão
funciona sem internet.

> Num repositório privado, o GitHub Pages exige plano pago. Para os alunos
> acessarem de graça, o repositório precisa ser público. Os dados de cada
> pessoa ficam só no aparelho dela, nunca no repositório.

## Como usar

0. **Mapas**: veja o conteúdo organizado como mapa, do tema central até os
   tópicos, em cinco visualizações:
   - **Mental**: o tema no centro e os ramos coloridos para os dois lados;
   - **Árvore**: organograma, com os ramos em colunas;
   - **Kanban**: uma coluna por ramo, e os cartões abrem para mostrar os itens;
   - **Blocos**: retângulos cujo tamanho mostra quantos tópicos cada ramo tem;
   - **Lista**: recolhível, a mais simples de ler com leitor de tela.

   Toque num tópico para abrir ou fechar seus ramos. **Ver só este ramo** entra
   nele e o mostra como um mapa próprio; o caminho no topo volta. Itens de um
   baralho aparecem numerados, porque a ordem importa. Cada baralho no mapa leva
   direto a ele e à tela de ancorar. A visualização e o ramo ficam na URL.
1. **Palácios**: crie um palácio e liste os lugares na ordem em que você anda
   por ele. Para reordenar, arraste pela alça ⠿, use os botões ↑ ↓ ou Alt+↑/↓.
2. **Baralhos**: crie o conteúdo, item por item, em ordem. A palavra-chave
   (opcional) é a parte concreta que vira imagem, por exemplo "cadeado" para
   "impedimento de reenergização".
3. **Ancorar**: escolha um palácio e um baralho. Para cada item, escolha o
   lugar e toque em **Sugerir imagem**.
4. **Percurso**: o app mostra o lugar; você tenta lembrar, revela e se
   autoavalia (**errei / difícil / fácil**, ou as teclas 1, 2 e 3). No fim,
   aparecem o placar, o que revisar e a opção de **repercorrer os que errei**.
5. **Modo filme** (botão **▶ Assistir filme** no Percurso e no fim do Ancorar):
   o app passeia sozinho pelo palácio, na ordem dos lugares. Cada parada tem
   um palco desenhado: o lugar aparece como objeto (porta, quadro de luz,
   bancada, PC, sofá, semáforo e mais 17), e o item vira um personagem com a
   palavra-chave, que entra correndo e bate nele. O que a cena diz vira ação
   ("em chamas" põe fogo, "gigante" faz crescer, "congelado" prende no gelo,
   "corta" estoura um CHAC!). Embaixo, a cena surge palavra por palavra com efeitos de texto
   ("em chamas" tremula, "gigante" cresce, "derretendo" escorre, "TRAC!" vira
   onomatopeia, verbos de impacto sacodem a tela) e, no fim, o item é revelado.
   Os desenhos são vetoriais, feitos à mão e combinados pelo app, sem imagem
   gerada por IA. O filme **não conta como revisão**: serve
   para reforçar a cena antes de percorrer sem ajuda.

### Criar um mapa a partir de arquivos

Em **Mapas → + Novo mapa**, envie arquivos com o conteúdo e o app monta o mapa:

- **Formatos:** Word (`.docx`), PowerPoint (`.pptx`), texto e Markdown (`.txt`,
  `.md`), HTML, OPML e JSON. Tudo é lido no seu aparelho; nada é enviado a lugar
  nenhum e funciona sem internet. **PDF não é lido**: salve como Word ou texto.
- **Estrutura:** o app aproveita o que o arquivo já tem. No Word, os estilos de
  título e as listas com níveis; nos slides, o título e os tópicos de cada um (na
  ordem da apresentação); no texto, títulos `#`, numeração `1.2.3`, listas com
  marcadores e recuos; no HTML, títulos e listas (menu e rodapé são ignorados).
  Sem nenhuma estrutura, cada parágrafo vira um ramo e suas frases, os filhos.
- **Vários arquivos:** cada um vira um ramo do mapa. Com um arquivo só, os
  títulos dele viram os ramos.
- **Você confere e corrige antes de criar:** o resultado aparece como um texto
  com um tópico por linha. Recue para criar sub-ramos (os botões **← Ramo** e
  **Sub-ramo →** fazem isso nas linhas selecionadas) e edite à vontade. Também
  dá para escrever o mapa do zero, sem arquivo.
- **Depois:** **Editar texto** reabre o texto do mapa, e **Apagar** o remove.
  Mapas com baralhos ligados (como o do SENAI) não são editados por texto, para
  não perder as ligações.

### Levar o mapa para um palácio

Na tela do mapa, **Levar o mapa para um palácio** (ou **Levar este ramo...**, se
você entrou num ramo; também há o atalho no painel do tópico, nos cartões do
Kanban e na Lista). O app mostra o que vai acontecer **antes** de criar:

- **Cada grupo de tópicos vira um baralho**, na ordem do mapa. Se o tópico já é
  um baralho (como no mapa do SENAI), o app usa o que já existe.
- **Cada baralho é ancorado no seu palácio**: o 1º tópico no 1º lugar, o 2º no
  2º, e assim por diante. Você escolhe um palácio que já tem ou cria um novo
  digitando os lugares.
- **Os lugares são seus.** O app nunca transforma um tópico em lugar, porque o
  método funciona com espaços reais que você conhece. Os "lugares provisórios"
  (Lugar 1, 2, 3...) servem só para começar; troque depois em Palácios.
- **Cada item ganha uma cena sugerida**, que você revisa em Ancorar: a cena que
  você mesmo inventa gruda mais. Dá para desligar as sugestões.
- Se faltarem lugares, o app avisa e oferece **completar com lugares novos**.
- Os tópicos do mapa passam a apontar para os baralhos criados, então repetir a
  conversão não duplica nada. Mapas com baralhos ligados não são editados por texto.

### Conteúdo pronto: prova teórica de trânsito (SP)

Além do conteúdo do SENAI, o app traz o **mapa "Prova teórica de trânsito ·
DETRAN-SP"**: 5 ramos (a prova, legislação de trânsito, direção defensiva,
primeiros socorros, meio ambiente e cidadania), **30 baralhos e 168 itens**, todos
ligados ao mapa. Cada baralho tem no máximo 8 itens, para caber nos seus palácios,
e cada item vem com uma palavra-chave concreta para as cenas sugeridas.

Para memorizar: abra o mapa, use **Levar este ramo para um palácio** e escolha um
palácio seu. A pesquisa que embasa o conteúdo está em
[`docs/prova-teorica-transito-sp.md`](docs/prova-teorica-transito-sp.md), com as
fontes e a lista do que deve ser **conferido no Detran-SP** (nota mínima, tempo,
taxas). Em dezembro de 2025 a nota mínima caiu de 21 para 20 acertos em 30.
**Não use o app como única fonte**: confirme as regras vigentes antes da prova.

O app já vem com o conteúdo do **mapa SENAI 106-2026 (Eletroeletrônica e
Automação)**:

- um mapa mental com 6 áreas, 19 baralhos e 92 tópicos;
- os 19 baralhos, de NR-10 e proteções a CLP, sensores, PID, portas lógicas e fórmulas;
- três palácios: *Minha oficina*, *Minha casa (AJUSTAR)* e *Trajeto até a escola
  (AJUSTAR)*. Os dois últimos são modelos: troque os lugares pelos seus;
- o NR-10 ancorado na oficina: a desenergização na ida (da porta para a
  impressora) e a reenergização na volta (da impressora para o quadro de luz).

Quem já usava o app recebe o conteúdo novo ao abrir a versão nova, sem
duplicar o que já tinha e sem perder o histórico de revisão.

### Repetição espaçada

Caixas de Leitner com intervalos de 1, 3, 7, 16 e 35 dias.

- **Errei**: volta para a caixa 1 e revisa no mesmo dia.
- **Difícil**: mantém a caixa.
- **Fácil**: avança uma caixa.

O percurso sempre passa por todos os lugares, em ordem. Só os itens vencidos
("Revisão de hoje") mudam de caixa; os outros contam como treino.

### Entregar baralhos aos alunos

1. Na tela **Baralhos**, toque em **Exportar** e mande o arquivo
   `.baralho.json` pelo WhatsApp, pelo Classroom etc.
2. O aluno abre o app, toca em **Importar baralho (.json)** e escolhe o arquivo.
3. Ele ancora o baralho no **palácio dele** (quarto, casa, caminho da escola).

O arquivo leva só o baralho e as palavras-chave, nunca o seu palácio nem as suas cenas.

### Simulado

A seção **Simulado** treina para a prova teórica de trânsito de SP: 113 questões
de estudo em 4 temas, com explicação e link para o baralho do assunto.

- **Completo:** 30 questões, 60 minutos, 20 acertos para aprovar, resultado só no fim.
- **Treino:** escolha o tema e a quantidade; a explicação aparece após cada resposta.
- Alternativas embaralhadas a cada tentativa; o cronômetro continua se você fechar o app.
- "Treinar as que errei" refaz só as questões erradas.

As questões são de estudo, não as da prova oficial. Confira as regras vigentes no Detran-SP.

## Estrutura

```
index.html             casca do app e navegação
manifest.webmanifest   manifesto do PWA
sw.js                  service worker (pré-cache, funciona offline)
css/estilo.css         estilos, tema claro e escuro
js/app.js              roteamento por hash e inicialização
js/storage.js          camada de persistência (localStorage hoje, Firestore depois)
js/srs.js              caixas de Leitner
js/mapaviz.js          geometria dos mapas (mental, árvore, blocos), sem DOM
js/importar.js         lê arquivos (Word, PowerPoint, texto...) e monta a estrutura do mapa
js/conversao.js        leva um ramo do mapa para um palácio (baralhos + ancoragem)
js/semente.js          aplica a semente nova sem duplicar o que já existe
js/mnemonic.js         gerador de cenas por template
js/efeitos.js          efeitos de texto do modo filme (por sentido da palavra)
js/cenario.js          palco ilustrado do modo filme (objetos desenhados + ações)
js/ui/                 uma tela por módulo (mapas, palacios, baralhos, ancorar, percurso, filme)
data/seed.json         dados semente da primeira execução
assets/icons/          ícones do PWA
```

Ao mudar qualquer arquivo do app, aumente a constante `VERSAO` em `sw.js`.
Sem isso, os aparelhos que já instalaram continuam usando a versão em cache.

## O que foi verificado

Um roteiro automatizado no Chromium, numa tela de 360 px, verificou:

- o fluxo completo: criar palácio (reordenando por botão, teclado e arraste),
  criar baralho, ancorar com sugestões, percorrer, autoavaliar e repercorrer os erros;
- o modo filme: efeitos aplicados, pausa segurando a parada, navegação por
  botões e setas, tela final, e as caixas de revisão intactas depois do filme;
- as caixas de Leitner gravadas corretamente;
- os dados persistindo após recarregar a página;
- exportação e importação de baralho;
- a revisão funcionando com a rede desligada;
- o tema escuro;
- nenhuma rolagem horizontal e nenhum erro ou aviso no console.

**Não foi testada** a instalação num Android real. Os requisitos de
instalabilidade estão atendidos (manifesto, ícones 192/512, service worker),
mas o teste final no aparelho fica a cargo de quem publicar.

## O que ficou de fora do MVP

- **PDF e formatos antigos do Office** (.doc, .ppt, .odt): não são lidos. Salve
  como Word (.docx), PowerPoint (.pptx) ou texto (.txt).
- **Outros tipos de mapa**, candidatos para a próxima rodada: fluxograma ou
  sequência (bom para etapas em ordem, como o NR-10), espinha de peixe, anéis
  (sunburst), linha do tempo e mapa conceitual com ligações nomeadas.
- **Percorrer o palácio ao contrário.** O percurso sempre anda da porta para a
  impressora. Por isso a reenergização da semente, ancorada na volta, aparece
  na revisão em ordem inversa (passo 5 primeiro).

- **Foto do palácio com pontos tocáveis.** O campo `fotoURL` já existe no
  modelo, sempre `null` por enquanto.
- **Login e sincronização entre aparelhos.** Os dados ficam só neste navegador:
  limpar os dados do site apaga os palácios.
- **Backup completo.** Hoje só exporta baralhos, não palácios, cenas nem histórico.
- **Compartilhar por link** e uma biblioteca de baralhos do professor.
- **Sugestões de cena por modelo de linguagem.** O gerador atual é por template
  e às vezes produz frases estranhas; edite à vontade.
- Estatísticas de longo prazo. Gamificação, ranking e streak estão fora de
  propósito e não entram em nenhuma versão.

## Roadmap

### V2 — espaço real e nuvem

- Foto do ambiente com pontos tocáveis (lugares posicionados na imagem), com
  upload para o Firebase Storage.
- Login com Firebase Auth e dados no Firestore, trocando só `js/storage.js`.
- Baralhos publicados pelo professor, que os alunos importam por link ou código.
- Backup e restauração de todos os dados em arquivo.

### V3 — assistência inteligente

- `sugerir(item, locus)` passa a chamar um modelo de linguagem, com a mesma
  interface e o gerador por template como alternativa offline.
- Sugestão de palavra-chave melhor para itens abstratos.
- Painel do professor para ver quais baralhos e itens a turma mais erra
  (agregado, sem ranking).
