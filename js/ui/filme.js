/**
 * ui/filme.js — modo filme do Percurso (#/percurso/:palacioId/:baralhoId/filme).
 *
 * Passeia sozinho pelo palácio, na ordem dos lugares: o nome do lugar chega
 * na tela, a cena aparece palavra por palavra com efeitos de texto (fogo,
 * gigante, derretendo...) e, no fim da parada, o item é revelado.
 *
 * É uma pré-visualização para reforçar a cena. NÃO conta como revisão e não
 * mexe nas caixas de Leitner: depois do filme, o usuário percorre sem ajuda.
 * O palco ilustrado vem de cenario.js: desenhos vetoriais feitos à mão,
 * combinados pelo app. Nenhuma imagem é gerada por IA.
 */

import * as db from '../storage.js';
import { segmentar } from '../efeitos.js';
import { desenharCenario } from '../cenario.js';
import { extrairPalavraChave } from '../mnemonic.js';
import { h, titulo, anunciar, vazio, naoEncontrado, porOrdem, plural } from './comum.js';

const ATRASO_CENA = 1100;   // ms até a cena começar (o lugar "chega" antes)
const PASSO_PALAVRA = 85;   // ms entre uma palavra e a próxima

export async function render(raiz, palacioId, baralhoId) {
  const palacio = await db.obter('palacios', palacioId);
  const baralho = await db.obter('baralhos', baralhoId);
  if (!palacio) return naoEncontrado(raiz, 'Palácio', '#/percurso');
  if (!baralho) return naoEncontrado(raiz, 'Baralho', '#/percurso');

  const vinculos = await db.consultar('vinculos', { palacioId, baralhoId });
  const locusPorId = new Map(palacio.loci.map((l) => [l.id, l]));
  const itemPorId = new Map(baralho.itens.map((i) => [i.id, i]));
  const roteiro = vinculos
    .filter((v) => locusPorId.has(v.locusId) && itemPorId.has(v.itemId))
    .map((v) => ({ vinculo: v, locus: locusPorId.get(v.locusId), item: itemPorId.get(v.itemId) }))
    .sort((a, b) => porOrdem(a.locus, b.locus));

  const hrefPercurso = `#/percurso/${encodeURIComponent(palacioId)}/${encodeURIComponent(baralhoId)}`;

  raiz.append(
    titulo('Filme do palácio'),
    h('p', { class: 'subtitulo' }, `${baralho.nome} · em ${palacio.nome}`),
  );
  if (!roteiro.length) {
    raiz.append(vazio('Ainda não há itens ancorados neste palácio para virar filme.',
      h('a', { class: 'botao', href: `#/ancorar/${encodeURIComponent(palacioId)}/${encodeURIComponent(baralhoId)}` }, 'Ancorar agora')));
    return;
  }

  const total = roteiro.length;
  const trilha = h('ol', { class: 'filme-trilha', 'aria-hidden': 'true' },
    roteiro.map(({ locus }) => h('li', { title: locus.nome })));
  const tela = h('section', { class: 'filme', 'aria-live': 'polite', 'aria-label': 'Filme' });
  const botaoPausa = h('button', { type: 'button', class: 'botao', 'aria-pressed': 'false' }, 'Pausar');
  const botaoAnterior = h('button', { type: 'button', class: 'botao secundario' }, 'Anterior');
  const botaoProximo = h('button', { type: 'button', class: 'botao secundario' }, 'Próximo');

  raiz.append(
    trilha,
    tela,
    h('div', { class: 'acoes' },
      botaoAnterior, botaoPausa, botaoProximo,
      h('a', { class: 'botao secundario', href: hrefPercurso }, 'Sair do filme'),
    ),
    h('p', { class: 'dica', style: 'margin-top:.75rem' },
      'O filme não conta como revisão. Depois dele, percorra o palácio sem ajuda. Atalhos: ← → para navegar, espaço para pausar.'),
  );

  let passo = 0;
  let pausado = false;
  let timer = null;
  let terminaEm = 0;
  let restante = 0;

  function agendar(ms) {
    clearTimeout(timer);
    restante = ms;
    if (pausado) return;
    terminaEm = performance.now() + ms;
    timer = setTimeout(() => ir(passo + 1), ms);
  }

  function pausar() {
    if (pausado) return;
    pausado = true;
    restante = Math.max(0, terminaEm - performance.now());
    clearTimeout(timer);
    tela.classList.add('pausado');
    botaoPausa.textContent = 'Continuar';
    botaoPausa.setAttribute('aria-pressed', 'true');
  }

  function continuar() {
    if (!pausado) return;
    pausado = false;
    tela.classList.remove('pausado');
    botaoPausa.textContent = 'Pausar';
    botaoPausa.setAttribute('aria-pressed', 'false');
    if (passo < total) agendar(restante);
  }

  function atualizarTrilha() {
    [...trilha.children].forEach((li, i) => {
      li.className = i < passo ? 'visto' : i === passo ? 'atual' : '';
    });
  }

  function quadroDaParada({ vinculo, locus, item }) {
    const palavraChave = item.palavraChave || extrairPalavraChave(item.texto);
    const segmentos = segmentar(vinculo.imagem || '', { palavraChave, lugar: locus.nome });
    const atrasoItem = ATRASO_CENA + segmentos.length * PASSO_PALAVRA + 500;
    const leitura = Math.max(2800, (vinculo.imagem || '').length * 32);
    const primeiroImpacto = segmentos.findIndex((s) => s.efeito === 'impacto');

    const cena = segmentos.length
      ? h('p', { class: 'filme-cena' }, segmentos.map((s, i) => {
        // Expressões com o mesmo efeito (ex.: "chave seccionadora") ficam com destaque contínuo.
        const emenda = s.efeito && s.efeito === segmentos[i + 1]?.efeito;
        return [
          h('span', { class: s.efeito ? `p fx-${s.efeito}` : 'p', style: `--i:${i}` }, emenda ? s.texto + s.depois : s.texto),
          emenda ? null : s.depois,
        ];
      }))
      : h('p', { class: 'filme-cena cena-vazia' }, 'Este item ainda não tem cena. Imagine uma agora.');

    const quadro = h('div', {
      class: primeiroImpacto >= 0 ? 'quadro com-impacto' : 'quadro',
      style: primeiroImpacto >= 0 ? `--tremor:${ATRASO_CENA + primeiroImpacto * PASSO_PALAVRA + 150}ms` : null,
    },
    h('p', { class: 'filme-passo' }, `Lugar ${locus.ordem} · parada ${passo + 1} de ${total}`),
    h('div', { class: 'palco-moldura' }, desenharCenario({ lugar: locus.nome, palavraChave, segmentos })),
    h('h2', { class: 'filme-locus', tabindex: '-1' }, locus.nome),
    cena,
    h('p', { class: 'filme-item', style: `--d-item:${atrasoItem}ms` },
      h('span', {}, 'Guardado aqui: '), h('strong', {}, item.texto)),
    );
    return { quadro, duracao: atrasoItem + leitura };
  }

  function quadroFinal() {
    return h('div', { class: 'quadro' },
      h('p', { class: 'filme-passo' }, 'Fim do filme'),
      h('h2', { class: 'filme-locus', tabindex: '-1' }, 'Agora sem ajuda'),
      h('p', { class: 'filme-cena', style: 'opacity:1' },
        `Você passou por ${plural(total, 'lugar', 'lugares')}. Feche os olhos, ande pelo ${palacio.nome} e veja cada cena antes de conferir.`),
      h('div', { class: 'acoes' },
        h('a', { class: 'botao', href: hrefPercurso }, 'Percorrer agora'),
        h('button', { type: 'button', class: 'botao secundario', onclick: () => { continuar(); ir(0, true); } }, 'Ver de novo'),
      ),
    );
  }

  function ir(novo, focar = false) {
    passo = Math.max(0, Math.min(total, novo));
    clearTimeout(timer);
    atualizarTrilha();
    botaoAnterior.disabled = passo === 0;
    botaoProximo.disabled = passo >= total;
    botaoPausa.disabled = passo >= total;

    if (passo >= total) {
      tela.replaceChildren(quadroFinal());
      if (focar) tela.querySelector('h2')?.focus();
      return;
    }
    const { quadro, duracao } = quadroDaParada(roteiro[passo]);
    tela.replaceChildren(quadro);
    if (focar) tela.querySelector('h2')?.focus();
    agendar(duracao);
  }

  botaoPausa.addEventListener('click', () => (pausado ? continuar() : pausar()));
  botaoAnterior.addEventListener('click', () => ir(passo - 1, true));
  botaoProximo.addEventListener('click', () => ir(passo + 1, true));

  function aoTeclar(evento) {
    if (evento.altKey || evento.ctrlKey || evento.metaKey) return;
    if (evento.target.closest?.('input, textarea, select, dialog')) return;
    if (evento.key === 'ArrowRight') { evento.preventDefault(); ir(passo + 1, true); }
    if (evento.key === 'ArrowLeft') { evento.preventDefault(); ir(passo - 1, true); }
    if (evento.key === ' ' && !evento.target.closest?.('button, a')) {
      evento.preventDefault();
      if (passo < total) { if (pausado) continuar(); else pausar(); }
    }
  }
  document.addEventListener('keydown', aoTeclar);

  anunciar(`Filme de ${plural(total, 'lugar', 'lugares')}.`);
  ir(0);

  return () => {
    clearTimeout(timer);
    document.removeEventListener('keydown', aoTeclar);
  };
}
