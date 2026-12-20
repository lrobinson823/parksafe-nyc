import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { LayerKind } from "./generated/prisma/enums";
import { isInsideNyc } from "./lib/boundary";
import { boxSchema } from "./lib/geo";
import { getLayer } from "./lib/layers";
import { prisma } from "./lib/prisma";
import { getNearestHydrantFeet, getPoles, getSignsNear } from "./lib/signs-near";

const PORT = Number(process.env.PORT || 4000);
// Where the web app runs. Browsers block other sites from reading our API.
const APP_ORIGIN = process.env.APP_ORIGIN || "http://localhost:8081";

const TOO_MANY = { error: "Too many results. Zoom in." };

const nearbySchema = z.object({
  latitude: z.coerce.number(),
  longitude: z.coerce.number(),
  radiusFeet: z.coerce.number().min(10).max(1_000).default(150),
});

const app = express();

app.use((_req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", APP_ORIGIN);
  next();
});

// Sign poles for the map: ?west=&south=&east=&north=
app.get("/api/poles", async (req, res) => {
  const poles = await getPoles(boxSchema.parse(req.query), new Date());
  if (poles) res.json(poles);
  else res.status(413).json(TOO_MANY);
});

// The posted rules around a point: ?latitude=&longitude=&radiusFeet=
app.get("/api/nearby", async (req, res) => {
  const { radiusFeet, ...point } = nearbySchema.parse(req.query);
  if (!isInsideNyc(point)) {
    res.json({ insideNyc: false, sides: [], hydrantFeet: null, updatedAt: null });
    return;
  }
  const [sides, hydrantFeet, lastImport] = await Promise.all([
    getSignsNear(point, radiusFeet, new Date()),
    getNearestHydrantFeet(point, radiusFeet),
    prisma.importRun.findFirst({ orderBy: { id: "desc" } }),
  ]);
  res.json({ insideNyc: true, sides, hydrantFeet, updatedAt: lastImport?.finishedAt ?? null });
});

// One map layer: /api/layers/BUS_STOP?west=&south=&east=&north=
app.get("/api/layers/:kind", async (req, res) => {
  const kind = z.enum(LayerKind).parse(req.params.kind);
  const layer = await getLayer(kind, boxSchema.parse(req.query), new Date());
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
