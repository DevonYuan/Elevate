package com.elevate.backend.user;

import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

public class UserFollowedCategoryId implements Serializable {

	private UUID userId;

	private String tagName;

	protected UserFollowedCategoryId() {
	}

	public UserFollowedCategoryId(UUID userId, String tagName) {
		this.userId = userId;
		this.tagName = tagName;
	}

	public UUID getUserId() {
		return userId;
	}

	public String getTagName() {
		return tagName;
	}

	@Override
	public boolean equals(Object other) {
		if (this == other) {
			return true;
		}
		if (!(other instanceof UserFollowedCategoryId that)) {
			return false;
		}
		return Objects.equals(userId, that.userId) && Objects.equals(tagName, that.tagName);
	}

	@Override
	public int hashCode() {
		return Objects.hash(userId, tagName);
	}

}
