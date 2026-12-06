// Dependency-free Model Context Protocol server (JSON-RPC 2.0 over stdio).

import { createInterface } from 'node:readline';
import { askGrok } from './grok.js';
import { tools, validateArgs } from './tools.js';

export const SERVER_INFO = { name: 'grok-mcp-server', version: '1.0.0' };
export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const result = (id, value) => ({ jsonrpc: '2.0', id, result: value });
const failure = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

/**
 * Create a message handler. `ask` is injectable for tests.
 * Returns a function (message) => Promise<response | null>.
 */
export function createHandler({ ask = askGrok } = {}) {
  return async function handle(msg) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return msg && msg.id !== undefined ? failure(msg.id, -32600, 'Invalid Request') : null;
    }
    const isNotification = msg.id === undefined || msg.id === null;
    const { id, method, params = {} } = msg;

    switch (method) {
      case 'initialize': {
        const requested = params.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
          ? requested
          : SUPPORTED_PROTOCOL_VERSIONS[0];
        return result(id, {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: 'Tools backed by Grok (xAI). Requires the XAI_API_KEY environment variable.',
        });
      }
      case 'ping':
        return isNotification ? null : result(id, {});
      case 'tools/list':
        return result(id, {
          tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
        });
      case 'tools/call': {
        const tool = tools.find((t) => t.name === params.name);
        if (!tool) return failure(id, -32602, `Unknown tool: ${params.name}`);
        const args = params.arguments || {};
        const invalid = validateArgs(tool, args);
        if (invalid) return result(id, { content: [{ type: 'text', text: invalid }], isError: true });
        try {
          const { prompt, system } = tool.build(args);
          const text = await ask({ prompt, system, ...(args.model ? { model: args.model } : {}) });
          return result(id, { content: [{ type: 'text', text }] });
        } catch (err) {
          return result(id, { content: [{ type: 'text', text: `Grok request failed: ${err.message}` }], isError: true });
        }
      }
      default:
        if (isNotification) return null; // e.g. notifications/initialized, notifications/cancelled
        return failure(id, -32601, `Method not found: ${method}`);
    }
  };
}

/** Run the server on stdin/stdout using newline-delimited JSON. Logs go to stderr. */
export function startStdioServer({ input = process.stdin, output = process.stdout, handler = createHandler() } = {}) {
  const send = (message) => output.write(`${JSON.stringify(message)}\n`);
  const rl = createInterface({ input, crlfDelay: Infinity });

  rl.on('line', async (raw) => {
    const line = raw.replace(/^﻿/, ''); // some shells prepend a byte-order mark
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      send(failure(null, -32700, 'Parse error'));
      return;
    }
    const messages = Array.isArray(msg) ? msg : [msg];
    for (const m of messages) {
      const response = await handler(m);
      if (response) send(response);
    }
  });

  process.stderr.write(`[grok-mcp-server] ready (${tools.length} tools)\n`);
  if (!process.env.XAI_API_KEY) process.stderr.write('[grok-mcp-server] warning: XAI_API_KEY is not set\n');
  return rl;
}
