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
				"https://github.com/builder-one/my-app", null,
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
		ProjectRequest request = new ProjectRequest("First", "Description", "https://github.com/builder-two/first",
				null, List.of("java"));

		projectService.create(owner, request);

		assertThatThrownBy(() -> projectService.create(owner, request))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.FORBIDDEN);

		User managed = userRepository.findById(owner.getId()).orElseThrow();
		managed.setPremium(true);
		userRepository.save(managed);

		ProjectRequest second = new ProjectRequest("Second", "Description", null,
				"https://www.instagram.com/p/abc123/", List.of("react"));
		ProjectResponse created = projectService.create(managed, second);
		assertThat(created.title()).isEqualTo("Second");
	}

	@Test
	void onlyOwnerCanUpdateOrDelete() {
		User owner = userService.syncGitHubProfile(900003L, "builder-three", "Builder Three",
				"https://github.com/builder-three", null);
		User other = userService.syncGitHubProfile(900004L, "builder-four", "Builder Four",
				"https://github.com/builder-four", null);
		ProjectResponse project = projectService.create(owner, new ProjectRequest("Mine", "Description",
				"https://github.com/builder-three/mine", null, List.of("go")));

		ProjectRequest update = new ProjectRequest("Updated", "New description",
				"https://github.com/builder-three/mine", "https://instagram.com/reel/xyz/", List.of("go", "docker"));

		assertThatThrownBy(() -> projectService.update(other, project.id(), update))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.FORBIDDEN);
		assertThatThrownBy(() -> projectService.delete(other, project.id()))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.FORBIDDEN);

		ProjectResponse updated = projectService.update(owner, project.id(), update);
		assertThat(updated.title()).isEqualTo("Updated");
		assertThat(updated.instagramUrl()).isEqualTo("https://instagram.com/reel/xyz/");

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
				new ProjectRequest("Bad", "Description", "https://example.com/foo/bar", null, List.of("java"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		assertThatThrownBy(() -> projectService.create(owner,
				new ProjectRequest("Bad", "Description", "https://github.com/only-owner", null, List.of("java"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		assertThatThrownBy(() -> projectService.create(owner,
				new ProjectRequest("Bad", "Description", null, "https://instagram.com/builder-five", List.of("java"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		assertThatThrownBy(() -> projectService.create(owner,
				new ProjectRequest("Bad", "Description", null, null, List.of("java"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);

		assertThatThrownBy(() -> projectService.create(owner,
				new ProjectRequest("Bad", "Description", "https://github.com/builder-five/bad", null,
						List.of("not-a-real-tag-xyz"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);
	}

	@Test
	void listsProjectsNewestFirstAndByOwner() {
		User owner = userService.syncGitHubProfile(900006L, "builder-six", "Builder Six",
				"https://github.com/builder-six", null);
		ProjectResponse created = projectService.create(owner, new ProjectRequest("Listed", "Description",
				"https://github.com/builder-six/listed", null, List.of("kotlin")));

		assertThat(projectService.findAll()).extracting(ProjectResponse::id).contains(created.id());
		assertThat(projectService.findByOwner(owner.getId())).extracting(ProjectResponse::id)
			.containsExactly(created.id());
		assertThat(projectService.findById(created.id()).title()).isEqualTo("Listed");

		UUID missing = UUID.randomUUID();
		assertThatThrownBy(() -> projectService.findById(missing))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.NOT_FOUND);
	}

}
