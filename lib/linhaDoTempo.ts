import { Partida } from './types';

export interface DiaResumo {
  data: string;
  label: string;      // dd/mm
  diaSemana: string;   // seg., ter., ...
  isHoje: boolean;
  jogos: Partida[];
}

// Linha do tempo (janela dias antes e depois de hoje) sem deixar o calendário vazio:
//  • D-2 e D-1 sem jogos → some o D-1 e o D-2 vira a última data que teve jogo
//    (antes da primeira rodada, vira o dia 01 do mês atual);
//  • D+1 e D+2 sem jogos → some o D+1 e o D+2 vira a próxima data com jogos.
export function gerarDias(partidas: Partida[], janela = 3): DiaResumo[] {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const montar = (d: Date, isHoje = false): DiaResumo => ({
    data: iso(d),
    label: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`,
    diaSemana: d.toLocaleDateString('pt-BR', { weekday: 'short' }),
    isHoje,
    jogos: partidas.filter(p => p.data === iso(d)).sort((a, b) => a.hora.localeCompare(b.hora)),
  });
  const deste = (offset: number) => { const d = new Date(hoje); d.setDate(d.getDate() + offset); return montar(d, offset === 0); };
  const doISO = (dataISO: string) => { const [y, m, dd] = dataISO.split('-').map(Number); return montar(new Date(y, m - 1, dd)); };

  const base = new Map<number, DiaResumo>();
  for (let offset = -janela; offset <= janela; offset++) base.set(offset, deste(offset));

  const hojeISO = iso(hoje);
  const datasComJogo = [...new Set(partidas.filter(p => p.data).map(p => p.data))].sort();
  const exibidas = () => new Set([...base.values()].map(d => d.data));

  // Passado
  if (base.get(-2)!.jogos.length === 0 && base.get(-1)!.jogos.length === 0) {
    base.delete(-1);
    base.delete(-2);
    const ultima = [...datasComJogo].reverse().find(dt => dt < hojeISO && !exibidas().has(dt));
    const substituta = ultima
      ? doISO(ultima)
      : (() => { const primeiro = new Date(hoje.getFullYear(), hoje.getMonth(), 1); return iso(primeiro) < hojeISO && !exibidas().has(iso(primeiro)) ? montar(primeiro) : null; })();
    if (substituta) base.set(-2, substituta);
  }

  // Futuro
  if (base.get(1)!.jogos.length === 0 && base.get(2)!.jogos.length === 0) {
    base.delete(1);
    base.delete(2);
    const proxima = datasComJogo.find(dt => dt > hojeISO && !exibidas().has(dt));
    if (proxima) base.set(2, doISO(proxima));
  }

  return [...base.values()].sort((a, b) => a.data.localeCompare(b.data));
}
