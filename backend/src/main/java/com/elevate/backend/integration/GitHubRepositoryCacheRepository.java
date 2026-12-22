package com.elevate.backend.integration;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface GitHubRepositoryCacheRepository extends JpaRepository<GitHubRepositoryCache, String> {

	List<GitHubRepositoryCache> findByRepositoryFullNameIn(Collection<String> repositoryFullNames);

}
