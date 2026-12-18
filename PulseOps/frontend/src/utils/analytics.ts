import type { UsageRecord, UsageSummary } from '../types/index.ts';

export const SUSPICIOUS_PAYMENTS_REQUEST_THRESHOLD = 300_000;

export type StatusFilter =
  | 'all'
  | 'healthy'
  | 'errors'
  | 'missing_latency'
  | 'negative_cost'
  | 'suspicious';

export type SortKey =
  | 'service'
  | 'date'
  | 'region'
  | 'requests'
  | 'errors'
  | 'p95Ms'
  | 'costUsd';

export type SortDirection = 'asc' | 'desc';

export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface AlertItem {
  id: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  service: string | null;
  date: string | null;
  filterStatus?: StatusFilter;
}

export interface DailyPoint {
  date: string;
  requests: number;
  errors: number;
  costUsd: number;
}

export interface ServiceBar {
  service: string;
  requests: number;
  errors: number;
  costUsd: number;
}

export interface RecordStatusFlags {
  isSuspicious: boolean;
  isNegativeCost: boolean;
  isMissingLatency: boolean;
  hasErrors: boolean;
  isHealthy: boolean;
}

export function isSuspiciousPaymentsRecord(record: UsageRecord): boolean {
  return record.service === 'payments-api' && record.requests > SUSPICIOUS_PAYMENTS_REQUEST_THRESHOLD;
}

export function getRecordStatusFlags(record: UsageRecord): RecordStatusFlags {
  const isSuspicious = isSuspiciousPaymentsRecord(record);
  const isNegativeCost = record.costUsd !== null && record.costUsd < 0;
  const isMissingLatency = record.p95Ms === null;
  const hasErrors = record.errors > 0;
  const isHealthy = !isSuspicious && !isNegativeCost && !isMissingLatency;
  return { isSuspicious, isNegativeCost, isMissingLatency, hasErrors, isHealthy };
}

export function buildDailyTimeline(records: UsageRecord[]): DailyPoint[] {
  const byDate = new Map<string, { date: string; requests: number; errors: number; costCents: number }>();

  for (const record of records) {
    let point = byDate.get(record.date);
    if (!point) {
      point = { date: record.date, requests: 0, errors: 0, costCents: 0 };
      byDate.set(record.date, point);
    }
    point.requests += record.requests;
    point.errors += record.errors;
    if (record.costUsd !== null && record.costUsd >= 0) {
      point.costCents += Math.round(record.costUsd * 100);
    }
  }

  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date, requests, errors, costCents }) => ({
      date,
      requests,
      errors,
      costUsd: costCents / 100,
    }));
}

export function buildServiceBars(records: UsageRecord[]): ServiceBar[] {
  const byService = new Map<string, { service: string; requests: number; errors: number; costCents: number }>();

  for (const record of records) {
    let entry = byService.get(record.service);
    if (!entry) {
      entry = { service: record.service, requests: 0, errors: 0, costCents: 0 };
      byService.set(record.service, entry);
    }
    entry.requests += record.requests;
    entry.errors += record.errors;
    if (record.costUsd !== null && record.costUsd >= 0) {
      entry.costCents += Math.round(record.costUsd * 100);
    }
  }

  return Array.from(byService.values())
    .sort((a, b) => b.requests - a.requests)
    .map(({ service, requests, errors, costCents }) => ({
      service,
      requests,
      errors,
      costUsd: costCents / 100,
    }));
}

export function filterByDateRange(
  records: UsageRecord[],
  startDate: string,
  endDate: string,
): UsageRecord[] {
  if (!startDate && !endDate) return records;
  return records.filter((r) => {
    if (startDate && r.date < startDate) return false;
    if (endDate && r.date > endDate) return false;
    return true;
  });
}

export function filterRecords(
  records: UsageRecord[],
  query: string,
  status: StatusFilter = 'all',
): UsageRecord[] {
  const trimmed = query.trim().toLowerCase();
  return records.filter((r) => {
    if (trimmed && !`${r.service} ${r.region} ${r.date}`.toLowerCase().includes(trimmed)) {
      return false;
    }
    if (status === 'all') return true;
    const flags = getRecordStatusFlags(r);
    switch (status) {
      case 'healthy':
        return flags.isHealthy;
      case 'errors':
        return flags.hasErrors;
      case 'missing_latency':
        return flags.isMissingLatency;
      case 'negative_cost':
        return flags.isNegativeCost;
      case 'suspicious':
        return flags.isSuspicious;
      default:
        return true;
    }
  });
}

export function sortRecords(
  records: UsageRecord[],
  key: SortKey,
  direction: SortDirection,
): UsageRecord[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...records].sort((a, b) => {
    if (key === 'p95Ms') {
      if (a.p95Ms === null && b.p95Ms === null) return 0;
      if (a.p95Ms === null) return 1;
      if (b.p95Ms === null) return -1;
      return (a.p95Ms - b.p95Ms) * factor;
    }
    if (key === 'requests' || key === 'errors' || key === 'costUsd') {
      return ((a[key] ?? 0) - (b[key] ?? 0)) * factor;
    }
    return String(a[key] ?? '').localeCompare(String(b[key] ?? '')) * factor;
  });
}

export function paginateRecords<T>(items: T[], requestedPage: number, pageSize: number) {
  const safePageSize = Math.max(1, pageSize);
  const pageCount = Math.max(1, Math.ceil(items.length / safePageSize));
  const currentPage = Math.min(Math.max(1, requestedPage), pageCount);
  const startIndex = (currentPage - 1) * safePageSize;
  return {
    pageCount,
    currentPage,
    startDisplay: items.length ? startIndex + 1 : 0,
    endDisplay: Math.min(startIndex + safePageSize, items.length),
    visible: items.slice(startIndex, startIndex + safePageSize),
  };
}

export function getDateWindow(records: UsageRecord[]): {
  label: string;
  dayCount: number;
  minDate: string;
  maxDate: string;
} {
  if (records.length === 0) {
    return { label: 'No data loaded', dayCount: 0, minDate: '', maxDate: '' };
  }
  const uniqueDates = Array.from(new Set(records.map((r) => r.date))).sort((a, b) => a.localeCompare(b));
  const minDate = uniqueDates[0];
  const maxDate = uniqueDates[uniqueDates.length - 1];
  return {
    label: `${minDate} — ${maxDate}`,
    dayCount: uniqueDates.length,
    minDate,
    maxDate,
  };
}

export function summarizeRecords(records: UsageRecord[], duplicateRecordsRemoved = 0): UsageSummary {
  let totalRequests = 0;
  let totalErrors = 0;
  let validCostCents = 0;
  let latencySum = 0;
  let latencyCount = 0;
  let invalidCostRecords = 0;
  let missingLatencyRecords = 0;
  let suspiciousCount = 0;

  for (const record of records) {
    totalRequests += record.requests;
    totalErrors += record.errors;
    if (record.costUsd !== null) {
      if (record.costUsd >= 0) {
        validCostCents += Math.round(record.costUsd * 100);
      } else {
        invalidCostRecords += 1;
      }
    }
    if (record.p95Ms !== null) {
      latencySum += record.p95Ms;
      latencyCount += 1;
    } else {
      missingLatencyRecords += 1;
    }
    if (isSuspiciousPaymentsRecord(record)) {
      suspiciousCount += 1;
    }
  }

  const errorRate = totalRequests === 0 ? 0 : (totalErrors / totalRequests) * 100;
  const averageP95Ms = latencyCount === 0 ? null : latencySum / latencyCount;

  const dataQualityIssues: string[] = [];
  if (invalidCostRecords > 0) {
    dataQualityIssues.push(`${invalidCostRecords} selected record(s) have negative cost excluded from total cost.`);
  }
  if (missingLatencyRecords > 0) {
    dataQualityIssues.push(`${missingLatencyRecords} selected record(s) have missing p95 latency.`);
  }
  if (suspiciousCount > 0) {
    dataQualityIssues.push('Unusually high payments-api volume detected; source service label retained for investigation.');
  }

  return {
    totalRequests,
    totalErrors,
    errorRate,
    averageP95Ms,
    totalCostUsd: validCostCents / 100,
    recordCount: records.length,
    duplicateRecordsRemoved,
    invalidCostRecords,
    missingLatencyRecords,
    dataQualityIssues,
  };
}

export function buildAlerts(records: UsageRecord[], qualityNotices: string[]): AlertItem[] {
  const alerts: AlertItem[] = [];

  for (const record of records) {
    if (record.costUsd !== null && record.costUsd < 0) {
      alerts.push({
        id: `neg-cost:${record.service}:${record.date}:${record.region}:${record.costUsd}`,
        severity: 'critical',
        title: 'Negative cost excluded from totals',
        detail: `Recorded cost $${record.costUsd.toFixed(2)} retained for audit; excluded from valid spend aggregations.`,
        service: record.service,
        date: record.date,
        filterStatus: 'negative_cost',
      });
    }
    if (isSuspiciousPaymentsRecord(record)) {
      alerts.push({
        id: `suspicious:${record.service}:${record.date}:${record.region}:${record.requests}`,
        severity: 'warning',
        title: 'Suspicious payments-api volume spike',
        detail: `${record.requests.toLocaleString()} requests detected (threshold > ${SUSPICIOUS_PAYMENTS_REQUEST_THRESHOLD.toLocaleString()}). Source service label retained for review.`,
        service: record.service,
        date: record.date,
        filterStatus: 'suspicious',
      });
    }
    if (record.p95Ms === null) {
      alerts.push({
        id: `missing-p95:${record.service}:${record.date}:${record.region}:${record.requests}`,
        severity: 'warning',
        title: 'Missing p95 latency value',
        detail: 'Latency preserved as null and excluded from average p95 calculations.',
        service: record.service,
        date: record.date,
        filterStatus: 'missing_latency',
      });
    }
  }

  for (const notice of qualityNotices) {
    const lower = notice.toLowerCase();
    // Skip notices already represented with exact record-level cards above.
    if (
      lower.includes('negative cost') ||
      lower.includes('missing p95 latency') ||
      lower.includes('unusually high payments-api')
    ) {
      continue;
    }
    alerts.push({
      id: `notice:${notice}`,
      severity: 'info',
      title: lower.includes('duplicate')
        ? 'Exact duplicate removed on ingestion'
        : lower.includes('normalized')
          ? 'Service labels normalized'
          : 'Ingestion quality notice',
      detail: notice,
      service: null,
      date: null,
    });
  }

  const order: Record<AlertSeverity, number> = { critical: 0, warning: 1, info: 2 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsv(records: UsageRecord[]): string {
  const header = ['service', 'date', 'region', 'requests', 'errors', 'error_rate_pct', 'p95_ms', 'cost_usd', 'flags'];
  const rows = records.map((r) => {
    const flags = getRecordStatusFlags(r);
    const flagList: string[] = [];
    if (flags.isSuspicious) flagList.push('suspicious_volume');
    if (flags.isNegativeCost) flagList.push('negative_cost_excluded');
    if (flags.isMissingLatency) flagList.push('missing_p95');
    const errorRate = r.requests > 0 ? ((r.errors / r.requests) * 100).toFixed(4) : '0.0000';
    return [
      escapeCsvCell(r.service),
      escapeCsvCell(r.date),
      escapeCsvCell(r.region),
      String(r.requests),
      String(r.errors),
      errorRate,
      r.p95Ms === null ? '' : String(r.p95Ms),
      r.costUsd === null ? '' : r.costUsd.toFixed(2),
      escapeCsvCell(flagList.join('|')),
    ].join(',');
  });
  return [header.join(','), ...rows].join('\r\n');
}
