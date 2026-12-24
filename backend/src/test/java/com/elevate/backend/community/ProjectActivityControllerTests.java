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
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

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
class ProjectActivityControllerTests {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	@Autowired
	private ProjectSupportService supportService;

	private RequestPostProcessor anonymousVisitor(String ip, String userAgent) {
		return request -> {
			request.setRemoteAddr(ip);
			request.addHeader("User-Agent", userAgent);
			return request;
		};
	}

	@Test
	void recordsAnonymousActivityWithDuplicatePrevention() throws Exception {
		User owner = userService.syncGitHubProfile(910020L, "activity-http-owner", "HTTP Owner",
				"https://github.com/activity-http-owner", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("HTTP Activity", "Description",
						"https://github.com/activity-http-owner/http-activity", List.of("react")));

		mockMvc
			.perform(post("/api/projects/{id}/activity", project.id())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"VISIT\"}")
				.with(anonymousVisitor("198.51.100.7", "JUnitBrowser")))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.visits").value(1))
			.andExpect(jsonPath("$.githubClicks").value(0));

		// Same anonymous fingerprint on the same day does not add another visit.
		mockMvc
			.perform(post("/api/projects/{id}/activity", project.id())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"VISIT\"}")
				.with(anonymousVisitor("198.51.100.7", "JUnitBrowser")))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.visits").value(1));

		// A different fingerprint counts separately.
		mockMvc
			.perform(post("/api/projects/{id}/activity", project.id())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"VISIT\"}")
				.with(anonymousVisitor("198.51.100.8", "JUnitBrowser")))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.visits").value(2));

		mockMvc
			.perform(post("/api/projects/{id}/activity", project.id())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"GITHUB_CLICK\"}")
				.with(anonymousVisitor("198.51.100.7", "JUnitBrowser")))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.visits").value(2))
			.andExpect(jsonPath("$.githubClicks").value(1));

		mockMvc.perform(get("/api/projects/{id}", project.id()))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.activity.visits").value(2))
			.andExpect(jsonPath("$.activity.githubClicks").value(1));

		mockMvc.perform(get("/api/users/activity-http-owner"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.supportGiven").value(0))
			.andExpect(jsonPath("$.supportReceived").value(0));
	}

	@Test
	void recordsSignedInActivityAndUpdatesContributionStats() throws Exception {
		User owner = userService.syncGitHubProfile(910022L, "activity-http-owner-two", "HTTP Owner Two",
				"https://github.com/activity-http-owner-two", null);
		User visitor = userService.syncGitHubProfile(910023L, "activity-http-visitor", "HTTP Visitor",
				"https://github.com/activity-http-visitor", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("HTTP Activity Signed In", "Description",
						"https://github.com/activity-http-owner-two/http-activity-two", List.of("react")));

		UsernamePasswordAuthenticationToken visitorAuth = new UsernamePasswordAuthenticationToken(
				String.valueOf(visitor.getGithubId()), "n/a", List.of());

		mockMvc
			.perform(post("/api/projects/{id}/activity", project.id())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"VISIT\"}")
				.with(authentication(visitorAuth))
				.with(anonymousVisitor("198.51.100.20", "JUnitBrowser")))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.visits").value(1))
			.andExpect(jsonPath("$.githubClicks").value(0));

		mockMvc
			.perform(post("/api/projects/{id}/activity", project.id())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"VISIT\"}")
				.with(authentication(visitorAuth))
				.with(anonymousVisitor("198.51.100.21", "OtherBrowser")))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.visits").value(1));

		mockMvc
			.perform(post("/api/projects/{id}/activity", project.id())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"GITHUB_CLICK\"}")
				.with(authentication(visitorAuth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.visits").value(1))
			.andExpect(jsonPath("$.githubClicks").value(1));

		// Owners cannot inflate their own metrics.
		UsernamePasswordAuthenticationToken ownerAuth = new UsernamePasswordAuthenticationToken(
				String.valueOf(owner.getGithubId()), "n/a", List.of());
		mockMvc
			.perform(post("/api/projects/{id}/activity", project.id())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"VISIT\"}")
				.with(authentication(ownerAuth)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.visits").value(1))
			.andExpect(jsonPath("$.githubClicks").value(1));

		// Visits and clicks are measured activity, not support.
		mockMvc.perform(get("/api/users/activity-http-visitor"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.supportGiven").value(0))
			.andExpect(jsonPath("$.supportReceived").value(0));

		// Verified in-app stars and watches count as support.
		supportService.recordActive(visitor, project.id(), SupportType.STAR);
		supportService.recordActive(visitor, project.id(), SupportType.WATCH);

		mockMvc.perform(get("/api/users/activity-http-visitor"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.supportGiven").value(2))
			.andExpect(jsonPath("$.supportReceived").value(0));

		mockMvc.perform(get("/api/users/activity-http-owner-two"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.supportGiven").value(0))
			.andExpect(jsonPath("$.supportReceived").value(2));
	}

	@Test
	void rejectsInvalidActivityRequests() throws Exception {
		User owner = userService.syncGitHubProfile(910024L, "activity-http-owner-bad", "HTTP Owner Bad",
				"https://github.com/activity-http-owner-bad", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("HTTP Activity Bad", "Description",
						"https://github.com/activity-http-owner-bad/http-activity-bad", List.of("react")));

		mockMvc
			.perform(post("/api/projects/{id}/activity", project.id())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"LIKE\"}"))
			.andExpect(status().isBadRequest());

		mockMvc
			.perform(post("/api/projects/{id}/activity", project.id())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{}"))
			.andExpect(status().isBadRequest());

		mockMvc
			.perform(post("/api/projects/{id}/activity", UUID.randomUUID())
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"VISIT\"}"))
			.andExpect(status().isNotFound());
	}

}
