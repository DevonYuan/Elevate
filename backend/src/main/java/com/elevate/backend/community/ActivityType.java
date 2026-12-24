package com.elevate.backend.community;

/**
 * On-platform activity measured by the app itself, as opposed to external metrics
 * (such as GitHub stars, forks or watchers) that come from other platforms.
 */
public enum ActivityType {

	/** A visitor opened the project's detail view. */
	VISIT,

	/** A visitor clicked the link to the project's GitHub repository. */
	GITHUB_CLICK

}
