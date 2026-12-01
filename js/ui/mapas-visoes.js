/**
 * ui/mapas-visoes.js — as visualizações do mapa mental.
 *
 *   desenharSvg('mental' | 'arvore')  SVG com nós que abrem e fecham
 *   desenharKanban                    colunas = ramos, cartões = sub-ramos
 *   desenharBlocos                    retângulos proporcionais (treemap)
 *   desenharLista                     lista recolhível (a mais acessível)
 *   desenharDetalhe                   painel do tópico selecionado
 *
 * Todas recebem o mesmo `ctx` (montado em mapas.js):
 *   foco          nó que está sendo mostrado como raiz
 *   corFoco       cor herdada do ramo quando se entra num sub-ramo (0 = uma por filho)
 *   expandidos    Set com os ids dos nós abertos (compartilhado entre as visões)
 *   selecionado   id do tópico selecionado
 *   baralhos      Map id → baralho
 *   medir         medidor de texto (canvas)
 *   aoClicar(id)  abre/fecha e seleciona        focar(id)  entra no ramo
 *   selecionar(id) só seleciona                 anunciar(texto)
 */

import { h, plural } from './comum.js';
import {
  arvoreVisivel, layoutMental, layoutArvore, larguraArvore, treemap,
  contarFolhas, NUM_CORES, ALTURA_LINHA,
} from '../mapaviz.js';

const NS = 'http://www.w3.org/2000/svg';

export function elSvg(tag, atributos = {}, ...filhos) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(atributos)) {
    if (v !== null && v !== undefined && v !== false) e.setAttribute(k, String(v));
  }
  e.append(...filhos.filter(Boolean));
  return e;
}

/** Medidor de texto exato (usa a mesma fonte da página). */
export function criarMedidor() {
  const canvas = document.createElement('canvas').getContext('2d');
  const familia = getComputedStyle(document.body).fontFamily;
  return (texto, fonte, negrito) => {
    canvas.font = `${negrito ? 700 : 400} ${fonte}px ${familia}`;
    return canvas.measureText(texto).width;
  };
}

// ---------- Ícones das visualizações ----------

const ICONES = {
  mental: [['circle', { cx: 12, cy: 12, r: 3 }], ['path', { d: 'M9.8 9.8 6 6.6M14.2 9.8 18 6.6M9.8 14.2 6 17.4M14.2 14.2 18 17.4' }],
    ['circle', { cx: 4.5, cy: 5.5, r: 1.6 }], ['circle', { cx: 19.5, cy: 5.5, r: 1.6 }], ['circle', { cx: 4.5, cy: 18.5, r: 1.6 }], ['circle', { cx: 19.5, cy: 18.5, r: 1.6 }]],
  arvore: [['rect', { x: 8.5, y: 3, width: 7, height: 4, rx: 1 }], ['path', { d: 'M12 7v3.5M5 10.5h14M5 10.5V14M12 10.5V14M19 10.5V14' }],
    ['rect', { x: 2.5, y: 14, width: 5, height: 4.5, rx: 1 }], ['rect', { x: 9.5, y: 14, width: 5, height: 4.5, rx: 1 }], ['rect', { x: 16.5, y: 14, width: 5, height: 4.5, rx: 1 }]],
  kanban: [['rect', { x: 3, y: 4, width: 5, height: 16, rx: 1.2 }], ['rect', { x: 9.5, y: 4, width: 5, height: 10, rx: 1.2 }], ['rect', { x: 16, y: 4, width: 5, height: 13, rx: 1.2 }]],
  blocos: [['rect', { x: 3, y: 3, width: 11, height: 11, rx: 1.2 }], ['rect', { x: 15.5, y: 3, width: 5.5, height: 6.5, rx: 1.2 }],
    ['rect', { x: 15.5, y: 11, width: 5.5, height: 10, rx: 1.2 }], ['rect', { x: 3, y: 15.5, width: 11, height: 5.5, rx: 1.2 }]],
  ajustar: [['path', { d: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5' }]],
  entrar: [['path', { d: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7' }]],
  lista: [['path', { d: 'M9 6h12M9 12h12M9 18h12' }], ['circle', { cx: 4.5, cy: 6, r: 1.3 }], ['circle', { cx: 4.5, cy: 12, r: 1.3 }], ['circle', { cx: 4.5, cy: 18, r: 1.3 }]],
};

export function icone(nome) {
  return elSvg('svg', { class: 'ic', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
    ...ICONES[nome].map(([tag, atributos]) => elSvg(tag, atributos)));
}

const hrefPalacio = (ctx, no) => `#/mapas/palacio/${encodeURIComponent(ctx.mapaId)}/${encodeURIComponent(no.id)}`;

const resumoDe = (no) => {
  const qtd = no.filhos?.length ?? 0;
  return no.baralhoId ? plural(qtd, 'item', 'itens') : plural(qtd, 'ramo', 'ramos');
};

// ---------- Mental e Árvore (SVG) ----------

export function desenharSvg(tipo, ctx, escala, visiveisAntes) {
  const mental = tipo === 'mental';
  const arv = arvoreVisivel(ctx.foco, ctx.expandidos, ctx.medir, {
    corFoco: ctx.corFoco,
    larguraFixa: mental ? null : larguraArvore,
  });
  const lay = mental ? layoutMental(arv) : layoutArvore(arv);
  const { caixa } = lay;
  const visiveis = new Set(lay.nos.map((n) => n.id));
  const novo = (id) => Boolean(visiveisAntes) && !visiveisAntes.has(id);

  const svg = elSvg('svg', {
    class: `mv-svg mv-${tipo}`,
    viewBox: `${caixa.x} ${caixa.y} ${caixa.w} ${caixa.h}`,
    width: Math.round(caixa.w * escala),
    height: Math.round(caixa.h * escala),
    role: 'group',
    'aria-label': `Mapa ${mental ? 'mental' : 'em árvore'} de ${ctx.foco.texto}`,
  });

  svg.append(elSvg('g', { class: 'mv-ligacoes' }, ...lay.ligacoes.map((l) =>
    elSvg('path', { d: l.d, class: `lig c${l.cor} l${Math.min(l.nivel, 3)}${novo(l.id.replace(':queda', '')) ? ' novo' : ''}` }))));

  const nos = elSvg('g', { class: 'mv-nos' });
  for (const n of lay.nos) {
    const classes = ['mv-no', `n${Math.min(n.nivel, 3)}`, `c${n.cor}`];
    if (n.temFilhos && n.nivel > 0) classes.push('pai');
    if (ctx.selecionado === n.id) classes.push('sel');
    if (novo(n.id)) classes.push('novo');

    const rotulo = n.temFilhos && n.nivel > 0
      ? `${n.no.texto}, ${resumoDe(n.no)}, ${n.aberto ? 'aberto' : 'fechado'}`
      : n.no.texto;
    const g = elSvg('g', {
      class: classes.join(' '), tabindex: 0, role: 'button', 'data-id': n.id,
      'aria-label': rotulo, 'aria-expanded': n.temFilhos && n.nivel > 0 ? String(n.aberto) : null,
    });

    g.append(elSvg('rect', {
      class: 'caixa', x: n.x, y: n.y - n.h / 2, width: n.w, height: n.h,
      rx: n.nivel <= 1 ? Math.min(n.h / 2, 24) : 8,
    }));

    const centrado = mental || n.nivel <= 1;
    const passo = n.fonte * ALTURA_LINHA;
    const topo = n.y - ((n.linhas.length - 1) * passo) / 2;
    n.linhas.forEach((linha, i) => {
      const t = elSvg('text', {
        class: 'tx', x: centrado ? n.x + n.w / 2 : n.x + n.padX, y: topo + i * passo,
        'text-anchor': centrado ? 'middle' : 'start', 'font-size': n.fonte,
      });
      t.textContent = linha;
      g.append(t);
    });

    if (n.temFilhos && n.nivel > 0) {
      const cx = mental && n.lado === -1 ? n.x : n.x + n.w;
      const t = elSvg('text', { x: cx, y: n.y, 'text-anchor': 'middle' });
      t.textContent = n.aberto ? '−' : String(n.qtdFilhos);
      g.append(elSvg('g', { class: `ind${n.aberto ? ' aberto' : ''}` }, elSvg('circle', { cx, cy: n.y, r: 11 }), t));
    }

    g.addEventListener('click', () => ctx.aoClicar(n.id));
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ctx.aoClicar(n.id); }
    });
    nos.append(g);
  }
  svg.append(nos);
  return { svg, lay, visiveis };
}

// ---------- Kanban ----------

export function desenharKanban(ctx) {
  const foco = ctx.foco;
  const filhos = foco.filhos ?? [];
  const colunas = filhos.some((f) => f.filhos?.length) ? filhos : [foco];
  const unica = colunas.length === 1 && colunas[0] === foco;

  function itens(nos, ordenado) {
    return h(ordenado ? 'ol' : 'ul', { class: 'kb-itens' }, nos.map((n, i) => h('li', {},
      ordenado ? h('span', { class: 'kb-num' }, String(i + 1)) : null,
      h('span', {}, n.texto),
      n.filhos?.length ? itens(n.filhos, Boolean(n.baralhoId)) : null)));
  }

  function cartao(no, ordenado, numero) {
    const sub = no.filhos ?? [];
    if (!sub.length) {
      return h('li', { class: 'kb-cartao folha' },
        numero ? h('span', { class: 'kb-num' }, String(numero)) : null,
        h('span', { class: 'kb-texto' }, no.texto));
    }
    const baralho = no.baralhoId ? ctx.baralhos.get(no.baralhoId) : null;
    const aberto = ctx.expandidos.has(no.id);
    const conteudo = h('div', { class: 'kb-conteudo', id: `kb-${no.id}`, hidden: !aberto },
      itens(sub, Boolean(no.baralhoId)),
      h('div', { class: 'mapa-acoes' },
        baralho ? h('a', { class: 'link-botao', href: `#/baralhos/${encodeURIComponent(baralho.id)}` }, 'Abrir baralho') : null,
        h('a', { class: 'link-botao', href: hrefPalacio(ctx, no) }, 'Levar para um palácio')));
    const li = h('li', { class: `kb-cartao${aberto ? ' aberto' : ''}` });
    const topo = h('button', {
      type: 'button', class: 'kb-topo', 'aria-expanded': String(aberto), 'aria-controls': `kb-${no.id}`,
      onclick: () => {
        const abre = !ctx.expandidos.has(no.id);
        if (abre) ctx.expandidos.add(no.id); else ctx.expandidos.delete(no.id);
        topo.setAttribute('aria-expanded', String(abre));
        conteudo.hidden = !abre;
        li.classList.toggle('aberto', abre);
        ctx.anunciar(`${no.texto} ${abre ? 'aberto' : 'fechado'}.`);
      },
    },
    h('span', { class: 'kb-texto' }, no.texto),
    h('span', { class: 'kb-meta' }, resumoDe(no)),
    h('span', { class: 'kb-seta', 'aria-hidden': 'true' }, '▸'));
    li.append(topo, conteudo);
    return li;
  }

  return h('div', { class: 'kb', role: 'list', 'aria-label': `Kanban de ${foco.texto}` }, colunas.map((coluna, i) => {
    const cor = ctx.corFoco || (unica ? 1 : (i % NUM_CORES) + 1);
    const ordenado = Boolean(coluna.baralhoId);
    const cartoes = unica || coluna.filhos?.length ? coluna.filhos ?? [] : [];
    return h('section', { class: `kb-col c${cor}`, role: 'listitem', 'aria-label': coluna.texto },
      h('header', { class: 'kb-cab' },
        h('h3', {}, coluna.texto),
        h('span', { class: 'kb-conta', title: 'tópicos' }, String(contarFolhas(coluna))),
        unica ? null : h('button', {
          type: 'button', class: 'kb-entrar', 'aria-label': `Ver só ${coluna.texto}`, title: 'Ver só este ramo',
          onclick: () => ctx.focar(coluna.id),
        }, icone('entrar'))),
      cartoes.length
        ? h('ul', { class: 'kb-cartoes' }, cartoes.map((c, k) => cartao(c, ordenado, ordenado ? k + 1 : 0)))
        : h('p', { class: 'kb-vazio' }, 'Sem ramos.'));
  }));
}

// ---------- Blocos (treemap) ----------

export function desenharBlocos(ctx, largura) {
  const altura = Math.round(Math.min(720, Math.max(420, largura * 1.5)));
  const area = h('div', {
    class: 'bl-area', style: `height:${altura}px`, role: 'group',
    'aria-label': `Blocos de ${ctx.foco.texto}. O tamanho de cada bloco mostra quantos tópicos ele tem.`,
  });
  const filhos = ctx.foco.filhos ?? [];
  if (!filhos.length) {
    area.append(h('p', { class: 'kb-vazio' }, 'Este tópico não tem ramos.'));
    return area;
  }

  const pos = (c) => `left:${c.x.toFixed(1)}px;top:${c.y.toFixed(1)}px;width:${c.w.toFixed(1)}px;height:${c.h.toFixed(1)}px`;
  const folga = (r, g) => ({ x: r.x + g / 2, y: r.y + g / 2, w: r.w - g, h: r.h - g });

  function bloco(no, c, cor, classe, numero) {
    const tem = Boolean(no.filhos?.length);
    const total = contarFolhas(no);
    const texto = (numero ? `${numero}. ` : '') + no.texto;
    const cabecalho = classe.includes('bl-d1') && !classe.includes('bl-cheio');
    const maior = Math.max(...texto.split(/[\s\-·]+/).map((p) => p.length));
    const porLargura = (c.w - 14) / (maior * 0.56);
    const porArea = Math.sqrt((c.w * c.h) / Math.max(texto.length, 10)) * 0.85;
    const fonte = cabecalho ? 13 : Math.min(classe.includes('bl-d1') ? 14 : 16, porArea, porLargura);
    // Texto só aparece quando cabe de verdade; senão o item ordenado mostra o número.
    const mostraTexto = c.w >= 40 && c.h >= 24 && (cabecalho || fonte >= 8);
    const mostraNumero = !mostraTexto && numero > 0 && c.w >= 22 && c.h >= 20;
    return h('button', {
      type: 'button',
      class: `bl ${classe} c${cor}${ctx.selecionado === no.id ? ' sel' : ''}`,
      style: `${pos(c)};font-size:${Math.max(9, fonte).toFixed(1)}px`,
      'data-id': no.id,
      'aria-label': tem ? `${no.texto}, ${plural(total, 'tópico', 'tópicos')}. Entrar.` : (numero ? `${numero}. ${no.texto}` : no.texto),
      onclick: () => (tem ? ctx.focar(no.id) : ctx.selecionar(no.id)),
    },
    mostraTexto ? h('span', { class: 'bl-texto' }, texto) : null,
    mostraNumero ? h('span', { class: 'bl-texto bl-so-num' }, String(numero)) : null,
    tem && mostraTexto && c.w >= 70 ? h('span', { class: 'bl-n' }, String(total)) : null);
  }

  const ordenadoFoco = Boolean(ctx.foco.baralhoId);
  treemap(filhos.map((f) => ({ f, valor: contarFolhas(f) })), largura, altura).forEach((r, i) => {
    const f = r.item.f;
    const cor = ctx.corFoco || (i % NUM_CORES) + 1;
    const caixa = folga(r, 3);
    if (!f.filhos?.length) {
      area.append(bloco(f, caixa, cor, 'bl-folha', ordenadoFoco ? i + 1 : 0));
      return;
    }
    if (caixa.w < 74 || caixa.h < 60) {
      area.append(bloco(f, caixa, cor, 'bl-d1 bl-cheio', 0));
      return;
    }
    const cab = 28;
    area.append(
      h('div', { class: `bl-grupo c${cor}`, style: pos(caixa) }),
      bloco(f, { x: caixa.x, y: caixa.y, w: caixa.w, h: cab }, cor, 'bl-d1', 0),
    );
    const dentro = { x: caixa.x + 4, y: caixa.y + cab + 2, w: caixa.w - 8, h: caixa.h - cab - 6 };
    const ordenado = Boolean(f.baralhoId);
    treemap(f.filhos.map((s) => ({ s, valor: contarFolhas(s) })), dentro.w, dentro.h).forEach((q, k) => {
      const c = folga(q, 3);
      area.append(bloco(q.item.s, { x: dentro.x + c.x, y: dentro.y + c.y, w: c.w, h: c.h }, cor, 'bl-sub', ordenado ? k + 1 : 0));
    });
  });
  return area;
}

// ---------- Lista ----------

export function desenharLista(ctx) {
  function no(n, nivel, cor, numero) {
    const filhos = n.filhos ?? [];
    if (!filhos.length) {
      return h('li', { class: `mapa-folha nivel-${nivel}` }, numero ? `${numero}. ${n.texto}` : n.texto);
    }
    const baralho = n.baralhoId ? ctx.baralhos.get(n.baralhoId) : null;
    const detalhes = h('details', { open: ctx.expandidos.has(n.id) },
      h('summary', {},
        h('span', { class: 'mapa-texto' }, n.texto),
        h('span', { class: 'mapa-conta' }, resumoDe(n))),
      h('div', { class: 'mapa-acoes' },
        baralho ? h('a', { class: 'link-botao', href: `#/baralhos/${encodeURIComponent(baralho.id)}` }, 'Abrir baralho') : null,
        h('a', { class: 'link-botao', href: hrefPalacio(ctx, n) }, 'Levar para um palácio')),
      h('ul', { class: 'mapa-filhos' }, filhos.map((f, i) => no(f, nivel + 1, cor, baralho ? i + 1 : 0))));
    detalhes.addEventListener('toggle', () => {
      if (detalhes.open) ctx.expandidos.add(n.id); else ctx.expandidos.delete(n.id);
    });
    return h('li', { class: `mapa-no nivel-${nivel}`, 'data-cor': cor }, detalhes);
  }
  const ordenado = Boolean(ctx.foco.baralhoId);
  return h('ul', { class: 'mapa-arvore', 'aria-label': `Lista de ${ctx.foco.texto}` },
    (ctx.foco.filhos ?? []).map((f, i) => no(f, 1, ctx.corFoco || (i % NUM_CORES) + 1, ordenado ? i + 1 : 0)));
}

// ---------- Painel do tópico selecionado ----------

export function desenharDetalhe(ctx, no, caminho) {
  const filhos = no.filhos ?? [];
  const baralho = no.baralhoId ? ctx.baralhos.get(no.baralhoId) : null;
  const trilha = caminho.slice(1, -1).map((n) => n.texto).join(' › ');
  const meta = filhos.length
    ? `${resumoDe(no)} · ${plural(contarFolhas(no), 'tópico', 'tópicos')}`
    : 'Tópico';
  return h('section', { class: 'mv-detalhe', 'aria-label': 'Tópico selecionado' },
    trilha ? h('p', { class: 'mv-trilha' }, trilha) : null,
    h('h2', {}, no.texto),
    h('p', { class: 'meta' }, meta),
    h('div', { class: 'mapa-acoes' },
      filhos.length && no.id !== ctx.foco.id
        ? h('button', { type: 'button', class: 'link-botao', onclick: () => ctx.focar(no.id) }, 'Ver só este ramo') : null,
      baralho ? h('a', { class: 'link-botao', href: `#/baralhos/${encodeURIComponent(baralho.id)}` }, 'Abrir baralho') : null,
      filhos.length ? h('a', { class: 'link-botao', href: hrefPalacio(ctx, no) }, 'Levar para um palácio') : null));
}
