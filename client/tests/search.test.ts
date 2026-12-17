import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { splitHighlight } from '../src/utils/highlight.ts';
import { splitLinks } from '../src/utils/links.ts';
import { mergeMessages } from '../src/utils/messages.ts';
import { stepMatchIndex } from '../src/utils/search.ts';
import type { Message } from '../src/types.ts';

describe('splitHighlight', () => {
	it('highlights case-insensitive matches including at index 0', () => {
		const segs = splitHighlight('Hello world, HELLO again', 'hello');
		assert.deepEqual(segs, [
			{ text: 'Hello', match: true },
			{ text: ' world, ', match: false },
			{ text: 'HELLO', match: true },
			{ text: ' again', match: false },
		]);
	});

	it('escapes regex special characters safely', () => {
		const segs = splitHighlight('Use C++ and user.name? today', 'C++');
		assert.deepEqual(segs, [
			{ text: 'Use ', match: false },
			{ text: 'C++', match: true },
			{ text: ' and user.name? today', match: false },
		]);

		const dotQ = splitHighlight('Check user.name? now', 'user.name?');
		assert.deepEqual(segsToMatches(dotQ), ['user.name?']);
	});

	it('returns unhighlighted segment when query is empty and preserves XSS strings as plain text', () => {
		const payload = '<script>alert("xss")</script>';
		assert.deepEqual(splitHighlight(payload, ''), [{ text: payload, match: false }]);
		assert.deepEqual(splitHighlight(payload, 'alert'), [
			{ text: '<script>', match: false },
			{ text: 'alert', match: true },
			{ text: '("xss")</script>', match: false },
		]);
	});
});

function segsToMatches(segs: { text: string; match: boolean }[]) {
	return segs.filter((s) => s.match).map((s) => s.text);
}

describe('stepMatchIndex', () => {
	it('steps forward and requests more when reaching the end of a partial page', () => {
		assert.deepEqual(stepMatchIndex(0, 3, true, 'next'), { nextIndex: 1, shouldLoadMore: false });
		assert.deepEqual(stepMatchIndex(1, 3, true, 'next'), { nextIndex: 2, shouldLoadMore: false });
		assert.deepEqual(stepMatchIndex(2, 3, true, 'next'), { nextIndex: 2, shouldLoadMore: true });
	});

	it('wraps around when all matches are loaded', () => {
		assert.deepEqual(stepMatchIndex(2, 3, false, 'next'), { nextIndex: 0, shouldLoadMore: false });
		assert.deepEqual(stepMatchIndex(0, 3, false, 'prev'), { nextIndex: 2, shouldLoadMore: false });
		assert.deepEqual(stepMatchIndex(2, 3, false, 'prev'), { nextIndex: 1, shouldLoadMore: false });
	});

	it('handles empty results and clamped prev when more pages exist', () => {
		assert.deepEqual(stepMatchIndex(-1, 0, false, 'next'), { nextIndex: -1, shouldLoadMore: false });
		assert.deepEqual(stepMatchIndex(0, 3, true, 'prev'), { nextIndex: 0, shouldLoadMore: false });
	});
});

describe('mergeMessages on jump-context loading', () => {
	const makeMsg = (id: string, ts: number, status: Message['status']): Message => ({
		_id: id,
		chat: 'chat1',
		sender: 'u1',
		content: `msg ${id}`,
		status,
		createdAt: new Date(ts).toISOString(),
	});

	it('merges older context window into timeline chronologically without duplicates or status regression', () => {
		const current = [makeMsg('m10', 10_000, 'read'), makeMsg('m11', 11_000, 'delivered')];
		const jumpedContext = [
			makeMsg('m1', 1_000, 'read'),
			makeMsg('m2', 2_000, 'read'),
			makeMsg('m10', 10_000, 'sent'), // stale status should NOT regress 'read'
			makeMsg('m11', 11_000, 'sent'), // stale status should NOT regress 'delivered'
		];
		const merged = mergeMessages(current, jumpedContext);
		assert.deepEqual(
			merged.map((m) => m._id),
			['m1', 'm2', 'm10', 'm11']
		);
		assert.equal(merged.find((m) => m._id === 'm10')?.status, 'read');
		assert.equal(merged.find((m) => m._id === 'm11')?.status, 'delivered');
	});
});

describe('link detection with highlighting', () => {
	it('keeps URL links intact while allowing substring highlight inside link text', () => {
		const parts = splitLinks('See https://example.com/alpha and alpha notes');
		assert.equal(parts.length, 3);
		assert.equal(parts[1].href, 'https://example.com/alpha');
		assert.deepEqual(segsToMatches(splitHighlight(parts[1].text, 'alpha')), ['alpha']);
		assert.deepEqual(segsToMatches(splitHighlight(parts[2].text, 'alpha')), ['alpha']);
	});
});
