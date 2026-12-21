package com.elevate.backend.project;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface TagRepository extends JpaRepository<Tag, Long> {

	List<Tag> findByNameIn(Collection<String> names);

	@Query("""
			SELECT t FROM Tag t
			WHERE (:query = ''
				OR LOWER(t.name) LIKE LOWER(CONCAT('%', :query, '%'))
				OR LOWER(t.label) LIKE LOWER(CONCAT('%', :query, '%'))
				OR LOWER(COALESCE(t.searchTerms, '')) LIKE LOWER(CONCAT('%', :query, '%')))
			  AND (:facet = '' OR t.facet = :facet)
			ORDER BY
			  CASE
			    WHEN :query = '' THEN 3
			    WHEN LOWER(t.name) = LOWER(:query) OR LOWER(t.label) = LOWER(:query) THEN 0
			    WHEN LOWER(t.name) LIKE LOWER(CONCAT(:query, '%'))
			      OR LOWER(t.label) LIKE LOWER(CONCAT(:query, '%')) THEN 1
			    WHEN LOWER(t.name) LIKE LOWER(CONCAT('%', :query, '%'))
			      OR LOWER(t.label) LIKE LOWER(CONCAT('%', :query, '%')) THEN 2
			    ELSE 3
			  END,
			  t.label ASC
			""")
	List<Tag> search(@Param("query") String query, @Param("facet") String facet, Pageable pageable);

}
