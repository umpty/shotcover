import { start } from './page.ts';
import { openReader } from './read.ts';

start(document, { open: openReader });
