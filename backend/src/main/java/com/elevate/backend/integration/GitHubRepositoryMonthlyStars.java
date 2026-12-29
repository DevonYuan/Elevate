package com.elevate.backend.integration;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * Observed GitHub star gains for one repository in one UTC calendar month
 * ({@code YYYY-MM}). Used to rank projects for the "Project of the month".
 */
@Entity
@Table(name = "github_repository_monthly_stars")
public class GitHubRepositoryMonthlyStars {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "repository_full_name", nullable = false, length = 200)
	private String repositoryFullName;

	@Column(name = "month", nullable = false, length = 7)
	private String month;

	@Column(name = "stars_received", nullable = false)
	private int starsReceived;

	@Column(name = "last_observed_stars")
	private Integer lastObservedStars;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected GitHubRepositoryMonthlyStars() {
	}

	public GitHubRepositoryMonthlyStars(String repositoryFullName, String month, int starsReceived,
			Integer lastObservedStars, Instant updatedAt) {
		this.repositoryFullName = repositoryFullName;
		this.month = month;
		this.starsReceived = starsReceived;
		this.lastObservedStars = lastObservedStars;
		this.updatedAt = updatedAt;
	}

	public void update(int starsReceived, Integer lastObservedStars, Instant updatedAt) {
		this.starsReceived = starsReceived;
		this.lastObservedStars = lastObservedStars;
		this.updatedAt = updatedAt;
	}

	public UUID getId() {
		return id;
	}

	public String getRepositoryFullName() {
		return repositoryFullName;
	}

	public String getMonth() {
		return month;
	}

	public int getStarsReceived() {
		return starsReceived;
	}

	public Integer getLastObservedStars() {
		return lastObservedStars;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}

}
