/**
 * Middleware — protects dashboard routes so unauthenticated users are sent to
 * /login. Session refresh is handled client-side; this is a secondary guard.
 */
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          response.cookies.set({ name, value: '', ...options });
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Auth routes — redirect to dashboard if already signed in
  if (request.nextUrl.pathname === '/login') {
    if (user) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
    return response;
  }

  // Protected routes — redirect to login if not signed in
  if (request.nextUrl.pathname.startsWith('/dashboard') || request.nextUrl.pathname.startsWith('/content') || request.nextUrl.pathname.startsWith('/approvals') || request.nextUrl.pathname.startsWith('/campaigns') || request.nextUrl.pathname.startsWith('/settings') || request.nextUrl.pathname.startsWith('/analytics') || request.nextUrl.pathname.startsWith('/products') || request.nextUrl.pathname.startsWith('/sync') || request.nextUrl.pathname.startsWith('/ai') || request.nextUrl.pathname.startsWith('/publishing') || request.nextUrl.pathname.startsWith('/social') || request.nextUrl.pathname.startsWith('/inbox') || request.nextUrl.pathname.startsWith('/jobs')) {
    if (!user) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('next', request.nextUrl.pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.png$).*)'],
};
