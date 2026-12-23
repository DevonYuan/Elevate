package com.elevate.backend.integration;

import com.elevate.backend.InMemoryGitHubClient;
import com.elevate.backend.TestcontainersConfiguration;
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
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ProjectStarStatusControllerTests {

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

	@BeforeEach
	void resetClient() {
		gitHubClient.clear();
	}

	private OAuth2AuthenticationToken oauthLogin(User user) {
		Map<String, Object> attributes = Map.of("id", user.getGithubId(), "login", user.getGithubLogin());
		OAuth2User principal = new DefaultOAuth2User(List.of(new SimpleGrantedAuthority("ROLE_USER")), attributes,
				"id");
		OAuth2AuthenticationToken authentication = new OAuth2AuthenticationToken(principal,
				List.of(new SimpleGrantedAuthority("ROLE_USER")), "github-app");

		ClientRegistration registration = ClientRegistration.withRegistrationId("github-app")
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
		User owner = userService.syncGitHubProfile(930001L, "star-status-auth-owner", "Star Auth Owner",
				"https://github.com/star-status-auth-owner", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Star Status Auth", "Description",
						"https://github.com/star-status-auth-owner/star-status-auth", List.of("react")));

		mockMvc.perform(get("/api/projects/{id}/github/star-status", project.id()))
			.andExpect(status().isUnauthorized());
	}

	@Test
	void reportsStarStatusForSignedInMember() throws Exception {
		gitHubClient.putStarStatus("star-status-owner/demo", GitHubClient.StarStatus.STARRED);
		User owner = userService.syncGitHubProfile(930002L, "star-status-owner", "Star Status Owner",
				"https://github.com/star-status-owner", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Star Status Project", "Description",
						"https://github.com/star-status-owner/demo", List.of("react")));
		OAuth2AuthenticationToken auth = oauthLogin(owner);

		mockMvc.perform(get("/api/projects/{id}/github/star-status", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(true));
		assertThat(gitHubClient.lastStarStatusAccessToken("star-status-owner/demo")).isEqualTo("user-token");

		gitHubClient.putStarStatus("star-status-owner/demo", GitHubClient.StarStatus.NOT_STARRED);
		mockMvc.perform(get("/api/projects/{id}/github/star-status", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(false));

		gitHubClient.putStarStatus("star-status-owner/demo", GitHubClient.StarStatus.UNKNOWN);
		mockMvc.perform(get("/api/projects/{id}/github/star-status", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(nullValue()));

		mockMvc.perform(get("/api/projects/{id}/github/star-status", UUID.randomUUID()).with(authentication(auth)))
			.andExpect(status().isNotFound());
	}

}
