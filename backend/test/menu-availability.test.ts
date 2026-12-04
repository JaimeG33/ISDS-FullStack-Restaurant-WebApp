/// <reference types="vite/client" />
import assert from 'node:assert/strict'
import test from 'node:test'
import { parseCatalog } from '../../frontend/src/data/catalog.js'
import { archivedOrder, checkRecipe } from '../../frontend/src/data/recipe-check.js'
import { saveProduct } from '../src/manager-catalog.js'
import type { PoolConnection } from 'mysql2/promise'

const ingredient={ingredientId:1,name:'Patty',usageUnit:'patty',balance:'1',isActive:1}
const rule={menuItemId:1,ingredientId:1,minFinalQty:'1.000',maxFinalQty:'2.000',isAvailable:1,canAdd:0,canRemove:0,addPricePerUnit:'0.00',removePricePerUnit:'0.00',addedPrepSecPerUnit:0,removedPrepSecPerUnit:0}
const variant={menuItemId:1,variantId:1,name:'Standard',price:'6.49',basePrepSeconds:180,isDefault:1,isAvailable:1}
const recipe={variantId:1,ingredientId:1,quantityRequired:'1.000'}
const catalog={formatVersion:1,catalogKey:'public_catalog',catalogVersion:'6',products:[{menuItemId:1,name:'Burger',category:'Food',description:''}],ingredients:[ingredient,{...ingredient,ingredientId:2,name:'Sauce'}],variants:[variant],recipes:[recipe],modifications:[rule],images:[],productImages:[],uiImages:[]}

test('a sauce-only sibling cannot hide the burger, even when disabled',()=>{
  for (const isAvailable of [0,1]) {
    const item=parseCatalog({...catalog,variants:[variant,{...variant,variantId:2,isDefault:0,isAvailable}],recipes:[recipe,{...recipe,variantId:2,ingredientId:2}]}).items[0]
    assert.equal(item.soldOut,false)
    assert.equal(item.variants?.length,1)
  }
})
test('stock changes independently of the cached catalog, manual pauses persist and archives disappear',()=>{
  assert.equal(parseCatalog(catalog,[1]).items[0].soldOut,true)
  assert.equal(parseCatalog(catalog,[]).items[0].soldOut,false)
  assert.equal(parseCatalog({...catalog,variants:[{...variant,isAvailable:0}]}).items[0].availabilityLabel,'Temporarily unavailable')
  assert.equal(parseCatalog({...catalog,variants:[{...variant,displayOrder:archivedOrder}]}).items[0].variants,undefined)
  assert.match(checkRecipe([recipe],[rule],[{...ingredient,balance:'0'}]).shortages[0],/Patty/)
})
test('manager rejects the incompatible recipe before writing',async()=>{
  let rolledBack=false
  const db={beginTransaction:async()=>{},rollback:async()=>{rolledBack=true},query:async(sql:string)=>sql.includes('CATALOG_VERSION')?[[{CatalogKey:'public_catalog',version:'6'},{CatalogKey:'menu_presentation',version:'1'}]]:[catalog.ingredients]} as unknown as PoolConnection
  await assert.rejects(saveProduct(db,{version:'6',presentationVersion:'1',imageId:null,product:{...catalog.products[0],status:'Active'},variants:[{...variant,recipe:[{...recipe,ingredientId:2}]}],rules:[rule]}),/Patty/)
  assert.ok(rolledBack)
})

test('size and variation identities preserve the selected configuration recipe and price',()=>{
 const selected=parseCatalog({...catalog,
 sizes:[{menuItemId:1,sizeId:10,name:'Small'},{menuItemId:1,sizeId:11,name:'Large'}],
 variations:[{menuItemId:1,variationId:20,name:'Vanilla'},{menuItemId:1,variationId:21,name:'Chocolate'}],
 variants:[{...variant,sizeId:10,variationId:20},{...variant,variantId:2,sizeId:11,variationId:21,name:'Large / Chocolate',price:'8.99',isDefault:0}],
 recipes:[recipe,{...recipe,variantId:2,quantityRequired:'2.000'}]
 }).items[0]
 assert.deepEqual(selected.sizeChoices?.map(s=>s.name),['Small','Large'])
 assert.deepEqual(selected.variationChoices?.map(s=>s.name),['Vanilla','Chocolate'])
 const large=selected.variants?.find(v=>v.variantId==='2')
 assert.equal(large?.sizeId,11);assert.equal(large?.variationId,21);assert.equal(large?.price,8.99)
})
test('fractional modification limits are rejected before database work',async()=>{
 const db={} as PoolConnection
 await assert.rejects(saveProduct(db,{version:'6',imageId:null,product:{...catalog.products[0],status:'Active'},variants:[{...variant,recipe:[recipe]}],rules:[{...rule,maxFinalQty:'1.500'}]}),/limits/)
})
