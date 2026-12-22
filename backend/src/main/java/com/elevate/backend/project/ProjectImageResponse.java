package com.elevate.backend.project;

import java.util.UUID;

public record ProjectImageResponse(UUID id, String url, String contentType, long fileSize) {

	public static ProjectImageResponse from(ProjectImage image, String url) {
		return new ProjectImageResponse(image.getId(), url, image.getContentType(), image.getFileSize());
	}

}
