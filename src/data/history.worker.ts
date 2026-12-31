import { readMatchHistory, type HistoryOptions } from './matchHistory'
self.onmessage = ({ data }: MessageEvent<{ texts: string[]; options: HistoryOptions }>) => {
  self.postMessage(readMatchHistory(data.texts, data.options))
}
