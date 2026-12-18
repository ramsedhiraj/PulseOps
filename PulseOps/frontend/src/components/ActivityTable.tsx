import { Fragment, useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Search,
  X,
} from 'lucide-react';
import type { UsageRecord } from '../types';
import {
  getRecordStatusFlags,
  paginateRecords,
  type SortDirection,
  type SortKey,
  type StatusFilter,
} from '../utils/analytics';

interface ActivityTableProps {
  records: UsageRecord[];
  services: string[];
  selectedService: string;
  onServiceChange: (service: string) => void;
  query: string;
  onQueryChange: (query: string) => void;
  statusFilter: StatusFilter;
  onStatusFilterChange: (status: StatusFilter) => void;
  sortKey: SortKey;
  sortDirection: SortDirection;
  onSortChange: (key: SortKey) => void;
  page: number;
  onPageChange: (page: number) => void;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  hasActiveFilters: boolean;
  onClearAllFilters: () => void;
  loading: boolean;
  money: (value: number) => string;
}

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'service', label: 'SERVICE' },
  { key: 'date', label: 'DATE' },
  { key: 'region', label: 'REGION' },
  { key: 'requests', label: 'REQUESTS' },
  { key: 'errors', label: 'ERRORS' },
  { key: 'p95Ms', label: 'P95 LATENCY' },
  { key: 'costUsd', label: 'COST' },
];

export default function ActivityTable({
  records,
  services,
  selectedService,
  onServiceChange,
  query,
  onQueryChange,
  statusFilter,
  onStatusFilterChange,
  sortKey,
  sortDirection,
  onSortChange,
  page,
  onPageChange,
  pageSize,
  onPageSizeChange,
  hasActiveFilters,
  onClearAllFilters,
  loading,
  money,
}: ActivityTableProps) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const { pageCount, currentPage, startDisplay, endDisplay, visible } = paginateRecords(
    records,
    page,
    pageSize,
  );

  const rowKey = (r: UsageRecord) => `${r.service}|${r.date}|${r.region}|${r.requests}|${r.errors}|${r.costUsd}`;

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown size={12} className="sort-icon-idle" />;
    return sortDirection === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />;
  };

  return (
    <article id="activity" className="panel table-panel">
      <div className="panel-heading table-heading">
        <div>
          <h2>Service activity</h2>
          <p>Click any row arrow to inspect full record details</p>
        </div>
        <div className="table-controls">
          <div className="search-box">
            <Search size={14} aria-hidden="true" />
            <input
              aria-label="Search service, region, or date"
              placeholder="Search service, region, or date"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                aria-label="Clear search"
                onClick={() => onQueryChange('')}
              >
                <X size={13} />
              </button>
            )}
          </div>
          <select
            aria-label="Filter table by service"
            className="inline-select"
            value={selectedService}
            onChange={(e) => onServiceChange(e.target.value)}
          >
            <option value="">All services</option>
            {services.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Filter table by status"
            className="inline-select"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as StatusFilter)}
          >
            <option value="all">All statuses</option>
            <option value="healthy">Healthy only</option>
            <option value="errors">Has errors</option>
            <option value="missing_latency">Missing latency</option>
            <option value="negative_cost">Negative cost</option>
            <option value="suspicious">Suspicious volume</option>
          </select>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="expand-col" aria-label="Details" />
              {COLUMNS.map((col) => {
                const isSorted = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    aria-sort={isSorted ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      className={`sort-header ${isSorted ? 'sort-header-active' : ''}`}
                      onClick={() => onSortChange(col.key)}
                    >
                      {col.label}
                      {renderSortIcon(col.key)}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const key = rowKey(r);
              const isExpanded = expandedKey === key;
              const flags = getRecordStatusFlags(r);
              const recordErrorRate = r.requests > 0 ? ((r.errors / r.requests) * 100).toFixed(3) : '0.000';
              const rowClasses = [
                flags.isSuspicious ? 'suspicious-row' : '',
                flags.isNegativeCost ? 'negative-row' : '',
                isExpanded ? 'expanded-parent-row' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <Fragment key={key}>
                  <tr className={rowClasses}>
                    <td className="expand-col">
                      <button
                        type="button"
                        className="expand-button"
                        aria-expanded={isExpanded}
                        aria-label={`${isExpanded ? 'Collapse' : 'Expand'} details for ${r.service} on ${r.date}`}
                        onClick={() => setExpandedKey(isExpanded ? null : key)}
                      >
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronRight size={14} />}
                      </button>
                    </td>
                    <td>
                      <span className="service-dot" />
                      {r.service}
                      {flags.isSuspicious && (
                        <span
                          className="suspicious-tag"
                          title="Unusually high payments-api volume; source label retained for review"
                        >
                          Suspicious
                        </span>
                      )}
                    </td>
                    <td>{r.date}</td>
                    <td><span className="region-tag">{r.region}</span></td>
                    <td>{r.requests.toLocaleString()}</td>
                    <td className={r.errors > 0 ? 'error-value' : ''}>{r.errors.toLocaleString()}</td>
                    <td>{r.p95Ms == null ? <span className="null-tag">Missing</span> : `${r.p95Ms} ms`}</td>
                    <td>
                      {flags.isNegativeCost ? (
                        <span className="cost-flagged-wrap">
                          <span className="negative-cost">{money(r.costUsd)}</span>
                          <span className="negative-cost">Excluded</span>
                        </span>
                      ) : (
                        money(r.costUsd)
                      )}
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="detail-row">
                      <td colSpan={8}>
                        <div className="detail-grid">
                          <div>
                            <small>Canonical service</small>
                            <b>{r.service}</b>
                          </div>
                          <div>
                            <small>Date &amp; region</small>
                            <b>{r.date} · {r.region}</b>
                          </div>
                          <div>
                            <small>Error rate</small>
                            <b>{recordErrorRate}% ({r.errors.toLocaleString()} / {r.requests.toLocaleString()})</b>
                          </div>
                          <div>
                            <small>p95 latency</small>
                            <b>{r.p95Ms == null ? 'null (excluded from average)' : `${r.p95Ms} ms`}</b>
                          </div>
                          <div>
                            <small>Recorded cost</small>
                            <b>{money(r.costUsd)}{flags.isNegativeCost ? ' — excluded from valid totals' : ''}</b>
                          </div>
                          <div>
                            <small>Data quality status</small>
                            <b>
                              {flags.isHealthy
                                ? 'Healthy'
                                : [
                                    flags.isSuspicious ? 'Suspicious volume spike' : '',
                                    flags.isNegativeCost ? 'Negative cost flagged' : '',
                                    flags.isMissingLatency ? 'Missing p95 latency' : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </b>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {records.length === 0 && (
          <div className="empty empty-table">
            <p>{loading ? 'Loading usage records…' : 'No records match the current filters.'}</p>
            {!loading && hasActiveFilters && (
              <button type="button" className="secondary-button" onClick={onClearAllFilters}>
                Clear all filters
              </button>
            )}
          </div>
        )}
      </div>

      <div className="table-footer">
        <div className="footer-left">
          <span>
            Showing {startDisplay}–{endDisplay} of {records.length} records
          </span>
          <label className="page-size-label">
            Rows:
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
            >
              {[8, 15, 25, 50].map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
          </label>
        </div>
        <span className="pagination">
          <button
            type="button"
            aria-label="Previous page"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          >
            <ChevronLeft size={14} />
          </button>
          <b>{currentPage} / {pageCount}</b>
          <button
            type="button"
            aria-label="Next page"
            disabled={currentPage >= pageCount}
            onClick={() => onPageChange(Math.min(pageCount, currentPage + 1))}
          >
            <ChevronRight size={14} />
          </button>
        </span>
      </div>
    </article>
  );
}
