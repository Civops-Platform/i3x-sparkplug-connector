// Read two Sparkplug B metrics as i3X values and print them every two seconds.
//
//   BROKER=mqtt://localhost:1883 npx tsx examples/subscribe.ts

import { SparkplugDriver, LastValueTable } from "../src/index";

const table = new LastValueTable();
const driver = new SparkplugDriver({ id: "uns", endpoint: process.env.BROKER ?? "mqtt://localhost:1883" });

await driver.start([
  { attributeId: "line1/oven/temp", binding: { source: "uns", address: "Plant1/Edge1#Temp" } },
  { attributeId: "line1/filler/speed", binding: { source: "uns", address: "Plant1/Edge1/Filler#Speed" } },
], table);

setInterval(() => {
  console.log(JSON.stringify([table.read("line1/oven/temp"), table.read("line1/filler/speed")]));
}, 2000);
process.on("SIGINT", async () => { await driver.stop(); process.exit(0); });
