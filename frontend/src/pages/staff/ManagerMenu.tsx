import { MenuPhotos } from './MenuPhotos'
import { MenuOptions } from './MenuOptions'
import { MenuIngredients } from './MenuIngredients'
import { MenuPhoto, MenuTitle } from '../../components/MenuCardContent'
import { useAuth } from '../../auth/AuthProvider'
import { cachedValue } from '../../state/manager-cache'
import { archivedOrder, checkRecipe } from '../../data/recipe-check'
import { useEffect, useState, useRef } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'

type Product = {
  menuItemId?: number
  name: string
  description: string
  category: string
  status: string
}
type Recipe = { ingredientId: number; quantityRequired: string }
export type Variant = {
  sizeId?: number | null
  variationId?: number | null
  calories?: number | null
  optionDescription?: string | null
  archived?: boolean
  displayOrder?: number
  variantId?: number
  menuItemId?: number
  name: string
  price: string
  basePrepSeconds: number
  isDefault: boolean | number
  isAvailable: boolean | number
  recipe: Recipe[]
}
export type Rule = {
  menuItemId?: number
  ingredientId: number
  minFinalQty: string
  maxFinalQty: string
  addPricePerUnit: string
  removePricePerUnit: string
  addedPrepSecPerUnit: number
  removedPrepSecPerUnit: number
  isAvailable: boolean | number
  canAdd: boolean | number
  canRemove: boolean | number
}
export type Catalog = {
  sizes: { sizeId: number; name: string }[]
  variations: { variationId: number; name: string }[]
  version: string
  presentationVersion: string
  products: Product[]
  variants: Variant[]
  recipes: (Recipe & { variantId: number })[]
  modifications: Rule[]
  ingredients: {
    balance: string
    isActive: number
    ingredientId: number
    name: string
    usageUnit: string
  }[]
  images: {
    imageId: number
    altText: string | null
    assetPath: string
    preview?: string
  }[]
  productImages: { menuItemId: number; imageId: number; isPrimary: number }[]
}
export type Draft = {
  sizes: Catalog['sizes']
  variations: Catalog['variations']
  imageIds: number[]
  categoryIds: number[]
  primary: number
  product: Product
  variants: Variant[]
  rules: Rule[]
  imageId: number | null
}
const replace = <T,>(rows: T[], index: number, value: T) =>
  rows.map((row, i) => (i === index ? value : row))
const checked = (value: boolean | number) => value === true || value === 1

import './menu-editor.css'
import { money, prepLabel } from '../../data/menu'
type Overview = Pick<Catalog, 'version' | 'presentationVersion'> & {
  categories: { id: number; name: string; active: number }[]
  memberships: { menuItemId: number; categoryId: number; primaryFlag: number }[]
  cards: {
    id: number
    name: string
    description: string
    photo: string
    price: number
    more: boolean
    prepSeconds: number
    hidden: boolean
    issue: string
  }[]
}
type Detail = Overview & Catalog
const tabs = [
  'Alter Sizes',
  'Alter Variations',
  'Allowed Modifications',
  'Standard Recipe',
]
const move = <T,>(list: T[], from: number, to: number) => {
  const copy = list.slice()
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}
export function ManagerMenu({ request }: { request: ManagerRequest }) {
  const { accountRequest } = useAuth()
  const [view, setView] = useState<Overview | undefined>(() =>
      cachedValue<Overview>(accountRequest, 'menu/overview'),
    ),
    [filter, select] = useState(0),
    [orders, order] = useState<Record<string, number[]>>({})
  const [catalog, setCatalog] = useState<Detail>(),
    [draft, updateDraft] = useState<Draft>(),
    [dirty, mark] = useState(false)
  const [tab, show] = useState(0),
    [error, setError] = useState(''),
    [busy, lock] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = Object.keys(orders).length > 0
  function setDraft(d: Draft) {
    mark(true)
    updateDraft(d)
  }
  async function run(fn: () => Promise<void>) {
    lock(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      lock(false)
    }
  }
  async function refresh() {
    setView(await request<Overview>('menu/overview'))
  }
  useEffect(() => {
    let active = true
    void request<Overview>('menu/overview')
      .then((result) => {
        if (active) setView(result)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [request])
  useEffect(() => {
    if (catalog) dialog.current?.showModal()
  }, [catalog])
  useEffect(() => {
    if (!dirty && !pending) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    const guard = (e: HashChangeEvent) => {
      if (!confirm('Discard unsaved menu changes?')) {
        e.stopImmediatePropagation()
        history.replaceState(null, '', e.oldURL)
      }
    }
    window.addEventListener('beforeunload', warn)
    window.addEventListener('hashchange', guard, true)
    return () => {
      window.removeEventListener('beforeunload', warn)
      window.removeEventListener('hashchange', guard, true)
    }
  }, [dirty, pending])
  if (!view) return <p role="status">{error || 'Loading menu...'}</p>
  const revision = {
    version: view.version,
    presentationVersion: view.presentationVersion,
  }
  const categories = orders.categories ?? view.categories.map((c) => c.id)
  const ids =
    orders[filter] ??
    (filter
      ? view.memberships
          .filter((m) => m.categoryId === filter)
          .map((m) => m.menuItemId)
      : view.cards.map((c) => c.id))
  const selected = view.categories.find((c) => c.id === filter)
  function close() {
    if (dirty && !confirm('Discard product changes?')) return
    dialog.current?.close()
    mark(false)
    updateDraft(undefined)
    setCatalog(undefined)
    setError('')
  }
  function open(id: number) {
    if (pending) {
      setError('Save or discard your arrangement before editing.')
      return
    }
    void run(async () => {
      const [d, stock] = await Promise.all([
        request<Detail>('menu/items/' + id),
        request<Pick<Catalog, 'ingredients'>>('menu/ingredients'),
      ])
      if (!d.products.length) throw Error('Product unavailable.')
      setCatalog({ ...d, ...stock })
      show(0)
      updateDraft({
        sizes: d.sizes,
        variations: d.variations,
        imageIds: d.productImages.map((i) => i.imageId),
        product: {
          ...d.products[0],
          description: d.products[0].description ?? '',
        },
        categoryIds: d.memberships.map((m) => m.categoryId),
        primary: d.memberships.find((m) => m.primaryFlag)?.categoryId ?? 0,
        variants: d.variants
          .filter((v) => v.displayOrder !== archivedOrder)
          .map((v) => ({
            ...v,
            recipe: d.recipes.filter((r) => r.variantId === v.variantId),
          })),
        rules: d.modifications,
        imageId: d.productImages.find((i) => i.isPrimary)?.imageId ?? null,
      })
    })
  }
  function manage(action: string) {
    const name = ['create', 'rename'].includes(action)
      ? prompt('Category name', action === 'rename' ? selected?.name : '')
      : undefined
    if (
      name === null ||
      (action === 'archive' &&
        !confirm('Archive this category? Products stay on the menu.'))
    )
      return
    void run(async () => {
      await request('menu/categories', {
        ...revision,
        action,
        name,
        categoryId: filter,
      })
      await refresh()
    })
  }
  const reposition = (from: number, to: number) =>
    order({ ...orders, [filter]: move(ids, from, to) })
  const alert = error && <p role="alert">{error}</p>
  return (
    <div className="alter">
      {!draft && alert}
      {!draft && error && (
        <button onClick={() => run(refresh)}>Reload menu</button>
      )}
      <fieldset disabled={busy}>
        <div className="bar">
          {[0, ...categories].map((id) => {
            const c = view.categories.find((x) => x.id === id)
            return (
              <button
                key={id}
                className="filter"
                aria-pressed={filter === id}
                onClick={() => select(id)}
              >
                {c ? c.name + (c.active ? '' : ' (archived)') : 'All'}
              </button>
            )
          })}
          <button disabled={pending} onClick={() => manage('create')}>
            + Add New Category
          </button>
        </div>
        {selected && (
          <div className="bar">
            <button disabled={pending} onClick={() => manage('rename')}>
              Rename
            </button>
            <button
              disabled={pending}
              onClick={() => manage(selected.active ? 'archive' : 'restore')}
            >
              {selected.active ? 'Archive' : 'Restore'} category
            </button>
            {[-1, 1].map((n) => (
              <button
                key={n}
                disabled={!categories[categories.indexOf(filter) + n]}
                onClick={() =>
                  order({
                    ...orders,
                    categories: move(
                      categories,
                      categories.indexOf(filter),
                      categories.indexOf(filter) + n,
                    ),
                  })
                }
              >
                Move tab {n < 0 ? 'left' : 'right'}
              </button>
            ))}
          </div>
        )}
        {pending && (
          <div className="bar">
            <button
              className="btn btn--primary"
              onClick={() =>
                run(async () => {
                  await request('menu/order', { ...revision, orders })
                  order({})
                  await refresh()
                })
              }
            >
              Save Order
            </button>
            <button
              onClick={() =>
                run(async () => {
                  order({})
                  await refresh()
                })
              }
            >
              Discard Changes
            </button>
          </div>
        )}
        {!ids.length && (
          <p>No products in this category. Assign products from All.</p>
        )}
        <div className="menu-grid">
          {ids.map((id, i) => {
            const c = view.cards.find((x) => x.id === id)!
            return (
              <article
                data-position={i}
                className="menu-card card"
                key={id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const from = ids.indexOf(
                    Number(e.dataTransfer.getData('text/plain')),
                  )
                  if (from >= 0) reposition(from, i)
                }}
                onClick={() => open(id)}
              >
                <MenuPhoto photo={c.photo} name={c.name} />
                <div className="menu-card__body">
                  <MenuTitle name={c.name} description={c.description} />
                  <small>
                    {prepLabel(c.prepSeconds)} · {money(c.price)}
                    {c.more ? ' +' : ''}
                  </small>
                  <strong>
                    {c.hidden
                      ? 'Hidden from customers'
                      : c.issue || 'Available'}
                  </strong>
                  <div
                    className="menu-card__foot"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span
                      style={{ touchAction: 'none' }}
                      onPointerDown={(e) => {
                        if (e.pointerType !== 'mouse')
                          e.currentTarget.setPointerCapture(e.pointerId)
                      }}
                      onPointerUp={(e) => {
                        const target = document
                          .elementFromPoint(e.clientX, e.clientY)
                          ?.closest('[data-position]')
                        if (target && e.pointerType !== 'mouse')
                          reposition(
                            i,
                            Number(target.getAttribute('data-position')),
                          )
                      }}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData('text/plain', String(id))
                      }
                      title="Drag to move"
                    >
                      ⠿
                    </span>
                    <label>
                      Position{' '}
                      <input
                        key={i}
                        type="number"
                        min={1}
                        max={ids.length}
                        defaultValue={i + 1}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur()
                        }}
                        onBlur={(e) => {
                          const n = e.target.valueAsNumber
                          if (
                            Number.isInteger(n) &&
                            n >= 1 &&
                            n <= ids.length
                          ) {
                            if (n !== i + 1) reposition(i, n - 1)
                          } else {
                            e.target.value = String(i + 1)
                            setError('Enter a position from 1 to ' + ids.length)
                          }
                        }}
                      />
                    </label>
                    <button
                      className="add-btn"
                      aria-label={'Edit ' + c.name}
                      onClick={() => open(id)}
                    >
                      ✎
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </fieldset>
      {catalog && draft && (
        <dialog
          ref={dialog}
          aria-label="Edit product"
          onCancel={(e) => {
            e.preventDefault()
            if (!busy) close()
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void run(async () => {
                const saved = await request<
                  Pick<Overview, 'version' | 'presentationVersion'>
                >('menu/items/' + draft.product.menuItemId, {
                  ...draft,
                  removals: [
                    ...catalog.recipes
                      .filter((r) =>
                        draft.variants.some(
                          (v) =>
                            v.variantId === r.variantId &&
                            !v.recipe.some(
                              (n) => n.ingredientId === r.ingredientId,
                            ),
                        ),
                      )
                      .map(
                        (r) => 'recipe/' + r.variantId + '/' + r.ingredientId,
                      ),
                    ...catalog.modifications
                      .filter(
                        (r) =>
                          !draft.rules.some(
                            (n) => n.ingredientId === r.ingredientId,
                          ),
                      )
                      .map(
                        (r) =>
                          'rule/' +
                          draft.product.menuItemId +
                          '/' +
                          r.ingredientId,
                      ),
                  ],
                  version: catalog.version,
                  presentationVersion: catalog.presentationVersion,
                })
                dialog.current?.close()
                mark(false)
                updateDraft(undefined)
                setCatalog(undefined)
                const sameMembership =
                  catalog.memberships.length === draft.categoryIds.length &&
                  catalog.memberships.every((m) =>
                    draft.categoryIds.includes(m.categoryId),
                  )
                if (
                  !sameMembership ||
                  view.version !== catalog.version ||
                  view.presentationVersion !== catalog.presentationVersion
                ) {
                  await refresh()
                  return
                }
                const latest = await request<Detail>(
                  'menu/items/' + draft.product.menuItemId,
                )
                if (
                  latest.version !== saved.version ||
                  latest.presentationVersion !== saved.presentationVersion
                ) {
                  await refresh()
                  return
                }
                setView({
                  ...view,
                  ...saved,
                  cards: view.cards.map((c) =>
                    c.id === draft.product.menuItemId ? latest.cards[0] : c,
                  ),
                })
              })
            }}
          >
            <fieldset disabled={busy}>
              <button
                className="exit"
                type="button"
                aria-label="Close"
                onClick={close}
              >
                ×
              </button>
              <div className="pair">
                <MenuPhotos
                  item={draft.product.menuItemId!}
                  photos={catalog.images}
                  pool={draft.imageIds}
                  primary={draft.imageId}
                  request={request}
                  busy={busy}
                  onBusy={lock}
                  onError={setError}
                  change={(imageIds, imageId, photo) => {
                    if (photo)
                      setCatalog({
                        ...catalog,
                        images: [
                          ...catalog.images.filter(
                            (i) => i.imageId !== photo.imageId,
                          ),
                          photo,
                        ],
                      })
                    setDraft({ ...draft, imageIds, imageId })
                  }}
                />
                <div>
                  <label>
                    Item name
                    <input
                      required
                      maxLength={150}
                      value={draft.product.name}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          product: { ...draft.product, name: e.target.value },
                        })
                      }
                    />
                  </label>
                  <label>
                    Description
                    <textarea
                      value={draft.product.description}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          product: {
                            ...draft.product,
                            description: e.target.value,
                          },
                        })
                      }
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.product.status === 'Active'}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          product: {
                            ...draft.product,
                            status: e.target.checked ? 'Active' : 'Inactive',
                          },
                        })
                      }
                    />{' '}
                    Active
                  </label>
                  <strong>Categories</strong>
                  {catalog.categories.map((c) => (
                    <label key={c.id}>
                      <input
                        type="checkbox"
                        checked={draft.categoryIds.includes(c.id)}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            categoryIds: e.target.checked
                              ? [...draft.categoryIds, c.id]
                              : draft.categoryIds.filter((i) => i !== c.id),
                          })
                        }
                      />
                      {c.name}
                      {!c.active && ' (archived)'}
                    </label>
                  ))}
                  <label>
                    Primary category
                    <select
                      required
                      value={
                        draft.categoryIds.includes(draft.primary)
                          ? draft.primary
                          : ''
                      }
                      onChange={(e) =>
                        setDraft({ ...draft, primary: Number(e.target.value) })
                      }
                    >
                      <option value="">Choose primary</option>
                      {catalog.categories
                        .filter((c) => draft.categoryIds.includes(c.id))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
              </div>
              <h3>Sizes and prices</h3>
              <div className="bar">
                {draft.variants.map((v, i) => (
                  <label key={v.variantId ?? 'new' + i}>
                    {v.name} ($)
                    <input
                      required
                      type="number"
                      min="0"
                      step=".01"
                      value={v.price}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          variants: replace(draft.variants, i, {
                            ...v,
                            price: e.target.value,
                          }),
                        })
                      }
                    />
                  </label>
                ))}
                <button className="btn btn--primary">Save Changes</button>
                <button type="button" onClick={close}>
                  Cancel
                </button>
              </div>
              {alert}
              <details>
                <summary>Customer preview</summary>
                <section
                  className="card pad-20 stack-10"
                  aria-label="Customer preview"
                >
                  <h2>Customer preview</h2>
                  {draft.product.status !== 'Active' && (
                    <strong>Hidden while inactive</strong>
                  )}
                  {draft.imageId && (
                    <img
                      width="120"
                      src={
                        catalog.images.find((i) => i.imageId === draft.imageId)
                          ?.preview ??
                        catalog.images.find((i) => i.imageId === draft.imageId)
                          ?.assetPath
                      }
                      alt=""
                    />
                  )}
                  <strong>{draft.product.name || 'Product name'}</strong>
                  <p>{draft.product.description}</p>
                  {draft.variants
                    .filter((v) => !v.archived)
                    .map((v, i) => {
                      const { errors, shortages } = checkRecipe(
                        v.recipe,
                        draft.rules,
                        catalog.ingredients,
                      )
                      return (
                        <p key={i}>
                          {v.name || 'Unnamed'} / ${Number(v.price).toFixed(2)}{' '}
                          /{' '}
                          {!checked(v.isAvailable)
                            ? 'Temporarily unavailable'
                            : errors.length
                              ? 'Unavailable'
                              : shortages.length
                                ? 'Out of stock'
                                : 'Available'}
                        </p>
                      )
                    })}
                </section>
              </details>
              <div className="bar">
                {tabs.map((t, i) => (
                  <button
                    type="button"
                    key={t}
                    aria-pressed={tab === i}
                    onClick={() => show(i)}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {(tab === 0 || tab === 1) && (
                <MenuOptions
                  key={draft.product.menuItemId}
                  draft={draft}
                  change={setDraft}
                  dimension={tab === 0 ? 'sizes' : 'variations'}
                />
              )}
              {(tab === 2 || tab === 3) && (
                <MenuIngredients
                  key={tab}
                  draft={draft}
                  catalog={catalog}
                  change={setDraft}
                  recipe={tab === 3}
                />
              )}
            </fieldset>
          </form>
        </dialog>
      )}
    </div>
  )
}
