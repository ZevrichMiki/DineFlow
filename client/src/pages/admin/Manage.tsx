import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Pencil, Archive, Upload, ArrowDownUp, Trash2, Save } from 'lucide-react';
import { api, apiResult } from '../../services/api';
import { useApp, useLiveQuery } from '../../stores/app';
import {
  PageHeading,
  Price,
  Badge,
  FoodImage,
  Modal,
  Confirm,
  Empty,
  Loading,
  ErrorPanel,
} from '../../components/ui';
import { inputCents } from '../Operations';
type Field = {
  key: string;
  label: string;
  type?: string;
  options?: string[];
  source?: string;
  optional?: boolean;
  default?: any;
};
type Config = {
  title: string;
  description: string;
  singular: string;
  fields: Field[];
  columns: [string, string, string?][];
};
const f = (key: string, label: string, type = 'text', extra: Partial<Field> = {}): Field => ({
  key,
  label,
  type,
  ...extra,
});
const active = f('active', 'Active', 'checkbox', { default: true });
const configs: Record<string, Config> = {
  products: {
    title: 'A menu worth coming back for.',
    description: 'Fresh ideas, crowd favorites, and every detail in between.',
    singular: 'product',
    columns: [
      ['name', 'Product', 'image'],
      ['category.name', 'Category'],
      ['price', 'Price', 'money'],
      ['available', 'Available', 'bool'],
      ['featured', 'Featured', 'bool'],
      ['archived', 'Archived', 'bool'],
    ],
    fields: [
      f('name', 'Product name'),
      f('description', 'Description', 'textarea'),
      f('price', 'Price (PHP)', 'money'),
      f('categoryId', 'Category', 'select', { source: 'categories' }),
      f('stationId', 'Preparation station', 'select', { source: 'stations', optional: true }),
      f('imageUrl', 'Product image', 'image', { default: '/assets/fallback.svg' }),
      f('prepMinutes', 'Preparation time (minutes)', 'number', { default: 10 }),
      f('allergens', 'Allergen information', 'text', { optional: true }),
      f('dietary', 'Dietary information', 'text', { optional: true }),
      f('available', 'Available for ordering', 'checkbox', { default: true }),
      f('featured', 'Featured', 'checkbox'),
      f('bestseller', 'Best seller', 'checkbox'),
      f('isCombo', 'Combo meal', 'checkbox'),
      f('recommendationIds', 'Recommended add-ons', 'multi', {
        source: 'products',
        optional: true,
      }),
      f('modifierGroupIds', 'Customization groups', 'multi', {
        source: 'modifiers',
        optional: true,
      }),
    ],
  },
  categories: {
    title: 'A place for every craving.',
    description: 'Organize and reorder the menu your guests explore.',
    singular: 'category',
    columns: [
      ['name', 'Name'],
      ['sortOrder', 'Sort order'],
      ['active', 'Active', 'bool'],
    ],
    fields: [
      f('name', 'Category name'),
      f('icon', 'Icon name', 'text', { default: 'Utensils' }),
      f('sortOrder', 'Sort order', 'number', { default: 0 }),
      active,
    ],
  },
  modifiers: {
    title: 'Make every meal their own.',
    description: 'Configure required choices, optional extras, and serving upgrades.',
    singular: 'modifier group',
    columns: [
      ['name', 'Group'],
      ['minSelections', 'Minimum'],
      ['maxSelections', 'Maximum'],
      ['options.length', 'Options'],
      ['active', 'Active', 'bool'],
    ],
    fields: [
      f('name', 'Group name'),
      f('minSelections', 'Minimum selections', 'number', { default: 0 }),
      f('maxSelections', 'Maximum selections', 'number', { default: 1 }),
      active,
    ],
  },
  'modifier-options': {
    title: 'The little extras that make it.',
    description: 'Options and their additional prices. Assign groups to products in Menu.',
    singular: 'modifier option',
    columns: [
      ['name', 'Option'],
      ['group.name', 'Group'],
      ['price', 'Extra price', 'money'],
      ['active', 'Active', 'bool'],
    ],
    fields: [
      f('name', 'Option name'),
      f('groupId', 'Modifier group', 'select', { source: 'modifiers' }),
      f('price', 'Extra price (PHP)', 'money', { default: 0 }),
      active,
    ],
  },
  stations: {
    title: 'Every station, perfectly placed.',
    description: 'Route products to the people who prepare them.',
    singular: 'kitchen station',
    columns: [
      ['name', 'Station'],
      ['active', 'Active', 'bool'],
    ],
    fields: [f('name', 'Station name'), active],
  },
  inventory: {
    title: 'Well stocked. Well prepared.',
    description: 'Ingredients, reservations, and every movement of stock.',
    singular: 'ingredient',
    columns: [
      ['name', 'Ingredient'],
      ['sku', 'SKU'],
      ['stock', 'On hand'],
      ['reserved', 'Reserved'],
      ['unit', 'Unit'],
      ['minimum', 'Low-stock threshold'],
      ['cost', 'Unit cost', 'money'],
      ['supplier.name', 'Supplier'],
    ],
    fields: [
      f('name', 'Ingredient name'),
      f('sku', 'SKU'),
      f('category', 'Inventory category'),
      f('unit', 'Unit', 'select', { options: ['pcs', 'g', 'kg', 'ml', 'L'], default: 'pcs' }),
      f('minimum', 'Low-stock threshold', 'number', { default: 10 }),
      f('cost', 'Cost per unit (PHP)', 'money', { default: 0 }),
      f('supplierId', 'Supplier', 'select', { source: 'suppliers', optional: true }),
      active,
    ],
  },
  suppliers: {
    title: 'Good food starts with good partners.',
    description: 'The suppliers who keep your kitchen ready.',
    singular: 'supplier',
    columns: [
      ['name', 'Supplier'],
      ['contact', 'Contact'],
      ['email', 'Email'],
      ['active', 'Active', 'bool'],
    ],
    fields: [
      f('name', 'Supplier name'),
      f('contact', 'Contact number'),
      f('email', 'Email address', 'email', { optional: true }),
      active,
    ],
  },
  promotions: {
    title: 'A little extra reason to smile.',
    description: 'Server-validated offers with clear limits and dates.',
    singular: 'promotion',
    columns: [
      ['name', 'Promotion'],
      ['code', 'Code'],
      ['type', 'Type'],
      ['value', 'Value', 'promotion'],
      ['minimum', 'Minimum spend', 'money'],
      ['maxRedemptions', 'Redemption limit'],
      ['active', 'Active', 'bool'],
    ],
    fields: [
      f('name', 'Promotion name'),
      f('code', 'Coupon code'),
      f('type', 'Discount type', 'select', { options: ['PERCENT', 'FIXED'], default: 'PERCENT' }),
      f('value', 'Value (% for percent / PHP for fixed)', 'money', { default: 1000 }),
      f('minimum', 'Minimum spend (PHP)', 'money', { default: 0 }),
      f('perOrderMax', 'Maximum discount per order (PHP)', 'money', { default: 10000 }),
      f('maxRedemptions', 'Maximum redemptions', 'number', { default: 500 }),
      f('startsAt', 'Starts at', 'datetime-local'),
      f('endsAt', 'Ends at', 'datetime-local'),
      f('productIds', 'Applicable products (empty = all)', 'multi', {
        source: 'products',
        optional: true,
      }),
      f('categoryIds', 'Applicable categories (empty = all)', 'multi', {
        source: 'categories',
        optional: true,
      }),
      active,
    ],
  },
  users: {
    title: 'Great food. Even greater people.',
    description: 'Give every team member the access they need.',
    singular: 'team member',
    columns: [
      ['name', 'Name'],
      ['email', 'Email'],
      ['roleId', 'Role'],
      ['active', 'Active', 'bool'],
    ],
    fields: [
      f('name', 'Full name'),
      f('email', 'Email address', 'email'),
      f('roleId', 'Role', 'select', {
        options: ['ADMIN', 'MANAGER', 'CASHIER', 'KITCHEN'],
        default: 'CASHIER',
      }),
      f('password', 'Password (at least 12 characters)', 'password'),
      active,
    ],
  },
  kiosks: {
    title: 'Your welcome, at every screen.',
    description: 'Registered kiosks and where to find them.',
    singular: 'kiosk',
    columns: [
      ['name', 'Kiosk'],
      ['location', 'Location'],
      ['active', 'Active', 'bool'],
    ],
    fields: [f('name', 'Kiosk name'), f('location', 'Location'), active],
  },
};
export function CrudPage({ kind }: { kind: string }) {
  const cfg = configs[kind];
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<any>(undefined);
  const [archiving, setArchiving] = useState<any>(null);
  const [movement, setMovement] = useState<any>(null);
  const [logs, setLogs] = useState(false);
  const [sort, setSort] = useState('');
  const [direction, setDirection] = useState('asc');
  const { toast } = useApp();
  const cache = useQueryClient();
  const path = `${kind === 'users' ? '/users' : `/manage/${kind}`}?page=${page}&limit=20&search=${encodeURIComponent(search)}&category=${category}&sort=${sort}&direction=${direction}`;
  const query = useQuery({
    queryKey: ['manage', kind, path],
    queryFn: () => apiResult<any[]>(path),
    refetchInterval: 15000,
  });
  const categories = useLiveQuery<any[]>('categories', '/categories');
  const raw = query.data?.data ?? [];
  const rows =
    kind === 'users'
      ? raw.filter((r) => (r.name + ' ' + r.email).toLowerCase().includes(search.toLowerCase()))
      : raw;
  const sorted = rows;
  async function archive() {
    try {
      await api(`/${kind}/${archiving.id}`, {
        method: 'PATCH',
        body:
          kind === 'products' ? { archived: !archiving.archived } : { active: !archiving.active },
      });
      toast('Record updated.');
      setArchiving(null);
      await cache.invalidateQueries();
    } catch (e) {
      toast((e as Error).message, true);
    }
  }
  return (
    <>
      <PageHeading
        eyebrow={kind === 'inventory' ? 'KITCHEN ESSENTIALS' : 'RESTAURANT MANAGEMENT'}
        title={cfg.title}
        description={cfg.description}
      >
        {kind === 'inventory' && (
          <button className="button secondary" onClick={() => setLogs(true)}>
            <ArrowDownUp size={17} />
            Movement history
          </button>
        )}
        <button className="button" onClick={() => setEditing(null)}>
          <Plus size={18} />
          Add {cfg.singular}
        </button>
      </PageHeading>
      <div className="surface">
        <div className="table-toolbar">
          <h2>
            {kind === 'products'
              ? 'Menu products'
              : kind === 'users'
                ? 'Team members'
                : kind.replaceAll('-', ' ')}
          </h2>
          <div className="toolbar-filters">
            {kind === 'products' && (
              <select
                aria-label="Filter category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All categories</option>
                {categories.data?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <label className="compact-search">
              <Search size={17} />
              <input
                placeholder={`Search ${cfg.singular}…`}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </label>
          </div>
        </div>
        {query.isPending ? (
          <Loading />
        ) : query.error ? (
          <ErrorPanel error={query.error} retry={() => void query.refetch()} />
        ) : !rows.length ? (
          <Empty
            title={`No ${cfg.singular}s found`}
            description="Add a new record or try another search."
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {cfg.columns.map(([key, label]) => (
                    <th key={key}>
                      <button
                        className="sort-button"
                        onClick={() => {
                          setSort(key);
                          setDirection(sort === key && direction === 'asc' ? 'desc' : 'asc');
                          setPage(1);
                        }}
                      >
                        {label} <ArrowDownUp size={11} />
                      </button>
                    </th>
                  ))}
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((row) => (
                  <tr key={row.id}>
                    {cfg.columns.map(([key, , type]) => (
                      <td key={key}>
                        {type === 'image' ? (
                          <div className="product-cell">
                            <FoodImage src={row.imageUrl} alt={row.name} />
                            <span>
                              <strong>{row.name}</strong>
                              <small>{row.description.slice(0, 55)}…</small>
                            </span>
                          </div>
                        ) : type === 'money' ? (
                          <Price value={Number(valueAt(row, key))} />
                        ) : type === 'bool' ? (
                          <Badge value={valueAt(row, key) ? 'ACTIVE' : 'INACTIVE'} />
                        ) : type === 'promotion' ? (
                          row.type === 'PERCENT' ? (
                            `${row.value / 100}%`
                          ) : (
                            <Price value={row.value} />
                          )
                        ) : (
                          <span className={key === 'name' ? 'semibold' : ''}>
                            {String(valueAt(row, key) ?? '—')}
                          </span>
                        )}
                      </td>
                    ))}
                    <td>
                      <div className="row-actions">
                        {kind === 'kiosks' && (
                          <Link className="text-button" target="_blank" to={`/?kiosk=${row.id}`}>
                            Launch kiosk
                          </Link>
                        )}
                        {kind === 'inventory' && (
                          <button
                            className="icon-button"
                            title="Stock movement"
                            aria-label={`Record stock movement for ${row.name}`}
                            onClick={() => setMovement(row)}
                          >
                            <ArrowDownUp size={16} />
                          </button>
                        )}
                        <button
                          className="icon-button"
                          title="Edit"
                          aria-label={`Edit ${row.name}`}
                          onClick={() => setEditing(row)}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          className="icon-button"
                          title={
                            row.archived || row.active === false
                              ? 'Reactivate'
                              : 'Archive / deactivate'
                          }
                          aria-label={`Archive or reactivate ${row.name}`}
                          onClick={() => setArchiving(row)}
                        >
                          <Archive size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pagination">
          <span>
            {query.data?.meta?.total ?? rows.length} records · Page {page}
          </span>
          <div>
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <button
              disabled={!query.data?.meta || page * 20 >= query.data.meta.total}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>
      {editing !== undefined && (
        <RecordForm kind={kind} cfg={cfg} record={editing} onClose={() => setEditing(undefined)} />
      )}{' '}
      {archiving && (
        <Confirm
          title="Update record availability?"
          message="Historical orders and transactions will be preserved. Active reservations will remain valid."
          onClose={() => setArchiving(null)}
          onConfirm={() => void archive()}
        />
      )}{' '}
      {movement && <MovementForm ingredient={movement} onClose={() => setMovement(null)} />}{' '}
      {logs && <MovementHistory onClose={() => setLogs(false)} />}
    </>
  );
}
function valueAt(obj: any, key: string) {
  return key.split('.').reduce((o, k) => o?.[k], obj);
}
function RecordForm({
  kind,
  cfg,
  record,
  onClose,
}: {
  kind: string;
  cfg: Config;
  record: any;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, any>>(() =>
    Object.fromEntries(
      cfg.fields.map((field) => {
        let value =
          record?.[field.key] ??
          field.default ??
          (field.type === 'checkbox' ? false : field.type === 'multi' ? [] : '');
        if (field.key === 'modifierGroupIds')
          value = record?.modifierGroups?.map((g: any) => g.groupId) ?? [];
        if (field.type === 'money') value = (Number(value || 0) / 100).toFixed(2);
        if (field.type === 'datetime-local' && value) {
          const d = new Date(value);
          d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
          value = d.toISOString().slice(0, 16);
        }
        return [field.key, value];
      }),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useApp();
  const cache = useQueryClient();
  const sources = [...new Set(cfg.fields.map((f) => f.source).filter(Boolean))] as string[];
  const lookups = useQuery({
    queryKey: ['lookups', kind],
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          sources.map(async (source) => [source, await api(`/manage/${source}?limit=200`)]),
        ),
      ),
  });
  function set(key: string, value: any) {
    setValues((old) => ({ ...old, [key]: value }));
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body: Record<string, any> = {};
      for (const field of cfg.fields) {
        if (field.key === 'modifierGroupIds') continue;
        let v = values[field.key];
        if (field.type === 'money') v = inputCents(v);
        if (field.type === 'number') v = Number(v);
        if (field.type === 'datetime-local') v = new Date(v).toISOString();
        if (field.type === 'password' && record && !v) continue;
        if (field.source && field.type === 'select' && !v) {
          if (field.optional) v = null;
          else throw new Error(`Choose ${field.label.toLowerCase()}.`);
        }
        body[field.key] = v;
      }
      const result = await api(`/${kind}${record ? '/' + record.id : ''}`, {
        method: record ? 'PATCH' : 'POST',
        body,
      });
      if (kind === 'products')
        await api(`/products/${result.id}/modifiers`, {
          method: 'PUT',
          body: { groupIds: values.modifierGroupIds },
        });
      toast(`${cfg.singular[0].toUpperCase() + cfg.singular.slice(1)} saved.`);
      await cache.invalidateQueries();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={`${record ? 'Edit' : 'Add'} ${cfg.singular}`} onClose={onClose} wide>
      <form onSubmit={(e) => void submit(e)}>
        <div className="record-form-grid">
          {cfg.fields.map((field) => (
            <div
              key={field.key}
              className={
                ['textarea', 'image', 'multi'].includes(field.type ?? '') ? 'form-wide' : ''
              }
            >
              {field.type === 'checkbox' ? (
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={values[field.key]}
                    onChange={(e) => set(field.key, e.target.checked)}
                  />
                  {field.label}
                </label>
              ) : (
                <label className="field-label">
                  {field.label}
                  {field.type === 'textarea' ? (
                    <textarea
                      value={values[field.key]}
                      maxLength={1000}
                      required={!field.optional}
                      onChange={(e) => set(field.key, e.target.value)}
                    />
                  ) : field.type === 'select' || field.type === 'multi' ? (
                    <>
                      <select
                        aria-label={field.label}
                        multiple={field.type === 'multi'}
                        value={values[field.key] ?? ''}
                        required={!field.optional}
                        onChange={(e) =>
                          set(
                            field.key,
                            field.type === 'multi'
                              ? Array.from(e.target.selectedOptions).map((o) => o.value)
                              : e.target.value,
                          )
                        }
                      >
                        {field.type === 'select' && <option value="">Choose…</option>}
                        {field.options?.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                        {lookups.data?.[field.source ?? '']?.map((o: any) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                      {field.type === 'multi' && (
                        <small>
                          Use Ctrl / Command to select multiple; tap options on touchscreens.
                        </small>
                      )}
                    </>
                  ) : field.type === 'image' ? (
                    <ImageField value={values[field.key]} onChange={(v) => set(field.key, v)} />
                  ) : (
                    <input
                      type={field.type === 'money' ? 'text' : field.type}
                      inputMode={field.type === 'money' ? 'decimal' : undefined}
                      pattern={field.type === 'money' ? '[0-9]+([.][0-9]{1,2})?' : undefined}
                      min={field.type === 'number' ? 0 : undefined}
                      minLength={
                        field.type === 'password' && (!record || values[field.key]) ? 12 : undefined
                      }
                      autoComplete={field.type === 'password' ? 'new-password' : undefined}
                      required={!field.optional && !(field.type === 'password' && record)}
                      value={values[field.key]}
                      onChange={(e) => set(field.key, e.target.value)}
                    />
                  )}
                </label>
              )}
            </div>
          ))}
        </div>
        {lookups.error && <p className="form-error">{lookups.error.message}</p>}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button" disabled={busy || (lookups.isPending && sources.length > 0)}>
            <Save size={17} />
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function ImageField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = useState(false);
  const { toast, settings } = useApp();
  const uploadAvailable = settings?.imageUploadsAvailable !== false;
  return (
    <div className="image-field">
      <FoodImage src={value} alt="Image preview" />
      <div>
        <input
          aria-label="Image URL"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
        />
        <label className="upload-label">
          <Upload size={16} />
          {busy ? 'Uploading…' : 'Upload image'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy || !uploadAvailable}
            onChange={async (e) => {
              if (!e.target.files?.[0]) return;
              setBusy(true);
              try {
                const form = new FormData();
                form.append('image', e.target.files[0]);
                const image = await api('/uploads', { method: 'POST', body: form });
                onChange(image.url);
              } catch (e) {
                toast((e as Error).message, true);
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        <small>
          {uploadAvailable
            ? 'JPEG, PNG, WebP · up to 5 MB'
            : 'Use an HTTPS image URL. Persistent upload storage is not connected on Vercel.'}
        </small>
      </div>
    </div>
  );
}
function MovementForm({ ingredient: i, onClose }: { ingredient: any; onClose: () => void }) {
  const { toast } = useApp();
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [type, setType] = useState('STOCK_IN');
  const [error, setError] = useState('');
  return (
    <Modal title={`Stock movement · ${i.name}`} onClose={onClose}>
      <p className="muted">
        On hand: {i.stock} {i.unit} · Reserved: {i.reserved} {i.unit}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const f = new FormData(e.currentTarget);
          try {
            await api(`/inventory/${i.id}/movements`, {
              method: 'POST',
              body: { type, quantity: Number(f.get('quantity')), note: f.get('note') },
            });
            toast('Stock movement recorded.');
            await cache.invalidateQueries();
            onClose();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field-label">
          Movement type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {[
              ['STOCK_IN', 'Stock in'],
              ['STOCK_OUT', 'Stock out'],
              ['ADJUSTMENT', 'Set counted balance'],
              ['WASTAGE', 'Record wastage'],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          {type === 'ADJUSTMENT' ? 'New counted balance' : 'Quantity'} ({i.unit})
          <input
            name="quantity"
            type="number"
            min={type === 'ADJUSTMENT' ? 0 : 1}
            step={1}
            required
          />
        </label>
        <label className="field-label">
          Reason / delivery reference
          <textarea name="note" minLength={3} maxLength={500} required />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button disabled={busy} className="button">
          Record movement
        </button>
      </form>
    </Modal>
  );
}
function MovementHistory({ onClose }: { onClose: () => void }) {
  const q = useLiveQuery<any[]>('movements', '/inventory/movements');
  return (
    <Modal title="Inventory movement history" onClose={onClose} wide>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorPanel error={q.error} retry={() => void q.refetch()} />
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Ingredient</th>
                <th>Type</th>
                <th>Change</th>
                <th>Balance</th>
                <th>Note</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {q.data?.map((m) => (
                <tr key={m.id}>
                  <td>{m.ingredient.name}</td>
                  <td>
                    <Badge value={m.type} />
                  </td>
                  <td>
                    {m.quantity > 0 ? '+' : ''}
                    {m.quantity}
                  </td>
                  <td>
                    {m.balance} {m.ingredient.unit}
                  </td>
                  <td>{m.note}</td>
                  <td>{new Date(m.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
export function ModifiersPage() {
  const [tab, setTab] = useState('modifiers');
  return (
    <>
      <div className="module-tabs">
        {[
          ['modifiers', 'Groups'],
          ['modifier-options', 'Options & prices'],
          ['stations', 'Kitchen stations'],
          ['modifier-recipes', 'Option recipes'],
        ].map(([v, l]) => (
          <button className={tab === v ? 'active' : ''} key={v} onClick={() => setTab(v)}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'modifier-recipes' ? <Recipes modifiers /> : <CrudPage kind={tab} key={tab} />}
    </>
  );
}
export function Recipes({ modifiers = false }: { modifiers?: boolean }) {
  const q = useLiveQuery<any[]>('recipes', modifiers ? '/manage/modifiers?limit=200' : '/recipes');
  const inventory = useLiveQuery<any[]>('ingredients', '/manage/inventory?limit=200');
  const [selected, setSelected] = useState<any>(null);
  const [entries, setEntries] = useState<{ ingredientId: string; quantity: number }[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { toast } = useApp();
  const cache = useQueryClient();
  const data = modifiers ? q.data?.flatMap((g) => g.options) : q.data;
  return (
    <>
      <PageHeading
        eyebrow="THE RECIPE FOR CONSISTENCY"
        title={modifiers ? 'Every extra, accounted for.' : 'The right ingredients, every time.'}
        description="Recipes reserve stock at checkout and consume it when preparation begins. Quantities use each ingredient’s configured unit."
      />
      <div className="surface">
        <div className="table-toolbar">
          <h2>{modifiers ? 'Modifier recipes' : 'Product recipes'}</h2>
          <label className="compact-search">
            <Search size={17} />
            <input
              placeholder="Search recipes…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        {q.isPending ? (
          <Loading />
        ) : q.error ? (
          <ErrorPanel error={q.error} retry={() => void q.refetch()} />
        ) : (
          <div className="recipe-grid">
            {data
              ?.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
              .map((p) => (
                <div key={p.id}>
                  <h3>{p.name}</h3>
                  <div>
                    {p.recipes.map((r: any) => (
                      <p key={r.ingredientId}>
                        <span>{r.ingredient.name}</span>
                        <b>
                          {r.quantity} {r.ingredient.unit}
                        </b>
                      </p>
                    ))}
                    {!p.recipes.length && <p className="muted">No ingredients assigned.</p>}
                  </div>
                  <button
                    className="text-button"
                    onClick={() => {
                      setSelected(p);
                      setEntries(
                        p.recipes.map((r: any) => ({
                          ingredientId: r.ingredientId,
                          quantity: r.quantity,
                        })),
                      );
                      setError('');
                    }}
                  >
                    <Pencil size={14} />
                    Edit recipe
                  </button>
                </div>
              ))}
          </div>
        )}
      </div>
      {selected && (
        <Modal title={`Recipe · ${selected.name}`} onClose={() => setSelected(null)} wide>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await api(`/${modifiers ? 'modifier-recipes' : 'recipes'}/${selected.id}`, {
                  method: 'PUT',
                  body: { entries },
                });
                toast('Recipe saved.');
                await cache.invalidateQueries();
                setSelected(null);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {entries.map((entry, index) => (
              <div className="recipe-entry" key={index}>
                <label className="field-label">
                  Ingredient
                  <select
                    required
                    value={entry.ingredientId}
                    onChange={(e) =>
                      setEntries(
                        entries.map((r, i) =>
                          i === index ? { ...r, ingredientId: e.target.value } : r,
                        ),
                      )
                    }
                  >
                    <option value="">Choose ingredient</option>
                    {inventory.data?.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label">
                  Quantity
                  <input
                    required
                    type="number"
                    min={1}
                    step={1}
                    value={entry.quantity}
                    onChange={(e) =>
                      setEntries(
                        entries.map((r, i) =>
                          i === index ? { ...r, quantity: Number(e.target.value) } : r,
                        ),
                      )
                    }
                  />
                </label>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Remove ingredient"
                  onClick={() => setEntries(entries.filter((_, i) => i !== index))}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="button secondary"
              onClick={() => setEntries([...entries, { ingredientId: '', quantity: 1 }])}
            >
              <Plus size={16} />
              Add ingredient
            </button>
            {error && <p className="form-error">{error}</p>}
            <div className="modal-actions">
              <button className="button" disabled={busy}>
                Save recipe
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
export function SettingsPage() {
  const { settings, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cache = useQueryClient();
  if (!settings) return <Loading />;
  const fields = [
    f('name', 'Restaurant name'),
    f('tagline', 'Tagline'),
    f('address', 'Address'),
    f('phone', 'Contact number'),
    f('primaryColor', 'Brand accent color', 'color'),
    f('taxBps', 'Tax rate (basis points · 100 = 1%)', 'number'),
    f('prepWarningMinutes', 'Preparation warning (minutes)', 'number'),
    f('prepDelayedMinutes', 'Preparation delayed (minutes)', 'number'),
    f('estimatedMinutes', 'Estimated preparation (minutes)', 'number'),
    f('inactivitySeconds', 'Kiosk inactivity timeout (seconds)', 'number'),
    f('reservationMinutes', 'Unpaid reservation expiry (minutes)', 'number'),
  ];
  return (
    <>
      <PageHeading
        eyebrow="MAKE IT YOUR OWN"
        title="Your restaurant. Your way."
        description="Branding, operating rules, and the little details that feel like you."
      />
      <form
        className="surface settings-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          const form = new FormData(e.currentTarget);
          const body: Record<string, any> = {};
          for (const field of fields)
            body[field.key] =
              field.type === 'number' ? Number(form.get(field.key)) : form.get(field.key);
          body.logoUrl = form.get('logoUrl');
          body.currency = form.get('currency');
          body.receiptWidth = Number(form.get('receiptWidth'));
          try {
            await api('/settings', {
              method: 'PATCH',
              body,
              headers:
                form.get('taxVerified') === 'on' ? { 'X-Confirm-Tax-Config': 'verified' } : {},
            });
            toast('Restaurant settings saved.');
            await cache.invalidateQueries();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>Brand & business information</h2>
        <div className="record-form-grid">
          {fields.map((field) => (
            <label className="field-label" key={field.key}>
              {field.label}
              <input
                type={field.type}
                name={field.key}
                required
                defaultValue={(settings as any)[field.key]}
              />
            </label>
          ))}
          <label className="field-label">
            Logo URL (optional)
            <input
              name="logoUrl"
              defaultValue={settings.logoUrl}
              placeholder="/uploads/your-logo.webp"
            />
          </label>
          <label className="field-label">
            Currency
            <select name="currency" defaultValue={settings.currency}>
              <option value="PHP">Philippine Peso (PHP)</option>
              <option value="USD">US Dollar (USD)</option>
              <option value="EUR">Euro (EUR)</option>
              <option value="SGD">Singapore Dollar (SGD)</option>
            </select>
          </label>
          <label className="field-label">
            Receipt width
            <select name="receiptWidth" defaultValue={settings.receiptWidth}>
              <option value={58}>58 mm</option>
              <option value={80}>80 mm</option>
            </select>
          </label>
        </div>
        <label className="checkbox-label">
          <input name="taxVerified" type="checkbox" />I verified the business tax configuration
          before enabling a tax rate.
        </label>
        <p className="muted">
          Electronic payments: <strong>{settings.paymentMode}</strong>. Provider credentials are
          environment secrets. Browser printing is supported; direct thermal-printer communication
          requires a hardware bridge.
        </p>
        {error && <p className="form-error">{error}</p>}
        <button className="button" disabled={busy}>
          <Save size={17} />
          {busy ? 'Saving…' : 'Save restaurant settings'}
        </button>
      </form>
    </>
  );
}
export function AuditLogs() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const q = useQuery({
    queryKey: ['audit', page, search],
    queryFn: () =>
      apiResult<any[]>(`/audit-logs?page=${page}&search=${encodeURIComponent(search)}`),
    refetchInterval: 15000,
  });
  return (
    <>
      <PageHeading
        eyebrow="CLEAR, ACCOUNTABLE OPERATIONS"
        title="Every important action, recorded."
        description="A permanent audit trail for changes, approvals, and financial events."
      />
      <div className="surface">
        <div className="table-toolbar">
          <h2>Activity log</h2>
          <label className="compact-search">
            <Search size={16} />
            <input
              placeholder="Search actions…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>
        {q.isPending ? (
          <Loading />
        ) : q.error ? (
          <ErrorPanel error={q.error} retry={() => void q.refetch()} />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Team member</th>
                  <th>Action</th>
                  <th>Record</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {q.data?.data.map((log) => (
                  <tr key={log.id}>
                    <td>{new Date(log.createdAt).toLocaleString()}</td>
                    <td>{log.actor?.name ?? 'System / kiosk'}</td>
                    <td>
                      <Badge value={log.action} />
                    </td>
                    <td>
                      {log.entity}
                      <small className="table-small">{log.entityId}</small>
                    </td>
                    <td>
                      <details>
                        <summary>View details</summary>
                        <pre>{JSON.stringify(log.details, null, 2)}</pre>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pagination">
          <span>
            Page {page} · {q.data?.meta?.total ?? 0} events
          </span>
          <div>
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <button
              disabled={page * 50 >= (q.data?.meta?.total ?? 0)}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
