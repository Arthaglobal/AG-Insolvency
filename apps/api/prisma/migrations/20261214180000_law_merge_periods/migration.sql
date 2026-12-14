-- Law library (AGI-045): merge a period into the one before it when both hold the same law and
-- differ only in how IBBI's PDFs printed it (owner's request, 14 Dec 2026).
-- The API role still cannot delete rows (protect.sql revokes DELETE after every migration). It may
-- only call this function, which checks the conditions itself: the two periods belong to the same
-- provision, meet without a gap, and neither is confirmed. The earlier period keeps its words and
-- is extended to the later one's end; the API records the removed period in the audit trail.
CREATE OR REPLACE FUNCTION agi_law_merge_period(p_later uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  later law_provision_texts%ROWTYPE;
  earlier law_provision_texts%ROWTYPE;
BEGIN
  SELECT * INTO later FROM law_provision_texts WHERE id = p_later FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LAW_MERGE: no such period.'; END IF;
  SELECT * INTO earlier FROM law_provision_texts
    WHERE provision_id = later.provision_id AND in_force_to = later.in_force_from FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LAW_MERGE: there is no period just before this one to merge it into.'; END IF;
  IF later.status = 'CONFIRMED' OR earlier.status = 'CONFIRMED' THEN
    RAISE EXCEPTION 'LAW_MERGE: a confirmed period cannot be merged. Reopen it first.';
  END IF;
  DELETE FROM law_provision_texts WHERE id = later.id;
  UPDATE law_provision_texts
     SET in_force_to = later.in_force_to,
         note = concat_ws(E'\n', earlier.note, 'Merged: the period from ' || later.in_force_from || ' had the same law (differences in the PDFs only).')
   WHERE id = earlier.id;
  RETURN earlier.id;
END $$;

REVOKE ALL ON FUNCTION agi_law_merge_period(uuid) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'agi_app') THEN
    GRANT EXECUTE ON FUNCTION agi_law_merge_period(uuid) TO agi_app;
  END IF;
END $$;
