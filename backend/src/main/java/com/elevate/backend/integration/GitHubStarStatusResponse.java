package com.elevate.backend.integration;

/**
 * Whether the signed-in member has starred a project's GitHub repository.
 * {@code starred} is {@code null} when the status cannot be determined (no
 * OAuth token available, API error, or insufficient permissions). Star status
 * is an external GitHub metric; it is never used for on-platform support metrics.
 */
public record GitHubStarStatusResponse(Boolean starred) {

	public static final GitHubStarStatusResponse STARRED = new GitHubStarStatusResponse(Boolean.TRUE);

	public static final GitHubStarStatusResponse NOT_STARRED = new GitHubStarStatusResponse(Boolean.FALSE);

	public static final GitHubStarStatusResponse UNKNOWN = new GitHubStarStatusResponse(null);

}
