import { expect, test } from 'bun:test'
process.env.DATA_FILE = `${process.env.TMPDIR ?? '/tmp'}/cali-test-${Date.now()}.json`
const { setPreferences, getPlanContext, updateShoppingList } = await import('./cali')

test('shopping list merges, checks off, removes and clears done', async () => {
  await updateShoppingList('u1', { add: [{ item: 'Pollo', qty: '1 kg' }, { item: 'tortillas' }] })
  let { list } = await updateShoppingList('u1', { add: [{ item: 'pollo ', qty: '2 kg' }], check: ['TORTILLAS'] })
  expect(list).toEqual([{ item: 'Pollo', qty: '2 kg', done: false }, { item: 'tortillas', qty: undefined, done: true }])
  ;({ list } = await updateShoppingList('u1', { clear: 'done', remove: ['nada'] }))
  expect(list.map((s) => s.item)).toEqual(['Pollo'])
})

test('preferences merge and show up in plan context with open shopping items', async () => {
  await setPreferences('u1', { allergies: ['cacahuate'], budget: 'low' })
  await setPreferences('u1', { likes: ['tacos'] })
  const ctx = await getPlanContext('u1')
  expect(ctx.prefs).toEqual({ allergies: ['cacahuate'], budget: 'low', likes: ['tacos'] })
  expect(ctx.shopping.map((s) => s.item)).toEqual(['Pollo'])
})
