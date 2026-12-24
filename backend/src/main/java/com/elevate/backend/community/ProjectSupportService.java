package com.elevate.backend.community;

import com.elevate.backend.integration.GitHubRepositoryRef;
import com.elevate.backend.project.Project;
import com.elevate.backend.project.ProjectRepository;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

/**
 * Tracks verified GitHub support (stars and watches) given through Elevate.
 *
 * <p>
 * Only in-app actions create support rows. GitHub webhooks update the active
 * state of existing rows for the same member and repository, so unstarring or
 * unwatching later removes support. Support totals exclude owners' own support
 * and are separate from visits/GitHub link clicks in
 * {@link ProjectActivityService}.
 */
@Service
public class ProjectSupportService {

	private final ProjectSupportRepository supports;

	private final ProjectRepository projects;

	private final UserRepository users;

	public ProjectSupportService(ProjectSupportRepository supports, ProjectRepository projects, UserRepository users) {
		this.supports = supports;
		this.projects = projects;
		this.users = users;
	}

	/**
	 * Mark support as active for an in-app support action. Self-support on a
	 * member's own project is ignored.
	 */
	@Transactional
	public void recordActive(User actor, UUID projectId, SupportType type) {
		Project project = projects.findById(projectId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
		if (actor == null || actor.getId().equals(project.getOwner().getId())) {
			return;
		}
		Optional<GitHubRepositoryRef> reference = GitHubRepositoryRef.parse(project.getGithubUrl());
		if (reference.isEmpty()) {
			return;
		}
		Instant now = Instant.now();
		String repositoryKey = reference.get().cacheKey();
		ProjectSupport support = supports.findByProject_IdAndUser_IdAndType(projectId, actor.getId(), type)
			.orElseGet(() -> new ProjectSupport(project, actor, type, repositoryKey, now));
		support.setActive(true, repositoryKey, now);
		supports.save(support);
	}

	/**
	 * Mark in-app support as inactive (for example after unstarring/unwatching).
	 */
	@Transactional
	public void deactivate(User actor, UUID projectId, SupportType type) {
		if (actor == null) {
			return;
		}
		supports.findByProject_IdAndUser_IdAndType(projectId, actor.getId(), type).ifPresent(support -> {
			support.setActive(false, support.getRepositoryFullName(), Instant.now());
			supports.save(support);
		});
	}

	/**
	 * Apply a GitHub webhook (star or watch event) to existing support rows for the
	 * same member and repository. Rows are never created here: only in-app actions
	 * create support.
	 * @return number of support rows whose active state changed
	 */
	@Transactional
	public int applyGitHubWebhook(String repositoryFullName, long githubUserId, SupportType type, boolean active) {
		String repositoryKey = repositoryKey(repositoryFullName);
		Optional<User> user = users.findByGithubId(githubUserId);
		if (user.isEmpty()) {
			return 0;
		}
		List<ProjectSupport> matches = supports
			.findByRepositoryFullNameAndUser_IdAndType(repositoryKey, user.get().getId(), type);
		Instant now = Instant.now();
		int changed = 0;
		for (ProjectSupport support : matches) {
			if (support.isActive() != active) {
				support.setActive(active, repositoryKey, now);
				supports.save(support);
				changed++;
			}
		}
		return changed;
	}

	/**
	 * Reconcile an existing support row with a status fetched from GitHub. Used
	 * when a signed-in member's status is checked; never creates a new support
	 * row, so external stars/watches alone do not count.
	 */
	@Transactional
	public void reconcile(User actor, UUID projectId, SupportType type, boolean activeOnGitHub) {
		if (actor == null) {
			return;
		}
		supports.findByProject_IdAndUser_IdAndType(projectId, actor.getId(), type).ifPresent(support -> {
			if (support.isActive() != activeOnGitHub) {
				support.setActive(activeOnGitHub, support.getRepositoryFullName(), Instant.now());
				supports.save(support);
			}
		});
	}

	@Transactional(readOnly = true)
	public SupportStats supportStatsFor(UUID userId) {
		return new SupportStats(supports.countGivenByUser(userId), supports.countReceivedByUser(userId));
	}

	@Transactional(readOnly = true)
	public boolean hasSupport(User actor, UUID projectId, SupportType type) {
		if (actor == null) {
			return false;
		}
		return supports.findByProject_IdAndUser_IdAndType(projectId, actor.getId(), type)
			.map(ProjectSupport::isActive)
			.orElse(false);
	}

	static String repositoryKey(String repositoryFullName) {
		if (repositoryFullName == null || repositoryFullName.isBlank()) {
			return "";
		}
		String trimmed = repositoryFullName.trim();
		String candidateUrl = trimmed.contains("://") ? trimmed : "https://github.com/" + trimmed;
		return GitHubRepositoryRef.parse(candidateUrl)
			.map(GitHubRepositoryRef::cacheKey)
			.orElseGet(() -> trimmed.toLowerCase(Locale.ROOT));
	}

}
