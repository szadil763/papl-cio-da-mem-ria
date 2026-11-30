/**
 * ui/mapas.js — tela Mapas: mapas mentais do conteúdo.
 *
 * Um mapa é uma árvore: tema central → ramos → sub-ramos → folhas. A ORDEM
 * dos filhos é dado (como a ordem dos lugares de um palácio), porque é ela
 * que vai guiar a conversão futura de mapa em palácio + baralhos.
 * Ramos ligados a um baralho (baralhoId) levam direto a ele.
 *
 * No celular o mapa é desenhado como árvore recolhível, com uma cor por ramo
 * principal: um mapa radial não cabe em 360 px.
 */

import * as db from '../storage.js';
import { h, titulo, vazio, naoEncontrado, plural, anunciar } from './comum.js';

const CORES = 6;

export async function render(raiz, [id]) {
  if (id) return verMapa(raiz, id);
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

// ---------- Lista ----------

async function lista(raiz) {
  const mapas = (await db.listar('mapas'))
    .sort((a, b) => (a.criadoEm ?? '').localeCompare(b.criadoEm ?? ''));

  raiz.append(
    titulo('Mapas mentais'),
    h('p', { class: 'dica' },
      'O mapa organiza o conteúdo em ramos, do tema central até os detalhes. ',
      'Cada ramo com baralho leva direto a ele para ancorar num palácio.'),
  );

  if (!mapas.length) {
    raiz.append(vazio('Nenhum mapa mental ainda.'));
    return;
  }

  raiz.append(h('ul', { class: 'cartoes' }, mapas.map((m) => {
    const ramos = m.raiz?.filhos ?? [];
    const { folhas } = contar(m.raiz);
    const href = `#/mapas/${encodeURIComponent(m.id)}`;
    return h('li', { class: 'cartao' },
      h('h2', {}, h('a', { href }, m.nome)),
      h('p', { class: 'meta' }, `${plural(ramos.length, 'ramo', 'ramos')} · ${plural(folhas, 'tópico', 'tópicos')}`),
      h('ul', { class: 'trilha trilha-ramos', 'aria-label': `Ramos de ${m.nome}` },
        ramos.map((r, i) => h('li', { 'data-cor': (i % CORES) + 1 }, h('span', {}, r.texto)))),
      h('div', { class: 'acoes' }, h('a', { class: 'botao', href }, 'Abrir mapa')),
    );
  })));
}

// ---------- Um mapa ----------

async function verMapa(raiz, id) {
  const mapa = await db.obter('mapas', id);
  if (!mapa) return naoEncontrado(raiz, 'Mapa', '#/mapas');
  const baralhos = new Map((await db.listar('baralhos')).map((b) => [b.id, b]));
  const { folhas } = contar(mapa.raiz);
  const ramos = mapa.raiz?.filhos ?? [];

  const arvore = h('ul', { class: 'mapa-arvore', 'aria-label': `Mapa: ${mapa.raiz.texto}` },
    ramos.map((ramo, i) => desenharNo(ramo, 1, (i % CORES) + 1)));

  function desenharNo(no, nivel, cor) {
    const filhos = no.filhos ?? [];
    const baralho = no.baralhoId ? baralhos.get(no.baralhoId) : null;
    if (!filhos.length) {
      return h('li', { class: `mapa-folha nivel-${nivel}` }, no.texto);
    }
    const resumo = baralho
      ? `${plural(filhos.length, 'item', 'itens')}`
      : `${plural(filhos.length, 'ramo', 'ramos')}`;
    return h('li', { class: `mapa-no nivel-${nivel}`, 'data-cor': cor },
      h('details', { open: nivel === 1 },
        h('summary', {},
          h('span', { class: 'mapa-texto' }, no.texto),
          h('span', { class: 'mapa-conta' }, resumo),
        ),
        baralho ? h('div', { class: 'mapa-acoes' },
          h('a', { class: 'link-botao', href: `#/baralhos/${encodeURIComponent(baralho.id)}` }, 'Abrir baralho'),
          h('a', { class: 'link-botao', href: '#/ancorar' }, 'Ancorar num palácio'),
        ) : null,
        h(baralho ? 'ol' : 'ul', { class: 'mapa-filhos' }, filhos.map((f) => desenharNo(f, nivel + 1, cor))),
      ),
    );
  }

  function abrirTudo(abrir) {
    arvore.querySelectorAll('details').forEach((d) => { d.open = abrir; });
    anunciar(abrir ? 'Todos os ramos abertos.' : 'Ramos recolhidos.');
  }

  raiz.append(
    titulo(mapa.nome),
    mapa.origem ? h('p', { class: 'subtitulo' }, mapa.origem) : null,
    h('p', { class: 'meta' }, `${plural(ramos.length, 'ramo', 'ramos')} · ${plural(folhas, 'tópico', 'tópicos')}`),
    h('div', { class: 'acoes', style: 'margin-top:.5rem' },
      h('button', { type: 'button', class: 'botao secundario', onclick: () => abrirTudo(true) }, 'Abrir tudo'),
      h('button', { type: 'button', class: 'botao secundario', onclick: () => abrirTudo(false) }, 'Recolher'),
    ),
    h('div', { class: 'mapa-mental' },
      h('p', { class: 'mapa-centro' }, mapa.raiz.texto),
      arvore,
    ),
    h('p', { class: 'dica', style: 'margin-top:1rem' },
      'Em breve: transformar o mapa mental em palácio.'),
    h('div', { class: 'acoes' }, h('a', { class: 'botao secundario', href: '#/mapas' }, 'Voltar aos mapas')),
  );
}
