package com.elevate.backend.project;

import com.elevate.backend.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@ActiveProfiles("test")
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class TagServiceTests {

	@Autowired
	private TagService tagService;

	@Test
	void searchesBySlugLabelAndAliases() {
		List<TagResponse> reactResults = tagService.search("react", "", 20);
		assertThat(reactResults).extracting(TagResponse::name).contains("react");
		TagResponse react = reactResults.stream().filter(tag -> tag.name().equals("react")).findFirst().orElseThrow();
		assertThat(react.label()).isEqualTo("React");
		assertThat(react.facet()).isEqualTo("technology");

		assertThat(tagService.search("machine learning", "", 10)).extracting(TagResponse::name)
			.contains("machine-learning");

		assertThat(tagService.search("javascript", "", 10)).extracting(TagResponse::name).contains("javascript");
		assertThat(tagService.search("reactjs", "", 10)).extracting(TagResponse::name).contains("react");
	}

	@Test
	void filtersByFacetAndRespectsLimit() {
		List<TagResponse> languages = tagService.search("", "language", 5);
		assertThat(languages).hasSize(5);
		assertThat(languages).allMatch(tag -> tag.facet().equals("language"));

		assertThat(tagService.search("python", "", 20)).extracting(TagResponse::name).contains("python");
	}

}
