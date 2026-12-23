'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { EditorProvider } from '@/components/EditorProvider';
import { BarraEditor } from '@/components/BarraEditor';

// Segundo nível do menu do Admin (mesmo formato do menu da tela Dados)
const adminLinks = [
  { href: '/admin/times',     label: '🛡️ Times'         },
  { href: '/admin/estadios',  label: '🏟️ Estádios'      },
  { href: '/admin/elenco',    label: '✅ Elenco'        },
  { href: '/admin/jogadores', label: '👤 Jogadores'     },
  { href: '/admin/tecnicos',  label: '📋 Técnicos'      },
  { href: '/admin/partidas',  label: '⚽ Partidas', alt: '/admin/partida' },
  { href: '/admin/config',    label: '⚙️ Config'        },
  { href: '/admin/sync',      label: '🔄 API-Football'  },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  const isActive = (href: string, alt?: string) =>
    pathname === href || pathname.startsWith(href + '/') ||
    (!!alt && (pathname === alt || pathname.startsWith(alt + '/')));

  return (
    <EditorProvider>
    <div>
      {/* Sub-nav */}
      <div className="no-print" style={{
        background: '#0e0e0e',
        borderBottom: '1px solid var(--border)',
        position: 'sticky',
        top: 60,
        zIndex: 90,
      }}>
        <div style={{
          maxWidth: 1100,
          margin: '0 auto',
          padding: '0 1.25rem',
          display: 'flex',
          alignItems: 'center',
          gap: '.15rem',
          height: 46,
          overflowX: 'auto',
        }}>
          <span style={{
            fontFamily: "'Bebas Neue', sans-serif",
            fontSize: '.8rem',
            color: 'var(--amarelo-card)',
            letterSpacing: '.15em',
            textTransform: 'uppercase',
            marginRight: '.5rem',
            flexShrink: 0,
          }}>
            Admin
          </span>
          <span style={{ width: 1, height: 18, background: 'var(--border)', marginRight: '.35rem', flexShrink: 0 }} />

          {adminLinks.map(l => {
            const active = isActive(l.href, l.alt);
            return (
              <Link
                key={l.href}
                href={l.href}
                style={{
                  padding: '.3rem .8rem',
                  fontFamily: "'Bebas Neue', sans-serif",
                  fontSize: '.88rem',
                  letterSpacing: '.06em',
                  borderRadius: 4,
                  transition: 'all .15s',
                  color: active ? '#fff' : 'var(--text-muted)',
                  background: active ? 'rgba(245,158,11,.18)' : 'transparent',
                  border: active ? '1px solid rgba(245,158,11,.4)' : '1px solid transparent',
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {l.label}
              </Link>
            );
          })}
        </div>
      </div>

      <BarraEditor />

      {children}
    </div>
    </EditorProvider>
  );
}
