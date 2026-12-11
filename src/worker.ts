// Cali on Cloudflare Workers: same webhook tools as server.ts, state in one D1 row, nightly summaries on a cron.
import { handle } from './server'
import { nightlySummaries } from './cali'
import { useBackend, type Db } from './store'

type Env = { DB: D1Database }

function bind(env: Env) {
  useBackend({
    load: async () => {
      const row = await env.DB.prepare('SELECT v FROM kv WHERE k = ?').bind('db').first<{ v: string }>()
      return row ? (JSON.parse(row.v) as Db) : null
    },
    save: async (db) => {
      await env.DB.prepare('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind('db', JSON.stringify(db)).run()
    },
  })
}

export default {
  fetch(req: Request, env: Env) {
    bind(env)
    return handle(req)
  },
  async scheduled(_e: ScheduledEvent, env: Env) {
    bind(env)
    await nightlySummaries()
  },
}
