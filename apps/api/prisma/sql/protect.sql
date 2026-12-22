-- AG Insolvency: database-level protections that Prisma cannot express. Idempotent: run after every
-- migration (pnpm db:migrate runs it). Runs as the database owner.
--
-- 1. Row-level security: the API (role agi_app) sees case rows only for the cases set in the
--    transaction by PrismaService.withCases() (setting app.case_ids). A bug in a query cannot leak
--    another case's documents, events or audit trail.
-- 2. The audit trail is append-only, even for the application role.
-- 3. A document version's bytes, hash and storage key never change once written.

GRANT USAGE ON SCHEMA public TO agi_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO agi_app;
-- The application never deletes. (Purges, when ever needed, run as the owner with a legal hold check.)
REVOKE DELETE ON ALL TABLES IN SCHEMA public FROM agi_app;
REVOKE UPDATE ON audit_events FROM agi_app;
REVOKE UPDATE ON _prisma_migrations FROM agi_app;
REVOKE INSERT ON _prisma_migrations FROM agi_app;

-- Case ids allowed in this transaction; empty when not set.
CREATE OR REPLACE FUNCTION agi_case_ids() RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.case_ids', true), ''), '{}')::uuid[]
$$;
GRANT EXECUTE ON FUNCTION agi_case_ids() TO agi_app;

DO $$
DECLARE t text;
BEGIN
  -- Tables whose every row belongs to one case.
  FOREACH t IN ARRAY ARRAY['proceedings', 'parties', 'documents', 'document_versions', 'calendar_events',
                           'creditor_register_versions', 'creditor_entitlements', 'coc_meetings', 'coc_agenda_items', 'notice_pack_versions',
                           'dispatch_attempts', 'attendance_intervals', 'coc_resolutions', 'ballots',
                           'minutes_versions', 'case_actions', 'appointments', 'cirp_timeline_entries', 'statutory_filings', 'cost_entries', 'case_milestones', 'avoidance_transactions', 'resolution_plans', 'corporate_sections', 'case_contacts', 'financial_years', 'cashflow_weeks', 'operations_reviews', 'director_defences', 'document_shares', 'ra_plans', 'ra_plan_versions', 'ra_deposits', 'notice_receipts', 'director_minutes_views', 'marketing_rounds', 'director_records', 'director_handover_items', 'director_queries'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS case_scope ON %I', t);
    EXECUTE format('CREATE POLICY case_scope ON %I USING (case_id = ANY (agi_case_ids())) WITH CHECK (case_id = ANY (agi_case_ids()))', t);
  END LOOP;
END $$;

ALTER TABLE cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE cases FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS case_scope ON cases;
CREATE POLICY case_scope ON cases USING (id = ANY (agi_case_ids())) WITH CHECK (id = ANY (agi_case_ids()));

-- Look-ups made while setting up a case have no case yet.
ALTER TABLE ibbi_lookups ENABLE ROW LEVEL SECURITY;
ALTER TABLE ibbi_lookups FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS case_scope ON ibbi_lookups;
CREATE POLICY case_scope ON ibbi_lookups
  USING (case_id IS NULL OR case_id = ANY (agi_case_ids()))
  WITH CHECK (case_id IS NULL OR case_id = ANY (agi_case_ids()));

-- Account-level audit events (case_id null) can be written by anyone; case events only within scope.
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS case_scope ON audit_events;
CREATE POLICY case_scope ON audit_events
  USING (case_id IS NULL OR case_id = ANY (agi_case_ids()))
  WITH CHECK (case_id IS NULL OR case_id = ANY (agi_case_ids()));
-- One chain position per case, and one for account-level events.
CREATE UNIQUE INDEX IF NOT EXISTS audit_events_account_seq ON audit_events (seq) WHERE case_id IS NULL;

-- Append-only audit trail.
CREATE OR REPLACE FUNCTION agi_audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_EVENT_IMMUTABLE: The audit trail cannot be changed or deleted.';
END $$;
DROP TRIGGER IF EXISTS audit_append_only ON audit_events;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION agi_audit_append_only();

-- Document versions: only the malware verdict may change.
CREATE OR REPLACE FUNCTION agi_document_version_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'DOCUMENT_VERSION_FIXED: A document version cannot be deleted. Upload a new version instead.';
  END IF;
  IF (NEW.document_id, NEW.case_id, NEW.version_no, NEW.file_name, NEW.content_type, NEW.size, NEW.sha256, NEW.storage_key, NEW.verification, NEW.source_fetched_at, NEW.uploaded_by, NEW.created_at)
     IS DISTINCT FROM
     (OLD.document_id, OLD.case_id, OLD.version_no, OLD.file_name, OLD.content_type, OLD.size, OLD.sha256, OLD.storage_key, OLD.verification, OLD.source_fetched_at, OLD.uploaded_by, OLD.created_at) THEN
    RAISE EXCEPTION 'DOCUMENT_VERSION_FIXED: A document version cannot be changed. Upload a new version instead.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS document_version_fixed ON document_versions;
CREATE TRIGGER document_version_fixed BEFORE UPDATE OR DELETE ON document_versions
  FOR EACH ROW EXECUTE FUNCTION agi_document_version_fixed();

-- Ballots and register lines are never edited: a correction is a new ballot or a new register version.
REVOKE UPDATE ON ballots, creditor_entitlements FROM agi_app;

-- An issued notice pack is fixed: only its status may move on (to SUPERSEDED).
CREATE OR REPLACE FUNCTION agi_notice_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'ISSUED' AND (NEW.items, NEW.papers, NEW.recipients, NEW.pack_hash, NEW.register_version_id, NEW.issued_at)
     IS DISTINCT FROM (OLD.items, OLD.papers, OLD.recipients, OLD.pack_hash, OLD.register_version_id, OLD.issued_at) THEN
    RAISE EXCEPTION 'NOTICE_ISSUED: An issued notice cannot be changed. Prepare a new version.';
  END IF;
  IF OLD.status IN ('APPROVED', 'ISSUED') AND (NEW.items, NEW.papers, NEW.recipients, NEW.pack_hash) IS DISTINCT FROM (OLD.items, OLD.papers, OLD.recipients, OLD.pack_hash) THEN
    RAISE EXCEPTION 'NOTICE_APPROVED: An approved notice cannot be changed. Prepare a new version.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS notice_fixed ON notice_pack_versions;
CREATE TRIGGER notice_fixed BEFORE UPDATE ON notice_pack_versions FOR EACH ROW EXECUTE FUNCTION agi_notice_fixed();

-- A confirmed outcome is fixed.
CREATE OR REPLACE FUNCTION agi_resolution_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'CONFIRMED' THEN
    RAISE EXCEPTION 'RESOLUTION_CONFIRMED: A confirmed outcome cannot be changed.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS resolution_fixed ON coc_resolutions;
CREATE TRIGGER resolution_fixed BEFORE UPDATE ON coc_resolutions FOR EACH ROW EXECUTE FUNCTION agi_resolution_fixed();

-- Minutes text changes only while a draft; authenticated or locked minutes are corrected by a new version.
CREATE OR REPLACE FUNCTION agi_minutes_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'DRAFT' AND NEW.body IS DISTINCT FROM OLD.body THEN
    RAISE EXCEPTION 'MINUTES_FIXED: Only draft minutes can be edited. Make a correction version instead.';
  END IF;
  IF OLD.status IN ('AUTHENTICATED', 'LOCKED') AND NEW.body_hash IS DISTINCT FROM OLD.body_hash THEN
    RAISE EXCEPTION 'MINUTES_FIXED: Authenticated minutes cannot be changed.';
  END IF;
  IF OLD.status = 'LOCKED' AND NEW.status <> 'SUPERSEDED' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'MINUTES_FIXED: Locked minutes can only be superseded by a correction.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS minutes_fixed ON minutes_versions;
CREATE TRIGGER minutes_fixed BEFORE UPDATE ON minutes_versions FOR EACH ROW EXECUTE FUNCTION agi_minutes_fixed();

-- A filed form is a record of what went to IBBI: it does not change afterwards.
CREATE OR REPLACE FUNCTION agi_filing_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'FILED' THEN
    RAISE EXCEPTION 'FILING_FIXED: A filed form cannot be changed.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS filing_fixed ON statutory_filings;
CREATE TRIGGER filing_fixed BEFORE UPDATE ON statutory_filings FOR EACH ROW EXECUTE FUNCTION agi_filing_fixed();
-- Orders on the timeline are corrected by a new entry, not edited.
REVOKE UPDATE ON cirp_timeline_entries FROM agi_app;

-- A ratified cost is fixed: a correction is a new entry (negative or positive), never an edit.
CREATE OR REPLACE FUNCTION agi_cost_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'RATIFIED' THEN
    RAISE EXCEPTION 'COST_RATIFIED: A ratified cost cannot be changed. Record a correcting entry.';
  END IF;
  IF OLD.status IN ('APPROVED') AND (NEW.amount, NEW.gst_amount, NEW.category, NEW.payee, NEW.spent_on) IS DISTINCT FROM (OLD.amount, OLD.gst_amount, OLD.category, OLD.payee, OLD.spent_on) THEN
    RAISE EXCEPTION 'COST_APPROVED: An approved cost cannot be changed. Reject it and prepare a new entry.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cost_fixed ON cost_entries;
CREATE TRIGGER cost_fixed BEFORE UPDATE ON cost_entries FOR EACH ROW EXECUTE FUNCTION agi_cost_fixed();

-- Case law is shared by the practice, not case-scoped: no row-level security, and the index never loses an order.
REVOKE DELETE ON case_laws, case_law_crawls FROM agi_app;

-- Case-law library: the order texts are searched with Postgres full text (English stemming), and
-- the text of an order is never deleted by the API.
CREATE INDEX IF NOT EXISTS case_law_texts_fts ON case_law_texts USING gin (to_tsvector('english', body));
REVOKE DELETE ON case_law_texts FROM agi_app;

-- Pre-admission walls: a subscriber's matter, and its notes, tasks and deadlines, are visible only
-- inside a transaction scoped to that subscriber's organisation (PrismaService.withOrgs sets
-- app.org_ids). Opposing sides of the same petition never see each other's file. The petition and
-- its public timeline are the court record and are shared; the timeline is append-only.
CREATE OR REPLACE FUNCTION agi_org_ids() RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.org_ids', true), ''), '{}')::uuid[]
$$;
GRANT EXECUTE ON FUNCTION agi_org_ids() TO agi_app;

ALTER TABLE matters ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters FORCE ROW LEVEL SECURITY;
-- An advocate's firm added to a file (matter_seats) sees and works in that file too.
ALTER TABLE matter_seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE matter_seats FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_scope ON matter_seats;
CREATE POLICY org_scope ON matter_seats USING (org_id = ANY (agi_org_ids()) OR owner_org_id = ANY (agi_org_ids())) WITH CHECK (owner_org_id = ANY (agi_org_ids()));

DROP POLICY IF EXISTS org_scope ON matters;
CREATE POLICY org_scope ON matters
  USING (org_id = ANY (agi_org_ids()) OR EXISTS (SELECT 1 FROM matter_seats s WHERE s.matter_id = matters.id AND s.removed_at IS NULL AND s.org_id = ANY (agi_org_ids())))
  WITH CHECK (org_id = ANY (agi_org_ids()) OR EXISTS (SELECT 1 FROM matter_seats s WHERE s.matter_id = matters.id AND s.removed_at IS NULL AND s.org_id = ANY (agi_org_ids())));

ALTER TABLE matter_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE matter_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_scope ON matter_items;
CREATE POLICY org_scope ON matter_items
  USING (org_id = ANY (agi_org_ids()) OR EXISTS (SELECT 1 FROM matter_seats s WHERE s.matter_id = matter_items.matter_id AND s.removed_at IS NULL AND s.org_id = ANY (agi_org_ids())))
  WITH CHECK (org_id = ANY (agi_org_ids()) OR EXISTS (SELECT 1 FROM matter_seats s WHERE s.matter_id = matter_items.matter_id AND s.removed_at IS NULL AND s.org_id = ANY (agi_org_ids())));

-- A law firm's client list is the firm's own.
ALTER TABLE firm_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE firm_clients FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_scope ON firm_clients;
CREATE POLICY org_scope ON firm_clients USING (org_id = ANY (agi_org_ids())) WITH CHECK (org_id = ANY (agi_org_ids()));

REVOKE UPDATE ON petition_events FROM agi_app;
