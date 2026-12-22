package com.elevate.backend.project;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

public record ProjectRequest(@NotBlank @Size(max = 120) String title, @NotBlank @Size(max = 2000) String description,
		@NotBlank @Size(max = 512) String githubUrl,
		@NotNull @Size(min = 1, max = 5) List<@NotBlank @Size(max = 50) String> tags) {
}
