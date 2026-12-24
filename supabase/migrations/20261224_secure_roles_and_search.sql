-- ==========================================================================
-- PharmaSearch: secure roles, hide unapproved suppliers, safer search
-- Run this ONCE in the Supabase SQL Editor BEFORE deploying the new backend
-- and frontend. It is safe to run again.
--
-- Why: role and approval status used to live in user_metadata. Any signed-in
-- user can change their own user_metadata from the browser, so anyone could
-- make themselves an "approved" supplier or an admin. They now live in
-- app_metadata, which only the service role key (the backend) can change.
-- ==========================================================================

-- 1. Copy existing buyer and supplier roles into app_metadata ---------------
--    Admin is NOT copied on purpose: an admin entry in user_metadata could
--    have been set by anyone. Promote your own admin account in step 2.
UPDATE auth.users
SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb)
  || jsonb_build_object(
       'role', raw_user_meta_data ->> 'role',
       'status', CASE
         WHEN raw_user_meta_data ->> 'role' = 'buyer' THEN 'approved'
         WHEN raw_user_meta_data ->> 'status' IN ('pending', 'approved', 'rejected') THEN raw_user_meta_data ->> 'status'
         ELSE 'pending'
       END)
WHERE raw_user_meta_data ->> 'role' IN ('buyer', 'supplier')
  AND (raw_app_meta_data ->> 'role') IS NULL;

-- 2. Make your own account the admin (edit the email, then run) -------------
-- UPDATE auth.users
-- SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin", "status": "approved"}'::jsonb
-- WHERE email = 'YOUR_ADMIN_EMAIL';

-- 3. Listings of suppliers who are not approved are hidden from search -------
ALTER TABLE public."Drugs" ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT false;

UPDATE public."Drugs" d
SET hidden = true
FROM auth.users u
WHERE d.user_id = u.id
  AND COALESCE(u.raw_app_meta_data ->> 'status', '') <> 'approved';

CREATE INDEX IF NOT EXISTS drugs_user_id_idx ON public."Drugs" (user_id);
CREATE INDEX IF NOT EXISTS drugs_visible_idx ON public."Drugs" (expiry_date) WHERE hidden = false;

-- 4. Row Level Security on listings, using app_metadata ----------------------
ALTER TABLE public."Drugs" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read access" ON public."Drugs";
DROP POLICY IF EXISTS "Suppliers can manage own drugs" ON public."Drugs";
DROP POLICY IF EXISTS "Public can read visible listings" ON public."Drugs";
DROP POLICY IF EXISTS "Approved suppliers add own listings" ON public."Drugs";
DROP POLICY IF EXISTS "Approved suppliers update own listings" ON public."Drugs";
DROP POLICY IF EXISTS "Suppliers delete own listings" ON public."Drugs";

CREATE POLICY "Public can read visible listings" ON public."Drugs"
  FOR SELECT USING (hidden = false OR auth.uid() = user_id);

CREATE POLICY "Approved suppliers add own listings" ON public."Drugs"
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'supplier'
    AND (auth.jwt() -> 'app_metadata' ->> 'status') = 'approved'
    AND hidden = false
  );

CREATE POLICY "Approved suppliers update own listings" ON public."Drugs"
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'supplier'
    AND (auth.jwt() -> 'app_metadata' ->> 'status') = 'approved'
  )
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Suppliers delete own listings" ON public."Drugs"
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND (auth.jwt() -> 'app_metadata' ->> 'role') = 'supplier');

-- Suppliers must not un-hide listings an admin hid. Only the service role
-- (the backend's admin actions) may change the hidden flag.
CREATE OR REPLACE FUNCTION public.protect_drug_hidden_flag()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.hidden IS DISTINCT FROM OLD.hidden
     AND COALESCE(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    NEW.hidden := OLD.hidden;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS drugs_protect_hidden ON public."Drugs";
CREATE TRIGGER drugs_protect_hidden
  BEFORE UPDATE ON public."Drugs"
  FOR EACH ROW EXECUTE FUNCTION public.protect_drug_hidden_flag();

-- 5. Full search: typo tolerant, no expired stock, no hidden suppliers -------
--    Runs with the caller's rights, so Row Level Security still applies.
CREATE OR REPLACE FUNCTION public.search_drugs(search_term TEXT, max_results INT DEFAULT 50)
RETURNS SETOF public."Drugs"
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
  SELECT d.*
  FROM public."Drugs" d
  WHERE d.hidden = false
    AND (d.expiry_date IS NULL OR d.expiry_date >= (now() AT TIME ZONE 'Africa/Kampala')::date)
    AND (
      d.fts_search_vector @@ websearch_to_tsquery('english', search_term)
      OR similarity(d.brand_name, search_term) > 0.25
      OR similarity(d.generic_name, search_term) > 0.25
      OR d.brand_name ILIKE '%' || search_term || '%'
      OR d.generic_name ILIKE '%' || search_term || '%'
    )
  ORDER BY
    CASE d.availability WHEN 'In stock' THEN 0 WHEN 'Low stock' THEN 1 ELSE 2 END,
    GREATEST(similarity(d.brand_name, search_term), similarity(d.generic_name, search_term)) DESC,
    d.price ASC NULLS LAST
  LIMIT LEAST(GREATEST(COALESCE(max_results, 50), 1), 100);
$$;

GRANT EXECUTE ON FUNCTION public.search_drugs(TEXT, INT) TO anon, authenticated;

-- 6. Autocomplete: same filters as search ------------------------------------
DROP FUNCTION IF EXISTS public.search_drugs_autocomplete(TEXT);
CREATE OR REPLACE FUNCTION public.search_drugs_autocomplete(search_term TEXT)
RETURNS TABLE (
  res_id UUID,
  res_brand_name TEXT,
  res_generic_name TEXT,
  res_dosage_form TEXT,
  res_strength TEXT,
  res_price NUMERIC,
  res_score REAL
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  RETURN QUERY
  SELECT
    tbl.id, tbl.brand_name, tbl.generic_name, tbl.dosage_form, tbl.strength, tbl.price,
    GREATEST(similarity(tbl.brand_name, search_term), similarity(tbl.generic_name, search_term))::REAL AS s_score
  FROM public."Drugs" AS tbl
  WHERE tbl.hidden = false
    AND (tbl.expiry_date IS NULL OR tbl.expiry_date >= (now() AT TIME ZONE 'Africa/Kampala')::date)
    AND (
      similarity(tbl.brand_name, search_term) > 0.2
      OR similarity(tbl.generic_name, search_term) > 0.2
      OR tbl.brand_name ILIKE ('%' || search_term || '%')
      OR tbl.generic_name ILIKE ('%' || search_term || '%')
    )
  ORDER BY s_score DESC, tbl.brand_name ASC
  LIMIT 10;
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_drugs_autocomplete(TEXT) TO anon, authenticated;

-- 7. Review: approved suppliers carried over from the old setup --------------
--    Before this change anyone could mark themselves approved, so check that
--    each account below is one you approved. Reject any you don't recognise
--    from the admin dashboard.
-- SELECT email, raw_user_meta_data ->> 'business_name' AS business, created_at
-- FROM auth.users
-- WHERE raw_app_meta_data ->> 'role' = 'supplier' AND raw_app_meta_data ->> 'status' = 'approved'
-- ORDER BY created_at;
