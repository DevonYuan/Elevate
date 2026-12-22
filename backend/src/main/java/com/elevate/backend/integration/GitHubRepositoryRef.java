package com.elevate.backend.integration;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * A GitHub repository reference parsed from a project's github.com URL.
 */
public record GitHubRepositoryRef(String owner, String repo) {

	public String fullName() {
		return owner + "/" + repo;
	}

	/**
	 * Cache key: GitHub repository names are case-insensitive, so the cache uses a
	 * lower-cased "owner/repo" slug.
	 */
	public String cacheKey() {
		return fullName().toLowerCase(Locale.ROOT);
	}

	public static Optional<GitHubRepositoryRef> parse(String githubUrl) {
		if (githubUrl == null || githubUrl.isBlank()) {
			return Optional.empty();
		}
		URI uri;
		try {
			uri = new URI(githubUrl.trim());
		}
		catch (URISyntaxException ex) {
			return Optional.empty();
		}
		if (uri.getHost() == null) {
			return Optional.empty();
		}
		String host = uri.getHost().toLowerCase(Locale.ROOT);
		if (!host.equals("github.com") && !host.equals("www.github.com")) {
			return Optional.empty();
		}
		if (uri.getPath() == null) {
			return Optional.empty();
		}
		List<String> segments = Arrays.stream(uri.getPath().split("/")).filter(s -> !s.isBlank()).toList();
		if (segments.size() < 2) {
			return Optional.empty();
		}
		String owner = segments.get(0);
		String repo = segments.get(1);
		if (repo.toLowerCase(Locale.ROOT).endsWith(".git")) {
			repo = repo.substring(0, repo.length() - 4);
		}
		if (repo.isBlank()) {
			return Optional.empty();
		}
		return Optional.of(new GitHubRepositoryRef(owner, repo));
	}

}
