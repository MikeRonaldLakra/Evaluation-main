export type SearchStepDirection = 'next' | 'prev';

/** Computes the next active match index and whether another search page must be fetched first. */
export const stepMatchIndex = (
	currentIndex: number,
	totalLoaded: number,
	hasMore: boolean,
	direction: SearchStepDirection
): { nextIndex: number; shouldLoadMore: boolean } => {
	if (totalLoaded <= 0) return { nextIndex: -1, shouldLoadMore: false };
	if (direction === 'next') {
		if (currentIndex + 1 < totalLoaded) return { nextIndex: currentIndex + 1, shouldLoadMore: false };
		if (hasMore) return { nextIndex: currentIndex, shouldLoadMore: true };
		return { nextIndex: 0, shouldLoadMore: false };
	}
	if (currentIndex > 0) return { nextIndex: currentIndex - 1, shouldLoadMore: false };
	if (!hasMore) return { nextIndex: totalLoaded - 1, shouldLoadMore: false };
	return { nextIndex: 0, shouldLoadMore: false };
};
