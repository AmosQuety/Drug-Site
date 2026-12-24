// Small display helpers, kept free of React so they can be tested with node.

const DAY = 24 * 60 * 60 * 1000;

/**
 * Turn a phone number as suppliers type it into international digits.
 * Ugandan numbers are often written 07XX XXX XXX; WhatsApp needs 2567XXXXXXXX.
 */
export function toInternationalDigits(phone) {
  if (!phone) return null;
  let digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('0')) digits = `256${digits.slice(1)}`;
  if (digits.length === 9 && /^[37]/.test(digits)) digits = `256${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

export function whatsappLink(phone) {
  const digits = toInternationalDigits(phone);
  return digits ? `https://wa.me/${digits}` : null;
}

export function telLink(phone) {
  const digits = toInternationalDigits(phone);
  return digits ? `tel:+${digits}` : null;
}

// Today's date in Kampala (UTC+3) as YYYY-MM-DD.
export function todayInKampala(now = new Date()) {
  return new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 'expired' | 'soon' (within 90 days) | 'ok' | 'unknown' */
export function expiryStatus(expiryDate, now = new Date()) {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}/.test(expiryDate)) return 'unknown';
  const today = todayInKampala(now);
  const date = expiryDate.slice(0, 10);
  if (date < today) return 'expired';
  const days = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY;
  return days <= 90 ? 'soon' : 'ok';
}

export function formatDate(isoDate) {
  if (!isoDate) return '—';
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** "today", "yesterday", "5 days ago", "3 months ago" */
export function updatedAgo(timestamp, now = new Date()) {
  if (!timestamp) return null;
  const t = Date.parse(timestamp);
  if (Number.isNaN(t)) return null;
  const days = Math.floor((now.getTime() - t) / DAY);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 31) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? '' : 's'} ago`;
}

export function formatPrice(price) {
  if (price === null || price === undefined || price === '') return null;
  const n = Number(price);
  return Number.isFinite(n) ? `UGX ${n.toLocaleString('en-US')}` : null;
}

export const AVAILABILITY_OPTIONS = ['In stock', 'Low stock', 'Out of stock'];

export function availabilityClasses(availability) {
  if (availability === 'In stock') return 'bg-green-50 text-green-700 ring-1 ring-green-100';
  if (availability === 'Low stock') return 'bg-amber-50 text-amber-700 ring-1 ring-amber-100';
  return 'bg-red-50 text-red-700 ring-1 ring-red-100';
}

/** Best error text from an axios error. */
export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  return err?.response?.data?.error || (err?.code === 'ECONNABORTED' ? 'The server took too long to answer.' : null) || fallback;
}
