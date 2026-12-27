const endpoint = new URL('https://api.openai.com/v1/')
const modelCooldowns = new Map()
let authorizationBlockedUntil = 0

export function modelEnabled() {
  return Boolean(process.env.AI_MODEL?.trim() && (process.env.AI_API_KEY || process.env.OPENAI_API_KEY))
}

function configuredModels(allowFallback) {
  const primary = process.env.AI_MODEL.trim()
  const fallback = process.env.AI_FALLBACK_MODEL?.trim()
  return allowFallback && fallback && fallback !== primary ? [primary, fallback] : [primary]
}

function isReady(model) {
  return Date.now() >= (modelCooldowns.get(model) ?? 0)
}

export function modelAvailable({ allowFallback = true } = {}) {
  return modelEnabled() && Date.now() >= authorizationBlockedUntil && configuredModels(allowFallback).some(isReady)
}

export async function modelText(instruction, input, { timeout = 4500, maxTokens = 100, allowFallback = true } = {}) {
  if (!modelAvailable({ allowFallback })) return null
  const base = process.env.AI_BASE_URL ? new URL(process.env.AI_BASE_URL.replace(/\/?$/, '/')) : endpoint
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname))) {
    throw Error('AI_BASE_URL must use HTTPS outside localhost')
  }
  const url = new URL('chat/completions', base)
  const signal = AbortSignal.timeout(timeout)
  let quotaError
  for (const model of configuredModels(allowFallback)) {
    if (!isReady(model) || Date.now() < authorizationBlockedUntil) continue
    const liteThinking = base.hostname === 'generativelanguage.googleapis.com' && /^gemini-3\.(1|5)-flash-lite$/.test(model)
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + (process.env.AI_API_KEY || process.env.OPENAI_API_KEY)
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: instruction }, { role: 'user', content: JSON.stringify(input) }],
        // Thinking tokens also count against Gemini 3's output allowance.
        ...(liteThinking ? { max_tokens: Math.max(maxTokens, 128), reasoning_effort: 'minimal' } : { max_tokens: maxTokens })
      })
    })
    if (response.ok) {
      const result = (await response.json()).choices?.[0]?.message?.content
      return typeof result === 'string' ? result.trim() : null
    }
    const error = Error('Model service returned HTTP ' + response.status)
    if (response.status === 429) {
      const blockedUntil = Date.now() + await retryDelay(response)
      modelCooldowns.set(model, Math.max(modelCooldowns.get(model) ?? 0, blockedUntil))
      quotaError = error
      continue
    }
    if (response.status === 401 || response.status === 403) {
      authorizationBlockedUntil = Math.max(authorizationBlockedUntil, Date.now() + await retryDelay(response))
    }
    throw error
  }
  if (quotaError) throw quotaError
  return null
}

async function retryDelay(response) {
  const retryAfter = response.headers.get('Retry-After')
  const headerDelay = retryAfter && /^\d+$/.test(retryAfter)
    ? Number(retryAfter) * 1000
    : Date.parse(retryAfter ?? '') - Date.now()
  const providerDelay = response.status === 429 ? await readQuotaDelay(response) : 0
  return Math.max(10_000, Math.max(headerDelay > 0 ? headerDelay : 0, providerDelay) || 60_000)
}

async function readQuotaDelay(response) {
  try {
    const data = await response.json()
    const details = (Array.isArray(data) ? data[0] : data)?.error?.details ?? []
    const retryDelay = details.find(item => item['@type'] === 'type.googleapis.com/google.rpc.RetryInfo')?.retryDelay
    const seconds = /^(\d+(?:\.\d+)?)s$/.exec(retryDelay ?? '')?.[1]
    return seconds ? Number(seconds) * 1000 : 0
  } catch {
    return 0
  }
}
