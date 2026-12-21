package com.elevate.backend.user;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

@Service
public class UserService {

	private final UserRepository users;

	public UserService(UserRepository users) {
		this.users = users;
	}

	@Transactional
	public User syncGitHubProfile(long githubId, String githubLogin, String displayName, String profileUrl,
			String avatarUrl) {
		User user = users.findByGithubId(githubId).orElseGet(() -> new User(githubId));
		user.updateProfile(githubLogin, displayName, profileUrl, avatarUrl);
		return users.save(user);
	}

	@Transactional(readOnly = true)
	public Optional<User> findByGitHubId(long githubId) {
		return users.findByGithubId(githubId);
	}

	@Transactional(readOnly = true)
	public Optional<User> findByGitHubLogin(String githubLogin) {
		return users.findByGithubLoginIgnoreCase(githubLogin);
	}

}
