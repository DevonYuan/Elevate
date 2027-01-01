import { useMemo, useState } from 'react'
import { Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import Button from './Button'
import ImageDropZone from './ImageDropZone'
import TagPicker from './TagPicker'
import { useTheme } from '../theme'
import type {
  PendingProjectImage,
  Project,
  ProjectImageChanges,
  ProjectPayload,
  Tag,
} from '../types'

const MAX_IMAGES = 3
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const GITHUB_REPO_URL_PATTERN =
  /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)\/([A-Za-z0-9._-]+)\/?$/i

function parseGithubRepoUrl(raw: string): { url: string; error: string | null } {
  const match = GITHUB_REPO_URL_PATTERN.exec(raw.trim())
  if (!match) {
    return {
      url: '',
      error: 'Enter a GitHub repository link in the form https://github.com/owner/repo.',
    }
  }
  const owner = match[1]
  let repo = match[2]
  if (repo.toLowerCase().endsWith('.git')) {
    repo = repo.slice(0, -4)
  }
  if (!repo || repo === '.' || repo === '..') {
    return {
      url: '',
      error: 'Enter a valid GitHub repository link in the form https://github.com/owner/repo.',
    }
  }
  return { url: `https://github.com/${owner}/${repo}`, error: null }
}

type PendingImageInput = {
  uri: string
  fileName: string | null
  mimeType: string | null
  fileSize: number | null
  file?: File
}

type Props = {
  initial?: Project
  submitLabel: string
  onSubmit: (payload: ProjectPayload, imageChanges: ProjectImageChanges) => Promise<void>
  onCancel?: () => void
}

function ProjectForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [githubUrl, setGithubUrl] = useState(initial?.githubUrl ?? '')
  const [selectedTags, setSelectedTags] = useState<Tag[]>(initial?.tags ?? [])
  const existingImages = initial?.images ?? []
  const [removedImageIds, setRemovedImageIds] = useState<string[]>([])
  const [pendingImages, setPendingImages] = useState<PendingProjectImage[]>([])
  const [error, setError] = useState<string | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const visibleExistingImages = existingImages.filter((image) => !removedImageIds.includes(image.id))
  const imageCount = visibleExistingImages.length + pendingImages.length
  const atImageLimit = imageCount >= MAX_IMAGES

  function addPendingImages(candidates: PendingImageInput[]) {
    const remaining = MAX_IMAGES - imageCount
    if (remaining <= 0) {
      setImageError(`A project can have at most ${MAX_IMAGES} images.`)
      return
    }
    const accepted: PendingProjectImage[] = []
    let rejectionMessage: string | null = null
    for (const candidate of candidates) {
      if (accepted.length >= remaining) {
        rejectionMessage = `A project can have at most ${MAX_IMAGES} images.`
        break
      }
      const mimeType = candidate.mimeType ?? candidate.file?.type ?? null
      const fileSize = candidate.fileSize ?? candidate.file?.size ?? null
      if (fileSize != null && fileSize > MAX_IMAGE_BYTES) {
        rejectionMessage = 'Images must be 5 MB or smaller.'
        continue
      }
      if (mimeType && !ALLOWED_IMAGE_TYPES.has(mimeType)) {
        rejectionMessage = 'Only JPEG, PNG, WEBP, or GIF images are allowed.'
        continue
      }
      accepted.push({
        uri: candidate.uri,
        fileName: candidate.fileName ?? candidate.file?.name ?? null,
        mimeType,
        fileSize,
        file: candidate.file,
      })
    }
    setImageError(rejectionMessage)
    if (accepted.length > 0) {
      setPendingImages((current) => [...current, ...accepted])
    }
  }

  async function handlePickImages() {
    if (atImageLimit || submitting) return
    setImageError(null)
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!permission.granted) {
      setImageError('Photo library permission is required to add images.')
      return
    }
    const remaining = MAX_IMAGES - imageCount
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.85,
    })
    if (result.canceled) return
    addPendingImages(
      result.assets.map((asset) => ({
        uri: asset.uri,
        fileName: asset.fileName ?? null,
        mimeType: asset.mimeType ?? null,
        fileSize: asset.fileSize ?? null,
        file: asset.file,
      })),
    )
  }

  function handleDroppedFiles(files: File[]) {
    if (submitting || files.length === 0) return
    if (atImageLimit) {
      setImageError(`A project can have at most ${MAX_IMAGES} images.`)
      return
    }
    setImageError(null)
    addPendingImages(
      files.map((file) => ({
        uri:
          typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(file)
            : '',
        fileName: file.name || null,
        mimeType: file.type || null,
        fileSize: file.size,
        file,
      })),
    )
  }

  function removeExistingImage(imageId: string) {
    setRemovedImageIds((current) => [...current, imageId])
  }

  function removePendingImage(index: number) {
    setPendingImages((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }

  async function handleSubmit() {
    setError(null)

    if (!title.trim() || !description.trim()) {
      setError('Title and description are required.')
      return
    }
    if (!githubUrl.trim()) {
      setError('A GitHub repository URL is required.')
      return
    }
    const parsedGithub = parseGithubRepoUrl(githubUrl)
    if (parsedGithub.error) {
      setError(parsedGithub.error)
      return
    }
    if (selectedTags.length < 1 || selectedTags.length > 5) {
      setError('Add between 1 and 5 tags.')
      return
    }

    setSubmitting(true)
    try {
      await onSubmit(
        {
          title: title.trim(),
          description: description.trim(),
          githubUrl: parsedGithub.url,
          tags: selectedTags.map((tag) => tag.name),
        },
        { uploads: pendingImages, removals: removedImageIds },
      )
      if (!initial) {
        setTitle('')
        setDescription('')
        setGithubUrl('')
        setSelectedTags([])
        setPendingImages([])
        setRemovedImageIds([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <View style={styles.form}>
      <Text style={styles.heading}>{initial ? 'Edit project' : 'Post project'}</Text>

      <View style={styles.field}>
        <Text style={styles.label}>Title</Text>
        <TextInput
          accessibilityLabel="Project title"
          value={title}
          onChangeText={setTitle}
          maxLength={120}
          placeholder="e.g. Student Budget Tracker"
          placeholderTextColor={colors.placeholder}
          style={styles.input}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Description</Text>
        <TextInput
          accessibilityLabel="Project description"
          value={description}
          onChangeText={setDescription}
          maxLength={2000}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          placeholder="What does your project do? Who is it for?"
          placeholderTextColor={colors.placeholder}
          style={[styles.input, styles.textarea]}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>GitHub repository URL</Text>
        <TextInput
          accessibilityLabel="GitHub repository URL"
          value={githubUrl}
          onChangeText={setGithubUrl}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://github.com/you/project"
          placeholderTextColor={colors.placeholder}
          style={styles.input}
        />
        <Text style={styles.hint}>
          Must link directly to a repository page: https://github.com/owner/repo
        </Text>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>
          Images ({imageCount}/{MAX_IMAGES})
        </Text>
        <Text style={styles.hint}>
          Up to 3 images, JPEG/PNG/WEBP/GIF, max 5 MB each. On web, you can drop files anywhere
          while this form is open.
        </Text>
        <ImageDropZone
          disabled={atImageLimit || submitting}
          onFiles={handleDroppedFiles}
          onError={setImageError}
        >
          {(visibleExistingImages.length > 0 || pendingImages.length > 0) && (
            <View style={styles.imageGrid}>
              {visibleExistingImages.map((image) => (
                <View key={image.id} style={styles.imagePreviewWrap}>
                  <Image
                    source={{ uri: image.url }}
                    style={styles.imagePreview}
                    accessibilityLabel="Project image"
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove image"
                    onPress={() => removeExistingImage(image.id)}
                    style={styles.imageRemove}
                    hitSlop={6}
                  >
                    <Text style={styles.imageRemoveText}>×</Text>
                  </Pressable>
                </View>
              ))}
              {pendingImages.map((image, index) => (
                <View key={`${image.uri}-${index}`} style={styles.imagePreviewWrap}>
                  <Image
                    source={{ uri: image.uri }}
                    style={styles.imagePreview}
                    accessibilityLabel="New project image"
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove image"
                    onPress={() => removePendingImage(index)}
                    style={styles.imageRemove}
                    hitSlop={6}
                  >
                    <Text style={styles.imageRemoveText}>×</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )}
          <Text style={styles.dropZoneText}>
            {atImageLimit
              ? `${MAX_IMAGES} images selected`
              : Platform.OS === 'web'
                ? 'Drag and drop images here'
                : 'Add images from your library'}
          </Text>
          <Button
            label={atImageLimit ? 'Image limit reached' : 'Add images'}
            variant="secondary"
            onPress={() => void handlePickImages()}
            disabled={atImageLimit || submitting}
            style={styles.addImagesButton}
          />
        </ImageDropZone>
        {imageError && <Text style={styles.imageError}>⚠ {imageError}</Text>}
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Tags</Text>
        <TagPicker selected={selectedTags} onChange={setSelectedTags} />
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.actions}>
        {onCancel && (
          <Button label="Cancel" variant="secondary" onPress={onCancel} disabled={submitting} />
        )}
        <Button
          label={submitting ? 'Saving…' : submitLabel}
          onPress={() => void handleSubmit()}
          disabled={submitting}
        />
      </View>
    </View>
  )
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    form: {
      padding: 21,
      gap: 13,
    },
    heading: {
      fontSize: 20,
      fontWeight: '600',
      letterSpacing: -0.4,
      color: colors.fg,
      marginBottom: 2,
    },
    field: {
      gap: 5,
    },
    label: {
      fontSize: 12,
      color: colors.muted,
    },
    hint: {
      fontSize: 11.5,
      color: colors.muted,
    },
    dropZoneText: {
      color: colors.muted,
      fontSize: 12,
      textAlign: 'center',
    },
    addImagesButton: {
      alignSelf: 'center',
    },
    imageGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 2,
    },
    imagePreviewWrap: {
      width: 88,
      height: 88,
    },
    imagePreview: {
      width: 88,
      height: 88,
      borderRadius: 6,
      backgroundColor: colors.subtle,
    },
    imageRemove: {
      position: 'absolute',
      top: 4,
      right: 4,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: 'rgba(0, 0, 0, 0.72)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    imageRemoveText: {
      color: '#ffffff',
      fontSize: 15,
      lineHeight: 17,
      fontWeight: '600',
    },
    input: {
      borderWidth: 1,
      borderColor: colors.lineStrong,
      borderRadius: 6,
      paddingVertical: 8,
      paddingHorizontal: 9,
      backgroundColor: colors.bg,
      color: colors.fg,
      fontSize: 13.5,
    },
    textarea: {
      minHeight: 96,
    },
    error: {
      color: colors.danger,
      fontSize: 13,
    },
    imageError: {
      color: colors.danger,
      fontSize: 12.5,
      fontWeight: '600',
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 10,
      marginTop: 4,
    },
  })
}

export default ProjectForm
