-- Add the number of people watching a repository (GitHub subscribers_count).
-- Existing rows have NULL watchers; the stats service treats them as stale and
-- refreshes them without a conditional ETag request so the count is populated.
ALTER TABLE github_repository_cache ADD COLUMN watchers INTEGER;
