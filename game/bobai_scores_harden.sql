-- THE GAME'S BOARD, HARDENED (2026-12-17). Run once in the Supabase SQL Editor of the project the game writes to.
-- Safe to run again. Why: on 4.12.2026 someone wrote names like <img src=x onerror=...> into bobai_scores with the
-- page's public key (the page showed them as plain text, nothing ran). The public key can do whatever the database
-- lets it, so the rules live here, not in the page.

-- ---------------------------------------------------------------- 1. the board: bobai_scores
-- the rows of the 4.12. attempt (names with markup). Look first if you like:
--   SELECT id, name, score, created_at FROM bobai_scores WHERE name ~ '[<>]';
DELETE FROM bobai_scores WHERE name ~ '[<>]';

-- a name is 1 to 24 plain characters: no angle brackets, no control characters. A score is one a game can reach.
-- NOT VALID: the rule holds for every new row; the rows already there (names up to 42 long) stay as they are.
ALTER TABLE bobai_scores DROP CONSTRAINT IF EXISTS bobai_scores_name_plain;
ALTER TABLE bobai_scores ADD CONSTRAINT bobai_scores_name_plain
  CHECK (char_length(btrim(name)) BETWEEN 1 AND 24 AND name !~ '[<>]' AND name !~ '[[:cntrl:]]') NOT VALID;
ALTER TABLE bobai_scores DROP CONSTRAINT IF EXISTS bobai_scores_score_range;
ALTER TABLE bobai_scores ADD CONSTRAINT bobai_scores_score_range
  CHECK (score BETWEEN 1 AND 100000) NOT VALID;

-- the time of a score is the database's clock, never the caller's (a row dated into the future would lead the
-- daily board for ever), and the board takes at most 30 new scores a minute and 3000 a day (seven months held 540)
CREATE OR REPLACE FUNCTION bobai_scores_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.created_at := now();
  IF (SELECT count(*) FROM bobai_scores WHERE created_at > now() - interval '1 minute') >= 30
     OR (SELECT count(*) FROM bobai_scores WHERE created_at > now() - interval '1 day') >= 3000 THEN
    RAISE EXCEPTION 'The board is busy, try again in a minute';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS bobai_scores_guard ON bobai_scores;
CREATE TRIGGER bobai_scores_guard BEFORE INSERT ON bobai_scores
  FOR EACH ROW EXECUTE FUNCTION bobai_scores_guard();
REVOKE ALL ON FUNCTION bobai_scores_guard() FROM PUBLIC, anon, authenticated;

-- the public key reads the board and adds a name with a score. Nothing else: no id or date of its choosing, no
-- change, no delete (row level security already gives no policy for those; this says it a second time)
REVOKE ALL ON bobai_scores FROM anon, authenticated;
GRANT SELECT ON bobai_scores TO anon, authenticated;
GRANT INSERT (name, score) ON bobai_scores TO anon, authenticated;
GRANT USAGE ON SEQUENCE bobai_scores_id_seq TO anon, authenticated;

-- ---------------------------------------------------------------- 2. the same project: the World Cup tables
-- (only if this is the project that also holds the wc_* tables; otherwise stop here)

-- what a wallet held was meant to be hidden since the snapshot migration, but a REVOKE on single columns does
-- nothing while the whole table is granted: on 17.12.2026 the public key read bobai_balance of all 42 users.
-- The app itself reads id, username, avatar_country and wallet only.
REVOKE SELECT ON wc_users FROM anon, authenticated;
GRANT SELECT (id, auth_id, username, username_lc, wallet, avatar_country, created_at) ON wc_users TO anon, authenticated;

-- the two functions that set every player's points are the bot's (service role), not the public's
REVOKE EXECUTE ON FUNCTION wc_resolve_bonus(text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION wc_resolve_crypto(numeric, numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION wc_resolve_bonus(text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION wc_resolve_crypto(numeric, numeric, numeric) TO service_role;

-- NOT changed here, the operator decides: wc_username_to_email(username) gives the public key the e-mail address
-- of any player whose username it knows (it is how "log in with your username" works). To close it, and have
-- players log in with their e-mail address instead:
--   REVOKE EXECUTE ON FUNCTION wc_username_to_email(text) FROM PUBLIC, anon, authenticated;
