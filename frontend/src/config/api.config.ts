const STORAGE_KEY = 'savr_api_base_url';
export const DEFAULT_API_URL = 'https://savr-api.pruthvi141.workers.dev';
const RETIRED_API_URL = 'https://savr-api.markyourday.workers.dev';

function normalizeApiBaseUrl(url: string): string {
  const normalized = url.trim().replace(/\/+$/, '');
  return normalized === RETIRED_API_URL ? DEFAULT_API_URL : normalized;
}

export function getApiBaseUrl(): string {
  // 1. Check user-configured override in localStorage
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && saved.trim()) {
    const clean = normalizeApiBaseUrl(saved);
    // Ignore legacy local IPs
    if (!clean.includes('192.168.') && !clean.includes('10.0.2.2')) {
      return clean;
    }
  }

  // 2. Check environment variable
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (envUrl && envUrl.trim()) {
    return normalizeApiBaseUrl(envUrl);
  }

  return DEFAULT_API_URL;
}

export function setApiBaseUrl(url: string): void {
  const clean = normalizeApiBaseUrl(url);
  localStorage.setItem(STORAGE_KEY, clean);
}
