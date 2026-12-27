import { writeReport, type ReportFile } from './writeReport'

self.onmessage = async ({ data }: MessageEvent<ReportFile>) => {
  try {
    self.postMessage(await writeReport(data))
  } catch {
    self.postMessage(null)
  }
}
