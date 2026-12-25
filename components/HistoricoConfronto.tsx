'use client';
import { useEffect, useState } from 'react';
import { futnivelConfigurado, historicoH2H, ResultadoH2H } from '@/lib/futnivel';

interface Props { siglaCasa: string; siglaVisitante: string; nomeCasa?: string; nomeVisitante?: string }

function fmtData(d: string | null, ano: number | null) {
  if (!d) return ano ? String(ano) : '—';
  const [a, m, dia] = d.slice(0, 10).split('-');
  return dia && m ? `${dia}/${m}/${a}` : d;
}

export function HistoricoConfronto({ siglaCasa, siglaVisitante, nomeCasa, nomeVisitante }: Props) {
  const [h, setH] = useState<ResultadoH2H | null>(null);
  const [estado, setEstado] = useState<'carregando' | 'ok' | 'vazio' | 'erro'>('carregando');

  useEffect(() => {
    if (!futnivelConfigurado()) { setEstado('vazio'); return; }
    const ac = new AbortController();
    setEstado('carregando');
    historicoH2H(siglaCasa, siglaVisitante, null, 10, ac.signal)
      .then(r => { if (r && r.jogos > 0) { setH(r); setEstado('ok'); } else setEstado('vazio'); })
      .catch(e => { if (e?.name !== 'AbortError') setEstado('erro'); });
    return () => ac.abort();
  }, [siglaCasa, siglaVisitante]);

  if (estado === 'vazio' || estado === 'erro') return null; // sem histórico: não ocupa espaço na tela

  const box = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '1.25rem', marginBottom: '1.5rem' } as const;
  if (estado === 'carregando' || !h) {
    return <div style={{ ...box, color: 'var(--text-muted)', fontSize: '.85rem' }}>Carregando histórico do confronto…</div>;
  }

  const total = h.jogos || 1;
  const pct = (n: number) => `${(n / total) * 100}%`;
  const num = (n: number, cor: string, rot: string) => (
    <div style={{ textAlign: 'center', flex: 1 }}>
      <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '2.2rem', lineHeight: 1, color: cor }}>{n}</div>
      <div style={{ fontSize: '.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.08em' }}>{rot}</div>
    </div>
  );

  return (
    <div style={box}>
      <h3 style={{ fontSize: '1.2rem', marginBottom: '1rem' }}>📜 Histórico do confronto <span style={{ fontSize: '.75rem', color: 'var(--text-muted)', fontWeight: 400 }}>· {h.jogos} jogo(s)</span></h3>

      <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.75rem' }}>
        {num(h.vitorias_a, 'var(--verde)', `Vitórias ${nomeCasa ?? h.time_a.sigla}`)}
        {num(h.empates, 'var(--text-muted)', 'Empates')}
        {num(h.vitorias_b, 'var(--verde)', `Vitórias ${nomeVisitante ?? h.time_b.sigla}`)}
      </div>

      <div style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: 'var(--surface2)', marginBottom: '.6rem' }}>
        <div style={{ width: pct(h.vitorias_a), background: '#22c55e' }} />
        <div style={{ width: pct(h.empates), background: '#6b7280' }} />
        <div style={{ width: pct(h.vitorias_b), background: '#3b82f6' }} />
      </div>
      <p style={{ fontSize: '.8rem', color: 'var(--text-muted)', textAlign: 'center', marginBottom: '1rem' }}>
        Gols: <strong style={{ color: 'var(--text)' }}>{h.gols_a}</strong> × <strong style={{ color: 'var(--text)' }}>{h.gols_b}</strong>
      </p>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.82rem' }}>
          <thead>
            <tr style={{ color: 'var(--text-muted)', fontSize: '.68rem', textTransform: 'uppercase' }}>
              <th style={{ textAlign: 'left', padding: '.3rem .4rem' }}>Data</th>
              <th style={{ textAlign: 'left', padding: '.3rem .4rem' }}>Competição</th>
              <th style={{ textAlign: 'center', padding: '.3rem .4rem' }}>Jogo</th>
            </tr>
          </thead>
          <tbody>
            {h.ultimas.map((j, i) => {
              const casa = j.mandante;
              const fora = casa === h.time_a.sigla ? h.time_b.sigla : h.time_a.sigla;
              return (
                <tr key={i} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '.4rem', whiteSpace: 'nowrap' }}>{fmtData(j.data, j.ano)}</td>
                  <td style={{ padding: '.4rem', color: 'var(--text-muted)' }}>{[j.competicao, j.fase].filter(Boolean).join(' · ')}</td>
                  <td style={{ padding: '.4rem', textAlign: 'center', whiteSpace: 'nowrap', fontWeight: 600 }}>
                    {casa} {j.gols_casa ?? '-'} × {j.gols_fora ?? '-'} {fora}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
