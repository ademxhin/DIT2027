export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function fetchJson(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');

  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-Requested-With', 'fetch');
    if (options.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
  }

  let response;
  try {
    response = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(
      0,
      'Αδυναμία σύνδεσης με τον διακομιστή. Ελέγξτε τη σύνδεσή σας και δοκιμάστε ξανά.'
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const serverMsg =
      data && typeof data.error === 'string'
        ? data.error
        : 'Προέκυψε απρόσμενο σφάλμα διακομιστή. Παρακαλούμε δοκιμάστε ξανά.';
    throw new ApiError(response.status, serverMsg);
  }

  return data;
}

export function formatPriceCents(cents) {
  const euros = Number(cents || 0) / 100;
  return (
    euros.toLocaleString('el-GR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) + ' €'
  );
}

export function formatStorageGb(gb) {
  return Number(gb) === 1024 ? '1 TB SSD' : `${gb} GB SSD`;
}
