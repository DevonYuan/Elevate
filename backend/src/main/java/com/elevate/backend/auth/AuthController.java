package com.elevate.backend.auth;

import com.elevate.backend.user.User;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

	private final CurrentUserProvider currentUser;

	public AuthController(CurrentUserProvider currentUser) {
		this.currentUser = currentUser;
	}

	@GetMapping("/me")
	public UserResponse me(Authentication authentication) {
		User user = currentUser.require(authentication);
		return UserResponse.from(user);
	}

}
