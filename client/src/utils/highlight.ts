export interface TextSegment {
	text: string;
	match: boolean;
}

export const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Splits text into plain and matched segments for safe <mark> rendering without innerHTML. */
export const splitHighlight = (text: string, query?: string): TextSegment[] => {
	const q = query?.trim();
	if (!q || !text) return [{ text, match: false }];
	const regex = new RegExp(`(${escapeRegExp(q)})`, 'gi');
	const parts = text.split(regex);
	return parts
		.map((part, idx) => ({
			text: part,
			// String.split with a capturing group puts matches at odd indices
			match: idx % 2 === 1,
		}))
		.filter((seg) => seg.text.length > 0);
};
