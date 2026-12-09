import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();

describe('Security, compliance, and SEO hardening invariants', () => {
  it('wraps test_data_reset.sql deletes in an enforceable DO $$ safety check', () => {
    const sql = readFileSync(resolve(root, 'supabase/cleanup/test_data_reset.sql'), 'utf8');
    expect(sql).toContain('DO $$');
    expect(sql).toContain("current_setting('firefleet.confirm_test_reset'");
    expect(sql).toContain('RAISE EXCEPTION');
    expect(sql).toContain('pcancrkntdvnlvgbuitl');
  });

  it('removes inline onclick handlers from service worker offline HTML', () => {
    const sw = readFileSync(resolve(root, 'public/sw.js'), 'utf8');
    expect(sw).not.toMatch(/\bonclick\s*=/i);
  });

  it('includes DPDP 18+ consent and named Grievance Officer details', () => {
    const privacy = readFileSync(resolve(root, 'src/app/privacy/page.tsx'), 'utf8');
    const legal = readFileSync(resolve(root, 'src/app/legal/page.tsx'), 'utf8');
    expect(privacy).toContain('18');
    expect(privacy).not.toContain('under the age of 13');
    expect(legal).toContain('Pratham Malkan');
    expect(legal).toContain('Bengaluru');
  });

  it('provides authenticated account deletion route and public SEO/AEO discovery files', () => {
    expect(existsSync(resolve(root, 'src/app/api/account/delete/route.ts'))).toBe(true);
    expect(existsSync(resolve(root, 'src/app/robots.ts'))).toBe(true);
    expect(existsSync(resolve(root, 'src/app/sitemap.ts'))).toBe(true);
    expect(existsSync(resolve(root, 'public/llms.txt'))).toBe(true);
    expect(existsSync(resolve(root, 'src/app/welcome/page.tsx'))).toBe(true);

    const route = readFileSync(resolve(root, 'src/app/api/account/delete/route.ts'), 'utf8');
    expect(route).toContain('supabase.auth.getUser()');
    expect(route).toContain('auth.admin.deleteUser');
    expect(route).toContain('SUPABASE_SERVICE_ROLE_KEY');
  });

  it('removes unused Next.js starter SVGs and stale branch verify script', () => {
    for (const file of [
      'public/file.svg',
      'public/globe.svg',
      'public/next.svg',
      'public/vercel.svg',
      'public/window.svg',
      'scripts/verify-pushed.mjs',
    ]) {
      expect(existsSync(resolve(root, file))).toBe(false);
    }
  });
});
