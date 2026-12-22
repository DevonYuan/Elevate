package com.elevate.backend.project;

import com.elevate.backend.user.User;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

final class ProjectSpecifications {

	private static final char LIKE_ESCAPE = '\\';

	private ProjectSpecifications() {
	}

	static Specification<Project> feedCriteria(String query, List<String> tagNames) {
		return (root, criteriaQuery, cb) -> {
			List<Predicate> predicates = new ArrayList<>();

			if (!query.isEmpty()) {
				criteriaQuery.distinct(true);
				Join<Project, Tag> tags = root.join("tags", JoinType.LEFT);
				Join<Project, User> owner = root.join("owner", JoinType.INNER);
				String pattern = "%" + escapeLike(query.toLowerCase(Locale.ROOT)) + "%";
				Path<String> title = root.get("title");
				Path<String> description = root.get("description");
				Path<String> githubLogin = owner.get("githubLogin");
				Path<String> displayName = owner.get("displayName");
				Expression<String> displayNameOrEmpty = cb.coalesce(displayName, cb.literal(""));
				Path<String> tagName = tags.get("name");
				Path<String> tagLabel = tags.get("label");
				predicates.add(cb.or(
						cb.like(cb.lower(title), pattern, LIKE_ESCAPE),
						cb.like(cb.lower(description), pattern, LIKE_ESCAPE),
						cb.like(cb.lower(githubLogin), pattern, LIKE_ESCAPE),
						cb.like(cb.lower(displayNameOrEmpty), pattern, LIKE_ESCAPE),
						cb.like(cb.lower(tagName), pattern, LIKE_ESCAPE),
						cb.like(cb.lower(tagLabel), pattern, LIKE_ESCAPE)));
			}

			if (!tagNames.isEmpty()) {
				criteriaQuery.distinct(true);
				Subquery<UUID> matchingProjects = criteriaQuery.subquery(UUID.class);
				Root<Project> subProject = matchingProjects.from(Project.class);
				Join<Project, Tag> subTags = subProject.join("tags", JoinType.INNER);
				matchingProjects.select(subProject.<UUID>get("id"))
					.where(cb.equal(subProject.<UUID>get("id"), root.<UUID>get("id")),
							subTags.get("name").in(tagNames))
					.groupBy(subProject.get("id"))
					.having(cb.equal(cb.countDistinct(subTags.get("name")), (long) tagNames.size()));
				predicates.add(cb.exists(matchingProjects));
			}

			return cb.and(predicates.toArray(Predicate[]::new));
		};
	}

	private static String escapeLike(String value) {
		return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
	}

}
