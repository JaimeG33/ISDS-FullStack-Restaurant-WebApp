import { useState, useEffect } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'
import './setup.css'
type Revision = { version: string; presentationVersion: string }
type Entry = {
  unit?: string
  buy?: string
  factor?: string
  allergy?: string
  id: number
  name: string
  state: string
}
type Data = Revision & {
  items: Entry[]
  ingredients: Entry[]
  links: { ingredient: number; item: number }[]
  options: { id: number; name: string }[]
}
type Result = Revision & { created: number }
export function IngredientForm({
  options = [],
  existing = [],
  submit,
  cancel,
}: {
  options?: Data['options']
  existing?: Entry[]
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
  const factor = Number(fields.factor),
    count = Number(fields.count)
  const valid =
    /^\d{1,8}(\.\d{1,4})?$/.test(fields.factor) &&
    factor > 0 &&
    /^\d{1,9}(\.\d{1,3})?$/.test(fields.count)
  const balance = valid
    ? Math.round((factor * count + Number.EPSILON) * 1000) / 1000
    : 0
  const unit = fields.unit.trim() || 'recipe unit'
  const duplicate = existing.find(
    (x) => x.name.trim().toLowerCase() === fields.name.trim().toLowerCase(),
  )
  const ready =
    !duplicate &&
    valid &&
    balance < 1e9 &&
    (count === 0 || balance > 0) &&
    [fields.name, fields.unit, fields.buy].every((x) => x.trim())
  return (
    <section className="setupBox">
      <h2>New ingredient</h2>
      <div className="ingredientSetup">
        <div>
          <div className="setupGrid">
            {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
              <label key={k}>
                {labels[k]}
                {k !== 'allergy' && ' *'}
                <input
                  maxLength={k === 'name' ? 150 : k === 'allergy' ? 255 : 30}
                  inputMode={
                    k === 'factor' || k === 'count' ? 'decimal' : undefined
                  }
                  value={fields[k]}
                  onChange={(e) => set({ ...fields, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          {duplicate && (
            <p role="alert">
              {duplicate.name} already exists.{' '}
              {duplicate.state === 'Archived'
                ? 'Restore it in Drafts & archive.'
                : 'Select it from the recipe ingredient list. Use Inventory to restock it.'}
            </p>
          )}
          <p>
            Use zero if stock arrives later. A positive opening quantity creates
            a restock entry in Inventory.
          </p>
        </div>
        <aside className="usagePreview">
          <span className="eyebrow">Inventory preview</span>
          <h3>{fields.name.trim() || 'New ingredient'}</h3>
          <p aria-live="polite">
            {valid && balance < 1e9 && (count === 0 || balance > 0) ? (
              <>
                Opening balance{' '}
                <strong>
                  {balance.toLocaleString()} × {unit}
                </strong>
                <br />
                One {fields.buy || 'purchase'} supplies {factor} × {unit}.
              </>
            ) : (
              'Check the conversion and opening quantity.'
            )}
          </p>
          <h4>Example order</h4>
          <p>
            For a recipe using one unit, the order deducts the following amounts
            when changes are allowed.
          </p>
          {['Standard', 'One extra', 'Removed'].map((label, i) => (
            <div className="setupRecord" key={label}>
              {label}
              <strong>
                {[1, 2, 0][i]} × {unit}
              </strong>
            </div>
          ))}
        </aside>
      </div>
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
          disabled={!ready}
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
  [
    '✎',
    'Edit recipes & ingredients',
    'Change existing recipes, configuration photos, purchase conversions and allergens.',
  ],
]
function Conversion({
  item,
  save,
}: {
  item: Entry
  save: (body: object) => void
}) {
  const [buy, setBuy] = useState(item.buy ?? ''),
    [factor, setFactor] = useState(String(Number(item.factor))),
    [allergy, setAllergy] = useState(item.allergy ?? '')
  return (
    <details>
      <summary>Edit ingredient</summary>
      <label>
        Purchase unit
        <input value={buy} onChange={(e) => setBuy(e.target.value)} />
      </label>
      <label>
        How many {item.unit} units are in one {buy || 'purchase'}?
        <input
          inputMode="decimal"
          value={factor}
          onChange={(e) => setFactor(e.target.value)}
        />
      </label>
      <label>
        Allergens
        <input value={allergy} onChange={(e) => setAllergy(e.target.value)} />
      </label>
      <p>
        This conversion applies to future restocks. Current stock, past
        movements and quantities per recipe stay in {item.unit} units.
      </p>
      <button
        onClick={() =>
          save({ action: 'conversion', id: item.id, buy, factor, allergy })
        }
      >
        Save ingredient changes
      </button>
    </details>
  )
}
export function MenuSetup({
  request,
  categories,
  confirmation,
  open,
  refresh,
}: {
  request: ManagerRequest
  categories: { id: number; name: string; active: number }[]
  confirmation: string
  open: (id: number) => void
  refresh: () => Promise<void>
}) {
  const [data, set] = useState<Data>(),
    [page, go] = useState(-1),
    [message, say] = useState(confirmation),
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
        : x.state !== 'Archived' && (page !== 4 || x.state !== 'Draft')),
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
              existing={data.ingredients}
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
                          {page !== 4 &&
                            blocked &&
                            'Remove working recipe and customization links before archiving.'}
                        </p>
                      )}
                    </div>
                    {page === 4 ? (
                      x.kind === 'item' ? (
                        <button onClick={() => open(x.id)}>Edit recipe</button>
                      ) : (
                        <Conversion item={x} save={send} />
                      )
                    ) : page === 3 && !restore ? (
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
