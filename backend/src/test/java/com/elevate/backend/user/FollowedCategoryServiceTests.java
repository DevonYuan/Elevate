package com.elevate.backend.user;

import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.project.Tag;
import com.elevate.backend.project.TagRepository;
import com.elevate.backend.project.TagResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class FollowedCategoryServiceTests {

	@Autowired
	private FollowedCategoryService categories;

	@Autowired
	private UserService userService;

	@Autowired
	private UserFollowedCategoryRepository followedRepository;

	@Autowired
	private TagRepository tagRepository;

	private User newUser(long githubId, String login) {
		return userService.syncGitHubProfile(githubId, login, login, "https://github.com/" + login, null);
	}

	@Test
	void storesFollowedCategoriesPerMemberInFollowOrder() {
		User first = newUser(7000001L, "follower-one");
		User second = newUser(7000002L, "follower-two");

		List<TagResponse> saved = categories.replace(first, List.of("TypeScript", " react "));
		assertThat(saved).extracting(TagResponse::name).containsExactly("typescript", "react");
		assertThat(categories.list(first)).extracting(TagResponse::name).containsExactly("typescript", "react");

		// Followed categories belong to one member only.
		assertThat(categories.list(second)).isEmpty();

		// Replacing rewrites the list instead of appending to it.
		categories.replace(first, List.of("react"));
		assertThat(categories.list(first)).extracting(TagResponse::name).containsExactly("react");
		assertThat(followedRepository.findByUserIdOrderByPositionAscTagNameAsc(first.getId())).hasSize(1);

		// Unfollowing everything clears the member's list.
		categories.replace(first, List.of());
		assertThat(categories.list(first)).isEmpty();
		assertThat(followedRepository.findByUserIdOrderByPositionAscTagNameAsc(first.getId())).isEmpty();
	}

	@Test
	void rejectsCategoriesOutsideTheTagLibrary() {
		User user = newUser(7000003L, "follower-three");
		categories.replace(user, List.of("react"));

		assertThatThrownBy(() -> categories.replace(user, List.of("react", "not-a-real-category")))
			.isInstanceOf(ResponseStatusException.class)
			.extracting(error -> ((ResponseStatusException) error).getStatusCode())
			.isEqualTo(HttpStatus.BAD_REQUEST);

		// A rejected write leaves the stored list untouched.
		assertThat(categories.list(user)).extracting(TagResponse::name).containsExactly("react");
	}

	@Test
	void limitsHowManyCategoriesCanBeFollowed() {
		User user = newUser(7000004L, "follower-four");
		List<String> libraryNames = tagRepository.search("", "", PageRequest.of(0, 21)).stream()
			.map(Tag::getName)
			.toList();
		assertThat(libraryNames).hasSize(21);

		assertThatThrownBy(() -> categories.replace(user, libraryNames))
			.isInstanceOf(ResponseStatusException.class)
			.extracting(error -> ((ResponseStatusException) error).getStatusCode())
			.isEqualTo(HttpStatus.BAD_REQUEST);

		List<String> withinLimit = libraryNames.subList(0, FollowedCategoryService.MAX_FOLLOWED_CATEGORIES);
		assertThat(categories.replace(user, withinLimit)).hasSize(FollowedCategoryService.MAX_FOLLOWED_CATEGORIES);
		assertThat(categories.list(user)).hasSize(FollowedCategoryService.MAX_FOLLOWED_CATEGORIES);
	}

}
