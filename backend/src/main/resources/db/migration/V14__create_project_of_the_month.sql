-- Curated "Project of the month" showcase. One project per UTC calendar month
-- (YYYY-MM). Rows are managed by configured administrators through the API and
-- are removed automatically if the featured project is deleted.
CREATE TABLE project_of_the_month (
    month VARCHAR(7) PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    selected_by_user_id UUID REFERENCES users (id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT project_of_the_month_month_format CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);

CREATE INDEX idx_project_of_the_month_project_id ON project_of_the_month (project_id);

-- Defense in depth: the showcase is only read and written by the backend.
ALTER TABLE project_of_the_month ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE project_of_the_month FROM anon, authenticated';
    END IF;
END
$$;
