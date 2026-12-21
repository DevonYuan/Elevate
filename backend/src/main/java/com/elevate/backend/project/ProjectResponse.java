package com.elevate.backend.project;

import com.elevate.backend.user.User;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

public record ProjectResponse(UUID id, String title, String description, String githubUrl, String instagramUrl,
		List<String> tags, Owner owner, Instant createdAt, Instant updatedAt) {

	public record Owner(UUID id, String githubLogin, String displayName, String avatarUrl, String profileUrl) {

		public static Owner from(User user) {
			return new Owner(user.getId(), user.getGithubLogin(), user.getDisplayName(), user.getAvatarUrl(),
					user.getProfileUrl());
		}

	}

	public static ProjectResponse from(Project project) {
		List<String> tagNames = project.getTags()
			.stream()
			.map(Tag::getName)
			.sorted(Comparator.naturalOrder())
			.toList();
		return new ProjectResponse(project.getId(), project.getTitle(), project.getDescription(),
				project.getGithubUrl(), project.getInstagramUrl(), tagNames, Owner.from(project.getOwner()),
				project.getCreatedAt(), project.getUpdatedAt());
	}

}
