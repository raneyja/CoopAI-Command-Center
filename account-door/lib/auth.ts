import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import {
  cookieSecure,
  fixedOrigin,
  googleReady,
  isInvitedEmail,
  signInReady,
} from "./config";
import { authPool } from "./db";
import { sendSignInMail } from "./mail";
import { takeRateLimit } from "./rate-limit";
import { authSecret } from "./runtime-keys";

type AuthInstance = Awaited<ReturnType<typeof createAuth>>;

const cache = globalThis as unknown as { doorAuth?: Promise<AuthInstance> };

export async function getAuth() {
  if (!signInReady()) return null;
  cache.doorAuth ??= createAuth().catch((error: unknown) => {
    cache.doorAuth = undefined;
    throw error;
  });
  return cache.doorAuth;
}

async function createAuth() {
  const origin = fixedOrigin();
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
            if (!isInvitedEmail(user.email) || user.emailVerified !== true) {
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
            if (!user || !isInvitedEmail(user.email) || user.emailVerified !== true) {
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
          if (!isInvitedEmail(email)) return;
          const allowed = await takeRateLimit(`mail:${email.toLowerCase()}`, 3, 15 * 60 * 1000);
          if (!allowed) return;
          const confirmUrl = `${origin}/sign-in/confirm?token=${encodeURIComponent(token)}`;
          await sendSignInMail(email, confirmUrl);
        },
      }),
      nextCookies(),
    ],
  });
}
