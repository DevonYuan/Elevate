package com.elevate.backend.project;

import com.elevate.backend.user.User;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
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
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class ProjectService {

	public static final int FREE_PROJECT_LIMIT = 1;

	private static final int MAX_QUERY_LENGTH = 100;

	private static final int MAX_FILTER_TAGS = 5;

	private static final int MAX_PAGE_SIZE = 50;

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
		String githubUrl = validateGithubUrl(request.githubUrl());
		Set<Tag> projectTags = resolveTags(request.tags());

		Project project = new Project(owner);
		project.updateDetails(normalizeText(request.title()), normalizeText(request.description()), githubUrl,
				projectTags);
		return ProjectResponse.from(projects.saveAndFlush(project));
	}

	@Transactional
	public ProjectResponse update(User owner, UUID projectId, ProjectRequest request) {
		Project project = requireOwnedProject(owner, projectId);
		String githubUrl = validateGithubUrl(request.githubUrl());
		Set<Tag> projectTags = resolveTags(request.tags());

		project.updateDetails(normalizeText(request.title()), normalizeText(request.description()), githubUrl,
				projectTags);
		return ProjectResponse.from(projects.saveAndFlush(project));
	}

	@Transactional
	public void delete(User owner, UUID projectId) {
		Project project = requireOwnedProject(owner, projectId);
		projects.delete(project);
	}

	@Transactional(readOnly = true)
	public ProjectFeedResponse search(String query, List<String> rawTags, int page, int size) {
		String normalizedQuery = normalizeQuery(query);
		List<String> tagNames = normalizeFilterTags(rawTags);
		int safePage = Math.max(0, page);
		int safeSize = Math.max(1, Math.min(size, MAX_PAGE_SIZE));

		Page<Project> matches = projects.findAll(ProjectSpecifications.feedCriteria(normalizedQuery, tagNames),
				PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt")));
		List<UUID> ids = matches.getContent().stream().map(Project::getId).toList();
		Map<UUID, Project> byId = ids.isEmpty() ? Map.of()
				: projects.findWithDetailsByIdIn(ids)
					.stream()
					.collect(Collectors.toMap(Project::getId, project -> project));
		List<ProjectResponse> items = ids.stream()
			.map(byId::get)
			.filter(Objects::nonNull)
			.map(ProjectResponse::from)
			.toList();
		return new ProjectFeedResponse(items, matches.getNumber(), matches.getSize(), matches.getTotalElements(),
				matches.hasNext());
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

	private String normalizeQuery(String query) {
		if (query == null) {
			return "";
		}
		String trimmed = query.trim();
		return trimmed.length() > MAX_QUERY_LENGTH ? trimmed.substring(0, MAX_QUERY_LENGTH) : trimmed;
	}

	private List<String> normalizeFilterTags(List<String> rawTags) {
		if (rawTags == null) {
			return List.of();
		}
		Set<String> names = new LinkedHashSet<>();
		for (String rawTag : rawTags) {
			if (rawTag == null) {
				continue;
			}
			for (String part : rawTag.split(",")) {
				String normalized = part.trim().toLowerCase(Locale.ROOT);
				if (!normalized.isEmpty()) {
					names.add(normalized);
				}
			}
		}
		if (names.size() > MAX_FILTER_TAGS) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"At most " + MAX_FILTER_TAGS + " tags can be used to filter");
		}
		return List.copyOf(names);
	}

	private Set<Tag> resolveTags(List<String> rawTags) {
		Set<String> names = new LinkedHashSet<>();
		for (String rawTag : rawTags) {
			String normalized = rawTag.trim().toLowerCase(Locale.ROOT);
			if (normalized.isEmpty()) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tag names cannot be blank");
			}
			names.add(normalized);
			if (names.size() > 5) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A project can have at most 5 tags");
			}
		}

		List<Tag> found = tags.findByNameIn(names);
		Set<String> foundNames = found.stream().map(Tag::getName).collect(Collectors.toSet());
		List<String> unknown = names.stream().filter(name -> !foundNames.contains(name)).toList();
		if (!unknown.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"Unknown tags: " + String.join(", ", unknown) + ". Pick tags from the predefined library.");
		}
		return new LinkedHashSet<>(found);
	}

	private String validateGithubUrl(String rawUrl) {
		if (rawUrl == null || rawUrl.isBlank()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A GitHub repository link is required");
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

}
