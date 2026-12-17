import { Check, CheckCheck, Clock } from 'lucide-react';
import LinkifiedText from '~/components/LinkifiedText';
import RenderAttachment from '~/components/RenderAttachment';
import { fileUrl } from '~/lib/api';
import type { Message } from '~/types';
import { fileFormat } from '~/utils/files';
import { formatClock } from '~/utils/format';

interface MessageBubbleProps {
	msg: Message;
	isUserMessage: boolean;
	continuesGroup: boolean;
	highlightQuery?: string;
	isActiveMatch?: boolean;
	onRetry: (id: string) => void;
	registerRef?: (id: string, el: HTMLDivElement | null) => void;
}

/** One message bubble with optional tail, attachments, linkified/highlighted text, and delivery ticks */
export const MessageBubble = ({
	msg,
	isUserMessage,
	continuesGroup,
	highlightQuery,
	isActiveMatch,
	onRetry,
	registerRef,
}: MessageBubbleProps) => {
	const showTail = !continuesGroup;
	return (
		<div
			ref={(el) => registerRef?.(msg._id, el)}
			data-message-id={msg._id}
			className={`flex ${isUserMessage ? 'justify-end' : 'justify-start'} ${continuesGroup ? '!mt-1' : ''}`}
		>
			<div
				className={`relative max-w-[85%] rounded-xl border px-4 py-3 shadow-sm transition-shadow lg:max-w-2xl ${
					isUserMessage ? 'border-[#FFE1FE] bg-[#FFE1FE] text-black' : 'border-gray-200 bg-white text-gray-900'
				} ${showTail ? (isUserMessage ? 'rounded-tr-none' : 'rounded-tl-none') : ''} ${
					isActiveMatch ? 'ring-2 ring-purple-500 ring-offset-1' : ''
				}`}
			>
				{/* Pointed tail at the top corner on the sender's side: 8 px stick out into the list's padding and 2 px lie over the bubble's border */}
				{showTail &&
					(isUserMessage ? (
						<svg aria-hidden width='10' height='12' viewBox='0 0 10 12' className='pointer-events-none absolute' style={{ top: -1, right: -9 }}>
							<path d='M0 0 H10 L2 12 H0 Z' fill='#FFE1FE' />
						</svg>
					) : (
						<svg aria-hidden width='10' height='12' viewBox='0 0 10 12' className='pointer-events-none absolute' style={{ top: -1, left: -9 }}>
							<path d='M10 0 H0 L8 12 H10 Z' fill='#FFFFFF' />
							{/* the bubble's grey border, continued around the tail */}
							<path d='M10 0.5 H0.9 L8.5 12' fill='none' stroke='#E5E7EB' strokeWidth='1' />
						</svg>
					))}
				{msg.attachments?.map((attachment, index) => (
					<div className='mb-2 max-w-[100%]' key={index}>
						<RenderAttachment file={fileFormat(attachment.url, attachment.kind)} url={fileUrl(attachment.url)} name={attachment.name} />
					</div>
				))}
				{/* A very long word (or link) breaks inside the bubble instead of running out of it */}
				{msg.content && (
					<LinkifiedText
						className='whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere] sm:text-base'
						text={msg.content.trim()}
						highlightQuery={highlightQuery}
						isActiveMatch={isActiveMatch}
					/>
				)}
				<p className={`mt-1 flex items-center justify-end gap-1 text-right text-[10px] ${isUserMessage ? 'text-black/60' : 'text-gray-400'}`}>
					<span>{formatClock(msg.createdAt)}</span>
					{isUserMessage && (
						<span>
							{msg.status === 'sending' && <Clock className='inline h-3 w-3 text-gray-500' />}
							{msg.status === 'failed' && (
								<button type='button' onClick={() => onRetry(msg._id)} className='font-medium text-red-600 underline'>
									Not sent, tap to retry
								</button>
							)}
							{(!msg.status || msg.status === 'sent') && <Check className='inline h-3 w-3 text-gray-500' />}
							{msg.status === 'delivered' && <CheckCheck className='inline h-3.5 w-3.5 text-gray-500' />}
							{msg.status === 'read' && <CheckCheck className='inline h-3.5 w-3.5 text-sky-500' />}
						</span>
					)}
				</p>
			</div>
		</div>
	);
};
