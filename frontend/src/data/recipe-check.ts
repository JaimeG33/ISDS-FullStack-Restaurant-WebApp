// Reserved final display position for archived variants retained for order history.
export const archivedOrder = 4294967295
type Ingredient = {ingredientId:number; name:string; isActive:number; balance:string; usageUnit:string}
type Recipe = {ingredientId:number; quantityRequired:string}
type Rule = {ingredientId:number; isAvailable:boolean|number; minFinalQty:string; maxFinalQty:string}
export function checkRecipe(recipe:Recipe[], rules:Rule[], ingredients:Ingredient[]) {
  const errors:string[] = [], shortages:string[] = []
  if (!recipe.length) errors.push('Add at least one recipe ingredient.')
  const seen = new Set<number>()
  for (const row of recipe) {
    const i = ingredients.find(x=>x.ingredientId===row.ingredientId)
    if (!i?.isActive) { errors.push('Choose an active ingredient.'); continue }
    if (seen.has(i.ingredientId)) errors.push('Duplicate ingredient '+i.name+'.')
    seen.add(i.ingredientId)
    if (!(Number(row.quantityRequired)>0)) errors.push(i.name+' needs a positive quantity.')
    if (Number(i.balance)<Number(row.quantityRequired))
      shortages.push(i.name+' needs '+Number(row.quantityRequired)+' '+i.usageUnit+' per item. On hand '+Number(i.balance)+'.')
  }
  for (const rule of rules.filter(r=>r.isAvailable)) {
    const i = ingredients.find(x=>x.ingredientId===rule.ingredientId)
    if (!i?.isActive) { errors.push('Choose an active ingredient for each enabled rule.'); continue }
    const qty = Number(recipe.find(r=>r.ingredientId===i.ingredientId)?.quantityRequired ?? 0)
    if (qty<Number(rule.minFinalQty) || qty>Number(rule.maxFinalQty))
      errors.push(i.name+' must be between '+Number(rule.minFinalQty)+' and '+Number(rule.maxFinalQty)+' per item. Recipe has '+qty+'.')
  }
  return {errors, shortages}
}
