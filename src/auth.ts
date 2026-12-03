import NextAuth, { type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { authenticate, type AdminRole } from "@/lib/admin/accounts";
import { db } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/rate-limit";

/**
 * Sign-in attempts per IP address per 15 minutes. The browser tests raise it: they all
 * sign in from one address. (Per account it stays at 8.)
 */
const LOGIN_IP_LIMIT = Number(process.env.LOGIN_IP_LIMIT) > 0 ? Number(process.env.LOGIN_IP_LIMIT) : 20;

declare module "next-auth" {
  interface Session {
    user: { id: string; role: AdminRole } & DefaultSession["user"];
  }
  interface User {
    role?: AdminRole;
  }
}

const credentials = z.object({
  email: z.email().max(200),
  password: z.string().min(1).max(200),
  code: z.string().regex(/^\d{6}$/),
});

/**
 * Staff sign-in (Auth.js, admin only in v1): email + password + a 6-digit code from
 * an authenticator app, checked together. Sessions are signed JWT cookies for 8 hours.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET,
  trustHost: true, // behind Caddy + Cloudflare; the host header is set by our proxy
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/admin/login" },
  logger: {
    // A failed sign-in is expected (and audited in AuditLog); don't log it as a server error.
    error(error) {
      if (error.name !== "CredentialsSignin") console.error(error);
    },
  },
  providers: [
    Credentials({
      credentials: { email: {}, password: {}, code: {} },
      async authorize(raw, request) {
        const parsed = credentials.safeParse(raw);
        if (!parsed.success) return null;
        // Slow down guessing: per IP and per account.
        const ip = clientIp(request.headers);
        if (
          !rateLimit(`login-ip:${ip}`, LOGIN_IP_LIMIT, 15 * 60_000) ||
          !rateLimit(`login-email:${parsed.data.email.toLowerCase()}`, 8, 15 * 60_000)
        ) {
          return null;
        }
        const admin = await authenticate(db, parsed.data);
        return admin ? { id: admin.id, email: admin.email, name: admin.name, role: admin.role } : null;
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.role = user.role;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.sub ?? "";
      session.user.role = (token.role as AdminRole) ?? "PRODUCTION";
      return session;
    },
  },
});
