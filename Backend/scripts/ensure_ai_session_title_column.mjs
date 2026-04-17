import { Client } from 'pg'
import { loadConfig } from '../lib/utility.js'

const config = loadConfig()
const db = config.database?.connection || {}

const client = new Client({
  host: db.host,
  port: db.port,
  database: db.database,
  user: db.username,
  password: db.password,
})

async function main() {
  await client.connect()
  await client.query('ALTER TABLE sandbox.ai_sessions ADD COLUMN IF NOT EXISTS title VARCHAR(255)')
  const result = await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema = 'sandbox' AND table_name = 'ai_sessions' AND column_name = 'title'")
  console.log(result.rows.length ? 'TITLE_COLUMN_PRESENT' : 'TITLE_COLUMN_MISSING')
}

main()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await client.end()
  })