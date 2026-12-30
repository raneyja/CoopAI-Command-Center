import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { appPublicOrigin } from "./origin";
import { authPool } from "./db";
import { sendSignInMail } from "./signin-mail";
import { takeRateLimit } from "./rate-limit";
import { authSecret } from "./runtime-keys";
import { cookieSecure, coopaiSignInOn, googleReady } from "./signin-config";
import { emailMaySignIn } from "./signin-access";

type AuthInstance = Awaited<ReturnType<typeof createAuth>>;

const cache = globalThis as unknown as { coopaiAuth?: Promise<AuthInstance> };

export async function getAuth() {
  if (!coopaiSignInOn()) return null;
  cache.coopaiAuth ??= createAuth().catch((error: unknown) => {
    cache.coopaiAuth = undefined;
    throw error;
  });
  return cache.coopaiAuth;
}

async function createAuth() {
  const origin = appPublicOrigin();
  const secret = await authSecret();
  const database = await authPool();
  const secure = cookieSecure();

  return betterAuth({
    baseURL: origin,
    secret,
    database: database as never,
    trustedOrigins: [origin],
    emailAndPassword: { enabled: false },
    socialProviders: googleReady()
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
            prompt: "select_account",
            requireEmailVerification: true,
            redirectURI: `${origin}/api/auth/callback/google`,
          },
        }
      : {},
    session: {
      cookieCache: { enabled: false },
    },
    advanced: {
      useSecureCookies: secure,
      trustedProxyHeaders: false,
      defaultCookieAttributes: {
        httpOnly: true,
        secure,
        sameSite: "lax",
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (user.emailVerified !== true || !(await emailMaySignIn(user.email))) {
              throw new APIError("FORBIDDEN", { message: "Unable to sign in." });
            }
            return { data: user };
          },
        },
      },
      session: {
        create: {
          before: async (session, ctx) => {
            const user = ctx ? await ctx.context.internalAdapter.findUserById(session.userId) : null;
            if (!user || user.emailVerified !== true || !(await emailMaySignIn(user.email))) {
              throw new APIError("FORBIDDEN", { message: "Unable to sign in." });
            }
            return { data: session };
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: 60 * 10,
        storeToken: "hashed",
        disableSignUp: false,
        sendMagicLink: async ({ email, token }) => {
          if (!(await emailMaySignIn(email))) return;
          const allowed = await takeRateLimit(`mail:${email.toLowerCase()}`, 3, 15 * 60 * 1000);
          if (!allowed) return;
          const confirmUrl = `${origin}/sign-in/confirm#token=${encodeURIComponent(token)}`;
          await sendSignInMail(email, confirmUrl);
        },
      }),
      nextCookies(),
    ],
  });
}

export async function deleteSessionsForEmail(email: string) {
  const { sql } = await import("./db");
  await sql(`delete from "session" where "userId" in (select id from "user" where lower(email) = lower($1))`, [email]);
}

export async function deleteSessionsForAccount(accountId: string) {
  const { sql } = await import("./db");
  await sql(`delete from "session" where "userId" = $1`, [accountId]);
  await sql(
    `delete from "session" where "userId" in (
      select u.id from "user" u
      join coopai_accounts a on lower(a.email) = lower(u.email)
      where a.id = $1
    )`,
    [accountId],
  );
}
