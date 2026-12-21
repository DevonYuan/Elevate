package com.elevate.backend.project;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectRepository extends JpaRepository<Project, UUID> {

	@EntityGraph(attributePaths = { "owner", "tags" })
	Optional<Project> findWithDetailsById(UUID id);

	@EntityGraph(attributePaths = { "owner", "tags" })
	List<Project> findAllByOrderByCreatedAtDesc();

	@EntityGraph(attributePaths = { "owner", "tags" })
	List<Project> findByOwner_IdOrderByCreatedAtDesc(UUID ownerId);

	long countByOwner_Id(UUID ownerId);

}
