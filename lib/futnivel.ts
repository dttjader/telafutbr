// Histórico de confrontos vindo da OUTRA base (futnivel), somente leitura.
// Configure em .env.local (e no painel da hospedagem):
//   NEXT_PUBLIC_FUTNIVEL_URL=https://stvebkgttwzudrxqfqkb.supabase.co
//   NEXT_PUBLIC_FUTNIVEL_KEY=<chave publishable/anon do futnivel>

export interface JogoH2H {
  data: string | null;
  ano: number | null;
  competicao: string | null;
  fase: string | null;
  mandante: string; // sigla do mandante naquele jogo
  gols_casa: number | null;
  gols_fora: number | null;
}

export interface ResultadoH2H {
  time_a: { sigla: string; nome: string };
  time_b: { sigla: string; nome: string };
  jogos: number;
  vitorias_a: number;
  empates: number;
  vitorias_b: number;
  gols_a: number;
  gols_b: number;
  ultimas: JogoH2H[];
}

const URL_BASE = process.env.NEXT_PUBLIC_FUTNIVEL_URL;
const CHAVE = process.env.NEXT_PUBLIC_FUTNIVEL_KEY;

export function futnivelConfigurado() {
  return !!URL_BASE && !!CHAVE;
}

// Retorna null quando uma das siglas não existe no futnivel (ou não configurado).
export async function historicoH2H(
  siglaA: string,
  siglaB: string,
  tipos: string[] | null = null,
  ultimas = 10,
  signal?: AbortSignal,
): Promise<ResultadoH2H | null> {
  if (!URL_BASE || !CHAVE) return null;
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/h2h`, {
    method: 'POST',
    headers: { apikey: CHAVE, Authorization: `Bearer ${CHAVE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sigla_a: siglaA, sigla_b: siglaB, tipos_comp: tipos, ultimas }),
    signal,
  });
  if (!res.ok) throw new Error(`futnivel ${res.status}`);
  const data = await res.json();
  if (data?.erro) return null;
  return data as ResultadoH2H;
}
