package com.elevate.backend.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.authentication.logout.LogoutHandler;

/**
 * Revokes a mobile bearer session token when the member signs out through
 * {@code POST /api/auth/logout}.
 */
public class MobileSessionLogoutHandler implements LogoutHandler {

	private final MobileAuthService mobileAuth;

	public MobileSessionLogoutHandler(MobileAuthService mobileAuth) {
		this.mobileAuth = mobileAuth;
	}

	@Override
	public void logout(HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
		String token = MobileBearerTokenAuthenticationFilter.bearerToken(request);
		if (token != null) {
			mobileAuth.revoke(token);
		}
	}

}
