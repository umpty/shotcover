const largest = 100_000_000;

export type Picture = { readonly image: ImageData; readonly name: string };

/** A reason that a person can act on. */
export class Refusal extends Error {}

function surface(width: number, height: number): OffscreenCanvasRenderingContext2D {
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (context === null) {
    throw new Refusal('This browser cannot make a canvas of that size');
  }
  return context;
}

async function bitmap(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, {
      imageOrientation: 'from-image',
      colorSpaceConversion: 'default',
    });
  } catch (cause) {
    if (
      cause instanceof TypeError ||
      (cause instanceof DOMException && cause.name === 'InvalidStateError')
    ) {
      throw new Refusal('This is not a picture the browser can read', { cause });
    }
    return createImageBitmap(file);
  }
}

/** The pixels as they are shown: turned by the orientation of the file, in sRGB. */
export async function decode(file: Blob, name: string, most = largest): Promise<Picture> {
  if (file.size === 0) {
    throw new Refusal('The file is empty');
  }
  const source = await bitmap(file);
  try {
    const { width, height } = source;
    if (width * height > most) {
      throw new Refusal(
        `The picture has ${Math.round((width * height) / 1e6)} megapixels, the most is ${most / 1e6}`,
      );
    }
    const context = surface(width, height);
    context.drawImage(source, 0, 0);
    return { image: context.getImageData(0, 0, width, height), name };
  } catch (cause) {
    if (cause instanceof Refusal) {
      throw cause;
    }
    throw new Refusal('This picture is too large for this browser', { cause });
  } finally {
    source.close();
  }
}
