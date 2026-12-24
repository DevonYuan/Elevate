package com.elevate.backend.community;

import com.elevate.backend.project.Project;
import com.elevate.backend.user.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * A member's verified GitHub support (star or watch) for a project. Rows are
 * created only through in-app actions; webhooks and status reconciliation keep
 * the active state in sync with GitHub.
 */
@Entity
@Table(name = "project_support")
public class ProjectSupport {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "project_id", nullable = false)
	private Project project;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "user_id", nullable = false)
	private User user;

	@Enumerated(EnumType.STRING)
	@Column(name = "support_type", nullable = false, length = 20)
	private SupportType type;

	@Column(name = "repository_full_name", nullable = false, length = 200)
	private String repositoryFullName;

	@Column(nullable = false)
	private boolean active;

	@Column(name = "given_at", nullable = false)
	private Instant givenAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected ProjectSupport() {
	}

	public ProjectSupport(Project project, User user, SupportType type, String repositoryFullName, Instant now) {
		this.project = project;
		this.user = user;
		this.type = type;
		this.repositoryFullName = repositoryFullName;
		this.active = true;
		this.givenAt = now;
		this.updatedAt = now;
	}

	public void setActive(boolean active, String repositoryFullName, Instant now) {
		this.repositoryFullName = repositoryFullName;
		if (!this.active && active) {
			this.givenAt = now;
		}
		this.active = active;
		this.updatedAt = now;
	}

	public UUID getId() {
		return id;
	}

	public Project getProject() {
		return project;
	}

	public User getUser() {
		return user;
	}

	public SupportType getType() {
		return type;
	}

	public String getRepositoryFullName() {
		return repositoryFullName;
	}

	public boolean isActive() {
		return active;
	}

	public Instant getGivenAt() {
		return givenAt;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}

}
