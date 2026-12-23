package com.elevate.backend.community;

import com.elevate.backend.auth.CurrentUserProvider;
import com.elevate.backend.user.User;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/me/analytics")
public class MemberAnalyticsController {

	private final MemberAnalyticsService analytics;

	private final CurrentUserProvider currentUser;

	public MemberAnalyticsController(MemberAnalyticsService analytics, CurrentUserProvider currentUser) {
		this.analytics = analytics;
		this.currentUser = currentUser;
	}

	@GetMapping
	public MemberAnalyticsResponse analytics(
			@RequestParam(defaultValue = "" + MemberAnalyticsService.DEFAULT_DAYS) int days,
			Authentication authentication) {
		User user = currentUser.require(authentication);
		return analytics.analyticsFor(user, days);
	}

}
