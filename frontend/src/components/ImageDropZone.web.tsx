import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { colors } from '../theme'

type Props = {
  disabled?: boolean
  onFiles: (files: File[]) => void
  onError?: (message: string) => void
  children: ReactNode
}

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

const baseStyle: CSSProperties = {
  border: `1px dashed ${colors.border}`,
  borderRadius: 10,
  padding: '16px',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '10px',
  width: '100%',
  textAlign: 'center',
  backgroundColor: colors.background,
  transition: 'border-color 120ms ease, background-color 120ms ease, opacity 120ms ease',
  boxSizing: 'border-box',
}

const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 9999,
  pointerEvents: 'none',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
  padding: '24px',
  boxSizing: 'border-box',
  backgroundColor: 'rgba(255, 255, 255, 0.88)',
  border: `2px dashed ${colors.accent}`,
  fontSize: '18px',
  fontWeight: 600,
  color: colors.text,
  textAlign: 'center',
}

const overlayHintStyle: CSSProperties = {
  fontSize: '13px',
  fontWeight: 400,
  color: colors.muted,
}

function isFileDrag(event: DragEvent): boolean {
  const dataTransfer = event.dataTransfer
  if (!dataTransfer) return false
  if (Array.from(dataTransfer.types ?? []).includes('Files')) return true
  return Array.from(dataTransfer.items ?? []).some((item) => item.kind === 'file')
}

// Dragging an image from another browser tab/page carries a URL or HTML snippet,
// not a File. Accept those too so the drop event still fires.
function isUrlOrHtmlDrag(event: DragEvent): boolean {
  const types = Array.from(event.dataTransfer?.types ?? [])
  return types.includes('text/uri-list') || types.includes('text/html')
}

function isAcceptedDrag(event: DragEvent): boolean {
  return isFileDrag(event) || isUrlOrHtmlDrag(event)
}

async function fileFromUrl(url: string): Promise<File | null> {
  try {
    if (!/^(https?:|data:|blob:)/i.test(url)) return null
    const response = await fetch(url)
    if (!response.ok) return null
    const blob = await response.blob()
    const type = (blob.type || '').toLowerCase()
    if (!type.startsWith('image/')) return null
    const extension = IMAGE_EXTENSIONS[type] ?? type.split('/')[1]?.replace(/[^a-z0-9]/g, '') ?? 'img'
    let baseName = 'dropped-image'
    if (!url.startsWith('data:')) {
      try {
        const last = new URL(url, window.location.href).pathname.split('/').pop()
        if (last) baseName = decodeURIComponent(last)
      } catch {
        // Keep the default name.
      }
    }
    const name = /\.[a-z0-9]+$/i.test(baseName) ? baseName : `${baseName}.${extension}`
    return new File([blob], name, { type })
  } catch {
    return null
  }
}

async function filesFromUrlDrag(
  dataTransfer: DataTransfer,
): Promise<{ files: File[]; failed: number }> {
  const urls: string[] = []
  const addUrl = (raw: string | null | undefined) => {
    if (!raw) return
    const trimmed = raw.trim()
    if (!trimmed || trimmed.startsWith('#') || urls.includes(trimmed)) return
    urls.push(trimmed)
  }

  for (const line of dataTransfer.getData('text/uri-list').split(/\r?\n/)) {
    addUrl(line)
  }
  const html = dataTransfer.getData('text/html')
  if (html) {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html')
      doc.querySelectorAll('img').forEach((img) => addUrl(img.getAttribute('src')))
    } catch {
      // Ignore malformed HTML payloads.
    }
  }

  const files: File[] = []
  let failed = 0
  for (const url of urls.slice(0, 3)) {
    const file = await fileFromUrl(url)
    if (file) files.push(file)
    else failed += 1
  }
  return { files, failed }
}

function ImageDropZone({ disabled = false, onFiles, onError, children }: Props) {
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const activeRef = useRef(false)
  const disabledRef = useRef(disabled)
  const onFilesRef = useRef(onFiles)
  const onErrorRef = useRef(onError)

  useEffect(() => {
    disabledRef.current = disabled
  }, [disabled])

  useEffect(() => {
    onFilesRef.current = onFiles
  }, [onFiles])

  useEffect(() => {
    onErrorRef.current = onError
  }, [onError])

  useEffect(() => {
    function reset() {
      dragDepth.current = 0
      activeRef.current = false
      setDragging(false)
    }

    function handleDragEnter(event: DragEvent) {
      if (!isAcceptedDrag(event)) return
      event.preventDefault()
      activeRef.current = true
      dragDepth.current += 1
      if (!disabledRef.current) setDragging(true)
    }

    function handleDragOver(event: DragEvent) {
      if (!isAcceptedDrag(event) && !activeRef.current) return
      event.preventDefault()
      if (!disabledRef.current && event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy'
      }
    }

    function handleDragLeave(event: DragEvent) {
      if (!activeRef.current) return
      if (event.relatedTarget === null) {
        reset()
        return
      }
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) {
        activeRef.current = false
        setDragging(false)
      }
    }

    function handleDrop(event: DragEvent) {
      const dataTransfer = event.dataTransfer
      if (!dataTransfer) return
      const files = Array.from(dataTransfer.files ?? [])
      if (files.length > 0) {
        event.preventDefault()
        reset()
        onFilesRef.current(files)
        return
      }
      if (!activeRef.current && !isAcceptedDrag(event)) return
      event.preventDefault()
      reset()
      void filesFromUrlDrag(dataTransfer).then(({ files: converted, failed }) => {
        if (converted.length > 0) onFilesRef.current(converted)
        if (converted.length === 0 && failed > 0) {
          onErrorRef.current?.(
            "That dragged image couldn't be loaded. Save it to your computer, then drag the file here.",
          )
        }
      })
    }

    function handleDragEnd() {
      reset()
    }

    window.addEventListener('dragenter', handleDragEnter)
    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('dragleave', handleDragLeave)
    window.addEventListener('drop', handleDrop)
    window.addEventListener('dragend', handleDragEnd)
    return () => {
      window.removeEventListener('dragenter', handleDragEnter)
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('dragleave', handleDragLeave)
      window.removeEventListener('drop', handleDrop)
      window.removeEventListener('dragend', handleDragEnd)
    }
  }, [])

  return (
    <>
      <div
        data-testid="image-drop-zone"
        aria-disabled={disabled || undefined}
        style={{
          ...baseStyle,
          borderColor: dragging ? colors.accent : colors.border,
          backgroundColor: dragging ? colors.subtleBackground : colors.background,
          opacity: disabled ? 0.6 : 1,
        }}
      >
        {children}
      </div>
      {dragging &&
        !disabled &&
        typeof document !== 'undefined' &&
        createPortal(
          <div data-testid="image-drop-overlay" style={overlayStyle} aria-hidden="true">
            <span>Drop images to add them</span>
            <span style={overlayHintStyle}>JPEG, PNG, WEBP or GIF · up to 5 MB each</span>
          </div>,
          document.body,
        )}
    </>
  )
}

export default ImageDropZone
