import { expect, test } from 'bun:test'
import { createServer, type ServerResponse } from 'node:http'
import { OllamaBridge } from './ollamaBridge.js'

test('Ollama tool results carry the matching function name even when results arrive out of order', async () => {
  let messages: Array<{ role: string; content: string; tool_name?: string }> = []
  const upstream = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    messages = JSON.parse(raw).messages
    res.end(JSON.stringify({ message: { content: 'ok' }, done: true }))
  })
  await new Promise<void>(ok => upstream.listen(0, '127.0.0.1', ok))
  const address = upstream.address()
  if (!address || typeof address === 'string') throw new Error('No upstream port')
  const bridge = new OllamaBridge({ host: `http://127.0.0.1:${address.port}`, model: 'fixture', contextLength: 4096 })
  try {
    const url = await bridge.start()
    const response = await fetch(url + '/v1/messages', { method: 'POST', body: JSON.stringify({
      stream: false, messages: [
        { role: 'assistant', content: [
          { type: 'tool_use', id: 'u1', name: 'read_file', input: {} },
          { type: 'tool_use', id: 'u2', name: 'run_shell', input: {} },
        ] },
        { role: 'user', content: [
          { type: 'tool_result', tool_use_id: 'u2', content: 'stdout' },
          { type: 'tool_result', tool_use_id: 'u1', content: 'file' },
          { type: 'tool_result', tool_use_id: 'unknown', content: 'orphan' },
        ] },
      ],
    }) })
    expect(response.ok).toBe(true)
    expect(messages.filter(m => m.role === 'tool')).toEqual([
      { role: 'tool', content: 'stdout', tool_name: 'run_shell' },
      { role: 'tool', content: 'file', tool_name: 'read_file' },
      { role: 'tool', content: 'orphan' },
    ])
  } finally { bridge.stop(); upstream.closeAllConnections(); upstream.close() }
})

async function until(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 1500
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('Upstream connection did not close after cancellation')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

async function fixture(sendHeaders: boolean) {
  const responses: ServerResponse[] = []
  const requests: Array<{ options: { num_predict?: number } }> = []
  let closed = 0
  const upstream = createServer((request, response) => {
    let body = ''
    request.setEncoding('utf8')
    request.on('data', (part: string) => { body += part })
    request.once('end', () => { requests.push(JSON.parse(body)) })
    responses.push(response)
    response.once('close', () => { closed++ })
    if (sendHeaders) {
      response.writeHead(200, { 'content-type': 'application/x-ndjson' })
      response.write(JSON.stringify({ message: { content: 'partial answer' }, done: false }) + '\n')
    }
  })
  await new Promise<void>(resolve => upstream.listen(0, '127.0.0.1', resolve))
  const address = upstream.address()
  if (!address || typeof address === 'string') throw new Error('No upstream port')
  const bridge = new OllamaBridge({ host: `http://127.0.0.1:${address.port}`, model: 'local-fixture', contextLength: 4096 })
  const baseUrl = await bridge.start()
  return {
    bridge, baseUrl, responses, requests, closed: () => closed,
    request(signal: AbortSignal, stream: boolean, maxTokens?: number) {
      return fetch(`${baseUrl}/v1/messages`, { method: 'POST', signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'test' }], stream, max_tokens: maxTokens }),
      }).then(response => response.text()).catch(() => 'cancelled')
    },
    cleanup() {
      for (const response of responses) response.destroy()
      upstream.closeAllConnections()
      upstream.close()
      bridge.stop()
    },
  }
}

test('initial private generation waits for a visible event before opening the Messages stream', async () => {
  const f = await fixture(false)
  const controller = new AbortController()
  let opened = false
  const pending = fetch(f.baseUrl + '/v1/messages', { method: 'POST', signal: controller.signal,
    body: JSON.stringify({ messages: [], stream: true }),
  }).then(response => { opened = true; return response.text() })
  try {
    await until(() => f.requests.length === 1)
    const source = f.responses[0]!
    source.write(JSON.stringify({ message: { thinking: 'private-marker', content: '' }, done: false }) + '\n')
    await new Promise(resolve => setTimeout(resolve, 80))
    expect(opened).toBe(false)
    source.write(JSON.stringify({ message: { content: 'visible' }, done: false }) + '\n')
    await until(() => opened)
    source.end(JSON.stringify({ done: true, eval_count: 3 }))
    const text = await pending
    expect(text).not.toContain('private-marker')
    expect(text.match(/^event: .+$/gm)).toEqual(['event: message_start', 'event: content_block_start',
      'event: content_block_delta', 'event: content_block_stop', 'event: message_delta', 'event: message_stop'])
    expect(text).toContain('"output_tokens":3')
  } finally {
    controller.abort()
    f.cleanup()
    await pending.catch(() => undefined)
  }
})

test('a stream cut off before a final Ollama record cannot report normal completion', async () => {
  const f = await fixture(false)
  const controller = new AbortController()
  const pending = f.request(controller.signal, true)
  try {
    await until(() => f.requests.length === 1)
    f.responses[0]!.end(JSON.stringify({ message: { content: 'partial' }, done: false }) + '\n')
    const result = await pending
    expect(result).toContain('event: error')
    expect(result).not.toContain('event: message_stop')
  } finally { controller.abort(); f.cleanup(); await pending }
})

test('a closed reasoning-only stream returns a gateway error before any Messages event', async () => {
  const f = await fixture(false)
  const controller = new AbortController()
  const pending = fetch(f.baseUrl + '/v1/messages', { method: 'POST', signal: controller.signal,
    body: JSON.stringify({ messages: [], stream: true }),
  })
  try {
    await until(() => f.requests.length === 1)
    f.responses[0]!.end(JSON.stringify({ message: { thinking: 'hidden' }, done: false }))
    const response = await pending
    expect(response.status).toBe(502)
    expect((await response.json()).type).toBe('error')
  } finally { controller.abort(); f.cleanup(); await pending.catch(() => {}) }
})

test('a first tool call and an empty budget-limited reply both produce valid Messages streams', async () => {
  const f = await fixture(false)
  const controller = new AbortController()
  try {
    for (const chunk of [
      { message: { tool_calls: [{ function: { name: 'read_file', arguments: {} } }] }, done: true },
      { message: {}, done: true, done_reason: 'length' },
    ]) {
      const pending = f.request(controller.signal, true)
      await until(() => f.responses.length === 1)
      f.responses.shift()!.end(JSON.stringify(chunk))
      const message = await pending
      expect(message.match(/event: message_start\n/g)).toHaveLength(1)
      expect(message.match(/event: message_stop\n/g)).toHaveLength(1)
      expect(message).toContain(chunk.done_reason === 'length' ? '"stop_reason":"max_tokens"' : '"stop_reason":"tool_use"')
    }
  } finally { controller.abort(); f.cleanup() }
})

for (const scenario of [
  { name: 'before upstream headers', headers: false, stream: true },
  { name: 'during streaming', headers: true, stream: true },
  { name: 'during a non-streaming response', headers: true, stream: false },
]) {
  test(`client cancellation aborts Ollama ${scenario.name}`, async () => {
    const f = await fixture(scenario.headers)
    const controller = new AbortController()
    const request = f.request(controller.signal, scenario.stream)
    try {
      await until(() => f.responses.length === 1)
      // Give the bridge time to enter the body reader when headers were sent.
      await new Promise(resolve => setTimeout(resolve, 30))
      controller.abort()
      await request
      await until(() => f.closed() === 1)
      expect(f.responses[0]!.destroyed).toBe(true)
    } finally {
      controller.abort()
      f.cleanup()
      await request
    }
  })
}

test('stopping the bridge cancels all active upstream requests and closes clients', async () => {
  const f = await fixture(false)
  const controller = new AbortController()
  const requests = [f.request(controller.signal, true), f.request(controller.signal, false)]
  try {
    await until(() => f.responses.length === 2)
    f.bridge.stop()
    expect(f.bridge.baseUrl).toBeNull()
    await until(() => f.closed() === 2)
    // Bun can resolve a destroyed HTTP response to an empty body; Node fetch
    // rejects it. Both must finish without fabricating a 502 API error.
    for (const result of await Promise.all(requests)) expect(['', 'cancelled']).toContain(result)
  } finally {
    controller.abort()
    f.cleanup()
    await Promise.all(requests)
  }
})

for (const stream of [true, false]) {
  test(`the output budget reaches Ollama and a truncated response reports max_tokens (stream=${stream})`, async () => {
    const f = await fixture(false)
    const controller = new AbortController()
    const pending = f.request(controller.signal, stream, 3)
    try {
      await until(() => f.requests.length === 1)
      expect(f.requests[0]!.options.num_predict).toBe(3)
      f.responses[0]!.end(JSON.stringify({ message: { content: 'unfinished' }, done: true, done_reason: 'length', eval_count: 3 }) + '\n')
      const answer = await pending
      expect(answer).toContain('"stop_reason":"max_tokens"')
      expect(answer).toContain('"output_tokens":3')
    } finally {
      controller.abort()
      f.cleanup()
      await pending
    }
  })

  test(`a completed POST keeps its upstream alive until the response ends (stream=${stream})`, async () => {
    const f = await fixture(true)
    const controller = new AbortController()
    const request = f.request(controller.signal, stream)
    try {
      await until(() => f.responses.length === 1)
      await new Promise(resolve => setTimeout(resolve, 30))
      expect(f.closed()).toBe(0)
      f.responses[0]!.end(JSON.stringify({ message: { content: 'complete answer' }, done: true, prompt_eval_count: 12, eval_count: 3 }) + '\n')
      const result = await request
      expect(result).toContain('complete answer')
      expect(result).toContain('"input_tokens":12')
      expect(result).toContain('"output_tokens":3')
      if (stream) expect(result).toContain('event: message_stop')
      else expect(JSON.parse(result).stop_reason).toBe('end_turn')
    } finally {
      controller.abort()
      f.cleanup()
      await request
    }
  })
}
