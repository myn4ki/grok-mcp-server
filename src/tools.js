// Tool definitions exposed over MCP. Each tool turns its arguments into a Grok prompt.

export const tools = [
  {
    name: 'ask_grok',
    description: 'Ask Grok (xAI) any question and get its answer. Useful for a second opinion, research or brainstorming.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'The question or task for Grok.' },
        system: { type: 'string', description: 'Optional system instructions that steer the answer.' },
        model: { type: 'string', description: 'Optional Grok model id (defaults to GROK_MODEL or grok-4.7).' },
      },
      required: ['prompt'],
    },
    build: ({ prompt, system }) => ({ prompt, system }),
  },
  {
    name: 'grok_review_code',
    description: 'Have Grok review a code snippet for bugs, security issues, performance and readability.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The source code to review.' },
        language: { type: 'string', description: 'Programming language, e.g. "typescript".' },
        focus: { type: 'string', description: 'Optional focus such as "security" or "performance".' },
      },
      required: ['code'],
    },
    build: ({ code, language = '', focus = '' }) => ({
      system:
        'You are Grok, a senior software engineer doing code review. List concrete issues ordered by severity ' +
        '(critical, warning, nit) with a one-line fix for each, then a short overall verdict. Never invent code that is not shown.',
      prompt: `${focus ? `Focus on: ${focus}\n\n` : ''}Review this ${language} code:\n\n\`\`\`${language}\n${code}\n\`\`\``,
    }),
  },
  {
    name: 'grok_explain_error',
    description: 'Explain an error message or stack trace with Grok: likely root cause and step-by-step fix.',
    inputSchema: {
      type: 'object',
      properties: {
        error: { type: 'string', description: 'Error message, stack trace or failing log output.' },
        context: { type: 'string', description: 'Optional context: what you were doing, relevant code, environment.' },
      },
      required: ['error'],
    },
    build: ({ error, context = '' }) => ({
      system:
        'You are Grok, an expert debugger. Answer with: 1) Root cause (most likely first), 2) Fix (exact commands or code), ' +
        '3) How to verify. Be concise.',
      prompt: `Error output:\n\`\`\`\n${error}\n\`\`\`${context ? `\n\nContext:\n${context}` : ''}`,
    }),
  },
  {
    name: 'grok_summarize',
    description: 'Summarize long text (docs, logs, discussions) with Grok.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The text to summarize.' },
        style: { type: 'string', enum: ['bullets', 'paragraph', 'tldr'], description: 'Output style (default: bullets).' },
        language: { type: 'string', description: 'Language of the summary (default: same as the input).' },
      },
      required: ['text'],
    },
    build: ({ text, style = 'bullets', language = '' }) => ({
      system: 'You are Grok. Summarize faithfully; do not add facts that are not in the text.',
      prompt:
        `Summarize the following text as ${
          style === 'tldr' ? 'a single TL;DR sentence' : style === 'paragraph' ? 'one short paragraph' : 'concise bullet points'
        }${language ? ` in ${language}` : ''}.\n\n${text}`,
    }),
  },
];

/** Validate required arguments; returns an error message or null. */
export function validateArgs(tool, args) {
  if (!args || typeof args !== 'object') return 'Arguments must be an object.';
  for (const key of tool.inputSchema.required || []) {
    if (typeof args[key] !== 'string' || args[key].trim() === '') return `Missing required argument "${key}".`;
  }
  return null;
}
