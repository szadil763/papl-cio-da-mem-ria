/**
 * ui/mapas-novo.js — criar (e editar) um mapa mental a partir de arquivos ou texto.
 *
 *   #/mapas/novo            novo mapa
 *   #/mapas/editar/:id      editar o texto de um mapa criado por você
 *
 * Os arquivos são lidos no aparelho (nada é enviado a lugar nenhum). O que foi
 * encontrado vira um texto recuado, um tópico por linha: é nele que o usuário
 * confere e corrige a estrutura antes de criar o mapa. Arquivos novos são
 * ACRESCENTADOS ao texto. A ordem das linhas é a ordem dos ramos.
 */

import * as db from '../storage.js';
import { h, titulo, anunciar, campoTexto, plural, naoEncontrado } from './comum.js';
import {
  lerArquivo, prepararArquivo, entradasParaTexto, parseTexto, montarArvore, arvoreParaEntradas,
  estatisticas, EXTENSOES, LIMITE_TOPICOS,
} from '../importar.js';
import { temVinculos } from '../mapaviz.js';

const ACEITA = [...EXTENSOES.map((e) => `.${e}`), 'text/plain'].join(',');

export async function render(raiz, idEdicao) {
  let existente = null;
  if (idEdicao) {
    existente = await db.obter('mapas', idEdicao);
    if (!existente) return naoEncontrado(raiz, 'Mapa', '#/mapas');
    if (temVinculos(existente.raiz)) {
      raiz.append(
        titulo('Este mapa não pode ser editado como texto'),
        h('p', {}, 'Ele tem tópicos ligados a baralhos, e a edição por texto perderia essas ligações. Crie um mapa novo se quiser outra versão.'),
        h('a', { class: 'botao', href: '#/mapas' }, 'Voltar aos mapas'),
      );
      return;
    }
  }

  const arquivosUsados = [];
  const nome = campoTexto({
    id: 'mapa-nome', rotulo: 'Nome do mapa', valor: existente?.nome ?? '',
    placeholder: 'ex.: Comandos elétricos', obrigatorio: true, maxlength: 100,
  });
  const texto = campoTexto({
    id: 'mapa-texto', rotulo: 'Estrutura do mapa',
    valor: existente ? entradasParaTexto(arvoreParaEntradas(existente.raiz)) : '',
    multilinha: true, maxlength: 600000,
    ajuda: 'Cada linha é um tópico. Recue com espaços para criar sub-ramos. A ordem das linhas é a ordem dos ramos. Edite à vontade.',
  });
  texto.entrada.rows = 14;
  texto.entrada.classList.add('mn-texto');
  texto.entrada.setAttribute('spellcheck', 'false');
  texto.entrada.setAttribute('autocapitalize', 'off');
  texto.entrada.setAttribute('autocorrect', 'off');
  texto.entrada.placeholder = '- Ramo principal\n  - Sub-ramo\n    - Detalhe\n- Outro ramo';

  const resumo = h('p', { class: 'mn-resumo', 'aria-live': 'polite' });
  const ramos = h('ul', { class: 'trilha trilha-ramos', 'aria-label': 'Ramos principais encontrados' });
  const status = h('ul', { class: 'mn-arquivos', 'aria-live': 'polite' });
  const erroGeral = h('p', { class: 'erro', role: 'alert' });

  function atualizarResumo() {
    const entradas = parseTexto(texto.entrada.value);
    const est = estatisticas(entradas);
    resumo.textContent = est.topicos
      ? `${plural(est.ramos, 'ramo', 'ramos')} · ${plural(est.topicos, 'tópico', 'tópicos')} · ${plural(est.niveis, 'nível', 'níveis')}`
      : 'Ainda não há tópicos. Envie arquivos ou escreva abaixo.';
    const principais = entradas.length ? entradas.filter((e) => e.nivel === Math.min(...entradas.map((x) => x.nivel))) : [];
    ramos.replaceChildren(...principais.slice(0, 14).map((e, i) =>
      h('li', { 'data-cor': (i % 6) + 1 }, h('span', {}, e.texto.length > 40 ? `${e.texto.slice(0, 39)}…` : e.texto))));
  }
  let espera = null;
  texto.entrada.addEventListener('input', () => {
    clearTimeout(espera);
    espera = setTimeout(atualizarResumo, 150);
  });

  // ----- Arquivos -----
  async function adicionar(arquivos) {
    const lista = [...arquivos];
    if (!lista.length) return;
    erroGeral.textContent = '';
    const vazioAntes = !texto.entrada.value.trim();
    const unico = lista.length === 1 && vazioAntes;
    const novas = [];
    let tituloSugerido = null;

    for (const arquivo of lista) {
      const linha = h('li', { class: 'mn-lendo' }, `Lendo ${arquivo.name}…`);
      status.append(linha);
      try {
        const bruto = await lerArquivo(arquivo);
        const preparado = prepararArquivo(bruto, arquivo.name, unico);
        if (!preparado.entradas.length) throw new Error('Não encontrei conteúdo nesse arquivo.');
        novas.push(...preparado.entradas);
        tituloSugerido ??= preparado.titulo;
        arquivosUsados.push(arquivo.name);
        linha.className = 'mn-ok';
        linha.textContent = `✓ ${arquivo.name}: ${plural(preparado.entradas.length, 'tópico', 'tópicos')}`;
      } catch (erro) {
        linha.className = 'mn-erro';
        linha.textContent = `✗ ${arquivo.name}: ${erro.message || 'não consegui ler.'}`;
      }
    }

    if (novas.length) {
      const atual = parseTexto(texto.entrada.value).length;
      if (atual + novas.length > LIMITE_TOPICOS) {
        erroGeral.textContent = `Passaria de ${LIMITE_TOPICOS} tópicos. Divida o conteúdo em mapas menores.`;
      } else {
        const acrescimo = entradasParaTexto(novas);
        texto.entrada.value = vazioAntes ? acrescimo : `${texto.entrada.value.trimEnd()}\n${acrescimo}`;
        if (!nome.entrada.value.trim() && lista.length === 1 && tituloSugerido) nome.entrada.value = tituloSugerido;
        atualizarResumo();
        anunciar(`${plural(novas.length, 'tópico acrescentado', 'tópicos acrescentados')}.`);
      }
    }
  }

  const entradaArquivos = h('input', {
    type: 'file', id: 'mapa-arquivos', name: 'arquivos', multiple: true, accept: ACEITA, class: 'sr',
    'aria-describedby': 'mapa-arquivos-ajuda',
    onchange: async () => { const escolhidos = [...entradaArquivos.files]; entradaArquivos.value = ''; await adicionar(escolhidos); },
  });
  const solta = h('div', { class: 'mn-solta' },
    entradaArquivos,
    h('label', { class: 'botao', for: 'mapa-arquivos' }, 'Escolher arquivos'),
    h('p', { class: 'ajuda', id: 'mapa-arquivos-ajuda' },
      'Word (.docx), PowerPoint (.pptx), texto (.txt, .md), HTML, OPML ou JSON. Pode escolher vários: cada um vira um ramo. ' +
      'Os arquivos ficam só no seu aparelho. PDF ainda não é lido: salve como Word ou texto.'));
  for (const tipo of ['dragenter', 'dragover']) {
    solta.addEventListener(tipo, (e) => { e.preventDefault(); solta.classList.add('sobre'); });
  }
  for (const tipo of ['dragleave', 'drop']) solta.addEventListener(tipo, () => solta.classList.remove('sobre'));
  solta.addEventListener('drop', (e) => { e.preventDefault(); adicionar(e.dataTransfer?.files ?? []); });

  // ----- Recuo das linhas selecionadas (útil no celular, que não tem Tab) -----
  function mudarRecuo(delta) {
    const area = texto.entrada;
    const v = area.value;
    const inicio = v.lastIndexOf('\n', area.selectionStart - 1) + 1;
    let fim = v.indexOf('\n', area.selectionEnd);
    if (fim < 0) fim = v.length;
    const novo = v.slice(inicio, fim).split('\n')
      .map((l) => (delta > 0 ? (l.trim() ? `  ${l}` : l) : l.replace(/^ {1,2}/, ''))).join('\n');
    area.focus();
    area.setRangeText(novo, inicio, fim, 'select');
    atualizarResumo();
  }

  // ----- Salvar -----
  async function salvar(evento) {
    evento.preventDefault();
    nome.erro('');
    texto.erro('');
    erroGeral.textContent = '';
    const entradas = parseTexto(texto.entrada.value);
    if (!nome.valor) { nome.erro('Dê um nome ao mapa.'); nome.entrada.focus(); return; }
    if (!entradas.length) { texto.erro('Adicione pelo menos um tópico.'); texto.entrada.focus(); return; }
    if (entradas.length > LIMITE_TOPICOS) { texto.erro(`Passa de ${LIMITE_TOPICOS} tópicos. Divida em mapas menores.`); return; }

    const mapa = {
      id: existente?.id,
      nome: nome.valor,
      criadoEm: existente?.criadoEm ?? new Date().toISOString(),
      origem: existente?.origem ?? (arquivosUsados.length ? `Criado a partir de ${arquivosUsados.join(', ')}` : 'Criado por você'),
      raiz: montarArvore(entradas, nome.valor),
    };
    let salvo;
    try {
      salvo = await db.salvar('mapas', mapa);
    } catch {
      erroGeral.textContent = 'Não coube no armazenamento do aparelho. Apague mapas que não usa mais ou reduza o conteúdo.';
      return;
    }
    anunciar(`Mapa ${salvo.nome} salvo.`);
    location.hash = `#/mapas/${encodeURIComponent(salvo.id)}/mental`;
  }

  raiz.append(
    titulo(existente ? 'Editar mapa' : 'Novo mapa'),
    h('form', { novalidate: true, onsubmit: salvar },
      nome.el,
      existente ? null : h('fieldset', {},
        h('legend', {}, 'Arquivos com o conteúdo'),
        solta,
        status),
      h('div', { class: 'campo' }, texto.el.querySelector('label'), texto.el.querySelector('.ajuda'),
        h('div', { class: 'mn-recuo', role: 'group', 'aria-label': 'Recuo das linhas selecionadas' },
          h('button', { type: 'button', class: 'botao secundario', onclick: () => mudarRecuo(-1) }, '← Ramo'),
          h('button', { type: 'button', class: 'botao secundario', onclick: () => mudarRecuo(1) }, 'Sub-ramo →')),
        texto.entrada, texto.el.querySelector('.erro')),
      resumo,
      ramos,
      erroGeral,
      h('div', { class: 'acoes' },
        h('button', { type: 'submit', class: 'botao' }, existente ? 'Salvar mapa' : 'Criar mapa'),
        h('a', { class: 'botao secundario', href: existente ? `#/mapas/${encodeURIComponent(existente.id)}` : '#/mapas' }, 'Cancelar')),
    ),
  );
  atualizarResumo();
  return () => clearTimeout(espera);
}
