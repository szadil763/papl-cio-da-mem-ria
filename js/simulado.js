/**
 * simulado.js — regras do simulado (sem DOM, testável no Node).
 *
 * Um BANCO (data/simulado-transito.json) tem temas, as regras da prova
 * (número de questões, nota mínima, tempo) e as questões. Uma TENTATIVA é o que
 * o usuário faz: um sorteio de questões, cada uma com as alternativas
 * embaralhadas, as respostas dadas e o estado (andamento ou finalizado).
 *
 *   - "completo": no formato da prova (30 questões na proporção dos temas),
 *     com tempo, sem resposta na hora; corrige no fim.
 *   - "treino": o usuário escolhe tema e quantidade e vê a explicação logo
 *     depois de responder cada questão.
 *
 * O simulado MEDE o conhecimento; quem estuda é o palácio. Por isso o resultado
 * aponta o baralho de cada questão errada. Não há ranking nem sequência de dias.
 *
 * `resposta` guarda o índice da alternativa NO BANCO (não na tela), então não
 * depende da ordem embaralhada. `ordem` é a permutação mostrada ao usuário.
 */

export const QTD_TREINO = 10;
export const MAX_HISTORICO = 30;

/** Embaralha uma cópia (Fisher–Yates). `aleatorio` permite testes determinísticos. */
export function embaralhar(lista, aleatorio = Math.random) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

export const questoesDoTema = (banco, tema) => banco.questoes.filter((q) => q.tema === tema);

/**
 * Escolhe os ids das questões.
 *   completo: `peso` de cada tema (12/10/3/5 = 30), sem repetir; se faltar questão
 *             num tema, completa com as de outros.
 *   treino:   `quantidade` do tema pedido (ou de todos), ou a lista exata em `ids`.
 */
export function sortearQuestoes(banco, { modo, tema = null, quantidade = QTD_TREINO, ids = null }, aleatorio = Math.random) {
  if (ids) return embaralhar(ids.filter((id) => banco.questoes.some((q) => q.id === id)), aleatorio);
  if (modo === 'treino') {
    const base = tema ? questoesDoTema(banco, tema) : banco.questoes;
    return embaralhar(base, aleatorio).slice(0, quantidade).map((q) => q.id);
  }
  const escolhidas = [];
  for (const t of banco.temas) {
    escolhidas.push(...embaralhar(questoesDoTema(banco, t.id), aleatorio).slice(0, t.peso).map((q) => q.id));
  }
  const alvo = banco.prova.questoes;
  if (escolhidas.length < alvo) {
    const resto = embaralhar(banco.questoes.filter((q) => !escolhidas.includes(q.id)), aleatorio);
    escolhidas.push(...resto.slice(0, alvo - escolhidas.length).map((q) => q.id));
  }
  return embaralhar(escolhidas, aleatorio);
}

export function novaTentativa(banco, opcoes, { agora = Date.now(), id, aleatorio = Math.random } = {}) {
  const ids = sortearQuestoes(banco, opcoes, aleatorio);
  return {
    id,
    bancoId: banco.id,
    modo: opcoes.modo,
    tema: opcoes.tema ?? null,
    iniciadoEm: new Date(agora).toISOString(),
    limiteMin: opcoes.modo === 'completo' ? banco.prova.minutos : null,
    status: 'andamento',
    questoes: ids.map((qid) => {
      const q = banco.questoes.find((x) => x.id === qid);
      return { id: qid, ordem: embaralhar(q.alternativas.map((_, i) => i), aleatorio), resposta: null, conferida: false };
    }),
  };
}

/** Milissegundos que faltam (null se não há limite). Pode ser negativo. */
export function restanteMs(tentativa, agora = Date.now()) {
  if (!tentativa.limiteMin) return null;
  return Date.parse(tentativa.iniciadoEm) + tentativa.limiteMin * 60_000 - agora;
}

/** Corrige uma tentativa. Questão sem resposta conta como errada. */
export function corrigir(tentativa, banco) {
  const porId = new Map(banco.questoes.map((q) => [q.id, q]));
  const porTema = {};
  for (const t of banco.temas) porTema[t.id] = { nome: t.nome, acertos: 0, total: 0 };
  const detalhes = tentativa.questoes.map((item, i) => {
    const questao = porId.get(item.id);
    const respondida = item.resposta !== null && item.resposta !== undefined;
    const acertou = respondida && item.resposta === questao.correta;
    const grupo = porTema[questao.tema];
    grupo.total += 1;
    if (acertou) grupo.acertos += 1;
    return { numero: i + 1, item, questao, respondida, acertou };
  });
  const acertos = detalhes.filter((d) => d.acertou).length;
  const total = detalhes.length;
  const completo = tentativa.modo === 'completo';
  return {
    total, acertos,
    respondidas: detalhes.filter((d) => d.respondida).length,
    percentual: total ? Math.round((acertos / total) * 100) : 0,
    aprovado: completo ? acertos >= banco.prova.minimo : null,
    faltam: completo ? Math.max(0, banco.prova.minimo - acertos) : null,
    porTema: Object.fromEntries(Object.entries(porTema).filter(([, g]) => g.total > 0)),
    detalhes,
  };
}

/** Marca a tentativa como finalizada e guarda o resultado resumido. */
export function finalizar(tentativa, banco, agora = Date.now()) {
  const r = corrigir(tentativa, banco);
  const duracao = Math.max(0, Math.round((agora - Date.parse(tentativa.iniciadoEm)) / 1000));
  const limite = tentativa.limiteMin ? tentativa.limiteMin * 60 : null;
  return {
    ...tentativa,
    status: 'finalizado',
    finalizadoEm: new Date(agora).toISOString(),
    tempoSeg: limite ? Math.min(duracao, limite) : duracao,
    acertos: r.acertos, total: r.total, aprovado: r.aprovado,
    porTema: Object.fromEntries(Object.entries(r.porTema).map(([k, g]) => [k, { acertos: g.acertos, total: g.total }])),
  };
}

/** "m:ss" ou "h:mm:ss". */
export function formatarTempo(segundos) {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const resto = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${resto}` : `${m}:${resto}`;
}

/** Valida a estrutura do banco; devolve a lista de problemas (vazia = ok). */
export function validarBanco(banco) {
  const erros = [];
  const temas = new Set((banco.temas ?? []).map((t) => t.id));
  const ids = new Set();
  if (!banco.prova?.questoes || !banco.prova?.minimo || !banco.prova?.minutos) erros.push('regras da prova incompletas');
  for (const q of banco.questoes ?? []) {
    if (ids.has(q.id)) erros.push(`id repetido: ${q.id}`);
    ids.add(q.id);
    if (!temas.has(q.tema)) erros.push(`${q.id}: tema desconhecido`);
    if (!q.enunciado || !q.explicacao) erros.push(`${q.id}: sem enunciado ou explicação`);
    if (!Array.isArray(q.alternativas) || q.alternativas.length !== 4 || new Set(q.alternativas).size !== 4) erros.push(`${q.id}: precisa de 4 alternativas diferentes`);
    if (!Number.isInteger(q.correta) || q.correta < 0 || q.correta > 3) erros.push(`${q.id}: correta inválida`);
  }
  return erros;
}
