-- Support given/received tracking was removed. Stars and watches are applied
-- directly on GitHub; the app reports GitHub's own repository star/watcher
-- counts instead of maintaining a separate support ledger.
DROP TABLE IF EXISTS project_support;
