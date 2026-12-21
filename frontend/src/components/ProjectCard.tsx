import type { Project } from '../types'

type Props = {
  project: Project
  onEdit: () => void
  onDelete: () => void
  deleting?: boolean
}

function ProjectCard({ project, onEdit, onDelete, deleting = false }: Props) {
  return (
    <article className="project-card">
      <div className="project-card-head">
        <h3>{project.title}</h3>
        <div className="project-actions">
          <button type="button" className="button ghost" onClick={onEdit} disabled={deleting}>
            Edit
          </button>
          <button type="button" className="button ghost danger" onClick={onDelete} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>

      <p className="project-description">{project.description}</p>

      <div className="tag-list">
        {project.tags.map((tag) => (
          <span className="tag" key={tag.name} title={tag.description ?? tag.facet}>
            #{tag.label}
          </span>
        ))}
      </div>

      <div className="project-links">
        {project.githubUrl && (
          <a href={project.githubUrl} target="_blank" rel="noreferrer">
            GitHub repository ↗
          </a>
        )}
        {project.instagramUrl && (
          <a href={project.instagramUrl} target="_blank" rel="noreferrer">
            Instagram post ↗
          </a>
        )}
      </div>
    </article>
  )
}

export default ProjectCard
