package com.elevate.backend.community;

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

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class MemberAnalyticsControllerTests {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	@Autowired
	private ProjectActivityService activityService;

	@Autowired
	private ProjectSupportService supportService;

	@Autowired
	private InMemoryGitHubClient gitHubClient;

	@BeforeEach
	void resetClient() {
		gitHubClient.clear();
	}

	@Test
	void requiresAuthentication() throws Exception {
		mockMvc.perform(get("/api/me/analytics")).andExpect(status().isUnauthorized());
	}

	@Test
	void returnsAnalyticsForSignedInMember() throws Exception {
		User owner = userService.syncGitHubProfile(930050L, "analytics-http-owner", "Analytics HTTP Owner",
				"https://github.com/analytics-http-owner", null);
		gitHubClient.putOk("analytics-http-owner/demo", 7, 2, 4, "\"e\"");
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Analytics HTTP", "Description",
						"https://github.com/analytics-http-owner/demo", List.of("react")));
		User visitor = userService.syncGitHubProfile(930051L, "analytics-http-visitor", "Analytics HTTP Visitor",
				"https://github.com/analytics-http-visitor", null);
		activityService.record(visitor, project.id(), ActivityType.VISIT, "198.51.100.1", "UA");
		activityService.record(visitor, project.id(), ActivityType.GITHUB_CLICK, "198.51.100.1", "UA");
		supportService.recordActive(visitor, project.id(), SupportType.STAR);
		supportService.recordActive(visitor, project.id(), SupportType.WATCH);

		UsernamePasswordAuthenticationToken ownerAuth = new UsernamePasswordAuthenticationToken(
				String.valueOf(owner.getGithubId()), "n/a", List.of());

		mockMvc.perform(get("/api/me/analytics").with(authentication(ownerAuth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.days").value(14))
			.andExpect(jsonPath("$.daily.length()").value(14))
			.andExpect(jsonPath("$.totalVisits").value(1))
			.andExpect(jsonPath("$.totalGithubClicks").value(1))
			.andExpect(jsonPath("$.totalStars").value(7))
			.andExpect(jsonPath("$.totalForks").value(2))
			.andExpect(jsonPath("$.totalWatchers").value(4))
			.andExpect(jsonPath("$.supportGiven").value(0))
			.andExpect(jsonPath("$.supportReceived").value(2))
			.andExpect(jsonPath("$.projects.length()").value(1))
			.andExpect(jsonPath("$.projects[0].title").value("Analytics HTTP"))
			.andExpect(jsonPath("$.projects[0].visits").value(1))
			.andExpect(jsonPath("$.projects[0].stars").value(7))
			.andExpect(jsonPath("$.projects[0].watchers").value(4));

		mockMvc.perform(get("/api/me/analytics").param("days", "3").with(authentication(ownerAuth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.days").value(3))
			.andExpect(jsonPath("$.daily.length()").value(3));
	}

}
