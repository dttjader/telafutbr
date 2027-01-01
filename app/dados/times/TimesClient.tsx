'use client';
import { useState, useMemo, useEffect } from 'react';
import { EscudoTime } from '@/components/EscudoTime';
import { Time, Jogador } from '@/lib/types';
import { idadeJogador } from '@/lib/utils';
import { OptaMelhorTime } from '@/lib/melhorTime';
import { calcBestTeam } from '@/lib/melhorTimeCalc';

interface JogadorStats {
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

interface JogadorComStats extends Jogador {
  stats: JogadorStats;
  transferencias_aqui?: { time_id: string; data: string }[];
  origem?: string | null;
  destino?: string | null;
  dataDestino?: string | null;
}

interface JogoPublico {
  rodada: number;
  data: string;
  adversario: string;
  placar_casa: number;
  placar_visitante: number;
  publico: number;
}

interface TimeData {
  time: Time;
  publicoCasa: {
    total: number;
    jogos: number;
    jogosLista: JogoPublico[];
    porEstadio: Record<string, { total: number; jogos: number; nome: string }>;
  };
  publicoVisitante: { total: number; jogos: number };
  totalMinutos: number;
  ativos: JogadorComStats[];
  foramEmbora: JogadorComStats[];
  vieram: JogadorComStats[];
}

interface Props {
  timesData: TimeData[];
}

const SUB_POS_LABEL: Record<string, string> = {
  GOL: 'GOL', ZAG: 'ZAG', LD: 'LD', LE: 'LE',
  VOL: 'VOL', MC: 'MC', MO: 'MO', CA: 'CA', PD: 'PD', PE: 'PE',
};

function fmt(n: number) { return n.toLocaleString('pt-BR'); }

function formatData(d: string | null | undefined) {
  if (!d) return '—';
  const partes = d.split('-');
  if (partes.length !== 3) return d;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function posColor(posicao: string): string {
  const m: Record<string, string> = {
    GOL: '#f59e0b', ZAG: '#3b82f6', LAT: '#22c55e',
    VOL: '#8b5cf6', MEI: '#ec4899', ATA: '#ef4444',
  };
  return m[posicao] ?? '#888';
}

// Retorna uma cor de texto/número visível contra o fundo escuro do site.
// Times cuja cor principal é preta (ou muito próxima disso) ficariam com o
// mesmo tom do fundo e o conteúdo desapareceria — nesses casos, usamos branco.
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

// ─────────────────────────────────────────────────────────────────────────────
// LÓGICA DO MELHOR TIME
// ─────────────────────────────────────────────────────────────────────────────


// ─────────────────────────────────────────────────────────────────────────────
// CARTÃO DE JOGADOR — Melhor Time
// ─────────────────────────────────────────────────────────────────────────────

function BestPlayerCard({
  jogador, role, cor,
}: {
  jogador: JogadorComStats | null;
  role: string;
  cor: string;
}) {
  if (!jogador) return (
    <div style={{
      background: 'var(--surface2)', border: '1px dashed var(--border)',
      borderRadius: 8, padding: '.6rem .75rem', textAlign: 'center', flex: 1, minWidth: 88,
    }}>
      <div style={{ fontSize: '.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '.3rem' }}>{role}</div>
      <div style={{ fontSize: '.75rem', color: '#444' }}>—</div>
    </div>
  );

  const minVal = jogador.stats.minutos;
  const gs = jogador.posicao === 'GOL'
    ? (jogador.stats.gols_sofridos > 0
        ? `${Math.round(minVal / jogador.stats.gols_sofridos)}'∕gol`
        : '∞ min/gol')
    : null;
  const temGols = jogador.stats.gols > 0;
  const temAmarelo = jogador.stats.cartoes_amarelos > 0;
  const temVermelho = jogador.stats.cartoes_vermelhos > 0;

  return (
    <div style={{
      background: `${cor}12`, border: `1px solid ${cor}30`,
      borderRadius: 8, padding: '.65rem .75rem', textAlign: 'center',
      flex: 1, minWidth: 110,
    }}>
      <div style={{
        fontSize: '.58rem', color: cor,
        textTransform: 'uppercase', fontWeight: 700,
        letterSpacing: '.07em', marginBottom: '.2rem',
      }}>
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
      {gs && (
        <div style={{ fontSize: '.62rem', color: cor, marginTop: '.15rem', fontWeight: 600 }}>{gs}</div>
      )}
      {!gs && (
        <div style={{ display: 'flex', gap: '.3rem', justifyContent: 'center', marginTop: '.25rem', flexWrap: 'wrap' }}>
          {temGols && (
            <span style={{ fontSize: '.62rem', color: '#22c55e', fontWeight: 600 }}>⚽{jogador.stats.gols}</span>
          )}
          {temAmarelo && (
            <span style={{ fontSize: '.62rem', color: '#f59e0b', fontWeight: 600 }}>🟨{jogador.stats.cartoes_amarelos}</span>
          )}
          {temVermelho && (
            <span style={{ fontSize: '.62rem', color: '#ef4444', fontWeight: 600 }}>🟥{jogador.stats.cartoes_vermelhos}</span>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LINHA DO CAMPO (linha horizontal de cartões)
// ─────────────────────────────────────────────────────────────────────────────

function FieldRow({
  label, cor, players,
}: {
  label: string;
  cor: string;
  players: { jogador: JogadorComStats | null; role: string }[];
}) {
  if (players.length === 0) return null;
  return (
    <div style={{ marginBottom: '1rem' }}>
      <div style={{
        fontSize: '.63rem', color: cor,
        textTransform: 'uppercase', letterSpacing: '.1em',
        fontWeight: 700, marginBottom: '.4rem',
      }}>
        {label}
      </div>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
        {players.map((p, i) => (
          <BestPlayerCard key={p.jogador?.id ?? i} jogador={p.jogador} role={p.role} cor={cor} />
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPONENTE PRINCIPAL
// ─────────────────────────────────────────────────────────────────────────────

export function TimesClient({ timesData }: Props) {
  const [selectedTimeId, setSelectedTimeId] = useState<string>(timesData[0]?.time.id ?? '');
  const [abaJog, setAbaJog] = useState<'ativos' | 'vieram' | 'foramEmbora'>('ativos');
  const [jogosAbertos, setJogosAbertos] = useState(false);

  // Resetar estado ao mudar de time
  useEffect(() => {
    setJogosAbertos(false);
    setAbaJog('ativos');
  }, [selectedTimeId]);

  const data = useMemo(
    () => timesData.find(d => d.time.id === selectedTimeId) ?? null,
    [timesData, selectedTimeId],
  );

  const mediaCasa = data && data.publicoCasa.jogos > 0
    ? Math.round(data.publicoCasa.total / data.publicoCasa.jogos) : null;
  const mediaVisitante = data && data.publicoVisitante.jogos > 0
    ? Math.round(data.publicoVisitante.total / data.publicoVisitante.jogos) : null;

  const bestTeam = useMemo(() => {
    if (!data || data.ativos.every(j => j.stats.partidas === 0)) return null;
    return calcBestTeam(data.ativos, data.totalMinutos);
  }, [data]);

  if (!data) return (
    <div className="container" style={{ paddingTop: '3rem', color: 'var(--text-muted)', textAlign: 'center' }}>
      Nenhum time encontrado.
    </div>
  );

  const { time, publicoCasa, publicoVisitante, totalMinutos, ativos, foramEmbora, vieram } = data;
  const corTime = time.cor_primaria;
  // Cor usada especificamente em textos e números — se corTime for preta (ou muito
  // próxima disso), usamos branco para não sumir contra o fundo escuro do site.
  const corTimeTexto = corTextoVisivel(corTime);
  const estadiosList = Object.values(publicoCasa.porEstadio).sort((a, b) => b.jogos - a.jogos);
  const jogadoresExibidos = abaJog === 'ativos' ? ativos : abaJog === 'vieram' ? vieram : foramEmbora;

  const tabStyle = (ativo: boolean): React.CSSProperties => ({
    padding: '.35rem .8rem',
    fontFamily: "'Bebas Neue',sans-serif",
    fontSize: '.9rem',
    letterSpacing: '.05em',
    borderRadius: 6,
    border: `1px solid ${ativo ? corTime : 'var(--border)'}`,
    background: ativo ? `${corTime}18` : 'transparent',
    color: ativo ? corTimeTexto : 'var(--text-muted)',
    cursor: 'pointer',
    transition: 'all .15s',
  });

  // Formação em texto ex "4-4-2"
  const formacao = bestTeam
    ? `1-${bestTeam.nDef}-${bestTeam.nMei}-${bestTeam.nAta}`
    : '';

  // Colunas extras (à direita das estatísticas) que variam por aba
  const colunasExtras: string[] =
    abaJog === 'ativos' ? ['Desde', 'Últ. Jogo'] :
    abaJog === 'vieram' ? ['Chegou', 'Origem'] :
    ['Foi em', 'Destino'];

  return (
    <div style={{ paddingBottom: '4rem' }}>

      {/* ── Hero ─────────────────────────────────────────────────────────────── */}
      <div style={{
        background: `linear-gradient(135deg, #0a0a0a 0%, ${corTime}18 50%, #0a0a0a 100%)`,
        borderBottom: '1px solid var(--border)',
        padding: '2.5rem 0 2rem',
        marginBottom: '2rem',
      }}>
        <div className="container">
          <p style={{ fontSize: '.75rem', color: corTimeTexto, textTransform: 'uppercase', letterSpacing: '.2em', fontWeight: 700, marginBottom: '.4rem' }}>
            Perfil do Time
          </p>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
            <EscudoTime time={time} size={64} />
            <div style={{ flex: 1 }}>
              <h1 style={{ fontSize: 'clamp(2rem,5vw,3.5rem)', lineHeight: 1 }}>{time.nome}</h1>
              <div style={{ marginTop: '.75rem' }}>
                <select
                  value={selectedTimeId}
                  onChange={e => setSelectedTimeId(e.target.value)}
                  style={{
                    background: 'var(--surface2)', border: '1px solid var(--border)',
                    borderRadius: 8, color: 'var(--text)', padding: '.45rem .85rem',
                    fontSize: '.9rem', fontFamily: 'Barlow, sans-serif', cursor: 'pointer',
                  }}
                >
                  {timesData.map(d => (
                    <option key={d.time.id} value={d.time.id}>{d.time.nome}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="container">

        {/* ── Público ──────────────────────────────────────────────────────────── */}
        <section style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.4rem', marginBottom: '1rem', paddingBottom: '.4rem', borderBottom: `2px solid ${corTime}` }}>
            👥 Público
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '1rem' }}>
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '1.25rem' }}>
              <div style={{ fontSize: '.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: '.5rem' }}>
                🏠 Média como Mandante
              </div>
              {publicoCasa.jogos === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '.85rem' }}>Sem dados</p>
              ) : (
                <>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '2.2rem', color: corTimeTexto, lineHeight: 1 }}>
                    {fmt(mediaCasa!)}
                  </div>
                  <div style={{ fontSize: '.75rem', color: 'var(--text-muted)', marginTop: '.2rem' }}>
                    {publicoCasa.jogos} jogo(s) · total: {fmt(publicoCasa.total)}
                  </div>
                  {/* Dropdown jogo a jogo */}
                  <button
                    onClick={() => setJogosAbertos(v => !v)}
                    style={{
                      marginTop: '.75rem', width: '100%',
                      background: 'var(--surface2)', border: '1px solid var(--border)',
                      borderRadius: 6, color: 'var(--text-muted)', padding: '.35rem .6rem',
                      fontSize: '.72rem', cursor: 'pointer', display: 'flex',
                      alignItems: 'center', justifyContent: 'space-between',
                      fontFamily: 'Barlow, sans-serif',
                    }}
                  >
                    <span>Jogo a jogo por rodada</span>
                    <span style={{ transform: jogosAbertos ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}>▾</span>
                  </button>
                  {jogosAbertos && (
                    <div style={{ marginTop: '.5rem', display: 'flex', flexDirection: 'column', gap: '.3rem' }}>
                      {publicoCasa.jogosLista.map((jg, i) => {
                        const dataFmt = jg.data ? jg.data.split('-').reverse().join('/') : '—';
                        return (
                          <div key={i} style={{
                            display: 'grid',
                            gridTemplateColumns: 'auto 1fr auto auto',
                            alignItems: 'center', gap: '.5rem',
                            padding: '.35rem .5rem',
                            background: i % 2 === 0 ? 'var(--surface2)' : 'var(--surface)',
                            borderRadius: 5, fontSize: '.75rem',
                          }}>
                            <span style={{ fontFamily: "'Bebas Neue',sans-serif", color: corTimeTexto, minWidth: 28 }}>
                              R{jg.rodada}
                            </span>
                            <span style={{ color: 'var(--text-muted)', fontSize: '.68rem' }}>
                              {dataFmt} · vs {jg.adversario}
                            </span>
                            <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '.9rem', color: 'var(--text)', whiteSpace: 'nowrap' }}>
                              {jg.placar_casa} × {jg.placar_visitante}
                            </span>
                            <span style={{ color: corTimeTexto, fontWeight: 600, whiteSpace: 'nowrap', textAlign: 'right' }}>
                              {fmt(jg.publico)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '1.25rem' }}>
              <div style={{ fontSize: '.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: '.5rem' }}>
                ✈️ Média como Visitante
              </div>
              {publicoVisitante.jogos === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '.85rem' }}>Sem dados</p>
              ) : (
                <>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '2.2rem', color: '#60a5fa', lineHeight: 1 }}>
                    {fmt(mediaVisitante!)}
                  </div>
                  <div style={{ fontSize: '.75rem', color: 'var(--text-muted)', marginTop: '.2rem' }}>
                    {publicoVisitante.jogos} jogo(s) · total: {fmt(publicoVisitante.total)}
                  </div>
                </>
              )}
            </div>
          </div>

          {estadiosList.length > 0 && (
            <div style={{ marginTop: '1rem', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '1.25rem' }}>
              <div style={{ fontSize: '.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: '.75rem' }}>
                🏟️ Média por Estádio (Mandante)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '.5rem' }}>
                {estadiosList.map(est => {
                  const media = est.jogos > 0 ? Math.round(est.total / est.jogos) : 0;
                  const maxMedia = estadiosList[0] ? Math.round(estadiosList[0].total / estadiosList[0].jogos) : 1;
                  const pct = maxMedia > 0 ? (media / maxMedia) * 100 : 0;
                  return (
                    <div key={est.nome}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '.25rem', fontSize: '.85rem' }}>
                        <span>
                          {est.nome}
                          <span style={{ color: 'var(--text-muted)', fontSize: '.72rem', marginLeft: '.4rem' }}>· {est.jogos}j</span>
                        </span>
                        <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem', color: corTimeTexto }}>{fmt(media)}</span>
                      </div>
                      <div style={{ background: 'var(--surface2)', borderRadius: 4, height: 5 }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: corTime, borderRadius: 4, transition: 'width .4s' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* ── Jogadores ────────────────────────────────────────────────────────── */}
        <section style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.4rem', marginBottom: '1rem', paddingBottom: '.4rem', borderBottom: `2px solid ${corTime}` }}>
            👤 Jogadores
          </h2>

          <div style={{ display: 'flex', gap: '.4rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
            <button style={tabStyle(abaJog === 'ativos')} onClick={() => setAbaJog('ativos')}>
              ✅ Ativos ({ativos.length})
            </button>
            <button style={tabStyle(abaJog === 'vieram')} onClick={() => setAbaJog('vieram')}>
              📥 Vieram ({vieram.length})
            </button>
            <button style={tabStyle(abaJog === 'foramEmbora')} onClick={() => setAbaJog('foramEmbora')}>
              📤 Foram embora ({foramEmbora.length})
            </button>
          </div>

          {jogadoresExibidos.length === 0 ? (
            <div style={{
              color: 'var(--text-muted)', textAlign: 'center', padding: '2.5rem',
              background: 'var(--surface)', borderRadius: 10, border: '1px solid var(--border)',
            }}>
              Nenhum jogador nesta categoria.
            </div>
          ) : (
            <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border)' }}>
              <div className="rolagem-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.82rem' }}>
                <thead style={{ background: 'var(--surface2)', borderBottom: `2px solid ${corTime}` }}>
                  <tr>
                    {['#', 'Jogador', 'Pos.', 'P', 'Min', '⚽', 'Ast.', '🟨', '🟥', ...colunasExtras].map(h => (
                      <th key={h} style={{
                        padding: '.55rem .65rem',
                        textAlign: h === 'Jogador' ? 'left' : 'center',
                        fontFamily: "'Bebas Neue',sans-serif",
                        fontSize: '.82rem', letterSpacing: '.06em',
                        color: 'var(--text-muted)', whiteSpace: 'nowrap',
                      }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {jogadoresExibidos.map((j, i) => {
                    const s = j.stats;
                    const subPosicao = j.sub_posicao && SUB_POS_LABEL[j.sub_posicao] ? SUB_POS_LABEL[j.sub_posicao] : null;
                    const cor = posColor(j.posicao);

                    // Data exibida na penúltima coluna, específica por aba
                    let dataExibida: string | null | undefined;
                    if (abaJog === 'vieram') {
                      dataExibida = j.transferencias_aqui?.sort((a, b) => b.data.localeCompare(a.data))[0]?.data;
                    } else if (abaJog === 'foramEmbora') {
                      dataExibida = j.dataDestino;
                    } else {
                      dataExibida = j.transferencias.filter(tr => tr.time_id === time.id).sort((a, b) => b.data.localeCompare(a.data))[0]?.data;
                    }

                    return (
                      <tr key={j.id} style={{ borderBottom: '1px solid #1a1a1a', background: i % 2 === 0 ? 'var(--surface)' : 'var(--surface2)' }}>
                        <td style={{ padding: '.5rem .65rem', textAlign: 'center', color: 'var(--text-muted)', fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem' }}>
                          {j.numero ?? '—'}
                        </td>
                        <td style={{ padding: '.5rem .65rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {j.nome}
                          {idadeJogador(j) != null && <span style={{ fontSize: '.7rem', color: 'var(--text-muted)', marginLeft: '.4rem' }}>{idadeJogador(j)}a</span>}
                        </td>
                        <td style={{ textAlign: 'center', padding: '.5rem .5rem' }}>
                          <span style={{ background: `${cor}18`, color: cor, border: `1px solid ${cor}33`, borderRadius: 4, fontSize: '.68rem', padding: '.15rem .4rem', fontWeight: 700 }}>
                            {subPosicao ?? j.posicao}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center', padding: '.5rem .5rem' }}>{s.partidas || '—'}</td>
                        <td style={{ textAlign: 'center', fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem', color: 'var(--amarelo)', padding: '.5rem .5rem' }}>
                          {s.minutos || '—'}
                        </td>
                        <td style={{ textAlign: 'center', padding: '.5rem .5rem', color: s.gols > 0 ? '#22c55e' : 'var(--text-muted)', fontWeight: s.gols > 0 ? 600 : 400 }}>
                          {s.gols || '—'}
                        </td>
                        <td style={{ textAlign: 'center', padding: '.5rem .5rem', color: s.assistencias > 0 ? '#60a5fa' : 'var(--text-muted)' }}>
                          {s.assistencias || '—'}
                        </td>
                        <td style={{ textAlign: 'center', padding: '.5rem .5rem', color: s.cartoes_amarelos > 0 ? '#f59e0b' : 'var(--text-muted)' }}>
                          {s.cartoes_amarelos || '—'}
                        </td>
                        <td style={{ textAlign: 'center', padding: '.5rem .5rem', color: s.cartoes_vermelhos > 0 ? '#ef4444' : 'var(--text-muted)' }}>
                          {s.cartoes_vermelhos || '—'}
                        </td>

                        {/* Coluna de data — específica por aba */}
                        <td style={{ textAlign: 'center', padding: '.5rem .5rem', fontSize: '.75rem', color: 'var(--text-muted)' }}>
                          {formatData(dataExibida)}
                        </td>

                        {/* Segunda coluna extra — específica por aba */}
                        {abaJog === 'ativos' && (
                          <td style={{ textAlign: 'center', padding: '.5rem .5rem' }}>
                            {s.ultimoJogoRodada != null ? (
                              <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '.95rem', color: 'var(--verde)' }}>
                                R{s.ultimoJogoRodada}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>—</span>
                            )}
                          </td>
                        )}
                        {abaJog === 'vieram' && (
                          <td style={{ textAlign: 'center', padding: '.5rem .5rem', fontSize: '.75rem', color: 'var(--text-muted)' }}>
                            {j.origem ?? ''}
                          </td>
                        )}
                        {abaJog === 'foramEmbora' && (
                          <td style={{ textAlign: 'center', padding: '.5rem .5rem', fontSize: '.75rem', color: 'var(--text-muted)' }}>
                            {j.destino ?? ''}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            </div>
          )}
        </section>

        {/* ── Melhor Time ──────────────────────────────────────────────────────── */}
        {bestTeam ? (
          <section style={{ marginBottom: '2rem' }}>
            <h2 style={{ fontSize: '1.4rem', marginBottom: '.35rem', paddingBottom: '.4rem', borderBottom: `2px solid ${corTime}` }}>
              ⭐ Melhor Time da Temporada
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
              <span style={{
                fontFamily: "'Bebas Neue',sans-serif", fontSize: '1.5rem',
                color: corTimeTexto, letterSpacing: '.08em',
              }}>
                {formacao}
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

            <div style={{
              background: 'var(--surface)',
              border: `1px solid ${corTime}33`,
              borderRadius: 12, padding: '1.5rem',
              position: 'relative', overflow: 'hidden',
            }}>
              {/* decoração sutil */}
              <div style={{
                position: 'absolute', top: 0, right: 0,
                width: 220, height: 220,
                background: `${corTime}06`, borderRadius: '50%',
                transform: 'translate(70px,-70px)', pointerEvents: 'none',
              }} />

              <FieldRow
                label="Goleiro"
                cor="#f59e0b"
                players={bestTeam.goleiro ? [{ jogador: bestTeam.goleiro, role: 'GOL' }] : []}
              />

              <FieldRow
                label={`Defesa (${bestTeam.nDef})`}
                cor="#3b82f6"
                players={bestTeam.defesa}
              />

              <FieldRow
                label={
                  bestTeam.lateraisNoMeio
                    ? `Meio-campo com Laterais (${bestTeam.nMei})`
                    : `Meio-campo (${bestTeam.nMei})`
                }
                cor={bestTeam.lateraisNoMeio ? '#22c55e' : '#8b5cf6'}
                players={bestTeam.meios}
              />

              {bestTeam.ataque.length > 0 && (
                <FieldRow
                  label={`Ataque (${bestTeam.nAta})`}
                  cor="#ef4444"
                  players={bestTeam.ataque}
                />
              )}

              {/* Legenda */}
              <div style={{
                marginTop: '1rem', paddingTop: '.75rem', borderTop: '1px solid var(--border)',
                display: 'flex', gap: '1.25rem', flexWrap: 'wrap',
                fontSize: '.67rem', color: 'var(--text-muted)',
              }}>
                <span><strong style={{ color: 'var(--text)' }}>j</strong> Partidas disputadas</span>
                <span><strong style={{ color: 'var(--amarelo)' }}>&apos;</strong> Minutos em campo</span>
                <span><strong style={{ color: '#22c55e' }}>⚽</strong> Gols marcados</span>
                <span><strong style={{ color: '#f59e0b' }}>GOL</strong> min∕gol sofrido (∞ = nenhum gol sofrido)</span>
                <span>Defesa 3 ZAG ou LD+2ZAG+LE · Meio 3–5 · Ataque 1–3</span>
              </div>
            </div>
          </section>
        ) : (
          <div style={{
            color: 'var(--text-muted)', textAlign: 'center', padding: '2rem',
            background: 'var(--surface)', borderRadius: 10, border: '1px solid var(--border)', fontSize: '.85rem',
          }}>
            Nenhuma partida encerrada com jogadores deste time para montar o melhor time.
          </div>
        )}

        {/* Legenda das colunas por aba */}
        <div style={{
          marginTop: '1.5rem', padding: '1rem 1.25rem',
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 8, fontSize: '.72rem', color: 'var(--text-muted)',
          display: 'flex', flexWrap: 'wrap', gap: '.75rem',
        }}>
          <span><strong style={{ color: 'var(--verde)' }}>Últ. Jogo</strong> — última rodada em que o jogador esteve efetivamente em campo</span>
          <span style={{ borderLeft: '1px solid var(--border)', paddingLeft: '.75rem' }}>
            <strong style={{ color: 'var(--verde)' }}>Origem</strong> — time em que o jogador estava antes de chegar aqui (vazio quando chegou após o início da temporada e a origem não é considerada)
          </span>
          <span style={{ borderLeft: '1px solid var(--border)', paddingLeft: '.75rem' }}>
            <strong style={{ color: 'var(--verde)' }}>Destino</strong> — time para onde o jogador foi ao sair (vazio se ficou inativo/transferido sem clube definido)
          </span>
        </div>

      </div>
    </div>
  );
}
