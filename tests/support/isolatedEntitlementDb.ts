import { Pool, type PoolClient } from "pg";

export const ISOLATED_ENTITLEMENT_TEMP_TABLES = [
  "creators",
  "subscribers",
  "creator_profiles",
  "relationships",
  "account_links",
  "creator_content_items",
  "creator_protected_media",
  "relationship_subscriptions",
  "conversation_messages",
] as const;

export type IsolatedEntitlementTable = typeof ISOLATED_ENTITLEMENT_TEMP_TABLES[number];
export type IsolatedEntitlementQueryable = Pick<Pool, "query">;
export type IsolatedEntitlementCleanupProof = {
  rolledBack: true;
  allRowsRemoved: true;
  tempTablesDropped: true;
  observerIsolated: true;
};

const allowedTables = new Set<string>(ISOLATED_ENTITLEMENT_TEMP_TABLES);
const forbiddenWords = new Set([
  "ALTER", "ANALYZE", "BEGIN", "CALL", "CHECKPOINT", "COMMIT", "COPY", "CREATE",
  "DEALLOCATE", "DISCARD", "DO", "DROP", "EXECUTE", "EXPLAIN", "GRANT", "IMPORT",
  "LISTEN", "LOAD", "LOCK", "MERGE", "NOTIFY", "PREPARE", "REASSIGN", "REFRESH",
  "REINDEX", "RESET", "REVOKE", "ROLLBACK", "SAVEPOINT", "SECURITY",
  "TRUNCATE", "UNLISTEN", "VACUUM",
  // The guarded production queries do not need these relation-bearing forms.
  // Reject them rather than let shorthand or DELETE USING lists evade FROM checks.
  "TABLE", "UNION", "INTERSECT", "EXCEPT", "USING",
]);
const forbiddenFunctions = new Set([
  "DBLINK", "LO_CREATE", "LO_EXPORT", "LO_IMPORT", "LO_UNLINK", "LO_WRITE",
  "NEXTVAL", "PG_ADVISORY_LOCK", "PG_CANCEL_BACKEND", "PG_CREATE_RESTORE_POINT",
  "PG_EXECUTE_SERVER_PROGRAM", "PG_LOGFILE_ROTATE", "PG_LS_DIR", "PG_NOTIFY",
  "PG_READ_BINARY_FILE", "PG_READ_FILE", "PG_RELOAD_CONF", "PG_ROTATE_LOGFILE",
  "PG_SLEEP", "PG_STAT_FILE", "PG_SWITCH_WAL", "PG_TERMINATE_BACKEND",
  "PG_WRITE_FILE", "SETVAL", "SET_CONFIG",
]);

type SqlToken = { kind: "word" | "string" | "number" | "parameter" | "symbol"; value: string };

function tokenizeSql(sql: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  for (let index = 0; index < sql.length;) {
    const char = sql[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === "-" && sql[index + 1] === "-" || char === "/" && sql[index + 1] === "*" ||
        char === "*" && sql[index + 1] === "/" || char === "#") {
      throw new Error("SQL comments are not allowed in isolated entitlement queries");
    }
    if (char === "'") {
      index += 1;
      let closed = false;
      while (index < sql.length) {
        if (sql[index] === "'") {
          if (sql[index + 1] === "'") {
            index += 2;
          } else {
            index += 1;
            closed = true;
            break;
          }
        } else {
          if (sql[index] === "\\") {
            throw new Error("Backslash escapes are not allowed in isolated entitlement queries");
          }
          index += 1;
        }
      }
      if (!closed) throw new Error("Unterminated SQL string in isolated entitlement query");
      tokens.push({ kind: "string", value: "<literal>" });
      continue;
    }
    if (char === '"') {
      const end = sql.indexOf('"', index + 1);
      const alias = sql.slice(index + 1, end);
      // Production projection queries use case-sensitive result aliases. They
      // are allowed ONLY after AS, never as quoted relation/function names.
      if (end < 0 || tokens.at(-1)?.value !== "AS" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(alias)) {
        throw new Error("Only simple quoted result aliases after AS are allowed");
      }
      tokens.push({ kind: "word", value: alias.toUpperCase() });
      index = end + 1;
      continue;
    }
    if (char === "$" && /\d/.test(sql[index + 1] ?? "")) {
      const start = index++;
      while (/\d/.test(sql[index] ?? "")) index += 1;
      tokens.push({ kind: "parameter", value: sql.slice(start, index) });
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      const start = index++;
      while (/[A-Za-z0-9_$]/.test(sql[index] ?? "")) index += 1;
      tokens.push({ kind: "word", value: sql.slice(start, index).toUpperCase() });
      continue;
    }
    if (/\d/.test(char)) {
      const start = index++;
      while (/[0-9.]/.test(sql[index] ?? "")) index += 1;
      const number = sql.slice(start, index);
      if (!/^\d+(?:\.\d+)?$/.test(number)) {
        throw new Error("Invalid numeric literal in isolated entitlement query");
      }
      tokens.push({ kind: "number", value: number });
      continue;
    }
    if ("(),;.=<>+-*/:%[]".includes(char)) {
      const pair = sql.slice(index, index + 2);
      if (["::", "<=", ">=", "<>", "!=", "||", "->", "#>"].includes(pair)) {
        tokens.push({ kind: "symbol", value: pair });
        index += 2;
      } else {
        tokens.push({ kind: "symbol", value: char });
        index += 1;
      }
      continue;
    }
    throw new Error("Unsupported SQL syntax in isolated entitlement query");
  }
  return tokens;
}

function relationAfter(tokens: SqlToken[], index: number, keyword: string): string {
  const token = tokens[index + 1];
  if (!token || token.kind !== "word") {
    throw new Error(`Expected an unqualified temp-table name after ${keyword}`);
  }
  if (tokens[index + 2]?.value === ".") {
    throw new Error("Schema-qualified relations are not allowed in isolated entitlement queries");
  }
  const name = token.value.toLowerCase();
  if (!allowedTables.has(name)) {
    throw new Error(`Relation is outside the isolated entitlement allowlist: ${name}`);
  }
  return name;
}

function commaRelationsAfterFrom(tokens: SqlToken[], fromIndex: number): string[] {
  const relations: string[] = [];
  let depth = 0;
  for (let index = fromIndex + 2; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.value === "(") depth += 1;
    else if (token.value === ")") depth -= 1;
    if (depth !== 0) continue;
    if (token.kind === "word" &&
        ["WHERE", "GROUP", "ORDER", "HAVING", "LIMIT", "OFFSET", "FETCH", "UNION",
          "EXCEPT", "INTERSECT", "RETURNING", "SET", "VALUES", "WINDOW"].includes(token.value)) {
      break;
    }
    if (token.value === ",") {
      const relationToken = tokens[index + 1];
      if (!relationToken || relationToken.kind !== "word") {
        throw new Error("Unsupported comma-separated relation in isolated entitlement query");
      }
      if (tokens[index + 2]?.value === ".") {
        throw new Error("Schema-qualified relations are not allowed in isolated entitlement queries");
      }
      const name = relationToken.value.toLowerCase();
      if (!allowedTables.has(name)) {
        throw new Error(`Relation is outside the isolated entitlement allowlist: ${name}`);
      }
      relations.push(name);
    }
  }
  return relations;
}

/**
 * Validates and returns the allowlisted relation names in a single supported DML query.
 * This parser intentionally accepts only a small SQL subset and fails closed.
 */
export function assertIsolatedEntitlementQuery(sql: string): IsolatedEntitlementTable[] {
  if (typeof sql !== "string" || sql.trim().length === 0) {
    throw new Error("An isolated entitlement query must be a non-empty SQL string");
  }
  const tokens = tokenizeSql(sql);
  if (tokens.length === 0) throw new Error("An isolated entitlement query must not be empty");
  let semicolonSeen = false;
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.value === ";") {
      if (semicolonSeen || index !== tokens.length - 1) {
        throw new Error("Multiple SQL statements are not allowed in isolated entitlement queries");
      }
      semicolonSeen = true;
      continue;
    }
    if (token.kind === "word" && forbiddenWords.has(token.value)) {
      throw new Error(`SQL keyword ${token.value} is not allowed in isolated entitlement queries`);
    }
    if (token.kind === "word" && forbiddenFunctions.has(token.value)) {
      throw new Error(`Function or setting ${token.value} is not allowed in isolated entitlement queries`);
    }
    if (token.kind === "word" && tokens[index + 1]?.value === "(") {
      if (tokens[index - 1]?.value === ".") {
        throw new Error("Schema-qualified functions are not allowed in isolated entitlement queries");
      }
      const isInsertColumns = tokens[index - 1]?.value === "INTO" &&
        allowedTables.has(token.value.toLowerCase());
      if (!isInsertColumns && !["NOW", "ANY", "COUNT", "COALESCE", "IN", "VALUES"].includes(token.value)) {
        throw new Error(`Unsupported function or construct ${token.value} in isolated entitlement query`);
      }
    }
    if (token.value === "::" && tokens[index + 2]?.value === ".") {
      throw new Error("Schema-qualified casts are not allowed in isolated entitlement queries");
    }
    if (token.kind === "word" && token.value === "WITH") {
      throw new Error("CTEs are not supported in isolated entitlement queries");
    }
    if (token.kind === "word" && token.value === "SEARCH_PATH") {
      throw new Error("search_path changes are not allowed in isolated entitlement queries");
    }
    if (token.kind === "word" && token.value === "INTO" &&
        tokens[0]?.value === "SELECT") {
      throw new Error("SELECT INTO is not allowed in isolated entitlement queries");
    }
  }
  if (tokens.some((token) => token.value === ";") && tokens[tokens.length - 1]?.value !== ";") {
    throw new Error("Multiple SQL statements are not allowed in isolated entitlement queries");
  }
  const first = tokens[0].value;
  if (!["SELECT", "INSERT", "UPDATE", "DELETE"].includes(first)) {
    throw new Error("Only SELECT, INSERT, UPDATE, and DELETE are allowed in isolated entitlement queries");
  }

  const relations: IsolatedEntitlementTable[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind !== "word") continue;
    if (token.value === "FROM" || token.value === "JOIN" || token.value === "INTO" ||
        token.value === "USING" && tokens[0]?.value === "DELETE" ||
        token.value === "UPDATE" && index === 0) {
      relations.push(relationAfter(tokens, index, token.value) as IsolatedEntitlementTable);
      if (token.value === "FROM") relations.push(...commaRelationsAfterFrom(tokens, index) as IsolatedEntitlementTable[]);
    }
  }
  if (relations.length === 0) {
    throw new Error("An isolated entitlement query must reference an allowlisted temp table");
  }
  return relations;
}

const createTempTableSql: Record<IsolatedEntitlementTable, string> = {
  creators: `CREATE TEMP TABLE creators (
    id text PRIMARY KEY,
    display_name text NOT NULL,
    slug text UNIQUE
  ) ON COMMIT PRESERVE ROWS`,
  subscribers: `CREATE TEMP TABLE subscribers (
    id text PRIMARY KEY,
    display_name text NOT NULL
  ) ON COMMIT PRESERVE ROWS`,
  creator_profiles: `CREATE TEMP TABLE creator_profiles (
    creator_id text PRIMARY KEY REFERENCES creators(id),
    bio text,
    publication_status text NOT NULL CHECK (publication_status IN ('DRAFT','PUBLISHED')),
    updated_at timestamptz NOT NULL DEFAULT now()
  ) ON COMMIT PRESERVE ROWS`,
  relationships: `CREATE TEMP TABLE relationships (
    id text PRIMARY KEY,
    creator_id text NOT NULL REFERENCES creators(id),
    subscriber_id text NOT NULL REFERENCES subscribers(id),
    stage text NOT NULL CHECK (stage IN ('New','Familiar','Close','Intimate')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (creator_id, subscriber_id)
  ) ON COMMIT PRESERVE ROWS`,
  account_links: `CREATE TEMP TABLE account_links (
    auth_user_id text PRIMARY KEY,
    creator_id text UNIQUE REFERENCES creators(id),
    subscriber_id text UNIQUE REFERENCES subscribers(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((creator_id IS NOT NULL) <> (subscriber_id IS NOT NULL))
  ) ON COMMIT PRESERVE ROWS`,
  creator_content_items: `CREATE TEMP TABLE creator_content_items (
    id uuid PRIMARY KEY,
    creator_id text NOT NULL REFERENCES creators(id),
    media_type text NOT NULL CHECK (media_type IN ('PHOTO','VIDEO')),
    media_reference text NOT NULL,
    visibility text NOT NULL CHECK (visibility IN ('PUBLIC','SUBSCRIBER','APP_ELIGIBLE','SPECIFIC_RELATIONSHIP','CREATOR_ONLY')),
    publication_state text NOT NULL CHECK (publication_state IN ('DRAFT','PUBLISHED')),
    deletion_requested_at timestamptz,
    specific_relationship_id text REFERENCES relationships(id),
    twin_permission text NOT NULL DEFAULT 'HUMAN_ONLY' CHECK (twin_permission IN ('HUMAN_ONLY','TWIN_ALLOWED')),
    routing_status text NOT NULL CHECK (routing_status IN ('INACTIVE','READY_FOR_ROUTING')),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, creator_id),
    CHECK ((visibility='SPECIFIC_RELATIONSHIP' AND specific_relationship_id IS NOT NULL)
      OR (visibility<>'SPECIFIC_RELATIONSHIP' AND specific_relationship_id IS NULL))
  ) ON COMMIT PRESERVE ROWS`,
  creator_protected_media: `CREATE TEMP TABLE creator_protected_media (
    id uuid PRIMARY KEY,
    creator_id text NOT NULL REFERENCES creators(id),
    content_item_id uuid NOT NULL UNIQUE,
    storage_object_key text NOT NULL UNIQUE,
    media_type text NOT NULL CHECK (media_type IN ('PHOTO','VIDEO')),
    mime_type text NOT NULL CHECK (mime_type IN ('image/png','image/jpeg','image/webp','video/mp4','video/webm')),
    size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
    original_filename text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (content_item_id, creator_id)
      REFERENCES creator_content_items(id, creator_id)
  ) ON COMMIT PRESERVE ROWS`,
  relationship_subscriptions: `CREATE TEMP TABLE relationship_subscriptions (
    id uuid PRIMARY KEY,
    creator_id text NOT NULL REFERENCES creators(id),
    subscriber_id text NOT NULL REFERENCES subscribers(id),
    relationship_id text NOT NULL REFERENCES relationships(id),
    status text NOT NULL CHECK (status IN ('ACTIVE','ENDED')),
    monthly_price_cents integer NOT NULL CHECK (monthly_price_cents BETWEEN 100 AND 100000),
    currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    started_at timestamptz NOT NULL DEFAULT now(),
    ended_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (creator_id, subscriber_id),
    CHECK ((status = 'ACTIVE' AND ended_at IS NULL) OR status = 'ENDED')
  ) ON COMMIT PRESERVE ROWS`,
  conversation_messages: `CREATE TEMP TABLE conversation_messages (
    id uuid PRIMARY KEY,
    relationship_id text NOT NULL REFERENCES relationships(id),
    role text NOT NULL CHECK (role IN ('subscriber','creator')),
    source text NOT NULL CHECK (source IN ('human','twin')),
    content text NOT NULL CHECK (length(content)>0),
    created_at timestamptz NOT NULL DEFAULT now(),
    message_order bigint NOT NULL,
    request_id uuid,
    reply_to_message_id uuid UNIQUE REFERENCES conversation_messages(id),
    delivery_payload jsonb CHECK (delivery_payload IS NULL OR jsonb_typeof(delivery_payload)='object'),
    UNIQUE (relationship_id, request_id)
  ) ON COMMIT PRESERVE ROWS`,
};

function isDeploymentEnvironment(): boolean {
  return Boolean(
    process.env.REPLIT_DEPLOYMENT ||
    process.env.VERCEL ||
    process.env.RENDER ||
    process.env.FLY_APP_NAME ||
    process.env.RAILWAY_ENVIRONMENT ||
    process.env.AWS_EXECUTION_ENV,
  );
}

async function getTempTableOids(client: PoolClient): Promise<Map<string, string>> {
  const result = await client.query<{ relname: string; oid: string; relnamespace: string }>(
    `SELECT c.relname, c.oid::text AS oid, c.relnamespace::text AS relnamespace
     FROM pg_catalog.pg_class AS c
     WHERE c.relnamespace = pg_catalog.pg_my_temp_schema()
       AND c.relname = ANY($1::text[])`,
    [Array.from(ISOLATED_ENTITLEMENT_TEMP_TABLES)],
  );
  const namespace = await client.query<{ temp_schema_oid: string }>(
    "SELECT pg_catalog.pg_my_temp_schema()::text AS temp_schema_oid",
  );
  const tempSchemaOid = namespace.rows[0]?.temp_schema_oid;
  if (!tempSchemaOid) throw new Error("PostgreSQL did not assign a session-local temp schema");
  const found = new Map<string, string>();
  for (const row of result.rows) {
    if (row.relnamespace !== tempSchemaOid) {
      throw new Error(`Temporary table ${row.relname} was not created in this session's temp schema`);
    }
    found.set(row.relname, row.oid);
  }
  return found;
}

async function verifyEmptyTables(client: PoolClient, tables: Iterable<string>): Promise<void> {
  for (const table of tables) {
    const result = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM pg_temp.${table}`,
    );
    if (result.rows[0]?.count !== "0") {
      throw new Error(`Temporary entitlement table ${table} was not empty during cleanup`);
    }
  }
}

export function assertIsolatedEntitlementDevelopmentEnvironment(): void {
  if (process.env.ENTITLEMENT_ISOLATED_DB_TEST !== "1") {
    throw new Error("Isolated entitlement database tests require ENTITLEMENT_ISOLATED_DB_TEST=1");
  }
  if (process.env.NODE_ENV === "production" || isDeploymentEnvironment()) {
    throw new Error("Isolated entitlement database tests are disabled in production/deployment environments");
  }
  // Official Replit deployment signals: REPLIT_DEPLOYMENT is set for published
  // apps; REPLIT_DEV_DOMAIN exists only in Development. REPLIT_ENVIRONMENT is not
  // a reliable deployment signal in the agent workspace.
  if (!process.env.REPLIT_DEV_DOMAIN) {
    throw new Error("Isolated entitlement database tests require the Replit Development workspace");
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for isolated entitlement database tests");
  }
}

export async function withIsolatedEntitlementDb<T>(
  callback: (db: IsolatedEntitlementQueryable) => Promise<T>,
): Promise<{ result: T; cleanup: IsolatedEntitlementCleanupProof }> {
  assertIsolatedEntitlementDevelopmentEnvironment();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2, allowExitOnIdle: true });
  let client: PoolClient | undefined;
  let observer: PoolClient | undefined;
  let transactionStarted = false;
  let callbackResult!: T;
  let callbackError: unknown;
  let hasCallbackError = false;
  let setupError: unknown;
  let hasSetupError = false;
  let cleanupError: unknown;
  const registeredOids = new Map<string, string>();
  const createdTables: string[] = [];

  try {
    client = await pool.connect();
    await client.query("SET search_path TO pg_temp");
    for (const table of ISOLATED_ENTITLEMENT_TEMP_TABLES) {
      await client.query(createTempTableSql[table]);
      createdTables.push(table);
    }
    const tableOids = await getTempTableOids(client);
    for (const table of ISOLATED_ENTITLEMENT_TEMP_TABLES) {
      const oid = tableOids.get(table);
      if (!oid) throw new Error(`Could not verify session-local temp table ${table}`);
      registeredOids.set(table, oid);
    }
    await verifyEmptyTables(client, ISOLATED_ENTITLEMENT_TEMP_TABLES);

    observer = await pool.connect();
    await observer.query("SET search_path TO pg_temp");
    for (const table of ISOLATED_ENTITLEMENT_TEMP_TABLES) {
      const resolution = await observer.query<{ relation: string | null }>(
        "SELECT pg_catalog.to_regclass($1)::text AS relation",
        [`pg_temp.${table}`],
      );
      if (resolution.rows[0]?.relation !== null) {
        throw new Error(`Observer session unexpectedly resolved isolated temp table ${table}`);
      }
    }
    observer.release(true);
    observer = undefined;

    await client.query("BEGIN");
    transactionStarted = true;

    const guardedQueryable = {
      query: (text: string, values?: unknown[]) => {
        assertIsolatedEntitlementQuery(text);
        return client!.query(text, values as never);
      },
    } as IsolatedEntitlementQueryable;
    callbackResult = await callback(guardedQueryable);
  } catch (error) {
    if (client && !transactionStarted) {
      setupError = error;
      hasSetupError = true;
    } else {
      callbackError = error;
      hasCallbackError = true;
    }
  } finally {
    const failures: unknown[] = [];
    if (observer) {
      try {
        observer.release(true);
      } catch (error) {
        failures.push(new Error("Could not discard observer database connection", { cause: error }));
      }
    }
    if (client) {
      if (transactionStarted) {
        try {
          await client.query("ROLLBACK");
          transactionStarted = false;
        } catch (error) {
          failures.push(new Error("Failed to roll back the isolated entitlement transaction", { cause: error }));
        }
      }
      try {
        await verifyEmptyTables(client, createdTables);
      } catch (error) {
        failures.push(error);
      }
      for (const table of [...createdTables].reverse()) {
        try {
          await client.query(`DROP TABLE IF EXISTS pg_temp.${table}`);
        } catch (error) {
          failures.push(new Error(`Failed to drop isolated temp table ${table}`, { cause: error }));
        }
      }
      if (registeredOids.size > 0) {
        try {
          const expectedOids = Array.from(registeredOids.values());
          const remaining = await client.query<{ oid: string }>(
            `SELECT c.oid::text AS oid
             FROM pg_catalog.pg_class AS c
             WHERE c.oid = ANY($1::pg_catalog.oid[])`,
            [expectedOids],
          );
          if (remaining.rowCount !== 0) {
            failures.push(new Error("One or more registered isolated temp table OIDs still exist after DROP"));
          }
        } catch (error) {
          failures.push(new Error("Could not verify that isolated temp table OIDs were dropped", { cause: error }));
        }
      }
      try {
        client.release(true);
      } catch (error) {
        failures.push(new Error("Could not discard isolated entitlement database connection", { cause: error }));
      }
    }
    try {
      await pool.end();
    } catch (error) {
      failures.push(new Error("Could not close the independent isolated entitlement database pool", { cause: error }));
    }
    if (failures.length > 0) cleanupError = new AggregateError(failures, "Isolated entitlement database cleanup failed");
  }

  if (hasSetupError && hasCallbackError) {
    throw new AggregateError([setupError, callbackError], "Isolated entitlement database setup and scenario failed");
  }
  if (hasSetupError) {
    if (cleanupError !== undefined) {
      throw new AggregateError([setupError, cleanupError], "Isolated entitlement database setup and cleanup failed");
    }
    throw setupError;
  }
  if (hasCallbackError && cleanupError !== undefined) {
    throw new AggregateError([callbackError, cleanupError], "Isolated entitlement scenario and cleanup failed");
  }
  if (hasCallbackError) throw callbackError;
  if (cleanupError !== undefined) throw cleanupError;
  return {
    result: callbackResult,
    cleanup: {
      rolledBack: true,
      allRowsRemoved: true,
      tempTablesDropped: true,
      observerIsolated: true,
    },
  };
}