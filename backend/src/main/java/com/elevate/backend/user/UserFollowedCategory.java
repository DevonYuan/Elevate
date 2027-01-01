package com.elevate.backend.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "user_followed_categories")
@IdClass(UserFollowedCategoryId.class)
public class UserFollowedCategory {

	@Id
	@Column(name = "user_id", nullable = false)
	private UUID userId;

	@Id
	@Column(name = "tag_name", nullable = false, length = 50)
	private String tagName;

	@Column(name = "position", nullable = false)
	private int position;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected UserFollowedCategory() {
	}

	public UserFollowedCategory(UUID userId, String tagName, int position, Instant createdAt) {
		this.userId = userId;
		this.tagName = tagName;
		this.position = position;
		this.createdAt = createdAt;
	}

	public UUID getUserId() {
		return userId;
	}

	public String getTagName() {
		return tagName;
	}

	public int getPosition() {
		return position;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

}
