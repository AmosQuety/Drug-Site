import dotenv from 'dotenv';
import { createApp } from './src/app.js';

dotenv.config();

const missing = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const PORT = process.env.PORT || 5000;
createApp().listen(PORT, () => console.log(`PharmaSearch API on http://localhost:${PORT}`));
