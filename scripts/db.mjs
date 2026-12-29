/**
 * Database chores, run from a developer's machine against DATABASE_URL (read
 * from the environment or .env.local):
 *
 *   npm run db:setup                      create the tables and load the starting data
 *   npm run db:reset-password -- <email>  give an account a new temporary password
 */

import { createServer, loadEnv } from 'vite'

const [command, argument] = process.argv.slice(2)
for (const [name, value] of Object.entries(loadEnv('development', process.cwd(), ''))) process.env[name] ??= value

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Add it to .env.local (see .env.example).')
  process.exit(1)
}

const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { getDb } = await server.ssrLoadModule('/api/_lib/db.ts')
  const db = getDb()
  if (command === 'setup') {
    const { migrateSchema } = await server.ssrLoadModule('/api/_lib/schema.ts')
    const { seedDatabase } = await server.ssrLoadModule('/db/seed/write.ts')
    const applied = await migrateSchema(db)
    console.log(applied.length ? `Migrations applied: ${applied.join(', ')}.` : 'No new migrations.')
    const seeded = await seedDatabase(db)
    console.log(seeded ? 'Starting data loaded.' : 'Existing data was left as it is.')
    const { ensureAdmin, ADMIN_EMAIL } = await server.ssrLoadModule('/api/_lib/auth.ts')
    const admin = await ensureAdmin(db)
    if (admin === 'created') console.log(`Admin account ${ADMIN_EMAIL} created. Change its password after signing in.`)
    if (admin === 'taken') console.log(`${ADMIN_EMAIL} is already an ordinary account: no admin was created.`)
  } else if (command === 'reset-password' && argument) {
    const { resetPassword } = await server.ssrLoadModule('/api/_lib/auth.ts')
    const password = await resetPassword(db, argument)
    const { mustChangeFor } = await server.ssrLoadModule('/api/_lib/auth.ts')
    const next = mustChangeFor(argument) ? ' They must choose a new one at next sign-in.' : ''
    if (password) console.log(`Temporary password for ${argument}: ${password}\nAll their sessions were signed out.${next}`)
    else console.error('No account has that email address.')
  } else {
    console.error('Usage: node scripts/db.mjs setup | reset-password <email>')
    process.exitCode = 1
  }
} finally {
  await server.close()
}
