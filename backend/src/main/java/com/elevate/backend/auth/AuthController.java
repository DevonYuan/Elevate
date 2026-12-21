package com.elevate.backend.auth;

import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

	private final UserService users;

	public AuthController(UserService users) {
		this.users = users;
	}

	@GetMapping("/me")
	public UserResponse me(Authentication authentication) {
		long githubId;
		try {
			githubId = Long.parseLong(authentication.getName());
		}
		catch (NumberFormatException ex) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Unsupported authentication principal");
		}

		User user = users.findByGitHubId(githubId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
		return UserResponse.from(user);
	}

}
