/**
 * efeitos.js — decide o efeito visual de cada palavra de uma cena (modo filme).
 *
 * Continua sendo só texto: nenhuma imagem é gerada. A cena é quebrada em
 * palavras e cada uma recebe, ou não, um efeito de animação conforme o
 * sentido: "em chamas" tremula, "gigante" cresce, "TRAC!" vira onomatopeia...
 * A palavra-chave do item e o nome do lugar ganham destaque próprio, porque
 * a ligação entre os dois é o que precisa grudar na memória.
 *
 * Módulo puro (sem DOM), para poder ser testado no Node.
 *   segmentar(cena, { palavraChave, lugar }) -> [{ texto, efeito, depois }]
 *     texto:  a palavra como está na cena (com pontuação)
 *     efeito: nome do efeito ou null
 *     depois: o espaço que vinha depois dela ('' na última)
 */

export const EFEITOS = [
  'chave', 'lugar', 'gigante', 'minusculo', 'fogo', 'derrete', 'multiplica',
  'invertido', 'gelo', 'neon', 'gira', 'gelatina', 'impacto', 'grito', 'onomato',
];

const LETRA = '[\\p{L}\\p{N}]';

/** Expressões de várias palavras. A ordem define a prioridade. */
const FRASES = [
  [/de cabeça para baixo/giu, 'invertido'],
  [/do tamanho de (?:um|uma) [\p{L}-]+/giu, 'gigante'],
  [/(?:multiplicad[oa]s? )?em cem cópias/giu, 'multiplica'],
  [/em chamas|pega(?:ndo)? fogo/giu, 'fogo'],
  [/brilhando em neon/giu, 'neon'],
  [/feit[oa]s? de gelatina/giu, 'gelatina'],
  [/(?:num|em um) bloco de gelo/giu, 'gelo'],
];

/** Palavras soltas, testadas já em minúsculas e sem pontuação. */
const PALAVRAS = [
  [/^(gigantes?|enormes?|imens[oa]s?|gigantesc[oa]s?)$/u, 'gigante'],
  [/^(minúscul[oa]s?|formigas?|miniatura)$/u, 'minusculo'],
  [/^(chamas?|fogo|queimad[oa]s?|queimando|incendi\p{L}*|faíscas?)$/u, 'fogo'],
  [/^(derret\p{L}*|escorr\p{L}*|pingando)$/u, 'derrete'],
  [/^(multiplicad[oa]s?|cópias?|montanhas?|pilhas?|empilh\p{L}*|espalhad[oa]s?|dezenas|centenas|milhares)$/u, 'multiplica'],
  [/^(congelad[oa]s?|congela|gelo|gelad[oa]s?)$/u, 'gelo'],
  [/^(neon|brilh\p{L}*|luminos[oa]s?|piscando|acende|acendem|acesa|aceso|ilumin\p{L}*)$/u, 'neon'],
  [/^(gir\p{L}*|pião|hélice|rodopi\p{L}*)$/u, 'gira'],
  [/^(gelatina|tremendo|treme)$/u, 'gelatina'],
  [/^(esmag\p{L}*|martel\p{L}*|mord\p{L}*|chut\p{L}*|golpe\p{L}*|pisote\p{L}*|explod\p{L}*|perfur\p{L}*|serr[ao]\p{L}*|sacod\p{L}*|sacud\p{L}*|estalo|tapa|engol\p{L}*|arranc\p{L}*|amarr\p{L}*|espreme\p{L}*|empurr\p{L}*|cort[aeo]\p{L}*|guilhotina|tranc[ao]\p{L}*|varre\p{L}*|enxot\p{L}*|afund\p{L}*|esmurr\p{L}*|bat[ei]\p{L}*|chicote\p{L}*)$/u, 'impacto'],
  [/^(gritando|grita|gritam|berr\p{L}*|sirene)$/u, 'grito'],
];

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Regex que acha `trecho` como palavra(s) inteira(s), sem diferenciar maiúsculas. */
function palavraInteira(trecho) {
  return new RegExp(`(?<!${LETRA})${escapar(trecho.trim()).replace(/\s+/g, '\\s+')}(?!${LETRA})`, 'giu');
}

function efeitoDaPalavra(bruta) {
  const letras = bruta.replace(/[^\p{L}]/gu, '');
  const gritada = letras.length >= 3 && letras === letras.toUpperCase() && /\p{Lu}/u.test(letras);
  if (gritada && bruta.includes('!')) return 'onomato';
  if (gritada && letras.length >= 4) return 'grito';
  const limpa = bruta.toLowerCase().replace(/[^\p{L}\p{N}-]/gu, '');
  for (const [regex, efeito] of PALAVRAS) if (regex.test(limpa)) return efeito;
  return null;
}

export function segmentar(cena = '', { palavraChave = '', lugar = '' } = {}) {
  const palavras = [];
  for (const m of cena.matchAll(/\S+/g)) {
    palavras.push({ texto: m[0], inicio: m.index, fim: m.index + m[0].length, efeito: null });
  }
  if (!palavras.length) return [];

  const marcar = (regex, efeito) => {
    for (const m of cena.matchAll(regex)) {
      const ini = m.index;
      const fim = m.index + m[0].length;
      for (const p of palavras) {
        if (!p.efeito && p.inicio < fim && p.fim > ini) p.efeito = efeito;
      }
    }
  };

  if (palavraChave.trim()) marcar(palavraInteira(palavraChave), 'chave');
  if (lugar.trim()) marcar(palavraInteira(lugar), 'lugar');
  for (const [regex, efeito] of FRASES) marcar(regex, efeito);
  for (const p of palavras) if (!p.efeito) p.efeito = efeitoDaPalavra(p.texto);

  return palavras.map((p, i) => ({
    texto: p.texto,
    efeito: p.efeito,
    depois: i < palavras.length - 1 ? cena.slice(p.fim, palavras[i + 1].inicio) : '',
  }));
}
