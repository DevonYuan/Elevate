package com.elevate.backend.auth;

import com.elevate.backend.user.User;

import java.time.Instant;
import java.util.UUID;

public record UserResponse(UUID id, long githubId, String githubLogin, String displayName, String profileUrl,
		String avatarUrl, boolean premium, Instant createdAt) {

	public static UserResponse from(User user) {
		return new UserResponse(user.getId(), user.getGithubId(), user.getGithubLogin(), user.getDisplayName(),
				user.getProfileUrl(), user.getAvatarUrl(), user.isPremium(), user.getCreatedAt());
	}

}
