package com.elevate.backend.community;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface ProjectActivityRepository extends JpaRepository<ProjectActivity, UUID> {

	/**
	 * Insert an activity row unless a row with the same dedupe key already exists.
	 * The unique constraint on {@code dedupe_key} makes duplicate prevention atomic
	 * even under concurrent requests.
	 */
	@Transactional
	@Modifying
	@Query(value = """
			INSERT INTO project_activity (id, project_id, actor_user_id, activity_type, dedupe_key, occurred_at)
			VALUES (:id, :projectId, :actorId, :activityType, :dedupeKey, :occurredAt)
			ON CONFLICT (dedupe_key) DO NOTHING
			""", nativeQuery = true)
	int insertIfAbsent(@Param("id") UUID id, @Param("projectId") UUID projectId, @Param("actorId") UUID actorId,
			@Param("activityType") String activityType, @Param("dedupeKey") String dedupeKey,
			@Param("occurredAt") Instant occurredAt);

	@Query("""
			SELECT new com.elevate.backend.community.ProjectActivityCount(a.project.id, a.type, COUNT(a))
			FROM ProjectActivity a
			WHERE a.project.id IN :projectIds
			GROUP BY a.project.id, a.type
			""")
	List<ProjectActivityCount> countByProjectIds(@Param("projectIds") Collection<UUID> projectIds);

	@Query("""
			SELECT new com.elevate.backend.community.ProjectActivityEvent(a.occurredAt, a.type)
			FROM ProjectActivity a
			WHERE a.project.owner.id = :ownerId
			  AND a.occurredAt >= :since
			""")
	List<ProjectActivityEvent> findEventsForOwnerSince(@Param("ownerId") UUID ownerId,
			@Param("since") Instant since);

	@Query("SELECT COUNT(a) FROM ProjectActivity a WHERE a.actor.id = :userId")
	long countGivenByUser(@Param("userId") UUID userId);

	@Query("""
			SELECT COUNT(a) FROM ProjectActivity a
			WHERE a.project.owner.id = :userId
			  AND a.actor IS NOT NULL
			  AND a.actor.id <> a.project.owner.id
			""")
	long countReceivedByUser(@Param("userId") UUID userId);

}
