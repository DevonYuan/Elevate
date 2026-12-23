package com.elevate.backend.project;

import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ProjectModerationTests {

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	@Test
	void rejectsAbusiveAndSpammyProjectText() {
		User owner = userService.syncGitHubProfile(930070L, "moderation-owner", "Moderation Owner",
				"https://github.com/moderation-owner", null);
		String url = "https://github.com/moderation-owner/app";

		assertRejected(owner, new ProjectRequest("My App", "This is shit", url, List.of("react")));
		// Zero-width characters cannot be used to evade the blocked-term check.
		assertRejected(owner, new ProjectRequest("f\u200Buck this", "Description", url, List.of("react")));
		assertRejected(owner, new ProjectRequest("My App", "aaaaaaaaaaaa spam", url, List.of("react")));
		assertRejected(owner, new ProjectRequest("My App",
				"https://a.example https://b.example https://c.example https://d.example", url, List.of("react")));
		assertRejected(owner, new ProjectRequest("My App", "Bad\u0007control", url, List.of("react")));

		ProjectResponse created = projectService.create(owner, new ProjectRequest("Fine App",
				"A helpful project with one link https://example.com", url, List.of("react")));
		assertThat(created.title()).isEqualTo("Fine App");

		assertThatThrownBy(() -> projectService.update(owner, created.id(),
				new ProjectRequest("Fine App", "now with shit words", url, List.of("react"))))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);
		assertThat(projectService.findById(created.id()).description())
			.isEqualTo("A helpful project with one link https://example.com");
	}

	private void assertRejected(User owner, ProjectRequest request) {
		assertThatThrownBy(() -> projectService.create(owner, request))
			.isInstanceOf(ResponseStatusException.class)
			.hasFieldOrPropertyWithValue("statusCode", HttpStatus.BAD_REQUEST);
	}

}
