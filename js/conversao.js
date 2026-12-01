/**
 * conversao.js — leva um ramo do mapa mental para um palácio.
 *
 * Regra (o palácio continua sendo um espaço REAL do usuário: os lugares nunca
 * vêm dos tópicos):
 *   1. Cada GRUPO de tópicos do mapa vira um baralho, na ordem do mapa. Um grupo
 *      é um nó cujos filhos diretos são folhas; o nome do nó é o nome do baralho.
 *      Nó que já aponta para um baralho existente (baralhoId) reaproveita esse
 *      baralho, em vez de criar outro.
 *   2. Cada baralho é ancorado no palácio escolhido, na ordem: o 1º item no 1º
 *      lugar livre, e assim por diante. Item já ancorado ali é pulado; item sem
 *      lugar livre fica sem lugar (termina-se em Ancorar).
 *   3. Cada item pode ganhar uma cena sugerida (a primeira de `sugerir`), que o
 *      usuário revisa depois. O vínculo nasce vencido, como qualquer um novo.
 *   4. Os nós do mapa passam a apontar para os baralhos e itens criados, então
 *      repetir a conversão não duplica nada.
 *
 * gruposDoRamo, planejarConversao e completarLugares são puras (rodam no Node);
 * aplicarConversao grava no armazenamento e só funciona no navegador.
 */

import * as db from './storage.js';
import * as srs from './srs.js';
import { sugerir } from './mnemonic.js';

/** Grupos de tópicos abaixo de `no`: [{ id, no, nome, area, itens: [{ id, texto, no }] }]. */
export function gruposDoRamo(no, area = '') {
  const grupos = [];
  (function andar(n, areaDe) {
    const filhos = n.filhos ?? [];
    const folhas = filhos.filter((f) => !f.filhos?.length);
    if (folhas.length) {
      grupos.push({ id: n.id, no: n, nome: n.texto, area: areaDe, itens: folhas.map((f) => ({ id: f.id, texto: f.texto, no: f })) });
    }
    for (const sub of filhos.filter((f) => f.filhos?.length)) andar(sub, n.texto);
  })(no, area);
  return grupos;
}

const porOrdem = (a, b) => a.ordem - b.ordem;

/**
 * O que a conversão fará, grupo a grupo.
 *   baralhos   Map id → baralho existente
 *   vinculos   todos os vínculos atuais
 *   palacio    { id, loci: [{ id, ordem, nome }] } (já com os lugares finais)
 * Devolve [{ grupo, baralho (existente ou null), itens, pares, semLugar, jaAncorados, novo }].
 */
export function planejarConversao({ grupos, baralhos, vinculos, palacio }) {
  const loci = [...palacio.loci].sort(porOrdem);
  return grupos.map((grupo) => {
    const baralho = grupo.no.baralhoId ? baralhos.get(grupo.no.baralhoId) ?? null : null;
    const itens = baralho
      ? [...baralho.itens].sort(porOrdem)
      : grupo.itens.map((it, i) => ({ ordem: i + 1, texto: it.texto }));
    const doPar = baralho ? vinculos.filter((v) => v.palacioId === palacio.id && v.baralhoId === baralho.id) : [];
    const lugaresUsados = new Set(doPar.map((v) => v.locusId));
    const itensFeitos = new Set(doPar.map((v) => v.itemId));
    const pares = [];
    const semLugar = [];
    let jaAncorados = 0;
    for (const item of itens) {
      if (baralho && itensFeitos.has(item.id)) { jaAncorados += 1; continue; }
      const locus = loci.find((l) => !lugaresUsados.has(l.id));
      if (!locus) { semLugar.push(item); continue; }
      lugaresUsados.add(locus.id);
      pares.push({ item, locus });
    }
    return { grupo, baralho, itens, pares, semLugar, jaAncorados, novo: !baralho };
  });
}

/** Acrescenta lugares provisórios ("Lugar 7"...) até ter `necessarios`. Não altera o original. */
export function completarLugares(palacio, necessarios, novoId) {
  const copia = { ...palacio, loci: palacio.loci.map((l) => ({ ...l })) };
  for (let ordem = copia.loci.length + 1; ordem <= necessarios; ordem++) {
    copia.loci.push({ id: novoId(), ordem, nome: `Lugar ${ordem}` });
  }
  return copia;
}

/** Quantos itens tem o maior dos baralhos do plano (= lugares necessários). */
export const maiorBaralho = (planos) => Math.max(0, ...planos.map((p) => p.itens.length));

/**
 * Grava a conversão. `palacioMudou` indica palácio novo ou com lugares acrescentados.
 * `mapa` é alterado (os nós ganham baralhoId/itemId) e salvo se algo foi criado.
 */
export async function aplicarConversao({ mapa, planos, palacio, palacioMudou, cenas }) {
  const salvoPalacio = palacioMudou ? await db.salvar('palacios', palacio) : palacio;
  const resultado = { palacio: salvoPalacio, baralhos: [], vinculos: 0, semLugar: 0, jaAncorados: 0, criados: 0 };
  let mapaMudou = false;

  for (const plano of planos) {
    let baralho = plano.baralho;
    if (!baralho) {
      baralho = await db.salvar('baralhos', {
        nome: plano.grupo.nome,
        area: plano.grupo.area ?? '',
        criadoEm: new Date().toISOString(),
        itens: plano.itens.map((it, i) => ({ id: db.novoId(), ordem: i + 1, texto: it.texto })),
      });
      plano.grupo.no.baralhoId = baralho.id;
      plano.grupo.itens.forEach((it, i) => { it.no.itemId = baralho.itens[i].id; });
      mapaMudou = true;
      resultado.criados += 1;
    }
    let ancorados = 0;
    for (const par of plano.pares) {
      const item = baralho.itens.find((i) => i.ordem === par.item.ordem);
      const imagem = cenas ? (await sugerir({ texto: item.texto, palavraChave: item.palavraChave }, par.locus))[0] ?? '' : '';
      await db.salvar('vinculos', {
        palacioId: salvoPalacio.id, baralhoId: baralho.id, locusId: par.locus.id, itemId: item.id, imagem, srs: srs.novo(),
      });
      ancorados += 1;
    }
    resultado.vinculos += ancorados;
    resultado.semLugar += plano.semLugar.length;
    resultado.jaAncorados += plano.jaAncorados;
    resultado.baralhos.push({ id: baralho.id, nome: baralho.nome, ancorados, semLugar: plano.semLugar.length, jaAncorados: plano.jaAncorados, novo: plano.novo });
  }
  if (mapaMudou) await db.salvar('mapas', mapa);
  return resultado;
}
