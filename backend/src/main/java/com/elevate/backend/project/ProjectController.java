package com.elevate.backend.project;

import com.elevate.backend.auth.CurrentUserProvider;
import com.elevate.backend.auth.GitHubAccessTokenProvider;
import com.elevate.backend.community.ProjectSupportService;
import com.elevate.backend.community.SupportType;
import com.elevate.backend.config.RateLimiter;
import com.elevate.backend.integration.GitHubStarService;
import com.elevate.backend.integration.GitHubStarStatusResponse;
import com.elevate.backend.integration.GitHubSupportStatusResponse;
import com.elevate.backend.integration.GitHubWatchStatusResponse;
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

	private final ProjectSupportService support;

	private final int refreshRequestsPerHour;

	private final int starStatusRequestsPerMinute;

	private final int starRequestsPerMinute;

	private final int watchRequestsPerMinute;

	public ProjectController(ProjectService projects, CurrentUserProvider currentUser, RateLimiter rateLimiter,
			GitHubStarService githubStars, GitHubAccessTokenProvider accessTokens, ProjectSupportService support,
			@Value("${app.rate-limit.github-refresh-per-hour:30}") int refreshRequestsPerHour,
			@Value("${app.rate-limit.github-star-status-per-minute:30}") int starStatusRequestsPerMinute,
			@Value("${app.rate-limit.github-star-per-minute:30}") int starRequestsPerMinute,
			@Value("${app.rate-limit.github-watch-per-minute:30}") int watchRequestsPerMinute) {
		this.projects = projects;
		this.currentUser = currentUser;
		this.rateLimiter = rateLimiter;
		this.githubStars = githubStars;
		this.accessTokens = accessTokens;
		this.support = support;
		this.refreshRequestsPerHour = refreshRequestsPerHour;
		this.starStatusRequestsPerMinute = starStatusRequestsPerMinute;
		this.starRequestsPerMinute = starRequestsPerMinute;
		this.watchRequestsPerMinute = watchRequestsPerMinute;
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
	 * Uses the member's OAuth access token.
	 */
	@GetMapping("/{id}/github/star-status")
	public GitHubStarStatusResponse starStatus(@PathVariable UUID id, Authentication authentication,
			HttpServletRequest httpRequest) {
		User user = currentUser.require(authentication);
		if (!rateLimiter.tryAcquire("star-status:" + user.getId(), starStatusRequestsPerMinute,
				Duration.ofMinutes(1))) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
					"Too many GitHub status requests. Please try again later.");
		}
		String githubUrl = projects.githubUrlFor(id);
		return githubStars.starStatus(githubUrl, accessTokens.accessToken(authentication, httpRequest));
	}

	/**
	 * Star and watch status for the signed-in member. Also reconciles existing
	 * support records with GitHub (for example after an external unstar/unwatch)
	 * without creating new support records.
	 */
	@GetMapping("/{id}/github/support-status")
	public GitHubSupportStatusResponse supportStatus(@PathVariable UUID id, Authentication authentication,
			HttpServletRequest httpRequest) {
		User user = currentUser.require(authentication);
		if (!rateLimiter.tryAcquire("star-status:" + user.getId(), starStatusRequestsPerMinute,
				Duration.ofMinutes(1))) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
					"Too many GitHub status requests. Please try again later.");
		}
		String githubUrl = projects.githubUrlFor(id);
		GitHubSupportStatusResponse status = githubStars.supportStatus(githubUrl,
				accessTokens.accessToken(authentication, httpRequest));
		if (status.starred() != null) {
			support.reconcile(user, id, SupportType.STAR, status.starred());
		}
		if (status.watching() != null) {
			support.reconcile(user, id, SupportType.WATCH, status.watching());
		}
		return status;
	}

	/**
	 * Star this project's GitHub repository on behalf of the signed-in member using
	 * their OAuth access token.
	 */
	@PutMapping("/{id}/github/star")
	public GitHubStarStatusResponse star(@PathVariable UUID id, Authentication authentication,
			HttpServletRequest httpRequest) {
		return updateStar(id, authentication, httpRequest, true);
	}

	/**
	 * Remove the signed-in member's star from this project's GitHub repository.
	 */
	@DeleteMapping("/{id}/github/star")
	public GitHubStarStatusResponse unstar(@PathVariable UUID id, Authentication authentication,
			HttpServletRequest httpRequest) {
		return updateStar(id, authentication, httpRequest, false);
	}

	/**
	 * Watch this project's GitHub repository on behalf of the signed-in member using
	 * their OAuth access token.
	 */
	@PutMapping("/{id}/github/watch")
	public GitHubWatchStatusResponse watch(@PathVariable UUID id, Authentication authentication,
			HttpServletRequest httpRequest) {
		return updateWatch(id, authentication, httpRequest, true);
	}

	/**
	 * Stop watching this project's GitHub repository.
	 */
	@DeleteMapping("/{id}/github/watch")
	public GitHubWatchStatusResponse unwatch(@PathVariable UUID id, Authentication authentication,
			HttpServletRequest httpRequest) {
		return updateWatch(id, authentication, httpRequest, false);
	}

	private GitHubStarStatusResponse updateStar(UUID id, Authentication authentication,
			HttpServletRequest httpRequest, boolean starred) {
		User user = currentUser.require(authentication);
		if (!rateLimiter.tryAcquire("github-star:" + user.getId(), starRequestsPerMinute,
				Duration.ofMinutes(1))) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
					"Too many GitHub star updates. Please try again later.");
		}
		String githubUrl = projects.githubUrlFor(id);
		String accessToken = accessTokens.accessToken(authentication, httpRequest);
		GitHubStarStatusResponse response = starred ? githubStars.star(githubUrl, accessToken)
				: githubStars.unstar(githubUrl, accessToken);
		if (starred) {
			support.recordActive(user, id, SupportType.STAR);
		}
		else {
			support.deactivate(user, id, SupportType.STAR);
		}
		return response;
	}

	private GitHubWatchStatusResponse updateWatch(UUID id, Authentication authentication,
			HttpServletRequest httpRequest, boolean watching) {
		User user = currentUser.require(authentication);
		if (!rateLimiter.tryAcquire("github-watch:" + user.getId(), watchRequestsPerMinute,
				Duration.ofMinutes(1))) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
					"Too many GitHub watch updates. Please try again later.");
		}
		String githubUrl = projects.githubUrlFor(id);
		String accessToken = accessTokens.accessToken(authentication, httpRequest);
		GitHubWatchStatusResponse response = watching ? githubStars.watch(githubUrl, accessToken)
				: githubStars.unwatch(githubUrl, accessToken);
		if (watching) {
			support.recordActive(user, id, SupportType.WATCH);
		}
		else {
			support.deactivate(user, id, SupportType.WATCH);
		}
		return response;
	}

}
