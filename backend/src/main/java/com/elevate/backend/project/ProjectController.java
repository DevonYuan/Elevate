package com.elevate.backend.project;

import com.elevate.backend.auth.CurrentUserProvider;
import com.elevate.backend.auth.GitHubAccessTokenProvider;
import com.elevate.backend.config.RateLimiter;
import com.elevate.backend.integration.GitHubStarService;
import com.elevate.backend.integration.GitHubStarStatusResponse;
import com.elevate.backend.user.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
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
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {

	private final ProjectService projects;

	private final CurrentUserProvider currentUser;

	private final RateLimiter rateLimiter;

	private final GitHubStarService githubStars;

	private final GitHubAccessTokenProvider accessTokens;

	private final int refreshRequestsPerHour;

	private final int starStatusRequestsPerMinute;

	public ProjectController(ProjectService projects, CurrentUserProvider currentUser, RateLimiter rateLimiter,
			GitHubStarService githubStars, GitHubAccessTokenProvider accessTokens,
			@Value("${app.rate-limit.github-refresh-per-hour:30}") int refreshRequestsPerHour,
			@Value("${app.rate-limit.github-star-status-per-minute:30}") int starStatusRequestsPerMinute) {
		this.projects = projects;
		this.currentUser = currentUser;
		this.rateLimiter = rateLimiter;
		this.githubStars = githubStars;
		this.accessTokens = accessTokens;
		this.refreshRequestsPerHour = refreshRequestsPerHour;
		this.starStatusRequestsPerMinute = starStatusRequestsPerMinute;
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
	public ProjectResponse refreshGitHubStats(@PathVariable UUID id, Authentication authentication) {
		if (!rateLimiter.tryAcquire("github-refresh:" + authentication.getName(), refreshRequestsPerHour,
				Duration.ofHours(1))) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
					"Too many GitHub stats refresh requests. Please try again later.");
		}
		return projects.refreshGitHubStats(id);
	}

	/**
	 * Whether the signed-in member has starred this project's GitHub repository.
	 * Uses the member's OAuth access token; purely informational and not part of
	 * support metrics.
	 */
	@GetMapping("/{id}/github/star-status")
	public GitHubStarStatusResponse starStatus(@PathVariable UUID id, Authentication authentication,
			HttpServletRequest httpRequest) {
		User user = currentUser.require(authentication);
		if (!rateLimiter.tryAcquire("star-status:" + user.getId(), starStatusRequestsPerMinute,
				Duration.ofMinutes(1))) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
					"Too many star status requests. Please try again later.");
		}
		String githubUrl = projects.githubUrlFor(id);
		return githubStars.starStatus(githubUrl, accessTokens.accessToken(authentication, httpRequest));
	}

}
