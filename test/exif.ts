/** A JPEG with the orientation of the camera written into it, as a phone does. */
export function withOrientation(jpeg: Uint8Array, orientation: number): Uint8Array<ArrayBuffer> {
  const tiff = [
    0x4d,
    0x4d,
    0x00,
    0x2a,
    0x00,
    0x00,
    0x00,
    0x08,
    0x00,
    0x01,
    0x01,
    0x12,
    0x00,
    0x03,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    orientation,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ];
  const body = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff];
  const length = body.length + 2;
  const segment = [0xff, 0xe1, length >> 8, length & 0xff, ...body];
  return new Uint8Array([...jpeg.subarray(0, 2), ...segment, ...jpeg.subarray(2)]);
}

/** The colours of the top left, top right, bottom left and bottom right corner once the orientation is applied to a stored picture that has red, green, blue and yellow in those corners. */
export const corners: Readonly<Record<number, readonly string[]>> = {
  1: ['red', 'green', 'blue', 'yellow'],
  2: ['green', 'red', 'yellow', 'blue'],
  3: ['yellow', 'blue', 'green', 'red'],
  4: ['blue', 'yellow', 'red', 'green'],
  5: ['red', 'blue', 'green', 'yellow'],
  6: ['blue', 'red', 'yellow', 'green'],
  7: ['yellow', 'green', 'blue', 'red'],
  8: ['green', 'yellow', 'red', 'blue'],
};

export const colours: Readonly<Record<string, readonly [number, number, number]>> = {
  red: [220, 30, 30],
  green: [30, 200, 30],
  blue: [30, 30, 220],
  yellow: [230, 220, 30],
};

/** The nearest of the four colours. A JPEG is never exact. */
export function nearest(rgb: ArrayLike<number>): string {
  const red = rgb[0] ?? 0;
  const green = rgb[1] ?? 0;
  const blue = rgb[2] ?? 0;
  const distance = (name: string) => {
    const [r = 0, g = 0, b = 0] = colours[name] ?? [];
    return (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2;
  };
  return Object.keys(colours).sort((one, other) => distance(one) - distance(other))[0] ?? '';
}
