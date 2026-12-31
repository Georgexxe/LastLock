import { looksLikeMatchHistory } from './matchHistory'
import { LIMITS } from './parsePlan'

export async function openFiles(files: File[], scouting = false) {
  if (files.length > 2) throw new Error('Choose one plan or the two match files together.')
  if (files.some((file) => file.size > 32 * 1024 * 1024)) throw new Error('Choose smaller files. Each match file can be up to 32 MB.')
  const history = scouting || looksLikeMatchHistory(await Promise.all(files.map(file => file.slice(0, 4096).text())))
  if (!history && files.length > 1) throw new Error('Choose one file at a time.')
  if (!history && files[0]!.size > LIMITS.bytes) throw new Error('This file is larger than 1 MB. A plan is normally under 50 KB.')
  const texts = await Promise.all(files.map(async file => ({ name: file.name, text: await file.text() })))
  return { history, texts }
}
