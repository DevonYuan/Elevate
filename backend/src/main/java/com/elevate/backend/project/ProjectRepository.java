package com.elevate.backend.project;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectRepository extends JpaRepository<Project, UUID>, JpaSpecificationExecutor<Project> {

	@EntityGraph(attributePaths = { "owner", "tags", "images" })
	Optional<Project> findWithDetailsById(UUID id);

	@EntityGraph(attributePaths = { "owner", "tags", "images" })
	List<Project> findWithDetailsByIdIn(Collection<UUID> ids);

	@EntityGraph(attributePaths = { "owner", "tags", "images" })
	List<Project> findByOwner_IdOrderByCreatedAtDesc(UUID ownerId);

	long countByOwner_Id(UUID ownerId);

	@Query("SELECT p.createdAt FROM Project p WHERE p.createdAt >= :since")
	List<Instant> findCreatedAtSince(@Param("since") Instant since);

}
