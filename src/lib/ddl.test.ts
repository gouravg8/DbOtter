import assert from "node:assert/strict";
import { test } from "node:test";
import type { ColumnInfo, TableStructure } from "./api.ts";
import { structureSql } from "./ddl.ts";

const col = (name: string, extra: Partial<ColumnInfo> = {}): ColumnInfo => ({
  name,
  dataType: "text",
  nullable: true,
  default: null,
  generated: null,
  primaryKey: false,
  comment: null,
  ...extra,
});
const structure = (extra: Partial<TableStructure> = {}): TableStructure => ({
  columns: [],
  indexes: [],
  constraints: [],
  estimatedRows: -1,
  totalSize: null,
  definition: null,
  comment: null,
  ...extra,
});

test("Postgres table: columns, constraints, other indexes, comments", () => {
  const s = structure({
    columns: [
      col("id", { dataType: "integer", nullable: false, generated: "GENERATED ALWAYS AS IDENTITY", primaryKey: true }),
      col("email", { dataType: "character varying(200)", nullable: false, comment: "it's the login" }),
      col("created_at", { dataType: "timestamp with time zone", default: "now()" }),
    ],
    constraints: [
      { name: "users_pkey", kind: "primary key", definition: "PRIMARY KEY (id)" },
      { name: "users_email_key", kind: "unique", definition: "UNIQUE (email)" },
    ],
    indexes: [
      { name: "users_pkey", definition: "CREATE UNIQUE INDEX users_pkey ON public.users USING btree (id)", unique: true, primary: true, size: "" },
      { name: "users_email_key", definition: "CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email)", unique: true, primary: false, size: "" },
      { name: "users_created", definition: "CREATE INDEX users_created ON public.users USING btree (created_at)", unique: false, primary: false, size: "" },
    ],
    comment: "People",
  });
  assert.equal(
    structureSql("postgres", "public", "users", "table", s),
    `CREATE TABLE "public"."users" (
  "id" integer GENERATED ALWAYS AS IDENTITY NOT NULL,
  "email" character varying(200) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "users_pkey" PRIMARY KEY (id),
  CONSTRAINT "users_email_key" UNIQUE (email)
);
CREATE INDEX users_created ON public.users USING btree (created_at);
COMMENT ON TABLE "public"."users" IS 'People';
COMMENT ON COLUMN "public"."users"."email" IS 'it''s the login';`,
  );
});

test("MySQL table: unnamed primary key, AUTO_INCREMENT, inline comments", () => {
  const s = structure({
    columns: [
      col("id", { dataType: "int unsigned", nullable: false, generated: "AUTO_INCREMENT", primaryKey: true }),
      col("note", { dataType: "varchar(20)", default: "'a\\b'", comment: "C:\\temp" }),
    ],
    constraints: [{ name: "PRIMARY", kind: "primary key", definition: "PRIMARY KEY (`id`)" }],
    indexes: [
      { name: "PRIMARY", definition: "CREATE UNIQUE INDEX `PRIMARY` ON `shop`.`t` (`id`) USING BTREE", unique: true, primary: true, size: "" },
      { name: "by_note", definition: "CREATE INDEX `by_note` ON `shop`.`t` (`note`) USING BTREE", unique: false, primary: false, size: "" },
    ],
    comment: "Notes",
  });
  assert.equal(
    structureSql("mysql", "shop", "t", "table", s),
    "CREATE TABLE `shop`.`t` (\n  `id` int unsigned NOT NULL AUTO_INCREMENT,\n  `note` varchar(20) DEFAULT 'a\\b' COMMENT 'C:\\\\temp',\n" +
      "  PRIMARY KEY (`id`)\n) COMMENT='Notes';\nCREATE INDEX `by_note` ON `shop`.`t` (`note`) USING BTREE;",
  );
});

test("SQLite keeps its own CREATE statements", () => {
  const s = structure({
    columns: [col("id", { dataType: "INTEGER", primaryKey: true })],
    definition: "CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT UNIQUE)",
    indexes: [
      { name: "sqlite_autoindex_t_1", definition: "UNIQUE (name)", unique: true, primary: false, size: "" },
      { name: "t_name", definition: "CREATE INDEX t_name ON t (name)", unique: false, primary: false, size: "" },
    ],
  });
  assert.equal(structureSql("sqlite", "main", "t", "table", s), "CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT UNIQUE);\nCREATE INDEX t_name ON t (name);");
});

test("views", () => {
  assert.equal(
    structureSql("postgres", "public", "v", "view", structure({ definition: " SELECT 1 AS one;" })),
    'CREATE VIEW "public"."v" AS\n SELECT 1 AS one;',
  );
  assert.equal(
    structureSql("postgres", "public", "m", "materializedView", structure({ definition: "SELECT 1" })),
    'CREATE MATERIALIZED VIEW "public"."m" AS\nSELECT 1;',
  );
  assert.equal(structureSql("sqlite", "main", "v", "view", structure({ definition: "CREATE VIEW v AS SELECT 1" })), "CREATE VIEW v AS SELECT 1;");
});
