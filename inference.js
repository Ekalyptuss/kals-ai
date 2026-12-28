import { env, pipeline, TextStreamer } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js'

env.allowLocalModels = false
env.backends.onnx.wasm.numThreads = 1
let generator
self.onmessage = async ({ data: { id, messages } }) => {
  try {
    generator ??= await pipeline('text-generation', id, {
      device: 'wasm', dtype: 'q8',
      progress_callback(event) {
        if (event.status === 'progress' && event.file.endsWith('.onnx')) {
          self.postMessage({ status: `Memuat model… ${Math.round(event.loaded / 1e6)} MB` })
        }
      },
    })
    self.postMessage({ status: 'Menyusun jawaban…' })
    const streamer = new TextStreamer(generator.tokenizer, {
      skip_prompt: true, skip_special_tokens: true,
      callback_function: text => self.postMessage({ text }),
    })
    const system = { role: 'system', content: 'You are KALS AI. Answer briefly in the language of the user.' }
    const contextFrom = pair => [system, ...messages.slice(pair * 2)]
    const fits = context => generator.tokenizer.apply_chat_template(context, { add_generation_prompt: true, tokenize: true, return_tensor: false }).length <= 1536
    // Cari pasangan paling awal yang masih muat tanpa memotong giliran percakapan.
    let first = 0, end = (messages.length - 1) / 2
    let context = contextFrom(first)
    let ready = fits(context)
    if (!ready && end > 0) {
      first = 1
      while (first < end) {
        const middle = Math.floor((first + end) / 2)
        if (fits(contextFrom(middle))) end = middle
        else first = middle + 1
      }
      context = contextFrom(first)
      ready = fits(context)
    }
    if (!ready) {
      self.postMessage({ error: 'Pesan terlalu panjang untuk model perangkat. Coba bagi menjadi beberapa bagian.' })
      return
    } else {
      await generator(context, { max_new_tokens: 384, do_sample: false, streamer })
    }
    self.postMessage({ done: true })
  } catch (error) {
    console.error(error.name, error.message)
    self.postMessage({ error: true })
  }
}