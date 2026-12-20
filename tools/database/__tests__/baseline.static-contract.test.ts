import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const directory = resolve(process.cwd(), 'supabase');
const migrations = readdirSync(resolve(directory, 'migrations'))
  .filter(file => file.endsWith('.sql'))
  .sort();

describe('initial database baseline', () => {
  it('applies generated DDL before its explicit manual supplements', () => {
    expect(migrations.length).toBeGreaterThanOrEqual(2);
    expect(migrations[0]).toMatch(/_initial\.sql$/);
    expect(migrations[1]).toMatch(/_initial_manual\.sql$/);
  });

  it('keeps every manual operational contract identical to its schema source', () => {
    const manual = readFileSync(resolve(directory, 'migrations', migrations[1]), 'utf8');
    for (const file of [
      '31_service_role_grants.sql',
      '35_security.sql',
      '34_scheduled_jobs.sql',
      '99_event_templates.sql',
    ]) {
      const source = readFileSync(resolve(directory, 'schemas', file), 'utf8');
      expect(manual.replace(/\r\n/g, '\n'), file).toContain(source.replace(/\r\n/g, '\n').trim());
    }
  });

  it('covers the canonical legacy publication through the baseline and its additions', () => {
    const readMigration = (file: string) =>
      readFileSync(resolve(directory, 'migrations', file), 'utf8');
    const source = readFileSync(resolve(directory, 'schemas', '98_publications.sql'), 'utf8');
    const baseline = readMigration(migrations[1]);
    const additions = readMigration('20261215000000_event_protocol.sql');
    const legacyGuard = "pubname = 'zero' AND NOT puballtables";
    const additionStatement = 'ALTER PUBLICATION zero ADD TABLE public.%I';
    const publicationTables = (sql: string) => {
      const list = sql.match(/FOREACH \w+ IN ARRAY ARRAY\[([\s\S]*?)\] LOOP/)?.[1];
      expect(list).toBeDefined();
      return [...list!.matchAll(/'([a-z_]+)'/g)].map(([, table]) => table);
    };

    for (const sql of [source, baseline, additions]) {
      expect(sql).toContain(legacyGuard);
      expect(sql).toContain(additionStatement);
      expect(sql).toContain('FROM pg_publication_tables');
    }

    expect(publicationTables(source).sort()).toEqual(
      [...publicationTables(baseline), ...publicationTables(additions)].sort()
    );
  });

  it('marks every generator correction and loads all canonical schema files once', () => {
    const generated = readFileSync(resolve(directory, 'migrations', migrations[0]), 'utf8');
    expect(generated.match(/MANUAL_EDIT_BEGIN/g)?.length ?? 0).toBe(
      generated.match(/MANUAL_EDIT_END/g)?.length ?? 0
    );
    const config = readFileSync(resolve(directory, 'config.toml'), 'utf8');
    const configured = [...config.matchAll(/"\.\/schemas\/([^"\n]+)"/g)].map(match => match[1]);
    const files = readdirSync(resolve(directory, 'schemas')).filter(file => file.endsWith('.sql'));
    expect([...configured].sort()).toEqual([...files].sort());
    expect(configured.indexOf('35_security.sql')).toBeGreaterThan(
      configured.indexOf('91_triggers.sql')
    );
  });
});
