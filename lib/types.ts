export interface HistoricoTecnico {
  time_id: string | null; // null = inativo (desempregado)
  data_inicio: string;
  data_fim: string | null;
  inativo: boolean;
}

export interface Tecnico {
  id: string;
  nome: string;
  nacionalidade?: string;
  time_atual: string | null; // null = desempregado
  ativo: boolean;
  historico: HistoricoTecnico[];
}

// Técnico registrado numa partida. O principal tem motivo null; um segundo técnico só entra
// se o principal foi expulso ou substituído.
export interface TecnicoDaPartida {
  tecnico_id: string;
  motivo: 'expulso' | 'substituido' | null;
}

export interface Estadio {
  id: string;
  nome: string;
  cidade: string;
  estado: string;
  capacidade?: number;
  api_football_id?: number | null;
}

export interface Time {
  id: string;
  nome: string;
  sigla: string;
  cor_primaria: string;
  cor_secundaria: string;
  estadio_id?: string;
  api_football_id?: number | null;
}

export interface Transferencia {
  time_id: string;
  data: string; // AAAA-MM-DD
}

export interface Jogador {
  id: string;
  nome: string;
  posicao: 'GOL' | 'ZAG' | 'LAT' | 'VOL' | 'MEI' | 'ATA';
  sub_posicao?: SubPosicao;
  numero?: number;
  idade?: number; // legado: só usado quando não há data_nascimento
  data_nascimento?: string | null; // AAAA-MM-DD (opcional); a idade é calculada a partir dela
  nacionalidade?: Nacionalidade;
  time_atual: string;
  transferencias: Transferencia[];
  registro?: number; // Código numérico único
  alias_opta?: string; // Nome usado para identificar o jogador no Opta Stats
  api_football_id?: number | null;
}

export interface Arbitragem {
  principal: string;
  assistente1: string;
  assistente2: string;
  quarto: string;
  var: string;
}

export type StatusPartida = 'agendada' | 'ao_vivo' | 'encerrada' | 'adiada';
export type TipoGol = 'normal' | 'penalti' | 'falta' | 'contra';
export type TipoCartao = 'amarelo' | 'vermelho' | 'amarelo_tecnico' | 'vermelho_tecnico';
export type SubPosicao = string;
export type Nacionalidade = string;

export interface Gol {
  id: string;
  minuto: number;
  acrescimo: number;
  time_id: string;
  jogador_id: string;
  assistencia_id: string | null;
  tipo: TipoGol;
  goleiro_id: string;
  descricao: string;
}

export interface Cartao {
  id: string;
  minuto: number;
  tipo: TipoCartao;
  jogador_id: string;
  tecnico_id?: string; // preenchido quando tipo === 'amarelo_tecnico' | 'vermelho_tecnico'
  time_id: string;
  motivo: string;
  acrescimo?: number;
}

export interface Substituicao {
  id: string;
  minuto: number;
  time_id: string;
  sai_id: string;
  entra_id: string;
}

export interface EscalacaoJogador {
  jogador_id: string;
  numero: number;
  posicao: string;
  titular: boolean;
}

// Estatísticas individuais por jogador em uma partida (fonte: Opta Stats).
// Todos os campos numéricos vão de 0 até o limite definido por coluna (ver
// STAT_COLS em app/admin/partida/[id]/page.tsx), editáveis apenas na aba
// "Stats" da tela de eventos da partida. Quando "validado" é true, os
// campos numéricos desse jogador ficam bloqueados para edição.
export interface StatsJogador {
  jogador_id: string;
  validado: boolean;
  S: number;    // Finalizações
  SoT: number;  // Finalizações no Alvo
  SB: number;   // Finalizações Bloqueadas
  P: number;    // Passes
  C: number;    // Cruzamentos
  Crn: number;  // Escanteios a favor
  Tk: number;   // Desarmes
  Off: number;  // Impedimentos
  FC: number;   // Faltas Cometidas
  FS: number;   // Faltas Sofridas
  Sav: number;  // Defesas
}

export interface Temporada {
  ano: number;
  atual: boolean; // temporada exibida por padrão no site
}

export interface TemporadaTime {
  temporada: number;
  time_id: string;
  divisao: number;
}

// Vínculo de um jogador com um time em UMA temporada. `confirmado` é a validação
// manual de que ele segue disponível naquela temporada (evita ficar no time por esquecimento).
export interface TemporadaJogador {
  temporada: number;
  jogador_id: string;
  time_id: string | null;
  confirmado: boolean;
}

export interface TemporadaTecnico {
  temporada: number;
  tecnico_id: string;
  time_id: string | null;
  confirmado: boolean;
}

export interface Partida {
  id: string;
  temporada: number; // ano do campeonato (ex.: 2026)
  divisao: number;   // 1 = Série A, 2 = Série B (ver DIVISOES em utils)
  rodada: number;
  data: string;
  hora: string;
  status: StatusPartida;
  time_casa_id: string;
  time_visitante_id: string;
  placar_casa: number;
  placar_visitante: number;
  estadio_id: string;
  publico: number;
  acrescimo_primeiro: number;
  acrescimo_segundo: number;
  arbitragem: Arbitragem;
  tecnico_casa_id: string | null;      // técnico principal (o primeiro de tecnicos_casa)
  tecnico_visitante_id: string | null;
  tecnicos_casa?: TecnicoDaPartida[];   // técnicos registrados na partida (principal + substitutos)
  tecnicos_visitante?: TecnicoDaPartida[];
  escalacao_casa: EscalacaoJogador[];
  escalacao_visitante: EscalacaoJogador[];
  gols: Gol[];
  cartoes: Cartao[];
  substituicoes: Substituicao[];
  stats_jogadores: StatsJogador[];
  link_transfermarkt?: string;
  link_cbf?: string;
  // Link opcional para um adendo/errata da súmula — só existe em algumas
  // partidas (ex: quando a CBF publica uma retificação após o jogo).
  link_adendo?: string;
  link_opta?: string;
  api_football_id?: number | null;
}

export interface TabelaEntry {
  time_id: string;
  pontos: number;
  jogos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  gols_pro: number;
  gols_contra: number;
}
