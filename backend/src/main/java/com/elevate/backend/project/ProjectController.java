package com.elevate.backend.project;

import com.elevate.backend.auth.CurrentUserProvider;
import com.elevate.backend.user.User;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {

	private final ProjectService projects;

	private final CurrentUserProvider currentUser;

	public ProjectController(ProjectService projects, CurrentUserProvider currentUser) {
		this.projects = projects;
		this.currentUser = currentUser;
	}

	@GetMapping
	public ProjectFeedResponse list(@RequestParam(defaultValue = "") String q,
			@RequestParam(required = false) List<String> tags, @RequestParam(defaultValue = "0") int page,
			@RequestParam(defaultValue = "20") int size) {
		return projects.search(q, tags, page, size);
	}

	@GetMapping("/{id}")
	public ProjectResponse get(@PathVariable UUID id) {
		return projects.findById(id);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public ProjectResponse create(@Valid @RequestBody ProjectRequest request, Authentication authentication) {
		User owner = currentUser.require(authentication);
		return projects.create(owner, request);
	}

	@PutMapping("/{id}")
	public ProjectResponse update(@PathVariable UUID id, @Valid @RequestBody ProjectRequest request,
			Authentication authentication) {
		User owner = currentUser.require(authentication);
		return projects.update(owner, id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@PathVariable UUID id, Authentication authentication) {
		User owner = currentUser.require(authentication);
		projects.delete(owner, id);
	}

	@PostMapping(path = "/{id}/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@ResponseStatus(HttpStatus.CREATED)
	public ProjectImageResponse uploadImage(@PathVariable UUID id, @RequestParam("image") MultipartFile image,
			Authentication authentication) {
		User owner = currentUser.require(authentication);
		return projects.addImage(owner, id, image);
	}

	@DeleteMapping("/{id}/images/{imageId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteImage(@PathVariable UUID id, @PathVariable UUID imageId, Authentication authentication) {
		User owner = currentUser.require(authentication);
		projects.removeImage(owner, id, imageId);
	}

	@PostMapping("/{id}/github/refresh")
	public ProjectResponse refreshGitHubStats(@PathVariable UUID id) {
		return projects.refreshGitHubStats(id);
	}

}
