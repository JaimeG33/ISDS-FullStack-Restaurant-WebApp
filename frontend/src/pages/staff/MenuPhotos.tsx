import { useState } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'
export type Photo = {
  imageId: number
  altText: string | null
  assetPath: string
  preview?: string
}
export function MenuPhotos({
  override = false,
  item,
  photos,
  pool,
  primary,
  change,
  request,
  busy,
  onBusy,
  onError,
}: {
  override?: boolean
  item: number
  photos: Photo[]
  pool: number[]
  primary: number | null
  change: (pool: number[], primary: number | null, photo?: Photo) => void
  request: ManagerRequest
  busy: boolean
  onBusy: (b: boolean) => void
  onError: (m: string) => void
}) {
  const [picker, show] = useState<'assigned' | 'library' | null>(null),
    [library, load] = useState<Photo[]>([]),
    [progress, status] = useState(''),
    [file, chooseFile] = useState<File>(),
    [preview, previewFile] = useState(''),
    [alt, setAlt] = useState('')
  const selected = photos.find((p) => p.imageId === primary)
  async function upload() {
    if (!file) return
    onBusy(true)
    onError('')
    try {
      status('Authorizing upload…')
      const ticket = await request<{
        uploadId: string
        url: string
        fields: Record<string, string>
      }>('menu/uploads', {
        menuItemId: item,
        filename: file.name,
        mimeType: file.type,
        bytes: file.size,
      })
      const form = new FormData()
      for (const [key, value] of Object.entries(ticket.fields))
        form.append(key, value)
      form.append('file', file)
      status('Uploading photo…')
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('POST', ticket.url)
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable)
            status('Uploading ' + Math.round((e.loaded / e.total) * 100) + '%')
        }
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve()
            : reject(
                Error('Photo upload failed. Choose the file again to retry.'),
              )
        xhr.onerror = () => reject(Error('Photo upload lost its connection.'))
        xhr.send(form)
      })
      status('Validating and preparing photo…')
      const photo = await request<Photo>('menu/uploads/finalize', {
        uploadId: ticket.uploadId,
        altText: alt,
      })
      change([...pool, photo.imageId], photo.imageId, photo)
      chooseFile(undefined)
      previewFile('')
      status('Photo ready. Save Changes to publish it.')
    } catch (e) {
      onError((e as Error).message)
      status('')
    } finally {
      onBusy(false)
    }
  }
  return (
    <section className="photo-editor">
      <button
        type="button"
        aria-expanded={picker === 'assigned'}
        onClick={() => show(picker === 'assigned' ? null : 'assigned')}
      >
        Browse existing photos
      </button>
      <button
        type="button"
        className="photo-button"
        aria-label="Choose an assigned photo"
        onClick={() => show(picker === 'assigned' ? null : 'assigned')}
      >
        <img
          className="heroEdit"
          src={
            selected?.preview ??
            selected?.assetPath ??
            '/images/placeholder.svg'
          }
          alt={selected?.altText ?? 'No photo selected'}
        />
      </button>
      <div className="bar">
        <button
          type="button"
          onClick={async () => {
            onBusy(true)
            onError('')
            try {
              load((await request<{ images: Photo[] }>('menu/images')).images)
              show('library')
            } catch (e) {
              onError((e as Error).message)
            } finally {
              onBusy(false)
            }
          }}
        >
          Assign new photo
        </button>
        <button
          type="button"
          disabled={primary === null}
          onClick={() => {
            if (override) {
              change(pool, null)
              show(null)
              return
            }
            if (
              confirm(
                'Remove this photo from this product’s pool? Other uses will be preserved.',
              )
            ) {
              const next = pool.filter((id) => id !== primary)
              change(next, next[0] ?? null)
            }
          }}
        >
          {override ? 'Use main photo' : 'Remove photo'}
        </button>
        <label
          className="file-button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              e.currentTarget.querySelector('input')?.click()
            }
          }}
        >
          Upload new photo
          <input
            aria-label="Upload new photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={async (e) => {
              const selected = e.target.files?.[0]
              if (!selected) return
              if (
                !['image/jpeg', 'image/png', 'image/webp'].includes(
                  selected.type,
                ) ||
                selected.size > 10 * 1024 * 1024
              ) {
                onError('Choose a JPEG, PNG or WebP up to 10 MiB.')
                return
              }
              chooseFile(selected)
              setAlt('')
              const reader = new FileReader()
              reader.onload = () => previewFile(String(reader.result))
              reader.readAsDataURL(selected)
              e.target.value = ''
            }}
          />
        </label>
      </div>
      {picker && (
        <div
          className="photo-picker"
          role="group"
          aria-label={
            picker === 'assigned' ? 'Assigned photos' : 'Unassigned photos'
          }
        >
          {(picker === 'assigned'
            ? photos.filter((p) => pool.includes(p.imageId))
            : library.filter((p) => !pool.includes(p.imageId))
          ).map((photo) => (
            <button
              type="button"
              aria-pressed={primary === photo.imageId}
              key={photo.imageId}
              onClick={() => {
                change(
                  pool.includes(photo.imageId)
                    ? pool
                    : [...pool, photo.imageId],
                  photo.imageId,
                  photo,
                )
                show(null)
              }}
            >
              <img src={photo.preview ?? photo.assetPath} alt="" />
              <span>{photo.altText || 'Photo ' + photo.imageId}</span>
              {primary === photo.imageId && (
                <strong>{override ? 'Selected' : 'Primary'}</strong>
              )}
            </button>
          ))}
          {!(picker === 'assigned'
            ? pool.length
            : library.filter((p) => !pool.includes(p.imageId)).length) && (
            <p>No photos available.</p>
          )}
          <button type="button" onClick={() => show(null)}>
            Close photo picker
          </button>
        </div>
      )}
      {file && (
        <section>
          <img className="heroEdit" src={preview} alt="Upload preview" />
          <label>
            Alternative text
            <input
              maxLength={255}
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
            />
          </label>
          <button type="button" disabled={busy || !alt.trim()} onClick={upload}>
            Upload selected file
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              chooseFile(undefined)
              previewFile('')
            }}
          >
            Cancel upload
          </button>
        </section>
      )}
      {progress && <p role="status">{progress}</p>}
    </section>
  )
}
