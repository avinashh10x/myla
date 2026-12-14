import { describe, expect, it } from "vitest";
import { crc32, exportMarkers, timecode, zip } from "./export";
import { inPass } from "./render";
import type { Scene } from "./scene";

const scene = { duration: 6, chapters: [{ t: 2.5, label: "Guides" }, { t: 0, label: "Detect" }, { t: 4.04, label: "Fill" }] } as unknown as Scene;

describe("export helpers", () => {
  it("crc32 matches the reference value", () => {
    expect(crc32(new TextEncoder().encode("123456789")).toString(16)).toBe("cbf43926");
  });

  it("zip writes local headers, a central directory and the end record", async () => {
    const data = new TextEncoder().encode("hello");
    const buf = new Uint8Array(await zip([{ name: "a.txt", data }, { name: "b.txt", data }]).arrayBuffer());
    const v = new DataView(buf.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    const end = buf.length - 22;
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    expect(v.getUint16(end + 10, true)).toBe(2);
    expect(v.getUint32(v.getUint32(end + 16, true), true)).toBe(0x02014b50);
  });

  it("timecode counts frames at the chosen rate", () => {
    expect(timecode(0, 30)).toBe("00:00:00:00");
    expect(timecode(4.04, 25)).toBe("00:00:04:01");
    expect(timecode(61.5, 24)).toBe("00:01:01:12");
  });

  it("markers come out sorted in every format", () => {
    expect(exportMarkers(scene, "csv", 25).split("\n")[1]).toBe('"Detect",00:00:00:00,0,0.000');
    expect(exportMarkers(scene, "youtube")).toBe("0:00 Detect\n0:02 Guides\n0:04 Fill\n");
    const edl = exportMarkers(scene, "edl", 30, "Figma");
    expect(edl).toContain("TITLE: Figma");
    expect(edl).toContain("|M:Guides |D:1");
    expect(JSON.parse(exportMarkers(scene, "json", 30)).markers[2]).toMatchObject({ frame: 121, label: "Fill" });
  });

  it("render passes split the logo from its construction", () => {
    expect(inPass("fill", "logo")).toBe(true);
    expect(inPass("guides", "logo")).toBe(false);
    expect(inPass("guides", "construction")).toBe(true);
    expect(inPass("outline", "construction")).toBe(false);
    expect(inPass("tool", "full")).toBe(true);
  });
});
