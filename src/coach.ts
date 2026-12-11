// Pure nutrition math: targets from body measurements, weekly self-adjustment, streaks. No I/O.

export type Sex = 'male' | 'female'
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active'
export type Goal = 'lose' | 'maintain' | 'gain'

export type Profile = {
  weightKg: number
  heightCm: number
  age: number
  sex: Sex
  activity: Activity
  goal: Goal
  targetWeightKg?: number
}

export type Targets = { kcal: number; proteinG: number; carbsG: number; fatG: number; bmr: number; tdee: number }

const ACTIVITY: Record<Activity, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 }
const GOAL_KCAL: Record<Goal, number> = { lose: -500, maintain: 0, gain: 300 }
const PROTEIN_PER_KG: Record<Goal, number> = { lose: 2.0, maintain: 1.6, gain: 1.8 }

/** Mifflin-St Jeor BMR × activity, shifted by goal; protein by body weight, fat 25% of kcal, carbs the rest. */
export function computeTargets(p: Profile, kcalShift = 0): Targets {
  const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161)
  const tdee = bmr * ACTIVITY[p.activity]
  // never go below BMR: a deficit deeper than that is unsafe advice
  const kcal = Math.max(Math.round(bmr), Math.round(tdee + GOAL_KCAL[p.goal] + kcalShift))
  const proteinG = Math.round(p.weightKg * PROTEIN_PER_KG[p.goal])
  const fatG = Math.round((kcal * 0.25) / 9)
  const carbsG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4))
  return { kcal, proteinG, carbsG, fatG, bmr: Math.round(bmr), tdee: Math.round(tdee) }
}

export type WeighIn = { date: string; kg: number }

/** kg/week from the first and last weigh-in of the last 14 days; null with too little data. */
export function weeklyRate(weighIns: WeighIn[], today: string): number | null {
  const from = addDays(today, -14)
  const recent = weighIns.filter((w) => w.date >= from).sort((a, b) => a.date.localeCompare(b.date))
  if (recent.length < 2) return null
  const first = recent[0], last = recent[recent.length - 1]
  const days = daysBetween(first.date, last.date)
  if (days < 6) return null
  return ((last.kg - first.kg) / days) * 7
}

/** How many kcal to move the target after a weigh-in so progress stays at a healthy pace. */
export function adjustment(goal: Goal, rate: number | null): { shift: number; reason: string } {
  if (rate == null) return { shift: 0, reason: 'not enough weigh-ins yet' }
  if (goal === 'lose') {
    if (rate > -0.2) return { shift: -150, reason: 'weight is not dropping, trimming 150 kcal' }
    if (rate < -1.0) return { shift: 150, reason: 'losing faster than 1 kg/week, adding 150 kcal to protect muscle' }
  }
  if (goal === 'gain') {
    if (rate < 0.1) return { shift: 150, reason: 'weight is not going up, adding 150 kcal' }
    if (rate > 0.5) return { shift: -100, reason: 'gaining faster than 0.5 kg/week, trimming 100 kcal' }
  }
  if (goal === 'maintain' && Math.abs(rate) > 0.3) return { shift: rate > 0 ? -100 : 100, reason: 'drifting from your weight, nudging 100 kcal' }
  return { shift: 0, reason: 'on track' }
}

/** Consecutive days up to today (or yesterday, if today has nothing yet) with logged food within ±10% of the kcal target. */
export function streak(dayKcal: Record<string, number>, target: number, today: string): number {
  const hit = (d: string) => (dayKcal[d] ?? 0) > 0 && Math.abs(dayKcal[d] - target) <= target * 0.1
  let d = hit(today) ? today : addDays(today, -1)
  let n = 0
  while (hit(d)) { n++; d = addDays(d, -1) }
  return n
}

export function addDays(date: string, n: number): string {
  const t = new Date(`${date}T12:00:00Z`)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
}

/** Local calendar date in a time zone, e.g. America/Tijuana. */
export function localDate(tz: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function localHour(tz: string, now = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now))
}
