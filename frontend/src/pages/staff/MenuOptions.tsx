import { useState } from 'react'
import type { Draft, Variant } from './ManagerMenu'

export function MenuOptions({
  draft,
  change,
  renderPhoto,
  dimension,
}: {
  draft: Draft
  change: (d: Draft) => void
  renderPhoto: (index: number) => import('react').ReactNode
  dimension: 'sizes' | 'variations'
}) {
  const [selected, select] = useState(0),
    [newSize, size] = useState(''),
    [newType, type] = useState(''),
    [copy, copyFrom] = useState('')
  const sizes = draft.sizes,
    types = draft.variations
  const definitions = dimension === 'sizes' ? sizes : types,
    key = dimension === 'sizes' ? 'sizeId' : 'variationId'
  function apply(next: Draft) {
    change({
      ...next,
      variants: next.variants.map((v) => ({
        ...v,
        name:
          [
            next.sizes.find((s) => s.sizeId === v.sizeId)?.name,
            next.variations.find((t) => t.variationId === v.variationId)?.name,
          ]
            .filter(Boolean)
            .join(' / ') || 'Standard',
      })),
    })
  }
  const label = dimension === 'sizes' ? 'size' : 'variation'
  const variant = draft.variants[Math.min(selected, draft.variants.length - 1)]
  function update(patch: Partial<Variant>) {
    apply({
      ...draft,
      variants: draft.variants.map((v, i) =>
        i === selected ? { ...v, ...patch } : v,
      ),
    })
  }
  return (
    <section className="option-editor">
      <div className="section-actions">
        <h3>{dimension === 'sizes' ? 'Sizes' : 'Variations'}</h3>
        <button
          type="button"
          onClick={() => {
            const name = prompt('New ' + label + ' name')
            if (name?.trim())
              apply({
                ...draft,
                [dimension]: [
                  ...definitions,
                  { [key]: -Date.now(), name: name.trim() },
                ],
              })
          }}
        >
          Add {label}
        </button>
      </div>
      {!definitions.length && (
        <p>
          No {dimension} are defined for this product. Standard configurations
          remain editable below.
        </p>
      )}
      <div className="field-grid">
        {definitions.map((d, i) => (
          <label
            key={
              key === 'sizeId'
                ? (d as (typeof sizes)[number]).sizeId
                : (d as (typeof types)[number]).variationId
            }
          >
            {label} name
            <input
              maxLength={50}
              required
              value={d.name}
              onChange={(e) =>
                apply({
                  ...draft,
                  [dimension]: definitions.map((r, j) =>
                    j === i ? { ...r, name: e.target.value } : r,
                  ),
                })
              }
            />
            <span className="bar">
              {[-1, 1].map((step) => (
                <button
                  type="button"
                  key={step}
                  disabled={!definitions[i + step]}
                  onClick={() => {
                    const rows = definitions.slice()
                    ;[rows[i], rows[i + step]] = [rows[i + step], rows[i]]
                    apply({ ...draft, [dimension]: rows })
                  }}
                >
                  {step < 0 ? 'Move up' : 'Move down'}
                </button>
              ))}
            </span>
          </label>
        ))}
      </div>
      {dimension === 'variations' && !definitions.length ? null : (
        <>
          <h3>Sellable configurations</h3>
          <label>
            Choose configuration
            <select
              value={Math.min(selected, draft.variants.length - 1)}
              onChange={(e) => select(Number(e.target.value))}
            >
              {draft.variants.map((v, i) => (
                <option key={v.variantId ?? 'new' + i} value={i}>
                  {v.name}
                  {!v.variantId ? ' (new)' : ''}
                </option>
              ))}
            </select>
          </label>
          {variant && (
            <div className="field-grid">
              <label>
                Size
                <select
                  value={variant.sizeId ?? ''}
                  onChange={(e) =>
                    update({ sizeId: Number(e.target.value) || null })
                  }
                >
                  <option value="">No size</option>
                  {sizes.map((s) => (
                    <option key={s.sizeId} value={s.sizeId}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Variation
                <select
                  value={variant.variationId ?? ''}
                  onChange={(e) =>
                    update({ variationId: Number(e.target.value) || null })
                  }
                >
                  <option value="">No variation</option>
                  {types.map((t) => (
                    <option key={t.variationId} value={t.variationId}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Price ($)
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={variant.price}
                  onChange={(e) => update({ price: e.target.value })}
                />
              </label>
              <label>
                Preparation seconds
                <input
                  required
                  type="number"
                  min="0"
                  max="86400"
                  step="1"
                  value={variant.basePrepSeconds}
                  onChange={(e) =>
                    update({ basePrepSeconds: e.target.valueAsNumber })
                  }
                />
              </label>
              <label>
                Calories (optional)
                <input
                  type="number"
                  min="0"
                  max="4294967295"
                  step="1"
                  value={variant.calories ?? ''}
                  onChange={(e) =>
                    update({
                      calories:
                        e.target.value === '' ? null : e.target.valueAsNumber,
                    })
                  }
                />
              </label>
              <label>
                Description (optional)
                <textarea
                  maxLength={10000}
                  value={variant.optionDescription ?? ''}
                  onChange={(e) =>
                    update({ optionDescription: e.target.value || null })
                  }
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={
                    !variant.variantId && draft.product.status !== 'Draft'
                  }
                  checked={!!variant.isAvailable}
                  onChange={(e) => update({ isAvailable: e.target.checked })}
                />{' '}
                Enable sales
              </label>
              <label>
                <input
                  type="radio"
                  name="configuration-default"
                  disabled={
                    !variant.variantId && draft.product.status !== 'Draft'
                  }
                  checked={!!variant.isDefault}
                  onChange={() =>
                    apply({
                      ...draft,
                      variants: draft.variants.map((v, i) => ({
                        ...v,
                        isDefault: i === selected,
                      })),
                    })
                  }
                />{' '}
                Default configuration
              </label>
            </div>
          )}
          {variant &&
            renderPhoto(Math.min(selected, draft.variants.length - 1))}
          <details className="ingredient-row">
            <summary>Add a sellable configuration</summary>
            <div className="field-grid">
              <label>
                Size
                <select value={newSize} onChange={(e) => size(e.target.value)}>
                  <option value="">No size</option>
                  {sizes.map((s) => (
                    <option key={s.sizeId} value={s.sizeId}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Variation
                <select value={newType} onChange={(e) => type(e.target.value)}>
                  <option value="">No variation</option>
                  {types.map((t) => (
                    <option key={t.variationId} value={t.variationId}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Copy recipe and values (optional)
                <select value={copy} onChange={(e) => copyFrom(e.target.value)}>
                  <option value="">Start empty</option>
                  {draft.variants.map((v, i) => (
                    <option key={i} value={i}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => {
                  const sizeId = Number(newSize) || null,
                    variationId = Number(newType) || null
                  if (
                    draft.variants.some(
                      (v) =>
                        (v.sizeId ?? null) === sizeId &&
                        (v.variationId ?? null) === variationId,
                    )
                  ) {
                    alert('That configuration already exists.')
                    return
                  }
                  const source =
                    copy === '' ? undefined : draft.variants[Number(copy)]
                  apply({
                    ...draft,
                    variants: [
                      ...draft.variants,
                      {
                        name: 'Standard',
                        price: source?.price ?? '0.00',
                        basePrepSeconds: source?.basePrepSeconds ?? 0,
                        calories: source?.calories ?? null,
                        optionDescription: source?.optionDescription ?? null,
                        recipe: source?.recipe.map((r) => ({ ...r })) ?? [],
                        isDefault: false,
                        isAvailable: false,
                        sizeId,
                        variationId,
                      },
                    ],
                  })
                  select(draft.variants.length)
                }}
              >
                Add configuration
              </button>
            </div>
            <p>
              {draft.product.status === 'Draft'
                ? 'Choose a default and enable sales for the options you want to publish.'
                : 'Save new options first, then set the recipe and enable sales.'}
            </p>
          </details>
        </>
      )}
    </section>
  )
}
