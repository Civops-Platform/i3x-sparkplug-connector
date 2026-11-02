// The few i3X shapes this connector needs, copied from the i3X 1.0 wire format so
// the package stands alone. A host that already has its own VQT and sink types can
// pass them in: these are structural.

/** One value, with quality and source timestamp, as i3X serves it. */
export interface VQT {
  attributeId: string;
  value: number | string | boolean | null;
  quality: "Good" | "GoodNoData" | "Bad" | "Uncertain";
  timestamp: string;
}

export type Quality = VQT["quality"];

/** Which source an attribute reads from, and where in it. */
export interface Binding {
  source: string;
  /** For Sparkplug: <group>/<edge node>[/<device>]#<metric name> */
  address: string;
}

export interface SourceDef {
  id: string;
  /** mqtt://… or mqtts://… */
  endpoint?: string;
  /** Passed to mqtt.connect, plus `requestRebirth` (default false). */
  options?: Record<string, unknown>;
}

/** Where a driver puts what it reads. It never invents a value. */
export interface DriverSink {
  value(attributeId: string, value: VQT["value"], quality: Quality, sourceTimestamp: string): void;
  /** The broker is gone: every attribute this source feeds is Bad. */
  lost(reason: string): void;
  /** Mark one attribute's quality without a new value (last value kept; Bad clears it on read). */
  degrade?(attributeId: string, quality: Quality): void;
  restored(): void;
}

export interface Driver {
  readonly source: SourceDef;
  start(points: Array<{ attributeId: string; binding: Binding }>, sink: DriverSink): Promise<void>;
  stop(): Promise<void>;
  status(): { connected: boolean; detail: string };
}
