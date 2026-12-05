import { useState } from 'react'
import type { Draft, Catalog, Rule } from './ManagerMenu'
import { checkRecipe } from '../../data/recipe-check'
const flag = (v: boolean | number) => v === true || v === 1
const blank = (): Rule => ({
  ingredientId: 0,
  minFinalQty: '0',
  maxFinalQty: '0',
  addPricePerUnit: '0',
  removePricePerUnit: '0',
  addedPrepSecPerUnit: 0,
  removedPrepSecPerUnit: 0,
  isAvailable: false,
  canAdd: false,
  canRemove: false,
})
export function MenuIngredients({
  draft,
  catalog,
  change,
  create,
  recipe,
}: {
  draft: Draft
  catalog: Catalog
  change: (d: Draft) => void
  create?: (index: number) => void
  recipe: boolean
}) {
  const [variant, select] = useState(0)
  const index = Math.min(variant, draft.variants.length - 1),
    v = draft.variants[index]
  const rows = recipe ? (v?.recipe ?? []) : draft.rules
  const ingredient = (id: number) =>
    catalog.ingredients.find((i) => i.ingredientId === id)
  const replace = (i: number, patch: object) => {
    if (recipe)
      change({
        ...draft,
        variants: draft.variants.map((r, j) =>
          j === index
            ? {
                ...r,
                recipe: r.recipe.map((n, k) =>
                  k === i ? { ...n, ...patch } : n,
                ),
              }
            : r,
        ),
      })
    else
      change({
        ...draft,
        rules: draft.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)),
      })
  }
  function remove(i: number) {
    if (recipe)
      change({
        ...draft,
        variants: draft.variants.map((r, j) =>
          j === index
            ? { ...r, recipe: r.recipe.filter((_, k) => k !== i) }
            : r,
        ),
      })
    else change({ ...draft, rules: draft.rules.filter((_, j) => j !== i) })
  }
  return (
    <section>
      {recipe && (
        <label>
          Configuration recipe
          <select
            value={index}
            onChange={(e) => select(Number(e.target.value))}
          >
            {draft.variants.map((v, i) => (
              <option key={v.variantId ?? i} value={i}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="section-actions">
        {recipe && create && (
          <button type="button" onClick={() => create(index)}>
            ＋ Create new ingredient
          </button>
        )}{' '}
        {recipe && create && index > 0 && (
          <button
            type="button"
            onClick={() => {
              if (
                !rows.length ||
                confirm('Replace this recipe with a copy of the first?')
              )
                change({
                  ...draft,
                  variants: draft.variants.map((x, i) =>
                    i === index
                      ? {
                          ...x,
                          recipe: draft.variants[0].recipe.map((r) => ({
                            ...r,
                          })),
                        }
                      : x,
                  ),
                })
            }}
          >
            Copy first recipe
          </button>
        )}
        <h3>{recipe ? 'Standard Recipe' : 'Allowed Modifications'}</h3>
        <button
          type="button"
          disabled={recipe && !v}
          onClick={() => {
            if (recipe)
              change({
                ...draft,
                variants: draft.variants.map((r, j) =>
                  j === index
                    ? {
                        ...r,
                        recipe: [
                          ...r.recipe,
                          { ingredientId: 0, quantityRequired: '1' },
                        ],
                      }
                    : r,
                ),
              })
            else change({ ...draft, rules: [...draft.rules, blank()] })
          }}
        >
          Add ingredient
        </button>
      </div>
      {rows.map((row, i) => {
        const r = row as Rule,
          qty = 'quantityRequired' in row ? row.quantityRequired : ''
        const info = ingredient(row.ingredientId)
        return (
          <details
            className="ingredient-row"
            key={(recipe ? index : 'rule') + '-' + i}
          >
            <summary>
              <strong>{info?.name ?? 'Choose ingredient'}</strong>
              <span>
                {recipe
                  ? Number(qty) + ' ' + (info?.usageUnit ?? 'units')
                  : 'Final quantity ' +
                    Number(r.minFinalQty) +
                    '–' +
                    Number(r.maxFinalQty)}
              </span>
              {!recipe && (
                <span>
                  {flag(r.isAvailable) ? 'Enabled' : 'Disabled'} · Add $
                  {Number(r.addPricePerUnit).toFixed(2)} · Remove $
                  {Number(r.removePricePerUnit).toFixed(2)}
                </span>
              )}
            </summary>
            <div className="field-grid">
              <div className="ingredient-choice">
                <label>
                  Ingredient
                  <select
                    required
                    value={row.ingredientId || ''}
                    onChange={(e) =>
                      replace(i, { ingredientId: Number(e.target.value) })
                    }
                  >
                    <option value="">Choose ingredient</option>
                    {catalog.ingredients
                      .filter(
                        (g) =>
                          g.isActive || g.ingredientId === row.ingredientId,
                      )
                      .map((g) => (
                        <option
                          disabled={!g.isActive}
                          key={g.ingredientId}
                          value={g.ingredientId}
                        >
                          {g.name} ({g.usageUnit})
                        </option>
                      ))}
                  </select>
                </label>
                <button type="button" onClick={() => remove(i)}>
                  Remove
                </button>
              </div>
              {recipe ? (
                <>
                  <label>
                    Quantity per item ({info?.usageUnit ?? 'units'})
                    <input
                      type="number"
                      required
                      min="1"
                      step="1"
                      value={qty ? Number(qty) : ''}
                      onChange={(e) =>
                        replace(i, { quantityRequired: e.target.value })
                      }
                    />
                  </label>
                  <p>
                    On hand: {info?.balance ?? '—'} {info?.usageUnit}
                  </p>
                </>
              ) : (
                <>
                  {(
                    [
                      ['isAvailable', 'Available'],
                      ['canAdd', 'Allow additions'],
                      ['canRemove', 'Allow removals'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      <input
                        type="checkbox"
                        checked={flag(r[key])}
                        onChange={(e) =>
                          replace(i, { [key]: e.target.checked })
                        }
                      />
                      {label}
                    </label>
                  ))}
                  {(
                    [
                      ['minFinalQty', 'Minimum final quantity', false],
                      ['maxFinalQty', 'Maximum final quantity', false],
                      ['addPricePerUnit', 'Price per addition ($)', true],
                      ['removePricePerUnit', 'Price per removal ($)', true],
                      ['addedPrepSecPerUnit', 'Seconds per addition', false],
                      ['removedPrepSecPerUnit', 'Seconds per removal', false],
                    ] as const
                  ).map(([key, label, price]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="number"
                        required
                        min="0"
                        step={price ? '0.01' : '1'}
                        value={price ? r[key] : Number(r[key])}
                        onChange={(e) =>
                          replace(i, {
                            [key]:
                              key === 'addedPrepSecPerUnit' ||
                              key === 'removedPrepSecPerUnit'
                                ? e.target.valueAsNumber
                                : e.target.value,
                          })
                        }
                      />
                    </label>
                  ))}
                </>
              )}
            </div>
          </details>
        )
      })}
      {!rows.length && <p>No ingredients listed.</p>}
      {draft.variants.map((v, i) => {
        const { errors, shortages } = checkRecipe(
          v.recipe,
          draft.rules,
          catalog.ingredients,
        )
        return errors.length || shortages.length ? (
          <p key={i}>
            {v.name} — {errors.join(' ')}{' '}
            {shortages.length ? 'Out of stock: ' + shortages.join(' ') : ''}
          </p>
        ) : null
      })}
    </section>
  )
}
