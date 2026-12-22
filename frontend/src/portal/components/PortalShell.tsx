import { useContext, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import { siteUrl } from '../hosts';
import { navFor, loginPathFor, type PortalRole } from '../nav';

/**
 * The frame of every signed-in portal page (mentee, mentor, supervisor): logo, page
 * tabs, sign-out, then the page. Keeps the portal looking like one product.
 */
export default function PortalShell({ role, title, subtitle, actions, children }: {
  role: PortalRole;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const auth = useContext(AuthContext);
  const navigate = useNavigate();
  const signOut = () => {
    auth?.logout();
    navigate(loginPathFor(role));
  };

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3 sm:px-6">
          <a href={siteUrl('/home')} className="shrink-0" aria-label="Guiding Stars home">
            <img src="/img/HORIZONTAL.png" alt="Guiding Stars" className="h-9 w-auto" />
          </a>
          <nav aria-label="Portal" className="flex flex-1 gap-1 overflow-x-auto">
            {navFor(role).map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) => `flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive ? 'bg-orange-50 text-orange-700' : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{label}</span>
              </NavLink>
            ))}
          </nav>
          <button type="button" onClick={signOut}
            className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900">
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">{title}</h1>
            {subtitle && <p className="mt-1 text-stone-500">{subtitle}</p>}
          </div>
          {actions}
        </div>
        {children}
      </main>
    </div>
  );
}
