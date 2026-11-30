/**
 * ui/baralhos.js — tela Baralhos: listar, criar, editar, importar e exportar.
 *
 * Exportar/importar é o jeito de o professor entregar baralhos aos alunos
 * sem backend: o arquivo leva SÓ o baralho (itens e palavras-chave), nunca
 * o palácio nem as cenas — cada aluno ancora no próprio espaço.
 */

import * as db from '../storage.js';
import {
  h, titulo, anunciar, confirmar, campoTexto, listaOrdenavel, vazio,
  naoEncontrado, porOrdem, plural,
} from './comum.js';

const FORMATO = 'palacio-da-memoria/baralho';
const VERSAO_FORMATO = 1;
const LIMITE_ITENS = 500;

export async function render(raiz, [id]) {
  if (id) return editor(raiz, id === 'novo' ? null : id);
  return lista(raiz);
}

// ---------- Lista ----------

async function lista(raiz) {
  const baralhos = (await db.listar('baralhos'))
    .sort((a, b) => (a.criadoEm ?? '').localeCompare(b.criadoEm ?? ''));

  const arquivo = h('input', {
    type: 'file', id: 'importar-arquivo', name: 'importar-arquivo', class: 'sr',
    accept: '.json,application/json', tabindex: '-1', 'aria-hidden': 'true',
  });
  const erroImportar = h('p', { class: 'erro', role: 'alert' });
  arquivo.addEventListener('change', async () => {
    const escolhido = arquivo.files?.[0];
    arquivo.value = '';
    if (!escolhido) return;
    erroImportar.textContent = '';
    try {
      const salvo = await importar(escolhido);
      anunciar(`Baralho ${salvo.nome} importado com ${plural(salvo.itens.length, 'item', 'itens')}.`);
      location.hash = `#/baralhos/${encodeURIComponent(salvo.id)}`;
    } catch (erro) {
      erroImportar.textContent = erro.message;
    }
  });

  raiz.append(
    h('div', { class: 'cabecalho-secao' },
      titulo('Baralhos'),
      h('a', { class: 'botao', href: '#/baralhos/novo' }, '+ Novo baralho'),
    ),
    h('p', { class: 'dica' }, 'Um baralho é o conteúdo a memorizar, em ordem. O mesmo baralho pode ser ancorado em palácios diferentes.'),
    h('div', { class: 'acoes', style: 'margin-top:0' },
      h('button', { type: 'button', class: 'botao secundario', onclick: () => arquivo.click() }, 'Importar baralho (.json)'),
    ),
    arquivo,
    erroImportar,
  );

  if (!baralhos.length) {
    raiz.append(vazio('Nenhum baralho ainda.', h('a', { class: 'botao', href: '#/baralhos/novo' }, 'Criar baralho')));
    return;
  }

  raiz.append(h('ul', { class: 'cartoes', style: 'margin-top:1rem' }, baralhos.map((b) =>
    h('li', { class: 'cartao' },
      h('h2', {}, h('a', { href: `#/baralhos/${encodeURIComponent(b.id)}` }, b.nome)),
      h('p', { class: 'meta' }, [b.area, plural(b.itens.length, 'item', 'itens')].filter(Boolean).join(' · ')),
      h('div', { class: 'acoes' },
        h('a', { class: 'botao secundario', href: `#/baralhos/${encodeURIComponent(b.id)}` }, 'Editar'),
        h('button', { type: 'button', class: 'botao secundario', onclick: () => exportar(b) }, 'Exportar'),
      ),
    ),
  )));
}

// ---------- Editor ----------

async function editor(raiz, id) {
  const existente = id ? await db.obter('baralhos', id) : null;
  if (id && !existente) return naoEncontrado(raiz, 'Baralho', '#/baralhos');

  const vinculos = existente ? await db.consultar('vinculos', { baralhoId: existente.id }) : [];
  const ancorasPorItem = new Map();
  vinculos.forEach((v) => ancorasPorItem.set(v.itemId, (ancorasPorItem.get(v.itemId) ?? 0) + 1));

  const nome = campoTexto({
    id: 'baralho-nome', rotulo: 'Nome do baralho', valor: existente?.nome ?? '',
    placeholder: 'ex.: Lei de Ohm', obrigatorio: true, maxlength: 80,
  });
  const area = campoTexto({
    id: 'baralho-area', rotulo: 'Área (opcional)', valor: existente?.area ?? '',
    placeholder: 'ex.: Eletricidade, Matemática', maxlength: 60,
  });

  const itens = listaOrdenavel({
    itens: existente ? [...existente.itens].sort(porOrdem) : [],
    campos: [
      { chave: 'texto', rotulo: 'Texto do item', placeholder: 'Texto do item' },
      { chave: 'palavraChave', rotulo: 'Palavra-chave (opcional)', placeholder: 'palavra-chave (opcional)', secundario: true },
    ],
    nomeItem: 'item',
    rotuloLista: 'Itens, em ordem',
    aoRemover: async ({ id: itemId, texto }) => {
      const n = ancorasPorItem.get(itemId);
      if (!n) return true;
      return confirmar(
        `“${texto}” está ancorado em ${plural(n, 'palácio', 'palácios')}. Ao salvar, ${n === 1 ? 'essa âncora será apagada' : 'essas âncoras serão apagadas'}.`,
        { tituloDialogo: 'Remover item?', ok: 'Remover item', perigo: true },
      );
    },
  });

  const novoItem = h('input', {
    type: 'text', id: 'novo-item', name: 'novo-item', placeholder: 'Texto do novo item',
    autocomplete: 'off', maxlength: 200, 'data-adicionar': true, 'aria-describedby': 'itens-erro',
  });
  const erroItens = h('p', { class: 'erro', id: 'itens-erro' });

  function adicionarItem() {
    const texto = novoItem.value.trim();
    if (!texto) { novoItem.focus(); return; }
    itens.adicionar({ id: db.novoId(), texto, palavraChave: '' });
    novoItem.value = '';
    erroItens.textContent = '';
    anunciar(`Item adicionado na posição ${itens.tamanho}.`);
    novoItem.focus();
  }
  novoItem.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); adicionarItem(); }
  });

  async function salvar(evento) {
    evento.preventDefault();
    nome.erro('');
    erroItens.textContent = '';
    if (novoItem.value.trim()) adicionarItem();

    const lista = itens.valores().filter((i) => i.texto);
    if (!nome.valor) { nome.erro('Dê um nome ao baralho.'); nome.entrada.focus(); return; }
    if (!lista.length) { erroItens.textContent = 'Adicione pelo menos um item.'; novoItem.focus(); return; }

    const baralho = {
      id: existente?.id,
      nome: nome.valor,
      area: area.valor,
      criadoEm: existente?.criadoEm ?? new Date().toISOString(),
      itens: lista.map((item, i) => limparItem({ ...item, id: item.id || db.novoId(), ordem: i + 1 })),
    };
    const salvo = await db.salvar('baralhos', baralho);

    const restantes = new Set(baralho.itens.map((i) => i.id));
    for (const item of existente?.itens ?? []) {
      if (!restantes.has(item.id)) await db.removerOnde('vinculos', { baralhoId: salvo.id, itemId: item.id });
    }

    anunciar(`Baralho ${salvo.nome} salvo.`);
    location.hash = '#/baralhos';
  }

  async function excluir() {
    const ok = await confirmar(
      `O baralho “${existente.nome}” e ${plural(vinculos.length, 'âncora', 'âncoras')} feitas com ele serão apagados. Os palácios continuam existindo.`,
      { tituloDialogo: 'Apagar baralho?', ok: 'Apagar', perigo: true },
    );
    if (!ok) return;
    await db.removerOnde('vinculos', { baralhoId: existente.id });
    await db.remover('baralhos', existente.id);
    anunciar('Baralho apagado.');
    location.hash = '#/baralhos';
  }

  raiz.append(
    titulo(existente ? 'Editar baralho' : 'Novo baralho'),
    h('form', { novalidate: true, onsubmit: salvar },
      nome.el,
      area.el,
      h('fieldset', {},
        h('legend', {}, 'Itens, em ordem'),
        h('p', { class: 'dica' }, 'A palavra-chave é a parte concreta que vira imagem (ex.: “cadeado” para “impedimento de reenergização”). Se ficar vazia, o app sugere uma.'),
        itens.el,
        h('label', { class: 'sr', for: 'novo-item' }, 'Novo item'),
        h('div', { class: 'linha-adicionar' },
          novoItem,
          h('button', { type: 'button', class: 'botao secundario', onclick: adicionarItem }, 'Adicionar'),
        ),
        erroItens,
      ),
      h('div', { class: 'acoes' },
        h('button', { type: 'submit', class: 'botao' }, 'Salvar baralho'),
        h('a', { class: 'botao secundario', href: '#/baralhos' }, 'Cancelar'),
        existente ? h('button', { type: 'button', class: 'botao secundario', onclick: () => exportar(existente) }, 'Exportar') : null,
        existente ? h('button', { type: 'button', class: 'botao perigo', onclick: excluir }, 'Apagar') : null,
      ),
    ),
  );
}

function limparItem({ id, ordem, texto, palavraChave }) {
  const item = { id, ordem, texto };
  if (palavraChave) item.palavraChave = palavraChave;
  return item;
}

// ---------- Exportar / importar ----------

function nomeDeArquivo(nome) {
  const base = nome
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${base || 'baralho'}.baralho.json`;
}

export function exportar(baralho) {
  const dados = {
    formato: FORMATO,
    versao: VERSAO_FORMATO,
    exportadoEm: new Date().toISOString(),
    baralho: {
      nome: baralho.nome,
      area: baralho.area ?? '',
      itens: [...baralho.itens].sort(porOrdem).map(({ ordem, texto, palavraChave }) =>
        (palavraChave ? { ordem, texto, palavraChave } : { ordem, texto })),
    },
  };
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: nomeDeArquivo(baralho.nome), hidden: true });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  anunciar(`Baralho ${baralho.nome} exportado.`);
}

const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

async function importar(arquivo) {
  if (arquivo.size > 1_000_000) throw new Error('Arquivo grande demais para um baralho.');
  let dados;
  try {
    dados = JSON.parse(await arquivo.text());
  } catch {
    throw new Error('Esse arquivo não é um JSON válido.');
  }
  if (dados?.formato !== FORMATO || !dados.baralho) {
    throw new Error('Esse arquivo não é um baralho do Palácio da Memória.');
  }
  if (dados.versao > VERSAO_FORMATO) {
    throw new Error('Esse baralho foi feito numa versão mais nova do app. Atualize a página e tente de novo.');
  }

  const origem = dados.baralho;
  const itens = (Array.isArray(origem.itens) ? origem.itens : [])
    .map((item, i) => ({
      ordem: Number.isFinite(item?.ordem) ? item.ordem : i + 1,
      texto: texto(item?.texto, 200),
      palavraChave: texto(item?.palavraChave, 80),
    }))
    .filter((item) => item.texto)
    .sort(porOrdem)
    .slice(0, LIMITE_ITENS);
  if (!itens.length) throw new Error('O baralho do arquivo não tem itens.');

  const existentes = new Set((await db.listar('baralhos')).map((b) => b.nome));
  let nome = texto(origem.nome, 80) || 'Baralho importado';
  if (existentes.has(nome)) nome = `${nome} (importado)`;

  return db.salvar('baralhos', {
    nome,
    area: texto(origem.area, 60),
    criadoEm: new Date().toISOString(),
    itens: itens.map((item, i) => limparItem({ ...item, id: db.novoId(), ordem: i + 1 })),
  });
}
