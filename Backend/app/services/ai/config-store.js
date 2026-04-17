import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const CONFIG_FILE = path.resolve(__dirname, '../../../config.json')

function getDefaultAiConfig() {
  return {
    activeProvider: 'ollama',
    maxToolCalls: 5,
    sessionPolicy: {
      maxRecentMessages: 20,
      maxToolTraceEntries: 100,
      maxToolCalls: 5,
    },
    sessionStore: {
      directory: 'sessions/ai',
      autoSave: true,
      autoLoadLast: true,
      persistSummary: true,
    },
    braveSearch: {
      apiKey: '',
      apiKeyEnv: 'BRAVE_API_KEY',
    },
    providers: {
      ollama: {
        kind: 'ollama',
        host: 'http://127.0.0.1:11434',
        model: 'qwen3.5:latest',
      },
      openrouter: {
        kind: 'openai-compatible',
        apiUrl: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: '',
        model: 'openai/gpt-4o-mini',
        headers: {
          'HTTP-Referer': 'https://localhost/ai-llmservices',
          'X-Title': 'AI_LLMServices',
        },
      },
      siliconflow: {
        kind: 'openai-compatible',
        apiUrl: 'https://api.siliconflow.com/v1/chat/completions',
        apiKey: '',
        model: 'deepseek-ai/DeepSeek-V3.2',
      },
    },
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function applyEnvOverrides(aiConfig) {
  const braveEnvName = aiConfig.braveSearch?.apiKeyEnv || 'BRAVE_API_KEY'
  const braveEnvValue = process.env[braveEnvName]

  if (braveEnvValue) {
    aiConfig.braveSearch.apiKey = braveEnvValue
  }

  for (const [providerName, provider] of Object.entries(aiConfig.providers || {})) {
    const envName = provider.apiKeyEnv || `AI_PROVIDER_${providerName.toUpperCase()}_API_KEY`
    const envValue = process.env[envName]

    if (envValue) {
      provider.apiKey = envValue
    }
  }

  return aiConfig
}

function mergeAiConfig(config) {
  const base = getDefaultAiConfig()
  const merged = {
    ...base,
    ...(config.aiService || {}),
    sessionPolicy: {
      ...base.sessionPolicy,
      ...(config.aiService?.sessionPolicy || {}),
    },
    sessionStore: {
      ...base.sessionStore,
      ...(config.aiService?.sessionStore || {}),
    },
    braveSearch: {
      ...base.braveSearch,
      ...(config.aiService?.braveSearch || {}),
    },
    providers: {
      ...base.providers,
      ...(config.aiService?.providers || {}),
    },
  }

  return applyEnvOverrides(merged)
}

export function readRootConfig() {
  return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))
}

export function writeRootConfig(config) {
  fs.writeFileSync(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
}

export function readConfig() {
  return mergeAiConfig(readRootConfig())
}

export function listProviderNames(config = readConfig()) {
  return Object.keys(config.providers || {})
}

export function getProviderConfig(providerName, config = readConfig()) {
  const provider = config.providers?.[providerName]

  if (!provider) {
    throw new Error(`Unknown provider: ${providerName}`)
  }

  return provider
}

export function getActiveProviderName(config = readConfig()) {
  const providerName = config.activeProvider

  if (!providerName) {
    throw new Error('Missing aiService.activeProvider in Backend/config.json')
  }

  getProviderConfig(providerName, config)
  return providerName
}

export function setActiveProvider(providerName) {
  const rootConfig = readRootConfig()
  const aiConfig = mergeAiConfig(rootConfig)
  getProviderConfig(providerName, aiConfig)
  rootConfig.aiService = {
    ...(rootConfig.aiService || {}),
    activeProvider: providerName,
  }
  writeRootConfig(rootConfig)
  return readConfig()
}

export function setProviderModel(providerName, model) {
  const rootConfig = readRootConfig()
  const aiConfig = mergeAiConfig(rootConfig)
  getProviderConfig(providerName, aiConfig)
  rootConfig.aiService = {
    ...(rootConfig.aiService || {}),
    providers: {
      ...(rootConfig.aiService?.providers || {}),
      [providerName]: {
        ...(rootConfig.aiService?.providers?.[providerName] || {}),
        model,
      },
    },
  }
  writeRootConfig(rootConfig)
  return readConfig()
}

export function setProviderReasoning(providerName, reasoning) {
  const rootConfig = readRootConfig()
  const aiConfig = mergeAiConfig(rootConfig)
  getProviderConfig(providerName, aiConfig)

  rootConfig.aiService = {
    ...(rootConfig.aiService || {}),
    providers: {
      ...(rootConfig.aiService?.providers || {}),
      [providerName]: {
        ...(rootConfig.aiService?.providers?.[providerName] || {}),
        reasoning: reasoning
          ? {
              enabled: Boolean(reasoning.enabled),
              ...(reasoning.effort ? { effort: reasoning.effort } : {}),
            }
          : { enabled: false },
      },
    },
  }

  writeRootConfig(rootConfig)
  return readConfig()
}

export function getSessionStoreConfig(config = readConfig()) {
  return {
    directory: config.sessionStore?.directory || 'sessions/ai',
    autoSave: config.sessionStore?.autoSave !== false,
    autoLoadLast: config.sessionStore?.autoLoadLast !== false,
    persistSummary: config.sessionStore?.persistSummary !== false,
  }
}