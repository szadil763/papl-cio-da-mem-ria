/**
 * ui/ancorar.js — tela Ancorar.
 *
 * Escolhe um palácio e um baralho e percorre item por item: em cada um,
 * define o lugar onde ele fica e a imagem mnemônica (sugerida ou própria).
 * Regra: um item por lugar em cada par palácio + baralho.
 */

import * as db from '../storage.js';
import * as srs from '../srs.js';
import { sugerir, extrairPalavraChave } from '../mnemonic.js';
import { h, titulo, anunciar, confirmar, vazio, naoEncontrado, porOrdem, plural } from './comum.js';

export async function render(raiz, [palacioId, baralhoId]) {
  if (palacioId && baralhoId) return passoAPasso(raiz, palacioId, baralhoId);
  return escolher(raiz);
}

// ---------- Escolha do par ----------

async function escolher(raiz) {
  const [palacios, baralhos] = await Promise.all([db.listar('palacios'), db.listar('baralhos')]);
  raiz.append(
    titulo('Ancorar'),
    h('p', { class: 'dica' }, 'Coloque cada item do baralho num lugar do palácio, com uma cena absurda que ligue os dois.'),
  );

  if (!palacios.length || !baralhos.length) {
    raiz.append(vazio(
      !palacios.length ? 'Primeiro crie um palácio com os lugares do seu caminho.' : 'Primeiro crie um baralho com o conteúdo a memorizar.',
      !palacios.length
        ? h('a', { class: 'botao', href: '#/palacios/novo' }, 'Criar palácio')
        : h('a', { class: 'botao', href: '#/baralhos/novo' }, 'Criar baralho'),
    ));
    return;
  }

  const selPalacio = h('select', { id: 'escolha-palacio', name: 'palacio' },
    palacios.map((p) => h('option', { value: p.id }, `${p.nome} (${plural(p.loci.length, 'lugar', 'lugares')})`)));
  const selBaralho = h('select', { id: 'escolha-baralho', name: 'baralho' },
    baralhos.map((b) => h('option', { value: b.id }, `${b.nome} (${plural(b.itens.length, 'item', 'itens')})`)));

  raiz.append(h('form', {
    onsubmit: (e) => {
      e.preventDefault();
      location.hash = `#/ancorar/${encodeURIComponent(selPalacio.value)}/${encodeURIComponent(selBaralho.value)}`;
    },
  },
  h('div', { class: 'campo' }, h('label', { for: 'escolha-palacio' }, 'Palácio'), selPalacio),
  h('div', { class: 'campo' }, h('label', { for: 'escolha-baralho' }, 'Baralho'), selBaralho),
  h('button', { type: 'submit', class: 'botao grande' }, 'Começar a ancorar'),
  ));
}

// ---------- Passo a passo ----------

async function passoAPasso(raiz, palacioId, baralhoId) {
  let palacio = await db.obter('palacios', palacioId);
  let baralho = await db.obter('baralhos', baralhoId);
  if (!palacio) return naoEncontrado(raiz, 'Palácio', '#/ancorar');
  if (!baralho) return naoEncontrado(raiz, 'Baralho', '#/ancorar');

  let vinculos = await db.consultar('vinculos', { palacioId, baralhoId });
  const itens = () => [...baralho.itens].sort(porOrdem);
  const loci = () => [...palacio.loci].sort(porOrdem);
  const vinculoDe = (itemId) => vinculos.find((v) => v.itemId === itemId);

  // Começa no primeiro item ainda sem lugar.
  let indice = Math.max(0, itens().findIndex((item) => !vinculoDe(item.id)));
  let concluido = vinculos.length >= itens().length && itens().length > 0;

  const area = h('div');
  raiz.append(
    titulo('Ancorar'),
    h('p', { class: 'subtitulo' }, `${palacio.nome} · ${baralho.nome}`),
    area,
  );

  const desenhar = (focar = false) => {
    area.replaceChildren(concluido ? telaResumo() : telaItem());
    if (focar) area.querySelector('h2')?.focus();
  };

  // ----- Um item -----
  function telaItem() {
    const lista = itens();
    const item = lista[indice];
    const vinculo = vinculoDe(item.id);
    const ocupante = new Map(vinculos.filter((v) => v.itemId !== item.id).map((v) => [v.locusId, v.itemId]));
    const textoDoItem = (id) => baralho.itens.find((i) => i.id === id)?.texto ?? '';
    const primeiroLivre = loci().find((l) => !ocupante.has(l.id));

    // Palavra-chave
    const palavraChave = h('input', {
      type: 'text', id: 'palavra-chave', name: 'palavra-chave', autocomplete: 'off', maxlength: 80,
      value: item.palavraChave || extrairPalavraChave(item.texto),
      'aria-describedby': 'palavra-chave-ajuda',
    });

    // Lugar
    const erroLugar = h('p', { class: 'erro', id: 'lugar-erro' });
    const selLugar = h('select', { id: 'lugar', name: 'lugar', 'aria-describedby': 'lugar-erro' });
    const preencherLugares = (selecionado) => {
      selLugar.replaceChildren(
        h('option', { value: '' }, '— escolha um lugar —'),
        ...loci().map((l) => {
          const dono = ocupante.get(l.id);
          return h('option', { value: l.id, disabled: Boolean(dono) },
            `${l.ordem}. ${l.nome}${dono ? ` — ocupado: ${textoDoItem(dono)}` : ''}`);
        }),
      );
      selLugar.value = selecionado ?? '';
    };
    preencherLugares(vinculo?.locusId ?? primeiroLivre?.id);
    const locusEscolhido = () => palacio.loci.find((l) => l.id === selLugar.value);

    const semLugarLivre = !vinculo && !primeiroLivre;
    const novoLugar = h('input', {
      type: 'text', id: 'novo-lugar-ancorar', name: 'novo-lugar', autocomplete: 'off', maxlength: 60,
      placeholder: 'ex.: janela',
    });
    const adicionarLugar = async () => {
      const nome = novoLugar.value.trim();
      if (!nome) { novoLugar.focus(); return; }
      const novo = { id: db.novoId(), ordem: palacio.loci.length + 1, nome };
      palacio = await db.salvar('palacios', { ...palacio, loci: [...palacio.loci, novo] });
      preencherLugares(novo.id);
      novoLugar.value = '';
      erroLugar.textContent = '';
      anunciar(`Lugar ${nome} adicionado ao palácio e selecionado.`);
      selLugar.focus();
    };
    novoLugar.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); adicionarLugar(); }
    });

    // Imagem
    const erroImagem = h('p', { class: 'erro', id: 'imagem-erro' });
    const imagem = h('textarea', {
      id: 'imagem', name: 'imagem', rows: 4, maxlength: 500, value: vinculo?.imagem ?? '',
      placeholder: 'Descreva a cena: o item fazendo algo absurdo com o objeto do lugar.',
      'aria-describedby': 'imagem-ajuda imagem-erro',
    });
    const caixaSugestoes = h('div', { 'aria-live': 'polite' });
    const botaoSugerir = h('button', { type: 'button', class: 'botao secundario' }, '✨ Sugerir imagem');

    const mostrarSugestoes = async () => {
      const locus = locusEscolhido();
      if (!locus) {
        erroLugar.textContent = 'Escolha o lugar antes de pedir sugestões: a cena depende dele.';
        selLugar.setAttribute('aria-invalid', 'true');
        selLugar.focus();
        return;
      }
      const cenas = await sugerir({ texto: item.texto, palavraChave: palavraChave.value.trim() }, locus);
      botaoSugerir.textContent = '✨ Outras três';
      caixaSugestoes.replaceChildren(h('fieldset', { class: 'sugestoes' },
        h('legend', {}, 'Escolha uma cena (você pode editar depois)'),
        cenas.map((cena, i) => h('label', { class: 'sugestao' },
          h('input', {
            type: 'radio', name: 'sugestao', value: String(i),
            onchange: () => { imagem.value = cena; erroImagem.textContent = ''; imagem.removeAttribute('aria-invalid'); },
          }),
          h('span', {}, cena),
        )),
      ));
      caixaSugestoes.querySelector('input')?.focus();
    };
    botaoSugerir.addEventListener('click', mostrarSugestoes);
    selLugar.addEventListener('change', () => {
      erroLugar.textContent = '';
      selLugar.removeAttribute('aria-invalid');
      // Sugestões antigas falavam de outro lugar.
      if (caixaSugestoes.childElementCount) { caixaSugestoes.replaceChildren(); botaoSugerir.textContent = '✨ Sugerir imagem'; }
    });

    // Ações
    const ultimo = indice === lista.length - 1;
    const avancar = () => {
      if (ultimo) concluido = true;
      else indice += 1;
      desenhar(true);
    };

    async function salvar(evento) {
      evento.preventDefault();
      const locus = locusEscolhido();
      const cena = imagem.value.trim();
      erroLugar.textContent = '';
      erroImagem.textContent = '';
      if (!locus) {
        erroLugar.textContent = 'Escolha um lugar para este item.';
        selLugar.setAttribute('aria-invalid', 'true');
        selLugar.focus();
        return;
      }
      if (!cena) {
        erroImagem.textContent = 'Escolha uma sugestão ou escreva a sua cena.';
        imagem.setAttribute('aria-invalid', 'true');
        imagem.focus();
        return;
      }

      // A palavra-chave mora no baralho (vale para qualquer palácio).
      const pc = palavraChave.value.trim();
      const pcAnterior = item.palavraChave || '';
      if (pc !== pcAnterior && pc !== extrairPalavraChave(item.texto)) {
        baralho = await db.salvar('baralhos', {
          ...baralho,
          itens: baralho.itens.map((i) => {
            if (i.id !== item.id) return i;
            const { palavraChave: _antiga, ...resto } = i;
            return pc ? { ...resto, palavraChave: pc } : resto;
          }),
        });
      }

      const salvo = await db.salvar('vinculos', vinculo
        ? { ...vinculo, locusId: locus.id, imagem: cena }
        : { palacioId, baralhoId, locusId: locus.id, itemId: item.id, imagem: cena, srs: srs.novo() });
      vinculos = [...vinculos.filter((v) => v.id !== salvo.id), salvo];
      anunciar(`Item ancorado em ${locus.nome}.`);
      avancar();
    }

    async function desancorar() {
      const ok = await confirmar('A âncora deste item (lugar, cena e histórico de revisão) será apagada.', {
        tituloDialogo: 'Desfazer âncora?', ok: 'Desfazer', perigo: true,
      });
      if (!ok) return;
      await db.remover('vinculos', vinculo.id);
      vinculos = vinculos.filter((v) => v.id !== vinculo.id);
      anunciar('Âncora desfeita.');
      desenhar(true);
    }

    return h('form', { novalidate: true, onsubmit: salvar },
      h('div', { class: 'progresso' },
        h('span', {}, `Item ${indice + 1} de ${lista.length} · ${plural(vinculos.length, 'ancorado', 'ancorados')}`),
        h('progress', { max: lista.length, value: vinculos.length, 'aria-label': 'Itens ancorados' }),
      ),
      h('h2', { class: 'item-atual', tabindex: '-1' }, item.texto),

      h('div', { class: 'campo' },
        h('label', { for: 'palavra-chave' }, 'Palavra-chave'),
        h('p', { class: 'ajuda', id: 'palavra-chave-ajuda' }, 'A parte concreta do item que vai virar imagem. Fica salva no baralho.'),
        palavraChave,
      ),

      h('div', { class: 'campo' },
        h('label', { for: 'lugar' }, 'Lugar no palácio'),
        selLugar,
        erroLugar,
      ),
      h('details', { class: 'acessorio', open: semLugarLivre },
        h('summary', {}, semLugarLivre ? 'Todos os lugares estão ocupados: adicionar um lugar' : 'Adicionar lugar ao palácio'),
        h('div', { class: 'linha-adicionar' },
          h('label', { class: 'sr', for: 'novo-lugar-ancorar' }, 'Nome do novo lugar'),
          novoLugar,
          h('button', { type: 'button', class: 'botao secundario', onclick: adicionarLugar }, 'Adicionar'),
        ),
      ),

      h('div', { class: 'campo' },
        h('label', { for: 'imagem' }, 'Imagem mnemônica'),
        h('p', { class: 'ajuda', id: 'imagem-ajuda' }, 'Curta, concreta e absurda. O item precisa fazer algo com o objeto do lugar.'),
        h('div', {}, botaoSugerir),
        caixaSugestoes,
        imagem,
        erroImagem,
      ),

      h('div', { class: 'acoes' },
        h('button', { type: 'submit', class: 'botao' }, ultimo ? 'Salvar e concluir' : 'Salvar e próximo'),
        h('button', {
          type: 'button', class: 'botao secundario', disabled: indice === 0,
          onclick: () => { indice -= 1; desenhar(true); },
        }, 'Anterior'),
        h('button', { type: 'button', class: 'botao secundario', onclick: avancar }, ultimo ? 'Ver resumo' : 'Pular'),
        vinculo ? h('button', { type: 'button', class: 'botao perigo', onclick: desancorar }, 'Desfazer âncora') : null,
      ),
    );
  }

  // ----- Resumo: o palácio com o que ficou em cada lugar -----
  function telaResumo() {
    const lista = itens();
    const porLocus = new Map(vinculos.map((v) => [v.locusId, v]));
    const semLugar = lista.filter((item) => !vinculoDe(item.id));
    const irPara = (itemId) => {
      indice = lista.findIndex((i) => i.id === itemId);
      concluido = false;
      desenhar(true);
    };

    return h('section', {},
      h('h2', { tabindex: '-1' }, `${vinculos.length} de ${plural(lista.length, 'item ancorado', 'itens ancorados')}`),
      h('p', { class: 'dica' }, 'Este é o caminho que você vai percorrer na revisão.'),
      h('ol', { class: 'mapa', 'aria-label': 'Lugares e itens' }, loci().map((l) => {
        const v = porLocus.get(l.id);
        const item = v && baralho.itens.find((i) => i.id === v.itemId);
        return h('li', {},
          h('span', { class: 'num', 'aria-hidden': 'true' }, l.ordem),
          h('div', {},
            h('div', { class: 'lugar' }, l.nome),
            item ? h('div', {}, item.texto) : h('div', { class: 'vazio-item' }, 'vazio'),
          ),
          item ? h('button', { type: 'button', class: 'link-botao', onclick: () => irPara(item.id), 'aria-label': `Editar âncora de ${item.texto}` }, 'Editar') : h('span'),
        );
      })),
      semLugar.length ? h('div', {},
        h('h3', { style: 'margin-top:1rem' }, 'Ainda sem lugar'),
        h('ul', { class: 'revisar' }, semLugar.map((item) => h('li', {},
          h('button', { type: 'button', class: 'link-botao', onclick: () => irPara(item.id) }, item.texto)))),
      ) : null,
      h('div', { class: 'acoes' },
        vinculos.length ? h('a', { class: 'botao', href: `#/percurso/${encodeURIComponent(palacioId)}/${encodeURIComponent(baralhoId)}` }, 'Percorrer agora') : null,
        vinculos.length ? h('a', { class: 'botao secundario', href: `#/percurso/${encodeURIComponent(palacioId)}/${encodeURIComponent(baralhoId)}/filme` }, '▶ Assistir filme') : null,
        h('a', { class: 'botao secundario', href: '#/ancorar' }, 'Ancorar outro baralho'),
      ),
    );
  }

  desenhar();
}
