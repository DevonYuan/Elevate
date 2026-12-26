package com.elevate.backend.auth;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationSuccessHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.io.IOException;

/**
 * Completes pending mobile sign-in attempts after a GitHub OAuth callback and
 * otherwise redirects browser sessions to the web frontend as before.
 */
@Component
public class MobileOAuth2SuccessHandler extends SimpleUrlAuthenticationSuccessHandler {

	private static final Logger log = LoggerFactory.getLogger(MobileOAuth2SuccessHandler.class);

	private static final String DEFAULT_REGISTRATION_ID = "github";

	private final MobileAuthService mobileAuth;

	private final OAuth2AuthorizedClientRepository authorizedClients;

	public MobileOAuth2SuccessHandler(MobileAuthService mobileAuth,
			OAuth2AuthorizedClientRepository authorizedClients,
			@Value("${app.frontend-url}") String frontendUrl) {
		this.mobileAuth = mobileAuth;
		this.authorizedClients = authorizedClients;
		setDefaultTargetUrl(frontendUrl);
		setAlwaysUseDefaultTargetUrl(true);
	}

	@Override
	public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
			Authentication authentication) throws IOException, ServletException {
		HttpSession session = request.getSession(false);
		String loginId = session == null ? null
				: (String) session.getAttribute(MobileAuthService.MOBILE_LOGIN_ID_SESSION_ATTRIBUTE);
		if (loginId != null) {
			session.removeAttribute(MobileAuthService.MOBILE_LOGIN_ID_SESSION_ATTRIBUTE);
			Long githubId = githubId(authentication);
			if (githubId == null) {
				log.warn("Mobile GitHub sign-in did not include a numeric user id");
				mobileAuth.failLogin(loginId, "GitHub did not return a valid account id.");
			}
			else {
				mobileAuth.completeLogin(loginId, githubId, githubAccessToken(authentication, request));
			}
			response.sendRedirect(ServletUriComponentsBuilder.fromContextPath(request)
				.path("/api/auth/mobile/done")
				.build()
				.toUriString());
			return;
		}
		super.onAuthenticationSuccess(request, response, authentication);
	}

	private static Long githubId(Authentication authentication) {
		if (authentication == null) {
			return null;
		}
		try {
			return Long.parseLong(authentication.getName());
		}
		catch (NumberFormatException ex) {
			if (authentication instanceof OAuth2AuthenticationToken oauth) {
				Object raw = oauth.getPrincipal().getAttributes().get("id");
				if (raw instanceof Number id) {
					return id.longValue();
				}
			}
			return null;
		}
	}

	private String githubAccessToken(Authentication authentication, HttpServletRequest request) {
		if (!(authentication instanceof OAuth2AuthenticationToken oauth)) {
			return null;
		}
		String registrationId = oauth.getAuthorizedClientRegistrationId();
		if (registrationId == null || registrationId.isBlank()) {
			registrationId = DEFAULT_REGISTRATION_ID;
		}
		OAuth2AuthorizedClient client = authorizedClients.loadAuthorizedClient(registrationId, authentication,
				request);
		if (client == null || client.getAccessToken() == null) {
			return null;
		}
		return client.getAccessToken().getTokenValue();
	}

}
