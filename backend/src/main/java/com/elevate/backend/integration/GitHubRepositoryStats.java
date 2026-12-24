package com.elevate.backend.integration;

import java.time.Instant;

/**
 * External GitHub repository metrics for a project. These are fetched from the
 * GitHub API and cached; they are separate from on-platform measured activity.
 */
public record GitHubRepositoryStats(String repository, long stars, long forks, long watchers, Instant fetchedAt) {
}
