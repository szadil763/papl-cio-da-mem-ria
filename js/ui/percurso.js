/**
 * ui/percurso.js — tela Percurso (a revisão).
 *
 * O percurso SEMPRE segue a ordem dos lugares do palácio. Os itens vencidos
 * ganham destaque e só eles mexem nas caixas de Leitner; os demais podem ser
 * revisados como treino, sem alterar o agendamento.
 * Ao final: placar, lista do que revisar e "repercorrer os que errei".
 */

import * as db from '../storage.js';
import * as srs from '../srs.js';
import { h, titulo, anunciar, vazio, naoEncontrado, porOrdem, plural, formatarData } from './comum.js';
import * as filme from './filme.js';

const RESPOSTAS = [
  { valor: 'errei', rotulo: 'Errei', tecla: '1' },
  { valor: 'dificil', rotulo: 'Difícil', tecla: '2' },
  { valor: 'facil', rotulo: 'Fácil', tecla: '3' },
];

export async function render(raiz, [palacioId, baralhoId, modo]) {
  if (palacioId && baralhoId && modo === 'filme') return filme.render(raiz, palacioId, baralhoId);
  if (palacioId && baralhoId) return caminhar(raiz, palacioId, baralhoId);
  return escolher(raiz);
}

// ---------- Escolha do percurso ----------

async function escolher(raiz) {
  const [palacios, baralhos, vinculos] = await Promise.all([
    db.listar('palacios'), db.listar('baralhos'), db.listar('vinculos'),
  ]);
  const hoje = srs.hoje();

  const grupos = new Map();
  for (const v of vinculos) {
    const chave = `${v.palacioId}|${v.baralhoId}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(v);
  }

  const percursos = [...grupos.values()].map((lista) => {
    const palacio = palacios.find((p) => p.id === lista[0].palacioId);
    const baralho = baralhos.find((b) => b.id === lista[0].baralhoId);
    if (!palacio || !baralho) return null;
    const vencidos = lista.filter((v) => srs.vencido(v.srs, hoje)).length;
    const proxima = lista.map((v) => v.srs?.proximaRevisao).filter(Boolean).sort()[0];
    return { palacio, baralho, total: lista.length, vencidos, proxima };
  }).filter(Boolean).sort((a, b) => b.vencidos - a.vencidos || a.palacio.nome.localeCompare(b.palacio.nome));

  raiz.append(
    titulo('Percurso'),
    h('p', { class: 'dica' }, 'Caminhe pelo palácio na ordem dos lugares. Em cada um, tente lembrar o que está guardado ali antes de revelar.'),
  );

  if (!percursos.length) {
    raiz.append(vazio('Nada para percorrer ainda: ancore um baralho num palácio primeiro.',
      h('a', { class: 'botao', href: '#/ancorar' }, 'Ancorar um baralho')));
    return;
  }

  const totalVencidos = percursos.reduce((soma, p) => soma + p.vencidos, 0);
  raiz.append(h('p', { class: 'meta', style: 'margin-bottom:.75rem' },
    totalVencidos ? `${plural(totalVencidos, 'item para revisar', 'itens para revisar')} hoje.` : 'Tudo em dia por hoje.'));

  raiz.append(h('ul', { class: 'cartoes' }, percursos.map((p) => {
    const href = `#/percurso/${encodeURIComponent(p.palacio.id)}/${encodeURIComponent(p.baralho.id)}`;
    return h('li', { class: 'cartao' },
      h('h2', {}, h('a', { href }, p.baralho.nome)),
      h('p', { class: 'meta' }, `em ${p.palacio.nome} · ${plural(p.total, 'lugar', 'lugares')}`),
      h('p', { style: 'margin:.5rem 0 0' },
        p.vencidos
          ? h('span', { class: 'selo vencido' }, `${p.vencidos} para revisar hoje`)
          : h('span', { class: 'selo' }, `em dia · próxima em ${formatarData(p.proxima)}`)),
      h('div', { class: 'acoes' },
        h('a', { class: p.vencidos ? 'botao' : 'botao secundario', href }, p.vencidos ? 'Percorrer' : 'Percorrer mesmo assim'),
        h('a', { class: 'botao secundario', href: `${href}/filme` }, '▶ Assistir filme'),
      ),
    );
  })));
}

// ---------- Caminhada ----------

async function caminhar(raiz, palacioId, baralhoId) {
  const palacio = await db.obter('palacios', palacioId);
  const baralho = await db.obter('baralhos', baralhoId);
  if (!palacio) return naoEncontrado(raiz, 'Palácio', '#/percurso');
  if (!baralho) return naoEncontrado(raiz, 'Baralho', '#/percurso');

  const vinculos = await db.consultar('vinculos', { palacioId, baralhoId });
  const locusPorId = new Map(palacio.loci.map((l) => [l.id, l]));
  const itemPorId = new Map(baralho.itens.map((i) => [i.id, i]));

  // O roteiro completo, na ordem dos lugares.
  const roteiroCompleto = vinculos
    .filter((v) => locusPorId.has(v.locusId) && itemPorId.has(v.itemId))
    .map((v) => ({ vinculo: v, locus: locusPorId.get(v.locusId), item: itemPorId.get(v.itemId) }))
    .sort((a, b) => porOrdem(a.locus, b.locus));

  raiz.append(
    titulo('Percurso'),
    h('p', { class: 'subtitulo' }, `${baralho.nome} · em ${palacio.nome}`),
  );
  if (!roteiroCompleto.length) {
    raiz.append(vazio('Este baralho ainda não tem itens ancorados neste palácio.',
      h('a', { class: 'botao', href: `#/ancorar/${encodeURIComponent(palacioId)}/${encodeURIComponent(baralhoId)}` }, 'Ancorar agora')));
    return;
  }

  const area = h('div');
  raiz.append(area);

  const estado = { roteiro: roteiroCompleto, passo: 0, revelado: false, resultados: [], repercurso: false };

  function iniciar(roteiro, repercurso) {
    Object.assign(estado, { roteiro, passo: 0, revelado: false, resultados: [], repercurso });
    desenhar(true);
  }

  function desenhar(focar = false) {
    const terminou = estado.passo >= estado.roteiro.length;
    area.replaceChildren(terminou ? telaFinal() : telaParada());
    if (focar) (area.querySelector('[data-foco]') ?? area.querySelector('h2'))?.focus();
  }

  function telaParada() {
    const { vinculo, locus, item } = estado.roteiro[estado.passo];
    const total = estado.roteiro.length;
    const contaParaCaixa = srs.vencido(vinculo.srs);

    const parada = h('section', { class: 'parada', 'aria-labelledby': 'parada-lugar' },
      contaParaCaixa
        ? h('span', { class: 'selo vencido' }, 'Revisão de hoje')
        : h('span', { class: 'selo' }, 'Treino · não muda o agendamento'),
      h('p', { class: 'rotulo' }, `Lugar ${locus.ordem} do palácio`),
      h('h2', { class: 'locus-grande', id: 'parada-lugar', tabindex: '-1' }, locus.nome),
    );

    if (!estado.revelado) {
      parada.append(
        h('p', {}, 'O que está guardado aqui? Tente lembrar a cena antes de revelar.'),
        h('button', {
          type: 'button', class: 'botao grande', 'data-foco': true,
          onclick: () => { estado.revelado = true; desenhar(); area.querySelector('.revelado h3')?.focus(); },
        }, 'Revelar'),
      );
    } else {
      parada.append(h('div', { class: 'revelado' },
        h('h3', { class: 'item-atual', tabindex: '-1' }, item.texto),
        vinculo.imagem ? h('blockquote', { class: 'cena' }, vinculo.imagem) : h('p', { class: 'cena-vazia' }, 'Sem cena registrada.'),
        h('p', { class: 'rotulo', id: 'avaliacao-rotulo', style: 'margin-top:1rem' }, 'Como foi lembrar?'),
        h('div', { class: 'avaliacao', role: 'group', 'aria-labelledby': 'avaliacao-rotulo' },
          RESPOSTAS.map((r) => h('button', {
            type: 'button', class: `botao ${r.valor}`, 'aria-keyshortcuts': r.tecla,
            onclick: () => responder(r.valor),
          }, r.rotulo, h('kbd', { 'aria-hidden': 'true' }, r.tecla))),
        ),
      ));
    }

    return h('div', {},
      h('div', { class: 'progresso' },
        h('span', {}, `${estado.repercurso ? 'Repercurso · ' : ''}Parada ${estado.passo + 1} de ${total}`),
        h('progress', { max: total, value: estado.passo, 'aria-label': 'Progresso do percurso' }),
      ),
      parada,
    );
  }

  async function responder(resposta) {
    if (estado.ocupado) return; // evita resposta dupla em toques rápidos
    estado.ocupado = true;
    const atual = estado.roteiro[estado.passo];
    const contou = srs.vencido(atual.vinculo.srs);
    if (contou) {
      atual.vinculo = await db.salvar('vinculos', { ...atual.vinculo, srs: srs.avaliar(atual.vinculo.srs, resposta) });
    }
    estado.resultados.push({ ...atual, resposta, contou });
    estado.passo += 1;
    estado.revelado = false;
    estado.ocupado = false;
    const rotulo = RESPOSTAS.find((r) => r.valor === resposta).rotulo;
    anunciar(`${rotulo}. ${estado.passo < estado.roteiro.length ? 'Próximo lugar.' : 'Fim do percurso.'}`);
    desenhar(true);
  }

  function telaFinal() {
    const { resultados } = estado;
    const acertos = resultados.filter((r) => r.resposta !== 'errei').length;
    const errados = resultados.filter((r) => r.resposta === 'errei');
    const paraRevisar = resultados.filter((r) => r.resposta !== 'facil');

    return h('section', { class: 'parada' },
      h('h2', { tabindex: '-1' }, 'Fim do percurso'),
      h('p', { class: 'placar' }, `${acertos} de ${resultados.length}`),
      h('p', {}, acertos === resultados.length
        ? 'Você lembrou de tudo. O palácio está firme.'
        : `Você lembrou ${plural(acertos, 'item', 'itens')}.`),
      paraRevisar.length ? h('div', {},
        h('h3', { style: 'margin-top:1rem' }, 'Para revisar'),
        h('ul', { class: 'revisar' }, paraRevisar.map((r) => h('li', {},
          h('div', {},
            h('span', { class: 'lugar' }, `${r.locus.ordem}. ${r.locus.nome}`),
            h('span', { class: `marcador ${r.resposta}` }, r.resposta === 'errei' ? 'errei' : 'difícil'),
          ),
          h('div', {}, r.item.texto),
        ))),
      ) : null,
      h('div', { class: 'acoes' },
        errados.length ? h('button', {
          type: 'button', class: 'botao',
          onclick: () => iniciar(errados.map(({ vinculo, locus, item }) => ({ vinculo, locus, item })), true),
        }, `Repercorrer os que errei (${errados.length})`) : null,
        h('button', { type: 'button', class: 'botao secundario', onclick: () => iniciar(roteiroCompleto.map(atualizado), false) }, 'Percorrer de novo'),
        h('a', { class: 'botao secundario', href: '#/percurso' }, 'Voltar aos percursos'),
      ),
    );
  }

  // Ao reiniciar, usa o estado de SRS mais recente de cada vínculo.
  function atualizado(parada) {
    const ultimo = [...estado.resultados].reverse().find((r) => r.vinculo.id === parada.vinculo.id);
    return ultimo ? { ...parada, vinculo: ultimo.vinculo } : parada;
  }

  // Atalhos: 1 errei, 2 difícil, 3 fácil (só com a resposta revelada).
  function aoTeclar(evento) {
    if (!estado.revelado || evento.altKey || evento.ctrlKey || evento.metaKey) return;
    if (evento.target.closest?.('input, textarea, select, dialog')) return;
    const r = RESPOSTAS.find((x) => x.tecla === evento.key);
    if (r) { evento.preventDefault(); responder(r.valor); }
  }
  document.addEventListener('keydown', aoTeclar);

  desenhar();
  return () => document.removeEventListener('keydown', aoTeclar);
}
