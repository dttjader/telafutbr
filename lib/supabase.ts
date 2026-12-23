import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const anon = createClient(supabaseUrl, supabaseKey);

// Cliente usado no servidor. Leituras usam a chave pública. Dentro de uma rota protegida
// (lib/authServer.ts → comEditor) ele passa a ser o cliente com o login do editor, de modo
// que as regras de segurança do banco (RLS) continuam sendo quem decide se pode gravar.
// O contexto fica em globalThis para este arquivo não importar módulos de Node (ele é
// carregado também pelo navegador em alguns caminhos).
type ContextoDb = { getStore(): SupabaseClient | undefined };

export const supabase: SupabaseClient = new Proxy(anon, {
  get(_alvo, prop) {
    const contexto = (globalThis as { __dbContext?: ContextoDb }).__dbContext?.getStore();
    const cliente = contexto ?? anon;
    const valor = (cliente as unknown as Record<string | symbol, unknown>)[prop];
    return typeof valor === 'function' ? (valor as (...a: unknown[]) => unknown).bind(cliente) : valor;
  },
});
