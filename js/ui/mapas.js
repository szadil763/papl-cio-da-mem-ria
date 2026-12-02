/**
 * ui/mapas.js — tela Mapas: mapas mentais do conteúdo.
 *
 *   #/mapas                           lista dos mapas
 *   #/mapas/:id[/:visao[/:focoId]]    um mapa: mental | arvore | kanban | blocos | lista
 *
 * Um mapa é uma árvore: tema central → ramos → sub-ramos → folhas. A ORDEM
 * dos filhos é dado (como a ordem dos lugares de um palácio), porque é ela
 * que vai guiar a conversão futura de mapa em palácio + baralhos.
 *
 * Cada visualização mostra o mesmo mapa de um jeito. Tocar num tópico abre e
 * fecha seus ramos; "Ver só este ramo" entra nele e o mostra como um mapa
 * próprio (o caminho no topo volta). A visão e o ramo ficam na URL (sem
 * disparar nova navegação) e o conjunto de tópicos abertos é compartilhado.
 */

import * as db from '../storage.js';
import { h, titulo, vazio, naoEncontrado, plural, anunciar, confirmar } from './comum.js';
import { caminhoAte, idsComFilhos, corDoCaminho, temVinculos, NUM_CORES } from '../mapaviz.js';
import * as novoMapa from './mapas-novo.js';
import * as paraPalacio from './mapas-palacio.js';
import {
  criarMedidor, icone, desenharSvg, desenharKanban, desenharBlocos, desenharLista, desenharDetalhe,
} from './mapas-visoes.js';

const VISOES = [
  { id: 'mental', rotulo: 'Mental', dica: 'Toque num tópico para abrir ou fechar. Role para andar pelo mapa.' },
  { id: 'arvore', rotulo: 'Árvore', dica: 'Organograma. Toque num tópico para abrir ou fechar.' },
  { id: 'kanban', rotulo: 'Kanban', dica: 'Uma coluna por ramo. Toque num cartão para abrir.' },
  { id: 'blocos', rotulo: 'Blocos', dica: 'O tamanho mostra quantos tópicos há. Toque para entrar.' },
  { id: 'lista', rotulo: 'Lista', dica: 'Lista recolhível, ótima para leitor de tela.' },
];
const COM_PAINEL = new Set(['mental', 'arvore', 'blocos']);
const ESCALA_MIN = 0.25;
const ESCALA_MAX = 2.2;
const limitar = (v, min, max) => Math.min(max, Math.max(min, v));

export async function render(raiz, [id, visao, foco]) {
  if (id === 'novo') return novoMapa.render(raiz, null);
  if (id === 'palacio' && visao) return paraPalacio.render(raiz, visao, foco);
  if (id === 'editar' && visao) return novoMapa.render(raiz, visao);
  if (id) return verMapa(raiz, id, visao, foco);
  return lista(raiz);
}

function contar(no) {
  let nos = 0;
  let folhas = 0;
  (function andar(n) {
    nos += 1;
    if (!n.filhos?.length) folhas += 1;
    n.filhos?.forEach(andar);
  })(no);
  return { nos, folhas };
}

// ---------- Lista de mapas ----------

async function lista(raiz) {
  const mapas = (await db.listar('mapas'))
    .sort((a, b) => (a.criadoEm ?? '').localeCompare(b.criadoEm ?? ''));

  const novo = h('a', { class: 'botao', href: '#/mapas/novo' }, '+ Novo mapa');
  raiz.append(
    h('div', { class: 'cabecalho-secao' }, titulo('Mapas mentais'), novo),
    h('p', { class: 'dica' },
      'O mapa organiza o conteúdo em ramos, do tema central até os detalhes. ',
      'Crie o seu a partir de arquivos (Word, PowerPoint, texto...), veja de cinco jeitos e leve cada baralho para um palácio.'),
  );

  const semMapas = () => vazio('Nenhum mapa mental ainda.', h('a', { class: 'botao', href: '#/mapas/novo' }, 'Criar a partir de arquivos'));
  if (!mapas.length) {
    raiz.append(semMapas());
    return;
  }

  const ul = h('ul', { class: 'cartoes' }, mapas.map((m) => {
    const ramos = m.raiz?.filhos ?? [];
    const { folhas } = contar(m.raiz);
    const href = `#/mapas/${encodeURIComponent(m.id)}`;
    const card = h('li', { class: 'cartao' },
      h('h2', {}, h('a', { href }, m.nome)),
      h('p', { class: 'meta' }, `${plural(ramos.length, 'ramo', 'ramos')} · ${plural(folhas, 'tópico', 'tópicos')}`),
      h('ul', { class: 'trilha trilha-ramos', 'aria-label': `Ramos de ${m.nome}` },
        ramos.slice(0, 12).map((r, i) => h('li', { 'data-cor': (i % NUM_CORES) + 1 }, h('span', {}, r.texto.length > 36 ? `${r.texto.slice(0, 35)}…` : r.texto)))),
      h('div', { class: 'acoes' },
        h('a', { class: 'botao', href }, 'Abrir mapa'),
        temVinculos(m.raiz) ? null : h('a', { class: 'botao secundario', href: `#/mapas/editar/${encodeURIComponent(m.id)}` }, 'Editar texto'),
        h('button', {
          type: 'button', class: 'botao perigo', 'aria-label': `Apagar o mapa ${m.nome}`,
          onclick: async () => {
            const ok = await confirmar(`O mapa “${m.nome}” será apagado. Os baralhos e palácios não são afetados.`,
              { tituloDialogo: 'Apagar mapa?', ok: 'Apagar', perigo: true });
            if (!ok) return;
            await db.remover('mapas', m.id);
            card.remove();
            anunciar('Mapa apagado.');
            if (!ul.children.length) ul.replaceWith(semMapas());
            novo.focus();
          },
        }, 'Apagar')));
    return card;
  }));
  raiz.append(ul);
}

// ---------- Um mapa ----------

async function verMapa(raiz, id, visaoParam, focoParam) {
  const mapa = await db.obter('mapas', id);
  if (!mapa) return naoEncontrado(raiz, 'Mapa', '#/mapas');
  const baralhos = new Map((await db.listar('baralhos')).map((b) => [b.id, b]));
  const { folhas } = contar(mapa.raiz);

  const estado = {
    visao: VISOES.some((v) => v.id === visaoParam) ? visaoParam : 'mental',
    focoId: focoParam && caminhoAte(mapa.raiz, focoParam) ? focoParam : mapa.raiz.id,
    expandidos: new Set(),
    selecionado: null,
    escala: 1,
  };
  const medir = criarMedidor();
  let cena = null; // { tipo, quadro, svg, lay, visiveis, inicializada }
  let larguraAnterior = 0;

  const ehSvg = () => estado.visao === 'mental' || estado.visao === 'arvore';
  const caminhoDoFoco = () => caminhoAte(mapa.raiz, estado.focoId);
  const acharPorId = (pai, id2) => [...pai.querySelectorAll('[data-id]')].find((e) => e.dataset.id === id2);

  // ----- Peças fixas da tela -----
  const botoesVisao = VISOES.map((v) => h('button', {
    type: 'button', class: 'mv-visao', 'aria-pressed': 'false', 'data-visao': v.id,
    onclick: () => mudarVisao(v.id),
  }, icone(v.id), h('span', {}, v.rotulo)));
  const dica = h('p', { class: 'dica mv-dica' });
  const trilha = h('nav', { class: 'mv-caminho', 'aria-label': 'Caminho no mapa' });
  const botaoAbrir = h('button', { type: 'button', class: 'botao secundario', onclick: abrirTudo }, 'Abrir tudo');
  const botaoRecolher = h('button', { type: 'button', class: 'botao secundario', onclick: recolher }, 'Recolher');
  const zoom = h('div', { class: 'mv-zoom', role: 'group', 'aria-label': 'Zoom do mapa' },
    h('button', { type: 'button', class: 'botao secundario', 'aria-label': 'Diminuir', onclick: () => zoomPor(1 / 1.25) }, '−'),
    h('button', { type: 'button', class: 'botao secundario', 'aria-label': 'Ajustar à tela', title: 'Ajustar à tela', onclick: ajustar }, icone('ajustar')),
    h('button', { type: 'button', class: 'botao secundario', 'aria-label': 'Aumentar', onclick: () => zoomPor(1.25) }, '+'));
  const botaoPalacio = h('a', { class: 'botao', href: '#/mapas' }, 'Levar para um palácio');
  const area = h('div', { class: 'mv-area', tabindex: '-1' });
  const painel = h('div', { class: 'mv-painel' });

  // ----- Estado compartilhado com as visões -----
  function criarCtx() {
    const caminho = caminhoDoFoco();
    return {
      mapaId: mapa.id, foco: caminho.at(-1), corFoco: corDoCaminho(caminho),
      expandidos: estado.expandidos, selecionado: estado.selecionado,
      baralhos, medir, aoClicar, focar, selecionar, anunciar,
    };
  }

  function sincronizarHash() {
    const partes = ['#/mapas', encodeURIComponent(mapa.id), estado.visao];
    if (estado.focoId !== mapa.raiz.id) partes.push(encodeURIComponent(estado.focoId));
    history.replaceState(null, '', partes.join('/'));
  }

  // ----- Ações -----
  function mudarVisao(visao) {
    if (visao === estado.visao) return;
    estado.visao = visao;
    cena = null;
    sincronizarHash();
    desenhar();
    anunciar(`Visualização ${VISOES.find((v) => v.id === visao).rotulo}.`);
  }

  function focar(idNo) {
    const caminho = caminhoAte(mapa.raiz, idNo);
    if (!caminho) return;
    estado.focoId = idNo;
    estado.selecionado = null;
    cena = null;
    sincronizarHash();
    desenhar();
    area.focus({ preventScroll: true });
    anunciar(`Mostrando só ${caminho.at(-1).texto}.`);
  }

  function selecionar(idNo) {
    estado.selecionado = idNo;
    area.querySelectorAll('.sel').forEach((e) => e.classList.remove('sel'));
    acharPorId(area, idNo)?.classList.add('sel');
    desenharPainel();
  }

  function aoClicar(idNo) {
    const caminho = caminhoAte(mapa.raiz, idNo);
    if (!caminho) return;
    const no = caminho.at(-1);
    let abreAgora = false;
    estado.selecionado = idNo;
    if (no.filhos?.length && idNo !== estado.focoId) {
      const abre = !estado.expandidos.has(idNo);
      abreAgora = abre;
      if (abre) estado.expandidos.add(idNo); else estado.expandidos.delete(idNo);
      anunciar(`${no.texto} ${abre ? 'aberto' : 'fechado'}.`);
    } else {
      anunciar(no.texto);
    }
    desenhar(idNo, abreAgora);
    // A tela foi redesenhada: devolve o foco do teclado ao mesmo tópico.
    const novo = cena && acharPorId(cena.svg, idNo);
    novo?.focus({ preventScroll: true });
  }

  function abrirTudo() {
    idsComFilhos(caminhoDoFoco().at(-1)).forEach((i) => estado.expandidos.add(i));
    desenhar();
    if (cena) {
      // Mapa aberto: ajusta o zoom para caber, sem ficar minúsculo, e volta ao centro.
      const { caixa } = cena.lay;
      estado.escala = limitar(Math.min(area.clientWidth / caixa.w, (window.innerHeight * 0.7) / caixa.h), 0.45, 1);
      aplicarEscala();
      centrarRaiz();
    }
    anunciar('Todos os ramos abertos.');
  }

  function recolher() {
    estado.expandidos.clear();
    if (cena) cena.inicializada = false; // volta ao zoom e à posição iniciais
    desenhar();
    anunciar('Ramos recolhidos.');
  }

  // ----- Zoom e posição (visões em SVG) -----
  function aplicarEscala() {
    const { caixa } = cena.lay;
    cena.svg.setAttribute('width', String(Math.round(caixa.w * estado.escala)));
    cena.svg.setAttribute('height', String(Math.round(caixa.h * estado.escala)));
  }

  function centrarRaiz() {
    const { caixa, centro } = cena.lay;
    const q = cena.quadro;
    q.scrollLeft = (centro.x - caixa.x) * estado.escala - q.clientWidth / 2;
    q.scrollTop = estado.visao === 'mental' ? (centro.y - caixa.y) * estado.escala - q.clientHeight / 2 : 0;
  }

  function iniciarCena() {
    if (!cena || !area.clientWidth) return;
    estado.escala = limitar(area.clientWidth / cena.lay.caixa.w, 0.6, 1);
    aplicarEscala();
    centrarRaiz();
    cena.inicializada = true;
  }

  function zoomPor(fator) {
    if (!cena) return;
    const q = cena.quadro;
    const cx = (q.scrollLeft + q.clientWidth / 2) / estado.escala;
    const cy = (q.scrollTop + q.clientHeight / 2) / estado.escala;
    estado.escala = limitar(estado.escala * fator, ESCALA_MIN, ESCALA_MAX);
    aplicarEscala();
    q.scrollLeft = cx * estado.escala - q.clientWidth / 2;
    q.scrollTop = cy * estado.escala - q.clientHeight / 2;
  }

  function ajustar() {
    if (!cena) return;
    const { caixa } = cena.lay;
    estado.escala = limitar(Math.min(area.clientWidth / caixa.w, (window.innerHeight * 0.7) / caixa.h), ESCALA_MIN, 1.4);
    aplicarEscala();
    cena.quadro.scrollLeft = 0;
    cena.quadro.scrollTop = 0;
    anunciar('Mapa ajustado à tela.');
  }

  // ----- Desenho -----
  // Depois de abrir um ramo, leva a tela até onde os filhos apareceram.
  function revelarRamo(idNo) {
    const alvo = cena.lay.nos.find((n) => n.id === idNo);
    if (!alvo) return;
    const todos = [];
    (function andar(n) { todos.push(n); n.filhos.forEach(andar); })(alvo);
    const { caixa } = cena.lay;
    const q = cena.quadro;
    const e = estado.escala;
    const MARGEM = 12;
    const ajustarEixo = (min, max, pos, tam) => {
      const a = min * e;
      const b = max * e;
      if (b - a > tam - 2 * MARGEM) return pos; // não cabe: mantém o tópico onde estava
      if (b > pos + tam - MARGEM) return b - tam + MARGEM;
      if (a < pos + MARGEM) return a - MARGEM;
      return pos;
    };
    q.scrollLeft = ajustarEixo(Math.min(...todos.map((n) => n.x)) - caixa.x, Math.max(...todos.map((n) => n.x + n.w)) - caixa.x, q.scrollLeft, q.clientWidth);
    q.scrollTop = ajustarEixo(Math.min(...todos.map((n) => n.y - n.h / 2)) - caixa.y, Math.max(...todos.map((n) => n.y + n.h / 2)) - caixa.y, q.scrollTop, q.clientHeight);
  }

  function desenharSvgNaArea(ctx, idAncora, revelar = false) {
    const anterior = cena && cena.tipo === estado.visao ? cena : null;
    let ancora = null;
    if (anterior && idAncora) {
      const n = anterior.lay.nos.find((x) => x.id === idAncora);
      if (n) {
        ancora = {
          id: idAncora,
          sx: (n.x - anterior.lay.caixa.x) * estado.escala - anterior.quadro.scrollLeft,
          sy: (n.y - anterior.lay.caixa.y) * estado.escala - anterior.quadro.scrollTop,
        };
      }
    }
    const resultado = desenharSvg(estado.visao, ctx, estado.escala, anterior?.visiveis ?? null);
    let quadro = anterior?.quadro;
    if (!quadro) {
      quadro = h('div', { class: 'mv-quadro' });
      area.replaceChildren(quadro);
    }
    quadro.replaceChildren(resultado.svg);
    cena = {
      tipo: estado.visao, quadro, svg: resultado.svg, lay: resultado.lay,
      visiveis: resultado.visiveis, inicializada: anterior?.inicializada ?? false,
    };
    if (ancora) {
      // Mantém o tópico tocado no mesmo ponto da tela, mesmo que o mapa cresça.
      const n = cena.lay.nos.find((x) => x.id === ancora.id);
      if (n) {
        quadro.scrollLeft = (n.x - cena.lay.caixa.x) * estado.escala - ancora.sx;
        quadro.scrollTop = (n.y - cena.lay.caixa.y) * estado.escala - ancora.sy;
      }
      if (revelar) revelarRamo(ancora.id);
    } else if (!cena.inicializada) {
      iniciarCena();
    }
  }

  function desenharPainel() {
    painel.replaceChildren();
    if (!COM_PAINEL.has(estado.visao) || !estado.selecionado) return;
    const caminho = caminhoAte(mapa.raiz, estado.selecionado);
    if (caminho) painel.append(desenharDetalhe(criarCtx(), caminho.at(-1), caminho));
  }

  function atualizarControles() {
    botoesVisao.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.visao === estado.visao)));
    dica.textContent = VISOES.find((v) => v.id === estado.visao).dica;
    zoom.hidden = !ehSvg();
    botaoPalacio.href = `#/mapas/palacio/${encodeURIComponent(mapa.id)}/${encodeURIComponent(estado.focoId)}`;
    botaoPalacio.textContent = estado.focoId === mapa.raiz.id ? 'Levar o mapa para um palácio' : 'Levar este ramo para um palácio';
    botaoAbrir.hidden = botaoRecolher.hidden = estado.visao === 'blocos';

    const caminho = caminhoDoFoco();
    trilha.hidden = caminho.length < 2; // na raiz o caminho só repetiria o título
    trilha.replaceChildren(h('ol', { class: 'mv-migalhas' }, caminho.map((n, i) => h('li', {},
      i === caminho.length - 1
        ? h('span', { 'aria-current': 'location' }, n.texto)
        : h('button', { type: 'button', class: 'link-botao', onclick: () => focar(n.id) }, n.texto)))));
  }

  function desenhar(idAncora = null, revelar = false) {
    const ctx = criarCtx();
    atualizarControles();
    if (ehSvg()) {
      desenharSvgNaArea(ctx, idAncora, revelar);
    } else {
      cena = null;
      if (estado.visao === 'kanban') area.replaceChildren(desenharKanban(ctx));
      else if (estado.visao === 'lista') area.replaceChildren(desenharLista(ctx));
      else area.replaceChildren(area.clientWidth ? desenharBlocos(ctx, area.clientWidth) : '');
    }
    desenharPainel();
  }

  // O tamanho disponível só é conhecido depois que a tela entra na página.
  const observador = new ResizeObserver(() => {
    const largura = area.clientWidth;
    if (!largura || largura === larguraAnterior) return;
    larguraAnterior = largura;
    if (estado.visao === 'blocos') desenhar();
    else if (cena && !cena.inicializada) iniciarCena();
  });
  observador.observe(area);

  raiz.append(
    titulo(mapa.nome),
    h('p', { class: 'meta' }, `${plural(mapa.raiz.filhos?.length ?? 0, 'ramo', 'ramos')} · ${plural(folhas, 'tópico', 'tópicos')}`),
    h('div', { class: 'mv-visoes', role: 'group', 'aria-label': 'Visualização do mapa' }, botoesVisao),
    dica,
    trilha,
    h('div', { class: 'mv-ferramentas' }, botaoAbrir, botaoRecolher, zoom),
    area,
    painel,
    mapa.origem ? h('p', { class: 'meta', style: 'margin-top:1rem' }, `Origem: ${mapa.origem}`) : null,
    h('div', { class: 'acoes' },
      botaoPalacio,
      mapa.id === 'mapa-transito-sp' ? h('a', { class: 'botao secundario', href: '#/simulado' }, 'Fazer simulado') : null,
      h('a', { class: 'botao secundario', href: '#/mapas' }, 'Voltar aos mapas'),
      temVinculos(mapa.raiz) ? null : h('a', { class: 'botao secundario', href: `#/mapas/editar/${encodeURIComponent(mapa.id)}` }, 'Editar texto')),
  );

  desenhar();
  return () => observador.disconnect();
}
