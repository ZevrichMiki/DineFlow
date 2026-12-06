import { Routes, Route, Link, useLocation } from 'react-router-dom';
import { lazy, Suspense, useLayoutEffect } from 'react';
import { Welcome, Kiosk, Cart, Checkout, Confirmation, InactivityGuard } from './pages/kiosk/Kiosk';
import { StaffLayout, Protected } from './layouts/StaffLayout';
import { Empty, Loading } from './components/ui';
const PhotoCredits = lazy(() =>
  import('./pages/PhotoCredits').then((m) => ({ default: m.PhotoCredits })),
);
const Login = lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })));
const OrdersPage = lazy(() =>
  import('./pages/Operations').then((m) => ({ default: m.OrdersPage })),
);
const Transactions = lazy(() =>
  import('./pages/Operations').then((m) => ({ default: m.Transactions })),
);
const Shifts = lazy(() => import('./pages/Operations').then((m) => ({ default: m.Shifts })));
const Kitchen = lazy(() => import('./pages/Operations').then((m) => ({ default: m.Kitchen })));
const Queue = lazy(() => import('./pages/Operations').then((m) => ({ default: m.Queue })));
const Dashboard = lazy(() =>
  import('./pages/admin/Dashboard').then((m) => ({ default: m.Dashboard })),
);
const CrudPage = lazy(() => import('./pages/admin/Manage').then((m) => ({ default: m.CrudPage })));
const ModifiersPage = lazy(() =>
  import('./pages/admin/Manage').then((m) => ({ default: m.ModifiersPage })),
);
const Recipes = lazy(() => import('./pages/admin/Manage').then((m) => ({ default: m.Recipes })));
const SettingsPage = lazy(() =>
  import('./pages/admin/Manage').then((m) => ({ default: m.SettingsPage })),
);
const AuditLogs = lazy(() =>
  import('./pages/admin/Manage').then((m) => ({ default: m.AuditLogs })),
);
export function App() {
  const { pathname, hash } = useLocation();
  useLayoutEffect(() => {
    if (!hash) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname, hash]);
  return (
    <>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Welcome />} />
          <Route path="/kiosk" element={<Kiosk />} />
          <Route path="/kiosk/cart" element={<Cart />} />
          <Route path="/kiosk/checkout" element={<Checkout />} />
          <Route path="/kiosk/confirmation" element={<Confirmation />} />
          <Route path="/queue" element={<Queue />} />
          <Route path="/login" element={<Login />} />
          <Route path="/photo-credits" element={<PhotoCredits />} />
          <Route element={<Protected permission="orders:read" />}>
            <Route element={<StaffLayout kind="cashier" />}>
              <Route path="/cashier" element={<OrdersPage cashier />} />
              <Route path="/cashier/orders" element={<OrdersPage cashier />} />
              <Route path="/cashier/transactions" element={<Transactions />} />
              <Route path="/cashier/shifts" element={<Shifts />} />
            </Route>
          </Route>
          <Route element={<Protected permission="kitchen:write" />}>
            <Route element={<StaffLayout kind="kitchen" />}>
              <Route path="/kitchen" element={<Kitchen />} />
              <Route path="/kitchen/history" element={<Kitchen history />} />
            </Route>
          </Route>
          <Route element={<Protected permission="reports:read" />}>
            <Route element={<StaffLayout kind="admin" />}>
              <Route path="/admin" element={<Dashboard />} />
              <Route path="/admin/orders" element={<OrdersPage />} />
              <Route path="/admin/menu" element={<CrudPage kind="products" />} />
              <Route path="/admin/categories" element={<CrudPage kind="categories" />} />
              <Route path="/admin/modifiers" element={<ModifiersPage />} />
              <Route
                path="/admin/inventory"
                element={
                  <RecipesGuard>
                    <CrudPage kind="inventory" />
                  </RecipesGuard>
                }
              />
              <Route path="/admin/recipes" element={<Recipes />} />
              <Route path="/admin/suppliers" element={<CrudPage kind="suppliers" />} />
              <Route path="/admin/promotions" element={<CrudPage kind="promotions" />} />
              <Route path="/admin/payments" element={<Transactions />} />
              <Route path="/admin/reports" element={<Dashboard reports />} />
              <Route
                path="/admin/users"
                element={
                  <Protected permission="users:write">
                    <CrudPage kind="users" />
                  </Protected>
                }
              />
              <Route
                path="/admin/kiosks"
                element={
                  <Protected permission="users:write">
                    <CrudPage kind="kiosks" />
                  </Protected>
                }
              />
              <Route path="/admin/audit-logs" element={<AuditLogs />} />
              <Route
                path="/admin/settings"
                element={
                  <Protected permission="users:write">
                    <SettingsPage />
                  </Protected>
                }
              />
            </Route>
          </Route>
          <Route
            path="*"
            element={
              <Empty
                title="This table isn’t set yet"
                description="The page you’re looking for doesn’t exist."
              >
                <Link to="/" className="button">
                  Back to DineFlow
                </Link>
              </Empty>
            }
          />
        </Routes>
      </Suspense>
      <InactivityGuard />
    </>
  );
}
function RecipesGuard({ children }: { children: React.ReactNode }) {
  return <Protected permission="inventory:write">{children}</Protected>;
}
