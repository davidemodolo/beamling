export const EXPRESSIONS = ["neutral", "happy", "curious", "focused", "sleepy", "confused", "sad"] as const;
export type Expression = (typeof EXPRESSIONS)[number];
export const isExpression = (value: unknown): value is Expression => EXPRESSIONS.includes(value as Expression);

/** What Beamling is doing, independent of how it feels. */
export const ACTIVITIES = ["idle", "thinking", "searching", "reading", "writing"] as const;
export type Activity = (typeof ACTIVITIES)[number];
export const isActivity = (value: unknown): value is Activity => ACTIVITIES.includes(value as Activity);
