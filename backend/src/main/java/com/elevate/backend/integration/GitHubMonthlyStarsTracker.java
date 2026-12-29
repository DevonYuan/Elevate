package com.elevate.backend.integration;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.Locale;

/**
 * Records observed GitHub star totals and accumulates month-to-date gains per
 * repository. Gains are attributed to the UTC month in which Elevate observes
 * them, based on the difference from the last observed total (the previous
 * month's last observation when entering a new month).
 *
 * <p>
 * This lets the public "Project of the month" be the project that received the
 * most GitHub stars in the current month without requiring a GitHub token or
 * searching star timestamps. Values are net gains, clamped at zero per month.
 */
@Service
public class GitHubMonthlyStarsTracker {

	private final GitHubRepositoryMonthlyStarsRepository monthlyStars;

	public GitHubMonthlyStarsTracker(GitHubRepositoryMonthlyStarsRepository monthlyStars) {
		this.monthlyStars = monthlyStars;
	}

	@Transactional
	public void recordObserved(String repositoryFullName, long stars) {
		recordObserved(repositoryFullName, stars, Instant.now());
	}

	@Transactional
	public void recordObserved(String repositoryFullName, long stars, Instant observedAt) {
		if (repositoryFullName == null || repositoryFullName.isBlank() || observedAt == null) {
			return;
		}
		String key = repositoryFullName.trim().toLowerCase(Locale.ROOT);
		int currentStars = (int) Math.max(0, Math.min(stars, Integer.MAX_VALUE));
		String month = monthFor(observedAt);
		GitHubRepositoryMonthlyStars existing = monthlyStars
			.findByRepositoryFullNameAndMonth(key, month)
			.orElse(null);
		if (existing == null) {
			Integer previousObserved = monthlyStars
				.findFirstByRepositoryFullNameAndMonthLessThanOrderByMonthDesc(key, month)
				.map(GitHubRepositoryMonthlyStars::getLastObservedStars)
				.orElse(null);
			int received = previousObserved == null ? 0 : Math.max(0, currentStars - previousObserved);
			monthlyStars.save(new GitHubRepositoryMonthlyStars(key, month, received, currentStars, observedAt));
			return;
		}
		int previousObserved = existing.getLastObservedStars() == null ? currentStars
				: existing.getLastObservedStars();
		int updatedReceived = Math.max(0, existing.getStarsReceived() + (currentStars - previousObserved));
		existing.update(updatedReceived, currentStars, observedAt);
		monthlyStars.save(existing);
	}

	public static String monthFor(Instant instant) {
		return YearMonth.from(instant.atZone(ZoneOffset.UTC)).toString();
	}

}
