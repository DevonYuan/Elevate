package com.elevate.backend.user;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface UserFollowedCategoryRepository
		extends JpaRepository<UserFollowedCategory, UserFollowedCategoryId> {

	List<UserFollowedCategory> findByUserIdOrderByPositionAscTagNameAsc(UUID userId);

	void deleteByUserId(UUID userId);

}
