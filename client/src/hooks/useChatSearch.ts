import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '~/lib/api';
import type { Message } from '~/types';
import { stepMatchIndex } from '~/utils/search';

const SEARCH_DEBOUNCE_MS = 250;
const SEARCH_PAGE_SIZE = 20;

interface SearchResponse {
	messages: Message[];
	total: number;
	hasMore: boolean;
}

/**
 * In-chat message search with debounced querying, cursor pagination (`before`), and match stepping.
 */
export const useChatSearch = (chatId: string) => {
	const [isOpen, setIsOpen] = useState(false);
	const [query, setQuery] = useState('');
	const [debouncedQuery, setDebouncedQuery] = useState('');
	const [matches, setMatches] = useState<Message[]>([]);
	const [total, setTotal] = useState(0);
	const [hasMore, setHasMore] = useState(false);
	const [activeIndex, setActiveIndex] = useState(-1);
	const [searching, setSearching] = useState(false);
	const requestSeq = useRef(0);

	const resetResults = useCallback(() => {
		setMatches([]);
		setTotal(0);
		setHasMore(false);
		setActiveIndex(-1);
	}, []);

	// Reset search whenever the user switches to a different chat
	useEffect(() => {
		requestSeq.current += 1;
		setIsOpen(false);
		setQuery('');
		setDebouncedQuery('');
		resetResults();
	}, [chatId, resetResults]);

	// Debounce query input
	useEffect(() => {
		const trimmed = query.trim();
		if (!trimmed) {
			setDebouncedQuery('');
			resetResults();
			return;
		}
		const timer = setTimeout(() => setDebouncedQuery(trimmed), SEARCH_DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [query, resetResults]);

	// Fetch first page whenever debouncedQuery changes
	useEffect(() => {
		if (!isOpen || !debouncedQuery) return;
		const seq = ++requestSeq.current;
		setSearching(true);
		api
			.get<SearchResponse>(`/messages/${chatId}/search`, {
				params: { q: debouncedQuery, limit: SEARCH_PAGE_SIZE },
			})
			.then(({ data }) => {
				if (seq !== requestSeq.current) return;
				setMatches(data.messages);
				setTotal(data.total);
				setHasMore(data.hasMore);
				setActiveIndex(data.messages.length > 0 ? 0 : -1);
			})
			.catch(() => {
				if (seq !== requestSeq.current) return;
				resetResults();
			})
			.finally(() => {
				if (seq === requestSeq.current) setSearching(false);
			});
	}, [chatId, isOpen, debouncedQuery, resetResults]);

	const loadMore = useCallback(async () => {
		if (!hasMore || searching || matches.length === 0 || !debouncedQuery) return false;
		const cursor = matches[matches.length - 1]._id;
		const seq = ++requestSeq.current;
		setSearching(true);
		try {
			const { data } = await api.get<SearchResponse>(`/messages/${chatId}/search`, {
				params: { q: debouncedQuery, limit: SEARCH_PAGE_SIZE, before: cursor },
			});
			if (seq !== requestSeq.current) return false;
			setMatches((prev) => {
				const seen = new Set(prev.map((m) => m._id));
				return [...prev, ...data.messages.filter((m) => !seen.has(m._id))];
			});
			setTotal(data.total);
			setHasMore(data.hasMore);
			return data.messages.length > 0;
		} catch {
			return false;
		} finally {
			if (seq === requestSeq.current) setSearching(false);
		}
	}, [chatId, debouncedQuery, hasMore, matches, searching]);

	const nextMatch = useCallback(async () => {
		const { nextIndex, shouldLoadMore } = stepMatchIndex(activeIndex, matches.length, hasMore, 'next');
		if (shouldLoadMore) {
			const loaded = await loadMore();
			if (loaded) setActiveIndex((prev) => prev + 1);
			return;
		}
		if (nextIndex !== -1) setActiveIndex(nextIndex);
	}, [activeIndex, matches.length, hasMore, loadMore]);

	const prevMatch = useCallback(() => {
		const { nextIndex } = stepMatchIndex(activeIndex, matches.length, hasMore, 'prev');
		if (nextIndex !== -1) setActiveIndex(nextIndex);
	}, [activeIndex, matches.length, hasMore]);

	const open = useCallback(() => setIsOpen(true), []);

	const close = useCallback(() => {
		requestSeq.current += 1;
		setIsOpen(false);
		setQuery('');
		setDebouncedQuery('');
		resetResults();
	}, [resetResults]);

	const activeMatch = activeIndex >= 0 && activeIndex < matches.length ? matches[activeIndex] : null;

	return {
		isOpen,
		query,
		setQuery,
		debouncedQuery,
		matches,
		total,
		activeIndex,
		activeMatch,
		searching,
		open,
		close,
		nextMatch,
		prevMatch,
	};
};
