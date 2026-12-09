-- Runs once when the local database volume is created.
-- The API connects as agi_app: not a superuser and cannot bypass row-level security,
-- so case isolation and the append-only audit trail apply to it.
-- Migrations run as the database owner (postgres locally, a migration role in AWS).
CREATE ROLE agi_app LOGIN PASSWORD 'agi_app_dev' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT ON DATABASE agi TO agi_app;
