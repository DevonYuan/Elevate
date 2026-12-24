package com.elevate.backend.community;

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
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class MemberAnalyticsServiceTests {

	@Autowired
	private MemberAnalyticsService analyticsService;

	@Autowired
	private ProjectActivityService activityService;

	@Autowired
	private ProjectSupportService supportService;

	@Autowired
	private ProjectActivityRepository activityRepository;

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

	private ProjectResponse newProject(User owner, String title, String slug) {
		return projectService.create(owner, new ProjectRequest(title, "Description",
				"https://github.com/" + owner.getGithubLogin() + "/" + slug, List.of("react")));
	}

	private void insertEvent(UUID projectId, ActivityType type, Instant occurredAt, String keySuffix) {
		activityRepository.insertIfAbsent(UUID.randomUUID(), projectId, null, type.name(),
				"test|" + projectId + "|" + type + "|" + keySuffix, occurredAt);
	}

	@Test
	void aggregatesTotalsDailySeriesAndProjectBreakdown() {
		User owner = newUser(930001L, "analytics-owner");
		User managed = userRepository.findById(owner.getId()).orElseThrow();
		managed.setPremium(true);
		userRepository.save(managed);

		gitHubClient.putOk("analytics-owner/project-one", 12, 3, 5, "\"e\"");
		ProjectResponse first = newProject(managed, "Analytics One", "project-one");
		ProjectResponse second = newProject(managed, "Analytics Two", "project-two");

		User visitor = newUser(930002L, "analytics-visitor");
		supportService.recordActive(visitor, first.id(), SupportType.STAR);
		supportService.recordActive(visitor, first.id(), SupportType.WATCH);
		// Anonymous activity inserts for controlled timestamps.
		LocalDate today = LocalDate.now(ZoneOffset.UTC);
		activityService.record(visitor, first.id(), ActivityType.VISIT, "198.51.100.1", "UA");
		activityService.record(visitor, first.id(), ActivityType.GITHUB_CLICK, "198.51.100.1", "UA");
		activityService.record(null, first.id(), ActivityType.VISIT, "198.51.100.2", "UA");
		insertEvent(first.id(), ActivityType.VISIT, Instant.now(), "today-visit");
		insertEvent(first.id(), ActivityType.GITHUB_CLICK, Instant.now().minus(Duration.ofDays(20)), "old-click");
		insertEvent(second.id(), ActivityType.VISIT, Instant.now().minus(Duration.ofDays(1)), "yesterday-a");
		insertEvent(second.id(), ActivityType.VISIT, Instant.now().minus(Duration.ofDays(1)), "yesterday-b");

		// Another member's project and activity must not leak into the owner's analytics.
		User otherOwner = newUser(930003L, "analytics-other-owner");
		ProjectResponse otherProject = newProject(otherOwner, "Other Project", "other");
		activityService.record(visitor, otherProject.id(), ActivityType.VISIT, "198.51.100.3", "UA");

		MemberAnalyticsResponse analytics = analyticsService.analyticsFor(managed, 14);

		assertThat(analytics.userId()).isEqualTo(owner.getId());
		assertThat(analytics.days()).isEqualTo(14);
		assertThat(analytics.daily()).hasSize(14);
		assertThat(analytics.daily().get(0).date()).isEqualTo(today.minusDays(13).toString());
		assertThat(analytics.daily().get(13).date()).isEqualTo(today.toString());

		MemberAnalyticsResponse.DailyActivity todayActivity = analytics.daily().get(13);
		assertThat(todayActivity.visits()).isEqualTo(3);
		assertThat(todayActivity.githubClicks()).isEqualTo(1);
		MemberAnalyticsResponse.DailyActivity yesterdayActivity = analytics.daily().get(12);
		assertThat(yesterdayActivity.visits()).isEqualTo(2);
		assertThat(yesterdayActivity.githubClicks()).isZero();

		assertThat(analytics.totalVisits()).isEqualTo(5);
		assertThat(analytics.totalGithubClicks()).isEqualTo(2);
		assertThat(analytics.totalStars()).isEqualTo(12);
		assertThat(analytics.totalForks()).isEqualTo(3);
		assertThat(analytics.totalWatchers()).isEqualTo(5);
		assertThat(analytics.supportGiven()).isZero();
		assertThat(analytics.supportReceived()).isEqualTo(2);

		assertThat(analytics.projects()).hasSize(2);
		MemberAnalyticsResponse.ProjectAnalytics firstAnalytics = analytics.projects()
			.stream()
			.filter(project -> project.id().equals(first.id()))
			.findFirst()
			.orElseThrow();
		assertThat(firstAnalytics.title()).isEqualTo("Analytics One");
		assertThat(firstAnalytics.visits()).isEqualTo(3);
		assertThat(firstAnalytics.githubClicks()).isEqualTo(2);
		assertThat(firstAnalytics.stars()).isEqualTo(12);
		assertThat(firstAnalytics.forks()).isEqualTo(3);
		assertThat(firstAnalytics.watchers()).isEqualTo(5);

		MemberAnalyticsResponse.ProjectAnalytics secondAnalytics = analytics.projects()
			.stream()
			.filter(project -> project.id().equals(second.id()))
			.findFirst()
			.orElseThrow();
		assertThat(secondAnalytics.visits()).isEqualTo(2);
		assertThat(secondAnalytics.githubClicks()).isZero();
		assertThat(secondAnalytics.stars()).isNull();
		assertThat(secondAnalytics.forks()).isNull();
		assertThat(secondAnalytics.watchers()).isNull();
	}

	@Test
	void windowedSeriesIncludesOlderActivityWhenRangeExpands() {
		User owner = newUser(930004L, "analytics-window-owner");
		gitHubClient.put("analytics-window-owner/app", com.elevate.backend.integration.GitHubClient.FetchResult.notFound());
		ProjectResponse project = newProject(owner, "Windowed Project", "app");
		insertEvent(project.id(), ActivityType.GITHUB_CLICK, Instant.now().minus(Duration.ofDays(20)), "old-click");

		MemberAnalyticsResponse narrow = analyticsService.analyticsFor(owner, 14);
		assertThat(narrow.totalGithubClicks()).isEqualTo(1);
		assertThat(narrow.daily())
			.allSatisfy(day -> assertThat(day.githubClicks()).isEqualTo(day.date().equals(Instant.now().minus(Duration.ofDays(20)).atZone(ZoneOffset.UTC).toLocalDate().toString()) ? 1 : 0));

		MemberAnalyticsResponse wide = analyticsService.analyticsFor(owner, 30);
		assertThat(wide.days()).isEqualTo(30);
		assertThat(wide.daily()).hasSize(30);
		String expectedDate = Instant.now().minus(Duration.ofDays(20)).atZone(ZoneOffset.UTC).toLocalDate().toString();
		MemberAnalyticsResponse.DailyActivity oldDay = wide.daily()
			.stream()
			.filter(day -> day.date().equals(expectedDate))
			.findFirst()
			.orElseThrow();
		assertThat(oldDay.githubClicks()).isEqualTo(1);
	}

	@Test
	void clampsRequestedDayRange() {
		User owner = newUser(930005L, "analytics-clamp-owner");
		gitHubClient.put("analytics-clamp-owner/app", com.elevate.backend.integration.GitHubClient.FetchResult.notFound());
		newProject(owner, "Clamp Project", "app");

		MemberAnalyticsResponse tooSmall = analyticsService.analyticsFor(owner, 0);
		assertThat(tooSmall.days()).isEqualTo(1);
		assertThat(tooSmall.daily()).hasSize(1);

		MemberAnalyticsResponse tooLarge = analyticsService.analyticsFor(owner, 5000);
		assertThat(tooLarge.days()).isEqualTo(90);
		assertThat(tooLarge.daily()).hasSize(90);
	}

}
