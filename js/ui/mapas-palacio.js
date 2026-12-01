/**
 * ui/mapas-palacio.js — leva um ramo do mapa mental para um palácio.
 *
 *   #/mapas/palacio/:mapaId[/:noId]
 *
 * Mostra, ANTES de criar qualquer coisa, o que vai acontecer: quais baralhos
 * nascem do mapa, em qual palácio eles serão ancorados e que item vai em que
 * lugar. A regra está em js/conversao.js: os lugares continuam sendo do usuário
 * (um palácio que ele já tem ou um novo, com lugares reais).
 */

import * as db from '../storage.js';
import { h, titulo, anunciar, campoTexto, plural, naoEncontrado, vazio } from './comum.js';
import { caminhoAte } from '../mapaviz.js';
import { gruposDoRamo, planejarConversao, completarLugares, aplicarConversao } from '../conversao.js';

const enc = encodeURIComponent;

export async function render(raiz, mapaId, noId) {
  const mapa = await db.obter('mapas', mapaId);
  if (!mapa) return naoEncontrado(raiz, 'Mapa', '#/mapas');
  const caminho = caminhoAte(mapa.raiz, noId || mapa.raiz.id);
  const voltar = `#/mapas/${enc(mapaId)}`;
  if (!caminho) return naoEncontrado(raiz, 'Tópico', voltar);
  const no = caminho.at(-1);

  const [palacios, baralhos, vinculos] = await Promise.all(['palacios', 'baralhos', 'vinculos'].map((c) => db.listar(c)));
  const baralhosPorId = new Map(baralhos.map((b) => [b.id, b]));
  const grupos = gruposDoRamo(no, caminho.at(-2)?.texto ?? mapa.nome);

  const tela = h('div');
  raiz.append(titulo('Levar para um palácio'), tela);

  if (!grupos.length) {
    tela.append(vazio('Este tópico não tem itens para ancorar. Volte e escolha um ramo com tópicos dentro dele.',
      h('a', { class: 'botao', href: voltar }, 'Voltar ao mapa')));
    return;
  }

  const tamanho = (g) => {
    const b = g.no.baralhoId ? baralhosPorId.get(g.no.baralhoId) : null;
    return b ? b.itens.length : g.itens.length;
  };
  const incluidos = new Set(grupos.map((g) => g.id));
  const maiorIncluido = () => Math.max(0, ...grupos.filter((g) => incluidos.has(g.id)).map(tamanho));

  // ----- Palácio -----
  const idPalacioNovo = db.novoId();
  const idsLugares = [];
  let modo = palacios.length ? 'existente' : 'novo';

  const selPalacio = h('select', { id: 'cv-palacio', name: 'palacio', 'aria-label': 'Palácio', onchange: () => atualizar() },
    palacios.map((p) => h('option', { value: p.id }, `${p.nome} (${plural(p.loci.length, 'lugar', 'lugares')})`)));
  if (palacios.length) {
    const serve = palacios.find((p) => p.loci.length >= maiorIncluido());
    selPalacio.value = (serve ?? [...palacios].sort((a, b) => b.loci.length - a.loci.length)[0]).id;
  }
  const nomeNovo = campoTexto({ id: 'cv-nome', rotulo: 'Nome do palácio', placeholder: 'ex.: Minha casa', maxlength: 80 });
  const lugaresNovo = campoTexto({
    id: 'cv-lugares', rotulo: 'Lugares, na ordem do percurso', multilinha: true,
    ajuda: 'Um lugar por linha, na ordem em que você anda. Use lugares reais que você conhece bem: é isso que faz o método funcionar.',
  });
  lugaresNovo.entrada.rows = 6;
  const botaoProvisorios = h('button', {
    type: 'button', class: 'botao secundario',
    onclick: () => {
      lugaresNovo.entrada.value = Array.from({ length: Math.max(maiorIncluido(), 1) }, (_, i) => `Lugar ${i + 1}`).join('\n');
      atualizar();
    },
  }, 'Usar lugares provisórios');
  nomeNovo.entrada.addEventListener('input', () => atualizar());
  lugaresNovo.entrada.addEventListener('input', () => atualizar());

  const painelExistente = h('div', { class: 'campo' }, h('label', { for: 'cv-palacio' }, 'Palácio'), selPalacio);
  const painelNovo = h('div', {}, nomeNovo.el, lugaresNovo.el,
    h('p', { class: 'ajuda' }, 'Sem tempo agora? Os lugares provisórios (Lugar 1, 2, 3...) servem para começar; troque por lugares reais depois, em Palácios.'),
    botaoProvisorios);

  const mudarModo = () => {
    modo = radioNovo.checked ? 'novo' : 'existente';
    painelExistente.hidden = modo !== 'existente';
    painelNovo.hidden = modo !== 'novo';
    atualizar();
  };
  const radioExistente = h('input', { type: 'radio', name: 'cv-modo', id: 'cv-modo-existente', value: 'existente', disabled: !palacios.length, onchange: mudarModo });
  const radioNovo = h('input', { type: 'radio', name: 'cv-modo', id: 'cv-modo-novo', value: 'novo', onchange: mudarModo });
  (modo === 'novo' ? radioNovo : radioExistente).checked = true;
  painelExistente.hidden = modo !== 'existente';
  painelNovo.hidden = modo !== 'novo';

  const completar = h('input', { type: 'checkbox', id: 'cv-completar', onchange: () => atualizar() });
  const cenas = h('input', { type: 'checkbox', id: 'cv-cenas', checked: true });

  function palacioEfetivo() {
    let palacio;
    let mudou = false;
    if (modo === 'novo') {
      const nomes = lugaresNovo.entrada.value.split('\n').map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean);
      palacio = {
        id: idPalacioNovo, nome: nomeNovo.valor, criadoEm: new Date().toISOString(), fotoURL: null,
        loci: nomes.map((nome, i) => ({ id: (idsLugares[i] ??= db.novoId()), ordem: i + 1, nome })),
      };
      mudou = true;
      if (!palacio.nome) return { palacio: null, erro: 'Dê um nome ao palácio novo.' };
      if (!palacio.loci.length) return { palacio: null, erro: 'Digite os lugares do palácio, um por linha.' };
    } else {
      const existente = palacios.find((p) => p.id === selPalacio.value);
      if (!existente) return { palacio: null, erro: 'Escolha um palácio.' };
      palacio = structuredClone(existente);
    }
    const maior = maiorIncluido();
    if (completar.checked && palacio.loci.length < maior) {
      palacio = completarLugares(palacio, maior, db.novoId);
      mudou = true;
    }
    return { palacio, mudou, erro: null };
  }

  // ----- Baralhos -----
  const linhas = grupos.map((g) => {
    const existe = Boolean(g.no.baralhoId && baralhosPorId.has(g.no.baralhoId));
    const caixa = h('input', {
      type: 'checkbox', id: `cv-g-${g.id}`, checked: true,
      onchange: () => { if (caixa.checked) incluidos.add(g.id); else incluidos.delete(g.id); atualizar(); },
    });
    const status = h('p', { class: 'meta cv-status' });
    const pares = h('ol', { class: 'cv-pares' });
    const el = h('li', { class: 'cartao cv-grupo' },
      h('label', { class: 'cv-cab', for: caixa.id }, caixa, h('span', { class: 'cv-nome' }, g.nome),
        h('span', { class: existe ? 'selo' : 'selo vencido' }, existe ? 'já existe' : 'novo')),
      status,
      h('details', { class: 'acessorio' }, h('summary', {}, 'Ver lugar por lugar'), pares));
    return { id: g.id, el, status, pares };
  });

  const resumo = h('p', { class: 'cv-resumo', 'aria-live': 'polite' });
  const aviso = h('p', { class: 'cv-aviso', role: 'status' });
  const erroGeral = h('p', { class: 'erro', role: 'alert' });
  const botaoCriar = h('button', { type: 'submit', class: 'botao' }, 'Criar baralhos e ancorar');

  function atualizar() {
    const efetivo = palacioEfetivo();
    const escolhidos = grupos.filter((g) => incluidos.has(g.id));
    const planos = efetivo.palacio
      ? planejarConversao({ grupos: escolhidos, baralhos: baralhosPorId, vinculos, palacio: efetivo.palacio }) : [];
    const porId = new Map(planos.map((p) => [p.grupo.id, p]));
    for (const linha of linhas) {
      const plano = porId.get(linha.id);
      if (!plano) {
        linha.status.textContent = incluidos.has(linha.id) ? 'Escolha o palácio para ver como fica.' : 'Não incluído.';
        linha.pares.replaceChildren();
        continue;
      }
      const partes = [plural(plano.itens.length, 'item', 'itens')];
      if (plano.pares.length) partes.push(`${plano.pares.length} a ancorar`);
      if (plano.jaAncorados) partes.push(`${plano.jaAncorados} já ancorados aqui`);
      if (plano.semLugar.length) partes.push(`⚠ ${plano.semLugar.length} sem lugar`);
      linha.status.textContent = partes.join(' · ');
      linha.pares.replaceChildren(...[
        ...plano.pares.map((p) => h('li', { value: p.item.ordem }, h('span', { class: 'cv-lugar' }, p.locus.nome), ' ← ', p.item.texto)),
        ...plano.semLugar.map((it) => h('li', { class: 'sem', value: it.ordem }, `sem lugar: ${it.texto}`)),
        plano.jaAncorados ? h('li', { class: 'ja' }, `${plural(plano.jaAncorados, 'item já está ancorado', 'itens já estão ancorados')} neste palácio.`) : null,
      ].filter(Boolean));
    }

    const novos = planos.filter((p) => p.novo).length;
    const ancorar = planos.reduce((s, p) => s + p.pares.length, 0);
    const sem = planos.reduce((s, p) => s + p.semLugar.length, 0);
    resumo.textContent = efetivo.erro
      ? efetivo.erro
      : `${plural(novos, 'baralho novo', 'baralhos novos')} · ${plural(ancorar, 'item a ancorar', 'itens a ancorar')}${sem ? ` · ${sem} sem lugar` : ''}`;
    aviso.textContent = sem
      ? `${plural(sem, 'item ficaria sem lugar', 'itens ficariam sem lugar')}: o maior baralho tem ${maiorIncluido()} itens e o palácio tem ${efetivo.palacio.loci.length} lugares. Marque “Completar com lugares novos” ou escolha um palácio maior. Você também pode terminar depois, em Ancorar.`
      : '';
    botaoCriar.disabled = !efetivo.palacio || !planos.some((p) => p.novo || p.pares.length);
  }

  // ----- Criar -----
  async function criar(evento) {
    evento.preventDefault();
    const efetivo = palacioEfetivo();
    if (!efetivo.palacio) return;
    const planos = planejarConversao({
      grupos: grupos.filter((g) => incluidos.has(g.id)), baralhos: baralhosPorId, vinculos, palacio: efetivo.palacio,
    });
    botaoCriar.disabled = true;
    erroGeral.textContent = '';
    try {
      mostrarResultado(await aplicarConversao({ mapa, planos, palacio: efetivo.palacio, palacioMudou: efetivo.mudou, cenas: cenas.checked }));
    } catch (erro) {
      console.error(erro);
      erroGeral.textContent = 'Não consegui concluir. O armazenamento do aparelho pode estar cheio. Confira o que já foi criado em Baralhos e Percurso.';
      botaoCriar.disabled = false;
    }
  }

  function mostrarResultado(res) {
    const primeiro = res.baralhos.find((b) => b.ancorados > 0 || b.jaAncorados > 0) ?? res.baralhos[0];
    const base = primeiro ? `${enc(res.palacio.id)}/${enc(primeiro.id)}` : null;
    tela.replaceChildren(...[
      h('h2', { tabindex: '-1' }, 'Pronto!'),
      h('p', {}, `${plural(res.criados, 'baralho criado', 'baralhos criados')} e ${plural(res.vinculos, 'item ancorado', 'itens ancorados')} no palácio ${res.palacio.nome}.`),
      cenas.checked && res.vinculos
        ? h('p', { class: 'dica' }, 'As cenas foram sugeridas pelo app. Revise e troque pelas suas em Ancorar: a cena que você mesmo inventa gruda mais.') : null,
      res.semLugar
        ? h('p', { class: 'cv-aviso' }, `${plural(res.semLugar, 'item ficou sem lugar', 'itens ficaram sem lugar')}. Termine em Ancorar, onde dá para acrescentar lugares ao palácio.`) : null,
      h('ul', { class: 'cv-resultado' }, res.baralhos.map((b) => h('li', {},
        h('strong', {}, b.nome), ` — ${plural(b.ancorados, 'item ancorado', 'itens ancorados')}`,
        b.jaAncorados ? ` (${b.jaAncorados} já estavam)` : '', b.semLugar ? ` · ${b.semLugar} sem lugar` : ''))),
      h('div', { class: 'acoes' },
        base ? h('a', { class: 'botao', href: `#/percurso/${base}` }, 'Percorrer agora') : null,
        base ? h('a', { class: 'botao secundario', href: `#/percurso/${base}/filme` }, '▶ Assistir filme') : null,
        base ? h('a', { class: 'botao secundario', href: `#/ancorar/${base}` }, 'Revisar as cenas') : null,
        h('a', { class: 'botao secundario', href: voltar }, 'Voltar ao mapa')),
    ].filter(Boolean));
    tela.querySelector('h2')?.focus();
    anunciar('Conversão concluída.');
  }

  tela.append(
    h('p', { class: 'subtitulo' }, caminho.map((n) => n.texto).join(' › ')),
    h('p', { class: 'dica' },
      'Cada grupo de tópicos do mapa vira um baralho, na ordem do mapa. Cada baralho é ancorado no seu palácio: ' +
      'o 1º tópico no 1º lugar, o 2º no 2º, e assim por diante. Confira abaixo antes de criar.'),
    h('form', { novalidate: true, onsubmit: criar },
      h('fieldset', {},
        h('legend', {}, 'Em qual palácio?'),
        h('label', { class: 'cv-opcao', for: 'cv-modo-existente' }, radioExistente, 'Usar um palácio que já tenho'),
        painelExistente,
        h('label', { class: 'cv-opcao', for: 'cv-modo-novo' }, radioNovo, 'Criar um palácio novo'),
        painelNovo,
        h('label', { class: 'cv-opcao', for: 'cv-completar' }, completar, 'Completar com lugares novos se faltar (você troca os nomes depois)'),
      ),
      h('fieldset', {},
        h('legend', {}, 'Baralhos'),
        h('ul', { class: 'cartoes cv-grupos' }, linhas.map((l) => l.el))),
      h('fieldset', {},
        h('legend', {}, 'Cenas'),
        h('label', { class: 'cv-opcao', for: 'cv-cenas' }, cenas, 'Sugerir uma cena para cada item (você revisa depois)')),
      resumo, aviso, erroGeral,
      h('div', { class: 'acoes' }, botaoCriar, h('a', { class: 'botao secundario', href: voltar }, 'Cancelar'))),
  );
  atualizar();
}
