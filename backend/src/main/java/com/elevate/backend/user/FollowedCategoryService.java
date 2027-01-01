package com.elevate.backend.user;

import com.elevate.backend.project.Tag;
import com.elevate.backend.project.TagRepository;
import com.elevate.backend.project.TagResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Manages the categories (predefined tags) a member follows. The Explore
 * sidebar lists "All projects" plus these followed categories.
 */
@Service
public class FollowedCategoryService {

	public static final int MAX_FOLLOWED_CATEGORIES = 20;

	private final UserFollowedCategoryRepository followed;

	private final TagRepository tags;

	public FollowedCategoryService(UserFollowedCategoryRepository followed, TagRepository tags) {
		this.followed = followed;
		this.tags = tags;
	}

	@Transactional(readOnly = true)
	public List<TagResponse> list(User user) {
		List<UserFollowedCategory> rows = followed.findByUserIdOrderByPositionAscTagNameAsc(user.getId());
		if (rows.isEmpty()) {
			return List.of();
		}
		List<String> names = rows.stream().map(UserFollowedCategory::getTagName).toList();
		Map<String, Tag> byName = new LinkedHashMap<>();
		for (Tag tag : tags.findByNameIn(names)) {
			byName.put(tag.getName(), tag);
		}
		List<TagResponse> result = new ArrayList<>();
		for (String name : names) {
			Tag tag = byName.get(name);
			if (tag != null) {
				result.add(TagResponse.from(tag));
			}
		}
		return result;
	}

	@Transactional
	public List<TagResponse> replace(User user, List<String> rawTags) {
		Set<String> names = new LinkedHashSet<>();
		if (rawTags != null) {
			for (String rawTag : rawTags) {
				if (rawTag == null) {
					continue;
				}
				String normalized = rawTag.trim().toLowerCase(Locale.ROOT);
				if (normalized.isEmpty()) {
					continue;
				}
				names.add(normalized);
			}
		}
		if (names.size() > MAX_FOLLOWED_CATEGORIES) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"At most " + MAX_FOLLOWED_CATEGORIES + " categories can be followed");
		}
		Map<String, Tag> known = new LinkedHashMap<>();
		if (!names.isEmpty()) {
			for (Tag tag : tags.findByNameIn(names)) {
				known.put(tag.getName(), tag);
			}
			List<String> unknown = names.stream().filter(name -> !known.containsKey(name)).toList();
			if (!unknown.isEmpty()) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
						"Unknown categories: " + String.join(", ", unknown)
								+ ". Pick categories from the predefined category library.");
			}
		}
		followed.deleteByUserId(user.getId());
		followed.flush();
		Instant now = Instant.now();
		int position = 0;
		for (String name : names) {
			followed.save(new UserFollowedCategory(user.getId(), name, position, now));
			position++;
		}
		return names.stream().map(name -> TagResponse.from(known.get(name))).toList();
	}

}
