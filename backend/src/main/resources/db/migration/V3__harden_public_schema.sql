-- The backend connects directly as the table owner (postgres), not through the
-- Supabase Data API. Remove anon/authenticated access so tables in the public
-- schema cannot be read or modified through PostgREST, even if RLS is later
-- relaxed by a mistaken policy.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        -- Existing app tables
        EXECUTE 'REVOKE ALL ON TABLE users FROM anon, authenticated';
        -- Tables created by future migrations
        EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated';
        EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated';
    END IF;
END
$$;

-- Defense in depth: default-deny row access for non-owner roles.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
