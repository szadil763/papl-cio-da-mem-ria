/**
 * app.js — inicialização e roteamento por hash.
 *
 * Rotas:
 *   #/mapas                  lista       #/mapas/:id                        mapa mental
 *   #/palacios               lista       #/palacios/novo | #/palacios/:id   editor
 *   #/baralhos               lista       #/baralhos/novo | #/baralhos/:id   editor
 *   #/ancorar                escolha     #/ancorar/:palacioId/:baralhoId    passo a passo
 *   #/percurso               escolha     #/percurso/:palacioId/:baralhoId   revisão
 *
 * Cada tela exporta `render(raiz, parametros)`. Se devolver uma função,
 * ela é chamada ao sair da tela (para remover ouvintes globais).
 */

import * as db from './storage.js';
import * as srs from './srs.js';
import { mesclar } from './semente.js';
import { h } from './ui/comum.js';
import * as mapas from './ui/mapas.js';
import * as simulado from './ui/simulado.js';
import * as palacios from './ui/palacios.js';
import * as baralhos from './ui/baralhos.js';
import * as ancorar from './ui/ancorar.js';
import * as percurso from './ui/percurso.js';

const TELAS = { mapas, palacios, baralhos, ancorar, percurso, simulado };
const ROTA_INICIAL = '#/percurso';

let limparTelaAtual = null;
let navegacaoAtual = 0;
let primeiraNavegacao = true;

function partesDaRota() {
  return location.hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((parte) => decodeURIComponent(parte));
}

async function navegar() {
  const [secao, ...parametros] = partesDaRota();
  if (!TELAS[secao]) {
    location.replace(ROTA_INICIAL);
    return;
  }

  const esta = ++navegacaoAtual;
  limparTelaAtual?.();
  limparTelaAtual = null;

  document.querySelectorAll('.navegacao a').forEach((link) => {
    if (link.dataset.secao === secao) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  // Desenha numa área nova e só troca no fim: evita piscar e corridas entre telas.
  const area = h('div');
  let limpar = null;
  try {
    const retorno = await TELAS[secao].render(area, parametros);
    if (typeof retorno === 'function') limpar = retorno;
  } catch (erro) {
    console.error(erro);
    area.replaceChildren(
      h('h1', { tabindex: '-1' }, 'Algo deu errado'),
      h('p', {}, 'Não foi possível abrir esta tela. Tente voltar e abrir de novo.'),
      h('a', { class: 'botao', href: ROTA_INICIAL }, 'Ir para o percurso'),
    );
  }
  if (esta !== navegacaoAtual) {
    limpar?.();
    return;
  }

  limparTelaAtual = limpar;
  const conteudo = document.getElementById('conteudo');
  conteudo.replaceChildren(...area.childNodes);
  window.scrollTo(0, 0);

  // Leva o foco ao título da tela nova (leitores de tela anunciam a mudança).
  if (!primeiraNavegacao) conteudo.querySelector('h1')?.focus();
  primeiraNavegacao = false;
}

// ---------- Tema ----------

const TEMAS = ['auto', 'claro', 'escuro'];
const NOMES_TEMA = { auto: 'automático', claro: 'claro', escuro: 'escuro' };

function lerTema() {
  try { return localStorage.getItem('pm:tema') || 'auto'; } catch { return 'auto'; }
}

function aplicarTema(tema) {
  if (tema === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = tema;
  const botao = document.getElementById('tema');
  botao?.setAttribute('aria-label', `Tema: ${NOMES_TEMA[tema]}. Tocar para mudar.`);
  botao?.setAttribute('title', `Tema ${NOMES_TEMA[tema]}`);
}

function configurarTema() {
  aplicarTema(lerTema());
  document.getElementById('tema')?.addEventListener('click', () => {
    const proximo = TEMAS[(TEMAS.indexOf(lerTema()) + 1) % TEMAS.length];
    try { localStorage.setItem('pm:tema', proximo); } catch { /* sem armazenamento: vale só nesta sessão */ }
    aplicarTema(proximo);
  });
}

// ---------- Dados semente ----------

/**
 * Aplica a semente se ela for mais nova que a deste aparelho. Instalação nova
 * recebe tudo; quem já usa recebe só o que é novo (ver js/semente.js).
 */
async function semearSeNecessario() {
  const resposta = await fetch('data/seed.json');
  if (!resposta.ok) throw new Error(`Falha ao carregar seed.json (${resposta.status})`);
  const semente = await resposta.json();
  const versao = Number(semente.versao) || 1;
  if ((await db.versaoSemente()) >= versao) return;

  const colecoes = ['palacios', 'baralhos', 'vinculos', 'mapas'];
  const listas = await Promise.all(colecoes.map((c) => db.listar(c)));
  const atual = Object.fromEntries(colecoes.map((c, i) => [c, listas[i]]));
  const novos = mesclar(atual, semente, {
    hoje: srs.hoje(), agora: new Date().toISOString(),
  });
  await db.semear(novos, versao);
}

// ---------- PWA ----------

function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').catch((erro) => {
    console.error('Service worker não registrado:', erro);
  });
}

// ---------- Início ----------

async function iniciar() {
  configurarTema();
  const conteudo = document.getElementById('conteudo');

  if (!(await db.disponivel())) {
    conteudo.replaceChildren(
      h('h1', {}, 'Armazenamento indisponível'),
      h('p', {}, 'Este navegador não permite guardar dados (talvez esteja em modo anônimo). Abra o app numa janela normal para usar seus palácios.'),
    );
    return;
  }

  try {
    await semearSeNecessario();
  } catch (erro) {
    console.error(erro);
  }

  window.addEventListener('hashchange', navegar);
  if (!location.hash) history.replaceState(null, '', ROTA_INICIAL);
  await navegar();
  registrarServiceWorker();
}

iniciar();
