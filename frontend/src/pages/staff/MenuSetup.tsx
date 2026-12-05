import { useState, useEffect } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'
import './setup.css'
type Revision = { version: string; presentationVersion: string }
type Entry = { id: number; name: string; state: string }
type Data = Revision & {
  items: Entry[]
  ingredients: Entry[]
  links: { ingredient: number; item: number }[]
  options: { id: number; name: string }[]
}
type Result = Revision & { created: number }
export function IngredientForm({
  options = [],
  submit,
  cancel,
}: {
  options?: Data['options']
  submit: (data: object) => void
  cancel: () => void
}) {
  const [fields, set] = useState({
      name: '',
      unit: '',
      buy: '',
      factor: '1',
      count: '0',
      allergy: '',
    }),
    [links, assign] = useState<Record<number, string>>({})
  const labels = {
    name: 'Ingredient name',
    unit: 'Recipe unit (e.g. slice)',
    buy: 'Purchase unit (e.g. pack)',
    factor: 'Recipe units per purchase',
    count: 'Opening stock in purchase units',
    allergy: 'Allergens (if applicable)',
  }
  return (
    <section className="setupBox">
      <h2>New ingredient</h2>
      <div className="setupGrid">
        {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
          <label key={k}>
            {labels[k]}
            <input
              value={fields[k]}
              onChange={(e) => set({ ...fields, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <p>
        Opening inventory ·{' '}
        {Number((+fields.factor * +fields.count).toFixed(3))}{' '}
        {fields.unit || 'recipe units'}. Positive opening stock records a
        restock. Each order consumes its recipe quantity adjusted for customer
        changes.
      </p>
      {!!options.length && (
        <details>
          <summary>Assign to existing recipes (optional)</summary>Enter whole
          units per serving. Saving updates these recipes immediately.
          {options.map((o) => (
            <label key={o.id}>
              {o.name}
              <input
                type="number"
                min="1"
                value={links[o.id] ?? ''}
                onChange={(e) => assign({ ...links, [o.id]: e.target.value })}
              />
            </label>
          ))}
        </details>
      )}
      <div className="bar">
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => submit({ action: 'ingredient', ...fields, links })}
        >
          Save ingredient
        </button>
      </div>
    </section>
  )
}
const actions = [
  ['＋', 'New menu item', 'Set up placement, options, pricing and recipes.'],
  ['◇', 'New ingredient', 'Define units, allergens and opening stock.'],
  ['−', 'Remove content', 'Check dependencies before retiring an item.'],
  ['↺', 'Drafts & archive', 'Finish a draft or restore archived content.'],
]
export function MenuSetup({
  request,
  categories,
  open,
  refresh,
}: {
  request: ManagerRequest
  categories: { id: number; name: string; active: number }[]
  open: (id: number) => void
  refresh: () => Promise<void>
}) {
  const [data, set] = useState<Data>(),
    [page, go] = useState(-1),
    [message, say] = useState(''),
    [busy, lock] = useState(false),
    [query, search] = useState(''),
    [name, rename] = useState(''),
    [category, choose] = useState('')
  useEffect(() => {
    let live = true
    request<Data>('menu/setup')
      .then((d) => {
        if (live) set(d)
      })
      .catch((e) => say(e.message))
    return () => {
      live = false
    }
  }, [request])
  async function send(body: object, create = false) {
    if (!data) return
    lock(true)
    say('')
    try {
      const result = await request<Result>('menu/setup', {
        ...body,
        version: data.version,
        presentationVersion: data.presentationVersion,
      })
      go(-1)
      rename('')
      say('Saved.')
      set(await request<Data>('menu/setup'))
      await refresh()
      if (create) open(result.created)
    } catch (e) {
      say((e as Error).message)
    } finally {
      lock(false)
    }
  }
  if (!data) return <p role="status">{message || 'Loading setup…'}</p>
  const records = [
    ...data.items.map((x) => ({ ...x, kind: 'item' })),
    ...data.ingredients.map((x) => ({ ...x, kind: 'ingredient' })),
  ].filter(
    (x) =>
      x.name.toLowerCase().includes(query.toLowerCase()) &&
      (page === 3
        ? ['Draft', 'Archived'].includes(x.state)
        : x.state !== 'Archived'),
  )
  return (
    <fieldset disabled={busy} className="setup">
      <p role="status">{message}</p>
      {page === -1 ? (
        <>
          <h2>What would you like to do?</h2>
          <div className="setupGrid">
            {actions.map(([icon, title, text], i) => (
              <button
                key={title}
                className="setupTile"
                onClick={() => {
                  go(i)
                  say('')
                  search('')
                }}
              >
                <span>{icon}</span>
                <strong>{title}</strong>
                <p>{text}</p>
              </button>
            ))}
          </div>
          {data.items
            .filter((x) => x.state === 'Draft')
            .map((x) => (
              <button key={x.id} onClick={() => open(x.id)}>
                Continue {x.name} →
              </button>
            ))}
        </>
      ) : (
        <>
          <button onClick={() => go(-1)}>← All actions</button>
          {page === 0 ? (
            <section className="setupBox">
              <h2>Start a menu item</h2>
              <p>
                Create a private draft before adding photos, sizes and recipes.
              </p>
              <label>
                Item name
                <input
                  maxLength={150}
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <label>
                Primary category
                <select
                  value={category}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">Choose category</option>
                  {categories
                    .filter((c) => c.active)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
              <button
                className="btn btn--primary"
                disabled={!name.trim() || !category}
                onClick={() => send({ action: 'create', name, category }, true)}
              >
                Create draft and continue →
              </button>
            </section>
          ) : page === 1 ? (
            <IngredientForm
              options={data.options}
              submit={send}
              cancel={() => go(-1)}
            />
          ) : (
            <section className="setupBox">
              <h2>{actions[page][1]}</h2>
              <label>
                Search items and ingredients
                <input value={query} onChange={(e) => search(e.target.value)} />
              </label>
              {!records.length && <p>No matching records.</p>}
              {records.map((x) => {
                const linked =
                  x.kind === 'ingredient'
                    ? data.items.filter((i) =>
                        data.links.some(
                          (l) => l.item === i.id && l.ingredient === x.id,
                        ),
                      )
                    : []
                const blocked = linked.some((i) => i.state !== 'Archived'),
                  restore = x.state === 'Archived'
                return (
                  <div className="setupRecord" key={x.kind + x.id}>
                    <div>
                      <strong>{x.name}</strong> · {x.kind} · {x.state}
                      {!!linked.length && (
                        <p>
                          Used by {linked.map((i) => i.name).join(', ')}.{' '}
                          {blocked &&
                            'Remove working recipe and customization links before archiving.'}
                        </p>
                      )}
                    </div>
                    {page === 3 && !restore ? (
                      <button onClick={() => open(x.id)}>Resume draft</button>
                    ) : (
                      <button
                        disabled={blocked && !restore}
                        onClick={() => {
                          if (
                            confirm(
                              (restore ? 'Restore ' : 'Archive ') +
                                x.name +
                                '? Past orders are preserved. Restored items require review before publication.',
                            )
                          )
                            void send({
                              action: restore ? 'restore' : 'archive',
                              kind: x.kind,
                              id: x.id,
                            })
                        }}
                      >
                        {restore ? 'Restore' : 'Archive'}
                      </button>
                    )}
                  </div>
                )
              })}
            </section>
          )}
        </>
      )}
    </fieldset>
  )
}
