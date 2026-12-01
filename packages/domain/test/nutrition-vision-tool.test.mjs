import assert from "node:assert/strict";
import test from "node:test";
import { imageSize, stripMetadata } from "../../../tools/nutrition/vision-test.mjs";

function segment(marker, payload) {
  const length = Buffer.alloc(2); length.writeUInt16BE(payload.length + 2);
  return Buffer.concat([Buffer.from([0xff, marker]), length, payload]);
}
function fakeJpeg(width, height, withGps) {
  const sof = Buffer.from([8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1")),
    ...(withGps ? [segment(0xe1, Buffer.from("Exif\0\0GPS -34.78,-58.33", "latin1"))] : []),
    segment(0xc0, sof),
    segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([0x12, 0x34, 0xff, 0xd9]),
  ]);
}

test("lee el tamaño real de una foto JPEG", () => {
  assert.deepEqual(imageSize(fakeJpeg(1024, 768, true)), { type: "jpeg", width: 1024, height: 768 });
});

test("borra la ubicación GPS y el EXIF antes de mandar la foto, sin tocar la imagen", () => {
  const original = fakeJpeg(1024, 768, true);
  const clean = stripMetadata(original);
  assert.ok(original.includes("GPS"));
  assert.ok(!clean.includes("GPS"));
  assert.deepEqual(imageSize(clean), { type: "jpeg", width: 1024, height: 768 });
  assert.ok(clean.subarray(-4).equals(Buffer.from([0x12, 0x34, 0xff, 0xd9])));
});
