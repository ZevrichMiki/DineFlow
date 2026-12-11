import { api } from './api';
export async function openHostedPayment(orderId: string, token?: string) {
  const result = await api<{ checkoutUrl: string }>(`/orders/${orderId}/payment-session`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const url = new URL(result.checkoutUrl);
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'checkout.paymongo.com' ||
    url.username ||
    url.password ||
    url.port
  )
    throw new Error('The payment page could not be verified. Please contact the cashier.');
  sessionStorage.setItem('df-confirmation', JSON.stringify({ id: orderId, token: token ?? '' }));
  window.location.assign(url.href);
}
