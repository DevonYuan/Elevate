package com.elevate.backend.project;

import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserRepository;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ProjectServiceTests {

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	@Autowired
	private UserRepository userRepository;

	@Test
	void createWithPredefinedTagsDeduplicatesAndReturnsProject() {
		User owner = userService.syncGitHubProfile(900001L, "builder-one", "Builder One",
				"https://github.com/builder-one", "https://avatars.githubusercontent.com/u/900001");

		ProjectResponse project = projectService.create(owner, new ProjectRequest("  My App  ", " A cool project ",
				"https://github.com/builder-one/my-app",
				List.of("machine-learning", "web-development", "web-development")));

		assertThat(project.id()).isNotNull();
		assertThat(project.title()).isEqualTo("My App");
		assertThat(project.description()).isEqualTo("A cool project");
		assertThat(project.tags()).extracting(TagResponse::name)
			.containsExactly("machine-learning", "web-development");
		assertThat(project.tags()).extracting(TagResponse::label)
			.containsExactly("Machine Learning", "Web Development");
		assertThat(project.owner().githubLogin()).isEqualTo("builder-one");
	}

	@Test
	void freeUserIsLimitedToOneProject() {
		User owner = userService.syncGitHubProfile(900002L, "builder-two", "Builder Two",
				"https://github.com/builder-two", null);
		ProjectRequest request = new ProjectRequest("First", "Description",
				"https://github.com/builder-two/first", List.of("java"));

		projectService.create(owner, request);

		assertThatThrownBy(() -> projectService.create(owner, request))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.FORBIDDEN);

		User managed = userRepository.findById(owner.getId()).orElseThrow();
		managed.setPremium(true);
		userRepository.save(managed);

		ProjectRequest second = new ProjectRequest("Second", "Description",
				"https://github.com/builder-two/second", List.of("react"));
		ProjectResponse created = projectService.create(managed, second);
		assertThat(created.title()).isEqualTo("Second");
		assertThat(created.githubUrl()).isEqualTo("https://github.com/builder-two/second");
	}

	@Test
	void onlyOwnerCanUpdateOrDelete() {
		User owner = userService.syncGitHubProfile(900003L, "builder-three", "Builder Three",
				"https://github.com/builder-three", null);
		User other = userService.syncGitHubProfile(900004L, "builder-four", "Builder Four",
				"https://github.com/builder-four", null);
		ProjectResponse project = projectService.create(owner, new ProjectRequest("Mine", "Description",
				"https://github.com/builder-three/mine", List.of("go")));

		ProjectRequest update = new ProjectRequest("Updated", "New description",
				"https://github.com/builder-three/mine", List.of("go", "docker"));

		assertThatThrownBy(() -> projectService.update(other, project.id(), update))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.FORBIDDEN);
		assertThatThrownBy(() -> projectService.delete(other, project.id()))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.FORBIDDEN);

		ProjectResponse updated = projectService.update(owner, project.id(), update);
		assertThat(updated.title()).isEqualTo("Updated");
		assertThat(updated.githubUrl()).isEqualTo("https://github.com/builder-three/mine");

		projectService.delete(owner, project.id());
		assertThatThrownBy(() -> projectService.findById(project.id()))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.NOT_FOUND);
	}

	@Test
	void rejectsInvalidLinks() {
		User owner = userService.syncGitHubProfile(900005L, "builder-five", "Builder Five",
				"https://github.com/builder-five", null);

		assertThatThrownBy(() -> projectService.create(owner,
				new ProjectRequest("Bad", "Description", "https://example.com/foo/bar", List.of("java"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		assertThatThrownBy(() -> projectService.create(owner,
				new ProjectRequest("Bad", "Description", "https://github.com/only-owner", List.of("java"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		assertThatThrownBy(() -> projectService.create(owner,
				new ProjectRequest("Bad", "Description", null, List.of("java"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		assertThatThrownBy(() -> projectService.create(owner,
				new ProjectRequest("Bad", "Description", "   ", List.of("java"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		assertThatThrownBy(() -> projectService.create(owner,
				new ProjectRequest("Bad", "Description", "https://github.com/builder-five/bad",
						List.of("not-a-real-tag-xyz"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);
	}

	@Test
	void listsProjectsNewestFirstAndByOwner() {
		User owner = userService.syncGitHubProfile(900006L, "builder-six", "Builder Six",
				"https://github.com/builder-six", null);
		ProjectResponse created = projectService.create(owner, new ProjectRequest("Listed", "Description",
				"https://github.com/builder-six/listed", List.of("kotlin")));

		assertThat(projectService.search("Listed", List.of(), 0, 20).items()).extracting(ProjectResponse::id)
			.contains(created.id());
		assertThat(projectService.findByOwner(owner.getId())).extracting(ProjectResponse::id)
			.containsExactly(created.id());
		assertThat(projectService.findById(created.id()).title()).isEqualTo("Listed");

		UUID missing = UUID.randomUUID();
		assertThatThrownBy(() -> projectService.findById(missing))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.NOT_FOUND);
	}

	@Test
	void searchMatchesTitleDescriptionOwnerAndTags() {
		User owner = userService.syncGitHubProfile(900007L, "feed-search-owner", "Feed Search Owner",
				"https://github.com/feed-search-owner", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Zebra Telemetry", "Tracks quantum widgets",
						"https://github.com/feed-search-owner/zebra-telemetry", List.of("rust", "wasm")));

		assertThat(projectService.search("zebra", List.of(), 0, 20).items()).extracting(ProjectResponse::id)
			.contains(project.id());
		assertThat(projectService.search("quantum widgets", List.of(), 0, 20).items())
			.extracting(ProjectResponse::id)
			.contains(project.id());
		assertThat(projectService.search("feed-search-owner", List.of(), 0, 20).items())
			.extracting(ProjectResponse::id)
			.contains(project.id());
		assertThat(projectService.search("wasm", List.of(), 0, 20).items()).extracting(ProjectResponse::id)
			.contains(project.id());
		assertThat(projectService.search("no-such-project-token-xyz", List.of(), 0, 20).items()).isEmpty();
	}

	@Test
	void filtersByAllTagsAndPaginatesFeed() {
		User owner = userService.syncGitHubProfile(900008L, "feed-filter-owner", "Feed Filter Owner",
				"https://github.com/feed-filter-owner", null);
		User managed = userRepository.findById(owner.getId()).orElseThrow();
		managed.setPremium(true);
		userRepository.save(managed);

		ProjectResponse bothOne = projectService.create(managed,
				new ProjectRequest("FeedToken Both One", "Description",
						"https://github.com/feed-filter-owner/both-one", List.of("react", "docker")));
		ProjectResponse bothTwo = projectService.create(managed,
				new ProjectRequest("FeedToken Both Two", "Description",
						"https://github.com/feed-filter-owner/both-two", List.of("react", "docker")));
		ProjectResponse reactOnly = projectService.create(managed,
				new ProjectRequest("FeedToken React Only", "Description",
						"https://github.com/feed-filter-owner/react-only", List.of("react")));

		ProjectFeedResponse bothMatches = projectService.search("FeedToken", List.of("react", "docker"), 0, 20);
		assertThat(bothMatches.items()).extracting(ProjectResponse::id)
			.containsExactlyInAnyOrder(bothOne.id(), bothTwo.id());
		assertThat(bothMatches.total()).isEqualTo(2);
		assertThat(bothMatches.hasMore()).isFalse();

		ProjectFeedResponse reactMatches = projectService.search("FeedToken", List.of(" REACT ", "react"), 0, 20);
		assertThat(reactMatches.items()).extracting(ProjectResponse::id)
			.containsExactlyInAnyOrder(bothOne.id(), bothTwo.id(), reactOnly.id());

		ProjectFeedResponse firstPage = projectService.search("FeedToken", List.of("react", "docker"), 0, 1);
		assertThat(firstPage.items()).hasSize(1);
		assertThat(firstPage.total()).isEqualTo(2);
		assertThat(firstPage.hasMore()).isTrue();
		ProjectFeedResponse secondPage = projectService.search("FeedToken", List.of("react", "docker"), 1, 1);
		assertThat(secondPage.items()).hasSize(1);
		assertThat(secondPage.hasMore()).isFalse();
		assertThat(List.of(firstPage.items().get(0).id(), secondPage.items().get(0).id()))
			.containsExactlyInAnyOrder(bothOne.id(), bothTwo.id());

		assertThat(projectService.search("FeedToken", List.of("not-a-real-tag"), 0, 20).items()).isEmpty();
		assertThatThrownBy(
				() -> projectService.search("FeedToken", List.of("a", "b", "c", "d", "e", "f"), 0, 20))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);
	}

	@Test
	void listsProjectsWithoutQueryOrTagFilters() {
		User owner = userService.syncGitHubProfile(900009L, "feed-no-filter-owner", "Feed No Filter Owner",
				"https://github.com/feed-no-filter-owner", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("NoFilter Feed Project", "Description",
						"https://github.com/feed-no-filter-owner/no-filter", List.of("go")));

		ProjectFeedResponse feed = projectService.search("", List.of(), 0, 50);
		assertThat(feed.items()).extracting(ProjectResponse::id).contains(project.id());
		assertThat(feed.total()).isGreaterThanOrEqualTo(1);
		assertThat(feed.page()).isZero();

		ProjectFeedResponse omittedParams = projectService.search(null, null, 0, 50);
		assertThat(omittedParams.items()).extracting(ProjectResponse::id).contains(project.id());
	}

}
