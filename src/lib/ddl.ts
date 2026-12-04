/**
 * A table's structure as SQL (Copy structure): CREATE TABLE with its columns, constraints,
 * indexes and comments, or CREATE VIEW. Written from what the Structure view shows, in the
 * dialect of the database, so it can be run elsewhere to make the same table.
 */
import type { DbKind, RelationKind, TableStructure } from "./api.ts";
import { qualified, quoteIdent } from "./dialect.ts";

/** A string literal; MySQL also reads backslashes as escapes. */
function literal(kind: DbKind, s: string) {
  const t = kind === "mysql" ? s.replace(/\\/g, "\\\\") : s;
  return `'${t.replace(/'/g, "''")}'`;
}

const stmt = (sql: string) => `${sql.trim().replace(/;\s*$/, "")};`;

export function structureSql(kind: DbKind, schema: string, table: string, relKind: RelationKind, s: TableStructure): string {
  const name = qualified(kind, schema, table);

  if (relKind === "view" || relKind === "materializedView") {
    // SQLite keeps the whole CREATE VIEW statement; the others the SELECT
    if (s.definition && /^\s*create\b/i.test(s.definition)) return stmt(s.definition);
    const what = relKind === "materializedView" ? "MATERIALIZED VIEW" : "VIEW";
    return stmt(`CREATE ${what} ${name} AS\n${s.definition ?? "-- definition not available"}`);
  }

  // SQLite keeps the CREATE TABLE as written; indexes made by CREATE INDEX follow it
  if (kind === "sqlite" && s.definition && /^\s*create\b/i.test(s.definition)) {
    const indexes = s.indexes.filter((i) => /^\s*create\b/i.test(i.definition)).map((i) => stmt(i.definition));
    return [stmt(s.definition), ...indexes].join("\n");
  }

  const q = (n: string) => quoteIdent(kind, n);
  const lines = s.columns.map((c) => {
    let line = `  ${q(c.name)} ${c.dataType}`;
    const autoIncrement = c.generated === "AUTO_INCREMENT";
    if (c.generated && !autoIncrement) line += ` ${c.generated}`;
    if (!c.nullable) line += " NOT NULL";
    if (c.default !== null && !c.generated) line += ` DEFAULT ${c.default}`;
    if (autoIncrement) line += " AUTO_INCREMENT";
    if (kind === "mysql" && c.comment) line += ` COMMENT ${literal(kind, c.comment)}`;
    return line;
  });
  for (const c of s.constraints) {
    // MySQL's primary key is always named PRIMARY; SQLite's "names" are its column lists
    const named = kind === "postgres" || (kind === "mysql" && c.kind !== "primary key");
    lines.push(`  ${named ? `CONSTRAINT ${q(c.name)} ` : ""}${c.definition}`);
  }

  let create = `CREATE TABLE ${name} (\n${lines.join(",\n")}\n)`;
  if (kind === "mysql" && s.comment) create += ` COMMENT=${literal(kind, s.comment)}`;
  const out = [stmt(create)];

  // indexes behind a constraint (primary key, unique, foreign key) come with it
  const constraintNames = new Set(s.constraints.map((c) => c.name));
  for (const i of s.indexes) {
    if (i.primary || constraintNames.has(i.name) || !/^\s*create\b/i.test(i.definition)) continue;
    out.push(stmt(i.definition));
  }

  if (kind === "postgres") {
    if (s.comment) out.push(stmt(`COMMENT ON TABLE ${name} IS ${literal(kind, s.comment)}`));
    for (const c of s.columns) {
      if (c.comment) out.push(stmt(`COMMENT ON COLUMN ${name}.${q(c.name)} IS ${literal(kind, c.comment)}`));
    }
  }
  return out.join("\n");
}
