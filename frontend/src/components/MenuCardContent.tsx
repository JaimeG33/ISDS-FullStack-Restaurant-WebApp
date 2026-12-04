import type { ReactNode } from 'react'
export function MenuPhoto({
  photo,
  name,
  children,
}: {
  photo: string
  name: string
  children?: ReactNode
}) {
  return (
    <div className="menu-card__photo">
      <img
        src={photo}
        alt={name}
        onError={(e) => {
          if (!e.currentTarget.src.endsWith('/images/placeholder.svg'))
            e.currentTarget.src = '/images/placeholder.svg'
        }}
      />
      {children}
    </div>
  )
}
export function MenuTitle({
  name,
  description,
}: {
  name: string
  description: string
}) {
  return (
    <>
      <h2 className="display menu-card__name">{name}</h2>
      <p className="menu-card__desc">{description}</p>
    </>
  )
}
