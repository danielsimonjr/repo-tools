/**
 * The time limit of a test that takes more than a second on a quiet machine. It also covers a
 * test that starts the command line as a child process.
 *
 * On a quiet machine, the slowest test of this set takes 2.4 s. One child process of the command
 * line takes 0.2 to 0.4 s (median of five runs). In a full run with six busy processes beside
 * it, a test of this set reached 5.0 s, and the default limit of 5 s failed it. The limit of
 * 20 s is about 4 times that loaded time and about 8 times the quiet maximum. A test that is
 * quick on a quiet machine keeps the default limit.
 */
export const SLOW_TEST_TIMEOUT_MS = 20_000;
