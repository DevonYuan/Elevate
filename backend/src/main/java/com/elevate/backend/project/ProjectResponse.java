package com.elevate.backend.project;

import com.elevate.backend.user.User;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

public record ProjectResponse(UUID id, String title, String description, String githubUrl, String instagramUrl,
		List<TagResponse> tags, Owner owner, Instant createdAt, Instant updatedAt) {

	public record Owner(UUID id, String githubLogin, String displayName, String avatarUrl, String profileUrl) {

		public static Owner from(User user) {
			return new Owner(user.getId(), user.getGithubLogin(), user.getDisplayName(), user.getAvatarUrl(),
					user.getProfileUrl());
		}

	}

	public static ProjectResponse from(Project project) {
		List<TagResponse> tagResponses = project.getTags()
			.stream()
			.sorted(Comparator.comparing(Tag::getLabel, String.CASE_INSENSITIVE_ORDER))
			.map(TagResponse::from)
			.toList();
		return new ProjectResponse(project.getId(), project.getTitle(), project.getDescription(),
				project.getGithubUrl(), project.getInstagramUrl(), tagResponses, Owner.from(project.getOwner()),
				project.getCreatedAt(), project.getUpdatedAt());
	}

}
