package com.elevate.backend.project;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

@Service
public class TagService {

	private static final int MAX_QUERY_LENGTH = 100;

	private static final int MAX_LIMIT = 50;

	private final TagRepository tags;

	public TagService(TagRepository tags) {
		this.tags = tags;
	}

	@Transactional(readOnly = true)
	public List<TagResponse> search(String query, String facet, int limit) {
		String normalizedQuery = query == null ? "" : query.trim();
		if (normalizedQuery.length() > MAX_QUERY_LENGTH) {
			normalizedQuery = normalizedQuery.substring(0, MAX_QUERY_LENGTH);
		}
		String normalizedFacet = facet == null ? "" : facet.trim().toLowerCase(Locale.ROOT);
		int safeLimit = Math.max(1, Math.min(limit, MAX_LIMIT));
		return tags.search(normalizedQuery, normalizedFacet, PageRequest.of(0, safeLimit))
			.stream()
			.map(TagResponse::from)
			.toList();
	}

}
