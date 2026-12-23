// Cliente Supabase único do navegador (guarda o login do editor) + helpers de autenticação.
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const MSG_SO_EDITOR = 'Somente editores podem alterar dados. Entre como editor para salvar.';

let cliente: SupabaseClient | null = null;

// Antes de gravar, confere se há login. Sem login devolve já o erro amigável, no mesmo formato
// do PostgREST. (A segurança de verdade é o RLS no banco; isto só evita o erro técnico.)
async function fetchSupabase(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const metodo = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (metodo !== 'GET' && metodo !== 'HEAD' && url.includes('/rest/v1/') && cliente) {
    const { data } = await cliente.auth.getSession();
    if (!data.session) {
      return new Response(JSON.stringify({ code: '42501', message: MSG_SO_EDITOR, details: null, hint: null }), {
        status: 401, headers: { 'Content-Type': 'application/json' },
      });
    }
  }
  return fetch(input, init);
}

export function getBrowserClient(): SupabaseClient {
  if (!cliente) {
    cliente = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      global: { fetch: fetchSupabase },
      auth: { persistSession: true, autoRefreshToken: true },
    });
  }
  return cliente;
}

// fetch para as rotas /api protegidas: envia o token do editor logado
export async function fetchEditor(url: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await getBrowserClient().auth.getSession();
  const headers = new Headers(init.headers);
  if (data.session) headers.set('Authorization', `Bearer ${data.session.access_token}`);
  return fetch(url, { ...init, headers });
}
