import { randomUUID } from 'node:crypto'
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  CopyObjectCommand,
  DeleteObjectsCommand,
} from '@aws-sdk/client-s3'
import { createPresignedPost } from '@aws-sdk/s3-presigned-post'
import sharp from 'sharp'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import { ManagerInputError } from './manager-inventory.js'

const s3 = new S3Client({
  region: process.env.AWS_REGION ?? 'us-east-2',
  maxAttempts: 2,
  requestHandler: { connectionTimeout: 3000, requestTimeout: 5000 },
})
const maxBytes = 10 * 1024 * 1024
const bucket = () => {
  if (!process.env.MEDIA_BUCKET)
    throw new Error('Image storage is not configured')
  return process.env.MEDIA_BUCKET
}
const origin = () => {
  const value = process.env.MEDIA_ORIGIN
  if (!value || !/^https:\/\/[a-z0-9.-]+$/.test(value))
    throw new Error('Image delivery is not configured')
  return value
}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new ManagerInputError(message)
}
async function get(db: PoolConnection, sql: string, args: unknown[] = []) {
  return (await db.query<RowDataPacket[]>(sql, args))[0]
}

export async function processImage(bytes: Uint8Array) {
  check(
    bytes.byteLength > 0 && bytes.byteLength <= maxBytes,
    'Choose an image up to 10 MiB.',
  )
  const options = { limitInputPixels: 25000000, animated: false }
  const image = sharp(bytes, options),
    meta = await image.metadata()
  check(
    ['jpeg', 'png', 'webp'].includes(meta.format ?? '') &&
      (meta.pages ?? 1) === 1,
    'Choose a still JPEG, PNG or WebP photo.',
  )
  check(
    meta.width && meta.height && meta.width * meta.height <= 25000000,
    'Choose an image up to 25 megapixels.',
  )
  const full = await image
    .rotate()
    .resize({
      width: 1280,
      height: 1280,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 85 })
    .toBuffer({ resolveWithObject: true })
  const thumb = await sharp(full.data)
    .resize({
      width: 480,
      height: 480,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 80 })
    .toBuffer()
  return { full, thumb }
}

export async function mediaRequest(
  db: PoolConnection,
  employee: number,
  key: string,
  input: Record<string, unknown>,
) {
  if (key === 'uploads') {
    check(
      Number.isSafeInteger(input.menuItemId) && Number(input.menuItemId) > 0,
      'Choose a product.',
    )
    check(
      typeof input.filename === 'string' &&
        input.filename.length > 0 &&
        input.filename.length <= 255,
      'Choose a photo file.',
    )
    check(
      ['image/jpeg', 'image/png', 'image/webp'].includes(
        String(input.mimeType),
      ),
      'Choose JPEG, PNG or WebP.',
    )
    check(
      Number.isSafeInteger(input.bytes) &&
        Number(input.bytes) > 0 &&
        Number(input.bytes) <= maxBytes,
      'Choose an image up to 10 MiB.',
    )
    check(
      (
        await get(db, 'SELECT MenuItemID FROM MENU_ITEM WHERE MenuItemID=?', [
          input.menuItemId,
        ])
      ).length,
      'Product no longer exists.',
    )
    const uploadId = randomUUID(),
      key = 'staging/' + uploadId
    await db.execute(
      "INSERT INTO IMAGE_UPLOAD(UploadID,EmployeeID,MenuItemID,StagingKey,OriginalFilename,Status,CreatedAt,ExpiresAt,MimeType) VALUES (?,?,?,?,?,'Pending',UTC_TIMESTAMP(6),DATE_ADD(UTC_TIMESTAMP(6),INTERVAL 1 DAY),?)",
      [
        uploadId,
        employee,
        Number(input.menuItemId),
        key,
        String(input.filename),
        String(input.mimeType),
      ],
    )
    const post = await createPresignedPost(s3, {
      Bucket: bucket(),
      Key: key,
      Expires: 300,
      Fields: { 'Content-Type': String(input.mimeType) },
      Conditions: [
        ['content-length-range', 1, maxBytes],
        ['eq', '$Content-Type', String(input.mimeType)],
      ],
    })
    return { uploadId, ...post }
  }
  check(
    key === 'uploads/finalize' && typeof input.uploadId === 'string',
    'Invalid upload.',
  )
  check(
    typeof input.altText === 'string' &&
      input.altText.trim().length > 0 &&
      input.altText.length <= 255,
    'Enter alternative text for the photo.',
  )
  await db.beginTransaction()
  try {
    // Same lock order as product save prevents upload/save deadlocks.
    await db.query(
      "SELECT CatalogKey FROM CATALOG_VERSION WHERE CatalogKey IN ('public_catalog','menu_presentation') ORDER BY CatalogKey FOR UPDATE",
    )
    const u = (
      await get(
        db,
        'SELECT *,ExpiresAt>UTC_TIMESTAMP(6) alive FROM IMAGE_UPLOAD WHERE UploadID=? FOR UPDATE',
        [input.uploadId],
      )
    )[0]
    check(
      u && u.EmployeeID === employee && u.alive,
      'This upload expired or belongs to another manager.',
    )
    check(
      ['Pending', 'Ready'].includes(u.Status),
      'This upload cannot be finalized.',
    )
    if (u.Status === 'Ready') {
      const asset = (
        await get(
          db,
          'SELECT ImageID imageId,AltText altText,AssetPath assetPath FROM IMAGE_ASSET WHERE ImageID=?',
          [u.ImageID],
        )
      )[0]
      const object = await s3.send(
        new GetObjectCommand({
          Bucket: bucket(),
          Key: 'processed/' + u.UploadID + '/thumb.webp',
        }),
      )
      const preview =
        'data:image/webp;base64,' +
        Buffer.from(await object.Body!.transformToByteArray()).toString(
          'base64',
        )
      await db.commit()
      return { ...asset, preview, uploadId: u.UploadID }
    }
    const object = await s3.send(
      new GetObjectCommand({ Bucket: bucket(), Key: u.StagingKey }),
    )
    check(
      object.ContentLength && object.ContentLength <= maxBytes,
      'Uploaded file is too large.',
    )
    const { full, thumb } = await processImage(
      await object.Body!.transformToByteArray(),
    )
    const storageKey = 'published/' + u.UploadID + '/full.webp',
      thumbnailKey = 'published/' + u.UploadID + '/thumb.webp'
    for (const [name, bytes] of [
      ['full', full.data],
      ['thumb', thumb],
    ] as const)
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket(),
          Key: 'processed/' + u.UploadID + '/' + name + '.webp',
          Body: bytes,
          ContentType: 'image/webp',
        }),
      )
    const imageId = Number(
      (
        await get(
          db,
          'SELECT COALESCE(MAX(ImageID),0)+1 nextId FROM IMAGE_ASSET',
        )
      )[0].nextId,
    )
    await db.execute(
      "INSERT INTO IMAGE_ASSET(ImageID,AssetPath,AltText,MimeType,Width,Height,FileSizeBytes,IsActive,StorageType,StorageKey,ThumbnailKey,UploadedByEmployeeID,UploadedAt) VALUES (?,?,?,'image/webp',?,?,?,0,'s3',?,?,?,UTC_TIMESTAMP(6))",
      [
        imageId,
        origin() + '/' + storageKey,
        input.altText.trim(),
        full.info.width,
        full.info.height,
        full.data.length,
        storageKey,
        thumbnailKey,
        employee,
      ],
    )
    await db.execute(
      "UPDATE IMAGE_UPLOAD SET Status='Ready',ImageID=? WHERE UploadID=?",
      [imageId, u.UploadID],
    )
    await db.commit()
    return {
      imageId,
      altText: input.altText.trim(),
      assetPath: origin() + '/' + storageKey,
      preview: 'data:image/webp;base64,' + thumb.toString('base64'),
      uploadId: u.UploadID,
    }
  } catch (e) {
    await db.rollback()
    throw e
  }
}

export async function commitUploadAssets(
  db: PoolConnection,
  employee: number,
  item: number,
  pool: number[],
) {
  for (const imageId of pool) {
    const asset = (
      await get(db, 'SELECT * FROM IMAGE_ASSET WHERE ImageID=?', [imageId])
    )[0]
    check(asset, 'Photo no longer exists.')
    if (asset.IsActive) continue
    const u = (
      await get(
        db,
        "SELECT *,ExpiresAt>UTC_TIMESTAMP(6) alive FROM IMAGE_UPLOAD WHERE ImageID=? AND Status='Ready' FOR UPDATE",
        [imageId],
      )
    )[0]
    check(
      u && u.EmployeeID === employee && u.MenuItemID === item && u.alive,
      'This staged photo is not available for this product.',
    )
    for (const [name, key] of [
      ['full', asset.StorageKey],
      ['thumb', asset.ThumbnailKey],
    ])
      await s3.send(
        new CopyObjectCommand({
          Bucket: bucket(),
          Key: key,
          CopySource:
            bucket() + '/processed/' + u.UploadID + '/' + name + '.webp',
          MetadataDirective: 'REPLACE',
          ContentType: 'image/webp',
          CacheControl: 'public,max-age=31536000,immutable',
        }),
      )
    await db.execute('UPDATE IMAGE_ASSET SET IsActive=1 WHERE ImageID=?', [
      imageId,
    ])
    await db.execute(
      "UPDATE IMAGE_UPLOAD SET Status='Committed' WHERE UploadID=?",
      [u.UploadID],
    )
  }
}

export async function cleanupMedia(db: PoolConnection) {
  // Only uploads which never committed are eligible. Retain detached shared library photos.
  await db.beginTransaction()
  try {
    await db.query(
      "SELECT CatalogKey FROM CATALOG_VERSION WHERE CatalogKey IN ('public_catalog','menu_presentation') ORDER BY CatalogKey FOR UPDATE",
    )
    const uploads = await get(
      db,
      "SELECT u.*,a.StorageKey,a.ThumbnailKey FROM IMAGE_UPLOAD u LEFT JOIN IMAGE_ASSET a USING(ImageID) WHERE u.Status IN ('Pending','Ready','Failed','Expired') AND u.ExpiresAt<DATE_SUB(UTC_TIMESTAMP(6),INTERVAL 7 DAY) AND NOT EXISTS(SELECT 1 FROM MENU_ITEM_IMAGE m WHERE m.ImageID=u.ImageID) AND NOT EXISTS(SELECT 1 FROM UI_IMAGE_ASSIGNMENT x WHERE x.ImageID=u.ImageID) LIMIT 50 FOR UPDATE",
    )
    for (const u of uploads) {
      const keys = [
        u.StagingKey,
        'processed/' + u.UploadID + '/full.webp',
        'processed/' + u.UploadID + '/thumb.webp',
        u.StorageKey,
        u.ThumbnailKey,
      ].filter(Boolean)
      const deleted = await s3.send(
        new DeleteObjectsCommand({
          Bucket: bucket(),
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        }),
      )
      if (deleted.Errors?.length)
        throw new Error('Media cleanup could not delete every object')
      await db.execute('DELETE FROM IMAGE_UPLOAD WHERE UploadID=?', [
        u.UploadID,
      ])
      if (u.ImageID)
        await db.execute(
          'DELETE FROM IMAGE_ASSET WHERE ImageID=? AND IsActive=0',
          [u.ImageID],
        )
    }
    await db.commit()
    return { removed: uploads.length }
  } catch (e) {
    await db.rollback()
    throw e
  }
}
