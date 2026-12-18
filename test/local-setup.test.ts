import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

describe('local setup contract', () => {
  it('ships a copyable environment template with cloud sync off by default', () => {
    const template = readFileSync('.env.example', 'utf8');

    expect(parseEnv(template)).toEqual({
      NEXT_PUBLIC_SUPABASE_URL: '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    });
  });
});
