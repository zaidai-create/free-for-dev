import { NextResponse, type NextRequest } from "next/server";
import { refreshSession } from "@/lib/supabase/session";

/**
 * Runs before every page: keeps the session fresh and sends signed-out visitors to the
 * sign-in page. This only decides where people land. What they can read is decided by the
 * database.
 */
export default async function proxy(request: NextRequest) {
  const response = NextResponse.next({ request });
  const claims = await refreshSession(request, response);
  const { pathname } = request.nextUrl;
  const onLogin = pathname === "/login";

  if (!claims && !onLogin) return redirect(request, response, "/login");
  if (claims && onLogin) return redirect(request, response, "/today");
  // Signed-in pages hold client financial data and must never be cached by a shared cache.
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function redirect(request: NextRequest, from: NextResponse, path: string) {
  const url = request.nextUrl.clone();
  url.pathname = path;
  url.search = "";
  const to = NextResponse.redirect(url);
  for (const cookie of from.cookies.getAll()) to.cookies.set(cookie);
  return to;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico|webp)$).*)"],
};
