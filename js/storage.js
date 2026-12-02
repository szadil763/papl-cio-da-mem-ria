/**
 * storage.js — camada de persistência.
 *
 * O resto do app SÓ fala com este módulo, e sempre de forma assíncrona.
 * Hoje a implementação é localStorage; na V2 ela será trocada por Firestore
 * mantendo exatamente as mesmas funções exportadas.
 *
 * Coleções:
 *   palacios  { id, nome, criadoEm, fotoURL, loci: [{ id, ordem, nome }] }
 *   baralhos  { id, nome, area, criadoEm, itens: [{ id, ordem, texto, palavraChave? }] }
 *   vinculos  { id, palacioId, baralhoId, locusId, itemId, imagem,
 *               srs: { caixa, proximaRevisao, acertos, erros } }
 *   mapas     { id, nome, criadoEm, origem?, raiz: No }
 *             No = { id, texto, filhos: [No], baralhoId?, itemId? }
 *   simulados { id, bancoId, modo, tema, iniciadoEm, limiteMin, status,
 *               questoes: [{ id, ordem, resposta, conferida }], ...resultado }
 *
 * Mapa para o Firestore (V2):
 *   listar(c)            -> getDocs(collection(db, 'usuarios', uid, c))
 *   obter(c, id)         -> getDoc(doc(db, 'usuarios', uid, c, id))
 *   salvar(c, obj)       -> setDoc(doc(...), obj)
 *   remover(c, id)       -> deleteDoc(doc(...))
 *   consultar(c, filtro) -> query(collection(...), where(campo, '==', valor), ...)
 *   removerOnde(c, f)    -> writeBatch com os resultados de consultar
 * Os filtros são objetos de igualdade simples justamente para caber em where().
 */

const PREFIXO = 'pm:v1:';
const COLECOES = new Set(['palacios', 'baralhos', 'vinculos', 'mapas', 'simulados']);
const CHAVE_SEMEADO = PREFIXO + 'semeado';          // legado: semente versão 1
const CHAVE_VERSAO_SEMENTE = PREFIXO + 'semente-versao';

function verificar(colecao) {
  if (!COLECOES.has(colecao)) throw new Error(`Coleção desconhecida: ${colecao}`);
}

function ler(colecao) {
  const bruto = localStorage.getItem(PREFIXO + colecao);
  if (!bruto) return [];
  try {
    const lista = JSON.parse(bruto);
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

function gravar(colecao, lista) {
  localStorage.setItem(PREFIXO + colecao, JSON.stringify(lista));
}

const copia = (valor) => structuredClone(valor);

const atende = (obj, filtro) =>
  Object.entries(filtro).every(([campo, valor]) => obj[campo] === valor);

/** Gera um id único. randomUUID só existe em contexto seguro (https ou localhost). */
export function novoId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export async function listar(colecao) {
  verificar(colecao);
  return copia(ler(colecao));
}

export async function obter(colecao, id) {
  verificar(colecao);
  const achado = ler(colecao).find((obj) => obj.id === id);
  return achado ? copia(achado) : null;
}

export async function consultar(colecao, filtro = {}) {
  verificar(colecao);
  return copia(ler(colecao).filter((obj) => atende(obj, filtro)));
}

/** Cria ou atualiza. Devolve o objeto salvo (com id). */
export async function salvar(colecao, objeto) {
  verificar(colecao);
  const registro = copia(objeto);
  if (!registro.id) registro.id = novoId();
  const lista = ler(colecao);
  const i = lista.findIndex((obj) => obj.id === registro.id);
  if (i >= 0) lista[i] = registro;
  else lista.push(registro);
  gravar(colecao, lista);
  return copia(registro);
}

export async function remover(colecao, id) {
  verificar(colecao);
  gravar(colecao, ler(colecao).filter((obj) => obj.id !== id));
}

/** Remove todos os registros que atendem ao filtro. Devolve quantos removeu. */
export async function removerOnde(colecao, filtro) {
  verificar(colecao);
  const lista = ler(colecao);
  const restantes = lista.filter((obj) => !atende(obj, filtro));
  gravar(colecao, restantes);
  return lista.length - restantes.length;
}

/** Versão da semente já aplicada neste aparelho (0 = nunca semeado). */
export async function versaoSemente() {
  const versao = Number(localStorage.getItem(CHAVE_VERSAO_SEMENTE));
  if (versao) return versao;
  return localStorage.getItem(CHAVE_SEMEADO) !== null ? 1 : 0;
}

/** Acrescenta registros da semente (nunca substitui) e anota a versão. */
export async function semear(novos, versao) {
  for (const colecao of COLECOES) {
    if (novos[colecao]?.length) gravar(colecao, [...ler(colecao), ...novos[colecao]]);
  }
  localStorage.setItem(CHAVE_VERSAO_SEMENTE, String(versao));
}

/** Confere se o armazenamento funciona (modo privado, cota cheia etc.). */
export async function disponivel() {
  try {
    const teste = PREFIXO + 'teste';
    localStorage.setItem(teste, '1');
    localStorage.removeItem(teste);
    return true;
  } catch {
    return false;
  }
}
