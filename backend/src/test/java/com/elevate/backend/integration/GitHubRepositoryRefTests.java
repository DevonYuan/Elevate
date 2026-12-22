package com.elevate.backend.integration;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class GitHubRepositoryRefTests {

	@Test
	void parsesGitHubRepositoryUrls() {
		GitHubRepositoryRef ref = GitHubRepositoryRef.parse("https://github.com/Octo-Org/Demo-Repo").orElseThrow();

		assertThat(ref.owner()).isEqualTo("Octo-Org");
		assertThat(ref.repo()).isEqualTo("Demo-Repo");
		assertThat(ref.fullName()).isEqualTo("Octo-Org/Demo-Repo");
		assertThat(ref.cacheKey()).isEqualTo("octo-org/demo-repo");
	}

	@Test
	void handlesTrailingSlashesDotGitAndSubPaths() {
		assertThat(GitHubRepositoryRef.parse("https://github.com/octo/demo/").orElseThrow().fullName())
			.isEqualTo("octo/demo");
		assertThat(GitHubRepositoryRef.parse("https://github.com/octo/demo.git").orElseThrow().fullName())
			.isEqualTo("octo/demo");
		assertThat(GitHubRepositoryRef.parse("https://github.com/octo/demo/tree/main").orElseThrow().fullName())
			.isEqualTo("octo/demo");
		assertThat(GitHubRepositoryRef.parse("https://www.github.com/octo/demo").orElseThrow().fullName())
			.isEqualTo("octo/demo");
	}

	@Test
	void rejectsNonRepositoryUrls() {
		assertThat(GitHubRepositoryRef.parse(null)).isEmpty();
		assertThat(GitHubRepositoryRef.parse("")).isEmpty();
		assertThat(GitHubRepositoryRef.parse("https://example.com/octo/demo")).isEmpty();
		assertThat(GitHubRepositoryRef.parse("https://github.com/octo")).isEmpty();
		assertThat(GitHubRepositoryRef.parse("not a url")).isEmpty();
	}

}
