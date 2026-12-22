package com.elevate.backend.community;

import com.elevate.backend.project.Project;
import com.elevate.backend.project.ProjectRepository;
import com.elevate.backend.user.User;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Tracks on-platform activity (detail visits and GitHub link clicks) with
 * duplicate prevention.
 *
 * <p>
 * A viewer can contribute at most one visit and one GitHub click per project per
 * UTC day. Signed-in viewers are identified by their account; anonymous viewers
 * are identified by a salted hash of IP address and user agent (never the raw
 * values). Project owners' own visits and clicks are not recorded so support
 * metrics cannot be self-inflated.
 *
 * <p>
 * These are measured in-app metrics; external metrics such as GitHub stars and
 * forks are tracked separately.
 */
@Service
public class ProjectActivityService {

	private static final String HASH_ALGORITHM = "HmacSHA256";

	private static final String DEFAULT_HASH_SALT = "elevate-activity-salt";

	private final ProjectActivityRepository activities;

	private final ProjectRepository projects;

	private final byte[] hashSalt;

	public ProjectActivityService(ProjectActivityRepository activities, ProjectRepository projects,
			@Value("${app.activity.hash-salt:}") String hashSalt) {
		this.activities = activities;
		this.projects = projects;
		String effectiveSalt = hashSalt == null || hashSalt.isBlank() ? DEFAULT_HASH_SALT : hashSalt;
		this.hashSalt = effectiveSalt.getBytes(StandardCharsets.UTF_8);
	}

	@Transactional
	public ProjectActivitySummary record(User actor, UUID projectId, ActivityType type, String clientIp,
			String userAgent) {
		Project project = projects.findById(projectId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
		if (actor != null && actor.getId().equals(project.getOwner().getId())) {
			return countsForProject(projectId);
		}
		Instant occurredAt = Instant.now();
		String viewerScope = actor != null ? "u:" + actor.getId() : "v:" + visitorHash(clientIp, userAgent);
		String dedupeKey = dedupeKey(projectId, type, viewerScope, occurredAt);
		activities.insertIfAbsent(UUID.randomUUID(), projectId, actor == null ? null : actor.getId(), type.name(),
				dedupeKey, occurredAt);
		return countsForProject(projectId);
	}

	@Transactional(readOnly = true)
	public Map<UUID, ProjectActivitySummary> countsForProjects(Collection<UUID> projectIds) {
		if (projectIds == null || projectIds.isEmpty()) {
			return Map.of();
		}
		Map<UUID, long[]> counts = new HashMap<>();
		for (ProjectActivityCount count : activities.countByProjectIds(projectIds)) {
			long[] pair = counts.computeIfAbsent(count.projectId(), id -> new long[2]);
			if (count.type() == ActivityType.VISIT) {
				pair[0] = count.total();
			}
			else if (count.type() == ActivityType.GITHUB_CLICK) {
				pair[1] = count.total();
			}
		}
		Map<UUID, ProjectActivitySummary> result = new HashMap<>();
		for (UUID projectId : projectIds) {
			long[] pair = counts.get(projectId);
			result.put(projectId,
					pair == null ? ProjectActivitySummary.EMPTY : new ProjectActivitySummary(pair[0], pair[1]));
		}
		return result;
	}

	@Transactional(readOnly = true)
	public ProjectActivitySummary countsForProject(UUID projectId) {
		return countsForProjects(List.of(projectId)).getOrDefault(projectId, ProjectActivitySummary.EMPTY);
	}

	@Transactional(readOnly = true)
	public SupportStats supportStatsFor(UUID userId) {
		return new SupportStats(activities.countGivenByUser(userId), activities.countReceivedByUser(userId));
	}

	static String dedupeKey(UUID projectId, ActivityType type, String viewerScope, Instant occurredAt) {
		LocalDate utcDay = LocalDate.ofInstant(occurredAt, ZoneOffset.UTC);
		return projectId + "|" + type.name() + "|" + viewerScope + "|" + utcDay;
	}

	String visitorHash(String clientIp, String userAgent) {
		String ip = clientIp == null ? "" : clientIp.trim();
		String agent = userAgent == null ? "" : userAgent;
		try {
			Mac mac = Mac.getInstance(HASH_ALGORITHM);
			mac.init(new SecretKeySpec(hashSalt, HASH_ALGORITHM));
			byte[] digest = mac.doFinal((ip + "|" + agent).getBytes(StandardCharsets.UTF_8));
			return HexFormat.of().formatHex(digest).substring(0, 32);
		}
		catch (GeneralSecurityException ex) {
			throw new IllegalStateException("Unable to hash anonymous visitor identifier", ex);
		}
	}

}
