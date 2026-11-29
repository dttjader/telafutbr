// Pontuação dos jogadores de linha para o "Melhor Time da Temporada"
// (usada em Dados/Times e na página de cada time). Goleiros têm regra própria.
//
// Cada jogador recebe a média ponderada de 4 métricas (peso 0,25 cada):
//   Padrão (todas as posições)
//     1. Jogo limpo ........ minutos por cartão (amarelo = 1, vermelho = 3)
//     2. Gols e assistências  gols × 1 + assistências × 0,5
//     3. Titularidade ...... jogos como titular ÷ jogos disputados
//   Específica da posição
//     LAT .. cruzamentos + desarmes
//     ZAG .. faltas sofridas − faltas cometidas (negativo reduz a nota)
//     VOL .. média de passes por jogo
//     MEI .. (chutes + cruzamentos + escanteios + desarmes) ÷ minutos
//     ATA .. chutes a gol − impedimentos
//
// As métricas têm unidades diferentes, então cada uma é comparada com o MELHOR
// jogador da mesma posição entre os jogadores considerados (valor ÷ maior valor
// em módulo). O melhor da posição fica com 1,0 naquela métrica; valores
// negativos geram contribuição negativa.

export interface OptaMelhorTime {
  partidas_com_stats: number;
  S: number; SoT: number; P: number; C: number; Crn: number;
  Tk: number; Off: number; FC: number; FS: number;
}

export const OPTA_VAZIO: OptaMelhorTime = {
  partidas_com_stats: 0, S: 0, SoT: 0, P: 0, C: 0, Crn: 0, Tk: 0, Off: 0, FC: 0, FS: 0,
};

export interface StatsMelhorTimeBase {
  minutos: number;
  partidas: number;
  titularidades: number;
  gols: number;
  assistencias: number;
  cartoes_amarelos: number;
  cartoes_vermelhos: number;
  opta?: OptaMelhorTime;
}

interface JogadorBase {
  id: string;
  posicao: string;
  sub_posicao?: string | null;
  stats: StatsMelhorTimeBase;
}

export const PESO_METRICA = 0.25;

type Grupo = 'LAT' | 'ZAG' | 'VOL' | 'MEI' | 'ATA';

function grupoDe(j: JogadorBase): Grupo | null {
  if (j.posicao === 'LAT') return 'LAT';
  if (j.posicao === 'ZAG') return 'ZAG';
  if (j.posicao === 'ATA') return 'ATA';
  if (j.posicao === 'VOL' || (j.posicao === 'MEI' && j.sub_posicao === 'VOL')) return 'VOL';
  if (j.posicao === 'MEI') return 'MEI';
  return null;
}

// Métricas brutas [jogo limpo, gols+assist., titularidade, específica da posição]
export function metricasBrutas(j: JogadorBase): number[] {
  const s = j.stats;
  const o = s.opta ?? OPTA_VAZIO;
  const cartoes = s.cartoes_amarelos + s.cartoes_vermelhos * 3;
  const jogoLimpo = cartoes === 0 ? s.minutos : s.minutos / (cartoes + 1);
  const golsAssist = s.gols * 1 + s.assistencias * 0.5;
  const titularidade = s.partidas > 0 ? s.titularidades / s.partidas : 0;

  let especifica = 0;
  switch (grupoDe(j)) {
    case 'LAT': especifica = o.C + o.Tk; break;
    case 'ZAG': especifica = o.FS - o.FC; break;
    case 'VOL': especifica = o.partidas_com_stats > 0 ? o.P / o.partidas_com_stats : 0; break;
    case 'MEI': especifica = s.minutos > 0 ? (o.S + o.C + o.Crn + o.Tk) / s.minutos : 0; break;
    case 'ATA': especifica = o.SoT - o.Off; break;
  }
  return [jogoLimpo, golsAssist, titularidade, especifica];
}

// Cria a função de nota para um conjunto de jogadores de linha (já filtrados).
export function criarScoreLinha<T extends JogadorBase>(pool: T[]): (j: T) => number {
  // maior valor em módulo de cada métrica, por grupo de posição
  const maximos = new Map<Grupo | 'outros', number[]>();
  const brutas = new Map<string, number[]>();
  for (const j of pool) {
    const g = grupoDe(j) ?? 'outros';
    const m = metricasBrutas(j);
    brutas.set(j.id, m);
    const max = maximos.get(g) ?? [0, 0, 0, 0];
    m.forEach((v, i) => { max[i] = Math.max(max[i], Math.abs(v)); });
    maximos.set(g, max);
  }
  const notas = new Map<string, number>();
  for (const j of pool) {
    if (j.stats.minutos === 0 || j.stats.partidas === 0) { notas.set(j.id, -Infinity); continue; }
    const max = maximos.get(grupoDe(j) ?? 'outros')!;
    const m = brutas.get(j.id)!;
    // grupo sem posição específica: só as 3 métricas padrão
    const n = grupoDe(j) ? 4 : 3;
    let soma = 0;
    for (let i = 0; i < n; i++) soma += max[i] > 0 ? m[i] / max[i] : 0;
    notas.set(j.id, soma / n); // média simples: 0,25 por métrica (1/3 se não houver métrica de posição)
  }
  return j => notas.get(j.id) ?? -Infinity;
}
