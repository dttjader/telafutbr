import { getPartidas, getTimes, getEstadios, getJogadores, getTecnicos } from '@/lib/data';
import { DadosClient } from './DadosClient';
import { calcBestTeam } from '@/lib/melhorTimeCalc';
import { calcularStatsJogadores, minutosPorTime } from '@/lib/statsJogadores';
import type { JogadorView, MelhorTimeGeralView } from '@/components/MelhorTimeGeral';
import { partidaContabilizada, tecnicosRegistrados } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function DadosPage() {
  const [partidas, times, estadios, jogadores, tecnicos] = await Promise.all([
    getPartidas(), getTimes(), getEstadios(), getJogadores(), getTecnicos(),
  ]);

  const encerradas = partidas.filter(p => partidaContabilizada(p));
  const totalJogos = encerradas.length;
  const totalGols = encerradas.reduce((s, p) => s + p.placar_casa + p.placar_visitante, 0);
  const totalGolsCasa = encerradas.reduce((s, p) => s + p.placar_casa, 0);
  const totalGolsVis = encerradas.reduce((s, p) => s + p.placar_visitante, 0);

  // ── Placares frequentes ───────────────────────────────────────────────────
  const placarMap: Record<string, { count: number; vitVisitante: number; empates: number }> = {};
  for (const p of encerradas) {
    const casaVenceu = p.placar_casa > p.placar_visitante;
    const visVenceu  = p.placar_visitante > p.placar_casa;
    const empate     = p.placar_casa === p.placar_visitante;

    const [a, b] = casaVenceu
      ? [p.placar_casa, p.placar_visitante]
      : [p.placar_visitante, p.placar_casa];

    const key = `${a}x${b}`;
    if (!placarMap[key]) placarMap[key] = { count: 0, vitVisitante: 0, empates: 0 };
    placarMap[key].count++;
    if (visVenceu)  placarMap[key].vitVisitante++;
    if (empate)     placarMap[key].empates++;
  }

  const placaresFrequentes = Object.entries(placarMap)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 15)
    .map(([placar, data]) => ({
      placar: placar.replace('x', '\u00d7'),
      count: data.count,
      vitVisitante: data.vitVisitante,
      isEmpate: data.empates === data.count,
    }));

  // ── Estádios ──────────────────────────────────────────────────────────────
  const estadioMap: Record<string, { gols: number; jogos: number; nome: string; cidade: string; estado: string }> = {};
  for (const p of encerradas) {
    if (!estadioMap[p.estadio_id]) {
      const e = estadios.find(e => e.id === p.estadio_id);
      estadioMap[p.estadio_id] = { gols: 0, jogos: 0, nome: e?.nome ?? p.estadio_id, cidade: e?.cidade ?? '', estado: e?.estado ?? '' };
    }
    estadioMap[p.estadio_id].gols += p.placar_casa + p.placar_visitante;
    estadioMap[p.estadio_id].jogos++;
  }

  const rankingEstadio = Object.values(estadioMap)
    .filter(e => e.jogos > 0)
    .map(e => ({ ...e, media: e.gols / e.jogos }))
    .sort((a, b) => b.media - a.media);

  // ── Cidades (Novo Levantamento) ───────────────────────────────────────────
  const cidadeMap: Record<string, { gols: number; jogos: number; nome: string; estado: string }> = {};
  for (const p of encerradas) {
    const e = estadios.find(e => e.id === p.estadio_id);
    const cidadeNome = e?.cidade ?? 'Desconhecida';
    const estadoUf = e?.estado ?? '??';
    const key = `${cidadeNome}-${estadoUf}`;

    if (!cidadeMap[key]) {
      cidadeMap[key] = { gols: 0, jogos: 0, nome: cidadeNome, estado: estadoUf };
    }
    cidadeMap[key].gols += p.placar_casa + p.placar_visitante;
    cidadeMap[key].jogos++;
  }

  const rankingCidade = Object.values(cidadeMap)
    .filter(c => c.jogos > 0)
    .map(c => ({ ...c, media: c.gols / c.jogos }))
    .sort((a, b) => b.media - a.media);

  // ── Estados ───────────────────────────────────────────────────────────────
  const estadoMap: Record<string, { gols: number; jogos: number }> = {};
  for (const p of encerradas) {
    const e = estadios.find(e => e.id === p.estadio_id);
    const uf = e?.estado ?? '??';
    if (!estadoMap[uf]) estadoMap[uf] = { gols: 0, jogos: 0 };
    estadoMap[uf].gols += p.placar_casa + p.placar_visitante;
    estadoMap[uf].jogos++;
  }

  const rankingEstado = Object.entries(estadoMap)
    .filter(([, v]) => v.jogos > 0)
    .map(([uf, v]) => ({ uf, ...v, media: v.gols / v.jogos }))
    .sort((a, b) => b.media - a.media);

  // ── Resumo de árbitros ───────────────────────────────────────────────────
  const arbitrosNomes = new Set<string>();
  const arbitrosPrincipais = new Set<string>();
  for (const p of encerradas) {
    const arb = p.arbitragem;
    if (arb?.principal?.trim())   { arbitrosNomes.add(arb.principal.trim()); arbitrosPrincipais.add(arb.principal.trim()); }
    if (arb?.assistente1?.trim()) arbitrosNomes.add(arb.assistente1.trim());
    if (arb?.assistente2?.trim()) arbitrosNomes.add(arb.assistente2.trim());
    if (arb?.quarto?.trim())      arbitrosNomes.add(arb.quarto.trim());
    if (arb?.var?.trim())         arbitrosNomes.add(arb.var.trim());
  }

  // ── Técnicos ──────────────────────────────────────────────────────────────
  const totalRodadas = new Set(encerradas.map(p => p.rodada)).size;
  const tecnicoMap: Record<string, {
    tecnico_id: string; j: number; v: number; e: number; d: number;
    gp: number; gc: number; amarelos: number; vermelhos: number;
  }> = {};

  for (const p of encerradas) {
    const processar = (tecnicoId: string | null, isCasa: boolean) => {
      if (!tecnicoId) return;
      if (!tecnicoMap[tecnicoId]) tecnicoMap[tecnicoId] = { tecnico_id: tecnicoId, j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0, amarelos: 0, vermelhos: 0 };
      const r = tecnicoMap[tecnicoId];
      const gf = isCasa ? p.placar_casa : p.placar_visitante;
      const gc = isCasa ? p.placar_visitante : p.placar_casa;
      r.j++; r.gp += gf; r.gc += gc;
      if (gf > gc) r.v++; else if (gf < gc) r.d++; else r.e++;
    };
    for (const r of tecnicosRegistrados(p, true)) processar(r.tecnico_id, true);
    for (const r of tecnicosRegistrados(p, false)) processar(r.tecnico_id, false);

    for (const c of p.cartoes) {
      if (c.tipo !== 'amarelo_tecnico' && c.tipo !== 'vermelho_tecnico') continue;
      const tecId = (c as any).tecnico_id;
      if (!tecId) continue;
      if (!tecnicoMap[tecId]) tecnicoMap[tecId] = { tecnico_id: tecId, j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0, amarelos: 0, vermelhos: 0 };
      if (c.tipo === 'amarelo_tecnico') tecnicoMap[tecId].amarelos++;
      else tecnicoMap[tecId].vermelhos++;
    }
  }

  const rankingTecnicos = Object.values(tecnicoMap)
    .filter(r => r.j > 0 || r.amarelos > 0 || r.vermelhos > 0)
    .map(r => ({ ...r, pts: r.v * 3 + r.e, aproveitamento: r.j > 0 ? Math.round((r.v * 3 + r.e) / (r.j * 3) * 100) : 0 }))
    .sort((a, b) => b.aproveitamento - a.aproveitamento || b.v - a.v);

  // ── Melhor Time geral (todos os clubes) ───────────────────────────────────
  const statsJogadores = calcularStatsJogadores(partidas, jogadores);
  const candidatos = jogadores.map(j => ({ ...j, stats: statsJogadores[j.id] })).filter(j => j.stats);
  // Mínimo de minutos: 25% dos minutos do time que mais jogou
  const maxMinutosTime = Math.max(0, ...Object.values(minutosPorTime(partidas)));
  const bt = candidatos.some(j => j.stats.partidas > 0) ? calcBestTeam(candidatos, maxMinutosTime) : null;

  const view = (j: (typeof candidatos)[number]): JogadorView => {
    const anteriores: string[] = [];
    for (const tr of j.transferencias) {
      if (tr.time_id === j.time_atual || tr.time_id === 'outros' || anteriores.includes(tr.time_id)) continue;
      anteriores.push(tr.time_id);
    }
    return {
      id: j.id, nome: j.nome, numero: j.numero, posicao: j.posicao, time_atual: j.time_atual,
      anteriores: anteriores.slice(-4),
      partidas: j.stats.partidas, minutos: j.stats.minutos, gols: j.stats.gols,
      gols_sofridos: j.stats.gols_sofridos, amarelos: j.stats.cartoes_amarelos, vermelhos: j.stats.cartoes_vermelhos,
    };
  };
  const melhorTime: MelhorTimeGeralView | null = bt && bt.goleiro ? {
    goleiro: view(bt.goleiro),
    defesa: bt.defesa.map(s => ({ jogador: view(s.jogador), role: s.role })),
    meios: bt.meios.map(s => ({ jogador: view(s.jogador), role: s.role })),
    ataque: bt.ataque.map(s => ({ jogador: view(s.jogador), role: s.role })),
    reservas: bt.reservas.map(r => ({ jogador: r.jogador ? view(r.jogador) : null, role: r.role, titular: view(r.titular) })),
    lateraisNoMeio: bt.lateraisNoMeio, nDef: bt.nDef, nMei: bt.nMei, nAta: bt.nAta,
  } : null;

  return (
    <DadosClient
      melhorTime={melhorTime}
      totalJogos={totalJogos}
      totalGols={totalGols}
      totalGolsCasa={totalGolsCasa}
      totalGolsVis={totalGolsVis}
      placaresFrequentes={placaresFrequentes}
      rankingEstadio={rankingEstadio}
      rankingCidade={rankingCidade}
      rankingEstado={rankingEstado}
      rankingTecnicos={rankingTecnicos}
      totalRodadas={totalRodadas}
      tecnicos={tecnicos}
      times={times}
      totalArbitros={arbitrosNomes.size}
      totalArbitrosPrincipais={arbitrosPrincipais.size}
    />
  );
}
