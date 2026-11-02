# CESMII Smart Manufacturing Catalog — listing sheet

Fields follow what the Catalog shows on every entry (catalog.cesmii.net): name, vendor, description,
tags, SM imperative, category, asset link, vendor website, images. Image URLs below assume the repo is
public at the asset link; Jonathan links them from there.

| Field | Value |
|---|---|
| Name | Sparkplug B → i3X Connector |
| Vendor | CivOps |
| Vendor website | https://civops.io |
| SM imperative | i3X |
| Category | Open Source |
| License | MIT |
| Asset link | https://github.com/Civops-Platform/i3x-sparkplug-connector |
| Tags | #Sparkplug #MQTT #UNS #Connector #DataQuality #OpenSource |
| Hero image | `catalog/hero-1600x900.png` → https://raw.githubusercontent.com/Civops-Platform/i3x-sparkplug-connector/main/catalog/hero-1600x900.png |
| Image source | `catalog/src/hero.html` (rendered by `catalog/render.sh`, headless Chrome at 1600×900) |
| Vendor logo | `catalog/civops-logo-light.png` (light backgrounds), `catalog/civops-logo-dark.png` (dark), 800×192; SVG sources in `catalog/src/` |

## Description (short — the line under the title)

Reads Sparkplug B edge nodes as i3X values, and says so when a value can no longer be trusted instead of showing the last number it got.

## Description (long)

Sparkplug B already carries most of what a consumer needs to know about whether a value is still good: births, deaths, sequence numbers and a quality property on each metric. A lot of consumers drop all of that on the floor and show the last value they received, which is a perfectly good number right up until the edge node that sent it loses power.

This connector keeps it. It subscribes as a host application that only listens, and maps each piece to i3X quality. Every birth declares the node's metrics and rebuilds the alias table, so later data messages can carry the alias alone. When the sequence number skips, messages were lost, so that node's values read Uncertain (the last value is kept, not replaced by whatever arrived after the gap) until the node births again. Device and node deaths turn their values Bad, though a node death left over from an earlier session, which brokers do deliver, is recognised by its bdSeq and ignored. The Quality property maps 192 to Good, 500 to Uncertain and 0 to Bad, a null metric is Bad, and DataSets and Templates are served as null rather than guessed into a single number.

It never writes to the plant network unless the source configuration says requestRebirth: true, and then the only thing it ever sends is the Rebirth command.

TypeScript on Node 22, MIT licensed. The tests start a real MQTT broker in-process and script an edge node publishing real Sparkplug B payloads, so they need no hardware and use synthetic data only.
