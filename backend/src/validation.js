// Input checks for medicine listings and other request bodies.
// Kept free of Express and Supabase so it can be unit tested on its own.

export const AVAILABILITY_VALUES = ['In stock', 'Low stock', 'Out of stock'];

// Fields a supplier may set on a listing. Anything else in the request body
// (id, user_id, wholesaler_name, hidden, ...) is ignored, so a supplier can't
// move a listing to another account or pose as another wholesaler.
const TEXT_FIELDS = {
  brand_name: { required: true, max: 120 },
  generic_name: { required: true, max: 160 },
  strength: { required: true, max: 60 },
  dosage_form: { required: true, max: 60 },
  manufacturer: { required: false, max: 120 },
  category: { required: false, max: 60 },
  batch_number: { required: false, max: 60 },
};

const MAX_PRICE = 100_000_000; // UGX

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value) => typeof value === 'string' && UUID_RE.test(value);

// Today's date as YYYY-MM-DD in Uganda's time zone (UTC+3, no daylight saving).
export const todayInKampala = (now = new Date()) =>
  new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

const isValidIsoDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
};

/**
 * Check a listing body.
 * @param {object} body request body
 * @param {{partial?: boolean, now?: Date}} options partial=true for PATCH
 * @returns {{ok: true, value: object} | {ok: false, errors: string[]}}
 */
export function validateDrugInput(body, { partial = false, now = new Date() } = {}) {
  const errors = [];
  const value = {};
  const input = body && typeof body === 'object' ? body : {};

  for (const [field, rule] of Object.entries(TEXT_FIELDS)) {
    if (!(field in input)) {
      if (rule.required && !partial) errors.push(`${field} is required`);
      continue;
    }
    const raw = input[field];
    if (raw === null || raw === undefined || raw === '') {
      if (rule.required) errors.push(`${field} is required`);
      else value[field] = null;
      continue;
    }
    if (typeof raw !== 'string') {
      errors.push(`${field} must be text`);
      continue;
    }
    const trimmed = raw.trim();
    if (rule.required && trimmed === '') errors.push(`${field} is required`);
    else if (trimmed.length > rule.max) errors.push(`${field} must be at most ${rule.max} characters`);
    else value[field] = trimmed === '' ? null : trimmed;
  }

  if ('price' in input) {
    const raw = input.price;
    if (raw === null || raw === '' || raw === undefined) {
      value.price = null;
    } else {
      const n = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, ''));
      if (!Number.isFinite(n) || n < 0 || n > MAX_PRICE) errors.push('price must be a number from 0 to 100,000,000');
      else value.price = Math.round(n * 100) / 100;
    }
  }

  if ('availability' in input) {
    if (!AVAILABILITY_VALUES.includes(input.availability)) {
      errors.push(`availability must be one of: ${AVAILABILITY_VALUES.join(', ')}`);
    } else {
      value.availability = input.availability;
    }
  } else if (!partial) {
    value.availability = 'In stock';
  }

  if ('expiry_date' in input) {
    const raw = input.expiry_date;
    if (!isValidIsoDate(raw)) {
      errors.push('expiry_date must be a date like 2027-06-30');
    } else if (raw < todayInKampala(now)) {
      // Listing stock that has already expired is a patient-safety risk.
      errors.push('expiry_date has already passed. Update it or delete the listing.');
    } else {
      value.expiry_date = raw;
    }
  } else if (!partial) {
    errors.push('expiry_date is required');
  }

  if (partial && errors.length === 0 && Object.keys(value).length === 0) {
    errors.push('Nothing to update');
  }

  return errors.length ? { ok: false, errors } : { ok: true, value };
}

/** Validate a search term. Returns the cleaned term or null. */
export function cleanSearchTerm(raw) {
  if (typeof raw !== 'string') return null;
  const term = raw.trim().replace(/\s+/g, ' ');
  if (term.length < 1 || term.length > 100) return null;
  return term;
}

// Escape one CSV cell. Also stops spreadsheet formula injection: a value
// starting with = + - @ is prefixed with a quote so Excel shows it as text.
export function csvCell(value) {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const PROFILE_FIELDS = { business_name: 120, city: 80, license_number: 60, phone_number: 30 };

/** Pick and trim supplier profile fields. Unknown fields are dropped. */
export function pickSupplierProfile(body) {
  const out = {};
  const input = body && typeof body === 'object' ? body : {};
  for (const [field, max] of Object.entries(PROFILE_FIELDS)) {
    const raw = input[field];
    if (typeof raw === 'string' && raw.trim() !== '') out[field] = raw.trim().slice(0, max);
  }
  return out;
}
