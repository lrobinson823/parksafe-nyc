import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { LayerKind } from "./generated/prisma/enums";
import { isInsideNyc } from "./lib/boundary";
import { getCurbAt, getCurbs } from "./lib/curbs-near";
import { boxSchema } from "./lib/geo";
import { getLayer } from "./lib/layers";
import { prisma } from "./lib/prisma";
import { toNextDate, toNycWeekTime, type Stay } from "./lib/rule-status";
import { getNearestHydrantFeet, getSignsNear } from "./lib/signs-near";

const PORT = Number(process.env.PORT || 4000);
// Where the web app runs. Browsers block other sites from reading our API.
const APP_ORIGIN = process.env.APP_ORIGIN || "http://localhost:8081";

const TOO_MANY = { error: "Too many results. Zoom in." };

const nearbySchema = z.object({
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
  radiusFeet: z.coerce.number().min(10).max(1_000).default(150),
});

// When someone wants to park. Without a day and time: this moment
const staySchema = z
  .object({
    day: z.coerce.number().int().min(0).max(6), // 0 = Sunday
    minute: z.coerce.number().int().min(0).max(1_439), // After midnight
    durationMinutes: z.coerce.number().int().min(0).max(7 * 1_440).default(0),
  })
  .partial({ day: true, minute: true })
  .refine(({ day, minute }) => (day === undefined) === (minute === undefined), {
    message: "Give both day and minute, or neither",
  })
  .transform(({ day, minute, durationMinutes }): Stay => ({
    start: day !== undefined && minute !== undefined ? { day, minute } : toNycWeekTime(new Date()),
    minutes: durationMinutes,
  }));

const app = express();

app.use((_req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", APP_ORIGIN);
  next();
});

// Stretches of curb for the map: ?west=&south=&east=&north=
// Add &day=&minute=&durationMinutes= to plan ahead, here and below
app.get("/api/curbs", async (req, res) => {
  const curbs = await getCurbs(boxSchema.parse(req.query), staySchema.parse(req.query));
  if (curbs) res.json(curbs);
  else res.status(413).json(TOO_MANY);
});

// What applies at a point, and the posted rules around it: ?latitude=&longitude=&radiusFeet=
app.get("/api/nearby", async (req, res) => {
  const { radiusFeet, ...point } = nearbySchema.parse(req.query);
  if (!isInsideNyc(point)) {
    res.json({ insideNyc: false });
    return;
  }
  const stay = staySchema.parse(req.query);
  const [curb, sides, hydrantFeet, lastImport] = await Promise.all([
    getCurbAt(point, stay),
    getSignsNear(point, radiusFeet, stay),
    getNearestHydrantFeet(point, radiusFeet),
    prisma.importRun.findFirst({ orderBy: { id: "desc" } }),
  ]);
  res.json({
    insideNyc: true,
    start: stay.start,
    curb,
    sides,
    hydrantFeet,
    updatedAt: lastImport?.finishedAt ?? null,
  });
});

// One map layer: /api/layers/BUS_STOP?west=&south=&east=&north=
app.get("/api/layers/:kind", async (req, res) => {
  const kind = z.enum(LayerKind).parse(req.params.kind);
  const date = toNextDate(staySchema.parse(req.query).start, new Date());
  const layer = await getLayer(kind, boxSchema.parse(req.query), date);
  if (layer) res.json(layer);
  else res.status(413).json(TOO_MANY);
});

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: z.prettifyError(error) });
    return;
  }
  console.error(error);
  res.status(500).json({ error: "Something went wrong" });
});

// 127.0.0.1: only this computer can reach it during development
app.listen(PORT, "127.0.0.1", (error) => {
  if (error) throw error;
  console.log(`API running at http://localhost:${PORT}`);
});
