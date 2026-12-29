import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

/** Keeps the sign-in fresh. Access itself is checked in src/lib/auth.ts and by the database. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  if (data.user || request.nextUrl.pathname !== "/") return response;
  // Signed-out visitors see the public page at the same address.
  const welcome = NextResponse.rewrite(new URL("/welcome", request.url), { request });
  for (const cookie of response.cookies.getAll()) welcome.cookies.set(cookie);
  return welcome;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
