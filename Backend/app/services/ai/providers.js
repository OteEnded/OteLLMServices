import { default as defaultOllama, Ollama } from 'ollama'
import OpenAI from 'openai'

export function getCompatibleReasoning(providerConfig) {
  return providerConfig.reasoning || { enabled: false }
}

function stripReasoningFields(message) {
  if (!message || typeof message !== 'object') {
    return message
  }

  const { reasoning_content, thinking, reasoning, ...rest } = message
  return rest
}

function extractReasoningText(message) {
  const candidates = [message?.reasoning_content, message?.thinking, message?.reasoning]

  for (const candidate of candidates) {
    if (!candidate) {
      continue
    }

    if (typeof candidate === 'string') {
      return candidate.trim()
    }

    if (Array.isArray(candidate)) {
      const text = candidate
        .map((entry) => {
          if (typeof entry === 'string') {
            return entry
          }

          return entry?.text || entry?.content || ''
        })
        .filter(Boolean)
        .join('\n')
        .trim()

      if (text) {
        return text
      }
    }

    if (typeof candidate === 'object') {
      const text = candidate.content || candidate.text || ''
      if (typeof text === 'string' && text.trim()) {
        return text.trim()
      }
    }
  }

  return ''
}

function normalizeProviderMessage(message, providerConfig) {
  const cleanedMessage = stripReasoningFields(message)
  const reasoningEnabled = Boolean(getCompatibleReasoning(providerConfig)?.enabled)

  if (!reasoningEnabled) {
    return cleanedMessage
  }

  const reasoningContent = extractReasoningText(message)

  if (!reasoningContent) {
    return cleanedMessage
  }

  return {
    ...cleanedMessage,
    reasoning_content: reasoningContent,
  }
}

export function getCompatibleBaseURL(providerConfig) {
  const baseURL = providerConfig.baseURL || providerConfig.apiUrl

  if (!baseURL) {
    throw new Error('Missing baseURL/apiUrl for provider in Backend/config.json')
  }

  return baseURL.replace(/\/chat\/completions\/?$/, '')
}

export function getOllamaClient(providerConfig) {
  if (!providerConfig.host || providerConfig.host === 'http://127.0.0.1:11434') {
    return defaultOllama
  }

  return new Ollama({ host: providerConfig.host })
}

export function createOpenAIClient(providerConfig, OpenAIClient = OpenAI) {
  return new OpenAIClient({
    apiKey: providerConfig.apiKey,
    baseURL: getCompatibleBaseURL(providerConfig),
    defaultHeaders: providerConfig.headers || {},
  })
}

function normalizeListedModels(items = []) {
  return items
    .map((item) => {
      if (typeof item === 'string') {
        return { id: item, label: item }
      }

      const id = item?.id || item?.name || item?.model
      if (!id) {
        return null
      }

      return {
        id,
        label: item?.name || item?.id || item?.model,
        ownedBy: item?.owned_by || null,
      }
    })
    .filter(Boolean)
}

export async function listOllamaModels(providerConfig) {
  const host = (providerConfig.host || 'http://127.0.0.1:11434').replace(/\/+$/, '')
  const response = await fetch(`${host}/api/tags`)

  if (!response.ok) {
    throw new Error(`Failed to list Ollama models (${response.status})`)
  }

  const json = await response.json()
  return normalizeListedModels(json.models || [])
}

export async function listOpenAICompatibleModels(providerConfig) {
  if (!providerConfig.apiKey) {
    throw new Error('Missing apiKey for provider in Backend/config.json or environment')
  }

  const baseURL = getCompatibleBaseURL(providerConfig)
  const response = await fetch(`${baseURL}/models`, {
    headers: {
      Authorization: `Bearer ${providerConfig.apiKey}`,
      ...(providerConfig.headers || {}),
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to list provider models (${response.status})`)
  }

  const json = await response.json()
  return normalizeListedModels(json.data || json.models || [])
}

export async function callOllama(messages, tools, providerConfig, options = {}) {
  const client = options.ollamaClient || getOllamaClient(providerConfig)
  const request = {
    model: providerConfig.model,
    messages,
    stream: false,
  }

  if (Array.isArray(tools) && tools.length > 0) {
    request.tools = tools
  }

  const response = await client.chat(request)
  return normalizeProviderMessage(response.message, providerConfig)
}

export async function callOpenAICompatible(messages, tools, providerConfig, options = {}) {
  if (!providerConfig.apiKey) {
    throw new Error('Missing apiKey for provider in Backend/config.json or environment')
  }

  const client = options.client || createOpenAIClient(providerConfig, options.OpenAIClient || OpenAI)
  const request = {
    model: providerConfig.model,
    messages,
    reasoning: getCompatibleReasoning(providerConfig),
  }

  if (Array.isArray(tools) && tools.length > 0) {
    request.tools = tools
  }

  const response = await client.chat.completions.create(request)

  if (!response.choices || !response.choices[0]) {
    throw new Error('Invalid response from provider')
  }

  return normalizeProviderMessage(response.choices[0].message, providerConfig)
}

export async function callProvider(providerName, providerConfig, messages, tools, options = {}) {
  if (providerConfig.kind === 'ollama') {
    return callOllama(messages, tools, providerConfig, options)
  }

  if (providerConfig.kind === 'openai-compatible') {
    return callOpenAICompatible(messages, tools, providerConfig, options)
  }

  throw new Error(`Unsupported provider kind for ${providerName}`)
}

export async function listProviderModels(providerName, providerConfig) {
  if (providerConfig.kind === 'ollama') {
    return listOllamaModels(providerConfig)
  }

  if (providerConfig.kind === 'openai-compatible') {
    return listOpenAICompatibleModels(providerConfig)
  }

  throw new Error(`Unsupported provider kind for ${providerName}`)
}

export function formatToolResultMessage(providerConfig, call, name, result) {
  if (providerConfig.kind === 'ollama') {
    return {
      role: 'tool',
      tool_name: name,
      content: JSON.stringify(result),
    }
  }

  return {
    role: 'tool',
    tool_call_id: call.id,
    name,
    content: JSON.stringify(result),
  }
}