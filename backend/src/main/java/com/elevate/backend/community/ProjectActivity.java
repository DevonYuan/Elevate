package com.elevate.backend.community;

import com.elevate.backend.project.Project;
import com.elevate.backend.user.User;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "project_activity")
public class ProjectActivity {

	@Id
	private UUID id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "project_id", nullable = false)
	private Project project;

	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "actor_user_id")
	private User actor;

	@Enumerated(EnumType.STRING)
	@Column(name = "activity_type", nullable = false, length = 20)
	private ActivityType type;

	@Column(name = "dedupe_key", nullable = false, unique = true, length = 200)
	private String dedupeKey;

	@Column(name = "occurred_at", nullable = false)
	private Instant occurredAt;

	protected ProjectActivity() {
	}

	public ProjectActivity(UUID id, Project project, User actor, ActivityType type, String dedupeKey,
			Instant occurredAt) {
		this.id = id;
		this.project = project;
		this.actor = actor;
		this.type = type;
		this.dedupeKey = dedupeKey;
		this.occurredAt = occurredAt;
	}

	public UUID getId() {
		return id;
	}

	public Project getProject() {
		return project;
	}

	public User getActor() {
		return actor;
	}

	public ActivityType getType() {
		return type;
	}

	public String getDedupeKey() {
		return dedupeKey;
	}

	public Instant getOccurredAt() {
		return occurredAt;
	}

}
