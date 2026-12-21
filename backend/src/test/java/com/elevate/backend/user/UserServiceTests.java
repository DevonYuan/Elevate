package com.elevate.backend.user;

import com.elevate.backend.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class UserServiceTests {

	@Autowired
	private UserService userService;

	@Autowired
	private UserRepository userRepository;

	@Test
	void syncGitHubProfileCreatesAndUpdatesUser() {
		User created = userService.syncGitHubProfile(12345L, "octocat", "The Octocat",
				"https://github.com/octocat", "https://avatars.githubusercontent.com/u/12345");
		assertThat(created.getId()).isNotNull();
		assertThat(created.getGithubLogin()).isEqualTo("octocat");

		User updated = userService.syncGitHubProfile(12345L, "octocat-renamed", "Octo Cat",
				"https://github.com/octocat-renamed", "https://avatars.githubusercontent.com/u/12345?v=4");
		assertThat(updated.getId()).isEqualTo(created.getId());
		assertThat(updated.getGithubLogin()).isEqualTo("octocat-renamed");
		assertThat(updated.getDisplayName()).isEqualTo("Octo Cat");
		assertThat(userRepository.findByGithubId(12345L)).isPresent();
	}

}
