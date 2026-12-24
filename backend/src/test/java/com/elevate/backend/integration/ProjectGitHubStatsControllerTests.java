package com.elevate.backend.integration;

import com.elevate.backend.InMemoryGitHubClient;
import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.project.ProjectRequest;
import com.elevate.backend.project.ProjectResponse;
import com.elevate.backend.project.ProjectService;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ProjectGitHubStatsControllerTests {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	@Autowired
	private InMemoryGitHubClient gitHubClient;

	@BeforeEach
	void resetClient() {
		gitHubClient.clear();
	}

	@Test
	void exposesStatsOnProjectAndRequiresAuthenticationToRefresh() throws Exception {
		gitHubClient.putSequence("stats-http-owner/demo", GitHubClient.FetchResult.ok(12, 3, 2, "e1"),
				GitHubClient.FetchResult.ok(15, 4, 6, "e2"));
		User owner = userService.syncGitHubProfile(920020L, "stats-http-owner", "Stats HTTP Owner",
				"https://github.com/stats-http-owner", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Stats HTTP", "Description",
						"https://github.com/stats-http-owner/demo", List.of("react")));

		mockMvc.perform(get("/api/projects/{id}", project.id()))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.githubStats.repository").value("stats-http-owner/demo"))
			.andExpect(jsonPath("$.githubStats.stars").value(12))
			.andExpect(jsonPath("$.githubStats.forks").value(3))
			.andExpect(jsonPath("$.githubStats.watchers").value(2));

		mockMvc.perform(post("/api/projects/{id}/github/refresh", project.id()))
			.andExpect(status().isUnauthorized());

		UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
				String.valueOf(owner.getGithubId()), "n/a", List.of());
		mockMvc.perform(post("/api/projects/{id}/github/refresh", project.id()).with(authentication(auth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.githubStats.stars").value(15))
			.andExpect(jsonPath("$.githubStats.forks").value(4))
			.andExpect(jsonPath("$.githubStats.watchers").value(6));

		mockMvc.perform(post("/api/projects/{id}/github/refresh", UUID.randomUUID()).with(authentication(auth)))
			.andExpect(status().isNotFound());
	}

}
