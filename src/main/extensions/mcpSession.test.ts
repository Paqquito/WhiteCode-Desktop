import { expect, test } from 'bun:test'
import { McpSession } from './mcpSession.js'
import { LocalMcpService } from './localMcp.js'
import { McpRegistry } from './mcpRegistry.js'
import { DEFAULT_SESSION_SETTINGS } from '../../shared/protocol.js'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('a 40-character server ID accepted by the registry opens and routes long tool names', async () => {
  const id = 's'.repeat(40), tool = 'long_tool_'.repeat(10)
  const service = new LocalMcpService(id, {
    catalogue: async () => [{ name: tool, description: 'Fixture', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true, openWorldHint: false } }],
    call: async () => ({ ok: true, data: null, text: 'Long name routed successfully' }),
  })
  const root = await mkdtemp(join(tmpdir(), 'mcp-server-name-'))
  const registry = new McpRegistry(root, { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s), decryptString: b => b.toString() }, async () => null, async () => null)
  const session = new McpSession(async () => false), signal = new AbortController().signal
  try {
    await registry.save({ id, label: 'Long name', enabled: true, config: (await service.configuration())! })
    const launch = await registry.configuration({ ...DEFAULT_SESSION_SETTINGS, mcpServers: [id] })
    const notices: string[] = []
    await session.open(launch.config, launch.env, signal, text => notices.push(text))
    expect(notices).toEqual([])
    expect(session.toolNames).toHaveLength(1)
    const qualified = session.toolNames[0]!
    expect(qualified).toMatch(/^[a-z][a-zA-Z0-9_-]{0,63}$/)
    expect(session.toolForName(qualified)).toEqual({ server: id, name: tool })
    expect(await session.call({ server: id, method: 'tools/call', params: { name: tool } }, signal)).toMatchObject({ isError: false, content: [{ type: 'text', text: 'Long name routed successfully' }] })
  } finally { await session.close(); service.close() }
})

test('a long local tool can keep its HTTP response open as an event stream', async () => {
  const tools = { catalogue: async () => [], call: async () => ({ ok: true as const, data: null, text: 'Finished' }) }
  for (const [keepAlive, type] of [[false, 'application/json'], [true, 'text/event-stream']] as const) {
    const service = new LocalMcpService('slow', tools, undefined, undefined, undefined, keepAlive)
    try {
      const { url, headers } = (await service.configuration())!
      const response = await fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'wait', arguments: {} } }) })
      expect(response.headers.get('content-type')).toContain(type)
      expect(await response.text()).toContain('Finished')
    } finally { service.close() }
  }
})

test('invalid server IDs remain rejected with the application name', async () => {
  const session = new McpSession(async () => false), signal = new AbortController().signal
  try {
    for (const name of ['', 'bad space', 'a'.repeat(41), '__proto__', 'constructor', 'prototype']) {
      await expect(session.open(JSON.stringify({ mcpServers: { [name]: {} } }), {}, signal, () => {})).rejects.toThrow(`Nom de serveur incompatible avec desktop : ${name}`)
    }
  } finally { await session.close() }
})

test('SDK qualified names preserve numeric tools and resolve normalized, long and colliding names to the original tool', () => {
  const session = new McpSession(async () => true)
  const names = ['FindDocs', 'FindCode', 'admin.tools.list', 'admin_tools_list', 'x'.repeat(128)]
  session.servers.push({ name: 'app', tools: names.map(name => ({ name, inputSchema: { type: 'object' } })) })
  const qualified = session.toolNames
  expect(qualified).toContain('cnx_app_FindDocs')
  expect(qualified).toContain('cnx_app_FindCode')
  expect(new Set(qualified).size).toBe(names.length)
  for (const [index, name] of qualified.entries()) {
    expect(name).toMatch(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/)
    expect(session.toolForName(name)).toEqual({ server: 'app', name: names[index]! })
  }
  expect(session.toolForName('not-declared')).toBeUndefined()
})

test('a server that does not fit is left out with a notice while the others stay usable', async () => {
  const tools = (count: number) => Array.from({ length: count }, (_, index) => ({ name: `tool_${index}`, description: 'Fixture', inputSchema: { type: 'object' as const }, annotations: { readOnlyHint: true, openWorldHint: false } }))
  const services = Object.entries({ alpha: 200, beta: 200, gamma: 40 }).map(([name, count]) => [name, new LocalMcpService(name, {
    catalogue: async () => tools(count), call: async () => ({ ok: true, data: null, text: `answer from ${name}` }),
  })] as const)
  const session = new McpSession(async () => false), signal = new AbortController().signal, notices: string[] = []
  try {
    const mcpServers = Object.fromEntries(await Promise.all(services.map(async ([name, service]) => [name, (await service.configuration())!] as const)))
    await session.open(JSON.stringify({ mcpServers }), {}, signal, text => notices.push(text))
    expect(session.servers.map(server => server.name)).toEqual(['alpha', 'gamma'])
    expect(notices).toEqual([expect.stringContaining('beta laissé de côté')])
    expect(session.toolNames).toHaveLength(240)
    expect(await session.call({ server: 'gamma', method: 'tools/call', params: { name: 'tool_3' } }, signal)).toMatchObject({ content: [{ type: 'text', text: 'answer from gamma' }] })
    await expect(session.call({ server: 'beta', method: 'tools/call', params: { name: 'tool_3' } }, signal)).rejects.toThrow('non déclaré')
  } finally { await session.close(); for (const [, service] of services) service.close() }
})
