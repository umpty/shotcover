import { readFileSync } from 'node:fs';

export type Box = { x: number; y: number; w: number; h: number };
type Secret = { kind: string; boxes: Box[] };
export type Truth = Record<string, Secret[]>;

function isBox(value: unknown): value is Box {
  return (
    typeof value === 'object' &&
    value !== null &&
    'x' in value &&
    'y' in value &&
    'w' in value &&
    'h' in value &&
    [value.x, value.y, value.w, value.h].every((part) => typeof part === 'number')
  );
}

function isSecret(value: unknown): value is Secret {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    typeof value.kind === 'string' &&
    'boxes' in value &&
    Array.isArray(value.boxes) &&
    value.boxes.every(isBox)
  );
}

/** What is on each picture of a set, as the generator wrote it: kind and place, never the text. */
export function readTruth(directory: string): Truth {
  const parsed = JSON.parse(readFileSync(`${directory}/truth.json`, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('truth.json is not an object');
  }
  const truth: Truth = {};
  for (const [file, secrets] of Object.entries(parsed)) {
    if (!Array.isArray(secrets) || !secrets.every(isSecret)) {
      throw new Error(`truth.json has a wrong entry for ${file}`);
    }
    truth[file] = secrets;
  }
  return truth;
}

export type Floors = Record<string, Record<string, number>>;

/** The numbers that a set must keep: recall per kind, and the most places covered where nothing was. */
export function readFloors(path: string): Floors {
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  const floors: Floors = {};
  for (const [set, numbers] of Object.entries(
    typeof parsed === 'object' && parsed !== null ? parsed : {},
  )) {
    if (typeof numbers !== 'object' || numbers === null) {
      throw new Error(`floor.json has a wrong entry for ${set}`);
    }
    floors[set] = Object.fromEntries(
      Object.entries(numbers).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number',
      ),
    );
  }
  return floors;
}
