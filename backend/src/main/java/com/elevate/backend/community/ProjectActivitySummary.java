package com.elevate.backend.community;

/**
 * Deduplicated on-platform activity measured for a project: detail visits and
 * clicks on the GitHub repository link.
 */
public record ProjectActivitySummary(long visits, long githubClicks) {

	public static final ProjectActivitySummary EMPTY = new ProjectActivitySummary(0, 0);

}
