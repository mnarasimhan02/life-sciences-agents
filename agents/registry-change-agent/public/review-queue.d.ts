import type { Report, FieldDifference } from "../src/types.ts";
export function reviewQueue(report: Report): Array<{
  id: string;
  title: string;
  items: FieldDifference[];
  action: string;
  summary: string;
}>;
export type Highlight = { text: string; changed: boolean };
export function highlightedDifference(
  before: unknown,
  after: unknown,
): { before: Highlight[]; after: Highlight[]; limited: boolean };
export function changedPassages(
  tokens: Highlight[],
  radius?: number,
): Highlight[];

export function appendHighlighted(
  document: { createElement(tag: string): { textContent: string | null } },
  parent: { append(element: unknown): void },
  tokens: Highlight[],
): void;
