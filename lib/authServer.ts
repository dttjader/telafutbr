// Proteção das rotas /api que gravam dados: só quem estiver logado E cadastrado como editor.
// O navegador envia o token do login no cabeçalho Authorization (veja fetchEditor em lib/authClient.ts).
import { AsyncLocalStorage } from 'node:async_hooks';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const g = globalThis as { __dbContext?: AsyncLocalStorage<SupabaseClient> };
const contexto = (g.__dbContext ??= new AsyncLocalStorage<SupabaseClient>());

const MSG_SEM_LOGIN = 'Somente editores podem alterar dados. Entre como editor para continuar.';

export async function comEditor(req: Request, executar: () => Promise<Response>): Promise<Response> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!token) return NextResponse.json({ error: MSG_SEM_LOGIN }, { status: 401 });

  // Cliente que fala com o banco "como" o usuário logado: o RLS vale para tudo que a rota gravar
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: usuario, error } = await db.auth.getUser(token);
  if (error || !usuario.user) return NextResponse.json({ error: 'Sessão inválida ou expirada. Entre novamente.' }, { status: 401 });

  const { data: editor } = await db.from('editores').select('user_id').eq('user_id', usuario.user.id).maybeSingle();
  if (!editor) return NextResponse.json({ error: MSG_SEM_LOGIN }, { status: 403 });

  return contexto.run(db, executar);
}
