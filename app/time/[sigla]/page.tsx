import { notFound } from 'next/navigation';
import Link from 'next/link';
import {
  getPartidas, getTimes, getJogadores, getEstadios, getTecnicos,
  calcularPesoGols, somaPesoGolsPorJogador, somaStatsOptaPorJogador,
} from '@/lib/data';
import { getConfig, zonaClassificacao } from '@/lib/config';
import { EscudoTime } from '@/components/EscudoTime';
import { Partida, Jogador, Tecnico } from '@/lib/types';
import { criarScoreLinha, OPTA_VAZIO, StatsMelhorTimeBase } from '@/lib/melhorTime';
import { ordenarClassificacao } from '@/lib/classificacao';
import { partidaContabilizada, timesDaTemporada, infoDivisao, tecnicosRegistrados, partidaDeClassificacao } from '@/lib/utils';
import { temporadaSelecionada, divisaoSelecionada, getTimeIdsDaTemporada } from '@/lib/temporada';

// Página oculta — não aparece em nenhum menu, acessada via /time/{sigla}
// (ex: /time/vas → Vasco, /time/cor → Corinthians). O time é identificado
// pela SIGLA (não pelo id interno), então funciona mesmo para os poucos
// casos em que id e sigla divergem (ex: id "ATL" / sigla "CAM").
export const dynamic = 'force-dynamic';

const medalha = (i: number) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}º`);

function formatarData(d: string): string {
  if (!d) return '—';
  const partes = d.split('-');
  if (partes.length !== 3) return d;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

// Mesma lógica de cálculo de minutos usada em Dados/Analítico, Dados/Times e Resumo
function calcularMinutos(jogadorId: string, partida: Partida, ehTitular: boolean): number {
  const acr1 = partida.acrescimo_primeiro ?? 0;
  const acr2 = partida.acrescimo_segundo ?? 0;
  const totalPartida = 45 + acr1 + 45 + acr2;
  const vermelho = partida.cartoes.find(c => c.jogador_id === jogadorId && c.tipo === 'vermelho');
  const minutoVermelho = vermelho?.minuto ?? Infinity;
  if (ehTitular) {
    const sub = partida.substituicoes.find(s => s.sai_id === jogadorId);
    const minutoSaida = sub ? Math.min(sub.minuto, minutoVermelho) : minutoVermelho;
    return Math.min(minutoSaida, totalPartida);
  } else {
    const entrada = partida.substituicoes.find(s => s.entra_id === jogadorId);
    if (!entrada) return 0;
    const sub = partida.substituicoes.find(s => s.sai_id === jogadorId);
    const minutoSaida = sub ? Math.min(sub.minuto, minutoVermelho) : minutoVermelho;
    return Math.min(minutoSaida, totalPartida) - entrada.minuto;
  }
}

// Mesma lógica de ciclos de minutos sem sofrer gol usada em Dados/Goleiros,
// mas restrita apenas às partidas de UM time específico (jogosTime), em vez
// de todas as partidas do campeonato.
function calcularCiclosGoleiroTime(
  golId: string,
  partidasDoTime: { p: Partida; isCasa: boolean }[],
): { maiorCiclo: number; cicloAtual: number; totalMinutos: number; totalPartidas: number } {
  const eventos: { minutosJogados: number; golsSofridos: { minuto: number }[]; minutoEntrada: number; minutoSaida: number }[] = [];

  for (const { p, isCasa } of partidasDoTime) {
    const esc = isCasa ? p.escalacao_casa : p.escalacao_visitante;
    const escGoleiro = esc.find(e => e.jogador_id === golId);
    if (!escGoleiro) continue;

    const acr1 = p.acrescimo_primeiro ?? 0;
    const acr2 = p.acrescimo_segundo ?? 0;
    const totalPartida = 45 + acr1 + 45 + acr2;

    const vermelho = p.cartoes.find(c => c.jogador_id === golId && c.tipo === 'vermelho');
    const minutoVermelho = vermelho?.minuto ?? Infinity;

    let minutoEntrada = 0;
    let minutoSaida = Math.min(minutoVermelho, totalPartida);

    if (escGoleiro.titular) {
      const sub = p.substituicoes.find(s => s.sai_id === golId);
      minutoSaida = Math.min(sub?.minuto ?? totalPartida, minutoVermelho, totalPartida);
    } else {
      const entrada = p.substituicoes.find(s => s.entra_id === golId);
      if (!entrada) continue;
      minutoEntrada = entrada.minuto;
      const saida = p.substituicoes.find(s => s.sai_id === golId);
      minutoSaida = Math.min(saida?.minuto ?? totalPartida, minutoVermelho, totalPartida);
    }

    const minutosJogados = Math.max(0, minutoSaida - minutoEntrada);
    if (minutosJogados === 0) continue;

    const golsSofridos: { minuto: number }[] = [];
    for (const g of p.gols) {
      if (g.goleiro_id !== golId) continue;
      if (g.minuto < minutoEntrada || g.minuto > minutoSaida) continue;
      golsSofridos.push({ minuto: g.minuto });
    }

    eventos.push({ minutosJogados, golsSofridos: golsSofridos.sort((a, b) => a.minuto - b.minuto), minutoEntrada, minutoSaida });
  }

  if (eventos.length === 0) return { maiorCiclo: 0, cicloAtual: 0, totalMinutos: 0, totalPartidas: 0 };

  let minutosAcumulados = 0;
  let inicioCicloMin = 0;
  let maiorCiclo = 0;

  for (const ev of eventos) {
    if (ev.golsSofridos.length === 0) {
      minutosAcumulados += ev.minutosJogados;
    } else {
      let cursorLocal = ev.minutoEntrada;
      for (const gol of ev.golsSofridos) {
        const minutosAteGol = gol.minuto - cursorLocal;
        minutosAcumulados += Math.max(0, minutosAteGol);
        const duracaoCiclo = minutosAcumulados - inicioCicloMin;
        if (duracaoCiclo > maiorCiclo) maiorCiclo = duracaoCiclo;
        inicioCicloMin = minutosAcumulados;
        cursorLocal = gol.minuto;
      }
      const minutosRestantes = ev.minutoSaida - cursorLocal;
      minutosAcumulados += Math.max(0, minutosRestantes);
    }
  }
  const cicloAtualMin = minutosAcumulados - inicioCicloMin;
  if (cicloAtualMin > maiorCiclo) maiorCiclo = cicloAtualMin;

  return { maiorCiclo, cicloAtual: cicloAtualMin, totalMinutos: minutosAcumulados, totalPartidas: eventos.length };
}

// ─────────────────────────────────────────────────────────────────────────────
// MELHOR TIME DA TEMPORADA — mesma lógica usada em Dados/Times/TimesClient.tsx,
// adaptada para trabalhar só com os jogadores/estatísticas de UM time.
// ─────────────────────────────────────────────────────────────────────────────
interface MelhorTimeStats extends StatsMelhorTimeBase {
  gols_contra: number; gols_sofridos: number;
}
interface MelhorTimeJogador extends Jogador {
  stats: MelhorTimeStats;
}

function scoreGoleiro(j: MelhorTimeJogador): number {
  if (j.stats.minutos === 0 || j.stats.partidas === 0) return -Infinity;
  if (j.stats.gols_sofridos === 0) return j.stats.minutos;
  return j.stats.minutos / j.stats.gols_sofridos;
}

function sortByScore<T>(arr: T[], fn: (x: T) => number): T[] {
  return [...arr].sort((a, b) => fn(b) - fn(a));
}

function sp(j: MelhorTimeJogador): string { return j.sub_posicao ?? ''; }
function isLD(j: MelhorTimeJogador) { return j.posicao === 'LAT' && sp(j) === 'LD'; }
function isLE(j: MelhorTimeJogador) { return j.posicao === 'LAT' && sp(j) === 'LE'; }
function isLAT(j: MelhorTimeJogador) { return j.posicao === 'LAT'; }
function isZAG(j: MelhorTimeJogador) { return j.posicao === 'ZAG'; }
function isVOL(j: MelhorTimeJogador) { return j.posicao === 'VOL' || (j.posicao === 'MEI' && sp(j) === 'VOL'); }
function isMC(j: MelhorTimeJogador) { return j.posicao === 'MEI' && (sp(j) === 'MC' || sp(j) === ''); }
function isMO(j: MelhorTimeJogador) { return j.posicao === 'MEI' && sp(j) === 'MO'; }
function isCA(j: MelhorTimeJogador) { return j.posicao === 'ATA' && sp(j) === 'CA'; }
function isPD(j: MelhorTimeJogador) { return j.posicao === 'ATA' && sp(j) === 'PD'; }
function isPE(j: MelhorTimeJogador) { return j.posicao === 'ATA' && sp(j) === 'PE'; }

interface BestTeamResult {
  goleiro: MelhorTimeJogador | null;
  defesa: { jogador: MelhorTimeJogador; role: string }[];
  meios: { jogador: MelhorTimeJogador; role: string }[];
  ataque: { jogador: MelhorTimeJogador; role: string }[];
  lateraisNoMeio: boolean;
  nDef: number;
  nMei: number;
  nAta: number;
}

function calcBestTeam(jogadoresList: MelhorTimeJogador[], totalMinutos: number): BestTeamResult {
  const limiar = totalMinutos * 0.25;
  const com = jogadoresList.filter(j => j.stats.partidas > 0);
  const comLinha = com.filter(j => j.posicao !== 'GOL' && j.stats.minutos >= limiar);
  // Nota de cada jogador de linha: 4 métricas (25% cada), comparadas com os jogadores da mesma posição
  const scoreLinha = criarScoreLinha(comLinha);

  const goleiro = sortByScore(com.filter(j => j.posicao === 'GOL'), scoreGoleiro)[0] ?? null;
  const usedIds = new Set<string>(goleiro ? [goleiro.id] : []);

  const defPool = sortByScore(comLinha.filter(j => (isZAG(j) || isLAT(j)) && !usedIds.has(j.id)), scoreLinha);
  const top5def = defPool.slice(0, 5);

  const bestLDinTop5 = top5def.find(isLD) ?? null;
  const bestLEinTop5 = top5def.find(isLE) ?? null;

  let defesa: { jogador: MelhorTimeJogador; role: string }[] = [];

  if (bestLDinTop5 && bestLEinTop5) {
    const zagsTop5 = top5def
      .filter(j => j.id !== bestLDinTop5.id && j.id !== bestLEinTop5.id)
      .filter(j => isZAG(j))
      .slice(0, 2);

    const zagsOuDef = zagsTop5.length >= 2
      ? zagsTop5
      : top5def
          .filter(j => j.id !== bestLDinTop5.id && j.id !== bestLEinTop5.id)
          .slice(0, 2);

    defesa = [
      { jogador: bestLDinTop5, role: 'LD' },
      ...zagsOuDef.map(j => ({ jogador: j, role: isLD(j) ? 'LD' : isLE(j) ? 'LE' : 'ZAG' })),
      { jogador: bestLEinTop5, role: 'LE' },
    ];
  } else {
    const zagsTop5 = top5def.filter(isZAG).slice(0, 3);
    defesa = zagsTop5.map(j => ({ jogador: j, role: 'ZAG' }));
  }

  defesa.forEach(d => usedIds.add(d.jogador.id));
  const nDef = defesa.length;
  const lateraisNaDefesa = nDef === 4;

  const meiPoolBase = sortByScore(comLinha.filter(j => (isVOL(j) || isMC(j) || isMO(j)) && !usedIds.has(j.id)), scoreLinha);

  let meios: { jogador: MelhorTimeJogador; role: string }[] = [];
  let lateraisNoMeio = false;

  if (!lateraisNaDefesa) {
    const latDisponiveis = sortByScore(comLinha.filter(j => isLAT(j) && !usedIds.has(j.id)), scoreLinha);
    const poolAmpliado = sortByScore([...latDisponiveis, ...meiPoolBase], scoreLinha);
    const top7 = poolAmpliado.slice(0, 7);

    const ldNoTop7 = top7.find(isLD) ?? null;
    const leNoTop7 = top7.find(isLE) ?? null;

    if (ldNoTop7 && leNoTop7) {
      lateraisNoMeio = true;
      const excl = new Set<string>();
      excl.add(ldNoTop7.id);
      excl.add(leNoTop7.id);

      const vol = meiPoolBase.find(j => isVOL(j) && !excl.has(j.id)) ?? null;
      if (vol) excl.add(vol.id);
      const mc = meiPoolBase.find(j => isMC(j) && !excl.has(j.id)) ?? null;
      if (mc) excl.add(mc.id);
      const mo = meiPoolBase.find(j => isMO(j) && !excl.has(j.id)) ?? null;

      const centroMeio = [
        ...(vol ? [{ jogador: vol, role: 'VOL' }] : []),
        ...(mc ? [{ jogador: mc, role: 'MC' }] : []),
        ...(mo ? [{ jogador: mo, role: 'MO' }] : []),
      ];

      meios = [
        { jogador: ldNoTop7, role: 'LD' },
        ...centroMeio,
        { jogador: leNoTop7, role: 'LE' },
      ];
      meios.forEach(m => usedIds.add(m.jogador.id));
    } else {
      meios = buildMeiosCom5(meiPoolBase, usedIds);
      meios.forEach(m => usedIds.add(m.jogador.id));
    }
  } else {
    meios = buildMeiosCom5(meiPoolBase, usedIds);
    meios.forEach(m => usedIds.add(m.jogador.id));
  }

  const nMei = meios.length;
  const vagasAta = 11 - 1 - nDef - nMei;

  const ataPool = sortByScore(comLinha.filter(j => j.posicao === 'ATA' && !usedIds.has(j.id)), scoreLinha);
  const caPool = ataPool.filter(isCA);
  const pdPool = ataPool.filter(isPD);
  const pePool = ataPool.filter(isPE);
  const semSub = ataPool.filter(j => !j.sub_posicao);

  const pick1CA = (excl: Set<string>) => [...caPool, ...semSub].find(j => !excl.has(j.id)) ?? null;
  const pick1PD = (excl: Set<string>) => pdPool.find(j => !excl.has(j.id)) ?? null;
  const pick1PE = (excl: Set<string>) => pePool.find(j => !excl.has(j.id)) ?? null;

  let ataque: { jogador: MelhorTimeJogador; role: string }[] = [];

  if (vagasAta <= 0) {
    ataque = [];
  } else if (vagasAta === 1) {
    const ca = pick1CA(usedIds);
    if (ca) ataque = [{ jogador: ca, role: 'CA' }];
  } else if (vagasAta === 2) {
    const top4 = ataPool.slice(0, 4);
    const excl = new Set(usedIds);
    if (top4.some(isPD) && top4.some(isPE)) {
      const pd = pick1PD(excl);
      if (pd) excl.add(pd.id);
      const pe = pick1PE(excl);
      ataque = [
        ...(pd ? [{ jogador: pd, role: 'PD' }] : []),
        ...(pe ? [{ jogador: pe, role: 'PE' }] : []),
      ];
      while (ataque.length < 2) {
        const ataExcl = new Set([...excl, ...ataque.map(a => a.jogador.id)]);
        const ca = pick1CA(ataExcl);
        if (!ca) break;
        ataque.push({ jogador: ca, role: 'CA' });
      }
    } else {
      const ca1 = pick1CA(excl);
      if (ca1) excl.add(ca1.id);
      const ca2 = pick1CA(excl);
      ataque = [
        ...(ca1 ? [{ jogador: ca1, role: 'CA' }] : []),
        ...(ca2 ? [{ jogador: ca2, role: 'CA' }] : []),
      ];
    }
  } else {
    const excl = new Set(usedIds);
    const ca = pick1CA(excl); if (ca) excl.add(ca.id);
    const pd = pick1PD(excl); if (pd) excl.add(pd.id);
    const pe = pick1PE(excl); if (pe) excl.add(pe.id);
    ataque = [
      ...(ca ? [{ jogador: ca, role: 'CA' }] : []),
      ...(pd ? [{ jogador: pd, role: 'PD' }] : []),
      ...(pe ? [{ jogador: pe, role: 'PE' }] : []),
    ];
    while (ataque.length < vagasAta) {
      const ataExcl = new Set([...excl, ...ataque.map(a => a.jogador.id)]);
      const extra = ataPool.find(j => !ataExcl.has(j.id));
      if (!extra) break;
      ataque.push({ jogador: extra, role: isCA(extra) ? 'CA' : isPD(extra) ? 'PD' : isPE(extra) ? 'PE' : 'ATA' });
    }
  }

  return { goleiro, defesa, meios, ataque, lateraisNoMeio, nDef, nMei, nAta: ataque.length };
}

function buildMeiosCom5(meiPool: MelhorTimeJogador[], usedIds: Set<string>): { jogador: MelhorTimeJogador; role: string }[] {
  const top5 = meiPool.filter(j => !usedIds.has(j.id)).slice(0, 5);
  const cntVOL = top5.filter(isVOL).length;
  const cntMC = top5.filter(isMC).length;
  const cntMO = top5.filter(isMO).length;
  const roleLabel = (j: MelhorTimeJogador) => isVOL(j) ? 'VOL' : isMO(j) ? 'MO' : 'MC';
  const bestOf = (fn: (j: MelhorTimeJogador) => boolean, excl: Set<string>) =>
    meiPool.find(j => fn(j) && !excl.has(j.id) && !usedIds.has(j.id)) ?? null;

  if (cntVOL >= 3) {
    const excl = new Set<string>();
    const vols = top5.filter(isVOL).slice(0, 2); vols.forEach(j => excl.add(j.id));
    const mc = bestOf(isMC, excl); if (mc) excl.add(mc.id);
    const mo = bestOf(isMO, excl);
    return [...vols, ...(mc ? [mc] : []), ...(mo ? [mo] : [])].map(j => ({ jogador: j, role: roleLabel(j) }));
  }
  if (cntMC >= 3) {
    const excl = new Set<string>();
    const mcs = top5.filter(isMC).slice(0, 2); mcs.forEach(j => excl.add(j.id));
    const vol = bestOf(isVOL, excl); if (vol) excl.add(vol.id);
    const mo = bestOf(isMO, excl);
    return [...mcs, ...(vol ? [vol] : []), ...(mo ? [mo] : [])].map(j => ({ jogador: j, role: roleLabel(j) }));
  }
  if (cntMO >= 3) {
    const excl = new Set<string>();
    const mos = top5.filter(isMO).slice(0, 2); mos.forEach(j => excl.add(j.id));
    const vol = bestOf(isVOL, excl); if (vol) excl.add(vol.id);
    const mc = bestOf(isMC, excl);
    return [...mos, ...(vol ? [vol] : []), ...(mc ? [mc] : [])].map(j => ({ jogador: j, role: roleLabel(j) }));
  }

  const pares = (cntVOL >= 2 ? 1 : 0) + (cntMC >= 2 ? 1 : 0) + (cntMO >= 2 ? 1 : 0);
  if (pares >= 2) return top5.map(j => ({ jogador: j, role: roleLabel(j) }));

  const excl = new Set<string>();
  const vol = bestOf(isVOL, excl); if (vol) excl.add(vol.id);
  const mc = bestOf(isMC, excl); if (mc) excl.add(mc.id);
  const mo = bestOf(isMO, excl);
  return [
    ...(vol ? [vol] : []),
    ...(mc ? [mc] : []),
    ...(mo ? [mo] : []),
  ].map(j => ({ jogador: j, role: roleLabel(j) }));
}

function corTextoVisivel(hex: string): string {
  const c = (hex || '').replace('#', '').trim();
  if (c.length !== 6) return hex;
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return hex;
  const luminancia = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminancia < 30 ? '#ffffff' : hex;
}

function BestPlayerCard({ jogador, role, cor }: { jogador: MelhorTimeJogador | null; role: string; cor: string }) {
  if (!jogador) return (
    <div style={{ background: 'var(--surface2)', border: '1px dashed var(--border)', borderRadius: 8, padding: '.6rem .75rem', textAlign: 'center', flex: 1, minWidth: 88 }}>
      <div style={{ fontSize: '.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '.3rem' }}>{role}</div>
      <div style={{ fontSize: '.75rem', color: '#444' }}>—</div>
    </div>
  );

  const minVal = jogador.stats.minutos;
  const gs = jogador.posicao === 'GOL'
    ? (jogador.stats.gols_sofridos > 0 ? `${Math.round(minVal / jogador.stats.gols_sofridos)}'∕gol` : '∞ min/gol')
    : null;
  const temGols = jogador.stats.gols > 0;
  const temAmarelo = jogador.stats.cartoes_amarelos > 0;
  const temVermelho = jogador.stats.cartoes_vermelhos > 0;

  return (
    <div style={{ background: `${cor}12`, border: `1px solid ${cor}30`, borderRadius: 8, padding: '.65rem .75rem', textAlign: 'center', flex: 1, minWidth: 110 }}>
      <div style={{ fontSize: '.58rem', color: cor, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '.07em', marginBottom: '.2rem' }}>
        {role}
      </div>
      {jogador.numero && (
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem', color: cor, lineHeight: 1.1 }}>
          #{jogador.numero}
        </div>
      )}
      <div style={{ fontSize: '.75rem', fontWeight: 700, color: 'var(--text)', margin: '.2rem 0', lineHeight: 1.3 }}>
        {jogador.nome}
      </div>
      <div style={{ fontSize: '.62rem', color: 'var(--text-muted)' }}>
        {jogador.stats.partidas}j · {minVal}&apos;
      </div>
      {gs && <div style={{ fontSize: '.62rem', color: cor, marginTop: '.15rem', fontWeight: 600 }}>{gs}</div>}
      {!gs && (
        <div style={{ display: 'flex', gap: '.3rem', justifyContent: 'center', marginTop: '.25rem', flexWrap: 'wrap' }}>
          {temGols && <span style={{ fontSize: '.62rem', color: '#22c55e', fontWeight: 600 }}>⚽{jogador.stats.gols}</span>}
          {temAmarelo && <span style={{ fontSize: '.62rem', color: '#f59e0b', fontWeight: 600 }}>🟨{jogador.stats.cartoes_amarelos}</span>}
          {temVermelho && <span style={{ fontSize: '.62rem', color: '#ef4444', fontWeight: 600 }}>🟥{jogador.stats.cartoes_vermelhos}</span>}
        </div>
      )}
    </div>
  );
}

function FieldRow({ label, cor, players }: { label: string; cor: string; players: { jogador: MelhorTimeJogador | null; role: string }[] }) {
  if (players.length === 0) return null;
  return (
    <div style={{ marginBottom: '1rem' }}>
      <div style={{ fontSize: '.63rem', color: cor, textTransform: 'uppercase', letterSpacing: '.1em', fontWeight: 700, marginBottom: '.4rem' }}>
        {label}
      </div>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
        {players.map((p, i) => <BestPlayerCard key={p.jogador?.id ?? i} jogador={p.jogador} role={p.role} cor={cor} />)}
      </div>
    </div>
  );
}

const zonaColor: Record<string, string> = {
  libertadores: 'var(--libertadores)', 'libertadores-direta': '#a3e635',
  sulamericana: 'var(--sulamericana)', 'sulamericana-direta': '#60a5fa',
  rebaixamento: 'var(--rebaixamento)', neutro: 'var(--text-muted)',
};
const formaColor: Record<string, string> = { V: 'var(--libertadores)', E: '#f59e0b', D: 'var(--rebaixamento)' };
const posLabel: Record<string, string> = { GOL: 'Goleiro', ZAG: 'Zagueiro', LAT: 'Lateral', VOL: 'Volante', MEI: 'Meia', ATA: 'Atacante' };

// Alguns clubes têm mais de uma sigla "oficial" em uso (o cadastro no banco
// pode ter qualquer uma delas em `sigla` OU em `id`, dependendo de quando/como
// o time foi criado). Cada grupo abaixo é tratado como sinônimo: se a URL usar
// qualquer sigla do grupo, procuramos o time cujo `sigla` OU `id` bata com
// QUALQUER uma delas — funciona não importa qual das duas está no banco.
// Adicione novos grupos aqui se algum outro time também tiver mais de uma sigla.
const GRUPOS_SIGLA: string[][] = [
  ['atl', 'cam'],          // Atlético-MG
  ['atg', 'cap', 'ath'],   // Athletico-PR
  ['sao', 'spf'],          // São Paulo
  ['cot', 'cfc'],          // Coritiba
];

function grupoDaSigla(sigla: string): string[] {
  return GRUPOS_SIGLA.find(g => g.includes(sigla)) ?? [sigla];
}

const th: React.CSSProperties = { padding: '.5rem .6rem', textAlign: 'center', fontFamily: "'Bebas Neue',sans-serif", fontSize: '.8rem', letterSpacing: '.05em', color: 'var(--text-muted)', whiteSpace: 'nowrap' };
const td: React.CSSProperties = { padding: '.45rem .6rem', textAlign: 'center', fontSize: '.85rem' };
const sectionTitle: React.CSSProperties = { fontSize: '1.4rem', marginBottom: '.9rem', paddingBottom: '.5rem', borderBottom: '1px solid var(--border)' };
const card: React.CSSProperties = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '1.1rem' };

export default async function TimePerfilPage({ params }: { params: Promise<{ sigla: string }> }) {
  const { sigla } = await params;
  const siglaMinuscula = sigla.toLowerCase();

  const [partidas, times, jogadores, estadios, tecnicos, config] = await Promise.all([
    getPartidas(), getTimes(), getJogadores(), getEstadios(), getTecnicos(), getConfig(),
  ]);

  const grupo = grupoDaSigla(siglaMinuscula);
  const time = times.find(t =>
    grupo.includes(String(t.sigla ?? '').toLowerCase()) || grupo.includes(String(t.id ?? '').toLowerCase())
  );
  if (!time) notFound();

  const estadioTime = estadios.find(e => e.id === time.estadio_id);
  const anoSel = await temporadaSelecionada();
  const divisaoSel = await divisaoSelecionada(anoSel);
  const participantes = await getTimeIdsDaTemporada(anoSel, divisaoSel);
  const totalTimes = timesDaTemporada(times, partidas, participantes).length || 20;
  // Nomes das zonas conforme a divisão (Série B: acesso em vez de Libertadores/Sul-Americana)
  const zonasDiv = infoDivisao(divisaoSel).zonas;
  const zonaLabel: Record<string, string> = {
    libertadores: `${zonasDiv.libertadores} (tabela)`, 'libertadores-direta': `${zonasDiv.libertadores} (vaga direta)`,
    sulamericana: `${zonasDiv.sulamericana} (tabela)`, 'sulamericana-direta': `${zonasDiv.sulamericana} (vaga direta)`,
    rebaixamento: zonasDiv.rebaixamento, neutro: 'Zona neutra',
  };

  const encerradas = partidas
    .filter(p => partidaContabilizada(p))
    .sort((a, b) => a.rodada - b.rodada || a.data.localeCompare(b.data));

  // ── Classificação geral (para achar posição/zona do time) ─────────────────
  interface LinhaTabela {
    time_id: string; pontos: number; jogos: number; vitorias: number; empates: number; derrotas: number;
    gols_pro: number; gols_contra: number;
  }
  const baseMap: Record<string, LinhaTabela> = {};
  times.forEach(t => { baseMap[t.id] = { time_id: t.id, pontos: 0, jogos: 0, vitorias: 0, empates: 0, derrotas: 0, gols_pro: 0, gols_contra: 0 }; });
  const jogosTabela = encerradas.filter(partidaDeClassificacao); // Acesso (rodadas 39/40) não pontua
  for (const p of jogosTabela) {
    const c = baseMap[p.time_casa_id]; const v = baseMap[p.time_visitante_id];
    if (!c || !v) continue;
    c.jogos++; v.jogos++; c.gols_pro += p.placar_casa; c.gols_contra += p.placar_visitante;
    v.gols_pro += p.placar_visitante; v.gols_contra += p.placar_casa;
    if (p.placar_casa > p.placar_visitante) { c.vitorias++; c.pontos += 3; v.derrotas++; }
    else if (p.placar_casa < p.placar_visitante) { v.vitorias++; v.pontos += 3; c.derrotas++; }
    else { c.empates++; c.pontos++; v.empates++; v.pontos++; }
  }
  const tabelaGeral = ordenarClassificacao(Object.values(baseMap).filter(t => t.jogos > 0), jogosTabela)
    .map((t, i) => ({ ...t, posicao: i + 1, saldo: t.gols_pro - t.gols_contra }));
  const linhaTime = tabelaGeral.find(t => t.time_id === time.id) ?? null;
  const zona = linhaTime ? zonaClassificacao(linhaTime.posicao, time.id, config, totalTimes) : 'neutro';

  // ── Partidas do time (com contexto de casa/fora) ──────────────────────────
  const jogosTime = encerradas
    .filter(p => p.time_casa_id === time!.id || p.time_visitante_id === time!.id)
    .map(p => {
      const isCasa = p.time_casa_id === time!.id;
      const adversarioId = isCasa ? p.time_visitante_id : p.time_casa_id;
      const adversario = times.find(t => t.id === adversarioId);
      const meuPlacar = isCasa ? p.placar_casa : p.placar_visitante;
      const advPlacar = isCasa ? p.placar_visitante : p.placar_casa;
      const resultado: 'V' | 'E' | 'D' = meuPlacar > advPlacar ? 'V' : meuPlacar < advPlacar ? 'D' : 'E';
      const estadio = estadios.find(e => e.id === p.estadio_id);
      return { p, isCasa, adversario, meuPlacar, advPlacar, resultado, estadio };
    });

  const jogosOrdemRecente = [...jogosTime].sort((a, b) => b.p.data.localeCompare(a.p.data) || b.p.rodada - a.p.rodada);
  const forma = jogosOrdemRecente.slice(0, 5).map(j => j.resultado);
  const ultimaPartidaTime = jogosOrdemRecente[0]?.p ?? null;

  // Mandante x Visitante
  let mandPts = 0, mandV = 0, mandGP = 0, mandGC = 0, mandJ = 0;
  let visPts = 0, visV = 0, visGP = 0, visGC = 0, visJ = 0;
  for (const { isCasa, meuPlacar, advPlacar } of jogosTime) {
    if (isCasa) {
      mandJ++; mandGP += meuPlacar; mandGC += advPlacar;
      if (meuPlacar > advPlacar) { mandV++; mandPts += 3; } else if (meuPlacar === advPlacar) mandPts += 1;
    } else {
      visJ++; visGP += meuPlacar; visGC += advPlacar;
      if (meuPlacar > advPlacar) { visV++; visPts += 3; } else if (meuPlacar === advPlacar) visPts += 1;
    }
  }

  // ── Elenco atual e estatísticas por jogador ───────────────────────────────
  const elenco = jogadores.filter(j => j.time_atual === time!.id);

  interface StatJog {
    jogador: Jogador; partidas: number; titular: number; reserva: number; minutos: number;
    gols: number; gols_contra: number; gols_sofridos: number; assistencias: number;
    amarelos: number; vermelhos: number;
  }
  const statsMap: Record<string, StatJog> = {};
  elenco.forEach(j => { statsMap[j.id] = { jogador: j, partidas: 0, titular: 0, reserva: 0, minutos: 0, gols: 0, gols_contra: 0, gols_sofridos: 0, assistencias: 0, amarelos: 0, vermelhos: 0 }; });

  for (const { p, isCasa } of jogosTime) {
    const esc = isCasa ? p.escalacao_casa : p.escalacao_visitante;
    for (const e of esc) {
      const s = statsMap[e.jogador_id];
      if (!s) continue;
      const mins = calcularMinutos(e.jogador_id, p, e.titular);
      if (mins === 0 && !e.titular) continue;
      s.partidas++; s.minutos += mins;
      if (e.titular) s.titular++; else s.reserva++;
    }
    for (const g of p.gols) {
      const tipoStr = g.tipo as string;
      if (tipoStr === 'contra') {
        if (statsMap[g.jogador_id]) statsMap[g.jogador_id].gols_contra++;
        if (statsMap[g.goleiro_id]) statsMap[g.goleiro_id].gols_sofridos++;
      } else if (tipoStr !== 'penalti_perdido' && tipoStr !== 'penalti_defendido') {
        if (statsMap[g.jogador_id]) statsMap[g.jogador_id].gols++;
        if (g.assistencia_id && statsMap[g.assistencia_id]) statsMap[g.assistencia_id].assistencias++;
        if (statsMap[g.goleiro_id]) statsMap[g.goleiro_id].gols_sofridos++;
      }
    }
    for (const c of p.cartoes) {
      const s = statsMap[c.jogador_id];
      if (!s) continue;
      if (c.tipo === 'amarelo') s.amarelos++;
      else if (c.tipo === 'vermelho') s.vermelhos++;
    }
  }

  const listaJogadores = Object.values(statsMap).sort((a, b) => b.minutos - a.minutos);
  const artilheiros = [...listaJogadores].filter(s => s.gols > 0).sort((a, b) => b.gols - a.gols).slice(0, 10);
  const assistentes = [...listaJogadores].filter(s => s.assistencias > 0).sort((a, b) => b.assistencias - a.assistencias).slice(0, 10);

  // ── Jogadores que já defenderam o time e saíram (bloco separado do elenco) ─
  // Mesmo critério usado em Dados/Times: já teve passagem pelo time (aparece
  // no histórico de transferências para o id deste time) mas o time_atual já
  // é outro (ou nenhum).
  const exElenco = jogadores.filter(j => {
    if (j.time_atual === time!.id) return false;
    return (j.transferencias ?? []).some(tr => tr.time_id === time!.id);
  });

  const statsExMap: Record<string, StatJog> = {};
  exElenco.forEach(j => { statsExMap[j.id] = { jogador: j, partidas: 0, titular: 0, reserva: 0, minutos: 0, gols: 0, gols_contra: 0, gols_sofridos: 0, assistencias: 0, amarelos: 0, vermelhos: 0 }; });

  for (const { p, isCasa } of jogosTime) {
    const esc = isCasa ? p.escalacao_casa : p.escalacao_visitante;
    for (const e of esc) {
      const s = statsExMap[e.jogador_id];
      if (!s) continue;
      const mins = calcularMinutos(e.jogador_id, p, e.titular);
      if (mins === 0 && !e.titular) continue;
      s.partidas++; s.minutos += mins;
      if (e.titular) s.titular++; else s.reserva++;
    }
    for (const g of p.gols) {
      const tipoStr = g.tipo as string;
      if (tipoStr === 'contra') {
        if (statsExMap[g.jogador_id]) statsExMap[g.jogador_id].gols_contra++;
        if (statsExMap[g.goleiro_id]) statsExMap[g.goleiro_id].gols_sofridos++;
      } else if (tipoStr !== 'penalti_perdido' && tipoStr !== 'penalti_defendido') {
        if (statsExMap[g.jogador_id]) statsExMap[g.jogador_id].gols++;
        if (g.assistencia_id && statsExMap[g.assistencia_id]) statsExMap[g.assistencia_id].assistencias++;
        if (statsExMap[g.goleiro_id]) statsExMap[g.goleiro_id].gols_sofridos++;
      }
    }
    for (const c of p.cartoes) {
      const s = statsExMap[c.jogador_id];
      if (!s) continue;
      if (c.tipo === 'amarelo') s.amarelos++;
      else if (c.tipo === 'vermelho') s.vermelhos++;
    }
  }

  // Só entram quem de fato tem alguma partida registrada com o time
  const listaExJogadores = Object.values(statsExMap).filter(s => s.partidas > 0).sort((a, b) => b.minutos - a.minutos);
  const nomeDestino = (j: Jogador) => {
    if (!j.time_atual || j.time_atual === 'outros') return null;
    return times.find(t => t.id === j.time_atual)?.nome ?? null;
  };

  // ── Ciclos de minutos sem sofrer gol (goleiros do elenco) ─────────────────
  const goleirosDoTime = elenco.filter(j => j.posicao === 'GOL');
  const ciclosGoleiros = goleirosDoTime
    .map(g => ({ jogador: g, ...calcularCiclosGoleiroTime(g.id, jogosTime) }))
    .filter(c => c.totalPartidas > 0)
    .sort((a, b) => b.cicloAtual - a.cicloAtual);

  // ── Melhor Time da Temporada ───────────────────────────────────────────────
  const totalMinutosTime = jogosTime.reduce((soma, { p }) => {
    const acr1 = p.acrescimo_primeiro ?? 0;
    const acr2 = p.acrescimo_segundo ?? 0;
    return soma + 45 + acr1 + 45 + acr2;
  }, 0);

  const optaTime = somaStatsOptaPorJogador(jogosTime.map(x => x.p));
  const jogadoresParaMelhorTime: MelhorTimeJogador[] = listaJogadores.map(s => ({
    ...s.jogador,
    stats: {
      gols: s.gols, gols_contra: s.gols_contra, gols_sofridos: s.gols_sofridos,
      assistencias: s.assistencias, cartoes_amarelos: s.amarelos, cartoes_vermelhos: s.vermelhos,
      minutos: s.minutos, partidas: s.partidas, titularidades: s.titular,
      opta: optaTime[s.jogador.id] ?? OPTA_VAZIO,
    },
  }));

  const bestTeam = jogadoresParaMelhorTime.some(j => j.stats.partidas > 0)
    ? calcBestTeam(jogadoresParaMelhorTime, totalMinutosTime)
    : null;
  const formacaoBestTeam = bestTeam ? `1-${bestTeam.nDef}-${bestTeam.nMei}-${bestTeam.nAta}` : '';
  const corTime = time.cor_primaria || '#888888';
  const corTimeTexto = corTextoVisivel(corTime);

  // ── Peso dos gols na pontuação (só deste time) ────────────────────────────
  const pesoGolsGeral = calcularPesoGols(partidas, jogadores, times);
  const pesoGolsTime = pesoGolsGeral.filter(it => it.timeId === time!.id);
  const pontuacaoPorJogador = somaPesoGolsPorJogador(pesoGolsTime);
  const rankingPontuacao = Object.entries(pontuacaoPorJogador)
    .map(([jogador_id, pontuacao]) => ({ jogador_id, nome: jogadores.find(j => j.id === jogador_id)?.nome ?? jogador_id, pontuacao }))
    .filter(x => x.pontuacao > 0)
    .sort((a, b) => b.pontuacao - a.pontuacao)
    .slice(0, 10);

  // ── Cartões: ranking + pendurados/suspensos ───────────────────────────────
  const rankingAmarelos = [...listaJogadores].filter(s => s.amarelos > 0).sort((a, b) => b.amarelos - a.amarelos);
  const rankingVermelhos = [...listaJogadores].filter(s => s.vermelhos > 0).sort((a, b) => b.vermelhos - a.vermelhos);

  const suspensos: { nome: string; motivo: string }[] = [];
  if (ultimaPartidaTime) {
    for (const c of ultimaPartidaTime.cartoes) {
      if (c.time_id !== time!.id) continue;
      if (c.tipo !== 'vermelho') continue;
      const s = statsMap[c.jogador_id];
      if (!s) continue;
      suspensos.push({ nome: s.jogador.nome, motivo: 'Cartão vermelho na última rodada' });
    }
  }

  // ── Estatísticas Opta por jogador do elenco ───────────────────────────────
  const statsOptaGeral = somaStatsOptaPorJogador(partidas);
  const jogadoresComOpta = listaJogadores.filter(s => (statsOptaGeral[s.jogador.id]?.partidas_com_stats ?? 0) > 0);

  // ── Técnicos ligados ao time (atual + histórico) ──────────────────────────
  const tecnicosDoTime = tecnicos.filter(t => t.time_atual === time!.id || (t.historico ?? []).some(h => h.time_id === time!.id));
  interface TecStat { tecnico: Tecnico; j: number; v: number; e: number; d: number; }
  const tecStats: TecStat[] = tecnicosDoTime.map(t => {
    let j = 0, v = 0, e = 0, d = 0;
    for (const { p, isCasa, meuPlacar, advPlacar } of jogosTime) {
      if (!tecnicosRegistrados(p, isCasa).some(r => r.tecnico_id === t.id)) continue;
      j++;
      if (meuPlacar > advPlacar) v++; else if (meuPlacar < advPlacar) d++; else e++;
    }
    return { tecnico: t, j, v, e, d };
  }).filter(t => t.j > 0).sort((a, b) => b.j - a.j);

  // ── Substituições mais comuns ──────────────────────────────────────────────
  const nomeJog = (id: string) => jogadores.find(j => j.id === id)?.nome ?? id;
  const subMap: Record<string, { sai: string; entra: string; count: number }> = {};
  for (const { p } of jogosTime) {
    for (const s of p.substituicoes) {
      if (s.time_id !== time!.id) continue;
      const key = `${s.sai_id}->${s.entra_id}`;
      if (!subMap[key]) subMap[key] = { sai: s.sai_id, entra: s.entra_id, count: 0 };
      subMap[key].count++;
    }
  }
  const substituicoesComuns = Object.values(subMap).sort((a, b) => b.count - a.count).slice(0, 10);

  // ── Árbitros mais frequentes nas partidas do time ─────────────────────────
  const arbMap: Record<string, number> = {};
  for (const { p } of jogosTime) {
    const nome = p.arbitragem?.principal?.trim();
    if (!nome) continue;
    arbMap[nome] = (arbMap[nome] ?? 0) + 1;
  }
  const arbitrosFrequentes = Object.entries(arbMap).sort((a, b) => b[1] - a[1]).slice(0, 10);

  // ── Público ────────────────────────────────────────────────────────────────
  const jogosComPublicoCasa = jogosTime.filter(j => j.isCasa && j.p.publico > 0);
  const publicoTotalCasa = jogosComPublicoCasa.reduce((s, j) => s + j.p.publico, 0);
  const mediaPublicoCasa = jogosComPublicoCasa.length > 0 ? Math.round(publicoTotalCasa / jogosComPublicoCasa.length) : 0;

  return (
    <div style={{ paddingBottom: '4rem' }}>
      {/* Hero */}
      <div style={{
        background: `linear-gradient(135deg, #0a0a0a 0%, ${time.cor_primaria || '#333333'}18 50%, #0a0a0a 100%)`,
        borderBottom: '1px solid var(--border)', padding: '2.5rem 0 2rem', marginBottom: '2rem',
      }}>
        <div className="container">
          <p style={{ fontSize: '.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.2em', fontWeight: 700, marginBottom: '.4rem' }}>
            Perfil do Time · Página não listada
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
            <EscudoTime time={time} size={64} />
            <div>
              <h1 style={{ fontSize: 'clamp(2rem,5vw,3.5rem)', lineHeight: 1 }}>{time.nome}</h1>
              <div style={{ display: 'flex', gap: '.6rem', marginTop: '.5rem', flexWrap: 'wrap', alignItems: 'center', fontSize: '.8rem', color: 'var(--text-muted)' }}>
                <span>Sigla: <strong style={{ color: 'var(--text)' }}>{time.sigla}</strong></span>
                {estadioTime && <span>· {estadioTime.nome} — {estadioTime.cidade}/{estadioTime.estado}</span>}
                {linhaTime && (
                  <span style={{ color: zonaColor[zona], fontWeight: 700 }}>
                    · {linhaTime.posicao}º colocado · {zonaLabel[zona]}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="container">

        {/* ── Classificação ──────────────────────────────────────────────────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <h2 style={sectionTitle}>📊 Classificação</h2>
          {!linhaTime ? (
            <p style={{ color: 'var(--text-muted)' }}>Nenhuma partida encerrada ainda.</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(80px,1fr))', gap: '.4rem', marginBottom: '1rem' }}>
              {[
                { l: 'Posição', v: `${linhaTime.posicao}º`, cor: zonaColor[zona] },
                { l: 'Pontos', v: linhaTime.pontos, cor: 'var(--amarelo)' },
                { l: 'Jogos', v: linhaTime.jogos, cor: 'var(--text)' },
                { l: 'Vitórias', v: linhaTime.vitorias, cor: 'var(--libertadores)' },
                { l: 'Empates', v: linhaTime.empates, cor: 'var(--text-muted)' },
                { l: 'Derrotas', v: linhaTime.derrotas, cor: 'var(--rebaixamento)' },
                { l: 'Gols Pró', v: linhaTime.gols_pro, cor: 'var(--text)' },
                { l: 'Gols Contra', v: linhaTime.gols_contra, cor: 'var(--text)' },
                { l: 'Saldo', v: linhaTime.saldo > 0 ? `+${linhaTime.saldo}` : linhaTime.saldo, cor: linhaTime.saldo >= 0 ? 'var(--libertadores)' : 'var(--rebaixamento)' },
              ].map(s => (
                <div key={s.l} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '.5rem', textAlign: 'center' }}>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem', color: s.cor, lineHeight: 1 }}>{s.v}</div>
                  <div style={{ fontSize: '.55rem', color: 'var(--text-muted)', marginTop: '.15rem', textTransform: 'uppercase', letterSpacing: '.04em' }}>{s.l}</div>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', marginBottom: '1.25rem' }}>
            <span style={{ fontSize: '.8rem', color: 'var(--text-muted)' }}>Forma recente:</span>
            {forma.length === 0 ? <span style={{ color: '#444' }}>—</span> : forma.map((r, i) => (
              <span key={i} style={{ width: 22, height: 22, borderRadius: 4, background: formaColor[r], display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#fff' }}>{r}</span>
            ))}
          </div>

          <div className="stack-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div style={card}>
              <h3 style={{ fontSize: '1.05rem', color: 'var(--verde)', marginBottom: '.6rem' }}>🏠 Como Mandante</h3>
              <p style={{ fontSize: '.82rem', color: 'var(--text-muted)' }}>
                {mandJ} jogo(s) · <strong style={{ color: 'var(--text)' }}>{mandPts} pts</strong> · {mandV} vitória(s) · saldo {mandGP - mandGC > 0 ? '+' : ''}{mandGP - mandGC}
              </p>
            </div>
            <div style={card}>
              <h3 style={{ fontSize: '1.05rem', color: 'var(--amarelo)', marginBottom: '.6rem' }}>✈️ Como Visitante</h3>
              <p style={{ fontSize: '.82rem', color: 'var(--text-muted)' }}>
                {visJ} jogo(s) · <strong style={{ color: 'var(--text)' }}>{visPts} pts</strong> · {visV} vitória(s) · saldo {visGP - visGC > 0 ? '+' : ''}{visGP - visGC}
              </p>
            </div>
          </div>
        </section>

        {/* ── Partidas (com público e árbitro) ──────────────────────────────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <h2 style={sectionTitle}>🗓️ Partidas ({jogosOrdemRecente.length})</h2>
          <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border)' }}>
            <div className="rolagem-x"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead style={{ background: 'var(--surface2)', borderBottom: '2px solid var(--verde)' }}>
                <tr>
                  {['Rodada', 'Data', 'Local', 'Adversário', 'Placar', 'Resultado', 'Estádio', 'Público', 'Árbitro'].map(h => <th key={h} style={th}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {jogosOrdemRecente.map(({ p, isCasa, adversario, meuPlacar, advPlacar, resultado, estadio }, i) => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #1a1a1a', background: i % 2 === 0 ? 'var(--surface)' : 'var(--surface2)' }}>
                    <td style={td}>{p.rodada}</td>
                    <td style={td}>{formatarData(p.data)}</td>
                    <td style={td}>{isCasa ? '🏠' : '✈️'}</td>
                    <td style={{ ...td, textAlign: 'left' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                        <EscudoTime time={adversario} size={22} /> {adversario?.nome ?? '—'}
                      </div>
                    </td>
                    <td style={{ ...td, fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem' }}>
                      <Link href={`/partida/${p.id}`} style={{ color: 'var(--text)', textDecoration: 'none', borderBottom: '1px solid var(--verde)' }}>
                        {meuPlacar} × {advPlacar}
                      </Link>
                    </td>
                    <td style={{ ...td, color: formaColor[resultado], fontWeight: 700 }}>{resultado}</td>
                    <td style={{ ...td, color: 'var(--text-muted)', fontSize: '.75rem' }}>{estadio?.nome ?? '—'}</td>
                    <td style={{ ...td, color: 'var(--text-muted)' }}>{p.publico > 0 ? p.publico.toLocaleString('pt-BR') : '—'}</td>
                    <td style={{ ...td, color: 'var(--text-muted)', fontSize: '.75rem' }}>{p.arbitragem?.principal || '—'}</td>
                  </tr>
                ))}
                {jogosOrdemRecente.length === 0 && (
                  <tr><td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Nenhuma partida encerrada.</td></tr>
                )}
              </tbody>
            </table></div>
          </div>
          {jogosComPublicoCasa.length > 0 && (
            <p style={{ fontSize: '.78rem', color: 'var(--text-muted)', marginTop: '.6rem' }}>
              Média de público como mandante: <strong style={{ color: 'var(--verde)' }}>{mediaPublicoCasa.toLocaleString('pt-BR')}</strong> ({jogosComPublicoCasa.length} jogo(s) com público registrado)
            </p>
          )}
        </section>

        {/* ── Artilharia e Assistências ─────────────────────────────────────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <div className="stack-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
            <div>
              <h2 style={sectionTitle}>⚽ Artilharia</h2>
              {artilheiros.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>Sem gols registrados.</p> : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.4rem' }}>
                  {artilheiros.map((s, i) => (
                    <div key={s.jogador.id} style={{ display: 'flex', alignItems: 'center', gap: '.6rem', padding: '.5rem .75rem', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8 }}>
                      <span style={{ fontFamily: "'Bebas Neue',sans-serif", minWidth: 26, textAlign: 'center', color: 'var(--text-muted)' }}>{medalha(i)}</span>
                      <span style={{ flex: 1, fontWeight: 600, fontSize: '.85rem' }}>{s.jogador.nome}</span>
                      <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '1.2rem', color: 'var(--amarelo)' }}>{s.gols}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h2 style={sectionTitle}>🎯 Assistências</h2>
              {assistentes.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>Sem assistências registradas.</p> : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.4rem' }}>
                  {assistentes.map((s, i) => (
                    <div key={s.jogador.id} style={{ display: 'flex', alignItems: 'center', gap: '.6rem', padding: '.5rem .75rem', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8 }}>
                      <span style={{ fontFamily: "'Bebas Neue',sans-serif", minWidth: 26, textAlign: 'center', color: 'var(--text-muted)' }}>{medalha(i)}</span>
                      <span style={{ flex: 1, fontWeight: 600, fontSize: '.85rem' }}>{s.jogador.nome}</span>
                      <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '1.2rem', color: '#60a5fa' }}>{s.assistencias}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ── Pontuação dos jogadores sobre os gols ─────────────────────────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <h2 style={sectionTitle}>⚖️ Pontuação dos Gols na Pontuação da Partida</h2>
          <p style={{ fontSize: '.72rem', color: 'var(--text-muted)', marginBottom: '1rem', maxWidth: 760 }}>
            Soma do peso de cada gol/pênalti defendido do jogador nos pontos que o resultado deu ao time (mesmo critério usado em Dados/Artilharia e Dados/Analítico).
          </p>
          {rankingPontuacao.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>Sem dados suficientes.</p> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '.4rem' }}>
              {rankingPontuacao.map((r, i) => (
                <div key={r.jogador_id} style={{ display: 'flex', alignItems: 'center', gap: '.6rem', padding: '.5rem .75rem', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8 }}>
                  <span style={{ fontFamily: "'Bebas Neue',sans-serif", minWidth: 26, textAlign: 'center', color: 'var(--text-muted)' }}>{medalha(i)}</span>
                  <span style={{ flex: 1, fontWeight: 600, fontSize: '.85rem' }}>{r.nome}</span>
                  <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '1.2rem', color: '#a78bfa' }}>
                    {r.pontuacao.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── Cartões ────────────────────────────────────────────────────────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <h2 style={sectionTitle}>🟨 Cartões</h2>
          <p style={{ fontSize: '.72rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
            No ranking de amarelos: linha em <strong style={{ color: '#f59e0b' }}>amarelo</strong> = pendurado (2, 5, 8, 11, 14, 17...) · linha em <strong style={{ color: 'var(--rebaixamento)' }}>vermelho</strong> = suspenso (3, 6, 9, 12, 15, 18...).
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem', color: '#f59e0b', marginBottom: '.6rem' }}>🟨 Ranking de Amarelos</h3>
              {rankingAmarelos.length === 0 ? <p style={{ color: 'var(--text-muted)', fontSize: '.82rem' }}>Nenhum.</p> : rankingAmarelos.map(s => {
                const suspenso = s.amarelos % 3 === 0;
                const pendurado = s.amarelos % 3 === 2;
                const bg = suspenso ? 'rgba(239,68,68,.12)' : pendurado ? 'rgba(245,158,11,.12)' : 'var(--surface2)';
                const cor = suspenso ? 'var(--rebaixamento)' : pendurado ? '#f59e0b' : 'var(--text)';
                return (
                  <div key={s.jogador.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.82rem', padding: '.35rem .6rem', background: bg, borderRadius: 6, marginBottom: '.25rem', color: cor }}>
                    <span>{s.jogador.nome}</span><strong style={{ color: cor }}>{s.amarelos}</strong>
                  </div>
                );
              })}
            </div>
            <div>
              <h3 style={{ fontSize: '1rem', color: 'var(--rebaixamento)', marginBottom: '.6rem' }}>🟥 Ranking de Vermelhos</h3>
              {rankingVermelhos.length === 0 ? <p style={{ color: 'var(--text-muted)', fontSize: '.82rem' }}>Nenhum.</p> : rankingVermelhos.map(s => (
                <div key={s.jogador.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.82rem', padding: '.35rem .6rem', background: 'var(--surface2)', borderRadius: 6, marginBottom: '.25rem' }}>
                  <span>{s.jogador.nome}</span><strong style={{ color: 'var(--rebaixamento)' }}>{s.vermelhos}</strong>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 style={{ fontSize: '1rem', color: 'var(--rebaixamento)', marginBottom: '.6rem' }}>🚫 Suspensos por Cartão Vermelho</h3>
            {suspensos.length === 0 ? <p style={{ color: 'var(--text-muted)', fontSize: '.82rem' }}>Ninguém suspenso por cartão vermelho na última rodada.</p> : suspensos.map((s, i) => (
              <div key={i} style={{ fontSize: '.82rem', padding: '.35rem .6rem', background: 'rgba(239,68,68,.08)', borderRadius: 6, marginBottom: '.25rem' }}>
                {s.nome} <span style={{ color: 'var(--rebaixamento)' }}>· {s.motivo}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ── Analítico (elenco) ────────────────────────────────────────────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <h2 style={sectionTitle}>🔬 Analítico do Elenco</h2>
          <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border)' }}>
            <div className="rolagem-x"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead style={{ background: 'var(--surface2)', borderBottom: '2px solid var(--verde)' }}>
                <tr>
                  {['Jogador', 'Pos.', 'P', 'T', 'R', 'Min', 'Gols', 'GC', 'GS', 'Ast.', '🟨', '🟥'].map(h => <th key={h} style={th}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {listaJogadores.map((s, i) => (
                  <tr key={s.jogador.id} style={{ borderBottom: '1px solid #1a1a1a', background: i % 2 === 0 ? 'var(--surface)' : 'var(--surface2)' }}>
                    <td style={{ ...td, textAlign: 'left', fontWeight: 600 }}>{s.jogador.nome}{s.jogador.numero ? ` #${s.jogador.numero}` : ''}</td>
                    <td style={td}>{posLabel[s.jogador.posicao] ?? s.jogador.posicao}</td>
                    <td style={td}>{s.partidas || '—'}</td>
                    <td style={{ ...td, color: 'var(--verde)' }}>{s.titular || '—'}</td>
                    <td style={td}>{s.reserva || '—'}</td>
                    <td style={{ ...td, fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem', color: 'var(--amarelo)' }}>{s.minutos || '—'}</td>
                    <td style={{ ...td, color: s.gols > 0 ? 'var(--libertadores)' : 'var(--text-muted)', fontWeight: s.gols > 0 ? 700 : 400 }}>{s.gols || '—'}</td>
                    <td style={{ ...td, color: s.gols_contra > 0 ? 'var(--rebaixamento)' : 'var(--text-muted)' }}>{s.gols_contra || '—'}</td>
                    <td style={{ ...td, color: s.jogador.posicao === 'GOL' ? (s.gols_sofridos > 0 ? 'var(--rebaixamento)' : 'var(--libertadores)') : 'var(--text-muted)' }}>
                      {s.jogador.posicao === 'GOL' ? s.gols_sofridos : '—'}
                    </td>
                    <td style={{ ...td, color: s.assistencias > 0 ? '#60a5fa' : 'var(--text-muted)' }}>{s.assistencias || '—'}</td>
                    <td style={{ ...td, color: s.amarelos > 0 ? '#f59e0b' : 'var(--text-muted)' }}>{s.amarelos || '—'}</td>
                    <td style={{ ...td, color: s.vermelhos > 0 ? 'var(--rebaixamento)' : 'var(--text-muted)' }}>{s.vermelhos || '—'}</td>
                  </tr>
                ))}
                {listaJogadores.length === 0 && (
                  <tr><td colSpan={12} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Nenhum jogador no elenco atual.</td></tr>
                )}
              </tbody>
            </table></div>
          </div>
        </section>

        {/* ── Analítico: jogadores que já saíram do time (bloco separado) ────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <h2 style={sectionTitle}>🚪 Analítico — Jogadores que já Saíram</h2>
          <p style={{ fontSize: '.72rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
            Jogadores que defenderam o time em algum momento da temporada mas não fazem mais parte do elenco atual. Estatísticas somam apenas as partidas em que jogaram por este time.
          </p>
          <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border)' }}>
            <div className="rolagem-x"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead style={{ background: 'var(--surface2)', borderBottom: '2px solid var(--verde)' }}>
                <tr>
                  {['Jogador', 'Pos.', 'Destino atual', 'P', 'T', 'R', 'Min', 'Gols', 'GC', 'GS', 'Ast.', '🟨', '🟥'].map(h => <th key={h} style={th}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {listaExJogadores.length === 0 ? (
                  <tr><td colSpan={13} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Nenhum ex-jogador com partidas registradas por este time.</td></tr>
                ) : listaExJogadores.map((s, i) => (
                  <tr key={s.jogador.id} style={{ borderBottom: '1px solid #1a1a1a', background: i % 2 === 0 ? 'var(--surface)' : 'var(--surface2)' }}>
                    <td style={{ ...td, textAlign: 'left', fontWeight: 600 }}>{s.jogador.nome}</td>
                    <td style={td}>{posLabel[s.jogador.posicao] ?? s.jogador.posicao}</td>
                    <td style={{ ...td, color: 'var(--text-muted)', fontSize: '.78rem' }}>{nomeDestino(s.jogador) ?? '—'}</td>
                    <td style={td}>{s.partidas || '—'}</td>
                    <td style={{ ...td, color: 'var(--verde)' }}>{s.titular || '—'}</td>
                    <td style={td}>{s.reserva || '—'}</td>
                    <td style={{ ...td, fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem', color: 'var(--amarelo)' }}>{s.minutos || '—'}</td>
                    <td style={{ ...td, color: s.gols > 0 ? 'var(--libertadores)' : 'var(--text-muted)', fontWeight: s.gols > 0 ? 700 : 400 }}>{s.gols || '—'}</td>
                    <td style={{ ...td, color: s.gols_contra > 0 ? 'var(--rebaixamento)' : 'var(--text-muted)' }}>{s.gols_contra || '—'}</td>
                    <td style={{ ...td, color: s.jogador.posicao === 'GOL' ? (s.gols_sofridos > 0 ? 'var(--rebaixamento)' : 'var(--libertadores)') : 'var(--text-muted)' }}>
                      {s.jogador.posicao === 'GOL' ? s.gols_sofridos : '—'}
                    </td>
                    <td style={{ ...td, color: s.assistencias > 0 ? '#60a5fa' : 'var(--text-muted)' }}>{s.assistencias || '—'}</td>
                    <td style={{ ...td, color: s.amarelos > 0 ? '#f59e0b' : 'var(--text-muted)' }}>{s.amarelos || '—'}</td>
                    <td style={{ ...td, color: s.vermelhos > 0 ? 'var(--rebaixamento)' : 'var(--text-muted)' }}>{s.vermelhos || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
        </section>

        {/* ── Estatísticas Opta ─────────────────────────────────────────────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <h2 style={sectionTitle}>📈 Estatísticas (Opta)</h2>
          <p style={{ fontSize: '.72rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
            Soma das estatísticas lançadas na aba &quot;Stats&quot; de cada partida encerrada. Só entram jogadores com ao menos uma partida com estatística registrada.
          </p>
          <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border)' }}>
            <div className="rolagem-x"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead style={{ background: 'var(--surface2)', borderBottom: '2px solid var(--verde)' }}>
                <tr>
                  {['Jogador', 'Jogos c/ Stats', 'S', 'SoT', 'SB', 'P', 'C', 'Crn', 'Tk', 'Off', 'FC', 'FS', 'Sav'].map(h => <th key={h} style={th}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {jogadoresComOpta.length === 0 ? (
                  <tr><td colSpan={13} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Nenhuma estatística Opta lançada para o elenco.</td></tr>
                ) : jogadoresComOpta.map((s, i) => {
                  const o = statsOptaGeral[s.jogador.id];
                  return (
                    <tr key={s.jogador.id} style={{ borderBottom: '1px solid #1a1a1a', background: i % 2 === 0 ? 'var(--surface)' : 'var(--surface2)' }}>
                      <td style={{ ...td, textAlign: 'left', fontWeight: 600 }}>{s.jogador.nome}</td>
                      <td style={{ ...td, color: 'var(--amarelo)' }}>{o.partidas_com_stats}</td>
                      <td style={td}>{o.S || '—'}</td>
                      <td style={td}>{o.SoT || '—'}</td>
                      <td style={td}>{o.SB || '—'}</td>
                      <td style={{ ...td, fontWeight: 600 }}>{o.P || '—'}</td>
                      <td style={td}>{o.C || '—'}</td>
                      <td style={td}>{o.Crn || '—'}</td>
                      <td style={td}>{o.Tk || '—'}</td>
                      <td style={td}>{o.Off || '—'}</td>
                      <td style={td}>{o.FC || '—'}</td>
                      <td style={td}>{o.FS || '—'}</td>
                      <td style={{ ...td, color: o.Sav > 0 ? 'var(--verde)' : 'var(--text-muted)', fontWeight: o.Sav > 0 ? 700 : 400 }}>{o.Sav || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </div>
        </section>

        {/* ── Melhor Time da Temporada ────────────────────────────────────────── */}
        {bestTeam ? (
          <section style={{ marginBottom: '2.5rem' }}>
            <h2 style={sectionTitle}>⭐ Melhor Time da Temporada</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
              <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '1.5rem', color: corTimeTexto, letterSpacing: '.08em' }}>
                {formacaoBestTeam}
              </span>
              <div style={{ fontSize: '.75rem', color: 'var(--text-muted)' }}>
                <div>Goleiro: menor média de gols sofridos · Demais: nota de 4 métricas (25% cada) — jogo limpo, gols + assistências, titularidade e 1 métrica da posição</div>
                {bestTeam.lateraisNoMeio && (
                  <div style={{ color: '#22c55e', marginTop: '.2rem' }}>
                    ↳ Laterais não encontrados nos top-5 da defesa — incluídos no meio-campo
                  </div>
                )}
              </div>
            </div>

            <div style={{ background: 'var(--surface)', border: `1px solid ${corTime}33`, borderRadius: 12, padding: '1.5rem', position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', top: 0, right: 0, width: 220, height: 220, background: `${corTime}06`, borderRadius: '50%', transform: 'translate(70px,-70px)', pointerEvents: 'none' }} />

              <FieldRow label="Goleiro" cor="#f59e0b" players={bestTeam.goleiro ? [{ jogador: bestTeam.goleiro, role: 'GOL' }] : []} />
              <FieldRow label={`Defesa (${bestTeam.nDef})`} cor="#3b82f6" players={bestTeam.defesa} />
              <FieldRow
                label={bestTeam.lateraisNoMeio ? `Meio-campo com Laterais (${bestTeam.nMei})` : `Meio-campo (${bestTeam.nMei})`}
                cor={bestTeam.lateraisNoMeio ? '#22c55e' : '#8b5cf6'}
                players={bestTeam.meios}
              />
              {bestTeam.ataque.length > 0 && (
                <FieldRow label={`Ataque (${bestTeam.nAta})`} cor="#ef4444" players={bestTeam.ataque} />
              )}

              <div style={{ marginTop: '1rem', paddingTop: '.75rem', borderTop: '1px solid var(--border)', display: 'flex', gap: '1.25rem', flexWrap: 'wrap', fontSize: '.67rem', color: 'var(--text-muted)' }}>
                <span><strong style={{ color: 'var(--text)' }}>j</strong> Partidas disputadas</span>
                <span><strong style={{ color: 'var(--amarelo)' }}>&apos;</strong> Minutos em campo</span>
                <span><strong style={{ color: '#22c55e' }}>⚽</strong> Gols marcados</span>
                <span><strong style={{ color: '#f59e0b' }}>GOL</strong> min/gol sofrido (∞ = nenhum gol sofrido)</span>
                <span>Defesa 3 ZAG ou LD+2ZAG+LE · Meio 3–5 · Ataque 1–3</span>
              </div>
            </div>
          </section>
        ) : (
          <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem', background: 'var(--surface)', borderRadius: 10, border: '1px solid var(--border)', fontSize: '.85rem', marginBottom: '2.5rem' }}>
            Nenhuma partida encerrada com jogadores deste time para montar o melhor time.
          </div>
        )}

        {/* ── Ciclos de Minutos dos Goleiros ─────────────────────────────────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <h2 style={sectionTitle}>🧤 Ciclos de Minutos dos Goleiros</h2>
          <p style={{ fontSize: '.72rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
            Ciclo atual = minutos sem sofrer gol desde o último gol sofrido (em aberto). Maior ciclo = recorde pessoal, considerando só as partidas deste time.
          </p>
          {ciclosGoleiros.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>Nenhum goleiro do elenco com partidas registradas.</p>
          ) : (
            <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border)' }}>
              <div className="rolagem-x"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={{ background: 'var(--surface2)', borderBottom: '2px solid var(--verde)' }}>
                  <tr>{['Goleiro', 'Partidas', 'Total de Minutos', 'Ciclo Atual', 'Maior Ciclo'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {ciclosGoleiros.map((c, i) => (
                    <tr key={c.jogador.id} style={{ borderBottom: '1px solid #1a1a1a', background: i % 2 === 0 ? 'var(--surface)' : 'var(--surface2)' }}>
                      <td style={{ ...td, textAlign: 'left', fontWeight: 600 }}>{c.jogador.nome}</td>
                      <td style={td}>{c.totalPartidas}</td>
                      <td style={{ ...td, color: '#60a5fa', fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem' }}>{c.totalMinutos}&apos;</td>
                      <td style={{ ...td, color: c.cicloAtual === 0 ? 'var(--rebaixamento)' : 'var(--verde)', fontFamily: "'Bebas Neue',sans-serif", fontSize: '1.05rem' }}>{c.cicloAtual}&apos;</td>
                      <td style={{ ...td, color: 'var(--amarelo)', fontFamily: "'Bebas Neue',sans-serif", fontSize: '1.05rem' }}>{c.maiorCiclo}&apos;</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </div>
          )}
        </section>

        {/* ── Técnicos ──────────────────────────────────────────────────────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <h2 style={sectionTitle}>🧑‍💼 Técnicos</h2>
          {tecStats.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>Nenhum técnico com partidas registradas por este time.</p> : (
            <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border)' }}>
              <div className="rolagem-x"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={{ background: 'var(--surface2)', borderBottom: '2px solid var(--verde)' }}>
                  <tr>{['Técnico', 'Status', 'J', 'V', 'E', 'D', 'Aproveitamento'].map(h => <th key={h} style={th}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {tecStats.map((r, i) => {
                    const aprov = r.j > 0 ? Math.round((r.v * 3 + r.e) / (r.j * 3) * 100) : 0;
                    return (
                      <tr key={r.tecnico.id} style={{ borderBottom: '1px solid #1a1a1a', background: i % 2 === 0 ? 'var(--surface)' : 'var(--surface2)' }}>
                        <td style={{ ...td, textAlign: 'left', fontWeight: 600 }}>{r.tecnico.nome}</td>
                        <td style={td}>{r.tecnico.time_atual === time!.id ? <span style={{ color: 'var(--verde)' }}>Atual</span> : <span style={{ color: 'var(--text-muted)' }}>Passagem anterior</span>}</td>
                        <td style={td}>{r.j}</td>
                        <td style={{ ...td, color: 'var(--libertadores)' }}>{r.v}</td>
                        <td style={td}>{r.e}</td>
                        <td style={{ ...td, color: 'var(--rebaixamento)' }}>{r.d}</td>
                        <td style={{ ...td, fontWeight: 700, color: aprov >= 60 ? 'var(--libertadores)' : aprov >= 40 ? '#f59e0b' : 'var(--rebaixamento)' }}>{aprov}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            </div>
          )}
        </section>

        {/* ── Substituições mais comuns ─────────────────────────────────────── */}
        <section style={{ marginBottom: '2.5rem' }}>
          <h2 style={sectionTitle}>🔄 Substituições Mais Comuns</h2>
          {substituicoesComuns.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>Nenhuma substituição registrada.</p> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '.4rem' }}>
              {substituicoesComuns.map((s, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '.6rem', padding: '.5rem .75rem', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8 }}>
                  <span style={{ fontFamily: "'Bebas Neue',sans-serif", minWidth: 26, textAlign: 'center', color: 'var(--text-muted)' }}>{i + 1}º</span>
                  <span style={{ color: '#ef4444', fontWeight: 600 }}>↓ {nomeJog(s.sai)}</span>
                  <span style={{ color: 'var(--text-muted)' }}>/</span>
                  <span style={{ color: '#22c55e', fontWeight: 600 }}>↑ {nomeJog(s.entra)}</span>
                  <span style={{ marginLeft: 'auto', fontFamily: "'Bebas Neue',sans-serif", fontSize: '1.1rem', color: 'var(--amarelo)' }}>{s.count}×</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── Árbitros ──────────────────────────────────────────────────────── */}
        <section style={{ marginBottom: '1rem' }}>
          <h2 style={sectionTitle}>🟢 Árbitros Mais Frequentes</h2>
          <p style={{ fontSize: '.72rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
            Árbitros principais que mais apitaram partidas deste time. A equipe de arbitragem completa (assistentes, 4º árbitro, VAR) de cada jogo aparece na tabela de Partidas acima e na página de cada partida.
          </p>
          {arbitrosFrequentes.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>Nenhum árbitro registrado.</p> : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem' }}>
              {arbitrosFrequentes.map(([nome, count]) => (
                <Link key={nome} href={`/dados/arbitros/${encodeURIComponent(nome)}`} style={{
                  display: 'flex', alignItems: 'center', gap: '.5rem', textDecoration: 'none',
                  background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '.5rem .85rem',
                }}>
                  <span style={{ color: 'var(--text)', fontSize: '.85rem' }}>{nome}</span>
                  <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem', color: 'var(--verde)' }}>{count}j</span>
                </Link>
              ))}
            </div>
          )}
        </section>

      </div>
    </div>
  );
}
