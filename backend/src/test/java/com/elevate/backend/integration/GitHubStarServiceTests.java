package com.elevate.backend.integration;

import com.elevate.backend.InMemoryGitHubClient;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GitHubStarServiceTests {

	private final InMemoryGitHubClient client = new InMemoryGitHubClient();

	private final GitHubStarService service = new GitHubStarService(client);

	@Test
	void mapsStarStatusesAndPassesUserToken() {
		client.putStarStatus("octo/starred", GitHubClient.StarStatus.STARRED);
		client.putStarStatus("octo/not-starred", GitHubClient.StarStatus.NOT_STARRED);

		GitHubStarStatusResponse starred = service.starStatus("https://github.com/octo/starred", "user-token");
		assertThat(starred.starred()).isTrue();
		assertThat(client.lastStarStatusAccessToken("octo/starred")).isEqualTo("user-token");

		GitHubStarStatusResponse notStarred = service.starStatus("https://github.com/octo/not-starred", "user-token");
		assertThat(notStarred.starred()).isFalse();

		// Not configured in the fake -> UNKNOWN -> null.
		assertThat(service.starStatus("https://github.com/octo/unknown-repo", "user-token").starred()).isNull();
		assertThat(client.starStatusCalls()).isEqualTo(3);
	}

	@Test
	void returnsUnknownWithoutMakingRequestsWhenTokenOrUrlIsMissing() {
		client.putStarStatus("octo/starred", GitHubClient.StarStatus.STARRED);

		assertThat(service.starStatus("https://github.com/octo/starred", null).starred()).isNull();
		assertThat(service.starStatus("https://github.com/octo/starred", "  ").starred()).isNull();
		assertThat(service.starStatus("https://example.com/octo/starred", "user-token").starred()).isNull();
		assertThat(service.starStatus(null, "user-token").starred()).isNull();
		assertThat(client.starStatusCalls()).isZero();
	}

	@Test
	void starsAndUnstarsRepositoriesWithUserToken() {
		assertThat(service.star("https://github.com/octo/demo", "user-token").starred()).isTrue();
		assertThat(client.lastStarMutationAccessToken("octo/demo")).isEqualTo("user-token");
		assertThat(client.starMutations()).containsExactly("star:octo/demo");

		assertThat(service.unstar("https://github.com/octo/demo", "user-token").starred()).isFalse();
		assertThat(client.starMutations()).containsExactly("star:octo/demo", "unstar:octo/demo");
	}

	@Test
	void mapsStarMutationFailures() {
		client.putStarMutationResult("octo/forbidden", GitHubClient.StarMutationStatus.FORBIDDEN);
		client.putStarMutationResult("octo/expired", GitHubClient.StarMutationStatus.UNAUTHORIZED);
		client.putStarMutationResult("octo/missing", GitHubClient.StarMutationStatus.NOT_FOUND);
		client.putStarMutationResult("octo/broken", GitHubClient.StarMutationStatus.ERROR);

		assertStarError("https://github.com/octo/forbidden", "user-token", HttpStatus.FORBIDDEN);
		assertStarError("https://github.com/octo/expired", "user-token", HttpStatus.UNAUTHORIZED);
		assertStarError("https://github.com/octo/missing", "user-token", HttpStatus.NOT_FOUND);
		assertStarError("https://github.com/octo/broken", "user-token", HttpStatus.BAD_GATEWAY);
	}

	@Test
	void rejectsStarMutationWithoutTokenOrValidGithubUrl() {
		assertStarError("https://github.com/octo/demo", null, HttpStatus.UNAUTHORIZED);
		assertStarError("https://github.com/octo/demo", "  ", HttpStatus.UNAUTHORIZED);
		assertStarError("https://example.com/octo/demo", "user-token", HttpStatus.BAD_REQUEST);
		assertThat(client.starMutationCalls()).isZero();
	}

	@Test
	void reportsCombinedStarAndWatchStatus() {
		client.putStarStatus("octo/demo", GitHubClient.StarStatus.STARRED);
		client.putWatchStatus("octo/demo", GitHubClient.WatchStatus.WATCHING);

		GitHubSupportStatusResponse both = service.supportStatus("https://github.com/octo/demo", "user-token");
		assertThat(both.starred()).isTrue();
		assertThat(both.watching()).isTrue();
		assertThat(client.lastStarStatusAccessToken("octo/demo")).isEqualTo("user-token");
		assertThat(client.lastWatchStatusAccessToken("octo/demo")).isEqualTo("user-token");

		client.putStarStatus("octo/other", GitHubClient.StarStatus.NOT_STARRED);
		client.putWatchStatus("octo/other", GitHubClient.WatchStatus.NOT_WATCHING);
		GitHubSupportStatusResponse neither = service.supportStatus("https://github.com/octo/other", "user-token");
		assertThat(neither.starred()).isFalse();
		assertThat(neither.watching()).isFalse();

		GitHubSupportStatusResponse unknown = service.supportStatus("https://github.com/octo/unknown", "user-token");
		assertThat(unknown.starred()).isNull();
		assertThat(unknown.watching()).isNull();
	}

	@Test
	void returnsUnknownSupportStatusWithoutRequestsWhenTokenOrUrlIsMissing() {
		int starBefore = client.starStatusCalls();
		int watchBefore = client.watchStatusCalls();
		assertThat(service.supportStatus("https://github.com/octo/demo", null).starred()).isNull();
		assertThat(service.supportStatus("https://github.com/octo/demo", "  ").watching()).isNull();
		assertThat(service.supportStatus("https://example.com/octo/demo", "user-token").starred()).isNull();
		assertThat(client.starStatusCalls()).isEqualTo(starBefore);
		assertThat(client.watchStatusCalls()).isEqualTo(watchBefore);
	}

	@Test
	void watchesAndUnwatchesRepositoriesWithUserToken() {
		assertThat(service.watch("https://github.com/octo/demo", "user-token").watching()).isTrue();
		assertThat(client.lastWatchMutationAccessToken("octo/demo")).isEqualTo("user-token");
		assertThat(client.watchMutations()).containsExactly("watch:octo/demo");

		assertThat(service.unwatch("https://github.com/octo/demo", "user-token").watching()).isFalse();
		assertThat(client.watchMutations()).containsExactly("watch:octo/demo", "unwatch:octo/demo");
	}

	@Test
	void mapsWatchMutationFailures() {
		client.putWatchMutationResult("octo/forbidden", GitHubClient.WatchMutationStatus.FORBIDDEN);
		client.putWatchMutationResult("octo/expired", GitHubClient.WatchMutationStatus.UNAUTHORIZED);
		client.putWatchMutationResult("octo/missing", GitHubClient.WatchMutationStatus.NOT_FOUND);
		client.putWatchMutationResult("octo/broken", GitHubClient.WatchMutationStatus.ERROR);

		assertWatchError("https://github.com/octo/forbidden", "user-token", HttpStatus.FORBIDDEN);
		assertWatchError("https://github.com/octo/expired", "user-token", HttpStatus.UNAUTHORIZED);
		assertWatchError("https://github.com/octo/missing", "user-token", HttpStatus.NOT_FOUND);
		assertWatchError("https://github.com/octo/broken", "user-token", HttpStatus.BAD_GATEWAY);
	}

	@Test
	void rejectsWatchMutationWithoutTokenOrValidGithubUrl() {
		assertWatchError("https://github.com/octo/demo", null, HttpStatus.UNAUTHORIZED);
		assertWatchError("https://github.com/octo/demo", "  ", HttpStatus.UNAUTHORIZED);
		assertWatchError("https://example.com/octo/demo", "user-token", HttpStatus.BAD_REQUEST);
		assertThat(client.watchMutationCalls()).isZero();
	}

	private void assertStarError(String url, String token, HttpStatus expected) {
		assertThatThrownBy(() -> service.star(url, token)).isInstanceOfSatisfying(ResponseStatusException.class,
				ex -> assertThat(ex.getStatusCode().value()).isEqualTo(expected.value()));
	}

	private void assertWatchError(String url, String token, HttpStatus expected) {
		assertThatThrownBy(() -> service.watch(url, token)).isInstanceOfSatisfying(ResponseStatusException.class,
				ex -> assertThat(ex.getStatusCode().value()).isEqualTo(expected.value()));
	}

}
