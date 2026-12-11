// Everything in one JSON blob: a local file, or one D1 row when deployed.
// shortcut: one blob rewritten per tool call; split per user once there are more than a few hundred users.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Profile, WeighIn } from './coach'

export type Macros = { kcal: number; proteinG: number; carbsG: number; fatG: number }
export type MealItem = Macros & { name: string; grams: number; source: 'usda' | 'estimate' }
export type Meal = Macros & { id: string; date: string; at: string; description: string; items: MealItem[] }
export type Prefs = { likes?: string[]; dislikes?: string[]; allergies?: string[]; diet?: string; budget?: string; cookingTime?: string; notes?: string }
export type ShoppingItem = { item: string; qty?: string; done: boolean }

export type User = {
  profile?: Profile
  kcalShift: number // accumulated weekly adjustments
  tz: string
  meals: Meal[]
  weighIns: WeighIn[]
  lastSummary?: string // date of the last nightly summary sent
  lastAdjusted?: string // date of the last weekly kcal adjustment
  prefs?: Prefs
  shopping?: ShoppingItem[]
}

/** USDA values per 100 g, keyed by normalised search text. */
export type Food = Macros & { description: string; fdcId: number }

export type Video = { title: string; url: string; channel?: string; minutes?: number }

export type Db = { users: Record<string, User>; foods: Record<string, Food | null>; spend: Record<string, number>; videos?: Record<string, Video[]> }

const FILE = process.env.DATA_FILE ?? 'data/cali.json'
const empty = (): Db => ({ users: {}, foods: {}, spend: {} })

// Deployed, the Worker swaps in a D1 row (see worker.ts); locally it is a file.
type Backend = { load(): Promise<Db | null>; save(db: Db): Promise<void> }
let backend: Backend | undefined
export const useBackend = (b: Backend) => void (backend = b)

export async function load(): Promise<Db> {
  if (backend) return (await backend.load()) ?? empty()
  return existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : empty()
}

export async function save(db: Db) {
  if (backend) return backend.save(db)
  mkdirSync(dirname(FILE), { recursive: true })
  writeFileSync(FILE, JSON.stringify(db, null, 2))
}

export function user(db: Db, id: string): User {
  return (db.users[id] ??= { kcalShift: 0, tz: process.env.DEFAULT_TZ ?? 'America/Tijuana', meals: [], weighIns: [] })
}
