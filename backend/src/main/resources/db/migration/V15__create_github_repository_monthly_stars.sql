-- Replace the unused manual "Project of the month" showcase with automatic
-- monthly GitHub star-gain tracking. The "Project of the month" is now computed
-- as the project with the most GitHub stars gained in the current UTC month.
DROP TABLE IF EXISTS project_of_the_month;

-- Observed GitHub star gains per repository for the current UTC calendar month
-- (YYYY-MM).
CREATE TABLE github_repository_monthly_stars (
    id UUID PRIMARY KEY,
    repository_full_name VARCHAR(200) NOT NULL,
    month VARCHAR(7) NOT NULL,
    stars_received INTEGER NOT NULL DEFAULT 0,
    last_observed_stars INTEGER,
    updated_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_github_repository_monthly_stars_repo_month UNIQUE (repository_full_name, month),
    CONSTRAINT chk_github_repository_monthly_stars_month CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);

CREATE INDEX idx_github_repository_monthly_stars_month
    ON github_repository_monthly_stars (month, stars_received DESC);

-- Defense in depth: monthly star tracking is only read and written by the backend.
ALTER TABLE github_repository_monthly_stars ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE github_repository_monthly_stars FROM anon, authenticated';
    END IF;
END
$$;
