-- Xero earnings rate names on each pay rate, so timesheets group hours the way Xero pays them.
-- Applied via the Supabase MCP on 2 Dec 2026.
alter table app.residential_prices add column if not exists xero_pay_code text;
alter table app.ndis_price_items add column if not exists xero_pay_code text;
comment on column app.residential_prices.xero_pay_code is 'Earnings rate name in Xero payroll, shown on timesheets';
comment on column app.ndis_price_items.xero_pay_code is 'Earnings rate name in Xero payroll, shown on timesheets';

update app.residential_prices set xero_pay_code = v.code from (values
 ('PCA AM','PCA (AM)'),('PCA PM','PCA (PM)'),('PCA NS','PCA (NS)'),('PCA SAT','PCA (SAT)'),('PCA SUN','PCA (SUN)'),('PCA P/H','PCA (P/H)'),
 ('EN AM','EN (AM)'),('EN PM','EN (PM)'),('EN NS','EN (NS)'),('EN SAT','EN (SAT)'),('EN SUN','EN (SUN)'),('EN PH','EN (P/H)'),
 ('En-Is-PCA-AM','EN AS PCA (AM)'),('En-Is-PCA-PM','EN AS PCA (PM)'),('EN-Is-PCA-NS','EN AS PCA (NS)'),('EN-Is-PCA-SAT','EN AS PCA (SAT)'),('EN-Is-PCA-SUN','EN AS PCA (SUN)'),
 ('RN JNR AM','RN (AM)'),('RN JNR PM','RN (PM)'),('JNR RN NS','RN (NS)'),('RN JNR SAT','RN (SAT)'),('RN JNR SUN','RN (SUN)'),('RN JNR PH','RN (P/H)'),
 ('SLEEPOVER','SLEEPOVER')) v(name, code)
where residential_prices.name = v.name;

update app.ndis_price_items set xero_pay_code = v.code from (values
 ('01_011_0107_1_1','DSW HOME (AM)'),('01_015_0107_1_1','DSW HOME (PM)'),('01_002_0107_1_1','DSW HOME (NS)'),
 ('01_013_0107_1_1','DSW HOME (SAT)'),('01_014_0107_1_1','DSW HOME (SUN)'),('01_012_0107_1_1','DSW HOME (P/H)'),
 ('04_104_0125_6_1','DSW COMM (AM)'),('04_103_0125_6_1','DSW COMM (PM)'),('04_105_0125_6_1','DSW COMM (SAT)'),
 ('04_106_0125_6_1','DSW COMM (SUN)'),('04_102_0125_6_1','DSW COMM (P/H)')) v(item, code)
where ndis_price_items.item_no = v.item;
