import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  ArrowUpRight,
  ArrowDownRight,
  Banknote,
  ShoppingBag,
  ChartNoAxesCombined,
  Clock,
  Download,
  CalendarDays,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { useApp, useLiveQuery } from '../../stores/app';
import { PageHeading, Price, Badge, Loading, ErrorPanel, Empty } from '../../components/ui';
import { money } from '../../../../shared/domain';
function day(d: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}
const colors = [
  '#233f35',
  '#a7422d',
  '#b98b3b',
  '#5f7d71',
  '#526d82',
  '#8b614c',
  '#728454',
  '#9d7d89',
  '#7c7166',
];
export function Dashboard({ reports = false }: { reports?: boolean }) {
  const { user } = useApp();
  const [from, setFrom] = useState(day(new Date(Date.now() - (reports ? 29 : 6) * 86400000)));
  const [to, setTo] = useState(day(new Date()));
  const [period, setPeriod] = useState('daily');
  const [metric, setMetric] = useState('sales');
  const [transactionSearch, setTransactionSearch] = useState('');
  const [transactionPage, setTransactionPage] = useState(1);
  const [transactionSort, setTransactionSort] = useState('date');
  const query = useLiveQuery<any>('report', `/reports?from=${from}&to=${to}`);
  const r = query.data;
  const reportRows = (r?.transactions ?? [])
    .filter((t: any) =>
      `${t.reference} ${t.status} ${t.payment} ${t.method}`
        .toLowerCase()
        .includes(transactionSearch.toLowerCase()),
    )
    .sort((a: any, b: any) =>
      transactionSort === 'net'
        ? b.net - a.net
        : String(b[transactionSort]).localeCompare(String(a[transactionSort])),
    );
  const today = useLiveQuery<any>(
    'today',
    `/reports?from=${day(new Date())}&to=${day(new Date())}`,
  );
  const k = reports ? r?.kpis : today.data?.kpis;
  return (
    <>
      <PageHeading
        eyebrow={reports ? 'RESTAURANT PERFORMANCE' : 'DAILY SERVICE'}
        title={reports ? 'Reports & analytics.' : 'Restaurant overview.'}
        description={
          reports
            ? 'Sales, orders, and inventory activity for the selected dates.'
            : `Hi ${user?.name.split(' ')[0] ?? 'team'}. Here’s how service is going today.`
        }
      >
        <a className="button secondary" href={`/api/reports/export.csv?from=${from}&to=${to}`}>
          <Download size={17} />
          Export CSV
        </a>
        {reports && (
          <a
            className="button"
            href={`/api/reports/export.pdf?from=${from}&to=${to}`}
            target="_blank"
            rel="noreferrer"
          >
            <Download size={17} />
            PDF report
          </a>
        )}
      </PageHeading>
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorPanel error={query.error} retry={() => void query.refetch()} />
      ) : (
        r && (
          <>
            <div className="stats-grid">
              <Stat
                title={reports ? 'Net recognized sales' : 'Today’s net sales'}
                icon={<Banknote />}
                value={<Price value={k?.sales ?? 0} />}
                foot={
                  k?.changePercent === null
                    ? 'No previous-period sales'
                    : `${(k?.changePercent ?? 0) >= 0 ? '+' : ''}${k?.changePercent ?? 0}% vs previous period`
                }
                trend={(k?.changePercent ?? 0) >= 0}
              />
              <Stat
                title="Total orders"
                icon={<ShoppingBag />}
                value={k?.totalOrders ?? 0}
                foot={`${k?.completed ?? 0} completed · ${k?.pending ?? 0} in progress`}
              />
              <Stat
                title="Average order value"
                icon={<ChartNoAxesCombined />}
                value={<Price value={k?.averageOrder ?? 0} />}
                foot="Net sales per verified paid order"
              />
              <Stat
                title="Average preparation"
                icon={<Clock />}
                value={
                  <>
                    {k?.averagePrepMinutes ?? 0}
                    <small> min</small>
                  </>
                }
                foot="From preparation started to ready"
              />
            </div>
            <div className="analytics-layout">
              <section className="surface revenue-chart">
                <div className="card-heading">
                  <div>
                    <span className="eyebrow">SALES PERFORMANCE</span>
                    <h2>{metric === 'sales' ? 'Revenue overview' : 'Order volume'}</h2>
                    <p>
                      From {from} to {to}
                    </p>
                  </div>
                  <div className="segmented mini">
                    <button
                      className={metric === 'sales' ? 'active' : ''}
                      onClick={() => setMetric('sales')}
                    >
                      Revenue
                    </button>
                    <button
                      className={metric === 'orders' ? 'active' : ''}
                      onClick={() => setMetric('orders')}
                    >
                      Orders
                    </button>
                  </div>
                </div>
                <div className="chart-controls">
                  <div className="tabs">
                    {['hourly', 'daily', 'weekly', 'monthly'].map((p) => (
                      <button
                        key={p}
                        className={period === p ? 'active' : ''}
                        onClick={() => setPeriod(p)}
                      >
                        {p[0].toUpperCase() + p.slice(1)}
                      </button>
                    ))}
                  </div>
                  <div className="date-range">
                    <CalendarDays size={15} />
                    <input
                      type="date"
                      aria-label="Start date"
                      value={from}
                      max={to}
                      onChange={(e) => {
                        if (e.target.value) setFrom(e.target.value);
                      }}
                    />
                    <span>—</span>
                    <input
                      type="date"
                      aria-label="End date"
                      value={to}
                      min={from}
                      onChange={(e) => {
                        if (e.target.value) setTo(e.target.value);
                      }}
                    />
                  </div>
                </div>
                <div className="chart" style={{ height: 260 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={r[period]} margin={{ top: 15, right: 18, left: 0, bottom: 5 }}>
                      <defs>
                        <linearGradient id="revenue-fill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--forest)" stopOpacity={0.22} />
                          <stop offset="100%" stopColor="var(--forest)" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        vertical={false}
                        strokeDasharray="4 5"
                        stroke="var(--border)"
                      />
                      <XAxis
                        dataKey="name"
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 12, fill: 'var(--muted)' }}
                        tickFormatter={(value) => (period === 'hourly' ? value : value.slice(5))}
                      />
                      <YAxis
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 12, fill: 'var(--muted)' }}
                        tickFormatter={(value) =>
                          metric === 'sales' ? `₱${Math.round(value / 100)}` : value
                        }
                      />
                      <Tooltip
                        contentStyle={{ borderRadius: 12, border: '1px solid #eee' }}
                        formatter={(value: any) =>
                          metric === 'sales' ? money(Number(value)) : value
                        }
                      />
                      <Area
                        isAnimationActive={false}
                        type="monotone"
                        dataKey={metric}
                        stroke="var(--forest)"
                        strokeWidth={3}
                        fill="url(#revenue-fill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div className="chart-footer">
                  <span>
                    <i />
                    Net sales exclude cancelled & unpaid orders, and completed refunds.
                  </span>
                  <strong>
                    <Price value={r.kpis.sales} />
                    <small>total in range</small>
                  </strong>
                </div>
              </section>
              <section className="surface best-sellers">
                <div className="card-heading">
                  <div>
                    <span className="eyebrow">MENU PERFORMANCE</span>
                    <h2>Best sellers</h2>
                  </div>
                  <span className="small-icon">
                    <ShoppingBag size={20} />
                  </span>
                </div>
                {!r.products.length ? (
                  <Empty
                    title="A clean slate"
                    description="Your best sellers will appear after verified sales."
                  />
                ) : (
                  <div className="bestseller-list">
                    {r.products.slice(0, 5).map((p: any, i: number) => (
                      <div key={p.name}>
                        <span className="rank">{String(i + 1).padStart(2, '0')}</span>
                        <div>
                          <strong>{p.name}</strong>
                          <small>{p.quantity} sold</small>
                          <div className="sales-progress">
                            <i
                              style={{
                                width: `${Math.round((p.quantity / r.products[0].quantity) * 100)}%`,
                              }}
                            />
                          </div>
                        </div>
                        <b>
                          <Price value={p.sales} />
                        </b>
                      </div>
                    ))}
                  </div>
                )}
                <Link to="/admin/menu" className="card-link">
                  Explore your menu <ArrowUpRight size={15} />
                </Link>
              </section>
            </div>
            <div className="dashboard-bottom">
              <section className="surface">
                <div className="card-heading">
                  <div>
                    <span className="eyebrow">RECENT ACTIVITY</span>
                    <h2>Latest orders</h2>
                  </div>
                  <Link to="/admin/orders" className="text-button">
                    View all <ArrowUpRight size={15} />
                  </Link>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Dining</th>
                        <th>Status</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.transactions
                        .slice(-6)
                        .reverse()
                        .map((o: any) => (
                          <tr key={o.id}>
                            <td className="semibold">{o.reference}</td>
                            <td>{o.dining === 'DINE_IN' ? 'Dine in' : 'Take out'}</td>
                            <td>
                              <Badge value={o.status} />
                            </td>
                            <td>
                              <Price value={o.total} />
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  {!r.transactions.length && (
                    <Empty
                      title="No orders in this range"
                      description="Adjust your dates to explore your history."
                    />
                  )}
                </div>
              </section>
              <section className="surface stock-watch">
                <div className="card-heading">
                  <div>
                    <span className="eyebrow">INVENTORY</span>
                    <h2>Stock watch</h2>
                  </div>
                  <span className="small-icon warning-icon">
                    <AlertTriangle size={19} />
                  </span>
                </div>
                {r.lowStock.length ? (
                  r.lowStock.slice(0, 5).map((i: any) => (
                    <div className="stock-watch-line" key={i.id}>
                      <span>
                        <strong>{i.name}</strong>
                        <small>{i.sku}</small>
                      </span>
                      <span className="stock-low">
                        {i.stock - i.reserved} {i.unit}
                        <small>available</small>
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="stock-healthy">
                    <CheckCircle2 />
                    <strong>Well stocked, well prepared.</strong>
                    <p>All ingredients are above their thresholds.</p>
                  </div>
                )}
                <Link className="card-link" to="/admin/inventory">
                  Manage inventory <ArrowUpRight size={15} />
                </Link>
              </section>
            </div>
            {reports && (
              <>
                <div className="report-summary">
                  <span>
                    Completed: <b>{r.kpis.completed}</b>
                  </span>
                  <span>
                    Cancelled: <b>{r.kpis.cancelled}</b>
                  </span>
                  <span>
                    Discounts:{' '}
                    <b>
                      <Price value={r.kpis.discounts} />
                    </b>
                  </span>
                  <span>
                    Refunds:{' '}
                    <b>
                      <Price value={r.kpis.refunds} />
                    </b>
                  </span>
                  <span>
                    Inventory value:{' '}
                    <b>
                      <Price value={r.kpis.inventoryValue} />
                    </b>
                  </span>
                </div>
                <div className="report-charts">
                  <MiniBar title="Sales by category" data={r.categories} />
                  <MiniBar title="Sales by payment method" data={r.paymentMethods} />
                  <section className="surface">
                    <h2>Dine in vs take out</h2>
                    <div style={{ height: 220 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            isAnimationActive={false}
                            data={r.dining}
                            dataKey="orders"
                            nameKey="name"
                            innerRadius={55}
                            outerRadius={80}
                            paddingAngle={5}
                          >
                            {r.dining.map((_: any, i: number) => (
                              <Cell key={i} fill={colors[i]} />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="chart-legend">
                      {r.dining.map((d: any, i: number) => (
                        <span key={i}>
                          <i style={{ background: colors[i] }} />
                          {d.name.replaceAll('_', ' ')} · {d.orders}
                        </span>
                      ))}
                    </div>
                  </section>
                  <MiniBar title="Peak ordering hours" data={r.hourly} metric="orders" />
                </div>
                <div className="surface report-transactions">
                  <div className="card-heading">
                    <h2>Transaction report</h2>
                    <input
                      aria-label="Search report transactions"
                      placeholder="Search reference or status"
                      value={transactionSearch}
                      onChange={(e) => {
                        setTransactionSearch(e.target.value);
                        setTransactionPage(1);
                      }}
                    />
                    <select
                      aria-label="Sort report transactions"
                      value={transactionSort}
                      onChange={(e) => {
                        setTransactionSort(e.target.value);
                        setTransactionPage(1);
                      }}
                    >
                      <option value="date">Newest first</option>
                      <option value="reference">Reference</option>
                      <option value="net">Highest net sales</option>
                    </select>
                    <button className="button secondary" onClick={() => window.print()}>
                      Print report
                    </button>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Reference</th>
                          <th>Status</th>
                          <th>Payment</th>
                          <th>Gross</th>
                          <th>Discount</th>
                          <th>Refunded</th>
                          <th>Recognized net</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportRows
                          .slice((transactionPage - 1) * 20, transactionPage * 20)
                          .map((t: any) => (
                            <tr key={t.id}>
                              <td>{t.reference}</td>
                              <td>
                                <Badge value={t.status} />
                              </td>
                              <td>
                                <Badge value={t.payment} />
                              </td>
                              <td>
                                <Price value={t.total} />
                              </td>
                              <td>
                                <Price value={t.discount} />
                              </td>
                              <td>
                                <Price value={t.refunded} />
                              </td>
                              <td>
                                <Price value={t.net} />
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="pagination">
                    <span>
                      {reportRows.length} matching transactions · Page {transactionPage}
                    </span>
                    <div>
                      <button
                        disabled={transactionPage <= 1}
                        onClick={() => setTransactionPage(transactionPage - 1)}
                      >
                        Previous
                      </button>
                      <button
                        disabled={transactionPage * 20 >= reportRows.length}
                        onClick={() => setTransactionPage(transactionPage + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </div>
                <section className="surface report-transactions">
                  <div className="card-heading">
                    <h2>Ingredient consumption & wastage</h2>
                    <a
                      className="button secondary"
                      href={`/api/reports/inventory.csv?from=${from}&to=${to}`}
                    >
                      <Download size={16} />
                      Export movements
                    </a>
                  </div>
                  {r.consumption?.length ? (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Ingredient</th>
                            <th>Consumed</th>
                            <th>Wastage</th>
                            <th>Unit</th>
                          </tr>
                        </thead>
                        <tbody>
                          {r.consumption.map((row: any) => (
                            <tr key={row.name}>
                              <td>{row.name}</td>
                              <td>{row.quantity}</td>
                              <td>{row.wastage}</td>
                              <td>{row.unit}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <Empty
                      title="No ingredient consumption in this range"
                      description="Stock deductions appear when paid orders start preparation."
                    />
                  )}
                </section>
              </>
            )}
          </>
        )
      )}
    </>
  );
}
function Stat({
  title,
  value,
  foot,
  icon,
  trend,
}: {
  title: string;
  value: React.ReactNode;
  foot: string;
  icon: React.ReactNode;
  trend?: boolean;
}) {
  return (
    <div className="stat-card">
      <div>
        <span>{title}</span>
        <i>{icon}</i>
      </div>
      <strong>{value}</strong>
      <p className={trend === undefined ? '' : trend ? 'positive' : 'negative'}>
        {trend !== undefined && (trend ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />)}
        {foot}
      </p>
    </div>
  );
}
function MiniBar({
  title,
  data,
  metric = 'sales',
}: {
  title: string;
  data: any[];
  metric?: string;
}) {
  return (
    <section className="surface mini-chart">
      <h2>{title}</h2>
      <div style={{ height: 230 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 20, right: 15, left: 0, bottom: 15 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 5" stroke="var(--border)" />
            <XAxis dataKey="name" tick={{ fontSize: 9 }} tickLine={false} axisLine={false} />
            <YAxis
              tick={{ fontSize: 12 }}
              tickFormatter={(v) => (metric === 'sales' ? `₱${v / 100}` : v)}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip formatter={(v: any) => (metric === 'sales' ? money(Number(v)) : v)} />
            <Bar
              isAnimationActive={false}
              dataKey={metric}
              fill="var(--forest)"
              radius={[5, 5, 0, 0]}
              maxBarSize={35}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
