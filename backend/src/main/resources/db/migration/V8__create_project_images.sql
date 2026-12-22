CREATE TABLE project_images (
    id UUID PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    storage_path VARCHAR(512) NOT NULL UNIQUE,
    content_type VARCHAR(100) NOT NULL,
    file_size BIGINT NOT NULL CHECK (file_size > 0),
    created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_project_images_project_id ON project_images (project_id);

-- Defense in depth: no PostgREST access; images are served publicly from Storage
-- and managed by the backend using the server-side storage key.
ALTER TABLE project_images ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE project_images FROM anon, authenticated';
    END IF;
END
$$;
