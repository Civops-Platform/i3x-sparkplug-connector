// A minimal last-value table that implements DriverSink, for hosts without one of
// their own and for the tests. Reads come back as i3X VQTs.

import type { DriverSink, Quality, VQT } from "./types";

export class LastValueTable implements DriverSink {
  private rows = new Map<string, VQT>();
  private reason: string | null = null;

  value(attributeId: string, value: VQT["value"], quality: Quality, sourceTimestamp: string) {
    this.rows.set(attributeId, { attributeId, value, quality, timestamp: sourceTimestamp });
  }

  degrade(attributeId: string, quality: Quality) {
    const r = this.rows.get(attributeId);
    if (r) this.rows.set(attributeId, { ...r, quality });
  }

  lost(reason: string) { this.reason = reason; }
  restored() { this.reason = null; }

  /** The current VQT. While the broker is lost, or after Bad, the value is null: a Bad value is never served as if it were true. */
  read(attributeId: string): VQT {
    const r = this.rows.get(attributeId);
    if (this.reason) return { attributeId, value: null, quality: "Bad", timestamp: r?.timestamp ?? new Date().toISOString() };
    if (!r) return { attributeId, value: null, quality: "GoodNoData", timestamp: new Date().toISOString() };
    return r.quality === "Bad" ? { ...r, value: null } : r;
  }

  get lostReason() { return this.reason; }
}
