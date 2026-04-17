export default async function ensureAppSchema(db, schema) {
    const sequelize = db?.sequelize;

    if (!sequelize || !schema) {
        return;
    }

    const quotedSchema = `"${schema}"`;

    await sequelize.query(`
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1
                FROM pg_type t
                JOIN pg_namespace n ON n.oid = t.typnamespace
                WHERE t.typname = 'enum_users_role'
                  AND n.nspname = ${sequelize.escape(schema)}
            ) THEN
                ALTER TYPE ${quotedSchema}."enum_users_role" ADD VALUE IF NOT EXISTS 'power';
                ALTER TYPE ${quotedSchema}."enum_users_role" ADD VALUE IF NOT EXISTS 'member';
            END IF;
        END
        $$;
    `);

    await sequelize.query(`
        UPDATE ${quotedSchema}."users"
        SET "role" = 'member'
        WHERE "role"::text = 'user';
    `);

    await sequelize.query(`
        ALTER TABLE ${quotedSchema}."users"
        ALTER COLUMN "role" SET DEFAULT 'member';
    `);

    await sequelize.query(`
        ALTER TABLE ${quotedSchema}."ai_sessions"
        ADD COLUMN IF NOT EXISTS "owner_user_id" INTEGER;
    `);

    await sequelize.query(`
        ALTER TABLE ${quotedSchema}."ai_memories"
        ADD COLUMN IF NOT EXISTS "owner_user_id" INTEGER;
    `);

    await sequelize.query(`
        ALTER TABLE ${quotedSchema}."ai_memory_facts"
        ADD COLUMN IF NOT EXISTS "owner_user_id" INTEGER;
    `);

    await sequelize.query(`
        CREATE INDEX IF NOT EXISTS "ai_sessions_owner_user_id_idx"
        ON ${quotedSchema}."ai_sessions" ("owner_user_id");
    `);

    await sequelize.query(`
        CREATE INDEX IF NOT EXISTS "ai_sessions_owner_updated_idx"
        ON ${quotedSchema}."ai_sessions" ("owner_user_id", "updated_at");
    `);

    await sequelize.query(`
        CREATE INDEX IF NOT EXISTS "ai_memories_owner_user_id_idx"
        ON ${quotedSchema}."ai_memories" ("owner_user_id");
    `);

    await sequelize.query(`
        CREATE INDEX IF NOT EXISTS "ai_memories_owner_updated_idx"
        ON ${quotedSchema}."ai_memories" ("owner_user_id", "updated_at");
    `);

    await sequelize.query(`
        CREATE INDEX IF NOT EXISTS "ai_memory_facts_owner_user_id_idx"
        ON ${quotedSchema}."ai_memory_facts" ("owner_user_id");
    `);

    await sequelize.query(`
        CREATE INDEX IF NOT EXISTS "ai_memory_facts_owner_updated_idx"
        ON ${quotedSchema}."ai_memory_facts" ("owner_user_id", "updated_at");
    `);
}