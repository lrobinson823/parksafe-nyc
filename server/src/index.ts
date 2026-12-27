import "dotenv/config";
import { existsSync } from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { LayerKind } from "./generated/prisma/enums";
import { isInsideNyc } from "./lib/boundary";
import { getCurbAt, getCurbs, getSpots, getSweeps } from "./lib/curbs-near";
import { findDestinations } from "./lib/destinations";
import { getFinds } from "./lib/finds-citywide";
import { boxSchema } from "./lib/geo";
import { getLayer } from "./lib/layers";
import { prisma } from "./lib/prisma";
import { toNextDate, toNycWeekTime, type Stay } from "./lib/rule-status";
import { getNearestHydrantFeet, getSignsNear } from "./lib/signs-near";

const PORT = Number(process.env.PORT || 4000);
const IS_ONLINE = process.env.NODE_ENV === "production";
// The web app, once built with: npm run build
const WEB_APP = path.join(__dirname, "../../client/dist");
// Where the web app runs. Browsers block other sites from reading our API.
const APP_ORIGIN = process.env.APP_ORIGIN || "http://localhost:8081";

const TOO_MANY = { error: "Too many results. Zoom in." };

const nearbySchema = z.object({
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
  radiusFeet: z.coerce.number().min(10).max(1_000).default(150),
});

const searchSchema = z.object({
  text: z.string().trim().min(2).max(100),
  latitude: z.coerce.number().default(40.7549), // Midtown
  longitude: z.coerce.number().default(-73.984),
});

const spotsSchema = z.object({
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
  radiusFeet: z.coerce.number().min(200).max(3_500),
});

const cleaningSchema = z.object({ afterCleaning: z.stringbool().default(false) });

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

// Places by name or kind, and addresses: ?text=&latitude=&longitude=
// The point is what the map shows: closer places come first
app.get("/api/search", async (req, res) => {
  const { text, ...near } = searchSchema.parse(req.query);
  res.json(await findDestinations(text, near));
});

// Where to park near a destination: ?latitude=&longitude=&radiusFeet=
// Add &afterCleaning=true for curbs where street cleaning ends at that time
app.get("/api/spots", async (req, res) => {
  const { radiusFeet, ...destination } = spotsSchema.parse(req.query);
  const { afterCleaning } = cleaningSchema.parse(req.query);
  res.json(await getSpots(destination, radiusFeet, staySchema.parse(req.query), afterCleaning));
});

// When street cleaning ends nearby, to be first on an empty block:
// ?latitude=&longitude=&radiusFeet=&durationMinutes=
app.get("/api/sweeps", async (req, res) => {
  const { radiusFeet, ...destination } = spotsSchema.parse(req.query);
  const { minutes } = staySchema.parse(req.query);
  res.json(await getSweeps(destination, radiusFeet, minutes));
});

// Curbs to park at for a week (WEEK) or to switch sides on (SWAP), in the whole city
app.get("/api/finds/:kind", async (req, res) => {
  const finds = await getFinds(z.enum(["WEEK", "SWAP"]).parse(req.params.kind));
  res.type("json").setHeader("Content-Encoding", "gzip");
  res.send(finds);
});

// One map layer: /api/layers/BUS_STOP?west=&south=&east=&north=
app.get("/api/layers/:kind", async (req, res) => {
  const kind = z.enum(LayerKind).parse(req.params.kind);
  const date = toNextDate(staySchema.parse(req.query).start, new Date());
  const layer = await getLayer(kind, boxSchema.parse(req.query), date);
  if (layer) res.json(layer);
  else res.status(413).json(TOO_MANY);
});

// For Railway to check that the server and the database work
app.get("/api/health", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ ok: true });
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

if (existsSync(WEB_APP)) {
  // Built files have a fingerprint in their name, so browsers can keep them.
  // index.html must always be fresh, or people get an old version.
  app.use(
    express.static(WEB_APP, {
      setHeaders: (res, file) => {
        const keep = file.includes(`${path.sep}_expo${path.sep}`) || file.includes(`${path.sep}assets${path.sep}`);
        res.setHeader("Cache-Control", keep ? "public, max-age=31536000, immutable" : "no-cache");
      },
    }),
  );
}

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

// During development only this computer can reach it. Online, everyone can.
app.listen(PORT, IS_ONLINE ? "0.0.0.0" : "127.0.0.1", (error) => {
  if (error) throw error;
  console.log(`API running at http://localhost:${PORT}`);
});
