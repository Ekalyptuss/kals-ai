export const models = [
  { id: 'HuggingFaceTB/SmolLM2-135M-Instruct', name: 'SmolLM2 · 137 MB', provider: 'Browser' },
  { id: 'HuggingFaceTB/SmolLM2-360M-Instruct', name: 'SmolLM2 360M · 365 MB', provider: 'Browser' },
  { id: 'onnx-community/Qwen2.5-0.5B-Instruct', name: 'Qwen 2.5 · 512 MB', provider: 'Browser' },
]
export const notice = 'Pilih Qwen untuk bahasa Indonesia atau SmolLM2 untuk perangkat ringan.'
let worker, active

// Siapkan modul saja. Bobot dan isi percakapan baru diproses saat Kirim.
export function prepare() {
  if (worker) return
  void import('./tools.js').catch(() => {})
  worker = new Worker(new URL('./inference.js', import.meta.url), { type: 'module' })
  worker.onerror = () => { worker?.terminate(); worker = active = null }
}

export async function tool(mode, question, signal) {
  if (mode === 'github') {
    const params = new URLSearchParams({ q: question + ' is:public', per_page: '8' })
    const response = await fetch('https://api.github.com/search/repositories?' + params, {
      credentials: 'omit', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    })
    if (!response.ok) throw new Error('Pencarian GitHub belum tersedia. Periksa kuota publik atau coba lagi nanti.')
    const { items } = await response.json()
    const repos = items.filter(r => r.private === false && r.visibility === 'public')
    return {
      label: 'GitHub', links: repos.map(r => r.full_name),
      answer: repos.map(r => `**${r.full_name}** · ★ ${r.stargazers_count}\n${r.description || ''}`).join('\n\n') || 'Tidak ada proyek publik yang cocok.',
    }
  }
  try {
    const { ASSISTANTS } = await import('./tools.js')
    const input = /^(?:ringkas|rangkum|statistik|hitung kata)/i.test(question) ? question : question.replace(/^berapa(?:kah)?\s+/i, '').replace(/\?$/, '')
    const answer = ASSISTANTS[0].answer(input, [])
    if (answer || mode === 'local') return { label: 'Kalkulator & teks', answer: answer || 'Coba 12 × 5, Ubah 5 mil ke km, Statistik: teks, atau Ringkas: empat kalimat atau lebih.' }
  } catch {
    if (mode === 'local') throw new Error('Alat belum tersedia. Muat ulang atau gunakan Chat AI.')
  }
}

export function generate(id, messages, signal, status) {
  signal.throwIfAborted()
  if (active && active !== id) {
    worker?.terminate()
    worker = null
  }
  prepare()
  active = id
  status('Menyiapkan model di perangkat Anda…')
  const stream = new ReadableStream({
    start(controller) {
      const fail = event => {
        signal.removeEventListener('abort', fail)
        worker.terminate()
        worker = active = null
        controller.error(new Error(event?.data?.error || 'Model gagal dimuat atau dijalankan. Periksa koneksi dan ruang memori, atau coba model ringan.'))
      }
      signal.addEventListener('abort', fail, { once: true })
      worker.onerror = fail
      worker.onmessage = ({ data }) => {
        if (data.error) return fail(typeof data.error === 'string' ? { data } : undefined)
        if (data.status) return status(data.status)
        controller.enqueue(new TextEncoder().encode(JSON.stringify(data) + '\n'))
        if (data.done) {
          signal.removeEventListener('abort', fail)
          worker.onmessage = worker.onerror = null
          controller.close()
        }
      }
      worker.postMessage({ id, messages })
    },
  })
  return new Response(stream)
}