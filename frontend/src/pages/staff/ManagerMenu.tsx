import { archivedOrder, checkRecipe } from '../../data/recipe-check'
import { useEffect, useState } from 'react'
import type { ManagerRequest } from './ManagerWorkspace'

type Product = {menuItemId?:number;name:string;description:string;category:string;status:string}
type Recipe = {ingredientId:number;quantityRequired:string}
type Variant = {archived?:boolean;displayOrder?:number;variantId?:number;menuItemId?:number;name:string;price:string;basePrepSeconds:number;isDefault:boolean|number;isAvailable:boolean|number;recipe:Recipe[]}
type Rule = {menuItemId?:number;ingredientId:number;minFinalQty:string;maxFinalQty:string;addPricePerUnit:string;removePricePerUnit:string;addedPrepSecPerUnit:number;removedPrepSecPerUnit:number;isAvailable:boolean|number;canAdd:boolean|number;canRemove:boolean|number}
type Catalog = {
  version:string; products:Product[]; variants:Variant[]; recipes:(Recipe & {variantId:number})[]; modifications:Rule[]
  ingredients:{balance:string;isActive:number;ingredientId:number;name:string;usageUnit:string}[]; images:{imageId:number;altText:string|null;assetPath:string}[]
  productImages:{menuItemId:number;imageId:number;isPrimary:number}[]
}
type Draft = {product:Product; variants:Variant[]; rules:Rule[]; imageId:number|null}
const blank = ():Draft => ({product:{name:'',description:'',category:'',status:'Inactive'},variants:[],rules:[],imageId:null})
const newVariant = ():Variant => ({name:'',price:'0.00',basePrepSeconds:0,isDefault:false,isAvailable:false,recipe:[]})
const newRule = ():Rule => ({ingredientId:0,minFinalQty:'0',maxFinalQty:'0',addPricePerUnit:'0',removePricePerUnit:'0',addedPrepSecPerUnit:0,removedPrepSecPerUnit:0,isAvailable:false,canAdd:false,canRemove:false})
const replace = <T,>(rows:T[], index:number, value:T) => rows.map((row,i)=>i===index ? value : row)
const remove = <T,>(rows:T[], index:number) => rows.filter((_,i)=>i!==index)
const checked = (value:boolean|number) => value===true || value===1

export function ManagerMenu({request}:{request:ManagerRequest}) {
  const [editing,setEditing] = useState(false)
  const [catalog,setCatalog] = useState<Catalog>()
  const [draft,setDraft] = useState<Draft>(blank)
  const [error,setError] = useState('')
  const [message,setMessage] = useState('')
  const [busy,setBusy] = useState(false)
  function select(data:Catalog, id?:number) {
    const product = data.products.find(p=>p.menuItemId===id)
    setEditing(!!product)
    setDraft(product ? {
      product:{...product, description:product.description ?? ''},
      variants:data.variants.filter(v=>v.menuItemId===id).map(v=>({...v,archived:v.displayOrder===archivedOrder,recipe:data.recipes.filter(r=>r.variantId===v.variantId)})),
      rules:data.modifications.filter(r=>r.menuItemId===id),
      imageId:data.productImages.find(image=>image.menuItemId===id && image.isPrimary===1)?.imageId ?? null,
    } : blank())
  }
  async function load(id?:number) {
    const data = await request<Catalog>('menu')
    setCatalog(data)
    select(data,id)
  }
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(()=>{void load().catch(e=>setError(e.message))},[])
  async function save() {
    if (!catalog) return
    setBusy(true);setError('');setMessage('')
    try {
      const {productId} = await request<{productId:number}>('menu',{...draft,version:catalog.version})
      setMessage('Product saved.')
      setDraft({...draft,product:{...draft.product,menuItemId:productId}})
      await load(productId)
    } catch(e) {setError((e as Error).message)}
    finally {setBusy(false)}
  }
  const ingredientSelect = (value:number, update:(id:number)=>void) => <select required value={value || ''} onChange={e=>update(Number(e.target.value))}>
    <option value="">Choose an ingredient</option>
    {catalog?.ingredients.map(i=><option key={i.ingredientId} value={i.ingredientId}>{i.name} ({i.usageUnit})</option>)}
  </select>
  return <div className="stack-16">
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    <button disabled={busy} type="button" onClick={()=>void load(draft.product.menuItemId).catch(e=>setError(e.message))}>Reload catalog</button>
    {!catalog && !error && <p role="status">Loading catalog…</p>}
    {catalog && <>
      <button type="button" className="btn btn--primary" disabled={busy} onClick={()=>{
        setDraft({...blank(),variants:[{...newVariant(),name:'Standard',isDefault:true,isAvailable:true}]})
        setEditing(true);setMessage('');setError('')
      }}>Create new product</button>
      <label>Edit an existing product <select disabled={busy} value={draft.product.menuItemId ?? ''} onChange={e=>{
        select(catalog,Number(e.target.value));setMessage('');setError('')
      }}>
        <option value="">Choose a product</option>
        {catalog.products.map(p=><option key={p.menuItemId} value={p.menuItemId}>{p.name} / {p.status}</option>)}
      </select></label>
    </>}
    {catalog && editing && <form className="card pad-20" onSubmit={e=>{e.preventDefault();void save()}}>
      <fieldset disabled={busy} className="stack-16">
        <h2>{draft.product.menuItemId ? 'Edit product' : 'New product'}</h2>
        <label>Name <input required maxLength={150} value={draft.product.name} onChange={e=>setDraft({...draft,product:{...draft.product,name:e.target.value}})} /></label>
        <label>Category <input required maxLength={80} value={draft.product.category} onChange={e=>setDraft({...draft,product:{...draft.product,category:e.target.value}})} /></label>
        <label>Description <textarea maxLength={10000} value={draft.product.description} onChange={e=>setDraft({...draft,product:{...draft.product,description:e.target.value}})} /></label>
        <label>Product status <select value={draft.product.status} onChange={e=>setDraft({...draft,product:{...draft.product,status:e.target.value}})}><option>Active</option><option>Inactive</option></select></label>
        <label>Primary image <select value={draft.imageId ?? ''} onChange={e=>setDraft({...draft,imageId:Number(e.target.value)||null})}>
          <option value="">No primary image</option>{catalog.images.map(i=><option key={i.imageId} value={i.imageId}>{i.altText || i.assetPath}</option>)}
        </select></label>
        <section className="card pad-20 stack-10" aria-label="Customer preview">
          <h2>Customer preview</h2>
          {draft.product.status!=='Active' && <strong>Hidden while inactive</strong>}
          {draft.imageId && <img width="120" src={catalog.images.find(i=>i.imageId===draft.imageId)?.assetPath} alt="" />}
          <strong>{draft.product.name || 'Product name'}</strong>
          <p>{draft.product.description}</p>
          {draft.variants.filter(v=>!v.archived).map((v,i)=>{
            const {errors,shortages}=checkRecipe(v.recipe,draft.rules,catalog.ingredients)
            return <p key={i}>{v.name || 'Unnamed'} / ${Number(v.price).toFixed(2)} / {!checked(v.isAvailable)?'Temporarily unavailable':errors.length?'Unavailable':shortages.length?'Out of stock':'Available'}</p>
          })}
        </section>
        <h2>Sizes and variations</h2>
        <p>These share the same product and customization rules. Use them for choices like Small and Large. For a different dish, choose Create new product above.</p>
        {draft.variants.map((v,index)=>{
          const update = (value:Partial<Variant>)=>setDraft({...draft,variants:replace(draft.variants,index,{...v,...value})})
          if (v.archived) return <details key={v.variantId}><summary>Archived / {v.name}</summary>
            <button type="button" onClick={()=>update({archived:false})}>Restore variation</button></details>
          const {errors,shortages}=checkRecipe(v.recipe,draft.rules,catalog.ingredients)
          return <fieldset className="card pad-20 stack-10" key={v.variantId ?? 'new-'+index}>
            <legend>{v.name || 'New variant'}</legend>
            <label>Name <input required maxLength={50} value={v.name} onChange={e=>update({name:e.target.value})} /></label>
            <label>Price <input required type="number" min="0" step="0.01" value={v.price} onChange={e=>update({price:e.target.value})} /></label>
            <label>Prep seconds <input required type="number" min="0" max="86400" value={v.basePrepSeconds} onChange={e=>update({basePrepSeconds:e.target.valueAsNumber})} /></label>
            <label><input type="checkbox" checked={checked(v.isAvailable)} onChange={e=>update({isAvailable:e.target.checked})} /> Enable sales</label>
            {!checked(v.isAvailable) && <p>Manually disabled. Check Enable sales and save to resume.</p>}
            {errors.length>0 && <p role="alert">{v.name} / {errors.join(' ')}</p>}
            {shortages.length>0 && <p>Out of stock. {shortages.join(' ')} <a href="#/staff/inventory">Manage inventory</a></p>}
            <label><input type="radio" name="default" checked={checked(v.isDefault)} onChange={()=>setDraft({...draft,variants:draft.variants.map((row,i)=>({...row,isDefault:i===index}))})} /> Default for this product</label>
            <h3>Recipe</h3>
            {v.recipe.map((r,i)=><div className="stack-10" key={i}>
              <label>Ingredient {ingredientSelect(r.ingredientId,ingredientId=>update({recipe:replace(v.recipe,i,{...r,ingredientId})}))}</label>
              <label>Quantity per item <input required type="number" min="0.001" step="0.001" value={r.quantityRequired} onChange={e=>update({recipe:replace(v.recipe,i,{...r,quantityRequired:e.target.value})})} /></label>
              <button type="button" onClick={()=>update({recipe:remove(v.recipe,i)})}>Remove ingredient</button>
            </div>)}
            <button type="button" onClick={()=>update({recipe:[...v.recipe,{ingredientId:0,quantityRequired:'1'}]})}>Add recipe ingredient</button>
            {v.variantId && <button type="button" onClick={()=>update({archived:true,isDefault:false,isAvailable:false})}>Archive variation</button>}
            {!v.variantId && <button type="button" onClick={()=>setDraft({...draft,variants:remove(draft.variants,index)})}>Remove new variant</button>}
          </fieldset>
        })}
        <button type="button" onClick={()=>setDraft({...draft,variants:[...draft.variants,newVariant()]})}>Add size or variation</button>
        <h2>Modification rules</h2>
        {draft.rules.map((rule,index)=>{
          const update = (value:Partial<Rule>)=>setDraft({...draft,rules:replace(draft.rules,index,{...rule,...value})})
          return <fieldset className="card pad-20 stack-10" key={index}>
            <legend>Ingredient rule</legend>
            <label>Ingredient {ingredientSelect(rule.ingredientId,ingredientId=>update({ingredientId}))}</label>
            {([['isAvailable','Available'],['canAdd','Allow additions'],['canRemove','Allow removals']] as const).map(([key,label])=>
              <label key={key}><input type="checkbox" checked={checked(rule[key])} onChange={e=>update({[key]:e.target.checked})} /> {label}</label>)}
            {([['minFinalQty','Minimum final quantity','0.001'],['maxFinalQty','Maximum final quantity','0.001'],['addPricePerUnit','Price per addition','0.01'],['removePricePerUnit','Price per removal','0.01'],
              ['addedPrepSecPerUnit','Seconds per addition','1'],['removedPrepSecPerUnit','Seconds per removal','1']] as const).map(([key,label,step])=>
              <label key={key}>{label} <input required type="number" min="0" step={step} value={rule[key]} onChange={e=>update({[key]:step==='1' ? e.target.valueAsNumber : e.target.value})} /></label>)}
            <button type="button" onClick={()=>setDraft({...draft,rules:remove(draft.rules,index)})}>Remove rule</button>
          </fieldset>
        })}
        <button type="button" onClick={()=>setDraft({...draft,rules:[...draft.rules,newRule()]})}>Add modification rule</button>
        {draft.product.status==='Active' && !draft.variants.some(v=>!v.archived && checked(v.isDefault)) && <p role="alert">Select a default variation or mark this product inactive.</p>}
        <button className="btn btn--primary" disabled={draft.variants.some(v=>!v.archived && checked(v.isAvailable) && checkRecipe(v.recipe,draft.rules,catalog.ingredients).errors.length>0)}>{busy?'Saving…':'Save product'}</button>
      </fieldset>
    </form>}
  </div>
}
