export class AdaptivePoller {
  constructor(sync: () => unknown | Promise<unknown>, options?: {
    visible?: () => boolean; focused?: () => boolean; pauseHidden?: boolean;
    now?: () => number;
  });
  start(): void;
  stop(): void;
  activity(): void;
  visibilityChanged(): void;
}
