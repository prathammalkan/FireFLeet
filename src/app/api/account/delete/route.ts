import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0',
};

/**
 * POST /api/account/delete
 *
 * Permanently deletes the authenticated user's FireFleet financial records
 * (`transactions`, `budgets`, `categories`) and removes their `auth.users`
 * account via Supabase Admin API when `SUPABASE_SERVICE_ROLE_KEY` is set.
 * Fails closed with 503 if server admin credentials are not configured.
 */
export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    console.warn('[account/delete] Supabase public env vars are not configured');
    return NextResponse.json(
      { error: 'Authentication service is not configured.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  let body: { confirm?: unknown } | null = null;
  try {
    body = (await request.json()) as { confirm?: unknown };
  } catch {
    return NextResponse.json(
      { error: 'Invalid request body. Expected JSON confirmation.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (body?.confirm !== 'DELETE') {
    return NextResponse.json(
      { error: 'Confirmation required. Send { "confirm": "DELETE" }.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Ignore cookie writes in read-only contexts
        }
      },
    },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  if (!serviceRoleKey) {
    console.warn('[account/delete] SUPABASE_SERVICE_ROLE_KEY is not configured; failing safely');
    return NextResponse.json(
      {
        error:
          'Self-serve account deletion is not enabled on this server yet. You can clear your financial data with Reset All Data or email firefleet.app@gmail.com.',
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // Clear user-owned tables in dependency order before deleting auth user
    const { error: txErr } = await admin
      .from('transactions')
      .delete()
      .eq('user_id', user.id);
    if (txErr) throw txErr;

    const { error: budgetErr } = await admin
      .from('budgets')
      .delete()
      .eq('user_id', user.id);
    if (budgetErr) throw budgetErr;

    const { error: catErr } = await admin
      .from('categories')
      .delete()
      .eq('user_id', user.id);
    if (catErr) throw catErr;

    const { error: deleteUserErr } = await admin.auth.admin.deleteUser(user.id);
    if (deleteUserErr) throw deleteUserErr;

    // Best-effort cookie/session cleanup on response
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);

    console.info('[account/delete] Account permanently deleted');
    return NextResponse.json(
      { deleted: true },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[account/delete] Failed to delete account:', err instanceof Error ? err.message : 'unknown');
    return NextResponse.json(
      { error: 'Could not delete your account right now. Please try again later.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
