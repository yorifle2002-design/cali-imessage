// Webhook tools Keiki calls during a turn, plus the nightly summary timer.
// Keiki posts { input, context } and reads the JSON we return as the tool result.
import { deleteMeal, getDay, getPlanContext, getProgress, findWorkoutVideos, getShoppingList, logMeal, logWeight, nightlySummaries, setPreferences, setProfile, updateShoppingList } from './cali'


const tools: Record<string, (input: any, contact: string) => unknown> = {
  set_profile: (i, c) => setProfile(c, i),
  log_meal: (i, c) => logMeal(c, i),
  delete_meal: (i, c) => deleteMeal(c, i.id),
  get_day: (i, c) => getDay(c, i.date),
  log_weight: (i, c) => logWeight(c, Number(i.weight_kg)),
  get_progress: (_i, c) => getProgress(c),
  set_preferences: (i, c) => setPreferences(c, i),
  get_plan_context: (_i, c) => getPlanContext(c),
  update_shopping_list: (i, c) => updateShoppingList(c, i),
  get_shopping_list: (_i, c) => getShoppingList(c),
  find_workout_videos: (i, c) => findWorkoutVideos(c, String(i.query ?? '')),
}

export async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url)
  if (url.pathname === '/health') return Response.json({ ok: true })
  const name = url.pathname.match(/^\/tools\/([a-z_]+)$/)?.[1]
  if (!name || req.method !== 'POST') return new Response('not found', { status: 404 })
  // the secret travels in the webhook URL registered with the agent
  const secret = process.env.TOOL_SECRET // read per request: Firebase injects secrets at runtime
  if (!secret || url.searchParams.get('key') !== secret) return new Response('unauthorized', { status: 401 })
  const tool = tools[name]
  if (!tool) return new Response('unknown tool', { status: 404 })

  const { input = {}, context = {} } = await req.json().catch(() => ({}))
  const contact = context.userId ?? context.phone ?? context.user?.phone
  if (!contact) return Response.json({ error: 'No contact id in context' }, { status: 400 })
  try {
    return Response.json(await tool(input, String(contact)))
  } catch (e) {
    console.error(`[${name}]`, e)
    // non-2xx so the platform treats it as a failed tool call, not a result
    return Response.json({ error: (e as Error).message }, { status: 422 })
  }
}

if (typeof Bun !== 'undefined' && import.meta.main) {
  Bun.serve({ port: Number(process.env.PORT ?? 8788), fetch: handle })
  setInterval(() => nightlySummaries().catch(console.error), 10 * 60_000)
  console.log(`cali listening on :${process.env.PORT ?? 8788}`)
}
