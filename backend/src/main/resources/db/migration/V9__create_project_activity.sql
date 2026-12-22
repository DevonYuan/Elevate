CREATE TABLE project_activity (
    id UUID PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    actor_user_id UUID REFERENCES users (id) ON DELETE SET NULL,
    activity_type VARCHAR(20) NOT NULL CHECK (activity_type IN ('VISIT', 'GITHUB_CLICK')),
    dedupe_key VARCHAR(200) NOT NULL UNIQUE,
    occurred_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_project_activity_project_type ON project_activity (project_id, activity_type);
CREATE INDEX idx_project_activity_actor_type ON project_activity (actor_user_id, activity_type);
CREATE INDEX idx_project_activity_occurred_at ON project_activity (occurred_at DESC);

-- Defense in depth: on-platform activity is only written and read by the backend.
ALTER TABLE project_activity ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE project_activity FROM anon, authenticated';
    END IF;
END
$$;
