// Mocked in-memory smoke test for new memory tools.
// Validates tool handler logic without hitting the real Postgres sandbox.
// For real DB verification, run this directly against the backend with DB enabled.

import { setDB } from '../lib/utility.js'
import { executeTool } from '../app/services/ai/tools.js'

function makeMemoryStore() {
  const rows = new Map()
  const now = () => new Date()

  function buildInstance(row) {
    return {
      ...row,
      async update(patch, opts = {}) {
        Object.assign(row, patch)
        if (!opts.silent) {
          row.updated_at = now()
        }
        // keep instance in sync
        Object.assign(this, row)
        return this
      },
      async destroy() {
        rows.delete(row.memory_key)
      },
    }
  }

  return {
    async findByPk(memoryKey) {
      const row = rows.get(memoryKey)
      return row ? buildInstance(row) : null
    },
    async findAll({ order, limit } = {}) {
      let list = Array.from(rows.values())
      if (order?.[0]?.[0] === 'updated_at') {
        list.sort((a, b) => {
          const cmp = new Date(b.updated_at) - new Date(a.updated_at)
          return order[0][1] === 'DESC' ? cmp : -cmp
        })
      }
      if (typeof limit === 'number') {
        list = list.slice(0, limit)
      }
      return list.map((r) => buildInstance(r))
    },
    async create(values) {
      const row = {
        memory_key: values.memory_key,
        value_json: values.value_json,
        value_text: values.value_text,
        created_at: now(),
        updated_at: now(),
        last_accessed_at: null,
      }
      rows.set(values.memory_key, row)
      return buildInstance(row)
    },
    async count() {
      return rows.size
    },
  }
}

function makeFactStore() {
  const rows = []
  let nextId = 1
  const now = () => new Date()

  function buildInstance(row) {
    return {
      ...row,
      async update(patch) {
        Object.assign(row, patch)
        row.updated_at = now()
        Object.assign(this, row)
        return this
      },
      async destroy() {
        const idx = rows.findIndex((r) => r.id === row.id)
        if (idx >= 0) rows.splice(idx, 1)
      },
    }
  }

  return {
    async findByPk(id) {
      const row = rows.find((r) => r.id === id)
      return row ? buildInstance(row) : null
    },
    async findOne({ where } = {}) {
      const row = rows.find((r) => {
        if (where?.subject !== undefined && r.subject !== where.subject) return false
        if (where?.attribute !== undefined && r.attribute !== where.attribute) return false
        return true
      })
      return row ? buildInstance(row) : null
    },
    async findAll({ where = {}, order, limit } = {}) {
      let list = rows.filter((r) => {
        if (where.subject !== undefined && r.subject !== where.subject) return false
        if (where.attribute !== undefined && r.attribute !== where.attribute) return false
        return true
      })
      if (order?.[0]?.[0] === 'updated_at') {
        list.sort((a, b) => {
          const cmp = new Date(b.updated_at) - new Date(a.updated_at)
          return order[0][1] === 'DESC' ? cmp : -cmp
        })
      }
      if (typeof limit === 'number') list = list.slice(0, limit)
      return list.map((r) => buildInstance(r))
    },
    async create(values) {
      const row = {
        id: nextId++,
        subject: values.subject,
        attribute: values.attribute,
        value_json: values.value_json,
        value_text: values.value_text,
        source: values.source ?? null,
        confidence: values.confidence ?? null,
        created_at: now(),
        updated_at: now(),
      }
      rows.push(row)
      return buildInstance(row)
    },
    async count() {
      return rows.length
    },
  }
}

function assert(cond, label) {
  if (!cond) {
    console.error('FAIL', label)
    process.exit(1)
  }
  console.log('ok  ', label)
}

async function main() {
  const AiMemories = makeMemoryStore()
  const AiMemoryFacts = makeFactStore()
  setDB({ AiMemories, AiMemoryFacts, choices: {} })

  // key-value memory -----------------------------------------------------------
  const setA = await executeTool('set_memory', { key: 'favorite_color', value: 'blue' })
  assert(setA.updated === false && setA.key === 'favorite_color' && setA.namespace === null, 'set_memory creates new entry')

  const setAUpdate = await executeTool('set_memory', { key: 'favorite_color', value: 'green' })
  assert(setAUpdate.updated === true && setAUpdate.value === 'green', 'set_memory updates existing entry')

  const setNs = await executeTool('set_memory', { namespace: 'user', key: 'preferred_language', value: 'Thai' })
  assert(setNs.namespace === 'user' && setNs.storedKey === 'user::preferred_language', 'set_memory with namespace')

  const get1 = await executeTool('get_memory', { key: 'favorite_color' })
  assert(get1.found && get1.value === 'green', 'get_memory exact match')

  const getNs = await executeTool('get_memory', { namespace: 'user', key: 'preferred_language' })
  assert(getNs.found && getNs.value === 'Thai', 'get_memory namespace match')

  const getMiss = await executeTool('get_memory', { key: 'not_a_key' })
  assert(getMiss.found === false && getMiss.value === null, 'get_memory miss returns found=false')

  const list = await executeTool('list_memories', {})
  assert(list.resultCount === 2, 'list_memories returns both entries')

  const listNs = await executeTool('list_memories', { namespace: 'user' })
  assert(listNs.resultCount === 1 && listNs.results[0].namespace === 'user', 'list_memories filters by namespace')

  const listPrefix = await executeTool('list_memories', { prefix: 'favorite' })
  assert(listPrefix.resultCount === 1 && listPrefix.results[0].key === 'favorite_color', 'list_memories filters by prefix')

  const search = await executeTool('search_memory', { query: 'language' })
  assert(search.resultCount >= 1 && search.results[0].key === 'preferred_language', 'search_memory finds by key fuzzy')

  const searchVal = await executeTool('search_memory', { query: 'Thai' })
  assert(searchVal.resultCount >= 1 && searchVal.results[0].key === 'preferred_language', 'search_memory finds by value text')

  const del = await executeTool('delete_memory', { key: 'favorite_color' })
  assert(del.deleted === true, 'delete_memory removes entry')

  const delMiss = await executeTool('delete_memory', { key: 'favorite_color' })
  assert(delMiss.deleted === false, 'delete_memory reports false on missing')

  // structured facts -----------------------------------------------------------
  const factA = await executeTool('upsert_memory_fact', { subject: 'user', attribute: 'preferred_language', value: 'Thai', confidence: 0.9 })
  assert(factA.updated === false && factA.subject === 'user' && factA.attribute === 'preferred_language', 'upsert_memory_fact creates')

  const factAUpdate = await executeTool('upsert_memory_fact', { subject: 'user', attribute: 'preferred_language', value: 'English', source: 'explicit' })
  assert(factAUpdate.updated === true && factAUpdate.value === 'English' && factAUpdate.source === 'explicit', 'upsert_memory_fact updates same subject+attribute')

  await executeTool('upsert_memory_fact', { subject: 'user', attribute: 'timezone', value: 'Asia/Bangkok' })
  await executeTool('upsert_memory_fact', { subject: 'project', attribute: 'name', value: 'OteLLMServices' })

  const bySubject = await executeTool('get_memory_facts', { subject: 'user' })
  assert(bySubject.resultCount === 2, 'get_memory_facts filters by subject')

  const byAttribute = await executeTool('get_memory_facts', { attribute: 'preferred_language' })
  assert(byAttribute.resultCount === 1 && byAttribute.results[0].subject === 'user', 'get_memory_facts filters by attribute')

  const byQuery = await executeTool('get_memory_facts', { query: 'timezone' })
  assert(byQuery.resultCount >= 1 && byQuery.results[0].attribute === 'timezone', 'get_memory_facts fuzzy query')

  let threw = false
  try {
    await executeTool('get_memory_facts', {})
  } catch (e) {
    threw = /subject, attribute, or query/i.test(e.message)
  }
  assert(threw, 'get_memory_facts requires at least one filter')

  const delFact = await executeTool('delete_memory_fact', { subject: 'user', attribute: 'timezone' })
  assert(delFact.deleted === true, 'delete_memory_fact by subject+attribute')

  const delMissFact = await executeTool('delete_memory_fact', { id: 999 })
  assert(delMissFact.deleted === false, 'delete_memory_fact missing id returns false')

  // tool metadata sanity check ------------------------------------------------
  const overview = await executeTool('get_service_overview', {})
  assert(typeof overview.memoryFactCount === 'number', 'service overview exposes memoryFactCount')

  console.log('\nALL_SMOKE_TESTS_PASSED')
}

main().catch((e) => {
  console.error('FAIL unhandled', e)
  process.exit(1)
})
