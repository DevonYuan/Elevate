package com.elevate.backend.integration;

import com.elevate.backend.InMemoryGitHubClient;
import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.community.ProjectSupportService;
import com.elevate.backend.community.SupportStats;
import com.elevate.backend.community.SupportType;
import com.elevate.backend.project.ProjectRequest;
import com.elevate.backend.project.ProjectResponse;
import com.elevate.backend.project.ProjectService;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = "app.github.webhook-secret=test-webhook-secret")
@AutoConfigureMockMvc
class GitHubWebhookControllerTests {

	private static final String SECRET = "test-webhook-secret";

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private ProjectSupportService supportService;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	@Autowired
	private GitHubRepositoryCacheRepository cache;

	@Autowired
	private InMemoryGitHubClient gitHubClient;

	@BeforeEach
	void resetClient() {
		gitHubClient.clear();
	}

	private User newUser(long githubId, String login) {
		return userService.syncGitHubProfile(githubId, login, login, "https://github.com/" + login, null);
	}

	private ProjectResponse newProject(User owner, String slug) {
		return projectService.create(owner, new ProjectRequest("Webhook " + slug, "Description",
				"https://github.com/" + owner.getGithubLogin() + "/" + slug, List.of("react")));
	}

	private String starPayload(String action, String repository, long senderId) {
		return "{\"action\":\"" + action + "\",\"repository\":{\"full_name\":\"" + repository
				+ "\"},\"sender\":{\"id\":" + senderId + "}}";
	}

	private String watchPayload(String action, String repository, long senderId) {
		return "{\"action\":\"" + action + "\",\"repository\":{\"full_name\":\"" + repository
				+ "\"},\"sender\":{\"id\":" + senderId + "}}";
	}

	private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder signedPost(String event,
			String json) {
		byte[] body = json.getBytes(StandardCharsets.UTF_8);
		String signature = "sha256=" + GitHubWebhookController.hmacSha256Hex(body, SECRET);
		return post("/api/webhooks/github").contentType(MediaType.APPLICATION_JSON)
			.content(body)
			.header("X-GitHub-Event", event)
			.header("X-Hub-Signature-256", signature);
	}

	@Test
	void rejectsMissingOrInvalidSignatureAndAcceptsPing() throws Exception {
		String payload = "{\"zen\":\"hello\"}";
		mockMvc.perform(post("/api/webhooks/github").contentType(MediaType.APPLICATION_JSON)
			.content(payload)
			.header("X-GitHub-Event", "ping"))
			.andExpect(status().isUnauthorized());

		mockMvc.perform(post("/api/webhooks/github").contentType(MediaType.APPLICATION_JSON)
			.content(payload)
			.header("X-GitHub-Event", "ping")
			.header("X-Hub-Signature-256", "sha256=deadbeef"))
			.andExpect(status().isUnauthorized());

		mockMvc.perform(signedPost("ping", payload)).andExpect(status().isOk());
	}

	@Test
	void starWebhookDeactivatesAndReactivatesExistingAppSupport() throws Exception {
		User owner = newUser(941001L, "webhook-star-owner");
		User member = newUser(941002L, "webhook-star-member");
		ProjectResponse project = newProject(owner, "demo");
		String repository = "webhook-star-owner/demo";
		supportService.recordActive(member, project.id(), SupportType.STAR);
		supportService.recordActive(member, project.id(), SupportType.WATCH);

		mockMvc.perform(signedPost("star", starPayload("deleted", repository, member.getGithubId())))
			.andExpect(status().isOk());
		assertThat(supportService.hasSupport(member, project.id(), SupportType.STAR)).isFalse();
		assertThat(supportService.hasSupport(member, project.id(), SupportType.WATCH)).isTrue();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 1));

		mockMvc.perform(signedPost("star", starPayload("created", repository, member.getGithubId())))
			.andExpect(status().isOk());
		assertThat(supportService.hasSupport(member, project.id(), SupportType.STAR)).isTrue();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 2));
	}

	@Test
	void watchWebhookStartsExistingWatchSupport() throws Exception {
		User owner = newUser(941003L, "webhook-watch-owner");
		User member = newUser(941004L, "webhook-watch-member");
		ProjectResponse project = newProject(owner, "demo");
		String repository = "webhook-watch-owner/demo";
		supportService.recordActive(member, project.id(), SupportType.WATCH);
		supportService.deactivate(member, project.id(), SupportType.WATCH);
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(SupportStats.EMPTY);

		mockMvc.perform(signedPost("watch", watchPayload("started", repository, member.getGithubId())))
			.andExpect(status().isOk());
		assertThat(supportService.hasSupport(member, project.id(), SupportType.WATCH)).isTrue();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 1));
	}

	@Test
	void ignoresExternalSupportForMembersWithoutAppSupport() throws Exception {
		User owner = newUser(941005L, "webhook-external-owner");
		User member = newUser(941006L, "webhook-external-member");
		newProject(owner, "demo");

		mockMvc.perform(signedPost("star", starPayload("created", "webhook-external-owner/demo",
				member.getGithubId())))
			.andExpect(status().isOk());
		mockMvc.perform(signedPost("watch", watchPayload("started", "webhook-external-owner/demo",
				member.getGithubId())))
			.andExpect(status().isOk());
		mockMvc.perform(signedPost("star", starPayload("created", "webhook-external-owner/demo", 999999L)))
			.andExpect(status().isOk());
		mockMvc.perform(signedPost("push", "{\"ref\":\"refs/heads/main\"}")).andExpect(status().isOk());

		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(SupportStats.EMPTY);
		assertThat(supportService.supportStatsFor(member.getId())).isEqualTo(SupportStats.EMPTY);
	}

	@Test
	void evictsCachedRepositoryStatsOnStarEvent() throws Exception {
		gitHubClient.putOk("webhook-cache-owner/demo", 3, 1, 2, "\"etag\"");
		User owner = newUser(941007L, "webhook-cache-owner");
		newProject(owner, "demo");
		assertThat(cache.findById("webhook-cache-owner/demo")).isPresent();

		mockMvc.perform(signedPost("star", starPayload("created", "webhook-cache-owner/demo",
				owner.getGithubId())))
			.andExpect(status().isOk());

		assertThat(cache.findById("webhook-cache-owner/demo")).isEmpty();
	}

	@Test
	void rejectsMalformedJsonWithValidSignature() throws Exception {
		mockMvc.perform(signedPost("star", "{not json")).andExpect(status().isBadRequest());
	}

}
