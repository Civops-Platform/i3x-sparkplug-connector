# Sparkplug B → i3X connector

Reads Sparkplug B (Eclipse Sparkplug 3.0) edge nodes and devices as [CESMII i3X](https://www.cesmii.org/) values: value, quality and source timestamp. It runs as a host application that only listens, and it keeps what Sparkplug says about whether a value is still trustworthy instead of serving the last number it received.

![Sparkplug B to i3X](catalog/hero-1600x900.png)

## What it maps

| Sparkplug | i3X result |
|---|---|
| `NBIRTH` / `DBIRTH` | every bound metric's value, Good; alias table rebuilt |
| `NDATA` / `DDATA` by name or by alias only | new value, at the metric's own timestamp |
| sequence number gap (0–255 per node) | that node's values **Uncertain**, last value kept, gapped message not applied, until the next birth |
| `DDEATH` | the device's values **Bad**; the node's stay Good |
| `NDEATH` with the current `bdSeq` | every value from the node **Bad** |
| `NDEATH` with an old `bdSeq` (a stale will) | ignored |
| `Quality` property 192 / 500 / 0 | Good / Uncertain / Bad |
| `is_null` | value null, Bad |
| DataSet, Template | null (not a scalar; never guessed) |
| broker unreachable | every value Bad |

Rebirth requests (`NCMD` with `Node Control/Rebirth`) are a write to the plant network, so they are **off** unless the source sets `options.requestRebirth: true`. Nothing else is ever published.

## Use

Requires Node 22 or later. The package ships TypeScript source; run it with `tsx` or your own build.

```bash
npm install
```

```ts
import { SparkplugDriver, LastValueTable } from "./src/index";

const table = new LastValueTable();   // or any object implementing DriverSink
const driver = new SparkplugDriver({ id: "uns", endpoint: "mqtt://broker:1883" });

await driver.start([
  { attributeId: "line1/oven/temp",    binding: { source: "uns", address: "Plant1/Edge1#Temp" } },
  { attributeId: "line1/filler/speed", binding: { source: "uns", address: "Plant1/Edge1/Filler#Speed" } },
], table);

table.read("line1/filler/speed");
// { attributeId: "line1/filler/speed", value: 412, quality: "Good", timestamp: "2026-10-30T09:00:01.000Z" }
```

Addresses are `<group>/<edge node>#<metric>` for a node metric and `<group>/<edge node>/<device>#<metric>` for a device metric. Anything in `options` other than `requestRebirth` goes to `mqtt.connect` (credentials, TLS, client id).

An i3X server plugs the driver in by implementing `DriverSink` (`value`, `lost`, `restored`, optional `degrade`) over its own last-value cache; `LastValueTable` is a minimal one. `examples/subscribe.ts` is a runnable version of the snippet above.

## Test

```bash
npm test        # real MQTT broker (Aedes) in-process, scripted edge node, real Sparkplug B payloads
npm run typecheck
```

No hardware and no external broker are needed. All data in the tests is synthetic.

## License

MIT. See [LICENSE](LICENSE). From [CivOps](https://civops.io).

## Related i3X work

The other open-source i3X pieces from the same author, with their CESMII Smart Manufacturing Catalog listings: [https://ryancahalane.com/applications#i3x](https://ryancahalane.com/applications#i3x)
