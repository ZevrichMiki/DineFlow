import { useEffect, useRef, type ReactNode } from 'react';
import { X, Minus, Plus, UtensilsCrossed, ArrowLeft, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { money } from '../../../shared/domain';
import { useApp } from '../stores/app';
import imageWidths from '../data/product-image-widths.json';
export function Price({ value, currency }: { value: number; currency?: string }) {
  const { settings } = useApp();
  return <>{money(value, currency ?? settings?.currency ?? 'PHP')}</>;
}
export function Brand({ light = false }: { light?: boolean }) {
  const { settings } = useApp();
  return (
    <Link to="/" className={`brand ${light ? 'brand-light' : ''}`}>
      {settings?.logoUrl ? (
        <img src={settings.logoUrl} alt="" />
      ) : (
        <span className="brand-mark">
          <UtensilsCrossed size={23} strokeWidth={2.5} />
        </span>
      )}
      <span>
        {settings?.name ?? 'DineFlow'}
        <i>{settings?.tagline ?? 'FRESH FOOD. HAPPY PEOPLE.'}</i>
      </span>
    </Link>
  );
}
export function FoodImage({
  src,
  alt,
  className = '',
  priority = false,
  sizes = '(max-width: 600px) 46vw, (max-width: 1100px) 30vw, 260px',
}: {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
  sizes?: string;
}) {
  const responsive = /^\/assets\/products\/[a-z0-9-]+\.webp$/.test(src);
  const base = src.replace(/\.webp$/, '');
  const sourceWidth = imageWidths[src as keyof typeof imageWidths] ?? 960;
  const responsiveSources = [
    `${base}-320.webp 320w`,
    ...(sourceWidth > 640 ? [`${base}-640.webp 640w`] : []),
    `${src} ${sourceWidth}w`,
  ].join(', ');
  return (
    <img
      className={`food-image ${className}`}
      src={src}
      srcSet={responsive ? responsiveSources : undefined}
      sizes={responsive ? sizes : undefined}
      style={{ objectFit: 'contain', objectPosition: 'center' }}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
      onError={(e) => {
        const image = e.currentTarget;
        image.removeAttribute('srcset');
        image.removeAttribute('sizes');
        if (!image.src.endsWith('/assets/fallback.svg')) image.src = '/assets/fallback.svg';
      }}
    />
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const old = document.activeElement as HTMLElement;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close.current();
      if (e.key === 'Tab') {
        const elements = ref.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]),input,textarea,select,a[href],[tabindex="0"]',
        );
        if (!elements?.length) return;
        const first = elements[0],
          last = elements[elements.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first || document.activeElement === ref.current)
        ) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = scroll;
      document.removeEventListener('keydown', onKey);
      old?.focus();
    };
  }, []);
  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        className={`modal ${wide ? 'modal-wide' : ''}`}
      >
        <div className="modal-heading">
          <h2 id="dialog-title">{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
export function Confirm({
  title,
  message,
  onClose,
  onConfirm,
  danger = false,
}: {
  title: string;
  message: string;
  onClose: () => void;
  onConfirm: () => void;
  danger?: boolean;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="muted">{message}</p>
      <div className="modal-actions">
        <button className="button secondary" onClick={onClose}>
          Keep going
        </button>
        <button className={`button ${danger ? 'danger' : ''}`} onClick={onConfirm}>
          Confirm
        </button>
      </div>
    </Modal>
  );
}
export function Quantity({
  value,
  onChange,
  max = 30,
}: {
  value: number;
  onChange: (n: number) => void;
  max?: number;
}) {
  return (
    <div className="quantity">
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <Minus size={16} />
      </button>
      <strong aria-live="polite">{value}</strong>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus size={16} />
      </button>
    </div>
  );
}
export function Badge({ value }: { value: string }) {
  return <span className={`badge badge-${value.toLowerCase()}`}>{value.replaceAll('_', ' ')}</span>;
}
export function Empty({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span>
        <UtensilsCrossed size={34} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading-grid" role="status" aria-label="Loading">
      <div className="skeleton" />
      <div className="skeleton" />
      <div className="skeleton" />
    </div>
  );
}
export function ErrorPanel({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="error-panel" role="alert">
      <AlertCircle />
      <h3>We couldn’t load this</h3>
      <p>{error instanceof Error ? error.message : 'Check your connection and try again.'}</p>
      <button className="button secondary" onClick={retry}>
        Try again
      </button>
    </div>
  );
}
export function Back({ to = '/kiosk', label = 'Back to menu' }: { to?: string; label?: string }) {
  return (
    <Link className="back-link" to={to}>
      <ArrowLeft size={18} />
      {label}
    </Link>
  );
}
export function PageHeading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
