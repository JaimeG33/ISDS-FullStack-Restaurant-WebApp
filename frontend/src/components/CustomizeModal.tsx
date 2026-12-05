import { useEffect, useRef, useState } from 'react'
import { money, type MenuItem } from '../data/menu'
import { unitPrice, unitSeconds, type CartLine } from '../lib/order'
import { cartIssue } from '../lib/catalog-cart'
import { useCatalog } from '../state/catalog'
import { useStore } from '../state/store'
import { Button, Stepper, Toggle } from './ui'

/** C3 · Customize item (modal). Also used for picking a size on fries / drinks, and for "Edit" in the cart. */
export function CustomizeModal() {
  const { data } = useCatalog()
  const { customize, closeCustomize, cart } = useStore()
  if (!customize) return null
  const item = data?.items.find((item) => item.id === customize.itemId)
  if (!item || item.soldOut) return null
  const existing = customize.lineKey
    ? cart.find((l) => l.key === customize.lineKey)
    : undefined
  // key forces a fresh form each time the modal opens for a different item/line
  return (
    <ModalBody
      key={`${item.id}-${customize.lineKey ?? 'new'}`}
      item={item}
      existing={existing}
      onClose={closeCustomize}
    />
  )
}

function ModalBody({
  item: product,
  existing,
  onClose,
}: {
  item: MenuItem
  existing?: CartLine
  onClose: () => void
}) {
  const { addLine, replaceLine } = useStore()
  const [removed, setRemoved] = useState<string[]>(existing?.removed ?? [])
  const [extras, setExtras] = useState<Record<string, number>>(
    existing?.extras ?? {},
  )
  const [size, setSize] = useState<CartLine['size']>(
    existing?.size ?? product.defaultVariantId,
  )
  const item = product.variants?.find((v) => v.variantId === size) ?? product
  const [photo,choosePhoto]=useState<string>()
  const currentPhoto=photo??item.fullPhoto??item.photo
  const [qty, setQty] = useState(existing?.qty ?? 1)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  const ingredientDeltas: Record<string, string> = {}
  for (const option of item.removables ?? [])
    if (removed.includes(option.id))
      ingredientDeltas[option.id] = (-(option.quantity ?? 0)).toFixed(3)
  for (const [id, amount] of Object.entries(extras))
    if (amount > 0 && !removed.includes(id))
      ingredientDeltas[id] = amount.toFixed(3)
  const line = {
    itemId: item.id,
    removed,
    extras,
    size,
    snapshot: item,
    catalogVersion: item.catalogVersion,
    ingredientDeltas,
  }
  const each = unitPrice(line)
  const seconds = unitSeconds(line)

  const toggleRemoved = (id: string, on: boolean) => {
    setRemoved((r) =>
      on ? r.filter((x) => x !== id) : [...r.filter((x) => x !== id), id],
    )
    setExtras((e) => ({ ...e, [id]: 0 }))
  }

  const issue = cartIssue({ ...line, key: 'editing', qty }, [product])
  const save = () => {
    if (issue) return
    if (existing) replaceLine(existing.key, line, qty)
    else addLine(line, qty)
    onClose()
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
        ref={dialogRef}
      >
        <aside className="modal__item">
          <img
            onError={(e) => {
              e.currentTarget.onerror = null
              e.currentTarget.src = '/images/placeholder.svg'
            }}
            className="modal__photo"
            src={currentPhoto}
            alt={product.gallery?.find(p=>p.src===currentPhoto)?.alt??item.name}
          />
          {(product.gallery?.length??0)>1&&<div className="product-gallery" role="group" aria-label="Product photos">{product.gallery?.map((p,i)=><button key={i} type="button" aria-label={'View photo '+(i+1)+' '+p.alt} aria-pressed={currentPhoto===p.src} onClick={()=>choosePhoto(p.src)}><img src={p.thumb} alt=""/></button>)}</div>}
          {item.allergens.length > 0 && (
            <div className="stack-8">
              <p className="eyebrow">Allergens</p>
              <div className="chips">
                {item.allergens.map((a) => (
                  <span key={a} className="allergen">
                    {a}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="math math--white" aria-label="Prep time">
            <div className="math__row">
              <span>Base prep</span>
              <span>{item.prepSeconds} s</span>
            </div>
            {item.extras?.map((x) =>
              extras[x.id] ? (
                <div className="math__row" key={x.id}>
                  <span>
                    +{extras[x.id]} extra {x.short}
                  </span>
                  <span>+{extras[x.id] * x.seconds} s</span>
                </div>
              ) : null,
            )}
            {item.removables?.map((r) =>
              removed.includes(r.id) ? (
                <div className="math__row" key={r.id}>
                  <span>No {r.name.toLowerCase()}</span>
                  <span>+{(r.seconds ?? 0) * (r.quantity ?? 0)} s</span>
                </div>
              ) : null,
            )}
            <hr />
            <div className="math__row math__row--total">
              <span>This item</span>
              <span>
                {seconds === 0
                  ? 'Instant'
                  : `~${Math.round((seconds / 60) * 2) / 2} min`}
              </span>
            </div>
          </div>
        </aside>

        <div className="modal__options">
          <div className="modal__head">
            <div>
              <h2 id="modal-title" className="display modal__title">
                {item.name}
              </h2>
              <p className="muted">{item.description}</p>
            </div>
            <button
              type="button"
              className="modal__close"
              onClick={onClose}
              aria-label="Close"
            >
              ×
            </button>
          </div>

          {product.sizeChoices?.length || product.variationChoices?.length ? (
            <>
              {(['sizeId', 'variationId'] as const).map((key) => {
                const labels =
                  key === 'sizeId'
                    ? product.sizeChoices
                    : product.variationChoices
                if (!labels?.length) return null
                const other = key === 'sizeId' ? 'variationId' : 'sizeId'
                const choices = [
                  ...(product.variants?.some((v) => v[key] == null)
                    ? [{ id: 0, name: 'Standard' }]
                    : []),
                  ...labels,
                ]
                return (
                  <section className="stack-8" key={key}>
                    <p className="eyebrow">
                      {key === 'sizeId' ? 'Size' : 'Variation'}
                    </p>
                    <div
                      className="size-grid"
                      role="radiogroup"
                      aria-label={key === 'sizeId' ? 'Size' : 'Variation'}
                    >
                      {choices.map((choice) => {
                        const matches =
                          product.variants?.filter(
                            (v) => (v[key] ?? 0) === choice.id && !v.soldOut,
                          ) ?? []
                        return (
                          <button
                            type="button"
                            role="radio"
                            aria-checked={(item[key] ?? 0) === choice.id}
                            className="option option--size"
                            disabled={!matches.length}
                            key={choice.id}
                            onClick={() => {
                              const target =
                                matches.find(
                                  (v) => (v[other] ?? 0) === (item[other] ?? 0),
                                ) ?? matches[0]
                              if (target) {
                                choosePhoto(undefined);setSize(target.variantId)
                                setRemoved([])
                                setExtras({})
                              }
                            }}
                          >
                            <strong>{choice.name}</strong>
                          </button>
                        )
                      })}
                    </div>
                  </section>
                )
              })}
            </>
          ) : (
            product.sizes && (
              <section>
                <p className="eyebrow">Configuration</p>
                {product.sizes.map((s) => (
                  <button
                    type="button"
                    disabled={s.available === false}
                    key={s.id}
                    onClick={() => {
                      choosePhoto(undefined);setSize(s.id)
                      setRemoved([])
                      setExtras({})
                    }}
                  >
                    {s.name} {money(s.price)}
                  </button>
                ))}
              </section>
            )
          )}

          {!!item.removables?.length && (
            <section className="stack-8">
              <div className="option-head">
                <p className="eyebrow">What's on it</p>
                <span>Tap to remove</span>
              </div>
              {item.removables.map((r) => {
                const on = !removed.includes(r.id)
                return (
                  <div
                    key={r.id}
                    className={`option${on ? '' : ' option--off'}`}
                  >
                    <div className="option__text">
                      <strong>{r.name}</strong>
                      <span>{on ? r.amount : 'Removed · no charge'}</span>
                    </div>
                    <Toggle
                      on={on}
                      onChange={(v) => toggleRemoved(r.id, v)}
                      label={r.name}
                    />
                  </div>
                )
              })}
            </section>
          )}

          {!!item.extras?.length && (
            <section className="stack-8">
              <div className="option-head">
                <p className="eyebrow">Add extra</p>
                <span>Limits shown per ingredient</span>
              </div>
              {item.extras.map((x) => (
                <div key={x.id} className="option">
                  <div className="option__text">
                    <strong>{x.name}</strong>
                    <span>
                      +{money(x.price)} each · +{x.seconds} s
                    </span>
                  </div>
                  <Stepper
                    label={x.name}
                    value={extras[x.id] ?? 0}
                    max={removed.includes(x.id) ? 0 : x.max}
                    onChange={(n) => setExtras((e) => ({ ...e, [x.id]: n }))}
                  />
                </div>
              ))}
            </section>
          )}

          <div className="modal__footer">
            <Stepper
              label="items"
              value={qty}
              min={1}
              max={20}
              onChange={setQty}
            />
            {issue && (
              <p className="field__error" role="alert">
                {issue}
              </p>
            )}
            <Button block onClick={save} disabled={!!issue}>
              {existing ? 'Update item' : 'Add to cart'} · {money(each * qty)}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
