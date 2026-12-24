// Bulk-import a wholesaler's medicine list from a CSV file.
// Usage: node scripts/import_drugs.js <csv_file_path> <supplier_user_id>
// Columns (see import_template.csv):
//   BRAND, GENERIC, DOSAGE_FORM, STRENGTH, MANUFACTURER, BATCH, PRICE, EXPIRY
// Business name, city and phone come from the supplier's profile.
// Rows with a missing name or an expired or invalid date are skipped and listed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { validateDrugInput } from '../src/validation.js';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(here, '../.env') });

// Parse one CSV line, handling quoted fields and "" inside quotes.
export function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"' && inQuotes && line[i + 1] === '"') {
      current += '"';
      i += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export function rowToListing(cols) {
  const [brand, generic, dosage, strength, manufacturer, batchNum, priceRaw, expiry] = cols;
  return {
    brand_name: brand,
    generic_name: generic,
    dosage_form: dosage || 'Tablet',
    strength: strength || 'N/A',
    manufacturer: manufacturer || null,
    batch_number: batchNum || null,
    price: priceRaw ? priceRaw.replace(/[^0-9.]/g, '') : null,
    expiry_date: expiry,
    availability: 'In stock',
  };
}

async function importDrugs(filePath, userId) {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  const { data: userData, error: userError } = await supabase.auth.admin.getUserById(userId);
  if (userError || !userData?.user) throw new Error(`No user with id ${userId}`);
  const supplier = userData.user;
  if (supplier.app_metadata?.role !== 'supplier') throw new Error('That user is not a supplier');
  const meta = supplier.user_metadata || {};
  const profile = {
    wholesaler_name: meta.business_name || 'Unnamed supplier',
    city: meta.city || 'Not set',
    contact_method: meta.phone_number || 'Not set',
    user_id: supplier.id,
    hidden: supplier.app_metadata?.status !== 'approved',
  };

  const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/).filter((l) => l.trim() !== '');
  const records = [];
  const skipped = [];
  lines.slice(1).forEach((line, i) => {
    const check = validateDrugInput(rowToListing(parseCSVLine(line)));
    if (check.ok) records.push({ ...check.value, ...profile });
    else skipped.push(`line ${i + 2}: ${check.errors.join('; ')}`);
  });

  console.log(`Importing ${records.length} rows for ${profile.wholesaler_name}...`);
  let ok = 0;
  for (let i = 0; i < records.length; i += 50) {
    const batch = records.slice(i, i + 50);
    const { error } = await supabase.from('Drugs').insert(batch);
    if (error) console.error(`Rows ${i + 1}-${i + batch.length} failed: ${error.message}`);
    else ok += batch.length;
  }
  console.log(`Imported ${ok} of ${records.length}. Skipped ${skipped.length}.`);
  skipped.forEach((s) => console.log(`  skipped ${s}`));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [file, userId] = process.argv.slice(2);
  if (!file || !userId) {
    console.log('Usage: node scripts/import_drugs.js <csv_file_path> <supplier_user_id>');
    process.exit(1);
  }
  importDrugs(file, userId).catch((err) => {
    console.error('Import failed:', err.message);
    process.exit(1);
  });
}
