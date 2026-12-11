// Exercise videos from YouTube through Monid: free endpoint first, a $0.00015 one as backup, cached per query.
import { DAILY_CAP, monidRun, normalise } from './nutrition'
import type { Db, Video } from './store'

const PAID = 0.00015

export function parseVideos(output: any): Video[] {
  const rows = output?.items ?? output?.videos ?? output?.video_results ?? output?.results ?? (Array.isArray(output) ? output : [])
  return rows
    .map((v: any) => ({
      title: v.title,
      url: v.url ?? v.link ?? (v.id || v.video_id ? `https://youtu.be/${v.id ?? v.video_id}` : ''),
      channel: typeof v.channel === 'string' ? v.channel : v.channel?.name ?? v.author,
      minutes: v.durationSeconds ? Math.round(v.durationSeconds / 60) : undefined,
    }))
    .filter((v: Video) => v.title && v.url)
    .slice(0, 5)
}

export async function findVideos(db: Db, query: string, today: string): Promise<{ videos: Video[] }> {
  const q = normalise(query)
  const cached = db.videos?.[q]
  if (cached?.length) return { videos: cached }
  let videos: Video[] = []
  try {
    videos = parseVideos(await monidRun('sft', '/free/youtube/search', { body: { query, limit: 8 } }, 0.001))
  } catch (e) {
    console.error('[youtube free]', q, (e as Error).message)
  }
  if (!videos.length && (db.spend[today] ?? 0) + PAID <= DAILY_CAP) {
    db.spend[today] = (db.spend[today] ?? 0) + PAID
    try {
      videos = parseVideos(await monidRun('litescrape', '/youtube/search', { queryParams: { q: query, type: 'video', hl: 'es', gl: 'MX' } }, 0.001))
    } catch (e) {
      console.error('[youtube paid]', q, (e as Error).message)
    }
  }
  if (videos.length) (db.videos ??= {})[q] = videos
  return { videos }
}
