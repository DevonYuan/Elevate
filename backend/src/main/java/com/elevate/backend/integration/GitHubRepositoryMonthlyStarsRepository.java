package com.elevate.backend.integration;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GitHubRepositoryMonthlyStarsRepository extends JpaRepository<GitHubRepositoryMonthlyStars, UUID> {

	Optional<GitHubRepositoryMonthlyStars> findByRepositoryFullNameAndMonth(String repositoryFullName, String month);

	List<GitHubRepositoryMonthlyStars> findByMonthOrderByStarsReceivedDescUpdatedAtDesc(String month);

	Optional<GitHubRepositoryMonthlyStars> findFirstByRepositoryFullNameAndMonthLessThanOrderByMonthDesc(
			String repositoryFullName, String month);

}
