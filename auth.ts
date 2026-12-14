import { randomBytes } from "node:crypto";
import { compare, hash } from "bcryptjs";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/app/lib/prisma";
import { authenticateCredentials } from "@/app/lib/auth/credentials";
import {
  clearLoginFailures,
  isLoginLocked,
  recordLoginFailure,
} from "@/app/lib/auth/rate-limit";

const dummyPasswordHash = hash(randomBytes(32).toString("hex"), 12);

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      credentials: {
        email: { type: "email", label: "Email" },
        password: { type: "password", label: "Password" },
      },
      async authorize(credentials) {
        return authenticateCredentials(credentials, {
          isLocked: isLoginLocked,
          findUserByEmail: (email) =>
            prisma.user.findUnique({
              where: { email },
              select: {
                id: true,
                name: true,
                email: true,
                passwordHash: true,
                active: true,
                role: true,
                sessionVersion: true,
              },
            }),
          getDummyPasswordHash: () => dummyPasswordHash,
          verifyPassword: (password, passwordHash) =>
            compare(password, passwordHash),
          recordFailure: recordLoginFailure,
          clearFailures: clearLoginFailures,
        });
      },
    }),
  ],
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 8,
  },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) {
        token.sub = user.id;
        token.sessionVersion = "sessionVersion" in user ? user.sessionVersion : 0;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
        session.user.sessionVersion = typeof token.sessionVersion === "number"
          ? token.sessionVersion
          : 0;
      }
      return session;
    },
  },
});