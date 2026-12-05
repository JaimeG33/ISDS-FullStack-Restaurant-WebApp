import { MenuSetup, IngredientForm } from './MenuSetup'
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
  configurationImageId?: number | null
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
export function ManagerMenu({
  request,
  setup = false,
}: {
  request: ManagerRequest
  setup?: boolean
}) {
  const [step, stage] = useState(0),
    [inline, add] = useState<number>(),
    [positions, place] = useState<Record<string, number>>({}),
    [confirmation, confirmSave] = useState(''),
    [generation, reload] = useState(0)
  const stages = ['Details', 'Options', 'Recipe', 'Extras', 'Review']
  function jump(i: number) {
    stage(i)
    show(i === 2 ? 3 : i === 3 ? 2 : 0)
    add(undefined)
    dialog.current?.scrollTo(0, 0)
  }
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
    if (catalog && !dialog.current?.open) dialog.current?.showModal()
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
      jump(0)
      if (setup && d.products[0].status !== 'Draft') show(3)
      place({})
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
  const guided = setup && draft?.product.status === 'Draft'
  const alert = error && <p role="alert">{error}</p>
  return (
    <div className="alter">
      {!draft && alert}
      {!draft && error && (
        <button onClick={() => run(refresh)}>Reload menu</button>
      )}
      {setup ? (
        <MenuSetup
          confirmation={confirmation}
          key={generation}
          request={request}
          categories={view.categories}
          open={open}
          refresh={refresh}
        />
      ) : (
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
                              setError(
                                'Enter a position from 1 to ' + ids.length,
                              )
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
      )}
      {catalog && draft && (
        <dialog
          ref={dialog}
          className={guided ? 'setupDialog' : ''}
          aria-label="Edit product"
          onCancel={(e) => {
            e.preventDefault()
            if (!busy) close()
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (inline !== undefined) return
              const publish =
                (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                  'value',
                ) === 'publish'
              void run(async () => {
                const saved = await request<
                  Pick<Overview, 'version' | 'presentationVersion'>
                >('menu/items/' + draft.product.menuItemId, {
                  ...draft,
                  positions,
                  product: {
                    ...draft.product,
                    status: guided
                      ? publish
                        ? 'Active'
                        : 'Draft'
                      : draft.product.status,
                  },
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
                if (setup) {
                  confirmSave(
                    !guided
                      ? draft.product.name + ' updated.'
                      : publish
                        ? draft.product.name +
                          ' published. Check Menu for availability.'
                        : draft.product.name + ' saved as a draft.',
                  )
                  reload((n) => n + 1)
                  await refresh()
                  return
                }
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
              {guided && (
                <>
                  <h2>{draft.product.name} · Draft</h2>
                  <div className="bar">
                    {stages.map((s, i) => (
                      <button
                        type="button"
                        key={s}
                        aria-pressed={step === i}
                        onClick={() => jump(i)}
                      >
                        {i + 1} {s}
                      </button>
                    ))}
                  </div>
                  {alert}
                </>
              )}
              {guided && step < 4 && (
                <aside className="setupPreview">
                  <strong>Customer preview</strong>
                  {draft.imageId && (
                    <img
                      alt=""
                      src={
                        catalog.images.find((i) => i.imageId === draft.imageId)
                          ?.preview ??
                        catalog.images.find((i) => i.imageId === draft.imageId)
                          ?.assetPath
                      }
                    />
                  )}
                  <h3>{draft.product.name}</h3>
                  <p>{draft.product.description}</p>
                  {draft.variants.map((v, i) => (
                    <p key={i}>
                      {v.name} · {money(Number(v.price))}
                    </p>
                  ))}
                </aside>
              )}
              <div className="pair wizard" hidden={guided && step !== 0}>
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
                  {!guided && (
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
                  )}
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
              <div className="wizard" hidden={guided && step !== 1}>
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
                  {!guided && (
                    <button className="btn btn--primary">Save Changes</button>
                  )}
                  <button type="button" onClick={close}>
                    Cancel
                  </button>
                </div>
              </div>
              {!guided && alert}
              <details
                open={guided && step === 4}
                hidden={guided && step !== 4}
              >
                <summary>Customer preview</summary>
                <section
                  className="card pad-20 stack-10"
                  aria-label="Customer preview"
                >
                  <h2>Customer preview</h2>
                  {!guided && draft.product.status !== 'Active' && (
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
              {guided && step === 4 && (
                <section className="setupBox">
                  <h3>Review and publish</h3>
                  <p>
                    Positions apply only when you publish. Blank positions
                    retain the existing order. Enable sales for the default
                    configuration under Options.
                  </p>
                  {[0, ...draft.categoryIds].map((id) => (
                    <label key={id}>
                      Position in{' '}
                      {id
                        ? catalog.categories.find((c) => c.id === id)?.name
                        : 'All'}
                      <input
                        type="number"
                        min="1"
                        value={positions[id] ?? ''}
                        onChange={(e) =>
                          place({
                            ...positions,
                            [id]: e.target.value
                              ? Number(e.target.value)
                              : undefined,
                          } as Record<string, number>)
                        }
                      />
                    </label>
                  ))}
                  {draft.variants.map((v, i) => (
                    <p key={i}>
                      <strong>{v.name}</strong> · {v.basePrepSeconds}s ·{' '}
                      {v.recipe
                        .map(
                          (r) =>
                            r.quantityRequired +
                            ' × ' +
                            catalog.ingredients.find(
                              (g) => g.ingredientId === r.ingredientId,
                            )?.name,
                        )
                        .join(', ')}
                    </p>
                  ))}
                  <p>
                    Shared customization rules ·{' '}
                    {draft.rules
                      .map(
                        (r) =>
                          catalog.ingredients.find(
                            (g) => g.ingredientId === r.ingredientId,
                          )?.name,
                      )
                      .join(', ') || 'None'}
                  </p>
                </section>
              )}
              <div
                className="wizard"
                hidden={guided && ![1, 2, 3].includes(step)}
              >
                <div className="bar">
                  {tabs.map((t, i) => (
                    <button
                      type="button"
                      hidden={guided && (step !== 1 || i > 1)}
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
                    renderPhoto={(index) => {
                      if(!catalog.variants.some(v=>'configurationImageId' in v))return <p>Configuration photos need the database photo update. The main photo and gallery are available.</p>
                      const v = draft.variants[index]
                      return (
                        <details className="ingredient-row" key={index}>
                          <summary>
                            Configuration photo · {v.name} ·{' '}
                            {v.configurationImageId
                              ? 'Custom'
                              : 'Uses main photo'}
                          </summary>
                          <p>
                            Choose or upload a photo for this combination.
                            Customers see it when they select {v.name}. The menu
                            card keeps its main photo.
                          </p>
                          <MenuPhotos
                            override
                            item={draft.product.menuItemId!}
                            photos={catalog.images}
                            pool={draft.imageIds}
                            primary={v.configurationImageId ?? null}
                            request={request}
                            busy={busy}
                            onBusy={lock}
                            onError={setError}
                            change={(imageIds, id, photo) => {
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
                              setDraft({
                                ...draft,
                                imageIds,
                                imageId: draft.imageId ?? imageIds[0] ?? null,
                                variants: replace(draft.variants, index, {
                                  ...v,
                                  configurationImageId: id,
                                }),
                              })
                            }}
                          />
                        </details>
                      )
                    }}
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
                    create={guided ? add : undefined}
                    recipe={tab === 3}
                  />
                )}
              </div>
              {guided && inline !== undefined && (
                <IngredientForm
                  existing={catalog.ingredients.map((g) => ({
                    id: g.ingredientId,
                    name: g.name,
                    state: g.isActive ? 'Active' : 'Archived',
                  }))}
                  cancel={() => add(undefined)}
                  submit={(body) =>
                    run(async () => {
                      const result = await request<{
                        created: number
                        version: string
                        presentationVersion: string
                      }>('menu/setup', {
                        ...body,
                        version: catalog.version,
                        presentationVersion: catalog.presentationVersion,
                      })
                      const stock =
                        await request<Pick<Catalog, 'ingredients'>>(
                          'menu/ingredients',
                        )
                      setCatalog({ ...catalog, ...result, ...stock })
                      setDraft({
                        ...draft,
                        variants: draft.variants.map((v, i) =>
                          i === inline
                            ? {
                                ...v,
                                recipe: [
                                  ...v.recipe,
                                  {
                                    ingredientId: result.created,
                                    quantityRequired: '1',
                                  },
                                ],
                              }
                            : v,
                        ),
                      })
                      add(undefined)
                      confirmSave(
                        'Ingredient saved independently of the draft.',
                      )
                      reload((n) => n + 1)
                    })
                  }
                />
              )}
              {guided && inline === undefined && (
                <div className="bar setupActions">
                  {error && <p>{error}</p>}
                  <button type="submit">Save draft</button>
                  {step > 0 && (
                    <button type="button" onClick={() => jump(step - 1)}>
                      Back
                    </button>
                  )}
                  {step < 4 ? (
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => jump(step + 1)}
                    >
                      Continue →
                    </button>
                  ) : (
                    <button
                      type="submit"
                      key="publish"
                      value="publish"
                      className="btn btn--primary"
                    >
                      Publish item
                    </button>
                  )}
                </div>
              )}
            </fieldset>
          </form>
        </dialog>
      )}
    </div>
  )
}
