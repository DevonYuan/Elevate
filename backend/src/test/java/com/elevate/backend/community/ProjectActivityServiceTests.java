package com.elevate.backend.community;

import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.project.ProjectRequest;
import com.elevate.backend.project.ProjectResponse;
import com.elevate.backend.project.ProjectService;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ProjectActivityServiceTests {

	@Autowired
	private ProjectActivityService activityService;

	@Autowired
	private ProjectActivityRepository activityRepository;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	private User newUser(long githubId, String login) {
		return userService.syncGitHubProfile(githubId, login, login,
				"https://github.com/" + login, null);
	}

	private ProjectResponse newProject(User owner, String slug) {
		return projectService.create(owner, new ProjectRequest("Activity " + slug, "Description",
				"https://github.com/" + owner.getGithubLogin() + "/" + slug, List.of("react")));
	}

	@Test
	void deduplicatesVisitsAndClicksPerViewer() {
		User owner = newUser(910001L, "activity-dedupe-owner");
		User visitor = newUser(910002L, "activity-dedupe-visitor");
		User secondVisitor = newUser(910003L, "activity-dedupe-visitor-two");
		ProjectResponse project = newProject(owner, "dedupe");

		assertThat(activityService.record(visitor, project.id(), ActivityType.VISIT, "1.1.1.1", "UA"))
			.isEqualTo(new ProjectActivitySummary(1, 0));
		// Signed-in viewers are deduplicated by account, regardless of IP or user agent.
		assertThat(activityService.record(visitor, project.id(), ActivityType.VISIT, "2.2.2.2", "Other UA"))
			.isEqualTo(new ProjectActivitySummary(1, 0));

		assertThat(activityService.record(visitor, project.id(), ActivityType.GITHUB_CLICK, "1.1.1.1", "UA"))
			.isEqualTo(new ProjectActivitySummary(1, 1));
		assertThat(activityService.record(visitor, project.id(), ActivityType.GITHUB_CLICK, "1.1.1.1", "UA"))
			.isEqualTo(new ProjectActivitySummary(1, 1));

		assertThat(activityService.record(secondVisitor, project.id(), ActivityType.VISIT, "3.3.3.3", "UA"))
			.isEqualTo(new ProjectActivitySummary(2, 1));

		assertThat(projectService.findById(project.id()).activity()).isEqualTo(new ProjectActivitySummary(2, 1));
		assertThat(projectService.findByOwner(owner.getId()))
			.extracting(ProjectResponse::activity)
			.containsExactly(new ProjectActivitySummary(2, 1));
		ProjectResponse fromFeed = projectService.search("Activity dedupe", List.of(), 0, 20)
			.items()
			.stream()
			.filter(item -> item.id().equals(project.id()))
			.findFirst()
			.orElseThrow();
		assertThat(fromFeed.activity()).isEqualTo(new ProjectActivitySummary(2, 1));
	}

	@Test
	void ignoresOwnerSelfActivity() {
		User owner = newUser(910004L, "activity-self-owner");
		ProjectResponse project = newProject(owner, "self");

		assertThat(activityService.record(owner, project.id(), ActivityType.VISIT, "1.1.1.1", "UA"))
			.isEqualTo(ProjectActivitySummary.EMPTY);
		assertThat(activityService.record(owner, project.id(), ActivityType.GITHUB_CLICK, "1.1.1.1", "UA"))
			.isEqualTo(ProjectActivitySummary.EMPTY);

		assertThat(projectService.findById(project.id()).activity()).isEqualTo(ProjectActivitySummary.EMPTY);
		assertThat(activityService.supportStatsFor(owner.getId())).isEqualTo(SupportStats.EMPTY);
	}

	@Test
	void deduplicatesAnonymousVisitorsByFingerprint() {
		User owner = newUser(910005L, "activity-anon-owner");
		ProjectResponse project = newProject(owner, "anon");

		assertThat(activityService.record(null, project.id(), ActivityType.VISIT, "203.0.113.10", "Browser A"))
			.isEqualTo(new ProjectActivitySummary(1, 0));
		// Same IP + user agent on the same UTC day counts once.
		assertThat(activityService.record(null, project.id(), ActivityType.VISIT, "203.0.113.10", "Browser A"))
			.isEqualTo(new ProjectActivitySummary(1, 0));
		// A different IP or a different user agent is a distinct anonymous visitor.
		assertThat(activityService.record(null, project.id(), ActivityType.VISIT, "203.0.113.11", "Browser A"))
			.isEqualTo(new ProjectActivitySummary(2, 0));
		assertThat(activityService.record(null, project.id(), ActivityType.VISIT, "203.0.113.10", "Browser B"))
			.isEqualTo(new ProjectActivitySummary(3, 0));
		assertThat(activityService.record(null, project.id(), ActivityType.GITHUB_CLICK, "203.0.113.10", "Browser A"))
			.isEqualTo(new ProjectActivitySummary(3, 1));

		// Anonymous activity counts toward project metrics but not member support totals.
		assertThat(activityService.supportStatsFor(owner.getId())).isEqualTo(SupportStats.EMPTY);
	}

	@Test
	void computesSupportGivenAndReceived() {
		User owner = newUser(910006L, "activity-support-owner");
		User visitor = newUser(910007L, "activity-support-visitor");
		ProjectResponse project = newProject(owner, "support");

		activityService.record(owner, project.id(), ActivityType.VISIT, "10.0.0.1", "UA");
		activityService.record(null, project.id(), ActivityType.VISIT, "10.0.0.2", "UA");
		activityService.record(visitor, project.id(), ActivityType.VISIT, "10.0.0.3", "UA");
		activityService.record(visitor, project.id(), ActivityType.GITHUB_CLICK, "10.0.0.3", "UA");

		assertThat(activityService.supportStatsFor(visitor.getId())).isEqualTo(new SupportStats(2, 0));
		assertThat(activityService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 2));
		assertThat(projectService.findById(project.id()).activity()).isEqualTo(new ProjectActivitySummary(2, 1));
	}

	@Test
	void rejectsUnknownProject() {
		assertThatThrownBy(
				() -> activityService.record(null, UUID.randomUUID(), ActivityType.VISIT, "1.1.1.1", "UA"))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.NOT_FOUND);
	}

	@Test
	void dedupeKeyIncludesUtcDayTypeAndViewer() {
		UUID projectId = UUID.randomUUID();
		Instant morning = Instant.parse("2026-12-22T08:00:00Z");
		Instant lateSameDay = Instant.parse("2026-12-22T23:59:59Z");
		Instant nextDay = Instant.parse("2026-12-23T00:00:00Z");

		assertThat(ProjectActivityService.dedupeKey(projectId, ActivityType.VISIT, "u:1", morning))
			.isEqualTo(ProjectActivityService.dedupeKey(projectId, ActivityType.VISIT, "u:1", lateSameDay))
			.isNotEqualTo(ProjectActivityService.dedupeKey(projectId, ActivityType.VISIT, "u:1", nextDay))
			.isNotEqualTo(ProjectActivityService.dedupeKey(projectId, ActivityType.GITHUB_CLICK, "u:1", morning))
			.isNotEqualTo(ProjectActivityService.dedupeKey(projectId, ActivityType.VISIT, "u:2", morning));
	}

	@Test
	void visitorHashIsStableAndSalted() {
		String first = activityService.visitorHash("203.0.113.10", "Browser A");
		String again = activityService.visitorHash("203.0.113.10", "Browser A");
		String otherIp = activityService.visitorHash("203.0.113.11", "Browser A");
		String otherAgent = activityService.visitorHash("203.0.113.10", "Browser B");

		assertThat(first).isEqualTo(again).hasSize(32);
		assertThat(first).isNotEqualTo(otherIp).isNotEqualTo(otherAgent);
		assertThat(first).doesNotContain("203.0.113.10");
	}

	@Test
	void deletingProjectRemovesItsActivity() {
		User owner = newUser(910008L, "activity-cascade-owner");
		User visitor = newUser(910009L, "activity-cascade-visitor");
		ProjectResponse project = newProject(owner, "cascade");
		long before = activityRepository.count();

		activityService.record(visitor, project.id(), ActivityType.VISIT, "1.1.1.1", "UA");
		activityService.record(visitor, project.id(), ActivityType.GITHUB_CLICK, "1.1.1.1", "UA");
		assertThat(activityRepository.count()).isEqualTo(before + 2);

		projectService.delete(owner, project.id());
		assertThat(activityRepository.count()).isEqualTo(before);
	}

}
