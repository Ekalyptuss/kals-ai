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
    const context = [{ role: 'system', content: 'You are KALS AI. Answer briefly in the language of the user.' }, ...messages]
    const length = () => generator.tokenizer.apply_chat_template(context, { add_generation_prompt: true, tokenize: true, return_tensor: false }).length
    while (context.length > 2 && length() > 1536) context.splice(1, 2)
    if (length() > 1536) {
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