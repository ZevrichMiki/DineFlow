import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Plus,
  ReceiptText,
  Clock,
  ChefHat,
  Check,
  Volume2,
  VolumeX,
  Maximize,
  ArrowRight,
  Printer,
} from 'lucide-react';
import { HostedPaymentActions } from '../components/HostedPaymentActions';
import { api, apiResult } from '../services/api';
import { useApp, useLiveQuery } from '../stores/app';
import {
  PageHeading,
  Price,
  Badge,
  Modal,
  Loading,
  Empty,
  ErrorPanel,
  Brand,
  Quantity,
} from '../components/ui';
import { Receipt } from '../components/Receipt';
import type { Order, Product } from '../types';
import { hasPermission } from '../../../shared/domain';
export function inputCents(value: unknown) {
  const match = String(value)
    .trim()
    .match(/^(\d+)(?:\.(\d{0,2}))?$/);
  if (!match) throw new Error('Enter an amount with up to two decimal places.');
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents > 100000000) throw new Error('Amount is too large.');
  return cents;
}
export function OrdersPage({ cashier = false }: { cashier?: boolean }) {
  const [tab, setTab] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Order | null>(null);
  const path = `/orders?page=${page}&limit=30&status=${tab}&search=${encodeURIComponent(search)}`;
  const query = useQuery({
    queryKey: ['orders-meta', path],
    queryFn: () => apiResult<Order[]>(path),
    refetchInterval: 15000,
  });
  const { isPending, error, refetch } = query;
  const orders = query.data?.data ?? [];
  const meta = query.data?.meta ?? { total: 0, limit: 30 };
  return (
    <>
      <PageHeading
        eyebrow={cashier ? 'COUNTER SERVICE' : 'RESTAURANT OPERATIONS'}
        title={cashier ? 'Let’s serve something good.' : 'Every order, in view.'}
        description={
          cashier
            ? 'Create orders, receive payments, and track preparation.'
            : 'Follow each order from the first tap to the last bite.'
        }
      >
        {cashier && (
          <>
            <Link className="button secondary" to="/cashier/shifts">
              <Clock size={17} />
              My shift
            </Link>
            <Link className="button" to="/kiosk?counter=1">
              <Plus size={18} />
              New walk-in order
            </Link>
          </>
        )}
      </PageHeading>
      <div className="surface">
        <div className="table-toolbar">
          <div className="tabs">
            {[
              ['', 'All orders'],
              ['PENDING_PAYMENT', 'Pending payment'],
              ['QUEUED', 'Paid / queued'],
              ['PREPARING', 'Preparing'],
              ['READY', 'Ready'],
              ['COMPLETED', 'Completed'],
              ['CANCELLED', 'Cancelled'],
            ].map(([value, label]) => (
              <button
                key={value}
                className={tab === value ? 'active' : ''}
                onClick={() => {
                  setTab(value);
                  setPage(1);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="compact-search">
            <Search size={17} />
            <input
              aria-label="Search orders"
              placeholder="Search reference…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>
        {isPending ? (
          <Loading />
        ) : error ? (
          <ErrorPanel error={error} retry={() => void refetch()} />
        ) : !orders.length ? (
          <Empty
            title="No orders to show"
            description="New orders will appear here automatically."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Time</th>
                  <th>Dining</th>
                  <th>Items</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th>Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.map((o: Order) => (
                  <tr key={o.id}>
                    <td>
                      <button className="order-ref" onClick={() => setSelected(o)}>
                        #{String(o.queueNumber).padStart(3, '0')}
                        <small>{o.reference}</small>
                      </button>
                    </td>
                    <td>
                      {new Date(o.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td>{o.dining === 'DINE_IN' ? 'Dine in' : 'Take out'}</td>
                    <td>{o.items.reduce((n, i) => n + i.quantity, 0)} items</td>
                    <td>
                      <Badge value={o.paymentStatus} />
                      <small className="table-small">{o.paymentMethod}</small>
                    </td>
                    <td>
                      <Badge value={o.status} />
                    </td>
                    <td className="semibold">
                      <Price value={o.total} />
                    </td>
                    <td>
                      <button className="table-action" onClick={() => setSelected(o)}>
                        View
                        <ArrowRight size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pagination">
          <span>
            {meta.total} orders · Page {page}
          </span>
          <div>
            <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <button disabled={page * 30 >= meta.total} onClick={() => setPage(page + 1)}>
              Next
            </button>
          </div>
        </div>
      </div>
      {selected && <OrderDetail id={selected.id} onClose={() => setSelected(null)} />}
    </>
  );
}
function OrderDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: o, error, refetch } = useLiveQuery<Order>('order', `/orders/${id}`);
  const { user, toast } = useApp();
  const cache = useQueryClient();
  const [mode, setMode] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setError] = useState('');
  const [refundKey, setRefundKey] = useState(() => crypto.randomUUID());
  async function action(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
      toast('Order updated.');
      setMode('');
      await cache.invalidateQueries();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const hosted = o?.payments.some((p) => p.gateway?.startsWith('paymongo_')) ?? false;
  const pendingRefundAmount =
    o?.refunds
      ?.filter((r) => ['PENDING', 'UNKNOWN'].includes(r.status))
      .reduce((sum, r) => sum + r.amount, 0) ?? 0;
  const can = (p: string) => !!user && hasPermission(user.permissions, p);
  return (
    <Modal
      title={o ? `Order #${String(o.queueNumber).padStart(3, '0')}` : 'Order details'}
      onClose={onClose}
      wide
    >
      {error ? (
        <ErrorPanel error={error} retry={() => void refetch()} />
      ) : !o ? (
        <Loading />
      ) : (
        <>
          <div className="order-detail-meta">
            <span>{o.reference}</span>
            <Badge value={o.status} />
            <Badge value={o.paymentStatus} />
            <span>{o.dining.replaceAll('_', ' ')}</span>
          </div>
          <div className="order-detail-items">
            {o.items.map((i) => (
              <div key={i.id}>
                <span className="item-count">{i.quantity}×</span>
                <div>
                  <strong>{i.name}</strong>
                  <p>{i.modifiers.map((m) => m.name).join(' · ') || 'Original recipe'}</p>
                  {i.instructions && <p className="instruction">Note: {i.instructions}</p>}
                </div>
                <strong>
                  <Price value={i.lineTotal} />
                </strong>
              </div>
            ))}
          </div>
          <div className="order-totals">
            <span>
              Subtotal <Price value={o.subtotal} />
            </span>
            <span>
              Discount <Price value={o.discount} />
            </span>
            <span>
              Configured tax <Price value={o.tax} />
            </span>
            <strong>
              Total <Price value={o.total} />
            </strong>
            {o.refunded > 0 && (
              <span>
                Refunded <Price value={o.refunded} />
              </span>
            )}
          </div>
          <div className="order-detail-actions">
            {can('payments:write') &&
              o.status === 'PENDING_PAYMENT' &&
              o.paymentStatus === 'PENDING' && (
                <>
                  <button className="button" onClick={() => setMode('pay')}>
                    {o.paymentMethod === 'CASH'
                      ? 'Receive cash'
                      : hosted
                        ? 'Online payment'
                        : 'Review sandbox payment'}
                  </button>
                  {!hosted && (
                    <button className="button secondary" onClick={() => setMode('edit')}>
                      Edit order
                    </button>
                  )}
                  {!hosted && can('orders:approve') && (
                    <button className="button secondary" onClick={() => setMode('discount')}>
                      Apply discount
                    </button>
                  )}
                </>
              )}
            {o.status === 'READY' && (
              <button
                className="button"
                onClick={() =>
                  void action(() =>
                    api(`/orders/${id}/status`, { method: 'POST', body: { status: 'COMPLETED' } }),
                  )
                }
              >
                Confirm collection
              </button>
            )}
            {['PENDING_PAYMENT', 'QUEUED', 'PREPARING'].includes(o.status) &&
              (o.paymentStatus === 'PENDING' || can('orders:approve')) && (
                <button className="button secondary danger-text" onClick={() => setMode('cancel')}>
                  Cancel order
                </button>
              )}
            {can('orders:approve') &&
              ['COMPLETED', 'CANCELLED'].includes(o.status) &&
              ['PAID', 'PARTIALLY_REFUNDED'].includes(o.paymentStatus) &&
              o.total - o.refunded - pendingRefundAmount > 0 && (
                <button
                  className="button secondary"
                  onClick={() => {
                    setRefundKey(crypto.randomUUID());
                    setMode('refund');
                  }}
                >
                  Issue refund
                </button>
              )}
            <button
              className="button secondary"
              onClick={() => setMode(mode === 'receipt' ? '' : 'receipt')}
            >
              <Printer size={16} />
              Receipt
            </button>
          </div>
          {mode === 'pay' &&
            (o.paymentMethod === 'CASH' ? (
              <CashForm
                order={o}
                busy={busy}
                onSubmit={(received) =>
                  void action(() =>
                    api(`/orders/${id}/cash`, { method: 'POST', body: { received } }),
                  )
                }
              />
            ) : hosted ? (
              <HostedPaymentActions
                order={o}
                onUpdate={() => refetch()}
                allowRecovery={can('orders:approve')}
              />
            ) : (
              <div className="action-panel">
                <h3>Sandbox provider verification</h3>
                <p>
                  No real payment is processed. These controls generate a signed server-side test
                  webhook.
                </p>
                <div className="flow-actions">
                  <button
                    disabled={busy}
                    className="button"
                    onClick={() =>
                      void action(() =>
                        api(`/payments/${o.payments[0].id}/sandbox`, {
                          method: 'POST',
                          body: { status: 'PAID' },
                        }),
                      )
                    }
                  >
                    Verify sandbox success
                  </button>
                  <button
                    disabled={busy}
                    className="button secondary"
                    onClick={() =>
                      void action(() =>
                        api(`/payments/${o.payments[0].id}/sandbox`, {
                          method: 'POST',
                          body: { status: 'FAILED' },
                        }),
                      )
                    }
                  >
                    Simulate decline
                  </button>
                </div>
              </div>
            ))}
          {hosted && o.paymentStatus !== 'PENDING' && (
            <HostedPaymentActions order={o} onUpdate={() => refetch()} />
          )}
          {mode === 'refund' && hosted && o.paymentMethod === 'QRPH' && (
            <div className="action-panel">
              <h3>QR Ph refund</h3>
              <p>
                Process the refund in PayMongo, then share the refund transfer link with the
                customer. The refund completes after the customer claims it.
              </p>
              <a
                className="button secondary"
                href="https://dashboard.paymongo.com"
                target="_blank"
                rel="noopener noreferrer"
              >
                Open PayMongo dashboard
              </a>
            </div>
          )}
          {(mode === 'cancel' ||
            mode === 'discount' ||
            (mode === 'refund' && !(hosted && o.paymentMethod === 'QRPH'))) && (
            <form
              className="action-panel"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void action(async () => {
                  if (mode === 'cancel')
                    return api(`/orders/${id}/status`, {
                      method: 'POST',
                      body: { status: 'CANCELLED', reason: f.get('reason') },
                    });
                  if (mode === 'discount')
                    return api(`/orders/${id}/discount`, {
                      method: 'POST',
                      body: { amount: inputCents(f.get('amount')), reason: f.get('reason') },
                    });
                  return api('/refunds', {
                    method: 'POST',
                    body: {
                      orderId: id,
                      amount: inputCents(f.get('amount')),
                      reason: f.get('reason'),
                      idempotencyKey: refundKey,
                      cashReturned: f.get('cashReturned') === 'on',
                    },
                  });
                });
              }}
            >
              <h3>
                {mode === 'cancel'
                  ? 'Cancel with a reason'
                  : mode === 'discount'
                    ? 'Authorized manual discount'
                    : 'Record a completed refund'}
              </h3>
              {mode !== 'cancel' && (
                <label className="field-label">
                  Amount (PHP)
                  <input
                    name="amount"
                    inputMode="decimal"
                    required
                    pattern="[0-9]+(\.[0-9]{1,2})?"
                    defaultValue={
                      mode === 'refund'
                        ? ((o.total - o.refunded - pendingRefundAmount) / 100).toFixed(2)
                        : ''
                    }
                  />
                </label>
              )}
              <label className="field-label">
                Reason
                <textarea name="reason" minLength={3} maxLength={500} required />
              </label>
              {mode === 'refund' && o.paymentMethod === 'CASH' && (
                <label className="checkbox-label">
                  <input type="checkbox" name="cashReturned" required />I have returned this cash to
                  the customer.
                </label>
              )}
              <p className="muted">
                {mode === 'cancel'
                  ? 'Consumed ingredients will remain consumed. Paid balances require a separate refund.'
                  : mode === 'refund'
                    ? hosted
                      ? 'The refund is sent to PayMongo. Its status updates after provider confirmation. Inventory is not restored.'
                      : 'Electronic refunds here are sandbox demonstrations. Inventory is never restored automatically.'
                    : 'This action is recorded in the audit log. Coupons cannot be combined with a manual discount.'}
              </p>
              <button className="button" disabled={busy}>
                Confirm {mode}
              </button>
            </form>
          )}
          {mode === 'edit' && (
            <EditUnpaid
              order={o}
              onSave={(body) => void action(() => api(`/orders/${id}`, { method: 'PUT', body }))}
              busy={busy}
            />
          )}{' '}
          {mode === 'receipt' && <Receipt order={o} />}{' '}
          {formError && (
            <p role="alert" className="form-error">
              {formError}
            </p>
          )}
          <details className="order-history">
            <summary>Order timeline</summary>
            {o.history.map((h, i) => (
              <p key={i}>
                <Badge value={h.to} />
                <span>{new Date(h.createdAt).toLocaleString()}</span>
              </p>
            ))}
          </details>
        </>
      )}
    </Modal>
  );
}
function CashForm({
  order,
  busy,
  onSubmit,
}: {
  order: Order;
  busy: boolean;
  onSubmit: (received: number) => void;
}) {
  const [received, setReceived] = useState((order.total / 100).toFixed(2));
  const [validationError, setValidationError] = useState('');
  let change = 0;
  try {
    change = inputCents(received) - order.total;
  } catch {}
  return (
    <form
      className="action-panel"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          onSubmit(inputCents(received));
          setValidationError('');
        } catch (error) {
          setValidationError((error as Error).message);
        }
      }}
    >
      <h3>Cash at the counter</h3>
      {validationError && (
        <p className="form-error" role="alert">
          {validationError}
        </p>
      )}
      <label className="field-label">
        Amount received (PHP)
        <input
          inputMode="decimal"
          pattern="[0-9]+(\.[0-9]{1,2})?"
          required
          value={received}
          onChange={(e) => setReceived(e.target.value)}
        />
      </label>
      <div className="bill-total">
        <span>{change < 0 ? 'Amount still due' : 'Change to return'}</span>
        <strong>
          <Price value={Math.abs(change)} />
        </strong>
      </div>
      <p className="muted">
        Confirm only after receiving the customer’s cash. An open shift is required.
      </p>
      <button className="button" disabled={busy || change < 0}>
        {busy ? 'Recording…' : 'Confirm cash received'}
      </button>
    </form>
  );
}
function EditUnpaid({
  order,
  onSave,
  busy,
}: {
  order: Order;
  onSave: (body: unknown) => void;
  busy: boolean;
}) {
  const products = useLiveQuery<Product[]>('products', '/products');
  const [lines, setLines] = useState(
    order.items.map((i) => ({
      productId: i.productId,
      quantity: i.quantity,
      modifierIds: i.modifiers.map((m) => m.optionId),
      instructions: i.instructions,
    })),
  );
  const [coupon, setCoupon] = useState(order.promotionCode ?? '');
  return (
    <form
      className="action-panel"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ items: lines, coupon: coupon || undefined });
      }}
    >
      <h3>Edit unpaid order</h3>
      {lines.map((line, index) => {
        const p = products.data?.find((p) => p.id === line.productId);
        return (
          <div className="edit-line" key={index}>
            <strong>{p?.name ?? order.items[index]?.name}</strong>
            <Quantity
              value={line.quantity}
              onChange={(quantity) =>
                setLines(lines.map((l, i) => (i === index ? { ...l, quantity } : l)))
              }
            />
            <button
              type="button"
              className="text-button danger-text"
              onClick={() => setLines(lines.filter((_, i) => i !== index))}
            >
              Remove
            </button>
            {p?.modifierGroups.map((g) => (
              <label className="field-label" key={g.id}>
                {g.name} · {g.minSelections}–{g.maxSelections}
                <select
                  multiple
                  value={line.modifierIds.filter((id) => g.options.some((o) => o.id === id))}
                  onChange={(e) => {
                    const chosen = Array.from(e.target.selectedOptions).map((o) => o.value);
                    setLines(
                      lines.map((l, i) =>
                        i === index
                          ? {
                              ...l,
                              modifierIds: [
                                ...l.modifierIds.filter(
                                  (id) => !g.options.some((o) => o.id === id),
                                ),
                                ...chosen,
                              ],
                            }
                          : l,
                      ),
                    );
                  }}
                >
                  {g.options.map((o) => (
                    <option key={o.id} disabled={!o.active} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label className="field-label">
              Instructions
              <input
                value={line.instructions}
                maxLength={300}
                onChange={(e) =>
                  setLines(
                    lines.map((l, i) => (i === index ? { ...l, instructions: e.target.value } : l)),
                  )
                }
              />
            </label>
          </div>
        );
      })}
      <label className="field-label">
        Add product
        <select
          value=""
          onChange={(e) => {
            if (e.target.value)
              setLines([
                ...lines,
                { productId: e.target.value, quantity: 1, modifierIds: [], instructions: '' },
              ]);
          }}
        >
          <option value="">Choose a product</option>
          {products.data
            ?.filter((p) => p.available)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
      </label>
      <label className="field-label">
        Coupon
        <input value={coupon} onChange={(e) => setCoupon(e.target.value)} />
      </label>
      <button disabled={busy || !lines.length} className="button">
        Save & revalidate order
      </button>
    </form>
  );
}
export function Transactions() {
  const { data, error, refetch, isPending } = useLiveQuery<any[]>('payments', '/payments');
  const [search, setSearch] = useState('');
  return (
    <>
      <PageHeading
        eyebrow="PAYMENT HISTORY"
        title="Payments."
        description="Review cash collections and electronic payment statuses."
      />
      <div className="surface">
        <div className="table-toolbar">
          <h2>Transactions</h2>
          <label className="compact-search">
            <Search size={17} />
            <input
              placeholder="Search reference or method"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        {isPending ? (
          <Loading />
        ) : error ? (
          <ErrorPanel error={error} retry={() => void refetch()} />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Method</th>
                  <th>Status</th>
                  <th>Amount</th>
                  <th>Cashier</th>
                  <th>Verified / updated</th>
                </tr>
              </thead>
              <tbody>
                {data
                  ?.filter((p) =>
                    (p.order.reference + ' ' + p.method + ' ' + p.status)
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((p) => (
                    <tr key={p.id}>
                      <td className="semibold">{p.order.reference}</td>
                      <td>
                        {p.method}
                        {p.method !== 'CASH' && <small className="table-small">Sandbox</small>}
                      </td>
                      <td>
                        <Badge value={p.status} />
                      </td>
                      <td>
                        <Price value={p.amount} />
                      </td>
                      <td>{p.cashier?.name ?? 'Provider'}</td>
                      <td>{new Date(p.updatedAt).toLocaleString()}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
export function Shifts() {
  const { data, error, refetch, isPending } = useLiveQuery<any[]>('shifts', '/shifts');
  const { user, toast } = useApp();
  const cache = useQueryClient();
  const [selected, setSelected] = useState<any>(undefined);
  const [busy, setBusy] = useState(false);
  const active = data?.find((s) => s.userId === user?.id && !s.closedAt);
  return (
    <>
      <PageHeading
        eyebrow="CASHIER OPERATIONS"
        title="Cashier shifts."
        description="Count your float, serve your guests, and reconcile your drawer."
      >
        {!active && (
          <button className="button" onClick={() => setSelected(null)}>
            <Plus size={18} />
            Open shift
          </button>
        )}
      </PageHeading>
      {active && (
        <div className="shift-banner">
          <Clock />
          <div>
            <strong>Your shift is open</strong>
            <p>
              Opened {new Date(active.openedAt).toLocaleString()} · Opening float{' '}
              <Price value={active.openingCash} />
            </p>
          </div>
          <button className="button secondary" onClick={() => setSelected(active)}>
            Close & reconcile
          </button>
        </div>
      )}
      <div className="surface">
        {isPending ? (
          <Loading />
        ) : error ? (
          <ErrorPanel error={error} retry={() => void refetch()} />
        ) : !data?.length ? (
          <Empty
            title="Ready for your first shift"
            description="Open a shift before accepting cash payments."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Cashier</th>
                  <th>Opened</th>
                  <th>Status</th>
                  <th>Opening float</th>
                  <th>Expected cash</th>
                  <th>Counted cash</th>
                  <th>Difference</th>
                </tr>
              </thead>
              <tbody>
                {data.map((s) => (
                  <tr key={s.id}>
                    <td>{s.user.name}</td>
                    <td>{new Date(s.openedAt).toLocaleString()}</td>
                    <td>
                      <Badge value={s.closedAt ? 'COMPLETED' : 'OPEN'} />
                    </td>
                    <td>
                      <Price value={s.openingCash} />
                    </td>
                    <td>{s.expectedCash === null ? '—' : <Price value={s.expectedCash} />}</td>
                    <td>{s.closingCash === null ? '—' : <Price value={s.closingCash} />}</td>
                    <td>{s.difference === null ? '—' : <Price value={s.difference} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {selected !== undefined && (
        <Modal
          title={selected ? 'Close & reconcile shift' : 'Open a fresh shift'}
          onClose={() => setSelected(undefined)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              const f = new FormData(e.currentTarget);
              try {
                const amount = inputCents(f.get('amount'));
                await api(selected ? `/shifts/${selected.id}/close` : '/shifts', {
                  method: 'POST',
                  body: selected
                    ? { closingCash: amount, note: f.get('note') }
                    : { openingCash: amount },
                });
                toast(selected ? 'Shift reconciled.' : 'Your shift is open.');
                setSelected(undefined);
                await cache.invalidateQueries();
              } catch (e) {
                toast((e as Error).message, true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field-label">
              {selected ? 'Counted cash in drawer' : 'Opening float'} (PHP)
              <input name="amount" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" required />
            </label>
            {selected && (
              <label className="field-label">
                Reconciliation notes
                <textarea name="note" maxLength={500} />
              </label>
            )}
            <button className="button" disabled={busy}>
              {busy ? 'Saving…' : selected ? 'Close shift' : 'Open shift'}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
function useClock() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}
function useSound(count: number) {
  const [sound, setSound] = useState(false);
  const previous = useRef(count);
  const context = useRef<AudioContext | null>(null);
  function beep() {
    const c = context.current;
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.connect(gain);
    gain.connect(c.destination);
    osc.frequency.value = 740;
    gain.gain.setValueAtTime(0.08, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.35);
    osc.start();
    osc.stop(c.currentTime + 0.35);
  }
  useEffect(() => {
    if (sound && count > previous.current) beep();
    previous.current = count;
  }, [count, sound]);
  return {
    sound,
    toggle: async () => {
      if (!context.current) context.current = new AudioContext();
      await context.current.resume();
      setSound(!sound);
      if (!sound) beep();
    },
  };
}
export function Kitchen({ history = false }: { history?: boolean }) {
  const query = useLiveQuery<Order[]>('kitchen', `/kitchen?history=${history}`);
  const { settings, toast } = useApp();
  const [station, setStation] = useState('All stations');
  const [busy, setBusy] = useState('');
  const cache = useQueryClient();
  const now = useClock();
  const audio = useSound(query.data?.filter((o) => o.status === 'QUEUED').length ?? 0);
  const stations = [
    'All stations',
    ...new Set(query.data?.flatMap((o) => o.items.map((i) => i.stationName))),
  ];
  async function update(path: string, body?: unknown) {
    setBusy(path);
    try {
      await api(path, { method: 'POST', body: body ?? {} });
      await cache.invalidateQueries();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy('');
    }
  }
  return (
    <>
      <PageHeading
        eyebrow="FRESH OFF THE LINE"
        title={history ? 'Order history.' : 'Kitchen display.'}
        description={
          history
            ? 'Completed and cancelled kitchen orders.'
            : 'Every station, in sync. Every plate, made with care.'
        }
      >
        <button
          className="button secondary"
          onClick={() =>
            void audio.toggle().catch(() => toast('Sound could not be enabled.', true))
          }
        >
          {audio.sound ? <Volume2 size={18} /> : <VolumeX size={18} />}Sound{' '}
          {audio.sound ? 'on' : 'off'}
        </button>
      </PageHeading>
      <div className="kitchen-toolbar">
        <div className="tabs">
          {stations.map((s) => (
            <button key={s} className={station === s ? 'active' : ''} onClick={() => setStation(s)}>
              {s}
            </button>
          ))}
        </div>
        <span>
          <Clock size={15} />
          {new Date(now).toLocaleTimeString()}
        </span>
      </div>
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorPanel error={query.error} retry={() => void query.refetch()} />
      ) : !query.data?.length ? (
        <Empty
          title="The kitchen is all caught up"
          description="Verified paid orders will appear here automatically."
        />
      ) : (
        <div className="kitchen-grid">
          {query.data
            .filter(
              (o) => station === 'All stations' || o.items.some((i) => i.stationName === station),
            )
            .map((o) => {
              const elapsed = Math.max(
                0,
                Math.floor((now - new Date(o.createdAt).getTime()) / 60000),
              );
              const urgency =
                elapsed >= (settings?.prepDelayedMinutes ?? 15)
                  ? 'delayed'
                  : elapsed >= (settings?.prepWarningMinutes ?? 10)
                    ? 'warning'
                    : 'ontime';
              return (
                <article key={o.id} className={`kitchen-card ${urgency}`}>
                  <header>
                    <div>
                      <span>ORDER</span>
                      <h2>#{String(o.queueNumber).padStart(3, '0')}</h2>
                    </div>
                    <div>
                      <Badge value={o.status} />
                      <p>
                        <Clock size={13} />
                        {elapsed} min
                      </p>
                    </div>
                  </header>
                  <div className="kitchen-card-info">
                    <span>{o.dining === 'DINE_IN' ? 'Dine in' : 'Take out'}</span>
                    <small>{o.reference}</small>
                  </div>
                  <div className="kitchen-items">
                    {o.items
                      .filter((i) => station === 'All stations' || i.stationName === station)
                      .map((i) => (
                        <div key={i.id} className={i.ready ? 'item-ready' : ''}>
                          <span className="item-count">{i.quantity}×</span>
                          <div>
                            <strong>{i.name}</strong>
                            <small>{i.stationName}</small>
                            {i.modifiers.map((m, j) => (
                              <p key={j}>+ {m.name}</p>
                            ))}
                            {i.instructions && <p className="instruction">{i.instructions}</p>}
                          </div>
                          {o.status === 'PREPARING' && !history && (
                            <button
                              className="icon-button"
                              disabled={i.ready || !!busy}
                              aria-label={`Mark ${i.name} ready`}
                              onClick={() => void update(`/kitchen/${o.id}/items/${i.id}/ready`)}
                            >
                              <Check size={18} />
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                  {!history && (
                    <footer>
                      <button
                        disabled={!!busy}
                        className={`button ${o.status === 'READY' ? 'secondary' : ''}`}
                        onClick={() =>
                          void update(`/kitchen/${o.id}/status`, {
                            status:
                              o.status === 'QUEUED'
                                ? 'PREPARING'
                                : o.status === 'PREPARING'
                                  ? 'READY'
                                  : 'COMPLETED',
                          })
                        }
                      >
                        {o.status === 'QUEUED' ? <ChefHat size={18} /> : <Check size={18} />}{' '}
                        {o.status === 'QUEUED'
                          ? 'Start preparing'
                          : o.status === 'PREPARING'
                            ? 'Mark order ready'
                            : 'Confirm collection'}
                      </button>
                    </footer>
                  )}
                </article>
              );
            })}
        </div>
      )}
    </>
  );
}
export function Queue() {
  const query = useLiveQuery<{ queueNumber: number; status: string }[]>('queue', '/queue');
  const { settings, connected, toast } = useApp();
  const now = useClock();
  const ready = query.data?.filter((o) => o.status === 'READY') ?? [];
  const preparing = query.data?.filter((o) => o.status !== 'READY') ?? [];
  const audio = useSound(ready.length);
  return (
    <div className="queue-page">
      <header>
        <Brand />
        <div>
          <span className={`connection-pill ${connected ? '' : 'offline'}`}>
            <span className="status-dot" />
            {connected ? 'Live order updates' : 'Reconnecting…'}
          </span>
          <button
            className="icon-button"
            aria-label="Toggle sound"
            onClick={() => void audio.toggle().catch(() => toast('Unable to enable sound.', true))}
          >
            {audio.sound ? <Volume2 /> : <VolumeX />}
          </button>
          <button
            className="icon-button"
            aria-label="Enter full screen"
            onClick={() =>
              void document.documentElement
                .requestFullscreen()
                .catch(() => toast('Full screen is unavailable.', true))
            }
          >
            <Maximize />
          </button>
          <time>
            {new Date(now).toLocaleTimeString('en-PH', {
              timeZone: settings?.businessTimezone ?? 'Asia/Manila',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </time>
        </div>
      </header>
      <div className="queue-intro">
        <span className="eyebrow">ORDER COLLECTION</span>
        <h1>Fresh from the kitchen.</h1>
        <p>When your number is ready, collect your order at the counter.</p>
      </div>
      {query.error ? (
        <ErrorPanel error={query.error} retry={() => void query.refetch()} />
      ) : (
        <main>
          <section className="queue-preparing">
            <h2>
              <ChefHat />
              Now preparing<span>{preparing.length}</span>
            </h2>
            <p>Your food is being prepared.</p>
            <div>
              {preparing.map((o, i) => (
                <span key={i}>
                  <span className="queue-number">{String(o.queueNumber).padStart(3, '0')}</span>
                </span>
              ))}
              {!preparing.length && (
                <p className="queue-empty">The kitchen is ready for your next order.</p>
              )}
            </div>
          </section>
          <section className="queue-ready">
            <h2>
              <Check />
              Ready for pickup<span>{ready.length}</span>
            </h2>
            <p>Please collect your order at the counter.</p>
            <div>
              {ready.map((o, i) => (
                <span key={i} className="queue-number ready-number">
                  {String(o.queueNumber).padStart(3, '0')}
                </span>
              ))}
              {!ready.length && (
                <p className="queue-empty">Your number will appear here when it’s ready.</p>
              )}
            </div>
          </section>
        </main>
      )}
      <footer>
        <span>
          <UtensilsCrossedIcon />
          Thank you for making us part of your day.
        </span>
        <span>
          {new Date(now).toLocaleDateString('en-PH', {
            timeZone: settings?.businessTimezone ?? 'Asia/Manila',
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          })}
        </span>
      </footer>
    </div>
  );
}
function UtensilsCrossedIcon() {
  return <ReceiptText size={16} />;
}
