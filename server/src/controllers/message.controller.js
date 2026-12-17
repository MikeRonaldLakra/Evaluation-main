const Message = require('../models/message.model');
const asyncHandler = require('../utils/asyncHandler');
const HttpError = require('../utils/httpError');
const { isId, requireChatFor, requireChatParticipant } = require('../utils/chatAccess');
const { toMessageDto } = require('../utils/messageDto');
const { kindOfMime } = require('../middleware/upload');
const { createMessage, advanceStatus } = require('../services/messageService');

const DEFAULT_LIMIT = 50;
const DEFAULT_SEARCH_LIMIT = 20;
const MAX_LIMIT = 100;

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/messages/:chatId?limit=50&before=<messageId>
// Returns one page of messages, oldest first. `before` is the id of the oldest message you already have: pass it to get
// the page before that one. `hasMore` says if there are older messages still.
const listMessages = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);

	const filter = { chat: chat._id };
	if (req.query.before) {
		const cursor = await Message.findOne({ _id: req.query.before, chat: chat._id }, { createdAt: 1 }).lean();
		if (!cursor) throw new HttpError(400, 'Unknown "before" message');
		filter.$or = [{ createdAt: { $lt: cursor.createdAt } }, { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }];
	}
	const page = await Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean();
	const hasMore = page.length > limit;
	const messages = page.slice(0, limit).reverse().map(toMessageDto);
	res.json({ success: true, messages, hasMore });
});

// PUT /api/messages/read/:chatId: I opened the chat, so everything the other person sent is read
const markChatRead = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	const updated = await advanceStatus({ chatId: chat._id, receiverId: req.user._id, status: 'read' });
	res.json({ success: true, updated: updated.length });
});

// POST /api/messages/attachments (multipart: chatId, content?, id?, files[])
const sendAttachments = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.body.chatId, req.user._id);
	const files = req.files || [];
	if (!files.length) throw new HttpError(400, 'Please choose at least one file');
	const attachments = files.map((f) => ({
		url: `/uploads/${f.filename}`,
		name: f.originalname,
		kind: kindOfMime(f.mimetype),
		mimetype: f.mimetype,
		size: f.size,
	}));
	const { dto } = await createMessage({
		chat,
		senderId: req.user._id,
		id: req.body.id,
		content: String(req.body.content || '').trim().slice(0, 4000),
		attachments,
	});
	res.status(201).json({ success: true, message: dto });
});

// GET /api/messages/:chatId/search?q=&limit=20&before=<messageId>
// Case-insensitive substring search within a chat, newest match first, with cursor pagination and total count.
const searchMessages = asyncHandler(async (req, res) => {
	const chat = await requireChatParticipant(req.params.chatId, req.user._id);
	const q = String(req.query.q || '').trim();
	if (!q) {
		return res.json({ success: true, messages: [], total: 0, hasMore: false });
	}
	const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || DEFAULT_SEARCH_LIMIT, 1), MAX_LIMIT);
	const regex = new RegExp(escapeRegex(q), 'i');
	const baseFilter = { chat: chat._id, content: regex };
	const filter = { ...baseFilter };

	if (req.query.before) {
		if (!isId(req.query.before)) throw new HttpError(400, 'Unknown "before" message');
		const cursor = await Message.findOne({ _id: req.query.before, chat: chat._id }, { createdAt: 1 }).lean();
		if (!cursor) throw new HttpError(400, 'Unknown "before" message');
		filter.$or = [{ createdAt: { $lt: cursor.createdAt } }, { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }];
	}

	const [total, page] = await Promise.all([
		Message.countDocuments(baseFilter),
		Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean(),
	]);
	const hasMore = page.length > limit;
	const messages = page.slice(0, limit).map(toMessageDto);
	res.json({ success: true, messages, total, hasMore });
});

// GET /api/messages/:chatId/context?messageId=<id>&limit=50
// Returns a window of messages surrounding `messageId` (oldest first) so jumping to an older unloaded message loads its context.
const getMessageContext = asyncHandler(async (req, res) => {
	const chat = await requireChatParticipant(req.params.chatId, req.user._id);
	const messageId = String(req.query.messageId || '');
	if (!isId(messageId)) throw new HttpError(400, 'Invalid messageId');
	const target = await Message.findOne({ _id: messageId, chat: chat._id }).lean();
	if (!target) throw new HttpError(404, 'Message not found');

	const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
	const half = Math.floor(limit / 2);

	const olderFilter = {
		chat: chat._id,
		$or: [{ createdAt: { $lt: target.createdAt } }, { createdAt: target.createdAt, _id: { $lt: target._id } }],
	};
	const olderPage = await Message.find(olderFilter).sort({ createdAt: -1, _id: -1 }).limit(half + 1).lean();
	const hasMoreOlder = olderPage.length > half;
	const older = olderPage.slice(0, half).reverse();

	const newerLimit = Math.max(limit - older.length - 1, 0);
	const newerFilter = {
		chat: chat._id,
		$or: [{ createdAt: { $gt: target.createdAt } }, { createdAt: target.createdAt, _id: { $gt: target._id } }],
	};
	const newerPage = newerLimit > 0 ? await Message.find(newerFilter).sort({ createdAt: 1, _id: 1 }).limit(newerLimit + 1).lean() : [];
	const hasMoreNewer = newerPage.length > newerLimit;
	const newer = newerPage.slice(0, newerLimit);

	const messages = [...older, target, ...newer].map(toMessageDto);
	res.json({ success: true, messages, hasMoreOlder, hasMoreNewer });
});

module.exports = { listMessages, markChatRead, sendAttachments, searchMessages, getMessageContext };
