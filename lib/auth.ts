import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { appPublicOrigin } from "./origin";
import { authPool } from "./db";
import { sendPasswordResetMail, sendSignInMail } from "./signin-mail";
import { authSecret } from "./runtime-keys";
import { cookieSecure, coopaiSignInOn, googleReady } from "./signin-config";
import { emailMaySignIn } from "./signin-access";
import { safeReturnPath } from "./return-path";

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
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 30,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        if (!(await emailMaySignIn(user.email))) return;
        const resetUrl = `${origin}/sign-in/reset#token=${encodeURIComponent(token)}`;
        await sendPasswordResetMail(user.email, resetUrl);
      },
    },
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
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
      },
    },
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
        sendMagicLink: async ({ email, token, url }) => {
          if (!(await emailMaySignIn(email))) return;
          const next = callbackFromMagicUrl(url);
          const confirmUrl = `${origin}/sign-in/confirm?next=${encodeURIComponent(next)}#token=${encodeURIComponent(token)}`;
          await sendSignInMail(email, confirmUrl);
        },
      }),
      nextCookies(),
    ],
  });
}

function callbackFromMagicUrl(url: string) {
  try {
    const parsed = new URL(url);
    return safeReturnPath(parsed.searchParams.get("callbackURL") || "/");
  } catch {
    return "/";
  }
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

export async function userHasPassword(email: string) {
  const { sql } = await import("./db");
  const rows = await sql<{ password: string | null }>(
    `select a.password from "account" a
     join "user" u on u.id = a."userId"
     where lower(u.email) = lower($1) and a."providerId" = 'credential'
     limit 1`,
    [email],
  );
  return Boolean(rows[0]?.password);
}
