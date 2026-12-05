'use client';
import { useState, useEffect, useCallback } from 'react';
import { Time, Jogador, Tecnico } from '@/lib/types';
import {
  clientGetTimes, clientGetJogadores, clientGetTecnicos, clientTemporadaSelecionada,
  clientGetTemporadaJogadores, clientGetTemporadaTecnicos, clientGetTemporadaTimes,
  clientSetJogadorTemporada, clientSetTecnicoTemporada,
  clientConfirmarJogadores, clientConfirmarTecnicos,
} from '@/lib/client';

type Tipo = 'jogadores' | 'tecnicos';

interface Item {
  id: string;
  nome: string;
  detalhe: string;
  timeId: string | null;   // vínculo na temporada (null/'outros' = sem time)
  confirmado: boolean;
  temVinculo: boolean;     // existe linha na temporada
}

const SEM_TIME = '__sem_time__';
const SEM_VINCULO = '__sem_vinculo__';

// Confirmação do elenco e da comissão técnica de uma temporada: jogadores e técnicos copiados
// da temporada anterior ficam pendentes até serem confirmados (ou movidos/inativados).
export default function AdminElenco() {
  const [tipo, setTipo] = useState<Tipo>('jogadores');
  const [ano, setAno] = useState<number | null>(null);
  const [times, setTimes] = useState<Time[]>([]);
  const [idsTemporada, setIdsTemporada] = useState<Set<string>>(new Set());
  const [itens, setItens] = useState<Item[]>([]);
  const [mostrarConfirmados, setMostrarConfirmados] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState(''); const [error, setError] = useState('');
  const [carregando, setCarregando] = useState(true);

  const flash = (ok: boolean, t: string) => {
    if (ok) setMsg(t); else setError(t);
    setTimeout(() => { setMsg(''); setError(''); }, 3500);
  };

  const load = useCallback(async () => {
    setCarregando(true);
    try {
      const a = await clientTemporadaSelecionada();
      setAno(a);
      const [tm, tt] = await Promise.all([clientGetTimes(), clientGetTemporadaTimes(a)]);
      setTimes(tm);
      setIdsTemporada(new Set(tt.map(r => r.time_id)));

      if (tipo === 'jogadores') {
        const [js, linhas] = await Promise.all([clientGetJogadores(a), clientGetTemporadaJogadores(a)]);
        const porId = new Map(linhas.map(l => [l.jogador_id, l]));
        setItens(js.map((j: Jogador) => {
          const l = porId.get(j.id);
          return {
            id: j.id, nome: j.nome,
            detalhe: [j.posicao, j.numero ? `nº ${j.numero}` : ''].filter(Boolean).join(' · '),
            timeId: l?.time_id ?? null, confirmado: !!l?.confirmado, temVinculo: !!l,
          };
        }));
      } else {
        const [ts, linhas] = await Promise.all([clientGetTecnicos(a), clientGetTemporadaTecnicos(a)]);
        const porId = new Map(linhas.map(l => [l.tecnico_id, l]));
        setItens(ts.map((t: Tecnico) => {
          const l = porId.get(t.id);
          return {
            id: t.id, nome: t.nome, detalhe: t.nacionalidade ?? '',
            timeId: l?.time_id ?? null, confirmado: !!l?.confirmado, temVinculo: !!l,
          };
        }));
      }
      setSelecionados(new Set());
    } catch (e) { flash(false, 'Erro ao carregar: ' + String(e)); }
    setCarregando(false);
  }, [tipo]);
  useEffect(() => { load(); }, [load]);

  const nomeTime = (id: string) => times.find(t => t.id === id)?.nome ?? id;

  // Define o time (ou 'outros' = inativo/sem time) e confirma
  const definir = async (it: Item, timeId: string) => {
    if (ano === null) return;
    try {
      const destino = timeId === SEM_TIME ? 'outros' : timeId;
      if (tipo === 'jogadores') await clientSetJogadorTemporada(ano, it.id, destino, true);
      else await clientSetTecnicoTemporada(ano, it.id, destino === 'outros' ? null : destino, true);
      await load();
    } catch (e) { flash(false, 'Erro: ' + String(e)); }
  };

  const confirmar = async (ids: string[]) => {
    if (ano === null || ids.length === 0) return;
    try {
      if (tipo === 'jogadores') await clientConfirmarJogadores(ano, ids);
      else await clientConfirmarTecnicos(ano, ids);
      flash(true, `${ids.length} confirmado${ids.length > 1 ? 's' : ''}.`);
      await load();
    } catch (e) { flash(false, 'Erro: ' + String(e)); }
  };

  // Agrupa por time; quem não tem vínculo ou está sem time vai para blocos próprios
  const grupo = (it: Item): string => {
    if (!it.temVinculo) return SEM_VINCULO;
    if (!it.timeId || it.timeId === 'outros') return SEM_TIME;
    return it.timeId;
  };
  const grupos = new Map<string, Item[]>();
  for (const it of itens) {
    const g = grupo(it);
    grupos.set(g, [...(grupos.get(g) ?? []), it]);
  }
  const ordemTimes = [...grupos.keys()]
    .filter(k => k !== SEM_TIME && k !== SEM_VINCULO)
    .sort((a, b) => {
      const da = idsTemporada.has(a) ? 0 : 1, db = idsTemporada.has(b) ? 0 : 1;
      return da - db || nomeTime(a).localeCompare(nomeTime(b));
    });
  const ordem = [...ordemTimes, SEM_TIME, SEM_VINCULO].filter(k => grupos.has(k));

  const pendentesTotal = itens.filter(i => i.temVinculo && !i.confirmado).length;
  const rotulo = tipo === 'jogadores' ? 'jogadores' : 'técnicos';

  const opcoesTime = (
    <>
      {times.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
      <option value={SEM_TIME}>⏸️ Sem time / inativo</option>
    </>
  );

  return (
    <>
      <style>{`
        .toast { position: fixed; bottom: 2rem; right: 2rem; padding: 1rem 1.5rem; border-radius: 8px; font-size: .9rem; z-index: 9999; }
        .toast-success { background: rgba(0,168,79,.15); border: 1px solid rgba(0,168,79,.3); color: #4ade80; }
        .toast-error { background: rgba(239,68,68,.15); border: 1px solid rgba(239,68,68,.3); color: #f87171; }
      `}</style>
      <div className="container" style={{ paddingTop: '2rem' }}>
        <h1 style={{ fontSize: '2.5rem', marginBottom: '.25rem' }}>✅ Elenco
          {ano !== null && <span style={{ fontSize: '1.1rem', color: 'var(--amarelo)', marginLeft: '.75rem' }}>Temporada {ano}</span>}
        </h1>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
          Confirme quem segue disponível na temporada selecionada no menu. Quem não estiver confirmado não aparece no elenco
          nem pode ser escalado nas partidas da temporada. Para quem mudou de clube ou saiu, escolha o novo time ou "Sem time / inativo".
        </p>
        {msg && <div className="toast toast-success">{msg}</div>}
        {error && <div className="toast toast-error">{error}</div>}

        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1.25rem' }}>
          {(['jogadores', 'tecnicos'] as const).map(t => (
            <button key={t} className={tipo === t ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'} onClick={() => setTipo(t)}>
              {t === 'jogadores' ? '👤 Jogadores' : '📋 Técnicos'}
            </button>
          ))}
          <label style={{ marginLeft: 'auto', fontSize: '.85rem', color: 'var(--text-muted)', display: 'flex', gap: '.4rem', alignItems: 'center' }}>
            <input type="checkbox" checked={mostrarConfirmados} onChange={e => setMostrarConfirmados(e.target.checked)} />
            Mostrar já confirmados
          </label>
        </div>

        <p style={{ fontSize: '.9rem', marginBottom: '1rem' }}>
          {carregando ? 'Carregando...' : pendentesTotal > 0
            ? <><strong style={{ color: 'var(--amarelo)' }}>{pendentesTotal}</strong> {rotulo} pendente{pendentesTotal > 1 ? 's' : ''} de confirmação.</>
            : <>Nenhum {tipo === 'jogadores' ? 'jogador' : 'técnico'} pendente. ✅</>}
        </p>

        {ordem.map(g => {
          const lista = grupos.get(g)!;
          const pendentes = lista.filter(i => i.temVinculo && !i.confirmado);
          const visiveis = (g === SEM_VINCULO || mostrarConfirmados) ? lista : pendentes;
          if (visiveis.length === 0) return null;
          const titulo = g === SEM_TIME ? '⏸️ Sem time / inativos'
            : g === SEM_VINCULO ? '❓ Sem vínculo nesta temporada'
            : `🛡️ ${nomeTime(g)}${idsTemporada.has(g) ? '' : ' (fora da temporada)'}`;
          const selDoGrupo = pendentes.filter(i => selecionados.has(i.id));
          return (
            <div key={g} className="card" style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap', marginBottom: '.75rem' }}>
                <h2 style={{ fontSize: '1.15rem', color: 'var(--amarelo)' }}>{titulo}</h2>
                <span className="badge badge-cinza">{lista.length} no total</span>
                {pendentes.length > 0 && <span className="badge badge-amarelo">{pendentes.length} pendente{pendentes.length > 1 ? 's' : ''}</span>}
                {pendentes.length > 0 && g !== SEM_VINCULO && (
                  <div style={{ marginLeft: 'auto', display: 'flex', gap: '.4rem' }}>
                    {selDoGrupo.length > 0 && (
                      <button className="btn btn-ghost btn-sm" onClick={() => confirmar(selDoGrupo.map(i => i.id))}>
                        Confirmar selecionados ({selDoGrupo.length})
                      </button>
                    )}
                    <button className="btn btn-primary btn-sm" onClick={() => confirmar(pendentes.map(i => i.id))}>
                      Confirmar todos ({pendentes.length})
                    </button>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '.35rem' }}>
                {visiveis.map(it => (
                  <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap', fontSize: '.9rem' }}>
                    {it.temVinculo && !it.confirmado && (
                      <input type="checkbox" checked={selecionados.has(it.id)}
                        onChange={e => setSelecionados(s => { const n = new Set(s); if (e.target.checked) n.add(it.id); else n.delete(it.id); return n; })} />
                    )}
                    <span style={{ minWidth: 180 }}>{it.nome}</span>
                    <span style={{ color: 'var(--text-muted)', fontSize: '.8rem', minWidth: 90 }}>{it.detalhe}</span>
                    {it.temVinculo && it.confirmado && <span className="badge badge-cinza">Confirmado</span>}
                    <select
                      value={it.temVinculo ? (g === SEM_TIME ? SEM_TIME : g) : ''}
                      onChange={e => e.target.value && definir(it, e.target.value)}
                      style={{ marginLeft: 'auto', maxWidth: 220 }}
                      title="Mover para outro time (já confirma)"
                    >
                      {!it.temVinculo && <option value="">Adicionar ao time…</option>}
                      {opcoesTime}
                    </select>
                    {it.temVinculo && !it.confirmado && (
                      <button className="btn btn-ghost btn-sm" onClick={() => confirmar([it.id])}>Confirmar</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
