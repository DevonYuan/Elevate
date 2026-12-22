package com.elevate.backend.project;

import com.elevate.backend.user.User;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;

public record ProjectResponse(UUID id, String title, String description, String githubUrl,
		List<TagResponse> tags, List<ProjectImageResponse> images, Owner owner, Instant createdAt,
		Instant updatedAt) {

	public record Owner(UUID id, String githubLogin, String displayName, String avatarUrl, String profileUrl) {

		public static Owner from(User user) {
			return new Owner(user.getId(), user.getGithubLogin(), user.getDisplayName(), user.getAvatarUrl(),
					user.getProfileUrl());
		}

	}

	public static ProjectResponse from(Project project, Function<String, String> imageUrlResolver) {
		List<TagResponse> tagResponses = project.getTags()
			.stream()
			.sorted(Comparator.comparing(Tag::getLabel, String.CASE_INSENSITIVE_ORDER))
			.map(TagResponse::from)
			.toList();
		List<ProjectImageResponse> imageResponses = project.getImages()
			.stream()
			.sorted(Comparator.comparing(ProjectImage::getCreatedAt).thenComparing(ProjectImage::getId))
			.map(image -> ProjectImageResponse.from(image, imageUrlResolver.apply(image.getStoragePath())))
			.toList();
		return new ProjectResponse(project.getId(), project.getTitle(), project.getDescription(),
				project.getGithubUrl(), tagResponses, imageResponses, Owner.from(project.getOwner()),
				project.getCreatedAt(), project.getUpdatedAt());
	}

}
