import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ExtensionConfiguration } from "../src/core/configuration";
import { ReadCoordinator } from "../src/core/read-coordinator";
import { SharedUsageState, type SharedStore } from "../src/core/shared-state";
import { UsageBar, type FallbackPort, type ProviderPort } from "../src/core/usage-bar";
import {
  MAX_RETRY_WAIT_MS,
  STALE_AFTER_MS,
  type ChatContext,
  type ProviderId,
  type ProviderResult,
  type ProviderView,
  type UsageSnapshot,
} from "../src/usage";

/**
 * Fake provider ports and a controlled clock exercise interactions between holds, leases, toggles,
 * and teardown without an extension host.
 */

const TICK_MS = 5_000;
const SETTINGS: ExtensionConfiguration = {
  displayMode: "compact",
  percentageMode: "used",
  showProgressBar: false,
  locale: undefined,
  showPace: true,
  warningThreshold: 80,
  errorThreshold: 95,
  warnWhen: "threshold",
  codexEnabled: true,
  claudeEnabled: true,
  antigravityEnabled: true,
  codexLabel: "",
  claudeLabel: "",
  antigravityLabel: "",
  antigravityStatusBarGroup: "",
  refreshIntervalSeconds: 300,
  showHistory: true,
  chatContext: "tooltip",
  claudeStatusLineFile: "",
  claudeAdaptiveRefresh: true,
  claudeUsageCacheFallback: true,
  codexSessionLogFallback: true,
  theme: "dark",
};

const LOADING = "…loading";

function snapshot(usedPercent: number): UsageSnapshot {
  return {
    windows: [{ kind: "session", usedPercent, resetsAt: null }],
    plan: null,
    blocked: null,
    credits: null,
    fetchedAt: new Date(),
    source: "claude-account-api",
  };
}

function ok(usedPercent: number): ProviderResult {
  return { status: "ok", snapshot: snapshot(usedPercent) };
}

function refused(afterMs: number): ProviderResult {
  return { status: "unavailable", message: "rate limited", retryAt: refusedAt(afterMs) };
}

function refusedAt(afterMs: number): Date {
  return new Date(Date.now() + afterMs);
}

function notInstalled(): ProviderResult {
  return { status: "unavailable", message: "not installed", absent: true };
}

function refusedSilently(): ProviderResult {
  return { status: "unavailable", message: "rate limited", rateLimited: true };
}

async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

function deferred(): {
  promise: Promise<ProviderResult>;
  settle: (result: ProviderResult) => void;
} {
  let resolve: (result: ProviderResult) => void = () => {};
  const promise = new Promise<ProviderResult>((settle) => {
    resolve = settle;
  });
  return { promise, settle: (result) => resolve(result) };
}

function profile() {
  const values = new Map<string, unknown>();
  const store: SharedStore = {
    get: (key) => values.get(key),
    update: (key, value) => {
      values.set(key, JSON.parse(JSON.stringify(value)) as unknown);
      return Promise.resolve();
    },
  };
  const shared = new SharedUsageState(store);
  const coordinator = (): ReadCoordinator => new ReadCoordinator(shared, () => Promise.resolve());
  return {
    shared,
    coordinator,
    window: (options: WindowOptions = {}) => open(coordinator(), options),
  };
}

interface WindowOptions {
  providers?: ProviderId[];
  settings?: Partial<ExtensionConfiguration>;
  /** Given to the first provider. */
  fallback?: FallbackPort;
  /** Given to the first provider. */
  context?: (wanted: () => boolean) => Promise<ChatContext | null>;
}

function tracked(
  id: ProviderId,
  fallback?: FallbackPort,
  context?: (wanted: () => boolean) => Promise<ChatContext | null>,
) {
  let answer: () => Promise<ProviderResult> = () => Promise.resolve(ok(5));
  let watching: ((settled?: boolean) => void) | null = null;
  const painted: ProviderView[] = [];
  /** The chat context handed to each render. */
  const contexts: (ChatContext | null)[] = [];
  const counts = { read: 0, hidden: 0, disposed: 0, stopped: 0 };

  const port: ProviderPort = {
    id,
    display: {
      render: (view, _configuration, _history, chat) => {
        painted.push(view);
        contexts.push(chat);
      },
      loading: () => void painted.push({ snapshot: null, message: LOADING }),
      hide: () => void (counts.hidden += 1),
      dispose: () => void (counts.disposed += 1),
    },
    read: () => {
      counts.read += 1;
      return answer();
    },
    watcher: {
      start: (onChange) => void (watching = onChange),
      stop: () => void (watching = null),
      dispose: () => void (watching = null),
    },

    stop: () => void (counts.stopped += 1),
    ...(fallback ? { fallback } : {}),
    ...(context ? { context } : {}),
  };

  return {
    port,
    counts,
    painted,
    contexts,
    last: (): ProviderView | undefined => painted.at(-1),
    answers: (next: () => Promise<ProviderResult>) => void (answer = next),
    agentRan: () => watching?.(),
    /** A report made while the agent is still writing; see `WatchTarget`. */
    agentWriting: () => watching?.(false),
  };
}

function open(
  reads: ReadCoordinator,
  { providers = ["claude"], settings = {}, fallback, context }: WindowOptions,
) {
  let current = { ...SETTINGS, ...settings };
  const tracking = providers.map((id, index) =>
    index === 0 ? tracked(id, fallback, context) : tracked(id),
  );
  const first = tracking[0];
  if (!first) {
    throw new Error("a window with no providers is not a window");
  }
  const bar = new UsageBar(
    tracking.map(({ port }) => port),
    reads,
    () => current,
  );
  return {
    ...first,
    bar,
    of: (id: ProviderId) => {
      const found = tracking.find(({ port }) => port.id === id);
      if (!found) {
        throw new Error(`this window has no ${id}`);
      }
      return found;
    },
    configure: (patch: Partial<ExtensionConfiguration>) => {
      current = { ...current, ...patch };
      bar.handleConfigurationChange();
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("a stated wait is honoured even by the refresh a user asked for", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve(refused(120_000)));
  await window.bar.refresh({ force: true });
  expect(window.counts.read).toBe(1);

  await window.bar.refresh({ showLoading: true, force: true });
  window.agentRan();
  await flush();

  expect(window.counts.read).toBe(1);
  expect(window.painted.map((view) => view.message)).toContain(LOADING);
  expect(window.last()?.message).toMatch(/^Rate limited, retrying at \S/);
});

test("a wait longer than any this version sits out neither spins nor stalls", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve(refused(30 * 24 * 60 * 60_000)));
  await window.bar.refresh({ force: true });
  expect(window.counts.read).toBe(1);

  window.bar.start();
  window.answers(() => Promise.resolve(ok(5)));
  const elapsedMs = MAX_RETRY_WAIT_MS / 2;
  await vi.advanceTimersByTimeAsync(elapsedMs);
  const intervals = elapsedMs / (SETTINGS.refreshIntervalSeconds * 1_000);

  expect(window.counts.read).toBeGreaterThan(1);
  expect(window.counts.read).toBeLessThan(intervals * 3);
  expect(window.last()?.message).toBeNull();
});

test("a refusal shorter than the floor costs the floor, not the whole interval", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve(refused(10_000)));
  window.bar.start();
  await flush();
  expect(window.counts.read).toBe(1);

  window.answers(() => Promise.resolve(ok(7)));
  await vi.advanceTimersByTimeAsync(55_000);
  expect(window.counts.read).toBe(1);

  await vi.advanceTimersByTimeAsync(15_000);
  expect(window.counts.read).toBe(2);
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(7);
  expect(window.last()?.message).toBeNull();
});

/** Reads during an hour, in which a busy agent writes its transcript every twenty seconds. */
async function readsInHour(
  provider: ProviderId,
  answer: () => ProviderResult,
  {
    busy = true,
    settings = {},
  }: { busy?: boolean; settings?: Partial<ExtensionConfiguration> } = {},
): Promise<number> {
  const window = profile().window({ providers: [provider], settings });
  window.answers(() => Promise.resolve(answer()));
  window.bar.start();
  const writes = setInterval(() => busy && window.agentRan(), 20_000);
  await vi.advanceTimersByTimeAsync(60 * 60_000);
  clearInterval(writes);
  window.bar.dispose();
  return window.counts.read;
}

test("a busy Claude Code asks its usage service no more often than an idle one", async () => {
  expect(await readsInHour("claude", () => ok(60))).toBeLessThanOrEqual(13);
});

test("Claude is asked less often far from a limit, and its reading never gets old enough to be marked", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve(ok(49)));
  window.bar.start();
  await flush();
  const writes = setInterval(() => window.agentRan(), 20_000);

  await vi.advanceTimersByTimeAsync(535_000);
  expect(window.counts.read).toBe(1);
  await vi.advanceTimersByTimeAsync(STALE_AFTER_MS - 535_000 - 1);
  clearInterval(writes);
  expect(window.counts.read).toBe(2);
});

test("near a limit Claude is asked every three minutes while it is used here, and no faster while idle", async () => {
  const busy = await readsInHour("claude", () => ok(80));
  expect(busy).toBeGreaterThanOrEqual(18);
  expect(busy).toBeLessThanOrEqual(21);
  expect(await readsInHour("claude", () => ok(80), { busy: false })).toBeLessThanOrEqual(13);
});

test("with the adaptive pace off, how much is used changes nothing", async () => {
  const settings = { claudeAdaptiveRefresh: false };
  const middle = await readsInHour("claude", () => ok(60), { settings });
  expect(middle).toBeGreaterThanOrEqual(12);
  expect(await readsInHour("claude", () => ok(10), { settings })).toBe(middle);
  expect(await readsInHour("claude", () => ok(95), { settings })).toBe(middle);
});

test("a nearly full window that has since reset does not count as near a limit", async () => {
  const reads = await readsInHour("claude", () => ({
    status: "ok",
    snapshot: {
      ...snapshot(95),
      windows: [
        { kind: "session", usedPercent: 95, resetsAt: new Date(Date.now() - 1_000) },
        { kind: "weekly", usedPercent: 60, resetsAt: null },
      ],
    },
  }));
  expect(reads).toBeLessThanOrEqual(13);
});

test("a long interval is never stretched past the longest one allowed", async () => {
  const settings = { refreshIntervalSeconds: 3_600 };
  expect(await readsInHour("claude", () => ok(10), { busy: false, settings })).toBe(2);
});

test("a refusal keeps the faster reads near a limit off for six hours", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve(refusedSilently()));
  window.bar.start();
  await flush();
  window.answers(() => Promise.resolve(ok(90)));
  const writes = setInterval(() => window.agentRan(), 20_000);
  await vi.advanceTimersByTimeAsync(63_000);
  expect(window.last()?.message).toBeNull();

  let reads = window.counts.read;
  await vi.advanceTimersByTimeAsync(60 * 60_000);
  expect(window.counts.read - reads).toBeLessThanOrEqual(12);

  await vi.advanceTimersByTimeAsync(5 * 60 * 60_000);
  reads = window.counts.read;
  await vi.advanceTimersByTimeAsync(60 * 60_000);
  clearInterval(writes);
  expect(window.counts.read - reads).toBeGreaterThanOrEqual(18);
});

test("a failed read is tried again at the usual interval, however little was used", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve(ok(10)));
  window.bar.start();
  await flush();
  window.answers(() => Promise.resolve({ status: "unavailable", message: "no network" }));
  await window.bar.refresh({ force: true });
  expect(window.counts.read).toBe(2);

  await vi.advanceTimersByTimeAsync(SETTINGS.refreshIntervalSeconds * 1_000);
  expect(window.counts.read).toBe(3);
});

test("Claude Code activity asks again after five minutes, however long the interval", async () => {
  const window = profile().window({ settings: { refreshIntervalSeconds: 3_600 } });
  window.answers(() => Promise.resolve(ok(60)));
  window.bar.start();
  await flush();

  await vi.advanceTimersByTimeAsync(299_000);
  window.agentRan();
  await flush();
  expect(window.counts.read).toBe(1);

  await vi.advanceTimersByTimeAsync(1_000);
  expect(window.counts.read).toBe(1);
  window.agentRan();
  await flush();
  expect(window.counts.read).toBe(2);
});

test("a busy Codex, which is asked on this machine, is still read about every minute", async () => {
  expect(await readsInHour("codex", () => ok(10))).toBeGreaterThan(40);
});

test("Claude Code running after a failed read is asked again after a minute, not an interval", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve({ status: "unavailable", message: "sign-in expired" }));
  window.bar.start();
  await flush();
  expect(window.counts.read).toBe(1);

  window.answers(() => Promise.resolve(ok(7)));
  await vi.advanceTimersByTimeAsync(61_000);
  expect(window.counts.read).toBe(1);
  window.agentRan();
  await flush();

  expect(window.counts.read).toBe(2);
  expect(window.last()?.message).toBeNull();
});

test("refusals that state no wait are retried after a minute, then twice as long each time", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve(refusedSilently()));
  window.bar.start();
  await flush();
  expect(window.counts.read).toBe(1);
  expect(window.last()?.message).toMatch(/^Rate limited, retrying at/);

  // Each retry lands within two seconds of jitter after its wait, so the checks bracket that.
  await vi.advanceTimersByTimeAsync(58_000);
  expect(window.counts.read).toBe(1);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(window.counts.read).toBe(2);

  await vi.advanceTimersByTimeAsync(115_000);
  expect(window.counts.read).toBe(2);
  await vi.advanceTimersByTimeAsync(8_000);
  expect(window.counts.read).toBe(3);

  await vi.advanceTimersByTimeAsync(233_000);
  expect(window.counts.read).toBe(3);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(window.counts.read).toBe(4);
});

test("the back-off never waits longer than a quarter of an hour", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve(refusedSilently()));
  window.bar.start();
  await flush();

  await vi.advanceTimersByTimeAsync(3 * 60 * 60_000);
  const reads = window.counts.read;
  await vi.advanceTimersByTimeAsync(2 * 60 * 60_000);
  expect(window.counts.read - reads).toBeGreaterThanOrEqual(7);
  expect(window.counts.read - reads).toBeLessThanOrEqual(9);
});

test("an answer that is not a refusal starts the back-off over", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve(refusedSilently()));
  window.bar.start();
  await flush();
  await vi.advanceTimersByTimeAsync(63_000);
  await vi.advanceTimersByTimeAsync(123_000);
  expect(window.counts.read).toBe(3);

  window.answers(() => Promise.resolve(ok(60)));
  await vi.advanceTimersByTimeAsync(243_000);
  expect(window.counts.read).toBe(4);
  expect(window.last()?.message).toBeNull();

  window.answers(() => Promise.resolve(refusedSilently()));
  await vi.advanceTimersByTimeAsync(SETTINGS.refreshIntervalSeconds * 1_000 + 3_000);
  expect(window.counts.read).toBe(5);
  await vi.advanceTimersByTimeAsync(63_000);
  expect(window.counts.read).toBe(6);
});

test("a window joining during a back-off continues the count instead of restarting it", async () => {
  const { coordinator, window } = profile();
  const other = coordinator();
  await other.take("claude");
  await other.publish("claude", { snapshot: null, message: "rate limited" }, refusedAt(1_000), 3);

  const joined = window();
  joined.answers(() => Promise.resolve(refusedSilently()));
  joined.bar.start();
  await flush();
  expect(joined.counts.read).toBe(0);

  // The expired wait lets the read go as soon as the floor allows; it is the fourth refusal in a
  // row for the account, so the next wait is eight minutes rather than one.
  await vi.advanceTimersByTimeAsync(300_000);
  expect(joined.counts.read).toBe(1);
  await vi.advanceTimersByTimeAsync(240_000);
  expect(joined.counts.read).toBe(1);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(joined.counts.read).toBe(2);
});

test("another window getting through ends the wait for the ones still holding it", async () => {
  const { shared, coordinator, window } = profile();
  const other = coordinator();
  await other.take("claude");
  await other.publish("claude", { snapshot: null, message: "rate limited" }, refusedAt(600_000));

  const held = window();
  held.bar.start();
  await flush();
  expect(held.counts.read).toBe(0);
  expect(held.last()?.message).toMatch(/^Rate limited/);

  await vi.advanceTimersByTimeAsync(TICK_MS);
  await other.take("claude");
  await other.publish("claude", { snapshot: snapshot(11), message: null }, null);
  await vi.advanceTimersByTimeAsync(TICK_MS);

  expect(held.last()?.message).toBeNull();
  expect(held.last()?.snapshot?.windows[0]?.usedPercent).toBe(11);
  expect(shared.read("claude")?.retryAt).toBeNull();
});

test("switching a provider off and back on clears the reading but never the wait", async () => {
  const window = profile().window();
  window.answers(() => Promise.resolve(refused(600_000)));
  await window.bar.refresh({ force: true });
  expect(window.counts.read).toBe(1);

  window.configure({ claudeEnabled: false });
  await flush();
  expect(window.counts.hidden).toBe(1);
  expect(window.counts.stopped).toBe(1);

  window.configure({ claudeEnabled: true });
  await flush();
  expect(window.counts.read).toBe(1);
  expect(window.last()?.message).toMatch(/^Rate limited/);
});

test("a read answered by this window closing is never published as the account's", async () => {
  const { shared, window } = profile();
  const closing = window();
  const read = deferred();
  closing.answers(() => read.promise);

  const pending = closing.bar.refresh({ force: true });
  await flush();
  closing.bar.dispose();
  read.settle({ status: "unavailable", message: "the provider was stopped" });
  await pending;

  expect(shared.read("claude")?.view.message).toBeNull();
  expect(closing.counts.disposed).toBe(1);
});

test("a fresh refresh asks again after a read already under way, rather than taking its answer", async () => {
  const { shared, window: openWindow } = profile();
  const window = openWindow();
  const earlier = deferred();
  window.answers(() => earlier.promise);
  const polling = window.bar.refresh({ force: true });
  await flush();

  window.answers(() => Promise.resolve(ok(0)));
  const fresh = window.bar.refresh({ force: true, fresh: true });
  await flush();
  expect(window.counts.read).toBe(1);

  earlier.settle(ok(70));
  await Promise.all([polling, fresh]);
  expect(window.counts.read).toBe(2);
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(0);
  // The fresh claim follows the earlier publication, so the later reading is the one other windows get.
  expect(shared.read("claude")?.view.snapshot?.windows[0]?.usedPercent).toBe(0);
});

test("a read that fell over hands the lease straight back", async () => {
  const { coordinator, window } = profile();
  const failing = window();
  failing.answers(() => Promise.reject(new Error("the network is down")));

  await failing.bar.refresh({ force: true });

  const other = coordinator();
  expect(other.overdue(other.latest("claude"), 300)).toBe(true);
  expect(other.tooSoon(other.latest("claude"))).toBe(false);
});

test("the providers are independent: a read for one is not a read for the other", async () => {
  const window = profile().window({ providers: ["claude", "codex"] });

  await window.bar.refresh({ only: "codex", force: true });
  expect(window.of("codex").counts.read).toBe(1);
  expect(window.of("claude").counts.read).toBe(0);

  await window.bar.refresh({ only: "claude", force: true });
  expect(window.of("claude").counts.read).toBe(1);
  expect(window.of("codex").counts.read).toBe(1);

  window.configure({ codexEnabled: false });
  await flush();
  expect(window.of("codex").counts.hidden).toBe(1);
  expect(window.of("claude").counts.hidden).toBe(0);
  expect(window.of("claude").last()?.snapshot).not.toBeNull();
});

test("a provider this window has stopped reading for is not left running", async () => {
  const window = profile().window({ settings: { refreshIntervalSeconds: 3_600 } });
  window.bar.start();
  await flush();
  expect(window.counts.read).toBe(1);
  expect(window.counts.stopped).toBe(0);

  await vi.advanceTimersByTimeAsync(11 * 60_000);

  expect(window.counts.read).toBe(1);
  expect(window.counts.stopped).toBe(1);
});

test("a reading another window took is shown rather than asked for again", async () => {
  const { coordinator, window } = profile();
  const other = coordinator();
  await other.take("claude");
  await other.publish("claude", { snapshot: snapshot(63), message: null }, null);

  const watching = window();
  watching.bar.start();
  await flush();

  expect(watching.counts.read).toBe(0);
  expect(watching.last()?.snapshot?.windows[0]?.usedPercent).toBe(63);
});

test("an agent that is not on this machine gives up its item once another is known to be here", async () => {
  const window = profile().window({ providers: ["claude", "codex", "antigravity"] });
  window.of("codex").answers(() => Promise.resolve(notInstalled()));
  window.bar.start();
  await flush();

  expect(window.bar.isHidden("codex")).toBe(true);
  expect(window.of("codex").counts.hidden).toBeGreaterThan(0);
  expect(window.of("codex").painted.map((view) => view.message)).toEqual([LOADING]);
  expect(window.bar.isHidden("claude")).toBe(false);
  expect(window.of("antigravity").last()?.snapshot).not.toBeNull();
});

test("when no agent is here, every item stays and says so", async () => {
  const window = profile().window({ providers: ["claude", "codex"] });
  window.of("claude").answers(() => Promise.resolve(notInstalled()));
  window.of("codex").answers(() => Promise.resolve(notInstalled()));
  window.bar.start();
  await flush();

  expect(window.of("claude").last()?.message).toBe("not installed");
  expect(window.of("codex").last()?.message).toBe("not installed");
  expect(window.bar.isHidden("claude")).toBe(false);
  expect(window.bar.isHidden("codex")).toBe(false);
});

test("an absent agent gives up its item without waiting for the others to answer", async () => {
  const window = profile().window({ providers: ["claude", "codex"] });
  const read = deferred();
  window.of("claude").answers(() => read.promise);
  window.of("codex").answers(() => Promise.resolve(notInstalled()));
  window.bar.start();
  await flush();

  expect(window.bar.isHidden("codex")).toBe(true);
  expect(window.of("codex").counts.hidden).toBeGreaterThan(0);

  read.settle(ok(5));
  await flush();

  expect(window.bar.isHidden("codex")).toBe(true);
  expect(window.of("codex").painted.map((view) => view.message)).toEqual([LOADING]);
});

test("the last agent to answer absent brings every item back to say so", async () => {
  const window = profile().window({ providers: ["claude", "codex"] });
  const read = deferred();
  window.of("claude").answers(() => read.promise);
  window.of("codex").answers(() => Promise.resolve(notInstalled()));
  window.bar.start();
  await flush();
  expect(window.bar.isHidden("codex")).toBe(true);

  read.settle(notInstalled());
  await flush();

  expect(window.bar.isHidden("codex")).toBe(false);
  expect(window.of("codex").last()?.message).toBe("not installed");
  expect(window.of("claude").last()?.message).toBe("not installed");
});

test("a present agent that cannot be read still counts as here", async () => {
  const window = profile().window({ providers: ["claude", "codex"] });
  window
    .of("claude")
    .answers(() => Promise.resolve({ status: "unavailable", message: "signed out" }));
  window.of("codex").answers(() => Promise.resolve(notInstalled()));
  window.bar.start();
  await flush();

  expect(window.of("claude").last()?.message).toBe("signed out");
  expect(window.bar.isHidden("codex")).toBe(true);
});

test("an agent that turns up later takes its item back", async () => {
  const window = profile().window({ providers: ["claude", "codex"] });
  window.of("codex").answers(() => Promise.resolve(notInstalled()));
  window.bar.start();
  await flush();
  expect(window.bar.isHidden("codex")).toBe(true);

  window.of("codex").answers(() => Promise.resolve(ok(9)));
  await window.bar.refresh({ only: "codex", force: true });

  expect(window.bar.isHidden("codex")).toBe(false);
  expect(window.of("codex").last()?.snapshot?.windows[0]?.usedPercent).toBe(9);
});

test("a refresh the user asked for does not flash the item of an absent agent", async () => {
  const window = profile().window({ providers: ["claude", "codex"] });
  window.of("codex").answers(() => Promise.resolve(notInstalled()));
  window.bar.start();
  await flush();

  await window.bar.refresh({ showLoading: true, force: true });

  expect(window.of("codex").counts.read).toBe(2);
  expect(window.of("codex").painted.map((view) => view.message)).toEqual([LOADING]);
  expect(window.of("claude").painted.filter((view) => view.message === LOADING)).toHaveLength(2);
});

test("switching off the one agent that was found does not bring the absent ones back", async () => {
  const window = profile().window({ providers: ["claude", "codex"] });
  window.of("codex").answers(() => Promise.resolve(notInstalled()));
  window.bar.start();
  await flush();
  expect(window.bar.isHidden("codex")).toBe(true);

  window.configure({ claudeEnabled: false });
  await flush();

  expect(window.bar.isHidden("codex")).toBe(true);
  expect(window.of("codex").painted.map((view) => view.message)).toEqual([LOADING]);
});

test("every item staying for a machine with no agent ends once a provider is switched off", async () => {
  const window = profile().window({ providers: ["claude", "codex", "antigravity"] });
  for (const id of ["claude", "codex", "antigravity"] as const) {
    window.of(id).answers(() => Promise.resolve(notInstalled()));
  }
  window.bar.start();
  await flush();
  expect(window.bar.isHidden("codex")).toBe(false);
  expect(window.bar.isHidden("antigravity")).toBe(false);

  window.configure({ claudeEnabled: false });
  await flush();

  expect(window.bar.isHidden("codex")).toBe(true);
  expect(window.bar.isHidden("antigravity")).toBe(true);

  window.configure({ claudeEnabled: true });
  await vi.advanceTimersByTimeAsync(TICK_MS);

  expect(window.bar.isHidden("codex")).toBe(false);
  expect(window.of("claude").last()?.message).toBe("not installed");
});

test("a window opening beside one that found an agent absent never shows its item", async () => {
  const { coordinator, window } = profile();
  const other = coordinator();
  await other.take("claude");
  await other.publish("claude", { snapshot: snapshot(20), message: null }, null);
  await other.take("codex");
  await other.publish("codex", { snapshot: null, message: "not installed", absent: true }, null);

  const joined = window({ providers: ["claude", "codex"] });
  joined.bar.start();
  await flush();

  expect(joined.of("codex").counts.read).toBe(0);
  expect(joined.bar.isHidden("codex")).toBe(true);
  expect(joined.of("codex").painted.map((view) => view.message)).toEqual([LOADING]);
});

/** What is on disk, shared by every window's fallback the way the real file is. */
interface Disk {
  reading: UsageSnapshot | null;
  /** While set, reads wait for it, as a slow disk would. */
  gate: Promise<void> | null;
}

function fakeFallback(disk: Disk = { reading: null, gate: null }) {
  let changed: (() => void) | null = null;
  const counts = { read: 0 };
  /** The live reading each disk read was handed. */
  const lives: (UsageSnapshot | null)[] = [];
  const port: FallbackPort = {
    read: async (configuration, live) => {
      counts.read += 1;
      lives.push(live);
      const seen = configuration.claudeUsageCacheFallback ? disk.reading : null;
      await disk.gate;
      return seen;
    },
    watcher: {
      start: (onChange) => void (changed = onChange),
      stop: () => void (changed = null),
      dispose: () => void (changed = null),
    },
  };
  return {
    port,
    counts,
    lives,
    disk,
    leave: (left: UsageSnapshot | null) => void (disk.reading = left),
    changed: () => changed?.(),
    /** Holds every read until the returned function is called. */
    slow: (): (() => void) => {
      let release: () => void = () => {};
      disk.gate = new Promise((resolve) => (release = resolve));
      return () => {
        disk.gate = null;
        release();
      };
    },
  };
}

function leftBehind(usedPercent: number, agoMs: number): UsageSnapshot {
  return {
    ...snapshot(usedPercent),
    source: "claude-usage-cache",
    fetchedAt: new Date(Date.now() - agoMs),
  };
}

const down: ProviderResult = { status: "unavailable", message: "The usage service answered 503." };

test("a failed read shows what the agent left on disk beneath the failure, until a read succeeds", async () => {
  const disk = fakeFallback();
  const window = profile().window({ fallback: disk.port });
  disk.leave(leftBehind(33, 60 * 60_000));
  window.answers(() => Promise.resolve(refusedSilently()));
  window.bar.start();
  await flush();

  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(33);
  expect(window.last()?.snapshot?.source).toBe("claude-usage-cache");
  expect(window.last()?.message).toMatch(/^Rate limited, retrying at/);

  window.answers(() => Promise.resolve(ok(7)));
  await vi.advanceTimersByTimeAsync(63_000);
  expect(window.last()?.snapshot?.source).toBe("claude-account-api");
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(7);
  expect(window.last()?.message).toBeNull();
});

test("a later reading from disk waits until the live one is old, then shows without a request", async () => {
  const disk = fakeFallback();
  const window = profile().window({
    fallback: disk.port,
    settings: { refreshIntervalSeconds: 3_600 },
  });
  window.bar.start();
  await flush();
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(5);

  await vi.advanceTimersByTimeAsync(61_000);
  disk.leave(leftBehind(33, 0));
  window.answers(() => Promise.resolve(down));
  await window.bar.refresh({ force: true });
  expect(window.counts.read).toBe(2);
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(5);

  await vi.advanceTimersByTimeAsync(9 * 60_000 + TICK_MS);
  expect(window.counts.read).toBe(2);
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(33);
  expect(window.last()?.message).toBe("The usage service answered 503.");
});

test("the disk is read with the live reading held, which names the account to match", async () => {
  const disk = fakeFallback();
  const window = profile().window({ fallback: disk.port });
  window.bar.start();
  await flush();
  expect(disk.lives).toEqual([]);

  await vi.advanceTimersByTimeAsync(61_000);
  window.answers(() => Promise.resolve(down));
  await window.bar.refresh({ force: true });
  expect(disk.lives.map((live) => live?.windows[0]?.usedPercent)).toEqual([5]);
});

test("a reading from disk for another account than the live one is not shown", async () => {
  const disk = fakeFallback();
  const window = profile().window({
    fallback: disk.port,
    settings: { refreshIntervalSeconds: 3_600 },
  });
  window.answers(() =>
    Promise.resolve({ status: "ok", snapshot: { ...snapshot(5), account: "ours" } }),
  );
  window.bar.start();
  await flush();
  await vi.advanceTimersByTimeAsync(11 * 60_000);
  // Later than the live reading, which is now old enough to give way to it.
  disk.leave({ ...leftBehind(33, 0), account: "theirs" });
  window.answers(() => Promise.resolve(down));
  await window.bar.refresh({ force: true });
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(5);

  disk.leave({ ...leftBehind(33, 0), account: "ours" });
  disk.changed();
  await flush();
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(33);
});

test("a reading that is gone from disk, or now belongs to another account, stops being shown", async () => {
  const disk = fakeFallback();
  const window = profile().window({ fallback: disk.port });
  disk.leave(leftBehind(33, 60 * 60_000));
  window.answers(() => Promise.resolve(down));
  await window.bar.refresh({ force: true });
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(33);

  disk.leave(null);
  await vi.advanceTimersByTimeAsync(61_000);
  await window.bar.refresh({ force: true });
  expect(window.last()?.snapshot).toBeNull();
});

test("a fallback that changes during a refusal is shown without a request, and the wait stands", async () => {
  const disk = fakeFallback();
  const window = profile().window({ fallback: disk.port });
  window.answers(() => Promise.resolve(refused(120_000)));
  window.bar.start();
  await flush();
  expect(window.counts.read).toBe(1);
  expect(window.last()?.snapshot).toBeNull();

  disk.leave(leftBehind(33, 0));
  disk.changed();
  await flush();
  expect(window.counts.read).toBe(1);
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(33);
  expect(window.last()?.message).toMatch(/^Rate limited, retrying at/);

  window.answers(() => Promise.resolve(ok(7)));
  await vi.advanceTimersByTimeAsync(110_000);
  expect(window.counts.read).toBe(1);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(window.counts.read).toBe(2);
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(7);
});

test("the refusal's wait is in force before a slow disk read finishes", async () => {
  const disk = fakeFallback();
  const window = profile().window({ fallback: disk.port });
  disk.leave(leftBehind(33, 0));
  const release = disk.slow();
  window.answers(() => Promise.resolve(refused(120_000)));
  window.bar.start();
  await flush();

  await window.bar.refresh({ force: true });
  expect(window.counts.read).toBe(1);
  expect(window.last()?.message).toMatch(/^Rate limited, retrying at/);

  release();
  await flush();
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(33);
});

test("a window that opens during a refusal reads the disk itself, without a request", async () => {
  const { window } = profile();
  const first = fakeFallback();
  const reader = window({ fallback: first.port });
  reader.answers(() => Promise.resolve(refused(120_000)));
  reader.bar.start();
  await flush();
  first.leave(leftBehind(33, 0));
  first.changed();
  await flush();

  const joined = window({ fallback: fakeFallback(first.disk).port });
  joined.bar.start();
  await flush();
  expect(joined.counts.read).toBe(0);
  expect(joined.last()?.snapshot?.windows[0]?.usedPercent).toBe(33);
});

test("a fallback that changes while reads work is not even opened", async () => {
  const disk = fakeFallback();
  const window = profile().window({ fallback: disk.port });
  window.bar.start();
  await flush();
  disk.leave(leftBehind(33, 0));
  disk.changed();
  await flush();
  expect(disk.counts.read).toBe(0);
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(5);
});

test("an agent that is not installed is given no fallback", async () => {
  const disk = fakeFallback();
  const window = profile().window({ fallback: disk.port });
  disk.leave(leftBehind(33, 0));
  window.answers(() => Promise.resolve(notInstalled()));
  await window.bar.refresh({ force: true });
  disk.changed();
  await flush();
  expect(disk.counts.read).toBe(0);
  expect(window.last()?.snapshot).toBeNull();
});

test("turning a fallback off removes its reading, even one a slow read was still bringing back", async () => {
  const disk = fakeFallback();
  const window = profile().window({ fallback: disk.port });
  disk.leave(leftBehind(33, 60 * 60_000));
  window.answers(() => Promise.resolve(down));
  await window.bar.refresh({ force: true });
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(33);

  const release = disk.slow();
  disk.changed();
  await flush();
  window.configure({ claudeUsageCacheFallback: false });
  expect(window.last()?.snapshot).toBeNull();
  release();
  await flush();
  expect(window.last()?.snapshot).toBeNull();
});

test("a change to a fallback setting reads the disk again but asks no provider", async () => {
  const disk = fakeFallback();
  const window = profile().window({ providers: ["claude", "codex"], fallback: disk.port });
  window.answers(() => Promise.resolve(down));
  window.bar.start();
  await flush();
  await vi.advanceTimersByTimeAsync(2 * 60_000);
  const reads = window.counts.read;
  const codexReads = window.of("codex").counts.read;
  const diskReads = disk.counts.read;

  disk.leave(leftBehind(33, 0));
  window.configure({ claudeStatusLineFile: "~/limits.json" });
  await flush();
  expect(window.counts.read).toBe(reads);
  expect(window.of("codex").counts.read).toBe(codexReads);
  expect(disk.counts.read).toBe(diskReads + 1);
  expect(window.last()?.snapshot?.windows[0]?.usedPercent).toBe(33);
});

function chatAt(tokens: number): ChatContext {
  return { at: new Date(), tokens, windowTokens: null };
}

test("the chat's context is read when the window opens and again whenever the agent writes", async () => {
  let tokens = 0;
  const window = profile().window({ context: () => Promise.resolve(chatAt((tokens += 1_000))) });
  window.bar.start();
  await flush();
  expect(window.contexts.at(-1)?.tokens).toBe(1_000);

  window.agentRan();
  await flush();

  expect(window.contexts.at(-1)?.tokens).toBe(2_000);
  window.bar.dispose();
});

test("a chat that records no request for an hour is no longer shown", async () => {
  const window = profile().window({ context: () => Promise.resolve(chatAt(1_000)) });
  window.bar.start();
  await flush();

  await vi.advanceTimersByTimeAsync(60 * 60_000 - TICK_MS);
  expect(window.contexts.at(-1)?.tokens).toBe(1_000);

  await vi.advanceTimersByTimeAsync(2 * TICK_MS);
  expect(window.contexts.at(-1)).toBeNull();
  window.bar.dispose();
});

test("turning the context off drops it without a read, and turning it on reads it again", async () => {
  let reads = 0;
  const window = profile().window({
    context: () => Promise.resolve(chatAt((reads += 1) * 1_000)),
  });
  window.bar.start();
  await flush();

  window.configure({ chatContext: "off" });
  await flush();
  expect(window.contexts.at(-1)).toBeNull();
  window.configure({ chatContext: "tooltip", showHistory: false });
  await flush();
  expect(reads).toBe(1);

  window.configure({ showHistory: true });
  await flush();
  expect(reads).toBe(2);
  expect(window.contexts.at(-1)?.tokens).toBe(2_000);
  window.bar.dispose();
});

test("a context read that finishes after the setting is turned off is not shown", async () => {
  let finish: (context: ChatContext) => void = () => {};
  const window = profile().window({
    context: () => new Promise((resolve) => (finish = resolve)),
  });
  window.bar.start();
  await flush();

  window.configure({ chatContext: "off" });
  finish(chatAt(5_000));
  await flush();

  expect(window.contexts.every((context) => context === null)).toBe(true);
  window.bar.dispose();
});

test("while the agent is still writing, the chat's context is read but the account is not", async () => {
  let tokens = 0;
  const window = profile().window({
    providers: ["codex"],
    context: () => Promise.resolve(chatAt((tokens += 1_000))),
  });
  window.bar.start();
  await flush();
  // Past the minimum interval, so a settled write would read the account again.
  await vi.advanceTimersByTimeAsync(61_000);
  const reads = window.counts.read;

  window.agentWriting();
  await flush();
  expect(window.counts.read).toBe(reads);
  expect(window.contexts.at(-1)?.tokens).toBe(2_000);

  window.agentRan();
  await flush();
  expect(window.counts.read).toBe(reads + 1);
  window.bar.dispose();
});

test("a provider turned back on reads its chat's context again", async () => {
  let reads = 0;
  const window = profile().window({
    context: () => Promise.resolve(chatAt((reads += 1) * 1_000)),
  });
  window.bar.start();
  await flush();

  window.configure({ claudeEnabled: false });
  await flush();
  window.configure({ claudeEnabled: true });
  await flush();

  expect(reads).toBe(2);
  expect(window.contexts.at(-1)?.tokens).toBe(2_000);
  window.bar.dispose();
});

test("a context read is told to stop opening transcripts once a newer one starts", async () => {
  const asked: (() => boolean)[] = [];
  const window = profile().window({
    context: (wanted) => {
      asked.push(wanted);
      return Promise.resolve(null);
    },
  });
  window.bar.start();
  await flush();
  expect(asked[0]?.()).toBe(true);

  window.agentWriting();
  await flush();

  expect(asked[0]?.()).toBe(false);
  expect(asked[1]?.()).toBe(true);
  window.configure({ chatContext: "off" });
  expect(asked[1]?.()).toBe(false);
  window.bar.dispose();
});
