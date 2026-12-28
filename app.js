const $ = selector => document.querySelector(selector)
const mode = $('#mode'), field = $('textarea'), output = $('section'), submit = $('button[type=submit]')
const model = $('#model'), stop = $('#stop')
let messages = [], controller, notice = '', threads = [], current = null
const browserAI = location.hostname.endsWith('.github.io') || document.documentElement.hasAttribute('data-browser-ai')
const storageKey = browserAI ? 'kals.browser.v1' : 'kals.chat.v1'
const prefix = 'kals.browser.v2.'
let storageWarning = ''
if (browserAI) $('#history-info').textContent = 'Tersimpan di profil browser ini sampai dihapus. Tidak tersinkron ke perangkat lain.'
try {
  const saved = JSON.parse(sessionStorage.getItem(storageKey))
  if (Array.isArray(saved)) threads = saved
  if (browserAI) {
    const records = Object.keys(localStorage).filter(key => key.startsWith(prefix))
      .map(key => JSON.parse(localStorage.getItem(key))).filter(item => item?.turns?.length)
    for (const item of threads) {
      item.id = crypto.randomUUID()
      item.updated = Date.now()
      localStorage.setItem(prefix + item.id, JSON.stringify(item))
    }
    threads = threads.concat(records).sort((a,b) => b.updated - a.updated)
    sessionStorage.removeItem(storageKey)
  }
} catch { storageWarning = 'Penyimpanan browser tidak tersedia. Unduh riwayat sebelum menutup tab.' }
const element = (tag, text) => {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}

function update() {
  const chat = mode.value === 'chat'
  model.hidden = !chat
  $('#history').disabled = Boolean(controller)
  $('#notice').textContent = storageWarning || (chat ? notice : '')
  submit.disabled = Boolean(controller) || (chat && !model.value)
  mode.disabled = model.disabled = $('#new').disabled = Boolean(controller)
  stop.hidden = !controller
  submit.hidden = Boolean(controller)
  if (chat) $('#privacy').textContent = !model.value ? '' : model.value.startsWith('copilot/') ? 'GitHub Copilot · Menggunakan kuota akun Anda' : 'Ollama · Diproses di server KALS AI'
  if (browserAI) $('#privacy').textContent = (chat ? 'Model diunduh saat pertama dipakai. Gunakan Wi-Fi.' : mode.value === 'github' ? 'Pencarian dikirim ke GitHub.' : 'Diproses di perangkat Anda.') + ' Riwayat disimpan di browser ini.'
}

async function loadModels(retry = true) {
  try {
    const data = browserAI ? await import('./browser.js') : await (await fetch('/api/models', { signal: AbortSignal.timeout(20000) })).json()
    const groups = new Map()
    model.replaceChildren()
    for (const item of data.models) {
      if (!groups.has(item.provider)) {
        const group = document.createElement('optgroup')
        group.label = item.provider
        groups.set(item.provider, group)
        model.append(group)
      }
      const label = item.id === 'copilot/auto' ? 'Copilot Auto' : item.name
      const option = new Option(label + (item.disabled ? ' (nonaktif)' : ''), item.id)
      option.disabled = Boolean(item.disabled)
      groups.get(item.provider).append(option)
    }
    const enabled = data.models.filter(item => !item.disabled)
    const preferred = enabled.find(item => item.id === 'copilot/gpt-6.3-astra')
      ?? enabled.find(item => item.id === 'copilot/auto')
      ?? enabled.find(item => item.id.startsWith('copilot/')) ?? enabled[0]
    model.value = preferred?.id || ''
    notice = data.notice || ''
    if (!model.value) {
      model.prepend(new Option('Tidak ada model aktif', ''))
      notice = 'Aktifkan model Ollama atau periksa akses Copilot, lalu muat ulang.'
    }
  } catch { notice = 'Koneksi model belum tersedia. Muat ulang halaman.' }
  if (!model.value && retry) {
    notice = 'Mencoba menghubungkan kembali…'
    setTimeout(() => loadModels(false), 31000)
  }
  update()
}

function reset() {
  messages = []
  current = null
  $('main').classList.remove('talking')
  const github = mode.value === 'github'
  $('#hint').textContent = github ? 'Jelajahi repositori publik di GitHub.' : 'Hitung, ubah satuan, atau ringkas teks dengan alat berbasis aturan.'
  $('#privacy').textContent = github ? 'Kata kunci dikirim ke GitHub. Jangan masukkan rahasia.' : 'Diproses di server tanpa dikirim ke GitHub.'
  if (mode.value === 'chat') field.removeAttribute('maxlength')
  else field.maxLength = github ? 100 : 8000
  field.placeholder = github ? 'Cari proyek, misalnya chatbot Indonesia…' : 'Misalnya: Ubah 5 mil ke km'
  field.value = ''
  output.replaceChildren()
  let examples = github ? ['chatbot Indonesia', 'belajar Python', 'react native'] : ['Hitung 15% dari 2400000', 'Ubah 5 mil ke km', 'Ringkas: ']
  if (mode.value === 'chat') {
    $('#hint').textContent = ''
    field.placeholder = 'Tanya KALS AI…'
    examples = ['Bantu saya menulis', 'Jelaskan topik sulit', 'Periksa kode saya']
  }
  update()
  $('nav').replaceChildren(...examples.map(example => {
    const button = element('button', example)
    button.onclick = () => { field.value = example + ' '; field.focus() }
    return button
  }))
}
mode.onchange = reset
model.onchange = update
if (browserAI) {
  field.addEventListener('input', () => {
    if (mode.value !== 'chat' || controller || !field.value.trim()) return
    import('./browser.js').then(module => module.prepare()).catch(() => {})
  })
}
$('#new').onclick = () => { mode.value = 'chat'; reset(); field.focus() }
stop.onclick = () => controller?.abort()
reset()
loadModels()

function persist(item, remove = false) {
  try {
    if (!browserAI) sessionStorage.setItem(storageKey, JSON.stringify(threads))
    else if (remove) localStorage.removeItem(prefix + item.id)
    else localStorage.setItem(prefix + item.id, JSON.stringify(item))
  } catch {
    storageWarning = 'Perubahan riwayat tidak tersimpan. Unduh riwayat sebelum menutup tab.'
    update()
  }
}

function saveChat() {
  current ??= { turns: [], id: browserAI ? crypto.randomUUID() : undefined }
  current.updated = Date.now()
  current.turns = messages
  threads = [current, ...threads.filter(item => item !== current)]
  persist(current)
}

$('#export').onclick = () => {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(threads, null, 2)], { type: 'application/json' }))
  link.download = 'kals-riwayat.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
$('#clear').onclick = () => {
  if (!confirm('Hapus semua riwayat KALS AI di browser ini?')) return
  const old = threads
  threads = []
  for (const item of old) persist(item, true)
  reset()
  $('dialog').close()
}
$('#close').onclick = () => $('dialog').close()
$('#history').onclick = () => {
  const list = $('#threads')
  list.replaceChildren()
  if (!threads.length) list.append(element('p', 'Belum ada percakapan.'))
  for (const item of threads) {
    const row = element('div', '')
    const open = element('button', item.turns[0].content.slice(0, 70))
    open.onclick = () => {
      mode.value = item.turns.at(-1).mode || 'chat'
      reset()
      current = item
      messages = item.turns
      renderChat()
      $('dialog').close()
      window.scrollTo(0, document.body.scrollHeight)
    }
    const remove = element('button', 'Hapus')
    remove.onclick = () => {
      threads = threads.filter(t => t !== item)
      if (current === item) reset()
      persist(item, true)
      row.remove()
    }
    row.append(open, remove)
    list.append(row)
  }
  $('dialog').showModal()
}

function copyButton(text, label = 'Salin') {
  const copy = element('button', label)
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(text); copy.textContent = 'Disalin' }
    catch { copy.textContent = 'Pilih teks untuk menyalin' }
  }
  return copy
}

// Render teks dan kode sebagai node DOM, bukan HTML keluaran model.
function format(body, text) {
  body.replaceChildren()
  text.split('```').forEach((part, i) => {
    if (i % 2) {
      const code = part.replace(/^[\w.+#-]*\r?\n/, '')
      const block = element('pre', '')
      block.append(copyButton(code, 'Salin kode'), element('code', code))
      body.append(block)
      return
    }
    for (const token of part.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|^#{1,6} .+$)/gm)) {
      if (token.startsWith('**')) body.append(element('b', token.slice(2, -2)))
      else if (token.startsWith('`') && token.endsWith('`')) body.append(element('code', token.slice(1, -1)))
      else if (/^#+ /.test(token)) body.append(element('b', token.replace(/^#+ /, '')))
      else body.append(token)
    }
  })
}

function renderChat() {
  output.replaceChildren()
  $('main').classList.toggle('talking', Boolean(messages.length))
  messages.forEach(({ role, content, label, links }, i) => {
    const body = bubble(role === 'user' ? 'Anda' : label, content, role)
    if (role === 'assistant') {
      format(body, content)
      for (const name of links || []) {
        if (!/^[\w.-]+\/[\w.-]+$/.test(name)) continue
        const a = element('a', name)
        a.href = 'https://github.com/' + name
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
        body.append('\n', a)
      }
      body.after(copyButton(content))
    }
    if (i < messages.length - 2) return
    const action = element('button', role === 'user' ? 'Edit' : 'Jawab ulang')
    action.onclick = () => {
      if (controller || !model.value) return
      field.value = messages.at(-2).content
      messages = messages.slice(0, -2)
      current = null // Simpan versi awal sebagai percakapan terpisah.
      renderChat()
      if (role === 'assistant') $('form').requestSubmit()
      else field.focus()
    }
    body.parentElement.append(action)
  })
}

function bubble(label, text, role) {
  const card = element('article', '')
  card.className = role
  const body = element('div', text)
  card.append(element('small', label), body)
  output.append(card)
  return body
}

async function chat(q, signal) {
  const turns = [...messages.map(({ role, content }) => ({ role, content })), { role: 'user', content: q }]
  const payload = () => JSON.stringify({ model: model.value, messages: turns })
  let size = payload().length
  let removed = 0
  while (size > 64000 && removed + 2 < turns.length) {
    size -= JSON.stringify(turns[removed++]).length + JSON.stringify(turns[removed++]).length + 2
  }
  turns.splice(0, removed)
  if (removed) $('#notice').textContent = 'Hanya pesan terbaru yang muat dalam konteks model.'
  $('main').classList.add('talking')
  bubble('Anda', q, 'user')
  let label = mode.value === 'chat' ? model.selectedOptions[0].text : mode.selectedOptions[0].text
  const body = bubble(label, 'Sedang berpikir…', 'assistant')
  field.value = ''
  let answer = '', buffer = '', done = false
  window.scrollTo(0, document.body.scrollHeight)
  try {
    const save = (links = []) => {
      messages = [...messages, { role: 'user', content: q }, { role: 'assistant', content: answer, label, mode: mode.value, links }]
      saveChat()
      renderChat()
    }
    if (browserAI) {
      const result = await (await import('./browser.js')).tool(mode.value, q, signal)
      signal.throwIfAborted()
      if (result) {
        label = result.label
        answer = result.answer
        return save(result.links)
      }
    }
    const response = browserAI ? (await import('./browser.js')).generate(model.value, turns, signal, status => { body.textContent = status }) : await fetch('/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
      body: payload(),
    })
    if (!response.ok) throw new Error((await response.json()).error || 'Pesan gagal dikirim.')
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      const lines = (buffer + chunk).split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        const event = JSON.parse(line)
        if (event.error) throw new Error(event.error)
        if (event.queued) body.textContent = 'Menunggu giliran…'
        if (event.done) done = true
        if (event.text) {
          const follow = document.documentElement.scrollHeight - innerHeight - scrollY < 120
          answer += event.text
          body.textContent = answer
          if (follow) window.scrollTo(0, document.body.scrollHeight)
        }
      }
    }
    if (!done || !answer.trim()) throw new Error('Jawaban tidak lengkap.')
    save()
  } catch (error) {
    body.textContent = (answer ? answer + '\n\n' : '') + (signal.aborted ? 'Jawaban dihentikan.' : error.message)
    if (!field.value) field.value = q
  }
}
field.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    $('form').requestSubmit()
  }
}
$('form').onsubmit = async event => {
  event.preventDefault()
  if (submit.disabled || !field.value.trim()) return
  controller = new AbortController()
  update()
  try {
    if (browserAI || mode.value === 'chat') return await chat(field.value.trim(), controller.signal)
    output.textContent = 'Memproses…'
    const response = await fetch('/api/ask', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: mode.value, q: field.value }), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
    const data = await response.json()
    if (!response.ok) output.textContent = data.error || 'Periksa pesan Anda.'
    else if (data.answer) output.textContent = data.answer.replaceAll('*', '')
    else if (!data.results.length) output.textContent = 'Tidak ada hasil. Coba kata kunci lain.'
    else output.replaceChildren(...data.results.map(item => {
      const card = document.createElement('article')
      const link = element('a', item.name)
      link.href = 'https://github.com/' + item.name
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      card.append(link, element('p', item.description || 'Tanpa deskripsi'), element('small', `★ ${item.stars}   ${item.language || ''}`))
      return card
    }))
  } catch { output.textContent = controller.signal.aborted ? 'Dihentikan.' : 'Koneksi terputus. Silakan coba lagi.' }
  finally { controller = null; update(); field.focus({ preventScroll: true }) }
}