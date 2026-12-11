import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Search,
  ShoppingBag,
  Utensils,
  Package,
  ChevronRight,
  Trash2,
  Plus,
  Check,
  Clock,
  Flame,
  Globe,
  ShieldCheck,
  ChefHat,
  Leaf,
  ChevronLeft,
  Pencil,
  Hamburger,
  Drumstick,
  Soup,
  CookingPot,
  CupSoda,
  IceCreamBowl,
  PackageOpen,
  UsersRound,
  LayoutGrid,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { useApp, linePrice, orderPayload, useLiveQuery } from '../../stores/app';
import {
  Brand,
  Price,
  FoodImage,
  Modal,
  Confirm,
  Quantity,
  Empty,
  Loading,
  ErrorPanel,
  Back,
  Badge,
} from '../../components/ui';
import type { Product, CartItem, Order } from '../../types';
import { Receipt } from '../../components/Receipt';
import { HostedPaymentActions } from '../../components/HostedPaymentActions';
import { openHostedPayment } from '../../services/payments';

const words = {
  en: {
    menu: 'Our menu',
    tag: 'Pick your favorites. We’ll make them fresh.',
    search: 'What are you craving?',
    all: 'All items',
    featured: 'Popular picks',
    cart: 'Your order',
    empty: 'Your order starts here',
    emptyText: 'Choose an item from the menu to get started.',
    checkout: 'Review order',
    add: 'Add to order',
    start: 'Start my order',
    dine: 'Dine in',
    take: 'Take out',
  },
  fil: {
    menu: 'Ang aming menu',
    tag: 'May masarap na naghihintay.',
    search: 'Ano ang gusto mong kainin?',
    all: 'Lahat',
    featured: 'Mga paborito',
    cart: 'Iyong order',
    empty: 'May paboritong naghihintay sa iyo',
    emptyText: 'Pumili ng masarap mula sa aming menu.',
    checkout: 'Suriin ang order',
    add: 'Idagdag sa order',
    start: 'Simulan ang order',
    dine: 'Dine in',
    take: 'Take out',
  },
};
function useWords() {
  const { language } = useApp();
  return words[language === 'fil' ? 'fil' : 'en'];
}
const categoryIcons = {
  Burgers: Hamburger,
  'Chicken Meals': Drumstick,
  'Rice Meals': Soup,
  Pasta: CookingPot,
  'Snacks & Sides': Utensils,
  Beverages: CupSoda,
  Desserts: IceCreamBowl,
  'Combo Meals': PackageOpen,
  'Family Meals': UsersRound,
};
function CategoryIcon({ name }: { name: string }) {
  const Icon = categoryIcons[name as keyof typeof categoryIcons] ?? Utensils;
  return <Icon size={19} aria-hidden="true" />;
}
export function Welcome() {
  const { settings, language, setLanguage, setDining, cart } = useApp();
  const { data: welcomeMenu } = useLiveQuery<Product[]>('products', '/products');
  const welcomeHero = welcomeMenu?.find((p) => p.featured && p.available);
  const { search: terminalSearch } = useLocation();
  useEffect(() => {
    const id = new URLSearchParams(terminalSearch).get('kiosk');
    if (id) localStorage.setItem('df-terminal', id);
  }, [terminalSearch]);
  const [start, setStart] = useState(false);
  const navigate = useNavigate();
  const t = useWords();
  return (
    <div className="welcome">
      <header className="welcome-header">
        <Brand />
        <div className="welcome-header-right">
          <span className="pill">
            <span className="status-dot" />
            Freshly made, every day
          </span>
          <button
            className="language-button"
            onClick={() => setLanguage(language === 'en' ? 'fil' : 'en')}
          >
            <Globe size={17} />
            {language === 'en' ? 'English' : 'Filipino'}
          </button>
        </div>
      </header>
      <main className="welcome-main">
        <section className="welcome-copy">
          <span className="eyebrow">
            <span className="tiny-line" /> WELCOME TO DINEFLOW
          </span>
          <h1>
            {language === 'fil' ? (
              <>
                Ano ang masarap
                <br />
                <em>ngayon?</em>
              </>
            ) : (
              <>
                What sounds
                <br />
                <em>good today?</em>
              </>
            )}
          </h1>
          <p>
            Burgers, rice meals, pasta, and something sweet for later.
            <br className="desktop-only" /> Choose your favorites. We’ll take care of the rest.
          </p>
          <button className="button welcome-start" onClick={() => setStart(true)}>
            {t.start}
            <ArrowRight size={22} />
          </button>
          {cart.length > 0 && (
            <Link className="resume-link" to="/kiosk/cart">
              Continue your existing order <ChevronRight size={15} />
            </Link>
          )}
          <div className="welcome-benefits">
            <span>
              <ChefHat />
              Made to order
            </span>
            <span>
              <Leaf />
              Fresh ingredients
            </span>
            <span>
              <Clock />
              Dine in or take out
            </span>
          </div>
        </section>
        <section className="welcome-visual" aria-label="Our signature cheeseburger">
          <FoodImage
            priority
            sizes="(max-width: 700px) 90vw, (max-width: 1400px) 48vw, 680px"
            src={welcomeHero?.imageUrl ?? '/assets/burger.jpg'}
            alt={welcomeHero?.name ?? 'Freshly prepared restaurant favorite'}
          />
          <div className="food-label">
            <span className="mini-icon">
              <Flame />
            </span>
            <div>
              <strong>FROM THE MENU</strong>
              <span>{welcomeHero?.name ?? 'Restaurant favorites'}</span>
            </div>
            <span className="food-label-price">
              {welcomeHero && <Price value={welcomeHero.price} />}
            </span>
          </div>
        </section>
      </main>
      <footer className="welcome-footer">
        <p>
          <ShieldCheck size={16} />
          Order here. We’ll make it fresh.
        </p>
        <div>
          <Link to="/queue">
            Live order board <ArrowUpRight size={14} />
          </Link>
          <span>•</span>
          <Link to="/login">
            Staff portal <ArrowUpRight size={14} />
          </Link>
        </div>
        <small>{settings?.address ?? 'Made with care in the Philippines'}</small>
      </footer>
      {start && (
        <DiningModal
          onClose={() => setStart(false)}
          onSelect={(value) => {
            setDining(value);
            navigate('/kiosk');
          }}
        />
      )}
    </div>
  );
}
export function DiningModal({
  onClose,
  onSelect,
}: {
  onClose: () => void;
  onSelect: (value: string) => void;
}) {
  const t = useWords();
  return (
    <Modal title="How are you dining today?" onClose={onClose}>
      <p className="muted">Settle in or take your favorites with you.</p>
      <div className="dining-options">
        <button onClick={() => onSelect('DINE_IN')}>
          <span>
            <Utensils size={40} />
          </span>
          <h3>{t.dine}</h3>
          <p>Make yourself at home</p>
          <ArrowRight />
        </button>
        <button onClick={() => onSelect('TAKE_OUT')}>
          <span>
            <ShoppingBag size={40} />
          </span>
          <h3>{t.take}</h3>
          <p>Good food on the go</p>
          <ArrowRight />
        </button>
      </div>
    </Modal>
  );
}
export function Kiosk() {
  const { cart, setCart, dining, setDining, language, setLanguage, user } = useApp();
  const t = useWords();
  const products = useLiveQuery<Product[]>('products', '/products');
  const categories = useLiveQuery<{ id: string; name: string; icon: string }[]>(
    'categories',
    '/categories',
  );
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);
  const [edit, setEdit] = useState<CartItem | null>(null);
  const [chooseDining, setChooseDining] = useState(!dining);
  const [clear, setClear] = useState(false);
  const data = products.data ?? [];
  const filtered = data.filter(
    (p) =>
      (category === 'all' ||
        (category === 'featured' ? p.featured || p.bestseller : p.categoryId === category)) &&
      `${p.name} ${p.description}`.toLowerCase().includes(search.toLowerCase()),
  );
  const total = cart.reduce((n, i) => n + linePrice(i) * i.quantity, 0);
  const count = cart.reduce((n, i) => n + i.quantity, 0);
  const hero = data.find((p) => p.featured && p.available);
  function select(p: Product, item: CartItem | null = null) {
    setEdit(item);
    setSelected(p);
  }
  return (
    <div className="kiosk-shell">
      <aside className="kiosk-sidebar">
        <Brand />
        <div className="sidebar-label">EXPLORE THE MENU</div>
        <nav aria-label="Menu categories">
          <button
            className={category === 'all' ? 'active' : ''}
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
          >
            <span aria-hidden="true">
              <LayoutGrid size={18} />
            </span>
            {t.all}
            <ChevronRight size={15} />
          </button>
          <button
            className={category === 'featured' ? 'active' : ''}
            aria-pressed={category === 'featured'}
            onClick={() => setCategory('featured')}
          >
            <span aria-hidden="true">
              <Flame size={18} />
            </span>
            {t.featured}
          </button>
          <div className="sidebar-rule" />
          {categories.data?.map((c) => (
            <button
              key={c.id}
              className={category === c.id ? 'active' : ''}
              aria-pressed={category === c.id}
              onClick={() => setCategory(c.id)}
            >
              <span>
                <CategoryIcon name={c.name} />
              </span>
              {c.name}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="small-flame">
            <Flame />
          </span>
          <strong>Made when you order.</strong>
          <p>
            Freshly prepared.
            <br />
            Just the way you like it.
          </p>
          <Link to="/">
            <ChevronLeft size={15} /> Back to welcome
          </Link>
        </div>
      </aside>
      <div className="kiosk-body">
        <header className="kiosk-topbar">
          <div className="mobile-brand">
            <Brand />
          </div>
          <div className="location-label">
            <span className="status-dot" />
            DINEFLOW KITCHEN
          </div>
          <div className="topbar-actions">
            {user && (
              <Link className="counter-pill" to="/cashier">
                Counter order
              </Link>
            )}
            <button className="pill dining-pill" onClick={() => setChooseDining(true)}>
              {dining === 'TAKE_OUT' ? <ShoppingBag size={16} /> : <Utensils size={16} />}{' '}
              {dining === 'TAKE_OUT' ? t.take : t.dine}
              <ChevronRight size={14} />
            </button>
            <button
              className="language-button"
              onClick={() => setLanguage(language === 'en' ? 'fil' : 'en')}
            >
              <Globe size={17} />
              {language === 'en' ? 'EN' : 'FIL'}
            </button>
          </div>
        </header>
        <div className="menu-and-cart">
          <main className="menu-main">
            <div className="menu-heading">
              <div>
                <span className="eyebrow">FRESH FROM OUR KITCHEN</span>
                <h1>
                  {t.menu}
                  <span>.</span>
                </h1>
                <p>{t.tag}</p>
              </div>
              <span className="menu-note">Customize any item before adding it.</span>
            </div>
            <label className="menu-search">
              <Search size={21} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.search}
                aria-label={t.search}
                type="search"
              />
              {search && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Clear search"
                  onClick={() => setSearch('')}
                >
                  <X size={18} />
                </button>
              )}
            </label>
            {hero && category === 'all' && !search && (
              <div className="menu-hero">
                <div>
                  <span className="hero-eyebrow">
                    <Flame size={14} /> POPULAR PICK
                  </span>
                  <h2>{hero.name}</h2>
                  <p className="hero-price">
                    <Price value={hero.price} />
                  </p>
                  <button onClick={() => select(hero)}>
                    Choose this <Plus size={16} />
                  </button>
                </div>
                <FoodImage
                  src={hero.imageUrl}
                  alt={hero.name}
                  sizes="(max-width: 600px) 46vw, (max-width: 1100px) 40vw, 460px"
                />
              </div>
            )}
            <div className="mobile-categories">
              <button
                className={category === 'all' ? 'active' : ''}
                aria-pressed={category === 'all'}
                onClick={() => setCategory('all')}
              >
                All items
              </button>
              {categories.data?.map((c) => (
                <button
                  className={category === c.id ? 'active' : ''}
                  aria-pressed={category === c.id}
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <div className="section-title">
              <h2>
                {category === 'all'
                  ? 'All favorites'
                  : category === 'featured'
                    ? 'Popular picks'
                    : categories.data?.find((c) => c.id === category)?.name}
              </h2>
              <span>{filtered.length} items</span>
            </div>
            {products.isPending ? (
              <Loading />
            ) : products.error ? (
              <ErrorPanel error={products.error} retry={() => void products.refetch()} />
            ) : !filtered.length ? (
              <Empty
                title="No bites found"
                description="Try a different search or explore another category."
              />
            ) : (
              <motion.div layout className="product-grid">
                {filtered.map((p) => (
                  <motion.article
                    layout
                    key={p.id}
                    className={`product-card ${!p.available ? 'unavailable' : ''}`}
                  >
                    <button
                      className="product-image-button"
                      onClick={() => select(p)}
                      disabled={!p.available}
                      aria-label={`Customize ${p.name}`}
                    >
                      <FoodImage src={p.imageUrl} alt={p.name} />
                      {!p.available && <span className="sold-out">Sold out for now</span>}
                    </button>
                    <div className="product-info">
                      <div className="product-meta">
                        <span className="product-category">{p.category?.name}</span>
                        {p.bestseller && <span className="product-tag">POPULAR</span>}
                      </div>
                      <h3>{p.name}</h3>
                      <p>{p.description}</p>
                      <div className="product-bottom">
                        <strong>
                          <Price value={p.price} />
                        </strong>
                        <button
                          className="add-button"
                          onClick={() => select(p)}
                          disabled={!p.available}
                          aria-label={`Add ${p.name}`}
                        >
                          <Plus size={16} />
                          <span>Add</span>
                        </button>
                      </div>
                    </div>
                  </motion.article>
                ))}
              </motion.div>
            )}
            <p className="menu-footnote">
              <Leaf size={14} />
              Allergen information and customization options are available on each item.
            </p>
          </main>
          <aside className="cart-sidebar">
            <div className="cart-heading">
              <h2>
                <ShoppingBag size={21} />
                {t.cart}
              </h2>
              <span>{String(count).padStart(2, '0')}</span>
            </div>
            <div className="cart-dining">
              <span>
                {dining === 'TAKE_OUT' ? <Package size={16} /> : <Utensils size={16} />}{' '}
                {dining === 'TAKE_OUT' ? t.take : t.dine}
              </span>
              <button onClick={() => setChooseDining(true)}>Change</button>
            </div>
            <div className="cart-items">
              {!cart.length ? (
                <div className="cart-empty">
                  <span>
                    <ShoppingBag size={38} />
                  </span>
                  <h3>{t.empty}</h3>
                  <p>{t.emptyText}</p>
                </div>
              ) : (
                cart.map((item) => (
                  <div className="cart-line" key={item.id}>
                    <FoodImage src={item.product.imageUrl} alt={item.product.name} />
                    <div>
                      <button
                        className="cart-line-name"
                        onClick={() =>
                          select(data.find((p) => p.id === item.product.id) ?? item.product, item)
                        }
                      >
                        {item.product.name}
                        <Pencil size={10} />
                      </button>
                      <p>
                        {item.product.modifierGroups
                          .flatMap((g) => g.options)
                          .filter((o) => item.modifierIds.includes(o.id))
                          .map((o) => o.name)
                          .join(', ') || 'Made just for you'}
                      </p>
                      <div className="cart-line-controls">
                        <Quantity
                          value={item.quantity}
                          onChange={(quantity) =>
                            setCart(cart.map((c) => (c.id === item.id ? { ...c, quantity } : c)))
                          }
                        />
                        <strong>
                          <Price value={linePrice(item) * item.quantity} />
                        </strong>
                        <button
                          className="remove-button"
                          aria-label={`Remove ${item.product.name}`}
                          onClick={() => setCart(cart.filter((i) => i.id !== item.id))}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="cart-footer">
              {cart.length > 0 && (
                <button className="clear-cart" onClick={() => setClear(true)}>
                  <Trash2 size={13} />
                  Clear order
                </button>
              )}
              <div className="cart-total">
                <span>Subtotal</span>
                <strong>
                  <Price value={total} />
                </strong>
              </div>
              <p className="cart-tax-note">Final total shown at checkout</p>
              <Link
                aria-disabled={!cart.length}
                className={`button checkout-button ${!cart.length ? 'disabled' : ''}`}
                to={cart.length ? '/kiosk/cart' : '#'}
              >
                {t.checkout}
                <ArrowRight size={19} />
              </Link>
              <p className="secure-note">
                <ShieldCheck size={13} />
                Freshly made. Securely ordered.
              </p>
            </div>
          </aside>
        </div>
      </div>
      <Link
        className="mobile-cart-button button"
        to="/kiosk/cart"
        aria-label={`${t.checkout}: ${count} ${count === 1 ? 'item' : 'items'}`}
      >
        <ShoppingBag size={20} />
        {count} {count === 1 ? 'item' : 'items'}
        <span>
          <Price value={total} />
        </span>
        <ArrowRight size={18} />
      </Link>
      {selected && <Customize product={selected} item={edit} onClose={() => setSelected(null)} />}{' '}
      {chooseDining && (
        <DiningModal
          onClose={() => setChooseDining(false)}
          onSelect={(value) => {
            setDining(value);
            setChooseDining(false);
          }}
        />
      )}
      {clear && (
        <Confirm
          title="Clear your order?"
          message="All selected items and customizations will be removed."
          onClose={() => setClear(false)}
          danger
          onConfirm={() => {
            setCart([]);
            setClear(false);
          }}
        />
      )}
    </div>
  );
}
export function Customize({
  product: p,
  item,
  onClose,
}: {
  product: Product;
  item?: CartItem | null;
  onClose: () => void;
}) {
  const { cart, setCart, toast } = useApp();
  const t = useWords();
  const [quantity, setQuantity] = useState(item?.quantity ?? 1);
  const [ids, setIds] = useState<string[]>(item?.modifierIds ?? []);
  const [instructions, setInstructions] = useState(item?.instructions ?? '');
  const [error, setError] = useState('');
  const price =
    p.price +
    p.modifierGroups
      .flatMap((g) => g.options)
      .filter((o) => ids.includes(o.id))
      .reduce((n, o) => n + o.price, 0);
  function add() {
    if (!p.available) {
      setError('This product is currently unavailable.');
      return;
    }
    if (!item && cart.length >= 30) {
      setError(
        'Your order can contain up to 30 selections. Please check out or adjust an existing item.',
      );
      return;
    }
    if (p.modifierGroups.flatMap((g) => g.options).some((o) => ids.includes(o.id) && !o.active)) {
      setError('A selected option is no longer available. Please choose another.');
      return;
    }
    for (const g of p.modifierGroups) {
      const n = g.options.filter((o) => ids.includes(o.id)).length;
      if (n < g.minSelections || n > g.maxSelections) {
        setError(`Please choose ${g.minSelections}–${g.maxSelections} for ${g.name}.`);
        return;
      }
    }
    const next = {
      id: item?.id ?? crypto.randomUUID(),
      product: p,
      quantity,
      modifierIds: ids,
      instructions,
    };
    setCart(item ? cart.map((c) => (c.id === item.id ? next : c)) : [...cart, next]);
    toast(item ? 'Your item has been updated.' : `${p.name} added to your order.`);
    onClose();
  }
  return (
    <Modal title={item ? 'Make it yours · Edit item' : 'Make it yours'} onClose={onClose} wide>
      <div className="customize-layout">
        <div className="customize-overview">
          <FoodImage
            src={p.imageUrl}
            alt={p.name}
            sizes="(max-width: 600px) calc(100vw - 72px), (max-width: 1100px) 44vw, 520px"
          />
          <div>
            <span className="eyebrow">YOUR SELECTION</span>
            <h2>{p.name}</h2>
            <p>{p.description}</p>
            {p.isCombo && <p className="product-photo-note">Main dish shown.</p>}
            <strong>
              <Price value={p.price} />
            </strong>
            <div className="dietary">
              {p.dietary && (
                <p>
                  <Leaf size={15} />
                  {p.dietary}
                </p>
              )}
              {p.allergens && <p>Allergens: {p.allergens}</p>}
              <p>
                <Clock size={15} />
                Approx. {p.prepMinutes} minutes
              </p>
            </div>
          </div>
        </div>
        <div className="customize-options">
          {p.modifierGroups.map((g) => (
            <fieldset key={g.id}>
              <legend>
                {g.name}
                <span>
                  {g.minSelections > 0 ? 'Required' : 'Optional'} · choose{' '}
                  {g.minSelections === g.maxSelections
                    ? g.maxSelections
                    : `up to ${g.maxSelections}`}
                </span>
              </legend>
              {g.options.map((o) => (
                <label
                  className={`modifier-choice ${ids.includes(o.id) ? 'selected' : ''}`}
                  key={o.id}
                >
                  <input
                    type={g.maxSelections === 1 ? 'radio' : 'checkbox'}
                    name={g.id}
                    checked={ids.includes(o.id)}
                    disabled={!o.active}
                    onClick={() => {
                      if (ids.includes(o.id) && g.minSelections === 0)
                        setIds(ids.filter((id) => id !== o.id));
                    }}
                    onChange={() => {
                      setError('');
                      if (ids.includes(o.id)) setIds(ids.filter((id) => id !== o.id));
                      else if (g.maxSelections === 1)
                        setIds([
                          ...ids.filter((id) => !g.options.some((option) => option.id === id)),
                          o.id,
                        ]);
                      else if (
                        g.options.filter((option) => ids.includes(option.id)).length <
                        g.maxSelections
                      )
                        setIds([...ids, o.id]);
                    }}
                  />
                  <span>
                    {o.name}
                    {!o.active && <small>Unavailable</small>}
                  </span>
                  <strong>
                    {o.price ? (
                      <>
                        +<Price value={o.price} />
                      </>
                    ) : (
                      'Included'
                    )}
                  </strong>
                </label>
              ))}
            </fieldset>
          ))}
          <label className="field-label">
            Special instructions
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              maxLength={300}
              placeholder="Special instructions, e.g. no onions"
            />
            <small>We’ll do our best. For severe allergies, please speak to staff.</small>
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="customize-bottom">
            <Quantity value={quantity} onChange={setQuantity} />
            <button className="button" onClick={add} disabled={!p.available}>
              {item ? 'Save changes' : t.add}
              <span>
                <Price value={price * quantity} />
              </span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
export function Cart() {
  const { cart, setCart, dining } = useApp();
  const [edit, setEdit] = useState<CartItem | null>(null);
  const [selected, setSelected] = useState<Product | null>(null);
  const [clear, setClear] = useState(false);
  const products = useLiveQuery<Product[]>('products', '/products');
  const total = cart.reduce((n, i) => n + linePrice(i) * i.quantity, 0);
  const ids = new Set(cart.flatMap((i) => i.product.recommendationIds));
  const recommendations =
    products.data
      ?.filter((p) => p.available && ids.has(p.id) && !cart.some((i) => i.product.id === p.id))
      .slice(0, 3) ?? [];
  return (
    <div className="flow-page">
      <header>
        <Brand />
        <span className="pill">Your order</span>
      </header>
      <main>
        <Back />
        <div className="flow-heading">
          <span className="eyebrow">BEFORE WE GET COOKING</span>
          <h1>Review your order.</h1>
          <p>
            {dining === 'TAKE_OUT'
              ? 'Packed with care, ready to go.'
              : 'Freshly made, served right here.'}
          </p>
        </div>
        {!cart.length ? (
          <Empty
            title="Your order is empty"
            description="Choose a dish from the menu to get started."
          >
            <Link to="/kiosk" className="button">
              Explore the menu <ArrowRight size={18} />
            </Link>
          </Empty>
        ) : (
          <>
            <div className="cart-review-list">
              {cart.map((item) => (
                <article key={item.id}>
                  <FoodImage src={item.product.imageUrl} alt={item.product.name} />
                  <div>
                    <h3>{item.product.name}</h3>
                    <p>
                      {item.product.modifierGroups
                        .flatMap((g) => g.options)
                        .filter((o) => item.modifierIds.includes(o.id))
                        .map((o) => o.name)
                        .join(' · ') || 'Original recipe'}
                    </p>
                    {item.instructions && <small>Note: {item.instructions}</small>}
                    <button className="text-button" onClick={() => setEdit(item)}>
                      <Pencil size={13} />
                      Customize
                    </button>
                  </div>
                  <Quantity
                    value={item.quantity}
                    onChange={(quantity) =>
                      setCart(cart.map((c) => (c.id === item.id ? { ...c, quantity } : c)))
                    }
                  />
                  <strong>
                    <Price value={linePrice(item) * item.quantity} />
                  </strong>
                  <button
                    className="icon-button"
                    aria-label={`Remove ${item.product.name}`}
                    onClick={() => setCart(cart.filter((c) => c.id !== item.id))}
                  >
                    <Trash2 size={18} />
                  </button>
                </article>
              ))}
            </div>
            <div className="review-totals">
              <button className="text-button" onClick={() => setClear(true)}>
                Clear order
              </button>
              <span>
                Subtotal{' '}
                <strong>
                  <Price value={total} />
                </strong>
              </span>
            </div>
            {recommendations.length > 0 && (
              <section className="recommendations">
                <span className="eyebrow">ON THE SIDE</span>
                <h2>Better together.</h2>
                <p>Add a side or drink if you?d like.</p>
                <div>
                  {recommendations.map((p) => (
                    <button key={p.id} onClick={() => setSelected(p)}>
                      <FoodImage src={p.imageUrl} alt={p.name} />
                      <span>
                        <strong>{p.name}</strong>
                        <Price value={p.price} />
                      </span>
                      <Plus size={18} />
                    </button>
                  ))}
                </div>
              </section>
            )}
            <div className="flow-actions">
              <Link to="/kiosk" className="button secondary">
                Keep exploring
              </Link>
              <Link to="/kiosk/checkout" className="button">
                Continue to checkout <ArrowRight size={19} />
              </Link>
            </div>
          </>
        )}
        {edit && (
          <Customize
            product={products.data?.find((p) => p.id === edit.product.id) ?? edit.product}
            item={edit}
            onClose={() => setEdit(null)}
          />
        )}{' '}
        {selected && <Customize product={selected} onClose={() => setSelected(null)} />}{' '}
        {clear && (
          <Confirm
            title="Clear this order?"
            message="Your selected items will be removed."
            onClose={() => setClear(false)}
            onConfirm={() => {
              setCart([]);
              setClear(false);
            }}
            danger
          />
        )}
      </main>
    </div>
  );
}
export function Checkout() {
  const { cart, setCart, dining, setDining, settings, toast } = useApp();
  const [method, setMethod] = useState('CASH');
  const [coupon, setCoupon] = useState('');
  const [applied, setApplied] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const items = orderPayload(cart);
  const quote = useQuery({
    queryKey: ['quote', items, applied],
    queryFn: () =>
      api<{
        subtotal: number;
        discount: number;
        tax: number;
        total: number;
        items: { name: string; unitPrice: number; lineTotal: number }[];
      }>('/orders/quote', { method: 'POST', body: { items, coupon: applied || undefined } }),
    enabled: cart.length > 0,
    retry: false,
  });
  async function submit() {
    setBusy(true);
    setError('');
    let createdOrderId: string | undefined;
    try {
      const base = {
        kioskId: localStorage.getItem('df-terminal') || undefined,
        dining,
        paymentMethod: method,
        items,
        coupon: applied || undefined,
        expectedTotal: quote.data?.total,
      };
      const fingerprint = JSON.stringify(base);
      let attempt;
      try {
        attempt = JSON.parse(sessionStorage.getItem('df-attempt') ?? 'null');
      } catch {}
      if (!attempt || attempt.fingerprint !== fingerprint) {
        attempt = {
          fingerprint,
          idempotencyKey: crypto.randomUUID(),
          accessToken: crypto.randomUUID() + crypto.randomUUID(),
        };
        sessionStorage.setItem('df-attempt', JSON.stringify(attempt));
      }
      const order = await api<Order>('/orders', {
        method: 'POST',
        body: { ...base, idempotencyKey: attempt.idempotencyKey, accessToken: attempt.accessToken },
      });
      createdOrderId = order.id;
      sessionStorage.setItem(
        'df-confirmation',
        JSON.stringify({ id: order.id, token: attempt.accessToken }),
      );
      sessionStorage.removeItem('df-attempt');
      setCart([]);
      navigate('/kiosk/confirmation', { replace: true });
      if (method !== 'CASH' && settings?.paymentMode.startsWith('paymongo_'))
        await openHostedPayment(order.id, attempt.accessToken);
    } catch (e) {
      const message = (e as Error).message;
      setError(message);
      if (createdOrderId)
        navigate('/kiosk/confirmation', { replace: true, state: { paymentError: message } });
      toast(message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flow-page">
      <header>
        <Brand />
        <span className="pill">
          <ShieldCheck size={16} />
          Secure checkout
        </span>
      </header>
      <main>
        <Back to="/kiosk/cart" label="Back to your order" />
        <div className="flow-heading">
          <span className="eyebrow">CHECKOUT</span>
          <h1>Checkout.</h1>
          <p>Review your order and choose how you’d like to pay.</p>
        </div>
        {!cart.length ? (
          <Empty
            title="No items to check out"
            description="Your favorites are waiting on the menu."
          >
            <Link className="button" to="/kiosk">
              Explore menu
            </Link>
          </Empty>
        ) : (
          <div className="checkout-layout">
            <section>
              <h2>Dining option</h2>
              <div className="segmented">
                <button
                  className={dining === 'DINE_IN' ? 'active' : ''}
                  onClick={() => setDining('DINE_IN')}
                >
                  <Utensils size={18} />
                  Dine in
                </button>
                <button
                  className={dining === 'TAKE_OUT' ? 'active' : ''}
                  onClick={() => setDining('TAKE_OUT')}
                >
                  <ShoppingBag size={18} />
                  Take out
                </button>
              </div>
              <h2>Choose your payment</h2>
              <div className="payment-options">
                {[
                  [
                    'CASH',
                    'Cash at the counter',
                    'Pay our cashier after placing your order.',
                    '\u20b1',
                  ],
                  ['GCASH', 'GCash', 'Pay using your GCash wallet.', 'G'],
                  ['MAYA', 'Maya', 'Pay using your Maya wallet.', 'm'],
                  ['CARD', 'Credit / Debit card', 'Pay securely by card.', '\u25b0'],
                  ['QRPH', 'QR Ph', 'Scan with a supported bank or e-wallet app.', 'QR'],
                ]
                  .filter(([id]) =>
                    (
                      settings?.paymentMethods ??
                      (settings?.paymentMode === 'sandbox'
                        ? ['CASH', 'GCASH', 'MAYA', 'CARD']
                        : ['CASH'])
                    ).includes(id),
                  )
                  .map(([id, name, description, icon]) => (
                    <label className={method === id ? 'selected' : ''} key={id}>
                      <input
                        type="radio"
                        name="payment"
                        value={id}
                        checked={method === id}
                        onChange={() => setMethod(id)}
                      />
                      <span className={`payment-icon payment-${id}`}>{icon}</span>
                      <div>
                        <strong>{name}</strong>
                        <small>
                          {id !== 'CASH' && settings?.paymentMode === 'sandbox'
                            ? 'Sandbox - staff verifies a test payment only.'
                            : description}
                        </small>
                      </div>
                      <span className="custom-radio" />
                    </label>
                  ))}
              </div>
              {method !== 'CASH' && (
                <div className="info-note">
                  <ShieldCheck size={20} />
                  <p>
                    {settings?.paymentMode === 'sandbox' ? (
                      <>
                        <strong>Demonstration payment</strong>No real money is collected. Staff
                        verifies the test payment.
                      </>
                    ) : settings?.paymentMode === 'paymongo_test' ? (
                      <>
                        <strong>PayMongo test checkout</strong>You will open a test payment page. No
                        real money is collected.
                      </>
                    ) : (
                      <>
                        <strong>Secure online payment</strong>You will continue to PayMongo to pay.
                        Your order is confirmed only after the payment provider verifies it.
                      </>
                    )}
                  </p>
                </div>
              )}
              <h2>Promo code</h2>
              <form
                className="coupon-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  setApplied(coupon.trim().toUpperCase());
                }}
              >
                <input
                  aria-label="Coupon code"
                  placeholder="Enter a promo code"
                  value={coupon}
                  onChange={(e) => setCoupon(e.target.value)}
                  maxLength={40}
                />
                <button className="button secondary">Apply</button>
                {applied && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setApplied('');
                      setCoupon('');
                    }}
                  >
                    Remove
                  </button>
                )}
              </form>
              {quote.error && (
                <p className="form-error" role="alert">
                  {quote.error.message}
                </p>
              )}
            </section>
            <aside className="checkout-summary">
              <h2>Order summary</h2>
              {cart.map((i, index) => (
                <div key={i.id} className="summary-line">
                  <span>
                    <b>{i.quantity}×</b> {quote.data?.items[index]?.name ?? i.product.name}
                    <small>
                      {i.product.modifierGroups
                        .flatMap((g) => g.options)
                        .filter((o) => i.modifierIds.includes(o.id))
                        .map((o) => o.name)
                        .join(', ')}
                      {i.instructions && ` · ${i.instructions}`}
                    </small>
                  </span>
                  <strong>
                    <Price
                      value={quote.data?.items[index]?.lineTotal ?? linePrice(i) * i.quantity}
                    />
                  </strong>
                </div>
              ))}
              {quote.data && (
                <>
                  <div className="bill-line">
                    <span>Subtotal</span>
                    <Price value={quote.data.subtotal} />
                  </div>
                  <div className="bill-line">
                    <span>Discount</span>
                    <span>
                      −<Price value={quote.data.discount} />
                    </span>
                  </div>
                  {settings?.taxBps !== 0 && (
                    <div className="bill-line">
                      <span>Configured tax ({(settings?.taxBps ?? 0) / 100}%)</span>
                      <Price value={quote.data.tax} />
                    </div>
                  )}
                  <div className="bill-total">
                    <span>Total to pay</span>
                    <strong>
                      <Price value={quote.data.total} />
                    </strong>
                  </div>
                </>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button
                className="button checkout-button"
                disabled={busy || !dining || !quote.data || quote.isFetching || !!quote.error}
                onClick={() => void submit()}
              >
                {busy
                  ? 'Preparing your order...'
                  : method !== 'CASH' && settings?.paymentMode.startsWith('paymongo_')
                    ? 'Continue to secure payment'
                    : 'Place my order'}
                <ArrowRight size={19} />
              </button>
              <p className="secure-note">
                <ShieldCheck size={14} />
                Prices & availability verified by the restaurant.
              </p>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
export function Confirmation() {
  const { setDining, settings, user } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  let saved: { id: string; token: string } | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem('df-confirmation') ?? 'null');
  } catch {}
  const order = useQuery({
    queryKey: ['confirmation', saved?.id],
    queryFn: () =>
      api<Order>(`/orders/${saved!.id}`, { headers: { Authorization: `Bearer ${saved!.token}` } }),
    enabled: !!saved,
    refetchInterval: 5000,
  });
  const [receipt, setReceipt] = useState(false);
  const o = order.data;
  return (
    <div className="confirmation-page">
      <Brand />
      {!saved ? (
        <Empty title="Ready for a new order?" description="Start fresh and find your favorites.">
          <Link className="button" to="/">
            Back to welcome
          </Link>
        </Empty>
      ) : order.isPending ? (
        <Loading />
      ) : order.error ? (
        <ErrorPanel error={order.error} retry={() => void order.refetch()} />
      ) : (
        o && (
          <main>
            <span className="confirmation-check">
              <Check size={36} />
            </span>
            <span className="eyebrow">ORDER RECEIVED</span>
            <h1>{o.status === 'CANCELLED' ? 'Your order has ended.' : 'You’re on the list.'}</h1>
            <p>
              {o.status === 'CANCELLED'
                ? 'Please speak to our cashier if you need help.'
                : 'Keep your number handy. We’ll take care of the delicious part.'}
            </p>
            <div className="queue-ticket">
              <span>YOUR ORDER NUMBER</span>
              <strong>{String(o.queueNumber).padStart(3, '0')}</strong>
              <small>{o.reference}</small>
              <div>
                <span>{o.dining === 'DINE_IN' ? 'Dine in' : 'Take out'}</span>
                <Badge value={o.paymentStatus} />
              </div>
            </div>
            <div className="confirmation-note">
              {o.status === 'CANCELLED' ? (
                <>
                  <strong>This order is closed.</strong>
                  <p>
                    Speak to the cashier if you paid and need help checking the payment or a refund.
                  </p>
                </>
              ) : o.paymentStatus === 'PENDING' ? (
                <>
                  <strong>
                    {o.paymentMethod === 'CASH'
                      ? 'Your next stop: the cashier.'
                      : o.payments.some((p) => p.gateway?.startsWith('paymongo_'))
                        ? 'Payment awaiting confirmation.'
                        : 'Sandbox payment awaiting verification.'}
                  </strong>
                  <p>
                    {o.paymentMethod === 'CASH'
                      ? `Please pay at the counter. Your reservation expires at ${new Date(o.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                      : o.payments.some((p) => p.gateway?.startsWith('paymongo_'))
                        ? 'Finish payment on the secure payment page, then check this order for confirmation.'
                        : 'No real funds are collected. Ask staff to verify the test payment from the POS.'}
                  </p>
                </>
              ) : (
                <>
                  <strong>
                    {o.status.replaceAll('_', ' ')} · Estimated {settings?.estimatedMinutes ?? 12}{' '}
                    minutes
                  </strong>
                  <p>Watch the order board for your number.</p>
                </>
              )}
            </div>
            <HostedPaymentActions
              order={o}
              token={saved.token}
              onUpdate={() => order.refetch()}
              autoCheck={new URLSearchParams(window.location.search).has('payment')}
              initialError={
                typeof location.state?.paymentError === 'string' ? location.state.paymentError : ''
              }
            />
            <div className="confirmation-summary">
              {o.items.map((i) => (
                <div key={i.id}>
                  <span>
                    {i.quantity}× {i.name}
                    <small>{i.modifiers.map((m) => m.name).join(', ')}</small>
                  </span>
                  <Price value={i.lineTotal} />
                </div>
              ))}
              <div className="bill-total">
                <span>Total</span>
                <strong>
                  <Price value={o.total} />
                </strong>
              </div>
            </div>
            <div className="flow-actions">
              <button className="button secondary" onClick={() => setReceipt(true)}>
                View & print receipt
              </button>
              <button
                className="button"
                onClick={() => {
                  sessionStorage.removeItem('df-confirmation');
                  setDining('');
                  navigate(user ? '/cashier' : '/', { replace: true });
                }}
              >
                {user ? 'Back to cashier' : 'Back to welcome'}
                <ArrowRight size={18} />
              </button>
            </div>
            <Link className="text-button" to="/queue">
              View live order board <ArrowUpRight size={14} />
            </Link>
          </main>
        )
      )}
      {receipt && o && (
        <Modal title="Your receipt" onClose={() => setReceipt(false)}>
          <Receipt order={o} />
        </Modal>
      )}
    </div>
  );
}
export function InactivityGuard() {
  const { pathname } = useLocation();
  const { settings, setCart, setDining } = useApp();
  const navigate = useNavigate();
  const [warning, setWarning] = useState(false);
  const [remaining, setRemaining] = useState(20);
  const [last, setLast] = useState(Date.now());
  const enabled = pathname === '/kiosk' || pathname === '/kiosk/cart';
  useEffect(() => {
    setLast(Date.now());
    setWarning(false);
  }, [pathname]);
  useEffect(() => {
    if (!enabled) return;
    const activity = () => {
      if (!warning) setLast(Date.now());
    };
    for (const event of ['pointerdown', 'keydown', 'scroll'])
      window.addEventListener(event, activity, { passive: true });
    return () => {
      for (const event of ['pointerdown', 'keydown', 'scroll'])
        window.removeEventListener(event, activity);
    };
  }, [enabled, warning]);
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      const idle = (Date.now() - last) / 1000;
      const limit = settings?.inactivitySeconds ?? 180;
      if (idle >= limit + 20) {
        setCart([]);
        setDining('');
        setWarning(false);
        navigate('/');
      } else if (idle >= limit) {
        setWarning(true);
        setRemaining(Math.ceil(limit + 20 - idle));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [enabled, last, settings, setCart, setDining, navigate]);
  return warning && enabled ? (
    <Modal
      title="Still feeling hungry?"
      onClose={() => {
        setWarning(false);
        setLast(Date.now());
      }}
    >
      <p>Your ordering session will reset in {remaining} seconds.</p>
      <button
        className="button"
        onClick={() => {
          setWarning(false);
          setLast(Date.now());
        }}
      >
        Keep my order
      </button>
    </Modal>
  ) : null;
}
