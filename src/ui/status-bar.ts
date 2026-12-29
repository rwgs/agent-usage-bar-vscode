import * as vscode from "vscode";
import { providerLabel, type ExtensionConfiguration } from "../core/configuration";
import type { DailyTotals } from "../history/history";
import {
  PROVIDER_NAMES,
  STALE_AFTER_MS,
  type ChatContext,
  type ProviderId,
  type ProviderView,
} from "../usage";
import {
  buildSpokenText,
  buildStatusText,
  formatAge,
  formatContext,
  onlyScope,
  pickSeverity,
  type Severity,
} from "./formatting";
import { buildMessageTooltip, buildTooltip } from "./tooltip";

/**
 * Priorities just above the commonly used 100 keep the provider items adjacent when possible;
 * VS Code offers no grouping API.
 *
 * Tooltip icons use lifted font variants because Markdown baseline alignment places the status-bar
 * glyphs too low and the sanitizer disallows vertical positioning.
 */
const PROVIDERS: Record<ProviderId, { icon: string; hoverIcon: string; priority: number }> = {
  claude: {
    icon: "agent-usage-bar-claude",
    hoverIcon: "agent-usage-bar-claude-hover",
    priority: 100.02,
  },
  codex: {
    icon: "agent-usage-bar-codex",
    hoverIcon: "agent-usage-bar-codex-hover",
    priority: 100.01,
  },
  antigravity: {
    icon: "agent-usage-bar-antigravity",
    hoverIcon: "agent-usage-bar-antigravity-hover",
    priority: 100.005,
  },
};

function title(provider: ProviderId): string {
  return `${PROVIDER_NAMES[provider]} usage`;
}

function prefix(provider: ProviderId, configuration: ExtensionConfiguration): string {
  return providerLabel(configuration, provider) || `$(${PROVIDERS[provider].icon})`;
}

const BACKGROUNDS: Record<Severity, vscode.ThemeColor | undefined> = {
  normal: undefined,
  warning: new vscode.ThemeColor("statusBarItem.warningBackground"),
  error: new vscode.ThemeColor("statusBarItem.errorBackground"),
};

export function createStatusBarItem(provider: ProviderId): vscode.StatusBarItem {
  const item = vscode.window.createStatusBarItem(
    `agentUsageBar.${provider}`,
    vscode.StatusBarAlignment.Right,
    PROVIDERS[provider].priority,
  );
  item.name = title(provider);
  item.command = "agentUsageBar.openMenu";
  return item;
}

export function showLoading(
  item: vscode.StatusBarItem,
  provider: ProviderId,
  configuration: ExtensionConfiguration,
): void {
  draw(item, {
    text: `${prefix(provider, configuration)} $(loading~spin)`,
    tooltip: buildMessageTooltip(title(provider), PROVIDERS[provider].hoverIcon, "Reading usage…"),
    background: undefined,
    spoken: undefined,
  });
}

export function renderStatusBarItem(
  item: vscode.StatusBarItem,
  provider: ProviderId,
  view: ProviderView,
  configuration: ExtensionConfiguration,
  history: DailyTotals | null = null,
  context: ChatContext | null = null,
  now = new Date(),
): void {
  const { hoverIcon } = PROVIDERS[provider];
  const mark = prefix(provider, configuration);
  const { snapshot } = view;
  // The chat's context is local, so it is shown whether or not the account could be read. It goes
  // after the age mark, which belongs to the usage reading, not to the chat.
  const chat =
    context && configuration.chatContext === "statusBar" && configuration.showHistory
      ? ` · ${formatContext(context, configuration.percentageMode)}`
      : "";
  if (!snapshot) {
    draw(item, {
      text: `${mark} --${chat}`,
      tooltip: buildMessageTooltip(
        title(provider),
        hoverIcon,
        view.message ?? "No reading yet.",
        context,
        configuration,
      ),
      background: undefined,
      spoken: undefined,
    });
    return;
  }
  const age = formatAge(snapshot.fetchedAt, STALE_AFTER_MS, now);
  // A literal codicon, never the provider's own text, so that text cannot alter the item.
  const blocked = snapshot.blocked ? "$(error) " : "";
  const group = provider === "antigravity" ? configuration.antigravityStatusBarGroup : "";
  // The chosen group alone decides the item's text and color; the tooltip still shows every group.
  const shown = group ? onlyScope(snapshot, group) : snapshot;
  const spoken = buildSpokenText(title(provider), shown, configuration, age, now);
  draw(item, {
    text: `${mark} ${blocked}${buildStatusText(shown, configuration, now)}${age ? " $(history)" : ""}${chat}`,
    tooltip: buildTooltip(
      title(provider),
      hoverIcon,
      snapshot,
      configuration,
      view.message === null ? null : { message: view.message, verbatim: view.verbatim },
      age,
      now,
      history,
      context,
    ),
    background: BACKGROUNDS[pickSeverity(shown, configuration, now)],
    spoken: spoken && `${spoken}${chat}`,
  });
}

interface Drawn {
  text: string;
  tooltip: string;
  background: vscode.ThemeColor | undefined;
  /** Replaces the label VS Code derives for a screen reader. Undefined keeps that label. */
  spoken: string | undefined;
}

const drawn = new WeakMap<vscode.StatusBarItem, Drawn>();

/**
 * Updating any item property rebuilds and closes an open hover. Cache the last drawing because the
 * frequent countdown tick usually produces identical output.
 */
function draw(item: vscode.StatusBarItem, next: Drawn): void {
  const previous = drawn.get(item);
  if (
    previous &&
    previous.text === next.text &&
    previous.tooltip === next.tooltip &&
    previous.background === next.background &&
    previous.spoken === next.spoken
  ) {
    return;
  }
  drawn.set(item, next);
  item.text = next.text;
  item.tooltip = markdown(next.tooltip);
  item.backgroundColor = next.background;
  item.accessibilityInformation = next.spoken === undefined ? undefined : { label: next.spoken };
  item.show();
}

export function hideStatusBarItem(item: vscode.StatusBarItem): void {
  drawn.delete(item);
  item.hide();
}

/**
 * Trusted Markdown is required for command links, HTML, and theme icons. `tooltip.ts` escapes all
 * provider values before they reach this boundary, so only extension-authored commands remain.
 * Using a fresh `{ enabledCommands }` object would also defeat tooltip equality and close the hover
 * on redraw.
 */
function markdown(value: string): vscode.MarkdownString {
  const tooltip = new vscode.MarkdownString(value);
  tooltip.isTrusted = true;
  tooltip.supportHtml = true;
  tooltip.supportThemeIcons = true;
  return tooltip;
}
