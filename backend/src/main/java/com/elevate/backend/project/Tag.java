package com.elevate.backend.project;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "tags")
public class Tag {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(nullable = false, unique = true, length = 50)
	private String name;

	@Column(nullable = false, length = 120)
	private String label;

	@Column(nullable = false, length = 30)
	private String facet;

	@Column(length = 500)
	private String description;

	@Column(nullable = false, length = 30)
	private String source;

	@Column(name = "search_terms", length = 1000)
	private String searchTerms;

	protected Tag() {
	}

	public Long getId() {
		return id;
	}

	public String getName() {
		return name;
	}

	public String getLabel() {
		return label;
	}

	public String getFacet() {
		return facet;
	}

	public String getDescription() {
		return description;
	}

	public String getSource() {
		return source;
	}

	public String getSearchTerms() {
		return searchTerms;
	}

	@Override
	public boolean equals(Object other) {
		if (this == other) {
			return true;
		}
		if (!(other instanceof Tag tag)) {
			return false;
		}
		return id != null && id.equals(tag.id);
	}

	@Override
	public int hashCode() {
		return getClass().hashCode();
	}

}
