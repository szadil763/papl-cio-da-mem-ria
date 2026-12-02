/**
 * mnemonic.js — gerador de cenas mnemônicas por template.
 *
 * Regra de ouro do método: a cena precisa fazer o ITEM agir sobre o OBJETO
 * do lugar (ou o lugar agir sobre o item). Uma cena em que os dois só
 * "aparecem juntos" não gruda na memória. Todos os padrões abaixo têm um
 * verbo de contato entre os dois.
 *
 * Ingredientes:
 *   - verbos de ação forte (esmaga, engole, morde...)
 *   - distorções (gigante, derretendo, em chamas, multiplicado...)
 *   - consequências sensoriais (som, cheiro, tremor)
 *   - padrões de frase que combinam palavra-chave do item + objeto do lugar
 *
 * Interface pública estável — a V3 troca o corpo de `sugerir` por uma
 * chamada a um modelo de linguagem sem mudar quem chama:
 *   async sugerir(item, locus) -> Promise<[string, string, string]>
 *     item:  { texto, palavraChave? }
 *     locus: { nome }
 */

// ---------- Gramática mínima (gênero, número e contrações) ----------

const FEMININOS = new Set([
  'chave', 'ponte', 'corrente', 'parede', 'rede', 'lente', 'fonte', 'tomada',
  'mão', 'tensão', 'pressão', 'lei', 'cor', 'dor', 'flor', 'luz', 'voz', 'vez',
  'cruz', 'noz', 'foz', 'paz',
  'enchente', 'tempestade', 'gaze', 'moto', 'árvore', 'grade',
]);
const MASCULINOS = new Set([
  'sistema', 'problema', 'programa', 'tema', 'mapa', 'dia', 'clima', 'diagrama',
  'esquema', 'teorema', 'planeta', 'alicate', 'motor', 'laser', 'pc', 'led',
  'coração', 'guarda', 'guardachuva',
]);
const SUFIXOS_FEMININOS = /(ção|são|dade|tude|gem|ice|ez|ie|ura)$/;

function singular(palavra) {
  if (palavra.endsWith('ões')) return palavra.slice(0, -3) + 'ão';
  if (palavra.endsWith('ães')) return palavra.slice(0, -3) + 'ão';
  if (/[rzl]es$/.test(palavra)) return palavra.slice(0, -2);
  if (palavra.endsWith('s')) return palavra.slice(0, -1);
  return palavra;
}

function ehPlural(palavra) {
  return palavra.length > 3 && /[^êéiu]s$/.test(palavra);
}

function ehFeminino(palavra) {
  const base = ehPlural(palavra) ? singular(palavra) : palavra;
  if (FEMININOS.has(base)) return true;
  if (MASCULINOS.has(base)) return false;
  if (SUFIXOS_FEMININOS.test(base)) return true;
  return base.endsWith('a');
}

const ARTIGOS = {
  def: { m: 'o', f: 'a', mp: 'os', fp: 'as' },
  indef: { m: 'um', f: 'uma', mp: 'uns', fp: 'umas' },
  a: { m: 'ao', f: 'à', mp: 'aos', fp: 'às' },
  de: { m: 'do', f: 'da', mp: 'dos', fp: 'das' },
  em: { m: 'no', f: 'na', mp: 'nos', fp: 'nas' },
};

/** Monta um "sintagma": o nome com o artigo e as contrações certas. */
function sintagma(nome, { fem = false, plural = false } = {}) {
  const chave = (fem ? 'f' : 'm') + (plural ? 'p' : '');
  const com = (tipo) => `${ARTIGOS[tipo][chave]} ${nome}`;
  return {
    nome, fem, plural,
    def: com('def'), indef: com('indef'),
    aoLugar: com('a'), doLugar: com('de'), noLugar: com('em'),
    pron: fem ? (plural ? 'elas' : 'ela') : (plural ? 'eles' : 'ele'),
  };
}

function analisar(texto) {
  const limpo = texto.trim().replace(/\s+/g, ' ');
  const primeira = limpo.split(' ')[0];
  const sigla = primeira.length > 1 && primeira === primeira.toUpperCase() && /\p{Lu}/u.test(primeira);
  const nome = sigla ? limpo : limpo.charAt(0).toLowerCase() + limpo.slice(1);
  const chave = primeira.toLowerCase().replace(/[^\p{L}\d]/gu, '');
  const plural = !sigla && ehPlural(chave);
  return sintagma(nome, { fem: ehFeminino(chave), plural });
}

/** Item: números viram um letreiro luminoso, que é concreto e "tocável". */
function sintagmaDoItem(palavraChave) {
  if (/\d/.test(palavraChave)) {
    return sintagma(`letreiro luminoso “${palavraChave.trim()}”`);
  }
  return analisar(palavraChave);
}

const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Flexiona um adjetivo terminado em -o / -e para o sintagma dado. */
function adj(masculino, alvo) {
  let forma = alvo.fem && masculino.endsWith('o') ? masculino.slice(0, -1) + 'a' : masculino;
  if (alvo.plural) forma += 's';
  return forma;
}

const conj = (verbo, sujeito) => (sujeito.plural ? verbo.p : verbo.s);
const flexiona = (singular, plural, sujeito) => (sujeito.plural ? plural : singular);

// ---------- Bancos ----------

const VERBOS = [
  ['esmaga', 'esmagando'], ['engole', 'engolindo'], ['martela', 'martelando'],
  ['morde', 'mordendo'], ['chuta', 'chutando'], ['lambe', 'lambendo'],
  ['abraça', 'abraçando'], ['perfura', 'perfurando'], ['sacode', 'sacudindo'],
  ['pisoteia', 'pisoteando'], ['amarra', 'amarrando'], ['empurra', 'empurrando'],
  ['arranha', 'arranhando'], ['enrola', 'enrolando'], ['espreme', 'espremendo'],
  ['golpeia', 'golpeando'], ['serra', 'serrando'],
].map(([s, ger]) => ({ s, p: s.replace(/^(\S+)/, '$1m'), ger }));

const DISTORCOES = [
  (k) => adj('gigante', k),
  () => 'derretendo',
  () => 'em chamas',
  (k) => `${adj('multiplicado', k)} em cem cópias`,
  () => 'de cabeça para baixo',
  (k) => `${adj('congelado', k)} num bloco de gelo`,
  () => 'brilhando em neon',
  (k) => `${adj('minúsculo', k)} como formiga`,
  () => 'gritando o próprio nome',
  () => 'pingando óleo quente',
  () => 'girando feito pião',
  (k) => `${adj('coberto', k)} de purpurina`,
  (k) => `${adj('feito', k)} de gelatina`,
  () => 'do tamanho de um ônibus',
];

const CONSEQUENCIAS = [
  'até soltar faíscas',
  'até o chão tremer',
  'e um cheiro de queimado enche o ar',
  'enquanto uma sirene dispara',
  'e você ouve um estalo enorme',
  'até tudo ficar grudento',
  'e o barulho ecoa pelo lugar inteiro',
  'e sobe uma nuvem de fumaça colorida',
  'enquanto todo mundo aplaude',
];

/** Cada padrão recebe { k: item, l: lugar, v: verbo, d: distorção, c: consequência }. */
const PADROES = [
  ({ k, l, v, d, c }) =>
    `${maiuscula(l.def)} ${conj(v, l)} ${k.indef} ${d} ${c}.`,
  ({ k, l, v, d, c }) =>
    `${maiuscula(k.indef)} ${d} ${conj(v, k)} ${l.def} ${c}.`,
  ({ k, l, v, d, c }) =>
    `Você chega ${l.aoLugar} e encontra ${k.indef} ${d}, ${v.ger} ${l.def} ${c}.`,
  ({ k, l, v, d, c }) =>
    `De dentro ${l.doLugar} ${flexiona('sai', 'saem', k)} ${k.indef} ${d}, que ${conj(v, k)} ${l.def} ${c}.`,
  ({ k, l, v, d, c }) =>
    `Quando você toca ${l.noLugar}, ${k.indef} ${d} ${flexiona('salta', 'saltam', k)} de lá e ${conj(v, k)} sua mão ${c}.`,
  ({ k, l, v, d, c }) =>
    `${maiuscula(l.def)} ${flexiona('virou', 'viraram', l)} ${k.indef} ${d}, que ${conj(v, k)} quem chega perto ${c}.`,
  ({ k, l, v, d, c }) =>
    `Em cima ${l.doLugar}, ${k.indef} ${d} ${flexiona('pula', 'pulam', k)} sem parar, ${v.ger} ${l.def} ${c}.`,
];

// ---------- Palavra-chave ----------

const PALAVRAS_VAZIAS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'da', 'do', 'das', 'dos',
  'e', 'ou', 'em', 'na', 'no', 'nas', 'nos', 'com', 'sem', 'para', 'por', 'pela',
  'pelo', 'pelas', 'pelos', 'à', 'às', 'ao', 'aos', 'que', 'se', 'não', 'sua', 'seu',
]);
// Substantivos "de processo": abstratos demais para virar imagem.
const GENERICOS = new Set([
  'instalação', 'retirada', 'remoção', 'constatação', 'realização', 'execução',
  'verificação', 'aplicação', 'utilização', 'uso', 'processo', 'etapa', 'tipo',
]);

/** Sugere a palavra mais "imaginável" do texto do item. */
export function extrairPalavraChave(texto = '') {
  const limpo = texto.trim();
  if (!limpo) return '';
  if (/\d/.test(limpo)) return limpo;
  const palavras = limpo
    .split(/\s+/)
    .map((p) => p.replace(/[^\p{L}\p{N}-]/gu, ''))
    .filter(Boolean);
  const candidatas = palavras.filter(
    (p) => !PALAVRAS_VAZIAS.has(p.toLowerCase()) && !GENERICOS.has(p.toLowerCase()),
  );
  return candidatas.find((p) => p.length >= 4) ?? candidatas[0] ?? palavras[0] ?? limpo;
}

// ---------- Sorteio ----------

/** Sorteia n elementos distintos (Fisher–Yates parcial). */
function sortear(lista, n, aleatorio) {
  const copia = [...lista];
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(aleatorio() * (copia.length - i));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia.slice(0, n);
}

/** Versão síncrona, útil para testes. `aleatorio` permite sorteio determinístico. */
export function gerarCenas(item, locus, aleatorio = Math.random) {
  const palavraChave = (item?.palavraChave || '').trim() || extrairPalavraChave(item?.texto);
  const nomeLugar = (locus?.nome || '').trim() || 'lugar';
  const k = sintagmaDoItem(palavraChave || 'item');
  const l = analisar(nomeLugar);

  const padroes = sortear(PADROES, 3, aleatorio);
  const verbos = sortear(VERBOS, 3, aleatorio);
  const distorcoes = sortear(DISTORCOES, 3, aleatorio);
  const consequencias = sortear(CONSEQUENCIAS, 3, aleatorio);

  return padroes.map((padrao, i) =>
    padrao({ k, l, v: verbos[i], d: distorcoes[i](k), c: consequencias[i] }),
  );
}

/**
 * Sugere três cenas curtas, concretas e absurdas, sempre distintas.
 * Assíncrona de propósito: a versão com modelo de linguagem terá a mesma assinatura.
 */
export async function sugerir(item, locus) {
  return gerarCenas(item, locus);
}
