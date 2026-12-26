package com.elevate.backend.auth;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.stereotype.Component;

/**
 * Reads the signed-in member's GitHub OAuth access token from Spring Security's
 * authorized client repository. Returns {@code null} when the authentication is
 * not an OAuth2 login session or the token is no longer available.
 */
@Component
public class GitHubAccessTokenProvider {

	private static final String DEFAULT_REGISTRATION_ID = "github";

	private final OAuth2AuthorizedClientRepository authorizedClients;

	private final MobileAuthService mobileAuth;

	public GitHubAccessTokenProvider(OAuth2AuthorizedClientRepository authorizedClients,
			MobileAuthService mobileAuth) {
		this.authorizedClients = authorizedClients;
		this.mobileAuth = mobileAuth;
	}

	public String accessToken(Authentication authentication, HttpServletRequest request) {
		if (authentication instanceof OAuth2AuthenticationToken oauth) {
			String registrationId = oauth.getAuthorizedClientRegistrationId();
			if (registrationId == null || registrationId.isBlank()) {
				registrationId = DEFAULT_REGISTRATION_ID;
			}
			OAuth2AuthorizedClient client = authorizedClients.loadAuthorizedClient(registrationId, authentication,
					request);
			if (client == null) {
				return null;
			}
			OAuth2AccessToken token = client.getAccessToken();
			return token == null ? null : token.getTokenValue();
		}
		if (authentication != null && authentication.isAuthenticated()
				&& authentication.getCredentials() instanceof String bearerToken) {
			return mobileAuth.githubAccessToken(bearerToken).orElse(null);
		}
		return null;
	}

}
