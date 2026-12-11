// USDA FoodData Central through Monid, with a permanent per-food cache and a daily spend cap.
import type { Db, Food, Macros, MealItem } from './store'

const API = 'https://api.monid.ai/v1'
const TERMINAL = new Set(['COMPLETED', 'FAILED', 'BLOCKED', 'TIMED_OUT', 'STOPPED'])
const COST = 0.02 // USD per lookup, from monid inspect
export const DAILY_CAP = Number(process.env.MONID_DAILY_CAP_USD ?? 0.5)

export const normalise = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

const num = (n: any, unit: string) => (n && String(n.unit).toUpperCase() === unit ? Number(n.value) || 0 : 0)

/** Picks the first generic (non-branded) USDA item with energy; values are per 100 g. */
export function parseFood(output: any): Food | null {
  for (const it of output?.items ?? []) {
    const n = it.nutrients ?? {}
    const kcal = num(n['Energy'], 'KCAL') || num(n['Energy (Atwater General Factors)'], 'KCAL')
    if (!kcal || it.dataType === 'Branded') continue
    return {
      description: it.description,
      fdcId: it.fdcId,
      kcal,
      proteinG: num(n['Protein'], 'G'),
      carbsG: num(n['Carbohydrate, by difference'], 'G'),
      fatG: num(n['Total lipid (fat)'], 'G'),
    }
  }
  return null
}

/** One Monid run, polled to the end. Throws unless it completed with a 2xx upstream answer. */
export async function monidRun(provider: string, endpoint: string, input: object, maxCost: number): Promise<any> {
  const key = process.env.MONID_API_KEY
  if (!key) throw new Error('MONID_API_KEY is not set')
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  const res = await fetch(`${API}/run`, { method: 'POST', headers, body: JSON.stringify({ provider, endpoint, maxCost, input }) })
  let run: any = await res.json()
  if (!res.ok) throw new Error(`Monid ${res.status}: ${run?.message ?? JSON.stringify(run)}`)
  // shortcut: polls up to ~30 s; these endpoints answer in ~3-9 s
  for (let i = 0; i < 15 && !TERMINAL.has(run.status); i++) {
    await new Promise((r) => setTimeout(r, 2000))
    run = await (await fetch(`${API}/runs/${run.runId}`, { headers })).json()
  }
  if (run.status !== 'COMPLETED' || run.providerResponse?.httpStatus >= 300) throw new Error(`Monid run ${run.status}`)
  return run.output
}

const usdaLookup = async (query: string) =>
  parseFood(await monidRun('api.kadec0.xyz', '/v1/nutrition', { queryParams: { query, dataType: 'Foundation,SR Legacy,Survey (FNDDS)', pageSize: '5' } }, 0.03))

const scale = (f: Macros, grams: number): Macros => ({
  kcal: (f.kcal * grams) / 100,
  proteinG: (f.proteinG * grams) / 100,
  carbsG: (f.carbsG * grams) / 100,
  fatG: (f.fatG * grams) / 100,
})

export type ItemIn = { name: string; grams: number; est_kcal?: number; est_protein_g?: number; est_carbs_g?: number; est_fat_g?: number }

/** Resolves one ingredient: cache first, then USDA if today's budget allows, else the model's own estimate. */
export async function resolveItem(db: Db, it: ItemIn, today: string): Promise<MealItem> {
  const q = normalise(it.name)
  let food = db.foods[q]
  if (food === undefined && (db.spend[today] ?? 0) + COST <= DAILY_CAP) {
    db.spend[today] = (db.spend[today] ?? 0) + COST // counted even on failure: Monid may still bill
    try {
      food = await usdaLookup(q)
      db.foods[q] = food // null is cached too, so a miss is never paid twice
    } catch (e) {
      console.error('[usda]', q, (e as Error).message)
    }
  }
  if (food) return { name: it.name, grams: it.grams, source: 'usda', ...round(scale(food, it.grams)) }
  return {
    name: it.name,
    grams: it.grams,
    source: 'estimate',
    ...round({ kcal: it.est_kcal ?? 0, proteinG: it.est_protein_g ?? 0, carbsG: it.est_carbs_g ?? 0, fatG: it.est_fat_g ?? 0 }),
  }
}

export function sum(items: Macros[]): Macros {
  return round(items.reduce((a, b) => ({ kcal: a.kcal + b.kcal, proteinG: a.proteinG + b.proteinG, carbsG: a.carbsG + b.carbsG, fatG: a.fatG + b.fatG }), { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }))
}

function round(m: Macros): Macros {
  return { kcal: Math.round(m.kcal), proteinG: Math.round(m.proteinG), carbsG: Math.round(m.carbsG), fatG: Math.round(m.fatG) }
}
