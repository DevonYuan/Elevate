package com.elevate.backend.integration;

/**
 * Client for fetching public GitHub repository information.
 */
public interface GitHubClient {

	enum FetchStatus {

		OK, NOT_MODIFIED, NOT_FOUND, ERROR

	}

	enum RepositoryAvailability {

		AVAILABLE, NOT_FOUND, UNKNOWN

	}

	enum StarStatus {

		STARRED, NOT_STARRED, UNKNOWN

	}

	enum StarMutationStatus {

		STARRED, UNSTARRED, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, ERROR

	}

	enum WatchStatus {

		WATCHING, NOT_WATCHING, UNKNOWN

	}

	enum WatchMutationStatus {

		WATCHING, NOT_WATCHING, UNAUTHORIZED, FORBIDDEN, NOT_FOUND, ERROR

	}

	record FetchResult(FetchStatus status, Long stars, Long forks, Long watchers, String etag) {

		public static FetchResult ok(long stars, long forks, long watchers, String etag) {
			return new FetchResult(FetchStatus.OK, stars, forks, watchers, etag);
		}

		public static FetchResult notModified() {
			return new FetchResult(FetchStatus.NOT_MODIFIED, null, null, null, null);
		}

		public static FetchResult notFound() {
			return new FetchResult(FetchStatus.NOT_FOUND, null, null, null, null);
		}

		public static FetchResult error() {
			return new FetchResult(FetchStatus.ERROR, null, null, null, null);
		}

	}

	/**
	 * Fetch repository statistics, optionally using an ETag for a conditional
	 * request (GitHub responds with NOT_MODIFIED when nothing changed).
	 */
	FetchResult fetchRepository(GitHubRepositoryRef reference, String etag);

	/**
	 * Verify whether a public repository exists and is readable. UNKNOWN is
	 * returned when GitHub cannot be reached or is rate-limited, so callers can
	 * distinguish a definitive 404 from a temporary failure.
	 */
	RepositoryAvailability checkRepository(GitHubRepositoryRef reference);

	/**
	 * Check whether the authenticated GitHub user (identified by the OAuth access
	 * token) has starred the repository. Returns UNKNOWN when no token is available
	 * or the status cannot be determined.
	 */
	StarStatus fetchStarStatus(GitHubRepositoryRef reference, String accessToken);

	/**
	 * Star or unstar the repository on behalf of the authenticated GitHub user
	 * (identified by the OAuth access token). {@code starred == true} sends
	 * {@code PUT /user/starred/{owner}/{repo}}; {@code false} sends
	 * {@code DELETE /user/starred/{owner}/{repo}}.
	 */
	StarMutationStatus updateStar(GitHubRepositoryRef reference, String accessToken, boolean starred);

	/**
	 * Check whether the authenticated GitHub user (identified by the OAuth access
	 * token) is watching the repository using the GraphQL API. Returns UNKNOWN
	 * when no token is available or the status cannot be determined.
	 */
	WatchStatus fetchWatchStatus(GitHubRepositoryRef reference, String accessToken);

	/**
	 * Start or stop watching the repository on behalf of the authenticated GitHub
	 * user via the GraphQL {@code updateSubscription} mutation. GitHub App user
	 * access tokens cannot use the REST repository subscription endpoints.
	 */
	WatchMutationStatus updateWatch(GitHubRepositoryRef reference, String accessToken, boolean watching);

}
