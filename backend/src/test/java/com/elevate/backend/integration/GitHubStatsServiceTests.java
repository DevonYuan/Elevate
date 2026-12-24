package com.elevate.backend.integration;

import com.elevate.backend.InMemoryGitHubClient;
import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.project.ProjectRequest;
import com.elevate.backend.project.ProjectResponse;
import com.elevate.backend.project.ProjectService;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserRepository;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class GitHubStatsServiceTests {

	@Autowired
	private GitHubStatsService statsService;

	@Autowired
	private GitHubRepositoryCacheRepository cache;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	@Autowired
	private UserRepository userRepository;

	@Autowired
	private InMemoryGitHubClient gitHubClient;

	@BeforeEach
	void resetClient() {
		gitHubClient.clear();
	}

	private User newUser(long githubId, String login) {
		return userService.syncGitHubProfile(githubId, login, login, "https://github.com/" + login, null);
	}

	private ProjectResponse newProject(User owner, String title, String githubUrl) {
		return projectService.create(owner,
				new ProjectRequest(title, "Description", githubUrl, List.of("react")));
	}

	private void markStale(String cacheKey) {
		GitHubRepositoryCache row = cache.findById(cacheKey).orElseThrow();
		row.touch(Instant.now().minus(Duration.ofHours(2)));
		cache.save(row);
	}

	@Test
	void fetchesStatsOnceAndServesCachedForProjectViews() {
		gitHubClient.putOk("stats-cache-owner/demo", 42, 7, 11, "\"etag-1\"");
		User owner = newUser(920001L, "stats-cache-owner");

		ProjectResponse created = newProject(owner, "Stats Cache",
				"https://github.com/Stats-Cache-Owner/Demo");

		assertThat(created.githubStats()).isNotNull();
		assertThat(created.githubStats().repository()).isEqualTo("Stats-Cache-Owner/Demo");
		assertThat(created.githubStats().stars()).isEqualTo(42);
		assertThat(created.githubStats().forks()).isEqualTo(7);
		assertThat(created.githubStats().watchers()).isEqualTo(11);
		assertThat(created.githubStats().fetchedAt()).isNotNull();
		assertThat(gitHubClient.calls()).isEqualTo(1);

		ProjectResponse loaded = projectService.findById(created.id());
		assertThat(loaded.githubStats().stars()).isEqualTo(42);
		assertThat(loaded.githubStats().forks()).isEqualTo(7);
		assertThat(loaded.githubStats().watchers()).isEqualTo(11);

		ProjectResponse fromFeed = projectService.search("Stats Cache", List.of(), 0, 20)
			.items()
			.stream()
			.filter(item -> item.id().equals(created.id()))
			.findFirst()
			.orElseThrow();
		assertThat(fromFeed.githubStats().stars()).isEqualTo(42);
		assertThat(projectService.findByOwner(owner.getId()).get(0).githubStats().stars()).isEqualTo(42);
		assertThat(gitHubClient.calls()).isEqualTo(1);

		GitHubRepositoryCache row = cache.findById("stats-cache-owner/demo").orElseThrow();
		assertThat(row.getStars()).isEqualTo(42);
		assertThat(row.getForks()).isEqualTo(7);
		assertThat(row.getWatchers()).isEqualTo(11);
		assertThat(row.getEtag()).isEqualTo("\"etag-1\"");
	}

	@Test
	void refreshesStaleCacheWithConditionalRequests() {
		gitHubClient.putSequence("stats-stale-owner/demo", GitHubClient.FetchResult.ok(42, 7, 11, "\"etag-1\""),
				GitHubClient.FetchResult.notModified(), GitHubClient.FetchResult.ok(50, 9, 13, "\"etag-2\""));
		User owner = newUser(920002L, "stats-stale-owner");
		ProjectResponse created = newProject(owner, "Stats Stale",
				"https://github.com/stats-stale-owner/demo");
		assertThat(created.githubStats().stars()).isEqualTo(42);
		assertThat(gitHubClient.calls()).isEqualTo(1);

		markStale("stats-stale-owner/demo");
		ProjectResponse notModified = projectService.findById(created.id());
		assertThat(notModified.githubStats().stars()).isEqualTo(42);
		assertThat(notModified.githubStats().forks()).isEqualTo(7);
		assertThat(notModified.githubStats().watchers()).isEqualTo(11);
		assertThat(gitHubClient.calls()).isEqualTo(2);
		assertThat(gitHubClient.lastEtag("stats-stale-owner/demo")).isEqualTo("\"etag-1\"");

		markStale("stats-stale-owner/demo");
		ProjectResponse refreshed = projectService.refreshGitHubStats(created.id());
		assertThat(refreshed.githubStats().stars()).isEqualTo(50);
		assertThat(refreshed.githubStats().forks()).isEqualTo(9);
		assertThat(refreshed.githubStats().watchers()).isEqualTo(13);
		assertThat(gitHubClient.calls()).isEqualTo(3);
		assertThat(cache.findById("stats-stale-owner/demo").orElseThrow().getEtag()).isEqualTo("\"etag-2\"");
	}

	@Test
	void forceRefreshBypassesFreshCache() {
		gitHubClient.putSequence("stats-force-owner/demo", GitHubClient.FetchResult.ok(10, 2, 4, "e1"),
				GitHubClient.FetchResult.ok(11, 3, 5, "e2"));
		User owner = newUser(920003L, "stats-force-owner");
		ProjectResponse created = newProject(owner, "Stats Force",
				"https://github.com/stats-force-owner/demo");
		assertThat(created.githubStats().stars()).isEqualTo(10);

		ProjectResponse refreshed = projectService.refreshGitHubStats(created.id());
		assertThat(refreshed.githubStats().stars()).isEqualTo(11);
		assertThat(refreshed.githubStats().forks()).isEqualTo(3);
		assertThat(refreshed.githubStats().watchers()).isEqualTo(5);
		assertThat(gitHubClient.calls()).isEqualTo(2);
	}

	@Test
	void handlesMissingRepositoryAndGitHubFailures() {
		// A 404 (missing or private repository) is cached as unavailable until the TTL expires.
		gitHubClient.put("stats-missing-owner/demo", GitHubClient.FetchResult.notFound());
		User missingOwner = newUser(920004L, "stats-missing-owner");
		ProjectResponse missing = newProject(missingOwner, "Stats Missing",
				"https://github.com/stats-missing-owner/demo");
		assertThat(missing.githubStats()).isNull();
		assertThat(gitHubClient.calls()).isEqualTo(1);
		assertThat(cache.findById("stats-missing-owner/demo").orElseThrow().getStars()).isNull();
		assertThat(projectService.findById(missing.id()).githubStats()).isNull();
		assertThat(gitHubClient.calls()).isEqualTo(1);

		// A network/rate-limit error without a cache row returns no stats and caches nothing.
		gitHubClient.put("stats-error-owner/demo", GitHubClient.FetchResult.error());
		User errorOwner = newUser(920005L, "stats-error-owner");
		ProjectResponse errored = newProject(errorOwner, "Stats Error",
				"https://github.com/stats-error-owner/demo");
		assertThat(errored.githubStats()).isNull();
		assertThat(cache.findById("stats-error-owner/demo")).isEmpty();

		// An error with stale cached values keeps serving the stale stats.
		gitHubClient.putSequence("stats-fallback-owner/demo", GitHubClient.FetchResult.ok(5, 1, 2, "e"),
				GitHubClient.FetchResult.error());
		User fallbackOwner = newUser(920006L, "stats-fallback-owner");
		ProjectResponse fallback = newProject(fallbackOwner, "Stats Fallback",
				"https://github.com/stats-fallback-owner/demo");
		assertThat(fallback.githubStats().stars()).isEqualTo(5);
		markStale("stats-fallback-owner/demo");
		ProjectResponse afterError = projectService.findById(fallback.id());
		assertThat(afterError.githubStats()).isNotNull();
		assertThat(afterError.githubStats().stars()).isEqualTo(5);
		assertThat(afterError.githubStats().forks()).isEqualTo(1);
		assertThat(afterError.githubStats().watchers()).isEqualTo(2);
	}

	@Test
	void sharesCacheAcrossProjectsPointingToSameRepository() {
		gitHubClient.putOk("stats-shared-owner/shared-repo", 9, 4, 3, "\"e\"");
		User owner = newUser(920007L, "stats-shared-owner");
		User managed = userRepository.findById(owner.getId()).orElseThrow();
		managed.setPremium(true);
		userRepository.save(managed);

		ProjectResponse first = newProject(managed, "Stats Shared One",
				"https://github.com/stats-shared-owner/shared-repo");
		ProjectResponse second = newProject(managed, "Stats Shared Two",
				"https://github.com/STATS-SHARED-OWNER/Shared-Repo");

		assertThat(first.githubStats().stars()).isEqualTo(9);
		assertThat(first.githubStats().watchers()).isEqualTo(3);
		assertThat(second.githubStats().stars()).isEqualTo(9);
		assertThat(second.githubStats().watchers()).isEqualTo(3);
		assertThat(second.githubStats().repository()).isEqualTo("STATS-SHARED-OWNER/Shared-Repo");
		assertThat(gitHubClient.calls()).isEqualTo(1);
	}

	@Test
	void refreshesLegacyCacheRowsMissingWatchersWithoutEtag() {
		gitHubClient.putOk("stats-legacy-owner/demo", 20, 4, 8, "\"new-etag\"");
		cache.save(new GitHubRepositoryCache("stats-legacy-owner/demo", 20, 4, null, "\"old-etag\"",
				Instant.now()));

		GitHubRepositoryStats stats = statsService.statsForUrl("https://github.com/stats-legacy-owner/demo", false);

		assertThat(stats).isNotNull();
		assertThat(stats.stars()).isEqualTo(20);
		assertThat(stats.watchers()).isEqualTo(8);
		assertThat(gitHubClient.calls()).isEqualTo(1);
		assertThat(gitHubClient.lastEtag("stats-legacy-owner/demo")).isNull();
		GitHubRepositoryCache row = cache.findById("stats-legacy-owner/demo").orElseThrow();
		assertThat(row.getWatchers()).isEqualTo(8);
		assertThat(row.getEtag()).isEqualTo("\"new-etag\"");
	}

	@Test
	void ignoresNonRepositoryUrls() {
		assertThat(statsService.statsForUrl("https://example.com/foo/bar", true)).isNull();
		assertThat(statsService.statsForUrl(null, false)).isNull();
		assertThat(gitHubClient.calls()).isZero();
	}

}
