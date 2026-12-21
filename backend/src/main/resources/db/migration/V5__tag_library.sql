-- Tags become a predefined, read-only library seeded from public software taxonomies.
DELETE FROM tags WHERE NOT EXISTS (SELECT 1 FROM project_tags pt WHERE pt.tag_id = tags.id);

ALTER TABLE tags
    ADD COLUMN label VARCHAR(120),
    ADD COLUMN facet VARCHAR(30),
    ADD COLUMN description VARCHAR(500),
    ADD COLUMN source VARCHAR(30),
    ADD COLUMN search_terms VARCHAR(1000);

UPDATE tags
SET label = COALESCE(NULLIF(label, ''), initcap(replace(name, '-', ' '))),
    facet = COALESCE(NULLIF(facet, ''), 'general'),
    source = COALESCE(NULLIF(source, ''), 'custom');

ALTER TABLE tags
    ALTER COLUMN label SET NOT NULL,
    ALTER COLUMN facet SET NOT NULL,
    ALTER COLUMN source SET NOT NULL;

CREATE INDEX idx_tags_facet ON tags (facet);
CREATE INDEX idx_tags_label ON tags (label);
