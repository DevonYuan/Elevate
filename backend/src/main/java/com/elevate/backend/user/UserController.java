package com.elevate.backend.user;

import com.elevate.backend.community.ProjectActivityService;
import com.elevate.backend.project.ProjectService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/users")
public class UserController {

		private final UserService users;

		private final ProjectService projects;

		private final ProjectActivityService activity;

		public UserController(UserService users, ProjectService projects, ProjectActivityService activity) {
				this.users = users;
				this.projects = projects;
				this.activity = activity;
		}

		@GetMapping("/{githubLogin}")
		public UserProfileResponse profile(@PathVariable String githubLogin) {
				User user = users.findByGitHubLogin(githubLogin)
						.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
				return UserProfileResponse.from(user, projects.findByOwner(user.getId()),
						activity.supportStatsFor(user.getId()));
	}

}
