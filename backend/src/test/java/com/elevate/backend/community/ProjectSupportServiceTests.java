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

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ProjectSupportServiceTests {

	@Autowired
	private ProjectSupportService supportService;

	@Autowired
	private ProjectSupportRepository supports;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	private User newUser(long githubId, String login) {
		return userService.syncGitHubProfile(githubId, login, login, "https://github.com/" + login, null);
	}

	private ProjectResponse newProject(User owner, String slug) {
		return projectService.create(owner, new ProjectRequest("Support " + slug, "Description",
				"https://github.com/" + owner.getGithubLogin() + "/" + slug, List.of("react")));
	}

	@Test
	void recordsAndDeactivatesSupportGivenInApp() {
		User owner = newUser(940001L, "support-unit-owner");
		User member = newUser(940002L, "support-unit-member");
		ProjectResponse project = newProject(owner, "unit");

		assertThat(supportService.supportStatsFor(member.getId())).isEqualTo(SupportStats.EMPTY);

		supportService.recordActive(member, project.id(), SupportType.STAR);
		assertThat(supportService.hasSupport(member, project.id(), SupportType.STAR)).isTrue();
		assertThat(supportService.supportStatsFor(member.getId())).isEqualTo(new SupportStats(1, 0));
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 1));

		// Repeating the same support action is idempotent.
		supportService.recordActive(member, project.id(), SupportType.STAR);
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 1));

		supportService.recordActive(member, project.id(), SupportType.WATCH);
		assertThat(supportService.supportStatsFor(member.getId())).isEqualTo(new SupportStats(2, 0));
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 2));

		supportService.deactivate(member, project.id(), SupportType.STAR);
		assertThat(supportService.hasSupport(member, project.id(), SupportType.STAR)).isFalse();
		assertThat(supportService.hasSupport(member, project.id(), SupportType.WATCH)).isTrue();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 1));

		supportService.deactivate(member, project.id(), SupportType.WATCH);
		assertThat(supportService.supportStatsFor(member.getId())).isEqualTo(SupportStats.EMPTY);
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(SupportStats.EMPTY);

		// Deactivating missing support is harmless.
		supportService.deactivate(member, project.id(), SupportType.STAR);
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(SupportStats.EMPTY);
	}

	@Test
	void ignoresSelfSupportAndExpiredRejectedProject() {
		User owner = newUser(940003L, "support-self-owner");
		ProjectResponse project = newProject(owner, "self");

		supportService.recordActive(owner, project.id(), SupportType.STAR);
		assertThat(supportService.hasSupport(owner, project.id(), SupportType.STAR)).isFalse();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(SupportStats.EMPTY);

		assertThatThrownBy(() -> supportService.recordActive(owner, UUID.randomUUID(), SupportType.STAR))
			.isInstanceOfSatisfying(ResponseStatusException.class,
					ex -> assertThat(ex.getStatusCode().value()).isEqualTo(HttpStatus.NOT_FOUND.value()));
	}

	@Test
	void webhookUpdatesOnlyExistingAppSupport() {
		User owner = newUser(940004L, "support-webhook-owner");
		User member = newUser(940005L, "support-webhook-member");
		ProjectResponse project = newProject(owner, "webhook");
		String repository = owner.getGithubLogin() + "/webhook";

		// No app-created support -> webhook does nothing.
		assertThat(supportService.applyGitHubWebhook(repository, member.getGithubId(), SupportType.STAR, true))
			.isZero();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(SupportStats.EMPTY);

		supportService.recordActive(member, project.id(), SupportType.STAR);
		supportService.recordActive(member, project.id(), SupportType.WATCH);

		// Repository names from webhooks are normalized (case-insensitive).
		assertThat(supportService.applyGitHubWebhook(repository.toUpperCase(), member.getGithubId(),
				SupportType.STAR, false)).isEqualTo(1);
		assertThat(supportService.hasSupport(member, project.id(), SupportType.STAR)).isFalse();
		assertThat(supportService.hasSupport(member, project.id(), SupportType.WATCH)).isTrue();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 1));

		// A later star event reactivates the app-created support row.
		assertThat(supportService.applyGitHubWebhook(repository, member.getGithubId(), SupportType.STAR, true))
			.isEqualTo(1);
		assertThat(supportService.hasSupport(member, project.id(), SupportType.STAR)).isTrue();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 2));

		// Unknown GitHub users and unknown repositories are ignored.
		assertThat(supportService.applyGitHubWebhook(repository, 999999L, SupportType.STAR, false)).isZero();
		assertThat(supportService.applyGitHubWebhook("someone/else", member.getGithubId(), SupportType.STAR, false))
			.isZero();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 2));
	}

	@Test
	void reconcileOnlyUpdatesExistingSupport() {
		User owner = newUser(940006L, "support-reconcile-owner");
		User member = newUser(940007L, "support-reconcile-member");
		ProjectResponse project = newProject(owner, "reconcile");

		// GitHub status alone never creates support.
		supportService.reconcile(member, project.id(), SupportType.STAR, true);
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(SupportStats.EMPTY);

		supportService.recordActive(member, project.id(), SupportType.STAR);
		supportService.reconcile(member, project.id(), SupportType.STAR, false);
		assertThat(supportService.hasSupport(member, project.id(), SupportType.STAR)).isFalse();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(SupportStats.EMPTY);

		supportService.reconcile(member, project.id(), SupportType.STAR, true);
		assertThat(supportService.hasSupport(member, project.id(), SupportType.STAR)).isTrue();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 1));
	}

	@Test
	void deletingProjectRemovesItsSupport() {
		User owner = newUser(940008L, "support-cascade-owner");
		User member = newUser(940009L, "support-cascade-member");
		ProjectResponse project = newProject(owner, "cascade");
		long before = supports.count();

		supportService.recordActive(member, project.id(), SupportType.STAR);
		assertThat(supports.count()).isEqualTo(before + 1);

		projectService.delete(owner, project.id());
		assertThat(supports.count()).isEqualTo(before);
	}

}
