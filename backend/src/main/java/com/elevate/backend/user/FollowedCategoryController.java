package com.elevate.backend.user;

import com.elevate.backend.auth.CurrentUserProvider;
import com.elevate.backend.project.TagResponse;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/me/categories")
public class FollowedCategoryController {

	private final FollowedCategoryService categories;

	private final CurrentUserProvider currentUser;

	public FollowedCategoryController(FollowedCategoryService categories, CurrentUserProvider currentUser) {
		this.categories = categories;
		this.currentUser = currentUser;
	}

	@GetMapping
	public List<TagResponse> list(Authentication authentication) {
		User user = currentUser.require(authentication);
		return categories.list(user);
	}

	@PutMapping
	public List<TagResponse> replace(@RequestBody FollowedCategoriesRequest request,
			Authentication authentication) {
		User user = currentUser.require(authentication);
		return categories.replace(user, request == null ? List.of() : request.tags());
	}

}
