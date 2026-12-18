import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CircleDollarSign,
  Clock3,
  Download,
  Gauge,
  Moon,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Sun,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from './services/api';
import type { UsageRecord, UsageSummary } from './types';
import MetricCard from './components/MetricCard';
import AlertCenter from './components/AlertCenter';
import ActivityTable from './components/ActivityTable';
import {
  buildAlerts,
  buildCsv,
  buildDailyTimeline,
  buildServiceBars,
  filterByDateRange,
  filterRecords,
  getDateWindow,
  sortRecords,
  summarizeRecords,
  type SortDirection,
  type SortKey,
  type StatusFilter,
} from './utils/analytics';

type NavSection = 'overview' | 'analytics' | 'services' | 'activity' | 'quality';
type ThemeMode = 'light' | 'dark';
type ActiveKpi = 'requests' | 'errors' | 'cost' | 'latency' | null;

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('pulseops-theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return 'light';
}

export default function App() {
  const [allRecords, setAllRecords] = useState<UsageRecord[]>([]);
  const [serverSummary, setServerSummary] = useState<UsageSummary | null>(null);
  const [services, setServices] = useState<string[]>([]);
  const [quality, setQuality] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Interactive filters (client-side over real API data — no redundant network calls).
  const [selectedService, setSelectedService] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [activeKpi, setActiveKpi] = useState<ActiveKpi>(null);

  // Sorting & pagination.
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Chart legend series visibility toggles.
  const [showRequestsSeries, setShowRequestsSeries] = useState(true);
  const [showOverlayErrorsSeries, setShowOverlayErrorsSeries] = useState(false);
  const [showErrorsSeries, setShowErrorsSeries] = useState(true);
  const [showCostSeries, setShowCostSeries] = useState(true);

  // Session-only alert acknowledgements.
  const [acknowledgedIds, setAcknowledgedIds] = useState<Set<string>>(() => new Set());

  // Navigation & theme.
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const activeRequestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('pulseops-theme', theme);
    } catch {
      // Ignore storage access errors.
    }
  }, [theme]);

  const load = useCallback(async () => {
    activeRequestRef.current?.abort();
    const controller = new AbortController();
    activeRequestRef.current = controller;

    setLoading(true);
    setError('');

    try {
      const [r, s, list, q] = await Promise.all([
        api.records('', controller.signal),
        api.summary('', controller.signal),
        api.services(controller.signal),
        api.quality(controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setAllRecords(r);
      setServerSummary(s);
      setServices(list);
      setQuality(q);
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      if (controller.signal.aborted) return;
      const message =
        err instanceof Error &&
        (err.message.startsWith('API error') || err.message.startsWith('API URL not configured'))
          ? `PulseOps API error: ${err.message}`
          : 'Unable to connect to the PulseOps API. Verify the backend service is running and reachable, then refresh.';
      setError(message);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      activeRequestRef.current?.abort();
    };
  }, [load]);

  const clearAllFilters = useCallback(() => {
    setSelectedService('');
    setStartDate('');
    setEndDate('');
    setQuery('');
    setStatusFilter('all');
    setActiveKpi(null);
    setPage(1);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const fullWindow = useMemo(() => getDateWindow(allRecords), [allRecords]);

  // Date-range filtered set drives service comparison bar chart so clicking any bar stays consistent.
  const dateScopedRecords = useMemo(
    () => filterByDateRange(allRecords, startDate, endDate),
    [allRecords, startDate, endDate],
  );

  // Date + service scoped set drives KPIs, trend charts, and alerts.
  const scopedRecords = useMemo(
    () => (selectedService ? dateScopedRecords.filter((r) => r.service === selectedService) : dateScopedRecords),
    [dateScopedRecords, selectedService],
  );

  const hasScopeFilter = Boolean(selectedService || startDate || endDate);

  const activeSummary = useMemo(() => {
    if (!hasScopeFilter && serverSummary) return serverSummary;
    if (allRecords.length === 0) return null;
    return summarizeRecords(scopedRecords, hasScopeFilter ? 0 : (serverSummary?.duplicateRecordsRemoved ?? 0));
  }, [hasScopeFilter, serverSummary, allRecords.length, scopedRecords]);

  const timeline = useMemo(() => buildDailyTimeline(scopedRecords), [scopedRecords]);
  const serviceBars = useMemo(() => buildServiceBars(dateScopedRecords), [dateScopedRecords]);
  const activeWindow = useMemo(() => getDateWindow(scopedRecords), [scopedRecords]);

  const filteredTableRecords = useMemo(
    () => filterRecords(scopedRecords, query, statusFilter),
    [scopedRecords, query, statusFilter],
  );

  const sortedTableRecords = useMemo(
    () => sortRecords(filteredTableRecords, sortKey, sortDirection),
    [filteredTableRecords, sortKey, sortDirection],
  );

  const alerts = useMemo(
    () => buildAlerts(allRecords, quality),
    [allRecords, quality],
  );

  const unackedAlertCount = useMemo(
    () => alerts.filter((a) => !acknowledgedIds.has(a.id)).length,
    [alerts, acknowledgedIds],
  );

  const activeFilterCount = [
    selectedService,
    startDate,
    endDate,
    query.trim(),
    statusFilter !== 'all' ? statusFilter : '',
  ].filter(Boolean).length;

  const hasActiveFilters = activeFilterCount > 0;

  const money = (v: number) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(v);

  const compact = (v: number) =>
    new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v);

  const jumpTo = (section: NavSection) => {
    setActiveNav(section);
    document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleServiceSelect = (service: string) => {
    setSelectedService(service);
    setPage(1);
  };

  const handleBarClick = (serviceName: string) => {
    setSelectedService((prev) => (prev === serviceName ? '' : serviceName));
    setPage(1);
  };

  const handleSortChange = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDirection(key === 'service' || key === 'region' || key === 'date' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const handleKpiClick = (kpi: Exclude<ActiveKpi, null>) => {
    if (kpi === 'requests') {
      setActiveKpi(activeKpi === 'requests' ? null : 'requests');
      setStatusFilter('all');
      setPage(1);
      jumpTo('activity');
      return;
    }
    const statusMap: Record<Exclude<ActiveKpi, 'requests' | null>, StatusFilter> = {
      errors: 'errors',
      cost: 'negative_cost',
      latency: 'missing_latency',
    };
    const nextStatus = statusMap[kpi];
    if (activeKpi === kpi && statusFilter === nextStatus) {
      setActiveKpi(null);
      setStatusFilter('all');
    } else {
      setActiveKpi(kpi);
      setStatusFilter(nextStatus);
    }
    setPage(1);
    jumpTo('activity');
  };

  const handlePresetDays = (days: number | null) => {
    if (days === null || !fullWindow.maxDate) {
      setStartDate('');
      setEndDate('');
    } else {
      const candidateStart = shiftIsoDate(fullWindow.maxDate, -(days - 1));
      setStartDate(candidateStart < fullWindow.minDate ? fullWindow.minDate : candidateStart);
      setEndDate(fullWindow.maxDate);
    }
    setPage(1);
  };

  const handleToggleAcknowledge = (id: string) => {
    setAcknowledgedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleJumpToAlert = (target: { service: string | null; date: string | null; filterStatus?: StatusFilter }) => {
    if (target.service) setSelectedService(target.service);
    if (target.date) {
      setStartDate(target.date);
      setEndDate(target.date);
    }
    if (target.filterStatus) {
      setStatusFilter(target.filterStatus);
      setActiveKpi(
        target.filterStatus === 'negative_cost'
          ? 'cost'
          : target.filterStatus === 'missing_latency'
            ? 'latency'
            : null,
      );
    }
    setPage(1);
    jumpTo('activity');
  };

  const handleExportCsv = () => {
    if (sortedTableRecords.length === 0) return;
    const csv = buildCsv(sortedTableRecords);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pulseops-usage-${selectedService || 'all'}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const chartGridColor = theme === 'dark' ? '#26344a' : '#edf0f5';
  const chartTickColor = theme === 'dark' ? '#95a6c2' : '#7f8ca3';
  const tooltipStyle =
    theme === 'dark'
      ? { backgroundColor: '#162235', border: '1px solid #2b3c57', borderRadius: '8px', color: '#e6edf8' }
      : { backgroundColor: '#ffffff', border: '1px solid #e4e9f1', borderRadius: '8px', color: '#182235' };

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Main navigation">
        <div className="brand">
          <div className="brand-mark"><Activity size={21} /></div>
          <div>
            <b>pulseops</b>
            <span>OPERATIONS INTELLIGENCE</span>
          </div>
        </div>
        <div className="workspace">
          <span className="workspace-dot" /> Production workspace
        </div>
        <div className="nav-label">WORKSPACE</div>
        <button
          type="button"
          className={`nav-item ${activeNav === 'overview' ? 'active' : ''}`}
          onClick={() => jumpTo('overview')}
        >
          <Gauge size={17} /> Overview
        </button>
        <button
          type="button"
          className={`nav-item ${activeNav === 'analytics' ? 'active' : ''}`}
          onClick={() => jumpTo('analytics')}
        >
          <Activity size={17} /> Usage analytics
        </button>
        <button
          type="button"
          className={`nav-item ${activeNav === 'services' ? 'active' : ''}`}
          onClick={() => jumpTo('services')}
        >
          <Server size={17} /> Services
        </button>
        <button
          type="button"
          className={`nav-item ${activeNav === 'activity' ? 'active' : ''}`}
          onClick={() => jumpTo('activity')}
        >
          <Clock3 size={17} /> Activity log
        </button>
        <button
          type="button"
          className={`nav-item ${activeNav === 'quality' ? 'active' : ''}`}
          onClick={() => jumpTo('quality')}
        >
          <ShieldCheck size={17} /> Alert center
          {unackedAlertCount > 0 && <span className="nav-badge">{unackedAlertCount}</span>}
        </button>
        <div className="sidebar-bottom">
          <div className="status-line">
            <span className="live-dot" /> Ingestion checks active
          </div>
          <div className="profile">
            <div className="avatar">PO</div>
            <div>
              <b>PulseOps Admin</b>
              <small>Operations team</small>
            </div>
          </div>
        </div>
      </aside>

      <main className="main">
        <header id="overview" className="topbar">
          <div>
            <div className="breadcrumb">Workspace <span>/</span> Overview</div>
            <h1>Service usage overview</h1>
            <p className="subtitle">Morning triage across requests, errors, latency, spend, and data quality.</p>
          </div>
          <div className="top-actions">
            <span className="date-pill">{activeWindow.label}</span>
            <button
              type="button"
              className="icon-button"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`View ${unackedAlertCount} unacknowledged alerts`}
              title={`${unackedAlertCount} unacknowledged alerts`}
              onClick={() => jumpTo('quality')}
            >
              <Bell size={17} />
              {unackedAlertCount > 0 && <i />}
            </button>
            <button
              type="button"
              className="action-button"
              disabled={sortedTableRecords.length === 0}
              onClick={handleExportCsv}
              title="Export currently filtered table rows to CSV"
            >
              <Download size={14} /> Export CSV
            </button>
            <button
              type="button"
              className="refresh-button"
              disabled={loading}
              onClick={() => void load()}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} /> {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </header>

        {error && (
          <div className="error-banner" role="alert">
            <AlertTriangle size={18} />
            <span>{error}</span>
          </div>
        )}

        <section className="toolbar" aria-label="Dashboard filters">
          <div className="toolbar-group">
            <label className="filter-label" htmlFor="service-filter">SERVICE</label>
            <select
              id="service-filter"
              value={selectedService}
              onChange={(e) => handleServiceSelect(e.target.value)}
            >
              <option value="">All services</option>
              {services.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          <div className="toolbar-group">
            <label className="filter-label" htmlFor="date-from">DATE RANGE</label>
            <input
              id="date-from"
              type="date"
              className="date-input"
              aria-label="Start date"
              min={fullWindow.minDate || undefined}
              max={endDate || fullWindow.maxDate || undefined}
              value={startDate}
              disabled={!fullWindow.minDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
            />
            <span className="range-sep">to</span>
            <input
              id="date-to"
              type="date"
              className="date-input"
              aria-label="End date"
              min={startDate || fullWindow.minDate || undefined}
              max={fullWindow.maxDate || undefined}
              value={endDate}
              disabled={!fullWindow.maxDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
            />
            <div className="preset-group" role="group" aria-label="Date range presets">
              <button
                type="button"
                className={`chip-button ${!startDate && !endDate ? 'chip-active' : ''}`}
                disabled={!fullWindow.minDate}
                onClick={() => handlePresetDays(null)}
              >
                All
              </button>
              <button
                type="button"
                className="chip-button"
                disabled={!fullWindow.minDate}
                onClick={() => handlePresetDays(7)}
              >
                7d
              </button>
              <button
                type="button"
                className="chip-button"
                disabled={!fullWindow.minDate}
                onClick={() => handlePresetDays(14)}
              >
                14d
              </button>
            </div>
          </div>

          <div className="toolbar-right">
            {hasActiveFilters && (
              <button type="button" className="clear-filters-btn" onClick={clearAllFilters}>
                <RotateCcw size={13} /> Clear filters ({activeFilterCount})
              </button>
            )}
            <span className="records-hint">
              {activeSummary?.recordCount ?? '—'} records
              {activeWindow.dayCount ? ` · ${activeWindow.dayCount}d` : ''}
            </span>
            <span className={`updated ${error ? 'updated-error' : ''}`}>
              {loading
                ? 'Updating…'
                : error
                  ? '● Disconnected'
                  : `● Live${lastUpdated ? ` · ${lastUpdated}` : ''}`}
            </span>
          </div>
        </section>

        <section className="metrics-grid" aria-label="Key performance indicators">
          <MetricCard
            label="Total requests"
            value={activeSummary ? compact(activeSummary.totalRequests) : '—'}
            detail={activeSummary ? `${activeSummary.totalRequests.toLocaleString()} total` : 'Across selected services'}
            tooltip="Sum of deduplicated requests in the selected service and date range. Click to show all matching rows."
            icon={<Zap size={18} />}
            active={activeKpi === 'requests'}
            activeHint="Showing all"
            onClick={() => handleKpiClick('requests')}
          />
          <MetricCard
            label="Error rate"
            value={activeSummary ? `${activeSummary.errorRate.toFixed(2)}%` : '—'}
            detail={activeSummary ? `${activeSummary.totalErrors.toLocaleString()} failed requests` : 'Failed request share'}
            tooltip="Total errors divided by total requests (exact ratio). Click to filter table to records with errors."
            icon={<Activity size={18} />}
            active={activeKpi === 'errors' && statusFilter === 'errors'}
            activeHint="Errors only"
            onClick={() => handleKpiClick('errors')}
          />
          <MetricCard
            label="Total cost"
            value={activeSummary ? money(activeSummary.totalCostUsd) : '—'}
            detail={
              activeSummary && activeSummary.invalidCostRecords > 0
                ? `${activeSummary.invalidCostRecords} negative excluded · USD`
                : 'Valid costs only · USD'
            }
            tooltip="Total valid USD spend with negative costs excluded from financial totals. Click to inspect excluded negative-cost rows."
            icon={<CircleDollarSign size={18} />}
            active={activeKpi === 'cost' && statusFilter === 'negative_cost'}
            activeHint="Negative cost"
            onClick={() => handleKpiClick('cost')}
          />
          <MetricCard
            label="Avg. p95 latency"
            value={activeSummary?.averageP95Ms == null ? '—' : `${Math.round(activeSummary.averageP95Ms)} ms`}
            detail={
              activeSummary && activeSummary.missingLatencyRecords > 0
                ? `${activeSummary.missingLatencyRecords} null excluded`
                : 'Null values excluded'
            }
            tooltip="Mean p95 latency across records with non-null measurements. Missing values stay null and are never treated as zero. Click to inspect missing-latency rows."
            icon={<Clock3 size={18} />}
            active={activeKpi === 'latency' && statusFilter === 'missing_latency'}
            activeHint="Missing p95"
            onClick={() => handleKpiClick('latency')}
          />
        </section>

        <section id="analytics" className="charts-grid">
          <article className="panel usage-panel">
            <div className="panel-heading">
              <div>
                <h2>Request volume</h2>
                <p>Daily traffic — toggle series using the legend</p>
              </div>
              <div className="legend-group">
                <button
                  type="button"
                  className={`legend-toggle ${showRequestsSeries ? '' : 'legend-off'}`}
                  aria-pressed={showRequestsSeries}
                  onClick={() => setShowRequestsSeries((v) => !v)}
                >
                  <i className="dot-requests" /> Requests
                </button>
                <button
                  type="button"
                  className={`legend-toggle ${showOverlayErrorsSeries ? '' : 'legend-off'}`}
                  aria-pressed={showOverlayErrorsSeries}
                  onClick={() => setShowOverlayErrorsSeries((v) => !v)}
                >
                  <i className="dot-errors" /> Errors
                </button>
              </div>
            </div>
            <div className="chart-area">
              {timeline.length > 0 && (showRequestsSeries || showOverlayErrorsSeries) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="requestsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#5b8def" stopOpacity={0.24} />
                        <stop offset="95%" stopColor="#5b8def" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="overlayErrorsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#e16a6a" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#e16a6a" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 5" vertical={false} stroke={chartGridColor} />
                    <XAxis dataKey="date" tickFormatter={(v: string) => v.slice(8)} tickLine={false} axisLine={false} tick={{ fill: chartTickColor, fontSize: 11 }} />
                    <YAxis yAxisId="req" tickFormatter={compact} tickLine={false} axisLine={false} tick={{ fill: chartTickColor, fontSize: 11 }} width={52} hide={!showRequestsSeries && showOverlayErrorsSeries} />
                    {showOverlayErrorsSeries && (
                      <YAxis yAxisId="err" orientation="right" tickFormatter={compact} tickLine={false} axisLine={false} tick={{ fill: '#e16a6a', fontSize: 11 }} width={44} />
                    )}
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v: number, name: string) => [v.toLocaleString(), name === 'requests' ? 'Requests' : 'Errors']}
                      labelFormatter={(v: string) => `Date: ${v}`}
                    />
                    {showRequestsSeries && (
                      <Area yAxisId="req" type="monotone" dataKey="requests" stroke="#5b8def" strokeWidth={2.4} fill="url(#requestsFill)" />
                    )}
                    {showOverlayErrorsSeries && (
                      <Area yAxisId="err" type="monotone" dataKey="errors" stroke="#e16a6a" strokeWidth={2} fill="url(#overlayErrorsFill)" />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="empty">
                  {loading
                    ? 'Loading usage trends…'
                    : timeline.length > 0
                      ? 'All series hidden — click a legend item above to display.'
                      : 'No usage data'}
                </div>
              )}
            </div>
          </article>

          <article id="services" className="panel services-panel">
            <div className="panel-heading">
              <div>
                <h2>Usage by service</h2>
                <p>Click any bar to filter by service</p>
              </div>
              {selectedService && (
                <button type="button" className="link-button" onClick={() => handleServiceSelect('')}>
                  Clear ({selectedService})
                </button>
              )}
            </div>
            <div className="bar-area">
              {serviceBars.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={serviceBars} layout="vertical" margin={{ top: 4, right: 14, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 5" horizontal={false} stroke={chartGridColor} />
                    <XAxis type="number" tickFormatter={compact} tickLine={false} axisLine={false} tick={{ fill: chartTickColor, fontSize: 10 }} />
                    <YAxis type="category" dataKey="service" width={108} tickLine={false} axisLine={false} tick={{ fill: chartTickColor, fontSize: 11 }} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v: number) => [v.toLocaleString(), 'Requests']}
                    />
                    <Bar
                      dataKey="requests"
                      radius={[0, 5, 5, 0]}
                      barSize={14}
                      cursor="pointer"
                      onClick={(data: { service?: string }) => {
                        if (data?.service) handleBarClick(data.service);
                      }}
                    >
                      {serviceBars.map((entry) => {
                        const isSelected = selectedService === entry.service;
                        const fill = !selectedService
                          ? '#6e91ed'
                          : isSelected
                            ? '#4779e7'
                            : theme === 'dark'
                              ? '#2b3c57'
                              : '#d6e0f5';
                        return <Cell key={entry.service} fill={fill} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="empty">{loading ? 'Loading services…' : 'No service data'}</div>
              )}
            </div>
          </article>
        </section>

        <section className="charts-grid charts-grid-secondary">
          <article className="panel">
            <div className="panel-heading">
              <div>
                <h2>Error trends</h2>
                <p>Daily error count across the selected scope</p>
              </div>
              <button
                type="button"
                className={`legend-toggle ${showErrorsSeries ? '' : 'legend-off'}`}
                aria-pressed={showErrorsSeries}
                onClick={() => setShowErrorsSeries((v) => !v)}
              >
                <i className="dot-errors" /> Errors
              </button>
            </div>
            <div className="chart-area chart-area-compact">
              {timeline.length > 0 && showErrorsSeries ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="errorsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#e16a6a" stopOpacity={0.2} />
                        <stop offset="95%" stopColor="#e16a6a" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 5" vertical={false} stroke={chartGridColor} />
                    <XAxis dataKey="date" tickFormatter={(v: string) => v.slice(8)} tickLine={false} axisLine={false} tick={{ fill: chartTickColor, fontSize: 11 }} />
                    <YAxis tickFormatter={compact} tickLine={false} axisLine={false} tick={{ fill: chartTickColor, fontSize: 11 }} width={48} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v: number) => [v.toLocaleString(), 'Errors']}
                      labelFormatter={(v: string) => `Date: ${v}`}
                    />
                    <Area type="monotone" dataKey="errors" stroke="#e16a6a" strokeWidth={2.2} fill="url(#errorsFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="empty">
                  {loading
                    ? 'Loading error trends…'
                    : timeline.length > 0
                      ? 'Series hidden — click legend to show.'
                      : 'No error data'}
                </div>
              )}
            </div>
          </article>

          <article className="panel">
            <div className="panel-heading">
              <div>
                <h2>Cost trends</h2>
                <p>Daily valid spend (negative costs excluded)</p>
              </div>
              <button
                type="button"
                className={`legend-toggle ${showCostSeries ? '' : 'legend-off'}`}
                aria-pressed={showCostSeries}
                onClick={() => setShowCostSeries((v) => !v)}
              >
                <i className="dot-cost" /> Valid USD
              </button>
            </div>
            <div className="chart-area chart-area-compact">
              {timeline.length > 0 && showCostSeries ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="costFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#34b386" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#34b386" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 5" vertical={false} stroke={chartGridColor} />
                    <XAxis dataKey="date" tickFormatter={(v: string) => v.slice(8)} tickLine={false} axisLine={false} tick={{ fill: chartTickColor, fontSize: 11 }} />
                    <YAxis tickFormatter={(v: number) => `$${compact(v)}`} tickLine={false} axisLine={false} tick={{ fill: chartTickColor, fontSize: 11 }} width={52} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(v: number) => [money(v), 'Valid cost']}
                      labelFormatter={(v: string) => `Date: ${v}`}
                    />
                    <Area type="monotone" dataKey="costUsd" stroke="#34b386" strokeWidth={2.2} fill="url(#costFill)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="empty">
                  {loading
                    ? 'Loading cost trends…'
                    : timeline.length > 0
                      ? 'Series hidden — click legend to show.'
                      : 'No cost data'}
                </div>
              )}
            </div>
          </article>
        </section>

        <section className="bottom-grid">
          <ActivityTable
            records={sortedTableRecords}
            services={services}
            selectedService={selectedService}
            onServiceChange={handleServiceSelect}
            query={query}
            onQueryChange={(value) => {
              setQuery(value);
              setPage(1);
            }}
            statusFilter={statusFilter}
            onStatusFilterChange={(next) => {
              setStatusFilter(next);
              setActiveKpi(
                next === 'errors'
                  ? 'errors'
                  : next === 'negative_cost'
                    ? 'cost'
                    : next === 'missing_latency'
                      ? 'latency'
                      : null,
              );
              setPage(1);
            }}
            sortKey={sortKey}
            sortDirection={sortDirection}
            onSortChange={handleSortChange}
            page={page}
            onPageChange={setPage}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            hasActiveFilters={hasActiveFilters}
            onClearAllFilters={clearAllFilters}
            loading={loading}
            money={money}
          />

          <AlertCenter
            alerts={alerts}
            acknowledgedIds={acknowledgedIds}
            onToggleAcknowledge={handleToggleAcknowledge}
            onResetAcknowledgements={() => setAcknowledgedIds(new Set())}
            onJumpToAlert={handleJumpToAlert}
            loading={loading}
            error={error}
          />
        </section>

        <footer>
          PulseOps <span>·</span> Service Usage Intelligence <span>·</span> Data window: {activeWindow.label}
        </footer>
      </main>
    </div>
  );
}
