// The connector against a real MQTT broker (Aedes, in-process) and a scripted edge
// node publishing real Sparkplug B payloads. Synthetic data only.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Socket } from "node:net";
import { Aedes } from "aedes";
import mqtt from "mqtt";
import { get } from "sparkplug-payload";
import { SparkplugDriver, LastValueTable, metricQuality, metricValue, num, parseTopic } from "../src/index";

const sp = get("spBv1.0")!;
const freePort = () => new Promise<number>((r) => { const s = createServer().listen(0, () => { const p = (s.address() as any).port; s.close(() => r(p)); }); });

async function until<T>(f: () => T | false | Promise<T | false>, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
}

test("quality property, Long conversion, null and non-scalar values", () => {
  assert.equal(metricQuality({ properties: { Quality: { value: 192 } } }), "Good");
  assert.equal(metricQuality({ properties: { Quality: { value: 500 } } }), "Uncertain");
  assert.equal(metricQuality({ properties: { Quality: { value: 0 } } }), "Bad");
  assert.equal(metricQuality({}), "Good", "no Quality property: the edge node vouches for it");
  assert.equal(metricQuality({ isNull: true }), "Bad");
  assert.equal(num({ low: 1, high: 1, unsigned: true }), 2 ** 32 + 1);
  assert.equal(metricValue({ value: { rows: [] } }), null, "a DataSet is not guessed into a scalar");
  assert.equal(metricValue({ value: 5, is_null: true }), null);
  assert.deepEqual(parseTopic("spBv1.0/Plant1/DDATA/Edge1/Filler"), { group: "Plant1", kind: "DDATA", node: "Edge1", device: "Filler" });
  assert.equal(parseTopic("plain/mqtt/topic"), null);
});

test("birth, alias-only data, seq gap → Uncertain, rebirth, DDEATH and NDEATH → Bad, stale will ignored", async () => {
  const port = await freePort();
  const broker = await Aedes.createBroker();
  const sockets = new Set<Socket>();
  const srv = createServer((s) => { sockets.add(s); s.on("close", () => sockets.delete(s)); broker.handle(s as any); });
  await new Promise<void>((r) => srv.listen(port, r));

  const table = new LastValueTable();
  const driver = new SparkplugDriver({ id: "uns", endpoint: `mqtt://127.0.0.1:${port}` });
  await driver.start([
    { attributeId: "node-temp", binding: { source: "uns", address: "Plant1/Edge1#Temp" } },
    { attributeId: "filler-speed", binding: { source: "uns", address: "Plant1/Edge1/Filler#Speed" } },
  ], table);

  const edge = mqtt.connect(`mqtt://127.0.0.1:${port}`);
  const pub = (kind: string, dev: string | null, payload: object) =>
    edge.publish(`spBv1.0/Plant1/${kind}/Edge1${dev ? "/" + dev : ""}`, sp.encodePayload(payload as any) as Buffer);
  const v = (id: string) => table.read(id);
  try {
    await until(() => driver.status().connected);
    if (!edge.connected) await new Promise<void>((r) => edge.once("connect", () => r()));
    await new Promise((r) => setTimeout(r, 100)); // let the host's subscription land

    const t0 = Date.parse("2026-10-30T09:00:00Z");
    pub("NBIRTH", null, { timestamp: t0, seq: 0, metrics: [{ name: "bdSeq", type: "UInt64", value: 7 }, { name: "Temp", alias: 1, type: "Double", value: 61.5, timestamp: t0 }] });
    pub("DBIRTH", "Filler", { timestamp: t0, seq: 1, metrics: [{ name: "Speed", alias: 2, type: "Double", value: 400, timestamp: t0 }] });
    const b = await until(() => v("filler-speed").value === 400 && v("filler-speed"));
    assert.equal(b.quality, "Good");
    assert.equal(b.timestamp, "2026-10-30T09:00:00.000Z", "the edge node's timestamp, not arrival time");
    assert.equal(v("node-temp").value, 61.5);

    // Alias-only DDATA resolves through the birth's alias table.
    pub("DDATA", "Filler", { timestamp: t0 + 1000, seq: 2, metrics: [{ alias: 2, type: "Double", value: 412, timestamp: t0 + 1000 }] });
    await until(() => v("filler-speed").value === 412);

    // seq gap (3 is skipped): values may have been missed → Uncertain, last value kept.
    pub("DDATA", "Filler", { timestamp: t0 + 3000, seq: 4, metrics: [{ alias: 2, type: "Double", value: 999, timestamp: t0 + 3000 }] });
    const gap = await until(() => v("filler-speed").quality === "Uncertain" && v("filler-speed"));
    assert.equal(gap.value, 412, "the gapped message is not applied");

    // Rebirth restores Good.
    pub("NBIRTH", null, { timestamp: t0 + 4000, seq: 0, metrics: [{ name: "bdSeq", type: "UInt64", value: 8 }, { name: "Temp", alias: 1, type: "Double", value: 62, timestamp: t0 + 4000 }] });
    pub("DBIRTH", "Filler", { timestamp: t0 + 4000, seq: 1, metrics: [{ name: "Speed", alias: 2, type: "Double", value: 405, timestamp: t0 + 4000 }] });
    await until(() => v("filler-speed").value === 405 && v("filler-speed").quality === "Good");

    // DDEATH: the device's metrics go Bad; the node's stay Good.
    pub("DDEATH", "Filler", { timestamp: t0 + 5000, seq: 2 });
    await until(() => v("filler-speed").quality === "Bad");
    assert.equal(v("filler-speed").value, null, "a Bad value is not served");
    assert.equal(v("node-temp").quality, "Good");

    // A stale NDEATH (old bdSeq 7) is ignored; the current one (8) kills the node.
    pub("NDEATH", null, { timestamp: t0 + 6000, metrics: [{ name: "bdSeq", type: "UInt64", value: 7 }] });
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(v("node-temp").quality, "Good");
    pub("NDEATH", null, { timestamp: t0 + 7000, metrics: [{ name: "bdSeq", type: "UInt64", value: 8 }] });
    await until(() => v("node-temp").quality === "Bad");
  } finally {
    edge.end(true);
    await driver.stop();
    srv.close(); for (const s of sockets) s.destroy(); broker.close();
  }
});

test("rebirth requests are off unless declared, and go to NCMD when they are", async () => {
  const port = await freePort();
  const broker = await Aedes.createBroker();
  const sockets = new Set<Socket>();
  const srv = createServer((s) => { sockets.add(s); s.on("close", () => sockets.delete(s)); broker.handle(s as any); });
  await new Promise<void>((r) => srv.listen(port, r));
  const seen: string[] = [];
  broker.on("publish", (p) => { if (p.topic.includes("/NCMD/")) seen.push(p.topic); });

  const run = async (requestRebirth: boolean) => {
    const d = new SparkplugDriver({ id: "uns", endpoint: `mqtt://127.0.0.1:${port}`, options: { requestRebirth } });
    await d.start([{ attributeId: "x", binding: { source: "uns", address: "Plant1/Edge9#X" } }], new LastValueTable());
    await until(() => d.status().connected);
    await new Promise((r) => setTimeout(r, 100));
    const edge = mqtt.connect(`mqtt://127.0.0.1:${port}`);
    await new Promise<void>((r) => edge.once("connect", () => r()));
    // Data with no birth seen: the host cannot resolve it and may ask for a rebirth.
    edge.publish("spBv1.0/Plant1/NDATA/Edge9", sp.encodePayload({ timestamp: Date.now(), seq: 5, metrics: [{ alias: 1, type: "Double", value: 1 }] } as any) as Buffer);
    await new Promise((r) => setTimeout(r, 300));
    edge.end(true);
    await d.stop();
  };
  try {
    await run(false);
    assert.deepEqual(seen, [], "no write to the plant network unless the source declares it");
    await run(true);
    assert.deepEqual(seen, ["spBv1.0/Plant1/NCMD/Edge9"]);
  } finally {
    srv.close(); for (const s of sockets) s.destroy(); broker.close();
  }
});

test("a broker that never answers is reported lost", async () => {
  const port = await freePort();
  const table = new LastValueTable();
  const d = new SparkplugDriver({ id: "uns", endpoint: `mqtt://127.0.0.1:${port}`, options: { reconnectPeriod: 0 } });
  await d.start([{ attributeId: "x", binding: { source: "uns", address: "Plant1/Edge1#X" } }], table);
  await until(() => table.lostReason, 7000);
  assert.match(table.lostReason!, /no connection/);
  assert.equal(table.read("x").quality, "Bad", "no broker: Bad, not an empty Good");
  await d.stop();
});
