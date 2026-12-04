import { MenuPhoto, MenuTitle } from '../components/MenuCardContent'
import { useState } from 'react'
import { CatalogStatus, useCatalog } from '../state/catalog'
import { NavBar, SiteFooter } from '../components/NavBar'
import { Pill } from '../components/ui'
import { money, prepLabel } from '../data/menu'
import { useStore } from '../state/store'

/** C2 · Menu — UC 2.1 steps 1 & 5. Tapping + opens the customize modal (C3). */
export function Menu() {
  const { data } = useCatalog()
  const menu = data?.items ?? []
  const categoryList = data?.categories ?? []
  const { openCustomize } = useStore()
  const [filter, setFilter] = useState(0)
  const items = !categoryList.some((c) => c.id === filter)
    ? menu
    : data!.memberships
        .filter((m) => m.categoryId === filter)
        .flatMap((m) => menu.filter((i) => i.id === String(m.menuItemId)))

  return (
    <div className="page">
      <NavBar active="menu" />
      <main className="section menu-page">
        <CatalogStatus />
        <div className="section__head">
          <h1 className="display page-title page-title--lg">Menu</h1>
          <div className="filters" role="group" aria-label="Filter by category">
            {([{ id: 0, name: 'All' }, ...categoryList] as const).map((c) => (
              <button
                key={c.id}
                type="button"
                className="filter"
                aria-pressed={filter === c.id}
                onClick={() => setFilter(c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        <div className="menu-grid">
          {items.map((item) => (
            <article
              key={item.id}
              className={`menu-card card${item.soldOut ? ' menu-card--sold-out' : ''}`}
            >
              <MenuPhoto photo={item.photo} name={item.name}>
                {item.badge && <Pill tone="blue">{item.badge}</Pill>}
                {item.soldOut && (
                  <Pill tone="grey">
                    {item.configurationError
                      ? 'Unavailable'
                      : item.availabilityLabel}
                  </Pill>
                )}
              </MenuPhoto>
              <div className="menu-card__body">
                <MenuTitle name={item.name} description={item.description} />
                <p className="menu-card__meta">
                  <span>{prepLabel(item.prepSeconds)}</span>
                  {item.tags.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </p>
                <div className="menu-card__foot">
                  <span className="display menu-card__price">
                    {money(item.price)}
                    {item.sizes ? '+' : ''}
                  </span>
                  <button
                    type="button"
                    className="add-btn"
                    disabled={item.soldOut}
                    onClick={() => openCustomize(item.id)}
                    aria-label={
                      item.soldOut
                        ? `${item.name} is unavailable`
                        : `Add ${item.name}`
                    }
                  >
                    +
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
