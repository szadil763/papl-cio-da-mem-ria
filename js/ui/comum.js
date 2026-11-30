/**
 * ui/comum.js — peças de interface compartilhadas pelas telas.
 * Sem framework: `h()` cria elementos DOM, o resto são componentes pequenos.
 */

/**
 * Cria um elemento. Props especiais: class, text, value, on<evento>.
 * Valores true viram atributo vazio; false/null/undefined são ignorados.
 */
export function h(tag, props = {}, ...filhos) {
  const el = document.createElement(tag);
  let valor;
  for (const [chave, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (chave === 'class') el.className = v;
    else if (chave === 'text') el.textContent = v;
    else if (chave === 'value') valor = v;
    else if (chave.startsWith('on') && typeof v === 'function') el.addEventListener(chave.slice(2), v);
    else if (v === true) el.setAttribute(chave, '');
    else el.setAttribute(chave, String(v));
  }
  for (const filho of filhos.flat(Infinity)) {
    if (filho === null || filho === undefined || filho === false) continue;
    el.append(filho instanceof Node ? filho : String(filho));
  }
  // value depois dos filhos, para <select> já ter as <option>.
  if (valor !== undefined) el.value = valor;
  return el;
}

export const porOrdem = (a, b) => a.ordem - b.ordem;

export const plural = (n, singular, pluralForma) => `${n} ${n === 1 ? singular : pluralForma}`;

/** Título da tela: muda o <title> e devolve o <h1> focável. */
export function titulo(texto) {
  document.title = `${texto} · Palácio da Memória`;
  return h('h1', { tabindex: '-1', text: texto });
}

/** Mensagem para leitores de tela (região aria-live). */
export function anunciar(mensagem) {
  const regiao = document.getElementById('anuncio');
  if (!regiao) return;
  regiao.textContent = '';
  setTimeout(() => { regiao.textContent = mensagem; }, 50);
}

export function formatarData(texto) {
  if (!texto) return '';
  const [a, m, d] = texto.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

/** Diálogo de confirmação acessível (usa <dialog> nativo). Resolve true/false. */
export function confirmar(mensagem, { tituloDialogo = 'Confirmar', ok = 'Confirmar', perigo = false } = {}) {
  const dialogo = document.getElementById('dialogo');
  dialogo.replaceChildren(
    h('form', { method: 'dialog' },
      h('h2', { id: 'dialogo-titulo', text: tituloDialogo }),
      h('p', { id: 'dialogo-texto', text: mensagem }),
      h('div', { class: 'acoes fim' },
        h('button', { class: 'botao secundario', value: 'cancelar', type: 'submit' }, 'Cancelar'),
        h('button', { class: perigo ? 'botao perigo' : 'botao', value: 'ok', type: 'submit' }, ok),
      ),
    ),
  );
  dialogo.setAttribute('aria-describedby', 'dialogo-texto');
  dialogo.returnValue = '';
  return new Promise((resolver) => {
    dialogo.addEventListener('close', () => resolver(dialogo.returnValue === 'ok'), { once: true });
    dialogo.showModal();
  });
}

/** Campo de texto com rótulo, ajuda e mensagem de erro ligados por aria. */
export function campoTexto({ id, rotulo, valor = '', ajuda, obrigatorio = false, placeholder, multilinha = false, maxlength }) {
  const idAjuda = ajuda ? `${id}-ajuda` : null;
  const idErro = `${id}-erro`;
  const entrada = h(multilinha ? 'textarea' : 'input', {
    id, name: id,
    type: multilinha ? null : 'text',
    value: valor,
    placeholder,
    maxlength,
    required: obrigatorio,
    'aria-describedby': [idAjuda, idErro].filter(Boolean).join(' '),
    autocomplete: 'off',
  });
  const erro = h('p', { class: 'erro', id: idErro });
  const el = h('div', { class: 'campo' },
    h('label', { for: id }, rotulo),
    ajuda ? h('p', { class: 'ajuda', id: idAjuda, text: ajuda }) : null,
    entrada,
    erro,
  );
  return {
    el, entrada,
    get valor() { return entrada.value.trim(); },
    erro(mensagem) {
      erro.textContent = mensagem || '';
      if (mensagem) entrada.setAttribute('aria-invalid', 'true');
      else entrada.removeAttribute('aria-invalid');
    },
  };
}

/**
 * Lista ordenada e reordenável.
 * Reordena de três jeitos: arrastando a alça (toque ou mouse), pelos botões ↑ ↓
 * e pelo teclado (setas na alça, ou Alt+↑/↓ em qualquer campo da linha).
 *
 * campos: [{ chave, rotulo, placeholder?, secundario? }] — o primeiro é o principal.
 * aoRemover(registro) → Promise<boolean>: pode vetar a remoção.
 */
export function listaOrdenavel({ itens, campos, nomeItem, aoRemover = async () => true, rotuloLista }) {
  const lista = h('ol', { class: 'ordenavel', 'aria-label': rotuloLista });
  const principal = campos[0].chave;

  const nomeDe = (li) => li.querySelector('input')?.value.trim() || `${nomeItem} sem nome`;

  function renumerar() {
    [...lista.children].forEach((li, i) => {
      const nome = nomeDe(li);
      li.querySelector('.num').textContent = i + 1;
      li.querySelector('.alca').setAttribute('aria-label', `Mover ${nome}, posição ${i + 1} de ${lista.children.length}. Use as setas para cima e para baixo.`);
      li.querySelector('.subir').disabled = i === 0;
      li.querySelector('.descer').disabled = i === lista.children.length - 1;
    });
  }

  function anunciarPosicao(li) {
    const pos = [...lista.children].indexOf(li) + 1;
    anunciar(`${nomeDe(li)} agora na posição ${pos} de ${lista.children.length}.`);
  }

  function mover(li, direcao) {
    if (direcao < 0 && li.previousElementSibling) {
      // Move o vizinho em vez da própria linha, para não perder o foco.
      lista.insertBefore(li.previousElementSibling, li.nextElementSibling);
    } else if (direcao > 0 && li.nextElementSibling) {
      lista.insertBefore(li.nextElementSibling, li);
    } else {
      return;
    }
    renumerar();
    anunciarPosicao(li);
  }

  function ativarArraste(li, alca) {
    alca.addEventListener('pointerdown', (evento) => {
      if (evento.button !== 0) return;
      evento.preventDefault();
      alca.setPointerCapture(evento.pointerId);
      li.classList.add('arrastando');
      const posicaoInicial = [...lista.children].indexOf(li);

      // Move os VIZINHOS em volta da linha arrastada: tirar a própria linha
      // do DOM faria o navegador soltar a captura do ponteiro no meio do gesto.
      const aoMover = (ev) => {
        const y = ev.clientY;
        let alvo = 0;
        for (const irmao of lista.children) {
          if (irmao === li) continue;
          const caixa = irmao.getBoundingClientRect();
          if (y > caixa.top + caixa.height / 2) alvo += 1;
        }
        let atual = [...lista.children].indexOf(li);
        while (atual > alvo) { lista.insertBefore(li.previousElementSibling, li.nextElementSibling); atual -= 1; }
        while (atual < alvo) { lista.insertBefore(li.nextElementSibling, li); atual += 1; }
      };
      const aoSoltar = () => {
        li.classList.remove('arrastando');
        alca.removeEventListener('pointermove', aoMover);
        alca.removeEventListener('pointerup', aoSoltar);
        alca.removeEventListener('pointercancel', aoSoltar);
        renumerar();
        if ([...lista.children].indexOf(li) !== posicaoInicial) anunciarPosicao(li);
        alca.focus({ preventScroll: true });
      };
      alca.addEventListener('pointermove', aoMover);
      alca.addEventListener('pointerup', aoSoltar);
      alca.addEventListener('pointercancel', aoSoltar);
    });
  }

  function linha(registro) {
    const li = h('li', { 'data-id': registro.id });
    const alca = h('button', { type: 'button', class: 'alca', title: 'Arraste para reordenar' }, '⠿');
    alca.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') { e.preventDefault(); mover(li, -1); }
      if (e.key === 'ArrowDown') { e.preventDefault(); mover(li, 1); }
    });
    ativarArraste(li, alca);

    const entradas = campos.map((campo, i) =>
      h('input', {
        type: 'text',
        name: `${campo.chave}-${registro.id}`,
        class: campo.secundario ? 'secundario' : null,
        value: registro[campo.chave] ?? '',
        placeholder: campo.placeholder,
        'aria-label': campo.rotulo,
        'data-campo': campo.chave,
        autocomplete: 'off',
        onkeydown: (e) => {
          if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); mover(li, -1); }
          if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); mover(li, 1); }
        },
        oninput: i === 0 ? () => renumerar() : null,
      }),
    );

    const remover = h('button', {
      type: 'button', class: 'botao-icone remover', 'aria-label': `Remover ${nomeItem}`, title: 'Remover',
      onclick: async () => {
        const dados = valorDe(li);
        if (!(await aoRemover(dados))) return;
        const vizinho = li.nextElementSibling ?? li.previousElementSibling;
        li.remove();
        renumerar();
        anunciar(`${dados[principal] || nomeItem} removido.`);
        (vizinho?.querySelector('.remover') ?? lista.parentElement?.querySelector('[data-adicionar]'))?.focus();
      },
    }, '✕');

    li.append(
      alca,
      h('span', { class: 'num', 'aria-hidden': 'true' }),
      h('div', { class: 'campos' }, entradas),
      h('div', { class: 'acoes-linha' },
        h('button', { type: 'button', class: 'botao-icone subir', 'aria-label': `Subir ${nomeItem}`, title: 'Subir', onclick: () => mover(li, -1) }, '↑'),
        h('button', { type: 'button', class: 'botao-icone descer', 'aria-label': `Descer ${nomeItem}`, title: 'Descer', onclick: () => mover(li, 1) }, '↓'),
        remover,
      ),
    );
    return li;
  }

  function valorDe(li) {
    const registro = { id: li.dataset.id };
    li.querySelectorAll('input[data-campo]').forEach((entrada) => {
      registro[entrada.dataset.campo] = entrada.value.trim();
    });
    return registro;
  }

  itens.forEach((registro) => lista.append(linha(registro)));
  renumerar();

  return {
    el: lista,
    adicionar(registro) {
      const li = linha(registro);
      lista.append(li);
      renumerar();
      return li;
    },
    /** Registros na ordem da tela, já com `ordem` 1..n. */
    valores() {
      return [...lista.children].map((li, i) => ({ ...valorDe(li), ordem: i + 1 }));
    },
    get tamanho() { return lista.children.length; },
  };
}

/** Estado vazio com chamada para ação. */
export function vazio(texto, ...acoes) {
  return h('div', { class: 'vazio' }, h('p', { text: texto }), acoes.length ? h('div', { class: 'acoes' }, acoes) : null);
}

export function naoEncontrado(raiz, oque, voltarPara) {
  raiz.append(
    titulo(`${oque} não encontrado`),
    vazio('Talvez tenha sido removido.', h('a', { class: 'botao', href: voltarPara }, 'Voltar')),
  );
}
