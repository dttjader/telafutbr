import type { Partida } from './types';
import { partidaContabilizada } from './utils';

// Situação disciplinar de um jogador ANTES de uma determinada partida.
// Usa as mesmas regras da página Dados/Cartões e da Home (pendurados/suspensos):
//  - só partidas contabilizadas (encerrada/ao vivo) anteriores à partida em questão
//  - amarelo recebido na mesma partida de um vermelho não avança o ciclo de 3
//  - pendurado: total de amarelos ≡ 2 (mod 3)
//  - suspenso: vermelho na última partida do time, ou o amarelo que completou
//    um múltiplo de 3 foi recebido na última partida do time
export interface SituacaoDisciplinar {
  amarelos: number;
  luz1: boolean;            // 1, 4, 7... amarelos (também acesa quando pendurado)
  luz2: boolean;            // 2, 5, 8, 11... amarelos (pendurado)
  suspenso: boolean;        // luz 3 (vermelha)
  motivoSuspensao?: string;
}

const antes = (a: Partida, b: Partida) =>
  a.data.localeCompare(b.data) || a.rodada - b.rodada;

export function situacaoDisciplinar(
  jogadorId: string,
  timeId: string,
  partidaAtual: Pick<Partida, 'id' | 'data' | 'rodada'>,
  partidas: Partida[],
): SituacaoDisciplinar {
  const ref = partidaAtual as Partida;
  const anteriores = partidas.filter(
    p => p.id !== partidaAtual.id && partidaContabilizada(p) && antes(p, ref) < 0,
  );

  // Última partida do time antes da atual
  const jogosDoTime = anteriores
    .filter(p => p.time_casa_id === timeId || p.time_visitante_id === timeId)
    .sort(antes);
  const ultima = jogosDoTime[jogosDoTime.length - 1];

  const amarelos: Partida[] = [];
  const vermelhos = new Set<string>();
  for (const p of anteriores) {
    for (const c of p.cartoes ?? []) {
      if (c.jogador_id !== jogadorId) continue;
      if (c.tipo === 'amarelo') amarelos.push(p);
      else if (c.tipo === 'vermelho') vermelhos.add(p.id);
    }
  }
  const validos = amarelos.filter(p => !vermelhos.has(p.id)).sort(antes);
  const total = validos.length;

  const res: SituacaoDisciplinar = {
    amarelos: total,
    luz1: total % 3 === 1 || total % 3 === 2, // pendurado também acende a luz 1
    luz2: total % 3 === 2,
    suspenso: false,
  };

  if (ultima) {
    if (vermelhos.has(ultima.id)) {
      res.suspenso = true;
      res.motivoSuspensao = `Cartão vermelho na rodada ${ultima.rodada}`;
    } else if (total > 0 && total % 3 === 0 && validos[validos.length - 1].id === ultima.id) {
      res.suspenso = true;
      res.motivoSuspensao = `${total}º cartão amarelo na rodada ${ultima.rodada}`;
    }
  }
  return res;
}

// Quantas vezes o jogador foi titular / reserva (relacionado no banco) nas
// partidas contabilizadas anteriores à partida em questão.
export function contagemEscalacao(
  jogadorId: string,
  partidaAtual: Pick<Partida, 'id' | 'data' | 'rodada'>,
  partidas: Partida[],
): { titular: number; reserva: number } {
  const ref = partidaAtual as Partida;
  let titular = 0, reserva = 0;
  for (const p of partidas) {
    if (p.id === partidaAtual.id || !partidaContabilizada(p) || antes(p, ref) >= 0) continue;
    for (const e of [...(p.escalacao_casa ?? []), ...(p.escalacao_visitante ?? [])]) {
      if (e.jogador_id !== jogadorId) continue;
      if (e.titular) titular++; else reserva++;
    }
  }
  return { titular, reserva };
}
