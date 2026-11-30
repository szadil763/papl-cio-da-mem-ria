/**
 * cenario.js — palco ilustrado do modo filme.
 *
 * Pedido do autor (2026-11-30): o filme não pode ser só texto, precisa da
 * animação desenhada. NÃO há geração de imagem por IA: são desenhos vetoriais
 * feitos à mão (os "adereços"), combinados pelo app a partir da cena.
 *
 *   - O LUGAR vira um adereço escolhido pelo nome (porta, quadro, bancada...).
 *     Sem correspondência, um pedestal com o nome do lugar.
 *   - O ITEM vira um personagem com a palavra-chave escrita, que entra e
 *     bate no adereço (a cena sempre faz os dois interagirem).
 *   - Os efeitos da cena (efeitos.js) viram ações: fogo, gelo, gigante,
 *     minúsculo, cópias, giro, derretendo, de cabeça para baixo, neon,
 *     gelatina; impacto e onomatopeias viram um balão e o adereço treme.
 *
 * escolherAdereco e planejarCena são puras (testáveis no Node);
 * desenharCenario monta o SVG e precisa de DOM.
 */

const SVG = 'http://www.w3.org/2000/svg';

const normalizar = (t = '') => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Ordem importa: o primeiro que casar vence. */
const REGRAS_ADERECO = [
  [/portao|grade|cerca/, 'portao'],
  [/porta/, 'porta'],
  [/quadro|painel|disjuntor/, 'quadro'],
  [/laser|cnc|torno|fresa|maquina/, 'maquina'],
  [/impressora/, 'impressora'],
  [/\bpc\b|computador|monitor|notebook/, 'pc'],
  [/professor|bancada|mesa|escrivaninha/, 'mesa'],
  [/sofa|sala/, 'sofa'],
  [/corredor|hall/, 'corredor'],
  [/cozinha|geladeira|fogao/, 'geladeira'],
  [/pia|torneira/, 'pia'],
  [/quarto|cama/, 'cama'],
  [/banheiro|vaso|privada/, 'vaso'],
  [/esquina|rua|avenida/, 'esquina'],
  [/farmacia/, 'farmacia'],
  [/padaria|mercado|loja|lanchonete/, 'loja'],
  [/ponto|onibus/, 'ponto'],
  [/viaduto|ponte/, 'ponte'],
  [/praca|parque|jardim|arvore/, 'arvore'],
  [/semaforo|farol/, 'semaforo'],
  [/escola|colegio/, 'escola'],
  [/janela/, 'janela'],
];

export function escolherAdereco(nomeDoLugar = '') {
  const nome = normalizar(nomeDoLugar);
  for (const [regra, adereco] of REGRAS_ADERECO) if (regra.test(nome)) return adereco;
  return 'pedestal';
}

/** Efeitos que mudam a forma do personagem: só um por vez (o de maior prioridade). */
const FORMA = ['gigante', 'minusculo', 'invertido', 'gira', 'gelatina', 'derrete'];
/** Efeitos que se somam por cima do personagem. */
const CAMADAS = ['fogo', 'gelo', 'multiplica', 'neon'];

/** Onomatopeia pelo verbo de impacto da cena. */
const SONS = [
  [/^(cort|guilhotina|serr)/, 'CHAC!'],
  [/^mord|^engol/, 'NHAC!'],
  [/^tranc/, 'CLIC!'],
  [/^(estalo|arranc)/, 'CREC!'],
  [/^(varre|enxot|empurr)/, 'XUÁ!'],
  [/^(amarr|esprem)/, 'NHÉC!'],
];

/** Decide o que o palco mostra a partir das palavras da cena (saída de segmentar). */
export function planejarCena(segmentos = []) {
  const efeitos = new Set(segmentos.map((s) => s.efeito).filter(Boolean));
  const forma = FORMA.find((f) => efeitos.has(f)) ?? null;
  const camadas = CAMADAS.filter((c) => efeitos.has(c));
  return { forma, camadas, balao: escolherBalao(segmentos, efeitos) };
}

function escolherBalao(segmentos, efeitos) {
  const letras = (t) => t.replace(/[^\p{L}]/gu, '');
  const gritada = (t) => letras(t).length >= 2 && letras(t) === letras(t).toUpperCase();
  // 1) o que a cena já grita (TRAC!, "NÃO LIGUE"), juntando palavras gritadas vizinhas
  let i = segmentos.findIndex((s) => s.efeito === 'onomato');
  if (i < 0) i = segmentos.findIndex((s) => s.efeito === 'grito');
  if (i >= 0) {
    let ini = i;
    let fim = i;
    while (ini > 0 && gritada(segmentos[ini - 1].texto)) ini -= 1;
    while (fim < segmentos.length - 1 && gritada(segmentos[fim + 1].texto) && !/[!.]$/.test(segmentos[fim].texto)) fim += 1;
    const frase = segmentos.slice(ini, fim + 1).map((s) => s.texto.replace(/["“”'.,;:()]/g, '')).join(' ');
    const balao = frase.endsWith('!') ? frase : `${frase}!`;
    if (balao.length <= 12) return balao;
    return `${letras(segmentos[i].texto)}!`.slice(0, 12);
  }
  // 2) o som do primeiro verbo de impacto
  const impacto = segmentos.find((s) => s.efeito === 'impacto');
  if (impacto) {
    const verbo = impacto.texto.toLowerCase().replace(/[^\p{L}]/gu, '');
    return SONS.find(([regra]) => regra.test(verbo))?.[1] ?? 'POW!';
  }
  // 3) o som do efeito
  if (efeitos.has('fogo')) return 'FSSH!';
  if (efeitos.has('gelo')) return 'CREC!';
  if (efeitos.has('neon')) return 'ZING!';
  return 'TUM!';
}

/** Quebra a palavra-chave em até 3 linhas curtas para caber no personagem. */
export function quebrarLinhas(texto = '', largura = 12, maxLinhas = 3) {
  const palavras = texto.trim().split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = '';
  for (const p of palavras) {
    if (!atual) atual = p;
    else if ((atual + ' ' + p).length <= largura) atual += ' ' + p;
    else { linhas.push(atual); atual = p; }
  }
  if (atual) linhas.push(atual);
  if (linhas.length > maxLinhas) {
    const cortadas = linhas.slice(0, maxLinhas);
    cortadas[maxLinhas - 1] = cortadas[maxLinhas - 1].slice(0, largura - 1) + '…';
    return cortadas;
  }
  return linhas.map((l) => (l.length > largura + 4 ? l.slice(0, largura + 3) + '…' : l));
}

// ---------- Adereços: desenho à mão, caixa local 160 × 170, chão em y = 170 ----------

const ADERECOS = {
  porta: `
    <rect class="r" x="28" y="0" width="104" height="170" fill="var(--cn-madeira-esc)"/>
    <rect x="36" y="8" width="88" height="162" fill="var(--cn-madeira)"/>
    <rect x="50" y="22" width="60" height="50" rx="4" fill="none" stroke="var(--cn-madeira-esc)" stroke-width="3"/>
    <rect x="50" y="86" width="60" height="62" rx="4" fill="none" stroke="var(--cn-madeira-esc)" stroke-width="3"/>
    <circle class="r" cx="112" cy="98" r="6" fill="var(--cn-amarelo)"/>`,
  portao: `
    <rect class="r" x="6" y="30" width="16" height="140" fill="var(--cn-metal-esc)"/>
    <rect class="r" x="138" y="30" width="16" height="140" fill="var(--cn-metal-esc)"/>
    <rect x="22" y="56" width="116" height="8" fill="var(--cn-metal-esc)"/>
    <rect x="22" y="150" width="116" height="8" fill="var(--cn-metal-esc)"/>
    <path d="M36 56V158M52 56V158M68 56V158M84 56V158M100 56V158M116 56V158M130 56V158" stroke="var(--cn-metal-esc)" stroke-width="5"/>
    <circle cx="80" cy="44" r="10" fill="var(--cn-amarelo)" class="r"/>`,
  quadro: `
    <rect class="r" x="22" y="6" width="116" height="156" rx="6" fill="var(--cn-metal)"/>
    <rect x="34" y="40" width="92" height="110" rx="3" fill="var(--cn-metal-esc)"/>
    <polygon class="r" points="80,12 96,34 64,34" fill="var(--cn-amarelo)"/>
    <path d="M81 17 L75 27 H82 L78 33" stroke="var(--cn-contorno)" stroke-width="2.5" fill="none"/>
    <rect x="44" y="52" width="14" height="26" rx="2" fill="var(--cn-claro)"/><rect x="64" y="52" width="14" height="26" rx="2" fill="var(--cn-claro)"/>
    <rect x="84" y="52" width="14" height="26" rx="2" fill="var(--cn-claro)"/><rect x="104" y="52" width="14" height="26" rx="2" fill="var(--cn-claro)"/>
    <rect class="r" x="68" y="94" width="24" height="42" rx="4" fill="var(--cn-vermelho)"/>`,
  maquina: `
    <rect class="r" x="4" y="56" width="152" height="114" rx="8" fill="var(--cn-metal-esc)"/>
    <rect class="r" x="14" y="34" width="132" height="34" rx="6" fill="var(--cn-tela)"/>
    <rect x="22" y="80" width="116" height="60" rx="3" fill="var(--cn-madeira)"/>
    <path d="M80 68 V104" stroke="var(--cn-vermelho)" stroke-width="3"/>
    <circle cx="80" cy="106" r="5" fill="var(--cn-amarelo)"/>
    <circle cx="140" cy="154" r="6" fill="var(--cn-vermelho)"/>`,
  impressora: `
    <rect x="20" y="10" width="120" height="158" rx="4" fill="none" stroke="var(--cn-metal-esc)" stroke-width="10"/>
    <rect x="20" y="10" width="120" height="14" fill="var(--cn-metal-esc)"/>
    <rect class="r" x="68" y="26" width="24" height="18" fill="var(--cn-metal)"/>
    <rect class="r" x="34" y="140" width="92" height="8" fill="var(--cn-metal)"/>
    <rect class="r" x="64" y="112" width="32" height="28" rx="3" fill="var(--cn-verde)"/>`,
  pc: `
    <rect class="r" x="18" y="14" width="124" height="90" rx="8" fill="var(--cn-metal-esc)"/>
    <rect x="28" y="24" width="104" height="70" rx="3" fill="var(--cn-tela)"/>
    <path d="M40 40H96M40 52H118M40 64H84" stroke="var(--cn-verde)" stroke-width="4" stroke-linecap="round"/>
    <rect x="70" y="104" width="20" height="24" fill="var(--cn-metal-esc)"/>
    <rect class="r" x="44" y="126" width="72" height="8" rx="3" fill="var(--cn-metal-esc)"/>
    <rect class="r" x="0" y="134" width="160" height="10" fill="var(--cn-madeira-esc)"/>
    <rect x="10" y="144" width="10" height="26" fill="var(--cn-madeira-esc)"/><rect x="140" y="144" width="10" height="26" fill="var(--cn-madeira-esc)"/>`,
  mesa: `
    <rect class="r" x="0" y="88" width="160" height="16" fill="var(--cn-madeira-esc)"/>
    <rect x="10" y="104" width="12" height="66" fill="var(--cn-madeira-esc)"/><rect x="138" y="104" width="12" height="66" fill="var(--cn-madeira-esc)"/>
    <rect class="r" x="104" y="62" width="40" height="26" rx="3" fill="var(--cn-metal)"/>
    <rect class="r" x="20" y="70" width="46" height="18" rx="3" fill="var(--cn-vermelho)"/>
    <path d="M30 70 V60 H56 V70" fill="none" stroke="var(--cn-contorno)" stroke-width="3"/>`,
  sofa: `
    <rect class="r" x="14" y="58" width="132" height="56" rx="16" fill="var(--cn-azul-esc)"/>
    <rect class="r" x="6" y="100" width="148" height="48" rx="12" fill="var(--cn-azul)"/>
    <rect class="r" x="0" y="84" width="24" height="66" rx="10" fill="var(--cn-azul-esc)"/>
    <rect class="r" x="136" y="84" width="24" height="66" rx="10" fill="var(--cn-azul-esc)"/>
    <rect x="18" y="148" width="10" height="22" fill="var(--cn-madeira-esc)"/><rect x="132" y="148" width="10" height="22" fill="var(--cn-madeira-esc)"/>`,
  corredor: `
    <polygon points="0,0 52,40 52,130 0,170" fill="var(--cn-parede-esc)"/>
    <polygon points="160,0 108,40 108,130 160,170" fill="var(--cn-parede-esc)"/>
    <polygon points="0,170 52,130 108,130 160,170" fill="var(--cn-chao-esc)"/>
    <rect x="52" y="40" width="56" height="90" fill="var(--cn-parede)"/>
    <rect class="r" x="68" y="70" width="24" height="60" fill="var(--cn-madeira)"/>
    <circle cx="80" cy="24" r="9" fill="var(--cn-amarelo)" class="r"/>`,
  geladeira: `
    <rect class="r" x="36" y="0" width="88" height="170" rx="12" fill="var(--cn-claro)"/>
    <path d="M36 62 H124" stroke="var(--cn-contorno)" stroke-width="3"/>
    <rect x="108" y="18" width="7" height="30" rx="3" fill="var(--cn-metal-esc)"/>
    <rect x="108" y="76" width="7" height="44" rx="3" fill="var(--cn-metal-esc)"/>
    <circle cx="60" cy="90" r="6" fill="var(--cn-vermelho)"/><circle cx="76" cy="104" r="6" fill="var(--cn-verde)"/><circle cx="58" cy="118" r="6" fill="var(--cn-amarelo)"/>`,
  pia: `
    <rect class="r" x="8" y="94" width="144" height="76" fill="var(--cn-madeira)"/>
    <path d="M80 98 V166" stroke="var(--cn-madeira-esc)" stroke-width="3"/>
    <rect class="r" x="0" y="82" width="160" height="14" fill="var(--cn-claro)"/>
    <ellipse cx="80" cy="84" rx="40" ry="7" fill="var(--cn-metal-esc)"/>
    <path class="r" d="M96 82 V50 Q96 40 86 40 H72 V50" fill="none" stroke-width="7"/>
    <circle cx="72" cy="62" r="4" fill="var(--cn-azul)"/>`,
  cama: `
    <rect class="r" x="0" y="54" width="22" height="116" rx="4" fill="var(--cn-madeira-esc)"/>
    <rect class="r" x="14" y="108" width="146" height="34" rx="8" fill="var(--cn-claro)"/>
    <rect class="r" x="62" y="104" width="98" height="40" rx="8" fill="var(--cn-azul)"/>
    <rect class="r" x="24" y="94" width="42" height="20" rx="8" fill="var(--cn-claro)"/>
    <rect x="20" y="142" width="10" height="28" fill="var(--cn-madeira-esc)"/><rect x="146" y="142" width="10" height="28" fill="var(--cn-madeira-esc)"/>`,
  vaso: `
    <rect class="r" x="48" y="30" width="64" height="50" rx="8" fill="var(--cn-claro)"/>
    <rect class="r" x="54" y="104" width="52" height="46" rx="14" fill="var(--cn-claro)"/>
    <ellipse class="r" cx="80" cy="102" rx="46" ry="14" fill="var(--cn-claro)"/>
    <rect class="r" x="64" y="148" width="32" height="22" fill="var(--cn-claro)"/>
    <rect x="96" y="40" width="12" height="6" rx="2" fill="var(--cn-metal-esc)"/>`,
  esquina: `
    <rect class="r" x="0" y="154" width="160" height="16" fill="var(--cn-metal)"/>
    <rect class="r" x="74" y="20" width="10" height="134" fill="var(--cn-metal-esc)"/>
    <rect class="r" x="26" y="20" width="104" height="26" rx="4" fill="var(--cn-verde)"/>
    <path d="M38 33 H118" stroke="var(--cn-claro)" stroke-width="4" stroke-linecap="round"/>
    <rect class="r" x="84" y="54" width="56" height="20" rx="4" fill="var(--cn-azul)"/>`,
  loja: `
    <rect class="r" x="6" y="40" width="148" height="130" fill="var(--cn-claro)"/>
    <polygon class="r" points="0,40 160,40 150,70 10,70" fill="var(--cn-vermelho)"/>
    <path d="M40 40 L36 70 M80 40 V70 M120 40 L124 70" stroke="var(--cn-claro)" stroke-width="10"/>
    <rect class="r" x="18" y="88" width="62" height="50" fill="var(--cn-tela)"/>
    <rect class="r" x="96" y="92" width="44" height="78" fill="var(--cn-madeira)"/>
    <ellipse class="r" cx="80" cy="20" rx="34" ry="14" fill="var(--cn-amarelo)"/>
    <path d="M62 16 l6 8 M76 13 l6 8 M90 13 l6 8" stroke="var(--cn-madeira-esc)" stroke-width="3" stroke-linecap="round"/>`,
  farmacia: `
    <rect class="r" x="6" y="40" width="148" height="130" fill="var(--cn-claro)"/>
    <rect class="r" x="0" y="40" width="160" height="26" fill="var(--cn-verde)"/>
    <rect class="r" x="18" y="86" width="62" height="52" fill="var(--cn-tela)"/>
    <rect class="r" x="96" y="92" width="44" height="78" fill="var(--cn-madeira)"/>
    <rect class="r" x="64" y="0" width="32" height="32" rx="4" fill="var(--cn-verde)"/>
    <path d="M80 6 V26 M70 16 H90" stroke="var(--cn-claro)" stroke-width="6"/>`,
  ponto: `
    <rect class="r" x="0" y="18" width="160" height="12" fill="var(--cn-metal-esc)"/>
    <rect x="8" y="30" width="8" height="140" fill="var(--cn-metal-esc)"/><rect x="144" y="30" width="8" height="140" fill="var(--cn-metal-esc)"/>
    <rect x="16" y="38" width="128" height="70" fill="var(--cn-tela)" opacity=".55"/>
    <rect class="r" x="30" y="118" width="100" height="10" fill="var(--cn-madeira)"/>
    <circle class="r" cx="128" cy="62" r="16" fill="var(--cn-azul)"/>
    <rect x="122" y="56" width="12" height="12" rx="2" fill="var(--cn-claro)"/>`,
  ponte: `
    <rect class="r" x="0" y="40" width="160" height="18" fill="var(--cn-metal)"/>
    <path d="M0 32 H160 M10 32 V40 M40 32 V40 M70 32 V40 M100 32 V40 M130 32 V40" stroke="var(--cn-metal-esc)" stroke-width="3"/>
    <path class="r" d="M14 170 V58 H146 V170 H120 Q120 96 80 96 Q40 96 40 170 Z" fill="var(--cn-metal-esc)"/>`,
  arvore: `
    <rect class="r" x="70" y="76" width="20" height="94" fill="var(--cn-madeira-esc)"/>
    <circle class="r" cx="80" cy="52" r="44" fill="var(--cn-folha)"/>
    <circle cx="56" cy="42" r="10" fill="var(--cn-folha-clara)"/><circle cx="96" cy="64" r="8" fill="var(--cn-folha-clara)"/>
    <rect class="r" x="104" y="140" width="54" height="8" fill="var(--cn-madeira)"/>
    <rect x="110" y="148" width="6" height="22" fill="var(--cn-madeira-esc)"/><rect x="146" y="148" width="6" height="22" fill="var(--cn-madeira-esc)"/>`,
  semaforo: `
    <rect class="r" x="75" y="96" width="10" height="74" fill="var(--cn-metal-esc)"/>
    <rect class="r" x="52" y="0" width="56" height="100" rx="12" fill="var(--cn-metal-esc)"/>
    <circle cx="80" cy="20" r="11" fill="var(--cn-vermelho)"/><circle cx="80" cy="50" r="11" fill="var(--cn-amarelo)"/><circle cx="80" cy="80" r="11" fill="var(--cn-verde)"/>`,
  escola: `
    <rect class="r" x="10" y="56" width="140" height="114" fill="var(--cn-claro)"/>
    <polygon class="r" points="0,60 80,14 160,60" fill="var(--cn-vermelho)"/>
    <rect class="r" x="66" y="118" width="28" height="52" fill="var(--cn-madeira)"/>
    <rect class="r" x="24" y="76" width="30" height="26" fill="var(--cn-tela)"/><rect class="r" x="106" y="76" width="30" height="26" fill="var(--cn-tela)"/>
    <circle class="r" cx="80" cy="44" r="9" fill="var(--cn-amarelo)"/>`,
  janela: `
    <rect class="r" x="16" y="16" width="128" height="116" fill="var(--cn-madeira)"/>
    <rect x="26" y="26" width="50" height="46" fill="var(--cn-tela)"/><rect x="84" y="26" width="50" height="46" fill="var(--cn-tela)"/>
    <rect x="26" y="78" width="50" height="46" fill="var(--cn-tela)"/><rect x="84" y="78" width="50" height="46" fill="var(--cn-tela)"/>
    <rect class="r" x="6" y="132" width="148" height="12" fill="var(--cn-madeira-esc)"/>`,
  pedestal: `
    <rect class="r" x="40" y="104" width="80" height="66" fill="var(--cn-metal)"/>
    <rect class="r" x="28" y="94" width="104" height="14" rx="3" fill="var(--cn-metal-esc)"/>
    <polygon points="80,0 30,94 130,94" fill="var(--cn-amarelo)" opacity=".25"/>`,
};

// ---------- Montagem ----------

let analisador = null;
function fragmento(markup) {
  analisador ??= new DOMParser();
  const doc = analisador.parseFromString(`<svg xmlns="${SVG}">${markup}</svg>`, 'image/svg+xml');
  const g = document.createElementNS(SVG, 'g');
  for (const no of [...doc.documentElement.childNodes]) g.append(document.importNode(no, true));
  return g;
}

function el(tag, atributos = {}, ...filhos) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(atributos)) if (v !== null && v !== undefined) e.setAttribute(k, String(v));
  e.append(...filhos.filter(Boolean));
  return e;
}

function personagem(linhas) {
  const maior = Math.max(...linhas.map((l) => l.length));
  const tamanho = linhas.length >= 3 || maior > 11 ? 14 : 17;
  const g = el('g', { class: 'tk-corpo' },
    el('rect', { class: 'r', x: -68, y: -44, width: 136, height: 84, rx: 18, fill: 'var(--cn-token)' }),
    el('circle', { cx: -16, cy: -27, r: 7, fill: 'var(--cn-olho)', class: 'r' }),
    el('circle', { cx: 16, cy: -27, r: 7, fill: 'var(--cn-olho)', class: 'r' }),
    el('circle', { cx: -14, cy: -26, r: 3, fill: 'var(--cn-contorno)' }),
    el('circle', { cx: 18, cy: -26, r: 3, fill: 'var(--cn-contorno)' }),
  );
  const inicio = 12 - ((linhas.length - 1) * (tamanho + 1)) / 2;
  linhas.forEach((linha, i) => {
    const t = el('text', { x: 0, y: inicio + i * (tamanho + 1), 'text-anchor': 'middle', class: 'tk-texto', 'font-size': tamanho });
    t.textContent = linha;
    g.append(t);
  });
  return g;
}

/**
 * Monta o palco: <svg> pronto para pôr no quadro do filme.
 * As animações são CSS (classes .palco-filme, .st-<efeito>), então pausam com o filme.
 */
export function desenharCenario({ lugar, palavraChave, segmentos }) {
  const adereco = escolherAdereco(lugar);
  const plano = planejarCena(segmentos);
  const linhas = quebrarLinhas(palavraChave || lugar);

  const classes = ['palco-filme', `ad-${adereco}`, ...plano.camadas.map((c) => `st-${c}`)];
  if (plano.forma) classes.push(`st-${plano.forma}`);

  const svg = el('svg', {
    class: classes.join(' '), viewBox: '0 0 400 250', role: 'img',
    'aria-label': `Cena ilustrada: ${palavraChave || 'o item'} e ${lugar}`,
  });

  svg.append(
    el('rect', { width: 400, height: 210, fill: 'var(--cn-parede)' }),
    el('rect', { y: 210, width: 400, height: 40, fill: 'var(--cn-chao)' }),
  );

  // Adereço (lugar)
  const ad = el('g', { class: 'ad' }, fragmento(ADERECOS[adereco]));
  if (adereco === 'pedestal') {
    const placa = el('text', { x: 80, y: 142, 'text-anchor': 'middle', class: 'ad-placa' });
    placa.textContent = lugar.length > 14 ? lugar.slice(0, 13) + '…' : lugar;
    ad.append(placa);
  }
  svg.append(el('g', { transform: 'translate(222 40)' }, ad));

  // Personagem (item), com camadas de efeito
  const corpo = personagem(linhas);
  const fx = el('g', { class: 'tk-fx' });
  if (plano.camadas.includes('multiplica')) {
    for (const [dx, dy] of [[-34, -16], [-64, -30]]) {
      fx.append(el('g', { class: 'tk-copia', transform: `translate(${dx} ${dy})` }, corpo.cloneNode(true)));
    }
  }
  fx.append(corpo);
  if (plano.camadas.includes('gelo')) {
    fx.append(el('rect', { class: 'tk-gelo r', x: -76, y: -54, width: 152, height: 104, rx: 10 }));
  }
  if (plano.forma === 'derrete') {
    fx.append(el('g', { class: 'tk-pingos' },
      el('circle', { cx: -34, cy: 46, r: 6 }), el('circle', { cx: 6, cy: 50, r: 7 }), el('circle', { cx: 38, cy: 46, r: 5 })));
  }
  if (plano.camadas.includes('fogo')) {
    const chama = (x, escala) => el('g', { transform: `translate(${x} -42) scale(${escala})` },
      el('path', { class: 'tk-chama', d: 'M0 0 C -14 -16 -6 -30 0 -48 C 6 -30 14 -16 0 0 Z' }),
      el('path', { class: 'tk-chama b', d: 'M0 0 C -7 -9 -3 -16 0 -26 C 3 -16 7 -9 0 0 Z' }));
    fx.append(el('g', { class: 'tk-fogo' }, chama(-38, 0.8), chama(0, 1.1), chama(38, 0.85)));
  }
  const brilho = el('g', { class: 'tk-brilho' }, fx);
  svg.append(el('g', { transform: 'translate(112 168)' }, el('g', { class: 'tk-mov' }, brilho)));

  // Balão da onomatopeia no ponto do choque
  const balao = el('g', { class: 'balao' },
    el('polygon', {
      class: 'r', fill: 'var(--cn-amarelo)',
      points: '0,-40 12,-16 40,-22 22,0 42,20 14,16 4,42 -8,18 -38,26 -20,2 -42,-18 -12,-14',
    }),
  );
  const textoBalao = el('text', {
    x: 0, y: 5, 'text-anchor': 'middle', class: 'balao-texto', 'font-size': plano.balao.length > 6 ? 14 : 17,
  });
  textoBalao.textContent = plano.balao;
  balao.append(textoBalao);
  const escala = plano.balao.length > 6 ? 1.45 : 1.15;
  svg.append(el('g', { transform: `translate(206 86) scale(${escala})` }, balao));

  return svg;
}
