INSERT INTO auth.users VALUES
 ('00000000-0000-4000-8000-000000000001','admin@x','{"provider":"email"}','{"role":"admin"}'),
 ('00000000-0000-4000-8000-000000000002','ok@x','{"provider":"email"}','{"role":"supplier","status":"approved","business_name":"OK Pharma"}'),
 ('00000000-0000-4000-8000-000000000003','pend@x','{"provider":"email"}','{"role":"supplier","status":"pending"}'),
 ('00000000-0000-4000-8000-000000000004','buyer@x','{"provider":"email"}','{"role":"buyer","status":"approved"}'),
 ('00000000-0000-4000-8000-000000000005','none@x','{"provider":"google"}','{}');
INSERT INTO public."Drugs"(user_id,brand_name,generic_name,dosage_form,strength,wholesaler_name,city,contact_method,expiry_date,availability,price) VALUES
 ('00000000-0000-4000-8000-000000000002','Amoxil','Amoxicillin','Capsule','250mg','OK Pharma','Mbarara','0700','2030-01-01','In stock',12000),
 ('00000000-0000-4000-8000-000000000002','Amoxil Old','Amoxicillin','Capsule','250mg','OK Pharma','Mbarara','0700','2020-01-01','In stock',9000),
 ('00000000-0000-4000-8000-000000000002','Panadol','Paracetamol','Tablet','500mg','OK Pharma','Mbarara','0700','2030-01-01','Out of stock',5000),
 ('00000000-0000-4000-8000-000000000003','Amoxyl Pending','Amoxicillin','Capsule','500mg','P','Kampala','0701','2030-01-01','In stock',1);
