/**
 * mapaviz.js — geometria dos mapas mentais (sem DOM, testável no Node).
 *
 * Recebe a árvore do mapa ({ id, texto, filhos, baralhoId? }) e calcula onde
 * cada nó vai ficar em cada visualização:
 *   - layoutMental: raiz no centro, ramos para os dois lados, ligações curvas;
 *   - layoutArvore: organograma, com os ramos em colunas e os descendentes
 *     empilhados embaixo de cada um;
 *   - treemap: retângulos proporcionais ao número de tópicos.
 *
 * Só um ramo "aberto" mostra os filhos (conjunto `expandidos`); a raiz do que
 * está sendo mostrado está sempre aberta. A ORDEM dos filhos é dado e é
 * respeitada em todas as visualizações.
 *
 * Convenção das caixas: x é a borda esquerda e y o CENTRO vertical.
 */

export const NUM_CORES = 6;

// ---------- Texto ----------

/** Medidor aproximado, usado no Node. No navegador entra um medidor de canvas. */
export const medidorAproximado = (texto, fonte, negrito = false) =>
  texto.length * fonte * (negrito ? 0.6 : 0.54);

/** Quebra o texto em linhas de até `larguraMax` px; corta com "…" se passar de `maxLinhas`. */
export function quebrar(texto, larguraMax, medir, maxLinhas = 4) {
  const palavras = texto.trim().split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = '';
  for (const palavra of palavras) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (!atual || medir(tentativa) <= larguraMax) atual = tentativa;
    else { linhas.push(atual); atual = palavra; }
  }
  if (atual) linhas.push(atual);
  if (linhas.length <= maxLinhas) return linhas;
  const cortadas = linhas.slice(0, maxLinhas);
  let ultima = cortadas[maxLinhas - 1];
  while (ultima.length > 1 && medir(`${ultima}…`) > larguraMax) ultima = ultima.slice(0, -1);
  cortadas[maxLinhas - 1] = `${ultima.trimEnd()}…`;
  return cortadas;
}

/** Estilo de cada nível: 0 = raiz, 1 = ramos principais, 2 = sub-ramos, 3+ = folhas. */
const ESTILOS = [
  { fonte: 17, negrito: true, padX: 14, padY: 10, maxW: 170, maxLinhas: 3 },
  { fonte: 15, negrito: true, padX: 13, padY: 9, maxW: 146, maxLinhas: 3 },
  { fonte: 13.5, negrito: true, padX: 12, padY: 8, maxW: 200, maxLinhas: 3 },
  { fonte: 13, negrito: false, padX: 11, padY: 7, maxW: 220, maxLinhas: 4 },
];
export const estiloDoNivel = (nivel) => ESTILOS[Math.min(nivel, 3)];
export const ALTURA_LINHA = 1.3;

export function medirNo(no, nivel, medirTexto, { prefixo = '', larguraFixa = null } = {}) {
  const e = estiloDoNivel(nivel);
  const medir = (t) => medirTexto(t, e.fonte, e.negrito);
  const texto = prefixo + no.texto.trim().replace(/\s+/g, ' ');
  const linhas = quebrar(texto, (larguraFixa ?? e.maxW) - 2 * e.padX, medir, e.maxLinhas);
  const maior = Math.max(0, ...linhas.map(medir));
  return {
    linhas,
    w: larguraFixa ?? Math.ceil(Math.max(maior + 2 * e.padX, 48)),
    h: Math.ceil(linhas.length * e.fonte * ALTURA_LINHA + 2 * e.padY),
    fonte: e.fonte,
    padX: e.padX,
    truncado: linhas.join(' ') !== texto,
  };
}

// ---------- Árvore do mapa ----------

export function contarFolhas(no) {
  return no.filhos?.length ? no.filhos.reduce((soma, f) => soma + contarFolhas(f), 0) : 1;
}

/** Do nó raiz até o nó `id`, ou null. */
export function caminhoAte(raiz, id, acumulado = []) {
  const atual = [...acumulado, raiz];
  if (raiz.id === id) return atual;
  for (const filho of raiz.filhos ?? []) {
    const achado = caminhoAte(filho, id, atual);
    if (achado) return achado;
  }
  return null;
}

/** O mapa tem nós ligados a baralhos ou itens? Se tiver, não pode ser editado como texto. */
export function temVinculos(no) {
  return Boolean(no.baralhoId || no.itemId || (no.filhos ?? []).some(temVinculos));
}

/** Ids de todos os nós com filhos abaixo de `no` (para "abrir tudo"). */
export function idsComFilhos(no, saida = new Set()) {
  for (const filho of no.filhos ?? []) {
    if (filho.filhos?.length) saida.add(filho.id);
    idsComFilhos(filho, saida);
  }
  return saida;
}

/** Cor (1..NUM_CORES) do ramo principal do mapa que contém o caminho, ou 0 se for a raiz. */
export function corDoCaminho(caminho) {
  if (!caminho || caminho.length < 2) return 0;
  const indice = caminho[0].filhos.findIndex((f) => f.id === caminho[1].id);
  return (indice % NUM_CORES) + 1;
}

/**
 * Monta a árvore VISÍVEL com as medidas de cada nó.
 *   opcoes.corFoco      cor herdada quando o mapa está focado num ramo (0 = uma cor por filho)
 *   opcoes.larguraFixa  (nivel) => px | null
 * Filhos de um baralho (nó com baralhoId) são ordenados e levam número.
 */
export function arvoreVisivel(raiz, expandidos, medirTexto, { corFoco = 0, larguraFixa = null } = {}) {
  function construir(no, nivel, cor, numero) {
    const filhos = no.filhos ?? [];
    const medidas = medirNo(no, nivel, medirTexto, {
      prefixo: numero ? `${numero}. ` : '',
      larguraFixa: larguraFixa?.(nivel) ?? null,
    });
    const aberto = nivel === 0 || expandidos.has(no.id);
    const n = {
      no, id: no.id, nivel, cor, ...medidas,
      temFilhos: filhos.length > 0, qtdFilhos: filhos.length, aberto,
      filhos: [], x: 0, y: 0, lado: 1, sub: 0,
    };
    if (aberto && filhos.length) {
      const ordenado = Boolean(no.baralhoId);
      n.filhos = filhos.map((f, i) => construir(
        f, nivel + 1,
        nivel === 0 ? (corFoco || (i % NUM_CORES) + 1) : cor,
        ordenado ? i + 1 : 0,
      ));
    }
    return n;
  }
  return construir(raiz, 0, 0, 0);
}

function listar(n, saida = []) {
  saida.push(n);
  n.filhos.forEach((f) => listar(f, saida));
  return saida;
}

function caixaDos(nos, folga) {
  const xs = nos.flatMap((n) => [n.x, n.x + n.w]);
  const ys = nos.flatMap((n) => [n.y - n.h / 2, n.y + n.h / 2]);
  const x = Math.min(...xs) - folga;
  const y = Math.min(...ys) - folga;
  return { x, y, w: Math.max(...xs) + folga - x, h: Math.max(...ys) + folga - y };
}

// ---------- Mapa mental (bilateral) ----------

const GAP_H = 44;
const GAP_RAIZ = 30;
const GAP_V = 10;

export function layoutMental(raiz) {
  const calcular = (n) => {
    const filhos = n.filhos.reduce((soma, f) => soma + calcular(f), 0);
    n.sub = Math.max(n.h + GAP_V, filhos);
    return n.sub;
  };
  calcular(raiz);

  function colocar(n, borda, topo, lado) {
    n.lado = lado;
    n.x = lado === 1 ? borda : borda - n.w;
    n.y = topo + n.sub / 2;
    const soma = n.filhos.reduce((s, f) => s + f.sub, 0);
    let t = n.y - soma / 2;
    for (const filho of n.filhos) {
      colocar(filho, lado === 1 ? n.x + n.w + GAP_H : n.x - GAP_H, t, lado);
      t += filho.sub;
    }
  }

  raiz.x = -raiz.w / 2;
  raiz.y = 0;

  // Os primeiros ramos vão para a direita e o resto para a esquerda, no sentido
  // horário: a esquerda é lida de baixo para cima.
  const total = raiz.filhos.reduce((s, f) => s + f.sub, 0);
  let acumulado = 0;
  const direita = [];
  const esquerda = [];
  for (const filho of raiz.filhos) {
    if (!direita.length || acumulado + filho.sub / 2 <= total / 2) { direita.push(filho); acumulado += filho.sub; }
    else esquerda.push(filho);
  }
  const empilhar = (lista, borda, lado) => {
    const soma = lista.reduce((s, f) => s + f.sub, 0);
    let t = -soma / 2;
    for (const filho of lista) { colocar(filho, borda, t, lado); t += filho.sub; }
  };
  empilhar(direita, raiz.x + raiz.w + GAP_RAIZ, 1);
  empilhar([...esquerda].reverse(), raiz.x - GAP_RAIZ, -1);

  const nos = listar(raiz);
  const ligacoes = [];
  for (const pai of nos) {
    for (const filho of pai.filhos) {
      const x1 = filho.lado === 1 ? pai.x + pai.w : pai.x;
      const x2 = filho.lado === 1 ? filho.x : filho.x + filho.w;
      const xm = (x1 + x2) / 2;
      ligacoes.push({
        id: filho.id, cor: filho.cor, nivel: filho.nivel,
        d: `M${x1} ${pai.y}C${xm} ${pai.y} ${xm} ${filho.y} ${x2} ${filho.y}`,
      });
    }
  }
  return { nos, ligacoes, caixa: caixaDos(nos, 14), centro: { x: 0, y: 0 } };
}

// ---------- Árvore (organograma com colunas) ----------

export const ARVORE = { COLUNA: 196, GAP_COL: 16, RECUO: 18, GAP_PILHA: 8, BARRAMENTO: 34 };

/** Largura fixa de cada nível: a raiz é livre e cada nível mais fundo recua um pouco. */
export const larguraArvore = (nivel) =>
  (nivel === 0 ? null : Math.max(120, ARVORE.COLUNA - ARVORE.RECUO * (nivel - 1)));

export function layoutArvore(raiz) {
  const { COLUNA, GAP_COL, RECUO, GAP_PILHA, BARRAMENTO } = ARVORE;
  const colunas = raiz.filhos;
  const larguraColunas = colunas.length ? colunas.length * COLUNA + (colunas.length - 1) * GAP_COL : 0;
  const largura = Math.max(larguraColunas, raiz.w);
  const deslocamento = (largura - larguraColunas) / 2;

  raiz.x = (largura - raiz.w) / 2;
  raiz.y = raiz.h / 2;
  const topo = raiz.h + (colunas.length ? BARRAMENTO : 0);
  const ligacoes = [];

  const baralhar = [];
  colunas.forEach((coluna, i) => {
    coluna.x = deslocamento + i * (COLUNA + GAP_COL);
    coluna.y = topo + coluna.h / 2;
    let cursor = topo + coluna.h + GAP_PILHA;
    const trechos = [];
    const empilhar = (pai, profundidade) => {
      if (!pai.filhos.length) return;
      const tronco = pai.x + 9;
      let ultimo = pai.y;
      for (const filho of pai.filhos) {
        filho.x = coluna.x + RECUO * profundidade;
        filho.y = cursor + filho.h / 2;
        cursor += filho.h + GAP_PILHA;
        ultimo = filho.y;
        trechos.push(`M${tronco} ${filho.y}H${filho.x}`);
        empilhar(filho, profundidade + 1);
      }
      trechos.push(`M${tronco} ${pai.y + pai.h / 2}V${ultimo}`);
    };
    empilhar(coluna, 1);
    if (trechos.length) ligacoes.push({ id: coluna.id, cor: coluna.cor, nivel: 2, d: trechos.join('') });
    baralhar.push(coluna);
  });

  if (colunas.length) {
    const barra = topo - BARRAMENTO / 2;
    const centro = (c) => c.x + c.w / 2;
    let tronco = `M${raiz.x + raiz.w / 2} ${raiz.h}V${barra}`;
    if (colunas.length > 1) tronco += `M${centro(colunas[0])} ${barra}H${centro(colunas.at(-1))}`;
    ligacoes.unshift({ id: raiz.id, cor: 0, nivel: 1, d: tronco });
    for (const c of colunas) {
      ligacoes.push({ id: `${c.id}:queda`, cor: c.cor, nivel: 1, d: `M${centro(c)} ${barra}V${topo}` });
    }
  }

  const nos = listar(raiz);
  return { nos, ligacoes, caixa: caixaDos(nos, 20), centro: { x: raiz.x + raiz.w / 2, y: raiz.y } };
}

// ---------- Blocos (treemap) ----------

/**
 * Treemap "squarified" que MANTÉM a ordem dos itens. Cada item é { valor, ... };
 * devolve { item, x, y, w, h } preenchendo larg × alt.
 */
export function treemap(itens, larg, alt) {
  const total = itens.reduce((s, i) => s + i.valor, 0) || 1;
  const fila = itens.map((item) => ({ item, a: (Math.max(item.valor, 0.0001) / total) * larg * alt }));
  const saida = [];
  let r = { x: 0, y: 0, w: larg, h: alt };
  let linha = [];

  const pior = (lin, lado) => {
    const soma = lin.reduce((s, i) => s + i.a, 0);
    const maior = Math.max(...lin.map((i) => i.a));
    const menor = Math.min(...lin.map((i) => i.a));
    return Math.max((lado * lado * maior) / (soma * soma), (soma * soma) / (lado * lado * menor));
  };
  const fechar = () => {
    const soma = linha.reduce((s, i) => s + i.a, 0);
    if (r.w >= r.h) {
      const fw = soma / r.h;
      let y = r.y;
      for (const i of linha) { const hh = i.a / fw; saida.push({ item: i.item, x: r.x, y, w: fw, h: hh }); y += hh; }
      r = { x: r.x + fw, y: r.y, w: r.w - fw, h: r.h };
    } else {
      const fh = soma / r.w;
      let x = r.x;
      for (const i of linha) { const ww = i.a / fh; saida.push({ item: i.item, x, y: r.y, w: ww, h: fh }); x += ww; }
      r = { x: r.x, y: r.y + fh, w: r.w, h: r.h - fh };
    }
    linha = [];
  };

  for (const entrada of fila) {
    const lado = Math.min(r.w, r.h);
    if (!linha.length || pior([...linha, entrada], lado) <= pior(linha, lado)) linha.push(entrada);
    else { fechar(); linha.push(entrada); }
  }
  if (linha.length) fechar();
  return saida;
}
