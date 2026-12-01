import { useState } from 'react';
import { Printer } from 'lucide-react';
import type { Order } from '../types';
import { useApp } from '../stores/app';
import { Price } from './ui';
export function Receipt({ order: o }: { order: Order }) {
  const { settings } = useApp();
  const [width, setWidth] = useState(settings?.receiptWidth ?? 80);
  const brand = o.receipt?.branding ?? settings;
  const p = o.payments.find((p) => p.status === 'PAID');
  return (
    <>
      <div className="receipt-controls">
        <label>
          Paper width{' '}
          <select value={width} onChange={(e) => setWidth(Number(e.target.value) as 58 | 80)}>
            <option value={58}>58 mm</option>
            <option value={80}>80 mm</option>
          </select>
        </label>
        <button className="button" onClick={() => window.print()}>
          <Printer size={17} />
          Print receipt
        </button>
      </div>
      <style>{`@media print {@page {size: ${width}mm 297mm; margin: 3mm;} .print-receipt {width: ${width - 6}mm !important;}}`}</style>
      <section className="print-receipt" style={{ width: `${width}mm` }}>
        {brand?.logoUrl && (
          <img
            src={brand.logoUrl}
            alt=""
            style={{ width: 40, height: 40, objectFit: 'contain', margin: '0 auto 10px' }}
          />
        )}
        <h2>{brand?.name}</h2>
        <p>
          {brand?.address}
          <br />
          {brand?.phone}
        </p>
        <p className="receipt-demo">
          DEMONSTRATION RECEIPT
          <br />
          NOT A FISCAL DOCUMENT
        </p>
        <hr />
        <strong>ORDER {String(o.queueNumber).padStart(3, '0')}</strong>
        <p>
          {o.reference}
          <br />
          {new Date(o.createdAt).toLocaleString('en-PH', {
            timeZone: settings?.businessTimezone ?? 'Asia/Manila',
          })}
          <br />
          {o.dining.replaceAll('_', ' ')} · {o.paymentMethod}
        </p>
        <hr />
        {o.items.map((i) => (
          <div key={i.id} className="receipt-item">
            <div>
              <span>
                {i.quantity}× {i.name}
              </span>
              <span>
                <Price currency={brand?.currency ?? 'PHP'} value={i.lineTotal} />
              </span>
            </div>
            <small>
              Each <Price currency={brand?.currency ?? 'PHP'} value={i.unitPrice} />
            </small>
            {i.modifiers.map((m, index) => (
              <small key={index}>
                + {m.name} <Price currency={brand?.currency ?? 'PHP'} value={m.price} />
              </small>
            ))}
            {i.instructions && <small>Note: {i.instructions}</small>}
          </div>
        ))}
        <hr />
        <div className="receipt-row">
          <span>Subtotal</span>
          <Price currency={brand?.currency ?? 'PHP'} value={o.subtotal} />
        </div>
        <div className="receipt-row">
          <span>Discount{o.promotionCode ? ` (${o.promotionCode})` : ''}</span>
          <span>
            −<Price currency={brand?.currency ?? 'PHP'} value={o.discount} />
          </span>
        </div>
        <div className="receipt-row">
          <span>Configured tax</span>
          <Price currency={brand?.currency ?? 'PHP'} value={o.tax} />
        </div>
        <div className="receipt-row receipt-total">
          <strong>TOTAL</strong>
          <strong>
            <Price currency={brand?.currency ?? 'PHP'} value={o.total} />
          </strong>
        </div>
        {p && (
          <>
            <div className="receipt-row">
              <span>Received</span>
              <Price currency={brand?.currency ?? 'PHP'} value={p.received} />
            </div>
            <div className="receipt-row">
              <span>Change</span>
              <Price currency={brand?.currency ?? 'PHP'} value={p.change} />
            </div>
            {p.cashier && <p>Cashier: {p.cashier.name}</p>}
          </>
        )}
        {o.refunded > 0 && (
          <div className="receipt-row">
            <span>Refunded</span>
            <Price currency={brand?.currency ?? 'PHP'} value={o.refunded} />
          </div>
        )}
        <hr />
        <p>
          {o.paymentStatus.replaceAll('_', ' ')}
          <br />
          {o.receipt?.number}
          <br />
          <br />A little joy in every bite.
          <br />
          Thank you for dining with us!
        </p>
      </section>
    </>
  );
}
