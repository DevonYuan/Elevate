package com.elevate.backend.integration;

import org.springframework.stereotype.Service;

import java.util.Optional;

/**
 * Answers whether the signed-in member has starred a project's GitHub
 * repository, using that member's OAuth access token. This is a read-only
 * informational indicator: it is not used for on-platform support metrics and
 * must not be used to incentivize starring.
 */
@Service
public class GitHubStarService {

	private final GitHubClient client;

	public GitHubStarService(GitHubClient client) {
		this.client = client;
	}

	public GitHubStarStatusResponse starStatus(String githubUrl, String accessToken) {
		if (accessToken == null || accessToken.isBlank()) {
			return GitHubStarStatusResponse.UNKNOWN;
		}
		Optional<GitHubRepositoryRef> reference = GitHubRepositoryRef.parse(githubUrl);
		if (reference.isEmpty()) {
			return GitHubStarStatusResponse.UNKNOWN;
		}
		return switch (client.fetchStarStatus(reference.get(), accessToken.trim())) {
			case STARRED -> GitHubStarStatusResponse.STARRED;
			case NOT_STARRED -> GitHubStarStatusResponse.NOT_STARRED;
			case UNKNOWN -> GitHubStarStatusResponse.UNKNOWN;
		};
	}

}
