'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { SeletorTemporada } from '@/components/SeletorTemporada';
import { SeletorDivisao } from '@/components/SeletorDivisao';
import { BotaoImprimir } from '@/components/Impressao';
import { nomeDivisao } from '@/lib/utils';
import type { Temporada } from '@/lib/types';

const publicLinks = [
  { href: '/rodadas',    label: 'Rodadas'    },
  { href: '/tabela',     label: 'Tabela'     },
  { href: '/confrontos', label: 'Confrontos' },
  { href: '/dados',      label: 'Dados'      },
];

export function Nav({ temporadas, selecionada, divisoes, divisao }: { temporadas: Temporada[]; selecionada: number; divisoes: number[]; divisao: number }) {
  const p = usePathname();
  const [aberto, setAberto] = useState(false);
  useEffect(() => { setAberto(false); }, [p]); // fecha o menu ao navegar
  const isAdmin = p.startsWith('/admin');

  // "Dados" fica ativo para qualquer rota dentro de /dados
  const isActive = (href: string) => {
    if (href === '/') return p === '/';
    return p === href || p.startsWith(href + '/');
  };

  const linkStyle = (href: string, admin = false): React.CSSProperties => ({
    padding: '.35rem .8rem',
    fontFamily: "'Bebas Neue', sans-serif",
    fontSize: '.95rem',
    letterSpacing: '.06em',
    borderRadius: 4,
    transition: 'all .15s',
    color: isActive(href) ? (admin ? 'var(--amarelo-card)' : 'var(--amarelo)') : 'var(--text-muted)',
    background: isActive(href) ? (admin ? 'rgba(245,158,11,.1)' : 'rgba(255,223,0,.08)') : 'transparent',
    textDecoration: 'none',
    whiteSpace: 'nowrap' as const,
  });

  return (
    <header style={{ background: '#111', borderBottom: '3px solid var(--verde)', position: 'sticky', top: 0, zIndex: 100, boxShadow: '0 4px 20px rgba(0,168,79,.15)' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '0 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 60 }} className="nav-barra">

        {/* Logo — leva para a página Resumo (agora a página principal, "/") */}
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: '.6rem', textDecoration: 'none' }}>
          <span style={{ fontSize: '1.7rem', lineHeight: 1 }}>🇧🇷</span>
          <div>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '1.4rem', letterSpacing: '.1em', color: 'var(--amarelo)', lineHeight: 1 }}>BRASILEIRÃO</div>
            <div style={{ fontSize: '.65rem', color: 'var(--verde)', fontWeight: 700, letterSpacing: '.15em', textTransform: 'uppercase' as const }}>{nomeDivisao(divisao)} · {selecionada}</div>
          </div>
        </Link>

        <button type="button" className="nav-burger" aria-label="Menu" aria-expanded={aberto} onClick={() => setAberto(a => !a)}>
          {aberto ? '✕' : '☰'}
        </button>

        <div className={`nav-painel${aberto ? ' aberto' : ''}`}>
        {/* Nav pública */}
        {!isAdmin && (
          <nav className="nav-links" style={{ display: 'flex', gap: '.15rem', alignItems: 'center' }}>
            {publicLinks.map(l => (
              <Link key={l.href} href={l.href} style={linkStyle(l.href)}>
                {l.label}
              </Link>
            ))}
          </nav>
        )}

        {/* Nav admin */}
        {isAdmin && (
          <nav className="nav-links" style={{ display: 'flex', gap: '.15rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <Link href="/" style={{ ...linkStyle('/'), marginRight: '.5rem', fontSize: '.8rem' }}>← Site</Link>
            <span style={{ width: 1, height: 20, background: 'var(--border)', margin: '0 .25rem' }} />
            {/* As subpáginas do Admin ficam no segundo menu (app/admin/layout.tsx) */}
            <span style={{ ...linkStyle('/admin', true), cursor: 'default' }}>Admin</span>
          </nav>
        )}

        <div className="nav-acoes" style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
          <SeletorDivisao divisoes={divisoes} selecionada={divisao} />
          <SeletorTemporada temporadas={temporadas} selecionada={selecionada} />
          {!isAdmin && <BotaoImprimir />}
        </div>
        </div>
      </div>
    </header>
  );
}
