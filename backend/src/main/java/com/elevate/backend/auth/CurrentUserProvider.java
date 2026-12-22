package com.elevate.backend.auth;

import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.Optional;

@Component
public class CurrentUserProvider {

	private final UserService users;

	public CurrentUserProvider(UserService users) {
		this.users = users;
	}

	public User require(Authentication authentication) {
		long githubId;
		try {
			githubId = Long.parseLong(authentication.getName());
		}
		catch (NumberFormatException ex) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unsupported authentication principal");
		}
		return users.findByGitHubId(githubId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
	}

	/**
	 * Resolve the signed-in user when present; anonymous requests yield empty.
	 */
	public Optional<User> optional(Authentication authentication) {
		if (authentication == null || !authentication.isAuthenticated()
				|| authentication instanceof AnonymousAuthenticationToken) {
			return Optional.empty();
		}
		return Optional.of(require(authentication));
	}

}
