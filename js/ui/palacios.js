/**
 * ui/palacios.js — tela Palácios: listar, criar e editar.
 * A ordem dos lugares é o próprio caminho do palácio: nunca é embaralhada.
 */

import * as db from '../storage.js';
import {
  h, titulo, anunciar, confirmar, campoTexto, listaOrdenavel, vazio,
  naoEncontrado, porOrdem, plural,
} from './comum.js';

export async function render(raiz, [id]) {
  if (id) return editor(raiz, id === 'novo' ? null : id);
  return lista(raiz);
}

async function lista(raiz) {
  const palacios = (await db.listar('palacios'))
    .sort((a, b) => (a.criadoEm ?? '').localeCompare(b.criadoEm ?? ''));

  raiz.append(
    h('div', { class: 'cabecalho-secao' },
      titulo('Palácios'),
      h('a', { class: 'botao', href: '#/palacios/novo' }, '+ Novo palácio'),
    ),
    h('p', { class: 'dica' },
      'Um palácio é um lugar real que você conhece de olhos fechados: seu quarto, sua casa, a sala de aula. ',
      'Liste os lugares na ordem em que você anda por ele.'),
  );

  if (!palacios.length) {
    raiz.append(vazio('Você ainda não tem nenhum palácio.',
      h('a', { class: 'botao', href: '#/palacios/novo' }, 'Criar meu primeiro palácio')));
    return;
  }

  raiz.append(h('ul', { class: 'cartoes' }, palacios.map(cartao)));
}

function cartao(palacio) {
  const loci = [...palacio.loci].sort(porOrdem);
  const visiveis = loci.slice(0, 8);
  return h('li', { class: 'cartao' },
    h('h2', {}, h('a', { href: `#/palacios/${encodeURIComponent(palacio.id)}` }, palacio.nome)),
    h('p', { class: 'meta' }, plural(loci.length, 'lugar', 'lugares')),
    h('ol', { class: 'trilha', 'aria-label': `Caminho de ${palacio.nome}` },
      visiveis.map((l) => h('li', {}, h('span', {}, l.nome))),
      loci.length > visiveis.length ? h('li', {}, h('span', {}, `+${loci.length - visiveis.length}`)) : null,
    ),
    h('div', { class: 'acoes' },
      h('a', { class: 'botao secundario', href: `#/palacios/${encodeURIComponent(palacio.id)}` }, 'Editar'),
    ),
  );
}

async function editor(raiz, id) {
  const existente = id ? await db.obter('palacios', id) : null;
  if (id && !existente) return naoEncontrado(raiz, 'Palácio', '#/palacios');

  const vinculos = existente ? await db.consultar('vinculos', { palacioId: existente.id }) : [];
  const ancorasPorLocus = new Map();
  vinculos.forEach((v) => ancorasPorLocus.set(v.locusId, (ancorasPorLocus.get(v.locusId) ?? 0) + 1));

  const nome = campoTexto({
    id: 'palacio-nome', rotulo: 'Nome do palácio', valor: existente?.nome ?? '',
    placeholder: 'ex.: Meu quarto', obrigatorio: true, maxlength: 80,
  });

  const lugares = listaOrdenavel({
    itens: existente ? [...existente.loci].sort(porOrdem) : [],
    campos: [{ chave: 'nome', rotulo: 'Nome do lugar', placeholder: 'Nome do lugar' }],
    nomeItem: 'lugar',
    rotuloLista: 'Lugares, na ordem do percurso',
    aoRemover: async ({ id: locusId, nome: nomeLugar }) => {
      const n = ancorasPorLocus.get(locusId);
      if (!n) return true;
      return confirmar(
        `“${nomeLugar}” guarda ${plural(n, 'item ancorado', 'itens ancorados')}. Ao salvar, ${n === 1 ? 'essa âncora será apagada' : 'essas âncoras serão apagadas'} e ${n === 1 ? 'o item volta' : 'os itens voltam'} a ficar sem lugar.`,
        { tituloDialogo: 'Remover lugar?', ok: 'Remover lugar', perigo: true },
      );
    },
  });

  const novoLugar = h('input', {
    type: 'text', id: 'novo-lugar', name: 'novo-lugar', placeholder: 'ex.: porta, cama, janela…',
    autocomplete: 'off', maxlength: 60, 'data-adicionar': true,
    'aria-describedby': 'lugares-erro',
  });
  const erroLugares = h('p', { class: 'erro', id: 'lugares-erro' });

  function adicionarLugar() {
    const texto = novoLugar.value.trim();
    if (!texto) { novoLugar.focus(); return; }
    lugares.adicionar({ id: db.novoId(), nome: texto });
    novoLugar.value = '';
    erroLugares.textContent = '';
    anunciar(`${texto} adicionado na posição ${lugares.tamanho}.`);
    novoLugar.focus();
  }
  novoLugar.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); adicionarLugar(); }
  });

  async function salvar(evento) {
    evento.preventDefault();
    nome.erro('');
    erroLugares.textContent = '';
    if (novoLugar.value.trim()) adicionarLugar();

    const loci = lugares.valores().filter((l) => l.nome);
    if (!nome.valor) { nome.erro('Dê um nome ao palácio.'); nome.entrada.focus(); return; }
    if (!loci.length) { erroLugares.textContent = 'Adicione pelo menos um lugar.'; novoLugar.focus(); return; }

    const palacio = {
      id: existente?.id,
      nome: nome.valor,
      criadoEm: existente?.criadoEm ?? new Date().toISOString(),
      fotoURL: existente?.fotoURL ?? null,
      loci: loci.map((l, i) => ({ id: l.id || db.novoId(), ordem: i + 1, nome: l.nome })),
    };
    const salvo = await db.salvar('palacios', palacio);

    // Lugares removidos levam junto as âncoras que guardavam.
    const restantes = new Set(palacio.loci.map((l) => l.id));
    for (const locus of existente?.loci ?? []) {
      if (!restantes.has(locus.id)) await db.removerOnde('vinculos', { palacioId: salvo.id, locusId: locus.id });
    }

    anunciar(`Palácio ${salvo.nome} salvo.`);
    location.hash = '#/palacios';
  }

  async function excluir() {
    const ok = await confirmar(
      `O palácio “${existente.nome}” e ${plural(vinculos.length, 'âncora', 'âncoras')} feitas nele serão apagados. Os baralhos continuam existindo.`,
      { tituloDialogo: 'Apagar palácio?', ok: 'Apagar', perigo: true },
    );
    if (!ok) return;
    await db.removerOnde('vinculos', { palacioId: existente.id });
    await db.remover('palacios', existente.id);
    anunciar('Palácio apagado.');
    location.hash = '#/palacios';
  }

  raiz.append(
    titulo(existente ? 'Editar palácio' : 'Novo palácio'),
    h('form', { novalidate: true, onsubmit: salvar },
      nome.el,
      h('fieldset', {},
        h('legend', {}, 'Lugares, na ordem do percurso'),
        h('p', { class: 'dica' }, 'Arraste pela alça ⠿, use as setas ↑ ↓ ou Alt+↑/↓ no teclado para reordenar.'),
        lugares.el,
        h('label', { class: 'sr', for: 'novo-lugar' }, 'Novo lugar'),
        h('div', { class: 'linha-adicionar' },
          novoLugar,
          h('button', { type: 'button', class: 'botao secundario', onclick: adicionarLugar }, 'Adicionar'),
        ),
        erroLugares,
      ),
      h('div', { class: 'acoes' },
        h('button', { type: 'submit', class: 'botao' }, 'Salvar palácio'),
        h('a', { class: 'botao secundario', href: '#/palacios' }, 'Cancelar'),
        existente ? h('button', { type: 'button', class: 'botao perigo', onclick: excluir }, 'Apagar') : null,
      ),
    ),
  );
}
