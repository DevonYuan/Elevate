package com.elevate.backend.community;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectSupportRepository extends JpaRepository<ProjectSupport, UUID> {

	Optional<ProjectSupport> findByProject_IdAndUser_IdAndType(UUID projectId, UUID userId, SupportType type);

	List<ProjectSupport> findByRepositoryFullNameAndUser_IdAndType(String repositoryFullName, UUID userId,
			SupportType type);

	@Query("""
			SELECT COUNT(s) FROM ProjectSupport s
			WHERE s.user.id = :userId
			  AND s.active = true
			  AND s.project.owner.id <> :userId
			""")
	long countGivenByUser(@Param("userId") UUID userId);

	@Query("""
			SELECT COUNT(s) FROM ProjectSupport s
			WHERE s.project.owner.id = :userId
			  AND s.active = true
			  AND s.user.id <> :userId
			""")
	long countReceivedByUser(@Param("userId") UUID userId);

}
