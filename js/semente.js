/**
 * semente.js — decide o que da semente (data/seed.json) entra neste aparelho.
 *
 * A semente tem versão. Numa instalação nova entra tudo. Num aparelho que já
 * usa o app, entra só o que é novo, sem duplicar e sem tocar no que o usuário
 * criou ou editou:
 *   - registro com o mesmo id já existe            → ignora;
 *   - palácio/baralho/mapa com o mesmo NOME existe → não cria outro, e passa a
 *     usar o existente como destino dos vínculos (lugares casados pela ordem,
 *     itens casados pela ordem quando o texto é o mesmo);
 *   - vínculo só entra se lugar e item foram casados e se o item e o lugar
 *     ainda estão livres naquele par palácio + baralho.
 *
 * Módulo puro (sem DOM nem storage), para poder ser testado no Node.
 *   mesclar(atual, semente, { hoje, agora }) -> { palacios, baralhos, vinculos, mapas }
 */

const normalizar = (texto = '') =>
  texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

function casarPorNome(existentes, registro) {
  const porId = existentes.find((e) => e.id === registro.id);
  if (porId) return { destino: porId, novo: false };
  const porNome = existentes.find((e) => normalizar(e.nome) === normalizar(registro.nome));
  if (porNome) return { destino: porNome, novo: false };
  return { destino: registro, novo: true };
}

export function mesclar(atual, semente, { hoje, agora }) {
  const novos = { palacios: [], baralhos: [], vinculos: [], mapas: [] };
  const mapaLocus = new Map();   // id na semente → { palacioId, locusId }
  const mapaItem = new Map();    // id na semente → { baralhoId, itemId }
  const mapaBaralho = new Map(); // id na semente → id do baralho no aparelho

  for (const p of semente.palacios ?? []) {
    const { destino, novo } = casarPorNome(atual.palacios, p);
    if (novo) novos.palacios.push({ ...p, criadoEm: p.criadoEm ?? agora });
    for (const l of p.loci) {
      const alvo = novo ? l : destino.loci.find((x) => x.ordem === l.ordem);
      if (alvo) mapaLocus.set(l.id, { palacioId: destino.id, locusId: alvo.id });
    }
  }

  for (const b of semente.baralhos ?? []) {
    const { destino, novo } = casarPorNome(atual.baralhos, b);
    if (novo) novos.baralhos.push({ ...b, criadoEm: b.criadoEm ?? agora });
    mapaBaralho.set(b.id, destino.id);
    for (const i of b.itens) {
      const alvo = novo
        ? i
        : destino.itens.find((x) => x.ordem === i.ordem && normalizar(x.texto) === normalizar(i.texto));
      if (alvo) mapaItem.set(i.id, { baralhoId: destino.id, itemId: alvo.id });
    }
  }

  const vinculos = [...atual.vinculos];
  const ocupado = (palacioId, baralhoId, campo, valor) =>
    vinculos.some((v) => v.palacioId === palacioId && v.baralhoId === baralhoId && v[campo] === valor);

  for (const v of semente.vinculos ?? []) {
    if (vinculos.some((x) => x.id === v.id)) continue;
    const locus = mapaLocus.get(v.locusId);
    const item = mapaItem.get(v.itemId);
    if (!locus || !item) continue;
    const { palacioId, locusId } = locus;
    const { baralhoId, itemId } = item;
    if (ocupado(palacioId, baralhoId, 'itemId', itemId) || ocupado(palacioId, baralhoId, 'locusId', locusId)) continue;
    const novo = {
      ...v, palacioId, baralhoId, locusId, itemId,
      srs: { ...v.srs, proximaRevisao: v.srs?.proximaRevisao ?? hoje },
    };
    vinculos.push(novo);
    novos.vinculos.push(novo);
  }

  for (const m of semente.mapas ?? []) {
    const { novo } = casarPorNome(atual.mapas ?? [], m);
    if (novo) novos.mapas.push({ ...m, criadoEm: m.criadoEm ?? agora, raiz: religar(m.raiz) });
  }

  return novos;

  /** Nós do mapa passam a apontar para os baralhos/itens que existem neste aparelho. */
  function religar(no) {
    const copia = { ...no, filhos: (no.filhos ?? []).map(religar) };
    if (copia.baralhoId) {
      if (mapaBaralho.has(copia.baralhoId)) copia.baralhoId = mapaBaralho.get(copia.baralhoId);
      else delete copia.baralhoId;
    }
    if (copia.itemId) {
      const alvo = mapaItem.get(copia.itemId);
      if (alvo) copia.itemId = alvo.itemId;
      else delete copia.itemId;
    }
    return copia;
  }
}
