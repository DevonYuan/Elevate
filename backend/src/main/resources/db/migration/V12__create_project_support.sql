-- Verified GitHub support (stars and watches) given through Elevate.
-- Rows are created only by in-app star/watch actions. GitHub webhooks update
-- the active state of existing rows for the same member and repository so
-- external unstarring/unwatching removes support. Visits and GitHub link clicks
-- remain in project_activity as measured activity but no longer count as support.
CREATE TABLE project_support (
    id UUID PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    support_type VARCHAR(20) NOT NULL CHECK (support_type IN ('STAR', 'WATCH')),
    repository_full_name VARCHAR(200) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    given_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_project_support_project_user_type UNIQUE (project_id, user_id, support_type)
);

CREATE INDEX idx_project_support_repository_user
    ON project_support (repository_full_name, user_id, support_type);
CREATE INDEX idx_project_support_user_active ON project_support (user_id) WHERE active;
CREATE INDEX idx_project_support_project_active ON project_support (project_id) WHERE active;

-- Defense in depth: support records are only written and read by the backend.
ALTER TABLE project_support ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE project_support FROM anon, authenticated';
    END IF;
END
$$;
