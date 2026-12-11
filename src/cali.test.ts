import { expect, test } from 'bun:test'
import { adjustment, computeTargets, streak, weeklyRate, type Profile } from './coach'
import { normalise, parseFood, resolveItem } from './nutrition'
import type { Db } from './store'

const me: Profile = { weightKg: 85, heightCm: 178, age: 30, sex: 'male', activity: 'moderate', goal: 'lose' }

test('targets: Mifflin-St Jeor, deficit for lose, never below BMR', () => {
  const t = computeTargets(me)
  expect(t.bmr).toBe(1818) // 850 + 1112.5 - 150 + 5
  expect(t.kcal).toBe(Math.round(1817.5 * 1.55 - 500))
  expect(t.proteinG).toBe(170)
  expect(computeTargets({ ...me, activity: 'sedentary' }, -2000).kcal).toBe(t.bmr)
})

test('weekly rate and adjustment', () => {
  const w = [{ date: '2026-12-01', kg: 85 }, { date: '2026-12-08', kg: 85 }]
  const r = weeklyRate(w, '2026-12-08')
  expect(r).toBe(0)
  expect(adjustment('lose', r).shift).toBe(-150)
  expect(adjustment('lose', -0.6).shift).toBe(0)
  expect(adjustment('lose', -1.5).shift).toBe(150)
  expect(weeklyRate([{ date: '2026-12-08', kg: 85 }], '2026-12-08')).toBeNull()
})

test('streak counts days within ±10% and tolerates an empty today', () => {
  const byDay = { '2026-12-08': 2000, '2026-12-09': 2100, '2026-12-07': 3000 }
  expect(streak(byDay, 2000, '2026-12-10')).toBe(2)
  expect(streak({ ...byDay, '2026-12-10': 1950 }, 2000, '2026-12-10')).toBe(3)
})

test('parseFood skips branded items and reads per-100g macros', () => {
  const out = { items: [
    { dataType: 'Branded', description: 'SEASONING', nutrients: { Energy: { value: 300, unit: 'KCAL' } } },
    { dataType: 'SR Legacy', fdcId: 1, description: 'Egg, whole', nutrients: { Energy: { value: 143, unit: 'KCAL' }, Protein: { value: 12.6, unit: 'G' }, 'Total lipid (fat)': { value: 9.5, unit: 'G' }, 'Carbohydrate, by difference': { value: 0.7, unit: 'G' } } },
  ] }
  expect(parseFood(out)).toMatchObject({ description: 'Egg, whole', kcal: 143, proteinG: 12.6 })
  expect(normalise('Corn Tortilla!')).toBe('corn tortilla')
})

test('resolveItem uses the cache and falls back to the estimate when over budget', async () => {
  const db: Db = { users: {}, foods: { egg: { description: 'Egg', fdcId: 1, kcal: 143, proteinG: 12.6, carbsG: 0.7, fatG: 9.5 } }, spend: { '2026-12-10': 99 } }
  expect(await resolveItem(db, { name: 'Egg', grams: 100 }, '2026-12-10')).toMatchObject({ source: 'usda', kcal: 143, proteinG: 13 })
  expect(await resolveItem(db, { name: 'mole', grams: 200, est_kcal: 350 }, '2026-12-10')).toMatchObject({ source: 'estimate', kcal: 350 })
  expect(db.spend['2026-12-10']).toBe(99) // no Monid call was made
})
