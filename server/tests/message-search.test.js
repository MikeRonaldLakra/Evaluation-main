const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Message = require('../src/models/message.model');
const { startTestServer } = require('./helpers');

let t, ann, bob, cat, chatId;
const seededMessages = [];

const oid = (n) => `65f10000000000000000${String(n).padStart(4, '0')}`;

before(async () => {
	t = await startTestServer();
	[ann, bob, cat] = [await t.register('Ann'), await t.register('Bob'), await t.register('Cat')];
	const chatRes = await t.api('POST', '/chats', { token: ann.token, body: { userId: bob.user._id } });
	chatId = chatRes.body.chat._id;

	// Seed 15 messages with explicit timestamps so ordering is deterministic
	const base = Date.now() - 60_000;
	const docs = [
		{ _id: oid(1), content: 'Project kickoff meeting notes', createdAt: new Date(base + 1000) },
		{ _id: oid(2), content: 'alpha version deployed', createdAt: new Date(base + 2000) },
		{ _id: oid(3), content: 'Check C++ parser edge case', createdAt: new Date(base + 3000) },
		{ _id: oid(4), content: 'alpha bug in login', createdAt: new Date(base + 4000) },
		{ _id: oid(5), content: 'What about user.name? check regex', createdAt: new Date(base + 5000) },
		{ _id: oid(6), content: 'ALPHA release candidate 1', createdAt: new Date(base + 6000) },
		{ _id: oid(7), content: 'Unrelated lunch message', createdAt: new Date(base + 7000) },
		{ _id: oid(8), content: 'alpha release candidate 2', createdAt: new Date(base + 8000) },
		{ _id: oid(9), content: 'Bracket [test](1) syntax', createdAt: new Date(base + 9000) },
		{ _id: oid(10), content: 'Alpha final signoff', createdAt: new Date(base + 10000) },
		{ _id: oid(11), content: 'Post launch monitoring', createdAt: new Date(base + 11000) },
		{ _id: oid(12), content: 'Latest alpha patch', createdAt: new Date(base + 12000) },
	];

	for (const doc of docs) {
		const created = await Message.create({
			_id: new mongoose.Types.ObjectId(doc._id),
			chat: chatId,
			sender: ann.user._id,
			content: doc.content,
			createdAt: doc.createdAt,
			updatedAt: doc.createdAt,
		});
		seededMessages.push(created);
	}
});

after(() => t.stop());

test('Message schema defines compound index on chat + content', () => {
	const indexes = Message.schema.indexes();
	const hasChatContentIndex = indexes.some(([fields]) => fields.chat === 1 && fields.content === 1);
	assert.equal(hasChatContentIndex, true);
});

test('non-participants receive 403 on search and context endpoints', async () => {
	const searchRes = await t.api('GET', `/messages/${chatId}/search?q=alpha`, { token: cat.token });
	assert.equal(searchRes.status, 403);

	const contextRes = await t.api('GET', `/messages/${chatId}/context?messageId=${oid(1)}`, { token: cat.token });
	assert.equal(contextRes.status, 403);

	const missingChatId = '65f999999999999999999999';
	assert.equal((await t.api('GET', `/messages/${missingChatId}/search?q=alpha`, { token: ann.token })).status, 404);
	assert.equal((await t.api('GET', '/messages/not-an-id/search?q=alpha', { token: ann.token })).status, 400);
});

test('empty query returns empty result set with total 0', async () => {
	const res = await t.api('GET', `/messages/${chatId}/search?q=%20%20`, { token: ann.token });
	assert.equal(res.status, 200);
	assert.deepEqual(res.body.messages, []);
	assert.equal(res.body.total, 0);
	assert.equal(res.body.hasMore, false);
});

test('search is case-insensitive and paginates with before cursor and total count', async () => {
	// 6 messages match "alpha" (ids 2, 4, 6, 8, 10, 12), newest first: 12, 10, 8, 6, 4, 2
	const page1 = await t.api('GET', `/messages/${chatId}/search?q=ALPHA&limit=2`, { token: bob.token });
	assert.equal(page1.status, 200);
	assert.equal(page1.body.total, 6);
	assert.equal(page1.body.hasMore, true);
	assert.deepEqual(
		page1.body.messages.map((m) => m._id),
		[oid(12), oid(10)]
	);

	const cursor1 = page1.body.messages[page1.body.messages.length - 1]._id;
	const page2 = await t.api('GET', `/messages/${chatId}/search?q=alpha&limit=2&before=${cursor1}`, { token: bob.token });
	assert.equal(page2.status, 200);
	assert.equal(page2.body.total, 6);
	assert.equal(page2.body.hasMore, true);
	assert.deepEqual(
		page2.body.messages.map((m) => m._id),
		[oid(8), oid(6)]
	);

	const cursor2 = page2.body.messages[page2.body.messages.length - 1]._id;
	const page3 = await t.api('GET', `/messages/${chatId}/search?q=alpha&limit=2&before=${cursor2}`, { token: bob.token });
	assert.equal(page3.status, 200);
	assert.equal(page3.body.total, 6);
	assert.equal(page3.body.hasMore, false);
	assert.deepEqual(
		page3.body.messages.map((m) => m._id),
		[oid(4), oid(2)]
	);

	const badCursor = await t.api('GET', `/messages/${chatId}/search?q=alpha&before=invalid`, { token: bob.token });
	assert.equal(badCursor.status, 400);
});

test('search safely escapes regex special characters', async () => {
	const cpp = await t.api('GET', `/messages/${chatId}/search?q=${encodeURIComponent('C++')}`, { token: ann.token });
	assert.equal(cpp.status, 200);
	assert.equal(cpp.body.total, 1);
	assert.equal(cpp.body.messages[0]._id, oid(3));

	const dotQ = await t.api('GET', `/messages/${chatId}/search?q=${encodeURIComponent('user.name?')}`, { token: ann.token });
	assert.equal(dotQ.status, 200);
	assert.equal(dotQ.body.total, 1);
	assert.equal(dotQ.body.messages[0]._id, oid(5));

	const bracket = await t.api('GET', `/messages/${chatId}/search?q=${encodeURIComponent('[test](1)')}`, { token: ann.token });
	assert.equal(bracket.status, 200);
	assert.equal(bracket.body.total, 1);
	assert.equal(bracket.body.messages[0]._id, oid(9));
});

test('context endpoint loads surrounding older and newer messages around target messageId', async () => {
	// Target oid(5) with limit=5 -> half=2 older (3, 4), target (5), 2 newer (6, 7)
	const ctx = await t.api('GET', `/messages/${chatId}/context?messageId=${oid(5)}&limit=5`, { token: bob.token });
	assert.equal(ctx.status, 200);
	assert.deepEqual(
		ctx.body.messages.map((m) => m._id),
		[oid(3), oid(4), oid(5), oid(6), oid(7)]
	);
	assert.equal(ctx.body.hasMoreOlder, true);
	assert.equal(ctx.body.hasMoreNewer, true);

	// Target oid(1) (the very first message) -> no older messages
	const firstCtx = await t.api('GET', `/messages/${chatId}/context?messageId=${oid(1)}&limit=4`, { token: ann.token });
	assert.equal(firstCtx.status, 200);
	assert.equal(firstCtx.body.messages[0]._id, oid(1));
	assert.equal(firstCtx.body.hasMoreOlder, false);
	assert.equal(firstCtx.body.hasMoreNewer, true);

	// Invalid or missing messageId
	assert.equal((await t.api('GET', `/messages/${chatId}/context?messageId=bad`, { token: ann.token })).status, 400);
	assert.equal((await t.api('GET', `/messages/${chatId}/context?messageId=${oid(999)}`, { token: ann.token })).status, 404);
});
