import { twitterHandler } from './twitter';
import { redditHandler } from './reddit';
import { twitchHandler } from './twitch';
import { genericHandler } from './generic';
import type { PlatformHandler } from './types';

export type { PlatformHandler, PlatformDetectionResult } from './types';

/**
 * All registered platform handlers, ordered by specificity.
 * Platform-specific handlers come first; generic is always last (fallback).
 */
export const platformHandlers: PlatformHandler[] = [
  twitterHandler,
  redditHandler,
  twitchHandler,
  genericHandler,
];

export { clearEmittedForTab } from './twitter';
