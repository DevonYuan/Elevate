-- Cache of public GitHub repository statistics (external metrics).
-- Rows are keyed by the lower-cased "owner/repo" GitHub URL slug. NULL stars/forks
-- mean the repository could not be read (for example a private or missing repo);
-- the row still records fetched_at so we do not retry until the cache TTL expires.
CREATE TABLE github_repository_cache (
    repository_full_name VARCHAR(200) PRIMARY KEY,
    stars INTEGER,
    forks INTEGER,
    etag VARCHAR(255),
    fetched_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE github_repository_cache ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE github_repository_cache FROM anon, authenticated';
    END IF;
END
$$;
