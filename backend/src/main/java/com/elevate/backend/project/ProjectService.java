package com.elevate.backend.project;

import com.elevate.backend.user.User;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class ProjectService {

	public static final int FREE_PROJECT_LIMIT = 1;

	private static final int MAX_TAG_LENGTH = 30;

	private final ProjectRepository projects;

	private final TagRepository tags;

	public ProjectService(ProjectRepository projects, TagRepository tags) {
		this.projects = projects;
		this.tags = tags;
	}

	@Transactional
	public ProjectResponse create(User owner, ProjectRequest request) {
		if (!owner.isPremium() && projects.countByOwner_Id(owner.getId()) >= FREE_PROJECT_LIMIT) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN,
					"Free accounts can share at most 1 project");
		}
		Links links = validateLinks(request.githubUrl(), request.instagramUrl());
		Set<Tag> projectTags = resolveTags(request.tags());

		Project project = new Project(owner);
		project.updateDetails(normalizeText(request.title()), normalizeText(request.description()), links.githubUrl(),
				links.instagramUrl(), projectTags);
		return ProjectResponse.from(projects.saveAndFlush(project));
	}

	@Transactional
	public ProjectResponse update(User owner, UUID projectId, ProjectRequest request) {
		Project project = requireOwnedProject(owner, projectId);
		Links links = validateLinks(request.githubUrl(), request.instagramUrl());
		Set<Tag> projectTags = resolveTags(request.tags());

		project.updateDetails(normalizeText(request.title()), normalizeText(request.description()), links.githubUrl(),
				links.instagramUrl(), projectTags);
		return ProjectResponse.from(projects.saveAndFlush(project));
	}

	@Transactional
	public void delete(User owner, UUID projectId) {
		Project project = requireOwnedProject(owner, projectId);
		projects.delete(project);
	}

	@Transactional(readOnly = true)
	public List<ProjectResponse> findAll() {
		return projects.findAllByOrderByCreatedAtDesc().stream().map(ProjectResponse::from).toList();
	}

	@Transactional(readOnly = true)
	public ProjectResponse findById(UUID projectId) {
		Project project = projects.findWithDetailsById(projectId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
		return ProjectResponse.from(project);
	}

	@Transactional(readOnly = true)
	public List<ProjectResponse> findByOwner(UUID ownerId) {
		return projects.findByOwner_IdOrderByCreatedAtDesc(ownerId).stream().map(ProjectResponse::from).toList();
	}

	private Project requireOwnedProject(User owner, UUID projectId) {
		Project project = projects.findWithDetailsById(projectId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
		if (!project.getOwner().getId().equals(owner.getId())) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not own this project");
		}
		return project;
	}

	private Set<Tag> resolveTags(List<String> rawTags) {
		Set<String> names = new LinkedHashSet<>();
		for (String rawTag : rawTags) {
			names.add(normalizeTag(rawTag));
			if (names.size() > 5) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A project can have at most 5 tags");
			}
		}

		Map<String, Tag> existing = tags.findByNameIn(names)
			.stream()
			.collect(Collectors.toMap(Tag::getName, Function.identity()));
		List<Tag> missing = new ArrayList<>();
		for (String name : names) {
			if (!existing.containsKey(name)) {
				missing.add(new Tag(name));
			}
		}
		if (!missing.isEmpty()) {
			tags.saveAll(missing).forEach(tag -> existing.put(tag.getName(), tag));
		}

		Set<Tag> result = new LinkedHashSet<>();
		for (String name : names) {
			result.add(existing.get(name));
		}
		return result;
	}

	private String normalizeTag(String rawTag) {
		String normalized = rawTag.trim()
			.toLowerCase(Locale.ROOT)
			.replaceAll("[^a-z0-9]+", "-")
			.replaceAll("^-+|-+$", "");
		if (normalized.isEmpty() || normalized.length() > MAX_TAG_LENGTH) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"Tags must contain letters or numbers and be at most 30 characters");
		}
		return normalized;
	}

	private Links validateLinks(String rawGithubUrl, String rawInstagramUrl) {
		String githubUrl = validateGithubUrl(rawGithubUrl);
		String instagramUrl = validateInstagramUrl(rawInstagramUrl);
		if (githubUrl == null && instagramUrl == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"A project needs at least a GitHub or Instagram link");
		}
		return new Links(githubUrl, instagramUrl);
	}

	private String validateGithubUrl(String rawUrl) {
		if (rawUrl == null || rawUrl.isBlank()) {
			return null;
		}
		URI uri = parseHttpUri(rawUrl, "GitHub");
		String host = uri.getHost().toLowerCase(Locale.ROOT);
		if (!host.equals("github.com") && !host.equals("www.github.com")) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "GitHub link must be a github.com URL");
		}
		List<String> pathSegments = pathSegments(uri);
		if (pathSegments.size() < 2) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"GitHub link must point to a repository (github.com/owner/repo)");
		}
		return rawUrl.trim();
	}

	private String validateInstagramUrl(String rawUrl) {
		if (rawUrl == null || rawUrl.isBlank()) {
			return null;
		}
		URI uri = parseHttpUri(rawUrl, "Instagram");
		String host = uri.getHost().toLowerCase(Locale.ROOT);
		if (!host.equals("instagram.com") && !host.equals("www.instagram.com")) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"Instagram link must be an instagram.com URL");
		}
		List<String> pathSegments = pathSegments(uri);
		if (pathSegments.isEmpty() || !Set.of("p", "reel", "reels", "tv").contains(pathSegments.get(0))) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"Instagram link must point to a post or reel");
		}
		return rawUrl.trim();
	}

	private URI parseHttpUri(String rawUrl, String label) {
		URI uri;
		try {
			uri = new URI(rawUrl.trim());
		}
		catch (URISyntaxException ex) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, label + " link is not a valid URL");
		}
		if (uri.getHost() == null || !("https".equalsIgnoreCase(uri.getScheme())
				|| "http".equalsIgnoreCase(uri.getScheme()))) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					label + " link must be a valid http(s) URL");
		}
		return uri;
	}

	private List<String> pathSegments(URI uri) {
		List<String> segments = new ArrayList<>();
		if (uri.getPath() == null) {
			return segments;
		}
		for (String segment : uri.getPath().split("/")) {
			if (!segment.isBlank()) {
				segments.add(segment);
			}
		}
		return segments;
	}

	private String normalizeText(String value) {
		return value.trim();
	}

	private record Links(String githubUrl, String instagramUrl) {
	}

}
