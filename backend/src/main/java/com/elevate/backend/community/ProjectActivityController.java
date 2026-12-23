package com.elevate.backend.community;

import com.elevate.backend.auth.CurrentUserProvider;
import com.elevate.backend.config.RateLimiter;
import com.elevate.backend.user.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.UUID;

@RestController
@RequestMapping("/api/projects/{projectId}/activity")
public class ProjectActivityController {

	private final ProjectActivityService activity;

	private final CurrentUserProvider currentUser;

	private final RateLimiter rateLimiter;

	private final int requestsPerMinute;

	public ProjectActivityController(ProjectActivityService activity, CurrentUserProvider currentUser,
			RateLimiter rateLimiter,
			@Value("${app.rate-limit.activity-per-minute:60}") int requestsPerMinute) {
		this.activity = activity;
		this.currentUser = currentUser;
		this.rateLimiter = rateLimiter;
		this.requestsPerMinute = requestsPerMinute;
	}

	@PostMapping
	public ProjectActivitySummary record(@PathVariable UUID projectId,
			@Valid @RequestBody ProjectActivityRequest request, Authentication authentication,
			HttpServletRequest httpRequest) {
		String ip = clientIp(httpRequest);
		if (!rateLimiter.tryAcquire("activity:" + ip, requestsPerMinute, Duration.ofMinutes(1))) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
					"Too many activity requests. Please try again later.");
		}
		User actor = currentUser.optional(authentication).orElse(null);
		return activity.record(actor, projectId, request.type(), ip, httpRequest.getHeader("User-Agent"));
	}

	private static String clientIp(HttpServletRequest request) {
		String forwarded = request.getHeader("X-Forwarded-For");
		if (forwarded != null && !forwarded.isBlank()) {
			return forwarded.split(",")[0].trim();
		}
		return request.getRemoteAddr();
	}

}
