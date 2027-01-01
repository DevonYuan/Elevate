package com.elevate.backend.project;

import com.elevate.backend.integration.GitHubRepositoryMonthlyStars;
import com.elevate.backend.integration.GitHubRepositoryMonthlyStarsRepository;
import com.elevate.backend.integration.GitHubRepositoryRef;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Resolves the public "Project of the month": the project whose GitHub
 * repository received the most stars in the most recent completed UTC calendar
 * month (always the previous month).
 *
 * <p>
 * Monthly star gains come from {@code github_repository_monthly_stars}, which
 * {@code GitHubStatsService} updates whenever repository stats are fetched.
 * Only projects whose repository gained at least one star during the previous
 * month are eligible; ties are broken by the most recently updated tracker row.
 */
@Service
public class ProjectOfTheMonthService {

	private final GitHubRepositoryMonthlyStarsRepository monthlyStars;

	private final ProjectRepository projects;

	private final ProjectService projectService;

	public ProjectOfTheMonthService(GitHubRepositoryMonthlyStarsRepository monthlyStars,
			ProjectRepository projects, ProjectService projectService) {
		this.monthlyStars = monthlyStars;
		this.projects = projects;
		this.projectService = projectService;
	}

	@Transactional(readOnly = true)
	public ProjectOfTheMonthResponse current() {
		String month = previousMonth();
		List<GitHubRepositoryMonthlyStars> standings = monthlyStars
			.findByMonthOrderByStarsReceivedDescUpdatedAtDesc(month);
		if (standings.isEmpty()) {
			return new ProjectOfTheMonthResponse(month, null, 0);
		}
		Map<String, UUID> projectByRepository = new LinkedHashMap<>();
		for (Project project : projects.findAll(Sort.by(Sort.Order.asc("createdAt"), Sort.Order.asc("id")))) {
			GitHubRepositoryRef.parse(project.getGithubUrl())
				.map(GitHubRepositoryRef::cacheKey)
				.ifPresent(key -> projectByRepository.putIfAbsent(key, project.getId()));
		}
		for (GitHubRepositoryMonthlyStars standing : standings) {
			if (standing.getStarsReceived() <= 0) {
				break;
			}
			UUID projectId = projectByRepository.get(standing.getRepositoryFullName());
			if (projectId != null) {
				return new ProjectOfTheMonthResponse(month, projectService.findById(projectId),
						standing.getStarsReceived());
			}
		}
		return new ProjectOfTheMonthResponse(month, null, 0);
	}

	/** The UTC month used for the featured "Project of the month" (always the previous month). */
	public static String previousMonth() {
		return YearMonth.now(ZoneOffset.UTC).minusMonths(1).toString();
	}

	public static String currentMonth() {
		return YearMonth.now(ZoneOffset.UTC).toString();
	}

}
