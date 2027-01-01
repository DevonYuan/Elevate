package com.elevate.backend.project;

import com.elevate.backend.InMemoryGitHubClient;
import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.integration.GitHubMonthlyStarsTracker;
import com.elevate.backend.integration.GitHubRepositoryMonthlyStars;
import com.elevate.backend.integration.GitHubRepositoryMonthlyStarsRepository;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ProjectOfTheMonthTests {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private UserService userService;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private InMemoryGitHubClient gitHubClient;

	@Autowired
	private GitHubRepositoryMonthlyStarsRepository monthlyStars;

	@Autowired
	private GitHubMonthlyStarsTracker monthlyTracker;

	@BeforeEach
	void cleanState() {
		monthlyStars.deleteAll();
		gitHubClient.clear();
	}

	private User syncUser(long githubId, String githubLogin) {
		return userService.syncGitHubProfile(githubId, githubLogin, githubLogin,
				"https://github.com/" + githubLogin, null);
	}

	private ProjectResponse createProject(User owner, String title, long stars) {
		String repoName = title.toLowerCase().replace(' ', '-');
		String repo = owner.getGithubLogin() + "/" + repoName;
		gitHubClient.putOk(repo, stars, 0, 0, null);
		return projectService.create(owner,
				new ProjectRequest(title, "Description for " + title, "https://github.com/" + repo,
						List.of("react")));
	}

	private void updateStars(User owner, ProjectResponse project, long stars) {
		String repoName = project.githubUrl().substring("https://github.com/".length());
		gitHubClient.putOk(repoName, stars, 0, 0, null);
		projectService.refreshGitHubStats(project.id());
	}

	private void recordMonthlyGain(String repositoryFullName, String month, int starsReceived,
			int lastObservedStars) {
		monthlyStars.save(new GitHubRepositoryMonthlyStars(repositoryFullName, month, starsReceived,
				lastObservedStars, Instant.now()));
	}

	@Test
	void publicPreviousMonthReturnsTheMonthAndNullWithoutMonthlyGains() throws Exception {
		mockMvc.perform(get("/api/projects/project-of-the-month"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.month").value(ProjectOfTheMonthService.previousMonth()))
			.andExpect(jsonPath("$.project").value(nullValue()))
			.andExpect(jsonPath("$.starsReceived").value(0));

		// Current-month observations never count toward the previous month's feature.
		User owner = syncUser(9510001L, "monthly-baseline-owner");
		ProjectResponse project = createProject(owner, "Monthly Baseline", 10);
		updateStars(owner, project, 14);

		mockMvc.perform(get("/api/projects/project-of-the-month"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.month").value(ProjectOfTheMonthService.previousMonth()))
			.andExpect(jsonPath("$.project").value(nullValue()))
			.andExpect(jsonPath("$.starsReceived").value(0));
	}

	@Test
	void projectWithMostStarsGainedLastMonthIsFeaturedNotTheHighestTotal() throws Exception {
		User ownerA = syncUser(9510011L, "monthly-owner-a");
		User ownerB = syncUser(9510012L, "monthly-owner-b");
		ProjectResponse projectA = createProject(ownerA, "Monthly Total Leader", 100);
		ProjectResponse projectB = createProject(ownerB, "Monthly Gain Leader", 20);
		updateStars(ownerA, projectA, 102);
		updateStars(ownerB, projectB, 25);

		String previousMonth = ProjectOfTheMonthService.previousMonth();
		recordMonthlyGain("monthly-owner-a/monthly-total-leader", previousMonth, 2, 102);
		recordMonthlyGain("monthly-owner-b/monthly-gain-leader", previousMonth, 5, 25);
		// Current month gains are ignored: the feature always uses the previous month.
		recordMonthlyGain("monthly-owner-a/monthly-total-leader",
				ProjectOfTheMonthService.currentMonth(), 50, 102);

		mockMvc.perform(get("/api/projects/project-of-the-month"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.month").value(previousMonth))
			.andExpect(jsonPath("$.project.id").value(projectB.id().toString()))
			.andExpect(jsonPath("$.project.title").value("Monthly Gain Leader"))
			.andExpect(jsonPath("$.project.githubStats.stars").value(25))
			.andExpect(jsonPath("$.starsReceived").value(5));

		GitHubRepositoryMonthlyStars rowA = monthlyStars
			.findByRepositoryFullNameAndMonth("monthly-owner-a/monthly-total-leader", previousMonth)
			.orElseThrow();
		GitHubRepositoryMonthlyStars rowB = monthlyStars
			.findByRepositoryFullNameAndMonth("monthly-owner-b/monthly-gain-leader", previousMonth)
			.orElseThrow();
		assertThat(rowA.getStarsReceived()).isEqualTo(2);
		assertThat(rowB.getStarsReceived()).isEqualTo(5);
	}

	@Test
	void leaderTracksLastMonthStandingsAndIgnoresZeroGains() throws Exception {
		User ownerA = syncUser(9510021L, "monthly-update-owner-a");
		User ownerB = syncUser(9510022L, "monthly-update-owner-b");
		ProjectResponse projectA = createProject(ownerA, "Monthly Update Alpha", 50);
		ProjectResponse projectB = createProject(ownerB, "Monthly Update Beta", 10);
		updateStars(ownerA, projectA, 59);
		updateStars(ownerB, projectB, 16);

		String previousMonth = ProjectOfTheMonthService.previousMonth();
		recordMonthlyGain("monthly-update-owner-a/monthly-update-alpha", previousMonth, 0, 59);
		recordMonthlyGain("monthly-update-owner-b/monthly-update-beta", previousMonth, 6, 16);

		mockMvc.perform(get("/api/projects/project-of-the-month"))
			.andExpect(jsonPath("$.month").value(previousMonth))
			.andExpect(jsonPath("$.project.id").value(projectB.id().toString()))
			.andExpect(jsonPath("$.starsReceived").value(6));

		GitHubRepositoryMonthlyStars rowA = monthlyStars
			.findByRepositoryFullNameAndMonth("monthly-update-owner-a/monthly-update-alpha",
					previousMonth)
			.orElseThrow();
		rowA.update(9, 59, Instant.now());
		monthlyStars.save(rowA);

		mockMvc.perform(get("/api/projects/project-of-the-month"))
			.andExpect(jsonPath("$.project.id").value(projectA.id().toString()))
			.andExpect(jsonPath("$.starsReceived").value(9));
	}

	@Test
	void deletingTheFeaturedProjectFallsBackToTheNextProject() throws Exception {
		User ownerA = syncUser(9510031L, "monthly-delete-owner-a");
		User ownerB = syncUser(9510032L, "monthly-delete-owner-b");
		ProjectResponse projectA = createProject(ownerA, "Monthly Delete Alpha", 10);
		ProjectResponse projectB = createProject(ownerB, "Monthly Delete Beta", 5);
		updateStars(ownerA, projectA, 15);
		updateStars(ownerB, projectB, 7);

		String previousMonth = ProjectOfTheMonthService.previousMonth();
		recordMonthlyGain("monthly-delete-owner-a/monthly-delete-alpha", previousMonth, 5, 15);
		recordMonthlyGain("monthly-delete-owner-b/monthly-delete-beta", previousMonth, 2, 7);

		mockMvc.perform(get("/api/projects/project-of-the-month"))
			.andExpect(jsonPath("$.month").value(previousMonth))
			.andExpect(jsonPath("$.project.id").value(projectA.id().toString()))
			.andExpect(jsonPath("$.starsReceived").value(5));

		projectService.delete(ownerA, projectA.id());
		mockMvc.perform(get("/api/projects/project-of-the-month"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.project.id").value(projectB.id().toString()))
			.andExpect(jsonPath("$.starsReceived").value(2));

		projectService.delete(ownerB, projectB.id());
		mockMvc.perform(get("/api/projects/project-of-the-month"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.month").value(previousMonth))
			.andExpect(jsonPath("$.project").value(nullValue()))
			.andExpect(jsonPath("$.starsReceived").value(0));
	}

	@Test
	void monthlyTrackerAttributesGainsToTheObservationMonthAcrossBoundaries() {
		String repo = "boundary-owner/boundary-repo";
		Instant november = Instant.parse("2026-11-30T23:00:00Z");
		Instant novemberLater = Instant.parse("2026-11-30T23:30:00Z");
		Instant december = Instant.parse("2026-12-02T10:00:00Z");
		Instant decemberLater = Instant.parse("2026-12-02T10:05:00Z");

		monthlyTracker.recordObserved("Boundary-Owner/Boundary-Repo", 10, november);
		monthlyTracker.recordObserved(repo, 14, novemberLater);
		monthlyTracker.recordObserved(repo, 17, december);
		monthlyTracker.recordObserved(repo, 18, decemberLater);

		GitHubRepositoryMonthlyStars novemberRow = monthlyStars
			.findByRepositoryFullNameAndMonth(repo, "2026-11")
			.orElseThrow();
		assertThat(novemberRow.getStarsReceived()).isEqualTo(4);
		assertThat(novemberRow.getLastObservedStars()).isEqualTo(14);

		GitHubRepositoryMonthlyStars decemberRow = monthlyStars
			.findByRepositoryFullNameAndMonth(repo, "2026-12")
			.orElseThrow();
		assertThat(decemberRow.getStarsReceived()).isEqualTo(4); // +3 from Nov's last total, then +1
		assertThat(decemberRow.getLastObservedStars()).isEqualTo(18);
	}

	@Test
	void monthlyTrackerDoesNotCountNewMonthDropsAsNegativeOrCarryOver() {
		String repo = "drop-owner/drop-repo";
		monthlyTracker.recordObserved(repo, 20, Instant.parse("2026-10-31T20:00:00Z"));
		monthlyTracker.recordObserved(repo, 17, Instant.parse("2026-11-02T10:00:00Z"));

		GitHubRepositoryMonthlyStars novemberRow = monthlyStars
			.findByRepositoryFullNameAndMonth(repo, "2026-11")
			.orElseThrow();
		assertThat(novemberRow.getStarsReceived()).isZero();
		assertThat(novemberRow.getLastObservedStars()).isEqualTo(17);

		monthlyTracker.recordObserved(repo, 20, Instant.parse("2026-11-03T10:00:00Z"));
		GitHubRepositoryMonthlyStars updated = monthlyStars
			.findByRepositoryFullNameAndMonth(repo, "2026-11")
			.orElseThrow();
		assertThat(updated.getStarsReceived()).isEqualTo(3);
	}

}
