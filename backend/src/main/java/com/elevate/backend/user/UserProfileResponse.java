package com.elevate.backend.user;

import com.elevate.backend.community.SupportStats;
import com.elevate.backend.project.ProjectResponse;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record UserProfileResponse(UUID id, long githubId, String githubLogin, String displayName, String profileUrl,
				String avatarUrl, boolean premium, Instant createdAt, List<ProjectResponse> projects, long supportGiven,
				long supportReceived) {

		public static UserProfileResponse from(User user, List<ProjectResponse> projects, SupportStats support) {
				SupportStats stats = support == null ? SupportStats.EMPTY : support;
				return new UserProfileResponse(user.getId(), user.getGithubId(), user.getGithubLogin(), user.getDisplayName(),
								user.getProfileUrl(), user.getAvatarUrl(), user.isPremium(), user.getCreatedAt(), projects,
								stats.supportGiven(), stats.supportReceived());
	}

}
