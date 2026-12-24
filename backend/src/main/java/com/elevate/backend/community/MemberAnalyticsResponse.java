package com.elevate.backend.community;

import java.util.List;
import java.util.UUID;

/**
 * Personal analytics for a signed-in member: deduplicated on-platform activity
 * (measured by Elevate) alongside cached external GitHub stats for their
 * projects. All-time totals are shown for each project; the daily series covers
 * the requested window.
 */
public record MemberAnalyticsResponse(UUID userId, long supportGiven, long supportReceived, long totalVisits,
		long totalGithubClicks, long totalStars, long totalForks, long totalWatchers, int days,
		List<DailyActivity> daily, List<ProjectAnalytics> projects) {

	public record DailyActivity(String date, long visits, long githubClicks) {
	}

	public record ProjectAnalytics(UUID id, String title, String githubUrl, long visits, long githubClicks,
			Long stars, Long forks, Long watchers) {
	}

}
