"use client";

import { useEffect, useRef, useState } from 'react';

/**
 * Typing animation component for header text
 */
export function TypingHeader({
 text,
 className,
 speed = 50
}: {
 text: string;
 className?: string;
 speed?: number;
}): React.JSX.Element {
 const [displayedText, setDisplayedText] = useState("");
 const indexRef = useRef(0);

 // Restart the animation when the text or speed changes (previous-value reset
 // during render; the interval below only ever sets state from a timer).
 const [prevTyping, setPrevTyping] = useState({ text, speed });
 if (prevTyping.text !== text || prevTyping.speed !== speed) {
 setPrevTyping({ text, speed });
 setDisplayedText("");
 }

 useEffect(() => {
 indexRef.current = 0;

 const interval = setInterval(() => {
 if (indexRef.current < text.length) {
 setDisplayedText(text.slice(0, indexRef.current + 1));
 indexRef.current += 1;
 } else {
 clearInterval(interval);
 }
 }, speed);

 return () => {
 clearInterval(interval);
 };
 }, [text, speed]);

 return (
 <h1 className={className}>
 {displayedText}
 {/* CSS-driven caret: no per-blink React re-render, self-cleans on unmount */}
 <span
 aria-hidden="true"
 className="inline-block w-0.5 h-[1.2em] bg-primary ml-1 align-middle animate-caret-blink"
 />
 </h1>
 );
}
