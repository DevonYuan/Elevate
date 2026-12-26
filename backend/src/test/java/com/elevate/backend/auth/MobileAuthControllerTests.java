package com.elevate.backend.auth;

import com.elevate.backend.InMemoryGitHubClient;
import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.project.ProjectRequest;
import com.elevate.backend.project.ProjectResponse;
import com.elevate.backend.project.ProjectService;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.BadCredentialsException;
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
import org.springframework.test.web.servlet.MvcResult;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class MobileAuthControllerTests {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private UserService userService;

	@Autowired
	private MobileAuthService mobileAuthService;

	@Autowired
	private MobileOAuth2SuccessHandler mobileOAuth2SuccessHandler;

	@Autowired
	private MobileOAuth2FailureHandler mobileOAuth2FailureHandler;

	@Autowired
	private OAuth2AuthorizedClientRepository authorizedClients;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private InMemoryGitHubClient gitHubClient;

	@Value("${app.frontend-url}")
	private String frontendUrl;

	private String startMobileLogin() throws Exception {
		MvcResult result = mockMvc.perform(post("/api/auth/mobile/start"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.loginId").isString())
			.andExpect(jsonPath("$.loginUrl", org.hamcrest.Matchers.containsString("/api/auth/mobile/authorize?loginId=")))
			.andExpect(jsonPath("$.expiresInSeconds").value(300))
			.andReturn();
		String body = result.getResponse().getContentAsString();
		String loginId = extractJsonString(body, "loginId");
		assertThat(body).contains("/api/auth/mobile/authorize?loginId=" + loginId);
		return loginId;
	}

	private String createMobileToken(User user, String githubAccessToken) {
		String loginId = mobileAuthService.startLogin();
		mobileAuthService.completeLogin(loginId, user.getGithubId(), githubAccessToken);
		MobileAuthService.PollResult result = mobileAuthService.poll(loginId);
		assertThat(result.status()).isEqualTo(MobileAuthService.STATUS_COMPLETED);
		assertThat(result.token()).isNotBlank();
		return result.token();
	}

	private static String extractJsonString(String json, String field) {
		Matcher matcher = Pattern.compile("\"" + Pattern.quote(field) + "\":\"([^\"]*)\"").matcher(json);
		if (!matcher.find()) {
			throw new AssertionError("No string field '" + field + "' in JSON: " + json);
		}
		return matcher.group(1);
	}

	private OAuth2AuthenticationToken oauthLogin(User user) {
		Map<String, Object> attributes = Map.of("id", user.getGithubId(), "login", user.getGithubLogin());
		OAuth2User principal = new DefaultOAuth2User(List.of(new SimpleGrantedAuthority("ROLE_USER")), attributes,
				"id");
		return new OAuth2AuthenticationToken(principal, List.of(new SimpleGrantedAuthority("ROLE_USER")), "github");
	}

	private void saveAuthorizedClient(OAuth2AuthenticationToken authentication, String accessToken,
			MockHttpServletRequest request, MockHttpServletResponse response) {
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
		OAuth2AccessToken token = new OAuth2AccessToken(OAuth2AccessToken.TokenType.BEARER, accessToken, Instant.now(),
				Instant.now().plusSeconds(3600));
		OAuth2AuthorizedClient client = new OAuth2AuthorizedClient(registration, authentication.getName(), token);
		authorizedClients.saveAuthorizedClient(client, authentication, request, response);
	}

	@Test
	void mobileLoginStartAuthorizePollAndBearerSessionLifecycle() throws Exception {
		User user = userService.syncGitHubProfile(9400001L, "mobile-session-user", "Mobile Session User",
				"https://github.com/mobile-session-user", null);

		String loginId = startMobileLogin();

		// Poll before the browser flow completes.
		mockMvc
			.perform(post("/api/auth/mobile/poll").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("pending"));

		// The browser-facing authorize endpoint stores the attempt in the browser session
		// and continues to Spring Security's OAuth2 start endpoint.
		MvcResult authorize = mockMvc.perform(get("/api/auth/mobile/authorize").param("loginId", loginId))
			.andExpect(status().isFound())
			.andExpect(header().string("Location", org.hamcrest.Matchers.containsString("/oauth2/authorization/github")))
			.andReturn();
		MockHttpSession browserSession = (MockHttpSession) authorize.getRequest().getSession(false);
		assertThat(browserSession).isNotNull();
		assertThat(browserSession.getAttribute(MobileAuthService.MOBILE_LOGIN_ID_SESSION_ATTRIBUTE)).isEqualTo(loginId);

		// Simulate the OAuth callback completing the pending login attempt.
		mobileAuthService.completeLogin(loginId, user.getGithubId(), "mobile-gh-session-token");

		MvcResult completed = mockMvc
			.perform(post("/api/auth/mobile/poll").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("completed"))
			.andExpect(jsonPath("$.user.githubLogin").value("mobile-session-user"))
			.andExpect(jsonPath("$.token").isString())
			.andReturn();
		String token = extractJsonString(completed.getResponse().getContentAsString(), "token");

		// A completed attempt is single-use.
		mockMvc
			.perform(post("/api/auth/mobile/poll").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("expired"));

		// Bearer token authenticates API calls.
		mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.githubLogin").value("mobile-session-user"));
		mockMvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
		mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer invalid-token"))
			.andExpect(status().isUnauthorized());

		// Logout revokes the bearer session.
		mockMvc.perform(post("/api/auth/logout").header("Authorization", "Bearer " + token))
			.andExpect(status().isNoContent());
		assertThat(mobileAuthService.authenticate(token)).isEmpty();
		mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
			.andExpect(status().isUnauthorized());
	}

	@Test
	void mobilePollAndAuthorizeRejectUnknownExpiredAndFailedAttempts() throws Exception {
		mockMvc
			.perform(post("/api/auth/mobile/poll").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"does-not-exist\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("expired"));

		mockMvc.perform(get("/api/auth/mobile/authorize").param("loginId", "does-not-exist"))
			.andExpect(status().isBadRequest());

		mockMvc
			.perform(post("/api/auth/mobile/poll").contentType(MediaType.APPLICATION_JSON).content("{}"))
			.andExpect(status().isBadRequest());

		String failedLoginId = startMobileLogin();
		mobileAuthService.failLogin(failedLoginId, "GitHub sign-in failed.");
		mockMvc
			.perform(post("/api/auth/mobile/poll").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + failedLoginId + "\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("failed"))
			.andExpect(jsonPath("$.message").value("GitHub sign-in failed."));
	}

	@Test
	void bearerTokenUsesStoredGitHubTokenForSupportActionsAndAnalytics() throws Exception {
		gitHubClient.clear();
		User owner = userService.syncGitHubProfile(9400002L, "mobile-support-owner", "Mobile Support Owner",
				"https://github.com/mobile-support-owner", null);
		User member = userService.syncGitHubProfile(9400003L, "mobile-support-member", "Mobile Support Member",
				"https://github.com/mobile-support-member", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Mobile Support Project", "Description",
						"https://github.com/mobile-support-owner/mobile-support", List.of("react")));
		String token = createMobileToken(member, "mobile-gh-support-token");
		String repoKey = "mobile-support-owner/mobile-support";

		mockMvc
			.perform(get("/api/projects/{id}/github/support-status", project.id()).header("Authorization",
					"Bearer " + token))
			.andExpect(status().isOk());
		assertThat(gitHubClient.lastStarStatusAccessToken(repoKey)).isEqualTo("mobile-gh-support-token");
		assertThat(gitHubClient.lastWatchStatusAccessToken(repoKey)).isEqualTo("mobile-gh-support-token");

		mockMvc.perform(put("/api/projects/{id}/github/star", project.id()).header("Authorization", "Bearer " + token))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(true));
		assertThat(gitHubClient.lastStarMutationAccessToken(repoKey)).isEqualTo("mobile-gh-support-token");
		assertThat(gitHubClient.starMutations()).containsExactly("star:" + repoKey);

		mockMvc
			.perform(delete("/api/projects/{id}/github/star", project.id()).header("Authorization", "Bearer " + token))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.starred").value(false));

		mockMvc.perform(put("/api/projects/{id}/github/watch", project.id()).header("Authorization", "Bearer " + token))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.watching").value(true));
		assertThat(gitHubClient.lastWatchMutationAccessToken(repoKey)).isEqualTo("mobile-gh-support-token");
		assertThat(gitHubClient.watchMutations()).containsExactly("watch:" + repoKey);

		mockMvc
			.perform(delete("/api/projects/{id}/github/watch", project.id()).header("Authorization", "Bearer " + token))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.watching").value(false));

		mockMvc.perform(get("/api/me/analytics").header("Authorization", "Bearer " + token))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.userId").value(member.getId().toString()));
		mockMvc.perform(get("/api/me/analytics").header("Authorization", "Bearer invalid-token"))
			.andExpect(status().isUnauthorized());
	}

	@Test
	void oauthSuccessHandlerCompletesMobileAttemptAndPreservesWebRedirect() throws Exception {
		User user = userService.syncGitHubProfile(9400004L, "mobile-handler-user", "Mobile Handler User",
				"https://github.com/mobile-handler-user", null);
		String loginId = startMobileLogin();

		MockHttpServletRequest request = new MockHttpServletRequest();
		MockHttpSession session = new MockHttpSession();
		session.setAttribute(MobileAuthService.MOBILE_LOGIN_ID_SESSION_ATTRIBUTE, loginId);
		request.setSession(session);
		MockHttpServletResponse response = new MockHttpServletResponse();
		OAuth2AuthenticationToken authentication = oauthLogin(user);
		saveAuthorizedClient(authentication, "handler-gh-token", request, response);

		mobileOAuth2SuccessHandler.onAuthenticationSuccess(request, response, authentication);

		assertThat(response.getRedirectedUrl()).contains("/api/auth/mobile/done");
		assertThat(session.getAttribute(MobileAuthService.MOBILE_LOGIN_ID_SESSION_ATTRIBUTE)).isNull();
		MobileAuthService.PollResult polled = mobileAuthService.poll(loginId);
		assertThat(polled.status()).isEqualTo(MobileAuthService.STATUS_COMPLETED);
		assertThat(polled.user().githubLogin()).isEqualTo("mobile-handler-user");
		assertThat(mobileAuthService.githubAccessToken(polled.token())).contains("handler-gh-token");

		// Non-mobile browser sign-in keeps redirecting to the web frontend.
		MockHttpServletRequest webRequest = new MockHttpServletRequest();
		MockHttpServletResponse webResponse = new MockHttpServletResponse();
		mobileOAuth2SuccessHandler.onAuthenticationSuccess(webRequest, webResponse, authentication);
		assertThat(webResponse.getRedirectedUrl()).isEqualTo(frontendUrl);
	}

	@Test
	void oauthFailureHandlerMarksMobileAttemptFailedAndPreservesWebFailureRedirect() throws Exception {
		String loginId = startMobileLogin();
		MockHttpServletRequest request = new MockHttpServletRequest();
		MockHttpSession session = new MockHttpSession();
		session.setAttribute(MobileAuthService.MOBILE_LOGIN_ID_SESSION_ATTRIBUTE, loginId);
		request.setSession(session);
		MockHttpServletResponse response = new MockHttpServletResponse();

		mobileOAuth2FailureHandler.onAuthenticationFailure(request, response, new BadCredentialsException("denied"));

		assertThat(response.getRedirectedUrl()).contains("/api/auth/mobile/done").contains("status=failed");
		mockMvc
			.perform(post("/api/auth/mobile/poll").contentType(MediaType.APPLICATION_JSON)
				.content("{\"loginId\":\"" + loginId + "\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("failed"));

		MockHttpServletRequest webRequest = new MockHttpServletRequest();
		MockHttpServletResponse webResponse = new MockHttpServletResponse();
		mobileOAuth2FailureHandler.onAuthenticationFailure(webRequest, webResponse,
				new BadCredentialsException("denied"));
		assertThat(webResponse.getRedirectedUrl()).isEqualTo(frontendUrl + "?login=failed");
	}

}
