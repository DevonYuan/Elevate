package com.elevate.backend.integration;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "github_repository_cache")
public class GitHubRepositoryCache {

	@Id
	@Column(name = "repository_full_name", nullable = false, length = 200)
	private String repositoryFullName;

	@Column
	private Integer stars;

	@Column
	private Integer forks;

	@Column
	private Integer watchers;

	@Column(length = 255)
	private String etag;

	@Column(name = "fetched_at", nullable = false)
	private Instant fetchedAt;

	protected GitHubRepositoryCache() {
	}

	public GitHubRepositoryCache(String repositoryFullName, Integer stars, Integer forks, Integer watchers,
			String etag, Instant fetchedAt) {
		this.repositoryFullName = repositoryFullName;
		this.stars = stars;
		this.forks = forks;
		this.watchers = watchers;
		this.etag = etag;
		this.fetchedAt = fetchedAt;
	}

	public void replace(Integer stars, Integer forks, Integer watchers, String etag, Instant fetchedAt) {
		this.stars = stars;
		this.forks = forks;
		this.watchers = watchers;
		this.etag = etag;
		this.fetchedAt = fetchedAt;
	}

	public void touch(Instant fetchedAt) {
		this.fetchedAt = fetchedAt;
	}

	public String getRepositoryFullName() {
		return repositoryFullName;
	}

	public Integer getStars() {
		return stars;
	}

	public Integer getForks() {
		return forks;
	}

	public Integer getWatchers() {
		return watchers;
	}

	public String getEtag() {
		return etag;
	}

	public Instant getFetchedAt() {
		return fetchedAt;
	}

}
