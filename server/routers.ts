import { z } from "zod";
import { acceptFamilyInvitation, createFamilyGroup, createFamilyInvitation, getFamilyOverview, getLocationHistory, getTrackingOverview, ingestLocation, startTrackingSession, stopTrackingSession } from "./db";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  tracking: router({
    overview: protectedProcedure.query(({ ctx }) => getTrackingOverview(ctx.user.id, ctx.user.name ?? "FamilyTrack member")),
    start: protectedProcedure.input(z.object({ deviceName: z.string().trim().min(1).max(120), identifier: z.string().trim().min(8).max(160) })).mutation(({ ctx, input }) => startTrackingSession(ctx.user.id, ctx.user.name ?? "FamilyTrack member", input.deviceName, input.identifier)),
    ingest: protectedProcedure.input(z.object({ sessionId: z.string().uuid(), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), accuracy: z.number().min(0).max(10000).nullable() })).mutation(({ ctx, input }) => ingestLocation(ctx.user.id, input.sessionId, input.latitude, input.longitude, input.accuracy)),
    stop: protectedProcedure.input(z.object({ sessionId: z.string().uuid() })).mutation(({ ctx, input }) => stopTrackingSession(ctx.user.id, input.sessionId)),
    history: protectedProcedure.input(z.object({ from: z.coerce.date(), to: z.coerce.date() })).query(({ ctx, input }) => getLocationHistory(ctx.user.id, input.from, input.to)),
  }),
  family: router({
    overview: protectedProcedure.query(({ ctx }) => getFamilyOverview(ctx.user.id)),
    create: protectedProcedure.input(z.object({ name: z.string().trim().min(2).max(120) })).mutation(({ ctx, input }) => createFamilyGroup(ctx.user.id, input.name)),
    createInvite: protectedProcedure.input(z.object({ groupId: z.string().uuid() })).mutation(({ ctx, input }) => createFamilyInvitation(ctx.user.id, input.groupId)),
    acceptInvite: protectedProcedure.input(z.object({ code: z.string().trim().min(6).max(24) })).mutation(({ ctx, input }) => acceptFamilyInvitation(ctx.user.id, input.code.toUpperCase())),
  }),
});

export type AppRouter = typeof appRouter;
