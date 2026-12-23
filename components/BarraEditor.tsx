'use client';
import { useState } from 'react';
import { useEditor } from './EditorProvider';

// Faixa no topo do Admin: mostra se você está só visualizando ou editando, e permite entrar/sair.
export function BarraEditor() {
  const { carregando, email, editor, entrar, sair } = useEditor();
  const [aberto, setAberto] = useState(false);
  const [emailLogin, setEmailLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (carregando) return null;

  const enviar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setErro(''); setEnviando(true);
    const falha = await entrar(emailLogin, senha);
    setEnviando(false);
    if (falha) { setErro(falha); return; }
    setSenha(''); setAberto(false);
  };

  const faixa: React.CSSProperties = {
    maxWidth: 1100, margin: '0 auto', padding: '.5rem 1.25rem',
    display: 'flex', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap', fontSize: '.82rem',
  };

  return (
    <div className="no-print" style={{
      background: editor ? 'rgba(0,168,79,.08)' : 'rgba(245,158,11,.08)',
      borderBottom: `1px solid ${editor ? 'rgba(0,168,79,.25)' : 'rgba(245,158,11,.25)'}`,
    }}>
      <div style={faixa}>
        {editor ? (
          <>
            <span style={{ color: '#4ade80' }}>✏️ Editando como <strong>{email}</strong></span>
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={sair}>Sair</button>
          </>
        ) : (
          <>
            <span style={{ color: '#f59e0b' }}>
              👁️ {email
                ? <>Modo visualização: a conta <strong>{email}</strong> não tem permissão de editor.</>
                : <>Modo visualização: as alterações só são salvas por um editor.</>}
            </span>
            {email
              ? <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={sair}>Sair</button>
              : <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setAberto(v => !v)}>
                  {aberto ? 'Fechar' : '🔑 Entrar como editor'}
                </button>}
          </>
        )}
      </div>
      {!editor && !email && aberto && (
        <form onSubmit={enviar} style={{ ...faixa, paddingTop: 0 }}>
          <input type="email" required placeholder="E-mail" autoComplete="username" value={emailLogin} onChange={e => setEmailLogin(e.target.value)}
            style={{ width: 230 }} />
          <input type="password" required placeholder="Senha" autoComplete="current-password" value={senha} onChange={e => setSenha(e.target.value)}
            style={{ width: 180 }} />
          <button type="submit" className="btn btn-primary btn-sm" disabled={enviando}>{enviando ? 'Entrando...' : 'Entrar'}</button>
          {erro && <span style={{ color: '#f87171' }}>{erro}</span>}
        </form>
      )}
    </div>
  );
}
