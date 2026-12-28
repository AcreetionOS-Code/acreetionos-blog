import { execSync } from 'node:child_process'
import { writeFile, mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'

const __dirname = dirname(fileURLToPath(import.meta.url))
const POSTS_DIR = join(__dirname, '..', 'content', 'posts')

const ANGLES = [
  'new features or updates with upstream references',
  'development progress or roadmap with CVE mentions',
  'community highlights or contributions',
  'comparison to other operating systems',
  'tutorials or how-to tips with relevant CVEs',
  'philosophy and design decisions',
  'performance benchmarks or optimizations',
  'security or privacy aspects with current upstream CVEs',
]

const BILLING_ERROR_PATTERN = /\b(error:\s*)?(insufficient balance|insufficient funds|balance exhausted|quota exceeded|free usage limit reached)\b/i

/**
 * Budget for the `opencode run` call. This is an LLM round trip, not a local
 * command: across 30 scheduled runs it has completed in 29-114s, while 12 runs
 * were killed at exactly the old 120s budget (the slowest success, 114s, had
 * 2s left). 300s gives that worst case 2.6x headroom while still failing loudly
 * if the provider hangs outright rather than merely being slow.
 */
const OPENCODE_TIMEOUT_MS = 300_000

/**
 * Pin the model. The default was `opencode/big-pickle` on an anonymous free
 * tier, which is what ran into "Free usage limit reached". This one is a free
 * model on the OpenCode account instead, so it bills no credits and answers in
 * seconds — plenty for a 3-5 paragraph blog post.
 */
const OPENCODE_MODEL = 'opencode/deepseek-v4.1-flash-free'

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
}

/**
 * Run opencode CLI with a prompt and return the output.
 *
 * opencode v2 keeps credentials in the SQLite credential table and ignores a
 * hand-written ~/.local/share/opencode/auth.json — the old code wrote that file
 * and every CI run went out anonymous, straight into the free-tier limit
 * ("Free usage limit reached" on every 2026-12-22+ run). v2's supported
 * non-interactive path is an environment connection: OPENCODE_API_KEY is read
 * from the process env and shows up as an `environment` provider in
 * `opencode auth list`, no file on disk to write and wipe.
 */
function runOpencode(prompt: string): string {
  // Allow explicit override, then try common npm global locations
  // opencode is installed by the workflow and added to PATH
  const opencodeBin = process.env.OPENCODE_BIN || 'opencode'
  const apiKey = process.env.OPENCODE_API_KEY
  const home = homedir()

  // Fail loudly instead of letting opencode fall back to the free tier where
  // the only symptom is a late "Free usage limit reached" and no blog post.
  if (!apiKey) {
    throw new Error('OPENCODE_API_KEY is not set: refusing to run opencode unauthenticated (free tier limit)')
  }

  const result = execSync(
    `${opencodeBin} run --model ${OPENCODE_MODEL} ${JSON.stringify(prompt)}`,
    {
      encoding: 'utf-8',
      maxBuffer: 50 * 1024 * 1024,
      env: {
        ...process.env,
        HOME: home,
        OPENCODE_API_KEY: apiKey,
        OPENCODE_NO_TELEMETRY: '1',
      },
      timeout: OPENCODE_TIMEOUT_MS,
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: true,
    },
  )

  return result.trim()
}

async function main() {
  const angle = ANGLES[Math.floor(Math.random() * ANGLES.length)]
  const subject = process.env.CONTENT_PROMPT || 'acreetionos (acreetionos.org)'

  const now = new Date()
  const dateStr = now.toISOString().split('T')[0]

  const prompt = `[SYSTEM]
You are a markdown blog post generator for AcreetionOS. Your ENTIRE response must be ONLY the structured format below — no greetings, no explanations, no conversation, no backticks, no extra text whatsoever. Just the raw output.

[FORMAT]
TITLE: <the title>
DESCRIPTION: <one-line SEO description>
TAGS: <comma-separated tags>
CONTENT:
<full markdown content starting with ## heading>

[TOPIC]
Write about ${subject}, focusing on ${angle}.

Include: 3-5 substantive paragraphs, code snippets where relevant, reference to real CVEs. Technically accurate, informative, genuine open-source community voice.`

  console.log(`Generating post about "${subject}" (angle: ${angle})...`)
  const output = runOpencode(prompt)
  if (!output) throw new Error('opencode returned empty response')

  // Try structured format first
  let title = 'Untitled Post'
  let description = 'A post about acreetionos.'
  let tags = ['update']
  let markdown = output

  const titleMatch = output.match(/^TITLE:\s*(.+)/im)
  const descMatch = output.match(/^DESCRIPTION:\s*(.+)/im)
  const tagsMatch = output.match(/^TAGS:\s*(.+)/im)

  // Find CONTENT: and take everything after it
  const contentSplit = output.split(/^CONTENT:\s*\n/im)
  const hasContent = contentSplit.length > 1

  if (titleMatch) title = titleMatch[1].trim()
  if (descMatch) description = descMatch[1].trim()
  if (tagsMatch) tags = tagsMatch[1].split(',').map((t) => t.trim())
  if (hasContent) markdown = contentSplit[1].trim()

  // Fallback: if no structured format was found, try to extract a title
  // from the first # Heading or first line
  if (!titleMatch && !hasContent) {
    const headingMatch = output.match(/^#\s+(.+)/m)
    if (headingMatch) title = headingMatch[1].trim()
    // Remove any conversational intro before the first heading
    const firstHeading = output.search(/^#/m)
    if (firstHeading > 0) markdown = output.slice(firstHeading).trim()
    else markdown = output
  }

  const slug = slugify(title)
  const filename = `${dateStr}-${slug}.md`

  const frontmatter = `---
title: "${title}"
description: "${description}"
pubDate: ${now.toISOString()}
tags:
${tags.map((t) => `  - ${t}`).join('\n')}
---

${markdown}
`

  await mkdir(POSTS_DIR, { recursive: true })
  const filepath = join(POSTS_DIR, filename)
  await writeFile(filepath, frontmatter, 'utf-8')

  console.log(`\n  ✓ Generated: ${filename}`)
  console.log(`  Title: ${title}`)
  console.log(`  Angle: ${angle}\n`)
}

main().catch((err) => {
  const error = (typeof err === 'object' && err !== null ? err : {}) as {
    message?: unknown
    stderr?: unknown
    stdout?: unknown
  }
  const toStringValue = (value: unknown): string => {
    if (typeof value === 'string') return value
    if (value && typeof value === 'object') {
      try { return JSON.stringify(value) } catch { return String(value) }
    }
    return String(value ?? '')
  }

  const message = toStringValue(error.message) || String(err) || 'Unknown error'
  const errorText = [error.message, error.stderr, error.stdout].map(toStringValue).join('\n').trim() || 'Unknown error'

  // Scheduled generation should not fail the workflow solely due to external billing state.
  if (BILLING_ERROR_PATTERN.test(errorText)) {
    console.warn('Skipping generation: opencode provider has insufficient balance.')
    process.exit(0)
  }

  console.error(`Fatal: ${message}`)
  process.exit(1)
})