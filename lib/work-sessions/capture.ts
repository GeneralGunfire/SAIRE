import { renderShapes, type Shape } from './annotations'

export type CapturedImage = { blob: Blob; width: number; height: number }

/**
 * Captures the shared screen as a PNG. It draws the video frame itself and then the annotations on top at the
 * frame's full resolution, so the image contains only the shared content and its markings, never SAIRE's
 * own interface around it.
 */
export async function captureFrame(video: HTMLVideoElement, shapes: Shape[]): Promise<CapturedImage> {
  const width = video.videoWidth
  const height = video.videoHeight
  if (!width || !height) throw new Error('The shared screen is not ready to capture yet.')

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not prepare the image.')

  ctx.drawImage(video, 0, 0, width, height)
  renderShapes(ctx, width, height, shapes)

  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not create the image.')
  return { blob, width, height }
}

export async function copyImageToClipboard(blob: Blob): Promise<boolean> {
  try {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') return false
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    return true
  } catch {
    return false
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename.replace(/[^\w.\- ]+/g, '').trim() || 'capture'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
