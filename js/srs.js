/**
 * srs.js — repetição espaçada por caixas de Leitner.
 *
 * Cinco caixas. O intervalo até a próxima revisão depende da caixa:
 *   caixa 1 → 1 dia, 2 → 3 dias, 3 → 7 dias, 4 → 16 dias, 5 → 35 dias.
 *
 * Respostas:
 *   errei   → volta para a caixa 1 e revisa no MESMO dia; conta como erro.
 *   dificil → mantém a caixa e agenda pelo intervalo dela; conta como acerto.
 *   facil   → avança uma caixa (no máximo a 5) e agenda pelo novo intervalo; conta como acerto.
 *
 * Datas são strings locais 'AAAA-MM-DD' (sem fuso), para comparar como texto.
 */

export const INTERVALOS = [1, 3, 7, 16, 35];
export const CAIXA_MAX = INTERVALOS.length;
export const RESPOSTAS = ['errei', 'dificil', 'facil'];

const doisDigitos = (n) => String(n).padStart(2, '0');

function paraTexto(data) {
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;
}

function paraData(texto) {
  const [a, m, d] = texto.split('-').map(Number);
  return new Date(a, m - 1, d);
}

/** Data de hoje no fuso do aparelho, no formato 'AAAA-MM-DD'. */
export function hoje() {
  return paraTexto(new Date());
}

export function somarDias(texto, dias) {
  const data = paraData(texto);
  data.setDate(data.getDate() + dias);
  return paraTexto(data);
}

/** Estado inicial de um vínculo novo: caixa 1, disponível para revisar já. */
export function novo(dataHoje = hoje()) {
  return { caixa: 1, proximaRevisao: dataHoje, acertos: 0, erros: 0 };
}

/** O vínculo está na hora de ser revisado? */
export function vencido(srs, dataHoje = hoje()) {
  return !srs?.proximaRevisao || srs.proximaRevisao <= dataHoje;
}

/** Aplica uma resposta e devolve um NOVO estado (não altera o recebido). */
export function avaliar(srs, resposta, dataHoje = hoje()) {
  if (!RESPOSTAS.includes(resposta)) throw new Error(`Resposta inválida: ${resposta}`);
  const atual = { ...novo(dataHoje), ...srs };
  const caixaAtual = Math.min(Math.max(1, atual.caixa | 0), CAIXA_MAX);

  if (resposta === 'errei') {
    return { ...atual, caixa: 1, proximaRevisao: dataHoje, erros: atual.erros + 1 };
  }

  const caixa = resposta === 'facil' ? Math.min(caixaAtual + 1, CAIXA_MAX) : caixaAtual;
  return {
    ...atual,
    caixa,
    proximaRevisao: somarDias(dataHoje, INTERVALOS[caixa - 1]),
    acertos: atual.acertos + 1,
  };
}
