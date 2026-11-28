/**
 * The time limit of a test that starts the command line as a child process.
 *
 * One child that runs a script or the entry file takes 0.2 to 0.4 s on the development machine
 * (median of five runs). A test that starts one also runs git and writes its fixtures. Alone,
 * the slowest such test took 1.1 to 2.3 s. With six busy processes beside it, the slowest took
 * 3.6 s. The limit is about 9 times the slowest time alone, and about 5 times the slowest time
 * under load. A test that runs in process has no spawn cost and keeps the default limit.
 */
export const SPAWN_TIMEOUT_MS = 20_000;
