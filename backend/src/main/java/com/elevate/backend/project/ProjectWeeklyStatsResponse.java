package com.elevate.backend.project;

import java.util.List;

/**
 * Public weekly project-sharing summary for the current UTC calendar week
 * (Monday to Sunday): how many projects were shared in total and per day.
 */
public record ProjectWeeklyStatsResponse(String weekStart, int newProjects, List<Day> days) {

	public record Day(String date, String label, int count) {
	}

}
