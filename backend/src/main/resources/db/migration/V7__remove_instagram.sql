-- Remove Instagram support: projects are now GitHub-only.
-- Instagram-only projects cannot satisfy the new requirement, so drop them first.
DELETE FROM projects WHERE github_url IS NULL;

ALTER TABLE projects DROP CONSTRAINT projects_link_required;

ALTER TABLE projects ALTER COLUMN github_url SET NOT NULL;

ALTER TABLE projects DROP COLUMN instagram_url;

ALTER TABLE projects ADD CONSTRAINT projects_github_url_required CHECK (length(trim(github_url)) > 0);
