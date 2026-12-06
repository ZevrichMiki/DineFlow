import { useEffect, useState } from 'react';
import { NavLink, Outlet, Link, Navigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ReceiptText,
  UtensilsCrossed,
  Shapes,
  SlidersHorizontal,
  Boxes,
  BookOpen,
  Truck,
  Tag,
  CreditCard,
  ChartNoAxesCombined,
  Users,
  Monitor,
  ScrollText,
  Settings,
  LogOut,
  Menu,
  X,
  ChefHat,
  ShoppingBag,
  Clock,
  ArrowUpRight,
  KeyRound,
} from 'lucide-react';
import { useApp } from '../stores/app';
import { Brand, Modal, Loading, Empty } from '../components/ui';
import { api } from '../services/api';
import { hasPermission } from '../../../shared/domain';
export function Protected({
  permission,
  children,
}: {
  permission: string;
  children?: React.ReactNode;
}) {
  const { user } = useApp();
  const location = useLocation();
  if (user === undefined) return <Loading />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (!hasPermission(user.permissions, permission))
    return (
      <div className="access-denied">
        <Empty
          title="This area needs a different role"
          description="Your account doesn’t have access to this workspace."
        >
          <Link to={user.roleId === 'KITCHEN' ? '/kitchen' : '/cashier'} className="button">
            Back to your workspace
          </Link>
        </Empty>
      </div>
    );
  return children ?? <Outlet />;
}
const adminNav = [
  ['Overview', '/admin', LayoutDashboard, 'reports:read'],
  ['Orders', '/admin/orders', ReceiptText, 'orders:read'],
  ['Menu & products', '/admin/menu', UtensilsCrossed, 'menu:write'],
  ['Categories', '/admin/categories', Shapes, 'menu:write'],
  ['Customizations', '/admin/modifiers', SlidersHorizontal, 'menu:write'],
  ['Ingredients', '/admin/inventory', Boxes, 'inventory:write'],
  ['Recipes', '/admin/recipes', BookOpen, 'inventory:write'],
  ['Suppliers', '/admin/suppliers', Truck, 'inventory:write'],
  ['Promotions', '/admin/promotions', Tag, 'promotions:write'],
  ['Payments', '/admin/payments', CreditCard, 'payments:write'],
  ['Reports & analytics', '/admin/reports', ChartNoAxesCombined, 'reports:read'],
  ['Team members', '/admin/users', Users, 'users:write'],
  ['Kiosks', '/admin/kiosks', Monitor, 'users:write'],
  ['Activity log', '/admin/audit-logs', ScrollText, 'audit:read'],
  ['Settings', '/admin/settings', Settings, 'users:write'],
] as const;
export function StaffLayout({ kind }: { kind: 'admin' | 'cashier' | 'kitchen' }) {
  const { user, logout, connected, toast } = useApp();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState(false);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    document.querySelector<HTMLButtonElement>('.staff-nav-close')?.focus();
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      previous?.focus();
    };
  }, [open]);
  const nav =
    kind === 'admin'
      ? adminNav
      : kind === 'cashier'
        ? ([
            ['Point of sale', '/cashier', ShoppingBag, 'orders:read'],
            ['All orders', '/cashier/orders', ReceiptText, 'orders:read'],
            ['Transactions', '/cashier/transactions', CreditCard, 'payments:write'],
            ['My shifts', '/cashier/shifts', Clock, 'shifts:write'],
          ] as const)
        : ([
            ['Live kitchen', '/kitchen', ChefHat, 'kitchen:write'],
            ['Order history', '/kitchen/history', Clock, 'kitchen:write'],
          ] as const);
  const currentPage = nav.find(([, to]) => to === location.pathname)?.[0] ?? 'Workspace';
  return (
    <div className={`staff-shell ${open ? 'nav-open' : ''}`}>
      <button className="nav-scrim" aria-label="Close navigation" onClick={() => setOpen(false)} />
      <aside className="staff-sidebar" id="staff-navigation">
        <div className="staff-brand-row">
          <Brand />
          <button
            type="button"
            className="icon-button staff-nav-close"
            aria-label="Close navigation panel"
            onClick={() => setOpen(false)}
          >
            <X size={20} />
          </button>
        </div>
        <span className="workspace-label">
          {kind === 'admin'
            ? 'RESTAURANT WORKSPACE'
            : kind === 'cashier'
              ? 'CASHIER WORKSPACE'
              : 'KITCHEN WORKSPACE'}
        </span>
        <nav>
          {nav
            .filter(([, , , permission]) => user && hasPermission(user.permissions, permission))
            .map(([label, to, Icon]) => (
              <NavLink
                end={to === '/admin' || to === '/cashier' || to === '/kitchen'}
                key={to}
                to={to}
                onClick={() => setOpen(false)}
              >
                <Icon size={19} />
                {label}
              </NavLink>
            ))}
        </nav>
        <div className="staff-switcher">
          <span>YOUR OTHER SPACES</span>
          {kind !== 'cashier' && user && hasPermission(user.permissions, 'orders:read') && (
            <Link to="/cashier">
              <ShoppingBag size={16} />
              Cashier POS
              <ArrowUpRight size={14} />
            </Link>
          )}
          {kind !== 'kitchen' && user && hasPermission(user.permissions, 'kitchen:write') && (
            <Link to="/kitchen">
              <ChefHat size={16} />
              Kitchen display
              <ArrowUpRight size={14} />
            </Link>
          )}
          {kind !== 'admin' && user && hasPermission(user.permissions, 'reports:read') && (
            <Link to="/admin">
              <LayoutDashboard size={16} />
              Management
              <ArrowUpRight size={14} />
            </Link>
          )}
          <Link to="/queue" target="_blank">
            <Monitor size={16} />
            Public queue
            <ArrowUpRight size={14} />
          </Link>
          <Link to="/">
            <UtensilsCrossed size={16} />
            Customer kiosk
            <ArrowUpRight size={14} />
          </Link>
        </div>
        <div className="staff-profile">
          <span className="avatar">
            {user?.name
              .split(' ')
              .map((n) => n[0])
              .slice(0, 2)
              .join('')}
          </span>
          <div>
            <strong>{user?.name}</strong>
            <small>{user?.roleId.toLowerCase()}</small>
          </div>
          <button
            className="icon-button"
            aria-label="Sign out"
            onClick={() => void logout().catch((e) => toast(e.message, true))}
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      <div className="staff-main">
        <header className="staff-topbar">
          <button
            className="icon-button mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="staff-navigation"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
          <div className="breadcrumb">
            DineFlow <span>/</span> {currentPage}
          </div>
          <div className="topbar-actions">
            <span className={`connection-pill ${connected ? '' : 'offline'}`}>
              <span className="status-dot" />
              {connected ? 'Live connection' : 'Reconnecting…'}
            </span>
            <button
              className="icon-button"
              title="Change password"
              aria-label="Change password"
              onClick={() => setPassword(true)}
            >
              <KeyRound size={18} />
            </button>
            <span className="avatar small">{user?.name[0]}</span>
          </div>
        </header>
        <main className="staff-content">
          <Outlet />
        </main>
      </div>
      {password && <PasswordModal onClose={() => setPassword(false)} />}
    </div>
  );
}
function PasswordModal({ onClose }: { onClose: () => void }) {
  const { toast, logout } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title="Change your password" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const form = new FormData(e.currentTarget);
          try {
            await api('/auth/password', {
              method: 'POST',
              body: { currentPassword: form.get('current'), password: form.get('password') },
            });
            toast('Password updated. Please sign in again.');
            await logout().catch(() => {});
            window.location.assign('/login');
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field-label">
          Current password
          <input name="current" type="password" autoComplete="current-password" required />
        </label>
        <label className="field-label">
          New password
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="button" disabled={busy}>
          {busy ? 'Saving…' : 'Update password'}
        </button>
      </form>
    </Modal>
  );
}
