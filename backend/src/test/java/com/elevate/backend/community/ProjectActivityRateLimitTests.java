package com.elevate.backend.community;

import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.project.ProjectRequest;
import com.elevate.backend.project.ProjectResponse;
import com.elevate.backend.project.ProjectService;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import java.util.List;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = "app.rate-limit.activity-per-minute=2")
@AutoConfigureMockMvc
class ProjectActivityRateLimitTests {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	private RequestPostProcessor visitorFrom(String ip) {
		return request -> {
			request.setRemoteAddr(ip);
			request.addHeader("User-Agent", "RateLimitTest");
			return request;
		};
	}

	@Test
	void rejectsActivityRequestsBeyondPerIpLimit() throws Exception {
		User owner = userService.syncGitHubProfile(930060L, "activity-rate-owner", "Activity Rate Owner",
				"https://github.com/activity-rate-owner", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Rate Activity", "Description",
						"https://github.com/activity-rate-owner/app", List.of("react")));

		mockMvc.perform(post("/api/projects/{id}/activity", project.id())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"type\":\"VISIT\"}")
			.with(visitorFrom("203.0.113.200")))
			.andExpect(status().isOk());
		mockMvc.perform(post("/api/projects/{id}/activity", project.id())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"type\":\"VISIT\"}")
			.with(visitorFrom("203.0.113.200")))
			.andExpect(status().isOk());
		mockMvc.perform(post("/api/projects/{id}/activity", project.id())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"type\":\"GITHUB_CLICK\"}")
			.with(visitorFrom("203.0.113.200")))
			.andExpect(status().isTooManyRequests());

		// A different IP has its own allowance.
		mockMvc.perform(post("/api/projects/{id}/activity", project.id())
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"type\":\"VISIT\"}")
			.with(visitorFrom("203.0.113.201")))
			.andExpect(status().isOk());
	}

}
