export function plainText(value: unknown): string;
export function displayValue(value: unknown): string;
export function readableDate(value: string | null | undefined): string;

export function enteredStudyId(goal: unknown): string | null;
export function assertRequestedStudy(goal: unknown, report: {nctId: string | null; sources: {nctId: string}[]}): void;
