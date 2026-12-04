// Estatísticas por jogador na temporada/divisão selecionada (minutos, jogos,
// titularidades, gols, cartões, Opta...). Usada por Dados/Times e Dados.
import type { Partida, Jogador } from './types';
import { OPTA_VAZIO, OptaMelhorTime } from './melhorTime';
import { somaStatsOptaPorJogador } from './data';
import { partidaContabilizada } from './utils';

export interface JogadorStats {
  jogador_id: string;
  gols: number;
  gols_contra: number;
  gols_sofridos: number;
  assistencias: number;
  cartoes_amarelos: number;
  cartoes_vermelhos: number;
  minutos: number;
  partidas: number;
  titularidades: number;
  opta: OptaMelhorTime;
  ultimoJogoRodada: number | null;
}

export function minutosDaPartida(p: Pick<Partida, 'acrescimo_primeiro' | 'acrescimo_segundo'>): number {
  return 45 + (p.acrescimo_primeiro ?? 0) + 45 + (p.acrescimo_segundo ?? 0);
}

// Soma dos minutos de todas as partidas de cada time (casa + fora)
export function minutosPorTime(partidas: Partida[]): Record<string, number> {
  const mapa: Record<string, number> = {};
  for (const p of partidas) {
    if (!partidaContabilizada(p)) continue;
    const m = minutosDaPartida(p);
    mapa[p.time_casa_id] = (mapa[p.time_casa_id] ?? 0) + m;
    mapa[p.time_visitante_id] = (mapa[p.time_visitante_id] ?? 0) + m;
  }
  return mapa;
}

export function calcularStatsJogadores(partidas: Partida[], jogadores: Jogador[]): Record<string, JogadorStats> {
  const encerradas = partidas
    .filter(p => partidaContabilizada(p))
    .sort((a, b) => a.rodada - b.rodada || a.data.localeCompare(b.data));

  const optaPorJogador = somaStatsOptaPorJogador(partidas);
  const jogadorStatsMap: Record<string, JogadorStats> = {};
  jogadores.forEach(j => {
    jogadorStatsMap[j.id] = {
      jogador_id: j.id, gols: 0, gols_contra: 0, gols_sofridos: 0,
      assistencias: 0, cartoes_amarelos: 0, cartoes_vermelhos: 0,
      minutos: 0, partidas: 0, titularidades: 0, opta: optaPorJogador[j.id] ?? OPTA_VAZIO, ultimoJogoRodada: null,
    };
  });

  for (const p of encerradas) {
    const totalPartida = minutosDaPartida(p);

    const todosEsc = [
      ...p.escalacao_casa.map(e => ({ ...e, timeId: p.time_casa_id })),
      ...p.escalacao_visitante.map(e => ({ ...e, timeId: p.time_visitante_id })),
    ];

    for (const esc of todosEsc) {
      const s = jogadorStatsMap[esc.jogador_id];
      if (!s) continue;
      const vermelho = p.cartoes.find(c => c.jogador_id === esc.jogador_id && c.tipo === 'vermelho');
      const minVerm = vermelho?.minuto ?? Infinity;
      let mins: number;
      if (esc.titular) {
        const sub = p.substituicoes.find(sub => sub.sai_id === esc.jogador_id);
        mins = Math.min(sub?.minuto ?? totalPartida, minVerm, totalPartida);
      } else {
        const entrada = p.substituicoes.find(sub => sub.entra_id === esc.jogador_id);
        if (!entrada) continue;
        const saida = p.substituicoes.find(sub => sub.sai_id === esc.jogador_id);
        mins = Math.min(saida?.minuto ?? totalPartida, minVerm, totalPartida) - entrada.minuto;
        if (mins <= 0) continue;
      }
      s.partidas++;
      if (esc.titular) s.titularidades++;
      s.minutos += mins;
      // Última rodada em que o jogador de fato esteve em campo
      if (s.ultimoJogoRodada === null || p.rodada > s.ultimoJogoRodada) {
        s.ultimoJogoRodada = p.rodada;
      }
    }

    for (const g of p.gols) {
      if (g.tipo === 'contra') {
        if (jogadorStatsMap[g.jogador_id]) jogadorStatsMap[g.jogador_id].gols_contra++;
        if (g.goleiro_id && jogadorStatsMap[g.goleiro_id]) jogadorStatsMap[g.goleiro_id].gols_sofridos++;
      } else {
        if (jogadorStatsMap[g.jogador_id]) jogadorStatsMap[g.jogador_id].gols++;
        if (g.assistencia_id && jogadorStatsMap[g.assistencia_id]) jogadorStatsMap[g.assistencia_id].assistencias++;
        if (g.goleiro_id && jogadorStatsMap[g.goleiro_id]) jogadorStatsMap[g.goleiro_id].gols_sofridos++;
      }
    }

    for (const c of p.cartoes) {
      if (!jogadorStatsMap[c.jogador_id]) continue;
      if (c.tipo === 'amarelo') jogadorStatsMap[c.jogador_id].cartoes_amarelos++;
      else if (c.tipo === 'vermelho') jogadorStatsMap[c.jogador_id].cartoes_vermelhos++;
    }
  }
  return jogadorStatsMap;
}
