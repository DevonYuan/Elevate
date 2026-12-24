package com.elevate.backend.project;

import com.elevate.backend.InMemoryGitHubClient;
import com.elevate.backend.InMemoryStorageService;
import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.integration.GitHubClient;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserRepository;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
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

	private static final byte[] PNG_BYTES = { (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0 };

	private static final byte[] JPEG_BYTES = { (byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0 };

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	@Autowired
	private UserRepository userRepository;

	@Autowired
	private InMemoryStorageService storage;

	@Autowired
	private InMemoryGitHubClient gitHubClient;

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

		for (String invalidRepoLink : List.of("https://github.com/builder-five/bad/issues",
				"https://github.com/builder-five/bad/tree/main",
				"https://github.com/builder-five/bad/extra",
				"https://github.com/builder-five/bad?tab=readme-ov-file",
				"https://github.com/builder-five/bad#readme")) {
			assertThatThrownBy(() -> projectService.create(owner,
					new ProjectRequest("Bad", "Description", invalidRepoLink, List.of("java"))))
				.isInstanceOf(ResponseStatusException.class)
				.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);
		}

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
	void verifiesRepositoryExistsAndNormalizesUrl() {
		User canonicalOwner = userService.syncGitHubProfile(900020L, "canonical-owner", "Canonical Owner",
				"https://github.com/canonical-owner", null);
		ProjectResponse canonical = projectService.create(canonicalOwner,
				new ProjectRequest("Canonical", "Description",
						"https://www.github.com/Canonical-Owner/Demo-Repo.git/", List.of("react")));
		assertThat(canonical.githubUrl()).isEqualTo("https://github.com/Canonical-Owner/Demo-Repo");

		gitHubClient.putRepositoryAvailability("missing-owner/not-a-repo",
				GitHubClient.RepositoryAvailability.NOT_FOUND);
		User missingOwner = userService.syncGitHubProfile(900021L, "missing-repo-owner", "Missing Repo Owner",
				"https://github.com/missing-repo-owner", null);
		assertThatThrownBy(() -> projectService.create(missingOwner,
				new ProjectRequest("Missing", "Description", "https://github.com/missing-owner/not-a-repo",
						List.of("react"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		gitHubClient.putRepositoryAvailability("unknown-owner/temp-repo",
				GitHubClient.RepositoryAvailability.UNKNOWN);
		User unknownOwner = userService.syncGitHubProfile(900022L, "unknown-repo-owner", "Unknown Repo Owner",
				"https://github.com/unknown-repo-owner", null);
		ProjectResponse allowed = projectService.create(unknownOwner,
				new ProjectRequest("Unknown", "Description", "https://github.com/unknown-owner/temp-repo",
						List.of("react")));
		assertThat(allowed.githubUrl()).isEqualTo("https://github.com/unknown-owner/temp-repo");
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

	@Test
	void uploadsUpToThreeImagesAndExposesUrls() {
		User owner = userService.syncGitHubProfile(900010L, "image-owner", "Image Owner",
				"https://github.com/image-owner", null);
		ProjectResponse project = projectService.create(owner, new ProjectRequest("Image Project", "Description",
				"https://github.com/image-owner/image-project", List.of("react")));

		MockMultipartFile png = new MockMultipartFile("image", "shot.png", "image/png", PNG_BYTES);
		ProjectImageResponse first = projectService.addImage(owner, project.id(), png);
		String firstPath = "projects/" + project.id() + "/" + first.id() + ".png";

		assertThat(first.id()).isNotNull();
		assertThat(first.contentType()).isEqualTo("image/png");
		assertThat(first.url()).isEqualTo("https://storage.test/" + firstPath);
		assertThat(storage.exists(firstPath)).isTrue();

		projectService.addImage(owner, project.id(),
				new MockMultipartFile("image", "shot.jpg", "image/jpeg", JPEG_BYTES));
		projectService.addImage(owner, project.id(), png);

		assertThatThrownBy(() -> projectService.addImage(owner, project.id(), png))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		ProjectResponse loaded = projectService.findById(project.id());
		assertThat(loaded.images()).hasSize(3);
		assertThat(loaded.images()).allMatch(
				image -> image.url().startsWith("https://storage.test/projects/" + project.id() + "/"));
	}

	@Test
	void rejectsInvalidImageUploads() {
		User owner = userService.syncGitHubProfile(900011L, "image-owner-bad", "Image Owner Bad",
				"https://github.com/image-owner-bad", null);
		User other = userService.syncGitHubProfile(900012L, "image-owner-other", "Image Owner Other",
				"https://github.com/image-owner-other", null);
		ProjectResponse project = projectService.create(owner, new ProjectRequest("Bad Image Project",
				"Description", "https://github.com/image-owner-bad/bad-image", List.of("react")));

		MockMultipartFile text = new MockMultipartFile("image", "notes.txt", "text/plain",
				"not an image".getBytes());
		assertThatThrownBy(() -> projectService.addImage(owner, project.id(), text))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		MockMultipartFile empty = new MockMultipartFile("image", "empty.png", "image/png", new byte[0]);
		assertThatThrownBy(() -> projectService.addImage(owner, project.id(), empty))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		MockMultipartFile tooLarge = new MockMultipartFile("image", "huge.png", "image/png",
				new byte[5 * 1024 * 1024 + 1]);
		assertThatThrownBy(() -> projectService.addImage(owner, project.id(), tooLarge))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		MockMultipartFile png = new MockMultipartFile("image", "shot.png", "image/png", PNG_BYTES);
		assertThatThrownBy(() -> projectService.addImage(other, project.id(), png))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.FORBIDDEN);
	}

	@Test
	void deletesImagesFromStorageAndDatabase() {
		User owner = userService.syncGitHubProfile(900013L, "image-owner-delete", "Image Owner Delete",
				"https://github.com/image-owner-delete", null);
		ProjectResponse project = projectService.create(owner, new ProjectRequest("Delete Image Project",
				"Description", "https://github.com/image-owner-delete/delete-image", List.of("react")));

		MockMultipartFile png = new MockMultipartFile("image", "shot.png", "image/png", PNG_BYTES);
		ProjectImageResponse first = projectService.addImage(owner, project.id(), png);
		ProjectImageResponse second = projectService.addImage(owner, project.id(), png);
		String firstPath = "projects/" + project.id() + "/" + first.id() + ".png";
		String secondPath = "projects/" + project.id() + "/" + second.id() + ".png";

		projectService.removeImage(owner, project.id(), first.id());
		assertThat(storage.exists(firstPath)).isFalse();
		assertThat(storage.exists(secondPath)).isTrue();
		assertThat(projectService.findById(project.id()).images()).extracting(ProjectImageResponse::id)
			.containsExactly(second.id());

		assertThatThrownBy(() -> projectService.removeImage(owner, project.id(), first.id()))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.NOT_FOUND);

		projectService.delete(owner, project.id());
		assertThat(storage.exists(secondPath)).isFalse();
	}

}
