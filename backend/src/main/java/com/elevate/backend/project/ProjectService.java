package com.elevate.backend.project;

import com.elevate.backend.community.ProjectActivityService;
import com.elevate.backend.community.ProjectActivitySummary;
import com.elevate.backend.integration.GitHubClient;
import com.elevate.backend.integration.GitHubRepositoryMonthlyStars;
import com.elevate.backend.integration.GitHubRepositoryMonthlyStarsRepository;
import com.elevate.backend.integration.GitHubRepositoryRef;
import com.elevate.backend.integration.GitHubRepositoryStats;
import com.elevate.backend.integration.GitHubStatsService;
import com.elevate.backend.user.User;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.TextStyle;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

@Service
public class ProjectService {

	public static final int FREE_PROJECT_LIMIT = 1;

	private static final Logger log = LoggerFactory.getLogger(ProjectService.class);

	private static final int MAX_QUERY_LENGTH = 100;

	private static final int MAX_FILTER_TAGS = 5;

	private static final int MAX_PAGE_SIZE = 50;

	private static final int MAX_IMAGES_PER_PROJECT = 3;

	private static final long MAX_IMAGE_BYTES = 5L * 1024 * 1024;

	private static final byte[] JPEG_SIGNATURE = { (byte) 0xFF, (byte) 0xD8, (byte) 0xFF };

	private static final byte[] PNG_SIGNATURE = { (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };

	private static final byte[] GIF87_SIGNATURE = "GIF87a".getBytes(StandardCharsets.US_ASCII);

	private static final byte[] GIF89_SIGNATURE = "GIF89a".getBytes(StandardCharsets.US_ASCII);

	private static final byte[] RIFF_SIGNATURE = "RIFF".getBytes(StandardCharsets.US_ASCII);

	private static final byte[] WEBP_SIGNATURE = "WEBP".getBytes(StandardCharsets.US_ASCII);

	private final ProjectRepository projects;

	private final TagRepository tags;

	private final StorageService storage;

	private final ProjectActivityService activity;

	private final GitHubStatsService githubStats;

	private final GitHubRepositoryMonthlyStarsRepository monthlyStars;

	private final ProjectContentModeration moderation;

	public ProjectService(ProjectRepository projects, TagRepository tags, StorageService storage,
			ProjectActivityService activity, GitHubStatsService githubStats,
			GitHubRepositoryMonthlyStarsRepository monthlyStars, ProjectContentModeration moderation) {
		this.projects = projects;
		this.tags = tags;
		this.storage = storage;
		this.activity = activity;
		this.githubStats = githubStats;
		this.monthlyStars = monthlyStars;
		this.moderation = moderation;
	}

	@Transactional
	public ProjectResponse create(User owner, ProjectRequest request) {
		if (!owner.isPremium() && projects.countByOwner_Id(owner.getId()) >= FREE_PROJECT_LIMIT) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN,
					"Free accounts can share at most 1 project");
		}
		String githubUrl = validateGithubUrl(request.githubUrl());
		Set<Tag> projectTags = resolveTags(request.tags());
		String title = normalizeText(request.title());
		String description = normalizeText(request.description());
		moderation.validate(title, description);

		Project project = new Project(owner);
		project.updateDetails(title, description, githubUrl, projectTags);
		return toResponse(projects.saveAndFlush(project));
	}

	@Transactional
	public ProjectResponse update(User owner, UUID projectId, ProjectRequest request) {
		Project project = requireOwnedProject(owner, projectId);
		String githubUrl = validateGithubUrl(request.githubUrl());
		Set<Tag> projectTags = resolveTags(request.tags());
		String title = normalizeText(request.title());
		String description = normalizeText(request.description());
		moderation.validate(title, description);

		project.updateDetails(title, description, githubUrl, projectTags);
		return toResponse(projects.saveAndFlush(project));
	}

	@Transactional
	public void delete(User owner, UUID projectId) {
		Project project = requireOwnedProject(owner, projectId);
		List<String> imagePaths = project.getImages()
			.stream()
			.map(ProjectImage::getStoragePath)
			.toList();
		projects.delete(project);
		projects.flush();
		imagePaths.forEach(storage::delete);
	}

	@Transactional(readOnly = true)
	public ProjectFeedResponse search(String query, List<String> rawTags, int page, int size) {
		return search(query, rawTags, "recent", page, size);
	}

	@Transactional(readOnly = true)
	public ProjectFeedResponse search(String query, List<String> rawTags, String sort, int page, int size) {
		String normalizedQuery = normalizeQuery(query);
		List<String> tagNames = normalizeFilterTags(rawTags);
		int safePage = Math.max(0, page);
		int safeSize = Math.max(1, Math.min(size, MAX_PAGE_SIZE));
		String normalizedSort = normalizeSort(sort);

		if ("trending".equals(normalizedSort)) {
			return searchTrending(normalizedQuery, tagNames, safePage, safeSize);
		}

		Sort ordering = "updated".equals(normalizedSort)
				? Sort.by(Sort.Order.desc("updatedAt"), Sort.Order.desc("createdAt"))
				: Sort.by(Sort.Order.desc("createdAt"));
		Page<Project> matches = projects.findAll(ProjectSpecifications.feedCriteria(normalizedQuery, tagNames),
				PageRequest.of(safePage, safeSize, ordering));
		List<UUID> ids = matches.getContent().stream().map(Project::getId).toList();
		Map<UUID, Project> byId = ids.isEmpty() ? Map.of()
				: projects.findWithDetailsByIdIn(ids)
					.stream()
					.collect(Collectors.toMap(Project::getId, project -> project));
		Map<UUID, ProjectActivitySummary> activityCounts = activity.countsForProjects(ids);
		List<Project> matched = ids.stream().map(byId::get).filter(Objects::nonNull).toList();
		Map<UUID, GitHubRepositoryStats> statsByProject = githubStatsFor(matched, false);
		Map<UUID, Integer> monthlyStarsByProject = monthlyStarsForCurrentMonth(matched);
		List<ProjectResponse> items = ids.stream()
			.map(byId::get)
			.filter(Objects::nonNull)
			.map(project -> toResponse(project,
					activityCounts.getOrDefault(project.getId(), ProjectActivitySummary.EMPTY),
					statsByProject.get(project.getId()),
					monthlyStarsByProject.getOrDefault(project.getId(), 0)))
			.toList();
		return new ProjectFeedResponse(items, matches.getNumber(), matches.getSize(), matches.getTotalElements(),
				matches.hasNext());
	}

	/**
	 * Trending feed: projects ordered by the GitHub stars they gained in the
	 * current UTC month (most first). Ties break by newest project.
	 */
	private ProjectFeedResponse searchTrending(String normalizedQuery, List<String> tagNames, int safePage,
			int safeSize) {
		List<Project> allMatches = projects.findAll(ProjectSpecifications.feedCriteria(normalizedQuery, tagNames),
				Sort.by(Sort.Order.desc("createdAt")));
		List<UUID> allIds = allMatches.stream().map(Project::getId).toList();
		Map<UUID, Project> byId = allIds.isEmpty() ? Map.of()
				: projects.findWithDetailsByIdIn(allIds)
					.stream()
					.collect(Collectors.toMap(Project::getId, project -> project));
		List<Project> matchedAll = allIds.stream().map(byId::get).filter(Objects::nonNull).toList();
		Map<UUID, Integer> monthlyStarsAll = monthlyStarsForCurrentMonth(matchedAll);
		List<Project> ranked = new ArrayList<>(matchedAll);
		ranked.sort(Comparator
			.comparingInt((Project project) -> monthlyStarsAll.getOrDefault(project.getId(), 0))
			.reversed()
			.thenComparing(Project::getCreatedAt, Comparator.reverseOrder()));

		long total = ranked.size();
		int from = Math.min(ranked.size(), safePage * safeSize);
		int to = Math.min(ranked.size(), from + safeSize);
		List<Project> pageProjects = from >= to ? List.of() : ranked.subList(from, to);
		List<UUID> ids = pageProjects.stream().map(Project::getId).toList();
		Map<UUID, ProjectActivitySummary> activityCounts = activity.countsForProjects(ids);
		Map<UUID, GitHubRepositoryStats> statsByProject = githubStatsFor(pageProjects, false);
		List<ProjectResponse> items = pageProjects.stream()
			.map(project -> toResponse(project,
					activityCounts.getOrDefault(project.getId(), ProjectActivitySummary.EMPTY),
					statsByProject.get(project.getId()),
					monthlyStarsAll.getOrDefault(project.getId(), 0)))
			.toList();
		return new ProjectFeedResponse(items, safePage, safeSize, total, to < total);
	}

	/**
	 * Public weekly stats: how many projects were shared during the current UTC
	 * calendar week (Monday to Sunday), broken down per day.
	 */
	@Transactional(readOnly = true)
	public ProjectWeeklyStatsResponse weeklyStats() {
		ZoneOffset utc = ZoneOffset.UTC;
		LocalDate today = LocalDate.now(utc);
		LocalDate weekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
		Instant since = weekStart.atStartOfDay(utc).toInstant();
		List<Instant> created = projects.findCreatedAtSince(since);
		Map<LocalDate, Integer> countsByDay = new HashMap<>();
		for (Instant createdAt : created) {
			if (createdAt == null) {
				continue;
			}
			LocalDate date = createdAt.atZone(utc).toLocalDate();
			countsByDay.merge(date, 1, Integer::sum);
		}
		List<ProjectWeeklyStatsResponse.Day> days = IntStream.range(0, 7)
			.mapToObj(offset -> {
				LocalDate date = weekStart.plusDays(offset);
				String label = date.getDayOfWeek()
					.getDisplayName(TextStyle.SHORT, Locale.ENGLISH)
					.toUpperCase(Locale.ROOT);
				return new ProjectWeeklyStatsResponse.Day(date.toString(), label,
						countsByDay.getOrDefault(date, 0));
			})
			.toList();
		return new ProjectWeeklyStatsResponse(weekStart.toString(), created.size(), days);
	}

	private String normalizeSort(String sort) {
		if (sort == null) {
			return "recent";
		}
		String normalized = sort.trim().toLowerCase(Locale.ROOT);
		if ("trending".equals(normalized) || "updated".equals(normalized)) {
			return normalized;
		}
		return "recent";
	}

	private Map<UUID, Integer> monthlyStarsForCurrentMonth(Collection<Project> projects) {
		if (projects == null || projects.isEmpty()) {
			return Map.of();
		}
		String month = ProjectOfTheMonthService.currentMonth();
		Map<String, Integer> byRepository = new HashMap<>();
		for (GitHubRepositoryMonthlyStars row : monthlyStars
			.findByMonthOrderByStarsReceivedDescUpdatedAtDesc(month)) {
			byRepository.put(row.getRepositoryFullName(), row.getStarsReceived());
		}
		if (byRepository.isEmpty()) {
			return Map.of();
		}
		Map<UUID, Integer> result = new HashMap<>();
		for (Project project : projects) {
			GitHubRepositoryRef.parse(project.getGithubUrl())
				.map(GitHubRepositoryRef::cacheKey)
				.map(byRepository::get)
				.filter(stars -> stars != null && stars > 0)
				.ifPresent(stars -> result.put(project.getId(), stars));
		}
		return result;
	}

	@Transactional(readOnly = true)
	public ProjectResponse findById(UUID projectId) {
		Project project = projects.findWithDetailsById(projectId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
		return toResponse(project);
	}

	@Transactional(readOnly = true)
	public String githubUrlFor(UUID projectId) {
		return projects.findById(projectId)
			.map(Project::getGithubUrl)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
	}

	@Transactional(readOnly = true)
	public List<ProjectResponse> findByOwner(UUID ownerId) {
		List<Project> owned = projects.findByOwner_IdOrderByCreatedAtDesc(ownerId);
		Map<UUID, ProjectActivitySummary> activityCounts = activity
			.countsForProjects(owned.stream().map(Project::getId).toList());
		Map<UUID, GitHubRepositoryStats> statsByProject = githubStatsFor(owned, false);
		return owned.stream()
			.map(project -> toResponse(project,
					activityCounts.getOrDefault(project.getId(), ProjectActivitySummary.EMPTY),
					statsByProject.get(project.getId())))
			.toList();
	}

	/**
	 * Force-refresh the cached GitHub statistics for a project and return the updated
	 * project.
	 */
	@Transactional(readOnly = true)
	public ProjectResponse refreshGitHubStats(UUID projectId) {
		Project project = projects.findWithDetailsById(projectId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
		Map<UUID, GitHubRepositoryStats> statsByProject = githubStatsFor(List.of(project), true);
		return toResponse(project, activity.countsForProject(projectId), statsByProject.get(projectId));
	}

	@Transactional
	public ProjectImageResponse addImage(User owner, UUID projectId, MultipartFile image) {
		Project project = requireOwnedProject(owner, projectId);
		if (project.getImages().size() >= MAX_IMAGES_PER_PROJECT) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"A project can have at most " + MAX_IMAGES_PER_PROJECT + " images");
		}
		if (image == null || image.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Image file is required");
		}
		if (image.getSize() > MAX_IMAGE_BYTES) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Images must be 5 MB or smaller");
		}
		byte[] data;
		try {
			data = image.getBytes();
		}
		catch (IOException ex) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unable to read image");
		}
		String extension = detectImageExtension(data);
		if (extension == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"Only JPEG, PNG, WEBP, or GIF images are allowed");
		}
		String contentType = switch (extension) {
			case "jpg" -> "image/jpeg";
			case "png" -> "image/png";
			case "webp" -> "image/webp";
			case "gif" -> "image/gif";
			default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported image type");
		};
		UUID imageId = UUID.randomUUID();
		String path = "projects/" + projectId + "/" + imageId + "." + extension;
		try {
			storage.upload(path, data, contentType);
		}
		catch (RuntimeException ex) {
			log.warn("Unable to upload image for project {}: {}", projectId, ex.getMessage());
			throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Unable to upload image");
		}

		ProjectImage projectImage = new ProjectImage(imageId, project, path, contentType, data.length);
		project.getImages().add(projectImage);
		try {
			projects.saveAndFlush(project);
		}
		catch (RuntimeException ex) {
			storage.delete(path);
			throw ex;
		}
		return ProjectImageResponse.from(projectImage, storage.publicUrl(path));
	}

	@Transactional
	public void removeImage(User owner, UUID projectId, UUID imageId) {
		Project project = requireOwnedProject(owner, projectId);
		ProjectImage image = project.getImages()
			.stream()
			.filter(candidate -> candidate.getId().equals(imageId))
			.findFirst()
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Image not found"));
		project.getImages().remove(image);
		projects.saveAndFlush(project);
		storage.delete(image.getStoragePath());
	}

	private Project requireOwnedProject(User owner, UUID projectId) {
		Project project = projects.findWithDetailsById(projectId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
		if (!project.getOwner().getId().equals(owner.getId())) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not own this project");
		}
		return project;
	}

	private ProjectResponse toResponse(Project project) {
		return toResponse(project, activity.countsForProject(project.getId()),
				githubStats.statsForUrl(project.getGithubUrl(), false));
	}

	private ProjectResponse toResponse(Project project, ProjectActivitySummary activitySummary,
			GitHubRepositoryStats githubRepositoryStats) {
		int starsThisMonth = monthlyStarsForCurrentMonth(List.of(project)).getOrDefault(project.getId(), 0);
		return toResponse(project, activitySummary, githubRepositoryStats, starsThisMonth);
	}

	private ProjectResponse toResponse(Project project, ProjectActivitySummary activitySummary,
			GitHubRepositoryStats githubRepositoryStats, int starsThisMonth) {
		return ProjectResponse.from(project, storage::publicUrl, activitySummary, githubRepositoryStats,
				starsThisMonth);
	}

	private Map<UUID, GitHubRepositoryStats> githubStatsFor(Collection<Project> projects, boolean forceRefresh) {
		if (projects.isEmpty()) {
			return Map.of();
		}
		Map<UUID, GitHubRepositoryRef> refsByProject = new LinkedHashMap<>();
		List<GitHubRepositoryRef> refs = new ArrayList<>();
		for (Project project : projects) {
			GitHubRepositoryRef.parse(project.getGithubUrl()).ifPresent(ref -> {
				refsByProject.put(project.getId(), ref);
				refs.add(ref);
			});
		}
		if (refs.isEmpty()) {
			return Map.of();
		}
		Map<String, GitHubRepositoryStats> resolved = githubStats.statsForRefs(refs, forceRefresh);
		Map<UUID, GitHubRepositoryStats> byProject = new HashMap<>();
		refsByProject.forEach((projectId, ref) -> {
			GitHubRepositoryStats stats = resolved.get(ref.cacheKey());
			if (stats != null) {
				byProject.put(projectId, stats);
			}
		});
		return byProject;
	}

	private String detectImageExtension(byte[] data) {
		if (startsWith(data, 0, JPEG_SIGNATURE)) {
			return "jpg";
		}
		if (startsWith(data, 0, PNG_SIGNATURE)) {
			return "png";
		}
		if (startsWith(data, 0, GIF87_SIGNATURE) || startsWith(data, 0, GIF89_SIGNATURE)) {
			return "gif";
		}
		if (data.length >= 12 && startsWith(data, 0, RIFF_SIGNATURE) && startsWith(data, 8, WEBP_SIGNATURE)) {
			return "webp";
		}
		return null;
	}

	private boolean startsWith(byte[] data, int offset, byte[] prefix) {
		if (data.length < offset + prefix.length) {
			return false;
		}
		for (int i = 0; i < prefix.length; i++) {
			if (data[offset + i] != prefix[i]) {
				return false;
			}
		}
		return true;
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
		if (uri.getQuery() != null || uri.getFragment() != null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"GitHub link must point directly to a repository (https://github.com/owner/repo)");
		}
		List<String> pathSegments = pathSegments(uri);
		if (pathSegments.size() != 2) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"GitHub link must point directly to a repository (https://github.com/owner/repo)");
		}
		String owner = pathSegments.get(0);
		String repo = pathSegments.get(1);
		if (repo.toLowerCase(Locale.ROOT).endsWith(".git")) {
			repo = repo.substring(0, repo.length() - 4);
		}
		if (!isValidGithubOwner(owner) || !isValidGithubRepo(repo)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"GitHub link must point to a valid repository (https://github.com/owner/repo)");
		}
		GitHubRepositoryRef reference = new GitHubRepositoryRef(owner, repo);
		GitHubClient.RepositoryAvailability availability = githubStats.checkRepository(reference);
		if (availability == GitHubClient.RepositoryAvailability.NOT_FOUND) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"GitHub repository not found or not public: " + reference.fullName());
		}
		if (availability == GitHubClient.RepositoryAvailability.UNKNOWN) {
			log.warn("Unable to verify GitHub repository {} right now; allowing submission",
					reference.fullName());
		}
		return "https://github.com/" + owner + "/" + repo;
	}

	private boolean isValidGithubOwner(String owner) {
		return owner.length() <= 39 && owner.matches("^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$");
	}

	private boolean isValidGithubRepo(String repo) {
		return repo.length() <= 100 && !repo.equals(".") && !repo.equals("..")
				&& repo.matches("^[A-Za-z0-9._-]+$");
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
