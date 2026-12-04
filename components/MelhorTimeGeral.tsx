'use client';
import { EscudoTime } from '@/components/EscudoTime';
import type { Time } from '@/lib/types';

// Versão enxuta do jogador (serializável) para exibir no Melhor Time geral.
export interface JogadorView {
  id: string;
  nome: string;
  numero?: number;
  posicao: string;
  time_atual: string;
  anteriores: string[]; // ids de times anteriores (mais antigo → mais recente)
  partidas: number;
  minutos: number;
  gols: number;
  gols_sofridos: number;
  amarelos: number;
  vermelhos: number;
}

export interface SlotView { jogador: JogadorView; role: string }
export interface ReservaView { jogador: JogadorView | null; role: string; titular: JogadorView }

export interface MelhorTimeGeralView {
  goleiro: JogadorView | null;
  defesa: SlotView[];
  meios: SlotView[];
  ataque: SlotView[];
  reservas: ReservaView[];
  lateraisNoMeio: boolean;
  nDef: number; nMei: number; nAta: number;
}

function Escudos({ j, times, size }: { j: JogadorView; times: Time[]; size: number }) {
  const atual = times.find(t => t.id === j.time_atual);
  const anteriores = j.anteriores
    .map(id => times.find(t => t.id === id))
    .filter((t): t is Time => !!t);
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
      {atual && <span title={`Time atual: ${atual.nome}`}><EscudoTime time={atual} size={size} /></span>}
      {anteriores.length > 0 && (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, opacity: .75, marginLeft: 2 }}
          title={`Times anteriores: ${anteriores.map(t => t.nome).join(', ')}`}>
          <span style={{ fontSize: '.55rem', color: 'var(--text-muted)' }}>ex</span>
          {anteriores.map(t => <EscudoTime key={t.id} time={t} size={Math.round(size * 0.55)} />)}
        </span>
      )}
    </div>
  );
}

function Stats({ j, cor }: { j: JogadorView; cor: string }) {
  const gk = j.posicao === 'GOL';
  const gs = gk
    ? (j.gols_sofridos > 0 ? `${Math.round(j.minutos / j.gols_sofridos)}'∕gol` : '∞ min/gol')
    : null;
  return (
    <>
      <div style={{ fontSize: '.62rem', color: 'var(--text-muted)' }}>{j.partidas}j · {j.minutos}&apos;</div>
      {gs ? (
        <div style={{ fontSize: '.62rem', color: cor, marginTop: '.15rem', fontWeight: 600 }}>{gs}</div>
      ) : (
        <div style={{ display: 'flex', gap: '.3rem', justifyContent: 'center', marginTop: '.2rem', flexWrap: 'wrap' }}>
          {j.gols > 0 && <span style={{ fontSize: '.62rem', color: '#22c55e', fontWeight: 600 }}>⚽{j.gols}</span>}
          {j.amarelos > 0 && <span style={{ fontSize: '.62rem', color: '#f59e0b', fontWeight: 600 }}>🟨{j.amarelos}</span>}
          {j.vermelhos > 0 && <span style={{ fontSize: '.62rem', color: '#ef4444', fontWeight: 600 }}>🟥{j.vermelhos}</span>}
        </div>
      )}
    </>
  );
}

function Card({ jogador, role, cor, times, vazio, sub }: {
  jogador: JogadorView | null; role: string; cor: string; times: Time[]; vazio?: string; sub?: string;
}) {
  if (!jogador) return (
    <div style={{ background: 'var(--surface2)', border: '1px dashed var(--border)', borderRadius: 8, padding: '.6rem .75rem', textAlign: 'center', flex: 1, minWidth: 110 }}>
      <div style={{ fontSize: '.6rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '.3rem' }}>{role}</div>
      <div style={{ fontSize: '.72rem', color: 'var(--text-muted)' }}>{vazio ?? '—'}</div>
    </div>
  );
  return (
    <div style={{ background: `${cor}12`, border: `1px solid ${cor}30`, borderRadius: 8, padding: '.65rem .6rem', textAlign: 'center', flex: 1, minWidth: 120 }}>
      <div style={{ fontSize: '.58rem', color: cor, textTransform: 'uppercase', fontWeight: 700, letterSpacing: '.07em', marginBottom: '.3rem' }}>{role}</div>
      <Escudos j={jogador} times={times} size={28} />
      {jogador.numero ? (
        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '1rem', color: cor, lineHeight: 1.1, marginTop: '.2rem' }}>#{jogador.numero}</div>
      ) : null}
      <div style={{ fontSize: '.75rem', fontWeight: 700, color: 'var(--text)', margin: '.2rem 0', lineHeight: 1.3 }}>{jogador.nome}</div>
      <Stats j={jogador} cor={cor} />
      {sub && <div style={{ fontSize: '.58rem', color: 'var(--text-muted)', marginTop: '.3rem' }}>{sub}</div>}
    </div>
  );
}

function Linha({ label, cor, slots, times }: { label: string; cor: string; slots: SlotView[]; times: Time[] }) {
  if (slots.length === 0) return null;
  return (
    <div style={{ marginBottom: '1rem' }}>
      <div style={{ fontSize: '.63rem', color: cor, textTransform: 'uppercase', letterSpacing: '.1em', fontWeight: 700, marginBottom: '.4rem' }}>{label}</div>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
        {slots.map(s => <Card key={s.jogador.id} jogador={s.jogador} role={s.role} cor={cor} times={times} />)}
      </div>
    </div>
  );
}

const COR_ROLE: Record<string, string> = {
  GOL: '#f59e0b', LD: '#3b82f6', LE: '#3b82f6', ZAG: '#3b82f6',
  VOL: '#8b5cf6', MC: '#8b5cf6', MO: '#8b5cf6', CA: '#ef4444', PD: '#ef4444', PE: '#ef4444', ATA: '#ef4444',
};

export function MelhorTimeGeral({ dados, times }: { dados: MelhorTimeGeralView; times: Time[] }) {
  const { goleiro, defesa, meios, ataque, reservas } = dados;
  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '1.25rem', marginTop: '2rem' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '1rem', flexWrap: 'wrap', marginBottom: '.75rem', paddingBottom: '.75rem', borderBottom: '1px solid var(--border)' }}>
        <h2 style={{ fontSize: '1.5rem', margin: 0 }}>⭐ Melhor Time da Temporada</h2>
        <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: '1.5rem', color: 'var(--verde)', letterSpacing: '.08em' }}>
          1-{dados.nDef}-{dados.nMei}-{dados.nAta}
        </span>
      </div>
      <p style={{ fontSize: '.72rem', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
        Seleção geral entre todos os clubes · Goleiro: menor média de gols sofridos · Demais: nota de 4 métricas (25% cada) — jogo limpo, gols + assistências, titularidade e 1 métrica da posição · mínimo de 25% dos minutos de um time
        {dados.lateraisNoMeio && <span style={{ color: '#22c55e' }}> · Laterais incluídos no meio-campo</span>}
      </p>

      <Linha label="Goleiro" cor="#f59e0b" slots={goleiro ? [{ jogador: goleiro, role: 'GOL' }] : []} times={times} />
      <Linha label={`Defesa (${dados.nDef})`} cor="#3b82f6" slots={defesa} times={times} />
      <Linha label={`Meio-campo (${dados.nMei})`} cor={dados.lateraisNoMeio ? '#22c55e' : '#8b5cf6'} slots={meios} times={times} />
      <Linha label={`Ataque (${dados.nAta})`} cor="#ef4444" slots={ataque} times={times} />

      <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
        <div style={{ fontSize: '.63rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', fontWeight: 700, marginBottom: '.5rem' }}>
          🔁 Reservas — substituto direto de cada titular
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '.5rem' }}>
          {reservas.map((r, i) => (
            <Card key={`${r.titular.id}-${i}`} jogador={r.jogador} role={r.role} cor={COR_ROLE[r.role] ?? '#888'} times={times}
              vazio="Sem substituto" sub={`↳ reserva de ${r.titular.nome}`} />
          ))}
        </div>
      </div>

      <div style={{ marginTop: '1rem', paddingTop: '.75rem', borderTop: '1px solid var(--border)', display: 'flex', gap: '1.25rem', flexWrap: 'wrap', fontSize: '.67rem', color: 'var(--text-muted)' }}>
        <span><strong style={{ color: 'var(--text)' }}>j</strong> Partidas</span>
        <span><strong style={{ color: 'var(--amarelo)' }}>&apos;</strong> Minutos em campo</span>
        <span>Escudo grande = time atual · <strong>ex</strong> = times anteriores</span>
        <span>Reserva = melhor jogador elegível da mesma função fora do time titular</span>
      </div>
    </div>
  );
}
