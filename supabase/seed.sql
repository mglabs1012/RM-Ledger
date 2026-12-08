-- =====================================================================
-- RM Ledger — starter data (safe to re-run). Edit everything later in Admin → Dropdowns / Banks.
-- =====================================================================

-- Issues (grouped)
insert into public.masters (kind, "group", label, sort) values
  ('issue','OTP / e-KYC','OTP not received',10),
  ('issue','OTP / e-KYC','OTP arriving late / expired',11),
  ('issue','OTP / e-KYC','Aadhaar e-KYC failed',12),
  ('issue','OTP / e-KYC','Biometric / thumb not matching',13),
  ('issue','OTP / e-KYC','Mobile not linked with Aadhaar',14),
  ('issue','Customer / party','Customer not reachable',20),
  ('issue','Customer / party','Customer not receiving call',21),
  ('issue','Customer / party','Customer phone switched off',22),
  ('issue','Customer / party','Customer absent at SRO',23),
  ('issue','Customer / party','Co-owner / guarantor absent',24),
  ('issue','Customer / party','Customer asked to reschedule',25),
  ('issue','Customer / party','Customer refused to sign',26),
  ('issue','Documents','Document missing',30),
  ('issue','Documents','Original title deed not available',31),
  ('issue','Documents','ID proof mismatch',32),
  ('issue','Documents','Name / spelling mismatch',33),
  ('issue','Documents','Property details mismatch',34),
  ('issue','Documents','Bank draft / format not received',35),
  ('issue','Documents','Stamp paper / e-stamp pending',36),
  ('issue','Documents','Power of attorney issue',37),
  ('issue','SRO / server','Server not working',40),
  ('issue','SRO / server','SRO portal slow / down',41),
  ('issue','SRO / server','Token / appointment not available',42),
  ('issue','SRO / server','Sub-Registrar on leave',43),
  ('issue','SRO / server','SRO raised objection',44),
  ('issue','SRO / server','Payment / challan failed',45),
  ('issue','SRO / server','Registration fee mismatch',46),
  ('issue','Witness','Witness not available',50),
  ('issue','Witness','Witness ID issue',51),
  ('issue','Bank','Bank approval pending',60),
  ('issue','Bank','Bank asked for changes / updation',61),
  ('issue','Bank','Loan amount changed',62),
  ('issue','Bank','Draft not vetted by bank',63),
  ('issue','Other','Other (see note)',99)
on conflict (kind, label) do nothing;

-- Remark chips
insert into public.masters (kind, label, sort) values
  ('remark','Execution done successfully',1),
  ('remark','Appointment booked',2),
  ('remark','Documents collected from customer',3),
  ('remark','Documents submitted at SRO',4),
  ('remark','Waiting at SRO',5),
  ('remark','Token received',6),
  ('remark','Customer informed',7),
  ('remark','Bank informed',8),
  ('remark','Rescheduled',9),
  ('remark','Draft deed sent to bank',10),
  ('remark','Certified copy applied',11),
  ('remark','Certified copy received',12),
  ('remark','Deed handed to bank',13),
  ('remark','Couriered to bank',14),
  ('remark','Correction / updation done',15),
  ('remark','Follow-up required',16)
on conflict (kind, label) do nothing;

-- Deed types
insert into public.masters (kind, label, sort) values
  ('deed_type','REM (Registered Equitable Mortgage)',1),
  ('deed_type','MODT (Memorandum of Deposit of Title Deeds)',2),
  ('deed_type','Mortgage Deed',3),
  ('deed_type','Release Deed',4),
  ('deed_type','Rectification Deed',5),
  ('deed_type','Supplementary Mortgage Deed',6),
  ('deed_type','Re-mortgage',7)
on conflict (kind, label) do nothing;

-- Property types
insert into public.masters (kind, label, sort) values
  ('property_type','Residential plot',1), ('property_type','House',2), ('property_type','Flat / Apartment',3),
  ('property_type','Shop',4), ('property_type','Commercial',5), ('property_type','Industrial',6),
  ('property_type','Agricultural land',7), ('property_type','Mixed use',8)
on conflict (kind, label) do nothing;

-- Area units
insert into public.masters (kind, label, sort) values
  ('area_unit','sq ft',1), ('area_unit','sq yd',2), ('area_unit','sq m',3), ('area_unit','bigha',4),
  ('area_unit','biswa',5), ('area_unit','hectare',6), ('area_unit','acre',7)
on conflict (kind, label) do nothing;

-- Deed version reasons
insert into public.masters (kind, label, sort) values
  ('version_reason','First upload',1), ('version_reason','Corrected copy',2), ('version_reason','Certified copy received',3),
  ('version_reason','Better scan quality',4), ('version_reason','Pages missing earlier',5), ('version_reason','Other',9)
on conflict (kind, label) do nothing;

-- SRO starter list (Rajasthan district HQs — add / rename exact offices in Admin → Dropdowns)
insert into public.masters (kind, label, sort)
select 'sro', 'SRO ' || d, row_number() over () from unnest(array[
  'Jaipur-I','Jaipur-II','Jaipur-III','Jaipur-IV','Jaipur-V','Jaipur-VI','Jaipur-VII','Jaipur-VIII',
  'Ajmer','Alwar','Banswara','Baran','Barmer','Bharatpur','Bhilwara','Bikaner','Bundi','Chittorgarh',
  'Churu','Dausa','Dholpur','Dungarpur','Hanumangarh','Jaisalmer','Jalore','Jhalawar','Jhunjhunu',
  'Jodhpur','Karauli','Kota','Nagaur','Pali','Pratapgarh','Rajsamand','Sawai Madhopur','Sikar',
  'Sirohi','Sri Ganganagar','Tonk','Udaipur'
]) d
on conflict (kind, label) do nothing;

-- Sample banks (rename / deactivate as needed)
insert into public.banks (name, short_code, type, sort, checklist, mis_columns) values
  ('State Bank of India','SBI','Bank',1,
   '["Sanction letter","Original title deed","Chain documents","Property tax receipt","Owner ID & photo","Bank format / draft"]',
   '[{"key":"ref_no","label":"Our Ref"},{"key":"branch","label":"Branch"},{"key":"loan_account_no","label":"Loan A/c"},{"key":"borrower_name","label":"Borrower"},{"key":"owners","label":"Mortgagor"},{"key":"sro","label":"SRO"},{"key":"execution_date","label":"Execution Date"},{"key":"document_no","label":"Doc No"},{"key":"registration_date","label":"Reg. Date"},{"key":"status","label":"Status"},{"key":"remarks","label":"Remarks"}]'),
  ('HDFC Bank','HDFC','Bank',2,'["Sanction letter","Original title deed","Owner ID & photo","Bank format / draft"]','[]'),
  ('ICICI Bank','ICICI','Bank',3,'["Sanction letter","Original title deed","Owner ID & photo"]','[]'),
  ('Axis Bank','AXIS','Bank',4,'[]','[]'),
  ('Bank of Baroda','BOB','Bank',5,'[]','[]'),
  ('Punjab National Bank','PNB','Bank',6,'[]','[]'),
  ('AU Small Finance Bank','AU','SFB',7,'[]','[]'),
  ('Bajaj Housing Finance','BAJAJ','HFC',8,'[]','[]'),
  ('LIC Housing Finance','LICHF','HFC',9,'[]','[]'),
  ('Aavas Financiers','AAVAS','HFC',10,'[]','[]')
on conflict (name) do nothing;
