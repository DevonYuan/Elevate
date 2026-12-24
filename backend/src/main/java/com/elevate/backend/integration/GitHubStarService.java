package com.elevate.backend.integration;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;

/**
 * Checks and updates a signed-in member's star and watch state on a project's
 * GitHub repository using that member's OAuth access token. Starring and
 * watching are voluntary member actions.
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

	public GitHubSupportStatusResponse supportStatus(String githubUrl, String accessToken) {
		if (accessToken == null || accessToken.isBlank()) {
			return new GitHubSupportStatusResponse(null, null);
		}
		Optional<GitHubRepositoryRef> reference = GitHubRepositoryRef.parse(githubUrl);
		if (reference.isEmpty()) {
			return new GitHubSupportStatusResponse(null, null);
		}
		String token = accessToken.trim();
		Boolean starred = switch (client.fetchStarStatus(reference.get(), token)) {
			case STARRED -> Boolean.TRUE;
			case NOT_STARRED -> Boolean.FALSE;
			case UNKNOWN -> null;
		};
		Boolean watching = switch (client.fetchWatchStatus(reference.get(), token)) {
			case WATCHING -> Boolean.TRUE;
			case NOT_WATCHING -> Boolean.FALSE;
			case UNKNOWN -> null;
		};
		return new GitHubSupportStatusResponse(starred, watching);
	}

	public GitHubStarStatusResponse star(String githubUrl, String accessToken) {
		return updateStar(githubUrl, accessToken, true);
	}

	public GitHubStarStatusResponse unstar(String githubUrl, String accessToken) {
		return updateStar(githubUrl, accessToken, false);
	}

	public GitHubWatchStatusResponse watch(String githubUrl, String accessToken) {
		return updateWatch(githubUrl, accessToken, true);
	}

	public GitHubWatchStatusResponse unwatch(String githubUrl, String accessToken) {
		return updateWatch(githubUrl, accessToken, false);
	}

	private GitHubStarStatusResponse updateStar(String githubUrl, String accessToken, boolean starred) {
		GitHubRepositoryRef reference = requireReference(githubUrl, accessToken);
		return switch (client.updateStar(reference, accessToken.trim(), starred)) {
			case STARRED -> GitHubStarStatusResponse.STARRED;
			case UNSTARRED -> GitHubStarStatusResponse.NOT_STARRED;
			case UNAUTHORIZED -> throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
					"GitHub authorization expired. Please sign in again.");
			case FORBIDDEN -> throw new ResponseStatusException(HttpStatus.FORBIDDEN,
					"GitHub did not allow this star update. Sign out and back in to re-authorize Elevate with the requested GitHub permissions, or try again later.");
			case NOT_FOUND -> throw new ResponseStatusException(HttpStatus.NOT_FOUND,
					"The GitHub repository could not be found or your GitHub authorization does not have access to it.");
			case ERROR -> throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
					"GitHub could not update the star right now. Please try again later.");
		};
	}

	private GitHubWatchStatusResponse updateWatch(String githubUrl, String accessToken, boolean watching) {
		GitHubRepositoryRef reference = requireReference(githubUrl, accessToken);
		return switch (client.updateWatch(reference, accessToken.trim(), watching)) {
			case WATCHING -> GitHubWatchStatusResponse.WATCHING;
			case NOT_WATCHING -> GitHubWatchStatusResponse.NOT_WATCHING;
			case UNAUTHORIZED -> throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
					"GitHub authorization expired. Please sign in again.");
			case FORBIDDEN -> throw new ResponseStatusException(HttpStatus.FORBIDDEN,
					"GitHub did not allow this watch update. Sign out and back in to re-authorize Elevate with the requested GitHub permissions, or try again later.");
			case NOT_FOUND -> throw new ResponseStatusException(HttpStatus.NOT_FOUND,
					"The GitHub repository could not be found or your GitHub authorization does not have access to it.");
			case ERROR -> throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
					"GitHub could not update the watch right now. Please try again later.");
		};
	}

	private GitHubRepositoryRef requireReference(String githubUrl, String accessToken) {
		if (accessToken == null || accessToken.isBlank()) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,
					"GitHub authorization is unavailable. Please sign in again.");
		}
		Optional<GitHubRepositoryRef> reference = GitHubRepositoryRef.parse(githubUrl);
		if (reference.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"This project does not point at a GitHub repository.");
		}
		return reference.get();
	}

}
