/**
 * The short animation when dice are rolled or cards are drawn: a few random
 * results flash by before the real one stays.
 */

/**
 * Wait this many milliseconds, then show the next random result. The waits get
 * longer, so it seems to slow down. The result shown after the last wait is
 * the real one.
 */
const ANIMATION_DELAYS = [30, 30, 30, 45, 45, 60, 80];

/**
 * Play the animation. `showFrame` is called for every frame, and has to show a
 * new random result each time. The last call, with `isFinalFrame`, is the one
 * that counts.
 */
export const playRollAnimation = (
  showFrame: (isFinalFrame: boolean) => void,
) => {
  const playFrame = (frame: number) => {
    const isFinalFrame = frame === ANIMATION_DELAYS.length - 1;
    showFrame(isFinalFrame);

    if (isFinalFrame) {
      return;
    }

    const nextFrame = frame + 1;
    setTimeout(() => playFrame(nextFrame), ANIMATION_DELAYS[nextFrame]);
  };

  setTimeout(() => playFrame(0), ANIMATION_DELAYS[0]);
};
