import { splitHighlight } from '~/utils/highlight';
import { splitLinks } from '~/utils/links';

interface LinkifiedTextProps {
	text: string;
	className?: string;
	highlightQuery?: string;
	isActiveMatch?: boolean;
}

const renderHighlighted = (text: string, highlightQuery?: string, isActiveMatch?: boolean) => {
	const segments = splitHighlight(text, highlightQuery);
	if (segments.length === 1 && !segments[0].match) return text;
	const markClass = isActiveMatch ? 'rounded-sm bg-amber-300 px-0.5 text-gray-900' : 'rounded-sm bg-yellow-200 px-0.5 text-gray-900';
	return segments.map((seg, idx) =>
		seg.match ? (
			<mark key={idx} className={markClass}>
				{seg.text}
			</mark>
		) : (
			<span key={idx}>{seg.text}</span>
		)
	);
};

/** Message text with its links clickable (opens in a new tab) and optional search-match highlighting */
const LinkifiedText = ({ text, className, highlightQuery, isActiveMatch }: LinkifiedTextProps) => (
	<span className={className}>
		{splitLinks(text).map((part, i) =>
			part.href ? (
				<a
					key={i}
					href={part.href}
					target='_blank'
					rel='noopener noreferrer'
					className='text-blue-600 underline underline-offset-2 break-all hover:text-blue-800'
					onClick={(e) => e.stopPropagation()}
				>
					{renderHighlighted(part.text, highlightQuery, isActiveMatch)}
				</a>
			) : (
				<span key={i}>{renderHighlighted(part.text, highlightQuery, isActiveMatch)}</span>
			)
		)}
	</span>
);

export default LinkifiedText;
