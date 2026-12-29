import type { ExtensionConfiguration, PercentageMode } from "../core/configuration";
import type { ChatContext, UsageSnapshot, UsageWindow, WindowKind } from "../usage";
import { onPace } from "./pace";

export type Severity = "normal" | "warning" | "error";

const WINDOW_LABELS: Record<WindowKind, string> = { session: "5h", weekly: "7d" };

export interface ResolvedWindow extends UsageWindow {
  reset: boolean;
}

/**
 * A window past reset is stale: its recorded percentage no longer describes the current window.
 */
export function resolveWindows(snapshot: UsageSnapshot, now = new Date()): ResolvedWindow[] {
  return snapshot.windows.map((window) =>
    window.resetsAt && window.resetsAt.getTime() <= now.getTime()
      ? { ...window, usedPercent: 0, resetsAt: null, reset: true }
      : { ...window, reset: false },
  );
}

/**
 * Keeps only the windows of the named scope, case ignored, for the status bar; the tooltip still
 * lists every scope. The kept windows lose their name because the user chose that scope. A name no
 * window carries, such as after the agent renames its groups, keeps every window, so the item never
 * goes blank.
 */
export function onlyScope(snapshot: UsageSnapshot, name: string): UsageSnapshot {
  const wanted = name.toLowerCase();
  const windows: UsageWindow[] = [];
  for (const window of snapshot.windows) {
    if (window.label?.toLowerCase() === wanted) {
      windows.push({ ...window, label: null });
    }
  }
  return windows.length === 0 ? snapshot : { ...snapshot, windows };
}

function wholePercent(usedPercent: number, mode: PercentageMode): number {
  return Math.round(mode === "remaining" ? 100 - usedPercent : usedPercent);
}

export function formatPercent(usedPercent: number, mode: PercentageMode): string {
  return `${wholePercent(usedPercent, mode)}%`;
}

/** An icon id may hold no digits; see "Provider marks" in CONTRIBUTING. */
const DIGIT_NAMES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];

/**
 * The icon font has one bar per whole percentage, with the number in it, because a status item takes
 * only text and icons. `scripts/build-font.mjs` spells the same ids.
 */
function formatBar(usedPercent: number, mode: PercentageMode): string {
  const digits = String(wholePercent(usedPercent, mode)).split("");
  return `$(agent-usage-bar-meter-${digits.map((digit) => DIGIT_NAMES[Number(digit)]).join("-")})`;
}

export function formatRemaining(resetsAt: Date | null, now = new Date()): string | null {
  if (!resetsAt) {
    return null;
  }
  const totalMinutes = Math.floor((resetsAt.getTime() - now.getTime()) / 60_000);
  if (totalMinutes <= 0) {
    return "reset due";
  }
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export function formatPlan(plan: string): string {
  if (!/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/.test(plan)) {
    return plan;
  }
  return plan
    .split(/[_-]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Retry waits use a fixed clock time because changing countdown text rebuilds and closes an open
 * hover. No wait outlives an hour, so the date is unnecessary.
 */
export function formatMoment(moment: Date, locale?: string): string {
  return moment.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

export function formatAge(fetchedAt: Date, staleAfterMs: number, now = new Date()): string | null {
  const elapsed = now.getTime() - fetchedAt.getTime();
  if (elapsed < staleAfterMs) {
    return null;
  }
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) {
    return `${Math.max(1, minutes)}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

export function formatCount(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`;
  }
  return value >= 1_000 ? `${Math.round(value / 1_000)}K` : `${Math.round(value)}`;
}

/** The share of its window a chat's context fills, or null where the window is not recorded. */
export function contextPercent(context: ChatContext): number | null {
  return context.windowTokens ? Math.min(100, (context.tokens / context.windowTokens) * 100) : null;
}

/** A percentage as the status bar shows it: a number or a bar, of what is used or what is left. */
function formatShare(
  usedPercent: number,
  { percentageMode, showProgressBar }: ExtensionConfiguration,
): string {
  const percent = (showProgressBar ? formatBar : formatPercent)(usedPercent, percentageMode);
  return `${percent}${percentageMode === "remaining" ? " left" : ""}`;
}

/**
 * What the status text ends with for the chat's context: the share of the window where it is known,
 * otherwise the tokens. Empty where the settings keep it out of the status bar.
 */
export function buildContextText(
  context: ChatContext | null,
  configuration: ExtensionConfiguration,
): string {
  if (!context || configuration.chatContext !== "statusBar" || !configuration.showHistory) {
    return "";
  }
  const percent = contextPercent(context);
  return ` · ctx ${percent === null ? formatCount(context.tokens) : formatShare(percent, configuration)}`;
}

function formatWindow(
  window: UsageWindow,
  configuration: ExtensionConfiguration,
  now = new Date(),
  named = true,
): string {
  const remaining = formatRemaining(window.resetsAt, now);
  const scope = named && window.label ? ` ${window.label}` : "";
  return `${WINDOW_LABELS[window.kind]}${scope} ${formatShare(window.usedPercent, configuration)}${remaining ? ` (${remaining})` : ""}`;
}

/** A spent scope cannot change before it resets, so it shows only its reset countdown. */
function formatSpent(window: UsageWindow, now = new Date()): string {
  const remaining = formatRemaining(window.resetsAt, now);
  return `${WINDOW_LABELS[window.kind]} ${window.label} $(circle-slash)${remaining ? ` ${remaining}` : ""}`;
}

/**
 * Kinds made of two or more scopes that all stand at the same percentage and reset at the same time,
 * none of them spent. The name of the scope shown would then say nothing the number does not, and
 * its countdown and pace hold for every scope; the tooltip still names each.
 */
function uniformKinds(windows: readonly ResolvedWindow[]): Set<WindowKind> {
  const uniform = new Set<WindowKind>();
  for (const kind of new Set(windows.map((window) => window.kind))) {
    const ofKind = windows.filter((window) => window.kind === kind);
    const first = ofKind[0];
    if (
      first &&
      ofKind.length > 1 &&
      ofKind.every(
        (window) =>
          window.label &&
          window.usedPercent === first.usedPercent &&
          window.usedPercent < 100 &&
          window.resetsAt?.getTime() === first.resetsAt?.getTime() &&
          window.windowMinutes === first.windowMinutes,
      )
    ) {
      uniform.add(kind);
    }
  }
  return uniform;
}

/**
 * Ranks the scopes of each kind that has only scoped windows. Such scopes are separate allowances,
 * so the lead is the most used scope that is not spent; `sortWindows` put the most used first.
 * When every scope is spent, the one that resets first leads. `spent` holds the other spent scopes.
 */
function rankScopes(windows: ResolvedWindow[]): {
  leads: ResolvedWindow[];
  spent: ResolvedWindow[];
} {
  const whole = new Set(windows.filter((window) => !window.label).map((window) => window.kind));
  const resetTime = (window: ResolvedWindow): number =>
    window.resetsAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const leads: ResolvedWindow[] = [];
  const spent: ResolvedWindow[] = [];
  for (const kind of new Set(windows.map((window) => window.kind))) {
    if (whole.has(kind)) {
      continue;
    }
    const scopes = windows.filter((window) => window.kind === kind);
    const lead =
      scopes.find((window) => window.usedPercent < 100) ??
      scopes.toSorted((left, right) => resetTime(left) - resetTime(right))[0];
    if (!lead) {
      continue;
    }
    leads.push(lead);
    spent.push(...scopes.filter((window) => window !== lead && window.usedPercent >= 100));
  }
  return { leads, spent };
}

export function buildStatusText(
  snapshot: UsageSnapshot,
  configuration: ExtensionConfiguration,
  now = new Date(),
): string {
  const windows = resolveWindows(snapshot, now);
  const { leads, spent } = rankScopes(windows);
  const live = windows.filter((window) => !spent.includes(window));
  const primary = live[0];
  if (!primary) {
    return "--";
  }
  const prefix = windows.some((window) => window.reset) ? "~" : "";
  const loud = live.filter(
    (window) => severityFor(window, configuration, snapshot.fetchedAt) !== "normal",
  );
  // Full: showing every scope would make the item grow with the plan, so a scoped window is shown
  // only when it leads its kind or its severity is not normal. The tooltip lists them all.
  // Compact shows the first window, but switches to the window that causes the warning color, so
  // a highlighted item shows the reason. Using `severityFor` for both keeps the swap and the color
  // consistent.
  const uniform = uniformKinds(windows);
  const shown = (
    configuration.displayMode === "full"
      ? live.filter((window) => !window.label || leads.includes(window) || loud.includes(window))
      : [loud.toSorted((left, right) => right.usedPercent - left.usedPercent)[0] ?? primary]
  )
    // Equal groups would repeat one number, so their kind shows its lead alone, without a name.
    .filter((window) => !uniform.has(window.kind) || leads.includes(window));
  return (
    prefix +
    [
      ...shown.map((window) => formatWindow(window, configuration, now, !uniform.has(window.kind))),
      ...spent.map((window) => formatSpent(window, now)),
    ].join(" · ")
  );
}

/**
 * What a screen reader says for an item with progress bars, because VS Code would read the id of
 * each icon in place of its number. Undefined without bars, which leaves the label to VS Code.
 * `reading` is the snapshot, or the reason there is none.
 */
export function buildSpokenText(
  title: string,
  reading: UsageSnapshot | string,
  configuration: ExtensionConfiguration,
  age: string | null,
  context: ChatContext | null,
  now = new Date(),
): string | undefined {
  if (!configuration.showProgressBar) {
    return undefined;
  }
  const plain = { ...configuration, showProgressBar: false };
  const text =
    typeof reading === "string"
      ? reading
      : `${reading.blocked ? "blocked, " : ""}${buildStatusText(reading, plain, now).replaceAll("$(circle-slash)", "used up")}`;
  return `${title}: ${text}${age ? `, ${age}` : ""}${buildContextText(context, plain)}`;
}

/**
 * Shared by per-window tooltip bars and the worst-window status item so colors mean the same thing.
 * `asOf` is the reading timestamp rather than the clock, keeping any pace judgement aligned with the
 * percentage it is made about.
 */
export function severityFor(
  window: UsageWindow,
  configuration: ExtensionConfiguration,
  asOf: Date,
): Severity {
  if (window.usedPercent >= configuration.errorThreshold) {
    return "error";
  }
  if (window.usedPercent < configuration.warningThreshold) {
    return "normal";
  }
  // In `overPace` mode, usage that is not ahead of the window's elapsed time does not warn. The
  // error threshold above still applies at any pace.
  return configuration.warnWhen === "overPace" && onPace(window, asOf) ? "normal" : "warning";
}

const RANK: Record<Severity, number> = { normal: 0, warning: 1, error: 2 };

export function pickSeverity(
  snapshot: UsageSnapshot,
  configuration: ExtensionConfiguration,
  now = new Date(),
): Severity {
  // A blocked account is an error regardless of its percentages.
  if (snapshot.blocked) {
    return "error";
  }
  return resolveWindows(snapshot, now)
    .map((window) => severityFor(window, configuration, snapshot.fetchedAt))
    .reduce<Severity>((worst, next) => (RANK[next] > RANK[worst] ? next : worst), "normal");
}
