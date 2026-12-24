import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createClient as defaultCreateClient } from '@supabase/supabase-js';
import {
  validateDrugInput,
  cleanSearchTerm,
  csvCell,
  isUuid,
  pickSupplierProfile,
} from './validation.js';

const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://localhost:4173', 'https://drug-site-three.vercel.app'];

// Role and approval status live in app_metadata. Only the service role key can
// change app_metadata, so a signed-in user can't promote themselves. The older
// user_metadata copy is ignored on purpose: users can edit it from the browser.
export const roleOf = (user) => user?.app_metadata?.role ?? null;
export const statusOf = (user) => user?.app_metadata?.status ?? null;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Small in-memory rate limiter, enough for a single Render instance.
export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    const entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      if (hits.size > 10_000) {
        for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
      }
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.start + windowMs - now) / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    return next();
  };
}

/**
 * Build the Express app. Supabase clients are made through `createClient` so
 * tests can pass a fake.
 */
export function createApp({
  supabaseUrl = process.env.SUPABASE_URL,
  anonKey = process.env.SUPABASE_ANON_KEY,
  serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY,
  allowedOrigins = process.env.ALLOWED_ORIGINS,
  createClient = defaultCreateClient,
  now = () => new Date(),
} = {}) {
  const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
  const supabase = createClient(supabaseUrl, anonKey, clientOptions);
  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, clientOptions);

  // A client that acts as the signed-in user, so Row Level Security applies to
  // every write exactly as it would from the browser.
  const clientFor = (token) =>
    createClient(supabaseUrl, anonKey, {
      ...clientOptions,
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

  const origins = (allowedOrigins ? allowedOrigins.split(',') : DEFAULT_ORIGINS).map((o) => o.trim()).filter(Boolean);

  const app = express();
  app.set('trust proxy', 1); // Render sits behind one proxy; needed for req.ip
  app.use(helmet());
  app.use(
    cors({
      origin: origins.includes('*') ? true : origins,
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  // --- Middleware ---------------------------------------------------------

  const authenticateUser = wrap(async (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'No token provided' });

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) return res.status(401).json({ error: 'Invalid or expired token' });

    req.user = data.user;
    req.token = token;
    req.db = clientFor(token);
    return next();
  });

  const requireRole = (role) => (req, res, next) => {
    if (roleOf(req.user) !== role) {
      return res.status(403).json({ error: `Access denied: ${role}s only` });
    }
    return next();
  };

  const requireApproved = (req, res, next) => {
    if (statusOf(req.user) !== 'approved') {
      return res.status(403).json({
        error: 'Your supplier account is waiting for approval. You can list medicines once an admin approves it.',
      });
    }
    return next();
  };

  // Listing details that come from the supplier's own profile, not the request.
  const supplierFields = (user) => {
    const meta = user.user_metadata || {};
    return {
      wholesaler_name: meta.business_name || 'Unnamed supplier',
      city: meta.city || 'Not set',
      contact_method: meta.phone_number || meta.contact_method || 'Not set',
    };
  };

  const listAllUsers = async () => {
    const all = [];
    const perPage = 1000;
    for (let page = 1; page < 100; page += 1) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
      if (error) throw error;
      const users = data?.users || [];
      all.push(...users);
      if (users.length < perPage) break;
    }
    return all;
  };

  const searchLimiter = rateLimit({ windowMs: 60_000, max: 60 });
  const writeLimiter = rateLimit({ windowMs: 60_000, max: 120 });

  // --- Public routes ------------------------------------------------------

  // Health check. Touches the database too, so an outside uptime pinger
  // hitting this keeps both Render and Supabase from going to sleep.
  app.get(
    '/api/health',
    wrap(async (req, res) => {
      const { error } = await supabase.from('Drugs').select('id', { head: true, count: 'exact' }).limit(1);
      if (error) return res.status(503).json({ ok: false, database: 'unreachable' });
      return res.json({ ok: true, database: 'ok' });
    }),
  );

  // Search for medicines. Uses the search_drugs database function, which
  // matches typos, and leaves out expired stock and hidden suppliers.
  app.get(
    '/api/search',
    searchLimiter,
    wrap(async (req, res) => {
      const term = cleanSearchTerm(req.query.query);
      if (!term) return res.status(400).json({ error: 'Search query required (1 to 100 characters)' });
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);

      const { data, error } = await supabase.rpc('search_drugs', { search_term: term, max_results: limit });
      if (error) throw error;
      return res.json(data || []);
    }),
  );

  // --- Signed-in user -----------------------------------------------------

  app.get('/api/me', authenticateUser, (req, res) => {
    res.json({ id: req.user.id, email: req.user.email, role: roleOf(req.user), status: statusOf(req.user) });
  });

  // Pick a role once, after sign-up or a first Google sign-in. Buyers are
  // approved at once; suppliers wait for an admin. Admin can never be picked.
  app.post(
    '/api/me/role',
    authenticateUser,
    writeLimiter,
    wrap(async (req, res) => {
      const { role } = req.body || {};
      if (!['buyer', 'supplier'].includes(role)) {
        return res.status(400).json({ error: 'role must be buyer or supplier' });
      }
      if (roleOf(req.user)) {
        return res.status(409).json({ error: 'This account already has a role', role: roleOf(req.user) });
      }

      const status = role === 'buyer' ? 'approved' : 'pending';
      const update = { app_metadata: { role, status } };
      if (role === 'supplier') {
        const profile = pickSupplierProfile(req.body);
        if (Object.keys(profile).length) update.user_metadata = profile;
      }

      const { error } = await supabaseAdmin.auth.admin.updateUserById(req.user.id, update);
      if (error) throw error;
      return res.status(201).json({ role, status });
    }),
  );

  // --- Supplier routes ----------------------------------------------------

  const supplierOnly = [authenticateUser, requireRole('supplier')];

  app.get(
    '/api/my-drugs',
    ...supplierOnly,
    wrap(async (req, res) => {
      const { data, error } = await req.db
        .from('Drugs')
        .select('*')
        .eq('user_id', req.user.id)
        .order('brand_name', { ascending: true });
      if (error) throw error;
      res.json(data || []);
    }),
  );

  app.post(
    '/api/drugs',
    ...supplierOnly,
    requireApproved,
    writeLimiter,
    wrap(async (req, res) => {
      const result = validateDrugInput(req.body, { now: now() });
      if (!result.ok) return res.status(400).json({ error: result.errors.join('; '), errors: result.errors });

      const row = { ...result.value, ...supplierFields(req.user), user_id: req.user.id };
      const { data, error } = await req.db.from('Drugs').insert([row]).select();
      if (error) throw error;
      return res.status(201).json(data);
    }),
  );

  app.patch(
    '/api/drugs/:id',
    ...supplierOnly,
    requireApproved,
    writeLimiter,
    wrap(async (req, res) => {
      if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid listing id' });
      const result = validateDrugInput(req.body, { partial: true, now: now() });
      if (!result.ok) return res.status(400).json({ error: result.errors.join('; '), errors: result.errors });

      const { data, error } = await req.db
        .from('Drugs')
        .update({ ...result.value, last_updated: now().toISOString() })
        .eq('id', req.params.id)
        .eq('user_id', req.user.id)
        .select();
      if (error) throw error;
      if (!data || data.length === 0) return res.status(404).json({ error: 'Listing not found' });
      return res.json(data);
    }),
  );

  // Copy the supplier's current profile (name, city, phone) onto all their listings.
  app.patch(
    '/api/wholesaler/sync',
    ...supplierOnly,
    requireApproved,
    writeLimiter,
    wrap(async (req, res) => {
      const { data, error } = await req.db
        .from('Drugs')
        .update({ ...supplierFields(req.user), last_updated: now().toISOString() })
        .eq('user_id', req.user.id)
        .select('id');
      if (error) throw error;
      res.json({ message: 'Profile synced to inventory', updatedCount: data?.length || 0 });
    }),
  );

  app.delete(
    '/api/drugs/:id',
    ...supplierOnly,
    writeLimiter,
    wrap(async (req, res) => {
      if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid listing id' });
      const { data, error } = await req.db
        .from('Drugs')
        .delete()
        .eq('id', req.params.id)
        .eq('user_id', req.user.id)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) return res.status(404).json({ error: 'Listing not found' });
      return res.json({ message: 'Deleted successfully' });
    }),
  );

  // --- Admin routes -------------------------------------------------------

  const adminOnly = [authenticateUser, requireRole('admin')];

  const getSupplier = async (id) => {
    if (!isUuid(id)) throw new HttpError(400, 'Invalid supplier id');
    const { data, error } = await supabaseAdmin.auth.admin.getUserById(id);
    if (error || !data?.user) throw new HttpError(404, 'Supplier not found');
    if (roleOf(data.user) !== 'supplier') throw new HttpError(400, 'That account is not a supplier');
    return data.user;
  };

  // Approving shows the supplier's listings in search; rejecting hides them.
  const setSupplierStatus = async (id, status) => {
    await getSupplier(id);
    const { data, error } = await supabaseAdmin.auth.admin.updateUserById(id, { app_metadata: { status } });
    if (error) throw error;
    const { error: hideError } = await supabaseAdmin
      .from('Drugs')
      .update({ hidden: status !== 'approved' })
      .eq('user_id', id);
    if (hideError) throw hideError;
    return data.user;
  };

  app.get(
    '/api/admin/suppliers',
    ...adminOnly,
    wrap(async (req, res) => {
      const users = await listAllUsers();
      res.json(users.filter((u) => roleOf(u) === 'supplier'));
    }),
  );

  app.patch(
    '/api/admin/suppliers/:id/approve',
    ...adminOnly,
    wrap(async (req, res) => {
      const user = await setSupplierStatus(req.params.id, 'approved');
      res.json({ message: 'Supplier approved successfully', user });
    }),
  );

  app.patch(
    '/api/admin/suppliers/:id/reject',
    ...adminOnly,
    wrap(async (req, res) => {
      const user = await setSupplierStatus(req.params.id, 'rejected');
      res.json({ message: 'Supplier rejected', user });
    }),
  );

  app.get(
    '/api/admin/analytics',
    ...adminOnly,
    wrap(async (req, res) => {
      const users = await listAllUsers();
      const suppliers = users.filter((u) => roleOf(u) === 'supplier');
      const buyers = users.filter((u) => roleOf(u) === 'buyer');
      const count = (s) => suppliers.filter((u) => statusOf(u) === s).length;

      const { count: drugsCount, error } = await supabaseAdmin
        .from('Drugs')
        .select('*', { count: 'exact', head: true });
      if (error) throw error;

      res.json({
        totalSuppliers: suppliers.length,
        approvedSuppliers: count('approved'),
        pendingSuppliers: count('pending'),
        rejectedSuppliers: count('rejected'),
        totalBuyers: buyers.length,
        totalDrugs: drugsCount || 0,
      });
    }),
  );

  // Edit a supplier's details and copy them onto their listings.
  app.patch(
    '/api/admin/suppliers/:id/update',
    ...adminOnly,
    wrap(async (req, res) => {
      const supplier = await getSupplier(req.params.id);
      const body = { ...(req.body || {}) };
      // The admin form calls the phone "contact_method"; profiles store it as phone_number.
      if (body.contact_method && !body.phone_number) body.phone_number = body.contact_method;
      const changes = pickSupplierProfile(body);
      const metadata = { ...supplier.user_metadata, ...changes };

      const { data, error } = await supabaseAdmin.auth.admin.updateUserById(supplier.id, { user_metadata: metadata });
      if (error) throw error;

      const { error: syncError } = await supabaseAdmin
        .from('Drugs')
        .update(supplierFields({ user_metadata: metadata }))
        .eq('user_id', supplier.id);
      if (syncError) throw syncError;

      res.json({ message: 'Supplier updated', user: data.user });
    }),
  );

  app.get(
    '/api/admin/suppliers/:id/inventory',
    ...adminOnly,
    wrap(async (req, res) => {
      if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid supplier id' });
      const { data, error } = await supabaseAdmin.from('Drugs').select('*').eq('user_id', req.params.id);
      if (error) throw error;
      return res.json(data || []);
    }),
  );

  app.get(
    '/api/admin/buyers',
    ...adminOnly,
    wrap(async (req, res) => {
      const users = await listAllUsers();
      const buyers = users.filter((u) => roleOf(u) === 'buyer');

      // Two queries in total instead of two per buyer. The service role is
      // needed here: Row Level Security hides other users' favourites.
      const [{ data: favs, error: favError }, { data: follows, error: followError }] = await Promise.all([
        supabaseAdmin.from('Favorites').select('user_id'),
        supabaseAdmin.from('SupplierFollows').select('buyer_id'),
      ]);
      if (favError) throw favError;
      if (followError) throw followError;

      const tally = (rows, key) =>
        (rows || []).reduce((m, r) => m.set(r[key], (m.get(r[key]) || 0) + 1), new Map());
      const favCounts = tally(favs, 'user_id');
      const followCounts = tally(follows, 'buyer_id');

      res.json(
        buyers.map((b) => ({
          ...b,
          stats: { favorites: favCounts.get(b.id) || 0, following: followCounts.get(b.id) || 0 },
        })),
      );
    }),
  );

  app.get(
    '/api/admin/export/suppliers',
    ...adminOnly,
    wrap(async (req, res) => {
      const users = await listAllUsers();
      const suppliers = users.filter((u) => roleOf(u) === 'supplier');
      const header = ['Business Name', 'Email', 'License', 'City', 'Phone', 'Status', 'Created At'].map(csvCell).join(',');
      const rows = suppliers.map((s) => {
        const meta = s.user_metadata || {};
        return [
          meta.business_name || 'N/A',
          s.email,
          meta.license_number || 'N/A',
          meta.city || 'N/A',
          meta.phone_number || meta.contact_method || 'N/A',
          statusOf(s) || 'pending',
          s.created_at,
        ]
          .map(csvCell)
          .join(',');
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename=suppliers.csv');
      res.send([header, ...rows].join('\n'));
    }),
  );

  // --- Buyer routes -------------------------------------------------------

  app.get(
    '/api/favorites',
    authenticateUser,
    wrap(async (req, res) => {
      const { data, error } = await req.db.from('Favorites').select('drug_id, Drugs(*)').eq('user_id', req.user.id);
      if (error) throw error;
      // A favourite whose listing was hidden comes back with Drugs = null.
      res.json((data || []).map((f) => f.Drugs).filter(Boolean));
    }),
  );

  app.post(
    '/api/favorites',
    authenticateUser,
    writeLimiter,
    wrap(async (req, res) => {
      const { drug_id: drugId } = req.body || {};
      if (!isUuid(drugId)) return res.status(400).json({ error: 'drug_id must be a listing id' });
      const { error } = await req.db.from('Favorites').insert({ user_id: req.user.id, drug_id: drugId });
      if (error && error.code !== '23505') throw error; // 23505: already a favourite
      return res.status(201).json({ message: 'Added to favorites' });
    }),
  );

  app.delete(
    '/api/favorites/:drug_id',
    authenticateUser,
    writeLimiter,
    wrap(async (req, res) => {
      if (!isUuid(req.params.drug_id)) return res.status(400).json({ error: 'Invalid listing id' });
      const { error } = await req.db
        .from('Favorites')
        .delete()
        .eq('user_id', req.user.id)
        .eq('drug_id', req.params.drug_id);
      if (error) throw error;
      return res.json({ message: 'Removed from favorites' });
    }),
  );

  app.get(
    '/api/following',
    authenticateUser,
    wrap(async (req, res) => {
      const { data: follows, error } = await req.db
        .from('SupplierFollows')
        .select('supplier_id')
        .eq('buyer_id', req.user.id);
      if (error) throw error;

      const supplierIds = (follows || []).map((f) => f.supplier_id);
      if (supplierIds.length === 0) return res.json([]);

      const { data: rows, error: supError } = await supabase
        .from('Drugs')
        .select('wholesaler_name, city, contact_method, user_id')
        .in('user_id', supplierIds);
      if (supError) throw supError;

      const unique = Array.from(new Map((rows || []).map((r) => [r.user_id, r])).values());
      return res.json(unique);
    }),
  );

  app.post(
    '/api/follow',
    authenticateUser,
    writeLimiter,
    wrap(async (req, res) => {
      const { supplier_id: supplierId } = req.body || {};
      if (!isUuid(supplierId)) return res.status(400).json({ error: 'supplier_id must be a supplier id' });
      if (supplierId === req.user.id) return res.status(400).json({ error: 'You cannot follow yourself' });
      const { error } = await req.db.from('SupplierFollows').insert({ buyer_id: req.user.id, supplier_id: supplierId });
      if (error && error.code !== '23505') throw error;
      return res.status(201).json({ message: 'Following supplier' });
    }),
  );

  app.delete(
    '/api/follow/:supplier_id',
    authenticateUser,
    writeLimiter,
    wrap(async (req, res) => {
      if (!isUuid(req.params.supplier_id)) return res.status(400).json({ error: 'Invalid supplier id' });
      const { error } = await req.db
        .from('SupplierFollows')
        .delete()
        .eq('buyer_id', req.user.id)
        .eq('supplier_id', req.params.supplier_id);
      if (error) throw error;
      return res.json({ message: 'Unfollowed supplier' });
    }),
  );

  // --- Errors -------------------------------------------------------------

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON' });
    // Row Level Security refused the write.
    if (err?.code === '42501') return res.status(403).json({ error: 'You are not allowed to change this listing' });
    console.error(err);
    return res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  });

  return app;
}
