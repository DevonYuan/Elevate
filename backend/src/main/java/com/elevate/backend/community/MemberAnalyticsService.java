package com.elevate.backend.community;

import com.elevate.backend.project.ProjectResponse;
import com.elevate.backend.project.ProjectService;
import com.elevate.backend.user.User;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Aggregates personal analytics for a signed-in member from their own projects:
 * on-platform measured activity (visits and GitHub clicks, deduplicated by
 * {@link ProjectActivityService}) and external GitHub repository stats.
 */
@Service
public class MemberAnalyticsService {

	public static final int DEFAULT_DAYS = 14;

	public static final int MIN_DAYS = 1;

	public static final int MAX_DAYS = 90;

	private final ProjectActivityRepository activities;

	private final ProjectSupportService supportService;

	private final ProjectService projects;

	public MemberAnalyticsService(ProjectActivityRepository activities, ProjectSupportService supportService,
			ProjectService projects) {
		this.activities = activities;
		this.supportService = supportService;
		this.projects = projects;
	}

	@Transactional(readOnly = true)
	public MemberAnalyticsResponse analyticsFor(User user, int requestedDays) {
		int days = Math.max(MIN_DAYS, Math.min(requestedDays, MAX_DAYS));
		LocalDate today = LocalDate.now(ZoneOffset.UTC);
		LocalDate start = today.minusDays(days - 1L);
		Instant since = start.atStartOfDay(ZoneOffset.UTC).toInstant();

		List<ProjectResponse> owned = projects.findByOwner(user.getId());

		long totalVisits = 0;
		long totalGithubClicks = 0;
		long totalStars = 0;
		long totalForks = 0;
		long totalWatchers = 0;
		List<MemberAnalyticsResponse.ProjectAnalytics> projectAnalytics = new ArrayList<>();
		for (ProjectResponse project : owned) {
			long visits = project.activity() == null ? 0 : project.activity().visits();
			long githubClicks = project.activity() == null ? 0 : project.activity().githubClicks();
			totalVisits += visits;
			totalGithubClicks += githubClicks;
			Long stars = null;
			Long forks = null;
			Long watchers = null;
			if (project.githubStats() != null) {
				stars = project.githubStats().stars();
				forks = project.githubStats().forks();
				watchers = project.githubStats().watchers();
				totalStars += stars;
				totalForks += forks;
				totalWatchers += watchers;
			}
			projectAnalytics.add(new MemberAnalyticsResponse.ProjectAnalytics(project.id(), project.title(),
					project.githubUrl(), visits, githubClicks, stars, forks, watchers));
		}

		Map<LocalDate, long[]> perDay = new HashMap<>();
		for (ProjectActivityEvent event : activities.findEventsForOwnerSince(user.getId(), since)) {
			LocalDate day = LocalDate.ofInstant(event.occurredAt(), ZoneOffset.UTC);
			if (day.isBefore(start) || day.isAfter(today)) {
				continue;
			}
			long[] counts = perDay.computeIfAbsent(day, key -> new long[2]);
			if (event.type() == ActivityType.VISIT) {
				counts[0] += 1;
			}
			else if (event.type() == ActivityType.GITHUB_CLICK) {
				counts[1] += 1;
			}
		}

		List<MemberAnalyticsResponse.DailyActivity> daily = new ArrayList<>();
		for (LocalDate day = start; !day.isAfter(today); day = day.plusDays(1)) {
			long[] counts = perDay.getOrDefault(day, new long[2]);
			daily.add(new MemberAnalyticsResponse.DailyActivity(day.toString(), counts[0], counts[1]));
		}

		SupportStats support = supportService.supportStatsFor(user.getId());
		return new MemberAnalyticsResponse(user.getId(), support.supportGiven(), support.supportReceived(),
				totalVisits, totalGithubClicks, totalStars, totalForks, totalWatchers, days, daily,
				projectAnalytics);
	}

}
