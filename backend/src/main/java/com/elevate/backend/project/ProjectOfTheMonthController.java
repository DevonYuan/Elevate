package com.elevate.backend.project;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/projects/project-of-the-month")
public class ProjectOfTheMonthController {

	private final ProjectOfTheMonthService projectOfTheMonth;

	public ProjectOfTheMonthController(ProjectOfTheMonthService projectOfTheMonth) {
		this.projectOfTheMonth = projectOfTheMonth;
	}

	/**
	 * Current month's featured project (public): the project with the most GitHub
	 * stars gained in the current UTC month. Returns a {@code null} project when no
	 * project has gained stars this month yet.
	 */
	@GetMapping
	public ProjectOfTheMonthResponse current() {
		return projectOfTheMonth.current();
	}

}
