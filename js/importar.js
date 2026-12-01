/**
 * importar.js — transforma arquivos e texto em estrutura de mapa mental.
 *
 * Tudo roda no aparelho, sem servidor e sem biblioteca. Cada leitor devolve
 * "entradas": uma lista na ordem do documento, { nivel, texto }, onde nivel 1
 * são os ramos principais, 2 os sub-ramos, e assim por diante. Das entradas se
 * monta a árvore do mapa (montarArvore) e também um texto recuado que o
 * usuário pode revisar e editar antes de salvar (entradasParaTexto).
 *
 * Formatos: .docx e .pptx (zip lido à mão), .txt/.md, .html, .opml, .json.
 * PDF e os formatos antigos do Office (.doc, .ppt) NÃO são lidos.
 *
 * A estrutura é detectada de forma determinística, sem IA: títulos do Word,
 * títulos e listas do Markdown, numeração tipo 1.2.3, recuos e listas com
 * marcadores. Sem nenhuma estrutura, cada parágrafo vira um ramo.
 * Funções puras (parseTexto, montarArvore...) rodam no Node; os leitores de
 * Word, PowerPoint, HTML e OPML usam DOMParser e só funcionam no navegador.
 */

import { novoId } from './storage.js';

export const LIMITE_TOPICOS = 5000;
export const EXTENSOES = ['docx', 'pptx', 'txt', 'md', 'markdown', 'html', 'htm', 'opml', 'xml', 'json'];
const LIMITE_TEXTO = 4_000_000;
const LIMITE_ZIP = 20_000_000;
const LIMITE_DESCOMPACTADO = 40_000_000;
const MAX_CARACTERES = 600;

const limpar = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

// ---------- Frases e texto corrido ----------

export function dividirFrases(texto) {
  const partes = texto.split(/(?<=[.!?…])\s+(?=[\p{Lu}\d"“(])/u).map((s) => s.trim()).filter(Boolean);
  return partes.length ? partes : [texto];
}

const limparMarkdown = (t) => limpar(
  t.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|`)/g, '').replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|$)/g, '$1$2'),
);

// ---------- Texto, Markdown e listas ----------

const TITULO_MD = /^(#{1,6})\s+(\S.*?)\s*#*\s*$/u;
const TITULO_NUM = /^(\d{1,3}(?:\.\d{1,3})+)\.?\s+(\p{Lu}.*)$/u;
const MARCADOR = /^([-*•+–—▪◦●‣]|\d{1,3}[.)]|[a-zA-Z]\)|[ivxIVX]{1,4}\))\s+(\S.*)$/u;

/**
 * Lê texto com estrutura e devolve entradas { nivel, texto }.
 * Reconhece: # títulos (Markdown), 1.2.3 Títulos numerados, listas com marcador
 * (- * • 1. a)) e recuo (espaços ou tab). Um item recuado vira filho do anterior;
 * uma linha que termina em ":" adota a lista que vem logo abaixo.
 */
export function parseTexto(texto) {
  const linhas = String(texto ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  const itens = [];
  let anterior = null; // último item, para juntar linhas quebradas no meio da frase
  let cerca = false;

  for (const bruta of linhas) {
    if (/^\s*(```|~~~)/.test(bruta)) { cerca = !cerca; anterior = null; continue; }
    if (cerca) continue;
    if (!bruta.trim()) { anterior = null; continue; }
    const recuo = bruta.match(/^ */)[0].length;
    const t = bruta.trim();
    if (/^[-_*=]{3,}$/.test(t)) { anterior = null; continue; }

    let m = t.match(TITULO_MD);
    if (m) { itens.push({ tipo: 'titulo', nivel: m[1].length, texto: limparMarkdown(m[2]) }); anterior = null; continue; }
    m = t.match(TITULO_NUM);
    if (m) { itens.push({ tipo: 'titulo', nivel: m[1].split('.').length, texto: limparMarkdown(m[2]) }); anterior = null; continue; }
    if (t.startsWith('|') && t.endsWith('|') && t.length > 2) {
      const celulas = t.split('|').map((c) => c.trim()).filter(Boolean);
      anterior = null;
      if (!celulas.length || celulas.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      itens.push({ tipo: 'pilha', recuo, marcador: false, texto: limparMarkdown(celulas.join(' — ')), tam: 0 });
      continue;
    }
    m = t.match(MARCADOR);
    if (m) {
      const item = { tipo: 'pilha', recuo, marcador: true, texto: limparMarkdown(m[2]), tam: bruta.length };
      itens.push(item);
      anterior = item;
      continue;
    }
    // Texto corrido: junta com a linha anterior se ela parece quebrada no meio da frase.
    if (anterior && anterior.tam >= 60 && !/[.!?:;]$/.test(anterior.texto)
        && (anterior.marcador ? recuo >= anterior.recuo : recuo === anterior.recuo)) {
      anterior.texto += ` ${limparMarkdown(t)}`;
      anterior.tam = bruta.length;
      continue;
    }
    const item = { tipo: 'pilha', recuo, marcador: false, texto: limparMarkdown(t), tam: bruta.length };
    itens.push(item);
    anterior = item;
  }

  const temTitulos = itens.some((i) => i.tipo === 'titulo');
  const plano = !temTitulos && itens.every((i) => i.tipo === 'pilha' && i.recuo === 0);
  const entradas = [];
  let base = 0;
  let pilha = [];
  let adota = null;
  for (const item of itens) {
    if (item.tipo === 'titulo') {
      base = item.nivel;
      pilha = [];
      adota = null;
      entradas.push({ nivel: item.nivel, texto: item.texto });
      continue;
    }
    let efetivo = item.recuo;
    if (item.marcador && adota === item.recuo) efetivo += 0.5;
    while (pilha.length && pilha.at(-1) > efetivo) pilha.pop();
    if (!pilha.length || pilha.at(-1) < efetivo) pilha.push(efetivo);
    const nivel = base + pilha.length;
    if (!item.marcador) adota = item.texto.endsWith(':') ? item.recuo : null;

    if (!item.marcador && item.texto.length > 180) {
      const frases = dividirFrases(item.texto);
      if (plano && frases.length > 1) {
        // Sem nenhuma estrutura: a primeira frase vira o ramo e as outras, os filhos.
        entradas.push({ nivel, texto: frases[0] });
        frases.slice(1).forEach((f) => entradas.push({ nivel: nivel + 1, texto: f }));
      } else {
        frases.forEach((f) => entradas.push({ nivel, texto: f }));
      }
    } else {
      entradas.push({ nivel, texto: item.texto });
    }
  }
  return entradas;
}

// ---------- Entradas, árvore e texto recuado ----------

/** Leva o menor nível para 1. */
export function normalizar(entradas) {
  if (!entradas.length) return [];
  const menor = Math.min(...entradas.map((e) => e.nivel));
  return entradas.map((e) => ({ nivel: e.nivel - menor + 1, texto: e.texto }));
}

export function montarArvore(entradas, nome) {
  const raiz = { id: novoId(), texto: limpar(nome) || 'Mapa', filhos: [] };
  const pilha = [{ nivel: 0, no: raiz }];
  let ultimo = 0;
  for (const e of normalizar(entradas)) {
    const texto = limpar(e.texto).slice(0, MAX_CARACTERES);
    if (!texto) continue;
    const nivel = Math.min(Math.max(1, e.nivel), ultimo + 1); // não pula níveis
    while (pilha.at(-1).nivel >= nivel) pilha.pop();
    const no = { id: novoId(), texto, filhos: [] };
    pilha.at(-1).no.filhos.push(no);
    pilha.push({ nivel, no });
    ultimo = nivel;
  }
  return raiz;
}

/** Um tópico por linha, dois espaços por nível. */
export function entradasParaTexto(entradas) {
  return normalizar(entradas).map((e) => `${'  '.repeat(e.nivel - 1)}- ${limpar(e.texto)}`).join('\n');
}

export function arvoreParaEntradas(no, nivel = 1, saida = []) {
  for (const filho of no.filhos ?? []) {
    saida.push({ nivel, texto: filho.texto });
    arvoreParaEntradas(filho, nivel + 1, saida);
  }
  return saida;
}

export function estatisticas(entradas) {
  let ultimo = 0;
  let niveis = 0;
  let ramos = 0;
  for (const e of normalizar(entradas)) {
    const nivel = Math.min(Math.max(1, e.nivel), ultimo + 1);
    if (nivel === 1) ramos += 1;
    niveis = Math.max(niveis, nivel);
    ultimo = nivel;
  }
  return { topicos: entradas.length, ramos, niveis };
}

export function nomeAmigavel(arquivo) {
  const base = String(arquivo).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return base || 'Arquivo';
}

/**
 * Ajusta as entradas de um arquivo para entrar no mapa.
 *  - Um arquivo só: os ramos do documento viram os ramos do mapa (um título único
 *    do documento, se houver, vira o nome sugerido).
 *  - Vários arquivos: cada um vira um ramo, com o nome do arquivo (ou o título único).
 */
export function prepararArquivo(entradas, nomeArquivo, unico) {
  const base = normalizar(entradas);
  const tituloUnico = base.length > 1 && base[0].nivel === 1 && base.filter((e) => e.nivel === 1).length === 1;
  if (unico) {
    if (tituloUnico) {
      return { titulo: base[0].texto, entradas: base.slice(1).map((e) => ({ nivel: e.nivel - 1, texto: e.texto })) };
    }
    return { titulo: nomeAmigavel(nomeArquivo), entradas: base };
  }
  if (tituloUnico) return { titulo: base[0].texto, entradas: base };
  const titulo = nomeAmigavel(nomeArquivo);
  return { titulo, entradas: base.length ? [{ nivel: 1, texto: titulo }, ...base.map((e) => ({ nivel: e.nivel + 1, texto: e.texto }))] : [] };
}

// ---------- JSON ----------

const ROTULOS = ['texto', 'nome', 'titulo', 'título', 'title', 'name', 'label'];
const FILHOS = ['filhos', 'children', 'itens', 'items', 'nodes', 'ramos'];

export function parseJson(valor) {
  let v = valor;
  if (v?.formato === 'palacio-da-memoria/baralho' && v.baralho) v = v.baralho; // baralho exportado
  if (v?.raiz && typeof v.raiz === 'object') v = v.raiz; // mapa exportado
  const saida = [];
  const primitivo = (x) => x === null || typeof x !== 'object';
  (function andar(x, nivel, profundidade) {
    if (x === null || x === undefined || profundidade > 12) return;
    if (primitivo(x)) { saida.push({ nivel, texto: String(x) }); return; }
    if (Array.isArray(x)) { x.forEach((f) => andar(f, nivel, profundidade + 1)); return; }
    const rotulo = ROTULOS.map((k) => x[k]).find((r) => typeof r === 'string');
    const chaveFilhos = FILHOS.find((k) => Array.isArray(x[k]));
    if (rotulo) {
      saida.push({ nivel, texto: rotulo });
      if (chaveFilhos) x[chaveFilhos].forEach((f) => andar(f, nivel + 1, profundidade + 1));
      return;
    }
    for (const [chave, val] of Object.entries(x)) {
      if (val === null || val === undefined) continue;
      if (primitivo(val)) saida.push({ nivel, texto: `${chave}: ${val}` });
      else { saida.push({ nivel, texto: chave }); andar(val, nivel + 1, profundidade + 1); }
    }
  })(v, 1, 0);
  return saida;
}

// ---------- Zip (para .docx e .pptx) ----------

/** Leitor mínimo de zip: lê o diretório central e descompacta só o que for pedido. */
export async function lerZip(buffer) {
  const bytes = new Uint8Array(buffer);
  const dados = new DataView(buffer);
  let fim = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (dados.getUint32(i, true) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) throw new Error('O arquivo não é um documento válido (compactação não reconhecida).');
  const total = dados.getUint16(fim + 10, true);
  let pos = dados.getUint32(fim + 16, true);
  const entradas = new Map();
  for (let n = 0; n < total; n++) {
    if (pos + 46 > bytes.length || dados.getUint32(pos, true) !== 0x02014b50) throw new Error('O arquivo está corrompido.');
    const nomeLen = dados.getUint16(pos + 28, true);
    const extraLen = dados.getUint16(pos + 30, true);
    const comentarioLen = dados.getUint16(pos + 32, true);
    const nome = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nomeLen));
    entradas.set(nome, {
      metodo: dados.getUint16(pos + 10, true),
      comprimido: dados.getUint32(pos + 20, true),
      original: dados.getUint32(pos + 24, true),
      inicio: dados.getUint32(pos + 42, true),
    });
    pos += 46 + nomeLen + extraLen + comentarioLen;
  }

  async function bytesDe(nome) {
    const e = entradas.get(nome);
    if (!e) return null;
    if (e.original > LIMITE_DESCOMPACTADO) throw new Error('O arquivo é grande demais para ser lido.');
    const dentro = dados.getUint16(e.inicio + 26, true) + dados.getUint16(e.inicio + 28, true);
    const comeco = e.inicio + 30 + dentro;
    const comp = bytes.subarray(comeco, comeco + e.comprimido);
    if (e.metodo === 0) return comp;
    if (e.metodo !== 8) throw new Error('Esse tipo de compactação não é suportado.');
    if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador não consegue abrir arquivos Word e PowerPoint. Use um texto (.txt ou .md).');
    const fluxo = new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(fluxo).arrayBuffer());
  }
  return {
    nomes: [...entradas.keys()],
    async texto(nome) {
      const b = await bytesDe(nome);
      return b ? new TextDecoder('utf-8').decode(b) : null;
    },
  };
}

// ---------- Leitores que usam DOMParser (só no navegador) ----------

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function lerXml(texto, oque) {
  const doc = new DOMParser().parseFromString(texto, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error(`${oque} está corrompido.`);
  return doc;
}
const primeiro = (el, ns, nome) => el.getElementsByTagNameNS(ns, nome)[0] ?? null;
const diretos = (el, ns, nome) => [...el.children].filter((c) => c.localName === nome && c.namespaceURI === ns);
const atributo = (el, ns, nome) => {
  const v = el?.getAttributeNS(ns, nome);
  return v === null || v === undefined || v === '' ? null : v;
};

function textoWord(el) {
  let s = '';
  for (const e of el.getElementsByTagName('*')) {
    if (e.namespaceURI !== NS_W) continue;
    if (e.localName === 't') s += e.textContent;
    else if (e.localName === 'tab' || e.localName === 'br' || e.localName === 'cr') s += ' ';
  }
  return limpar(s);
}

export async function lerDocx(buffer) {
  const zip = await lerZip(buffer);
  const corpoXml = await zip.texto('word/document.xml');
  if (!corpoXml) throw new Error('Não parece um arquivo Word (.docx).');
  const doc = lerXml(corpoXml, 'O documento');

  // Estilos de título: pelo nível de estrutura ou pelo nome (Heading 1, Título 1, Title).
  const nivelDoEstilo = new Map();
  const estilosXml = await zip.texto('word/styles.xml');
  if (estilosXml) {
    for (const st of lerXml(estilosXml, 'Os estilos').getElementsByTagNameNS(NS_W, 'style')) {
      const id = atributo(st, NS_W, 'styleId');
      const nome = atributo(primeiro(st, NS_W, 'name'), NS_W, 'val') ?? '';
      const estrutura = atributo(primeiro(st, NS_W, 'outlineLvl'), NS_W, 'val');
      let nivel = null;
      if (estrutura !== null) nivel = Number(estrutura) + 1;
      else if (/^(?:heading|t[ií]tulo)\s*\d$/i.test(nome)) nivel = Number(nome.match(/(\d)$/)[1]);
      else if (/^(title|t[ií]tulo)$/i.test(nome)) nivel = 0;
      if (id && nivel !== null && nivel <= 8) nivelDoEstilo.set(id, nivel);
    }
  }

  const entradas = [];
  let base = 0;
  const colocar = (nivel, texto) => {
    const frases = texto.length > 180 ? dividirFrases(texto) : [texto];
    frases.forEach((f) => entradas.push({ nivel, texto: f }));
  };

  function paragrafo(p) {
    const texto = textoWord(p);
    if (!texto) return;
    const ppr = diretos(p, NS_W, 'pPr')[0];
    const estilo = ppr ? atributo(primeiro(ppr, NS_W, 'pStyle'), NS_W, 'val') : null;
    let titulo = estilo !== null && nivelDoEstilo.has(estilo) ? nivelDoEstilo.get(estilo) : null;
    if (titulo === null && estilo) {
      const m = estilo.match(/^(?:Heading|T[ií]tulo|Ttulo)(\d)$/i);
      if (m) titulo = Number(m[1]);
    }
    const direto = ppr ? atributo(diretos(ppr, NS_W, 'outlineLvl')[0], NS_W, 'val') : null;
    if (direto !== null && Number(direto) < 9) titulo = Number(direto) + 1;
    if (titulo !== null) { base = titulo; entradas.push({ nivel: titulo, texto }); return; }

    const num = ppr ? diretos(ppr, NS_W, 'numPr')[0] : null;
    if (num && atributo(primeiro(num, NS_W, 'numId'), NS_W, 'val') !== '0') {
      entradas.push({ nivel: base + 1 + Number(atributo(primeiro(num, NS_W, 'ilvl'), NS_W, 'val') ?? 0), texto });
      return;
    }
    colocar(base + 1, texto);
  }

  function percorrer(pai) {
    for (const el of pai.children) {
      if (el.namespaceURI !== NS_W) continue;
      if (el.localName === 'p') paragrafo(el);
      else if (el.localName === 'tbl') {
        for (const tr of diretos(el, NS_W, 'tr')) {
          const celulas = diretos(tr, NS_W, 'tc').map(textoWord).filter(Boolean);
          if (celulas.length) entradas.push({ nivel: base + 1, texto: celulas.join(' — ') });
        }
      } else if (el.localName === 'sdt') {
        const conteudo = diretos(el, NS_W, 'sdtContent')[0];
        if (conteudo) percorrer(conteudo);
      }
    }
  }
  percorrer(primeiro(doc, NS_W, 'body') ?? doc.documentElement);
  return entradas;
}

export async function lerPptx(buffer) {
  const zip = await lerZip(buffer);
  let caminhos = [];
  const apresentacao = await zip.texto('ppt/presentation.xml');
  const relacoes = await zip.texto('ppt/_rels/presentation.xml.rels');
  if (apresentacao && relacoes) {
    const alvos = new Map();
    for (const r of lerXml(relacoes, 'As relações').getElementsByTagName('Relationship')) {
      alvos.set(r.getAttribute('Id'), r.getAttribute('Target'));
    }
    for (const s of lerXml(apresentacao, 'A apresentação').getElementsByTagNameNS(NS_P, 'sldId')) {
      const alvo = alvos.get(s.getAttributeNS(NS_R, 'id'));
      if (alvo) caminhos.push(alvo.startsWith('/') ? alvo.slice(1) : `ppt/${alvo.replace(/^\.\//, '')}`);
    }
  }
  if (!caminhos.length) {
    const numero = (n) => Number(n.match(/(\d+)\.xml$/)[1]);
    caminhos = zip.nomes.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => numero(a) - numero(b));
  }
  if (!caminhos.length) throw new Error('Não parece um arquivo PowerPoint (.pptx).');

  const entradas = [];
  let numeroSlide = 0;
  for (const caminho of caminhos) {
    const xml = await zip.texto(caminho);
    if (!xml) continue;
    numeroSlide += 1;
    const doc = lerXml(xml, `O slide ${numeroSlide}`);
    let titulo = null;
    const corpo = [];
    for (const sp of doc.getElementsByTagNameNS(NS_P, 'sp')) {
      const tipo = primeiro(sp, NS_P, 'ph')?.getAttribute('type') ?? '';
      if (['sldNum', 'dt', 'ftr'].includes(tipo)) continue;
      const paragrafos = [...sp.getElementsByTagNameNS(NS_A, 'p')].map((p) => ({
        texto: limpar([...p.getElementsByTagNameNS(NS_A, 't')].map((t) => t.textContent).join('')),
        lvl: Number(primeiro(p, NS_A, 'pPr')?.getAttribute('lvl') ?? 0),
      })).filter((p) => p.texto);
      if (!paragrafos.length) continue;
      if (tipo === 'title' || tipo === 'ctrTitle') titulo ??= paragrafos.map((p) => p.texto).join(' ');
      else paragrafos.forEach((p) => corpo.push({ nivel: 2 + p.lvl, texto: p.texto }));
    }
    for (const tr of doc.getElementsByTagNameNS(NS_A, 'tr')) {
      const celulas = [...tr.getElementsByTagNameNS(NS_A, 'tc')].map((tc) => limpar(tc.textContent)).filter(Boolean);
      if (celulas.length) corpo.push({ nivel: 2, texto: celulas.join(' — ') });
    }
    entradas.push({ nivel: 1, texto: titulo ?? `Slide ${numeroSlide}` }, ...corpo);
  }
  return entradas;
}

export function lerOpml(texto) {
  const doc = lerXml(texto, 'O arquivo OPML');
  const corpo = doc.getElementsByTagName('body')[0];
  if (!corpo) throw new Error('Não parece um arquivo OPML.');
  const saida = [];
  (function andar(el, nivel) {
    for (const o of el.children) {
      if (o.localName !== 'outline') continue;
      const t = limpar(o.getAttribute('text') ?? o.getAttribute('title') ?? '');
      if (t) saida.push({ nivel, texto: t });
      andar(o, nivel + 1);
    }
  })(corpo, 1);
  return saida;
}

export function lerHtml(texto) {
  const doc = new DOMParser().parseFromString(texto, 'text/html');
  doc.querySelectorAll('script,style,noscript,template,nav,header,footer,aside,form,svg').forEach((e) => e.remove());
  const raiz = doc.querySelector('main, article') ?? doc.body;
  const saida = [];
  let base = 0;
  for (const el of raiz.querySelectorAll('h1,h2,h3,h4,h5,h6,li,p,tr')) {
    const tag = el.localName;
    if (/^h[1-6]$/.test(tag)) {
      const t = limpar(el.textContent);
      if (t) { base = Number(tag[1]); saida.push({ nivel: base, texto: t }); }
    } else if (tag === 'li') {
      const copia = el.cloneNode(true);
      copia.querySelectorAll('ul,ol').forEach((x) => x.remove());
      const t = limpar(copia.textContent);
      let profundidade = 0;
      for (let a = el.parentElement; a && a !== raiz.parentElement; a = a.parentElement) {
        if (a.localName === 'ul' || a.localName === 'ol') profundidade += 1;
      }
      if (t) saida.push({ nivel: base + Math.max(profundidade, 1), texto: t });
    } else if (tag === 'tr') {
      const celulas = [...el.children].filter((c) => /^t[dh]$/.test(c.localName)).map((c) => limpar(c.textContent)).filter(Boolean);
      if (celulas.length) saida.push({ nivel: base + 1, texto: celulas.join(' — ') });
    } else if (!el.closest('li,td,th')) {
      const t = limpar(el.textContent);
      if (t) (t.length > 180 ? dividirFrases(t) : [t]).forEach((f) => saida.push({ nivel: base + 1, texto: f }));
    }
  }
  return saida;
}

// ---------- Ponto de entrada ----------

/** Lê texto em UTF-8 e, se o arquivo não for UTF-8 (comum em .txt do Windows), em Windows-1252. */
function decodificar(buffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { return new TextDecoder('windows-1252').decode(buffer); }
}

/** Lê um arquivo e devolve as entradas { nivel, texto }. Lança Error com mensagem para o usuário. */
export async function lerArquivo(arquivo) {
  const ext = (arquivo.name.split('.').pop() ?? '').toLowerCase();
  if (ext === 'pdf') throw new Error('PDF ainda não é lido. Salve o arquivo como Word (.docx) ou texto (.txt) e envie de novo.');
  if (['doc', 'ppt', 'odt', 'odp', 'rtf', 'xls', 'xlsx'].includes(ext)) {
    throw new Error(`O formato .${ext} não é lido. Salve como Word (.docx), PowerPoint (.pptx) ou texto (.txt).`);
  }
  if (!EXTENSOES.includes(ext)) throw new Error('Formato não reconhecido. Use .docx, .pptx, .txt, .md, .html, .opml ou .json.');
  const zip = ext === 'docx' || ext === 'pptx';
  if (arquivo.size > (zip ? LIMITE_ZIP : LIMITE_TEXTO)) throw new Error('O arquivo é grande demais.');
  const buffer = await arquivo.arrayBuffer();
  if (ext === 'docx') return lerDocx(buffer);
  if (ext === 'pptx') return lerPptx(buffer);
  const texto = decodificar(buffer);
  if (ext === 'json') {
    let valor;
    try { valor = JSON.parse(texto); } catch { throw new Error('O arquivo não é um JSON válido.'); }
    return parseJson(valor);
  }
  if (ext === 'opml' || ext === 'xml') return lerOpml(texto);
  if (ext === 'html' || ext === 'htm') return lerHtml(texto);
  return parseTexto(texto);
}
