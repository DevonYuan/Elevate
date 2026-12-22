package com.elevate.backend.community;

import com.elevate.backend.auth.CurrentUserProvider;
import com.elevate.backend.user.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
@RequestMapping("/api/projects/{projectId}/activity")
public class ProjectActivityController {

	private final ProjectActivityService activity;

	private final CurrentUserProvider currentUser;

	public ProjectActivityController(ProjectActivityService activity, CurrentUserProvider currentUser) {
		this.activity = activity;
		this.currentUser = currentUser;
	}

	@PostMapping
	public ProjectActivitySummary record(@PathVariable UUID projectId,
			@Valid @RequestBody ProjectActivityRequest request, Authentication authentication,
			HttpServletRequest httpRequest) {
		User actor = currentUser.optional(authentication).orElse(null);
		return activity.record(actor, projectId, request.type(), clientIp(httpRequest),
				httpRequest.getHeader("User-Agent"));
	}

	private static String clientIp(HttpServletRequest request) {
		String forwarded = request.getHeader("X-Forwarded-For");
		if (forwarded != null && !forwarded.isBlank()) {
			return forwarded.split(",")[0].trim();
		}
		return request.getRemoteAddr();
	}

}
