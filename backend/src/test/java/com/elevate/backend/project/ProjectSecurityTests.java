package com.elevate.backend.project;

import com.elevate.backend.TestcontainersConfiguration;
import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ProjectSecurityTests {

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private ProjectService projectService;

	@Autowired
	private UserService userService;

	private UsernamePasswordAuthenticationToken authFor(User user) {
		return new UsernamePasswordAuthenticationToken(String.valueOf(user.getGithubId()), "n/a", List.of());
	}

	private String projectBody(String title, String url) {
		return "{\"title\":\"" + title + "\",\"description\":\"Description\",\"githubUrl\":\"" + url
				+ "\",\"tags\":[\"react\"]}";
	}

	@Test
	void publicEndpointsAreReadableWithoutAuthentication() throws Exception {
		User owner = userService.syncGitHubProfile(930080L, "security-owner", "Security Owner",
				"https://github.com/security-owner", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Public Project", "Description",
						"https://github.com/security-owner/public", List.of("react")));

		mockMvc.perform(get("/api/projects")).andExpect(status().isOk());
		mockMvc.perform(get("/api/projects/{id}", project.id())).andExpect(status().isOk());
		mockMvc.perform(get("/api/users/security-owner")).andExpect(status().isOk());
		mockMvc.perform(get("/api/tags").param("q", "react")).andExpect(status().isOk());
	}

	@Test
	void mutationsRequireAuthentication() throws Exception {
		User owner = userService.syncGitHubProfile(930081L, "security-owner-two", "Security Owner Two",
				"https://github.com/security-owner-two", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Secure Project", "Description",
						"https://github.com/security-owner-two/secure", List.of("react")));
		MockMultipartFile image = new MockMultipartFile("image", "shot.png", "image/png",
				new byte[] { (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1 });

		mockMvc
			.perform(post("/api/projects").contentType(MediaType.APPLICATION_JSON)
				.content(projectBody("Unauthorized", "https://github.com/security-owner-two/unauthorized")))
			.andExpect(status().isUnauthorized());
		mockMvc
			.perform(put("/api/projects/{id}", project.id()).contentType(MediaType.APPLICATION_JSON)
				.content(projectBody("Renamed", "https://github.com/security-owner-two/secure")))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(delete("/api/projects/{id}", project.id())).andExpect(status().isUnauthorized());
		mockMvc.perform(multipart("/api/projects/{id}/images", project.id()).file(image))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(delete("/api/projects/{id}/images/{imageId}", project.id(), UUID.randomUUID()))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(post("/api/projects/{id}/github/refresh", project.id()))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(put("/api/projects/{id}/github/star", project.id()))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(delete("/api/projects/{id}/github/star", project.id()))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(put("/api/projects/{id}/github/watch", project.id()))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(delete("/api/projects/{id}/github/watch", project.id()))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(get("/api/projects/{id}/github/support-status", project.id()))
			.andExpect(status().isUnauthorized());
		mockMvc.perform(get("/api/me/analytics")).andExpect(status().isUnauthorized());
	}

	@Test
	void onlyOwnerCanModifyProject() throws Exception {
		User owner = userService.syncGitHubProfile(930082L, "security-owner-three", "Security Owner Three",
				"https://github.com/security-owner-three", null);
		User other = userService.syncGitHubProfile(930083L, "security-other", "Security Other",
				"https://github.com/security-other", null);
		ProjectResponse project = projectService.create(owner,
				new ProjectRequest("Owner Project", "Description",
						"https://github.com/security-owner-three/app", List.of("react")));
		MockMultipartFile image = new MockMultipartFile("image", "shot.png", "image/png",
				new byte[] { (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1 });

		UsernamePasswordAuthenticationToken otherAuth = authFor(other);
		mockMvc
			.perform(put("/api/projects/{id}", project.id()).contentType(MediaType.APPLICATION_JSON)
				.content(projectBody("Renamed", "https://github.com/security-owner-three/app"))
				.with(authentication(otherAuth)))
			.andExpect(status().isForbidden());
		mockMvc.perform(delete("/api/projects/{id}", project.id()).with(authentication(otherAuth)))
			.andExpect(status().isForbidden());
		mockMvc.perform(multipart("/api/projects/{id}/images", project.id()).file(image)
			.with(authentication(otherAuth))).andExpect(status().isForbidden());

		UsernamePasswordAuthenticationToken ownerAuth = authFor(owner);
		mockMvc
			.perform(put("/api/projects/{id}", project.id()).contentType(MediaType.APPLICATION_JSON)
				.content(projectBody("Renamed", "https://github.com/security-owner-three/app"))
				.with(authentication(ownerAuth)))
			.andExpect(status().isOk());
	}

}
