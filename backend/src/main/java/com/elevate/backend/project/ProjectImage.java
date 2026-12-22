package com.elevate.backend.project;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(name = "project_images")
public class ProjectImage {

	@Id
	private UUID id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "project_id", nullable = false)
	private Project project;

	@Column(name = "storage_path", nullable = false, unique = true, length = 512)
	private String storagePath;

	@Column(name = "content_type", nullable = false, length = 100)
	private String contentType;

	@Column(name = "file_size", nullable = false)
	private long fileSize;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	protected ProjectImage() {
	}

	public ProjectImage(UUID id, Project project, String storagePath, String contentType, long fileSize) {
		this.id = id;
		this.project = project;
		this.storagePath = storagePath;
		this.contentType = contentType;
		this.fileSize = fileSize;
	}

	@PrePersist
	void onCreate() {
		if (this.createdAt == null) {
			this.createdAt = Instant.now();
		}
	}

	public UUID getId() {
		return id;
	}

	public Project getProject() {
		return project;
	}

	public String getStoragePath() {
		return storagePath;
	}

	public String getContentType() {
		return contentType;
	}

	public long getFileSize() {
		return fileSize;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	@Override
	public boolean equals(Object other) {
		if (this == other) {
			return true;
		}
		if (!(other instanceof ProjectImage image)) {
			return false;
		}
		return id != null && id.equals(image.id);
	}

	@Override
	public int hashCode() {
		return Objects.hashCode(id);
	}

}
