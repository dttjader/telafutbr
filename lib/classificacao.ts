// Ordenação da classificação geral conforme o Regulamento Específico da
// Competição (art. 15) do Brasileirão. Em caso de empate em pontos:
//   1. maior número de vitórias
//   2. maior saldo de gols
//   3. maior número de gols pró
//   4. confronto direto — só vale quando EXATAMENTE 2 clubes seguem empatados
//      (com 3 ou mais clubes, o critério é ignorado); conta os pontos nos
//      jogos entre eles
//   5. menor número de cartões vermelhos
//   6. menor número de cartões amarelos
//   7. sorteio — aqui, como não há sorteio, desempata pelo código do time
//      (resultado estável, mas não oficial: sinaliza empate absoluto)
// Cartões: só os de jogadores (amarelo/vermelho) de partidas contabilizadas.
import type { Partida } from './types';

export interface LinhaClassificacao {
  time_id: string;
  pontos: number;
  vitorias: number;
  gols_pro: number;
  gols_contra: number;
}

export function ordenarClassificacao<T extends LinhaClassificacao>(linhas: T[], partidas: Partida[]): T[] {
  const cartoes: Record<string, { v: number; a: number }> = {};
  for (const p of partidas) {
    for (const c of p.cartoes ?? []) {
      const m = (cartoes[c.time_id] ??= { v: 0, a: 0 });
      if (c.tipo === 'vermelho') m.v++;
      else if (c.tipo === 'amarelo') m.a++;
    }
  }
  const saldo = (t: T) => t.gols_pro - t.gols_contra;

  const base = [...linhas].sort((a, b) =>
    b.pontos - a.pontos || b.vitorias - a.vitorias || saldo(b) - saldo(a) || b.gols_pro - a.gols_pro);

  const iguais = (a: T, b: T) =>
    a.pontos === b.pontos && a.vitorias === b.vitorias && saldo(a) === saldo(b) && a.gols_pro === b.gols_pro;

  const porCartoes = (grupo: T[]) => [...grupo].sort((a, b) => {
    const ca = cartoes[a.time_id] ?? { v: 0, a: 0 };
    const cb = cartoes[b.time_id] ?? { v: 0, a: 0 };
    return ca.v - cb.v || ca.a - cb.a || a.time_id.localeCompare(b.time_id);
  });

  const resultado: T[] = [];
  let i = 0;
  while (i < base.length) {
    let j = i + 1;
    while (j < base.length && iguais(base[i], base[j])) j++;
    const grupo = base.slice(i, j);

    if (grupo.length === 2) {
      const [x, y] = grupo;
      let px = 0, py = 0;
      for (const p of partidas) {
        const envolve = (p.time_casa_id === x.time_id && p.time_visitante_id === y.time_id) ||
                        (p.time_casa_id === y.time_id && p.time_visitante_id === x.time_id);
        if (!envolve) continue;
        const golsX = p.time_casa_id === x.time_id ? p.placar_casa : p.placar_visitante;
        const golsY = p.time_casa_id === x.time_id ? p.placar_visitante : p.placar_casa;
        if (golsX > golsY) px += 3; else if (golsX < golsY) py += 3; else { px++; py++; }
      }
      resultado.push(...(px !== py ? (px > py ? [x, y] : [y, x]) : porCartoes(grupo)));
    } else if (grupo.length > 2) {
      resultado.push(...porCartoes(grupo));
    } else {
      resultado.push(...grupo);
    }
    i = j;
  }
  return resultado;
}
