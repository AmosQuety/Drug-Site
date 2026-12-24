-- Checks for the roles, hiding and search rules. Each check raises an error
-- if it fails, so `psql -v ON_ERROR_STOP=1` exits non-zero.
CREATE OR REPLACE FUNCTION pg_temp.expect(ok boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF NOT coalesce(ok, false) THEN RAISE EXCEPTION 'FAILED: %', what; END IF; RAISE NOTICE 'ok: %', what; END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_user(claims text) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claims', claims, false) $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO anon, authenticated, service_role;

SELECT pg_temp.expect((SELECT raw_app_meta_data->>'role' FROM auth.users WHERE email='admin@x') IS NULL, 'admin role is not copied from user_metadata');
SELECT pg_temp.expect((SELECT raw_app_meta_data->>'status' FROM auth.users WHERE email='ok@x') = 'approved', 'approved supplier carried over');
SELECT pg_temp.expect((SELECT raw_app_meta_data->>'provider' FROM auth.users WHERE email='ok@x') = 'email', 'existing app_metadata kept');
SELECT pg_temp.expect((SELECT hidden FROM "Drugs" WHERE brand_name='Amoxyl Pending'), 'pending supplier listing hidden');

SET ROLE anon; SELECT pg_temp.as_user('{"role":"anon"}');
SELECT pg_temp.expect((SELECT array_agg(brand_name) FROM search_drugs('amoxl')) = ARRAY['Amoxil'], 'typo search finds Amoxil, skips expired and hidden');
SELECT pg_temp.expect((SELECT count(*) FROM search_drugs('paracetamol')) = 1, 'generic name search');
SELECT pg_temp.expect((SELECT array_agg(res_brand_name) FROM search_drugs_autocomplete('amox')) = ARRAY['Amoxil'], 'autocomplete skips expired and hidden');
SELECT pg_temp.expect((SELECT count(*) FROM "Drugs" WHERE hidden) = 0, 'anon cannot read hidden rows');
RESET ROLE;

SET ROLE authenticated;
SELECT pg_temp.as_user('{"sub":"00000000-0000-4000-8000-000000000005","role":"authenticated","user_metadata":{"role":"supplier","status":"approved"},"app_metadata":{}}');
DO $$ BEGIN
  INSERT INTO "Drugs"(user_id,brand_name,generic_name,dosage_form,strength,wholesaler_name,city,contact_method) VALUES (auth.uid(),'X','X','T','1','W','C','0');
  RAISE EXCEPTION 'FAILED: self-made supplier could insert';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: user_metadata role cannot insert';
END $$;

SELECT pg_temp.as_user('{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated","app_metadata":{"role":"supplier","status":"pending"}}');
DO $$ BEGIN
  INSERT INTO "Drugs"(user_id,brand_name,generic_name,dosage_form,strength,wholesaler_name,city,contact_method) VALUES (auth.uid(),'X','X','T','1','W','C','0');
  RAISE EXCEPTION 'FAILED: pending supplier could insert';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: pending supplier cannot insert';
END $$;
SELECT pg_temp.expect((SELECT count(*) FROM "Drugs" WHERE user_id = auth.uid()) = 1, 'pending supplier sees own hidden listing');

SELECT pg_temp.as_user('{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated","app_metadata":{"role":"supplier","status":"approved"}}');
INSERT INTO "Drugs"(user_id,brand_name,generic_name,dosage_form,strength,wholesaler_name,city,contact_method,expiry_date) VALUES (auth.uid(),'Flagyl','Metronidazole','Tablet','200mg','OK Pharma','Mbarara','0700','2030-01-01');
DO $$ BEGIN
  INSERT INTO "Drugs"(user_id,brand_name,generic_name,dosage_form,strength,wholesaler_name,city,contact_method) VALUES ('00000000-0000-4000-8000-000000000003','X','X','T','1','W','C','0');
  RAISE EXCEPTION 'FAILED: inserted for another supplier';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: cannot insert for another supplier';
END $$;
DO $$ BEGIN
  UPDATE "Drugs" SET user_id = '00000000-0000-4000-8000-000000000003' WHERE brand_name = 'Flagyl';
  RAISE EXCEPTION 'FAILED: moved a listing to another user';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: cannot move a listing to another user';
END $$;
WITH u AS (UPDATE "Drugs" SET availability = 'Low stock' WHERE brand_name = 'Amoxyl Pending' RETURNING 1)
SELECT pg_temp.expect((SELECT count(*) FROM u) = 0, 'cannot edit another supplier''s listing');
RESET ROLE;

UPDATE "Drugs" SET hidden = true WHERE brand_name = 'Panadol';
SET ROLE authenticated;
SELECT pg_temp.as_user('{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated","app_metadata":{"role":"supplier","status":"approved"}}');
UPDATE "Drugs" SET hidden = false, availability = 'Low stock' WHERE brand_name = 'Panadol';
RESET ROLE;
SELECT pg_temp.expect((SELECT hidden AND availability = 'Low stock' FROM "Drugs" WHERE brand_name='Panadol'), 'supplier edits a hidden listing but cannot un-hide it');

SET ROLE service_role; SELECT pg_temp.as_user('{"role":"service_role"}');
UPDATE "Drugs" SET hidden = false WHERE brand_name = 'Panadol';
RESET ROLE;
SELECT pg_temp.expect((SELECT NOT hidden FROM "Drugs" WHERE brand_name='Panadol'), 'service role can un-hide');
