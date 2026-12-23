'use client';
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getBrowserClient } from '@/lib/authClient';

interface EstadoEditor {
  carregando: boolean;
  email: string | null;      // conta logada (editora ou não)
  editor: boolean;           // logada E cadastrada em public.editores
  entrar: (email: string, senha: string) => Promise<string | null>; // devolve a mensagem de erro, se houver
  sair: () => Promise<void>;
}

const Contexto = createContext<EstadoEditor>({
  carregando: true, email: null, editor: false, entrar: async () => null, sair: async () => {},
});

export const useEditor = () => useContext(Contexto);

export function EditorProvider({ children }: { children: React.ReactNode }) {
  const [carregando, setCarregando] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [editor, setEditor] = useState(false);

  const avaliar = useCallback(async (usuario: { id: string; email?: string | null } | null) => {
    if (!usuario) { setEmail(null); setEditor(false); setCarregando(false); return; }
    setEmail(usuario.email ?? null);
    // Cada conta só enxerga a própria linha em public.editores (RLS)
    const { data } = await getBrowserClient().from('editores').select('user_id').eq('user_id', usuario.id).maybeSingle();
    setEditor(!!data);
    setCarregando(false);
  }, []);

  useEffect(() => {
    const c = getBrowserClient();
    c.auth.getSession().then(({ data }) => avaliar(data.session?.user ?? null));
    const { data: sub } = c.auth.onAuthStateChange((_evento, sessao) => {
      // fora do callback para não travar o cliente de autenticação
      setTimeout(() => avaliar(sessao?.user ?? null), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [avaliar]);

  const entrar = useCallback(async (emailLogin: string, senha: string) => {
    const { error } = await getBrowserClient().auth.signInWithPassword({ email: emailLogin.trim(), password: senha });
    if (!error) return null;
    return /invalid login/i.test(error.message) ? 'E-mail ou senha incorretos.' : error.message;
  }, []);

  const sair = useCallback(async () => { await getBrowserClient().auth.signOut(); }, []);

  return <Contexto.Provider value={{ carregando, email, editor, entrar, sair }}>{children}</Contexto.Provider>;
}
