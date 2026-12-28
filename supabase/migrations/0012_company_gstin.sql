-- The company's own GSTIN. The API also checks the state code and the check digit; this keeps the shape right whoever writes.
-- Tools that need it use the one in their own settings first, so nothing that is saved today changes.
alter table ak.companies add column gstin text check (gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$');
grant insert (gstin), update (gstin) on ak.companies to ak_api;
