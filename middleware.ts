import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./lib/auth";

export async function middleware(request: NextRequest) {
  const payload = await verifySessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value, process.env.CLG_AUTH_SECRET);
  const pathname = request.nextUrl.pathname;

  if (pathname === "/login") {
    if (payload && payload.role !== "Church Member") {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return NextResponse.next();
  }

  if (pathname === "/forgot-password" || pathname === "/set-password") return NextResponse.next();

  if (pathname.startsWith("/api/auth/")) {
    if (["/api/auth/login", "/api/auth/logout", "/api/auth/request-password", "/api/auth/set-password"].includes(pathname)) return NextResponse.next();
    if (!payload || payload.role === "Church Member") return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
    return NextResponse.next();
  }

  if (!payload || payload.role === "Church Member") {
    if (pathname.startsWith("/api/")) return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (pathname.startsWith("/api/google-sheets/")) {
    const role = payload.role;
    if (pathname === "/api/google-sheets/test" && role !== "Superadmin") {
      return NextResponse.json({ ok: false, error: "Only Superadmin can manage the Google Sheets connection." }, { status: 403 });
    }
    if (pathname === "/api/google-sheets/attendance" && !["Superadmin", "Ushering Head", "Ushering Assistant Head", "Usherette"].includes(role)) {
      return NextResponse.json({ ok: false, error: "Your account cannot record attendance." }, { status: 403 });
    }
    if (pathname === "/api/google-sheets/attendees" && request.method === "POST") {
      if (role === "Ushering Head") {
        const body = await request.clone().json().catch(() => ({})) as { role?: string };
        if (body.role !== "Usherette") return NextResponse.json({ ok: false, error: "Ushering Head can create Usherette accounts only." }, { status: 403 });
      } else if (role !== "Superadmin") {
        return NextResponse.json({ ok: false, error: "Your account cannot create user accounts." }, { status: 403 });
      }
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-clg-account-email", payload.email);
    requestHeaders.set("x-clg-account-role", role);
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  if (pathname === "/api/events" || pathname.startsWith("/api/events/")) {
    if (request.method !== "GET" && !["Superadmin", "Ushering Head"].includes(payload.role)) {
      return NextResponse.json({ ok: false, error: "Only Superadmin or Ushering Head can manage events." }, { status: 403 });
    }
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-clg-account-email", payload.email);
    requestHeaders.set("x-clg-account-role", payload.role);
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/forgot-password", "/set-password", "/api/auth/:path*", "/api/google-sheets/:path*", "/api/events/:path*", "/api/attendance-years"]
};
