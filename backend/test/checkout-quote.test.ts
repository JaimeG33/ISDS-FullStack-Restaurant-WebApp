import assert from 'node:assert/strict'
import test from 'node:test'
import { CheckoutValidationError, quoteCheckout, validateCheckoutInput } from '../src/checkout-quote.js'

const catalog = {
  catalogVersion: '7',
  products: [{ menuItemId: 101, name: 'Classic', status: 'Active' }],
  variants: [{ variantId: 201, menuItemId: 101, name: 'Standard', price: '6.49', basePrepSeconds: 180, isAvailable: 1 }],
  ingredients: [{ ingredientId: 1002, name: 'Patty', isActive: 1 }],
  recipes: [{ variantId: 201, ingredientId: 1002, quantityRequired: '1.000' }],
  modifications: [{ menuItemId: 101, ingredientId: 1002, isAvailable: 1, canAdd: 1, canRemove: 0, minFinalQty: '1.000', maxFinalQty: '3.000', addPricePerUnit: '2.00', removePricePerUnit: '0.00', addedPrepSecPerUnit: 30, removedPrepSecPerUnit: 0 }],
}

test('server quote uses catalog prices and exact cents, ignoring browser totals', () => {
  const input = validateCheckoutInput({ lines: [{ menuItemId: 101, variantId: 201, quantity: 2, ingredientDeltas: [{ ingredientId: 1002, quantityDelta: '1.000' }] }], total: '0.01' })
  const quote = quoteCheckout(catalog, input)
  assert.equal(quote.lines[0].unitFinalPrice, '8.49')
  assert.equal(quote.lines[0].modifications[0].quantityDelta, '1.00')
  assert.equal(quote.subtotal, '16.98')
  assert.equal(quote.tax, '1.53')
  assert.equal(quote.total, '18.51')
  assert.equal(quote.estimatedPrepSeconds, 525)
})

test('server rejects variant-parent mismatch and invalid customization', () => {
  const otherVariant = validateCheckoutInput({ lines: [{ menuItemId: 101, variantId: 999, quantity: 1, ingredientDeltas: [] }] })
  assert.throws(() => quoteCheckout(catalog, otherVariant), CheckoutValidationError)
  const removal = validateCheckoutInput({ lines: [{ menuItemId: 101, variantId: 201, quantity: 1, ingredientDeltas: [{ ingredientId: 1002, quantityDelta: '-1.000' }] }] })
  assert.throws(() => quoteCheckout(catalog, removal), CheckoutValidationError)
  assert.throws(() => validateCheckoutInput({ lines: [{ menuItemId: 101, variantId: 201, quantity: 1, ingredientDeltas: [{ ingredientId: 1002, quantityDelta: '0.001' }] }] }), CheckoutValidationError)
})
