package com.elevate.backend.integration;

/**
 * Client for fetching public GitHub repository information.
 */
public interface GitHubClient {

	enum FetchStatus {

		OK, NOT_MODIFIED, NOT_FOUND, ERROR

	}

	enum StarStatus {

		STARRED, NOT_STARRED, UNKNOWN

	}

	record FetchResult(FetchStatus status, Long stars, Long forks, String etag) {

		public static FetchResult ok(long stars, long forks, String etag) {
			return new FetchResult(FetchStatus.OK, stars, forks, etag);
		}

		public static FetchResult notModified() {
			return new FetchResult(FetchStatus.NOT_MODIFIED, null, null, null);
		}

		public static FetchResult notFound() {
			return new FetchResult(FetchStatus.NOT_FOUND, null, null, null);
		}

		public static FetchResult error() {
			return new FetchResult(FetchStatus.ERROR, null, null, null);
		}

	}

	/**
	 * Fetch repository statistics, optionally using an ETag for a conditional
	 * request (GitHub responds with NOT_MODIFIED when nothing changed).
	 */
	FetchResult fetchRepository(GitHubRepositoryRef reference, String etag);

	/**
	 * Check whether the authenticated GitHub user (identified by the OAuth access
	 * token) has starred the repository. Returns UNKNOWN when no token is available
	 * or the status cannot be determined.
	 */
	StarStatus fetchStarStatus(GitHubRepositoryRef reference, String accessToken);

}
