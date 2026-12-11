// The tools Cali's agent calls, and the nightly summary. All state goes through store.ts.
import { adjustment, addDays, computeTargets, localDate, localHour, streak, weeklyRate, type Profile } from './coach'
import { resolveItem, sum, type ItemIn } from './nutrition'
import { load, save, user, type Db, type Meal, type Prefs, type User } from './store'
import { sendText } from './keiki'
import { findVideos } from './videos'

// one tool call at a time, so concurrent turns never overwrite each other's writes
let queue: Promise<unknown> = Promise.resolve()
export function locked<T>(fn: (db: Db) => Promise<T> | T): Promise<T> {
  const run = queue.then(async () => {
    const db = await load()
    const out = await fn(db)
    await save(db)
    return out
  })
  queue = run.catch(() => {})
  return run
}

function day(u: User, date: string) {
  const meals = u.meals.filter((m) => m.date === date)
  const totals = sum(meals)
  const targets = u.profile ? computeTargets(u.profile, u.kcalShift) : null
  const remaining = targets && {
    kcal: targets.kcal - totals.kcal,
    proteinG: targets.proteinG - totals.proteinG,
    carbsG: targets.carbsG - totals.carbsG,
    fatG: targets.fatG - totals.fatG,
  }
  return { date, totals, targets, remaining, meals: meals.map((m) => ({ id: m.id, at: m.at, description: m.description, kcal: m.kcal, proteinG: m.proteinG })) }
}

function kcalByDay(u: User) {
  const out: Record<string, number> = {}
  for (const m of u.meals) out[m.date] = (out[m.date] ?? 0) + m.kcal
  return out
}

export function setProfile(id: string, i: any) {
  return locked((db) => {
    const u = user(db, id)
    const p: Profile = {
      weightKg: Number(i.weight_kg),
      heightCm: Number(i.height_cm),
      age: Number(i.age),
      sex: i.sex,
      activity: i.activity,
      goal: i.goal,
      targetWeightKg: i.target_weight_kg ? Number(i.target_weight_kg) : undefined,
    }
    if (![p.weightKg, p.heightCm, p.age].every((n) => n > 0)) throw new Error('weight_kg, height_cm and age must be positive numbers')
    u.profile = p
    u.kcalShift = 0
    if (i.timezone) u.tz = i.timezone
    const today = localDate(u.tz)
    u.weighIns = u.weighIns.filter((w) => w.date !== today).concat({ date: today, kg: p.weightKg })
    return { saved: true, targets: computeTargets(p) }
  })
}

export function logMeal(id: string, i: { description: string; items: ItemIn[]; date?: string }) {
  return locked(async (db) => {
    const u = user(db, id)
    const date = i.date ?? localDate(u.tz)
    if (!Array.isArray(i.items) || !i.items.length) throw new Error('items must list each ingredient with grams')
    const items = []
    for (const it of i.items) items.push(await resolveItem(db, it, localDate(u.tz)))
    const meal: Meal = { id: Math.random().toString(36).slice(2, 7), date, at: new Date().toISOString(), description: i.description, items, ...sum(items) }
    u.meals.push(meal)
    return { logged: { id: meal.id, kcal: meal.kcal, proteinG: meal.proteinG, carbsG: meal.carbsG, fatG: meal.fatG, items }, day: day(u, date), streak: u.profile ? streak(kcalByDay(u), computeTargets(u.profile, u.kcalShift).kcal, localDate(u.tz)) : 0 }
  })
}

export function deleteMeal(id: string, mealId: string) {
  return locked((db) => {
    const u = user(db, id)
    const before = u.meals.length
    u.meals = u.meals.filter((m) => m.id !== mealId)
    return { deleted: u.meals.length < before, day: day(u, localDate(u.tz)) }
  })
}

export function getDay(id: string, date?: string) {
  return locked((db) => {
    const u = user(db, id)
    return { hasProfile: !!u.profile, ...day(u, date ?? localDate(u.tz)) }
  })
}

export function logWeight(id: string, kg: number) {
  return locked((db) => {
    const u = user(db, id)
    if (!u.profile) throw new Error('No profile yet: ask for their measurements and call set_profile first')
    if (!(kg > 0)) throw new Error('weight_kg must be a positive number')
    const today = localDate(u.tz)
    u.weighIns = u.weighIns.filter((w) => w.date !== today).concat({ date: today, kg })
    u.profile.weightKg = kg
    const rate = weeklyRate(u.weighIns, today)
    const adj = adjustment(u.profile.goal, rate)
    // adjust at most once a week: only when the last change is older than 7 days
    const lastAdj = u.lastAdjusted
    const applied = adj.shift !== 0 && (!lastAdj || lastAdj <= addDays(today, -7))
    if (applied) { u.kcalShift += adj.shift; u.lastAdjusted = today }
    return { saved: true, rateKgPerWeek: rate == null ? null : Math.round(rate * 100) / 100, adjustment: applied ? adj : { shift: 0, reason: adj.shift ? 'already adjusted this week' : adj.reason }, targets: computeTargets(u.profile, u.kcalShift) }
  })
}

export function getProgress(id: string) {
  return locked((db) => {
    const u = user(db, id)
    if (!u.profile) return { hasProfile: false }
    const today = localDate(u.tz)
    const targets = computeTargets(u.profile, u.kcalShift)
    const byDay = kcalByDay(u)
    const last7 = Array.from({ length: 7 }, (_, k) => addDays(today, -k)).reverse()
    return {
      targets,
      goal: u.profile.goal,
      weightKg: u.profile.weightKg,
      targetWeightKg: u.profile.targetWeightKg,
      weighIns: u.weighIns.slice(-8),
      rateKgPerWeek: weeklyRate(u.weighIns, today),
      streak: streak(byDay, targets.kcal, today),
      last7Days: last7.map((d) => ({ date: d, kcal: byDay[d] ?? 0 })),
    }
  })
}

/** Merges food preferences; arrays are replaced when given, so the agent can also remove items. */
export function setPreferences(id: string, i: Partial<Prefs>) {
  return locked((db) => {
    const u = user(db, id)
    const keys = ['likes', 'dislikes', 'allergies', 'diet', 'budget', 'cookingTime', 'notes'] as const
    const next: Prefs = { ...u.prefs }
    for (const k of keys) if (i[k] !== undefined) (next as any)[k] = i[k]
    u.prefs = next
    return { saved: true, prefs: next }
  })
}

/** Everything the agent needs to suggest a recipe or a meal plan that fits: what is left today, targets, preferences, recent meals. */
export function getPlanContext(id: string) {
  return locked((db) => {
    const u = user(db, id)
    const today = localDate(u.tz)
    return {
      hasProfile: !!u.profile,
      goal: u.profile?.goal,
      today: day(u, today),
      prefs: u.prefs ?? {},
      recentMeals: u.meals.slice(-15).map((m) => m.description),
      shopping: (u.shopping ?? []).filter((s) => !s.done),
    }
  })
}

const sameItem = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function updateShoppingList(id: string, i: { add?: { item: string; qty?: string }[]; remove?: string[]; check?: string[]; clear?: 'all' | 'done' }) {
  return locked((db) => {
    const u = user(db, id)
    let list = u.shopping ?? []
    if (i.clear === 'all') list = []
    if (i.clear === 'done') list = list.filter((s) => !s.done)
    for (const r of i.remove ?? []) list = list.filter((s) => !sameItem(s.item, r))
    for (const c of i.check ?? []) list.forEach((s) => { if (sameItem(s.item, c)) s.done = true })
    for (const a of i.add ?? []) {
      const found = list.find((s) => sameItem(s.item, a.item))
      if (found) { found.qty = a.qty ?? found.qty; found.done = false }
      else list.push({ item: a.item.trim(), qty: a.qty, done: false })
    }
    u.shopping = list
    return { list }
  })
}

export function getShoppingList(id: string) {
  return locked((db) => ({ list: user(db, id).shopping ?? [] }))
}

/** 21:00 local: one summary per user per day. Uses stored data only, never Monid. */
export function nightlySummaries(now = new Date()) {
  return locked(async (db) => {
    for (const [id, u] of Object.entries(db.users)) {
      if (!u.profile || localHour(u.tz, now) !== 21) continue
      const today = localDate(u.tz, now)
      if (u.lastSummary === today) continue
      const d = day(u, today)
      const t = d.targets!
      const s = streak(kcalByDay(u), t.kcal, today)
      const text = d.totals.kcal === 0
        ? `Hoy no registraste comida 👀 ¿Qué comiste? Mándame una foto o escríbemelo y lo cuadro.`
        : `Resumen de hoy: ${d.totals.kcal} de ${t.kcal} kcal · ${d.totals.proteinG}/${t.proteinG} g proteína${s > 1 ? ` · 🔥 ${s} días seguidos` : ''}`
      if (await sendText(id, text, `summary-${id}-${today}`)) u.lastSummary = today
    }
  })
}

/** YouTube workout videos for a routine; Cali sends the links as plain text. */
export function findWorkoutVideos(id: string, query: string) {
  return locked((db) => findVideos(db, query, localDate(user(db, id).tz)))
}
