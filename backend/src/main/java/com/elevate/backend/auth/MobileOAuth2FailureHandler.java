package com.elevate.backend.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.io.IOException;

/**
 * Marks pending mobile sign-in attempts as failed and otherwise redirects to the
 * existing web login failure URL.
 */
@Component
public class MobileOAuth2FailureHandler implements AuthenticationFailureHandler {

	private static final Logger log = LoggerFactory.getLogger(MobileOAuth2FailureHandler.class);

	private final MobileAuthService mobileAuth;

	private final String frontendUrl;

	public MobileOAuth2FailureHandler(MobileAuthService mobileAuth,
			@Value("${app.frontend-url}") String frontendUrl) {
		this.mobileAuth = mobileAuth;
		this.frontendUrl = frontendUrl;
	}

	@Override
	public void onAuthenticationFailure(HttpServletRequest request, HttpServletResponse response,
			AuthenticationException exception) throws IOException {
		HttpSession session = request.getSession(false);
		String loginId = session == null ? null
				: (String) session.getAttribute(MobileAuthService.MOBILE_LOGIN_ID_SESSION_ATTRIBUTE);
		if (loginId != null) {
			session.removeAttribute(MobileAuthService.MOBILE_LOGIN_ID_SESSION_ATTRIBUTE);
			log.warn("Mobile GitHub sign-in failed: {}", exception.getMessage());
			mobileAuth.failLogin(loginId, "GitHub sign-in failed.");
			response.sendRedirect(ServletUriComponentsBuilder.fromContextPath(request)
				.path("/api/auth/mobile/done")
				.queryParam("status", "failed")
				.build()
				.toUriString());
			return;
		}
		response.sendRedirect(frontendUrl + "?login=failed");
	}

}
