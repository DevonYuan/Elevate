package com.elevate.backend.auth;

import com.elevate.backend.user.UserService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

/**
 * Authenticates native mobile API requests carrying
 * {@code Authorization: Bearer <mobile session token>}. The resulting
 * authentication principal name is the member's GitHub id, matching the OAuth2
 * session principal so existing controllers work unchanged.
 */
public class MobileBearerTokenAuthenticationFilter extends OncePerRequestFilter {

	private static final String AUTHORIZATION_HEADER = "Authorization";

	private static final String BEARER_PREFIX = "Bearer ";

	private final MobileAuthService mobileAuth;

	private final UserService users;

	public MobileBearerTokenAuthenticationFilter(MobileAuthService mobileAuth, UserService users) {
		this.mobileAuth = mobileAuth;
		this.users = users;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {
		if (SecurityContextHolder.getContext().getAuthentication() == null) {
			String token = bearerToken(request);
			if (token != null) {
				mobileAuth.authenticate(token).ifPresent(session -> {
					if (users.findByGitHubId(session.githubId()).isEmpty()) {
						return;
					}
					UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(
							Long.toString(session.githubId()), token,
							List.of(new SimpleGrantedAuthority("ROLE_USER")));
					authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
					SecurityContext context = SecurityContextHolder.createEmptyContext();
					context.setAuthentication(authentication);
					SecurityContextHolder.setContext(context);
				});
			}
		}
		filterChain.doFilter(request, response);
	}

	static String bearerToken(HttpServletRequest request) {
		return bearerToken(request.getHeader(AUTHORIZATION_HEADER));
	}

	static String bearerToken(String authorizationHeader) {
		if (authorizationHeader == null) {
			return null;
		}
		String trimmed = authorizationHeader.trim();
		if (trimmed.length() <= BEARER_PREFIX.length()
				|| !trimmed.regionMatches(true, 0, BEARER_PREFIX, 0, BEARER_PREFIX.length())) {
			return null;
		}
		String token = trimmed.substring(BEARER_PREFIX.length()).trim();
		return token.isEmpty() ? null : token;
	}

}
