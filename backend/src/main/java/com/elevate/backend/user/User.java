package com.elevate.backend.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "users")
public class User {

	@Id
	@GeneratedValue(strategy = GenerationType.UUID)
	private UUID id;

	@Column(name = "github_id", nullable = false, unique = true)
	private long githubId;

	@Column(name = "github_login", nullable = false)
	private String githubLogin;

	@Column(name = "display_name")
	private String displayName;

	@Column(name = "profile_url", nullable = false, length = 512)
	private String profileUrl;

	@Column(name = "avatar_url", length = 512)
	private String avatarUrl;

	@Column(name = "is_premium", nullable = false)
	private boolean premium;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected User() {
	}

	public User(long githubId) {
		this.githubId = githubId;
	}

	@PrePersist
	void onCreate() {
		Instant now = Instant.now();
		this.createdAt = now;
		this.updatedAt = now;
	}

	@PreUpdate
	void onUpdate() {
		this.updatedAt = Instant.now();
	}

	public void updateProfile(String githubLogin, String displayName, String profileUrl, String avatarUrl) {
		this.githubLogin = githubLogin;
		this.displayName = displayName;
		this.profileUrl = profileUrl;
		this.avatarUrl = avatarUrl;
	}

	public UUID getId() {
		return id;
	}

	public long getGithubId() {
		return githubId;
	}

	public String getGithubLogin() {
		return githubLogin;
	}

	public String getDisplayName() {
		return displayName;
	}

	public String getProfileUrl() {
		return profileUrl;
	}

	public String getAvatarUrl() {
		return avatarUrl;
	}

	public boolean isPremium() {
		return premium;
	}

	public void setPremium(boolean premium) {
		this.premium = premium;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}

}
