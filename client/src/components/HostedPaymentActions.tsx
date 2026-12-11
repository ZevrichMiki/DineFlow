import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { openHostedPayment } from '../services/payments';
import type { Order } from '../types';
export function HostedPaymentActions({
  order,
  token,
  onUpdate,
  autoCheck = false,
  allowRecovery = false,
  initialError = '',
}: {
  order: Order;
  token?: string;
  onUpdate: () => unknown;
  autoCheck?: boolean;
  allowRecovery?: boolean;
  initialError?: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [initialErrorDismissed, setInitialErrorDismissed] = useState(false);
  const returned = useRef(false);
  const payment = order.payments.find((item) => item.gateway?.startsWith('paymongo_'));
  const refresh = useCallback(async () => {
    setBusy(true);
    setError('');
    setInitialErrorDismissed(true);
    try {
      await api(`/orders/${order.id}/payment-status`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      await onUpdate();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [order.id, token, onUpdate]);
  useEffect(() => {
    if (autoCheck && payment && !returned.current) {
      returned.current = true;
      void refresh();
    }
  }, [autoCheck, payment, refresh]);
  if (!payment) return null;
  const displayedError = error || (!initialErrorDismissed ? initialError : '');
  const pending = order.paymentStatus === 'PENDING' && order.status === 'PENDING_PAYMENT';
  const unresolved = ['UNKNOWN', 'CREATING', 'CLOSING'].includes(payment.checkoutState ?? '');
  const pendingRefund = order.refunds?.some((item) => ['PENDING', 'UNKNOWN'].includes(item.status));
  return (
    <div className="hosted-payment-panel">
      {payment.gateway === 'paymongo_test' && (
        <p className="payment-test-label">Test checkout - no real money is collected.</p>
      )}
      {pending && (
        <p>
          {payment.checkoutState === 'UNKNOWN'
            ? 'Payment setup needs staff review. Keep this order number; do not pay a second order for the same purchase.'
            : unresolved
              ? 'We are checking the existing payment. Keep this order number and check its status.'
              : 'Continue to the secure payment page to finish paying. Returning here does not confirm payment.'}
        </p>
      )}
      {pendingRefund && (
        <p role="status">
          A refund is awaiting provider confirmation. The refunded total updates after it is
          confirmed.
        </p>
      )}
      <div className="flow-actions">
        {pending && !unresolved && (
          <button
            className="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await openHostedPayment(order.id, token);
              } catch (e) {
                setError((e as Error).message);
                await onUpdate();
                setBusy(false);
              }
            }}
          >
            Continue to payment
          </button>
        )}
        <button className="button secondary" disabled={busy} onClick={() => void refresh()}>
          {busy ? 'Checking payment...' : 'Check payment status'}
        </button>
      </div>
      {allowRecovery && ['UNKNOWN', 'CREATING'].includes(payment.checkoutState ?? '') && (
        <form
          className="payment-recovery"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setBusy(true);
            setError('');
            try {
              await api(`/orders/${order.id}/payment-recovery`, {
                method: 'POST',
                body: { sessionId: form.get('sessionId') },
              });
              await onUpdate();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="field-label">
            Existing PayMongo checkout ID
            <input name="sessionId" placeholder="cs_..." pattern="cs_[A-Za-z0-9]+" required />
          </label>
          <p className="muted">
            Find this order reference in PayMongo before recovering its existing checkout. This does
            not create a second payment.
          </p>
          <button className="button secondary" disabled={busy}>
            Recover existing checkout
          </button>
        </form>
      )}
      {displayedError && (
        <p className="form-error" role="alert">
          {displayedError}
        </p>
      )}
    </div>
  );
}
