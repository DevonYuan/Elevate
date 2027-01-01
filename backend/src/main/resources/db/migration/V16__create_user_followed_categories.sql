-- Categories (predefined tags) each member follows. The Explore sidebar lists
-- "All projects" plus these followed categories, which members add by searching
-- the tag library.
CREATE TABLE user_followed_categories (
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    tag_name VARCHAR(50) NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, tag_name)
);

CREATE INDEX idx_user_followed_categories_user_position
    ON user_followed_categories (user_id, position);

-- Defense in depth: followed categories are only read and written by the backend.
ALTER TABLE user_followed_categories ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE user_followed_categories FROM anon, authenticated';
    END IF;
END
$$;
