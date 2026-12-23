// Client-safe Supabase calls — importável em Client Components ('use client')
import { getBrowserClient } from './authClient';
import { Estadio, Time, Jogador, Partida, Temporada, TemporadaTime, Tecnico, TemporadaJogador, TemporadaTecnico } from './types';
import { COOKIE_TEMPORADA, COOKIE_DIVISAO, ANO_PADRAO } from './utils';

// Cliente único do navegador: leva o login do editor, que as regras do banco (RLS) exigem para gravar.
function getClient() {
  return getBrowserClient();
}

// ── Estádios ──────────────────────────────────────────────
export async function clientGetEstadios(): Promise<Estadio[]> {
  const { data, error } = await getClient().from('estadios').select('*').order('nome');
  if (error) throw error;
  return data as Estadio[];
}

export async function clientUpsertEstadio(estadio: Partial<Estadio> & { id: string }): Promise<Estadio> {
  const { data, error } = await getClient().from('estadios').upsert(estadio).select().single();
  if (error) throw error;
  return data as Estadio;
}

export async function clientDeleteEstadio(id: string): Promise<void> {
  const { error } = await getClient().from('estadios').delete().eq('id', id);
  if (error) throw error;
}

// ── Times ─────────────────────────────────────────────────
// Retorna apenas times reais — nunca 'outros' (pseudo-id para jogadores inativos)
export async function clientGetTimes(): Promise<Time[]> {
  const { data, error } = await getClient().from('times').select('*').order('nome');
  if (error) throw error;
  return (data as Time[]).filter(t => t.id !== 'outros');
}

// ── Jogadores ─────────────────────────────────────────────
// Lê todas as linhas de uma tabela de vínculo da temporada (o Supabase limita cada resposta a 1000).
async function selecionarTudoTemporada<T>(tabela: string, ano: number): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await getClient().from(tabela).select('*').eq('temporada', ano).range(de, de + 999);
    if (error) throw error;
    linhas.push(...(data as T[]));
    if (!data || data.length < 1000) break;
  }
  return linhas;
}

export async function clientGetTemporadaJogadores(ano: number): Promise<TemporadaJogador[]> {
  return selecionarTudoTemporada<TemporadaJogador>('temporada_jogadores', ano);
}

export async function clientGetTemporadaTecnicos(ano: number): Promise<TemporadaTecnico[]> {
  return selecionarTudoTemporada<TemporadaTecnico>('temporada_tecnicos', ano);
}

// Mesma regra do servidor (lib/data.ts): time do jogador na temporada, só se confirmado.
// Sem nenhum vínculo cadastrado na temporada, vale o cadastro geral.
export async function clientGetJogadores(temporada?: number): Promise<Jogador[]> {
  const ano = temporada ?? await clientTemporadaSelecionada();
  const [{ data, error }, linhas] = await Promise.all([
    getClient().from('jogadores').select('*').order('nome'),
    clientGetTemporadaJogadores(ano),
  ]);
  if (error) throw error;
  if (linhas.length === 0) return data as Jogador[];
  const porId = new Map(linhas.map(l => [l.jogador_id, l]));
  return (data as Jogador[]).map(j => {
    const l = porId.get(j.id);
    return { ...j, time_atual: l?.confirmado ? (l.time_id ?? 'outros') : 'outros' };
  });
}

// Grava o vínculo do jogador com um time na temporada (e a confirmação).
export async function clientSetJogadorTemporada(ano: number, jogadorId: string, timeId: string | null, confirmado = true): Promise<void> {
  const { error } = await getClient().from('temporada_jogadores')
    .upsert({ temporada: ano, jogador_id: jogadorId, time_id: timeId, confirmado });
  if (error) throw error;
}

export async function clientSetTecnicoTemporada(ano: number, tecnicoId: string, timeId: string | null, confirmado = true): Promise<void> {
  const { error } = await getClient().from('temporada_tecnicos')
    .upsert({ temporada: ano, tecnico_id: tecnicoId, time_id: timeId, confirmado });
  if (error) throw error;
}

// Confirma vários de uma vez (botão "confirmar todos do time").
export async function clientConfirmarJogadores(ano: number, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await getClient().from('temporada_jogadores')
    .update({ confirmado: true }).eq('temporada', ano).in('jogador_id', ids);
  if (error) throw error;
}

export async function clientConfirmarTecnicos(ano: number, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await getClient().from('temporada_tecnicos')
    .update({ confirmado: true }).eq('temporada', ano).in('tecnico_id', ids);
  if (error) throw error;
}

export async function clientUpsertJogador(jogador: Partial<Jogador> & { id: string }): Promise<Jogador> {
  const { data, error } = await getClient().from('jogadores').upsert(jogador).select().single();
  if (error) throw error;
  return data as Jogador;
}

export async function clientDeleteJogador(id: string): Promise<void> {
  const { error } = await getClient().from('jogadores').delete().eq('id', id);
  if (error) throw error;
}

// ── Partidas ──────────────────────────────────────────────
// ── Temporadas ────────────────────────────────────────────
export async function clientGetTemporadas(): Promise<Temporada[]> {
  const { data, error } = await getClient().from('temporadas').select('ano, atual').order('ano', { ascending: false });
  if (error || !data || data.length === 0) return [{ ano: ANO_PADRAO, atual: true }];
  return data as Temporada[];
}

// Temporada escolhida no seletor do menu (cookie); senão, a marcada como atual.
export async function clientTemporadaSelecionada(): Promise<number> {
  const lista = await clientGetTemporadas();
  const m = document.cookie.match(new RegExp(`(?:^|; )${COOKIE_TEMPORADA}=(\\d+)`));
  const v = m ? Number(m[1]) : NaN;
  if (lista.some(t => t.ano === v)) return v;
  return (lista.find(t => t.atual) ?? lista[0]).ano;
}

export function definirTemporadaCookie(ano: number) {
  document.cookie = `${COOKIE_TEMPORADA}=${ano}; path=/; max-age=31536000; samesite=lax`;
}

// ── Divisões e times da temporada ─────────────────────────
export async function clientGetTemporadaTimes(ano: number): Promise<TemporadaTime[]> {
  const { data, error } = await getClient().from('temporada_times').select('temporada, time_id, divisao').eq('temporada', ano);
  if (error) throw error;
  return data as TemporadaTime[];
}

export async function clientDivisoesDaTemporada(ano: number): Promise<number[]> {
  try {
    const l = await clientGetTemporadaTimes(ano);
    const d = Array.from(new Set(l.map(r => r.divisao))).sort((a, b) => a - b);
    return d.length ? d : [1];
  } catch { return [1]; }
}

// Divisão escolhida no seletor do menu (cookie), validada contra a temporada.
export async function clientDivisaoSelecionada(ano: number): Promise<number> {
  const divs = await clientDivisoesDaTemporada(ano);
  const m = document.cookie.match(new RegExp(`(?:^|; )${COOKIE_DIVISAO}=(\\d+)`));
  const v = m ? Number(m[1]) : NaN;
  return divs.includes(v) ? v : divs[0];
}

export function definirDivisaoCookie(divisao: number) {
  document.cookie = `${COOKIE_DIVISAO}=${divisao}; path=/; max-age=31536000; samesite=lax`;
}

// Define a divisão do time na temporada; `null` retira o time da temporada.
export async function clientSetDivisaoTime(ano: number, timeId: string, divisao: number | null): Promise<void> {
  const c = getClient();
  if (divisao === null) {
    const { error } = await c.from('temporada_times').delete().eq('temporada', ano).eq('time_id', timeId);
    if (error) throw error;
    return;
  }
  const { error } = await c.from('temporada_times').upsert({ temporada: ano, time_id: timeId, divisao });
  if (error) throw error;
}

export async function clientUpsertTime(time: Partial<Time> & { id: string }): Promise<Time> {
  const { data, error } = await getClient().from('times').upsert(time).select().single();
  if (error) throw error;
  return data as Time;
}

export async function clientDeleteTime(id: string): Promise<void> {
  const { error } = await getClient().from('times').delete().eq('id', id);
  if (error) throw error;
}

export async function clientCriarTemporada(ano: number, configBase: unknown): Promise<void> {
  const c = getClient();
  // Os times da temporada anterior mais recente servem de ponto de partida (ajuste subidas/descidas em Admin/Times)
  const { data: anteriores } = await c.from('temporadas').select('ano').lt('ano', ano).order('ano', { ascending: false }).limit(1);
  const { error } = await c.from('temporadas').insert({ ano, atual: false });
  if (error) throw error;
  if (anteriores && anteriores.length > 0) {
    const { data: tt } = await c.from('temporada_times').select('time_id, divisao').eq('temporada', anteriores[0].ano);
    if (tt && tt.length > 0) {
      const { error: e3 } = await c.from('temporada_times').insert(tt.map(r => ({ temporada: ano, time_id: r.time_id, divisao: r.divisao })));
      if (e3) throw e3;
    }
    // Elenco e comissão: copiados da temporada anterior como PENDENTES — cada um precisa ser
    // confirmado em Admin/Elenco antes de valer na temporada nova.
    for (const [tabela, chave] of [['temporada_jogadores', 'jogador_id'], ['temporada_tecnicos', 'tecnico_id']] as const) {
      const antigos = await selecionarTudoTemporada<Record<string, unknown>>(tabela, anteriores[0].ano);
      for (let i = 0; i < antigos.length; i += 500) {
        const lote = antigos.slice(i, i + 500).map(r => ({ temporada: ano, [chave]: r[chave], time_id: r.time_id, confirmado: false }));
        const { error: e4 } = await c.from(tabela).insert(lote);
        if (e4) throw e4;
      }
    }
  }
  const { error: e2 } = await c.from('configuracoes').upsert({ chave: `classificacao:${ano}`, valor: configBase });
  if (e2) throw e2;
}

export async function clientDefinirTemporadaAtual(ano: number): Promise<void> {
  const c = getClient();
  const { error } = await c.from('temporadas').update({ atual: false }).neq('ano', ano);
  if (error) throw error;
  const { error: e2 } = await c.from('temporadas').update({ atual: true }).eq('ano', ano);
  if (e2) throw e2;
}

export async function clientGetPartidas(temporada?: number, divisao?: number): Promise<Partida[]> {
  const ano = temporada ?? await clientTemporadaSelecionada();
  const div = divisao ?? await clientDivisaoSelecionada(ano);
  const { data, error } = await getClient().from('partidas').select('*').eq('temporada', ano).eq('divisao', div).order('rodada').order('data');
  if (error) throw error;
  return data as Partida[];
}

export async function clientGetPartida(id: string): Promise<Partida | null> {
  const { data, error } = await getClient().from('partidas').select('*').eq('id', id).single();
  if (error) return null;
  return data as Partida;
}

export async function clientUpsertPartida(partida: Partial<Partida> & { id: string }): Promise<Partida> {
  const { data, error } = await getClient().from('partidas').upsert(partida).select().single();
  if (error) throw error;
  return data as Partida;
}

export async function clientDeletePartida(id: string): Promise<void> {
  const { error } = await getClient().from('partidas').delete().eq('id', id);
  if (error) throw error;
}

// ── Técnicos ──────────────────────────────────────────────
export async function clientGetTecnicos(temporada?: number): Promise<Tecnico[]> {
  const ano = temporada ?? await clientTemporadaSelecionada();
  const [{ data, error }, linhas] = await Promise.all([
    getClient().from('tecnicos').select('*').order('nome'),
    clientGetTemporadaTecnicos(ano),
  ]);
  if (error) throw error;
  const tecnicos = data as Tecnico[];
  if (linhas.length === 0) return tecnicos;
  const porId = new Map(linhas.map(l => [l.tecnico_id, l]));
  return tecnicos.map(t => {
    const l = porId.get(t.id);
    const timeId = l?.confirmado ? l.time_id : null;
    return { ...t, time_atual: timeId, ativo: !!timeId };
  });
}

export async function clientUpsertTecnico(tecnico: Partial<import('./types').Tecnico> & { id: string }): Promise<import('./types').Tecnico> {
  const { data, error } = await getClient().from('tecnicos').upsert(tecnico).select().single();
  if (error) throw error;
  return data as import('./types').Tecnico;
}

export async function clientDeleteTecnico(id: string): Promise<void> {
  const { error } = await getClient().from('tecnicos').delete().eq('id', id);
  if (error) throw error;
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
