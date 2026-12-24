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
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ProjectStarActionsControllerTests {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	@Autowired
	private InMemoryGitHubClient gitHubClient;

	@Autowired
	private OAuth2AuthorizedClientRepository authorizedClients;

	@Autowired
	private ProjectSupportService supportService;

	@BeforeEach
	void resetClient() {
		gitHubClient.clear();
	}

	private OAuth2AuthenticationToken oauthLogin(User user) {
		Map<String, Object> attributes = Map.of("id", user.getGithubId(), "login", user.getGithubLogin());
		OAuth2User principal = new DefaultOAuth2User(List.of(new SimpleGrantedAuthority("ROLE_USER")), attributes,
				"id");
		OAuth2AuthenticationToken authentication = new OAuth2AuthenticationToken(principal,
				List.of(new SimpleGrantedAuthority("ROLE_USER")), "github");

		ClientRegistration registration = ClientRegistration.withRegistrationId("github")
			.clientId("test-client-id")
			.clientSecret("test-client-secret")
			.authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
			.redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
			.authorizationUri("https://github.com/login/oauth/authorize")
			.tokenUri("https://github.com/login/oauth/access_token")
			.userInfoUri("https://api.github.com/user")
			.userNameAttributeName("id")
			.build();
		OAuth2AccessToken accessToken = new OAuth2AccessToken(OAuth2AccessToken.TokenType.BEARER, "user-token",
				Instant.now(), Instant.now().plusSeconds(3600));
		OAuth2AuthorizedClient authorizedClient = new OAuth2AuthorizedClient(registration, authentication.getName(),
				accessToken);
		authorizedClients.saveAuthorizedClient(authorizedClient, authentication, new MockHttpServletRequest(),
				new MockHttpServletResponse());
		return authentication;
	}

	@Test
	void requiresAuthentication() throws Exception {
		User owner = userService.syncGitHubProfile(931001L, "star-action-auth-owner", "Star Action Auth Owner",
				"https://github.com/star-action-auth-owner", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Star Action Auth", "Description",
						"https://github.com/star-action-auth-owner/star-action-auth", List.of("react")));

		mockMvc.perform(put("/api/projects/{id}/github/star", project.id()))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(delete("/api/projects/{id}/github/star", project.id()))
			.andExpect(status().isUnauthorized());
	}

	@Test
	void starsAndUnstarsRepositoryForSignedInMember() throws Exception {
		User owner = userService.syncGitHubProfile(931002L, "star-action-owner", "Star Action Owner",
				"https://github.com/star-action-owner", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Star Action Project", "Description",
						"https://github.com/star-action-owner/demo", List.of("react")));
		OAuth2AuthenticationToken auth = oauthLogin(owner);

		mockMvc.perform(put("/api/projects/{id}/github/star", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(true));
		assertThat(gitHubClient.lastStarMutationAccessToken("star-action-owner/demo")).isEqualTo("user-token");
		assertThat(gitHubClient.starMutations()).containsExactly("star:star-action-owner/demo");

		mockMvc.perform(delete("/api/projects/{id}/github/star", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(false));
		assertThat(gitHubClient.starMutations()).containsExactly("star:star-action-owner/demo",
				"unstar:star-action-owner/demo");

		mockMvc.perform(put("/api/projects/{id}/github/star", UUID.randomUUID()).with(authentication(auth)))
			.andExpect(status().isNotFound());
	}

	@Test
	void starAndWatchInAppCreateAndRemoveSupport() throws Exception {
		User owner = userService.syncGitHubProfile(931010L, "support-owner", "Support Owner",
				"https://github.com/support-owner", null);
		User member = userService.syncGitHubProfile(931011L, "support-member", "Support Member",
				"https://github.com/support-member", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Support Project", "Description",
						"https://github.com/support-owner/support-project", List.of("react")));
		OAuth2AuthenticationToken auth = oauthLogin(member);

		mockMvc.perform(put("/api/projects/{id}/github/star", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(true));
		assertThat(supportService.hasSupport(member, project.id(), SupportType.STAR)).isTrue();
		assertThat(supportService.supportStatsFor(member.getId())).isEqualTo(new SupportStats(1, 0));
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 1));

		mockMvc.perform(put("/api/projects/{id}/github/watch", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.watching").value(true));
		assertThat(supportService.hasSupport(member, project.id(), SupportType.WATCH)).isTrue();
		assertThat(supportService.supportStatsFor(member.getId())).isEqualTo(new SupportStats(2, 0));
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 2));

		// Repeating an already active support action is idempotent.
		mockMvc.perform(put("/api/projects/{id}/github/star", project.id()).with(authentication(auth)))
			.andExpect(status().isOk());
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 2));

		mockMvc.perform(delete("/api/projects/{id}/github/star", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(false));
		assertThat(supportService.hasSupport(member, project.id(), SupportType.STAR)).isFalse();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 1));

		mockMvc.perform(delete("/api/projects/{id}/github/watch", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.watching").value(false));
		assertThat(supportService.hasSupport(member, project.id(), SupportType.WATCH)).isFalse();
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 0));

		// Owners cannot give support to their own projects.
		OAuth2AuthenticationToken ownerAuth = oauthLogin(owner);
		mockMvc.perform(put("/api/projects/{id}/github/star", project.id()).with(authentication(ownerAuth)))
			.andExpect(status().isOk());
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 0));
	}

	@Test
	void supportStatusReportsAndReconcilesExistingSupport() throws Exception {
		User owner = userService.syncGitHubProfile(931012L, "support-status-owner", "Support Status Owner",
				"https://github.com/support-status-owner", null);
		User member = userService.syncGitHubProfile(931013L, "support-status-member", "Support Status Member",
				"https://github.com/support-status-member", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Support Status Project", "Description",
						"https://github.com/support-status-owner/demo", List.of("react")));
		OAuth2AuthenticationToken auth = oauthLogin(member);

		gitHubClient.putStarStatus("support-status-owner/demo", GitHubClient.StarStatus.STARRED);
		gitHubClient.putWatchStatus("support-status-owner/demo", GitHubClient.WatchStatus.WATCHING);

		// External stars/watches alone must not create Elevate support.
		mockMvc.perform(get("/api/projects/{id}/github/support-status", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(true))
			.andExpect(jsonPath("$.watching").value(true));
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 0));
		assertThat(supportService.supportStatsFor(member.getId())).isEqualTo(new SupportStats(0, 0));
		assertThat(gitHubClient.lastWatchStatusAccessToken("support-status-owner/demo")).isEqualTo("user-token");

		// Support given through the app counts until GitHub reports it is gone.
		supportService.recordActive(member, project.id(), SupportType.STAR);
		supportService.recordActive(member, project.id(), SupportType.WATCH);
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 2));

		gitHubClient.putStarStatus("support-status-owner/demo", GitHubClient.StarStatus.NOT_STARRED);
		gitHubClient.putWatchStatus("support-status-owner/demo", GitHubClient.WatchStatus.NOT_WATCHING);
		mockMvc.perform(get("/api/projects/{id}/github/support-status", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(false))
			.andExpect(jsonPath("$.watching").value(false));
		assertThat(supportService.supportStatsFor(owner.getId())).isEqualTo(new SupportStats(0, 0));
		assertThat(supportService.supportStatsFor(member.getId())).isEqualTo(new SupportStats(0, 0));
	}

	@Test
	void mapsGitHubStarFailuresToHttpStatuses() throws Exception {
		User viewer = userService.syncGitHubProfile(931003L, "star-action-failures", "Star Action Failures",
				"https://github.com/star-action-failures", null);
		OAuth2AuthenticationToken auth = oauthLogin(viewer);

		mockMvc.perform(put("/api/projects/{id}/github/star",
				project(931004L, "star-action-denied", "denied", GitHubClient.StarMutationStatus.FORBIDDEN))
			.with(authentication(auth)))
			.andExpect(status().isForbidden());

		mockMvc.perform(put("/api/projects/{id}/github/star",
				project(931005L, "star-action-missing", "missing", GitHubClient.StarMutationStatus.NOT_FOUND))
			.with(authentication(auth)))
			.andExpect(status().isNotFound());

		mockMvc.perform(put("/api/projects/{id}/github/star",
				project(931006L, "star-action-expired", "expired", GitHubClient.StarMutationStatus.UNAUTHORIZED))
			.with(authentication(auth)))
			.andExpect(status().isUnauthorized());

		mockMvc.perform(put("/api/projects/{id}/github/star",
				project(931007L, "star-action-broken", "broken", GitHubClient.StarMutationStatus.ERROR))
			.with(authentication(auth)))
			.andExpect(status().isBadGateway());
	}

	private UUID project(long githubId, String ownerLogin, String repo, GitHubClient.StarMutationStatus result) {
		User owner = userService.syncGitHubProfile(githubId, ownerLogin, ownerLogin,
				"https://github.com/" + ownerLogin, null);
		String fullName = ownerLogin + "/" + repo;
		gitHubClient.putStarMutationResult(fullName, result);
		return projectService
			.create(owner, new ProjectRequest("Failure " + repo, "Description", "https://github.com/" + fullName,
					List.of("react")))
			.id();
	}

}
