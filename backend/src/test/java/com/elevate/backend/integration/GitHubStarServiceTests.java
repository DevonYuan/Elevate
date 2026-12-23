package com.elevate.backend.integration;

import com.elevate.backend.InMemoryGitHubClient;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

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

}
