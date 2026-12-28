export const models = [
  { id: 'HuggingFaceTB/SmolLM2-135M-Instruct', name: 'SmolLM2 · 137 MB', provider: 'Browser' },
  { id: 'onnx-community/Qwen2.5-0.5B-Instruct', name: 'Qwen 2.5 · 512 MB', provider: 'Browser' },
]
export const notice = 'Pilih Qwen untuk bahasa Indonesia atau SmolLM2 untuk perangkat ringan.'
let worker, active

export function generate(id, messages, signal, status) {
  signal.throwIfAborted()
  if (active !== id) {
    worker?.terminate()
    worker = new Worker(new URL('./inference.js', import.meta.url), { type: 'module' })
    active = id
  }
  status('Menyiapkan model di perangkat Anda…')
  const stream = new ReadableStream({
    start(controller) {
      const fail = () => {
        signal.removeEventListener('abort', fail)
        worker.terminate()
        active = null
        controller.error(new Error('Model gagal dimuat atau dijalankan. Periksa koneksi dan ruang memori, atau coba model ringan.'))
      }
      signal.addEventListener('abort', fail, { once: true })
      worker.onerror = fail
      worker.onmessage = ({ data }) => {
        if (data.error) return fail()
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