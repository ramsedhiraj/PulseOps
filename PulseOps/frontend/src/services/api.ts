import type { UsageRecord, UsageSummary } from '../types';

const configuredBase = import.meta.env.VITE_API_URL?.trim();
const BASE = configuredBase
  ? configuredBase.replace(/\/+$/, '')
  : import.meta.env.DEV
    ? 'http://localhost:8080/api'
    : '';

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  if (!BASE) {
    throw new Error('API URL not configured (set VITE_API_URL before building for production).');
  }
  const response = await fetch(`${BASE}${path}`, { signal });
  if (!response.ok) {
    throw new Error(`API error ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export const api = {
  records: (service = '', signal?: AbortSignal) =>
    get<UsageRecord[]>(`/usage${service ? `?service=${encodeURIComponent(service)}` : ''}`, signal),
  summary: (service = '', signal?: AbortSignal) =>
    get<UsageSummary>(`/usage/summary${service ? `?service=${encodeURIComponent(service)}` : ''}`, signal),
  services: (signal?: AbortSignal) => get<string[]>('/usage/services', signal),
  quality: (signal?: AbortSignal) => get<string[]>('/usage/quality', signal),
};
