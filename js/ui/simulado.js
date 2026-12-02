/**
 * ui/simulado.js — tela Simulado.
 *
 *   #/simulado                      início: regras, continuar, histórico
 *   #/simulado/treino               escolher tema e quantidade
 *   #/simulado/prova/:tentativaId   responder (completo ou treino)
 *   #/simulado/resultado/:id        resultado e revisão
 *
 * O simulado MEDE o conhecimento; quem estuda é o palácio. Cada questão errada
 * aponta o baralho do assunto. Sem ranking, sem sequência de dias.
 * As regras e as questões estão em data/simulado-transito.json; a lógica
 * (sorteio, correção, tempo) está em js/simulado.js.
 */

import * as db from '../storage.js';
import { h, titulo, anunciar, confirmar, plural, vazio, naoEncontrado } from './comum.js';
import {
  novaTentativa, restanteMs, corrigir, finalizar, formatarTempo, validarBanco, questoesDoTema,
  QTD_TREINO, MAX_HISTORICO,
} from '../simulado.js';

const enc = encodeURIComponent;
const ARQUIVO_BANCO = 'data/simulado-transito.json';
let bancoEmCache = null;

async function carregarBanco() {
  if (bancoEmCache) return bancoEmCache;
  const resposta = await fetch(ARQUIVO_BANCO);
  if (!resposta.ok) throw new Error(`Falha ao carregar o banco de questões (${resposta.status})`);
  const banco = await resposta.json();
  const problemas = validarBanco(banco);
  if (problemas.length) throw new Error(`Banco de questões inválido: ${problemas[0]}`);
  bancoEmCache = banco;
  return banco;
}

export async function render(raiz, [acao, id]) {
  let banco;
  try {
    banco = await carregarBanco();
  } catch (erro) {
    console.error(erro);
    raiz.append(titulo('Simulado'), vazio('Não foi possível carregar as questões. Verifique a conexão e tente de novo.'));
    return;
  }
  if (acao === 'prova' && id) return prova(raiz, banco, id);
  if (acao === 'resultado' && id) return resultado(raiz, banco, id);
  if (acao === 'treino') return treino(raiz, banco);
  return inicio(raiz, banco);
}

// ---------- Comuns ----------

const dataCurta = (iso) => `${new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

async function iniciar(banco, opcoes) {
  const andamento = await db.consultar('simulados', { bancoId: banco.id, status: 'andamento' });
  if (andamento.length) {
    const ok = await confirmar('Você tem um simulado em andamento. Começar outro descarta o anterior.', {
      tituloDialogo: 'Começar um novo?', ok: 'Descartar e começar', perigo: true,
    });
    if (!ok) return;
    for (const antigo of andamento) await db.remover('simulados', antigo.id);
  }
  const tentativa = novaTentativa(banco, opcoes, { id: db.novoId() });
  if (!tentativa.questoes.length) return;
  await db.salvar('simulados', tentativa);
  location.hash = `#/simulado/prova/${enc(tentativa.id)}`;
}

/** Guarda só os últimos simulados finalizados. */
async function podar(bancoId) {
  const feitos = (await db.consultar('simulados', { bancoId, status: 'finalizado' }))
    .sort((a, b) => b.finalizadoEm.localeCompare(a.finalizadoEm));
  for (const velho of feitos.slice(MAX_HISTORICO)) await db.remover('simulados', velho.id);
}

const nomeDoModo = (t, banco) => {
  if (t.modo === 'completo') return 'Simulado completo';
  const tema = banco.temas.find((x) => x.id === t.tema)?.nome;
  return tema ? `Treino: ${tema}` : 'Treino: todos os temas';
};

// ---------- Início ----------

async function inicio(raiz, banco) {
  const todos = await db.consultar('simulados', { bancoId: banco.id });
  const andamento = todos.filter((t) => t.status === 'andamento').sort((a, b) => b.iniciadoEm.localeCompare(a.iniciadoEm))[0];
  const feitos = todos.filter((t) => t.status === 'finalizado').sort((a, b) => b.finalizadoEm.localeCompare(a.finalizadoEm));
  const p = banco.prova;

  raiz.append(
    titulo('Simulado'),
    h('p', { class: 'subtitulo' }, banco.nome),
    h('p', { class: 'dica' }, banco.descricao),
    h('ul', { class: 'sm-regras' },
      h('li', {}, `${p.questoes} questões de múltipla escolha, 4 alternativas e só 1 correta`),
      h('li', {}, `${p.minimo} acertos para ser aprovado`),
      h('li', {}, `${p.minutos} minutos`)),
    h('p', { class: 'dica' }, p.confira),
  );

  if (andamento) {
    const respondidas = andamento.questoes.filter((q) => q.resposta !== null).length;
    raiz.append(h('div', { class: 'sm-continuar' },
      h('p', {}, h('strong', {}, 'Simulado em andamento. '), `${nomeDoModo(andamento, banco)}: ${respondidas} de ${andamento.questoes.length} respondidas.`),
      h('a', { class: 'botao', href: `#/simulado/prova/${enc(andamento.id)}` }, 'Continuar')));
  }

  raiz.append(
    h('div', { class: 'acoes' },
      h('button', { type: 'button', class: andamento ? 'botao secundario' : 'botao', onclick: () => iniciar(banco, { modo: 'completo' }) }, 'Fazer simulado completo'),
      h('a', { class: 'botao secundario', href: '#/simulado/treino' }, 'Treino por tema')),
    h('p', { class: 'dica' }, 'O simulado mede o que você já sabe. Para estudar, use o palácio: cada questão errada aponta o baralho do assunto.'),
    h('div', { class: 'acoes' }, h('a', { class: 'link-botao', href: `#/mapas/${enc(banco.mapaId)}` }, 'Estudar o conteúdo no mapa')),
  );

  if (feitos.length) {
    raiz.append(
      h('h2', { style: 'margin-top:1.25rem' }, 'Seus últimos simulados'),
      h('ul', { class: 'sm-historico' }, feitos.slice(0, 10).map((t) => {
        const aprov = t.modo === 'completo' ? (t.aprovado ? ' · aprovado' : ' · reprovado') : '';
        return h('li', {}, h('a', { href: `#/simulado/resultado/${enc(t.id)}` },
          h('span', { class: 'sm-hist-nome' }, nomeDoModo(t, banco)),
          h('span', { class: 'sm-hist-nota' }, `${t.acertos}/${t.total}${aprov}`),
          h('span', { class: 'meta' }, `${dataCurta(t.finalizadoEm)} · ${formatarTempo(t.tempoSeg)}`)));
      })),
    );
  }
}

// ---------- Treino: escolher tema ----------

function treino(raiz, banco) {
  const tema = h('select', { id: 'treino-tema', name: 'tema' },
    h('option', { value: '' }, `Todos os temas (${banco.questoes.length} questões)`),
    banco.temas.map((t) => h('option', { value: t.id }, `${t.nome} (${questoesDoTema(banco, t.id).length} questões)`)));
  const qtd = h('select', { id: 'treino-qtd', name: 'quantidade' },
    [5, 10, 20].map((n) => h('option', { value: String(n), selected: n === QTD_TREINO }, `${n} questões`)));

  raiz.append(
    titulo('Treino por tema'),
    h('p', { class: 'dica' }, 'Responda e veja a explicação logo em seguida. Não tem tempo nem nota de aprovação.'),
    h('form', { onsubmit: (e) => { e.preventDefault(); iniciar(banco, { modo: 'treino', tema: tema.value || null, quantidade: Number(qtd.value) }); } },
      h('div', { class: 'campo' }, h('label', { for: 'treino-tema' }, 'Tema'), tema),
      h('div', { class: 'campo' }, h('label', { for: 'treino-qtd' }, 'Quantidade'), qtd),
      h('div', { class: 'acoes' },
        h('button', { type: 'submit', class: 'botao' }, 'Começar o treino'),
        h('a', { class: 'botao secundario', href: '#/simulado' }, 'Voltar'))),
  );
}

// ---------- A prova ----------

async function prova(raiz, banco, id) {
  const t = await db.obter('simulados', id);
  if (!t || t.bancoId !== banco.id) return naoEncontrado(raiz, 'Simulado', '#/simulado');
  if (t.status === 'finalizado') { location.replace(`#/simulado/resultado/${enc(id)}`); return; }

  const completo = t.modo === 'completo';
  const total = t.questoes.length;
  const porId = new Map(banco.questoes.map((q) => [q.id, q]));
  const nomeTema = new Map(banco.temas.map((x) => [x.id, x.nome]));
  const naoRespondidas = () => t.questoes.filter((x) => x.resposta === null).length;
  let indice = Math.max(0, t.questoes.findIndex((x) => x.resposta === null));
  let encerrando = false;
  let intervalo = null;

  async function terminar(porTempo = false) {
    if (encerrando) return;
    encerrando = true;
    clearInterval(intervalo);
    const fim = finalizar(t, banco, porTempo ? Date.parse(t.iniciadoEm) + t.limiteMin * 60_000 : Date.now());
    await db.salvar('simulados', fim);
    await podar(banco.id);
    if (porTempo) anunciar('O tempo acabou. Prova finalizada.');
    location.hash = `#/simulado/resultado/${enc(t.id)}`;
  }

  // Aberta de novo depois de o tempo acabar: finaliza na hora.
  if (completo && restanteMs(t) <= 0) { await terminar(true); return; }

  const salvar = () => db.salvar('simulados', t);

  // ----- Cabeçalho -----
  const contador = h('p', { class: 'sm-contador' });
  const tempo = completo ? h('p', { class: 'sm-tempo', role: 'timer', 'aria-label': 'Tempo restante' }) : null;
  const barra = h('progress', { max: total, value: 0, 'aria-label': 'Questões respondidas' });
  const grade = h('div', { class: 'sm-grade', role: 'group', 'aria-label': 'Ir para a questão' });
  const botoesGrade = t.questoes.map((_, i) => h('button', { type: 'button', class: 'sm-num', onclick: () => { indice = i; desenhar(true); } }, String(i + 1)));
  grade.append(...botoesGrade);
  const corpo = h('div');

  function atualizarCabecalho() {
    contador.textContent = `Questão ${indice + 1} de ${total}`;
    barra.value = total - naoRespondidas();
    botoesGrade.forEach((b, i) => {
      const respondida = t.questoes[i].resposta !== null;
      b.className = `sm-num${respondida ? ' resp' : ''}${i === indice ? ' atual' : ''}`;
      b.setAttribute('aria-label', `Questão ${i + 1}, ${respondida ? 'respondida' : 'sem resposta'}${i === indice ? ', atual' : ''}`);
      if (i === indice) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }

  async function confirmarFim() {
    const faltam = naoRespondidas();
    if (faltam) {
      const ok = await confirmar(`${plural(faltam, 'questão está', 'questões estão')} sem resposta e contam como erradas. Finalizar mesmo assim?`,
        { tituloDialogo: completo ? 'Finalizar a prova?' : 'Encerrar o treino?', ok: 'Finalizar', perigo: true });
      if (!ok) return;
    }
    await terminar(false);
  }

  function desenhar(focar = false) {
    const item = t.questoes[indice];
    const q = porId.get(item.id);
    const travada = !completo && item.conferida;
    const ultima = indice === total - 1;

    const alternativas = item.ordem.map((original, pos) => {
      const estado = travada ? (original === q.correta ? 'certa' : item.resposta === original ? 'errada' : '') : '';
      return h('label', { class: `sm-alt${estado ? ` ${estado}` : ''}`, for: `alt-${pos}` },
        h('input', {
          type: 'radio', name: 'alternativa', id: `alt-${pos}`, value: String(original),
          checked: item.resposta === original, disabled: travada,
          onchange: async () => { item.resposta = original; await salvar(); atualizarCabecalho(); if (botaoPrincipal) botaoPrincipal.disabled = false; },
        }),
        h('span', { class: 'sm-letra', 'aria-hidden': 'true' }, 'ABCD'[pos]),
        h('span', { class: 'sm-texto' }, q.alternativas[original]),
        estado === 'certa' ? h('span', { class: 'sm-marca' }, '✓ Resposta certa') : null,
        estado === 'errada' ? h('span', { class: 'sm-marca' }, '✗ Sua resposta') : null);
    });

    let botaoPrincipal;
    if (completo) {
      botaoPrincipal = h('button', { type: 'button', class: 'botao', onclick: () => (ultima ? confirmarFim() : irPara(indice + 1)) }, ultima ? 'Finalizar prova' : 'Próxima');
    } else if (!item.conferida) {
      botaoPrincipal = h('button', {
        type: 'button', class: 'botao', disabled: item.resposta === null,
        onclick: async () => { item.conferida = true; await salvar(); desenhar(); document.getElementById('sm-explicacao')?.focus(); },
      }, 'Responder');
    } else {
      botaoPrincipal = h('button', { type: 'button', class: 'botao', onclick: () => (ultima ? confirmarFim() : irPara(indice + 1)) }, ultima ? 'Ver resultado' : 'Próxima');
    }

    const acertou = item.resposta === q.correta;
    const explicacao = travada ? h('div', { class: `sm-explicacao ${acertou ? 'certa' : 'errada'}`, id: 'sm-explicacao', tabindex: '-1' },
      h('p', { class: 'sm-veredito' }, acertou ? '✓ Você acertou.' : '✗ Resposta errada.'),
      h('p', {}, q.explicacao),
      h('a', { class: 'link-botao', href: `#/mapas/${enc(banco.mapaId)}/lista/no-${enc(q.baralhoId)}` }, 'Estudar este assunto')) : null;

    corpo.replaceChildren(h('section', { class: 'sm-questao', 'aria-labelledby': 'sm-enunciado' },
      h('p', { class: 'sm-tema' }, nomeTema.get(q.tema)),
      h('h2', { class: 'sm-enunciado', id: 'sm-enunciado', tabindex: '-1' }, q.enunciado),
      h('div', { class: 'sm-alternativas', role: 'radiogroup', 'aria-labelledby': 'sm-enunciado' }, alternativas),
      explicacao,
      h('div', { class: 'acoes' },
        h('button', { type: 'button', class: 'botao secundario', disabled: indice === 0, onclick: () => irPara(indice - 1) }, 'Anterior'),
        botaoPrincipal,
        ultima ? null : h('button', { type: 'button', class: 'link-botao', onclick: confirmarFim }, completo ? 'Finalizar prova' : 'Encerrar treino')),
    ));
    atualizarCabecalho();
    if (focar) { window.scrollTo(0, 0); corpo.querySelector('h2')?.focus(); }
  }

  const irPara = (novo) => { indice = Math.min(total - 1, Math.max(0, novo)); desenhar(true); };

  // ----- Cronômetro -----
  if (completo) {
    const avisados = new Set([10, 5, 1].filter((min) => restanteMs(t) / 1000 <= min * 60));
    const tique = () => {
      const ms = restanteMs(t);
      if (ms <= 0) { terminar(true); return; }
      const seg = Math.ceil(ms / 1000);
      tempo.textContent = `Tempo restante ${formatarTempo(seg)}`;
      tempo.classList.toggle('alerta', seg <= 300);
      for (const min of [10, 5, 1]) {
        if (seg <= min * 60 && !avisados.has(min)) { avisados.add(min); anunciar(`Faltam ${min} ${min === 1 ? 'minuto' : 'minutos'}.`); }
      }
    };
    tique();
    intervalo = setInterval(tique, 1000);
  }

  raiz.append(
    titulo(completo ? 'Simulado completo' : 'Treino'),
    h('div', { class: 'sm-topo' }, contador, tempo),
    barra,
    h('details', { class: 'acessorio', style: 'margin-top:.75rem' }, h('summary', {}, 'Ir para a questão'), grade),
    corpo,
  );
  desenhar();
  return () => clearInterval(intervalo);
}

// ---------- Resultado ----------

async function resultado(raiz, banco, id) {
  const t = await db.obter('simulados', id);
  if (!t || t.bancoId !== banco.id) return naoEncontrado(raiz, 'Simulado', '#/simulado');
  if (t.status !== 'finalizado') { location.replace(`#/simulado/prova/${enc(id)}`); return; }

  const r = corrigir(t, banco);
  const baralhos = new Map((await db.listar('baralhos')).map((b) => [b.id, b]));
  const nomeTema = new Map(banco.temas.map((x) => [x.id, x.nome]));
  const erradas = r.detalhes.filter((d) => !d.acertou);
  const completo = t.modo === 'completo';
  const minimo = banco.prova.minimo;

  const cartaoQuestao = (d) => {
    const q = d.questao;
    return h('li', { class: 'cartao sm-rev' },
      h('p', { class: 'meta' }, `Questão ${d.numero} · ${nomeTema.get(q.tema)}`),
      h('h3', {}, q.enunciado),
      d.acertou
        ? h('p', { class: 'sm-certa' }, `✓ Você acertou: ${q.alternativas[q.correta]}`)
        : [h('p', { class: 'sm-sua' }, d.respondida ? `✗ Sua resposta: ${q.alternativas[d.item.resposta]}` : '✗ Sem resposta'),
          h('p', { class: 'sm-certa' }, `✓ Resposta certa: ${q.alternativas[q.correta]}`)],
      h('p', {}, q.explicacao),
      h('a', { class: 'link-botao', href: `#/mapas/${enc(banco.mapaId)}/lista/no-${enc(q.baralhoId)}` },
        `Estudar: ${baralhos.get(q.baralhoId)?.nome ?? 'este assunto'}`));
  };

  raiz.append(
    titulo('Resultado'),
    h('p', { class: 'subtitulo' }, `${nomeDoModo(t, banco)} · ${dataCurta(t.finalizadoEm)}`),
    h('section', { class: 'parada' },
      h('p', { class: 'placar' }, `${r.acertos} de ${r.total}`),
      completo
        ? h('p', { class: `sm-status ${r.aprovado ? 'aprovado' : 'reprovado'}` }, r.aprovado ? '✓ Aprovado' : '✗ Reprovado')
        : h('p', { class: 'sm-status' }, `${r.percentual}% de acertos`),
      completo
        ? h('p', {}, r.aprovado
          ? `A nota mínima é de ${minimo} acertos.`
          : `Faltaram ${plural(r.faltam, 'acerto', 'acertos')} para os ${minimo} necessários.`)
        : null,
      h('p', { class: 'meta' }, `Tempo: ${formatarTempo(t.tempoSeg)}${t.limiteMin ? ` de ${t.limiteMin} min` : ''}`),
      completo ? h('p', { class: 'dica' }, 'Resultado de um simulado de estudo. Confira a regra vigente da prova no Detran-SP.') : null),
    h('h2', {}, 'Por tema'),
    h('ul', { class: 'sm-temas' }, Object.values(r.porTema).map((g) => h('li', {},
      h('span', { class: 'sm-tema-nome' }, g.nome),
      h('span', { class: 'sm-tema-nota' }, `${g.acertos}/${g.total}`),
      h('progress', { max: g.total, value: g.acertos, 'aria-label': `${g.nome}: ${g.acertos} de ${g.total}` })))),
  );

  if (erradas.length) {
    raiz.append(
      h('h2', {}, `Para revisar (${erradas.length})`),
      h('p', { class: 'dica' }, 'Leia a explicação e estude o baralho do assunto: é no palácio que a resposta fica na memória.'),
      h('ul', { class: 'cartoes' }, erradas.map(cartaoQuestao)));
  } else {
    raiz.append(h('p', { class: 'dica' }, 'Você acertou todas as questões. Bom trabalho!'));
  }
  raiz.append(
    h('details', { class: 'acessorio', style: 'margin-top:1rem' },
      h('summary', {}, 'Ver todas as questões'),
      h('ul', { class: 'cartoes', style: 'margin-top:.75rem' }, r.detalhes.map(cartaoQuestao))),
    h('div', { class: 'acoes' },
      completo ? h('button', { type: 'button', class: 'botao', onclick: () => iniciar(banco, { modo: 'completo' }) }, 'Fazer outro simulado') : null,
      erradas.length ? h('button', {
        type: 'button', class: completo ? 'botao secundario' : 'botao',
        onclick: () => iniciar(banco, { modo: 'treino', ids: erradas.map((d) => d.questao.id) }),
      }, 'Treinar as que errei') : null,
      h('a', { class: 'botao secundario', href: '#/simulado' }, 'Voltar ao simulado')),
  );
}
