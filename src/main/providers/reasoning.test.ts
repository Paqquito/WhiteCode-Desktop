import { expect, test } from 'bun:test'
import { OllamaBridge } from './ollamaBridge.js'
import { OpenAIBridge } from './openaiBridge.js'

/** Corps reçu par le serveur du modèle après un message envoyé au pont. */
async function sent(open: (upstream: string) => OllamaBridge | OpenAIBridge): Promise<Record<string, unknown>> {
  const bodies: Record<string, unknown>[] = []
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) { bodies.push(await request.json() as Record<string, unknown>); return new Response('{}', { status: 500 }) } })
  const bridge = open(`http://127.0.0.1:${server.port}`)
  try {
    const url = await bridge.start()
    const headers = { 'content-type': 'application/json', ...('token' in bridge ? { authorization: `Bearer ${bridge.token}` } : {}) }
    await (await fetch(`${url}/v1/messages`, { method: 'POST', headers, body: JSON.stringify({ stream: false, max_tokens: 8, messages: [{ role: 'user', content: 'Hello' }] }) })).text()
    expect(bodies).toHaveLength(1)
    return bodies[0]!
  } finally { bridge.stop(); server.stop(true) }
}

test('the chosen reasoning effort reaches the model server, and nothing is sent without a choice', async () => {
  const ollama = (think?: boolean | string) => sent(host => new OllamaBridge({ host, model: 'fixture', contextLength: 4096, think }))
  const openai = (reasoningEffort?: string) => sent(baseUrl => new OpenAIBridge({ baseUrl: `${baseUrl}/v1`, model: 'fixture', reasoningEffort }))
  expect((await ollama('high')).think).toBe('high')
  expect((await ollama(false)).think).toBe(false)
  expect(await ollama()).not.toHaveProperty('think')
  expect((await openai('high')).reasoning_effort).toBe('high')
  expect(await openai()).not.toHaveProperty('reasoning_effort')
})
