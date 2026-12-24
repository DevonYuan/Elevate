package com.elevate.backend.integration;

/**
 * Whether the signed-in member is watching a project's GitHub repository.
 * {@code watching} is {@code null} when the status cannot be determined.
 */
public record GitHubWatchStatusResponse(Boolean watching) {

	public static final GitHubWatchStatusResponse WATCHING = new GitHubWatchStatusResponse(Boolean.TRUE);

	public static final GitHubWatchStatusResponse NOT_WATCHING = new GitHubWatchStatusResponse(Boolean.FALSE);

	public static final GitHubWatchStatusResponse UNKNOWN = new GitHubWatchStatusResponse(null);

}
